/**
 * \file            map_api.c
 * \brief           JS map namespace — tilemap queries and drawing
 */

#include "../cart.h"
#include "../graphics.h"
#include "api_common.h"

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

/*
 * Argument readers for this module. Converting some arguments runs cart code:
 * an object's valueOf or toString, and Error.prepareStackTrace when the
 * conversion throws, as it does for a symbol or a BigInt. That code can free
 * the map (map.removeLayer, cart.reloadAssets, ...). So there are two rules:
 *
 * - Only a number, a boolean, null or a string is converted to a number.
 *   Anything else counts as missing, and these never run JS.
 * - A binding reads all of its arguments before it looks up the level, so it
 *   never converts one while it holds a pointer into map data. objectsWith
 *   converts its value later, once it is done with the level.
 */
static bool prv_arg_plain(int argc, JSValueConst *argv, int idx)
{
    return idx < argc && (JS_IsNumber(argv[idx]) || JS_IsBool(argv[idx]) || JS_IsNull(argv[idx]) ||
                          JS_IsString(argv[idx]));
}

/** Read an integer argument; false, leaving \p out as it was, when it is missing */
static bool prv_read_int(JSContext *ctx, int argc, JSValueConst *argv, int idx, int32_t *out)
{
    int32_t val;

    if (!prv_arg_plain(argc, argv, idx)) {
        return false;
    }
    if (JS_ToInt32(ctx, &val, argv[idx]) != 0) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        return false;
    }
    *out = val;
    return true;
}

static int32_t prv_arg_int(JSContext *ctx, int argc, JSValueConst *argv, int idx, int32_t dflt)
{
    int32_t val = dflt;

    (void)prv_read_int(ctx, argc, argv, idx, &val);
    return val;
}

static double prv_arg_float(JSContext *ctx, int argc, JSValueConst *argv, int idx, double dflt)
{
    double val;

    if (!prv_arg_plain(argc, argv, idx)) {
        return dflt;
    }
    if (JS_ToFloat64(ctx, &val, argv[idx]) != 0) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        return dflt;
    }
    return val;
}

/** Read a cell or a pixel: a place between two is rounded down, as gfx does it */
static int32_t prv_arg_place(JSContext *ctx, int argc, JSValueConst *argv, int idx, int32_t dflt)
{
    return dtr_gfx_pixel(prv_arg_float(ctx, argc, argv, idx, (double)dflt));
}

/*
 * Property writers for result objects. Defining (rather than setting) a
 * property never calls a setter, so a cart that installs setters on
 * Object.prototype or Array.prototype can't run code mid-loop. Nor can one
 * with no memory left: when the result object could not be made, defining a
 * property on it would throw a TypeError, and so call Error.prepareStackTrace.
 */
static void prv_def_str(JSContext *ctx, JSValueConst obj, const char *key, JSValue val)
{
    if (!JS_IsObject(obj)) {
        JS_FreeValue(ctx, val);
        return;
    }
    JS_DefinePropertyValueStr(ctx, obj, key, val, JS_PROP_C_W_E);
}

static void prv_def_idx(JSContext *ctx, JSValueConst obj, uint32_t idx, JSValue val)
{
    if (!JS_IsObject(obj)) {
        JS_FreeValue(ctx, val);
        return;
    }
    JS_DefinePropertyValueUint32(ctx, obj, idx, val, JS_PROP_C_W_E);
}

/** String form of a primitive argument (free with JS_FreeCString), or NULL. */
static const char *prv_arg_str(JSContext *ctx, JSValueConst val)
{
    const char *str;

    if (JS_IsObject(val) || JS_IsSymbol(val)) {
        return NULL;
    }
    str = JS_ToCString(ctx, val);
    if (str == NULL) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
    return str;
}

/** Copy a name argument to \p out, cut to fit; false when it is not a string */
static bool
prv_arg_name(JSContext *ctx, int argc, JSValueConst *argv, int idx, char *out, size_t cap)
{
    const char *str;

    if (idx >= argc || !JS_IsString(argv[idx])) {
        return false;
    }
    str = prv_arg_str(ctx, argv[idx]);
    if (str == NULL) {
        return false;
    }
    SDL_strlcpy(out, str, cap);
    JS_FreeCString(ctx, str);
    return true;
}

/** The level in a slot argument, or the current one. Read every other argument first */
static dtr_map_level_t *prv_get_level(JSContext *ctx, int argc, JSValueConst *argv, int slot_idx)
{
    dtr_console_t *con;
    int32_t        slot;

    con  = dtr_api_get_console(ctx);
    slot = prv_arg_int(ctx, argc, argv, slot_idx, con->cart->current_map);

    if (slot < 0 || slot >= con->cart->map_count) {
        return NULL;
    }
    return con->cart->maps[slot];
}

/** Layer \p idx of a level, or NULL when it has none, or one of objects */
static const dtr_map_layer_t *prv_tile_layer(const dtr_map_level_t *level, int32_t idx)
{
    if (level == NULL || idx < 0 || idx >= level->layer_count ||
        !level->layers[idx].is_tile_layer || level->layers[idx].tiles == NULL) {
        return NULL;
    }
    return &level->layers[idx];
}

/** Whether the sprite in a cell of the layer has a flag; an empty cell has none */
static bool prv_cell_flag(dtr_graphics_t        *gfx,
                          const dtr_map_layer_t *layer,
                          int32_t                cx,
                          int32_t                cy,
                          int32_t                flag)
{
    int32_t tile = layer->tiles[cy * layer->width + cx];

    return tile > 0 && tile <= CONSOLE_MAX_SPRITES && dtr_gfx_fget_bit(gfx, tile - 1, flag);
}

// ------------------------------------------------------------------
// map.get(cx, cy, layer?)
// ------------------------------------------------------------------

static JSValue js_map_get(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    int32_t          x;
    int32_t          y;
    int32_t          layer_idx;

    (void)this_val;

    x         = prv_arg_place(ctx, argc, argv, 0, 0);
    y         = prv_arg_place(ctx, argc, argv, 1, 0);
    layer_idx = prv_arg_int(ctx, argc, argv, 2, 0);

    level = prv_get_level(ctx, argc, argv, 3);
    if (level == NULL) {
        return JS_UNDEFINED;
    }

    if (layer_idx < 0 || layer_idx >= level->layer_count) {
        return JS_UNDEFINED;
    }

    {
        dtr_map_layer_t *layer;

        layer = &level->layers[layer_idx];
        if (!layer->is_tile_layer || layer->tiles == NULL) {
            return JS_UNDEFINED;
        }
        if (x < 0 || x >= layer->width || y < 0 || y >= layer->height) {
            return JS_UNDEFINED;
        }
        return JS_NewInt32(ctx, layer->tiles[y * layer->width + x]);
    }
}

// ------------------------------------------------------------------
// map.set(cx, cy, tile, layer?)
// ------------------------------------------------------------------

