#!/usr/bin/env bash
# Start the HafaFish marketplace server
set -e
cd "$(dirname "$0")"
pip install -r requirements.txt -q
python3 -m uvicorn app.main:app --host 0.0.0.0 --port 8000 --reload
