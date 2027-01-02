#!/usr/bin/env bash
# Builds native/scidcore.node: Scid's C++ database engine as a Node-API module.
# Node-API is ABI-stable, so one build works in every Electron version.
#
#   npm run native             # builds for this machine
#   ARCH=x86_64 npm run native # macOS: build for Intel on Apple silicon
set -euo pipefail
ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SRC="$ROOT/native"
PLATFORM="$(node -p process.platform)"
NODE_ARCH="$(node -p process.arch)"
OUT="$ROOT/resources/native/$PLATFORM-${ARCH_DIR:-$NODE_ARCH}"
OBJ="$ROOT/build/native-obj/$PLATFORM-${ARCH_DIR:-$NODE_ARCH}"
mkdir -p "$OUT" "$OBJ"

CXX="${CXX:-c++}"
NAPI_INC="$(cd "$ROOT" && node -p "require('path').resolve(require('node-api-headers').include_dir)")"
ADDON_INC="$ROOT/node_modules/node-addon-api"
FLAGS=(-O2 -fPIC -w -DNAPI_VERSION=8 -DNAPI_CPP_EXCEPTIONS -fexceptions
       -I"$SRC/scid" -I"$NAPI_INC" -I"$ADDON_INC")
LINK=(-shared)
if [ "$PLATFORM" = darwin ]; then
  FLAGS+=(-mmacosx-version-min=11.0)
  [ -n "${ARCH:-}" ] && FLAGS+=(-arch "$ARCH")
  LINK+=(-undefined dynamic_lookup)
fi

JOBS="$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)"
cd "$SRC"
SOURCES=(scidcore.cpp scid/*.cpp scid/universalchardet/*.cpp)
# A changed header can change the layout of a class, so it rebuilds everything.
NEWEST_H="$(ls -t scid/*.h scid/universalchardet/*.h | head -1)"
echo "Compiling ${#SOURCES[@]} files with $CXX"
pids=()
for f in "${SOURCES[@]}"; do
  o="$OBJ/$(echo "$f" | tr / _).o"
  if [ -f "$o" ] && [ "$o" -nt "$f" ] && [ "$o" -nt "$NEWEST_H" ]; then continue; fi
  std=-std=c++11; [ "$f" = scidcore.cpp ] && std=-std=c++17
  "$CXX" "${FLAGS[@]}" "$std" -c "$f" -o "$o" &
  pids+=($!)
  if [ "${#pids[@]}" -ge "$JOBS" ]; then wait "${pids[0]}"; pids=("${pids[@]:1}"); fi
done
for p in "${pids[@]}"; do wait "$p"; done
"$CXX" "${FLAGS[@]}" "$OBJ"/*.o "${LINK[@]}" -lz -o "$OUT/scidcore.node"
echo "Built $OUT/scidcore.node"
