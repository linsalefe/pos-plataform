"""Lead repetido: /lead e /agendar sem leadId reaproveitam o lead recente (30/11/2026).

    cd backend && venv/bin/python test_lead_repetido.py

Escrito e NÃO executado na sprint de 30/11 (FIX_GRADE_40MIN_DUPLICIDADE). Offline: a Exact,
o RD, o agente e a trava são mockados, o banco é dublê e as rotas rodam num app mínimo via
ASGITransport. Nada é criado na Exact.

   1. predicado: todas as grafias do telefone, mesmo subSource, lead_id preenchido, passo
      fora de falhou/iniciado/recusado, created_at nas últimas 24 h, o mais recente
   2. grafia diferente (com 55, sem o 9º dígito) monta o mesmo IN
   3. janela: env 0 desliga (nem consulta), inválido cai em 24 com aviso, 6 vira 6 h
   4. /lead repetido: mesmo lead_id, sem LeadsAdd, sem RD, linha recusado/lead_repetido
      sem lead_id e com o lead no `erro`
   5. /lead sem anterior (subSource diferente, fora da janela, linha falhou): cria
   6. /lead com origem inválida: 400 de sempre, sem consultar repetição
   7. /agendar sem leadId com anterior: fluxo.agendar recebe o lead_id reaproveitado
   8. /agendar: reaproveitado sumiu da Exact -> uma nova chamada SEM lead_id, 200
   9. /agendar com leadId do visitante inexistente: 404 de sempre, sem retry nem consulta
  10. fluxo.agendar e cadastrar_lead_sem_agendar não conhecem a regra (agente, remarcação)
"""
import asyncio
import inspect
import io
import os
from contextlib import redirect_stdout
from datetime import datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

import httpx
from fastapi import FastAPI
from fastapi.exceptions import RequestValidationError

from app import rd_outbox
from app.agendamento import agendar as fluxo
from app.agendamento import client, rastro, routes, trava
from app.agendamento.grade import Slot
from app.agendamento.horarios import agora_sp
from app.database import get_db
from app.models import PASSO_LEAD_CRIADO, PASSO_RECUSADO, Agendamento
from app.telefone import formas_gravadas

for _v in ("AGENDAMENTO_CONSULTORAS", "AGENDAMENTO_CONSULTORAS_PATH",
           "AGENDAMENTO_SUBSOURCES", "AGENDAMENTO_SUBSOURCE_PADRAO",
           "AGENDAMENTO_ORIGEM_ALIASES", "AGENDAMENTO_LEAD_REPETIDO_HORAS"):
    os.environ.pop(_v, None)
os.environ["AGENDAMENTO_SUBSOURCES"] = "PosMulheridades,Pos Direitos Humanos T4"
os.environ["AGENDAMENTO_SUBSOURCE_PADRAO"] = "PosMulheridades"

TELEFONE = "14998342075"
ORIGEM = "Pos Direitos Humanos T4"
LEAD = 53886906

_ip_seq = 0


def _novo_ip() -> str:
    global _ip_seq
    _ip_seq += 1
    return f"198.51.100.{_ip_seq}"


def checa(rotulo, obtido, esperado):
    assert obtido == esperado, f"{rotulo}: esperado {esperado!r}, obtido {obtido!r}"


def _anterior(**extra) -> Agendamento:
    base = dict(id=2131, nome="Isa (teste)", telefone=TELEFONE, sub_source=ORIGEM,
                lead_id=LEAD, passo=PASSO_LEAD_CRIADO,
                created_at=agora_sp() - timedelta(seconds=40))
    base.update(extra)
    return Agendamento(**base)


