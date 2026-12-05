"""Cria crm/backend/.env copiando do .env do Hub só o que o CRM precisa. Não imprime valores."""
import os, sys
hub = os.path.expanduser("~/pos-plataform/backend/.env")
dest = os.path.expanduser("~/pos-plataform/crm/backend/.env")
quero = ["DATABASE_URL", "JWT_SECRET", "EXACT_SPOTTER_TOKEN", "EXACT_NOTE_USER_ID"]
vals = {}
for linha in open(hub, encoding="utf-8"):
    linha = linha.strip()
    if "=" in linha and not linha.startswith("#"):
        k, v = linha.split("=", 1)
        if k.strip() in quero:
            vals[k.strip()] = v.strip()
faltam = [k for k in quero[:3] if not vals.get(k)]
if faltam:
    sys.exit(f"faltando no .env do Hub: {faltam}")
with open(dest, "w", encoding="utf-8") as f:
    f.write("# Gerado por deploy/montar_env.py a partir do .env do Hub\n")
    for k in quero:
        if k in vals:
            f.write(f"{k}={vals[k]}\n")
    f.write("CRM_SYNC_LIGADO=true\nCRM_SYNC_MINUTOS=10\nEXACT_INTERVALO_S=1.5\nCRM_EXACT_TIMELINE=true\n")
os.chmod(dest, 0o600)
print("ok:", ", ".join(k for k in quero if k in vals))
