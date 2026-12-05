"""Relógio, telefone e textos. Pequeno e sem dependências do resto do app."""
import re
from datetime import datetime, timedelta, timezone
from zoneinfo import ZoneInfo

SP = ZoneInfo("America/Sao_Paulo")


def agora_sp() -> datetime:
    return datetime.now(SP).replace(tzinfo=None)


def _fracao6(s: str) -> str:
    """A Exact manda de 1 a 7 casas de fração; o fromisoformat do Python 3.10 só aceita 3 ou 6."""
    return re.sub(r"\.(\d+)", lambda m: "." + (m.group(1) + "000000")[:6], s, count=1)


def utc_para_sp(valor: str | None) -> datetime | None:
    """'2026-12-05T12:18:14.8346456Z' (UTC) -> datetime naive em SP."""
    if not valor:
        return None
    s = valor.strip().replace("Z", "+00:00")
    s = _fracao6(s)
    try:
        dt = datetime.fromisoformat(s)
    except ValueError:
        return None
    if dt.tzinfo is None:
        dt = dt.replace(tzinfo=timezone.utc)
    return dt.astimezone(SP).replace(tzinfo=None)


def parede(valor: str | None) -> datetime | None:
    """Hora de parede da Exact ('2026-12-07T17:00:00.0000000', sem fuso) -> naive."""
    if not valor:
        return None
    s = _fracao6(valor.strip().replace("Z", ""))
    try:
        return datetime.fromisoformat(s).replace(tzinfo=None)
    except ValueError:
        return None


def digitos(v: str | None) -> str:
    return re.sub(r"\D", "", v or "")


def chave_telefone(bruto: str | None) -> str:
    """Igual a `app/telefone.chave_telefone` do Hub: DDD + últimos 8 dígitos. '' não casa."""
    d = digitos(bruto)
    if d.startswith("55") and len(d) in (12, 13):
        d = d[2:]
    return d[:2] + d[-8:] if len(d) in (10, 11) else ""


def chave_sql(col: str) -> str:
    """O mesmo que `chave_telefone`, em SQL (espelho de `relatorios.chave_sql` do Hub)."""
    d = rf"regexp_replace(coalesce({col},''),'\D','','g')"
    dd = f"(CASE WHEN {d} LIKE '55%' AND length({d}) IN (12,13) THEN substr({d},3) ELSE {d} END)"
    return f"(CASE WHEN length({dd}) IN (10,11) THEN substr({dd},1,2)||right({dd},8) ELSE '' END)"


def tipo_etapa(nome: str | None) -> str:
    n = (nome or "").strip().lower()
    if n.startswith("vendid") or n == "vendido":
        return "ganho"
    if n.startswith("descartad"):
        return "perdido"
    return "aberta"


# Nome de curso legível a partir do subSource da Exact ("PosBoasPraticasEAD", "Pos TEA V3").
def curso_de(sub_origem: str | None) -> str:
    s = (sub_origem or "").strip()
    if not s:
        return "Sem curso"
    s = re.sub(r"(?<=[a-z])(?=[A-Z])", " ", s)
    s = re.sub(r"^(pos|Pos|POS)\s*", "Pós ", s)
    return s[:80]


def dia(d: datetime) -> str:
    return d.strftime("%Y-%m-%d")


def inicio_do_dia(d: datetime) -> datetime:
    return d.replace(hour=0, minute=0, second=0, microsecond=0)


def mais_dias(d: datetime, n: int) -> datetime:
    return d + timedelta(days=n)


# Status "de verdade" da reunião: a Exact marca muito no-show como Cancelada; o Hub registra o
# no-show em reuniao_status.noshow_em (régua de confirmação). Use no lugar de crm_reunioes.
REUNIOES_SQL = """(SELECT r0.id, r0.lead_id, r0.lead_nome, r0.modalidade, r0.inicio, r0.fim,
       r0.consultora_email, r0.consultora_nome, r0.sdr_email, r0.sdr_nome, r0.criada_em,
       r0.descricao, r0.link, r0.tipo AS tipo_exact,
       CASE WHEN r0.tipo = 'Concluido' THEN 'Concluido'
            WHEN r0.tipo = 'NaoOcorreu' OR rs0.noshow_em IS NOT NULL THEN 'NaoOcorreu'
            ELSE r0.tipo END AS tipo,
       rs0.confirmado_em, rs0.noshow_em, rs0.cancelado_em
FROM crm_reunioes r0 LEFT JOIN reuniao_status rs0 ON rs0.meeting_id = r0.id)"""
