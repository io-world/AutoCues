@echo off
title AutoCues
setlocal
cd /d "%~dp0"

rem Keep the Python environment out of OneDrive
set "UV_PROJECT_ENVIRONMENT=%LOCALAPPDATA%\AutoCues\venv"
set "UV_LINK_MODE=copy"

where uv >nul 2>nul
if errorlevel 1 (
    echo uv was not found. Install it from https://docs.astral.sh/uv/
    pause
    exit /b 1
)

echo Starting AutoCues...
uv run --locked autocues.py
if errorlevel 1 pause
