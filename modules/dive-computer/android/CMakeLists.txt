cmake_minimum_required(VERSION 3.18)
project(safetystop_jni C)

add_subdirectory(${CMAKE_CURRENT_LIST_DIR}/../native/core ${CMAKE_CURRENT_BINARY_DIR}/core)

add_library(safetystop_jni SHARED src/main/cpp/safetystop_jni.c)
target_link_libraries(safetystop_jni safetystop_dc log)
