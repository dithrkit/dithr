cmake_minimum_required(VERSION 3.22.1)

# Oldest macOS the binaries run on (ignored elsewhere). Must be set before
# project(); without it the minimum is the macOS version of the build machine.
set(CMAKE_OSX_DEPLOYMENT_TARGET "11.0" CACHE STRING "Minimum macOS version")

project(dithr
    VERSION 0.5.6
    DESCRIPTION "Fantasy console engine for building retro games"
    LANGUAGES C
)

set(CMAKE_C_STANDARD 11)
set(CMAKE_C_STANDARD_REQUIRED ON)
if (EMSCRIPTEN)
    set(CMAKE_C_EXTENSIONS ON)   # EM_ASM requires GNU extensions (-std=gnu11)
else()
    set(CMAKE_C_EXTENSIONS OFF)
endif()
set(CMAKE_EXPORT_COMPILE_COMMANDS ON)

# Compiler warnings (applied only to our own targets, not dependencies)
if (MSVC)
    set(DTR_WARN_FLAGS /W4 /sdl)
else()
    set(DTR_WARN_FLAGS -Wall -Wextra -Wpedantic -Wshadow -Wformat=2)
endif()

# Sanitizers & coverage (must precede all target definitions)
option(DTR_ENABLE_ASAN  "Enable AddressSanitizer"           OFF)
option(DTR_ENABLE_UBSAN "Enable UndefinedBehaviorSanitizer" OFF)
option(DTR_ENABLE_COVERAGE "Enable code coverage (gcov)"    OFF)
if (DTR_ENABLE_ASAN)
    if (MSVC)
        add_compile_options(/fsanitize=address)
    else()
        add_compile_options(-fsanitize=address -fno-omit-frame-pointer)
        add_link_options(-fsanitize=address)
    endif()
endif()
if (DTR_ENABLE_UBSAN AND NOT MSVC)
    # Abort on the first report so CI fails instead of only logging
    add_compile_options(-fsanitize=undefined -fno-sanitize-recover=undefined)
    add_link_options(-fsanitize=undefined -fno-sanitize-recover=undefined)
endif()
if (DTR_ENABLE_COVERAGE AND NOT MSVC)
    add_compile_options(--coverage -fno-inline)
    add_link_options(--coverage)
endif()

# Link-time optimisation (LTO / IPO)
option(DTR_ENABLE_LTO "Enable link-time optimisation" OFF)
if (DTR_ENABLE_LTO)
    if (EMSCRIPTEN)
        add_compile_options(-flto)
        add_link_options(-flto)
    else()
        include(CheckIPOSupported)
        check_ipo_supported(RESULT DTR_IPO_OK OUTPUT DTR_IPO_ERR)
        if (DTR_IPO_OK)
            set(CMAKE_INTERPROCEDURAL_OPTIMIZATION TRUE)
        else()
            message(WARNING "LTO not supported: ${DTR_IPO_ERR}")
        endif()
    endif()
endif()

# Profile-guided optimisation (PGO) — GCC / Clang only
option(DTR_ENABLE_PGO_GENERATE "Instrument build for PGO profile collection" OFF)
option(DTR_ENABLE_PGO_USE      "Use collected PGO profile data"              OFF)
set(DTR_PGO_PROFILE_DIR "" CACHE PATH "Directory containing PGO profile data")

if (DTR_ENABLE_PGO_GENERATE AND NOT MSVC)
    add_compile_options(-fprofile-generate)
    add_link_options(-fprofile-generate)
endif()
if (DTR_ENABLE_PGO_USE AND NOT MSVC)
    if (DTR_PGO_PROFILE_DIR)
        add_compile_options(-fprofile-use=${DTR_PGO_PROFILE_DIR} -fprofile-correction)
        add_link_options(-fprofile-use=${DTR_PGO_PROFILE_DIR})
    else()
        add_compile_options(-fprofile-use -fprofile-correction)
        add_link_options(-fprofile-use)
    endif()
endif()

# Fuzzing — libFuzzer (Clang only)
option(DTR_BUILD_FUZZ "Build fuzz harnesses" OFF)

# Native architecture tuning — GCC / Clang only.  Off by default so release
# artifacts stay portable; enable for local benchmarking to let the
# compiler use the host CPU's full instruction set (AVX2/AVX-512, etc.).
option(DTR_NATIVE_ARCH "Enable -march=native (non-MSVC, non-Emscripten)" OFF)
if (DTR_NATIVE_ARCH AND NOT MSVC AND NOT EMSCRIPTEN)
    add_compile_options(-march=native)
endif()

