/**
 * \file            fuzz_cart_zip.c
 * \brief           Fuzz harness for the cart file (zip) reader
 *
 * Opens arbitrary bytes as a cart file with small limits, and for an archive
 * it accepts, reads every entry and lists every folder. Each entry read must
 * stay within the input and within the limits.
 */

#include "cart_zip.h"

#include <SDL3/SDL.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_cart_zip_limits_t limits;
    dtr_cart_zip_t       *zip;
    char                  why[160];
    size_t                total = 0;

    limits.max_file    = 1u << 16;
    limits.max_total   = 1u << 18;
    limits.max_entries = 256;
    zip                = dtr_cart_zip_open_mem(data, size, &limits, why, sizeof(why));
    if (zip == NULL) {
        return 0;
    }
    if (dtr_cart_zip_count(zip) > (int32_t)limits.max_entries) {
        abort();
    }
    for (int32_t idx = 0; idx < dtr_cart_zip_count(zip); ++idx) {
        bool        is_dir = false;
        const char *name   = dtr_cart_zip_name(zip, idx, &is_dir);
        size_t      len    = 0;
        void       *entry;
        char      **items;
        int32_t     count = 0;

        if (name == NULL || !dtr_cart_zip_name_ok(name, SDL_strlen(name))) {
            abort();
        }
        entry = dtr_cart_zip_load(zip, name, &len);
        if (entry != NULL) {
            if (is_dir || len > limits.max_file || len > size) {
                abort();
            }
            total += len;
            SDL_free(entry);
        }
        items = dtr_cart_zip_list(zip, name, is_dir, &count);
        if (items == NULL || items[count] != NULL) {
            abort();
        }
        SDL_free((void *)items);
    }
    if (total > limits.max_total) {
        abort();
    }
    dtr_cart_zip_close(zip);
    return 0;
}
