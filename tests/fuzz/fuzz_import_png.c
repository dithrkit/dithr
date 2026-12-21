/**
 * \file            fuzz_import_png.c
 * \brief           Fuzz harness for sprite sheet image decoding
 *
 * Feeds arbitrary bytes to dtr_import_png_mem, which must refuse anything
 * that is not a PNG within the size cap, and return pixels of the reported
 * size otherwise.
 */

#include "cart_import.h"
#include "console_defs.h"
#include "graphics.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    uint8_t *pixels;
    int32_t  wid = 0;
    int32_t  hgt = 0;

    if (size > 65536) {
        return 0;
    }
    pixels = dtr_import_png_mem(data, size, &wid, &hgt);
    if (pixels != NULL) {
        if (wid <= 0 || hgt <= 0 || wid > DTR_SHEET_MAX_DIM || hgt > DTR_SHEET_MAX_DIM) {
            abort();
        }
        DTR_FREE(pixels);
    } else if (wid != 0 || hgt != 0) {
        abort();
    }
    return 0;
}
