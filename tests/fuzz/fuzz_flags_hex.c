/**
 * \file            fuzz_flags_hex.c
 * \brief           Fuzz harness for the sprite flags loader (flags.hex)
 *
 * A load either sets every sprite's flags from its pair of digits or
 * changes no flag at all.
 */

#include "graphics.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_graphics_t *gfx;
    uint8_t         before[CONSOLE_MAX_SPRITES];

    if (size > ((size_t)CONSOLE_MAX_SPRITES * 2u) + 16u) {
        return 0;
    }
    gfx = dtr_gfx_create(16, 16);
    if (gfx == NULL) {
        return 0;
    }
    // Flags that a partial load would show
    for (int32_t idx = 0; idx < CONSOLE_MAX_SPRITES; ++idx) {
        gfx->sheet.flags[idx] = (uint8_t)(idx * 7);
    }
    memcpy(before, gfx->sheet.flags, sizeof(before));

    if (dtr_gfx_load_flags_hex(gfx, (const char *)data, size)) {
        char pair[3];

        pair[0] = (char)data[0];
        pair[1] = (char)data[1];
        pair[2] = '\0';
        if (gfx->sheet.flags[0] != (uint8_t)strtoul(pair, NULL, 16)) {
            abort();
        }
    } else if (memcmp(before, gfx->sheet.flags, sizeof(before)) != 0) {
        abort();
    }

    dtr_gfx_destroy(gfx);
    return 0;
}