static JSValue js_map_set(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    int32_t          x;
    int32_t          y;
    int32_t          tile;
    int32_t          layer_idx;

    (void)this_val;

    x         = prv_arg_place(ctx, argc, argv, 0, 0);
    y         = prv_arg_place(ctx, argc, argv, 1, 0);
    tile      = prv_arg_int(ctx, argc, argv, 2, 0);
    layer_idx = prv_arg_int(ctx, argc, argv, 3, 0);

    level = prv_get_level(ctx, argc, argv, 4);
    if (level == NULL) {
        return JS_UNDEFINED;
    }

    if (layer_idx < 0 || layer_idx >= level->layer_count) {
        return JS_UNDEFINED;
    }

    {
        dtr_map_layer_t *layer;

        layer = &level->layers[layer_idx];
        if (!layer->is_tile_layer || layer->tiles == NULL) {
            return JS_UNDEFINED;
        }
        if (x >= 0 && x < layer->width && y >= 0 && y < layer->height) {
            layer->tiles[y * layer->width + x] = tile;
        }
    }

    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// map.flag(cx, cy, f, layer?)
// ------------------------------------------------------------------

static JSValue js_map_flag(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_map_layer_t *layer;
    int32_t                cx;
    int32_t                cy;
    int32_t                flag;
    int32_t                layer_idx;

    (void)this_val;
    cx        = prv_arg_place(ctx, argc, argv, 0, 0);
    cy        = prv_arg_place(ctx, argc, argv, 1, 0);
    flag      = prv_arg_int(ctx, argc, argv, 2, 0);
    layer_idx = prv_arg_int(ctx, argc, argv, 3, 0);

    layer = prv_tile_layer(prv_get_level(ctx, argc, argv, 4), layer_idx);
    if (layer == NULL || cx < 0 || cx >= layer->width || cy < 0 || cy >= layer->height) {
        return JS_FALSE;
    }
    return JS_NewBool(ctx, prv_cell_flag(dtr_api_get_console(ctx)->graphics, layer, cx, cy, flag));
}

// ------------------------------------------------------------------
// map.hits(x, y, w, h, f, layer?)
// ------------------------------------------------------------------

/*
 * Whether a tile with a flag is under a rectangle, in pixels. The rectangle is the pixels a
 * sprite drawn at x, y covers, so one that is as wide as a gap fits in it wherever it is drawn
 * in it, and not only when its place is a whole number.
 */
static JSValue js_map_hits(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t         *con;
    const dtr_map_layer_t *layer;
    int32_t                left;
    int32_t                top;
    int32_t                width;
    int32_t                height;
    int32_t                flag;
    int32_t                layer_idx;
    int32_t                tile_w;
    int32_t                tile_h;
    int64_t                last_cx;
    int64_t                last_cy;

    (void)this_val;
    left      = prv_arg_place(ctx, argc, argv, 0, 0);
    top       = prv_arg_place(ctx, argc, argv, 1, 0);
    width     = prv_arg_int(ctx, argc, argv, 2, 0);
    height    = prv_arg_int(ctx, argc, argv, 3, 0);
    flag      = prv_arg_int(ctx, argc, argv, 4, 0);
    layer_idx = prv_arg_int(ctx, argc, argv, 5, 0);

    con    = dtr_api_get_console(ctx);
    layer  = prv_tile_layer(prv_get_level(ctx, argc, argv, 6), layer_idx);
    tile_w = con->cart->sprites.tile_w;
    tile_h = con->cart->sprites.tile_h;
    if (layer == NULL || width <= 0 || height <= 0 || tile_w <= 0 || tile_h <= 0) {
        return JS_FALSE;
    }

    // The last pixel in 64 bits: a rectangle may end past what 32 hold
    last_cx = (int64_t)left + width - 1;
    last_cy = (int64_t)top + height - 1;
    if (last_cx < 0 || last_cy < 0) {
        return JS_FALSE;
    }
    last_cx = SDL_min(last_cx / tile_w, layer->width - 1);
    last_cy = SDL_min(last_cy / tile_h, layer->height - 1);
    for (int32_t cy = SDL_max(top, 0) / tile_h; cy <= last_cy; ++cy) {
        for (int32_t cx = SDL_max(left, 0) / tile_w; cx <= last_cx; ++cx) {
            if (prv_cell_flag(con->graphics, layer, cx, cy, flag)) {
                return JS_TRUE;
            }
        }
    }
    return JS_FALSE;
}

// ------------------------------------------------------------------
// map.draw(cx, cy, sx, sy, cw, ch, opts)
// ------------------------------------------------------------------

static JSValue js_map_draw(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t   *con;
    dtr_map_level_t *level;
    int32_t          sx;
    int32_t          sy;
    int32_t          dx;
    int32_t          dy;
    int32_t          tw;
    int32_t          th;
    int32_t          layer_idx;
    bool             has_tw;
    bool             has_th;

    (void)this_val;

    con       = dtr_api_get_console(ctx);
    tw        = 0;
    th        = 0;
    sx        = prv_arg_place(ctx, argc, argv, 0, 0);
    sy        = prv_arg_place(ctx, argc, argv, 1, 0);
    dx        = prv_arg_place(ctx, argc, argv, 2, 0);
    dy        = prv_arg_place(ctx, argc, argv, 3, 0);
    has_tw    = prv_read_int(ctx, argc, argv, 4, &tw);
    has_th    = prv_read_int(ctx, argc, argv, 5, &th);
    layer_idx = prv_arg_int(ctx, argc, argv, 6, 0);

    level = prv_get_level(ctx, argc, argv, 7);
    if (level == NULL) {
        return JS_UNDEFINED;
    }
    if (!has_tw) {
        tw = level->width;
    }
    if (!has_th) {
        th = level->height;
    }

    if (layer_idx < 0 || layer_idx >= level->layer_count) {
        return JS_UNDEFINED;
    }

    {
        dtr_map_layer_t *layer;

        layer = &level->layers[layer_idx];
        if (!layer->is_tile_layer || layer->tiles == NULL) {
            return JS_UNDEFINED;
        }

        dtr_gfx_map_draw(con->graphics,
                         layer->tiles,
                         layer->width,
                         layer->height,
                         sx,
                         sy,
                         tw,
                         th,
                         dx,
                         dy,
                         con->cart->sprites.tile_w,
                         con->cart->sprites.tile_h);
    }

    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// map.width() / map.height()
// ------------------------------------------------------------------

static JSValue js_map_width(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;

    (void)this_val;
    level = prv_get_level(ctx, argc, argv, 0);
    if (level == NULL) {
        return JS_NewInt32(ctx, 0);
    }
    return JS_NewInt32(ctx, level->width);
}

static JSValue js_map_height(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;

    (void)this_val;
    level = prv_get_level(ctx, argc, argv, 0);
    if (level == NULL) {
        return JS_NewInt32(ctx, 0);
    }
    return JS_NewInt32(ctx, level->height);
}

// ------------------------------------------------------------------
// map.layers()
// ------------------------------------------------------------------

static JSValue js_map_layers(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    JSValue          arr;

    (void)this_val;
    level = prv_get_level(ctx, argc, argv, 0);
    if (level == NULL) {
        return JS_NewArray(ctx);
    }

    arr = JS_NewArray(ctx);
    for (int32_t idx = 0; idx < level->layer_count; ++idx) {
        prv_def_idx(ctx, arr, (uint32_t)idx, JS_NewString(ctx, level->layers[idx].name));
    }
    return arr;
}

// ------------------------------------------------------------------
// map.list()
// ------------------------------------------------------------------

static JSValue js_map_list(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    JSValue        arr;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);
    arr = JS_NewArray(ctx);

    for (int32_t idx = 0; idx < con->cart->map_count; ++idx) {
        if (con->cart->maps[idx] != NULL) {
            prv_def_idx(ctx, arr, (uint32_t)idx, JS_NewString(ctx, con->cart->maps[idx]->name));
        }
    }
    return arr;
}

// ------------------------------------------------------------------
// map.current()
// ------------------------------------------------------------------

static JSValue js_map_current(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t   *con;
    dtr_map_level_t *level;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = dtr_api_get_console(ctx);

    if (con->cart->current_map >= 0 && con->cart->current_map < con->cart->map_count) {
        level = con->cart->maps[con->cart->current_map];
        if (level != NULL) {
            return JS_NewString(ctx, level->name);
        }
    }
    return JS_NewString(ctx, "");
}

// ------------------------------------------------------------------
// map.load(name)
// ------------------------------------------------------------------

static JSValue js_map_load(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;
    const char    *name;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }

    con  = dtr_api_get_console(ctx);
    name = prv_arg_str(ctx, argv[0]);
    if (name == NULL) {
        return JS_FALSE;
    }

    for (int32_t idx = 0; idx < con->cart->map_count; ++idx) {
        if (con->cart->maps[idx] != NULL && SDL_strcmp(con->cart->maps[idx]->name, name) == 0) {
            con->cart->current_map = idx;
            JS_FreeCString(ctx, name);
            return JS_TRUE;
        }
    }
    JS_FreeCString(ctx, name);
    return JS_FALSE;
}

