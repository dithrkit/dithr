/**
 * \file            fuzz_save.c
 * \brief           Fuzz harness for the save loader (save.json)
 *
 * A save file is written by the engine but read back from disk, where
 * anything can change it. Reading it must keep the cart's slots and keys
 * within their limits and every key and value terminated.
 */

#include "cart.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_cart_t *cart;
    char       *json;

    if (size > 65536) {
        return 0;
    }
    json = malloc(size + 1);
    cart = dtr_cart_create();
    if (json == NULL || cart == NULL) {
        free(json);
        dtr_cart_destroy(cart);
        return 0;
    }
    if (size > 0) {
        memcpy(json, data, size);
    }
    json[size] = '\0';

    (void)dtr_cart_persist_parse(cart, json, size);
    if (cart->kv_count < 0 || cart->kv_count > DTR_CART_MAX_KV) {
        abort();
    }
    for (int32_t idx = 0; idx < cart->kv_count; ++idx) {
        if (memchr(cart->kv_keys[idx], '\0', sizeof(cart->kv_keys[idx])) == NULL ||
            memchr(cart->kv_values[idx], '\0', sizeof(cart->kv_values[idx])) == NULL) {
            abort();
        }
    }

    dtr_cart_destroy(cart);
    free(json);
    return 0;
}
