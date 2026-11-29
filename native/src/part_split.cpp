#include "part_split.hpp"

#include <algorithm>
#include <cmath>
#include <limits>

namespace fuckmesh {

namespace {

// Larger meshes get coarser voxels; a grid this size holds about 200 MB while labelling.
constexpr std::size_t MAX_VOXELS     = std::size_t(1) << 24;
constexpr double      VOXEL_GROWTH   = 1.05;
// An empty border lets the outside flood reach around everything.
constexpr int         PADDING_VOXELS = 2;
// Samples this close leave no voxel the surface passes through unmarked, short of grazing its corner.
constexpr double      SAMPLES_PER_VOXEL = 3.;
constexpr int32_t     EMPTY          = 0;
constexpr int32_t     TOO_SMALL      = -1;
constexpr uint16_t    MAX_DEPTH      = std::numeric_limits<uint16_t>::max();

using Point = std::array<double, AXES>;

Point vertex(const IndexedMesh &mesh, std::size_t triangle, std::size_t corner)
{
    const float *v = &mesh.vertices[std::size_t(mesh.indices[triangle * VERTICES_PER_TRIANGLE + corner]) * AXES];
    return {v[0], v[1], v[2]};
}

double distance(const Point &a, const Point &b) { return std::hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

VoxelGrid grid_for(const Bounds &b, double resolution_mm)
{
    VoxelGrid g;
    g.resolution = resolution_mm;
    const auto fit = [&] {
        for (std::size_t a = 0; a < AXES; ++a) {
            g.size[a]   = std::max(1, int(std::ceil((b.max[a] - b.min[a]) / g.resolution))) + 2 * PADDING_VOXELS;
            g.origin[a] = b.min[a] - PADDING_VOXELS * g.resolution;
        }
    };
    for (fit(); g.count() > MAX_VOXELS; fit())
        g.resolution *= VOXEL_GROWTH;
    return g;
}

template<class Visit> void for_each_neighbour(const VoxelGrid &g, uint32_t i, Visit &&visit)
{
    const int x = int(i % uint32_t(g.size[0]));
    const int y = int(i / uint32_t(g.size[0]) % uint32_t(g.size[1]));
    const int z = int(i / (uint32_t(g.size[0]) * uint32_t(g.size[1])));
    const uint32_t row = uint32_t(g.size[0]), slice = uint32_t(g.size[0]) * uint32_t(g.size[1]);
    if (x > 0) visit(i - 1);
    if (x + 1 < g.size[0]) visit(i + 1);
    if (y > 0) visit(i - row);
    if (y + 1 < g.size[1]) visit(i + row);
    if (z > 0) visit(i - slice);
    if (z + 1 < g.size[2]) visit(i + slice);
}

// Marks a lattice of points over the triangle, laid along the two edges from the corner that needs the fewest.
void mark_triangle(std::vector<uint8_t> &solid, const VoxelGrid &g, const std::array<Point, VERTICES_PER_TRIANGLE> &p)
{
    const double step = g.resolution / SAMPLES_PER_VOXEL;
    std::size_t best = 0;
    std::array<int, VERTICES_PER_TRIANGLE> along{}, across{};
    for (std::size_t k = 0; k < VERTICES_PER_TRIANGLE; ++k) {
        along[k]  = std::max(1, int(std::ceil(distance(p[k], p[(k + 1) % 3]) / step)));
        across[k] = std::max(1, int(std::ceil(distance(p[k], p[(k + 2) % 3]) / step)));
        if (double(along[k]) * across[k] < double(along[best]) * across[best])
            best = k;
    }
    const Point &o = p[best], &u = p[(best + 1) % 3], &v = p[(best + 2) % 3];
    const int nu = along[best], nv = across[best];
    for (int i = 0; i <= nu; ++i)
        for (int j = 0; j <= nv && double(i) / nu + double(j) / nv <= 1.; ++j) {
            const double s = double(i) / nu, t = double(j) / nv;
            solid[g.voxel_of({o[0] + (u[0] - o[0]) * s + (v[0] - o[0]) * t, o[1] + (u[1] - o[1]) * s + (v[1] - o[1]) * t,
                              o[2] + (u[2] - o[2]) * s + (v[2] - o[2]) * t})] = 1;
        }
}

// Everything the outside cannot reach becomes solid, so closed shells fill in.
void fill_interior(std::vector<uint8_t> &solid, const VoxelGrid &g)
{
    std::vector<uint8_t> outside(solid.size(), 0);
    std::vector<uint32_t> stack{0};
    outside[0] = 1;
    while (!stack.empty()) {
        const uint32_t i = stack.back();
        stack.pop_back();
        for_each_neighbour(g, i, [&](uint32_t n) {
            if (!solid[n] && !outside[n]) {
                outside[n] = 1;
                stack.push_back(n);
            }
        });
    }
    for (std::size_t i = 0; i < solid.size(); ++i)
        solid[i] = !outside[i];
}

std::vector<uint16_t> city_block_depth(const std::vector<uint8_t> &solid, const VoxelGrid &g)
{
    std::vector<uint16_t> d(solid.size());
    for (std::size_t i = 0; i < d.size(); ++i)
        d[i] = solid[i] ? MAX_DEPTH : 0;
    const auto one_further = [](uint16_t depth) { return uint16_t(std::min<int>(depth + 1, MAX_DEPTH)); };
    const uint32_t row = uint32_t(g.size[0]), slice = uint32_t(g.size[0]) * uint32_t(g.size[1]);
    for (int z = 0; z < g.size[2]; ++z)
        for (int y = 0; y < g.size[1]; ++y)
            for (int x = 0; x < g.size[0]; ++x) {
                const uint32_t i = g.at(x, y, z);
                if (x > 0) d[i] = std::min(d[i], one_further(d[i - 1]));
                if (y > 0) d[i] = std::min(d[i], one_further(d[i - row]));
                if (z > 0) d[i] = std::min(d[i], one_further(d[i - slice]));
            }
    for (int z = g.size[2] - 1; z >= 0; --z)
        for (int y = g.size[1] - 1; y >= 0; --y)
            for (int x = g.size[0] - 1; x >= 0; --x) {
                const uint32_t i = g.at(x, y, z);
                if (x + 1 < g.size[0]) d[i] = std::min(d[i], one_further(d[i + 1]));
                if (y + 1 < g.size[1]) d[i] = std::min(d[i], one_further(d[i + row]));
                if (z + 1 < g.size[2]) d[i] = std::min(d[i], one_further(d[i + slice]));
            }
    return d;
}

// Breadth first from the voxels already in the queue, so each voxel takes the label that reaches it first.
template<class Allowed> void spread(std::vector<int32_t> &labels, std::vector<uint32_t> &queue, const VoxelGrid &g, Allowed &&allowed)
{
    for (std::size_t head = 0; head < queue.size(); ++head) {
        const uint32_t i = queue[head];
        for_each_neighbour(g, i, [&](uint32_t n) {
            if (labels[n] == EMPTY && allowed(n)) {
                labels[n] = labels[i];
                queue.push_back(n);
            }
        });
    }
}

} // namespace

uint32_t VoxelGrid::voxel_of(const std::array<double, AXES> &p) const
{
    std::array<int, AXES> c;
    for (std::size_t a = 0; a < AXES; ++a)
        c[a] = std::clamp(int(std::floor((p[a] - origin[a]) / resolution)), 0, size[a] - 1);
    return at(c[0], c[1], c[2]);
}

PartSplitter::PartSplitter(IndexedMesh mesh, double resolution_mm) : m_mesh(std::move(mesh))
{
    m_grid = grid_for(bounds_of(m_mesh), resolution_mm);
    m_solid.assign(m_grid.count(), 0);
    m_triangle_voxel.resize(m_mesh.triangle_count());
    for (std::size_t t = 0; t < m_mesh.triangle_count(); ++t) {
        const std::array<Point, VERTICES_PER_TRIANGLE> p{vertex(m_mesh, t, 0), vertex(m_mesh, t, 1), vertex(m_mesh, t, 2)};
        mark_triangle(m_solid, m_grid, p);
        m_triangle_voxel[t] = m_grid.voxel_of({(p[0][0] + p[1][0] + p[2][0]) / 3., (p[0][1] + p[1][1] + p[2][1]) / 3., (p[0][2] + p[1][2] + p[2][2]) / 3.});
        m_solid[m_triangle_voxel[t]] = 1;
    }
    fill_interior(m_solid, m_grid);
    m_depth = city_block_depth(m_solid, m_grid);
}

std::vector<int32_t> PartSplitter::seeds(int erosion_voxels, double min_volume_mm3, std::vector<Region> &regions) const
{
    const double voxel_volume = std::pow(m_grid.resolution, 3);
    std::vector<int32_t> labels(m_depth.size(), EMPTY);
    std::vector<uint32_t> stack, voxels;
    const auto inside = [&](uint32_t i) { return m_depth[i] > erosion_voxels; };
    int32_t next = 1;
    for (uint32_t start = 0; start < labels.size(); ++start) {
        if (labels[start] != EMPTY || !inside(start))
            continue;
        voxels.clear();
        labels[start] = next;
        stack.push_back(start);
        while (!stack.empty()) {
            const uint32_t i = stack.back();
            stack.pop_back();
            voxels.push_back(i);
            for_each_neighbour(m_grid, i, [&](uint32_t n) {
                if (labels[n] == EMPTY && inside(n)) {
                    labels[n] = next;
                    stack.push_back(n);
                }
            });
        }
        if (double(voxels.size()) * voxel_volume <= min_volume_mm3) {
            for (uint32_t i : voxels)
                labels[i] = TOO_SMALL;
            continue;
        }
        Region r{next, 0., {}};
        for (uint32_t i : voxels) {
            const uint32_t x = i % uint32_t(m_grid.size[0]), y = i / uint32_t(m_grid.size[0]) % uint32_t(m_grid.size[1]),
                           z = i / (uint32_t(m_grid.size[0]) * uint32_t(m_grid.size[1]));
            r.centroid[0] += m_grid.origin[0] + (x + 0.5) * m_grid.resolution;
            r.centroid[1] += m_grid.origin[1] + (y + 0.5) * m_grid.resolution;
            r.centroid[2] += m_grid.origin[2] + (z + 0.5) * m_grid.resolution;
        }
        for (double &c : r.centroid)
            c /= double(voxels.size());
        regions.push_back(r);
        ++next;
    }
    for (int32_t &l : labels)
        l = std::max(l, EMPTY);
    return labels;
}

// Regions grow through the solid first, so a part does not claim a neighbour across a gap.
// Solid left unreached, such as regions under the minimum volume, then joins the nearest region across the gap.
void PartSplitter::grow(std::vector<int32_t> &labels) const
{
    std::vector<uint32_t> queue;
    for (uint32_t i = 0; i < labels.size(); ++i)
        if (labels[i] != EMPTY)
            queue.push_back(i);
    spread(labels, queue, m_grid, [&](uint32_t n) { return m_solid[n] != 0; });
    const bool all_reached = std::all_of(m_triangle_voxel.begin(), m_triangle_voxel.end(), [&](uint32_t v) { return labels[v] != EMPTY; });
    if (!all_reached)
        spread(labels, queue, m_grid, [](uint32_t) { return true; });
}

PartLabels PartSplitter::label(int erosion_voxels, double min_volume_mm3)
{
    PartLabels out{m_grid.resolution, {}, {}};
    std::vector<int32_t> labels = seeds(erosion_voxels, min_volume_mm3, out.regions);
    grow(labels);
    m_triangle_labels.resize(m_triangle_voxel.size());
    for (std::size_t t = 0; t < m_triangle_voxel.size(); ++t)
        m_triangle_labels[t] = labels[m_triangle_voxel[t]];
    out.triangle_labels = m_triangle_labels;
    // The volume a part ends up with, rather than the volume of its shrunk seed.
    std::vector<std::size_t> voxels(out.regions.size() + 1, 0);
    for (std::size_t i = 0; i < labels.size(); ++i)
        if (m_solid[i])
            ++voxels[std::size_t(labels[i])];
    for (Region &r : out.regions)
        r.volume_mm3 = double(voxels[std::size_t(r.label)]) * std::pow(m_grid.resolution, 3);
    return out;
}

int PartSplitter::find_erosion(std::size_t expected_parts, int max_erosion_voxels, double min_volume_mm3) const
{
    for (int erosion = 0; erosion <= max_erosion_voxels; ++erosion) {
        std::vector<Region> regions;
        seeds(erosion, min_volume_mm3, regions);
        if (regions.size() == expected_parts)
            return erosion;
    }
    return -1;
}

std::vector<IndexedMesh> PartSplitter::extract(const std::vector<int32_t> &part_of_label, int part_count) const
{
    std::vector<std::vector<std::size_t>> faces(std::size_t(std::max(part_count, 0)));
    for (std::size_t t = 0; t < m_triangle_labels.size(); ++t) {
        const int32_t label = m_triangle_labels[t];
        if (label <= EMPTY || std::size_t(label) >= part_of_label.size())
            continue;
        if (const int32_t part = part_of_label[std::size_t(label)]; part >= 0 && part < part_count)
            faces[std::size_t(part)].push_back(t);
    }
    std::vector<IndexedMesh> parts;
    for (const auto &f : faces)
        parts.push_back(extract_triangles(m_mesh, f));
    return parts;
}

} // namespace fuckmesh
