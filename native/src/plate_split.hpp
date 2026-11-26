#pragma once

#include "mesh.hpp"

#include <string>
#include <vector>

namespace fuckmesh {

struct PlateChunk
{
    int         column = 0;
    int         row    = 0;
    IndexedMesh mesh;
};

struct PlateSplit
{
    std::vector<PlateChunk> chunks;
    int                     columns = 0;
    int                     rows    = 0;
    double                  cell_x  = 0.;
    double                  cell_y  = 0.;
    // False when a shell stayed open after repair, so its cut faces were left open.
    bool                    capped   = true;
    // True when the input was not a closed manifold and went through repair first.
    bool                    repaired = false;
    // Set when the chunk size can't be used; nothing is cut then.
    std::string             error;
};

// Cuts the mesh into a grid of equal cells no larger than max_x by max_y in XY. Height is not cut.
PlateSplit split_to_plate(const IndexedMesh &mesh, double max_x, double max_y);

// Equal cells covering [low, high], each at most max_cell wide.
std::vector<double> cell_edges(double low, double high, double max_cell);

} // namespace fuckmesh
