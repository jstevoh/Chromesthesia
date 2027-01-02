# The engine, its way in from Kotlin and the speakers, as one library: the speakers call the engine without Java between.
cmake_minimum_required(VERSION 3.22)
project(ChromaApp CXX)
find_package(oboe REQUIRED CONFIG)
add_subdirectory(../../../../jni jni)
target_sources(chroma PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/speakers.cpp)
target_link_libraries(chroma PRIVATE oboe::oboe)
