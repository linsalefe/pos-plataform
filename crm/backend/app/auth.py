"""Login do CRM = login do Hub. Mesma tabela `users`, mesmo bcrypt, mesmo JWT_SECRET.

O token tem o mesmo formato do Hub ({"sub": id, "role": ...}), então quem está logado num
entra no outro com o mesmo token. Só usuário ativo entra.
"""
from datetime import datetime, timedelta, timezone

import bcrypt
import jwt
from fastapi import Depends, HTTPException
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from pydantic import BaseModel
from sqlalchemy import text
from sqlalchemy.ext.asyncio import AsyncSession

from .config import get_settings
from .db import get_db

settings = get_settings()
_bearer = HTTPBearer(auto_error=False)


class Usuario(BaseModel):
    id: int
    nome: str
    email: str
    role: str
    papel: str
    vendedor_id: int | None = None
    vendedor_email: str | None = None

    @property
    def admin(self) -> bool:
        return self.role == "admin"


def criar_token(user_id: int, role: str) -> str:
    exp = datetime.now(timezone.utc) + timedelta(hours=settings.JWT_HORAS)
    return jwt.encode({"sub": str(user_id), "role": role, "exp": exp},
                      settings.JWT_SECRET, algorithm="HS256")


async def _carregar(db: AsyncSession, where: str, valor) -> dict | None:
    r = await db.execute(text(f"""
        SELECT u.id, u.name, u.email, u.role, u.papel, u.is_active, u.password_hash,
               v.id AS vendedor_id, v.email AS vendedor_email
        FROM users u LEFT JOIN crm_vendedores v ON v.user_id = u.id
        WHERE {where}
        ORDER BY v.ativo DESC NULLS LAST LIMIT 1
    """), {"v": valor})
    return r.mappings().first()


def _usuario(row) -> Usuario:
    return Usuario(id=row["id"], nome=row["name"], email=row["email"], role=row["role"],
                   papel=row["papel"] or "outro", vendedor_id=row["vendedor_id"],
                   vendedor_email=row["vendedor_email"])


async def login(db: AsyncSession, email: str, senha: str) -> tuple[str, Usuario]:
    row = await _carregar(db, "lower(u.email) = lower(:v)", email.strip())
    if not row or not row["is_active"] or not bcrypt.checkpw(senha.encode(), row["password_hash"].encode()):
        raise HTTPException(401, "E-mail ou senha incorretos")
    return criar_token(row["id"], row["role"]), _usuario(row)


async def usuario_atual(cred: HTTPAuthorizationCredentials = Depends(_bearer),
                        db: AsyncSession = Depends(get_db)) -> Usuario:
    if not cred:
        raise HTTPException(401, "Faça login")
    try:
        payload = jwt.decode(cred.credentials, settings.JWT_SECRET, algorithms=["HS256"])
        uid = int(payload["sub"])
    except Exception:
        raise HTTPException(401, "Sessão expirada. Entre de novo.")
    row = await _carregar(db, "u.id = :v", uid)
    if not row or not row["is_active"]:
        raise HTTPException(401, "Usuário inativo")
    return _usuario(row)


async def so_admin(u: Usuario = Depends(usuario_atual)) -> Usuario:
    if not u.admin:
        raise HTTPException(403, "Só administradores")
    return u
