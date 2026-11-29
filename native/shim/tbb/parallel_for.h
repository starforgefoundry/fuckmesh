#pragma once

#include "blocked_range.h"

#include <algorithm>
#include <atomic>
#include <exception>
#include <thread>
#include <vector>

namespace tbb {

namespace detail {

// Nested loops run on the thread that reached them, so a WASM build never needs more threads than its pool holds.
inline thread_local bool inside_parallel_for = false;

} // namespace detail

template<class Range, class Body> void parallel_for(const Range &range, const Body &body)
{
    const std::size_t count = std::size_t(range.end() - range.begin());
    const std::size_t threads = std::min<std::size_t>(std::max(1u, std::thread::hardware_concurrency()), count);
    if (detail::inside_parallel_for || threads <= 1) {
        body(range);
        return;
    }
    std::atomic<std::size_t> next{0};
    std::vector<std::exception_ptr> failures(threads);
    const auto work = [&](std::size_t thread) {
        detail::inside_parallel_for = true;
        try {
            for (std::size_t i = next++; i < count; i = next++)
                body(Range(range.begin() + i, range.begin() + i + 1));
        } catch (...) {
            failures[thread] = std::current_exception();
            next = count;
        }
        detail::inside_parallel_for = false;
    };
    std::vector<std::thread> helpers;
    for (std::size_t t = 1; t < threads; ++t)
        helpers.emplace_back(work, t);
    work(0);
    for (std::thread &helper : helpers)
        helper.join();
    for (const std::exception_ptr &failure : failures)
        if (failure)
            std::rethrow_exception(failure);
}

} // namespace tbb