# SIMD optimisation (SSE2 / NEON / wasm-simd128)
option(DTR_ENABLE_SIMD "Enable SIMD optimizations" ON)
if (DTR_ENABLE_SIMD)
    if (EMSCRIPTEN)
        set(DTR_SIMD_FLAGS -msimd128)
    elseif (MSVC)
        # MSVC: SSE2 is the default for x64; add /arch:SSE2 only for 32-bit
        if (CMAKE_SIZEOF_VOID_P EQUAL 4)
            set(DTR_SIMD_FLAGS /arch:SSE2)
        else()
            set(DTR_SIMD_FLAGS "")
        endif()
    else()
        # GCC / Clang: x86 gets -msse2, AArch64 has NEON by default
        include(CheckCCompilerFlag)
        check_c_compiler_flag(-msse2 DTR_HAS_SSE2_FLAG)
        if (DTR_HAS_SSE2_FLAG)
            set(DTR_SIMD_FLAGS -msse2)
        else()
            set(DTR_SIMD_FLAGS "")
        endif()
    endif()
endif()

# --- Console compile-time defaults (override via -DDTR_FB_WIDTH=128 etc.) ---
set(DTR_FB_WIDTH          320   CACHE STRING "Framebuffer width")
set(DTR_FB_HEIGHT         180   CACHE STRING "Framebuffer height")
set(DTR_PALETTE_SIZE      256   CACHE STRING "Palette size")
set(DTR_WINDOW_SCALE      3     CACHE STRING "Default window scale")
set(DTR_MAX_SPRITES       1024  CACHE STRING "Max sprite tiles")
set(DTR_SPRITE_FLAGS      8     CACHE STRING "Flags per sprite")
set(DTR_MAX_MAPS          32    CACHE STRING "Max map slots")
set(DTR_MAX_MAP_LAYERS    8     CACHE STRING "Max layers per map")
set(DTR_MAX_MAP_OBJECTS   512   CACHE STRING "Max objects per map")
set(DTR_MAX_CHANNELS      16    CACHE STRING "Audio mixer channels")
set(DTR_AUDIO_FREQ        44100 CACHE STRING "Audio sample rate")
set(DTR_AUDIO_BUFFER      2048  CACHE STRING "Audio buffer size")
set(DTR_TARGET_FPS        60    CACHE STRING "Target framerate")
set(DTR_JS_HEAP_MB        64    CACHE STRING "JS heap size in MB")
set(DTR_JS_STACK_KB       512   CACHE STRING "JS stack size in KB")
set(DTR_VERSION_STR       ""    CACHE STRING "Engine version string (empty = project version)")
if (DTR_VERSION_STR)
    set(DTR_ENGINE_VERSION "${DTR_VERSION_STR}")
else()
    set(DTR_ENGINE_VERSION "${PROJECT_VERSION}")
endif()

# --- Dependencies ---
include(FetchContent)

function(dtr_mark_system_headers target)
    if (NOT TARGET ${target})
        return()
    endif()

    get_target_property(_aliased_target ${target} ALIASED_TARGET)
    if (_aliased_target)
        set(_system_target ${_aliased_target})
    else()
        set(_system_target ${target})
    endif()

    get_target_property(_include_dirs ${_system_target} INTERFACE_INCLUDE_DIRECTORIES)
    if (_include_dirs)
        set_property(
            TARGET ${_system_target}
            APPEND PROPERTY INTERFACE_SYSTEM_INCLUDE_DIRECTORIES ${_include_dirs}
        )
    endif()
endfunction()

if (EMSCRIPTEN)
    # Size-optimise every target, including fetched dependencies (CMake's
    # Release default is -O3). Under WebAssembly smaller code is also faster:
    # QuickJS at -Os/-Oz outperforms -O3 in V8.
    set(CMAKE_C_FLAGS_RELEASE "-Oz -DNDEBUG")
endif()

# SDL3
set(SDL_HAPTIC  OFF)
set(SDL_POWER   OFF)
set(SDL_SENSOR  OFF)
set(SDL_CAMERA  OFF)
set(SDL_HIDAPI  OFF)
set(SDL_LOCALE  ON)
if (EMSCRIPTEN)
    # libc iconv pulls ~120 KB of legacy codepage tables into the wasm; SDL's
    # built-in UTF-8/16/32 conversion covers everything the engine needs.
    set(SDL_SYSTEM_ICONV OFF)
