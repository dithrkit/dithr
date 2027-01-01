/**
 * \file            scene_api.c
 * \brief           JS scene namespace — 3D scenes
 *
 * A binding reads all of its arguments before it looks up the scene: converting one can run cart
 * code, which can free the scenes (cart.reloadAssets).
 */

#include "../cart.h"
#include "../scene.h"
#include "api_common.h"

#include <math.h>

/** The size of the sheet's tiles, or what cart.json says while there is no sheet */
static void prv_tile_size(const dtr_console_t *con, int32_t *tile_w, int32_t *tile_h)
{
    const bool sheet = con->graphics->sheet.pixels != NULL;

    *tile_w = sheet ? con->graphics->sheet.tile_w : con->cart->sprites.tile_w;
    *tile_h = sheet ? con->graphics->sheet.tile_h : con->cart->sprites.tile_h;
}

/** The scene in use, built, or NULL */
static const dtr_scene_t *prv_current(const dtr_console_t *con)
{
    int32_t tile_w;
    int32_t tile_h;

    prv_tile_size(con, &tile_w, &tile_h);
    return dtr_cart_scene(con->cart, tile_w, tile_h);
}

// ------------------------------------------------------------------
// scene.list(), scene.current(), scene.load(name)
// ------------------------------------------------------------------

static JSValue js_scene_list(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t *cart = dtr_api_get_console(ctx)->cart;
    JSValue           arr  = JS_NewArray(ctx);
    uint32_t          used = 0;

    (void)this_val;
    (void)argc;
    (void)argv;
    for (int32_t idx = 0; idx < cart->scene_count && JS_IsObject(arr); ++idx) {
        if (cart->scenes[idx] != NULL) {
            // Defined, not set: a setter of the cart's on Array.prototype does not run
            (void)JS_DefinePropertyValueUint32(
                ctx, arr, used, JS_NewString(ctx, cart->scenes[idx]->name), JS_PROP_C_W_E);
            ++used;
        }
    }
    return arr;
}

static JSValue js_scene_current(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t  *cart  = dtr_api_get_console(ctx)->cart;
    const dtr_scene_t *scene = NULL;

    (void)this_val;
    (void)argc;
    (void)argv;
    if (cart->current_scene >= 0 && cart->current_scene < cart->scene_count) {
        scene = cart->scenes[cart->current_scene];
    }
    return JS_NewString(ctx, (scene == NULL) ? "" : scene->name);
}

static JSValue js_scene_load(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con = dtr_api_get_console(ctx);
    const char    *name;
    int32_t        tile_w;
    int32_t        tile_h;
    bool           found;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }
    name = dtr_api_get_string(ctx, argv[0]);
    if (name == NULL) {
        return JS_EXCEPTION;
    }
    prv_tile_size(con, &tile_w, &tile_h);
    found = dtr_cart_use_scene(con->cart, name, tile_w, tile_h);
    JS_FreeCString(ctx, name);
    return JS_NewBool(ctx, found);
}

// ------------------------------------------------------------------
// scene.look(x, y, z, yaw, pitch, zoom?)
// ------------------------------------------------------------------

static JSValue js_scene_look(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con = dtr_api_get_console(ctx);
    double         pos[3];
    double         yaw;
    double         pitch;
    double         zoom;

    (void)this_val;
    for (int idx = 0; idx < 3; ++idx) {
        pos[idx] = dtr_api_opt_float(ctx, argc, argv, idx, 0.0);
    }
    yaw             = dtr_api_opt_float(ctx, argc, argv, 3, 0.0);
    pitch           = dtr_api_opt_float(ctx, argc, argv, 4, 0.0);
    zoom            = dtr_api_opt_float(ctx, argc, argv, 5, 1.0);
    con->scene_view = dtr_scene_look(con->scene_view, con->graphics, pos, yaw, pitch, zoom);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// scene.draw()
// ------------------------------------------------------------------

static JSValue js_scene_draw(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t     *con   = dtr_api_get_console(ctx);
    const dtr_scene_t *scene = prv_current(con);

    (void)this_val;
    (void)argc;
    (void)argv;
    if (scene != NULL) {
        dtr_scene_draw(scene, con->scene_view, con->graphics);
    }
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// scene.spr(idx, x, y, z, w?, h?, flipX?, flipY?)
// ------------------------------------------------------------------

static JSValue js_scene_spr(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t     *con = dtr_api_get_console(ctx);
    dtr_scene_spr_t    spr = {0};
    const dtr_scene_t *scene;
    float              mid[3];

    (void)this_val;
    spr.sprite = dtr_api_opt_int(ctx, argc, argv, 0, 0);
    for (int idx = 0; idx < 3; ++idx) {
        double val = dtr_api_opt_float(ctx, argc, argv, idx + 1, 0.0);

        // Further than any scene goes there is nothing to see, and a number to draw with must be
        // one
        if (!(fabs(val) < 1e5)) {
            return JS_UNDEFINED;
        }
        spr.pos[idx] = (float)val;
    }
    spr.wid    = dtr_api_opt_int(ctx, argc, argv, 4, 1);
    spr.hgt    = dtr_api_opt_int(ctx, argc, argv, 5, 1);
    spr.flip_x = dtr_api_opt_int(ctx, argc, argv, 6, 0) != 0;
    spr.flip_y = dtr_api_opt_int(ctx, argc, argv, 7, 0) != 0;

    spr.lit[0] = 255;
    scene      = prv_current(con);
    if (scene != NULL && con->graphics->shades.table != NULL) {
        mid[0] = spr.pos[0];
        mid[1] = spr.pos[1] + ((float)spr.hgt * 0.5f);
        mid[2] = spr.pos[2];
        dtr_scene_light_at(scene, mid, spr.lit);
    }
    dtr_scene_spr(&spr, con->scene_view, con->graphics);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// Registration
// ------------------------------------------------------------------

static const JSCFunctionListEntry js_scene_funcs[] = {
    JS_CFUNC_DEF("load", 1, js_scene_load),
    JS_CFUNC_DEF("list", 0, js_scene_list),
    JS_CFUNC_DEF("current", 0, js_scene_current),
    JS_CFUNC_DEF("look", 6, js_scene_look),
    JS_CFUNC_DEF("draw", 0, js_scene_draw),
    JS_CFUNC_DEF("spr", 8, js_scene_spr),
};

void dtr_scene_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_scene_funcs, countof(js_scene_funcs));
    JS_SetPropertyStr(ctx, global, "scene", ns);
}
