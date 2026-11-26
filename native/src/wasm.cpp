#include "part_split.hpp"
#include "plate_split.hpp"
#include "repair.hpp"

#include <emscripten/bind.h>
#include <emscripten/val.h>

namespace {

using emscripten::val;
using fuckmesh::IndexedMesh;

template<class T> val copy_to_js(const std::vector<T> &values, const char *array_type)
{
    val array = val::global(array_type).new_(values.size());
    array.call<void>("set", val(emscripten::typed_memory_view(values.size(), values.data())));
    return array;
}

val to_js(const IndexedMesh &mesh)
{
    val out = val::object();
    out.set("vertices", copy_to_js(mesh.vertices, "Float32Array"));
    out.set("indices", copy_to_js(mesh.indices, "Uint32Array"));
    return out;
}

IndexedMesh from_js(const val &mesh)
{
    return {emscripten::convertJSArrayToNumberVector<float>(mesh["vertices"]), emscripten::convertJSArrayToNumberVector<uint32_t>(mesh["indices"])};
}

val vector3(const std::array<double, fuckmesh::AXES> &v)
{
    val out = val::array();
    for (double c : v)
        out.call<void>("push", c);
    return out;
}

val index_soup(const val &soup)
{
    const std::vector<float> floats = emscripten::convertJSArrayToNumberVector<float>(soup);
    return to_js(fuckmesh::index_soup(floats.data(), floats.size() / fuckmesh::FLOATS_PER_TRIANGLE));
}

val inspect(const val &mesh)
{
    const fuckmesh::MeshInfo info = fuckmesh::inspect(from_js(mesh));
    val out = val::object();
    out.set("triangles", double(info.triangles));
    out.set("min", vector3(info.bounds.min));
    out.set("max", vector3(info.bounds.max));
    out.set("openEdges", double(info.open_edges));
    out.set("nonManifoldEdges", double(info.nonmanifold_edges));
    out.set("volume", info.volume);
    return out;
}

val repair(const val &mesh, const val &on_progress)
{
    const fuckmesh::RepairOutput result = fuckmesh::repair(from_js(mesh), [&on_progress](int percent) { on_progress(percent); });
    val out = val::object();
    out.set("ok", result.ok);
    out.set("error", result.error);
    if (!result.ok)
        return out;
    const Slic3r::MeshRepairStats &s = result.stats;
    val stats = val::object();
    stats.set("weldedVertices", double(s.welded_vertices));
    stats.set("removedTriangles", double(s.removed_triangles));
    stats.set("reversedShells", double(s.reversed_shells));
    stats.set("filledHoles", double(s.filled_holes));
    stats.set("removedShells", double(s.removed_shells));
    stats.set("selfIntersections", double(s.self_intersections));
    stats.set("modified", s.modified);
    out.set("stats", stats);
    out.set("mesh", s.modified ? to_js(result.mesh) : mesh);
    return out;
}

val split_to_plate(const val &mesh, double max_x, double max_y)
{
    const fuckmesh::PlateSplit split = fuckmesh::split_to_plate(from_js(mesh), max_x, max_y);
    val out = val::object();
    out.set("columns", split.columns);
    out.set("rows", split.rows);
    out.set("cellX", split.cell_x);
    out.set("cellY", split.cell_y);
    out.set("capped", split.capped);
    out.set("repaired", split.repaired);
    out.set("error", split.error);
    val chunks = val::array();
    for (const fuckmesh::PlateChunk &chunk : split.chunks) {
        val c = val::object();
        c.set("column", chunk.column);
        c.set("row", chunk.row);
        c.set("mesh", to_js(chunk.mesh));
        chunks.call<void>("push", c);
    }
    out.set("chunks", chunks);
    return out;
}

val translate(const val &mesh, double x, double y, double z)
{
    IndexedMesh m = from_js(mesh);
    fuckmesh::translate(m, {x, y, z});
    return to_js(m);
}

class PartSplitterJs
{
public:
    PartSplitterJs(const val &mesh, double resolution_mm) : m_splitter(from_js(mesh), resolution_mm) {}

    val label(int erosion_px, double min_area_mm2)
    {
        const fuckmesh::LabelImage image = m_splitter.label(erosion_px, min_area_mm2);
        val out = val::object();
        out.set("width", image.width);
        out.set("height", image.height);
        out.set("originX", image.origin_x);
        out.set("originY", image.origin_y);
        out.set("resolution", image.resolution);
        out.set("labels", copy_to_js(image.labels, "Int32Array"));
        val regions = val::array();
        for (const fuckmesh::Region &r : image.regions) {
            val region = val::object();
            region.set("label", r.label);
            region.set("areaMm2", r.area_mm2);
            region.set("centroidX", r.centroid_x);
            region.set("centroidY", r.centroid_y);
            regions.call<void>("push", region);
        }
        out.set("regions", regions);
        return out;
    }

    int find_erosion(int expected_parts, int max_erosion_px, double min_area_mm2)
    {
        return m_splitter.find_erosion(std::size_t(expected_parts), max_erosion_px, min_area_mm2);
    }

    val extract(const val &part_of_label, int part_count)
    {
        const std::vector<IndexedMesh> parts = m_splitter.extract(emscripten::convertJSArrayToNumberVector<int32_t>(part_of_label), part_count);
        val out = val::array();
        for (const IndexedMesh &part : parts)
            out.call<void>("push", to_js(part));
        return out;
    }

private:
    fuckmesh::PartSplitter m_splitter;
};

} // namespace

EMSCRIPTEN_BINDINGS(fuckmesh)
{
    emscripten::function("indexSoup", &index_soup);
    emscripten::function("inspect", &inspect);
    emscripten::function("repair", &repair);
    emscripten::function("splitToPlate", &split_to_plate);
    emscripten::function("translate", &translate);
    emscripten::class_<PartSplitterJs>("PartSplitter")
        .constructor<const val &, double>()
        .function("label", &PartSplitterJs::label)
        .function("findErosion", &PartSplitterJs::find_erosion)
        .function("extract", &PartSplitterJs::extract);
}