// ------------------------------------------------------------------
// map.objects(name?)
// ------------------------------------------------------------------

static JSValue prv_obj_to_js(JSContext *ctx, dtr_map_object_t *obj)
{
    JSValue jobj;

    jobj = JS_NewObject(ctx);
    prv_def_str(ctx, jobj, "name", JS_NewString(ctx, obj->name));
    prv_def_str(ctx, jobj, "type", JS_NewString(ctx, obj->type));
    prv_def_str(ctx, jobj, "x", JS_NewFloat64(ctx, obj->x));
    prv_def_str(ctx, jobj, "y", JS_NewFloat64(ctx, obj->y));
    prv_def_str(ctx, jobj, "w", JS_NewFloat64(ctx, obj->w));
    prv_def_str(ctx, jobj, "h", JS_NewFloat64(ctx, obj->h));
    prv_def_str(ctx, jobj, "gid", JS_NewInt32(ctx, obj->gid));

    if (!JS_IsUndefined(obj->props) && !JS_IsNull(obj->props)) {
        JSContext *owner;
        JSValue    props;

        /*
         * props belong to the cart's context. While new code is evaluated during a
         * hot reload that is another runtime: hand out a copy, never a shared value.
         */
        owner = dtr_api_get_console(ctx)->cart->ctx;
        if (owner == ctx || owner == NULL) {
            props = JS_DupValue(ctx, obj->props);
        } else {
            props = dtr_cart_copy_json_value(owner, ctx, obj->props);
            if (JS_IsUndefined(props)) {
                props = JS_NewObject(ctx);
            }
        }
        prv_def_str(ctx, jobj, "props", props);
    } else {
        prv_def_str(ctx, jobj, "props", JS_NewObject(ctx));
    }

    return jobj;
}

static JSValue js_map_objects(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    const char      *filter_name;
    JSValue          arr;
    uint32_t         out_idx;

    (void)this_val;
    filter_name = NULL;
    if (argc >= 1 && JS_IsString(argv[0])) {
        filter_name = prv_arg_str(ctx, argv[0]);
    }

    level = prv_get_level(ctx, argc, argv, 1);
    if (level == NULL) {
        if (filter_name != NULL) {
            JS_FreeCString(ctx, filter_name);
        }
        return JS_NewArray(ctx);
    }

    arr     = JS_NewArray(ctx);
    out_idx = 0;

    for (int32_t li = 0; li < level->layer_count; ++li) {
        dtr_map_layer_t *layer;

        layer = &level->layers[li];
        for (int32_t oi = 0; oi < layer->object_count; ++oi) {
            dtr_map_object_t *obj;

            obj = &layer->objects[oi];
            if (filter_name != NULL && SDL_strcmp(obj->name, filter_name) != 0) {
                continue;
            }

            prv_def_idx(ctx, arr, out_idx, prv_obj_to_js(ctx, obj));
            ++out_idx;
        }
    }

    if (filter_name != NULL) {
        JS_FreeCString(ctx, filter_name);
    }
    return arr;
}

// ------------------------------------------------------------------
// map.object(name)
// ------------------------------------------------------------------

