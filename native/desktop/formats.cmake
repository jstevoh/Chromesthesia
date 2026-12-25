# The three plug-ins, and the tests of their formats' makers.
#
# One download, checked by its sum: the package `clap-wrapper` holds clap-wrapper 0.14, CLAP 1.2.7, the VST3 SDK 3.8 and
# Apple's AudioUnitSDK, each with its licence.
include(FetchContent)
FetchContent_Declare(wrapper URL https://static.crates.io/crates/clap-wrapper/clap-wrapper-0.3.1.crate URL_HASH SHA256=bd1028157e0bb8ddb7b0f95269da629bb1b717e904752316ef7752b85c4bde82 DOWNLOAD_NAME clap-wrapper.tar.gz
  PATCH_COMMAND ${CMAKE_COMMAND} -P ${CMAKE_CURRENT_SOURCE_DIR}/patch-wrapper.cmake)
FetchContent_MakeAvailable(wrapper)
set(EXT ${wrapper_SOURCE_DIR}/external)
set(CW ${EXT}/clap-wrapper/src)
set(VST ${EXT}/vst3sdk)
set(AUSDK ${EXT}/AudioUnitSDK)
set(NAME "Chromesthesia Desktop")
set(BUNDLE org.omnibrains.chromesthesia.desktop)

# Everybody else's code: no warnings of ours.
add_library(wrapper-settings INTERFACE)
target_include_directories(wrapper-settings SYSTEM INTERFACE ${EXT}/clap/include ${EXT}/clap-wrapper/include ${EXT}/clap-wrapper/libs/fmt ${EXT}/clap-wrapper/libs/psl ${CW})
target_compile_definitions(wrapper-settings INTERFACE CLAP_WRAPPER_VERSION="0.14.0" STATICALLY_LINKED_CLAP_ENTRY=1 $<IF:$<CONFIG:Debug>,DEVELOPMENT=1,RELEASE=1>)
target_compile_options(wrapper-settings INTERFACE -w -fno-char8_t) # it is C++17, where a path's name is plain text
target_link_libraries(wrapper-settings INTERFACE ${CMAKE_DL_LIBS})
set(SHARED ${CW}/clap_proxy.cpp ${CW}/detail/clap/fsutil.cpp ${CW}/detail/shared/sha1.cpp)
if(APPLE)
  list(APPEND SHARED ${CW}/detail/os/macos.mm ${CW}/detail/clap/mac_helpers.mm)
  target_compile_definitions(wrapper-settings INTERFACE MAC=1 MACOS_USE_GHC_FILESYSTEM=1)
  target_include_directories(wrapper-settings SYSTEM INTERFACE ${EXT}/filesystem/include)
  target_link_libraries(wrapper-settings INTERFACE "-framework CoreFoundation" "-framework Foundation" "-framework AppKit")
elseif(UNIX)
  list(APPEND SHARED ${CW}/detail/os/linux.cpp)
  target_compile_definitions(wrapper-settings INTERFACE LIN=1)
  find_package(Threads REQUIRED)
  target_link_libraries(wrapper-settings INTERFACE Threads::Threads)
endif()

# The plug-in, compiled once and put in all three.
add_library(chroma-plugin OBJECT src/plugin.cpp)
target_link_libraries(chroma-plugin PUBLIC chroma-desktop)
target_include_directories(chroma-plugin SYSTEM PRIVATE ${EXT}/clap/include ${EXT}/clap-wrapper/include)
target_compile_definitions(chroma-plugin PRIVATE CHROMA_DESKTOP_VERSION="${PROJECT_VERSION}")
target_compile_options(chroma-plugin PRIVATE -Wall -Wextra -Wno-missing-field-initializers)

