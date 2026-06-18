#!/usr/bin/env bash
# Launch the local ACE-Step API server with the settings proven on this
# machine (M1 Max 32GB). Default settings OOM during VAE decode; do not
# remove the memory flags.
set -euo pipefail

ACESTEP_DIR="${ACESTEP_DIR:-$HOME/ACE-Step-1.5}"

if curl -sf -m 2 http://127.0.0.1:8001/health >/dev/null 2>&1; then
  echo "ACE-Step API already running on port 8001."
  exit 0
fi

if [ ! -d "$ACESTEP_DIR" ]; then
  echo "ACE-Step checkout not found at: $ACESTEP_DIR" >&2
  echo "Set ACESTEP_DIR to your local ACE-Step 1.5 directory, e.g.:" >&2
  echo "  ACESTEP_DIR=\"\$HOME/path/to/ACE-Step-1.5\" $0" >&2
  exit 1
fi

cd "$ACESTEP_DIR"
exec env \
  ACESTEP_LM_BACKEND=mlx \
  TOKENIZERS_PARALLELISM=false \
  ACESTEP_INIT_LLM=true \
  ACESTEP_SAVE_MEMORY=1 \
  ACESTEP_MLX_VAE_CHUNK=256 \
  uv run acestep-api --host 127.0.0.1 --port 8001 --lm-model-path acestep-5Hz-lm-0.6B