static JSValue js_map_object(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    const char      *name;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    name = prv_arg_str(ctx, argv[0]);
    if (name == NULL) {
        return JS_UNDEFINED;
    }

    level = prv_get_level(ctx, argc, argv, 1);
    if (level == NULL) {
        JS_FreeCString(ctx, name);
        return JS_UNDEFINED;
    }

    for (int32_t li = 0; li < level->layer_count; ++li) {
        dtr_map_layer_t *layer;

        layer = &level->layers[li];
        for (int32_t oi = 0; oi < layer->object_count; ++oi) {
            if (SDL_strcmp(layer->objects[oi].name, name) == 0) {
                JS_FreeCString(ctx, name);
                return prv_obj_to_js(ctx, &layer->objects[oi]);
            }
        }
    }

    JS_FreeCString(ctx, name);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// map.objects_in(x, y, w, h)
// ------------------------------------------------------------------

static JSValue
js_map_objects_in(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    double           rx;
    double           ry;
    double           rw;
    double           rh;
    JSValue          arr;
    uint32_t         out_idx;

    (void)this_val;
    rx = prv_arg_float(ctx, argc, argv, 0, 0.0);
    ry = prv_arg_float(ctx, argc, argv, 1, 0.0);
    rw = prv_arg_float(ctx, argc, argv, 2, 0.0);
    rh = prv_arg_float(ctx, argc, argv, 3, 0.0);

    level = prv_get_level(ctx, argc, argv, 4);
    if (level == NULL) {
        return JS_NewArray(ctx);
    }

    arr     = JS_NewArray(ctx);
    out_idx = 0;

    for (int32_t li = 0; li < level->layer_count; ++li) {
        dtr_map_layer_t *layer;

        layer = &level->layers[li];
        for (int32_t oi = 0; oi < layer->object_count; ++oi) {
            dtr_map_object_t *obj;

            obj = &layer->objects[oi];
            // AABB overlap test
            if (obj->x + obj->w > rx && obj->x < rx + rw && obj->y + obj->h > ry &&
                obj->y < ry + rh) {
                prv_def_idx(ctx, arr, out_idx, prv_obj_to_js(ctx, obj));
                ++out_idx;
            }
        }
    }

    return arr;
}

// ------------------------------------------------------------------
// map.objects_with(prop, value)
// ------------------------------------------------------------------

static JSValue
js_map_objects_with(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    const char      *prop;
    const char      *want;
    JSValue         *cands;
    bool            *direct;
    int32_t          total;
    int32_t          cand_count;
    JSValue          arr;
    uint32_t         out_idx;
    bool             has_want;

    (void)this_val;
    if (argc < 1) {
        return JS_NewArray(ctx);
    }

    prop = prv_arg_str(ctx, argv[0]);
    if (prop == NULL) {
        return JS_NewArray(ctx);
    }

    level = prv_get_level(ctx, argc, argv, 2);
    if (level == NULL) {
        JS_FreeCString(ctx, prop);
        return JS_NewArray(ctx);
    }

    has_want = argc >= 2 && !JS_IsUndefined(argv[1]);

    /*
     * Phase 1 (no JS runs): snapshot every candidate object as a fresh JS
     * object. Phase 2 reads `props`, whose getters are cart code and may
     * free the map, so it must not touch level / layer pointers.
     */
    total = 0;
    for (int32_t li = 0; li < level->layer_count; ++li) {
        total += level->layers[li].object_count;
    }
    if (total == 0) {
        JS_FreeCString(ctx, prop);
        return JS_NewArray(ctx);
    }

    cands  = DTR_CALLOC((size_t)total, sizeof(JSValue));
    direct = DTR_CALLOC((size_t)total, sizeof(bool));
    if (cands == NULL || direct == NULL) {
        DTR_FREE(cands);
        DTR_FREE(direct);
        JS_FreeCString(ctx, prop);
        return JS_ThrowOutOfMemory(ctx);
    }

    cand_count = 0;
    for (int32_t li = 0; li < level->layer_count; ++li) {
        dtr_map_layer_t *layer;

        layer = &level->layers[li];
        for (int32_t oi = 0; oi < layer->object_count; ++oi) {
            dtr_map_object_t *obj;
            bool              type_match;

            obj        = &layer->objects[oi];
            type_match = SDL_strcmp(obj->type, prop) == 0 && !has_want;
            if (!type_match && (JS_IsUndefined(obj->props) || JS_IsNull(obj->props))) {
                continue;
            }
            cands[cand_count]  = prv_obj_to_js(ctx, obj);
            direct[cand_count] = type_match;
            ++cand_count;
        }
    }

    // Phase 2: filter on props; cart code may run from here on
    want = has_want ? JS_ToCString(ctx, argv[1]) : NULL;
    if (has_want && want == NULL) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }

    arr     = JS_NewArray(ctx);
    out_idx = 0;
    for (int32_t ci = 0; ci < cand_count; ++ci) {
        bool match;

        match = direct[ci];
        if (!match) {
            JSValue props;
            JSValue pval;

            props = JS_GetPropertyStr(ctx, cands[ci], "props");
            pval  = JS_GetPropertyStr(ctx, props, prop);
            if (JS_IsException(pval)) {
                JS_FreeValue(ctx, JS_GetException(ctx));
            } else if (!JS_IsUndefined(pval)) {
                match = true;
                if (has_want) {
                    const char *got;

                    got   = JS_ToCString(ctx, pval);
                    match = want != NULL && got != NULL && SDL_strcmp(got, want) == 0;
                    if (got != NULL) {
                        JS_FreeCString(ctx, got);
                    } else {
                        JS_FreeValue(ctx, JS_GetException(ctx));
                    }
                }
            }
            JS_FreeValue(ctx, pval);
            JS_FreeValue(ctx, props);
        }

        if (match) {
            prv_def_idx(ctx, arr, out_idx, cands[ci]);
            ++out_idx;
        } else {
            JS_FreeValue(ctx, cands[ci]);
        }
    }

    if (want != NULL) {
        JS_FreeCString(ctx, want);
    }
    JS_FreeCString(ctx, prop);
    DTR_FREE(cands);
    DTR_FREE(direct);
    return arr;
}

// ------------------------------------------------------------------
// map.create(w, h, name?)
// ------------------------------------------------------------------

static JSValue js_map_create(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t   *con;
    int32_t          wid;
    int32_t          hgt;
    char             name[sizeof(((dtr_map_level_t *)0)->name)];
    bool             has_name;
    dtr_map_level_t *level;
    dtr_map_layer_t *layer;
    int32_t          slot;

    (void)this_val;
    if (argc < 2) {
        return JS_FALSE;
    }

    con      = dtr_api_get_console(ctx);
    wid      = prv_arg_int(ctx, argc, argv, 0, 0);
    hgt      = prv_arg_int(ctx, argc, argv, 1, 0);
    has_name = prv_arg_name(ctx, argc, argv, 2, name, sizeof(name));

    if (wid <= 0 || hgt <= 0 || wid > CONSOLE_MAX_MAP_SIZE || hgt > CONSOLE_MAX_MAP_SIZE) {
        return JS_FALSE;
    }

    if (con->cart->map_count >= CONSOLE_MAP_SLOTS) {
        return JS_FALSE;
    }

    // All maps together stay within the tile data budget
    if ((size_t)wid * (size_t)hgt * sizeof(int32_t) >
        DTR_MAP_TILE_BUDGET -
            SDL_min(dtr_cart_map_tile_bytes(con->cart, -1), DTR_MAP_TILE_BUDGET)) {
        return JS_FALSE;
    }

    level = DTR_CALLOC(1, sizeof(dtr_map_level_t));
    if (level == NULL) {
        return JS_FALSE;
    }

    level->width       = wid;
    level->height      = hgt;
    level->layer_count = 1;
    level->layers      = DTR_CALLOC(1, sizeof(dtr_map_layer_t));
    if (level->layers == NULL) {
        DTR_FREE(level);
        return JS_FALSE;
    }

    if (has_name) {
        SDL_strlcpy(level->name, name, sizeof(level->name));
    } else {
        SDL_snprintf(level->name, sizeof(level->name), "map_%d", con->cart->map_count);
    }

    layer                = &level->layers[0];
    layer->is_tile_layer = true;
    layer->width         = wid;
    layer->height        = hgt;
    SDL_strlcpy(layer->name, "Layer 1", sizeof(layer->name));
    layer->tiles = DTR_CALLOC((size_t)wid * (size_t)hgt, sizeof(int32_t));
    if (layer->tiles == NULL) {
        DTR_FREE(level->layers);
        DTR_FREE(level);
        return JS_FALSE;
    }

    slot                   = con->cart->map_count;
    con->cart->maps[slot]  = level;
    con->cart->map_count   = slot + 1;
    con->cart->current_map = slot;

    return JS_TRUE;
}

