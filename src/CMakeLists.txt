# --- Engine static library (everything except main.c) ---
# Shared source list and compile definitions for engine libraries.
set(DITHR_CORE_SOURCES
    console.c
    host.c
    boot.c
    panel.c
    dev_msg.c
    dev_watch.c
    runtime.c
    graphics.c
    graphics_state.c
    graphics_font.c
    graphics_light.c
    graphics_sprite_meta.c
    graphics_sheet.c
    audio.c
    input.c
    mouse.c
    gamepad.c
    event.c
    cart.c
    cart_fs.c
    cart_import.c
    cart_zip.c
    inflate.c
    font_json.c
    map_json.c
    scene.c
    scene_light.c
    scene_draw.c
    scene_play.c
    scene_walk.c
    scene_edit.c
    scene_json.c
    json_read.c
    synth_json.c
    api/api_register.c
    api/gfx_api.c
    api/map_api.c
    api/scene_api.c
    api/sfx_api.c
    api/mus_api.c
    api/key_api.c
    api/mouse_api.c
    api/pad_api.c
    api/input_api.c
    api/evt_api.c
    api/math_api.c
    api/cart_api.c
    api/sys_api.c
    api/col_api.c
    api/cam_api.c
    api/ui_api.c
    api/tween_api.c
    api/dev_api.c
    api/dev_scene_api.c
    api/synth_api.c
    synth.c
    touch.c
    ui.c
    ui_flex.c
    ui_pointer.c
    ui_text.c
    tween.c
    usage.c
    particles.c
    api/touch_api.c
    api/particles_api.c
)

# Prefix sources with current dir for out-of-tree references
list(TRANSFORM DITHR_CORE_SOURCES PREPEND "${CMAKE_CURRENT_SOURCE_DIR}/")

# --- Shared OBJECT library (compiled once, used by both targets) ---
add_library(dithr_core_obj OBJECT ${DITHR_CORE_SOURCES})
target_include_directories(dithr_core_obj PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
target_compile_options(dithr_core_obj PRIVATE ${DTR_WARN_FLAGS})
if (DTR_ENABLE_SIMD AND DTR_SIMD_FLAGS)
    target_compile_options(dithr_core_obj PRIVATE ${DTR_SIMD_FLAGS})
endif()
target_link_libraries(dithr_core_obj PUBLIC
    SDL3::SDL3
    quickjs
)
target_compile_definitions(dithr_core_obj PUBLIC ${DITHR_COMPILE_DEFS})

if (EMSCRIPTEN AND CMAKE_BUILD_TYPE STREQUAL "Release")
    # The software renderer is the one place in the web build where speed is
    # worth its size: at -O3 sprites, batches and tilemaps draw 20 to 40%
    # faster in V8 than at -Oz, for about 18 KB of code (1.4% of the player). A source file's
    # options come after the build type's, so this is the level that counts.
    set_source_files_properties(graphics.c scene_draw.c scene_light.c scene_play.c
        scene_walk.c PROPERTIES
        COMPILE_OPTIONS "-O3")
endif()

# --- Public library (used by the executable and examples) ---
add_library(dithr_core STATIC $<TARGET_OBJECTS:dithr_core_obj>)
target_include_directories(dithr_core PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
target_link_libraries(dithr_core PUBLIC
    SDL3::SDL3
    quickjs
)
if (NOT MSVC)
    target_link_libraries(dithr_core PUBLIC m)
endif()
target_compile_definitions(dithr_core PUBLIC ${DITHR_COMPILE_DEFS})

# --- Test-only engine library (same objects, SDL not in link interface) ---
# SDL is linked PRIVATE so it is available during compilation but not
# propagated to consumers.  The linker only pulls object files whose symbols
# are actually referenced, so test binaries that only exercise SDL-free code
# paths (e.g. graphics) won't load SDL shared libraries at runtime.
add_library(dithr_core_test STATIC EXCLUDE_FROM_ALL $<TARGET_OBJECTS:dithr_core_obj>)
target_include_directories(dithr_core_test PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
target_link_libraries(dithr_core_test PRIVATE
    SDL3::SDL3
    quickjs
)
if (NOT MSVC)
    target_link_libraries(dithr_core_test PUBLIC m)
endif()
target_compile_definitions(dithr_core_test PUBLIC ${DITHR_COMPILE_DEFS})

# panel.c asks macOS for the panel's size
if (APPLE)
    foreach (lib dithr_core dithr_core_test)
        target_link_libraries(${lib} PUBLIC "-framework CoreGraphics" "-framework CoreFoundation")
    endforeach()
endif()

# Dev build flag
option(DTR_DEV_BUILD "Enable development features (hot reload, debug overlays)" OFF)
if (DTR_DEV_BUILD)
    target_compile_definitions(dithr_core_obj PUBLIC DEV_BUILD=1)
    target_compile_definitions(dithr_core PUBLIC DEV_BUILD=1)
    target_compile_definitions(dithr_core_test PUBLIC DEV_BUILD=1)
endif()

# --- Dev runtime library: the same engine with DEV_BUILD=1, for dithr-dev ---
# A build with DTR_DEV_BUILD=ON already gives dithr the development features,
# and the web build only ever runs the player.
if (DTR_BUILD_DEV_RUNTIME AND NOT DTR_DEV_BUILD AND NOT EMSCRIPTEN)
    add_library(dithr_core_dev STATIC ${DITHR_CORE_SOURCES})
    target_include_directories(dithr_core_dev PUBLIC ${CMAKE_CURRENT_SOURCE_DIR})
    target_compile_options(dithr_core_dev PRIVATE ${DTR_WARN_FLAGS})
    if (DTR_ENABLE_SIMD AND DTR_SIMD_FLAGS)
        target_compile_options(dithr_core_dev PRIVATE ${DTR_SIMD_FLAGS})
    endif()
    target_link_libraries(dithr_core_dev PUBLIC
        SDL3::SDL3
        quickjs
    )
    if (NOT MSVC)
        target_link_libraries(dithr_core_dev PUBLIC m)
    endif()
    target_compile_definitions(dithr_core_dev PUBLIC ${DITHR_COMPILE_DEFS} DEV_BUILD=1)
    if (APPLE)
        target_link_libraries(dithr_core_dev PUBLIC
            "-framework CoreGraphics" "-framework CoreFoundation")
    endif()
endif()
