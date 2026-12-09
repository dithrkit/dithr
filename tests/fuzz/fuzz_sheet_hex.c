/**
 * \file            fuzz_sheet_hex.c
 * \brief           Fuzz harness for the hex sprite sheet loader
 *
 * The first four bytes choose the sheet's size and tile size; the rest is
 * the hex text. A load either replaces the sheet with exactly the size asked
 * for, its pixels the decoded digits, or changes nothing.
 */

#include "graphics.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_graphics_t *gfx;
    const uint8_t  *old_pixels;
    int32_t         width;
    int32_t         height;
    int32_t         tile_w;
    int32_t         tile_h;
    const char     *hex;
    size_t          hex_len;

    if (size < 4 || size > 4 + (2u * 256u * 256u) + 8u) {
        return 0;
    }
    // Sizes from 0, which the loader must refuse, to 255
    width   = data[0];
    height  = data[1];
    tile_w  = data[2] % 33;
    tile_h  = data[3] % 33;
    hex     = (const char *)data + 4;
    hex_len = size - 4;

    gfx = dtr_gfx_create(16, 16);
    if (gfx == NULL) {
        return 0;
    }
    old_pixels = gfx->sheet.pixels;

    if (dtr_gfx_load_sheet_hex(gfx, hex, hex_len, width, height, tile_w, tile_h)) {
        if (gfx->sheet.pixels == NULL || gfx->sheet.width != width || gfx->sheet.height != height ||
            gfx->sheet.tile_w != tile_w || gfx->sheet.tile_h != tile_h ||
            hex_len < (size_t)width * (size_t)height * 2u) {
            abort();
        }
        // The last pixel is the last pair of digits
        {
            size_t last = ((size_t)width * (size_t)height) - 1u;
            char   pair[3];

            pair[0] = hex[last * 2u];
            pair[1] = hex[(last * 2u) + 1u];
            pair[2] = '\0';
            if (gfx->sheet.pixels[last] != (uint8_t)strtoul(pair, NULL, 16)) {
                abort();
            }
        }
    } else if (gfx->sheet.pixels != old_pixels) {
        abort();
    }

    dtr_gfx_destroy(gfx);
    return 0;
}
