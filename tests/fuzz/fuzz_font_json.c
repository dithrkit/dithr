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
#include "utf8.h"

#include <stddef.h>
#include <stdint.h>

static dtr_cart_font_t s_font;

/** Draw the first letters past ASCII, one of each, and measure them all */
static void prv_draw_wide(dtr_graphics_t *gfx, const dtr_wide_letters_t *wide)
{
    for (int32_t idx = 0; idx < wide->count; ++idx) {
        char text[DTR_UTF8_MAX_LEN + 1];

        dtr_utf8_write(text, wide->codes[idx]);
        (void)dtr_gfx_text_width(gfx, text);
        if (idx < 64) {
            (void)dtr_gfx_print(gfx, text, idx, idx, 7);
        }
    }
}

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
                (void)dtr_gfx_print_wrapped(gfx, "\xC3\xA9 \xD0\x96\xE3\x81\x8B", 0, 0, 9, 7);
                if (gfx->fonts[0].wide != NULL) {
                    prv_draw_wide(gfx, gfx->fonts[0].wide);
                }
            }
        }
    }
    dtr_gfx_destroy(gfx);
    dtr_gfx_font_free(&s_font);
    return 0;
}
