#!/usr/bin/env bash
# Builds the headless Scid engine (tcscid) that the app talks to.
# It compiles a private, static copy of Tcl so the app does not depend on
# whatever Tcl/Tk the system has (macOS has deprecated its own).
#
# Usage: scripts/build-tcscid.sh            (downloads sources)
#        SCID_SRC=/path/to/scid_vs_pc-4.27 TCL_SRC=/path/to/tcl8.6.14 scripts/build-tcscid.sh
set -euo pipefail

ROOT="$(cd "$(dirname "$0")/.." && pwd)"
SCID_VERSION="${SCID_VERSION:-4.27}"
TCL_VERSION="${TCL_VERSION:-8.6.14}"
WORK="${WORK:-$ROOT/build/engine}"
JOBS="${JOBS:-$(getconf _NPROCESSORS_ONLN 2>/dev/null || echo 4)}"

case "$(uname -s)" in
  Darwin) PLATFORM=darwin ;;
  Linux)  PLATFORM=linux ;;
  *) echo "Unsupported OS: $(uname -s) (use WSL or build on macOS/Linux)"; exit 1 ;;
esac
case "$(uname -m)" in
  arm64|aarch64) ARCH=arm64 ;;
  x86_64|amd64)  ARCH=x64 ;;
  *) ARCH="$(uname -m)" ;;
esac
OUT="$ROOT/resources/bin/$PLATFORM-$ARCH"
mkdir -p "$WORK" "$OUT"

fetch() { # url dest
  [ -f "$2" ] || curl -fL --retry 3 -o "$2" "$1"
}

# 1. Sources
if [ -z "${TCL_SRC:-}" ]; then
  fetch "https://prdownloads.sourceforge.net/tcl/tcl$TCL_VERSION-src.tar.gz" "$WORK/tcl.tgz"
  rm -rf "$WORK/tcl$TCL_VERSION"; tar -xzf "$WORK/tcl.tgz" -C "$WORK"
  TCL_SRC="$WORK/tcl$TCL_VERSION"
fi
if [ -z "${SCID_SRC:-}" ]; then
  fetch "https://sourceforge.net/projects/scidvspc/files/source/scid_vs_pc-$SCID_VERSION.tgz/download" "$WORK/scid.tgz"
  rm -rf "$WORK/scid_vs_pc-$SCID_VERSION"; tar -xzf "$WORK/scid.tgz" -C "$WORK"
  SCID_SRC="$WORK/scid_vs_pc-$SCID_VERSION"
fi

# 2. Static Tcl
TCL_PREFIX="$WORK/tcl-install"
if [ ! -f "$TCL_PREFIX/lib/libtcl8.6.a" ]; then
  echo ">> Building static Tcl $TCL_VERSION"
  ( cd "$TCL_SRC/unix"
    EXTRA=""
    [ "$PLATFORM" = darwin ] && EXTRA="--disable-corefoundation"
    ./configure --prefix="$TCL_PREFIX" --disable-shared --enable-threads $EXTRA >/dev/null
    make -j"$JOBS" >/dev/null
    make install >/dev/null )
fi
ln -sf "$TCL_PREFIX/bin/tclsh8.6" "$TCL_PREFIX/bin/tclsh"

# 3. tcscid
echo ">> Building tcscid from Scid vs. PC $SCID_VERSION"
LIBS="$TCL_PREFIX/lib/libtcl8.6.a -lz -lpthread -lm"
[ "$PLATFORM" = linux ] && LIBS="$LIBS -ldl"
( cd "$SCID_SRC"
  PATH="$TCL_PREFIX/bin:$PATH" ./configure >/dev/null 2>&1 || true
  # tkscid.h pulls in tk.h for the Tk build only; tcscid is compiled with -DTCL_ONLY,
  # but a few shared objects include the header without it, so give them a stub.
  mkdir -p "$WORK/stub"; [ -f "$WORK/stub/tk.h" ] || printf '/* stub: Tk not used by tcscid */\n' > "$WORK/stub/tk.h"
  rm -f tcscid src/*.o src/*/*.o
  make -j"$JOBS" tcscid \
    TCL_INCLUDE="-I$TCL_PREFIX/include -I$WORK/stub" \
    TCL_LIBRARY="$LIBS" \
    TK_LIBRARY="" >/dev/null )

cp "$SCID_SRC/tcscid" "$OUT/tcscid"
strip "$OUT/tcscid" 2>/dev/null || true

# 4. Tcl's own script library (init.tcl etc.) - shared by all platforms
rm -rf "$ROOT/resources/tcl8.6"
cp -R "$TCL_PREFIX/lib/tcl8.6" "$ROOT/resources/tcl8.6"

# 5. Sample data that ships with Scid
mkdir -p "$ROOT/resources/bases" "$ROOT/resources/books"
cp "$SCID_SRC"/bases/*.s?4 "$ROOT/resources/bases/" 2>/dev/null || true
cp "$SCID_SRC"/books/*.bin "$ROOT/resources/books/" 2>/dev/null || true
cp "$SCID_SRC/scid.eco" "$ROOT/resources/" 2>/dev/null || true

echo ">> Done: $OUT/tcscid"