class _DbFalso:
    """Dublê de AsyncSession. `anterior` é o que a consulta de lead recente devolve."""

    def __init__(self, *, anterior=None):
        self.adicionados = []
        self.statements = []
        self._anterior = anterior
        self._proximo_id = 9000

    async def execute(self, stmt, *a, **k):
        self.statements.append(stmt)
        res = MagicMock()
        res.scalar_one_or_none.return_value = self._anterior
        return res

    def add(self, obj):
        if getattr(obj, "id", None) is None:
            obj.id = self._proximo_id
            self._proximo_id += 1
        self.adicionados.append(obj)

    async def commit(self):
        pass

    async def rollback(self):
        pass

    def recusados(self):
        return [o for o in self.adicionados
                if isinstance(o, Agendamento) and o.passo == PASSO_RECUSADO]


def _app(db) -> FastAPI:
    app = FastAPI()
    app.include_router(routes.router)
    app.add_exception_handler(RequestValidationError, routes.validacao_recusada)

    async def _db():
        yield db
    app.dependency_overrides[get_db] = _db
    return app


async def _post(db, caminho, corpo):
    saida = io.StringIO()
    transporte = httpx.ASGITransport(app=_app(db))
    async with httpx.AsyncClient(transport=transporte, base_url="http://teste") as c:
        with redirect_stdout(saida):
            r = await c.post(caminho, json=corpo, headers={"x-forwarded-for": _novo_ip()})
    return r, saida.getvalue()


def _corpo(**extra):
    base = {"nome": "Isa (teste)", "email": "isa@example.com", "telefone": "(14) 99834-2075",
            "origem": ORIGEM}
    base.update(extra)
    return base


def _resultado(lead_id: int) -> fluxo.Resultado:
    inicio = agora_sp().replace(microsecond=0, second=0) + timedelta(days=1)
    return fluxo.Resultado(agendamento_id=9100, lead_id=lead_id, box_id=1,
                           slot=Slot(inicio=inicio, fim=inicio + timedelta(minutes=40)),
                           meeting_id=None, consultora_email="comercial@cenatcursos.com.br",
                           consultora_nome="Victória Amorim")


class _Mocks:
    """Sem trava (nenhuma reunião) e com toda escrita externa vigiada."""

    def __init__(self, *, agendar=None, cadastrar=None):
        self.agendar = agendar or AsyncMock(return_value=_resultado(LEAD))
        self.cadastrar = cadastrar or AsyncMock(return_value=77777777)
        self.criar_lead = AsyncMock(side_effect=AssertionError("LeadsAdd chamado"))
        self.rd = AsyncMock(side_effect=AssertionError("fila do RD chamada"))

    def __enter__(self):
        self._p = [patch.object(trava, "reuniao_vigente_futura", AsyncMock(return_value=None)),
                   patch.object(fluxo, "agendar", self.agendar),
                   patch.object(fluxo, "cadastrar_lead_sem_agendar", self.cadastrar),
                   patch.object(client, "criar_lead", self.criar_lead),
                   patch.object(rd_outbox, "enfileirar", self.rd)]
        for p in self._p:
            p.start()
        return self

    def __exit__(self, *exc):
        for p in self._p:
            p.stop()


def _params(stmt) -> tuple[str, dict]:
    comp = stmt.compile()
    return str(comp), comp.params


def _valores_lista(params: dict) -> list:
    return [v for v in params.values() if isinstance(v, (list, tuple))]


# ==========================================================================================

async def caso_1_predicado():
    db = _DbFalso(anterior=_anterior())
    achado = await fluxo.lead_recente(db, TELEFONE, ORIGEM)
    checa("devolve a linha", achado.lead_id, LEAD)
    sql, params = _params(db.statements[0])
    for trecho in ("agendamentos.telefone IN", "agendamentos.sub_source =",
                   "agendamentos.lead_id IS NOT NULL", "agendamentos.passo NOT IN",
                   "agendamentos.created_at >=", "ORDER BY agendamentos.created_at DESC"):
        assert trecho in sql, f"predicado sem {trecho!r}: {sql}"
    listas = _valores_lista(params)
    assert any(set(formas_gravadas(TELEFONE)) == set(l) for l in listas), listas
    assert any({"falhou", "iniciado", "recusado"} == set(l) for l in listas), listas
    checa("subSource", params["sub_source_1"], ORIGEM)
    corte = params["created_at_1"]
    esperado = agora_sp() - timedelta(hours=24)
    assert abs((corte - esperado).total_seconds()) < 5, corte
    print("  1. predicado: grafias, subSource, lead, passo válido, 24 h, mais recente")


