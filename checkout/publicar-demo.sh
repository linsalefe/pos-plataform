#!/usr/bin/env bash
# Publica checkout/frontend/ em /var/www/pos-demo, servido em https://hub.cenatdata.online/pos-demo/
# (o nginx roda como www-data e não lê /home/ubuntu, por isso a cópia).
set -euo pipefail
cd "$(dirname "$0")"
sudo mkdir -p /var/www/pos-demo
sudo rsync -a --delete frontend/ /var/www/pos-demo/
sudo chown -R root:root /var/www/pos-demo
sudo find /var/www/pos-demo -type f -exec chmod 644 {} +
echo "publicado: https://hub.cenatdata.online/pos-demo/"
