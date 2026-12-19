/**
 * \file            fuzz_synth_json.c
 * \brief           Fuzz harness for the sfx.json and music.json loaders
 *
 * Feeds arbitrary bytes to both parsers, checking that malformed files are
 * rejected without crashes, leaks or UB.
 */

#include "console_defs.h"
#include "runtime.h"
#include "synth_json.h"

#include <stddef.h>
#include <stdint.h>

static dtr_synth_sfx_t     s_defs[DTR_SYNTH_MAX_SFX];
static dtr_synth_pattern_t s_patterns[DTR_SYNTH_MAX_PATTERNS];
static dtr_synth_waves_t   s_waves;
static dtr_synth_name_t    s_names[DTR_SYNTH_MAX_SFX];

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_runtime_t *runtime;

    // Skip very large inputs to keep runs fast
    if (size > 65536) {
        return 0;
    }

    runtime = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    if (runtime == NULL) {
        return 0;
    }
    (void)dtr_synth_json_parse_sfx(
        runtime->ctx, (const char *)data, size, s_defs, &s_waves, s_names);
    (void)dtr_synth_json_parse_music(runtime->ctx, (const char *)data, size, s_patterns, s_names);
    dtr_runtime_destroy(runtime);
    return 0;
}
