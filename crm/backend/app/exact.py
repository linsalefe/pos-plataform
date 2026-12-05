"""Cliente da API da Exact Spotter para o CRM. Leitura + timelineAdd.

O token é o mesmo do Hub e o limite de requisições é do TOKEN (30 req / 20 s), então o CRM
anda devagar de propósito: um intervalo mínimo entre chamadas (EXACT_INTERVALO_S) e, num
429, espera 25 s e tenta de novo. Uma carga inicial grande leva minutos, e tudo bem: o que
não pode é o Hub (agendamento da LP, sync de leads) tomar 429 por nossa causa.
"""
import asyncio
import logging
import time
from urllib.parse import quote

import httpx

from .config import get_settings

log = logging.getLogger("crm.exact")
settings = get_settings()

_trava = asyncio.Lock()
_ultima = 0.0


class ErroExact(RuntimeError):
    pass


async def _esperar_vez():
    global _ultima
    falta = settings.EXACT_INTERVALO_S - (time.monotonic() - _ultima)
    if falta > 0:
        await asyncio.sleep(falta)
    _ultima = time.monotonic()


def _headers() -> dict:
    return {"Content-Type": "application/json", "token_exact": settings.EXACT_TOKEN}


async def _req(metodo: str, caminho: str, **kw) -> httpx.Response:
    url = f"{settings.EXACT_BASE}/{caminho.lstrip('/')}"
    async with _trava:
        for tentativa in range(4):
            await _esperar_vez()
            async with httpx.AsyncClient(timeout=60, follow_redirects=False) as c:
                r = await c.request(metodo, url, headers=_headers(), **kw)
            if r.status_code == 429:
                log.warning("Exact 429 em %s; esperando 25 s (tentativa %d)", caminho, tentativa + 1)
                await asyncio.sleep(25)
                continue
            if r.status_code >= 500:
                await asyncio.sleep(5 * (tentativa + 1))
                continue
            return r
    raise ErroExact(f"Exact não respondeu em {caminho}")


async def get(recurso: str, *, filtro: str | None = None, ordem: str | None = None,
              top: int = 500, skip: int = 0) -> list[dict]:
    partes = [f"$top={top}", f"$skip={skip}"]
    if filtro:
        partes.append("$filter=" + quote(filtro, safe="(),' "))
    if ordem:
        partes.append("$orderby=" + quote(ordem, safe=" "))
    caminho = f"{recurso}?" + "&".join(partes).replace(" ", "%20")
    r = await _req("GET", caminho)
    if r.status_code != 200:
        raise ErroExact(f"GET {recurso} -> {r.status_code}: {r.text[:300]}")
    d = r.json()
    return d.get("value", []) if isinstance(d, dict) else d


async def get_tudo(recurso: str, *, filtro: str | None = None, ordem: str = "id",
                   lote: int = 500, limite: int = 200_000):
    """Pagina até acabar. Gera listas (um lote por vez) para o chamador gravar e liberar."""
    skip = 0
    while skip < limite:
        itens = await get(recurso, filtro=filtro, ordem=ordem, top=lote, skip=skip)
        if not itens:
            return
        yield itens
        if len(itens) < lote:
            return
        skip += lote


async def timeline_add(lead_id: int, texto: str, autor_exact_id: int | None) -> bool:
    """Comentário na timeline do lead. `userId` é obrigatório na Exact: o vendedor ligado ao
    usuário do CRM, ou EXACT_NOTE_USER_ID (o mesmo autor das notas do Hub)."""
    import os
    autor = autor_exact_id or int(os.getenv("EXACT_NOTE_USER_ID") or 0)
    if not autor:
        return False
    r = await _req("POST", "/timelineAdd",
                   json={"leadId": int(lead_id), "text": texto, "userId": int(autor)})
    return r.status_code in (200, 201, 204)
