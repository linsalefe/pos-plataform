"""Sync Exact -> CRM. Só leitura na Exact; escreve só em `crm_*`.

ORDEM E CUSTO (em requisições à Exact, com o token dividido com o Hub):
  meta        funis, etapas, vendedores, produtos, motivos ........ 5 req, a cada hora
  leads       carga: ~40 req. Depois: updateDate >= cursor ........ 1 req por ciclo
  etapas      carga: LeadPipelineStages inteiro (~40 req). Depois: só dos leads que o
              ciclo trouxe, em lotes de 80 via `leadId in (...)` ... poucas req
  reunioes    carga: tudo. Depois: registerDate nos últimos 75 dias (pega mudança de tipo:
              Vigente -> Concluido/NaoOcorreu/Cancelada) ......... 1-2 req
  vendas      carga: tudo. Depois: saleDate nos últimos 120 dias .. 1 req
  tarefas     carga: updatedAt nos últimos 45 dias. Depois: updatedAt >= cursor

O `cursor` de cada recurso é gravado em `crm_sync` só quando o recurso termina sem erro:
um ciclo que cai no meio repete a janela no próximo, e todos os upserts são idempotentes.
"""
import asyncio
import logging
from datetime import timedelta

from sqlalchemy import delete, func, select, text
from sqlalchemy.dialects.postgresql import insert

from . import exact
from .config import get_settings
from .db import Sessao
from .models import (Etapa, Funil, Lead, LeadEtapa, MotivoDescarte, Produto, Reuniao,
                     SyncEstado, Tarefa, Venda, Vendedor)
from .funis import mapa_etapas, traduzir
from .util import agora_sp, chave_telefone, parede, tipo_etapa, utc_para_sp

log = logging.getLogger("crm.sync")
settings = get_settings()
_rodando = asyncio.Lock()


def _iso_utc(dt_sp) -> str:
    """SP naive -> literal OData em UTC."""
    return (dt_sp + timedelta(hours=3)).strftime("%Y-%m-%dT%H:%M:%SZ")


async def _upsert(db, modelo, linhas: list[dict], chave: str = "id", nao_mexer: tuple = (), onde=None):
    if not linhas:
        return
    stmt = insert(modelo).values(linhas)
    cols = {c: stmt.excluded[c] for c in linhas[0] if c != chave and c not in nao_mexer}
    await db.execute(stmt.on_conflict_do_update(index_elements=[chave], set_=cols, where=onde))


async def _estado(db, recurso: str) -> SyncEstado:
    e = await db.get(SyncEstado, recurso)
    if not e:
        e = SyncEstado(recurso=recurso)
        db.add(e)
    return e


# ---------------------------------------------------------------- meta
async def sync_meta(db) -> int:
    funis = await exact.get("Funnels", top=100)
    # o que o gestor editou no CRM (editado = true) não é sobrescrito; só o nome_exact acompanha
    await _upsert(db, Funil, [{"id": f["id"], "nome": f["value"], "nome_exact": f["value"], "ativo": f["active"]}
                              for f in funis], onde=(Funil.editado.is_(False)))
    etapas = await exact.get("Stages", top=500)
    await _upsert(db, Etapa, [{
        "id": e["id"], "funil_id": e["funnelId"], "nome": e["value"], "nome_exact": e["value"],
        "posicao": e["position"], "gate_type": e.get("gateType"), "ativo": e["active"],
        "tipo": tipo_etapa(e["value"]),
    } for e in etapas], onde=(Etapa.editado.is_(False)))
    for tabela, itens in (("crm_funis", funis), ("crm_etapas", etapas)):
        for x in itens:
            await db.execute(text(f"UPDATE {tabela} SET nome_exact = :n WHERE id = :id AND editado "
                                  "AND nome_exact IS DISTINCT FROM :n"), {"n": x["value"], "id": x["id"]})
    vend = await exact.get("Sellers", top=200)
    await _upsert(db, Vendedor, [{
        "id": v["id"], "nome": f"{v['name']} {v.get('lastName') or ''}".strip(),
        "email": (v.get("email") or "").lower(), "ativo": v["active"],
    } for v in vend], nao_mexer=("papel", "user_id"))
    prods = await exact.get("Products", top=500)
    await _upsert(db, Produto, [{"id": p["id"], "nome": p["description"], "valor": p.get("value"),
                                 "tipo": p.get("type")} for p in prods])
    mot = await exact.get("DiscardReasons", top=500)
    await _upsert(db, MotivoDescarte, [{"id": m["id"], "nome": m["value"], "ativo": m["active"]}
                                       for m in mot])
    return len(funis) + len(etapas) + len(vend)


