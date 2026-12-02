#!/usr/bin/env bash
set -euo pipefail

ROOT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT_DIR"

PIDS=()

cleanup() {
  for pid in "${PIDS[@]:-}"; do
    if kill -0 "$pid" 2>/dev/null; then
      kill "$pid" 2>/dev/null || true
    fi
  done
}
trap cleanup EXIT INT TERM

echo "Starting Phantasy OSS server (:3001)..."
bun run server:oss &
PIDS+=($!)

echo "Starting Phantasy web app (:3010)..."
bun run --filter app serve &
PIDS+=($!)

echo "Waiting for :3001 and :3010..."
for _ in $(seq 1 60); do
  if curl -sf http://127.0.0.1:3001/health >/dev/null && curl -sf http://127.0.0.1:3010 >/dev/null; then
    break
  fi
  sleep 1
done

echo "Launching Phantasy Desktop (Tauri)..."
bun run --cwd desktop tauri dev
