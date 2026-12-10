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

static void prv_check(const uint8_t *data, size_t size, const dtr_cart_zip_limits_t *given)
{
    dtr_cart_zip_limits_t limits;
    dtr_cart_zip_t       *zip;
    char                  why[160];
    size_t                total = 0;

    dtr_cart_zip_default_limits(&limits);
    if (given != NULL) {
        limits = *given;
    }
    zip = dtr_cart_zip_open_mem(data, size, given, why, sizeof(why));
    if (zip == NULL) {
        return;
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
}

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_cart_zip_limits_t tight;

    // Small limits, so that the limit checks are reached
    tight.max_file    = 1u << 16;
    tight.max_total   = 1u << 18;
    tight.max_entries = 256;
    prv_check(data, size, &tight);

    // And the console's own limits
    prv_check(data, size, NULL);
    return 0;
}