# A folder such as "Chromesthesia Desktop.vst3", with the code and the files where the format has them.
function(bundle target ending)
  target_link_libraries(${target} PRIVATE chroma-plugin chroma-desktop)
  mac_platform(${target} ChromaDesktopView_${ending})
  set_target_properties(${target} PROPERTIES PREFIX "" OUTPUT_NAME ${NAME})
  set(home "${CMAKE_BINARY_DIR}/${NAME}.${ending}/Contents")
  if(APPLE)
    set_target_properties(${target} PROPERTIES SUFFIX "" LIBRARY_OUTPUT_DIRECTORY "${home}/MacOS")
    set(PLIST_COMPONENTS "")
    if(ending STREQUAL component)
      math(EXPR number "${PROJECT_VERSION_MAJOR} * 65536 + ${PROJECT_VERSION_MINOR} * 256 + ${PROJECT_VERSION_PATCH}")
      set(PLIST_COMPONENTS "<key>AudioComponents</key><array><dict><key>type</key><string>aumu</string><key>subtype</key><string>ChrD</string><key>manufacturer</key><string>OmBr</string><key>name</key><string>OmniBrains: ${NAME}</string><key>description</key><string>Plays a picture</string><key>factoryFunction</key><string>ChromaDesktopFactory</string><key>version</key><integer>${number}</integer><key>sandboxSafe</key><true/><key>tags</key><array><string>Synthesizer</string></array></dict></array>")
    endif()
    configure_file(mac/Info.plist.in "${home}/Info.plist" @ONLY)
    file(WRITE "${home}/PkgInfo" "BNDL????")
  else()
    set_target_properties(${target} PROPERTIES LIBRARY_OUTPUT_DIRECTORY "${home}/${CMAKE_SYSTEM_PROCESSOR}-linux")
  endif()
  add_custom_command(TARGET ${target} POST_BUILD
    COMMAND ${CMAKE_COMMAND} -E make_directory "${home}/Resources"
    COMMAND ${CMAKE_COMMAND} -E copy_if_different ${FILES} ${CMAKE_CURRENT_SOURCE_DIR}/THIRD-PARTY.md "${home}/Resources" VERBATIM)
endfunction()

# ---------- CLAP ----------
add_library(chroma-clap MODULE $<TARGET_OBJECTS:chroma-plugin>)
bundle(chroma-clap clap)

