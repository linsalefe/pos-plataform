"""Entrada de leads no CRM SEM depender da Exact.

Hoje a landing page (Hub) grava cada cadastro em `agendamentos` e só depois chama o
`LeadsAdd` da Exact. O CRM lê essa tabela (somente leitura, a cada 30 s) e cadastra o lead
aqui na hora, com os dados do formulário (e-mail e extras, que a Exact nem guarda em campo):

  * `agendamentos.lead_id` preenchido (a Exact criou): o lead do CRM usa o MESMO id, e o
    sync da Exact depois só completa (SDR, etc.). Nada duplica.
  * sem `lead_id` (a Exact falhou, ou um dia não existir mais): o CRM cria o lead com id
    próprio (>= ID_NATIVO_MIN). Se esse telefone aparecer depois na Exact, `trocar_id`
    funde os dois, levando atividades, tarefas e histórico para o id da Exact.

`POST /api/entrada/lead` (com o token ENTRADA_TOKEN) faz o mesmo para qualquer outra fonte:
outra LP, webhook do RD, formulário. É o caminho de quando a Exact for desligada.

Idempotência: `crm_entradas (fonte, ref)` é UNIQUE. Reprocessar não duplica nada.
"""
import asyncio
import logging
from datetime import datetime, timedelta

from sqlalchemy import text

from .config import get_settings
from .db import Sessao
from .util import agora_sp, chave_telefone, curso_de

log = logging.getLogger("crm.entrada")
settings = get_settings()

ID_NATIVO_MIN = 9_000_000_000
PASSOS_PRONTOS = ("lead_criado", "agendado", "falhou", "recusado")

MIGRACOES = [
    f"CREATE SEQUENCE IF NOT EXISTS crm_leads_nativo_seq START {ID_NATIVO_MIN + 1}",
    "ALTER TABLE crm_leads ADD COLUMN IF NOT EXISTS extras jsonb",
    """CREATE TABLE IF NOT EXISTS crm_entradas (
         id bigserial PRIMARY KEY, fonte varchar(30) NOT NULL, ref varchar(80) NOT NULL,
         lead_id bigint, resultado varchar(20) NOT NULL, recebido_em timestamp NOT NULL,
         payload jsonb, UNIQUE (fonte, ref))""",
    "CREATE INDEX IF NOT EXISTS ix_crm_entradas_lead ON crm_entradas (lead_id)",
]


async def trocar_id(db, de: int, para: int):
    """Funde o lead nativo `de` no id da Exact `para` (tudo que aponta para ele vai junto)."""
    for tabela in ("crm_atividades", "crm_tarefas", "crm_lead_etapas", "crm_entradas"):
        await db.execute(text(f"UPDATE {tabela} SET lead_id = :para WHERE lead_id = :de"), {"de": de, "para": para})
    await db.execute(text("UPDATE crm_leads SET id = :para WHERE id = :de"), {"de": de, "para": para})
    log.info("lead nativo %s fundido no lead da Exact %s", de, para)


async def nativo_do_telefone(db, chave: str, dias: int = 90) -> int | None:
    if not chave:
        return None
    return (await db.execute(text("""
        SELECT id FROM crm_leads WHERE telefone_chave = :ch AND id >= :min
          AND registrado_em > (now() AT TIME ZONE 'America/Sao_Paulo') - make_interval(days => :d)
        ORDER BY registrado_em DESC LIMIT 1"""), {"ch": chave, "min": ID_NATIVO_MIN, "d": dias})).scalar()


async def _primeira_etapa(db, funil_id: int) -> str:
    return (await db.execute(text("""
        SELECT trim(nome) FROM crm_etapas WHERE funil_id = :f AND ativo AND tipo = 'aberta'
        ORDER BY posicao LIMIT 1"""), {"f": funil_id})).scalar() or "Entrada"


