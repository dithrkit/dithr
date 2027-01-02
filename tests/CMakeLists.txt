# Prevent SDL from redefining main() in test binaries.
# SDL3 renames main → SDL_main and injects its own entry point, which can
# hang in headless CI environments (macOS Cocoa/NSApplication, Linux/Wayland).
add_compile_definitions(SDL_MAIN_HANDLED)

# When using MSVC ASan, locate the runtime DLL so it can be copied beside
# test executables.  The DLL lives next to cl.exe.
if (MSVC AND DTR_ENABLE_ASAN)
    get_filename_component(_msvc_compiler_dir "${CMAKE_C_COMPILER}" DIRECTORY)
    if (CMAKE_SIZEOF_VOID_P EQUAL 8 AND CMAKE_SYSTEM_PROCESSOR MATCHES "ARM|aarch64")
        set(_asan_rt_name "clang_rt.asan_dynamic-aarch64.dll")
    else()
        set(_asan_rt_name "clang_rt.asan_dynamic-x86_64.dll")
    endif()
    set(_asan_dll "${_msvc_compiler_dir}/${_asan_rt_name}")
    if (NOT EXISTS "${_asan_dll}")
        message(WARNING "ASan DLL not found at ${_asan_dll}")
        set(_asan_dll "")
    endif()
endif()

# Helper: copy runtime DLLs (and ASan DLL when applicable) beside a test target.
# This is a no-op for static builds (no shared DLLs to copy).
function(dtr_copy_test_dlls target)
    if (WIN32 AND TARGET SDL3-shared)
        add_custom_command(TARGET ${target} POST_BUILD
            COMMAND ${CMAKE_COMMAND} -E copy_if_different
                $<TARGET_RUNTIME_DLLS:${target}> $<TARGET_FILE_DIR:${target}>
            COMMAND_EXPAND_LISTS
        )
        if (MSVC AND DTR_ENABLE_ASAN AND _asan_dll)
            add_custom_command(TARGET ${target} POST_BUILD
                COMMAND ${CMAKE_COMMAND} -E copy_if_different
                    "${_asan_dll}" $<TARGET_FILE_DIR:${target}>
            )
        endif()
    endif()
endfunction()

# Command that runs each test binary, e.g. "arch;-x86_64" to test the Intel
# half of a universal macOS build under Rosetta. Empty: run it directly.
set(DTR_TEST_LAUNCHER "" CACHE STRING "Command prefix for running tests")