# ---------- VST3: Ableton Live and most others ----------
file(GLOB VST_BASE ${VST}/base/source/*.cpp ${VST}/base/thread/source/*.cpp ${VST}/pluginterfaces/base/*.cpp)
set(VST_COMMON ${VST_BASE} ${VST}/public.sdk/source/common/commoniids.cpp ${VST}/public.sdk/source/common/pluginview.cpp ${VST}/public.sdk/source/common/memorystream.cpp
  ${VST}/public.sdk/source/common/updatehandlerstub.cpp ${VST}/public.sdk/source/common/commonstringconvert.cpp ${VST}/public.sdk/source/vst/utility/stringconvert.cpp)
foreach(file IN LISTS VST_COMMON)
  if(EXISTS ${file})
    list(APPEND VST_FOUND ${file})
  endif()
endforeach()
add_library(vst3-sdk STATIC ${VST_FOUND} ${VST}/public.sdk/source/vst/vstinitiids.cpp)
target_include_directories(vst3-sdk SYSTEM PUBLIC ${VST} ${VST}/public.sdk ${VST}/pluginterfaces)
target_link_libraries(vst3-sdk PUBLIC wrapper-settings)
add_library(chroma-vst3 MODULE $<TARGET_OBJECTS:chroma-plugin> ${SHARED}
  ${VST}/public.sdk/source/main/pluginfactory.cpp ${VST}/public.sdk/source/main/moduleinit.cpp ${VST}/public.sdk/source/main/$<IF:$<BOOL:${APPLE}>,macmain,linuxmain>.cpp
  ${VST}/public.sdk/source/vst/vstnoteexpressiontypes.cpp ${VST}/public.sdk/source/vst/vstaudioeffect.cpp ${VST}/public.sdk/source/vst/vstcomponent.cpp ${VST}/public.sdk/source/vst/vstsinglecomponenteffect.cpp
  ${VST}/public.sdk/source/vst/vstcomponentbase.cpp ${VST}/public.sdk/source/vst/vstbus.cpp ${VST}/public.sdk/source/vst/vstparameters.cpp
  ${CW}/wrapasvst3_export_entry.cpp ${CW}/wrapasvst3.cpp ${CW}/wrapasvst3_entry.cpp
  ${CW}/detail/vst3/parameter.cpp ${CW}/detail/vst3/plugview.cpp ${CW}/detail/vst3/process.cpp ${CW}/detail/vst3/categories.cpp)
target_compile_definitions(chroma-vst3 PRIVATE CLAP_WRAPPER_BUILD_FOR_VST3=1)
target_link_libraries(chroma-vst3 PRIVATE vst3-sdk)
bundle(chroma-vst3 vst3)

# Steinberg's own tests, from the SDK, as a command.
file(GLOB_RECURSE VST_TESTS ${VST}/public.sdk/source/vst/testsuite/*.cpp)
set(HOSTING ${VST}/public.sdk/source/vst/hosting)
set(VST_HOST ${HOSTING}/connectionproxy.cpp ${HOSTING}/eventlist.cpp ${HOSTING}/hostclasses.cpp ${HOSTING}/module.cpp ${HOSTING}/parameterchanges.cpp ${HOSTING}/pluginterfacesupport.cpp
  ${HOSTING}/plugprovider.cpp ${HOSTING}/processdata.cpp ${VST}/public.sdk/source/vst/vstpresetfile.cpp ${VST}/public.sdk/source/vst/moduleinfo/moduleinfoparser.cpp ${VST}/public.sdk/source/common/threadchecker_$<IF:$<BOOL:${APPLE}>,mac.mm,linux.cpp>)
if(APPLE)
  list(APPEND VST_HOST ${HOSTING}/module_mac.mm)
  set_source_files_properties(${HOSTING}/module_mac.mm PROPERTIES COMPILE_OPTIONS -fobjc-arc)
else()
  list(APPEND VST_HOST ${HOSTING}/module_linux.cpp)
endif()
add_executable(chroma-vst3-test test/vst3.cpp ${VST_TESTS} ${VST_HOST})
target_link_libraries(chroma-vst3-test PRIVATE vst3-sdk)

add_executable(chroma-clap-test test/clap.cpp)
target_include_directories(chroma-clap-test SYSTEM PRIVATE ${EXT}/clap/include)
target_link_libraries(chroma-clap-test PRIVATE ${CMAKE_DL_LIBS})

# ---------- Audio Unit: Logic ----------
if(APPLE)
  # The windows on a real Mac: opened, used and kept as pictures.
  add_executable(chroma-window-test test/window.mm ${VST_HOST})
  set_source_files_properties(test/window.mm PROPERTIES COMPILE_OPTIONS -fobjc-arc)
  target_link_libraries(chroma-window-test PRIVATE vst3-sdk "-framework AppKit" "-framework AudioToolbox" "-framework CoreAudioKit")
  add_library(chroma-au MODULE $<TARGET_OBJECTS:chroma-plugin> ${SHARED}
    ${CW}/wrapasauv2.cpp ${CW}/detail/auv2/auv2_shared.mm ${CW}/detail/auv2/process.cpp ${CW}/detail/auv2/wrappedview.mm ${CW}/detail/auv2/parameter.cpp)
  foreach(part AUBase AUBuffer AUBufferAllocator AUEffectBase AUInputElement AUMIDIBase AUMIDIEffectBase AUOutputElement AUPlugInDispatch AUScopeElement ComponentBase MusicDeviceBase)
    target_sources(chroma-au PRIVATE ${AUSDK}/src/AudioUnitSDK/${part}.cpp)
  endforeach()
  target_include_directories(chroma-au SYSTEM PRIVATE ${CMAKE_CURRENT_SOURCE_DIR}/mac/au ${AUSDK}/include)
  # Two plug-ins in one host may not share a class's name, so these are ours alone.
  target_compile_definitions(chroma-au PRIVATE CLAP_WRAPPER_BUILD_AUV2=1 DICTIONARY_STREAM_FORMAT_WRAPPER=1 CLAP_WRAPPER_COCOA_CLASS_NSVIEW=ChromaDesktopAUView CLAP_WRAPPER_COCOA_CLASS=ChromaDesktopAUViewMaker)
  target_link_libraries(chroma-au PRIVATE wrapper-settings "-framework AudioToolbox" "-framework CoreAudio" "-framework CoreMIDI")
  bundle(chroma-au component)
endif()
