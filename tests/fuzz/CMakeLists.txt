# Fuzz harnesses (libFuzzer, Clang only)
#
# Build:
#   cmake --preset fuzz
#   cmake --build build/fuzz
#
# Run:
#   ./build/fuzz/tests/fuzz/fuzz_cart_import corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_runtime    corpus/ -max_len=4096
#   ./build/fuzz/tests/fuzz/fuzz_map_json   corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_synth_json corpus/ -max_len=65536
#   ./build/fuzz/tests/fuzz/fuzz_palette_hex corpus/ -max_len=4096
#   ./build/fuzz/tests/fuzz/fuzz_dev_msg    corpus/ -max_len=16384

# Require Clang's libFuzzer
if (NOT CMAKE_C_COMPILER_ID MATCHES "Clang")
    message(WARNING "Fuzz targets require Clang; skipping")
    return()
endif()

set(FUZZ_FLAGS -fsanitize=fuzzer,address,undefined -fno-omit-frame-pointer)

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
dtr_add_fuzz_target(fuzz_map_json    fuzz_map_json.c)
dtr_add_fuzz_target(fuzz_synth_json  fuzz_synth_json.c)
dtr_add_fuzz_target(fuzz_palette_hex fuzz_palette_hex.c)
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
