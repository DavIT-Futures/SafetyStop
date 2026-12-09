# Host tests for every Bluetooth dive computer family that libdivecomputer
# supports (not only the Aqualung i330R). Lives outside modules/ so the app's
# native fingerprint does not change when tests change.
#
#   cmake -S test/native -B build/computers && cmake --build build/computers -j && ./build/computers/test_computers
cmake_minimum_required(VERSION 3.18)
project(safetystop_computer_tests C)

set(CORE ${CMAKE_CURRENT_LIST_DIR}/../../modules/dive-computer/native/core)
set(DC_ROOT ${CORE}/../libdivecomputer)

file(GLOB DC_SOURCES ${DC_ROOT}/src/*.c)
list(FILTER DC_SOURCES EXCLUDE REGEX ".*/serial_win32\\.c$")

option(SAFETYSTOP_SANITIZE "Build with AddressSanitizer and UBSan" ON)

# test_computers.c includes safetystop_dc.c to reach its static helpers
# (descriptor lookup, dive -> JSON), so only libdivecomputer is a library here.
add_library(dc_test STATIC ${DC_SOURCES} ${CORE}/ss_diag.c)
add_executable(test_computers ${CMAKE_CURRENT_LIST_DIR}/test_computers.c)
foreach(t dc_test test_computers)
  set_property(TARGET ${t} PROPERTY C_STANDARD 99)
  target_compile_definitions(${t} PRIVATE HAVE_CONFIG_H _GNU_SOURCE)
  target_include_directories(${t} PRIVATE ${CORE} ${CORE}/config ${DC_ROOT}/src ${DC_ROOT}/include)
  if(SAFETYSTOP_SANITIZE)
    target_compile_options(${t} PRIVATE -fsanitize=address,undefined -fno-omit-frame-pointer -g)
    target_link_options(${t} PRIVATE -fsanitize=address,undefined)
  endif()
endforeach()
find_package(Threads REQUIRED)
target_link_libraries(test_computers dc_test Threads::Threads m ${CMAKE_DL_LIBS})
