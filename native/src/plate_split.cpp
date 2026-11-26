#include "plate_split.hpp"

#include "repair.hpp"

#include <CGAL/Exact_predicates_inexact_constructions_kernel.h>
#include <CGAL/Polygon_mesh_processing/bbox.h>
#include <CGAL/Polygon_mesh_processing/clip.h>
#include <CGAL/Polygon_mesh_processing/connected_components.h>
#include <CGAL/Polygon_mesh_processing/orient_polygon_soup.h>
#include <CGAL/Polygon_mesh_processing/polygon_soup_to_polygon_mesh.h>
#include <CGAL/Side_of_triangle_mesh.h>
#include <CGAL/Surface_mesh.h>

#include <cmath>
#include <optional>

namespace fuckmesh {

namespace {

namespace PMP = CGAL::Polygon_mesh_processing;

using Kernel = CGAL::Exact_predicates_inexact_constructions_kernel;
using Point  = Kernel::Point_3;
using Plane  = Kernel::Plane_3;
using Mesh   = CGAL::Surface_mesh<Point>;

// Cells this much larger than the limit still count as fitting, so float noise doesn't add a column.
constexpr double SIZE_TOLERANCE_MM = 1e-3;
constexpr double MIN_CELL_MM       = 1.;
// Each cell clips every shell, so a tiny chunk size on a big model would run for hours.
constexpr double MAX_CELLS = 10'000.;

// A double so huge counts compare against MAX_CELLS instead of overflowing an int.
double cell_count(double low, double high, double max_cell) { return std::max(1., std::ceil((high - low - SIZE_TOLERANCE_MM) / max_cell)); }

constexpr std::size_t X = 0;
constexpr std::size_t Y = 1;

Mesh to_cgal(const IndexedMesh &mesh)
{
    std::vector<Point> points;
    points.reserve(mesh.vertex_count());
    for (std::size_t v = 0; v < mesh.vertex_count(); ++v)
        points.emplace_back(mesh.vertices[v * AXES], mesh.vertices[v * AXES + 1], mesh.vertices[v * AXES + 2]);
    std::vector<std::array<std::size_t, VERTICES_PER_TRIANGLE>> triangles(mesh.triangle_count());
    for (std::size_t t = 0; t < triangles.size(); ++t)
        for (std::size_t k = 0; k < VERTICES_PER_TRIANGLE; ++k)
            triangles[t][k] = mesh.indices[t * VERTICES_PER_TRIANGLE + k];
    if (!PMP::is_polygon_soup_a_polygon_mesh(triangles))
        PMP::orient_polygon_soup(points, triangles);
    Mesh out;
    PMP::polygon_soup_to_polygon_mesh(points, triangles, out);
    return out;
}

IndexedMesh from_cgal(Mesh &mesh)
{
    mesh.collect_garbage();
    IndexedMesh out;
    for (Mesh::Vertex_index v : mesh.vertices()) {
        const Point &p = mesh.point(v);
        out.vertices.insert(out.vertices.end(), {float(p.x()), float(p.y()), float(p.z())});
    }
    for (Mesh::Face_index f : mesh.faces())
        for (Mesh::Vertex_index v : CGAL::vertices_around_face(mesh.halfedge(f), mesh))
            out.indices.push_back(uint32_t(v));
    return out;
}

// Keeps the part of the mesh between low and high on the axis, capping the cuts when the mesh is closed.
void clip_slab(Mesh &mesh, std::size_t axis, double low, double high, bool clip_low, bool clip_high, bool cap)
{
    const auto plane = [axis](double sign, double offset) {
        return axis == X ? Plane(sign, 0, 0, -sign * offset) : Plane(0, sign, 0, -sign * offset);
    };
    const auto params = CGAL::parameters::clip_volume(cap);
    if (clip_high)
        PMP::clip(mesh, plane(1., high), params);
    if (clip_low && !mesh.is_empty())
        PMP::clip(mesh, plane(-1., low), params);
}

// A self-intersecting shell can make the cap triangulation throw; its cut is then left open for repair to close.
void clip_slab_or_leave_open(Mesh &mesh, std::size_t axis, double low, double high, bool clip_low, bool clip_high)
{
    const Mesh original = mesh;
    try {
        clip_slab(mesh, axis, low, high, clip_low, clip_high, true);
        return;
    } catch (const std::exception &) {
        mesh = original;
    }
    try {
        clip_slab(mesh, axis, low, high, clip_low, clip_high, false);
    } catch (const std::exception &) {
        mesh.clear();
    }
}

double signed_volume(const Mesh &mesh)
{
    double volume = 0.;
    for (Mesh::Face_index f : mesh.faces()) {
        const Mesh::Halfedge_index h = mesh.halfedge(f);
        volume += CGAL::determinant(mesh.point(mesh.source(h)) - CGAL::ORIGIN, mesh.point(mesh.target(h)) - CGAL::ORIGIN,
                                    mesh.point(mesh.target(mesh.next(h))) - CGAL::ORIGIN);
    }
    return volume / 6.;
}

bool bbox_inside(const CGAL::Bbox_3 &inner, const CGAL::Bbox_3 &outer)
{
    return outer.xmin() <= inner.xmin() && outer.ymin() <= inner.ymin() && outer.zmin() <= inner.zmin() && outer.xmax() >= inner.xmax() &&
           outer.ymax() >= inner.ymax() && outer.zmax() >= inner.zmax();
}

double bbox_volume(const CGAL::Bbox_3 &b) { return b.x_span() * b.y_span() * b.z_span(); }

/**
 * Joins each cavity (an inward-facing shell) to the smallest outward shell around it.
 * Clipped alone, a cavity would get a cap of its own lying over the outer shell's cap.
 */
std::vector<Mesh> solids_with_cavities(std::vector<Mesh> shells)
{
    std::vector<CGAL::Bbox_3> boxes;
    std::vector<char> cavity;
    for (const Mesh &shell : shells) {
        boxes.push_back(PMP::bbox(shell));
        cavity.push_back(CGAL::is_closed(shell) && signed_volume(shell) < 0.);
    }
    std::vector<std::optional<CGAL::Side_of_triangle_mesh<Mesh, Kernel>>> inside(shells.size());
    std::vector<char> joined(shells.size(), 0);
    for (std::size_t c = 0; c < shells.size(); ++c) {
        if (!cavity[c])
            continue;
        const Point probe = shells[c].point(*shells[c].vertices().begin());
        std::optional<std::size_t> host;
        for (std::size_t s = 0; s < shells.size(); ++s) {
            if (cavity[s] || !CGAL::is_closed(shells[s]) || !bbox_inside(boxes[c], boxes[s]))
                continue;
            if (host && bbox_volume(boxes[s]) >= bbox_volume(boxes[*host]))
                continue;
            if (!inside[s])
                inside[s].emplace(shells[s]);
            if ((*inside[s])(probe) == CGAL::ON_BOUNDED_SIDE)
                host = s;
        }
        if (host) {
            shells[*host].join(shells[c]);
            joined[c] = 1;
        }
    }
    std::vector<Mesh> solids;
    for (std::size_t s = 0; s < shells.size(); ++s)
        if (!joined[s])
            solids.push_back(std::move(shells[s]));
    return solids;
}

double bbox_min(const CGAL::Bbox_3 &b, std::size_t axis) { return axis == X ? b.xmin() : b.ymin(); }
double bbox_max(const CGAL::Bbox_3 &b, std::size_t axis) { return axis == X ? b.xmax() : b.ymax(); }

// The shell's pieces in each cell along the axis; empty meshes where it does not reach.
std::vector<Mesh> slabs(const Mesh &shell, std::size_t axis, const std::vector<double> &edges)
{
    const CGAL::Bbox_3 box = PMP::bbox(shell);
    std::vector<Mesh> out(edges.size() - 1);
    for (std::size_t i = 0; i + 1 < edges.size(); ++i) {
        if (bbox_max(box, axis) <= edges[i] || bbox_min(box, axis) >= edges[i + 1])
            continue;
        out[i] = shell;
        clip_slab_or_leave_open(out[i], axis, edges[i], edges[i + 1], bbox_min(box, axis) < edges[i], bbox_max(box, axis) > edges[i + 1]);
    }
    return out;
}

} // namespace

std::vector<double> cell_edges(double low, double high, double max_cell)
{
    const int count = int(cell_count(low, high, max_cell));
    std::vector<double> edges(count + 1);
    for (int i = 0; i <= count; ++i)
        edges[i] = low + (high - low) * i / count;
    return edges;
}

PlateSplit split_to_plate(const IndexedMesh &mesh, double max_x, double max_y)
{
    PlateSplit result;
    if (mesh.indices.empty())
        return result;
    if (!(max_x >= MIN_CELL_MM && max_y >= MIN_CELL_MM)) {
        result.error = "The chunk size must be at least 1 mm.";
        return result;
    }
    const Bounds b = bounds_of(mesh);
    if (!(cell_count(b.min[X], b.max[X], max_x) * cell_count(b.min[Y], b.max[Y], max_y) <= MAX_CELLS)) {
        result.error = "The chunk size is too small for this model.";
        return result;
    }
    const std::vector<double> x_edges = cell_edges(b.min[X], b.max[X], max_x);
    const std::vector<double> y_edges = cell_edges(b.min[Y], b.max[Y], max_y);
    result.columns = int(x_edges.size() - 1);
    result.rows    = int(y_edges.size() - 1);
    result.cell_x  = x_edges[1] - x_edges[0];
    result.cell_y  = y_edges[1] - y_edges[0];

    // Touching solids saved to one STL share edges between four triangles, and only a closed shell can be capped.
    const MeshInfo info = inspect(mesh);
    RepairOutput repaired;
    if (info.open_edges > 0 || info.nonmanifold_edges > 0)
        repaired = repair(mesh);
    result.repaired = repaired.ok && repaired.stats.modified;
    Mesh whole = to_cgal(result.repaired ? repaired.mesh : mesh);
    // Solids are clipped one at a time: the cap of a cut is triangulated per solid, and crossing solids would confuse it.
    std::vector<Mesh> shells;
    PMP::split_connected_components(whole, shells);
    shells = solids_with_cavities(std::move(shells));

    const std::size_t cell_count = std::size_t(result.columns * result.rows);
    std::vector<IndexedMesh> cells(cell_count);
    std::vector<char> open(cell_count, 0);
    for (const Mesh &shell : shells) {
        std::vector<Mesh> columns = slabs(shell, X, x_edges);
        for (std::size_t c = 0; c < columns.size(); ++c) {
            if (columns[c].is_empty())
                continue;
            std::vector<Mesh> pieces = slabs(columns[c], Y, y_edges);
            for (std::size_t r = 0; r < pieces.size(); ++r) {
                if (pieces[r].is_empty())
                    continue;
                const std::size_t cell = c * result.rows + r;
                open[cell] = open[cell] || !CGAL::is_closed(pieces[r]);
                append(cells[cell], from_cgal(pieces[r]));
            }
        }
    }
    for (std::size_t cell = 0; cell < cell_count; ++cell) {
        if (!open[cell] || cells[cell].indices.empty())
            continue;
        if (RepairOutput closed = repair(cells[cell]); closed.ok) {
            if (closed.stats.modified)
                cells[cell] = std::move(closed.mesh);
        } else
            result.capped = false;
    }
    for (int c = 0; c < result.columns; ++c)
        for (int r = 0; r < result.rows; ++r)
            if (IndexedMesh &cell = cells[std::size_t(c * result.rows + r)]; !cell.indices.empty())
                result.chunks.push_back({c, r, std::move(cell)});
    return result;
}

} // namespace fuckmesh
