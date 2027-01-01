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

/** The scene in use, built, or NULL. The light may be from before what changed last */
static dtr_scene_t *prv_current(const dtr_console_t *con)
{
    int32_t tile_w;
    int32_t tile_h;

    prv_tile_size(con, &tile_w, &tile_h);
    return dtr_cart_scene(con->cart, tile_w, tile_h);
}

/** The scene in use, with its light as it is now */
static const dtr_scene_t *prv_lit(const dtr_console_t *con)
{
    dtr_scene_t *scene = prv_current(con);

    if (scene != NULL) {
        dtr_scene_refresh(scene);
    }
    return scene;
}

/**
 * Read numbers from \p idx on, 0 for one that is left out. false if one of them is not finite or
 * further than any scene goes
 */
static bool prv_floats(JSContext *ctx, int argc, JSValueConst *argv, int idx, int count, float *out)
{
    bool valid = true;

    for (int at = 0; at < count; ++at) {
        const double val = dtr_api_opt_float(ctx, argc, argv, idx + at, 0.0);

        valid   = valid && fabs(val) < 1e5;
        out[at] = valid ? (float)val : 0.0f;
    }
    return valid;
}

/** A name in an argument */
typedef struct prv_name {
    char text[64];
    bool given;
    bool valid; /**< It can be read as a string */
} prv_name_t;

static void prv_read_name(JSContext *ctx, int argc, JSValueConst *argv, int idx, prv_name_t *name)
{
    name->given   = dtr_api_has_arg(argc, argv, idx);
    name->valid   = false;
    name->text[0] = '\0';
    if (name->given) {
        const char *text = dtr_api_get_string(ctx, argv[idx]);

        if (text == NULL) {
            dtr_api_drop_exception(ctx);
            return;
        }
        SDL_strlcpy(name->text, text, sizeof(name->text));
        JS_FreeCString(ctx, text);
        name->valid = true;
    }
}

/** The part with the name in an argument, or -1 */
static int32_t prv_part(const dtr_scene_t *scene, const prv_name_t *name)
{
    return (scene != NULL && name->valid) ? dtr_scene_find_part(scene, name->text) : -1;
}