async def caso_2_grafias():
    for t in ("5514998342075", "1498342075"):
        db = _DbFalso()
        await fluxo.lead_recente(db, t, ORIGEM)
        listas = _valores_lista(_params(db.statements[0])[1])
        assert TELEFONE in {x for l in listas for x in l}, (t, listas)
    print("  2. com 55 e sem o 9º dígito: o IN alcança a grafia gravada")


async def caso_3_janela():
    try:
        os.environ["AGENDAMENTO_LEAD_REPETIDO_HORAS"] = "0"
        db = _DbFalso(anterior=_anterior())
        checa("0 desliga", await fluxo.lead_recente(db, TELEFONE, ORIGEM), None)
        checa("nem consulta", db.statements, [])

        os.environ["AGENDAMENTO_LEAD_REPETIDO_HORAS"] = "abc"
        saida = io.StringIO()
        with redirect_stdout(saida):
            checa("inválido -> 24 h", fluxo.janela_lead_repetido(), timedelta(hours=24))
        assert "⚠️" in saida.getvalue(), saida.getvalue()

        os.environ["AGENDAMENTO_LEAD_REPETIDO_HORAS"] = "-3"
        with redirect_stdout(io.StringIO()):
            checa("negativo -> 24 h", fluxo.janela_lead_repetido(), timedelta(hours=24))

        os.environ["AGENDAMENTO_LEAD_REPETIDO_HORAS"] = "6"
        db = _DbFalso()
        await fluxo.lead_recente(db, TELEFONE, ORIGEM)
        corte = _params(db.statements[0])[1]["created_at_1"]
        assert abs((corte - (agora_sp() - timedelta(hours=6))).total_seconds()) < 5, corte
    finally:
        os.environ.pop("AGENDAMENTO_LEAD_REPETIDO_HORAS", None)
    print("  3. janela: 0 desliga, inválido cai em 24, 6 vira 6 h")


async def caso_4_lead_repetido():
    db = _DbFalso(anterior=_anterior())
    with _Mocks() as m:
        r, log = await _post(db, "/api/agendamento/lead", _corpo())
    checa("status", r.status_code, 200)
    d = r.json()
    checa("mesmo lead", d["lead_id"], LEAD)
    checa("ok", d["ok"], True)
    assert d["aviso"], d
    m.cadastrar.assert_not_called()
    m.criar_lead.assert_not_called()
    m.rd.assert_not_called()
    rec = db.recusados()
    checa("uma linha recusado", len(rec), 1)
    checa("motivo", rec[0].motivo_recusa, rastro.LEAD_REPETIDO)
    checa("recusado sem lead_id", rec[0].lead_id, None)
    assert str(LEAD) in (rec[0].erro or ""), rec[0].erro
    assert "#2131" in (rec[0].erro or ""), rec[0].erro
    assert f"motivo={rastro.LEAD_REPETIDO}" in log or rastro.LEAD_REPETIDO in log, log
    print("  4. /lead repetido: mesmo lead, sem LeadsAdd/RD, rastro lead_repetido")


async def caso_5_lead_sem_anterior():
    # O banco devolve None para subSource diferente, fora da janela e linha `falhou` (o
    # predicado do caso 1 garante); aqui basta provar que None cria.
    db = _DbFalso(anterior=None)
    with _Mocks() as m:
        r, _ = await _post(db, "/api/agendamento/lead",
                           _corpo(origem="PosMulheridades"))
    checa("status", r.status_code, 200)
    checa("lead novo", r.json()["lead_id"], 77777777)
    m.cadastrar.assert_awaited_once()
    checa("consultou com o subSource dele",
          _params(db.statements[0])[1]["sub_source_1"], "PosMulheridades")
    checa("sem recusado", db.recusados(), [])
    print("  5. /lead sem anterior (outra pós, fora da janela, falhou): cria")


