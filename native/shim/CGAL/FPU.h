#pragma once

#include_next <CGAL/FPU.h>

#ifdef CGAL_ALWAYS_ROUND_TO_NEAREST

#include <bit>
#include <cmath>
#include <cstdint>
#include <limits>

// CGAL's round-to-nearest mode widens every interval bound by one ulp, even when the operation was exact.
// Degenerate predicates then stay uncertain and fall back to slow exact arithmetic.
// These versions only step up when the rounded result is below the exact one, as the round-upward mode does.
namespace fuckmesh::interval {

// Products up to this size cannot overflow while splitting, and results above SMALLEST_EXACT have an exact error term.
constexpr double LARGEST_SPLITTABLE = 0x1p995;
constexpr double SMALLEST_EXACT     = 0x1p-969;
constexpr double VELTKAMP_SPLITTER  = 0x1p27 + 1.;

inline double next_up(double d)
{
    if (std::isnan(d) || d == std::numeric_limits<double>::infinity())
        return d;
    if (d == 0.)
        return std::numeric_limits<double>::denorm_min();
    const uint64_t bits = std::bit_cast<uint64_t>(d);
    return std::bit_cast<double>(d > 0. ? bits + 1 : bits - 1);
}

// Rounding to nearest only overflows to -inf from below -DBL_MAX, where rounding up gives -DBL_MAX.
inline double up_from_overflow(double rounded, double a, double b)
{
    return rounded == -std::numeric_limits<double>::infinity() && std::isfinite(a) && std::isfinite(b) ? std::numeric_limits<double>::lowest()
                                                                                                         : rounded;
}

inline double add_up(double a, double b)
{
    const double sum = a + b;
    if (!std::isfinite(sum))
        return up_from_overflow(sum, a, b);
    const double b_part = sum - a;
    const double a_part = sum - b_part;
    const double a_error = a - a_part;
    const double b_error = b - b_part;
    const double error = a_error + b_error;
    return error > 0. ? next_up(sum) : sum;
}

inline double mul_up(double a, double b)
{
    const double product = a * b;
    if (!std::isfinite(product))
        return up_from_overflow(product, a, b);
    if (a == 0. || b == 0.)
        return product;
    if (std::abs(a) > LARGEST_SPLITTABLE || std::abs(b) > LARGEST_SPLITTABLE || std::abs(product) < SMALLEST_EXACT)
        return next_up(product);
    // Dekker's product, one operation per statement so the compiler cannot fuse them.
    const double a_scaled = VELTKAMP_SPLITTER * a;
    const double a_high = a_scaled - (a_scaled - a);
    const double a_low = a - a_high;
    const double b_scaled = VELTKAMP_SPLITTER * b;
    const double b_high = b_scaled - (b_scaled - b);
    const double b_low = b - b_high;
    const double high_high = a_high * b_high;
    const double high_low = a_high * b_low;
    const double low_high = a_low * b_high;
    const double low_low = a_low * b_low;
    double error = high_high - product;
    error += high_low;
    error += low_high;
    error += low_low;
    // Near the largest double the split halves can overflow, which leaves the error unknown.
    return !std::isfinite(error) || error > 0. ? next_up(product) : product;
}

inline double square_up(double a) { return mul_up(a, a); }

} // namespace fuckmesh::interval

#undef CGAL_IA_ADD
#undef CGAL_IA_SUB
#undef CGAL_IA_MUL
#define CGAL_IA_ADD(a, b) ::fuckmesh::interval::add_up((a), (b))
#define CGAL_IA_SUB(a, b) ::fuckmesh::interval::add_up((a), -(b))
#define CGAL_IA_MUL(a, b) ::fuckmesh::interval::mul_up((a), (b))
#define CGAL_IA_SQUARE(a) ::fuckmesh::interval::square_up(a)

#endif
