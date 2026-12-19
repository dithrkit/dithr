/**
 * \file            fuzz_font_json.c
 * \brief           Fuzz harness for the files of a cart's fonts
 *
 * Feeds arbitrary bytes to the parser, then draws with the fonts it takes.
 */

#include "console_defs.h"
#include "font_json.h"
#include "graphics.h"
#include "runtime.h"

#include <stddef.h>
#include <stdint.h>

static dtr_cart_font_t s_font;

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_runtime_t  *runtime;
    dtr_graphics_t *gfx;
    bool            valid;

    // Skip very large inputs to keep runs fast
    if (size > 65536) {
        return 0;
    }

    runtime = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    if (runtime == NULL) {
        return 0;
    }
    valid = dtr_font_json_parse(runtime->ctx, (const char *)data, size, "fuzz", &s_font);
    dtr_runtime_destroy(runtime);
    gfx = valid ? dtr_gfx_create(64, 48) : NULL;
    if (gfx != NULL && dtr_gfx_set_fonts(gfx, &s_font, 1)) {
        for (uint8_t style = 0; style < 4; ++style) {
            if (dtr_gfx_cart_font(gfx, gfx->fonts, style)) {
                (void)dtr_gfx_print(gfx, "AZ az 09\n~!\x7F\xFF", 0, 0, 7);
                (void)dtr_gfx_print(gfx, "AZ az 09\n~!\x7F\xFF", -3, 40, 7);
                (void)dtr_gfx_print_scaled(gfx, "AZ az", -5, -9, 7, 3);
            }
        }
    }
    dtr_gfx_destroy(gfx);
    return 0;
}