// ------------------------------------------------------------------
// map.resize(w, h, slot?)
// ------------------------------------------------------------------

static JSValue js_map_resize(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t   *con;
    dtr_map_level_t *level;
    int32_t          new_w;
    int32_t          new_h;
    int32_t          old_w;
    int32_t          old_h;

    (void)this_val;
    if (argc < 2) {
        return JS_FALSE;
    }

    con   = dtr_api_get_console(ctx);
    new_w = prv_arg_int(ctx, argc, argv, 0, 0);
    new_h = prv_arg_int(ctx, argc, argv, 1, 0);

    level = prv_get_level(ctx, argc, argv, 2);
    if (level == NULL) {
        return JS_FALSE;
    }

    if (new_w <= 0 || new_h <= 0 || new_w > CONSOLE_MAX_MAP_SIZE || new_h > CONSOLE_MAX_MAP_SIZE) {
        return JS_FALSE;
    }

    // Growing the layers must keep every map within the tile data budget
    {
        size_t   used;
        size_t   grown;
        size_t   freed;
        uint64_t layers_new;

        used       = dtr_cart_map_tile_bytes(con->cart, -1);
        freed      = dtr_map_level_tile_bytes(level);
        layers_new = 0;
        for (int32_t li = 0; li < level->layer_count; ++li) {
            if (level->layers[li].is_tile_layer && level->layers[li].tiles != NULL) {
                layers_new += 1;
            }
        }
        grown = (size_t)layers_new * (size_t)new_w * (size_t)new_h * sizeof(int32_t);
        if (used - freed + grown > DTR_MAP_TILE_BUDGET) {
            return JS_FALSE;
        }
    }

    for (int32_t li = 0; li < level->layer_count; ++li) {
        dtr_map_layer_t *layer;
        int32_t         *new_tiles;
        int32_t          copy_w;
        int32_t          copy_h;

        layer = &level->layers[li];
        if (!layer->is_tile_layer || layer->tiles == NULL) {
            continue;
        }

        // Layers carry their own size, which can differ from the level's
        old_w = layer->width;
        old_h = layer->height;
        if (old_w == new_w && old_h == new_h) {
            continue;
        }

        new_tiles = DTR_CALLOC((size_t)new_w * (size_t)new_h, sizeof(int32_t));
        if (new_tiles == NULL) {
            return JS_FALSE;
        }

        copy_w = (old_w < new_w) ? old_w : new_w;
        copy_h = (old_h < new_h) ? old_h : new_h;
        for (int32_t row = 0; row < copy_h; ++row) {
            SDL_memcpy(&new_tiles[(size_t)row * new_w],
                       &layer->tiles[(size_t)row * old_w],
                       (size_t)copy_w * sizeof(int32_t));
        }

        DTR_FREE(layer->tiles);
        layer->tiles  = new_tiles;
        layer->width  = new_w;
        layer->height = new_h;
    }

    level->width  = new_w;
    level->height = new_h;

    return JS_TRUE;
}

// ------------------------------------------------------------------
// map.add_layer(name?, slot?)
// ------------------------------------------------------------------

static JSValue js_map_add_layer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t   *con;
    dtr_map_level_t *level;
    dtr_map_layer_t *new_layers;
    dtr_map_layer_t *layer;
    char             name[sizeof(((dtr_map_layer_t *)0)->name)];
    bool             has_name;

    (void)this_val;
    con      = dtr_api_get_console(ctx);
    has_name = prv_arg_name(ctx, argc, argv, 0, name, sizeof(name));
    level    = prv_get_level(ctx, argc, argv, 1);
    if (level == NULL) {
        return JS_NewInt32(ctx, -1);
    }

    if (level->layer_count >= CONSOLE_MAX_MAP_LAYERS) {
        return JS_NewInt32(ctx, -1);
    }

    // All maps together stay within the tile data budget
    if ((size_t)level->width * (size_t)level->height * sizeof(int32_t) >
        DTR_MAP_TILE_BUDGET -
            SDL_min(dtr_cart_map_tile_bytes(con->cart, -1), DTR_MAP_TILE_BUDGET)) {
        return JS_NewInt32(ctx, -1);
    }

    new_layers =
        DTR_REALLOC(level->layers, (size_t)(level->layer_count + 1) * sizeof(dtr_map_layer_t));
    if (new_layers == NULL) {
        return JS_NewInt32(ctx, -1);
    }
    level->layers = new_layers;

    layer = &level->layers[level->layer_count];
    SDL_memset(layer, 0, sizeof(dtr_map_layer_t));
    layer->is_tile_layer = true;
    layer->width         = level->width;
    layer->height        = level->height;
    layer->tiles         = DTR_CALLOC((size_t)(level->width * level->height), sizeof(int32_t));
    if (layer->tiles == NULL) {
        return JS_NewInt32(ctx, -1);
    }

    if (has_name) {
        SDL_strlcpy(layer->name, name, sizeof(layer->name));
    } else {
        SDL_snprintf(layer->name, sizeof(layer->name), "Layer %d", level->layer_count + 1);
    }

    (void)con;
    level->layer_count += 1;
    return JS_NewInt32(ctx, level->layer_count - 1);
}

// ------------------------------------------------------------------
// map.remove_layer(idx, slot?)
// ------------------------------------------------------------------

static JSValue
js_map_remove_layer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t   *con;
    dtr_map_level_t *level;
    int32_t          idx;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }

    con   = dtr_api_get_console(ctx);
    idx   = prv_arg_int(ctx, argc, argv, 0, -1);
    level = prv_get_level(ctx, argc, argv, 1);
    if (level == NULL) {
        return JS_FALSE;
    }

    if (idx < 0 || idx >= level->layer_count) {
        return JS_FALSE;
    }

    // Must keep at least one layer
    if (level->layer_count <= 1) {
        return JS_FALSE;
    }

    // Free the layer's data
    DTR_FREE(level->layers[idx].tiles);
    for (int32_t oi = 0; oi < level->layers[idx].object_count; ++oi) {
        dtr_map_object_t *obj;

        obj = &level->layers[idx].objects[oi];
        if (con->cart->ctx != NULL && !JS_IsUndefined(obj->props)) {
            JS_FreeValue(con->cart->ctx, obj->props);
        }
    }
    DTR_FREE(level->layers[idx].objects);

    // Shift remaining layers down
    for (int32_t shi = idx; shi < level->layer_count - 1; ++shi) {
        level->layers[shi] = level->layers[shi + 1];
    }
    level->layer_count -= 1;

    return JS_TRUE;
}

