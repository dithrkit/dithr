/**
 * \file            fuzz_dev_msg.c
 * \brief           Fuzz harness for the console panel message parser
 *
 * Feeds arbitrary bytes, one line at a time, to dtr_dev_msg_parse, the parser
 * of the lines dithrkit dev sends the dev runtime, checking that malformed
 * lines are rejected without crashes, leaks or UB.
 */

#include "console_defs.h"
#include "dev_msg.h"
#include "runtime.h"

#include <stddef.h>
#include <stdint.h>

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_runtime_t *runtime;
    dtr_dev_msg_t  msg;
    size_t         start;

    // Skip very large inputs to keep runs fast
    if (size > 65536) {
        return 0;
    }

    runtime = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    if (runtime == NULL) {
        return 0;
    }

    // Split into lines as the host does
    start = 0;
    for (size_t idx = 0; idx <= size; ++idx) {
        if (idx == size || data[idx] == '\n') {
            if (dtr_dev_msg_parse(runtime->ctx, (const char *)data + start, idx - start, &msg)) {
                // A parsed message is always terminated and in range
                if (msg.text[sizeof(msg.text) - 1] != '\0' ||
                    msg.file[sizeof(msg.file) - 1] != '\0' || msg.line < 0 || msg.col < 0) {
                    __builtin_trap();
                }
            }
            start = idx + 1;
        }
    }

    dtr_runtime_destroy(runtime);
    return 0;
}
