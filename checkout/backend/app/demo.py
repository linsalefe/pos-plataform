"""Modo demonstração: simula a Cielo sem chamar a API. NADA é cobrado.

Liga com CHECKOUT_DEMO=true no .env. Serve para mostrar o fluxo inteiro (cartão e Pix) com as
chaves de produção já configuradas, sem risco de cobrar ninguém.

As respostas têm o mesmo formato de `cielo._post_sale` / `cielo.query_payment`
(`{"http_status": ..., "data": {"Payment": {...}}}`), então as rotas não sabem que é demo.

Regras da simulação:
  * Cartão terminado em 2 -> recusado (Status 3). Qualquer outro -> aprovado (Status 2).
  * Pix -> QR Code de mentira (não pagável) e Status 12 (pendente); a consulta passa a
    devolver Status 2 (pago) depois de `DEMO_PIX_CONFIRMA_SEGUNDOS`, para a demo mostrar a
    confirmação automática.
"""
import base64
import io
import time
import uuid

from .config import get_settings

settings = get_settings()


def _payment_id(tipo: str) -> str:
    # O instante da criação vai no próprio id: a consulta do Pix não precisa de estado.
    return f"demo-{tipo}-{int(time.time())}-{uuid.uuid4().hex[:8]}"


def _qr_base64(texto: str) -> str:
    import qrcode
    from qrcode.image.pure import PyPNGImage

    img = qrcode.make(texto, image_factory=PyPNGImage, box_size=8, border=2)
    buf = io.BytesIO()
    img.save(buf)
    return base64.b64encode(buf.getvalue()).decode()


def post_sale(payload: dict) -> dict:
    pay = payload.get("Payment", {})
    if pay.get("Type") == "Pix":
        pid = _payment_id("pix")
        texto = f"DEMONSTRACAO CENAT - PIX NAO PAGAVEL - {pid}"
        return {"http_status": 201, "data": {"Payment": {
            "PaymentId": pid, "Status": 12, "QrCodeString": texto,
            "QrCodeBase64Image": _qr_base64(texto),
        }}}

    numero = (pay.get("CreditCard") or {}).get("CardNumber", "")
    recusado = numero.endswith("2")
    payment = {
        "PaymentId": _payment_id("card"),
        "Status": 3 if recusado else 2,
        "ReturnCode": "05" if recusado else "00",
        "ReturnMessage": "Não autorizado (demonstração)" if recusado
                         else "Transação aprovada (demonstração)",
    }
    if pay.get("RecurrentPayment"):
        payment["RecurrentPayment"] = {"RecurrentPaymentId": f"demo-rec-{uuid.uuid4().hex[:12]}"}
    return {"http_status": 201, "data": {"Payment": payment}}


def query_payment(payment_id: str) -> dict:
    status = 2
    partes = payment_id.split("-")
    if len(partes) >= 3 and partes[1] == "pix":
        criado = int(partes[2])
        if time.time() - criado < settings.DEMO_PIX_CONFIRMA_SEGUNDOS:
            status = 12
    return {"http_status": 200, "data": {"Payment": {"PaymentId": payment_id, "Status": status}}}
