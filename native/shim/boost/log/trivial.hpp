#pragma once

#include <ostream>

namespace shim_log {
struct NullStream
{
    template<class T> NullStream &operator<<(const T &) { return *this; }
};
} // namespace shim_log

#define BOOST_LOG_TRIVIAL(level) shim_log::NullStream()
