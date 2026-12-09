/**
 * \file            fuzz_palette_hex.c
 * \brief           Fuzz harness for the palette.hex parser
 *
 * Feeds arbitrary bytes to dtr_gfx_load_palette_hex and checks that a load
 * either fills 1 to CONSOLE_PALETTE_SIZE opaque colours or changes nothing.
 */

#include "graphics.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_graphics_t *gfx;
    uint32_t        before[CONSOLE_PALETTE_SIZE];
    int32_t         count_before;

    gfx = dtr_gfx_create(16, 16);
    if (gfx == NULL) {
        return 0;
    }
    memcpy(before, gfx->colors, sizeof(before));
    count_before = gfx->palette_count;

    if (dtr_gfx_load_palette_hex(gfx, (const char *)data, size)) {
        if (gfx->palette_count < 1 || gfx->palette_count > CONSOLE_PALETTE_SIZE) {
            abort();
        }
        for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
            if ((gfx->colors[idx] & 0xFFu) != 0xFFu) {
                abort();
            }
        }
    } else if (memcmp(before, gfx->colors, sizeof(before)) != 0 ||
               gfx->palette_count != count_before) {
        abort();
    }

    dtr_gfx_destroy(gfx);
    return 0;
}
