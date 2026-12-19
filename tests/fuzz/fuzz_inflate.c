/**
 * \file            fuzz_inflate.c
 * \brief           Fuzz harness for the deflate decompressor
 *
 * The first two bytes are the size of the output, the rest is the compressed
 * data. Both are in buffers of exactly their size, so that the sanitizer sees a
 * read or write past either.
 */

#include "inflate.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    size_t   out_len;
    uint8_t *out;
    uint8_t *src;

    if (size < 3) {
        return 0;
    }
    out_len = (size_t)data[0] | ((size_t)data[1] << 8);
    out     = (uint8_t *)malloc(out_len > 0 ? out_len : 1);
    src     = (uint8_t *)malloc(size - 2);
    if (out != NULL && src != NULL) {
        memcpy(src, data + 2, size - 2);
        (void)dtr_inflate(src, size - 2, out, out_len);
    }
    free(out);
    free(src);
    return 0;
}
