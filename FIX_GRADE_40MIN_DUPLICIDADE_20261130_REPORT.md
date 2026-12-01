# FIX grade 40 min + lead duplicado: RECON da Fase 0 (30/11/2026)

**Estado: PARADO antes da Fase 1.** A condição de PARE do prompt foi acionada: na simulação da config nova, a Amorim tem **6 livres em 02/12 com 6h00 livres no Google** e **7 livres em 03/12 com 6h20**. A causa **não** é a que o prompt previa (Exact ou Google ilegível). A decisão volta para o Álefe. Nada foi alterado em código de produção, `.env` ou `consultoras.json`. O único arquivo novo é `backend/diagnostico_grade.py`, somente leitura.

Branch: `fix/grade-40min-duplicidade-20261130`.

---

## 1. Config viva (antes)

| Item | Valor |
|---|---|
| `AGENDAMENTO_FOLGA_MIN` | 15 |
| `AGENDAMENTO_JANELA_DIAS` | 4 |
| `AGENDAMENTO_GRADE_JSON` / `_PATH` | ausentes (duração = `GRADE_PADRAO` = 45) |
| `GOOGLE_GRADE_ENABLED` / `LOG_ONLY` | true / false (Google decide) |
| `consultoras.json`, as duas, seg–sex | `10:00–12:00` + `13:30–19:00` (almoço fixo) |
| Posições/dia por consultora | 9 (10:00, 10:45 · 13:30 … 18:00) |

## 2. Por que a grade zerou de 25 a 27/11

**O nginx prova o zero:** de **25/11 02:04 UTC até pelo menos 27/11 01:00 UTC**, todas as respostas do `/slots` tiveram 79 bytes: `{"dias":{},"fallback":true,"mensagem":"Não há horários abertos no momento."}`. Não houve exceção na rota (nenhum `❌ /agendamento/slots`). A subtração zerou de verdade. A próxima chamada observada, em 27/11 11:00 UTC, já veio com 550 bytes (8 horários).

Tamanho das respostas, por hora (UTC):

| Período | Bytes | Leitura |
|---|---|---|
| 23/11 14h → 24/11 19h | 565 → 217 | a grade vai esvaziando |
| 24/11 20h → 25/11 00h | 144 | 1 horário |
| **25/11 02h → 27/11 01h** | **79** | **zero, ~47 h** |
| 27/11 11h | 550 | 8 horários |

**A causa principal foi o `reuniao_sync` travado, não o Google.**

- De **24/11 ~10h SP até 27/11 00:06 SP**, todo ciclo do `reuniao_sync` abortou com `CheckViolationError` numa reunião com `exact_type = 'NaoOcorreu'` (meeting 4811103, Keyla). São 64 + 143 + 144 + 19 ciclos abortados. É a mesma família do incidente de 09/11 (`Reagendada`): a constraint de `reuniao_status` não aceita o tipo, e uma linha aborta o ciclo inteiro.
- Com o espelho parado, reunião cancelada na Exact **continuou `agendado` sem cancelamento no espelho** e seguiu bloqueando o horário como "nosso" (`_ocupados_por_nos` só a ignora quando `reuniao_status` diz Cancelada). Quando o sync voltou, em 27/11 00:06 SP, os cancelamentos entraram de uma vez. Exemplos para 26/11: #2080 15:45 Rodrigues, #2083 16:30 Amorim, #2060 e #2063 18:00 nas duas, #2071 10:00 Rodrigues. Todos com `exact_type_visto_em = 27/11 00:06`.
- O `SSLEOFError` do Google em 25/11 02:04 UTC coincide com o início do zero, mas **não explica**: às 08:51 UTC o Google já respondia normalmente (log `google_grade` com `tirados`) e a grade seguiu vazia.
- Por cima disso, folga de 15 min + almoço fixo + passo de 45 tiravam de 3 a 8 posições por consultora por dia (tabela abaixo).

Reconstrução **com o estado de hoje** (`diagnostico_grade.py`, config viva). Hoje os cancelamentos já estão espelhados, então os números são **mais otimistas** do que o que a Isa viu. Não dá para reconstruir a Exact nem o Google do passado.