// ------------------------------------------------------------------
// map.rename_layer(idx, name, slot?)
// ------------------------------------------------------------------

static JSValue
js_map_rename_layer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    int32_t          idx;
    char             name[sizeof(((dtr_map_layer_t *)0)->name)];

    (void)this_val;
    idx = prv_arg_int(ctx, argc, argv, 0, -1);
    if (!prv_arg_name(ctx, argc, argv, 1, name, sizeof(name))) {
        return JS_FALSE;
    }

    level = prv_get_level(ctx, argc, argv, 2);
    if (level == NULL || idx < 0 || idx >= level->layer_count) {
        return JS_FALSE;
    }
    SDL_strlcpy(level->layers[idx].name, name, sizeof(level->layers[idx].name));

    return JS_TRUE;
}

// ------------------------------------------------------------------
// map.data(slot?) — return tile data as flat array for serialization
// ------------------------------------------------------------------

JSValue dtr_map_level_to_js(JSContext *ctx, const dtr_map_level_t *level, bool tiles)
{
    JSValue result;
    JSValue layer_arr;

    result = JS_NewObject(ctx);
    prv_def_str(ctx, result, "name", JS_NewString(ctx, level->name));
    prv_def_str(ctx, result, "width", JS_NewInt32(ctx, level->width));
    prv_def_str(ctx, result, "height", JS_NewInt32(ctx, level->height));
    if (tiles) {
        // For the game to know: they are the cart's, so a map file doesn't have them
        const dtr_cart_sprites_t *sprites = &dtr_api_get_console(ctx)->cart->sprites;

        prv_def_str(ctx, result, "tileW", JS_NewInt32(ctx, sprites->tile_w));
        prv_def_str(ctx, result, "tileH", JS_NewInt32(ctx, sprites->tile_h));
    }
    if (level->room_w > 0) {
        prv_def_str(ctx, result, "roomW", JS_NewInt32(ctx, level->room_w));
        prv_def_str(ctx, result, "roomH", JS_NewInt32(ctx, level->room_h));
    }

    layer_arr = JS_NewArray(ctx);
    for (int32_t li = 0; li < level->layer_count; ++li) {
        dtr_map_layer_t *layer;
        JSValue          lobj;

        layer = &level->layers[li];
        lobj  = JS_NewObject(ctx);
        prv_def_str(ctx, lobj, "name", JS_NewString(ctx, layer->name));
        prv_def_str(ctx,
                    lobj,
                    "type",
                    JS_NewString(ctx, layer->is_tile_layer ? "tilelayer" : "objectgroup"));

        if (layer->is_tile_layer && layer->tiles != NULL) {
            JSValue data;
            int32_t cnt;

            data = JS_NewInt32(ctx, li);
            if (tiles) {
                cnt  = layer->width * layer->height;
                data = JS_NewArray(ctx);
                for (int32_t idx = 0; idx < cnt; ++idx) {
                    prv_def_idx(ctx, data, (uint32_t)idx, JS_NewInt32(ctx, layer->tiles[idx]));
                }
            }
            prv_def_str(ctx, lobj, "data", data);
            prv_def_str(ctx, lobj, "width", JS_NewInt32(ctx, layer->width));
            prv_def_str(ctx, lobj, "height", JS_NewInt32(ctx, layer->height));
        } else if (!layer->is_tile_layer) {
            JSValue objs;

            objs = JS_NewArray(ctx);
            for (int32_t oidx = 0; oidx < layer->object_count; ++oidx) {
                prv_def_idx(ctx, objs, (uint32_t)oidx, prv_obj_to_js(ctx, &layer->objects[oidx]));
            }
            prv_def_str(ctx, lobj, "objects", objs);
        }

        prv_def_idx(ctx, layer_arr, (uint32_t)li, lobj);
    }
    prv_def_str(ctx, result, "layers", layer_arr);

    return result;
}

static JSValue js_map_data(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;

    (void)this_val;
    level = prv_get_level(ctx, argc, argv, 0);
    return level != NULL ? dtr_map_level_to_js(ctx, level, true) : JS_NULL;
}

// ------------------------------------------------------------------
// map.add_object_layer(name?, slot?)
// ------------------------------------------------------------------

static JSValue
js_map_add_object_layer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    dtr_map_layer_t *new_layers;
    dtr_map_layer_t *layer;
    char             name[sizeof(((dtr_map_layer_t *)0)->name)];
    bool             has_name;

    (void)this_val;
    has_name = prv_arg_name(ctx, argc, argv, 0, name, sizeof(name));
    level    = prv_get_level(ctx, argc, argv, 1);
    if (level == NULL) {
        return JS_NewInt32(ctx, -1);
    }

    if (level->layer_count >= CONSOLE_MAX_MAP_LAYERS) {
        return JS_NewInt32(ctx, -1);
    }

    new_layers =
        DTR_REALLOC(level->layers, (size_t)(level->layer_count + 1) * sizeof(dtr_map_layer_t));
    if (new_layers == NULL) {
        return JS_NewInt32(ctx, -1);
    }
    level->layers = new_layers;

    layer = &level->layers[level->layer_count];
    SDL_memset(layer, 0, sizeof(dtr_map_layer_t));
    layer->is_tile_layer = false;
    layer->width         = level->width;
    layer->height        = level->height;

    if (has_name) {
        SDL_strlcpy(layer->name, name, sizeof(layer->name));
    } else {
        SDL_snprintf(layer->name, sizeof(layer->name), "Objects %d", level->layer_count + 1);
    }

    level->layer_count += 1;
    return JS_NewInt32(ctx, level->layer_count - 1);
}

// ------------------------------------------------------------------
// map.layer_type(idx, slot?)
// ------------------------------------------------------------------

static JSValue
js_map_layer_type(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    int32_t          idx;

    (void)this_val;
    idx   = prv_arg_int(ctx, argc, argv, 0, 0);
    level = prv_get_level(ctx, argc, argv, 1);
    if (level == NULL) {
        return JS_NewString(ctx, "");
    }

    if (idx < 0 || idx >= level->layer_count) {
        return JS_NewString(ctx, "");
    }

    if (level->layers[idx].is_tile_layer) {
        return JS_NewString(ctx, "tilelayer");
    }
    return JS_NewString(ctx, "objectgroup");
}

// ------------------------------------------------------------------
// map.layer_objects(layerIdx, slot?)
// ------------------------------------------------------------------

