#!/bin/bash
cd "$(dirname "$0")"
if ! command -v python3 >/dev/null 2>&1; then
  echo "Python 3 ist noch nicht installiert. Bitte von python.org installieren."
  open "https://www.python.org/downloads/"
  read -r -p "Enter zum Schließen"
  exit 1
fi
if [ ! -x .venv/bin/python ]; then
  echo "Erster Start: richte die Software ein ..."
  python3 -m venv .venv
fi
.venv/bin/python -m pip install --disable-pip-version-check -q -r requirements.txt
.venv/bin/python run.py
