#pragma once

#include <cstddef>

namespace tbb {

template<class T> class blocked_range
{
public:
    blocked_range(T begin, T end, std::size_t = 1) : m_begin(begin), m_end(end) {}
    T begin() const { return m_begin; }
    T end() const { return m_end; }

private:
    T m_begin;
    T m_end;
};

} // namespace tbb
