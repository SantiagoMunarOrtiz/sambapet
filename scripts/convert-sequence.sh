#!/bin/bash
# Converts the supplied 3D Chrome Water Filter PNG sequence to optimized WebP frames.
# Enumerates sorted PNG files with a strict contiguous counter (001..195 for desktop,
# 001..098 for mobile) so there are zero missing frame indices.
set -e

SRC="${1:-_MConverter.eu_Chrome_water_filter_disassembles_1080p_20261025204519}"
OUT="${2:-public/sequence}"

rm -rf "$OUT/desktop" "$OUT/mobile"
mkdir -p "$OUT/desktop" "$OUT/mobile"

convert_one() {
  f="$1"
  out="$2"
  idx="$3"
  n=$(printf "%03d" "$idx")
  cwebp -quiet -q 74 -m 4 -resize 1600 0 "$f" -o "$out/desktop/frame_$n.webp"
  if [ $((idx % 2)) -eq 1 ]; then
    m=$(printf "%03d" $(( (idx + 1) / 2 )))
    cwebp -quiet -q 70 -m 4 -resize 828 0 "$f" -o "$out/mobile/frame_$m.webp"
  fi
}
export -f convert_one

idx=0
for f in $(ls "$SRC"/*.png | sort); do
  idx=$((idx + 1))
  convert_one "$f" "$OUT" "$idx" &
  if [ $((idx % 8)) -eq 0 ]; then
    wait
  fi
done
wait

echo "desktop: $(ls "$OUT/desktop" | wc -l)  mobile: $(ls "$OUT/mobile" | wc -l)"
du -sh "$OUT/desktop" "$OUT/mobile"
