#pragma once

#include <algorithm>

namespace tbb {

template<class It> void parallel_sort(It begin, It end) { std::sort(begin, end); }

template<class It, class Compare> void parallel_sort(It begin, It end, const Compare &compare) { std::sort(begin, end, compare); }

} // namespace tbb
