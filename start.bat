@echo off
chcp 65001 >nul
cd /d "%~dp0"
echo Starting Xiaoyuzhou Studio on http://127.0.0.1:8765 ...
start "" "http://127.0.0.1:8765"

set "UV_PY=%USERPROFILE%\AppData\Roaming\uv\python\cpython-3.11-windows-x86_64-none\python.exe"
if exist "%UV_PY%" (
  "%UV_PY%" server.py 8765
  goto :end
)

where python >nul 2>nul
if %errorlevel%==0 (
  python server.py 8765
  goto :end
)

where py >nul 2>nul
if %errorlevel%==0 (
  py server.py 8765
  goto :end
)

echo Python 3 not found. Please install Python 3.8+ or deploy to Cloudflare Workers.
:end
pause