# ---------------------------------------------------------------- leads
def _lead_linha(l: dict) -> dict:
    sdr = l.get("sdr") or {}
    tel1 = l.get("phone1") or ""
    return {
        "id": l["id"], "nome": (l.get("lead") or "").strip() or "(sem nome)",
        "telefone1": tel1, "telefone2": l.get("phone2"),
        "telefone_chave": chave_telefone(tel1) or chave_telefone(l.get("phone2")),
        "funil_id": l.get("funnelId"), "etapa": (l.get("stage") or "").strip(),
        "funil_exact_id": l.get("funnelId"), "etapa_exact": (l.get("stage") or "").strip(),
        "sdr_id": sdr.get("id"),
        "sdr_nome": f"{sdr.get('name') or ''} {sdr.get('lastName') or ''}".strip() or None,
        "origem": (l.get("source") or {}).get("value"),
        "sub_origem": (l.get("subSource") or {}).get("value"),
        "cidade": l.get("city"), "estado": l.get("state"),
        "link_publico": l.get("publicLink"), "link_mkt": l.get("mktLink"),
        "registrado_em": utc_para_sp(l.get("registerDate")),
        "atualizado_em": utc_para_sp(l.get("updateDate")),
        "dados": l, "sincronizado_em": agora_sp(),
    }


_SO_CRM = ("responsavel_user_id", "valor_previsto", "etapa_crm_em", "email")


async def _gravar_leads(db, itens: list[dict]) -> list[int]:
    """Lead novo entra com a etapa da Exact. Lead existente: o upsert só atualiza o espelho
    (`etapa_exact`); quem decide se `etapa` acompanha é `_seguir_exact` (ver models.py)."""
    linhas = [_lead_linha(l) for l in itens]
    mapa = await mapa_etapas(db)   # etapas renomeadas no CRM: o lead entra com o nome do CRM
    for lin in linhas:
        lin["etapa"] = traduzir(mapa, lin["funil_id"], lin["etapa"])
        lin["etapa_exact"] = traduzir(mapa, lin["funil_exact_id"], lin["etapa_exact"])
    # Lead criado só no CRM (Exact fora do ar na hora do cadastro) que apareceu agora na Exact:
    # funde no id da Exact antes do upsert, para não virar dois.
    from .entrada import nativo_do_telefone, trocar_id
    novos = {x for (x,) in (await db.execute(text(
        "SELECT unnest(CAST(:ids AS bigint[])) EXCEPT SELECT id FROM crm_leads"), {"ids": [l["id"] for l in linhas]})).all()}
    for lin in linhas:
        if lin["id"] in novos:
            nativo = await nativo_do_telefone(db, lin["telefone_chave"])
            if nativo:
                await trocar_id(db, nativo, lin["id"])
    await _upsert(db, Lead, linhas, nao_mexer=_SO_CRM + ("etapa", "funil_id", "etapa_desde"))
    ids = [l["id"] for l in linhas]
    if ids:
        # nunca movido no CRM: segue a Exact na hora (etapa_desde vem do histórico, depois)
        await db.execute(text("""
            UPDATE crm_leads l SET etapa = l.etapa_exact, funil_id = l.funil_exact_id
            WHERE l.id = ANY(:ids) AND l.etapa_crm_em IS NULL
              AND (l.etapa IS DISTINCT FROM l.etapa_exact OR l.funil_id IS DISTINCT FROM l.funil_exact_id)
              AND coalesce(l.funil_id, 0) NOT IN (SELECT id FROM crm_funis WHERE modo = 'nativo')
        """), {"ids": ids})
    return ids


async def sync_leads(db, carga: bool) -> tuple[int, list[int]]:
    est = await _estado(db, "leads")
    ids: list[int] = []
    if carga or not est.cursor:
        async for lote in exact.get_tudo("Leads", ordem="id"):
            ids += await _gravar_leads(db, lote)
            await db.commit()
        corte = agora_sp()
    else:
        from datetime import datetime
        desde = datetime.fromisoformat(est.cursor) - timedelta(minutes=15)
        corte = agora_sp()
        async for lote in exact.get_tudo("Leads", filtro=f"updateDate ge {_iso_utc(desde)}",
                                         ordem="updateDate"):
            ids += await _gravar_leads(db, lote)
            await db.commit()
    est.cursor = corte.isoformat()
    return len(ids), ids


