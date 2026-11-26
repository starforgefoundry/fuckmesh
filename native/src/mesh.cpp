#include "mesh.hpp"

#include <algorithm>
#include <cstring>
#include <limits>
#include <unordered_map>
#include <utility>

namespace fuckmesh {

namespace {

using VertexBits = std::array<uint32_t, AXES>;

struct VertexBitsHash
{
    std::size_t operator()(const VertexBits &v) const
    {
        constexpr std::size_t GOLDEN = 0x9E3779B97F4A7C15ull;
        return ((std::size_t(v[0]) * GOLDEN) ^ v[1]) * GOLDEN ^ v[2];
    }
};

const float *vertex(const IndexedMesh &mesh, uint32_t index) { return &mesh.vertices[std::size_t(index) * AXES]; }

} // namespace

IndexedMesh index_soup(const float *soup, std::size_t triangle_count)
{
    IndexedMesh mesh;
    std::unordered_map<VertexBits, uint32_t, VertexBitsHash> index_of;
    index_of.reserve(triangle_count * VERTICES_PER_TRIANGLE / 2);
    mesh.indices.reserve(triangle_count * VERTICES_PER_TRIANGLE);
    for (std::size_t corner = 0; corner < triangle_count * VERTICES_PER_TRIANGLE; ++corner) {
        const float *p = soup + corner * AXES;
        VertexBits bits;
        std::memcpy(bits.data(), p, sizeof(bits));
        const auto [it, inserted] = index_of.try_emplace(bits, uint32_t(mesh.vertex_count()));
        if (inserted)
            mesh.vertices.insert(mesh.vertices.end(), p, p + AXES);
        mesh.indices.push_back(it->second);
    }
    return mesh;
}

Bounds bounds_of(const IndexedMesh &mesh)
{
    Bounds b;
    b.min.fill(std::numeric_limits<double>::max());
    b.max.fill(std::numeric_limits<double>::lowest());
    for (uint32_t i : mesh.indices)
        for (std::size_t a = 0; a < AXES; ++a) {
            b.min[a] = std::min(b.min[a], double(vertex(mesh, i)[a]));
            b.max[a] = std::max(b.max[a], double(vertex(mesh, i)[a]));
        }
    return b;
}

MeshInfo inspect(const IndexedMesh &mesh)
{
    MeshInfo info;
    info.triangles = mesh.triangle_count();
    info.bounds    = bounds_of(mesh);

    std::vector<std::pair<uint32_t, uint32_t>> edges;
    edges.reserve(mesh.indices.size());
    for (std::size_t t = 0; t < info.triangles; ++t) {
        const uint32_t *f = &mesh.indices[t * VERTICES_PER_TRIANGLE];
        for (std::size_t k = 0; k < VERTICES_PER_TRIANGLE; ++k)
            edges.push_back(std::minmax(f[k], f[(k + 1) % VERTICES_PER_TRIANGLE]));
        const float *a = vertex(mesh, f[0]), *b = vertex(mesh, f[1]), *c = vertex(mesh, f[2]);
        info.volume += (double(a[0]) * (double(b[1]) * c[2] - double(b[2]) * c[1]) - double(a[1]) * (double(b[0]) * c[2] - double(b[2]) * c[0]) +
                        double(a[2]) * (double(b[0]) * c[1] - double(b[1]) * c[0])) / 6.;
    }
    std::sort(edges.begin(), edges.end());
    for (std::size_t i = 0; i < edges.size();) {
        std::size_t j = i + 1;
        while (j < edges.size() && edges[j] == edges[i])
            ++j;
        if (j - i == 1)
            ++info.open_edges;
        else if (j - i > 2)
            ++info.nonmanifold_edges;
        i = j;
    }
    return info;
}

IndexedMesh extract_triangles(const IndexedMesh &mesh, const std::vector<std::size_t> &triangles)
{
    constexpr uint32_t UNUSED = std::numeric_limits<uint32_t>::max();
    IndexedMesh out;
    std::vector<uint32_t> remap(mesh.vertex_count(), UNUSED);
    out.indices.reserve(triangles.size() * VERTICES_PER_TRIANGLE);
    for (std::size_t t : triangles)
        for (std::size_t k = 0; k < VERTICES_PER_TRIANGLE; ++k) {
            const uint32_t v = mesh.indices[t * VERTICES_PER_TRIANGLE + k];
            if (remap[v] == UNUSED) {
                remap[v] = uint32_t(out.vertex_count());
                out.vertices.insert(out.vertices.end(), vertex(mesh, v), vertex(mesh, v) + AXES);
            }
            out.indices.push_back(remap[v]);
        }
    return out;
}

void append(IndexedMesh &target, const IndexedMesh &source)
{
    const uint32_t offset = uint32_t(target.vertex_count());
    target.vertices.insert(target.vertices.end(), source.vertices.begin(), source.vertices.end());
    for (uint32_t i : source.indices)
        target.indices.push_back(i + offset);
}

void translate(IndexedMesh &mesh, const std::array<double, AXES> &offset)
{
    for (std::size_t i = 0; i < mesh.vertices.size(); ++i)
        mesh.vertices[i] = float(mesh.vertices[i] + offset[i % AXES]);
}

} // namespace fuckmesh
