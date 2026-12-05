"""Rotas do CRM: meta, leads, pipeline, ficha do lead, atividades, tarefas, reuniões, config."""
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends, Header, HTTPException, Query
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from . import entrada, exact, sync
from .auth import Usuario, login, so_admin, usuario_atual
from .config import get_settings
from .db import get_db
from .util import REUNIOES_SQL, agora_sp, chave_sql, curso_de

settings = get_settings()
r = APIRouter(prefix="/api")


def _linhas(res) -> list[dict]:
    return [dict(x) for x in res.mappings().all()]


# ------------------------------------------------------------------ auth
class LoginIn(BaseModel):
    email: str
    senha: str


@r.post("/auth/login")
async def rota_login(dados: LoginIn, db: AsyncSession = Depends(get_db)):
    token, u = await login(db, dados.email, dados.senha)
    return {"token": token, "usuario": u.model_dump() | {"admin": u.admin}}


@r.get("/auth/me")
async def rota_me(u: Usuario = Depends(usuario_atual)):
    return u.model_dump() | {"admin": u.admin}


# ------------------------------------------------------------------ meta
@r.get("/meta")
async def meta(db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    funis = _linhas(await db.execute(text("""
        SELECT f.id, f.nome, f.ativo, f.modo, f.ordem,
               (SELECT count(*) FROM crm_leads l WHERE l.funil_id = f.id) AS leads
        FROM crm_funis f ORDER BY f.ativo DESC, f.ordem, leads DESC""")))
    etapas = _linhas(await db.execute(text(
        "SELECT id, funil_id, nome, posicao, tipo, ativo FROM crm_etapas ORDER BY funil_id, posicao")))
    vendedores = _linhas(await db.execute(text(
        "SELECT id, nome, email, ativo, papel, user_id FROM crm_vendedores ORDER BY ativo DESC, nome")))
    usuarios = _linhas(await db.execute(text(
        "SELECT id, name AS nome, email, role, papel FROM users WHERE is_active ORDER BY name")))
    cursos = _linhas(await db.execute(text("""
        SELECT sub_origem, count(*) n FROM crm_leads WHERE sub_origem IS NOT NULL
        GROUP BY 1 ORDER BY 2 DESC LIMIT 200""")))
    origens = _linhas(await db.execute(text("""
        SELECT origem, count(*) n FROM crm_leads WHERE origem IS NOT NULL
        GROUP BY 1 ORDER BY 2 DESC LIMIT 100""")))
    motivos = _linhas(await db.execute(text(
        "SELECT id, nome FROM crm_motivos_descarte WHERE ativo ORDER BY nome")))
    for c in cursos:
        c["nome"] = curso_de(c["sub_origem"])
    return {"funis": funis, "etapas": etapas, "vendedores": vendedores, "usuarios": usuarios,
            "cursos": cursos, "origens": origens, "motivos": motivos}


# ------------------------------------------------------------------ leads
_ORDENS = {"recentes": "l.registrado_em DESC NULLS LAST", "atualizados": "l.atualizado_em DESC NULLS LAST",
           "nome": "l.nome", "parados": "l.etapa_desde ASC NULLS LAST"}


def _filtros_lead(q, funil_id, etapa, sdr, curso, origem, de, ate, responsavel) -> tuple[str, dict]:
    w, p = ["TRUE"], {}
    if q:
        dig = "".join(ch for ch in q if ch.isdigit())
        if dig and len(dig) >= 6:
            w.append("(l.telefone1 LIKE :qd OR l.telefone2 LIKE :qd OR l.telefone_chave LIKE :qd)")
            p["qd"] = f"%{dig[-8:]}%"
        elif q.isdigit():
            w.append("l.id = :qid"); p["qid"] = int(q)
        else:
            w.append("(l.nome ILIKE :q OR l.email ILIKE :q)"); p["q"] = f"%{q.strip()}%"
    if funil_id:
        w.append("l.funil_id = :funil"); p["funil"] = funil_id
    if etapa:
        w.append("trim(l.etapa) = trim(:etapa)"); p["etapa"] = etapa
    if sdr:
        w.append("l.sdr_nome = :sdr"); p["sdr"] = sdr
    if curso:
        w.append("l.sub_origem = :curso"); p["curso"] = curso
    if origem:
        w.append("l.origem = :origem"); p["origem"] = origem
    if de:
        w.append("l.registrado_em >= :de"); p["de"] = datetime.combine(de, datetime.min.time())
    if ate:
        w.append("l.registrado_em < :ate"); p["ate"] = datetime.combine(ate + timedelta(days=1), datetime.min.time())
    if responsavel:
        w.append("l.responsavel_user_id = :resp"); p["resp"] = responsavel
    return " AND ".join(w), p


_COLS_LEAD = """l.id, l.nome, l.telefone1, l.email, l.funil_id, f.nome AS funil, l.etapa, l.etapa_desde,
    l.sdr_nome, l.origem, l.sub_origem, l.registrado_em, l.atualizado_em, l.responsavel_user_id,
    u.name AS responsavel, l.valor_previsto, l.link_publico,
    (SELECT max(r.inicio) FROM crm_reunioes r WHERE r.lead_id = l.id AND r.tipo = 'Vigente') AS reuniao_vigente,
    (SELECT count(*) FROM crm_tarefas t WHERE t.lead_id = l.id AND t.status = 'aberta') AS tarefas_abertas,
    (SELECT count(*) FROM crm_tarefas t WHERE t.lead_id = l.id AND t.status = 'aberta'
        AND t.vence_em < (now() AT TIME ZONE 'America/Sao_Paulo')) AS tarefas_atrasadas,
    l.etapa_exact, l.funil_exact_id, l.etapa_crm_em"""


@r.get("/leads")
async def leads(q: str | None = None, funil_id: int | None = None, etapa: str | None = None,
                sdr: str | None = None, curso: str | None = None, origem: str | None = None,
                de: date | None = None, ate: date | None = None, responsavel: int | None = None,
                ordem: str = "recentes", pagina: int = Query(1, ge=1), por: int = Query(50, le=200),
                db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    where, p = _filtros_lead(q, funil_id, etapa, sdr, curso, origem, de, ate, responsavel)
    total = (await db.execute(text(f"SELECT count(*) FROM crm_leads l WHERE {where}"), p)).scalar()
    p |= {"lim": por, "off": (pagina - 1) * por}
    itens = _linhas(await db.execute(text(f"""
        SELECT {_COLS_LEAD} FROM crm_leads l
        LEFT JOIN crm_funis f ON f.id = l.funil_id LEFT JOIN users u ON u.id = l.responsavel_user_id
        WHERE {where} ORDER BY {_ORDENS.get(ordem, _ORDENS['recentes'])} LIMIT :lim OFFSET :off"""), p))
    for i in itens:
        i["curso"] = curso_de(i["sub_origem"])
    return {"total": total, "pagina": pagina, "por": por, "itens": itens}


# ------------------------------------------------------------------ pipeline (kanban)
# Na Exact o descarte é um FLAG, não uma etapa do cadastro, mas o lead volta com
# stage='Descartado'. No CRM ele vira a coluna de perda de todo funil.
DESCARTE = "Descartado"

def _filtros_pipeline(funil_id, q, sdr, curso, responsavel, parados, com_reuniao, atrasadas,
                      divergentes) -> tuple[str, dict]:
    where, p = _filtros_lead(q, funil_id, None, sdr, curso, None, None, None, responsavel)
    w = [where]
    if parados:
        w.append("l.etapa_desde < (now() AT TIME ZONE 'America/Sao_Paulo') - make_interval(days => :parados)")
        p["parados"] = parados
    if com_reuniao:
        w.append("EXISTS (SELECT 1 FROM crm_reunioes r WHERE r.lead_id = l.id AND r.tipo = 'Vigente')")
    if atrasadas:
        w.append("""EXISTS (SELECT 1 FROM crm_tarefas t WHERE t.lead_id = l.id AND t.status = 'aberta'
                    AND t.vence_em < (now() AT TIME ZONE 'America/Sao_Paulo'))""")
    if divergentes:
        w.append("l.etapa_exact IS NOT NULL AND (trim(l.etapa) IS DISTINCT FROM trim(l.etapa_exact) OR l.funil_id IS DISTINCT FROM l.funil_exact_id)")
    return " AND ".join(w), p


async def _cards(db, where: str, p: dict, etapa: str | None, lim: int, off: int = 0) -> list[dict]:
    filtro_etapa = "AND trim(l.etapa) = trim(:etapa_col)" if etapa is not None else ""
    linhas = _linhas(await db.execute(text(f"""
        SELECT * FROM (
          SELECT {_COLS_LEAD}, row_number() OVER (PARTITION BY trim(l.etapa)
                 ORDER BY l.etapa_desde DESC NULLS LAST, l.registrado_em DESC, l.id) rn
          FROM crm_leads l LEFT JOIN crm_funis f ON f.id = l.funil_id
          LEFT JOIN users u ON u.id = l.responsavel_user_id WHERE {where} {filtro_etapa}) x
        WHERE rn > :off AND rn <= :off + :lim"""), p | {"lim": lim, "off": off, "etapa_col": etapa}))
    return [c | {"curso": curso_de(c["sub_origem"])} for c in linhas]


@r.get("/pipeline")
async def pipeline(funil_id: int, q: str | None = None, sdr: str | None = None,
                   curso: str | None = None, responsavel: int | None = None, parados: int | None = None,
                   com_reuniao: bool = False, atrasadas: bool = False, divergentes: bool = False,
                   por_etapa: int = Query(30, le=100),
                   db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    where, p = _filtros_pipeline(funil_id, q, sdr, curso, responsavel, parados, com_reuniao, atrasadas, divergentes)
    funil = (await db.execute(text("SELECT id, nome, modo FROM crm_funis WHERE id = :f"),
                              {"f": funil_id})).mappings().first()
    if not funil:
        raise HTTPException(404, "Funil não encontrado")
    etapas = _linhas(await db.execute(text("""
        SELECT nome, posicao, tipo FROM crm_etapas WHERE funil_id = :f AND ativo ORDER BY posicao"""),
        {"f": funil_id}))
    contagem = {x["etapa"]: x for x in _linhas(await db.execute(text(f"""
        SELECT trim(l.etapa) etapa, count(*) n, coalesce(sum(l.valor_previsto),0) valor,
               count(*) FILTER (WHERE l.etapa_desde < (now() AT TIME ZONE 'America/Sao_Paulo') - interval '7 days') parados
        FROM crm_leads l WHERE {where} GROUP BY trim(l.etapa)"""), p))}
    cards = await _cards(db, where, p, None, por_etapa)
    nomes = {e["nome"].strip() for e in etapas}
    # etapas que existem nos leads mas não no cadastro (renomeadas/inativas) aparecem no fim
    for nome in contagem:
        if nome and nome not in nomes and nome != DESCARTE:
            etapas.append({"nome": nome, "posicao": 999, "tipo": "aberta"})
    if DESCARTE not in nomes:
        etapas.append({"nome": DESCARTE, "posicao": 1000, "tipo": "perdido"})
    colunas = []
    for e in etapas:
        c = contagem.get(e["nome"].strip()) or {"n": 0, "valor": 0, "parados": 0}
        colunas.append({**e, "total": c["n"], "valor": float(c["valor"]), "parados": c["parados"],
                        "cards": [x for x in cards if (x["etapa"] or "").strip() == e["nome"].strip()]})
    divergentes_n = (await db.execute(text("""
        SELECT count(*) FROM crm_leads l WHERE l.funil_id = :f AND l.etapa_exact IS NOT NULL
          AND (trim(l.etapa) IS DISTINCT FROM trim(l.etapa_exact) OR l.funil_id IS DISTINCT FROM l.funil_exact_id)"""),
        {"f": funil_id})).scalar()
    return {"funil": dict(funil), "colunas": colunas, "divergentes": divergentes_n}


@r.get("/pipeline/coluna")
async def pipeline_coluna(funil_id: int, etapa: str, offset: int = 0, q: str | None = None,
                          sdr: str | None = None, curso: str | None = None, responsavel: int | None = None,
                          parados: int | None = None, com_reuniao: bool = False, atrasadas: bool = False,
                          divergentes: bool = False, limite: int = Query(30, le=100),
                          db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    """Mais cards de uma coluna ("carregar mais")."""
    where, p = _filtros_pipeline(funil_id, q, sdr, curso, responsavel, parados, com_reuniao, atrasadas, divergentes)
    return {"cards": await _cards(db, where, p, etapa, limite, offset)}


class MoverIn(BaseModel):
    etapa: str
    motivo: str | None = None     # obrigatório para etapa de perda
    valor: float | None = None    # opcional para etapa de ganho


@r.post("/leads/{lead_id}/etapa")
async def mover(lead_id: int, dados: MoverIn, db: AsyncSession = Depends(get_db),
                u: Usuario = Depends(usuario_atual)):
    """Move a etapa NO CRM. Nunca escreve na Exact (ver models.py, PARALELO x NATIVO)."""
    lead = (await db.execute(text("""
        SELECT l.id, l.etapa, l.funil_id, l.etapa_desde, l.etapa_crm_em FROM crm_leads l WHERE l.id = :id"""),
        {"id": lead_id})).mappings().first()
    if not lead:
        raise HTTPException(404, "Lead não encontrado")
    etapa = dados.etapa.strip()
    tipo = "perdido" if etapa == DESCARTE else (await db.execute(text(
        "SELECT tipo FROM crm_etapas WHERE funil_id=:f AND trim(nome)=:n LIMIT 1"),
        {"f": lead["funil_id"], "n": etapa})).scalar()
    if tipo is None:
        raise HTTPException(400, "Etapa não existe neste funil")
    if (lead["etapa"] or "").strip() == etapa:
        return {"ok": True, "de": lead["etapa"], "sem_mudanca": True}
    motivo = (dados.motivo or "").strip() or None
    if tipo == "perdido" and not motivo:
        raise HTTPException(400, "Informe o motivo da perda")
    agora = agora_sp()
    await db.execute(text("""UPDATE crm_leads SET etapa=:e, etapa_desde=:a, etapa_crm_em=:a,
                             valor_previsto = coalesce(:v, valor_previsto) WHERE id=:id"""),
                     {"e": etapa, "a": agora, "id": lead_id, "v": dados.valor if tipo == "ganho" else None})
    nid = (await db.execute(text("SELECT coalesce(least(min(id), 0), 0) - 1 FROM crm_lead_etapas"))).scalar()
    await db.execute(text("""
        INSERT INTO crm_lead_etapas (id, lead_id, de, para, funil_de, funil_para, em, descarte, origem,
                                     usuario_id, motivo, valor)
        VALUES (:id, :l, :de, :para, :f, :f, :em, :desc, 'crm', :u, :motivo, :valor)"""),
        {"id": nid, "l": lead_id, "de": (lead["etapa"] or "").strip() or None, "para": etapa, "f": lead["funil_id"],
         "em": agora, "desc": tipo == "perdido", "u": u.id, "motivo": motivo,
         "valor": dados.valor if tipo == "ganho" else None})
    await db.commit()
    return {"ok": True, "de": (lead["etapa"] or "").strip(), "para": etapa, "tipo": tipo}


# ------------------------------------------------------------------ ficha do lead
@r.get("/leads/{lead_id}")
async def ficha(lead_id: int, db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    lead = (await db.execute(text(f"""
        SELECT {_COLS_LEAD}, l.telefone2, l.telefone_chave, l.cidade, l.estado, l.link_mkt, f.modo, l.extras,
               l.dados FROM crm_leads l
        LEFT JOIN crm_funis f ON f.id = l.funil_id LEFT JOIN users u ON u.id = l.responsavel_user_id
        WHERE l.id = :id"""), {"id": lead_id})).mappings().first()
    if not lead:
        raise HTTPException(404, "Lead não encontrado")
    lead = dict(lead)
    dados = lead.pop("dados") or {}
    lead["curso"] = curso_de(lead["sub_origem"])
    lead["exact"] = {k: dados.get(k) for k in ("description", "website", "observation", "customFields",
                                               "mktLink", "industry", "leadProducts") if dados.get(k)}
    p = {"id": lead_id, "ch": lead["telefone_chave"] or "__nada__"}
    historico = _linhas(await db.execute(text("""
        SELECT e.id, e.de, e.para, e.funil_de, e.funil_para, e.em, e.descarte, e.origem, e.motivo, e.valor, u.name usuario
        FROM crm_lead_etapas e LEFT JOIN users u ON u.id = e.usuario_id
        WHERE e.lead_id = :id ORDER BY e.em DESC"""), p))
    reunioes = _linhas(await db.execute(text(
        f"SELECT * FROM {REUNIOES_SQL} r WHERE lead_id = :id ORDER BY inicio DESC"), p))
    vendas = _linhas(await db.execute(text(
        "SELECT * FROM crm_vendas WHERE lead_id = :id ORDER BY data DESC"), p))
    tarefas = _linhas(await db.execute(text("""
        SELECT t.*, u.name responsavel FROM crm_tarefas t LEFT JOIN users u ON u.id = t.responsavel_user_id
        WHERE t.lead_id = :id ORDER BY t.status, t.vence_em NULLS LAST"""), p))
    atividades = _linhas(await db.execute(text(
        "SELECT * FROM crm_atividades WHERE lead_id = :id ORDER BY criado_em DESC"), p))
    # ---- integração com o Hub (somente leitura)
    mensagens = _linhas(await db.execute(text(f"""
        SELECT m.id, m.direction, m.message_type, left(m.content, 2000) content, m.timestamp,
               m.sent_by_ai, m.status, us.name enviado_por
        FROM messages m LEFT JOIN users us ON us.id = m.sent_by
        WHERE {chave_sql('m.contact_wa_id')} = :ch ORDER BY m.timestamp DESC LIMIT 200"""), p))
    ligacoes = _linhas(await db.execute(text(f"""
        SELECT id, direction, status, duration, user_name, recording_url, transcription_insights,
               (created_at AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo') AS em
        FROM call_logs WHERE {chave_sql('to_number')} = :ch OR {chave_sql('from_number')} = :ch
        ORDER BY created_at DESC LIMIT 50"""), p))
    agendamentos = _linhas(await db.execute(text("""
        SELECT id, slot_inicio, sales_rep_email, passo, sub_source, created_at
        FROM agendamentos WHERE lead_id = :id ORDER BY created_at DESC LIMIT 20"""), p))
    nat = (await db.execute(text(f"""
        SELECT etapa, formacao, ano_conclusao, atuacao, motivacao, faixa_investimento,
               transferido_em, transferido_motivo, encerrado_motivo, created_at
        FROM nat_qualificacao_state WHERE exact_lead_id = :id OR {chave_sql('contact_wa_id')} = :ch
        ORDER BY updated_at DESC LIMIT 1"""), p)).mappings().first()
    contato = (await db.execute(text(f"""
        SELECT c.wa_id, c.name, c.lead_status, c.ai_active, us.name atribuido
        FROM contacts c LEFT JOIN users us ON us.id = c.assigned_to
        WHERE {chave_sql('c.wa_id')} = :ch ORDER BY c.updated_at DESC NULLS LAST LIMIT 1"""), p)).mappings().first()
    return {"lead": lead, "historico": historico, "reunioes": reunioes, "vendas": vendas,
            "tarefas": tarefas, "atividades": atividades, "mensagens": mensagens,
            "ligacoes": ligacoes, "agendamentos": agendamentos,
            "nat": dict(nat) if nat else None, "contato": dict(contato) if contato else None,
            "hub_url": _url_hub(contato["wa_id"]) if contato else None}


HUB_CONVERSAS = "https://hub.cenatdata.online/conversations"


def _url_hub(wa_id: str) -> str:
    from urllib.parse import quote
    return f"{HUB_CONVERSAS}?wa={quote(wa_id)}"


@r.get("/leads/{lead_id}/hub")
async def lead_hub(lead_id: int, db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    """Conversa do lead no Hub (para o botão de WhatsApp do pipeline, que não carrega o wa_id)."""
    ch = (await db.execute(text("SELECT telefone_chave FROM crm_leads WHERE id = :id"), {"id": lead_id})).scalar()
    if not ch:
        return {"url": None}
    wa = (await db.execute(text(f"""
        SELECT wa_id FROM contacts WHERE {chave_sql('wa_id')} = :ch
        ORDER BY updated_at DESC NULLS LAST LIMIT 1"""), {"ch": ch})).scalar()
    return {"url": _url_hub(wa) if wa else None}


class LeadPatch(BaseModel):
    responsavel_user_id: int | None = None
    valor_previsto: float | None = None
    email: str | None = None


@r.patch("/leads/{lead_id}")
async def editar_lead(lead_id: int, dados: LeadPatch, db: AsyncSession = Depends(get_db),
                      u: Usuario = Depends(usuario_atual)):
    campos = dados.model_dump(exclude_unset=True)
    if not campos:
        return {"ok": True}
    sets = ", ".join(f"{k} = :{k}" for k in campos)
    res = await db.execute(text(f"UPDATE crm_leads SET {sets} WHERE id = :id"), campos | {"id": lead_id})
    if res.rowcount == 0:
        raise HTTPException(404, "Lead não encontrado")
    await db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ atividades
class AtividadeIn(BaseModel):
    tipo: str                       # ligacao | whatsapp | email | nota
    resultado: str | None = None    # atendeu | nao_atendeu | caixa_postal | numero_invalido
    descricao: str | None = None
    duracao_seg: int | None = None
    enviar_exact: bool = False


_RESULTADOS = {"atendeu": "atendeu", "nao_atendeu": "não atendeu", "caixa_postal": "caixa postal",
               "numero_invalido": "número inválido"}


@r.post("/leads/{lead_id}/atividades")
async def nova_atividade(lead_id: int, dados: AtividadeIn, db: AsyncSession = Depends(get_db),
                         u: Usuario = Depends(usuario_atual)):
    if dados.tipo not in ("ligacao", "whatsapp", "email", "nota"):
        raise HTTPException(400, "Tipo inválido")
    if dados.tipo == "ligacao" and dados.resultado not in _RESULTADOS:
        raise HTTPException(400, "Informe o resultado da ligação")
    na_exact = False
    if dados.enviar_exact and settings.EXACT_TIMELINE:
        rot = {"ligacao": "Ligação", "whatsapp": "WhatsApp", "email": "E-mail", "nota": "Nota"}[dados.tipo]
        txt = f"[CRM] {rot}" + (f" ({_RESULTADOS[dados.resultado]})" if dados.resultado else "") + \
              f" por {u.nome}" + (f": {dados.descricao}" if dados.descricao else "")
        try:
            na_exact = await exact.timeline_add(lead_id, txt, u.vendedor_id)
        except Exception:
            na_exact = False
    novo = (await db.execute(text("""
        INSERT INTO crm_atividades (lead_id, tipo, resultado, descricao, duracao_seg, usuario_id,
                                    usuario_nome, criado_em, exact_timeline)
        VALUES (:l, :t, :r, :d, :s, :u, :n, :a, :x) RETURNING id"""),
        {"l": lead_id, "t": dados.tipo, "r": dados.resultado, "d": dados.descricao,
         "s": dados.duracao_seg, "u": u.id, "n": u.nome, "a": agora_sp(), "x": na_exact})).scalar()
    await db.commit()
    return {"ok": True, "id": novo, "exact": na_exact}


@r.delete("/atividades/{aid}")
async def apagar_atividade(aid: int, db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    res = await db.execute(text("DELETE FROM crm_atividades WHERE id=:id AND (usuario_id=:u OR :adm)"),
                           {"id": aid, "u": u.id, "adm": u.admin})
    await db.commit()
    if res.rowcount == 0:
        raise HTTPException(404, "Atividade não encontrada (ou não é sua)")
    return {"ok": True}


# ------------------------------------------------------------------ tarefas
class TarefaIn(BaseModel):
    lead_id: int | None = None
    titulo: str
    descricao: str | None = None
    vence_em: datetime | None = None
    responsavel_user_id: int | None = None


@r.get("/tarefas")
async def tarefas(status: str = "aberta", minhas: bool = False, quando: str | None = None,
                  db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    w, p = ["t.status = :st"], {"st": status}
    if minhas:
        w.append("(t.responsavel_user_id = :u OR (t.responsavel_email IS NOT NULL AND t.responsavel_email = :em))")
        p |= {"u": u.id, "em": (u.vendedor_email or u.email).lower()}
    hoje = agora_sp().replace(hour=0, minute=0, second=0, microsecond=0)
    if quando == "atrasadas":
        w.append("t.vence_em < :h"); p["h"] = hoje
    elif quando == "hoje":
        w.append("t.vence_em >= :h AND t.vence_em < :h2"); p |= {"h": hoje, "h2": hoje + timedelta(days=1)}
    elif quando == "proximas":
        w.append("t.vence_em >= :h2"); p["h2"] = hoje + timedelta(days=1)
    itens = _linhas(await db.execute(text(f"""
        SELECT t.*, l.nome lead_nome, l.etapa lead_etapa, coalesce(u.name, v.nome, t.responsavel_email) responsavel
        FROM crm_tarefas t LEFT JOIN crm_leads l ON l.id = t.lead_id
        LEFT JOIN users u ON u.id = t.responsavel_user_id
        LEFT JOIN crm_vendedores v ON v.email = t.responsavel_email
        WHERE {' AND '.join(w)} ORDER BY t.vence_em NULLS LAST LIMIT 500"""), p))
    return {"itens": itens}


@r.post("/tarefas")
async def nova_tarefa(dados: TarefaIn, db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    novo = (await db.execute(text("""
        INSERT INTO crm_tarefas (lead_id, titulo, descricao, vence_em, status, responsavel_user_id,
                                 criada_em, atualizada_em, origem)
        VALUES (:l, :t, :d, :v, 'aberta', :r, :a, :a, 'crm') RETURNING id"""),
        {"l": dados.lead_id, "t": dados.titulo, "d": dados.descricao, "v": dados.vence_em,
         "r": dados.responsavel_user_id or u.id, "a": agora_sp()})).scalar()
    await db.commit()
    return {"ok": True, "id": novo}


class TarefaPatch(BaseModel):
    status: str | None = None
    titulo: str | None = None
    descricao: str | None = None
    vence_em: datetime | None = None
    responsavel_user_id: int | None = None


@r.patch("/tarefas/{tid}")
async def editar_tarefa(tid: int, dados: TarefaPatch, db: AsyncSession = Depends(get_db),
                        u: Usuario = Depends(usuario_atual)):
    t = (await db.execute(text("SELECT origem FROM crm_tarefas WHERE id=:id"), {"id": tid})).scalar()
    if t is None:
        raise HTTPException(404, "Tarefa não encontrada")
    if t == "exact":
        raise HTTPException(409, "Tarefa da Exact: conclua ou edite lá (aqui é só leitura).")
    campos = dados.model_dump(exclude_unset=True)
    if "status" in campos:
        if campos["status"] not in ("aberta", "concluida"):
            raise HTTPException(400, "Status inválido")
        campos["concluida_em"] = agora_sp() if campos["status"] == "concluida" else None
    campos["atualizada_em"] = agora_sp()
    sets = ", ".join(f"{k} = :{k}" for k in campos)
    await db.execute(text(f"UPDATE crm_tarefas SET {sets} WHERE id = :id"), campos | {"id": tid})
    await db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ reuniões (agenda)
@r.get("/reunioes")
async def reunioes(de: date, ate: date, consultora: str | None = None, tipo: str | None = None,
                   db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    w = ["r.inicio >= :de", "r.inicio < :ate"]
    p = {"de": datetime.combine(de, datetime.min.time()),
         "ate": datetime.combine(ate + timedelta(days=1), datetime.min.time())}
    if consultora:
        w.append("r.consultora_email = :c"); p["c"] = consultora.lower()
    if tipo:
        w.append("r.tipo = :t"); p["t"] = tipo
    itens = _linhas(await db.execute(text(f"""
        SELECT r.*, l.telefone1, l.etapa, l.sub_origem
        FROM {REUNIOES_SQL} r LEFT JOIN crm_leads l ON l.id = r.lead_id
        WHERE {' AND '.join(w)} ORDER BY r.inicio"""), p))
    for i in itens:
        i["curso"] = curso_de(i.pop("sub_origem"))
    return {"itens": itens}


# ------------------------------------------------------------------ config (admin)
class FunilPatch(BaseModel):
    modo: str | None = None
    ordem: int | None = None
    ativo: bool | None = None


@r.patch("/config/funis/{fid}")
async def config_funil(fid: int, dados: FunilPatch, db: AsyncSession = Depends(get_db),
                       u: Usuario = Depends(so_admin)):
    campos = dados.model_dump(exclude_unset=True)
    if "modo" in campos and campos["modo"] not in ("espelho", "nativo"):
        raise HTTPException(400, "Modo inválido")
    if campos:
        sets = ", ".join(f"{k} = :{k}" for k in campos)
        await db.execute(text(f"UPDATE crm_funis SET {sets} WHERE id = :id"), campos | {"id": fid})
        await db.commit()
    return {"ok": True}


class VendedorPatch(BaseModel):
    papel: str | None = None
    user_id: int | None = None


@r.patch("/config/vendedores/{vid}")
async def config_vendedor(vid: int, dados: VendedorPatch, db: AsyncSession = Depends(get_db),
                          u: Usuario = Depends(so_admin)):
    campos = dados.model_dump(exclude_unset=True)
    if "papel" in campos and campos["papel"] not in ("sdr", "consultora", "ia", "gestao", "outro"):
        raise HTTPException(400, "Papel inválido")
    if campos:
        sets = ", ".join(f"{k} = :{k}" for k in campos)
        await db.execute(text(f"UPDATE crm_vendedores SET {sets} WHERE id = :id"), campos | {"id": vid})
        await db.commit()
    return {"ok": True}


# ------------------------------------------------------------------ sync
@r.get("/sync")
async def sync_status(db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    estados = _linhas(await db.execute(text("SELECT * FROM crm_sync ORDER BY recurso")))
    return {"rodando": sync._rodando.locked(), "estados": estados}


@r.post("/sync")
async def sync_agora(carga: bool = False, u: Usuario = Depends(so_admin)):
    import asyncio
    if sync._rodando.locked():
        return {"ok": False, "motivo": "já está rodando"}
    asyncio.create_task(sync.rodar(carga))
    return {"ok": True}


# ------------------------------------------------------------------ entrada de leads (outras fontes)
class EntradaIn(BaseModel):
    nome: str
    telefone: str
    email: str | None = None
    curso: str | None = None          # subSource, ex. "Pos TEA V3"
    origem: str | None = None         # ex. "Landing Page", "Rd Marketing"
    funil_id: int | None = None
    ref: str | None = None            # id do cadastro na fonte (idempotência)
    fonte: str = "api"
    extras: dict | None = None


@r.post("/entrada/lead")
async def entrada_lead(dados: EntradaIn, x_crm_token: str | None = Header(None), db: AsyncSession = Depends(get_db)):
    """Recebe um lead de qualquer fonte, sem passar pela Exact. Protegido por CRM_ENTRADA_TOKEN."""
    import hmac, uuid
    if not settings.ENTRADA_TOKEN or not hmac.compare_digest(x_crm_token or "", settings.ENTRADA_TOKEN):
        raise HTTPException(401, "Token inválido")
    if len("".join(ch for ch in dados.telefone if ch.isdigit())) < 10:
        raise HTTPException(400, "Telefone inválido")
    r_ = await entrada.receber(db, fonte=dados.fonte[:30], ref=(dados.ref or uuid.uuid4().hex)[:80], nome=dados.nome,
                               telefone=dados.telefone, email=dados.email, sub_origem=dados.curso,
                               origem=dados.origem, funil_id=dados.funil_id, extras=dados.extras,
                               descricao=f"Entrou pelo CRM ({dados.fonte})" + (f" · {curso_de(dados.curso)}" if dados.curso else ""))
    await db.commit()
    return r_