# Helper: create a test executable, apply common options, and register with CTest.
# Usage: dtr_add_test(<name> <source> [LINK_LIB <library>])
# Defaults to linking against dithr_core if LINK_LIB is not specified.
function(dtr_add_test name source)
    cmake_parse_arguments(ARG "" "LINK_LIB" "" ${ARGN})
    if (NOT ARG_LINK_LIB)
        set(ARG_LINK_LIB dithr_core)
    endif()

    add_executable(${name} ${source})
    target_link_libraries(${name} PRIVATE ${ARG_LINK_LIB})
    if (EMSCRIPTEN)
        target_link_options(${name} PRIVATE
            -sENVIRONMENT=node
            -sEXIT_RUNTIME=1
            -sNODERAWFS=1
            -sALLOW_MEMORY_GROWTH=1
        )
    endif()
    dtr_copy_test_dlls(${name})
    if (DTR_TEST_LAUNCHER)
        add_test(NAME ${name} COMMAND ${DTR_TEST_LAUNCHER} $<TARGET_FILE:${name}>)
    else()
        add_test(NAME ${name} COMMAND ${name})
    endif()
    # A folder for each: suites run at the same time, and a cart watches its folder for changes
    file(MAKE_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/run/${name}")
    set_tests_properties(${name} PROPERTIES
        WORKING_DIRECTORY "${CMAKE_CURRENT_BINARY_DIR}/run/${name}")
endfunction()

# --- Input tests ---
dtr_add_test(test_input test_input.c)

# --- Cart tests (require QuickJS init not available under Emscripten) ---
if (NOT EMSCRIPTEN)
    dtr_add_test(test_cart test_cart.c)
endif()

# --- Graphics tests ---
dtr_add_test(test_graphics test_graphics.c LINK_LIB dithr_core_test)
dtr_add_test(test_graphics_extreme test_graphics_extreme.c LINK_LIB dithr_core_test)
dtr_add_test(test_graphics_ext test_graphics_ext.c LINK_LIB dithr_core_test)

# --- Event tests (require QuickJS init not available under Emscripten) ---
if (NOT EMSCRIPTEN)
    dtr_add_test(test_event test_event.c)
endif()

# --- Mouse / Gamepad tests ---
dtr_add_test(test_mouse_gamepad test_mouse_gamepad.c)

# --- Touch tests ---
dtr_add_test(test_touch test_touch.c)

# --- Runtime tests (require QuickJS + host file I/O) ---
if (NOT EMSCRIPTEN)
    dtr_add_test(test_runtime test_runtime.c)
endif()

# --- The web player's stack limits, with the stack the player has ---
if (EMSCRIPTEN)
    dtr_add_test(test_web_stack test_web_stack.c)
    target_link_options(test_web_stack PRIVATE -sSTACK_SIZE=1048576)
endif()

# --- Module normalize tests ---
dtr_add_test(test_module_normalize test_module_normalize.c)

# --- Audio tests ---
dtr_add_test(test_audio test_audio.c)

# --- map.json loader tests ---
dtr_add_test(test_map_json test_map_json.c)
target_compile_definitions(test_map_json PRIVATE DTR_SOURCE_DIR="${PROJECT_SOURCE_DIR}")
dtr_add_test(test_synth_json test_synth_json.c)
target_compile_definitions(test_synth_json PRIVATE DTR_SOURCE_DIR="${PROJECT_SOURCE_DIR}")
dtr_add_test(test_font_json test_font_json.c)

# --- 3D scene tests ---
dtr_add_test(test_scene_json test_scene_json.c)
dtr_add_test(test_scene test_scene.c)
dtr_add_test(test_scene_play test_scene_play.c)
dtr_add_test(test_scene_edit test_scene_edit.c)

# --- Cart import tests (require host file I/O) ---
if (NOT EMSCRIPTEN)
    dtr_add_test(test_cart_import test_cart_import.c)
    dtr_add_test(test_cart_fs test_cart_fs.c)
    dtr_add_test(test_inflate test_inflate.c)
    dtr_add_test(test_cart_zip test_cart_zip.c)
    # Run by packages/sdk/test/cart-reader-parity.test.js, with no arguments here
    dtr_add_test(cart_zip_check cart_zip_check.c)
    target_compile_definitions(test_cart_zip PRIVATE DTR_SOURCE_DIR="${PROJECT_SOURCE_DIR}")
endif()

# --- Collision tests ---
dtr_add_test(test_col test_col.c)

# --- Camera / text metric tests ---
dtr_add_test(test_cam test_cam.c LINK_LIB dithr_core_test)

# --- UI layout tests ---
dtr_add_test(test_ui test_ui.c LINK_LIB dithr_core_test)
dtr_add_test(test_ui_flex test_ui_flex.c LINK_LIB dithr_core_test)
dtr_add_test(test_ui_pointer test_ui_pointer.c LINK_LIB dithr_core_test)
dtr_add_test(test_ui_text test_ui_text.c LINK_LIB dithr_core_test)
dtr_add_test(test_utf8 test_utf8.c LINK_LIB dithr_core_test)

# --- Map tests ---
dtr_add_test(test_map test_map.c)

# --- Synth tests ---
dtr_add_test(test_synth test_synth.c)

# --- Tween tests ---
dtr_add_test(test_tween test_tween.c LINK_LIB dithr_core_test)
dtr_add_test(test_usage test_usage.c LINK_LIB dithr_core_test)

# --- Particle system tests ---
dtr_add_test(test_particles test_particles.c LINK_LIB dithr_core_test)

# --- API bridge tests (require QuickJS, no graphics/audio) ---
if (NOT EMSCRIPTEN)
    dtr_add_test(test_api_bridge test_api_bridge.c)
endif()

# --- API bridge tests that need a graphics context ---
if (NOT EMSCRIPTEN)
    dtr_add_test(test_api_bridge_gfx test_api_bridge_gfx.c)
    dtr_add_test(test_api_bridge_map test_api_bridge_map.c)
endif()

# --- Console lifecycle tests (require SDL display subsystem) ---
if (NOT EMSCRIPTEN)
    dtr_add_test(test_console test_console.c)
    target_compile_definitions(test_console PRIVATE DTR_SOURCE_DIR="${PROJECT_SOURCE_DIR}")
    dtr_add_test(test_limits test_limits.c)
    # The fixed projects of each cart format still load as they did
    dtr_add_test(test_cart_formats test_cart_formats.c)
    target_compile_definitions(test_cart_formats PRIVATE DTR_CARTS_DIR="${PROJECT_SOURCE_DIR}/tests/carts")
    dtr_add_test(test_host test_host.c)
    dtr_add_test(test_boot test_boot.c)
    dtr_add_test(test_dev_msg test_dev_msg.c)
    dtr_add_test(test_dev_watch test_dev_watch.c)
endif()

# --- Editor JS tests (require QuickJS + host file paths) ---
if (NOT EMSCRIPTEN)
    dtr_add_test(test_editor_js test_editor_js.c)
    target_compile_definitions(test_editor_js PRIVATE
        JS_TEST_DIR="${CMAKE_CURRENT_SOURCE_DIR}/js"
    )
endif()

# CI sets this: the editor suites it names must build, not be left out
option(DTR_REQUIRE_EDITOR_UI_TESTS "Fail the configure step when test_editor_ui cannot be built" OFF)

# --- Editor JS tests that run the editor's own source ---
# Each module listed is bundled by esbuild into a script that defines a global
# (name = file name in CamelCase), loaded before the test file that uses it.
# Without esbuild those tests are skipped.
if (NOT EMSCRIPTEN)
    find_program(DTR_ESBUILD_JS esbuild
        PATHS "${PROJECT_SOURCE_DIR}/packages/editor/node_modules/.bin"
        NO_DEFAULT_PATH
    )
    if (DTR_ESBUILD_JS)
        set(_js_real_dir "${CMAKE_CURRENT_BINARY_DIR}/js_real")
        set(_js_real_outputs "")
        # A module in a folder (uikit/index) is bundled under the folder's name,
        # and built again when any file of the folder changes. The kit's folder
        # is the SDK's (packages/sdk/uikit), which games import too
        foreach (_pair "search_text=SearchText" "mark_text=MarkText" "sprite_frames=SpriteFrames" "sfx_notes=SfxNotes"
                "waves=Waves" "json_text=JsonText" "fonts=Fonts" "complete=Complete" "code_text=CodeText"
                "call_args=CallArgs" "api_page=ApiPage" "outline_text=OutlineText" "object_props=ObjectProps"
                "asset_rules=AssetRules" "name_rules=NameRules" "music_song=MusicSong" "color_math=ColorMath"
                "goto_find=GotoFind" "perf_data=PerfData" "uses_rules=UsesRules" "contrast=Contrast"
                "theme_files=ThemeFiles" "cart_format=CartFormat" "limit_rules=LimitRules"
                       "uikit/index=Uikit")
            string(REPLACE "=" ";" _parts "${_pair}")
            list(GET _parts 0 _src)
            list(GET _parts 1 _global)
            set(_src_dir "${PROJECT_SOURCE_DIR}/packages/editor/src")
            if (_src STREQUAL "uikit/index")
                set(_src_dir "${PROJECT_SOURCE_DIR}/packages/sdk")
            endif()
            get_filename_component(_mod "${_src}" DIRECTORY)
            if (_mod)
                file(GLOB _mod_sources CONFIGURE_DEPENDS "${_src_dir}/${_mod}/*.ts")
            else()
                set(_mod "${_src}")
                set(_mod_sources "${_src_dir}/${_src}.ts")
            endif()
            if (_mod STREQUAL "complete" OR _mod STREQUAL "call_args")
                list(APPEND _mod_sources "${PROJECT_SOURCE_DIR}/packages/editor/src/complete.ts"
                                         "${PROJECT_SOURCE_DIR}/packages/editor/src/api_list.ts"
                                         "${PROJECT_SOURCE_DIR}/packages/editor/src/code_text.ts")
            endif()
            if (_mod STREQUAL "outline_text")
                list(APPEND _mod_sources "${PROJECT_SOURCE_DIR}/packages/editor/src/code_text.ts")
            endif()
            if (_mod STREQUAL "theme_files")
                file(GLOB _kit_sources CONFIGURE_DEPENDS "${PROJECT_SOURCE_DIR}/packages/sdk/uikit/*.ts")
                list(APPEND _mod_sources "${PROJECT_SOURCE_DIR}/packages/editor/src/contrast.ts"
                                         "${PROJECT_SOURCE_DIR}/packages/editor/src/themes.ts"
                                         ${_kit_sources})
            endif()
            if (_mod STREQUAL "cart_format")
                list(APPEND _mod_sources "${PROJECT_SOURCE_DIR}/packages/editor/src/json_edit.ts"
                                         "${PROJECT_SOURCE_DIR}/packages/editor/src/cart_keys.ts")
            endif()
            if (_mod STREQUAL "api_page")
                list(APPEND _mod_sources "${PROJECT_SOURCE_DIR}/packages/editor/src/api_text.ts")
            endif()
            add_custom_command(
                OUTPUT "${_js_real_dir}/${_mod}.js"
                COMMAND "${DTR_ESBUILD_JS}" "${_src_dir}/${_src}.ts"
                        --bundle --format=iife "--global-name=${_global}" --target=es2020
                        --log-level=warning "--outfile=${_js_real_dir}/${_mod}.js"
                DEPENDS ${_mod_sources}
                COMMENT "Bundling ${_mod} for test_editor_js"
                VERBATIM
            )
            list(APPEND _js_real_outputs "${_js_real_dir}/${_mod}.js")
        endforeach()
        add_custom_target(editor_js_real DEPENDS ${_js_real_outputs})
        add_dependencies(test_editor_js editor_js_real)
        target_compile_definitions(test_editor_js PRIVATE JS_REAL_DIR="${_js_real_dir}")
    elseif (DTR_REQUIRE_EDITOR_UI_TESTS)
        message(FATAL_ERROR "test_editor_js cannot bundle the editor's source: run `npm ci` in packages/editor")
    else()
        message(STATUS "test_editor_js: tests of the editor's own source skipped (no esbuild)")
    endif()
endif()

# --- Editor UI tests: the editor driven by scripted keys and mouse ---
# They load the editor bundled by esbuild, which `npm ci` in packages/editor
# installs. Under ASan the editor also needs a larger JS stack than the default,
# because the sanitizer inflates every stack frame. The editor runs on a project
# (--editor), which only the dev runtime has, so a build without DTR_DEV_BUILD
# links the dev core library. When any of these is missing the
# suite is left out, unless DTR_REQUIRE_EDITOR_UI_TESTS makes that an error
# (CI sets it).
set(DTR_EDITOR_UI_TESTS OFF)
if (NOT EMSCRIPTEN)
    find_program(DTR_ESBUILD esbuild
        PATHS "${PROJECT_SOURCE_DIR}/packages/editor/node_modules/.bin"
        NO_DEFAULT_PATH
    )
    set(_editor_ui_missing "")
    if (DTR_DEV_BUILD)
        set(_editor_ui_lib dithr_core)
    elseif (TARGET dithr_core_dev)
        set(_editor_ui_lib dithr_core_dev)
    else()
        set(_editor_ui_lib "")
    endif()
    if (NOT DTR_ESBUILD)
        set(_editor_ui_missing "it needs esbuild: run `npm ci` in packages/editor")
    elseif (DTR_ENABLE_ASAN AND DTR_JS_STACK_KB LESS 2048)
        set(_editor_ui_missing "under ASan it needs a larger JS stack: add -DDTR_JS_STACK_KB=4096")
    elseif (NOT _editor_ui_lib)
        set(_editor_ui_missing "it needs the dev runtime: DTR_DEV_BUILD or DTR_BUILD_DEV_RUNTIME")
    endif()

    if (NOT _editor_ui_missing)
        set(DTR_EDITOR_UI_TESTS ON)
        set(_editor_ui_dir "${CMAKE_CURRENT_BINARY_DIR}/editor_ui")
        file(GLOB_RECURSE _editor_ui_sources CONFIGURE_DEPENDS
            "${PROJECT_SOURCE_DIR}/packages/editor/src/*.ts"
            "${PROJECT_SOURCE_DIR}/packages/sdk/uikit/*.ts"
            "${CMAKE_CURRENT_SOURCE_DIR}/editor_ui/*.ts"
        )
        add_custom_command(
            OUTPUT "${_editor_ui_dir}/main.js"
            COMMAND "${DTR_ESBUILD}" "${CMAKE_CURRENT_SOURCE_DIR}/editor_ui/entry.ts"
                    --bundle --format=esm --target=es2020 --log-level=warning
                    "--outfile=${_editor_ui_dir}/main.js"
            DEPENDS "${CMAKE_CURRENT_SOURCE_DIR}/editor_ui/entry.ts" ${_editor_ui_sources}
            COMMENT "Bundling the editor for test_editor_ui"
            VERBATIM
        )
        add_custom_target(editor_ui_bundle DEPENDS "${_editor_ui_dir}/main.js")
        # In parts, as it is by far the longest suite: each has a time limit and
        # a project folder of its own, so `ctest -j` can run them side by side.
        # A part takes about ten times as long under ASan on a CI runner as in
        # a debug build here: make them more before the longest comes near its
        # time limit there (with four, and later with eight, one ran out of 600 s)
        set(_editor_ui_parts 12)
        set(_editor_ui_targets "")
        add_custom_target(test_editor_ui)
        foreach (_part RANGE 1 ${_editor_ui_parts})
            set(_name test_editor_ui_${_part})
            set(_part_dir "${_editor_ui_dir}/part_${_part}")
            file(MAKE_DIRECTORY "${_part_dir}")
            dtr_add_test(${_name} test_editor_ui.c LINK_LIB ${_editor_ui_lib})
            add_dependencies(${_name} editor_ui_bundle)
            add_dependencies(test_editor_ui ${_name})
            list(APPEND _editor_ui_targets ${_name})
            target_compile_definitions(${_name} PRIVATE
                DTR_TEST_PARTS=${_editor_ui_parts}
                DTR_TEST_PART=${_part}
                EDITOR_UI_BUNDLE="${_editor_ui_dir}/main.js"
                EDITOR_UI_EDITOR_DIR="${_part_dir}/editor"
                EDITOR_UI_INPUT="${_part_dir}/input.txt"
                EDITOR_UI_REQUESTS="${_part_dir}/requests.txt"
                EDITOR_UI_CART_DIR="${_part_dir}/cart"
                EDITOR_UI_EXAMPLE_DIR="${PROJECT_SOURCE_DIR}/examples/lamplighter"
                DTR_CARTS_DIR="${PROJECT_SOURCE_DIR}/tests/carts"
                EDITOR_UI_SETTINGS_DIR="${_part_dir}/settings"
            )
        endforeach()
    elseif (DTR_REQUIRE_EDITOR_UI_TESTS)
        message(FATAL_ERROR "test_editor_ui cannot be built: ${_editor_ui_missing}")
    else()
        message(STATUS "test_editor_ui left out: ${_editor_ui_missing}")
    endif()
endif()

# --- CTest properties ---
set(DTR_TEST_TARGETS
    test_input test_graphics test_graphics_ext test_graphics_extreme
    test_mouse_gamepad test_touch test_module_normalize test_audio test_map_json test_synth_json
    test_font_json test_scene_json test_scene test_scene_play test_scene_edit
    test_col test_cam test_ui test_map test_synth test_tween test_particles
)
if (NOT EMSCRIPTEN)
    list(APPEND DTR_TEST_TARGETS
        test_cart test_event test_runtime test_cart_import test_cart_fs test_inflate test_cart_zip test_console test_limits test_cart_formats test_host
        test_boot
        test_dev_msg
        test_dev_watch
        test_api_bridge test_api_bridge_gfx test_api_bridge_map test_editor_js
    )
endif()
set(_test_env "SDL_AUDIO_DRIVER=dummy;SDL_VIDEO_DRIVER=dummy;SDL_AUDIODRIVER=dummy;SDL_VIDEODRIVER=dummy")
set_tests_properties(${DTR_TEST_TARGETS}
    PROPERTIES
        TIMEOUT 120
        # DITHR_SAVE_DIR: saves the suites' carts write stay in the build folder
        ENVIRONMENT "${_test_env};DITHR_SAVE_DIR=${CMAKE_CURRENT_BINARY_DIR}/dithr_test_saves"
)
# Thousands of walks through a scene: under ASan on a CI runner it takes two minutes
set_tests_properties(test_scene_play PROPERTIES TIMEOUT 300)
if (DTR_EDITOR_UI_TESTS)
    # The whole editor, a frame at a time: under ASan on a CI runner a part
    # takes ten minutes, and more as the editor grows
    foreach (_name IN LISTS _editor_ui_targets)
        set_tests_properties(${_name} PROPERTIES
            TIMEOUT 1200
            ENVIRONMENT "${_test_env};DITHR_SAVE_DIR=${CMAKE_CURRENT_BINARY_DIR}/editor_ui/${_name}_saves"
        )
    endforeach()
endif()

# --- Optional micro-benchmarks (LABELS perf, opt-in) ---
option(DTR_BUILD_PERF "Build the tests/perf/ benchmark suite" OFF)
if (DTR_BUILD_PERF AND NOT EMSCRIPTEN)
    add_subdirectory(perf)
endif()

# --- A cart that stops on an error fails a --frames run, instead of hanging ---
if (NOT EMSCRIPTEN)
    add_test(NAME dithr_frames_error_cart
        COMMAND dithr --headless --frames 5 ${PROJECT_SOURCE_DIR}/tests/fixtures/error-cart/cart.json)
    set_tests_properties(dithr_frames_error_cart PROPERTIES
        WILL_FAIL TRUE
        TIMEOUT 30
        ENVIRONMENT "SDL_AUDIODRIVER=dummy;SDL_VIDEODRIVER=dummy;DITHR_SAVE_DIR=${CMAKE_CURRENT_BINARY_DIR}/dithr_test_saves")
endif()

# --- The player's command line ---
if (NOT EMSCRIPTEN)
    set(_ok_cart "${PROJECT_SOURCE_DIR}/tests/fixtures/ok-cart/cart.json")
    add_test(NAME dithr_help COMMAND dithr --help)
    add_test(NAME dithr_version COMMAND dithr --version)
    add_test(NAME dithr_options
        COMMAND dithr --headless --frames 5 --mute --fullscreen --window 640x360 "${_ok_cart}")
    # Each of these is warned of and left out, and the cart runs
    add_test(NAME dithr_bad_options
        COMMAND dithr --headless --frames 0 --frames 5 --window 640 --window 0x360 --nonsense "${_ok_cart}")
    set_tests_properties(dithr_help dithr_version dithr_options dithr_bad_options PROPERTIES
        TIMEOUT 30
        ENVIRONMENT "SDL_AUDIODRIVER=dummy;SDL_VIDEODRIVER=dummy;DITHR_SAVE_DIR=${CMAKE_CURRENT_BINARY_DIR}/dithr_test_saves")
    set_tests_properties(dithr_help PROPERTIES PASS_REGULAR_EXPRESSION "Usage: dithr")
    set_tests_properties(dithr_version PROPERTIES PASS_REGULAR_EXPRESSION "dithr [0-9]+[.][0-9]+[.][0-9]+")
endif()
