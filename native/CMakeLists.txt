cmake_minimum_required(VERSION 3.24)
project(fuckmesh_repair CXX)

set(CMAKE_CXX_STANDARD 20)
set(CMAKE_CXX_STANDARD_REQUIRED ON)

set(THIRD_PARTY ${CMAKE_CURRENT_SOURCE_DIR}/third_party)
set(CGAL_INCLUDE ${THIRD_PARTY}/CGAL-$ENV{CGAL_VERSION}/include)
string(REPLACE "." "_" BOOST_UNDERSCORED "$ENV{BOOST_VERSION}")
set(BOOST_INCLUDE ${THIRD_PARTY}/boost_${BOOST_UNDERSCORED})

add_library(repair STATIC vendor/orca/MeshRepair.cpp src/mesh.cpp src/repair.cpp src/plate_split.cpp src/part_split.cpp)
# The shim directory comes first so its Boost.Log and TBB stand-ins win over the real headers.
target_include_directories(repair PUBLIC shim vendor/orca src)
target_include_directories(repair SYSTEM PUBLIC ${CGAL_INCLUDE} ${BOOST_INCLUDE})
target_compile_definitions(repair PUBLIC CGAL_DISABLE_GMP CGAL_NO_GMP=1 CGAL_HEADER_ONLY NDEBUG)

if(EMSCRIPTEN)
  set(WASM_FLAGS -fwasm-exceptions -pthread)
  # WASM cannot switch the FPU rounding mode, which CGAL's interval filters rely on by default.
  target_compile_definitions(repair PUBLIC CGAL_ALWAYS_ROUND_TO_NEAREST)
  target_compile_options(repair PUBLIC ${WASM_FLAGS} -O3)
  add_executable(mesh_wasm src/wasm.cpp)
  target_link_libraries(mesh_wasm PRIVATE repair)
  target_link_options(mesh_wasm PRIVATE
    ${WASM_FLAGS} -O3 -lembind
    -sMODULARIZE=1 -sEXPORT_ES6=1 -sENVIRONMENT=web,worker,node
    -sALLOW_MEMORY_GROWTH=1 -sMAXIMUM_MEMORY=4GB -sSTACK_SIZE=8MB
    -sPTHREAD_POOL_SIZE=navigator.hardwareConcurrency -sDEFAULT_PTHREAD_STACK_SIZE=8MB -sMALLOC=mimalloc
    -sEXPORT_NAME=createMeshModule)
  set_target_properties(mesh_wasm PROPERTIES
    OUTPUT_NAME mesh
    SUFFIX .js
    RUNTIME_OUTPUT_DIRECTORY ${CMAKE_CURRENT_SOURCE_DIR}/../src/lib/wasm)
else()
  target_compile_options(repair PUBLIC -O2)
  add_executable(fuckmesh src/cli.cpp)
  find_package(Threads REQUIRED)
  target_link_libraries(fuckmesh PRIVATE repair Threads::Threads)
endif()