static JSValue
js_map_layer_objects(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t *level;
    dtr_map_layer_t *layer;
    int32_t          idx;
    JSValue          arr;

    (void)this_val;
    idx   = prv_arg_int(ctx, argc, argv, 0, 0);
    level = prv_get_level(ctx, argc, argv, 1);
    if (level == NULL) {
        return JS_NewArray(ctx);
    }

    if (idx < 0 || idx >= level->layer_count) {
        return JS_NewArray(ctx);
    }

    layer = &level->layers[idx];
    arr   = JS_NewArray(ctx);

    for (int32_t oidx = 0; oidx < layer->object_count; ++oidx) {
        JSValue jobj;

        jobj = prv_obj_to_js(ctx, &layer->objects[oidx]);
        prv_def_str(ctx, jobj, "idx", JS_NewInt32(ctx, oidx));
        prv_def_idx(ctx, arr, (uint32_t)oidx, jobj);
    }

    return arr;
}

// ------------------------------------------------------------------
// Object field parsing
//
// Reading a JS object runs cart code (getters, valueOf, toString), which
// can free or move the map data (map.removeLayer, map.addObject growing
// the array, cart.reloadAssets). So fields are read into a local first,
// and level / layer / object pointers are looked up only afterwards.
// ------------------------------------------------------------------

typedef struct prv_obj_fields {
    dtr_map_object_t val;
    bool             has_name;
    bool             has_type;
    bool             has_x;
    bool             has_y;
    bool             has_w;
    bool             has_h;
    bool             has_gid;
} prv_obj_fields_t;

static bool
prv_read_str_field(JSContext *ctx, JSValueConst jobj, const char *key, char *out, size_t cap)
{
    JSValue     val;
    const char *str;
    bool        found;

    found = false;
    val   = JS_GetPropertyStr(ctx, jobj, key);
    if (JS_IsString(val)) {
        str = JS_ToCString(ctx, val);
        if (str != NULL) {
            SDL_strlcpy(out, str, cap);
            JS_FreeCString(ctx, str);
            found = true;
        }
    }
    JS_FreeValue(ctx, val);
    return found;
}

static bool prv_read_num_field(JSContext *ctx, JSValueConst jobj, const char *key, double *out)
{
    JSValue val;
    bool    found;

    found = false;
    val   = JS_GetPropertyStr(ctx, jobj, key);
    if (!JS_IsUndefined(val) && JS_ToFloat64(ctx, out, val) == 0) {
        found = true;
    }
    JS_FreeValue(ctx, val);
    return found;
}

static void prv_read_obj_fields(JSContext *ctx, JSValueConst jobj, prv_obj_fields_t *out)
{
    double num;

    SDL_memset(out, 0, sizeof(*out));
    out->val.props = JS_UNDEFINED;
    if (!JS_IsObject(jobj)) {
        return;
    }

    out->has_name = prv_read_str_field(ctx, jobj, "name", out->val.name, sizeof(out->val.name));
    out->has_type = prv_read_str_field(ctx, jobj, "type", out->val.type, sizeof(out->val.type));
    out->has_x    = prv_read_num_field(ctx, jobj, "x", &num);
    if (out->has_x) {
        out->val.x = (float)num;
    }
    out->has_y = prv_read_num_field(ctx, jobj, "y", &num);
    if (out->has_y) {
        out->val.y = (float)num;
    }
    out->has_w = prv_read_num_field(ctx, jobj, "w", &num);
    if (out->has_w) {
        out->val.w = (float)num;
    }
    out->has_h = prv_read_num_field(ctx, jobj, "h", &num);
    if (out->has_h) {
        out->val.h = (float)num;
    }
    {
        JSValue val;

        val = JS_GetPropertyStr(ctx, jobj, "gid");
        if (!JS_IsUndefined(val) && JS_ToInt32(ctx, &out->val.gid, val) == 0) {
            out->has_gid = true;
        }
        JS_FreeValue(ctx, val);
    }
    if (JS_HasException(ctx)) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
}

/*
 * Read the object's `props`, a JSON-like value kept with it. It becomes a
 * value of the cart's context, which owns every object's props. A getter can
 * run cart code here, so this is done with the other fields, before any map
 * pointer is looked up.
 */
static void prv_read_obj_props(JSContext *ctx, JSValueConst jobj, prv_obj_fields_t *fields)
{
    JSValue    val;
    JSContext *owner;

    fields->val.props = JS_UNDEFINED;
    if (!JS_IsObject(jobj)) {
        return;
    }
    val = JS_GetPropertyStr(ctx, jobj, "props");
    if (!JS_IsObject(val)) {
        JS_FreeValue(ctx, val);
        return;
    }
    owner = dtr_api_get_console(ctx)->cart->ctx;
    if (owner == ctx || owner == NULL) {
        fields->val.props = val;
        return;
    }
    fields->val.props = dtr_cart_copy_json_value(ctx, owner, val);
    JS_FreeValue(ctx, val);
}

// Release props read by prv_read_obj_props when the object is not added
static void prv_free_fields_props(JSContext *ctx, prv_obj_fields_t *fields)
{
    JSContext *owner;

    owner = dtr_api_get_console(ctx)->cart->ctx;
    if (!JS_IsUndefined(fields->val.props)) {
        JS_FreeValue(owner != NULL ? owner : ctx, fields->val.props);
        fields->val.props = JS_UNDEFINED;
    }
}

// ------------------------------------------------------------------
// map.add_object(layerIdx, {name,type,x,y,w,h,gid,props}, slot?)
// ------------------------------------------------------------------

static JSValue
js_map_add_object(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t  *level;
    dtr_map_layer_t  *layer;
    dtr_map_object_t *new_objs;
    int32_t           lay_idx;
    prv_obj_fields_t  fields;

    (void)this_val;
    if (argc < 2) {
        return JS_NewInt32(ctx, -1);
    }

    // Read the object first: this can run cart code (see above)
    prv_read_obj_fields(ctx, argv[1], &fields);
    prv_read_obj_props(ctx, argv[1], &fields);

    lay_idx = prv_arg_int(ctx, argc, argv, 0, -1);

    level = prv_get_level(ctx, argc, argv, 2);
    if (level == NULL) {
        prv_free_fields_props(ctx, &fields);
        return JS_NewInt32(ctx, -1);
    }

    if (lay_idx < 0 || lay_idx >= level->layer_count) {
        prv_free_fields_props(ctx, &fields);
        return JS_NewInt32(ctx, -1);
    }

    layer = &level->layers[lay_idx];
    if (layer->object_count >= CONSOLE_MAX_MAP_OBJECTS) {
        prv_free_fields_props(ctx, &fields);
        return JS_NewInt32(ctx, -1);
    }

    if (layer->object_count >= layer->object_capacity) {
        int32_t new_cap;

        new_cap = layer->object_capacity < 8 ? 8 : layer->object_capacity * 2;
        if (new_cap > CONSOLE_MAX_MAP_OBJECTS) {
            new_cap = CONSOLE_MAX_MAP_OBJECTS;
        }
        new_objs = DTR_REALLOC(layer->objects, (size_t)new_cap * sizeof(dtr_map_object_t));
        if (new_objs == NULL) {
            prv_free_fields_props(ctx, &fields);
            return JS_NewInt32(ctx, -1);
        }
        layer->objects         = new_objs;
        layer->object_capacity = new_cap;
    }

    layer->objects[layer->object_count] = fields.val;
    layer->object_count += 1;
    return JS_NewInt32(ctx, layer->object_count - 1);
}

