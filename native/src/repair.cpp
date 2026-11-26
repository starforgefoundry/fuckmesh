#include "repair.hpp"

#include "TriangleMesh.hpp"

namespace fuckmesh {

RepairOutput repair(const IndexedMesh &mesh, const std::function<void(int)> &progress)
{
    Slic3r::TriangleMesh orca;
    orca.its.vertices.reserve(mesh.vertex_count());
    for (std::size_t v = 0; v < mesh.vertex_count(); ++v)
        orca.its.vertices.emplace_back(mesh.vertices[v * AXES], mesh.vertices[v * AXES + 1], mesh.vertices[v * AXES + 2]);
    orca.its.indices.reserve(mesh.triangle_count());
    for (std::size_t t = 0; t < mesh.triangle_count(); ++t)
        orca.its.indices.emplace_back(int(mesh.indices[t * VERTICES_PER_TRIANGLE]), int(mesh.indices[t * VERTICES_PER_TRIANGLE + 1]),
                                      int(mesh.indices[t * VERTICES_PER_TRIANGLE + 2]));

    RepairOutput out;
    out.ok = Slic3r::repair_mesh(orca, &out.stats, &out.error, progress);
    if (!out.ok)
        return out;
    for (const auto &v : orca.its.vertices)
        out.mesh.vertices.insert(out.mesh.vertices.end(), {v.x(), v.y(), v.z()});
    for (const auto &f : orca.its.indices)
        out.mesh.indices.insert(out.mesh.indices.end(), {uint32_t(f[0]), uint32_t(f[1]), uint32_t(f[2])});
    return out;
}

} // namespace fuckmesh