endif()
FetchContent_Declare(
    SDL3
    GIT_REPOSITORY https://github.com/libsdl-org/SDL.git
    GIT_TAG release-3.4.20
    GIT_SHALLOW TRUE
)
FetchContent_MakeAvailable(SDL3)
dtr_mark_system_headers(SDL3::Headers)
dtr_mark_system_headers(SDL3::SDL3)
if (EMSCRIPTEN AND TARGET SDL3-static)
    # Drop SDL's optimised software blitters, RLE and YUV paths: the engine
    # converts its own framebuffer and renders through WebGL. Keep the
    # software renderer as a fallback for browsers without WebGL.
    target_compile_definitions(SDL3-static PRIVATE SDL_LEAN_AND_MEAN SDL_VIDEO_RENDER_SW=1)
endif()

# SDL3_mixer — only the documented formats (WAV, MP3, Ogg Vorbis)
set(SDLMIXER_AIFF    OFF)
set(SDLMIXER_AU      OFF)
set(SDLMIXER_VOC     OFF)
set(SDLMIXER_FLAC    OFF)
set(SDLMIXER_GME     OFF)
set(SDLMIXER_MOD     OFF)
set(SDLMIXER_MIDI    OFF)
set(SDLMIXER_OPUS    OFF)
set(SDLMIXER_WAVPACK OFF)
set(MPG123_NO_ASM  ON CACHE BOOL "Disable mpg123 asm to suppress yasm warning")
FetchContent_Declare(
    SDL3_mixer
    GIT_REPOSITORY https://github.com/libsdl-org/SDL_mixer.git
    GIT_TAG release-3.2.4
    GIT_SHALLOW TRUE
    EXCLUDE_FROM_ALL YES
)
FetchContent_MakeAvailable(SDL3_mixer)
dtr_mark_system_headers(SDL3_mixer::SDL3_mixer)

# QuickJS-NG (download source only, we build it ourselves)
FetchContent_Declare(
    quickjs
    GIT_REPOSITORY https://github.com/quickjs-ng/quickjs.git
    GIT_TAG v0.18.0
    GIT_SHALLOW TRUE
)
FetchContent_GetProperties(quickjs)
if (NOT quickjs_POPULATED)

    FetchContent_MakeAvailable(quickjs)
endif()

# Build QuickJS as a static library from source
add_library(quickjs STATIC
    ${quickjs_SOURCE_DIR}/quickjs.c
    ${quickjs_SOURCE_DIR}/libunicode.c
    ${quickjs_SOURCE_DIR}/libregexp.c
    ${quickjs_SOURCE_DIR}/dtoa.c
)
target_include_directories(quickjs SYSTEM PUBLIC ${quickjs_SOURCE_DIR})
target_compile_definitions(quickjs PRIVATE
    QUICKJS_NG_BUILD
    _GNU_SOURCE
)
if (WIN32 AND NOT EMSCRIPTEN)
    target_compile_definitions(quickjs PRIVATE
        WIN32_LEAN_AND_MEAN
        _WIN32_WINNT=0x0601
    )
endif()
# Suppress warnings in third-party code
if (MSVC)
    target_compile_options(quickjs PRIVATE /W0)
else()
    target_compile_options(quickjs PRIVATE -w)
endif()
if (EMSCRIPTEN AND CMAKE_BUILD_TYPE STREQUAL "Release")
    # -Os is the fastest QuickJS interpreter build in V8 (~25% faster than
    # -O3, ~13% faster than -Oz) at a modest size cost over -Oz.
    target_compile_options(quickjs PRIVATE -Os)
endif()

# --- Compile definitions shared with engine libraries ---
set(DITHR_COMPILE_DEFS
    CONSOLE_FB_WIDTH=${DTR_FB_WIDTH}
    CONSOLE_FB_HEIGHT=${DTR_FB_HEIGHT}
    CONSOLE_PALETTE_SIZE=${DTR_PALETTE_SIZE}
    CONSOLE_WINDOW_SCALE=${DTR_WINDOW_SCALE}
    CONSOLE_MAX_SPRITES=${DTR_MAX_SPRITES}
    CONSOLE_SPRITE_FLAGS=${DTR_SPRITE_FLAGS}
    CONSOLE_MAX_MAPS=${DTR_MAX_MAPS}
    CONSOLE_MAX_MAP_LAYERS=${DTR_MAX_MAP_LAYERS}
    CONSOLE_MAX_MAP_OBJECTS=${DTR_MAX_MAP_OBJECTS}
    CONSOLE_MAX_CHANNELS=${DTR_MAX_CHANNELS}
    CONSOLE_AUDIO_FREQ=${DTR_AUDIO_FREQ}
    CONSOLE_AUDIO_BUFFER=${DTR_AUDIO_BUFFER}
    CONSOLE_TARGET_FPS=${DTR_TARGET_FPS}
    CONSOLE_JS_HEAP_MB=${DTR_JS_HEAP_MB}
    CONSOLE_JS_STACK_KB=${DTR_JS_STACK_KB}
    CONSOLE_VERSION="${DTR_ENGINE_VERSION}"
)
if (NOT MSVC)
    list(APPEND DITHR_COMPILE_DEFS _DEFAULT_SOURCE)