# ---------------------------------------------------------------- histórico de etapas
async def _gravar_pipeline(db, itens: list[dict]):
    linhas, leads = [], set()
    for reg in itens:
        leads.add(reg["leadId"])
        for s in reg.get("stages") or []:
            em = utc_para_sp(s.get("createdAt")) or utc_para_sp(s.get("discardDate"))
            if not em:
                continue   # a Exact às vezes manda transição sem data: sem data não entra no histórico
            linhas.append({
                "id": s["id"], "lead_id": reg["leadId"],
                "de": (s.get("originStage") or None), "para": (s.get("destinationStage") or None),
                "funil_de": s.get("originFunnelId"), "funil_para": s.get("destinationFunnelId"),
                "em": em, "ciclo": s.get("cycle"),
                "descarte": bool(s.get("discardedStage")), "origem": "exact",
            })
    linhas = list({x["id"]: x for x in linhas}.values())   # a Exact repete transições
    mapa = await mapa_etapas(db)
    for x in linhas:
        x["de"] = traduzir(mapa, x["funil_de"], x["de"])
        x["para"] = traduzir(mapa, x["funil_para"], x["para"])
    for i in range(0, len(linhas), 2000):
        await _upsert(db, LeadEtapa, linhas[i:i + 2000])
    if leads:
        await _seguir_exact(db, list(leads))


async def _seguir_exact(db, ids: list[int]):
    """Aplica 'o último movimento vale' (models.py) depois que o histórico da Exact chegou."""
    await db.execute(text("""
        UPDATE crm_leads l SET etapa_exact_desde = x.em
        FROM (SELECT lead_id, max(em) em FROM crm_lead_etapas
              WHERE lead_id = ANY(:ids) AND origem = 'exact' GROUP BY lead_id) x
        WHERE l.id = x.lead_id"""), {"ids": ids})
    nativos = "coalesce(l.funil_id, 0) NOT IN (SELECT id FROM crm_funis WHERE modo = 'nativo')"
    # nunca movido no CRM: o tempo na etapa é o da Exact
    await db.execute(text(f"""
        UPDATE crm_leads l SET etapa_desde = l.etapa_exact_desde
        WHERE l.id = ANY(:ids) AND l.etapa_crm_em IS NULL AND {nativos}
          AND l.etapa_desde IS DISTINCT FROM l.etapa_exact_desde"""), {"ids": ids})
    # movido no CRM, mas a Exact andou depois: volta a seguir a Exact
    await db.execute(text(f"""
        UPDATE crm_leads l SET etapa = l.etapa_exact, funil_id = l.funil_exact_id,
               etapa_desde = l.etapa_exact_desde, etapa_crm_em = NULL
        WHERE l.id = ANY(:ids) AND l.etapa_crm_em IS NOT NULL AND {nativos}
          AND l.etapa_exact_desde > l.etapa_crm_em"""), {"ids": ids})


async def sync_etapas(db, carga: bool, ids: list[int]) -> int:
    n = 0
    if carga:
        async for lote in exact.get_tudo("LeadPipelineStages", ordem="leadId"):
            await _gravar_pipeline(db, lote)
            await db.commit()
            n += len(lote)
        return n
    for i in range(0, len(ids), 80):
        bloco = ids[i:i + 80]
        lote = await exact.get("LeadPipelineStages",
                               filtro=f"leadId in ({','.join(str(x) for x in bloco)})", top=500)
        await _gravar_pipeline(db, lote)
        await db.commit()
        n += len(lote)
    return n


# ---------------------------------------------------------------- reuniões
def _reuniao_linha(m: dict) -> dict:
    lead, rep, sdr = m.get("lead") or {}, m.get("salesRep") or {}, m.get("user") or {}
    nome = lambda p: f"{p.get('name') or ''} {p.get('lastName') or ''}".strip() or None
    return {
        "id": m["id"], "lead_id": lead.get("id"), "lead_nome": lead.get("name"),
        "tipo": m.get("type"), "modalidade": m.get("meetingType"),
        "inicio": parede(m.get("startTime")), "fim": parede(m.get("finalTime")),
        "consultora_email": (rep.get("email") or "").lower() or None, "consultora_nome": nome(rep),
        "sdr_email": (sdr.get("email") or "").lower() or None, "sdr_nome": nome(sdr),
        "criada_em": utc_para_sp(m.get("registerDate")),
        "descricao": m.get("managerDescription") or m.get("sdrDescription"),
        "link": m.get("meetingFeedbackUrl"),
    }


async def sync_reunioes(db, carga: bool) -> int:
    filtro = None if carga else f"registerDate ge {_iso_utc(agora_sp() - timedelta(days=75))}"
    n = 0
    async for lote in exact.get_tudo("Meetings", filtro=filtro, ordem="id"):
        await _upsert(db, Reuniao, [_reuniao_linha(m) for m in lote])
        await db.commit()
        n += len(lote)
    return n


