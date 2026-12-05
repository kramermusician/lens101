#!/bin/bash
# LoopGrid Web on this Mac (the camera needs localhost or https). Safe to run twice.
cd "$(dirname "$0")"
PORT=8941
if ! lsof -iTCP:$PORT -sTCP:LISTEN >/dev/null 2>&1; then
  nohup python3 -m http.server $PORT >/dev/null 2>&1 &
  sleep 1
fi
open -a "Google Chrome" "http://localhost:$PORT/index.html" 2>/dev/null || open "http://localhost:$PORT/index.html"
echo "LoopGrid Web is at http://localhost:$PORT/index.html"