/** Read a whole number. One that is left out, or is none, is -1: no block, side or tile is */
static int32_t prv_whole(JSContext *ctx, int argc, JSValueConst *argv, int idx)
{
    const double val = dtr_api_opt_float(ctx, argc, argv, idx, -1.0);

    return (val > -1.0 && val < 1e6) ? (int32_t)val : -1;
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
    const dtr_scene_t *scene = prv_lit(con);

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
    scene      = prv_lit(con);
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
// scene.move(part, x, y, z, turn?), scene.show(part, on)
// ------------------------------------------------------------------

static JSValue js_scene_move(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    prv_name_t   name;
    float        move[3];
    double       turn;
    bool         valid;
    dtr_scene_t *scene;
    int32_t      part;

    (void)this_val;
    prv_read_name(ctx, argc, argv, 0, &name);
    valid = prv_floats(ctx, argc, argv, 1, 3, move);
    turn  = dtr_api_opt_float(ctx, argc, argv, 4, 0.0);
    scene = prv_current(dtr_api_get_console(ctx));
    part  = prv_part(scene, &name);
    if (part < 0 || !valid || !isfinite(turn)) {
        return JS_FALSE;
    }
    dtr_scene_move(scene, part, move, (float)fmod(turn, 6.283185307179586));
    return JS_TRUE;
}

static JSValue js_scene_show(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    prv_name_t   name;
    bool         shown;
    dtr_scene_t *scene;
    int32_t      part;

    (void)this_val;
    prv_read_name(ctx, argc, argv, 0, &name);
    shown = !dtr_api_has_arg(argc, argv, 1) || JS_ToBool(ctx, argv[1]) > 0;
    scene = prv_current(dtr_api_get_console(ctx));
    part  = prv_part(scene, &name);
    if (part < 0) {
        return JS_FALSE;
    }
    dtr_scene_show(scene, part, shown);
    return JS_TRUE;
}

// ------------------------------------------------------------------
// scene.get(x, y, z, part?), scene.set(x, y, z, block, part?),
// scene.tile(x, y, z, side, part?), scene.setTile(x, y, z, side, tile, part?),
// scene.flag(x, y, z, side, f, part?)
// ------------------------------------------------------------------

/**
 * Read the point, \p count numbers after it, and the part. Returns the scene in use, with the cell
 * at the point if there is one, or NULL
 */
static dtr_scene_t *prv_read_cell(JSContext        *ctx,
                                  int               argc,
                                  JSValueConst     *argv,
                                  int               count,
                                  int32_t          *nums,
                                  dtr_scene_cell_t *cell)
{
    prv_name_t   name;
    float        pos[3];
    bool         valid = prv_floats(ctx, argc, argv, 0, 3, pos);
    dtr_scene_t *scene;
    int32_t      part = -1;

    for (int idx = 0; idx < count; ++idx) {
        nums[idx] = prv_whole(ctx, argc, argv, 3 + idx);
    }
    prv_read_name(ctx, argc, argv, 3 + count, &name);
    SDL_zerop(cell);
    scene = prv_current(dtr_api_get_console(ctx));
    if (scene == NULL || !valid) {
        return NULL;
    }
    if (name.given) {
        part = prv_part(scene, &name);
        if (part < 0) {
            return NULL;
        }
    }
    *cell = dtr_scene_cell_at(scene, pos, part);
    return scene;
}

/** A side, or DTR_SIDE_COUNT if it is not one */
static uint8_t prv_side(int32_t side)
{
    return (side >= 0 && side < DTR_SIDE_COUNT) ? (uint8_t)side : (uint8_t)DTR_SIDE_COUNT;
}

static JSValue js_scene_get(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_scene_cell_t cell;

    (void)this_val;
    (void)prv_read_cell(ctx, argc, argv, 0, NULL, &cell);
    return JS_NewInt32(ctx, cell.block);
}

static JSValue js_scene_set(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_scene_cell_t cell;
    int32_t          block;
    dtr_scene_t     *scene;

    (void)this_val;
    scene = prv_read_cell(ctx, argc, argv, 1, &block, &cell);
    return JS_NewBool(ctx, scene != NULL && dtr_scene_set_cell(scene, &cell, block));
}

static JSValue js_scene_tile(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_scene_cell_t cell;
    int32_t          side;
    dtr_scene_t     *scene;

    (void)this_val;
    scene = prv_read_cell(ctx, argc, argv, 1, &side, &cell);
    return JS_NewInt32(ctx,
                       (scene == NULL) ? 0 : dtr_scene_cell_tile(scene, &cell, prv_side(side)));
}

static JSValue
js_scene_set_tile(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_scene_cell_t cell;
    int32_t          nums[2];
    dtr_scene_t     *scene;

    (void)this_val;
    scene = prv_read_cell(ctx, argc, argv, 2, nums, &cell);
    return JS_NewBool(
        ctx,
        scene != NULL && nums[1] >= 0 && nums[1] <= CONSOLE_MAX_SPRITES &&
            dtr_scene_set_cell_tile(scene, &cell, prv_side(nums[0]), (uint16_t)nums[1]));
}

static JSValue js_scene_flag(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_scene_cell_t cell;
    int32_t          nums[2];
    dtr_scene_t     *scene;
    int32_t          tile;

    (void)this_val;
    scene = prv_read_cell(ctx, argc, argv, 2, nums, &cell);
    tile  = (scene == NULL) ? 0 : dtr_scene_cell_tile(scene, &cell, prv_side(nums[0]));
    return JS_NewBool(
        ctx, tile > 0 && dtr_gfx_fget_bit(dtr_api_get_console(ctx)->graphics, tile - 1, nums[1]));
}

// ------------------------------------------------------------------
// scene.hits(x, y, z, w, h, d, flag)
// ------------------------------------------------------------------

/** The bit of a flag, or 0 if there is none with the number */
static uint16_t prv_mask(int32_t flag)
{
    return (flag >= 0 && flag < 16) ? (uint16_t)(1u << (uint32_t)flag) : 0;
}

static JSValue js_scene_hits(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con = dtr_api_get_console(ctx);
    float                num[6];
    bool                 valid   = prv_floats(ctx, argc, argv, 0, 6, num);
    const uint16_t       mask    = prv_mask(dtr_api_opt_int(ctx, argc, argv, 6, 0));
    const float          size[3] = {fmaxf(num[3], 0.0f), fmaxf(num[4], 0.0f), fmaxf(num[5], 0.0f)};
    const float          mid[3]  = {num[0], num[1] + (size[1] * 0.5f), num[2]};
    const dtr_scene_t   *scene   = prv_current(con);

    (void)this_val;
    return JS_NewBool(ctx,
                      scene != NULL && valid &&
                          dtr_scene_hits(scene, mid, size, con->graphics->sheet.flags, mask));
}

// ------------------------------------------------------------------
// scene.ray(x, y, z, dx, dy, dz, far?, flag?), scene.pick(sx, sy)
// ------------------------------------------------------------------

static void prv_def_float(JSContext *ctx, JSValueConst obj, const char *key, float val)
{
    dtr_api_def_str(ctx, obj, key, JS_NewFloat64(ctx, (double)val));
}

static JSValue
prv_hit_to_js(JSContext *ctx, const dtr_scene_t *scene, const dtr_scene_hit_t *hit, float dist)
{
    const bool loose = hit->side == DTR_SIDE_COUNT;
    JSValue    obj   = JS_NewObject(ctx);

    prv_def_float(ctx, obj, "x", hit->pos[0]);
    prv_def_float(ctx, obj, "y", hit->pos[1]);
    prv_def_float(ctx, obj, "z", hit->pos[2]);
    prv_def_float(ctx, obj, "dist", dist);
    prv_def_float(ctx, obj, "nx", hit->normal[0]);
    prv_def_float(ctx, obj, "ny", hit->normal[1]);
    prv_def_float(ctx, obj, "nz", hit->normal[2]);
    prv_def_float(ctx, obj, "cx", hit->cell[0]);
    prv_def_float(ctx, obj, "cy", hit->cell[1]);
    prv_def_float(ctx, obj, "cz", hit->cell[2]);
    dtr_api_def_str(ctx, obj, "side", JS_NewInt32(ctx, loose ? -1 : hit->side));
    dtr_api_def_str(ctx, obj, "tile", JS_NewInt32(ctx, hit->face->tile));
    dtr_api_def_str(ctx, obj, "part", JS_NewString(ctx, scene->parts[hit->stand->part].name));
    return obj;
}

static JSValue js_scene_ray(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con = dtr_api_get_console(ctx);
    float                pos[3];
    float                way[3];
    bool                 valid   = prv_floats(ctx, argc, argv, 0, 3, pos);
    bool                 aimed   = prv_floats(ctx, argc, argv, 3, 3, way);
    double               far     = dtr_api_opt_float(ctx, argc, argv, 6, 1e5);
    const int32_t        flag    = dtr_api_opt_int(ctx, argc, argv, 7, 0);
    dtr_scene_through_t  through = {0};
    const dtr_scene_t   *scene   = prv_current(con);
    const float          len     = sqrtf((way[0] * way[0]) + (way[1] * way[1]) + (way[2] * way[2]));
    dtr_scene_hit_t      hit;

    (void)this_val;
    if (scene == NULL || !valid || !aimed || !(len > 1e-9f) || !(far >= 0.0)) {
        return JS_UNDEFINED;
    }
    for (int32_t axis = 0; axis < 3; ++axis) {
        way[axis] /= len;
    }
    if (dtr_api_has_arg(argc, argv, 7)) {
        through.flags = con->graphics->sheet.flags;
        through.mask  = prv_mask(flag);
    }
    if (!dtr_scene_ray(scene, pos, way, 0.0f, (float)fmin(far, 1e5), &through, &hit)) {
        return JS_UNDEFINED;
    }
    return prv_hit_to_js(ctx, scene, &hit, hit.dist);
}

static JSValue js_scene_pick(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con   = dtr_api_get_console(ctx);
    const int32_t        x     = dtr_api_opt_pixel(ctx, argc, argv, 0, 0);
    const int32_t        y     = dtr_api_opt_pixel(ctx, argc, argv, 1, 0);
    const dtr_scene_t   *scene = prv_current(con);
    dtr_scene_hit_t      hit;
    float                sum = 0.0f;

    (void)this_val;
    if (scene == NULL || con->scene_view == NULL ||
        !dtr_scene_pick(scene, con->scene_view, con->graphics, x, y, &hit)) {
        return JS_UNDEFINED;
    }
    for (int32_t axis = 0; axis < 3; ++axis) {
        const float way = hit.pos[axis] - con->scene_view->eye[axis];

        sum += way * way;
    }
    return prv_hit_to_js(ctx, scene, &hit, sqrtf(sum));
}

// ------------------------------------------------------------------
// scene.project(x, y, z)
// ------------------------------------------------------------------

static JSValue js_scene_project(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con = dtr_api_get_console(ctx);
    float                pos[3];
    const bool           valid = prv_floats(ctx, argc, argv, 0, 3, pos);
    float                out[3];
    JSValue              obj;

    (void)this_val;
    if (!valid || con->scene_view == NULL || !dtr_scene_project(con->scene_view, pos, out)) {
        return JS_UNDEFINED;
    }
    obj = JS_NewObject(ctx);
    prv_def_float(ctx, obj, "x", out[0]);
    prv_def_float(ctx, obj, "y", out[1]);
    prv_def_float(ctx, obj, "scale", out[2]);
    return obj;
}

// ------------------------------------------------------------------
// scene.objects(name?), scene.object(name), scene.objectsWith(prop, value?)
// ------------------------------------------------------------------

/** The scene in use, built or not: what is asked of it does not need its faces */
static const dtr_scene_t *prv_unbuilt(const dtr_cart_t *cart)
{
    return (cart->current_scene >= 0 && cart->current_scene < cart->scene_count) ?
               cart->scenes[cart->current_scene] :
               NULL;
}

static JSValue prv_object_to_js(JSContext *ctx, const dtr_scene_object_t *obj)
{
    JSValue out = JS_NewObject(ctx);

    dtr_api_def_str(ctx, out, "name", JS_NewString(ctx, obj->name));
    dtr_api_def_str(ctx, out, "type", JS_NewString(ctx, obj->type));
    prv_def_float(ctx, out, "x", obj->pos[0]);
    prv_def_float(ctx, out, "y", obj->pos[1]);
    prv_def_float(ctx, out, "z", obj->pos[2]);
    dtr_api_def_str(ctx, out, "tile", JS_NewInt32(ctx, obj->tile));
    dtr_api_def_str(ctx, out, "w", JS_NewInt32(ctx, obj->wid));
    dtr_api_def_str(ctx, out, "h", JS_NewInt32(ctx, obj->hgt));
    prv_def_float(ctx, out, "light", obj->light);
    prv_def_float(ctx, out, "tint", obj->tint);
    prv_def_float(ctx, out, "reach", obj->reach);
    prv_def_float(ctx, out, "lightY", obj->light_y);
    dtr_api_def_str(ctx, out, "props", dtr_api_object_props(ctx, obj->props));
    return out;
}

static JSValue js_scene_objects(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    prv_name_t         name;
    const dtr_scene_t *scene;
    JSValue            arr  = JS_NewArray(ctx);
    uint32_t           used = 0;

    (void)this_val;
    prv_read_name(ctx, argc, argv, 0, &name);
    scene = prv_unbuilt(dtr_api_get_console(ctx)->cart);
    for (int32_t idx = 0; scene != NULL && idx < scene->object_count; ++idx) {
        if (!name.given || (name.valid && SDL_strcmp(scene->objects[idx].name, name.text) == 0)) {
            dtr_api_def_idx(ctx, arr, used, prv_object_to_js(ctx, &scene->objects[idx]));
            ++used;
        }
    }
    return arr;
}

static JSValue js_scene_object(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    prv_name_t         name;
    const dtr_scene_t *scene;

    (void)this_val;
    prv_read_name(ctx, argc, argv, 0, &name);
    scene = prv_unbuilt(dtr_api_get_console(ctx)->cart);
    for (int32_t idx = 0; scene != NULL && name.valid && idx < scene->object_count; ++idx) {
        if (SDL_strcmp(scene->objects[idx].name, name.text) == 0) {
            return prv_object_to_js(ctx, &scene->objects[idx]);
        }
    }
    return JS_UNDEFINED;
}

static JSValue
js_scene_objects_with(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char        *prop;
    const dtr_scene_t *scene;
    JSValue           *cands;
    bool              *direct;
    int32_t            count = 0;
    JSValue            arr;

    (void)this_val;
    if (!dtr_api_has_arg(argc, argv, 0)) {
        return JS_NewArray(ctx);
    }
    prop = dtr_api_get_string(ctx, argv[0]);
    if (prop == NULL) {
        dtr_api_drop_exception(ctx);
        return JS_NewArray(ctx);
    }
    scene = prv_unbuilt(dtr_api_get_console(ctx)->cart);
    if (scene == NULL || scene->object_count == 0) {
        JS_FreeCString(ctx, prop);
        return JS_NewArray(ctx);
    }
    cands  = DTR_CALLOC((size_t)scene->object_count, sizeof(*cands));
    direct = DTR_CALLOC((size_t)scene->object_count, sizeof(*direct));
    if (cands == NULL || direct == NULL) {
        DTR_FREE(cands);
        DTR_FREE(direct);
        JS_FreeCString(ctx, prop);
        return JS_ThrowOutOfMemory(ctx);
    }
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        const dtr_scene_object_t *obj = &scene->objects[idx];
        const bool typed = !dtr_api_has_arg(argc, argv, 1) && SDL_strcmp(obj->type, prop) == 0;

        if (typed || JS_IsObject(obj->props)) {
            cands[count]  = prv_object_to_js(ctx, obj);
            direct[count] = typed;
            ++count;
        }
    }
    // Cart code can run from here on: the scene may be gone
    arr = dtr_api_objects_with(
        ctx, cands, direct, count, prop, dtr_api_has_arg(argc, argv, 1) ? argv[1] : JS_UNDEFINED);
    JS_FreeCString(ctx, prop);
    DTR_FREE(cands);
    DTR_FREE(direct);
    return arr;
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
    JS_CFUNC_DEF("move", 5, js_scene_move),
    JS_CFUNC_DEF("show", 2, js_scene_show),
    JS_CFUNC_DEF("get", 4, js_scene_get),
    JS_CFUNC_DEF("set", 5, js_scene_set),
    JS_CFUNC_DEF("tile", 5, js_scene_tile),
    JS_CFUNC_DEF("setTile", 6, js_scene_set_tile),
    JS_CFUNC_DEF("flag", 6, js_scene_flag),
    JS_CFUNC_DEF("hits", 7, js_scene_hits),
    JS_CFUNC_DEF("ray", 8, js_scene_ray),
    JS_CFUNC_DEF("pick", 2, js_scene_pick),
    JS_CFUNC_DEF("project", 3, js_scene_project),
    JS_CFUNC_DEF("objects", 1, js_scene_objects),
    JS_CFUNC_DEF("object", 1, js_scene_object),
    JS_CFUNC_DEF("objectsWith", 2, js_scene_objects_with),
};

void dtr_scene_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_scene_funcs, countof(js_scene_funcs));
    JS_SetPropertyStr(ctx, ns, "RIGHT", JS_NewInt32(ctx, DTR_SIDE_RIGHT));
    JS_SetPropertyStr(ctx, ns, "LEFT", JS_NewInt32(ctx, DTR_SIDE_LEFT));
    JS_SetPropertyStr(ctx, ns, "TOP", JS_NewInt32(ctx, DTR_SIDE_TOP));
    JS_SetPropertyStr(ctx, ns, "BOTTOM", JS_NewInt32(ctx, DTR_SIDE_BOTTOM));
    JS_SetPropertyStr(ctx, ns, "FRONT", JS_NewInt32(ctx, DTR_SIDE_FRONT));
    JS_SetPropertyStr(ctx, ns, "BACK", JS_NewInt32(ctx, DTR_SIDE_BACK));
    JS_SetPropertyStr(ctx, global, "scene", ns);
}
