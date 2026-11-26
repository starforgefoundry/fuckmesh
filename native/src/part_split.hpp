#pragma once

#include "mesh.hpp"

#include <cstdint>
#include <vector>

namespace fuckmesh {

struct Region
{
    int32_t label      = 0;
    double  area_mm2   = 0.;
    double  centroid_x = 0.;
    double  centroid_y = 0.;
};

// A top-down view of the mesh, one label per pixel; 0 is empty.
struct LabelImage
{
    int                  width      = 0;
    int                  height     = 0;
    double               origin_x   = 0.;
    double               origin_y   = 0.;
    double               resolution = 0.; // mm per pixel
    std::vector<int32_t> labels;
    std::vector<Region>  regions;
};

// Splits plates of separate parts laid out side by side, when the mesh is too broken to split by connectivity.
// Parts are found from above: the footprint is shrunk until the parts come apart, then grown back.
class PartSplitter
{
public:
    PartSplitter(IndexedMesh mesh, double resolution_mm);

    double resolution() const { return m_resolution; }

    LabelImage label(int erosion_px, double min_area_mm2);

    // The smallest erosion that gives expected_parts regions, or -1 if none up to max_erosion_px does.
    int find_erosion(std::size_t expected_parts, int max_erosion_px, double min_area_mm2);

    // Uses the regions of the last label() call; part_of_label maps each label to its part, or -1 to drop it.
    std::vector<IndexedMesh> extract(const std::vector<int32_t> &part_of_label, int part_count) const;

private:
    std::vector<int32_t> seeds(int erosion_px, double min_area_mm2, std::vector<Region> &regions) const;
    void                 grow(const std::vector<int32_t> &seed_labels);

    IndexedMesh           m_mesh;
    double                m_resolution;
    double                m_origin_x = 0.;
    double                m_origin_y = 0.;
    int                   m_width    = 0;
    int                   m_height   = 0;
    std::vector<uint8_t>  m_footprint; // filled outline from above
    std::vector<int32_t>  m_depth;     // city-block distance to the nearest pixel outside the footprint
    std::vector<int32_t>  m_grown;     // nearest region of the last label() call, over the whole image
};

} // namespace fuckmesh