# ---------------------------------------------------------------- vendas
def _venda_linha(v: dict) -> dict:
    rep, pre = v.get("salesRep") or {}, v.get("preSales") or {}
    nome = lambda p: f"{p.get('name') or ''} {p.get('lastName') or ''}".strip() or None
    return {
        "id": v["id"], "lead_id": v.get("leadId"), "data": utc_para_sp(v.get("saleDate")),
        "etapa": v.get("saleStage"), "ciclo": v.get("cycle"), "valor": v.get("totalDealValue"),
        "produtos": v.get("products") or [],
        "consultora_email": (rep.get("email") or "").lower() or None, "consultora_nome": nome(rep),
        "sdr_email": (pre.get("email") or "").lower() or None, "sdr_nome": nome(pre),
    }


async def sync_vendas(db, carga: bool) -> int:
    filtro = None if carga else f"saleDate ge {_iso_utc(agora_sp() - timedelta(days=120))}"
    n = 0
    async for lote in exact.get_tudo("LeadsSold", filtro=filtro, ordem="id"):
        await _upsert(db, Venda, [_venda_linha(v) for v in lote])
        await db.commit()
        n += len(lote)
    return n


# ---------------------------------------------------------------- tarefas
def _tarefa_linha(t: dict) -> dict:
    status = "concluida" if t.get("closedDate") or t.get("status") == "Activity completed" else "aberta"
    return {
        "exact_id": t["id"], "lead_id": t.get("leadId"), "titulo": t.get("title") or "Tarefa",
        "descricao": t.get("description"), "nota": t.get("note"),
        "vence_em": utc_para_sp(t.get("dueDate")), "status": status,
        "concluida_em": utc_para_sp(t.get("closedDate")),
        "responsavel_email": (t.get("userEmail") or "").lower() or None,
        "criada_em": utc_para_sp(t.get("createdAt")), "atualizada_em": utc_para_sp(t.get("updatedAt")),
        "origem": "exact",
    }


async def sync_tarefas(db, carga: bool) -> int:
    est = await _estado(db, "tarefas")
    from datetime import datetime
    if carga or not est.cursor:
        desde = agora_sp() - timedelta(days=45)
    else:
        desde = datetime.fromisoformat(est.cursor) - timedelta(minutes=15)
    corte = agora_sp()
    n = 0
    async for lote in exact.get_tudo("Tasks", filtro=f"updatedAt ge {_iso_utc(desde)}", ordem="id"):
        await _upsert(db, Tarefa, [_tarefa_linha(t) for t in lote], chave="exact_id")
        await db.commit()
        n += len(lote)
    est.cursor = corte.isoformat()
    return n


# ---------------------------------------------------------------- orquestração
async def _passo(db, recurso: str, coro):
    est = await _estado(db, recurso)
    est.ultimo_inicio, est.erro = agora_sp(), None
    await db.commit()
    try:
        r = await coro
        est = await _estado(db, recurso)
        est.ok, est.itens, est.ultimo_fim = True, (r[0] if isinstance(r, tuple) else r), agora_sp()
        await db.commit()
        return r
    except Exception as e:  # um recurso que falha não derruba os outros
        await db.rollback()
        log.exception("sync %s falhou", recurso)
        est = await _estado(db, recurso)
        est.ok, est.erro, est.ultimo_fim = False, str(e)[:1000], agora_sp()
        await db.commit()
        return None


async def rodar(carga: bool = False) -> dict:
    if _rodando.locked():
        return {"ok": False, "motivo": "sync já em andamento"}
    async with _rodando:
        async with Sessao() as db:
            meta = await db.get(SyncEstado, "meta")
            if carga or not meta or not meta.ultimo_fim or \
                    meta.ultimo_fim < agora_sp() - timedelta(hours=1):
                await _passo(db, "meta", sync_meta(db))
            sem_leads = (await db.execute(select(func.count()).select_from(Lead))).scalar() == 0
            carga_leads = carga or sem_leads
            r = await _passo(db, "leads", sync_leads(db, carga_leads))
            ids = r[1] if r else []
            sem_hist = (await db.execute(select(func.count()).select_from(LeadEtapa))).scalar() == 0
            await _passo(db, "etapas", sync_etapas(db, carga or sem_hist, ids))
            sem_reun = (await db.execute(select(func.count()).select_from(Reuniao))).scalar() == 0
            await _passo(db, "reunioes", sync_reunioes(db, carga or sem_reun))
            sem_vend = (await db.execute(select(func.count()).select_from(Venda))).scalar() == 0
            await _passo(db, "vendas", sync_vendas(db, carga or sem_vend))
            await _passo(db, "tarefas", sync_tarefas(db, carga))
        return {"ok": True}


async def laco():
    """Roda para sempre no processo do CRM (um worker só: não há corrida entre processos)."""
    await asyncio.sleep(20)
    while True:
        try:
            await rodar()
        except Exception:
            log.exception("ciclo de sync falhou")
        await asyncio.sleep(settings.SYNC_MINUTOS * 60)
