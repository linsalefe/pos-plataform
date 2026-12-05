"""Dashboard comercial. Um endpoint, um período, filtros opcionais.

DEFINIÇÕES (provisórias até chegar a planilha do comercial; cada uma é uma query só):
  entradas (MQL)      lead registrado na Exact no período
  abordados           leads com mensagem enviada (humano ou NAT) ou ligação no período
  atendidos           leads que RESPONDERAM no WhatsApp ou atenderam ligação no período
  ligações            ligações registradas no CRM + ligações Twilio do Hub no período
  agendadas           reuniões CRIADAS no período (registerDate), uma por lead
  realizadas          reuniões tipo Concluido com início no período
  no-show             NaoOcorreu na Exact OU no-show marcado no Hub (reuniao_status.noshow_em)
  vendas              LeadsSold com data de venda no período (qtd e valor)
  funil da coorte     dos leads que ENTRARAM no período: quantos foram atendidos, agendaram,
                      compareceram e compraram (até hoje). É o funil de conversão de verdade.

Relógios: messages.timestamp e crm_* em SP; call_logs/agendamentos/nat created_at em UTC.
"""
from datetime import date, datetime, timedelta

from fastapi import APIRouter, Depends
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import Usuario, usuario_atual
from .db import get_db
from .util import REUNIOES_SQL, chave_sql, curso_de

r = APIRouter(prefix="/api")
UTC_SP = "({c} AT TIME ZONE 'UTC' AT TIME ZONE 'America/Sao_Paulo')"


def _f(x):
    return float(x) if x is not None else 0.0


