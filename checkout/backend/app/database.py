import uuid
from datetime import datetime, timezone

from sqlalchemy import Column, DateTime, Integer, String, Text, create_engine
from sqlalchemy.orm import declarative_base, sessionmaker

from .config import get_settings

settings = get_settings()

connect_args = {"check_same_thread": False} if settings.DATABASE_URL.startswith("sqlite") else {}
engine = create_engine(settings.DATABASE_URL, connect_args=connect_args)
SessionLocal = sessionmaker(bind=engine, autoflush=False, autocommit=False)
Base = declarative_base()


def _uuid() -> str:
    return str(uuid.uuid4())


def _now() -> datetime:
    return datetime.now(timezone.utc)


class Order(Base):
    """Pedido de matrícula. NUNCA armazenamos número de cartão ou CVV."""

    __tablename__ = "orders"

    id = Column(String(36), primary_key=True, default=_uuid)
    created_at = Column(DateTime, default=_now)
    updated_at = Column(DateTime, default=_now, onupdate=_now)

    # Comprador
    customer_name = Column(String(200), nullable=False)
    customer_email = Column(String(200), nullable=False)
    customer_cpf = Column(String(14), nullable=False)
    customer_phone = Column(String(20), nullable=False)

    # Plano: "avista_pix" | "avista_card" | "recorrencia"
    plan = Column(String(30), nullable=False)
    amount_cents = Column(Integer, nullable=False)

    # Cielo
    cielo_payment_id = Column(String(64), index=True)
    cielo_recurrent_id = Column(String(64), index=True)
    cielo_status = Column(Integer)          # Payment.Status numérico da Cielo
    cielo_return_code = Column(String(10))
    cielo_return_message = Column(String(200))
    status = Column(String(30), default="created")  # created|authorized|confirmed|denied|pending|canceled|error

    # Cartão — apenas metadados seguros
    card_brand = Column(String(20))
    card_last4 = Column(String(4))

    # Pix
    pix_qr_string = Column(Text)

    environment = Column(String(12), default=lambda: settings.ambiente)
    utm_source = Column(String(120))
    utm_campaign = Column(String(120))


def init_db() -> None:
    Base.metadata.create_all(bind=engine)


def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
