# Orca mesh repair

`MeshRepair.cpp` and `MeshRepair.hpp` are copied unchanged from OrcaSlicer (`src/libslic3r/`) at the commit in `UPSTREAM_COMMIT`. They are AGPL-3.0, like the rest of this project.

`native/shim/` stands in for the parts of libslic3r, Boost.Log and TBB they include, so the files compile on their own and in WASM (with plain threads and no GMP). Its `CGAL/FPU.h` keeps interval arithmetic exact in WASM, which cannot switch the FPU rounding mode.

To update, copy both files from a newer Orca checkout, update `UPSTREAM_COMMIT`, and run `mise run native:cli` and `pnpm test`.

The design notes are in Orca's `docs/HLSD/mesh-repair.md`.
