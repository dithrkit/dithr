# Fuzz harnesses (libFuzzer, Clang only)
#
# Build:
#   cmake --preset fuzz
#   cmake --build build/fuzz
#
# Run:
#   ./build/fuzz/tests/fuzz/fuzz_cart_import corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_cart_zip   corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_import_png corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_cart_paths corpus/ -max_len=2048
#   ./build/fuzz/tests/fuzz/fuzz_console_open corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_runtime    corpus/ -max_len=4096
#   ./build/fuzz/tests/fuzz/fuzz_map_json   corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_scene_json corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_synth_json corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_palette_hex corpus/ -max_len=4096
#   ./build/fuzz/tests/fuzz/fuzz_sheet_hex  corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_flags_hex  corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_save       corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_dev_msg    corpus/ -max_len=16384
#   ./build/fuzz/tests/fuzz/fuzz_synth      corpus/
#   ./build/fuzz/tests/fuzz/fuzz_graphics   corpus/
#   ./build/fuzz/tests/fuzz/fuzz_ui_flex    corpus/
#   ./build/fuzz/tests/fuzz/fuzz_ui_text    corpus/
#
# CI runs every target for 60 seconds on pull requests that change src/
# (the fuzz job in .github/workflows/ci.yml).

# Require Clang's libFuzzer
if (NOT CMAKE_C_COMPILER_ID MATCHES "Clang")
    message(WARNING "Fuzz targets require Clang; skipping")
    return()
endif()

# Undefined behaviour stops the run, as a bad memory access does: UBSan alone only
# prints it, and the target would still pass
set(FUZZ_FLAGS -fsanitize=fuzzer,address,undefined -fno-sanitize-recover=undefined
    -fno-omit-frame-pointer)

# The engine code under test needs coverage and sanitizers too, not only the
# harnesses: without them libFuzzer can't see which inputs reach new code.
# So does QuickJS, whose JSON parser reads cart.json, saves and maps first.
# Programs built on the engine (the players) then link the sanitizer runtimes.
foreach(_lib dithr_core_obj dithr_core dithr_core_dev quickjs)
    if (TARGET ${_lib})
        target_compile_options(${_lib} PRIVATE
            -fsanitize=fuzzer-no-link,address,undefined -fno-sanitize-recover=undefined
            -fno-omit-frame-pointer)
        get_target_property(_type ${_lib} TYPE)
        if (NOT _type STREQUAL "OBJECT_LIBRARY")
            target_link_options(${_lib} INTERFACE -fsanitize=address,undefined)
        endif()
    endif()
endforeach()

function(dtr_add_fuzz_target name source)
    cmake_parse_arguments(FUZZ "" "LINK_LIB" "" ${ARGN})
    if (NOT FUZZ_LINK_LIB)
        set(FUZZ_LINK_LIB dithr_core)
    endif()
    add_executable(${name} ${source})
    target_link_libraries(${name} PRIVATE ${FUZZ_LINK_LIB})
    target_compile_options(${name} PRIVATE ${FUZZ_FLAGS})
    target_link_options(${name} PRIVATE ${FUZZ_FLAGS})
endfunction()

dtr_add_fuzz_target(fuzz_cart_import fuzz_cart_import.c)
dtr_add_fuzz_target(fuzz_cart_zip    fuzz_cart_zip.c)
dtr_add_fuzz_target(fuzz_inflate     fuzz_inflate.c)
dtr_add_fuzz_target(fuzz_import_png  fuzz_import_png.c)
dtr_add_fuzz_target(fuzz_cart_paths  fuzz_cart_paths.c)
dtr_add_fuzz_target(fuzz_console_open fuzz_console_open.c)
dtr_add_fuzz_target(fuzz_map_json    fuzz_map_json.c)
dtr_add_fuzz_target(fuzz_scene_json  fuzz_scene_json.c)
dtr_add_fuzz_target(fuzz_synth_json  fuzz_synth_json.c)
dtr_add_fuzz_target(fuzz_font_json   fuzz_font_json.c)
dtr_add_fuzz_target(fuzz_palette_hex fuzz_palette_hex.c)
dtr_add_fuzz_target(fuzz_sheet_hex   fuzz_sheet_hex.c)
dtr_add_fuzz_target(fuzz_flags_hex   fuzz_flags_hex.c)
dtr_add_fuzz_target(fuzz_save        fuzz_save.c)
dtr_add_fuzz_target(fuzz_runtime    fuzz_runtime.c)
dtr_add_fuzz_target(fuzz_graphics   fuzz_graphics.c)
dtr_add_fuzz_target(fuzz_synth      fuzz_synth.c)
dtr_add_fuzz_target(fuzz_ui_flex    fuzz_ui_flex.c)
dtr_add_fuzz_target(fuzz_ui_text    fuzz_ui_text.c)

# The message parser is in the dev runtime only
if (DTR_DEV_BUILD)
    dtr_add_fuzz_target(fuzz_dev_msg fuzz_dev_msg.c)
elseif (TARGET dithr_core_dev)
    dtr_add_fuzz_target(fuzz_dev_msg fuzz_dev_msg.c LINK_LIB dithr_core_dev)
endif()