| Dia | Consultora | Posições | Livres | Exact | Nosso | Google | Só folga | Almoço fixo | Google livre 10–19h |
|---|---|---|---|---|---|---|---|---|---|
| 23/11 | Amorim | 9 | 3 | 2 | 0 | 4 | 1 | 3 | 6h35 |
| 23/11 | Rodrigues | 9 | 1 | 1 | 1 | 5 | 2 | 3 | 4h10 |
| 24/11 | Amorim | 9 | 3 | 1 | 0 | 4 | 2 | 3 | 7h00 |
| 24/11 | Rodrigues | 9 | 2 | 2 | 1 | 3 | 2 | 3 | 5h55 |
| 25/11 | Amorim | 9 | 1 | 3 | 3 | 7 | 1 | 3 | 4h30 |
| 25/11 | Rodrigues | 9 | 1 | 3 | 2 | 4 | 4 | 3 | 5h50 |
| 26/11 | Amorim | 9 | 3 | 2 | 2 | 5 | 1 | 3 | 6h40 |
| 26/11 | Rodrigues | 9 | 2 | 3 | 1 | 5 | 2 | 3 | 5h30 |
| 27/11 | Amorim | 9 | **0** | 6 | 0 | 5 | 3 | 3 | 5h55 |
| 27/11 | Rodrigues | 9 | **0** | 3 | 2 | 2 | **5** | 3 | 6h25 |
| 30/11 | Amorim | 9 | 1 | 2 | 1 | 5 | 2 | 3 | 6h05 |
| 30/11 | Rodrigues | 9 | 2 | 4 | 3 | 4 | 3 | 3 | 4h55 |

(Uma posição pode ter mais de uma fonte; as colunas não somam. "Almoço fixo" = posição de 40/45 min entre 11:30 e 13:30 que a janela da config não oferece.)

**27/11 zerou mesmo com o espelho em dia**: Rodrigues perdeu 5 das 9 posições **só pela folga**, e a Amorim tinha 6 posições sob box da Exact.

### Por que o 17:15 da Amorim não apareceu em 30/11

A Amorim tinha na Exact uma reunião às **17:35** (meeting 4817146, criada fora da LP, hoje Cancelada) e outra às **18:10** (4815921, hoje Cancelada). A posição 17:15–18:00 colide direto com a das 17:35. Pelo log de 27/11 11:55, o Google não tirou nada dela em 30/11, então quem tirou foi a Exact. Hoje, com as duas canceladas, o 17:15 sai só pela folga, por causa de um bloco do Google 16:30–17:15.

## 3. Bate com a Isa? (30/11, estado de hoje)

