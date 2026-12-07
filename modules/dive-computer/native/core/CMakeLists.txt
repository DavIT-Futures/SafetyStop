# SafetyStop native core: libdivecomputer + safetystop_dc glue.
# Used by the Android build (via the Expo module's CMakeLists) and the Linux tests.
cmake_minimum_required(VERSION 3.18)
project(safetystop_dc C)

set(DC_ROOT ${CMAKE_CURRENT_LIST_DIR}/../libdivecomputer)

file(GLOB DC_SOURCES ${DC_ROOT}/src/*.c)
list(FILTER DC_SOURCES EXCLUDE REGEX ".*/serial_win32\\.c$")

add_library(safetystop_dc STATIC ${DC_SOURCES} ${CMAKE_CURRENT_LIST_DIR}/safetystop_dc.c ${CMAKE_CURRENT_LIST_DIR}/ss_diag.c)
set_property(TARGET safetystop_dc PROPERTY POSITION_INDEPENDENT_CODE ON)
set_property(TARGET safetystop_dc PROPERTY C_STANDARD 99)

target_compile_definitions(safetystop_dc PRIVATE HAVE_CONFIG_H _GNU_SOURCE)
target_include_directories(safetystop_dc
  PRIVATE ${CMAKE_CURRENT_LIST_DIR}/config ${DC_ROOT}/src
  PUBLIC ${CMAKE_CURRENT_LIST_DIR} ${CMAKE_CURRENT_LIST_DIR}/config ${DC_ROOT}/include)

find_package(Threads REQUIRED)
target_link_libraries(safetystop_dc PUBLIC Threads::Threads m ${CMAKE_DL_LIBS})

if(SAFETYSTOP_BUILD_TESTS)
  add_executable(test_core ${CMAKE_CURRENT_LIST_DIR}/test/test_core.c)
  target_link_libraries(test_core safetystop_dc)
endif()
