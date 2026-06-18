#!/usr/bin/env bash
# Phase 0: submit one generation task to the local ACE-Step API and wait for the result.
# Usage: ./generate.sh <name> <prompt> <bpm> <key> <duration_s> [thinking] [extra_json]
# extra_json is merged into the payload, e.g. '{"infer_method":"sde"}'
set -euo pipefail

API="http://127.0.0.1:8001"
OUT_DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)/output"
NAME="$1"
PROMPT="$2"
BPM="$3"
KEY="$4"
DURATION="${5:-120}"
THINKING="${6:-false}"
EXTRA="${7:-}"
[ -z "$EXTRA" ] && EXTRA='{}'

payload=$(jq -n \
  --arg prompt "$PROMPT" \
  --arg key "$KEY" \
  --argjson bpm "$BPM" \
  --argjson duration "$DURATION" \
  --argjson thinking "$THINKING" \
  --argjson extra "$EXTRA" \
  '{prompt: $prompt, lyrics: "", bpm: $bpm, key_scale: $key,
    audio_duration: $duration, thinking: $thinking, audio_format: "mp3",
    time_signature: "4"} + $extra')

echo "[$NAME] submitting..."
task_id=$(curl -sf -X POST "$API/release_task" \
  -H 'Content-Type: application/json' \
  -d "$payload" | jq -r '.data.task_id // .data.taskId // empty')

if [[ -z "$task_id" ]]; then
  echo "[$NAME] ERROR: no task_id returned" >&2
  exit 1
fi
echo "[$NAME] task_id=$task_id"

start=$(date +%s)
while true; do
  resp=$(curl -sf -X POST "$API/query_result" \
    -H 'Content-Type: application/json' \
    -d "{\"task_id_list\": [\"$task_id\"]}")
  status=$(echo "$resp" | jq -r '.data[0].status')
  if [[ "$status" == "1" ]]; then
    break
  elif [[ "$status" == "2" ]]; then
    echo "[$NAME] FAILED:" >&2
    echo "$resp" | jq '.data[0]' >&2
    exit 1
  fi
  sleep 10
done
elapsed=$(( $(date +%s) - start ))

# result is a JSON string: array of {file, seed_value, metas, ...}
result=$(echo "$resp" | jq -r '.data[0].result')
echo "$result" | jq '.' > "$OUT_DIR/${NAME}.json"

i=0
echo "$result" | jq -r '.[].file' | while read -r url; do
  suffix=""
  [[ $i -gt 0 ]] && suffix="_$i"
  curl -sf "$API$url" -o "$OUT_DIR/${NAME}${suffix}.mp3"
  echo "[$NAME] saved $OUT_DIR/${NAME}${suffix}.mp3 (${elapsed}s generation, seed: $(echo "$result" | jq -r '.[0].seed_value'))"
  i=$((i+1))
done
