# CRM Comercial CENAT

https://comercial.cenatdata.online — mesmo login do Hub (tabela `users`, mesmo JWT_SECRET).

## Peças
| | onde | como roda |
|---|---|---|
| API (FastAPI) | `crm/backend` | systemd `cenat-crm`, 127.0.0.1:8002, 1 worker |
| Frontend (Vite+React+Tailwind) | `crm/frontend` | build local, publicado em `/var/www/crm` |
| nginx | `crm/backend/deploy/nginx-cenat-crm.conf` → `/etc/nginx/sites-enabled/cenat-crm` | certbot (HTTPS) |
| Banco | o mesmo do Hub (`cenat_whatsapp`) | tabelas `crm_*` (metadata própria) |

O CRM **lê** do Hub (messages, contacts, call_logs, reuniao_status, agendamentos,
nat_qualificacao_state, users) e **nunca escreve** nessas tabelas.

## Exact
`app/sync.py` traz a cada 10 min: funis, etapas, vendedores, produtos, motivos, leads
(incremental por updateDate), histórico de etapas, reuniões (75 dias), vendas (120 dias) e
tarefas. Ritmo: 1 requisição a cada 1,5 s (o limite de 30/20 s é do token, dividido com o Hub).
Carga completa: Configurações → "Carga completa" (admin).

Funil **espelho** (padrão): a Exact manda na etapa. Funil **nativo**: o CRM manda e os cards
ficam arrastáveis (a API da Exact não move lead entre etapas do mesmo funil).

Registrar contato com "também na Exact" grava na timeline do lead (`timelineAdd`, autor = vendedor
ligado ao usuário em Configurações → Equipe).

## Dashboard (`app/dash.py`)
As definições de cada número estão no topo do arquivo. No-show = NaoOcorreu na Exact **ou**
no-show marcado pela régua do Hub (`reuniao_status.noshow_em`), porque a Exact registra a maioria
dos no-shows como Cancelada.

## Deploy
```
# backend
scp -r crm/backend/app servidor:pos-plataform/crm/backend/ && sudo systemctl restart cenat-crm
# frontend (local; o servidor tem 2 GB, não buildar lá)
cd crm/frontend && npm ci && npm run build && rsync -a --delete dist/ servidor:/var/www/crm/
```
`.env` do backend: gerado por `deploy/montar_env.py` a partir do `.env` do Hub (chmod 600, fora do git).
