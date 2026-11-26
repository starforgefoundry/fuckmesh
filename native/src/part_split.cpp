#include "part_split.hpp"

#include <algorithm>
#include <cmath>
#include <limits>
#include <numeric>

namespace fuckmesh {

namespace {

constexpr double PADDING_MM     = 10.;
constexpr int    MAX_IMAGE_SIDE = 4096;
constexpr int32_t EMPTY         = 0;

constexpr std::array<std::array<int, 2>, 4> NEIGHBOURS{{{1, 0}, {-1, 0}, {0, 1}, {0, -1}}};

struct Grid
{
    int width, height;
    std::size_t at(int x, int y) const { return std::size_t(y) * width + x; }
    bool inside(int x, int y) const { return x >= 0 && y >= 0 && x < width && y < height; }
};

void mark(std::vector<uint8_t> &image, const Grid &g, int x, int y)
{
    if (g.inside(x, y))
        image[g.at(x, y)] = 1;
}

// Thin and vertical triangles cover no pixel centre, so the edges are drawn as well as the interior.
void draw_line(std::vector<uint8_t> &image, const Grid &g, double x0, double y0, double x1, double y1)
{
    const int steps = std::max(1, int(std::ceil(std::max(std::abs(x1 - x0), std::abs(y1 - y0)))));
    for (int i = 0; i <= steps; ++i) {
        const double t = double(i) / steps;
        mark(image, g, int(std::floor(x0 + (x1 - x0) * t)), int(std::floor(y0 + (y1 - y0) * t)));
    }
}

void fill_triangle(std::vector<uint8_t> &image, const Grid &g, const std::array<std::array<double, 2>, 3> &p)
{
    for (std::size_t k = 0; k < 3; ++k)
        draw_line(image, g, p[k][0], p[k][1], p[(k + 1) % 3][0], p[(k + 1) % 3][1]);
    const auto edge = [](const std::array<double, 2> &a, const std::array<double, 2> &b, double x, double y) {
        return (b[0] - a[0]) * (y - a[1]) - (b[1] - a[1]) * (x - a[0]);
    };
    const double area = edge(p[0], p[1], p[2][0], p[2][1]);
    if (area == 0.)
        return;
    const int x_lo = std::max(0, int(std::floor(std::min({p[0][0], p[1][0], p[2][0]}))));
    const int x_hi = std::min(g.width - 1, int(std::ceil(std::max({p[0][0], p[1][0], p[2][0]}))));
    const int y_lo = std::max(0, int(std::floor(std::min({p[0][1], p[1][1], p[2][1]}))));
    const int y_hi = std::min(g.height - 1, int(std::ceil(std::max({p[0][1], p[1][1], p[2][1]}))));
    for (int y = y_lo; y <= y_hi; ++y)
        for (int x = x_lo; x <= x_hi; ++x) {
            const double cx = x + 0.5, cy = y + 0.5;
            const double w0 = edge(p[1], p[2], cx, cy) * area, w1 = edge(p[2], p[0], cx, cy) * area, w2 = edge(p[0], p[1], cx, cy) * area;
            if (w0 >= 0 && w1 >= 0 && w2 >= 0)
                image[g.at(x, y)] = 1;
        }
}

// Everything the outside cannot reach becomes footprint, so lattices become solid shapes and holes close.
void fill_holes(std::vector<uint8_t> &image, const Grid &g)
{
    std::vector<uint8_t> outside(image.size(), 0);
    std::vector<std::size_t> stack;
    const auto push = [&](int x, int y) {
        const std::size_t i = g.at(x, y);
        if (!image[i] && !outside[i]) {
            outside[i] = 1;
            stack.push_back(i);
        }
    };
    for (int x = 0; x < g.width; ++x) {
        push(x, 0);
        push(x, g.height - 1);
    }
    for (int y = 0; y < g.height; ++y) {
        push(0, y);
        push(g.width - 1, y);
    }
    while (!stack.empty()) {
        const std::size_t i = stack.back();
        stack.pop_back();
        const int x = int(i % g.width), y = int(i / g.width);
        for (const auto &[dx, dy] : NEIGHBOURS)
            if (g.inside(x + dx, y + dy))
                push(x + dx, y + dy);
    }
    for (std::size_t i = 0; i < image.size(); ++i)
        image[i] = !outside[i];
}

std::vector<int32_t> city_block_depth(const std::vector<uint8_t> &footprint, const Grid &g)
{
    constexpr int32_t FAR = std::numeric_limits<int32_t>::max() / 2;
    std::vector<int32_t> d(footprint.size());
    for (std::size_t i = 0; i < d.size(); ++i)
        d[i] = footprint[i] ? FAR : 0;
    for (int y = 0; y < g.height; ++y)
        for (int x = 0; x < g.width; ++x) {
            int32_t &v = d[g.at(x, y)];
            v = std::min({v, x > 0 ? d[g.at(x - 1, y)] + 1 : 1, y > 0 ? d[g.at(x, y - 1)] + 1 : 1});
        }
    for (int y = g.height - 1; y >= 0; --y)
        for (int x = g.width - 1; x >= 0; --x) {
            int32_t &v = d[g.at(x, y)];
            v = std::min({v, x + 1 < g.width ? d[g.at(x + 1, y)] + 1 : 1, y + 1 < g.height ? d[g.at(x, y + 1)] + 1 : 1});
        }
    return d;
}

// For each pixel, the index of the nearest seed pixel (Felzenszwalb and Huttenlocher, by columns then rows).
std::vector<std::size_t> nearest_seed(const std::vector<int32_t> &seed_labels, const Grid &g)
{
    constexpr std::size_t NONE = std::numeric_limits<std::size_t>::max();
    std::vector<double>      column_distance(seed_labels.size(), std::numeric_limits<double>::infinity());
    std::vector<std::size_t> column_seed(seed_labels.size(), NONE);
    for (int x = 0; x < g.width; ++x) {
        std::size_t last = NONE;
        for (int y = 0; y < g.height; ++y) {
            if (seed_labels[g.at(x, y)] != EMPTY)
                last = g.at(x, y);
            if (last != NONE) {
                column_seed[g.at(x, y)]     = last;
                column_distance[g.at(x, y)] = double(y - int(last / g.width));
            }
        }
        last = NONE;
        for (int y = g.height - 1; y >= 0; --y) {
            if (seed_labels[g.at(x, y)] != EMPTY)
                last = g.at(x, y);
            if (last != NONE && double(int(last / g.width) - y) < column_distance[g.at(x, y)]) {
                column_seed[g.at(x, y)]     = last;
                column_distance[g.at(x, y)] = double(int(last / g.width) - y);
            }
        }
    }

    std::vector<std::size_t> nearest(seed_labels.size(), NONE);
    std::vector<int>    sites(g.width);
    std::vector<double> bounds(g.width + 1);
    for (int y = 0; y < g.height; ++y) {
        const auto f = [&](int x) { return column_distance[g.at(x, y)] * column_distance[g.at(x, y)]; };
        const auto meet = [&](int a, int b) { return ((f(b) + double(b) * b) - (f(a) + double(a) * a)) / (2. * (b - a)); };
        int count = 0;
        for (int x = 0; x < g.width; ++x) {
            if (column_seed[g.at(x, y)] == NONE)
                continue;
            while (count > 0 && meet(sites[count - 1], x) <= bounds[count - 1])
                --count;
            bounds[count] = count == 0 ? -std::numeric_limits<double>::infinity() : meet(sites[count - 1], x);
            sites[count++] = x;
        }
        if (count == 0)
            continue;
        bounds[count] = std::numeric_limits<double>::infinity();
        int k = 0;
        for (int x = 0; x < g.width; ++x) {
            while (bounds[k + 1] < x)
                ++k;
            nearest[g.at(x, y)] = column_seed[g.at(sites[k], y)];
        }
    }
    return nearest;
}

} // namespace

PartSplitter::PartSplitter(IndexedMesh mesh, double resolution_mm) : m_mesh(std::move(mesh))
{
    const Bounds b = bounds_of(m_mesh);
    const double span = std::max(b.max[0] - b.min[0], b.max[1] - b.min[1]) + 2. * PADDING_MM;
    m_resolution = std::max(resolution_mm, span / MAX_IMAGE_SIDE);
    m_origin_x   = b.min[0] - PADDING_MM;
    m_origin_y   = b.min[1] - PADDING_MM;
    m_width      = int(std::ceil((b.max[0] - b.min[0] + 2. * PADDING_MM) / m_resolution));
    m_height     = int(std::ceil((b.max[1] - b.min[1] + 2. * PADDING_MM) / m_resolution));

    const Grid g{m_width, m_height};
    m_footprint.assign(std::size_t(m_width) * m_height, 0);
    for (std::size_t t = 0; t < m_mesh.triangle_count(); ++t) {
        std::array<std::array<double, 2>, 3> p;
        for (std::size_t k = 0; k < 3; ++k) {
            const float *v = &m_mesh.vertices[std::size_t(m_mesh.indices[t * 3 + k]) * AXES];
            p[k] = {(v[0] - m_origin_x) / m_resolution, (v[1] - m_origin_y) / m_resolution};
        }
        fill_triangle(m_footprint, g, p);
    }
    fill_holes(m_footprint, g);
    m_depth = city_block_depth(m_footprint, g);
}

std::vector<int32_t> PartSplitter::seeds(int erosion_px, double min_area_mm2, std::vector<Region> &regions) const
{
    const Grid g{m_width, m_height};
    const double pixel_area = m_resolution * m_resolution;
    std::vector<int32_t> labels(m_depth.size(), EMPTY);
    std::vector<std::size_t> stack, pixels;
    int32_t next = 1;
    for (std::size_t start = 0; start < labels.size(); ++start) {
        if (labels[start] != EMPTY || m_depth[start] <= erosion_px)
            continue;
        pixels.clear();
        labels[start] = next;
        stack.push_back(start);
        while (!stack.empty()) {
            const std::size_t i = stack.back();
            stack.pop_back();
            pixels.push_back(i);
            const int x = int(i % m_width), y = int(i / m_width);
            for (const auto &[dx, dy] : NEIGHBOURS) {
                if (!g.inside(x + dx, y + dy))
                    continue;
                const std::size_t n = g.at(x + dx, y + dy);
                if (labels[n] == EMPTY && m_depth[n] > erosion_px) {
                    labels[n] = next;
                    stack.push_back(n);
                }
            }
        }
        if (double(pixels.size()) * pixel_area <= min_area_mm2) {
            for (std::size_t i : pixels)
                labels[i] = -1;
            continue;
        }
        Region r{next, 0., 0., 0.};
        for (std::size_t i : pixels) {
            r.centroid_x += m_origin_x + (double(i % m_width) + 0.5) * m_resolution;
            r.centroid_y += m_origin_y + (double(i / m_width) + 0.5) * m_resolution;
        }
        r.centroid_x /= double(pixels.size());
        r.centroid_y /= double(pixels.size());
        regions.push_back(r);
        ++next;
    }
    for (int32_t &l : labels)
        l = std::max(l, EMPTY);
    return labels;
}

void PartSplitter::grow(const std::vector<int32_t> &seed_labels)
{
    const std::vector<std::size_t> nearest = nearest_seed(seed_labels, Grid{m_width, m_height});
    m_grown.assign(seed_labels.size(), EMPTY);
    for (std::size_t i = 0; i < nearest.size(); ++i)
        if (nearest[i] != std::numeric_limits<std::size_t>::max())
            m_grown[i] = seed_labels[nearest[i]];
}

LabelImage PartSplitter::label(int erosion_px, double min_area_mm2)
{
    LabelImage image{m_width, m_height, m_origin_x, m_origin_y, m_resolution, {}, {}};
    grow(seeds(erosion_px, min_area_mm2, image.regions));
    image.labels = m_grown;
    for (std::size_t i = 0; i < image.labels.size(); ++i)
        if (!m_footprint[i])
            image.labels[i] = EMPTY;
    // The area a part ends up with, rather than the area of its shrunk seed.
    std::vector<std::size_t> pixels(image.regions.size() + 1, 0);
    for (int32_t l : image.labels)
        ++pixels[std::size_t(l)];
    for (Region &r : image.regions)
        r.area_mm2 = double(pixels[std::size_t(r.label)]) * m_resolution * m_resolution;
    return image;
}

int PartSplitter::find_erosion(std::size_t expected_parts, int max_erosion_px, double min_area_mm2)
{
    for (int erosion = 0; erosion <= max_erosion_px; ++erosion) {
        std::vector<Region> regions;
        seeds(erosion, min_area_mm2, regions);
        if (regions.size() == expected_parts)
            return erosion;
    }
    return -1;
}

std::vector<IndexedMesh> PartSplitter::extract(const std::vector<int32_t> &part_of_label, int part_count) const
{
    std::vector<std::vector<std::size_t>> faces(std::size_t(std::max(part_count, 0)));
    if (m_grown.empty())
        return {};
    for (std::size_t t = 0; t < m_mesh.triangle_count(); ++t) {
        double cx = 0., cy = 0.;
        for (std::size_t k = 0; k < 3; ++k) {
            const float *v = &m_mesh.vertices[std::size_t(m_mesh.indices[t * 3 + k]) * AXES];
            cx += v[0] / 3.;
            cy += v[1] / 3.;
        }
        const int x = std::clamp(int((cx - m_origin_x) / m_resolution), 0, m_width - 1);
        const int y = std::clamp(int((cy - m_origin_y) / m_resolution), 0, m_height - 1);
        const int32_t label = m_grown[std::size_t(y) * m_width + x];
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
