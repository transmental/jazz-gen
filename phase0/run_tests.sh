#!/usr/bin/env bash
# Phase 0 test batch: four contrasting 2-minute lobby-jazz recipes.
set -euo pipefail
cd "$(dirname "${BASH_SOURCE[0]}")"

./generate.sh ballad_trio \
  "smooth jazz ballad, intimate piano trio, warm grand piano, upright bass, soft brushed drums, late night hotel lobby, elegant, relaxed, high fidelity studio recording, warm analog tone" \
  68 "Db Major" 120 false

./generate.sh midtempo_swing \
  "mellow swing jazz, piano trio with vibraphone, walking upright bass, brushes on snare, sophisticated cocktail lounge, gentle, classy, warm room ambience" \
  84 "F Major" 120 false

./generate.sh bossa_lounge \
  "smooth bossa nova lounge, nylon string guitar, soft rhodes electric piano, upright bass, light brushed percussion, coffee shop on a rainy afternoon, warm, intimate" \
  76 "A Minor" 120 false

./generate.sh muted_trumpet \
  "late night jazz ballad, muted trumpet lead, mellow piano trio, upright bass, brushed drums, dim fancy hotel bar, romantic, smoky, vintage warm recording" \
  64 "Bb Major" 120 false

echo "All test generations complete. Files in ./output/"
