@echo off
set PI_USER=berry
set PI_IP=192.168.1.109
set PI_PATH=~/StorageBerry

echo ============================================
echo    StorageBerry Deploy Script
echo ============================================
echo.

REM ── SSH Key kurulumu (Bir kere yapar, bir daha sifre sormaz) ──
if not exist "%USERPROFILE%\.ssh\id_rsa.pub" (
    echo [0/6] SSH anahtari olusturuluyor...
    ssh-keygen -t rsa -b 2048 -N "" -f "%USERPROFILE%\.ssh\id_rsa"
)

REM Anahtar Pi'ye kopyalanmis mi kontrol et (sessizce test et)
ssh -o BatchMode=yes -o ConnectTimeout=5 %PI_USER%@%PI_IP% "echo ok" >nul 2>&1
if %errorlevel% neq 0 (
    echo.
    echo [!] Ilk seferlik sifre gerekiyor. Sifre: 78831015
    echo     Bundan sonra bir daha sifre SORMAYACAK.
    echo.
    type "%USERPROFILE%\.ssh\id_rsa.pub" | ssh %PI_USER%@%PI_IP% "mkdir -p ~/.ssh && cat >> ~/.ssh/authorized_keys && chmod 600 ~/.ssh/authorized_keys && chmod 700 ~/.ssh"
)

echo [1/6] Pi uzerindeki servis DURDURULUYOR...
ssh -t %PI_USER%@%PI_IP% "sudo systemctl stop storageberry; sudo killall -9 node 2>/dev/null; sudo fuser -k 5000/tcp 2>/dev/null; sudo fuser -k 1900/tcp 2>/dev/null; echo 'Pi temizlendi.'"

echo [2/6] Client BUILD aliniyor...
cd client
if exist dist rd /s /q dist
call npm install
call npm run build
if %errorlevel% neq 0 (
    echo.
    echo !! BUILD HATASI !! Lutfen App.jsx dosyasini kontrol et.
    pause
    exit /b
)
cd ..

echo [3/6] Dosyalar Pi'ye gonderiliyor...
scp -r client\dist %PI_USER%@%PI_IP%:%PI_PATH%/client/
scp server\*.js server\package*.json %PI_USER%@%PI_IP%:%PI_PATH%/server/

echo [4/6] Nginx config guncelleniyor...
scp nginx_config.conf %PI_USER%@%PI_IP%:/tmp/storageberry_nginx.conf
ssh -t %PI_USER%@%PI_IP% "sudo cp /tmp/storageberry_nginx.conf /etc/nginx/sites-available/storageberry && sudo ln -sf /etc/nginx/sites-available/storageberry /etc/nginx/sites-enabled/storageberry && sudo rm -f /etc/nginx/sites-enabled/default && sudo nginx -t && sudo systemctl reload nginx && echo 'Nginx guncellendi.'"

echo [5/6] Pi uzerinde npm install ve servis baslatiliyor...
ssh -t %PI_USER%@%PI_IP% "cd %PI_PATH%/server && npm install --production && sudo systemctl daemon-reload && sudo systemctl enable storageberry && sudo systemctl start storageberry"

echo [6/6] Log kontrol ediliyor...
timeout /t 3 /nobreak >nul
ssh -t %PI_USER%@%PI_IP% "journalctl -u storageberry -n 20 --no-pager"

echo.
echo ============================================
echo    DEPLOY TAMAMLANDI!
echo    Web UI:  http://%PI_IP%:5000
echo    DAVx5:   http://%PI_IP%:5000/cdav/
echo ============================================
pause