endif()

# --- Engine static library (everything except main.c) ---
# Sources, libraries, and compile definitions are defined in src/CMakeLists.txt.
# DTR_ENABLE_SIMD=OFF builds the scalar fallbacks even where SSE2 / NEON is
# always available (x86-64, AArch64), so they can be tested.
if (NOT DTR_ENABLE_SIMD)
    list(APPEND DITHR_COMPILE_DEFS DTR_NO_SIMD=1)
endif()

add_subdirectory(src)

# --- Executable ---
add_executable(dithr src/main.c)
target_compile_definitions(dithr PRIVATE SDL_MAIN_USE_CALLBACKS=1)
target_compile_options(dithr PRIVATE ${DTR_WARN_FLAGS})
target_link_libraries(dithr PRIVATE dithr_core)

# --- Emscripten / WASM ---
if (EMSCRIPTEN)
    target_compile_definitions(dithr PRIVATE DTR_WASM_CART_PATH="/cart/cart.json")

    # Cart directory to embed in the virtual filesystem
    set(DTR_WASM_CART_DIR "" CACHE PATH "Cart directory to preload for WASM builds")

    target_compile_options(dithr PRIVATE -Oz -flto)
    target_compile_options(dithr_core PRIVATE -Oz -flto)

    if (DTR_ENABLE_SIMD)
        target_link_options(dithr PRIVATE -msimd128)
    endif()

    # Cap WASM heap growth at 512 MiB so a runaway cart cannot exhaust the
    # browser tab's memory. Generous for fantasy-console workloads while
    # staying well below typical browser per-tab limits.
    target_link_options(dithr PRIVATE
        -sALLOW_MEMORY_GROWTH=1
        -sMAXIMUM_MEMORY=536870912
        -sSTACK_SIZE=1048576
        -sINITIAL_MEMORY=67108864
        -sENVIRONMENT=web
        # addRunDependency/removeRunDependency let the SDK's dithr.data.js
        # loader hold startup until the cart has downloaded
        "SHELL:-s EXPORTED_RUNTIME_METHODS=['FS','addRunDependency','removeRunDependency']"
        -lidbfs.js
        -flto
        -Oz
    )

    # Preload cart assets into the Emscripten virtual FS
    if (DTR_WASM_CART_DIR)
        find_program(DTR_NODE_EXECUTABLE node REQUIRED)
        set(DTR_WASM_STAGED_CART_DIR "${CMAKE_CURRENT_BINARY_DIR}/wasm-cart")
        execute_process(
            COMMAND
                "${DTR_NODE_EXECUTABLE}"
                "${CMAKE_SOURCE_DIR}/tools/stage-cart.js"
                "${DTR_WASM_CART_DIR}"
                "${DTR_WASM_STAGED_CART_DIR}"
            RESULT_VARIABLE DTR_WASM_STAGE_RESULT
        )
        if (NOT DTR_WASM_STAGE_RESULT EQUAL 0)
            message(FATAL_ERROR "Failed to stage WASM cart from ${DTR_WASM_CART_DIR}")
        endif()

        add_custom_command(
            TARGET dithr
            PRE_LINK
            COMMAND
                "${DTR_NODE_EXECUTABLE}"
                "${CMAKE_SOURCE_DIR}/tools/stage-cart.js"
                "${DTR_WASM_CART_DIR}"
                "${DTR_WASM_STAGED_CART_DIR}"
            VERBATIM
        )
        target_link_options(dithr PRIVATE
            "SHELL:--preload-file ${DTR_WASM_STAGED_CART_DIR}@/cart"
        )
        # Track cart directory contents so Ninja relinks when assets change
        file(GLOB_RECURSE DTR_CART_FILES CONFIGURE_DEPENDS "${DTR_WASM_CART_DIR}/*")
        list(FILTER DTR_CART_FILES EXCLUDE REGEX "/(node_modules|build|src)/")
        set_property(TARGET dithr PROPERTY LINK_DEPENDS ${DTR_CART_FILES})
    endif()

    # Produce .html output with a shell generated from the SDK web shell and its
    # DithrWeb helper, so engine builds and SDK exports share one fit implementation.
    set(DTR_WEB_SHELL_SRC "${CMAKE_SOURCE_DIR}/packages/sdk/templates/shell.html")
    set(DTR_WEB_HELPER_SRC "${CMAKE_SOURCE_DIR}/packages/sdk/templates/dithr-web.js")
    set(DTR_WEB_SHELL "${CMAKE_BINARY_DIR}/dithr-shell.html")
    file(READ "${DTR_WEB_SHELL_SRC}" DTR_WEB_SHELL_HTML)
    file(READ "${DTR_WEB_HELPER_SRC}" DTR_WEB_HELPER_JS)
    string(REPLACE "{{{ DITHR_TITLE }}}" "dithr" DTR_WEB_SHELL_HTML "${DTR_WEB_SHELL_HTML}")
    string(REPLACE "{{{ DITHR_SCRIPTS }}}"
        "<script>\n${DTR_WEB_HELPER_JS}</script>\n        {{{ SCRIPT }}}"
        DTR_WEB_SHELL_HTML "${DTR_WEB_SHELL_HTML}")
    file(WRITE "${DTR_WEB_SHELL}.tmp" "${DTR_WEB_SHELL_HTML}")
    configure_file("${DTR_WEB_SHELL}.tmp" "${DTR_WEB_SHELL}" COPYONLY)
    set_property(DIRECTORY APPEND PROPERTY CMAKE_CONFIGURE_DEPENDS
        "${DTR_WEB_SHELL_SRC}" "${DTR_WEB_HELPER_SRC}")

    set_target_properties(dithr PROPERTIES SUFFIX ".html")
    target_link_options(dithr PRIVATE "--shell-file" "${DTR_WEB_SHELL}")
    set_property(TARGET dithr APPEND PROPERTY LINK_DEPENDS "${DTR_WEB_SHELL}")
