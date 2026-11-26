#pragma once

#include <array>
#include <cstddef>
#include <cstdint>
#include <vector>

namespace fuckmesh {

constexpr std::size_t AXES                  = 3;
constexpr std::size_t VERTICES_PER_TRIANGLE = 3;
constexpr std::size_t FLOATS_PER_TRIANGLE   = AXES * VERTICES_PER_TRIANGLE;

struct IndexedMesh
{
    std::vector<float>    vertices; // xyz per vertex
    std::vector<uint32_t> indices;  // 3 per triangle

    std::size_t triangle_count() const { return indices.size() / VERTICES_PER_TRIANGLE; }
    std::size_t vertex_count() const { return vertices.size() / AXES; }
};

struct Bounds
{
    std::array<double, AXES> min{};
    std::array<double, AXES> max{};
};

struct MeshInfo
{
    std::size_t triangles         = 0;
    Bounds      bounds;
    std::size_t open_edges        = 0;
    std::size_t nonmanifold_edges = 0;
    double      volume            = 0.;
};

// Shares bitwise identical corners, as STL loaders do.
IndexedMesh index_soup(const float *soup, std::size_t triangle_count);

Bounds   bounds_of(const IndexedMesh &mesh);
MeshInfo inspect(const IndexedMesh &mesh);

// The triangles listed, renumbered over the vertices they use.
IndexedMesh extract_triangles(const IndexedMesh &mesh, const std::vector<std::size_t> &triangles);

void append(IndexedMesh &target, const IndexedMesh &source);
void translate(IndexedMesh &mesh, const std::array<double, AXES> &offset);

} // namespace fuckmesh
