import logging

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from .. import cielo
from ..cielo import STATUS_MAP
from ..config import get_settings
from ..database import Order, get_db
from ..schemas import CardCheckoutRequest, PixCheckoutRequest

log = logging.getLogger("checkout")
router = APIRouter(prefix="/api", tags=["checkout"])
settings = get_settings()


@router.get("/product")
def product():
    """Tabela de preço exposta pro front (fonte da verdade é o backend)."""
    return {
        "name": settings.PRODUCT_NAME,
        "price_full_cents": settings.PRICE_FULL_CENTS,
        "price_avista_cents": settings.PRICE_AVISTA_CENTS,
        "recurrence_qty": settings.RECURRENCE_QTY,
        "recurrence_cents": settings.RECURRENCE_CENTS,
        "environment": settings.ambiente,
        "demo": settings.CHECKOUT_DEMO,
    }


def _extract_errors(data) -> str:
    if isinstance(data, list):
        return "; ".join(f"[{e.get('Code')}] {e.get('Message')}" for e in data)
    return str(data)[:300]


@router.post("/checkout/card")
def checkout_card(req: CardCheckoutRequest, db: Session = Depends(get_db)):
    if req.plan == "avista_card":
        amount = settings.PRICE_AVISTA_CENTS
    else:
        amount = settings.RECURRENCE_CENTS  # 1ª mensalidade da recorrência

    order = Order(
        customer_name=req.customer.name,
        customer_email=req.customer.email,
        customer_cpf=req.customer.cpf,
        customer_phone=req.customer.phone,
        plan=req.plan,
        amount_cents=amount,
        card_brand=req.card.brand,
        card_last4=req.card.number[-4:],
        utm_source=req.customer.utm_source,
        utm_campaign=req.customer.utm_campaign,
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    try:
        if req.plan == "avista_card":
            result = cielo.create_credit_sale(
                order_id=order.id,
                customer_name=req.customer.name,
                amount_cents=amount,
                card_number=req.card.number,
                holder=req.card.holder,
                expiration=req.card.expiry,
                cvv=req.card.cvv,
                brand=req.card.brand,
                installments=1,
                capture=True,
            )
        else:
            result = cielo.create_recurrent_sale(
                order_id=order.id,
                customer_name=req.customer.name,
                amount_cents=amount,
                card_number=req.card.number,
                holder=req.card.holder,
                expiration=req.card.expiry,
                cvv=req.card.cvv,
                brand=req.card.brand,
                months=settings.RECURRENCE_QTY,
            )
    except RuntimeError as exc:
        order.status = "error"
        db.commit()
        raise HTTPException(status_code=502, detail=str(exc))

    data = result["data"]
    if result["http_status"] not in (200, 201):
        order.status = "error"
        order.cielo_return_message = _extract_errors(data)
        db.commit()
        log.warning("Cielo rejeitou pedido %s: %s", order.id, order.cielo_return_message)
        raise HTTPException(status_code=400, detail="Dados de pagamento recusados. Confira as informações do cartão.")

    payment = data.get("Payment", {})
    order.cielo_payment_id = payment.get("PaymentId")
    rp = payment.get("RecurrentPayment") or {}
    order.cielo_recurrent_id = rp.get("RecurrentPaymentId")
    order.cielo_status = payment.get("Status")
    order.cielo_return_code = str(payment.get("ReturnCode", ""))
    order.cielo_return_message = payment.get("ReturnMessage", "")
    order.status = STATUS_MAP.get(payment.get("Status"), "pending")
    db.commit()

    approved = order.status in ("authorized", "confirmed")
    return {
        "order_id": order.id,
        "approved": approved,
        "status": order.status,
        "message": order.cielo_return_message,
    }


@router.post("/checkout/pix")
def checkout_pix(req: PixCheckoutRequest, db: Session = Depends(get_db)):
    amount = settings.PRICE_AVISTA_CENTS
    order = Order(
        customer_name=req.customer.name,
        customer_email=req.customer.email,
        customer_cpf=req.customer.cpf,
        customer_phone=req.customer.phone,
        plan="avista_pix",
        amount_cents=amount,
        utm_source=req.customer.utm_source,
        utm_campaign=req.customer.utm_campaign,
    )
    db.add(order)
    db.commit()
    db.refresh(order)

    try:
        result = cielo.create_pix_sale(order.id, req.customer.name, req.customer.cpf, amount)
    except RuntimeError as exc:
        order.status = "error"
        db.commit()
        raise HTTPException(status_code=502, detail=str(exc))

    data = result["data"]
    if result["http_status"] not in (200, 201):
        order.status = "error"
        order.cielo_return_message = _extract_errors(data)
        db.commit()
        raise HTTPException(status_code=400, detail="Não foi possível gerar o Pix agora. Tente novamente.")

    payment = data.get("Payment", {})
    order.cielo_payment_id = payment.get("PaymentId")
    order.cielo_status = payment.get("Status")
    order.pix_qr_string = payment.get("QrCodeString")
    order.status = STATUS_MAP.get(payment.get("Status"), "pending")
    db.commit()

    return {
        "order_id": order.id,
        "status": order.status,
        "qr_code_base64": payment.get("QrCodeBase64Image"),
        "qr_code_string": payment.get("QrCodeString"),
    }


@router.get("/orders/{order_id}")
def order_status(order_id: str, db: Session = Depends(get_db)):
    """Status do pedido — usado no polling do Pix e na página de obrigado."""
    order = db.get(Order, order_id)
    if not order:
        raise HTTPException(status_code=404, detail="Pedido não encontrado")

    # Se pendente e temos PaymentId, reconsulta a Cielo
    if order.status == "pending" and order.cielo_payment_id:
        result = cielo.query_payment(order.cielo_payment_id)
        if result["http_status"] == 200:
            payment = result["data"].get("Payment", {})
            order.cielo_status = payment.get("Status")
            order.status = STATUS_MAP.get(payment.get("Status"), order.status)
            db.commit()

    return {
        "order_id": order.id,
        "status": order.status,
        "plan": order.plan,
        "amount_cents": order.amount_cents,
    }
