"""CRM Comercial CENAT. Serviço próprio (porta 8002), mesmo banco e mesmo login do Hub."""
import asyncio
import logging

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware

from . import api, dash, sync
from .config import get_settings
from .db import engine
from .models import Base

logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
settings = get_settings()
app = FastAPI(title="CRM CENAT", docs_url=None, redoc_url=None)
if settings.ORIGENS_CORS:
    app.add_middleware(CORSMiddleware, allow_origins=settings.ORIGENS_CORS, allow_credentials=True,
                       allow_methods=["*"], allow_headers=["*"])
app.include_router(api.r)
app.include_router(dash.r)
_tarefas: list = []


@app.on_event("startup")
async def _subir():
    async with engine.begin() as c:
        await c.run_sync(Base.metadata.create_all)   # só as crm_* (metadata própria)
    if settings.SYNC_LIGADO:
        _tarefas.append(asyncio.create_task(sync.laco()))


@app.get("/api/saude")
async def saude():
    return {"ok": True}