async def receber(db, *, fonte: str, ref: str, nome: str, telefone: str, email: str | None = None,
                  sub_origem: str | None = None, origem: str | None = None, funil_id: int | None = None,
                  exact_id: int | None = None, extras: dict | None = None, em: datetime | None = None,
                  descricao: str | None = None, so_vincular: bool = False) -> dict:
    """Cadastra (ou vincula) um lead. Não faz commit: quem chama decide."""
    ja = (await db.execute(text("SELECT lead_id, resultado FROM crm_entradas WHERE fonte=:f AND ref=:r"),
                           {"f": fonte, "r": ref})).first()
    if ja:
        return {"lead_id": ja[0], "resultado": "repetido"}
    if isinstance(extras, str):   # jsonb chega como texto pelo asyncpg
        import json
        extras = json.loads(extras) if extras else None
    em = em or agora_sp()
    funil_id = funil_id or settings.FUNIL_PADRAO
    chave = chave_telefone(telefone)
    lead_id, resultado = None, None

    if exact_id:
        if (await db.execute(text("SELECT 1 FROM crm_leads WHERE id=:i"), {"i": exact_id})).scalar():
            lead_id, resultado = exact_id, "vinculado"
        else:
            nativo = await nativo_do_telefone(db, chave)
            if nativo:
                await trocar_id(db, nativo, exact_id)
                lead_id, resultado = exact_id, "vinculado"
    if lead_id is None and not exact_id and chave:
        lead_id = (await db.execute(text("""
            SELECT id FROM crm_leads WHERE telefone_chave = :ch ORDER BY registrado_em DESC NULLS LAST LIMIT 1"""),
            {"ch": chave})).scalar()
        resultado = "vinculado" if lead_id else None

    if lead_id is None:
        if so_vincular:
            await _registrar(db, fonte, ref, None, "ignorado", em, extras)
            return {"lead_id": None, "resultado": "ignorado"}
        lead_id = exact_id or (await db.execute(text("SELECT nextval('crm_leads_nativo_seq')"))).scalar()
        etapa = await _primeira_etapa(db, funil_id)
        await db.execute(text("""
            INSERT INTO crm_leads (id, nome, telefone1, telefone_chave, email, funil_id, etapa, etapa_desde,
                                   origem, sub_origem, registrado_em, atualizado_em, extras, dados, sincronizado_em)
            VALUES (:id, :nome, :tel, :ch, :email, :f, :etapa, :em, :origem, :sub, :em, :em,
                    CAST(:extras AS jsonb), CAST(:dados AS jsonb), :em)"""),
            {"id": lead_id, "nome": (nome or "").strip() or "(sem nome)", "tel": telefone, "ch": chave or None,
             "email": email, "f": funil_id, "etapa": etapa, "em": em, "origem": origem, "sub": sub_origem,
             "extras": _json(extras), "dados": _json({"entrada_crm": fonte})})
        if not exact_id:   # com id da Exact, o histórico de entrada vem de lá no sync
            nid = (await db.execute(text("SELECT coalesce(least(min(id), 0), 0) - 1 FROM crm_lead_etapas"))).scalar()
            await db.execute(text("""
                INSERT INTO crm_lead_etapas (id, lead_id, de, para, funil_de, funil_para, em, descarte, origem)
                VALUES (:id, :l, NULL, :para, NULL, :f, :em, false, 'crm')"""),
                {"id": nid, "l": lead_id, "para": etapa, "f": funil_id, "em": em})
        resultado = "criado_exact" if exact_id else "criado"
        if not exact_id:   # da Exact, o SDR vem de lá; nativo, a roleta escolhe
            from .roleta import distribuir
            await distribuir(db, lead_id)
    else:
        # lead que já existe: completa o que o formulário trouxe e a Exact não tem
        await db.execute(text("""
            UPDATE crm_leads SET email = coalesce(email, :email),
                   extras = CASE WHEN CAST(:extras AS jsonb) IS NULL THEN extras ELSE coalesce(extras, '{}'::jsonb) || CAST(:extras AS jsonb) END
            WHERE id = :id"""), {"id": lead_id, "email": email, "extras": _json(extras)})

    if descricao:
        await db.execute(text("""
            INSERT INTO crm_atividades (lead_id, tipo, descricao, usuario_nome, criado_em, exact_timeline)
            VALUES (:l, 'entrada', :d, :quem, :em, false)"""),
            {"l": lead_id, "d": descricao, "quem": "Landing page" if fonte == "lp_hub" else fonte, "em": em})
    await _registrar(db, fonte, ref, lead_id, resultado, em, extras)
    return {"lead_id": lead_id, "resultado": resultado}


