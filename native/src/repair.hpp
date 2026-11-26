#pragma once

#include "MeshRepair.hpp"
#include "mesh.hpp"

#include <functional>
#include <string>

namespace fuckmesh {

struct RepairOutput
{
    bool                    ok = false;
    std::string             error;
    IndexedMesh             mesh;
    Slic3r::MeshRepairStats stats;
};

// Orca's Fix Model. progress gets 0..100.
RepairOutput repair(const IndexedMesh &mesh, const std::function<void(int)> &progress = {});

} // namespace fuckmesh
