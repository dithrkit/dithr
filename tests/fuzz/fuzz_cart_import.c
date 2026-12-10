/**
 * \file            fuzz_cart_import.c
 * \brief           Fuzz harness for cart.json parsing and validation
 *
 * Feeds arbitrary bytes to dtr_cart_parse as cart.json text, in memory, and
 * checks that it either parses or fails cleanly, leaving a cart whose
 * strings are terminated and whose format is in range.
 */

#include "cart.h"
#include "console_defs.h"
#include "runtime.h"

#include <SDL3/SDL.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

static dtr_runtime_t *s_runtime;

static bool prv_terminated(const char *str, size_t size)
{
    return memchr(str, '\0', size) != NULL;
}

int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_cart_t *cart;
    char       *json;

    if (size > 65536) {
        return 0;
    }
    if (s_runtime == NULL) {
        s_runtime = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
        if (s_runtime == NULL) {
            return 0;
        }
    }

    // The JSON parser reads up to a zero byte after the text, as files have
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

    (void)dtr_cart_parse(cart, s_runtime->ctx, json, size);
    if (!prv_terminated(cart->meta.title, sizeof(cart->meta.title)) ||
        !prv_terminated(cart->meta.author, sizeof(cart->meta.author)) ||
        !prv_terminated(cart->code_path, sizeof(cart->code_path)) || cart->cart_format < -1) {
        abort();
    }

    // Validation clamps whatever parsing left: sizes must come out usable
    (void)dtr_cart_validate(cart);
    if (cart->display.width < 1 || cart->display.height < 1 || cart->display.window_width < 1 ||
        cart->display.window_height < 1 || cart->display.window_width > CONSOLE_MAX_WINDOW_SIZE ||
        cart->display.window_height > CONSOLE_MAX_WINDOW_SIZE) {
        abort();
    }

    dtr_cart_destroy(cart);
    free(json);
    return 0;
}
