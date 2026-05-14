@echo off
set PI_USER=berry
set PI_IP=192.168.1.109

echo ============================================
echo    StorageBerry Pi Logs (journalctl)
echo    IP: %PI_IP%
echo    Cikmak icin CTRL+C basin
echo ============================================
echo.

ssh -t %PI_USER%@%PI_IP% "journalctl -u storageberry -f"
