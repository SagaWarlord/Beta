@echo off
cd /d "%~dp0"
if not exist .venv\Scripts\python.exe python -m venv .venv
if not exist .venv\Scripts\python.exe py -3 -m venv .venv
if not exist .venv\Scripts\python.exe goto fail
if not exist .venv\ready.txt (
 .venv\Scripts\python.exe -m pip install -r requirements.txt
 if errorlevel 1 goto fail
 echo OK > .venv\ready.txt
)
echo Open http://localhost:8000 or for WiFi use the PC IPv4 address on both devices.
if "Local"=="WiFi" ipconfig | findstr IPv4
.venv\Scripts\python.exe -m uvicorn main:app --host 127.0.0.1 --port 8000 --no-access-log
pause
exit /b
:fail
echo Check Python 3.12 and the internet connection.
pause
