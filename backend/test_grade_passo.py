"""Grade de 40 em 40, `passo_min` opcional e folga 0 (30/11/2026).

    cd backend && venv/bin/python test_grade_passo.py

Escrito e NÃO executado na sprint de 30/11 (FIX_GRADE_40MIN_DUPLICIDADE). Offline: a Exact e
o Google são mockados, o banco é dublê.

O QUE ESTE TESTE PROVA
  1. sem `passo_min`, o passo é a própria duração (comportamento de antes)
  2. padrão 40/40 em 10:00–19:00 dá 13 posições: 10:00, 10:40 … 18:00
  3. `passo_min: 20` com duração 40: posições sobrepostas a cada 20 min, todas de 40
  4. `passo_min` inválido (texto, 0, < 5, None) cai no padrão = duração, com aviso
  5. folga 0: o slot que termina exatamente no início de um bloco do Google, ou começa
     exatamente no fim dele, é oferecido; o que cruza o bloco não é
  6. consultoras.json de produção: contínuo seg–sex, sem almoço fixo. Amorim 10:00–19:00 (13
     posições), Rodrigues 09:00–18:30 (14 posições) desde 01/12/2026
"""
import asyncio
import io
import json
import os
from contextlib import redirect_stdout
from datetime import date, datetime, timedelta
from unittest.mock import AsyncMock, MagicMock, patch

from app.agendamento import client, consultoras as equipe_mod, disponibilidade, google_ocupado
from app.agendamento.grade import GRADE_PADRAO, Grade

# Hermético ao .env do servidor (ver o mesmo bloco em test_agendamento.py).
for _v in ("AGENDAMENTO_CONSULTORAS", "AGENDAMENTO_CONSULTORAS_PATH",
           "AGENDAMENTO_GRADE_JSON", "AGENDAMENTO_GRADE_PATH",
           "AGENDAMENTO_JANELA_DIAS", "AGENDAMENTO_FOLGA_MIN",
           "GOOGLE_GRADE_ENABLED", "GOOGLE_GRADE_LOG_ONLY"):
    os.environ.pop(_v, None)

falhas = []

# Quarta 02/12/2026 às 07:00: a antecedência de 2h deixa o dia inteiro a partir das 10:00.
AGORA = datetime(2026, 12, 2, 7, 0)
DIA = AGORA.date()


def checa(rotulo, obtido, esperado):
    ok = obtido == esperado
    print(f"  [{'ok' if ok else 'FALHOU'}] {rotulo}")
    if not ok:
        print(f"      obtido={obtido!r} esperado={esperado!r}")
        falhas.append(rotulo)


def _grade(**extra) -> Grade:
    cfg = dict(GRADE_PADRAO)
    cfg["janelas"] = {"2": [["10:00", "19:00"]]}
    cfg.update(extra)
    return Grade(cfg)


def _horas(g: Grade) -> list[str]:
    return [s.inicio.strftime("%H:%M") for s in g.slots_do_dia(DIA)]


class _Db:
    """Dublê de AsyncSession: nenhuma linha nossa nem remarcação pendente."""

    async def execute(self, *a, **k):
        res = MagicMock()
        res.all.return_value = []
        return res


def _em(h: int, m: int = 0) -> datetime:
    return datetime.combine(DIA, datetime.min.time()).replace(hour=h, minute=m)


async def _livres_com_google(blocos) -> list[str]:
    """Horários livres de DIA para uma consultora com o Google dado, folga 0."""
    os.environ["AGENDAMENTO_CONSULTORAS"] = json.dumps([
        {"email": "ana@cenatcursos.com.br", "nome_exibicao": "Ana",
         "google_calendar_id": "ana@cenatcursos.com.br",
         "grade": {"janelas": {"2": [["10:00", "19:00"]]}}}])
    os.environ["AGENDAMENTO_FOLGA_MIN"] = "0"
    os.environ["GOOGLE_GRADE_ENABLED"] = "true"
    os.environ["GOOGLE_GRADE_LOG_ONLY"] = "false"
    equipe_mod.recarregar()
    disponibilidade.invalidar_cache()
    with patch("app.agendamento.grade.agora_sp", return_value=AGORA), \
         patch.object(client, "listar_boxes", AsyncMock(return_value=[])), \
         patch.object(google_ocupado, "ocupados_google",
                      AsyncMock(return_value={"ana@cenatcursos.com.br": blocos})), \
         redirect_stdout(io.StringIO()):
        livres = await disponibilidade.slots_livres(_Db(), usar_cache=False)
    return [d.slot.inicio.strftime("%H:%M") for d in livres if d.slot.inicio.date() == DIA]