endif()

# Copy shared library DLLs next to the executable (Windows + shared builds only)
if (WIN32 AND TARGET SDL3-shared)
    add_custom_command(TARGET dithr POST_BUILD
        COMMAND ${CMAKE_COMMAND} -E copy_if_different
            $<TARGET_RUNTIME_DLLS:dithr> $<TARGET_FILE_DIR:dithr>
        COMMAND_EXPAND_LISTS
    )
    if (MSVC AND DTR_ENABLE_ASAN)
        get_filename_component(_msvc_compiler_dir "${CMAKE_C_COMPILER}" DIRECTORY)
        if (CMAKE_SIZEOF_VOID_P EQUAL 8 AND CMAKE_SYSTEM_PROCESSOR MATCHES "ARM|aarch64")
            set(_asan_rt_name "clang_rt.asan_dynamic-aarch64.dll")
        else()
            set(_asan_rt_name "clang_rt.asan_dynamic-x86_64.dll")
        endif()
        set(_asan_dll "${_msvc_compiler_dir}/${_asan_rt_name}")
        if (EXISTS "${_asan_dll}")
            add_custom_command(TARGET dithr POST_BUILD
                COMMAND ${CMAKE_COMMAND} -E copy_if_different
                    "${_asan_dll}" $<TARGET_FILE_DIR:dithr>
            )
        endif()
    endif()
endif()

# --- Install rules ---
include(GNUInstallDirs)

install(TARGETS dithr
    RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR}
)

# Install runtime DLLs (SDL3, SDL3_mixer, codec libs)
if (TARGET SDL3-shared)
    install(TARGETS SDL3-shared RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
endif()
if (TARGET SDL3_mixer-shared)
    install(TARGETS SDL3_mixer-shared RUNTIME DESTINATION ${CMAKE_INSTALL_BINDIR})
endif()

# Install cart templates for new-project scaffolding (sourced from the SDK)
install(FILES
    packages/sdk/templates/blank.js
    packages/sdk/templates/blank.ts
    packages/sdk/templates/platformer.js
    packages/sdk/templates/platformer.ts
    packages/sdk/types/dithr.d.ts
    DESTINATION ${CMAKE_INSTALL_DATADIR}/dithr/templates
)

# --- Examples ---
option(DTR_BUILD_EXAMPLES "Build example programs" ON)
if (DTR_BUILD_EXAMPLES)
    add_subdirectory(examples)
endif()

# --- Tests ---
option(DTR_BUILD_TESTS "Build tests" ON)
if (DTR_BUILD_TESTS)
    enable_testing()
    add_subdirectory(tests)
endif()

# --- Fuzz harnesses ---
if (DTR_BUILD_FUZZ)
    add_subdirectory(tests/fuzz)
endif()
