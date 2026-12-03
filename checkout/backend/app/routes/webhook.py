import logging

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from .. import cielo
from ..cielo import STATUS_MAP
from ..database import Order, get_db
from ..schemas import WebhookNotification

log = logging.getLogger("webhook")
router = APIRouter(prefix="/api/webhooks", tags=["webhooks"])


@router.post("/cielo")
def cielo_notification(body: WebhookNotification, db: Session = Depends(get_db)):
    """Post de Notificação da Cielo.

    A Cielo envia {PaymentId, ChangeType}. Nunca confiamos no payload:
    reconsultamos a transação na API de consultas antes de atualizar.
    Configurar a URL no site Cielo: https://SEU_DOMINIO/api/webhooks/cielo
    """
    if not body.PaymentId:
        return {"ok": True}

    order = (
        db.query(Order).filter(Order.cielo_payment_id == body.PaymentId).first()
    )
    if not order:
        log.info("Webhook para PaymentId desconhecido: %s", body.PaymentId)
        return {"ok": True}

    result = cielo.query_payment(body.PaymentId)
    if result["http_status"] == 200:
        payment = result["data"].get("Payment", {})
        old = order.status
        order.cielo_status = payment.get("Status")
        order.status = STATUS_MAP.get(payment.get("Status"), order.status)
        db.commit()
        log.info("Pedido %s: %s -> %s (ChangeType=%s)", order.id, old, order.status, body.ChangeType)
        # TODO: quando confirmado, disparar automações (e-mail, WhatsApp via
        # CENAT Mensage, matrícula na plataforma).

    return {"ok": True}