def _json(v):
    import json
    return json.dumps(v, ensure_ascii=False) if v else None


async def _registrar(db, fonte, ref, lead_id, resultado, em, payload):
    await db.execute(text("""
        INSERT INTO crm_entradas (fonte, ref, lead_id, resultado, recebido_em, payload)
        VALUES (:f, :r, :l, :res, :em, CAST(:p AS jsonb)) ON CONFLICT (fonte, ref) DO NOTHING"""),
        {"f": fonte, "r": ref, "l": lead_id, "res": resultado, "em": em, "p": _json(payload)})


# ---------------------------------------------------------------- leitor da LP do Hub
_DESC = {
    "lead_criado": "Cadastrou-se na landing page",
    "agendado": "Agendou reunião pela landing page",
    "falhou": "Cadastrou-se na landing page (a Exact recusou: lead salvo só no CRM)",
    "recusado": "Tentou se cadastrar de novo na landing page",
}


async def ler_lp(db) -> int:
    cursor = int((await db.execute(text("SELECT coalesce(max(cursor::bigint), 0) FROM crm_sync WHERE recurso='entrada_lp'"))).scalar() or 0)
    linhas = (await db.execute(text("""
        SELECT id, nome, email, telefone, sub_source, lead_id, passo, motivo_recusa, extras, created_at,
               (passo = ANY(:prontos) OR created_at < (now() AT TIME ZONE 'America/Sao_Paulo') - interval '10 minutes') pronto
        FROM agendamentos WHERE id > :c ORDER BY id LIMIT 300"""), {"c": cursor, "prontos": list(PASSOS_PRONTOS)})).mappings().all()
    n = 0
    for a in linhas:
        if not a["pronto"]:
            break   # cadastro ainda em andamento: espera, sem pular (o cursor é sequencial)
        teste = (await db.execute(text("SELECT :n ~* '(^zz |\\mteste\\M)'"), {"n": a["nome"] or ""})).scalar()
        if not teste:
            curso = curso_de(a["sub_source"])
            desc = _DESC.get(a["passo"], "Cadastro na landing page") + f" · {curso}"
            if a["passo"] == "recusado" and a["motivo_recusa"]:
                desc += f" ({a['motivo_recusa'].replace('_', ' ')})"
            await receber(db, fonte="lp_hub", ref=f"agendamento:{a['id']}", nome=a["nome"], telefone=a["telefone"],
                          email=a["email"], sub_origem=a["sub_source"], origem="Landing Page",
                          exact_id=a["lead_id"], extras=a["extras"], em=a["created_at"], descricao=desc,
                          so_vincular=a["passo"] == "recusado")
            n += 1
        await db.execute(text("""
            INSERT INTO crm_sync (recurso, cursor, ultimo_fim, ok, itens) VALUES ('entrada_lp', :c, :agora, true, :n)
            ON CONFLICT (recurso) DO UPDATE SET cursor = :c, ultimo_fim = :agora, ok = true, itens = :n, erro = NULL"""),
            {"c": str(a["id"]), "agora": agora_sp(), "n": n})
        await db.commit()
    return n


async def laco():
    await asyncio.sleep(15)
    while True:
        try:
            async with Sessao() as db:
                n = await ler_lp(db)
                if n:
                    log.info("entrada LP: %d cadastro(s) processado(s)", n)
        except Exception as e:
            log.exception("entrada LP falhou")
            try:
                async with Sessao() as db:
                    await db.execute(text("""
                        INSERT INTO crm_sync (recurso, ok, erro, ultimo_fim) VALUES ('entrada_lp', false, :e, :a)
                        ON CONFLICT (recurso) DO UPDATE SET ok = false, erro = :e, ultimo_fim = :a"""),
                        {"e": str(e)[:1000], "a": agora_sp()})
                    await db.commit()
            except Exception:
                pass
        await asyncio.sleep(30)
