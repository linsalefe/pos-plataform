import re

from pydantic import BaseModel, EmailStr, Field, field_validator

from .config import get_settings

VALID_PLANS = {"avista_pix", "avista_card", "recorrencia"}
VALID_BRANDS = {"Visa", "Master", "Amex", "Elo", "Hipercard", "Diners"}


def only_digits(v: str) -> str:
    return re.sub(r"\D", "", v or "")


def luhn_ok(number: str) -> bool:
    digits = [int(d) for d in number]
    odd = digits[-1::-2]
    even = [sum(divmod(2 * d, 10)) for d in digits[-2::-2]]
    return (sum(odd) + sum(even)) % 10 == 0


class Customer(BaseModel):
    name: str = Field(min_length=5, max_length=200)
    email: EmailStr
    cpf: str
    phone: str
    utm_source: str | None = None
    utm_campaign: str | None = None

    @field_validator("cpf")
    @classmethod
    def cpf_valid(cls, v: str) -> str:
        d = only_digits(v)
        if len(d) != 11 or d == d[0] * 11:
            raise ValueError("CPF inválido")
        for i in (9, 10):
            s = sum(int(d[j]) * ((i + 1) - j) for j in range(i))
            r = (s * 10) % 11
            if r == 10:
                r = 0
            if r != int(d[i]):
                raise ValueError("CPF inválido")
        return d

    @field_validator("phone")
    @classmethod
    def phone_valid(cls, v: str) -> str:
        d = only_digits(v)
        if len(d) not in (10, 11):
            raise ValueError("Telefone inválido")
        return d


class CardData(BaseModel):
    number: str
    holder: str = Field(min_length=3, max_length=64)
    expiry: str  # "MM/YYYY"
    cvv: str
    brand: str

    @field_validator("number")
    @classmethod
    def card_valid(cls, v: str) -> str:
        d = only_digits(v)
        if not 13 <= len(d) <= 19:
            raise ValueError("Número de cartão inválido")
        # Luhn só em produção: os cartões de teste do sandbox Cielo
        # (ex.: 4024.0071.5376.3191) não obedecem mod10.
        if get_settings().CIELO_ENV == "production" and not luhn_ok(d):
            raise ValueError("Número de cartão inválido")
        return d

    @field_validator("expiry")
    @classmethod
    def expiry_valid(cls, v: str) -> str:
        m = re.fullmatch(r"(0[1-9]|1[0-2])/(\d{4})", v.strip())
        if not m:
            raise ValueError("Validade deve estar no formato MM/AAAA")
        return v.strip()

    @field_validator("cvv")
    @classmethod
    def cvv_valid(cls, v: str) -> str:
        d = only_digits(v)
        if len(d) not in (3, 4):
            raise ValueError("CVV inválido")
        return d

    @field_validator("brand")
    @classmethod
    def brand_valid(cls, v: str) -> str:
        if v not in VALID_BRANDS:
            raise ValueError("Bandeira não suportada")
        return v


class CardCheckoutRequest(BaseModel):
    customer: Customer
    plan: str  # "avista_card" | "recorrencia"
    card: CardData

    @field_validator("plan")
    @classmethod
    def plan_valid(cls, v: str) -> str:
        if v not in {"avista_card", "recorrencia"}:
            raise ValueError("Plano inválido para cartão")
        return v


class PixCheckoutRequest(BaseModel):
    customer: Customer


class WebhookNotification(BaseModel):
    PaymentId: str | None = None
    ChangeType: int | None = None
    RecurrentPaymentId: str | None = None