async def caso_6_lead_origem_invalida():
    db = _DbFalso(anterior=_anterior())
    with _Mocks() as m:
        r, _ = await _post(db, "/api/agendamento/lead", _corpo(origem="Pos Inventada"))
    checa("status", r.status_code, 400)
    m.cadastrar.assert_not_called()
    checa("não consultou repetição", db.statements, [])
    checa("motivo", db.recusados()[0].motivo_recusa, rastro.ORIGEM_NAO_PERMITIDA)
    print("  6. /lead com origem inválida: 400 de sempre")


async def caso_7_agendar_reaproveita():
    db = _DbFalso(anterior=_anterior())
    with _Mocks() as m:
        r, log = await _post(db, "/api/agendamento/agendar",
                             _corpo(slot="2026-12-03T10:00:00"))
    checa("status", r.status_code, 200)
    checa("lead reaproveitado", r.json()["lead_id"], LEAD)
    m.agendar.assert_awaited_once()
    checa("lead_id passado ao fluxo", m.agendar.await_args.kwargs["lead_id"], LEAD)
    assert "↪️ /agendar: reaproveitando lead" in log, log
    print("  7. /agendar sem leadId: reaproveita o lead recente")


async def caso_8_reaproveitado_sumiu():
    agendar = AsyncMock(side_effect=[fluxo.LeadNaoEncontrado("lead sumiu"),
                                     _resultado(88888888)])
    db = _DbFalso(anterior=_anterior())
    with _Mocks(agendar=agendar):
        r, log = await _post(db, "/api/agendamento/agendar",
                             _corpo(slot="2026-12-03T10:00:00"))
    checa("status", r.status_code, 200)
    checa("lead novo", r.json()["lead_id"], 88888888)
    checa("duas chamadas", agendar.await_count, 2)
    checa("1ª com o reaproveitado", agendar.await_args_list[0].kwargs["lead_id"], LEAD)
    checa("2ª sem lead", agendar.await_args_list[1].kwargs["lead_id"], None)
    assert "não existe mais na Exact" in log, log
    print("  8. reaproveitado sumiu: uma nova tentativa sem lead_id")


async def caso_9_leadid_do_visitante():
    agendar = AsyncMock(side_effect=fluxo.LeadNaoEncontrado("lead não encontrado"))
    db = _DbFalso(anterior=_anterior())
    with _Mocks(agendar=agendar):
        r, _ = await _post(db, "/api/agendamento/agendar",
                           _corpo(slot="2026-12-03T10:00:00", leadId=12345))
    checa("status", r.status_code, 404)
    checa("uma chamada só", agendar.await_count, 1)
    checa("não consultou repetição", db.statements, [])
    print("  9. leadId do visitante inexistente: 404 de sempre, sem retry")


def caso_10_fluxo_nao_conhece():
    for f in (fluxo.agendar, fluxo.cadastrar_lead_sem_agendar):
        assert "lead_recente" not in inspect.getsource(f), f.__name__
    print("  10. fluxo.agendar e cadastrar_lead_sem_agendar não conhecem a regra")


async def main():
    for caso in (caso_1_predicado, caso_2_grafias, caso_3_janela, caso_4_lead_repetido,
                 caso_5_lead_sem_anterior, caso_6_lead_origem_invalida,
                 caso_7_agendar_reaproveita, caso_8_reaproveitado_sumiu,
                 caso_9_leadid_do_visitante):
        await caso()
    caso_10_fluxo_nao_conhece()
    print("\nTUDO OK")


if __name__ == "__main__":
    asyncio.run(main())