// ------------------------------------------------------------------
// map.remove_object(layerIdx, objIdx, slot?)
// ------------------------------------------------------------------

static JSValue
js_map_remove_object(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t   *con;
    dtr_map_level_t *level;
    dtr_map_layer_t *layer;
    int32_t          lay_idx;
    int32_t          obj_idx;

    (void)this_val;
    if (argc < 2) {
        return JS_FALSE;
    }

    con     = dtr_api_get_console(ctx);
    lay_idx = prv_arg_int(ctx, argc, argv, 0, -1);
    obj_idx = prv_arg_int(ctx, argc, argv, 1, -1);

    level = prv_get_level(ctx, argc, argv, 2);
    if (level == NULL) {
        return JS_FALSE;
    }

    if (lay_idx < 0 || lay_idx >= level->layer_count) {
        return JS_FALSE;
    }

    layer = &level->layers[lay_idx];
    if (obj_idx < 0 || obj_idx >= layer->object_count) {
        return JS_FALSE;
    }

    // Free props if set
    {
        dtr_map_object_t *obj;

        obj = &layer->objects[obj_idx];
        if (con->cart->ctx != NULL && !JS_IsUndefined(obj->props)) {
            JS_FreeValue(con->cart->ctx, obj->props);
        }
    }

    // Shift remaining objects down
    for (int32_t shi = obj_idx; shi < layer->object_count - 1; ++shi) {
        layer->objects[shi] = layer->objects[shi + 1];
    }
    layer->object_count -= 1;

    return JS_TRUE;
}

// ------------------------------------------------------------------
// map.set_object(layerIdx, objIdx, {name,type,x,y,w,h,gid,props}, slot?)
// ------------------------------------------------------------------

static JSValue
js_map_set_object(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_level_t  *level;
    dtr_map_layer_t  *layer;
    dtr_map_object_t *obj;
    int32_t           lay_idx;
    int32_t           obj_idx;
    prv_obj_fields_t  fields;

    (void)this_val;
    if (argc < 3) {
        return JS_FALSE;
    }

    // Read the fields first: this can run cart code (see prv_read_obj_fields)
    prv_read_obj_fields(ctx, argv[2], &fields);
    prv_read_obj_props(ctx, argv[2], &fields);

    lay_idx = prv_arg_int(ctx, argc, argv, 0, -1);
    obj_idx = prv_arg_int(ctx, argc, argv, 1, -1);

    level = prv_get_level(ctx, argc, argv, 3);
    if (level == NULL) {
        prv_free_fields_props(ctx, &fields);
        return JS_FALSE;
    }

    if (lay_idx < 0 || lay_idx >= level->layer_count) {
        prv_free_fields_props(ctx, &fields);
        return JS_FALSE;
    }

    layer = &level->layers[lay_idx];
    if (obj_idx < 0 || obj_idx >= layer->object_count) {
        prv_free_fields_props(ctx, &fields);
        return JS_FALSE;
    }

    obj = &layer->objects[obj_idx];
    if (fields.has_name) {
        SDL_memcpy(obj->name, fields.val.name, sizeof(obj->name));
    }
    if (fields.has_type) {
        SDL_memcpy(obj->type, fields.val.type, sizeof(obj->type));
    }
    if (fields.has_x) {
        obj->x = fields.val.x;
    }
    if (fields.has_y) {
        obj->y = fields.val.y;
    }
    if (fields.has_w) {
        obj->w = fields.val.w;
    }
    if (fields.has_h) {
        obj->h = fields.val.h;
    }
    if (fields.has_gid) {
        obj->gid = fields.val.gid;
    }
    // New props take the place of the old ones, whole
    if (!JS_IsUndefined(fields.val.props)) {
        JSContext *owner;

        owner = dtr_api_get_console(ctx)->cart->ctx;
        if (!JS_IsUndefined(obj->props)) {
            JS_FreeValue(owner != NULL ? owner : ctx, obj->props);
        }
        obj->props = fields.val.props;
    }

    return JS_TRUE;
}

// ---- Function list ----------------------------------------------------

static const JSCFunctionListEntry js_map_funcs[] = {
    JS_CFUNC_DEF("get", 3, js_map_get),
    JS_CFUNC_DEF("set", 4, js_map_set),
    JS_CFUNC_DEF("flag", 3, js_map_flag),
    JS_CFUNC_DEF("hits", 5, js_map_hits),
    JS_CFUNC_DEF("draw", 8, js_map_draw),
    JS_CFUNC_DEF("width", 0, js_map_width),
    JS_CFUNC_DEF("height", 0, js_map_height),
    JS_CFUNC_DEF("layers", 0, js_map_layers),
    JS_CFUNC_DEF("list", 0, js_map_list),
    JS_CFUNC_DEF("current", 0, js_map_current),
    JS_CFUNC_DEF("load", 1, js_map_load),
    JS_CFUNC_DEF("objects", 1, js_map_objects),
    JS_CFUNC_DEF("object", 1, js_map_object),
    JS_CFUNC_DEF("objectsIn", 4, js_map_objects_in),
    JS_CFUNC_DEF("objectsWith", 2, js_map_objects_with),
    JS_CFUNC_DEF("create", 3, js_map_create),
    JS_CFUNC_DEF("resize", 3, js_map_resize),
    JS_CFUNC_DEF("addLayer", 2, js_map_add_layer),
    JS_CFUNC_DEF("removeLayer", 2, js_map_remove_layer),
    JS_CFUNC_DEF("renameLayer", 3, js_map_rename_layer),
    JS_CFUNC_DEF("data", 1, js_map_data),
    JS_CFUNC_DEF("addObjectLayer", 2, js_map_add_object_layer),
    JS_CFUNC_DEF("layerType", 2, js_map_layer_type),
    JS_CFUNC_DEF("layerObjects", 2, js_map_layer_objects),
    JS_CFUNC_DEF("addObject", 3, js_map_add_object),
    JS_CFUNC_DEF("removeObject", 3, js_map_remove_object),
    JS_CFUNC_DEF("setObject", 4, js_map_set_object),
};

void dtr_map_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_map_funcs, (int32_t)countof(js_map_funcs));
    JS_SetPropertyStr(ctx, global, "map", ns);
}
