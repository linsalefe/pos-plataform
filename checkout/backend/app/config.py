"""Configuração central — troca sandbox/produção só por variável de ambiente."""
import os
from functools import lru_cache


class Settings:
    # "sandbox" ou "production"
    CIELO_ENV: str = os.getenv("CIELO_ENV", "sandbox")

    CIELO_MERCHANT_ID: str = os.getenv("CIELO_MERCHANT_ID", "")
    CIELO_MERCHANT_KEY: str = os.getenv("CIELO_MERCHANT_KEY", "")

    DATABASE_URL: str = os.getenv("DATABASE_URL", "sqlite:///./pos_checkout.db")

    # Origens autorizadas a chamar a API (site da pós)
    ALLOWED_ORIGINS: list = [
        o.strip()
        for o in os.getenv(
            "ALLOWED_ORIGINS",
            "http://localhost:8080,http://127.0.0.1:8080",
        ).split(",")
        if o.strip()
    ]

    # Regex opcional para origens que mudam (ex.: previews da Netlify).
    # Ex.: ALLOWED_ORIGIN_REGEX=https://.*\.netlify\.app
    ALLOWED_ORIGIN_REGEX: str | None = os.getenv("ALLOWED_ORIGIN_REGEX") or None

    SOFT_DESCRIPTOR: str = os.getenv("SOFT_DESCRIPTOR", "CENATPOS")  # máx. 13 chars

    # ---- Produto / tabela de preço (fonte da verdade fica NO BACKEND) ----
    PRODUCT_NAME: str = os.getenv(
        "PRODUCT_NAME", "Pós-Graduação Novas Abordagens em Saúde Mental Infantojuvenil"
    )
    # Valores em centavos
    PRICE_FULL_CENTS: int = int(os.getenv("PRICE_FULL_CENTS", "810000"))      # R$ 8.100,00 (de)
    PRICE_AVISTA_CENTS: int = int(os.getenv("PRICE_AVISTA_CENTS", "607500"))  # R$ 6.075,00 (por)
    RECURRENCE_QTY: int = int(os.getenv("RECURRENCE_QTY", "20"))              # 20x
    RECURRENCE_CENTS: int = int(os.getenv("RECURRENCE_CENTS", "30375"))       # R$ 303,75/mês

    # Demonstração: não chama a Cielo, simula aprovação (ver app/demo.py). NADA é cobrado.
    CHECKOUT_DEMO: bool = os.getenv("CHECKOUT_DEMO", "false").strip().lower() in ("1", "true", "sim")
    DEMO_PIX_CONFIRMA_SEGUNDOS: int = int(os.getenv("DEMO_PIX_CONFIRMA_SEGUNDOS", "20"))

    @property
    def ambiente(self) -> str:
        """O que vai para o pedido e para o front: 'demo', 'sandbox' ou 'production'."""
        return "demo" if self.CHECKOUT_DEMO else self.CIELO_ENV

    @property
    def cielo_api_base(self) -> str:
        if self.CIELO_ENV == "production":
            return "https://api.cieloecommerce.cielo.com.br"
        return "https://apisandbox.cieloecommerce.cielo.com.br"

    @property
    def cielo_query_base(self) -> str:
        if self.CIELO_ENV == "production":
            return "https://apiquery.cieloecommerce.cielo.com.br"
        return "https://apiquerysandbox.cieloecommerce.cielo.com.br"


@lru_cache
def get_settings() -> Settings:
    return Settings()
