#include "part_split.hpp"
#include "plate_split.hpp"
#include "repair.hpp"

#include <chrono>
#include <cstdint>
#include <cstring>
#include <filesystem>
#include <fstream>
#include <iostream>
#include <iterator>
#include <sstream>
#include <string>
#include <vector>

namespace {

using fuckmesh::IndexedMesh;

constexpr std::size_t STL_HEADER_BYTES = 80;
constexpr std::size_t STL_FACET_BYTES  = 50;
constexpr std::size_t NORMAL_FLOATS    = 3;
constexpr double      DEFAULT_RESOLUTION_MM  = 0.5;
constexpr double      DEFAULT_MIN_VOLUME_MM3 = 1000.;
constexpr int         MAX_EROSION_VOXELS     = 60;

std::vector<float> read_soup(const std::string &path)
{
    std::ifstream file(path, std::ios::binary);
    const std::string bytes((std::istreambuf_iterator<char>(file)), std::istreambuf_iterator<char>());
    if (bytes.size() >= STL_HEADER_BYTES + sizeof(uint32_t)) {
        uint32_t count;
        std::memcpy(&count, bytes.data() + STL_HEADER_BYTES, sizeof(count));
        if (bytes.size() == STL_HEADER_BYTES + sizeof(uint32_t) + std::size_t(count) * STL_FACET_BYTES) {
            std::vector<float> soup(std::size_t(count) * fuckmesh::FLOATS_PER_TRIANGLE);
            for (std::size_t t = 0; t < count; ++t)
                std::memcpy(&soup[t * fuckmesh::FLOATS_PER_TRIANGLE],
                            bytes.data() + STL_HEADER_BYTES + sizeof(uint32_t) + t * STL_FACET_BYTES + NORMAL_FLOATS * sizeof(float),
                            fuckmesh::FLOATS_PER_TRIANGLE * sizeof(float));
            return soup;
        }
    }
    std::vector<float> soup;
    std::istringstream in(bytes);
    std::string word;
    while (in >> word)
        if (word == "vertex") {
            float x, y, z;
            in >> x >> y >> z;
            soup.insert(soup.end(), {x, y, z});
        }
    return soup;
}

IndexedMesh read_stl(const std::string &path)
{
    const std::vector<float> soup = read_soup(path);
    return fuckmesh::index_soup(soup.data(), soup.size() / fuckmesh::FLOATS_PER_TRIANGLE);
}

void write_stl(const std::filesystem::path &path, const IndexedMesh &mesh)
{
    std::ofstream file(path, std::ios::binary);
    const std::string header(STL_HEADER_BYTES, '\0');
    file.write(header.data(), header.size());
    const uint32_t count = uint32_t(mesh.triangle_count());
    file.write(reinterpret_cast<const char *>(&count), sizeof(count));
    const float normal[NORMAL_FLOATS] = {0, 0, 0};
    const uint16_t attributes = 0;
    for (std::size_t t = 0; t < mesh.triangle_count(); ++t) {
        file.write(reinterpret_cast<const char *>(normal), sizeof(normal));
        for (std::size_t k = 0; k < fuckmesh::VERTICES_PER_TRIANGLE; ++k)
            file.write(reinterpret_cast<const char *>(&mesh.vertices[mesh.indices[t * 3 + k] * fuckmesh::AXES]), fuckmesh::AXES * sizeof(float));
        file.write(reinterpret_cast<const char *>(&attributes), sizeof(attributes));
    }
}

std::string describe(const IndexedMesh &mesh)
{
    const fuckmesh::MeshInfo info = fuckmesh::inspect(mesh);
    std::ostringstream out;
    out << info.triangles << " tris, " << info.bounds.max[0] - info.bounds.min[0] << " x " << info.bounds.max[1] - info.bounds.min[1] << " x "
        << info.bounds.max[2] - info.bounds.min[2] << " mm, open " << info.open_edges << ", non-manifold " << info.nonmanifold_edges << ", volume "
        << info.volume;
    return out.str();
}

long long elapsed_ms(std::chrono::steady_clock::time_point start)
{
    return std::chrono::duration_cast<std::chrono::milliseconds>(std::chrono::steady_clock::now() - start).count();
}

int run_inspect(const std::string &in)
{
    std::cout << in << ": " << describe(read_stl(in)) << "\n";
    return 0;
}

int run_repair(const std::string &in, const std::string &out)
{
    const IndexedMesh mesh = read_stl(in);
    const auto start = std::chrono::steady_clock::now();
    const fuckmesh::RepairOutput result = fuckmesh::repair(mesh);
    if (!result.ok) {
        std::cerr << in << ": failed: " << result.error << "\n";
        return 1;
    }
    const auto &s = result.stats;
    std::cout << in << ": " << elapsed_ms(start) << " ms; welded " << s.welded_vertices << ", removed " << s.removed_triangles << " tris, filled "
              << s.filled_holes << " holes, reversed " << s.reversed_shells << ", removed " << s.removed_shells << " shells, self-int "
              << s.self_intersections << (s.modified ? "" : " (unmodified)") << "\n  " << describe(s.modified ? result.mesh : mesh) << "\n";
    write_stl(out, s.modified ? result.mesh : mesh);
    return 0;
}

int run_plate(const std::string &in, const std::filesystem::path &out_dir, double max_x, double max_y)
{
    const IndexedMesh mesh = read_stl(in);
    const auto start = std::chrono::steady_clock::now();
    const fuckmesh::PlateSplit split = fuckmesh::split_to_plate(mesh, max_x, max_y);
    std::cout << in << ": " << split.columns << " x " << split.rows << " cells of " << split.cell_x << " x " << split.cell_y << " mm, "
              << split.chunks.size() << " chunks in " << elapsed_ms(start) << " ms" << (split.capped ? "" : " (not capped)") << (split.repaired ? " (repaired first)" : "") << "\n  source "
              << describe(mesh) << "\n";
    std::filesystem::create_directories(out_dir);
    for (const auto &chunk : split.chunks) {
        std::cout << "  x" << chunk.column << "_y" << chunk.row << ": " << describe(chunk.mesh) << "\n";
        write_stl(out_dir / ("x" + std::to_string(chunk.column) + "_y" + std::to_string(chunk.row) + ".stl"), chunk.mesh);
    }
    return 0;
}

int run_parts(const std::string &in, const std::filesystem::path &out_dir, std::size_t expected)
{
    const auto start = std::chrono::steady_clock::now();
    fuckmesh::PartSplitter splitter(read_stl(in), DEFAULT_RESOLUTION_MM);
    const int erosion = splitter.find_erosion(expected, MAX_EROSION_VOXELS, DEFAULT_MIN_VOLUME_MM3);
    if (erosion < 0) {
        std::cerr << "no erosion gives " << expected << " parts\n";
        return 1;
    }
    const fuckmesh::PartLabels labels = splitter.label(erosion, DEFAULT_MIN_VOLUME_MM3);
    std::vector<int32_t> part_of_label(labels.regions.size() + 1, -1);
    for (std::size_t i = 0; i < labels.regions.size(); ++i)
        part_of_label[std::size_t(labels.regions[i].label)] = int32_t(i);
    const std::vector<IndexedMesh> parts = splitter.extract(part_of_label, int(labels.regions.size()));
    std::cout << in << ": erosion " << erosion << " voxels of " << labels.resolution << " mm, " << parts.size() << " parts in " << elapsed_ms(start) << " ms\n";
    std::filesystem::create_directories(out_dir);
    std::size_t total = 0;
    for (std::size_t i = 0; i < parts.size(); ++i) {
        total += parts[i].triangle_count();
        const auto &c = labels.regions[i].centroid;
        std::cout << "  part " << i << " at (" << c[0] << ", " << c[1] << ", " << c[2] << "): " << describe(parts[i]) << "\n";
        write_stl(out_dir / ("part" + std::to_string(i) + ".stl"), parts[i]);
    }
    std::cout << "  " << total << " triangles assigned\n";
    return 0;
}

} // namespace

int main(int argc, char **argv)
{
    const std::vector<std::string> args(argv + 1, argv + argc);
    if (args.size() == 2 && args[0] == "inspect")
        return run_inspect(args[1]);
    if (args.size() == 3 && args[0] == "repair")
        return run_repair(args[1], args[2]);
    if (args.size() == 5 && args[0] == "plate")
        return run_plate(args[1], args[2], std::stod(args[3]), std::stod(args[4]));
    if (args.size() == 4 && args[0] == "parts")
        return run_parts(args[1], args[2], std::stoul(args[3]));
    std::cerr << "usage:\n  fuckmesh inspect <in.stl>\n  fuckmesh repair <in.stl> <out.stl>\n  fuckmesh plate <in.stl> <out-dir> <max-x-mm> <max-y-mm>\n"
                 "  fuckmesh parts <in.stl> <out-dir> <expected-count>\n";
    return 2;
}