@r.get("/dash")
async def dash(de: date, ate: date, funil_id: int | None = None, curso: str | None = None,
               consultora: str | None = None, sdr: str | None = None,
               db: AsyncSession = Depends(get_db), u: Usuario = Depends(usuario_atual)):
    p = {"de": datetime.combine(de, datetime.min.time()),
         "ate": datetime.combine(ate + timedelta(days=1), datetime.min.time())}
    # filtro de lead reaproveitado em tudo (funil/curso/sdr do lead)
    lf = ["TRUE"]
    if funil_id:
        lf.append("l.funil_id = :funil"); p["funil"] = funil_id
    if curso:
        lf.append("l.sub_origem = :curso"); p["curso"] = curso
    if sdr:
        lf.append("l.sdr_nome = :sdr"); p["sdr"] = sdr
    LF = " AND ".join(lf)
    filtra_lead = len(lf) > 1
    em_leads = lambda col: f"{col} IN (SELECT l.id FROM crm_leads l WHERE {LF})" if filtra_lead else "TRUE"
    rf = [em_leads("r.lead_id")]
    vf = [em_leads("v.lead_id")]
    if consultora:
        rf.append("r.consultora_email = :cons"); vf.append("v.consultora_email = :cons")
        p["cons"] = consultora.lower()
    RF, VF = " AND ".join(rf), " AND ".join(vf)
    CH_MSG = chave_sql("m.contact_wa_id")
    CH_CALL = chave_sql("c.to_number")

    async def um(sql):
        return (await db.execute(text(sql), p)).mappings().first()

    async def varios(sql):
        return [dict(x) for x in (await db.execute(text(sql), p)).mappings().all()]

    # ---------------------------------------------------------------- KPIs
    entradas = (await um(f"""SELECT count(*) n FROM crm_leads l
                            WHERE l.registrado_em >= :de AND l.registrado_em < :ate AND {LF}"""))["n"]

    contato = await um(f"""
        WITH msg AS (
            SELECT {CH_MSG} ch, bool_or(m.direction = 'inbound') resp, bool_or(m.direction = 'outbound') env
            FROM messages m WHERE m.timestamp >= :de AND m.timestamp < :ate GROUP BY 1
        ), cal AS (
            SELECT DISTINCT {CH_CALL} ch, (c.status = 'completed' AND coalesce(c.duration,0) >= 20) atendeu
            FROM call_logs c WHERE c.direction = 'outbound'
              AND {UTC_SP.format(c='c.created_at')} >= :de AND {UTC_SP.format(c='c.created_at')} < :ate
        ), crm AS (
            SELECT lead_id, bool_or(tipo IN ('ligacao','whatsapp','email')) env,
                   bool_or(resultado = 'atendeu') atendeu
            FROM crm_atividades WHERE criado_em >= :de AND criado_em < :ate GROUP BY 1
        )
        SELECT
          count(*) FILTER (WHERE coalesce(msg.env,false) OR cal.ch IS NOT NULL OR coalesce(crm.env,false)) abordados,
          count(*) FILTER (WHERE coalesce(msg.resp,false) OR coalesce(cal.atendeu,false) OR coalesce(crm.atendeu,false)) atendidos
        FROM crm_leads l
        LEFT JOIN msg ON msg.ch = l.telefone_chave AND l.telefone_chave <> ''
        LEFT JOIN (SELECT ch, bool_or(atendeu) atendeu FROM cal GROUP BY ch) cal
               ON cal.ch = l.telefone_chave AND l.telefone_chave <> ''
        LEFT JOIN crm ON crm.lead_id = l.id
        WHERE {LF} AND (msg.ch IS NOT NULL OR cal.ch IS NOT NULL OR crm.lead_id IS NOT NULL)""")

    lig = await um(f"""
        SELECT
          (SELECT count(*) FROM crm_atividades a WHERE a.tipo = 'ligacao'
             AND a.criado_em >= :de AND a.criado_em < :ate AND {em_leads('a.lead_id')}) crm,
          (SELECT count(*) FILTER (WHERE a.resultado = 'atendeu') FROM crm_atividades a WHERE a.tipo = 'ligacao'
             AND a.criado_em >= :de AND a.criado_em < :ate AND {em_leads('a.lead_id')}) crm_atendidas,
          (SELECT count(*) FROM call_logs c WHERE c.direction = 'outbound'
             AND {UTC_SP.format(c='c.created_at')} >= :de AND {UTC_SP.format(c='c.created_at')} < :ate
             {"AND " + CH_CALL + " IN (SELECT l.telefone_chave FROM crm_leads l WHERE " + LF + ")" if filtra_lead else ""}) twilio,
          (SELECT count(*) FROM call_logs c WHERE c.direction = 'outbound' AND c.status = 'completed'
             AND {UTC_SP.format(c='c.created_at')} >= :de AND {UTC_SP.format(c='c.created_at')} < :ate
             {"AND " + CH_CALL + " IN (SELECT l.telefone_chave FROM crm_leads l WHERE " + LF + ")" if filtra_lead else ""}) twilio_atendidas
    """)

    reun = await um(f"""
        SELECT
          (SELECT count(DISTINCT r.lead_id) FROM {REUNIOES_SQL} r
             WHERE r.criada_em >= :de AND r.criada_em < :ate AND {RF}) agendadas,
          count(*) FILTER (WHERE r.tipo = 'Concluido') realizadas,
          count(*) FILTER (WHERE r.tipo = 'NaoOcorreu') noshow,
          count(*) FILTER (WHERE r.tipo = 'Cancelada') canceladas,
          count(*) FILTER (WHERE r.tipo = 'Vigente') vigentes
        FROM {REUNIOES_SQL} r WHERE r.inicio >= :de AND r.inicio < :ate AND {RF}""")

    vend = await um(f"""SELECT count(*) n, coalesce(sum(v.valor),0) valor FROM crm_vendas v
                       WHERE v.data >= :de AND v.data < :ate AND {VF}""")

    nat = await um(f"""
        SELECT
          (SELECT count(*) FROM nat_qualificacao_state n
             WHERE {UTC_SP.format(c='n.created_at')} >= :de AND {UTC_SP.format(c='n.created_at')} < :ate) conversas,
          (SELECT count(*) FROM nat_qualificacao_state n
             WHERE {UTC_SP.format(c='n.transferido_em')} >= :de AND {UTC_SP.format(c='n.transferido_em')} < :ate) transferidas,
          (SELECT count(*) FROM agendamentos a WHERE a.meeting_id IS NOT NULL
             AND {UTC_SP.format(c='a.created_at')} >= :de AND {UTC_SP.format(c='a.created_at')} < :ate) agendou_sozinho,
          (SELECT count(*) FROM messages m WHERE (m.sent_by_ai OR m.nat_etapa IS NOT NULL) AND m.timestamp >= :de AND m.timestamp < :ate) mensagens
    """)

    realizadas, noshow = reun["realizadas"], reun["noshow"]
    kpis = {
        "entradas": entradas,
        "abordados": contato["abordados"], "atendidos": contato["atendidos"],
        "ligacoes": lig["crm"] + lig["twilio"], "ligacoes_atendidas": lig["crm_atendidas"] + lig["twilio_atendidas"],
        "ligacoes_crm": lig["crm"], "ligacoes_twilio": lig["twilio"],
        "agendadas": reun["agendadas"], "realizadas": realizadas, "noshow": noshow,
        "canceladas": reun["canceladas"], "vigentes": reun["vigentes"],
        "comparecimento": round(100 * realizadas / (realizadas + noshow), 1) if realizadas + noshow else None,
        "vendas": vend["n"], "valor": _f(vend["valor"]),
        "ticket": round(_f(vend["valor"]) / vend["n"], 2) if vend["n"] else None,
        "conversao_reuniao": round(100 * vend["n"] / realizadas, 1) if realizadas else None,
        "nat": dict(nat),
    }

    # ---------------------------------------------------------------- série diária
    serie = {}
    for nome, sql in {
        "entradas": f"SELECT l.registrado_em::date d, count(*) n FROM crm_leads l WHERE l.registrado_em >= :de AND l.registrado_em < :ate AND {LF} GROUP BY 1",
        "agendadas": f"SELECT r.criada_em::date d, count(DISTINCT r.lead_id) n FROM {REUNIOES_SQL} r WHERE r.criada_em >= :de AND r.criada_em < :ate AND {RF} GROUP BY 1",
        "realizadas": f"SELECT r.inicio::date d, count(*) n FROM {REUNIOES_SQL} r WHERE r.tipo='Concluido' AND r.inicio >= :de AND r.inicio < :ate AND {RF} GROUP BY 1",
        "noshow": f"SELECT r.inicio::date d, count(*) n FROM {REUNIOES_SQL} r WHERE r.tipo='NaoOcorreu' AND r.inicio >= :de AND r.inicio < :ate AND {RF} GROUP BY 1",
        "vendas": f"SELECT v.data::date d, count(*) n FROM crm_vendas v WHERE v.data >= :de AND v.data < :ate AND {VF} GROUP BY 1",
    }.items():
        for x in await varios(sql):
            serie.setdefault(x["d"].isoformat(), {})[nome] = x["n"]
    dias, d = [], de
    while d <= ate:
        k = d.isoformat()
        dias.append({"dia": k, **{n: serie.get(k, {}).get(n, 0)
                                  for n in ("entradas", "agendadas", "realizadas", "noshow", "vendas")}})
        d += timedelta(days=1)

    # ---------------------------------------------------------------- por consultora
    por_cons = {}
    for x in await varios(f"""
        SELECT coalesce(r.consultora_nome, '(sem consultora)') nome, r.consultora_email email,
               count(*) FILTER (WHERE r.tipo <> 'Cancelada') marcadas,
               count(*) FILTER (WHERE r.tipo = 'Concluido') realizadas,
               count(*) FILTER (WHERE r.tipo = 'NaoOcorreu') noshow,
               count(*) FILTER (WHERE r.tipo = 'Cancelada') canceladas
        FROM {REUNIOES_SQL} r WHERE r.inicio >= :de AND r.inicio < :ate AND {RF} GROUP BY 1, 2"""):
        por_cons[x["nome"]] = x | {"vendas": 0, "valor": 0.0}
    for x in await varios(f"""
        SELECT coalesce(v.consultora_nome, '(sem consultora)') nome, v.consultora_email email,
               count(*) n, coalesce(sum(v.valor),0) valor
        FROM crm_vendas v WHERE v.data >= :de AND v.data < :ate AND {VF} GROUP BY 1, 2"""):
        c = por_cons.setdefault(x["nome"], {"nome": x["nome"], "email": x["email"], "marcadas": 0,
                                            "realizadas": 0, "noshow": 0, "canceladas": 0,
                                            "vendas": 0, "valor": 0.0})
        c["vendas"] += x["n"]; c["valor"] += _f(x["valor"])
    for c in por_cons.values():
        base = c["realizadas"] + c["noshow"]
        c["comparecimento"] = round(100 * c["realizadas"] / base, 1) if base else None
        c["conversao"] = round(100 * c["vendas"] / c["realizadas"], 1) if c["realizadas"] else None

    # ---------------------------------------------------------------- por SDR
    por_sdr = {}
    for x in await varios(f"""
        SELECT coalesce(l.sdr_nome, '(sem SDR)') nome, count(*) entradas FROM crm_leads l
        WHERE l.registrado_em >= :de AND l.registrado_em < :ate AND {LF} GROUP BY 1"""):
        por_sdr[x["nome"]] = {"nome": x["nome"], "entradas": x["entradas"], "agendadas": 0, "vendas": 0, "valor": 0.0}
    vazio = lambda n: {"nome": n, "entradas": 0, "agendadas": 0, "vendas": 0, "valor": 0.0}
    for x in await varios(f"""
        SELECT coalesce(r.sdr_nome, '(sem SDR)') nome, count(DISTINCT r.lead_id) n FROM {REUNIOES_SQL} r
        WHERE r.criada_em >= :de AND r.criada_em < :ate AND {RF} GROUP BY 1"""):
        por_sdr.setdefault(x["nome"], vazio(x["nome"]))["agendadas"] += x["n"]
    for x in await varios(f"""
        SELECT coalesce(v.sdr_nome, '(sem SDR)') nome, count(*) n, coalesce(sum(v.valor),0) valor
        FROM crm_vendas v WHERE v.data >= :de AND v.data < :ate AND {VF} GROUP BY 1"""):
        s = por_sdr.setdefault(x["nome"], vazio(x["nome"]))
        s["vendas"] += x["n"]; s["valor"] += _f(x["valor"])

    # ---------------------------------------------------------------- por curso
    por_curso = await varios(f"""
        SELECT l.sub_origem, count(*) entradas,
               count(*) FILTER (WHERE EXISTS (SELECT 1 FROM {REUNIOES_SQL} r WHERE r.lead_id = l.id)) agendaram,
               count(*) FILTER (WHERE EXISTS (SELECT 1 FROM crm_vendas v WHERE v.lead_id = l.id)) compraram
        FROM crm_leads l WHERE l.registrado_em >= :de AND l.registrado_em < :ate AND {LF}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 30""")
    for c in por_curso:
        c["curso"] = curso_de(c["sub_origem"])

    por_origem = await varios(f"""
        SELECT coalesce(l.origem, '(sem origem)') origem, count(*) entradas,
               count(*) FILTER (WHERE EXISTS (SELECT 1 FROM crm_vendas v WHERE v.lead_id = l.id)) compraram
        FROM crm_leads l WHERE l.registrado_em >= :de AND l.registrado_em < :ate AND {LF}
        GROUP BY 1 ORDER BY 2 DESC LIMIT 15""")

    # ---------------------------------------------------------------- funil da coorte
    coorte = await um(f"""
        WITH c AS (SELECT l.id, l.telefone_chave FROM crm_leads l
                   WHERE l.registrado_em >= :de AND l.registrado_em < :ate AND {LF}),
        resp AS (SELECT DISTINCT {CH_MSG} ch FROM messages m
                 WHERE m.direction = 'inbound' AND m.timestamp >= :de)
        SELECT count(*) entradas,
          count(*) FILTER (WHERE c.telefone_chave IN (SELECT ch FROM resp)
                           OR EXISTS (SELECT 1 FROM crm_atividades a WHERE a.lead_id = c.id AND a.resultado = 'atendeu')
                           OR EXISTS (SELECT 1 FROM crm_reunioes r WHERE r.lead_id = c.id)) atendidos,
          count(*) FILTER (WHERE EXISTS (SELECT 1 FROM {REUNIOES_SQL} r WHERE r.lead_id = c.id)) agendaram,
          count(*) FILTER (WHERE EXISTS (SELECT 1 FROM {REUNIOES_SQL} r WHERE r.lead_id = c.id AND r.tipo = 'Concluido')) compareceram,
          count(*) FILTER (WHERE EXISTS (SELECT 1 FROM crm_vendas v WHERE v.lead_id = c.id)) compraram
        FROM c""")

    etapas = []
    if funil_id:
        etapas = await varios(f"""
            SELECT e.nome, e.posicao, e.tipo, count(l.id) n
            FROM crm_etapas e LEFT JOIN crm_leads l ON trim(l.etapa) = trim(e.nome) AND l.funil_id = e.funil_id
                 AND l.registrado_em >= :de AND l.registrado_em < :ate AND {LF}
            WHERE e.funil_id = :funil AND e.ativo GROUP BY 1, 2, 3 ORDER BY 2""")

    return {"periodo": {"de": de.isoformat(), "ate": ate.isoformat()}, "kpis": kpis, "dias": dias,
            "consultoras": sorted(por_cons.values(), key=lambda c: -c["realizadas"]),
            "sdrs": sorted(por_sdr.values(), key=lambda s: -s["entradas"]),
            "cursos": por_curso, "origens": por_origem, "coorte": dict(coorte), "etapas": etapas}
