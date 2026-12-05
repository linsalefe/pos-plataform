"""Configuração do CRM. Tudo por variável de ambiente (`crm/backend/.env`).

O CRM roda no mesmo servidor e no MESMO banco do Hub (cenat_whatsapp): as tabelas dele são
`crm_*`, e as do Hub (exact_leads, messages, call_logs, reuniao_status, users...) são lidas,
nunca escritas. O login é o mesmo do Hub: mesma tabela `users`, mesmo JWT_SECRET, então um
token emitido por um vale no outro.
"""
import os
from functools import lru_cache

from dotenv import load_dotenv

load_dotenv()


def _bool(nome: str, padrao: bool = False) -> bool:
    return os.getenv(nome, str(padrao)).strip().lower() in ("1", "true", "sim", "yes")


class Settings:
    DATABASE_URL: str = os.getenv("DATABASE_URL", "")
    JWT_SECRET: str = os.getenv("JWT_SECRET", "")
    JWT_HORAS: int = int(os.getenv("JWT_HORAS", "24"))
    EXACT_TOKEN: str = os.getenv("EXACT_SPOTTER_TOKEN", "")
    EXACT_BASE: str = "https://api.exactspotter.com/v3"

    # O token da Exact é dividido com o Hub, e o limite (30 req / 20 s) é do TOKEN. O CRM fica
    # bem abaixo disso: uma requisição a cada EXACT_INTERVALO_S segundos.
    EXACT_INTERVALO_S: float = float(os.getenv("EXACT_INTERVALO_S", "1.5"))

    FUNIL_PADRAO: int = int(os.getenv("CRM_FUNIL_PADRAO", "18535"))      # Pós-graduação
    ENTRADA_TOKEN: str = os.getenv("CRM_ENTRADA_TOKEN", "")               # POST /api/entrada/lead
    ENTRADA_LP: bool = _bool("CRM_ENTRADA_LP", True)                      # lê agendamentos do Hub
    SYNC_LIGADO: bool = _bool("CRM_SYNC_LIGADO", True)
    SYNC_MINUTOS: int = int(os.getenv("CRM_SYNC_MINUTOS", "10"))

    # Nota/atividade registrada no CRM também vai para a timeline do lead na Exact.
    EXACT_TIMELINE: bool = _bool("CRM_EXACT_TIMELINE", False)

    ORIGENS_CORS: list = [o.strip() for o in os.getenv("CRM_CORS", "").split(",") if o.strip()]


@lru_cache
def get_settings() -> Settings:
    return Settings()
