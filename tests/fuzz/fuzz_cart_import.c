/**
 * \file            fuzz_cart_import.c
 * \brief           Fuzz harness for the cart import / JSON parsing path
 *
 * Feed arbitrary bytes as a cart.json file, a Tiled map and an LDtk
 * project, and verify the importers handle malformed input gracefully
 * (no crashes, no UB).
 */

#include "cart.h"
#include "cart_import.h"
#include "console_defs.h"
#include "runtime.h"

#include <SDL3/SDL.h>
#include <stddef.h>
#include <stdint.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>
#include <unistd.h>

/** Import one map with \p import_fn, then free it through the cart. */
static void prv_fuzz_map(bool (*import_fn)(const char *, dtr_map_level_t **, JSContext *),
                         const char    *path,
                         dtr_cart_t    *cart,
                         dtr_runtime_t *runtime)
{
    dtr_map_level_t *level;

    level = NULL;
    import_fn(path, &level, runtime->ctx);
    if (level != NULL) {
        cart->ctx       = runtime->ctx;
        cart->maps[0]   = level;
        cart->map_count = 1;
        dtr_cart_free_map(cart, 0);
        cart->map_count = 0;
    }
}

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    char           tmp_path[256];
    FILE          *fp;
    dtr_cart_t    *cart;
    dtr_runtime_t *runtime;

    // Skip very large inputs to keep runs fast
    if (size > 65536) {
        return 0;
    }

    // Write fuzz data to a temp file (cart loader reads from disk)
    SDL_snprintf(tmp_path, sizeof(tmp_path), "/tmp/fuzz_cart_%d.json", getpid());
    fp = fopen(tmp_path, "wb");
    if (fp == NULL) {
        return 0;
    }
    fwrite(data, 1, size, fp);
    fclose(fp);

    // Attempt to load — should either succeed or fail gracefully
    runtime = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    cart    = dtr_cart_create();
    if (runtime != NULL && cart != NULL) {
        dtr_cart_load(cart, runtime->ctx, tmp_path);
        prv_fuzz_map(dtr_import_tiled, tmp_path, cart, runtime);
        prv_fuzz_map(dtr_import_ldtk, tmp_path, cart, runtime);
    }

    dtr_cart_destroy(cart);
    dtr_runtime_destroy(runtime);
    remove(tmp_path);
    return 0;
}
