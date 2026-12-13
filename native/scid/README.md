# Scid's C++ core

These files come from Scid vs. PC 4.27 (`scid_vs_pc-4.27/src`), GPL-2.0-or-later (see COPYING). Only the database, PGN, position and tree code is kept. Everything that needs Tcl/Tk is left out.

Changes from the original:

- `charsetconverter.h` and `charsetconverter.cpp`: no Tcl. Text is read as UTF-8, CP850 (DOS) or CP1252, and written back as Latin-1 when a file needs it.
- `stored.cpp`: includes `pgnparse.h` instead of `tkscid.h`.
- `crosstab.cpp` is left out (it needs the spelling checker). The performance rating it gave is computed in `../scidcore.cpp`.

`../scidcore.cpp` is the Node-API binding used by the app. Build it with `npm run native`.
