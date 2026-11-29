#pragma once

#include "mesh.hpp"

#include <array>
#include <cstdint>
#include <vector>

namespace fuckmesh {

struct Region
{
    int32_t                  label      = 0;
    double                   volume_mm3 = 0.;
    std::array<double, AXES> centroid{};
};

struct PartLabels
{
    double               resolution = 0.; // mm per voxel side
    std::vector<int32_t> triangle_labels; // one per triangle, 0 when no region reached it
    std::vector<Region>  regions;
};

struct VoxelGrid
{
    std::array<double, AXES> origin{};
    std::array<int, AXES>    size{};
    double                   resolution = 0.;

    std::size_t count() const { return std::size_t(size[0]) * size[1] * size[2]; }
    uint32_t    at(int x, int y, int z) const { return uint32_t((std::size_t(z) * size[1] + y) * size[0] + x); }
    uint32_t    voxel_of(const std::array<double, AXES> &p) const;
};

// Splits a file of separate parts, when the mesh is too broken to split by connectivity.
// The mesh is filled in as voxels, shrunk until touching parts come apart, then grown back.
class PartSplitter
{
public:
    PartSplitter(IndexedMesh mesh, double resolution_mm);

    double resolution() const { return m_grid.resolution; }

    PartLabels label(int erosion_voxels, double min_volume_mm3);

    // The smallest erosion that gives expected_parts regions, or -1 if none up to max_erosion_voxels does.
    int find_erosion(std::size_t expected_parts, int max_erosion_voxels, double min_volume_mm3) const;

    // Uses the labels of the last label() call; part_of_label maps each label to its part, or -1 to drop it.
    std::vector<IndexedMesh> extract(const std::vector<int32_t> &part_of_label, int part_count) const;

private:
    std::vector<int32_t> seeds(int erosion_voxels, double min_volume_mm3, std::vector<Region> &regions) const;
    void                 grow(std::vector<int32_t> &labels) const;

    IndexedMesh           m_mesh;
    VoxelGrid             m_grid;
    std::vector<uint8_t>  m_solid;           // surface voxels and everything the outside cannot reach
    std::vector<uint16_t> m_depth;           // city-block distance to the nearest voxel outside, saturating
    std::vector<uint32_t> m_triangle_voxel;  // voxel under each triangle's centroid
    std::vector<int32_t>  m_triangle_labels; // from the last label() call
};

} // namespace fuckmesh
