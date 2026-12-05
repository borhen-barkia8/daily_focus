#!/usr/bin/env bash
set -euo pipefail

cd "$(dirname "$0")"

if command -v docker >/dev/null 2>&1 && docker compose version >/dev/null 2>&1; then
  echo "Starting Daily Focus with Docker (persistent data)..."
  docker compose up --build -d
  echo ""
  echo "Running at: http://localhost:3000"
  echo "Data volume: daily_focus_data (/app/data/state.json)"
  echo ""
  echo "Logs:  docker compose logs -f"
  echo "Stop:  docker compose down"
  exit 0
fi

if command -v docker-compose >/dev/null 2>&1; then
  echo "Starting Daily Focus with docker-compose (persistent data)..."
  docker-compose up --build -d
  echo ""
  echo "Running at: http://localhost:3000"
  exit 0
fi

echo "Docker Compose not found. Starting local Node server (data in ./data)..."
if [ ! -d node_modules ]; then
  npm install
fi
if [ ! -d dist ]; then
  npm run build
fi
mkdir -p data
echo "Running at: http://localhost:3000"
exec npm run start