async def main():
    try:
        # ==================================================================================
        print("\n1. sem passo_min, passo = duração")
        g = _grade(duracao_min=45)
        checa("passo igual à duração", g.passo, timedelta(minutes=45))
        checa("45/45 em 10–19h", _horas(g),
              ["10:00", "10:45", "11:30", "12:15", "13:00", "13:45", "14:30", "15:15",
               "16:00", "16:45", "17:30", "18:15"])

        # ==================================================================================
        print("\n2. padrão 40/40 em 10:00–19:00")
        g = _grade()
        checa("duração padrão 40", g.duracao, timedelta(minutes=40))
        checa("passo padrão 40", g.passo, timedelta(minutes=40))
        h = _horas(g)
        checa("13 posições", len(h), 13)
        checa("de 10:00 a 18:00", h,
              ["10:00", "10:40", "11:20", "12:00", "12:40", "13:20", "14:00", "14:40",
               "15:20", "16:00", "16:40", "17:20", "18:00"])
        checa("último termina 18:40",
              g.slots_do_dia(DIA)[-1].fim.strftime("%H:%M"), "18:40")

        # ==================================================================================
        print("\n3. passo_min 20 com duração 40")
        g = _grade(passo_min=20)
        slots = g.slots_do_dia(DIA)
        checa("primeiros inícios", [s.inicio.strftime("%H:%M") for s in slots[:4]],
              ["10:00", "10:20", "10:40", "11:00"])
        checa("todos de 40 min", {s.fim - s.inicio for s in slots}, {timedelta(minutes=40)})
        checa("último 18:20–19:00", (slots[-1].inicio.strftime("%H:%M"),
                                     slots[-1].fim.strftime("%H:%M")), ("18:20", "19:00"))

        # ==================================================================================
        print("\n4. passo_min inválido cai na duração, com aviso")
        for ruim in ("abc", 0, 4, -20, None):
            saida = io.StringIO()
            with redirect_stdout(saida):
                g = _grade(passo_min=ruim)
            checa(f"passo_min={ruim!r} -> 40", g.passo, timedelta(minutes=40))
            checa(f"passo_min={ruim!r} avisa", "⚠️" in saida.getvalue(), True)
        checa("passo_min=5 aceito", _grade(passo_min=5).passo, timedelta(minutes=5))

        # ==================================================================================
        print("\n5. folga 0 encosta no Google")
        # Bloco 12:00–13:20: 11:20–12:00 termina colado nele, 13:20–14:00 começa colado.
        livres = await _livres_com_google([(_em(12), _em(13, 20))])
        checa("11:20 (termina 12:00) fica", "11:20" in livres, True)
        checa("13:20 (começa 13:20) fica", "13:20" in livres, True)
        checa("12:00 e 12:40 caem", {"12:00", "12:40"} & set(livres), set())
        checa("11 livres", len(livres), 11)
        # Bloco 15:00–15:45 (agenda antiga de 45): derruba 14:40 e 15:20, as duas.
        livres = await _livres_com_google([(_em(15), _em(15, 45))])
        checa("reunião de 45 derruba duas posições de 40",
              {"14:40", "15:20"} & set(livres), set())
        checa("14:00 e 16:00 ficam", {"14:00", "16:00"} <= set(livres), True)
    finally:
        for v in ("AGENDAMENTO_CONSULTORAS", "AGENDAMENTO_FOLGA_MIN",
                  "GOOGLE_GRADE_ENABLED", "GOOGLE_GRADE_LOG_ONLY"):
            os.environ.pop(v, None)
        equipe_mod.recarregar()
        disponibilidade.invalidar_cache()

    # ======================================================================================
    print("\n6. consultoras.json de produção: contínuo, sem almoço fixo (01/12/2026)")
    # Expediente por consultora desde 01/12/2026 (pedido do Álefe).
    expediente = {"comercial@cenatcursos.com.br": (("10:00", "19:00"), 13),
                  "processoseletivo@cenatcursos.com.br": (("09:00", "18:30"), 14)}
    caminho = os.path.join(os.path.dirname(os.path.abspath(__file__)), "consultoras.json")
    os.environ["AGENDAMENTO_CONSULTORAS_PATH"] = caminho
    try:
        equipe = equipe_mod.recarregar()
        checa("duas consultoras", len(equipe), 2)
        for c in equipe:
            janela, posicoes = expediente[c.email]
            for dia_semana in range(5):
                checa(f"{c.nome_exibicao}: dia {dia_semana} contínuo",
                      [(i.strftime("%H:%M"), f.strftime("%H:%M"))
                       for i, f in c.grade.janelas.get(dia_semana, [])],
                      [janela])
            checa(f"{c.nome_exibicao}: {posicoes} posições na quarta",
                  len(c.grade.slots_do_dia(date(2026, 12, 2))), posicoes)
            checa(f"{c.nome_exibicao}: nada no sábado",
                  c.grade.slots_do_dia(date(2026, 12, 5)), [])
    finally:
        os.environ.pop("AGENDAMENTO_CONSULTORAS_PATH", None)
        equipe_mod.recarregar()

    print(f"\n{'TUDO OK' if not falhas else f'{len(falhas)} FALHA(S): {falhas}'}")
    raise SystemExit(1 if falhas else 0)


if __name__ == "__main__":
    asyncio.run(main())
