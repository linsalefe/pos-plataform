import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from .config import get_settings
from .database import init_db
from .routes import checkout, webhook

logging.basicConfig(
    level=logging.INFO,
    format="%(asctime)s %(name)s %(levelname)s %(message)s",
)

settings = get_settings()

app = FastAPI(
    title="CENAT Pós EAD — Checkout API",
    version="1.0.0",
    docs_url="/api/docs" if settings.ambiente in ("sandbox", "demo") else None,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.ALLOWED_ORIGINS,
    allow_origin_regex=settings.ALLOWED_ORIGIN_REGEX,
    allow_methods=["GET", "POST"],
    allow_headers=["Content-Type"],
)

app.include_router(checkout.router)
app.include_router(webhook.router)

init_db()  # idempotente — garante tabelas mesmo fora do ciclo de lifespan


@app.on_event("startup")
def startup() -> None:
    if not settings.CIELO_MERCHANT_ID or not settings.CIELO_MERCHANT_KEY:
        logging.warning(
            "CIELO_MERCHANT_ID / CIELO_MERCHANT_KEY não configurados — "
            "as chamadas à Cielo vão falhar até definir as credenciais no .env"
        )
    logging.info("Ambiente Cielo: %s (%s)", settings.CIELO_ENV, settings.cielo_api_base)
    if settings.CHECKOUT_DEMO:
        logging.warning("CHECKOUT_DEMO ligado: a Cielo NÃO é chamada, pagamentos são simulados.")


@app.get("/api/health")
def health():
    return {"ok": True, "environment": settings.ambiente}
