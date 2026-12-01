"""Por que cada horário da grade sai (ou não) — por consultora, por dia. SOMENTE LEITURA.

Criado em 30/11/2026 (FIX_GRADE_40MIN_DUPLICIDADE). A Isa reclamou em 25 e 27/11 que a página
de obrigado mostrava "não há horários" com as agendas do Google com espaço, e que em 30/11 só
apareciam 5 horários. O log do `/slots` só conta o que o GOOGLE tirou; o resto (Exact,
agendamento nosso, remarcação, folga, almoço fixo) sumia calado. Este script diz, posição por
posição, quem tirou.

Não escreve em nada, não usa o cache de `disponibilidade`, não cria box, lead nem reunião. Faz
um `GET /Boxes` por consultora por dia e uma `freebusy` por dia.

    venv/bin/python diagnostico_grade.py --dia 2026-12-01 --dia 2026-12-02
    venv/bin/python diagnostico_grade.py --dia 2026-12-01 --duracao 40 --passo 40 \
        --folga 0 --expediente 10:00-19:00

Sem simulação vale a config viva (consultoras.json + .env). A grade do dia é a TEÓRICA: ignora
antecedência e janela de dias, para dar para olhar dia passado e dia distante.

Saída por posição:
    LIVRE                    a posição seria servida
    exact 13:30–14:20        box da Exact (com a folga aplicada ele é que colide)
    nosso #1234              linha de `agendamentos` em voo desta consultora
    remarcacao               horário reservado por remarcação pendente
    google 12:00–13:30       bloco do Google
    so_folga                 livre sem a folga; só a folga tirou
    google_ilegivel          freebusy não leu a agenda dela: a consultora inteira sai
    fora_expediente          fora das janelas da config (o almoço fixo cai aqui)

Remarcação pendente só aparece enquanto a reserva não venceu (`remarcacao_expira_em > agora`):
em dia passado ela não é reconstruível.
"""
import argparse
import asyncio
from datetime import date, datetime, time, timedelta

from app.database import async_session  # noqa: F401  (carrega o .env antes das configs)
from app.agendamento import client, google_ocupado
from app.agendamento.consultoras import consultoras
from app.agendamento.horarios import de_exact
from app.agendamento.disponibilidade import (_ocupados_na_exact, _ocupados_por_nos, _sobrepoe,
                                             folga)
from app.models import Agendamento
from sqlalchemy import select


def _hm(dt: datetime) -> str:
    return dt.strftime("%H:%M")


def _faixa(ini: datetime, fim: datetime) -> str:
    return f"{_hm(ini)}–{_hm(fim)}"


def _janelas_do_dia(c, dia: date, expediente):
    if expediente is not None:
        return [expediente] if dia.weekday() < 5 else []
    return c.grade.janelas.get(dia.weekday(), [])


def _posicoes(janelas, dia: date, duracao: timedelta, passo: timedelta):
    """Posições do dia ancoradas no início do expediente, de `min(inicio)` a `max(fim)`.

    Gera também as que caem fora das janelas (almoço fixo), marcadas `dentro=False`: é o que
    deixa o diagnóstico contar quanto o almoço fixo tirou.
    """
    if not janelas:
        return []
    ini = datetime.combine(dia, min(j[0] for j in janelas))
    fim = datetime.combine(dia, max(j[1] for j in janelas))
    faixas = [(datetime.combine(dia, a), datetime.combine(dia, b)) for a, b in janelas]
    saida = []
    # Cada janela ancora a própria contagem (é o que `Grade.slots_do_dia` faz). Entre as
    # janelas, as posições do passo contínuo que não cabem em nenhuma viram `fora_expediente`.
    vistos = set()
    for fa, fb in faixas:
        cur = fa
        while cur + duracao <= fb:
            saida.append((cur, cur + duracao, True))
            vistos.add(cur)
            cur += passo
    cur = ini
    while cur + duracao <= fim:
        if cur not in vistos and not any(fa <= cur and cur + duracao <= fb for fa, fb in faixas):
            saida.append((cur, cur + duracao, False))
        cur += passo
    return sorted(saida)


async def _nossos_com_id(db, ini, fim, email):
    """Mesmo filtro de `_ocupados_por_nos`, só que com o `id` para o diagnóstico citar."""
    faixas = await _ocupados_por_nos(db, ini, fim, email)
    if not faixas:
        return []
    res = await db.execute(select(Agendamento.id, Agendamento.slot_inicio, Agendamento.slot_fim)
                           .where(Agendamento.sales_rep_email == email,
                                  Agendamento.slot_inicio >= ini,
                                  Agendamento.slot_inicio <= fim))
    por_faixa = {(r[1], r[2]): r[0] for r in res.all()}
    # `lead_criado` sem horário (o lead do formulário, antes de escolher slot) grava
    # `slot_inicio = slot_fim = created_at`. Na grade viva é inofensivo: o instante já passou e
    # o slot exige antecedência. Em dia passado ele "tiraria" a posição do instante do
    # cadastro, que não é o que a Isa viu. Fica de fora, contado à parte.
    return [(a, b, por_faixa.get((a, b), "?")) for a, b in faixas if b > a]


