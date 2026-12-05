"""CRM Comercial CENAT. Serviço próprio (porta 8002), mesmo banco e mesmo login do Hub."""
import asyncio
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import api, dash, entrada, funis, roleta, sync
from .config import get_settings
from sqlalchemy import text

from .db import engine
from .models import Base

# create_all não acrescenta coluna em tabela que já existe: as novas entram aqui.
_MIGRACOES = [
    "ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS etapa_crm_em timestamp",
    "ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS etapa_exact varchar(120)",
    "ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS funil_exact_id integer",
    "ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS etapa_exact_desde timestamp",
    "ALTER TABLE crm_lead_etapas ADD COLUMN IF NOT EXISTS motivo varchar(255)",
    "ALTER TABLE crm_lead_etapas ADD COLUMN IF NOT EXISTS valor numeric(12,2)",
    # primeira vez: o que está em `etapa` hoje é o que veio da Exact
    """UPDATE crm_leads SET etapa_exact = etapa, funil_exact_id = funil_id, etapa_exact_desde = etapa_desde
       WHERE etapa_exact IS NULL AND funil_exact_id IS NULL""",
]

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
settings = get_settings()
app = FastAPI(title="CRM CENAT", docs_url=None, redoc_url=None)
if settings.ORIGENS_CORS:
    app.add_middleware(CORSMiddleware, allow_origins=settings.ORIGENS_CORS, allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"])
app.include_router(api.r)
app.include_router(dash.r)
app.include_router(funis.r)
app.include_router(roleta.r)
_tarefas: list = []


@app.on_event("startup")
async def _subir():
    async with engine.begin() as c:
        await c.run_sync(Base.metadata.create_all)   # só as crm_* (metadata própria)
        for sql in _MIGRACOES + entrada.MIGRACOES + funis.MIGRACOES + roleta.MIGRACOES:
            await c.execute(text(sql))
    if settings.SYNC_LIGADO:
        _tarefas.append(asyncio.create_task(sync.laco()))
    if settings.ENTRADA_LP:
        _tarefas.append(asyncio.create_task(entrada.laco()))


@app.get("/api/saude")
async def saude():
    return {"ok": True}
