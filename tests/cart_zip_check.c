/**
 * \file            cart_zip_check.c
 * \brief           Tool for the SDK's reader parity test: opens each cart file named on
 *                  the command line with the engine's reader and prints "ok" or "refused"
 *
 * Not a test itself: packages/sdk/test/cart-reader-parity.test.js runs it.
 */

#include "cart_zip.h"

#include <SDL3/SDL.h>
#include <stdio.h>

int main(int argc, char *argv[])
{
    for (int idx = 1; idx < argc; ++idx) {
        dtr_cart_zip_t *zip;
        char            why[160];

        zip = dtr_cart_zip_open(argv[idx], why, sizeof(why));
        if (zip != NULL) {
            bool readable = true;

            // The engine checks an entry's CRC when it reads the entry
            for (int32_t ent = 0; ent < dtr_cart_zip_count(zip); ++ent) {
                bool        is_dir = false;
                const char *name   = dtr_cart_zip_name(zip, ent, &is_dir);
                size_t      len    = 0;
                void       *data;

                if (is_dir) {
                    continue;
                }
                data = dtr_cart_zip_load(zip, name, &len);
                if (data == NULL) {
                    readable = false;
                    break;
                }
                SDL_free(data);
            }
            printf("%s\t%s\n", argv[idx], readable ? "ok" : "refused\tan entry is damaged");
            dtr_cart_zip_close(zip);
        } else {
            printf("%s\trefused\t%s\n", argv[idx], why);
        }
    }
    return 0;
}
