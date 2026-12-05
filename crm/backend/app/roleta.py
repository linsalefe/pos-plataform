"""Roleta de SDR para leads que entram SÓ pelo CRM (sem passar pela Exact).

Lead que vem da Exact já chega com o SDR que a Exact escolheu. Lead nativo (id >= 9e9:
a Exact falhou, ou outra fonte via /api/entrada/lead) não tem ninguém: a roleta escolhe.

Quem participa é configurado em Configurações (tabela crm_roleta, por login do Hub).
Escolha: entre os ativos, quem recebeu há mais tempo (rodízio), respeitando o peso:
peso 2 recebe duas vezes seguidas antes de passar a vez. O escolhido vira o
`responsavel_user_id` do lead e o nome aparece como SDR.
"""
from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .auth import Usuario, so_admin
from .db import get_db
from .util import agora_sp

ID_NATIVO_MIN = 9_000_000_000

MIGRACOES = [
    """CREATE TABLE IF NOT EXISTS crm_roleta (
         user_id integer PRIMARY KEY, ativo boolean NOT NULL DEFAULT true,
         peso integer NOT NULL DEFAULT 1, seguidos integer NOT NULL DEFAULT 0,
         ultimo_em timestamp, recebidos integer NOT NULL DEFAULT 0)""",
    # primeira vez: entra quem já é SDR no Hub (hoje a Exact manda tudo para o SDR)
    """INSERT INTO crm_roleta (user_id)
       SELECT id FROM users WHERE is_active AND papel = 'sdr'
         AND NOT EXISTS (SELECT 1 FROM crm_roleta) ON CONFLICT DO NOTHING""",
]

r = APIRouter(prefix="/api/config/roleta")


async def escolher(db) -> tuple[int, str] | None:
    """Próximo da vez (trava a linha para dois cadastros simultâneos não pegarem o mesmo)."""
    linha = (await db.execute(text("""
        SELECT r.user_id, u.name, r.peso, r.seguidos FROM crm_roleta r JOIN users u ON u.id = r.user_id
        WHERE r.ativo AND u.is_active
        ORDER BY (r.seguidos > 0 AND r.seguidos < r.peso) DESC, r.ultimo_em NULLS FIRST, r.user_id
        LIMIT 1 FOR UPDATE OF r"""))).first()
    if not linha:
        return None
    uid, nome, peso, seguidos = linha
    seguidos = seguidos + 1 if seguidos < peso else 1
    await db.execute(text("""
        UPDATE crm_roleta SET seguidos = CASE WHEN user_id = :u THEN :s ELSE 0 END,
               ultimo_em = CASE WHEN user_id = :u THEN :a ELSE ultimo_em END,
               recebidos = recebidos + CASE WHEN user_id = :u THEN 1 ELSE 0 END"""),
        {"u": uid, "s": seguidos, "a": agora_sp()})
    return uid, nome


async def distribuir(db, lead_id: int) -> str | None:
    """Dá um SDR ao lead se ele ainda não tem. Não faz commit."""
    tem = (await db.execute(text("SELECT responsavel_user_id FROM crm_leads WHERE id = :id"), {"id": lead_id})).scalar()
    if tem:
        return None
    esc = await escolher(db)
    if not esc:
        return None
    uid, nome = esc
    await db.execute(text("""UPDATE crm_leads SET responsavel_user_id = :u, sdr_nome = coalesce(sdr_nome, :n)
                             WHERE id = :id"""), {"u": uid, "n": nome, "id": lead_id})
    await db.execute(text("""
        INSERT INTO crm_atividades (lead_id, tipo, descricao, usuario_nome, criado_em, exact_timeline)
        VALUES (:l, 'nota', :d, 'Roleta', :a, false)"""),
        {"l": lead_id, "d": f"Lead distribuído para {nome} pela roleta de SDR", "a": agora_sp()})
    return nome


# ---------------------------------------------------------------- config
@r.get("")
async def ver(db: AsyncSession = Depends(get_db), u: Usuario = Depends(so_admin)):
    membros = [dict(x) for x in (await db.execute(text("""
        SELECT u.id user_id, u.name nome, u.papel, coalesce(r.ativo, false) ativo, coalesce(r.peso, 1) peso,
               coalesce(r.recebidos, 0) recebidos, r.ultimo_em
        FROM users u LEFT JOIN crm_roleta r ON r.user_id = u.id
        WHERE u.is_active ORDER BY coalesce(r.ativo, false) DESC, u.name"""))).mappings().all()]
    sem = (await db.execute(text("SELECT count(*) FROM crm_leads WHERE id >= :m AND responsavel_user_id IS NULL"),
                            {"m": ID_NATIVO_MIN})).scalar()
    return {"membros": membros, "sem_sdr": sem}


class Membro(BaseModel):
    ativo: bool | None = None
    peso: int | None = None


@r.put("/{user_id}")
async def salvar(user_id: int, dados: Membro, db: AsyncSession = Depends(get_db), u: Usuario = Depends(so_admin)):
    if dados.peso is not None and not 1 <= dados.peso <= 5:
        raise HTTPException(400, "Peso de 1 a 5")
    await db.execute(text("""
        INSERT INTO crm_roleta (user_id, ativo, peso) VALUES (:u, coalesce(:a, true), coalesce(:p, 1))
        ON CONFLICT (user_id) DO UPDATE SET ativo = coalesce(:a, crm_roleta.ativo), peso = coalesce(:p, crm_roleta.peso)"""),
        {"u": user_id, "a": dados.ativo, "p": dados.peso})
    await db.commit()
    return {"ok": True}


@r.post("/distribuir")
async def distribuir_pendentes(db: AsyncSession = Depends(get_db), u: Usuario = Depends(so_admin)):
    """Distribui os leads do CRM que ficaram sem SDR (ex.: roleta estava vazia)."""
    ids = [x for (x,) in (await db.execute(text(
        "SELECT id FROM crm_leads WHERE id >= :m AND responsavel_user_id IS NULL ORDER BY registrado_em"),
        {"m": ID_NATIVO_MIN})).all()]
    n = 0
    for lid in ids:
        if await distribuir(db, lid):
            n += 1
    await db.commit()
    return {"ok": True, "distribuidos": n, "pendentes": len(ids) - n}