def _livres_google(blocos, ini, fim):
    """Intervalos livres no Google entre `ini` e `fim`."""
    livres, cur = [], ini
    for a, b in sorted(blocos):
        if b <= cur:
            continue
        if a > cur:
            livres.append((cur, min(a, fim)))
        cur = max(cur, b)
        if cur >= fim:
            break
    if cur < fim:
        livres.append((cur, fim))
    return [(a, b) for a, b in livres if b > a]


async def diagnosticar(dias, duracao_sim, passo_sim, folga_sim, expediente):
    from app.remarcacao import ocupados_pendentes

    margem = timedelta(minutes=folga_sim) if folga_sim is not None else folga()
    equipe = consultoras()
    resumo = []
    exact_sem_google = []
    async with async_session() as db:
        for dia in dias:
            d0 = datetime.combine(dia, time(0, 0))
            d1 = d0 + timedelta(days=1)
            ids = [c.google_calendar_id for c in equipe if c.google_calendar_id]
            google = await google_ocupado.ocupados_google(ids, d0, d1) if ids else {}
            for c in equipe:
                duracao = timedelta(minutes=duracao_sim) if duracao_sim else c.grade.duracao
                passo = (timedelta(minutes=passo_sim) if passo_sim
                         else getattr(c.grade, "passo", c.grade.duracao))
                janelas = _janelas_do_dia(c, dia, expediente)
                print(f"\n=== {dia:%a %d/%m/%Y} · {c.nome_exibicao} <{c.email}> · "
                      f"duração {int(duracao.total_seconds()//60)} · "
                      f"passo {int(passo.total_seconds()//60)} · "
                      f"folga {int(margem.total_seconds()//60)} · janelas "
                      + (", ".join(f"{a:%H:%M}-{b:%H:%M}" for a, b in janelas) or "nenhuma"))
                if not janelas:
                    print("  (sem expediente neste dia)")
                    continue
                try:
                    # Sem repetição: um bloco de equipe aparece uma vez por box (36 iguais em
                    # 04/12/2026) e entupiria a linha. Ordem preservada.
                    exact = list(dict.fromkeys(await _ocupados_na_exact(d0, d1, c.email)))
                    boxes = await client.listar_boxes(d0, d1, c.email)
                except client.ExactErro as e:
                    print(f"  ❌ Exact ilegível ({type(e).__name__}: {e}); a consultora sairia "
                          "da rodada")
                    exact, boxes = None, []
                nossos = await _nossos_com_id(db, d0, d1, c.email)
                remarc = await ocupados_pendentes(db, d0, d1, c.email)
                g = google.get(c.google_calendar_id) if c.google_calendar_id else []
                g_ilegivel = c.google_calendar_id and not isinstance(g, list)
                blocos_g = g if isinstance(g, list) else []

                cont = {"LIVRE": 0, "exact": 0, "nosso": 0, "remarcacao": 0, "google": 0,
                        "so_folga": 0, "google_ilegivel": 0, "fora_expediente": 0,
                        "exact_ilegivel": 0}
                posicoes = _posicoes(janelas, dia, duracao, passo)
                livres_pos = []
                for ini, fim, dentro in posicoes:
                    motivos, motivos_sem_folga = [], []
                    fontes = []
                    for a, b in (exact or []):
                        fontes.append(("exact", a, b, f"exact {_faixa(a, b)}"))
                    for a, b, aid in nossos:
                        fontes.append(("nosso", a, b, f"nosso #{aid}"))
                    for a, b in remarc:
                        fontes.append(("remarcacao", a, b, f"remarcacao {_faixa(a, b)}"))
                    for a, b in blocos_g:
                        fontes.append(("google", a, b, f"google {_faixa(a, b)}"))
                    for tipo, a, b, rot in fontes:
                        if _sobrepoe(ini, fim, a, b):
                            motivos_sem_folga.append((tipo, rot))
                        if _sobrepoe(ini, fim, a - margem, b + margem):
                            motivos.append((tipo, rot))
                    if exact is None:
                        motivos.insert(0, ("exact_ilegivel", "exact_ilegivel"))
                        motivos_sem_folga.insert(0, ("exact_ilegivel", "exact_ilegivel"))
                    if g_ilegivel:
                        motivos.insert(0, ("google_ilegivel", f"google_ilegivel ({g})"))
                        motivos_sem_folga.insert(0, ("google_ilegivel", "google_ilegivel"))
                    if not dentro:
                        rotulo = "fora_expediente"
                        extra = (" (" + "; ".join(r for _, r in motivos) + ")") if motivos \
                            else " (o resto estaria LIVRE)"
                        cont["fora_expediente"] += 1
                        print(f"  {_hm(ini)} | {rotulo}{extra}")
                        continue
                    if not motivos:
                        cont["LIVRE"] += 1
                        livres_pos.append((ini, fim))
                        print(f"  {_hm(ini)} | LIVRE")
                    elif not motivos_sem_folga:
                        cont["so_folga"] += 1
                        print(f"  {_hm(ini)} | so_folga (" + "; ".join(r for _, r in motivos)
                              + ")")
                    else:
                        for tipo in {t for t, _ in motivos_sem_folga}:
                            cont[tipo] += 1
                        print(f"  {_hm(ini)} | " + "; ".join(r for _, r in motivos_sem_folga)
                              + ((" [+folga: " + "; ".join(r for t, r in motivos
                                                            if (t, r) not in motivos_sem_folga)
                                  + "]") if len(motivos) > len(motivos_sem_folga) else ""))
                total = sum(1 for p in posicoes if p[2])
                print(f"  -- posições no expediente: {total} · livres: {cont['LIVRE']} · "
                      + " · ".join(f"{k}: {v}" for k, v in cont.items()
                                   if k != "LIVRE" and v))

                # Perda por alinhamento: livre no Google por >= duração, no envelope do
                # expediente, e nenhuma posição LIVRE dentro.
                env_ini = datetime.combine(dia, min(j[0] for j in janelas))
                env_fim = datetime.combine(dia, max(j[1] for j in janelas))
                if not g_ilegivel:
                    livre_g = sum((b - a for a, b in _livres_google(blocos_g, env_ini, env_fim)),
                                  timedelta())
                    m = int(livre_g.total_seconds() // 60)
                    print(f"  -- livre no Google no expediente: {m // 60}h{m % 60:02d}")
                    cont["_google_livre_min"] = m
                    perdas = []
                    for a, b in _livres_google(blocos_g, env_ini, env_fim):
                        if b - a < duracao:
                            continue
                        if any(a <= li and lf <= b for li, lf in livres_pos):
                            continue
                        outros = [f"exact {_faixa(x, y)}" for x, y in (exact or [])
                                  if _sobrepoe(a, b, x, y)]
                        outros += [f"nosso #{i}" for x, y, i in nossos if _sobrepoe(a, b, x, y)]
                        perdas.append(f"{_faixa(a, b)}" + (f" (dentro: {', '.join(outros)})"
                                                           if outros else ""))
                    if perdas:
                        print("  -- livre no Google >= duração sem posição LIVRE: "
                              + " | ".join(perdas))
                # Boxes da Exact sem bloco no Google: bloqueio que só existe lá.
                if c.google_calendar_id and not g_ilegivel:
                    for box in boxes:
                        try:
                            a, b = de_exact(box["start"]), de_exact(box["end"])
                        except (KeyError, ValueError):
                            continue
                        if not any(_sobrepoe(a, b, x, y) for x, y in blocos_g):
                            # leadId != 0 é reunião (nossa ou da consultora), não bloqueio.
                            exact_sem_google.append(
                                (dia, _faixa(a, b), c.nome_exibicao, box.get("id"),
                                 box.get("status"), box.get("leadId"),
                                 (box.get("description") or "")[:60]))
                resumo.append((dia, c.nome_exibicao, total, cont))

    print("\n=== RESUMO (posições no expediente / livres / Google livre / motivos)")
    for dia, nome, total, cont in resumo:
        g = cont.pop("_google_livre_min", None)
        gtxt = f"{g // 60}h{g % 60:02d}" if g is not None else "  ?  "
        print(f"{dia:%d/%m} {nome:20s} {total:3d} {cont['LIVRE']:3d}  google_livre={gtxt}  "
              + " ".join(f"{k}={v}" for k, v in cont.items() if k != "LIVRE" and v))
    print("\n=== BOXES DA EXACT SEM BLOCO NO GOOGLE (candidatos a bloqueio esquecido)")
    if not exact_sem_google:
        print("nenhum")
    for linha in sorted(exact_sem_google, key=lambda x: (bool(x[5]), x[0], x[1])):
        dia, faixa, nome, bid, status, lead, desc = linha
        tipo = "REUNIAO" if lead else "BLOQUEIO"
        print(f"{tipo:8s} {dia:%d/%m} {faixa} {nome:20s} box={bid} status={status} "
              f"leadId={lead} desc={desc!r}")


def _expediente(texto: str):
    a, b = texto.split("-")
    return (time.fromisoformat(a), time.fromisoformat(b))


def main():
    p = argparse.ArgumentParser(description=__doc__.split("\n")[0])
    p.add_argument("--dia", action="append", required=True,
                   type=lambda s: date.fromisoformat(s))
    p.add_argument("--duracao", type=int)
    p.add_argument("--passo", type=int)
    p.add_argument("--folga", type=int)
    p.add_argument("--expediente", type=_expediente,
                   help="HH:MM-HH:MM contínuo seg–sex, no lugar das janelas da config")
    a = p.parse_args()
    asyncio.run(diagnosticar(a.dia, a.duracao, a.passo, a.folga, a.expediente))


if __name__ == "__main__":
    main()
