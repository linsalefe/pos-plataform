"""Janela da grade em DIAS ÚTEIS (01/12/2026). Sem rede, sem banco: só a regra de datas.

O QUE ESTE TESTE PROVA
  1. modo uteis, 3 dias e sábado 2: a tabela da Isa (Slack 01/12) para os 7 dias da semana
  2. a janela chega aos slots: sexta 07:00 vê sex/seg/ter; sexta 17:00 vê só seg/ter
  3. sem AGENDAMENTO_JANELA_MODO tudo segue em dias corridos (comportamento antigo)
  4. modo e sábado inválidos caem no padrão, com aviso
"""
import io
import os
from contextlib import redirect_stdout
from datetime import date, datetime

from app.agendamento.grade import GRADE_PADRAO, Grade

falhas: list[str] = []


def checa(nome, obtido, esperado):
    if obtido == esperado:
        print(f"  [ok] {nome}")
    else:
        print(f"  [FALHA] {nome}\n      obtido={obtido} esperado={esperado}")
        falhas.append(nome)


NOMES = ["seg", "ter", "qua", "qui", "sex", "sab", "dom"]


def nomes(datas):
    return [NOMES[d.weekday()] for d in datas]


def grade_com(env: dict) -> Grade:
    chaves = ("AGENDAMENTO_JANELA_DIAS", "AGENDAMENTO_JANELA_MODO",
              "AGENDAMENTO_JANELA_DIAS_SABADO")
    antes = {k: os.environ.pop(k, None) for k in chaves}
    os.environ.update(env)
    try:
        return Grade(dict(GRADE_PADRAO))
    finally:
        for k in chaves:
            os.environ.pop(k, None)
            if antes[k] is not None:
                os.environ[k] = antes[k]


# Segunda 30/11/2026 ... domingo 06/12/2026.
SEMANA = [date(2026, 11, 30 + i) if i < 1 else date(2026, 12, i) for i in range(7)]

print("\n1. tabela da Isa: uteis, 3 dias, sábado 2")
g = grade_com({"AGENDAMENTO_JANELA_DIAS": "3", "AGENDAMENTO_JANELA_MODO": "uteis",
               "AGENDAMENTO_JANELA_DIAS_SABADO": "2"})
esperado = {
    "seg": ["seg", "ter", "qua"], "ter": ["ter", "qua", "qui"], "qua": ["qua", "qui", "sex"],
    "qui": ["qui", "sex", "seg"], "sex": ["sex", "seg", "ter"], "sab": ["seg", "ter"],
    "dom": ["seg", "ter", "qua"],
}
for d in SEMANA:
    checa(f"{NOMES[d.weekday()]} {d}", nomes(g.datas_da_janela(d)), esperado[NOMES[d.weekday()]])
checa("sexta pula o fim de semana com a data certa",
      g.datas_da_janela(date(2026, 12, 4)),
      [date(2026, 12, 4), date(2026, 12, 7), date(2026, 12, 8)])

print("\n2. a janela chega aos slots")
dias = lambda agora: sorted({NOMES[s.inicio.weekday()] for s in g.slots_candidatos(agora=agora)},
                           key=NOMES.index)
checa("sexta 07:00", dias(datetime(2026, 12, 4, 7, 0)), ["seg", "ter", "sex"])
checa("sexta 17:00 (sem horário hoje)", dias(datetime(2026, 12, 4, 17, 0)), ["seg", "ter"])
checa("sábado 10:00", dias(datetime(2026, 12, 5, 10, 0)), ["seg", "ter"])
checa("domingo 10:00", dias(datetime(2026, 12, 6, 10, 0)), ["seg", "ter", "qua"])

print("\n3. sem modo: dias corridos como antes")
g = grade_com({"AGENDAMENTO_JANELA_DIAS": "3"})
checa("modo padrão", g.janela_modo, "corridos")
checa("sexta corridos", nomes(g.datas_da_janela(date(2026, 12, 4))), ["sex", "sab", "dom"])
checa("sábado corridos", nomes(g.datas_da_janela(date(2026, 12, 5))), ["sab", "dom", "seg"])

print("\n4. valores inválidos")
saida = io.StringIO()
with redirect_stdout(saida):
    g = grade_com({"AGENDAMENTO_JANELA_DIAS": "3", "AGENDAMENTO_JANELA_MODO": "util",
                   "AGENDAMENTO_JANELA_DIAS_SABADO": "zero"})
checa("modo ruim cai em corridos", g.janela_modo, "corridos")
checa("sábado ruim cai no padrão", g.janela_dias_sabado, 3)
checa("avisou no log", saida.getvalue().count("⚠️"), 2)

print(f"\n{'TUDO OK' if not falhas else f'{len(falhas)} FALHA(S): {falhas}'}")
