/**
 * \file            fuzz_map_json.c
 * \brief           Fuzz harness for the map.json loader
 *
 * Feeds arbitrary bytes to dtr_map_json_parse and frees whatever it returns,
 * checking that malformed maps are rejected without crashes, leaks or UB.
 */

#include "console_defs.h"
#include "map_json.h"
#include "runtime.h"

#include <stddef.h>
#include <stdint.h>

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_runtime_t   *runtime;
    dtr_map_level_t *level;

    // Skip very large inputs to keep runs fast
    if (size > 65536) {
        return 0;
    }

    runtime = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    if (runtime == NULL) {
        return 0;
    }

    level = NULL;
    if (dtr_map_json_parse(runtime->ctx, (const char *)data, size, 8, 8, &level)) {
        dtr_map_level_destroy(level, runtime->ctx);
    }

    dtr_runtime_destroy(runtime);
    return 0;
}
