/**
 * \file            fuzz_flags_hex.c
 * \brief           Fuzz harness for the sprite flags loader (flags.hex)
 *
 * A load either sets every sprite's flags from its four digits, or its two
 * in a file from when there were eight flags, or changes no flag at all. A
 * short file clears the flags of the sprites past its end.
 */

#include "graphics.h"

#include <ctype.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_graphics_t *gfx;
    uint16_t        before[CONSOLE_MAX_SPRITES];

    if (size > ((size_t)CONSOLE_MAX_SPRITES * 6u) + 16u) {
        return 0;
    }
    gfx = dtr_gfx_create(16, 16);
    if (gfx == NULL) {
        return 0;
    }
    // Flags that a partial load would show
    for (int32_t idx = 0; idx < CONSOLE_MAX_SPRITES; ++idx) {
        gfx->sheet.flags[idx] = (uint16_t)(idx * 77);
    }
    memcpy(before, gfx->sheet.flags, sizeof(before));

    if (dtr_gfx_load_flags_hex(gfx, (const char *)data, size)) {
        char   digits[5] = {0};
        size_t total     = 0;
        size_t each      = 0;

        for (size_t pos = 0; pos < size; ++pos) {
            total += isxdigit(data[pos]) ? 1u : 0u;
        }
        each = (total == (size_t)DTR_FLAGS_SHORT * 2) ? 2u : 4u;
        for (size_t idx = total / each; idx < CONSOLE_MAX_SPRITES; ++idx) {
            if (gfx->sheet.flags[idx] != 0) {
                abort();
            }
        }
        // The first line is of even length: a sprite's digits may go on to the next
        for (size_t pos = 0, len = 0; pos < size && len < each; ++pos) {
            if (isxdigit(data[pos])) {
                digits[len++] = (char)data[pos];
            }
        }
        if (gfx->sheet.flags[0] != (uint16_t)strtoul(digits, NULL, 16)) {
            abort();
        }
    } else if (memcmp(before, gfx->sheet.flags, sizeof(before)) != 0) {
        abort();
    }

    dtr_gfx_destroy(gfx);
    return 0;
}
