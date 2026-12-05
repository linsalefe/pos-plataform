"""Funis e etapas editáveis pelo gestor (admin).

Funis e etapas vêm da Exact pelo sync, mas o CRM pode:
  * criar funil próprio (id >= ID_CRM, modo 'nativo': a Exact não mexe nele);
  * renomear, criar, reordenar, desativar e mudar o tipo (aberta/ganho/perdido) de etapas,
    inclusive de funis que vieram da Exact.

Linha editada no CRM fica com `editado = true` e o sync deixa de sobrescrever nome, posição,
tipo e ativo dela; só atualiza `nome_exact` (o nome que a Exact usa). Como os leads da Exact
chegam com o NOME da etapa, o sync traduz esse nome para o do CRM com `mapa_etapas`
(funil, nome_exact) -> nome. Renomear também renomeia nos leads e no histórico.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import Usuario, so_admin
from .db import get_db

ID_CRM = 900_000_000
TIPOS = ("aberta", "ganho", "perdido")
ETAPAS_PADRAO = [("Novo", "aberta"), ("Em contato", "aberta"), ("Reunião agendada", "aberta"),
                 ("Negociação", "aberta"), ("Vendido", "ganho")]

MIGRACOES = [
    f"CREATE SEQUENCE IF NOT EXISTS crm_cfg_seq START {ID_CRM + 1}",
    "ALTER TABLE crm_funis ADD COLUMN IF NOT EXISTS nome_exact varchar(120)",
    "ALTER TABLE crm_funis ADD COLUMN IF NOT EXISTS editado boolean NOT NULL DEFAULT false",
    "ALTER TABLE crm_etapas ADD COLUMN IF NOT EXISTS nome_exact varchar(120)",
    "ALTER TABLE crm_etapas ADD COLUMN IF NOT EXISTS editado boolean NOT NULL DEFAULT false",
    f"UPDATE crm_funis SET nome_exact = nome WHERE nome_exact IS NULL AND id < {ID_CRM}",
    f"UPDATE crm_etapas SET nome_exact = nome WHERE nome_exact IS NULL AND id < {ID_CRM}",
]

r = APIRouter(prefix="/api/config")


async def mapa_etapas(db) -> dict[tuple[int, str], str]:
    """(funil_id, nome na Exact) -> nome no CRM, só das etapas renomeadas."""
    res = await db.execute(text("""
        SELECT funil_id, trim(nome_exact), trim(nome) FROM crm_etapas
        WHERE nome_exact IS NOT NULL AND trim(nome_exact) <> trim(nome)"""))
    return {(f, ex): crm for f, ex, crm in res.all()}


def traduzir(mapa: dict, funil_id, nome):
    if not nome or not mapa:
        return nome
    return mapa.get((funil_id, nome.strip()), nome)


# ---------------------------------------------------------------- funis
class FunilNovo(BaseModel):
    nome: str
    etapas: list[str] | None = None   # vazio: etapas padrão


@r.post("/funis")
async def criar_funil(dados: FunilNovo, db: AsyncSession = Depends(get_db), u: Usuario = Depends(so_admin)):
    nome = dados.nome.strip()
    if not nome:
        raise HTTPException(400, "Dê um nome ao funil")
    if (await db.execute(text("SELECT 1 FROM crm_funis WHERE lower(trim(nome)) = lower(:n)"), {"n": nome})).scalar():
        raise HTTPException(400, "Já existe um funil com esse nome")
    fid = (await db.execute(text("SELECT nextval('crm_cfg_seq')"))).scalar()
    ordem = (await db.execute(text("SELECT coalesce(max(ordem), 0) + 1 FROM crm_funis"))).scalar()
    await db.execute(text("""INSERT INTO crm_funis (id, nome, ativo, modo, ordem, editado)
                             VALUES (:id, :n, true, 'nativo', :o, true)"""), {"id": fid, "n": nome, "o": ordem})
    etapas = [(e.strip(), "ganho" if e.strip().lower().startswith("vendid") else "aberta")
              for e in (dados.etapas or []) if e.strip()] or ETAPAS_PADRAO
    for pos, (en, tipo) in enumerate(etapas):
        await _inserir_etapa(db, fid, en, tipo, pos)
    await db.commit()
    return {"ok": True, "id": fid}


class FunilEdicao(BaseModel):
    nome: str | None = None
    modo: str | None = None
    ordem: int | None = None
    ativo: bool | None = None


@r.patch("/funis/{fid}")
async def editar_funil(fid: int, dados: FunilEdicao, db: AsyncSession = Depends(get_db),
                       u: Usuario = Depends(so_admin)):
    campos = dados.model_dump(exclude_unset=True)
    if "modo" in campos and campos["modo"] not in ("espelho", "nativo"):
        raise HTTPException(400, "Modo inválido")
    if fid >= ID_CRM and campos.get("modo") == "espelho":
        raise HTTPException(400, "Funil criado no CRM não existe na Exact: fica só no CRM")
    if "nome" in campos:
        campos["nome"] = (campos["nome"] or "").strip()
        if not campos["nome"]:
            raise HTTPException(400, "Dê um nome ao funil")
    if not campos:
        return {"ok": True}
    sets = ", ".join(f"{k} = :{k}" for k in campos)
    # nome e ativo passam a ser do CRM; modo e ordem já eram
    editado = ", editado = true" if {"nome", "ativo"} & campos.keys() else ""
    res = await db.execute(text(f"UPDATE crm_funis SET {sets}{editado} WHERE id = :id"), campos | {"id": fid})
    if not res.rowcount:
        raise HTTPException(404, "Funil não encontrado")
    await db.commit()
    return {"ok": True}


# ---------------------------------------------------------------- etapas
async def _inserir_etapa(db, fid: int, nome: str, tipo: str, posicao: int) -> int:
    eid = (await db.execute(text("SELECT nextval('crm_cfg_seq')"))).scalar()
    await db.execute(text("""INSERT INTO crm_etapas (id, funil_id, nome, posicao, ativo, tipo, editado)
                             VALUES (:id, :f, :n, :p, true, :t, true)"""),
                     {"id": eid, "f": fid, "n": nome, "p": posicao, "t": tipo})
    return eid


async def _nome_livre(db, fid: int, nome: str, menos: int | None = None):
    if (await db.execute(text("""SELECT 1 FROM crm_etapas WHERE funil_id = :f AND lower(trim(nome)) = lower(:n)
                                  AND id IS DISTINCT FROM :e"""), {"f": fid, "n": nome, "e": menos})).scalar():
        raise HTTPException(400, f"Já existe a etapa \"{nome}\" neste funil")
    if nome.lower() == "descartado":
        raise HTTPException(400, "\"Descartado\" é a coluna de perda padrão do pipeline")


class EtapaNova(BaseModel):
    nome: str
    tipo: str = "aberta"


@r.post("/funis/{fid}/etapas")
async def criar_etapa(fid: int, dados: EtapaNova, db: AsyncSession = Depends(get_db), u: Usuario = Depends(so_admin)):
    nome = dados.nome.strip()
    if not nome or dados.tipo not in TIPOS:
        raise HTTPException(400, "Nome ou tipo inválido")
    if not (await db.execute(text("SELECT 1 FROM crm_funis WHERE id = :f"), {"f": fid})).scalar():
        raise HTTPException(404, "Funil não encontrado")
    await _nome_livre(db, fid, nome)
    # etapa aberta entra antes das de ganho/perda; ganho/perda vão para o fim
    if dados.tipo == "aberta":
        pos = (await db.execute(text("""SELECT coalesce(max(posicao), -1) + 1 FROM crm_etapas
                                        WHERE funil_id = :f AND ativo AND tipo = 'aberta'"""), {"f": fid})).scalar()
        await db.execute(text("""UPDATE crm_etapas SET posicao = posicao + 1, editado = true
                                 WHERE funil_id = :f AND posicao >= :p"""), {"f": fid, "p": pos})
    else:
        pos = (await db.execute(text("SELECT coalesce(max(posicao), -1) + 1 FROM crm_etapas WHERE funil_id = :f"),
                                {"f": fid})).scalar()
    eid = await _inserir_etapa(db, fid, nome, dados.tipo, pos)
    await db.commit()
    return {"ok": True, "id": eid}


class EtapaEdicao(BaseModel):
    nome: str | None = None
    tipo: str | None = None
    ativo: bool | None = None


@r.patch("/etapas/{eid}")
async def editar_etapa(eid: int, dados: EtapaEdicao, db: AsyncSession = Depends(get_db),
                       u: Usuario = Depends(so_admin)):
    et = (await db.execute(text("SELECT id, funil_id, trim(nome) nome FROM crm_etapas WHERE id = :id"),
                           {"id": eid})).mappings().first()
    if not et:
        raise HTTPException(404, "Etapa não encontrada")
    campos = dados.model_dump(exclude_unset=True)
    if "tipo" in campos and campos["tipo"] not in TIPOS:
        raise HTTPException(400, "Tipo inválido")
    if "nome" in campos:
        novo = (campos["nome"] or "").strip()
        if not novo:
            raise HTTPException(400, "Dê um nome à etapa")
        campos["nome"] = novo
        if novo != et["nome"]:
            await _nome_livre(db, et["funil_id"], novo, eid)
            await _renomear_nos_leads(db, et["funil_id"], et["nome"], novo)
    if campos:
        sets = ", ".join(f"{k} = :{k}" for k in campos)
        await db.execute(text(f"UPDATE crm_etapas SET {sets}, editado = true WHERE id = :id"), campos | {"id": eid})
        await db.commit()
    return {"ok": True}


async def _renomear_nos_leads(db, fid: int, de: str, para: str):
    p = {"f": fid, "de": de, "para": para}
    await db.execute(text("UPDATE crm_leads SET etapa = :para WHERE funil_id = :f AND trim(etapa) = :de"), p)
    await db.execute(text("UPDATE crm_leads SET etapa_exact = :para WHERE funil_exact_id = :f AND trim(etapa_exact) = :de"), p)
    await db.execute(text("UPDATE crm_lead_etapas SET para = :para WHERE funil_para = :f AND trim(para) = :de"), p)
    await db.execute(text("UPDATE crm_lead_etapas SET de = :para WHERE funil_de = :f AND trim(de) = :de"), p)


class Ordem(BaseModel):
    ids: list[int]


@r.put("/funis/{fid}/ordem")
async def ordenar(fid: int, dados: Ordem, db: AsyncSession = Depends(get_db), u: Usuario = Depends(so_admin)):
    for pos, eid in enumerate(dados.ids):
        await db.execute(text("UPDATE crm_etapas SET posicao = :p, editado = true WHERE id = :id AND funil_id = :f"),
                         {"p": pos, "id": eid, "f": fid})
    await db.commit()
    return {"ok": True}


@r.get("/funis/{fid}/uso")
async def uso(fid: int, db: AsyncSession = Depends(get_db), u: Usuario = Depends(so_admin)):
    """Quantos leads há em cada etapa (para avisar antes de desativar)."""
    res = await db.execute(text("SELECT trim(etapa), count(*) FROM crm_leads WHERE funil_id = :f GROUP BY 1"), {"f": fid})
    return {k: n for k, n in res.all()}
