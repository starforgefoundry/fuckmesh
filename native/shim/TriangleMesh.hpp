#pragma once

#include <array>
#include <cmath>
#include <utility>
#include <vector>

namespace Slic3r {

struct stl_vertex
{
    std::array<float, 3> v;
    stl_vertex(float x, float y, float z) : v{x, y, z} {}
    float x() const { return v[0]; }
    float y() const { return v[1]; }
    float z() const { return v[2]; }
    bool  allFinite() const { return std::isfinite(v[0]) && std::isfinite(v[1]) && std::isfinite(v[2]); }
};

struct stl_triangle_vertex_indices
{
    std::array<int, 3> v;
    stl_triangle_vertex_indices(int a, int b, int c) : v{a, b, c} {}
    int operator[](std::size_t i) const { return v[i]; }
};

struct indexed_triangle_set
{
    std::vector<stl_triangle_vertex_indices> indices;
    std::vector<stl_vertex>                  vertices;
};

class TriangleMesh
{
public:
    TriangleMesh() = default;
    explicit TriangleMesh(indexed_triangle_set &&its) : its(std::move(its)) {}

    indexed_triangle_set its;
};

} // namespace Slic3r
