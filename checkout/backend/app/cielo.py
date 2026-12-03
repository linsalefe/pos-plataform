"""Cliente da API E-commerce Cielo (v3 /1/sales).

Docs: https://docs.cielo.com.br/ecommerce-cielo/reference/sobre-a-api
Sandbox transacional: https://apisandbox.cieloecommerce.cielo.com.br
Sandbox consultas:    https://apiquerysandbox.cieloecommerce.cielo.com.br
"""
import logging
import uuid

import httpx

from .config import get_settings

log = logging.getLogger("cielo")
settings = get_settings()

# Payment.Status da Cielo → status interno legível
STATUS_MAP = {
    0: "pending",      # NotFinished
    1: "authorized",   # Authorized (aguardando captura)
    2: "confirmed",    # PaymentConfirmed (capturado)
    3: "denied",
    10: "canceled",    # Voided
    11: "refunded",
    12: "pending",     # Pending (Pix/boleto aguardando pagamento)
    13: "aborted",
    20: "scheduled",   # Scheduled (recorrência agendada)
}


def _headers() -> dict:
    return {
        "Content-Type": "application/json",
        "MerchantId": settings.CIELO_MERCHANT_ID,
        "MerchantKey": settings.CIELO_MERCHANT_KEY,
        "RequestId": str(uuid.uuid4()),
    }


def _post_sale(payload: dict) -> dict:
    if settings.CHECKOUT_DEMO:
        from . import demo
        return demo.post_sale(payload)
    url = f"{settings.cielo_api_base}/1/sales/"
    with httpx.Client(timeout=40) as client:
        resp = client.post(url, json=payload, headers=_headers())
    # 400 traz lista de erros [{Code, Message}]
    try:
        data = resp.json()
    except Exception:
        data = {"raw": resp.text}
    if resp.status_code >= 500:
        log.error("Cielo 5xx: %s", resp.text[:500])
        raise RuntimeError("Falha de comunicação com a Cielo")
    return {"http_status": resp.status_code, "data": data}


def create_credit_sale(
    order_id: str,
    customer_name: str,
    amount_cents: int,
    card_number: str,
    holder: str,
    expiration: str,   # "MM/YYYY"
    cvv: str,
    brand: str,
    installments: int = 1,
    capture: bool = True,
) -> dict:
    payload = {
        "MerchantOrderId": order_id,
        "Customer": {"Name": customer_name},
        "Payment": {
            "Type": "CreditCard",
            "Amount": amount_cents,
            "Installments": installments,
            "Capture": capture,
            "SoftDescriptor": settings.SOFT_DESCRIPTOR,
            "CreditCard": {
                "CardNumber": card_number,
                "Holder": holder,
                "ExpirationDate": expiration,
                "SecurityCode": cvv,
                "Brand": brand,
            },
        },
    }
    return _post_sale(payload)


def create_recurrent_sale(
    order_id: str,
    customer_name: str,
    amount_cents: int,
    card_number: str,
    holder: str,
    expiration: str,
    cvv: str,
    brand: str,
    months: int,
) -> dict:
    """Recorrência Programada Cielo: cobra agora e agenda as próximas mensalidades.

    EndDate limita o total de cobranças (months no total, incluindo a primeira).
    """
    from datetime import date

    today = date.today()
    # Última cobrança = hoje + (months-1) meses; EndDate um pouco depois por folga
    end_month = today.month - 1 + (months - 1)
    end_year = today.year + end_month // 12
    end_month = end_month % 12 + 1
    end_day = min(today.day, 28)
    end_date = f"{end_year:04d}-{end_month:02d}-{end_day:02d}"

    payload = {
        "MerchantOrderId": order_id,
        "Customer": {"Name": customer_name},
        "Payment": {
            "Type": "CreditCard",
            "Amount": amount_cents,
            "Installments": 1,
            "SoftDescriptor": settings.SOFT_DESCRIPTOR,
            "RecurrentPayment": {
                "AuthorizeNow": True,
                "EndDate": end_date,
                "Interval": "Monthly",
            },
            "CreditCard": {
                "CardNumber": card_number,
                "Holder": holder,
                "ExpirationDate": expiration,
                "SecurityCode": cvv,
                "Brand": brand,
            },
        },
    }
    return _post_sale(payload)


def create_pix_sale(order_id: str, customer_name: str, cpf: str, amount_cents: int) -> dict:
    payload = {
        "MerchantOrderId": order_id,
        "Customer": {
            "Name": customer_name,
            "Identity": cpf,
            "IdentityType": "CPF",
        },
        "Payment": {"Type": "Pix", "Amount": amount_cents},
    }
    return _post_sale(payload)


def query_payment(payment_id: str) -> dict:
    if settings.CHECKOUT_DEMO:
        from . import demo
        return demo.query_payment(payment_id)
    url = f"{settings.cielo_query_base}/1/sales/{payment_id}"
    with httpx.Client(timeout=30) as client:
        resp = client.get(url, headers=_headers())
    try:
        data = resp.json()
    except Exception:
        data = {"raw": resp.text}
    return {"http_status": resp.status_code, "data": data}
