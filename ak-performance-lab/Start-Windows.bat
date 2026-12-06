@echo off
chcp 65001 >nul
cd /d "%~dp0"
title AK PERFORMANCE//LAB
where py >nul 2>nul && (set "PY=py -3") || (set "PY=python")
%PY% --version >nul 2>nul
if errorlevel 1 (
  echo.
  echo  Python ist noch nicht installiert.
  echo  Bitte von python.org installieren und dabei "Add python.exe to PATH" anhaken.
  echo.
  start https://www.python.org/downloads/
  pause
  exit /b 1
)
if not exist ".venv\Scripts\python.exe" (
  echo Erster Start: richte die Software ein ...
  %PY% -m venv .venv
)
".venv\Scripts\python.exe" -m pip install --disable-pip-version-check -q -r requirements.txt
".venv\Scripts\python.exe" run.py
pause