| Consultora | A Isa disse livre | O diagnóstico mostra (Google) |
|---|---|---|
| Rodrigues | 13:00, 13:30, 15:00, 16:00, 16:30, 17:00, 17:30 | Google ocupado 10:00–10:45, **12:00–13:30 (almoço)**, 16:30–17:15 (#2169, marcada em 27/11 18:54, depois do vídeo), 17:20–17:40, 18:00–18:45. Livres na grade: 14:15 e 15:00. O "13:00" da Isa cai dentro do almoço do Google. |
| Amorim | quase o dia todo | Google ocupado 07:00–10:30, 12:35–12:55, 13:30–14:30, 16:30–17:15, 18:35–18:55. Exact: 15:45 (Nábil, LP). Google livre 6h05, mas só 1 posição livre na grade de 45 com folga 15. |

A Isa tem razão no ponto central: com 6 h livres no Google, a grade de 45 min com almoço fixo e folga oferece 1 ou 2 horários.

## 4. Próximos 3 dias úteis: atual × simulação

| Dia | Consultora | Atual (45/45, folga 15, almoço) | Simulação 40/40, folga 0, 10–19h | Passo 20 (40/20)* | Google livre |
|---|---|---|---|---|---|
| 01/12 | Amorim | 0 | 3 | 5 | 4h50 |
| 01/12 | Rodrigues | 2 | 4 | 9 | 5h15 |
| 02/12 | Amorim | 1 | **6** | 11 | **6h00** |
| 02/12 | Rodrigues | 1 | 4 | 7 | 4h55 |
| 03/12 | Amorim | 3 | **7** | 13 | **6h20** |
| 03/12 | Rodrigues | 6 | **8** | 17 | 6h45 |

\* Com passo 20, posições livres se sobrepõem. É quantidade de **inícios** possíveis, não de reuniões simultâneas. Não compara 1:1.

Só um par consultora/dia chega a 8 na simulação 40/40.

### Por que a condição de PARE acionou, e por que a causa não é a prevista

O prompt supunha Exact ou Google ilegível. Nenhum dos dois:

- **Nenhum box da Exact sem par no Google** em 01–03/12. Não houve Google ilegível nesses dias.
- A perda é de **alinhamento**. As reuniões já marcadas estão na grade antiga de 45 min (10:45–11:30, 15:00–15:45, 17:15–18:00…), e cada uma derruba **duas** posições de 40 ancoradas em 10:00. Amorim em 02/12:

```
10:00 google 09:00–10:30     13:20 google 13:30–14:30   16:00 LIVRE
10:40 LIVRE                  14:00 google 13:30–14:30   16:40 reunião 17:15–18:00
11:20 LIVRE                  14:40 reunião 15:00–15:45  17:20 reunião 17:15–18:00
12:00 LIVRE                  15:20 reunião 15:00–15:45  18:00 LIVRE
12:40 LIVRE
```

  O Google livre de 6h00 é 10:30–13:30 (4 posições), 14:30–15:00 (30 min, não cabe), 15:45–17:15 (1 posição de 40 na grade; caberiam 2 com encaixe livre) e 18:00–19:00 (1). **Mesmo com encaixe livre o máximo é 7.** A meta de 8 a 10 não é alcançável nesse dia com essa agenda.
- A perda tende a sumir sozinha: reunião nova marcada na grade de 40 cai alinhada. Leva 1 ou 2 semanas para a agenda antiga de 45 sair da janela.

## 5. Boxes da Exact sem bloco no Google (para a Isa limpar)

| Tipo | Data | Hora | Consultora | Box |
|---|---|---|---|---|
| Bloqueio | 23/11 | 17:30–18:15 | Amorim | 44353643 |
| Bloqueio | 27/11 | 16:30–17:05 | Amorim | 44380224 |
| Bloqueio | 27/11 | 16:30–17:05 | Rodrigues | 44381768 |
| Reunião | 24/11 | 09:20–09:40 | Rodrigues | 44356344 (lead 53813197) |
| Reunião | 24/11 | 16:35–16:55 | Rodrigues | 44354698 (lead 53849719) |
| Reunião | 30/11 | 15:45–16:30 | Amorim | 44380288 (Nábil, LP) |

Todos são de dias passados. **Nada pendente de 01 a 03/12.** A reunião do Nábil indica que uma reunião marcada pela LP nem sempre vira evento no Google da Amorim.

## 6. Duplicidade

**Teste da Isa, `(14) 99834-2075`:** duas linhas, as duas `lead_criado`, sem horário, `Pos Direitos Humanos T4`:

| id | lead_id | criado (SP) |
|---|---|---|
| 2131 | 53886906 | 25/11 12:17:09 |
| 2132 | 53887054 | 25/11 12:48:01 |

**Últimos 30 dias:** 673 linhas com `lead_id`. **107 leads repetidos** (mesma `chave_telefone` + mesmo `sub_source`, menos de 24 h, `lead_id` novo, criado por nós):

| Rota anterior → seguinte | Pares |
|---|---|
| `/lead` → `/lead` | 106 |
| `/lead` → `/agendar` sem `leadId` | 1 |

A maioria vem com intervalo de 13 a 60 segundos: é o `index.html` cadastrando e o fallback do obrigado chamando `/lead` de novo. A Fase 2 teria evitado **107 `LeadsAdd`** em 30 dias, cerca de 16% das linhas.

## 7. Google ilegível no período

| Quando (UTC) | Erro | Efeito |
|---|---|---|
| 23/11 13:25:57 | `SSLEOFError` no freebusy | as duas fora de uma rodada (60 s de cache) |
| 25/11 02:04:12 | `SSLEOFError` no freebusy | idem; não explica o zero de 47 h (ver §2) |

## 8. Desvios do prompt

1. **PARE antes da Fase 1**, conforme a regra. Fases 1, 2 e 3 não executadas.
2. `diagnostico_grade.py` **ignora linhas `lead_criado` sem horário** (`slot_inicio = slot_fim = created_at`). `_ocupados_por_nos` as conta como intervalo de duração zero no instante do cadastro. Na grade viva isso é inofensivo, porque o instante já passou e o slot exige 2 h de antecedência. No diagnóstico de dia passado elas apareceriam como "nosso" falso. Achei isso porque a primeira rodada mostrou a Amorim de 30/11 "ocupada" por 7 linhas sem box nenhum.
3. O diagnóstico ganhou o total de **Google livre no expediente** por consultora/dia. Ele é necessário para avaliar a condição de PARE.
4. **Fora do escopo, mas é a causa principal do zero:** o `reuniao_sync` ainda não aceita tipos novos da Exact (`NaoOcorreu`, antes `Reagendada`). Não corrigido aqui.

## Decisões pendentes do Álefe

1. **Seguir com 40/40 mesmo assim?** Mais que dobra os horários nos três dias (atual 0–6 → 3–8), mas não chega a 8–10 enquanto houver reuniões antigas de 45 min na agenda. Alternativas: passo 20 (só config, mais inícios possíveis) ou 40/40 agora e reavaliar em uma semana com o diagnóstico.
2. **Fase 2 (duplicidade)** é independente da grade e tem 107 casos em 30 dias. Posso fazer separada.
3. **`reuniao_sync` × `NaoOcorreu`:** abrir correção própria? Quando trava, a grade zera em silêncio.

## 9. Deploy em 01/12/2026 (UTC) — e a queda do servidor no meio dele

**Decisão do Álefe (01/12):** subir as mudanças. Foram ao ar:

- **Grade 40/40** ancorada às 10:00: 13 posições em 10:00–19:00. `passo_min` é opcional e, sem ele, passo = duração. `AGENDAMENTO_FOLGA_MIN=0` no `.env`.
- **Duplicidade (Fase 2):** `/lead` e `/agendar` sem `leadId` reaproveitam o lead do mesmo telefone + origem das últimas 24 h (`agendar.lead_recente`).
- `remarcacao.py`: consultora fora da rotação usa `grade().duracao`, não mais um 45 fixo.
- `/agendar/[token]`: o texto diz "cerca de 15 minutos, por ligação", e não mais "45 minutos online".
- `consultoras.json`: expediente contínuo 10:00–19:00, sem o intervalo 12:00–13:30.

**A queda:** o `next build` começou às 01:26 UTC e apagou o `.next` antigo. A instância de 2 GB engasgou (watchdog do snapd estourou às 01:33) e foi desligada pelo console às 01:37 ("Power key pressed"). O build ficou pela metade, sem `BUILD_ID`, e o `cenat-frontend` entrou em loop de restart ("Could not find a production build"). O backend subiu normalmente no boot, já com o código novo.

**Recuperação:** com o `cenat-frontend` parado, rodei `NODE_OPTIONS=--max-old-space-size=1200 npm run build`. O build passou com 271 MB de swap. Os serviços backend, frontend, nginx e postgres estão ativos, `hub.cenatdata.online/login` responde 200 e `/api/agendamento/slots` devolve as posições de 40 min (última 18:00–18:40).

**Lição:** não rodar `next build` com o frontend no ar nesta instância. Parar o serviço antes ou buildar em outro diretório e trocar no fim. Hoje o build destrói o `.next` em uso, e qualquer interrupção deixa o site fora.

**Testes:** `test_folga_agenda.py`, `test_grade_passo.py` e `test_lead_repetido.py` passam. O caso "45/45 em 10–19h" esperava 11 posições, mas 18:15–19:00 cabe (mesma regra do 40/40, que aceita 18:00–18:40). A expectativa foi corrigida para 12.
