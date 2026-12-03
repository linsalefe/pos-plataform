#!/usr/bin/env bash
# Desenvolvimento local: carrega .env e sobe na porta 8000
set -a; [ -f .env ] && source .env; set +a
exec uvicorn app.main:app --reload --host 0.0.0.0 --port 8000
