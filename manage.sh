#!/bin/bash

# Renkler
GREEN='\033[0;32m'
NC='\033[0m'

echo -e "${GREEN}--- StorageBerry Pi Yönetim Paneli ---${NC}"

# 1. Klasöre git
cd ~/StorageBerry

# 2. Server Bağımlılıklarını Kontrol Et
echo "[1/3] Server bağımlılıkları yükleniyor..."
cd server
npm install --production

# 3. Portları Temizle (EADDRINUSE hatasını önlemek için)
echo "[2/3] Portlar temizleniyor (5000 ve 1900)..."
sudo fuser -k 5000/tcp 2>/dev/null
sudo fuser -k 1900/tcp 2>/dev/null

# 4. Servisi Yeniden Başlat
echo "[3/3] Servis (systemd) yeniden başlatılıyor..."
sudo systemctl restart storageberry

echo -e "${GREEN}Sistem başarıyla güncellendi ve başlatıldı!${NC}"
echo "Logları görmek için: journalctl -u storageberry -f"
