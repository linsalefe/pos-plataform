from sqlalchemy.ext.asyncio import AsyncSession, async_sessionmaker, create_async_engine

from .config import get_settings

settings = get_settings()

# Pool pequeno de propósito: o Postgres é dividido com o Hub (pool de 40) num servidor de 2 GB.
engine = create_async_engine(settings.DATABASE_URL, pool_size=5, max_overflow=5,
                             pool_pre_ping=True, pool_recycle=1800)
Sessao = async_sessionmaker(engine, class_=AsyncSession, expire_on_commit=False)


async def get_db():
    async with Sessao() as s:
        yield s
