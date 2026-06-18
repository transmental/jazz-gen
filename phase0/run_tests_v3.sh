#!/usr/bin/env bash
# Round 2: A/B test for human feel and solo sections.
# Same musical territory, three different looseness levers.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

LIVE_TRIO="smooth jazz, live piano trio session recorded in one take, warm grand piano, improvised piano solo in the middle, walking upright bass, soft brushed drums played slightly behind the beat, relaxed loose timing, subtle human imperfections, late night hotel lobby, warm analog room recording with natural ambience"

LIVE_QUARTET="late night jazz quartet, live session feel, muted trumpet taking an expressive improvised solo, mellow piano comping, walking upright bass with a short bass solo, brushed drums, behind-the-beat phrasing, tasteful imperfection, dim fancy hotel bar, vintage warm recording"

# A: prompt changes only (baseline lever)
./generate.sh live_feel_prompt \
  "$LIVE_TRIO" 72 "Eb Major" 126 false

# B: stochastic SDE sampler for organic texture
./generate.sh live_feel_sde \
  "$LIVE_TRIO" 72 "Eb Major" 126 false '{"infer_method":"sde"}'

# C: LM thinking mode plans musical structure (solos, sections)
./generate.sh live_feel_thinking \
  "$LIVE_QUARTET" 66 "Bb Major" 134 true '{"lm_model_path":"acestep-5Hz-lm-0.6B","lm_temperature":0.9}'

echo "All v3 test generations complete. Files in ./output/"
