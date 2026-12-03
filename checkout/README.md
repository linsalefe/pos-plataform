# CENAT Pós EAD — Checkout com Cielo (venda direta no site)

Checkout no estilo PUCRS Online (etapas Identificação → Pagamento, resumo fixo, abas Cartão/Pix) integrado à **API E-commerce Cielo**, primeiro em **sandbox** e depois em produção trocando só o `.env`.

```
pos-plataform/
├── backend/            FastAPI + SQLAlchemy (pedidos) + cliente Cielo
│   ├── app/            main, config, database, cielo, schemas, routes/
│   ├── deploy/         pos-checkout.service (systemd) + nginx-pos.conf
│   ├── requirements.txt · .env.example · run_dev.sh
└── frontend/
    ├── checkout.html   página de checkout (cartão à vista, 20x recorrência, Pix)
    └── obrigado.html   confirmação pós-pagamento
```

## Como está instalado no servidor do Hub (03/12/2026)

- Código em `~/pos-plataform/checkout/` (este diretório), venv e `.env` próprios em `checkout/backend/`.
  **Não** confundir com `~/pos-plataform/backend`, que é o Hub.
- Serviço `pos-checkout` (systemd), uvicorn em `127.0.0.1:8000`.
- Público em `https://hub.cenatdata.online/pos-checkout/` (location no nginx do Hub):
  - API: `https://hub.cenatdata.online/pos-checkout/api/...`
  - Post de Notificação da Cielo: `https://hub.cenatdata.online/pos-checkout/api/webhooks/cielo`
  - Swagger (só sandbox): `https://hub.cenatdata.online/pos-checkout/api/docs`
- As páginas (`frontend/`) vão para a Netlify. `checkout.html` chama a API em `API_BASE`
  (padrão acima; dá para trocar com `window.CENAT_CHECKOUT_API` antes do script).
- Pedidos em SQLite: `checkout/backend/pos_checkout.db` (fora do git).
- Trocar chave/ambiente: editar `checkout/backend/.env` + `sudo systemctl restart pos-checkout`.

### Demonstração (03/12/2026)

- `CHECKOUT_DEMO=true` no `.env`: a Cielo NÃO é chamada e nada é cobrado (`app/demo.py`).
  Cartão `4111 1111 1111 1111` aprova, `4000 0000 0000 0002` recusa; o Pix mostra um QR de
  mentira e confirma sozinho em `DEMO_PIX_CONFIRMA_SEGUNDOS` (20 s). Pedidos ficam com
  `environment = demo`. Pixel e DashCENAT não carregam na demo.
- Site de exemplo + checkout: `frontend/` (index.html e obrigado.html vêm do zip do site de
  dezembro, com o botão "Matricular agora" no card de preço e na barra do celular).
  Publicado em `https://hub.cenatdata.online/pos-demo/` por `./publicar-demo.sh`.
- Chaves no `.env` são de PRODUÇÃO (INSTITUTO TRIESTE). Para vender de verdade:
  `CHECKOUT_DEMO=false` + `sudo systemctl restart pos-checkout`, e cadastrar o Post de
  Notificação na Cielo.

As seções abaixo são o roteiro original do zip (10/08/2026); os caminhos de deploy delas foram
substituídos pelos de cima.

## 1. Obter credenciais de sandbox (grátis, sem afiliação)

Crie o cadastro em <https://cadastrosandbox.cieloecommerce.cielo.com.br/> (link "Teste a API gratuitamente" na doc). Você recebe `MerchantId` e `MerchantKey` de teste.

## 2. Subir no servidor da pós (Lightsail)

```bash
cd ~/pos-plataform/backend
python3 -m venv venv && source venv/bin/activate
pip install -r requirements.txt
cp .env.example .env && nano .env     # colar MerchantId/MerchantKey do sandbox

# teste rápido em dev:
./run_dev.sh                          # http://IP:8000/api/docs (Swagger)

# produção do serviço:
sudo cp deploy/pos-checkout.service /etc/systemd/system/
sudo systemctl daemon-reload && sudo systemctl enable --now pos-checkout

# nginx (site estático + proxy /api):
sudo cp deploy/nginx-pos.conf /etc/nginx/sites-available/pos
# editar server_name, depois:
sudo ln -s /etc/nginx/sites-available/pos /etc/nginx/sites-enabled/
sudo nginx -t && sudo systemctl reload nginx
sudo certbot --nginx -d SEU_DOMINIO
```

O front chama a API pelo mesmo domínio (`window.location.origin`), então servindo `frontend/` e `/api/` no mesmo Nginx não há CORS. Se o site ficar em outro domínio (ex.: Netlify), ajuste `API_BASE` no `checkout.html` e `ALLOWED_ORIGINS` no `.env`.

## 3. Testar em sandbox

O final do cartão define o resultado (CVV e validade podem ser quaisquer):

| Final | Resultado |
|---|---|
| 0, 1, 4 | Autorizado |
| 2 | Não autorizado |
| 3 | Cartão expirado |
| 5 | Cartão bloqueado |
| 6 | Timeout |
| 9 | Autorização aleatória |

Exemplo aprovado: `4024 0071 5376 3191`. **Atenção:** os cartões de teste não passam em Luhn — por isso a validação mod10 só é aplicada quando `CIELO_ENV=production`.

Cenários a validar: cartão à vista aprovado e recusado, recorrência 20x, Pix (gera QR; **em sandbox o Pix fica sempre "pendente"** — a confirmação real só é testável em produção com valor simbólico).

Via curl:
```bash
curl -s localhost:8000/api/product | jq
curl -s -X POST localhost:8000/api/checkout/card -H 'Content-Type: application/json' -d '{
  "customer": {"name":"Maria da Silva Teste","email":"maria@teste.com","cpf":"52998224725","phone":"83999998888"},
  "plan": "avista_card",
  "card": {"number":"4024007153763191","holder":"MARIA SILVA","expiry":"12/2030","cvv":"123","brand":"Visa"}}' | jq
```

## 4. Virada para produção — checklist

1. `.env`: `CIELO_ENV=production` + credenciais reais do credenciamento → `systemctl restart pos-checkout`.
2. No site Cielo, configurar a **URL do Post de Notificação**: `https://SEU_DOMINIO/api/webhooks/cielo`.
3. Confirmar `SOFT_DESCRIPTOR` (o que aparece na fatura, máx. 13 caracteres).
4. Fazer 1 venda real de valor baixo em cada modalidade e cancelar pelo site Cielo.
5. Avaliar com a Cielo a habilitação de **3DS/antifraude** (recomendado p/ ticket de R$ 6 mil — reduz chargeback e melhora aprovação).
6. `/api/docs` (Swagger) desliga sozinho em produção.

## Segurança

- Credenciais só em `.env` no servidor — nunca no front nem no git.
- O banco guarda apenas bandeira + últimos 4 dígitos; número e CVV nunca são persistidos nem logados.
- Preços são definidos no backend (`/api/product`) — o front não envia valor nenhum.
- Webhook nunca confia no payload: reconsulta a transação na API de consultas antes de atualizar o pedido.

## Endpoints

| Método | Rota | Função |
|---|---|---|
| GET | `/api/product` | Tabela de preço + ambiente |
| POST | `/api/checkout/card` | Cartão à vista ou recorrência 20x |
| POST | `/api/checkout/pix` | Gera QR Code Pix |
| GET | `/api/orders/{id}` | Status (polling do Pix / obrigado) |
| POST | `/api/webhooks/cielo` | Post de Notificação da Cielo |
| GET | `/api/health` | Health check |
