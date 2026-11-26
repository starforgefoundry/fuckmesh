#!/usr/bin/env bash
set -euo pipefail

THIRD_PARTY="$(cd "$(dirname "$0")/.." && pwd)/third_party"
CGAL_DIR="$THIRD_PARTY/CGAL-$CGAL_VERSION"
BOOST_UNDERSCORED="${BOOST_VERSION//./_}"
BOOST_DIR="$THIRD_PARTY/boost_$BOOST_UNDERSCORED"

mkdir -p "$THIRD_PARTY"

if [ ! -d "$CGAL_DIR" ]; then
  curl -fsSL "https://github.com/CGAL/cgal/releases/download/v$CGAL_VERSION/CGAL-$CGAL_VERSION-library.tar.xz" \
    | tar -xJ -C "$THIRD_PARTY"
fi

if [ ! -d "$BOOST_DIR" ]; then
  curl -fsSL "https://archives.boost.io/release/$BOOST_VERSION/source/boost_$BOOST_UNDERSCORED.tar.bz2" \
    | tar -xj -C "$THIRD_PARTY" "boost_$BOOST_UNDERSCORED/boost"
fi
