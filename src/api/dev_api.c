/**
 * \file            dev_api.c
 * \brief           JS dev namespace — the editor's calls into the dev runtime
 *
 * Only the editor program has this namespace, and only the dev runtime is
 * built with it. It is internal to the dev runtime and the editor bundle, so
 * it is not in dithr.d.ts or the API reference; the editor declares its types.
 */

#include "../graphics.h"
#include "api_common.h"

#if DEV_BUILD

// ------------------------------------------------------------------
// dev.layer(name?) — the layer shapes and text are drawn into
// ------------------------------------------------------------------

/*
 * "ui": the interface layer, in the 16-colour editor palette, where colour 0
 * is transparent. "content": the screen, in the project's palette. Sprites
 * always draw into the content layer. Returns the layer now in use.
 */
static JSValue js_dev_layer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    con = dtr_api_get_console(ctx);
    if (argc >= 1 && !JS_IsUndefined(argv[0])) {
        const char *name = JS_ToCString(ctx, argv[0]);
        bool        known;

        if (name == NULL) {
            return JS_EXCEPTION;
        }
        known = true;
        if (SDL_strcmp(name, "ui") == 0) {
            con->draw_ui = true;
        } else if (SDL_strcmp(name, "content") == 0) {
            con->draw_ui = false;
        } else {
            known = false;
        }
        JS_FreeCString(ctx, name);
        if (!known) {
            return JS_ThrowTypeError(ctx, "dev.layer: expected 'ui' or 'content'");
        }
    }
    return JS_NewString(ctx, con->draw_ui ? "ui" : "content");
}

// ------------------------------------------------------------------
// dev.paletteSize() — colours in the project's palette
// ------------------------------------------------------------------

static JSValue
js_dev_palette_size(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, dtr_api_get_console(ctx)->graphics->palette_count);
}

// ---- Function list ----------------------------------------------------

static const JSCFunctionListEntry js_dev_funcs[] = {
    JS_CFUNC_DEF("layer", 1, js_dev_layer),
    JS_CFUNC_DEF("paletteSize", 0, js_dev_palette_size),
};

void dtr_dev_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    JS_SetPropertyFunctionList(ctx, ns, js_dev_funcs, countof(js_dev_funcs));
    JS_SetPropertyStr(ctx, global, "dev", ns);
}

#endif // DEV_BUILD
