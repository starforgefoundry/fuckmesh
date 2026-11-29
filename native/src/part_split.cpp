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

using Point    = std::array<double, AXES>;
using Triangle = std::array<Point, VERTICES_PER_TRIANGLE>;

Point vertex(const IndexedMesh &mesh, std::size_t triangle, std::size_t corner)
{
    const float *v = &mesh.vertices[std::size_t(mesh.indices[triangle * VERTICES_PER_TRIANGLE + corner]) * AXES];
    return {v[0], v[1], v[2]};
}

double distance(const Point &a, const Point &b) { return std::hypot(a[0] - b[0], a[1] - b[1], a[2] - b[2]); }

VoxelGrid grid_for(const Bounds &b, double resolution_mm)
{
    // Sizes are counted in doubles, so a grid too large for size_t or int is coarsened rather than wrapped.
    const auto voxels_along = [&](std::size_t axis, double resolution) {
        return std::max(1., std::ceil((b.max[axis] - b.min[axis]) / resolution)) + 2 * PADDING_VOXELS;
    };
    const auto voxels = [&](double resolution) { return voxels_along(0, resolution) * voxels_along(1, resolution) * voxels_along(2, resolution); };
    VoxelGrid g;
    g.resolution = resolution_mm;
    while (voxels(g.resolution) > double(MAX_VOXELS))
        g.resolution *= VOXEL_GROWTH;
    for (std::size_t a = 0; a < AXES; ++a) {
        g.size[a]   = int(voxels_along(a, g.resolution));
        g.origin[a] = b.min[a] - PADDING_VOXELS * g.resolution;
    }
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

Point lerp(const Point &a, const Point &b, double t) { return {a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, a[2] + (b[2] - a[2]) * t}; }

// Marks rows of points parallel to the longest edge, rows and points no further apart than a sample step.
// The count follows the triangle's area, so long flat triangles stay cheap.
void mark_triangle(std::vector<uint8_t> &solid, const VoxelGrid &g, const Triangle &t)
{
    const double step = g.resolution / SAMPLES_PER_VOXEL;
    std::size_t longest = 0;
    for (std::size_t k = 1; k < VERTICES_PER_TRIANGLE; ++k)
        if (distance(t[k], t[(k + 1) % 3]) > distance(t[longest], t[(longest + 1) % 3]))
            longest = k;
    const Point &a = t[longest], &b = t[(longest + 1) % 3], &apex = t[(longest + 2) % 3];
    const double base = distance(a, b);
    const Point ab{b[0] - a[0], b[1] - a[1], b[2] - a[2]}, ac{apex[0] - a[0], apex[1] - a[1], apex[2] - a[2]};
    const double twice_area = std::hypot(ab[1] * ac[2] - ab[2] * ac[1], ab[2] * ac[0] - ab[0] * ac[2], ab[0] * ac[1] - ab[1] * ac[0]);
    const double height = base > 0. ? twice_area / base : 0.;
    const int rows = std::max(1, int(std::ceil(height / step)));
    for (int r = 0; r <= rows; ++r) {
        const double toward_apex = double(r) / rows;
        const Point start = lerp(a, apex, toward_apex), end = lerp(b, apex, toward_apex);
        const int points = std::max(1, int(std::ceil(distance(start, end) / step)));
        for (int i = 0; i <= points; ++i)
            solid[g.voxel_of(lerp(start, end, double(i) / points))] = 1;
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
        const Triangle p{vertex(m_mesh, t, 0), vertex(m_mesh, t, 1), vertex(m_mesh, t, 2)};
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
