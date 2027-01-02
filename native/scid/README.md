# Scid's C++ core

These files come from Scid vs. PC 5.0 (`scid_vs_pc-5.0/src`, updated from 4.27 in January 2027), GPL-2.0-or-later (see COPYING). Only the database, PGN, position and tree code is kept. Everything that needs Tcl/Tk is left out.

Changes from the original:

- `charsetconverter.h` and `charsetconverter.cpp`: no Tcl. Text is read as UTF-8, CP850 (DOS) or CP1252, and written back as Latin-1 when a file needs it.
- `stored.cpp`: includes `pgnparse.h` instead of `tkscid.h`.
- `crosstab.cpp` is left out (it needs the spelling checker). The performance rating it gave is computed in `../scidcore.cpp`.

5.0 kept Scid's database format (version 4.0, `.si4`, `.sn4`, `.sg4`), so databases move freely between Scid vs. PC 4.x, 5.0 and Scid Studio. `test/fixtures/scid5` is a small database written by 5.0's own `pgnscid`, and a test opens and saves into it.

To update to a newer Scid vs. PC, copy the new versions of these files over the old ones, keeping the three changes above, and run `npm run native`.

`../scidcore.cpp` is the Node-API binding used by the app. Build it with `npm run native`.
