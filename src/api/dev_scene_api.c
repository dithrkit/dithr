/**
 * \file            dev_scene_api.c
 * \brief           JS dev namespace — what the editor does to the project's 3D scenes
 *
 * All of them but those for files are about the scene in use. As in scene_api.c, a binding reads
 * its arguments before it looks up the scene.
 */

#include "../cart.h"
#include "../cart_fs.h"
#include "../json_read.h"
#include "../scene.h"
#include "../scene_json.h"
#include "api_common.h"

#include <math.h>

#if DEV_BUILD

/** The scene in a slot of the project, or NULL */
static dtr_scene_t *prv_scene_at(const dtr_cart_t *cart, int32_t slot)
{
    return (slot >= 0 && slot < cart->scene_count) ? cart->scenes[slot] : NULL;
}

/** The scene in use, built, or NULL */
static dtr_scene_t *prv_scene(JSContext *ctx)
{
    const dtr_console_t      *con   = dtr_api_get_console(ctx);
    const dtr_sprite_sheet_t *sheet = &con->graphics->sheet;

    return dtr_cart_scene(con->cart,
                          (sheet->pixels != NULL) ? sheet->tile_w : con->cart->sprites.tile_w,
                          (sheet->pixels != NULL) ? sheet->tile_h : con->cart->sprites.tile_h);
}

/** Read whole numbers from \p idx on. What is left out is -1, which is no cell, part or size */
static void prv_ints(JSContext *ctx, int argc, JSValueConst *argv, int idx, int count, int32_t *out)
{
    for (int at = 0; at < count; ++at) {
        out[at] = dtr_api_opt_int(ctx, argc, argv, idx + at, -1);
    }
}

/** Read points from \p idx on. false if a number is not finite, or further than any scene goes */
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

static void prv_def_int(JSContext *ctx, JSValueConst obj, const char *key, int32_t num)
{
    dtr_api_def_str(ctx, obj, key, JS_NewInt32(ctx, num));
}

static JSValue prv_list_to_js(JSContext *ctx, const uint16_t *nums, int32_t count)
{
    JSValue arr = JS_NewArray(ctx);

    for (int32_t idx = 0; idx < count; ++idx) {
        dtr_api_def_idx(ctx, arr, (uint32_t)idx, JS_NewInt32(ctx, nums[idx]));
    }
    return arr;
}

/** Read a list of up to \p most numbers. How many there are, or -1 if it is not one */
static int32_t prv_read_list(JSContext *ctx, JSValueConst list, uint16_t *out, int32_t most)
{
    int64_t len = -1;

    if (!JS_IsArray(list) || JS_GetLength(ctx, list, &len) < 0 || len > most) {
        dtr_api_drop_exception(ctx);
        return -1;
    }
    for (int32_t idx = 0; idx < (int32_t)len; ++idx) {
        JSValue item = JS_GetPropertyUint32(ctx, list, (uint32_t)idx);
        int32_t num  = -1;

        if (JS_ToInt32(ctx, &num, item) < 0) {
            dtr_api_drop_exception(ctx);
        }
        JS_FreeValue(ctx, item);
        if (num < 0 || num > UINT16_MAX) {
            return -1;
        }
        out[idx] = (uint16_t)num;
    }
    return (int32_t)len;
}

// ------------------------------------------------------------------
// Files: dev.loadScene(path, slot?), dev.removeScene(slot), dev.saveScene(path, slot?),
// dev.sceneSlots(), dev.sceneSlot(slot?), dev.nameScene(name)
// ------------------------------------------------------------------

// Replace the scene in a slot (the first) with the project file
static JSValue
js_dev_load_scene(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t slot = dtr_api_opt_int(ctx, argc, argv, 1, 0);
    const char   *path = (argc >= 1) ? dtr_api_get_string(ctx, argv[0]) : NULL;
    bool          loaded;

    (void)this_val;
    if (path == NULL) {
        return (argc >= 1) ? JS_EXCEPTION : JS_FALSE;
    }
    loaded = dtr_console_reload_scene(dtr_api_get_console(ctx), path, slot);
    JS_FreeCString(ctx, path);
    return JS_NewBool(ctx, loaded);
}

// Take a scene out of the project, the ones after it moving down a slot
static JSValue
js_dev_remove_scene(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t slot = dtr_api_opt_int(ctx, argc, argv, 0, -1);

    (void)this_val;
    return JS_NewBool(ctx, dtr_console_remove_scene(dtr_api_get_console(ctx), slot));
}

// Write the scene in a slot (the one in use) to a project file
static JSValue
js_dev_save_scene(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t  *cart  = dtr_api_get_console(ctx)->cart;
    const int32_t      slot  = dtr_api_opt_int(ctx, argc, argv, 1, cart->current_scene);
    const char        *path  = (argc >= 1) ? dtr_api_get_string(ctx, argv[0]) : NULL;
    const dtr_scene_t *scene = prv_scene_at(cart, slot);
    char              *text;
    size_t             len;
    JSValue            res = JS_FALSE;

    (void)this_val;
    if (path == NULL) {
        return (argc >= 1) ? JS_EXCEPTION : JS_FALSE;
    }
    text = (scene != NULL) ? dtr_scene_json_write(ctx, scene, &len) : NULL;
    if (text != NULL) {
        res = dtr_api_save_file(ctx, "saveScene", path, text, len);
        DTR_FREE(text);
    }
    JS_FreeCString(ctx, path);
    return res;
}

// The name of the scene in each slot, and null for a slot whose file did not load
static JSValue
js_dev_scene_slots(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t *cart = dtr_api_get_console(ctx)->cart;
    JSValue           arr  = JS_NewArray(ctx);

    (void)this_val;
    (void)argc;
    (void)argv;
    for (int32_t idx = 0; idx < cart->scene_count; ++idx) {
        const dtr_scene_t *scene = cart->scenes[idx];

        dtr_api_def_idx(
            ctx, arr, (uint32_t)idx, (scene == NULL) ? JS_NULL : JS_NewString(ctx, scene->name));
    }
    return arr;
}

// Use the scene in a slot, if one is given. Gives back the slot of the one in use, -1 for none
static JSValue
js_dev_scene_slot(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_cart_t   *cart = dtr_api_get_console(ctx)->cart;
    const int32_t slot = dtr_api_opt_int(ctx, argc, argv, 0, -1);

    (void)this_val;
    if (prv_scene_at(cart, slot) != NULL) {
        cart->current_scene = slot;
    }
    return JS_NewInt32(
        ctx, (prv_scene_at(cart, cart->current_scene) != NULL) ? cart->current_scene : -1);
}

// Give the scene in use another name; false if it can't have it
static JSValue
js_dev_name_scene(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t *cart = dtr_api_get_console(ctx)->cart;
    const char       *name = (argc >= 1) ? dtr_api_get_string(ctx, argv[0]) : NULL;
    dtr_scene_t      *scene;
    bool              done;

    (void)this_val;
    if (name == NULL) {
        return (argc >= 1) ? JS_EXCEPTION : JS_FALSE;
    }
    scene = prv_scene_at(cart, cart->current_scene);
    done  = scene != NULL && dtr_scene_rename(scene, name);
    JS_FreeCString(ctx, name);
    return JS_NewBool(ctx, done);
}

// ------------------------------------------------------------------
// dev.sceneParts(), dev.resizeScenePart(part, w, h, d, force?), dev.setScenePart(part, name,
// places, pivot?), dev.scenePartText(part), dev.addScenePart(text, at?, name?),
// dev.removeScenePart(part)
// ------------------------------------------------------------------

/** The places of a part, each as [x, y, z, turn] */
static JSValue prv_places_to_js(JSContext *ctx, const dtr_scene_part_t *part)
{
    JSValue arr = JS_NewArray(ctx);

    for (int32_t idx = 0; idx < part->place_count; ++idx) {
        const dtr_scene_place_t *place   = &part->places[idx];
        const uint16_t           nums[4] = {
            (uint16_t)place->pos[0], (uint16_t)place->pos[1], (uint16_t)place->pos[2], place->turn};

        dtr_api_def_idx(ctx, arr, (uint32_t)idx, prv_list_to_js(ctx, nums, 4));
    }
    return arr;
}

/** Read places as prv_places_to_js gives them, to be freed. NULL if they are not that */
static dtr_scene_place_t *prv_read_places(JSContext *ctx, JSValueConst list, int32_t *count)
{
    dtr_scene_place_t *places;
    int64_t            len   = -1;
    bool               valid = true;

    if (!JS_IsArray(list) || JS_GetLength(ctx, list, &len) < 0 || len > DTR_SCENE_MAX_PLACES) {
        dtr_api_drop_exception(ctx);
        return NULL;
    }
    places = DTR_CALLOC((size_t)len + 1, sizeof(*places));
    for (int32_t idx = 0; places != NULL && idx < (int32_t)len && valid; ++idx) {
        JSValue  item    = JS_GetPropertyUint32(ctx, list, (uint32_t)idx);
        uint16_t nums[4] = {0};

        valid = prv_read_list(ctx, item, nums, 4) == 4 && nums[3] < 4;
        JS_FreeValue(ctx, item);
        for (int32_t axis = 0; axis < 3 && valid; ++axis) {
            valid                 = nums[axis] <= CONSOLE_MAX_SCENE_SIDE;
            places[idx].pos[axis] = (int16_t)nums[axis];
        }
        places[idx].turn = (uint8_t)nums[3];
    }
    if (!valid) {
        DTR_FREE(places);
        return NULL;
    }
    *count = (int32_t)len;
    return places;
}

/** What a part turns about, as [x, z]: null for its middle */
static JSValue prv_pivot_to_js(JSContext *ctx, const dtr_scene_part_t *part)
{
    JSValue arr = JS_NewArray(ctx);

    for (uint32_t idx = 0; idx < 2; ++idx) {
        dtr_api_def_idx(ctx,
                        arr,
                        idx,
                        part->pivot_own[idx] ? JS_NewFloat64(ctx, (double)part->pivot[idx]) :
                                               JS_NULL);
    }
    return arr;
}

/** Read what prv_pivot_to_js gives, NAN for the middle. false if it is not that */
static bool prv_read_pivot(JSContext *ctx, JSValueConst list, float out[2])
{
    bool valid = JS_IsArray(list);

    for (uint32_t idx = 0; idx < 2 && valid; ++idx) {
        JSValue item = JS_GetPropertyUint32(ctx, list, idx);
        double  num  = 0.0;

        out[idx] = NAN;
        if (!JS_IsNull(item)) {
            valid    = JS_IsNumber(item) && JS_ToFloat64(ctx, &num, item) == 0 &&
                       fabs(num) <= (double)DTR_SCENE_MAX_DIST;
            out[idx] = valid ? (float)num : NAN;
        }
        JS_FreeValue(ctx, item);
    }
    return valid;
}

static JSValue prv_part_to_js(JSContext *ctx, const dtr_scene_t *scene, int32_t part)
{
    static const char *const LOWS[3]  = {"left", "bottom", "back"};
    static const char *const HIGHS[3] = {"right", "top", "front"};
    const dtr_scene_part_t  *what     = &scene->parts[part];
    JSValue                  obj      = JS_NewObject(ctx);
    bool                     first    = true;
    float                    low[3]   = {0.0f, 0.0f, 0.0f};
    float                    high[3]  = {0.0f, 0.0f, 0.0f};

    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        const dtr_scene_stand_t *stand = &scene->stands[idx];

        if (stand->part != part) {
            continue;
        }
        for (int32_t axis = 0; axis < 3; ++axis) {
            low[axis]  = first ? stand->low[axis] : fminf(low[axis], stand->low[axis]);
            high[axis] = first ? stand->high[axis] : fmaxf(high[axis], stand->high[axis]);
        }
        first = false;
    }
    dtr_api_def_str(ctx, obj, "name", JS_NewString(ctx, what->name));
    prv_def_int(ctx, obj, "w", what->size[0]);
    prv_def_int(ctx, obj, "h", what->size[1]);
    prv_def_int(ctx, obj, "d", what->size[2]);
    prv_def_int(ctx, obj, "faces", what->quad_count);
    dtr_api_def_str(ctx, obj, "places", prv_places_to_js(ctx, what));
    dtr_api_def_str(ctx, obj, "pivot", prv_pivot_to_js(ctx, what));
    dtr_api_def_str(ctx, obj, "hidden", JS_NewBool(ctx, what->hidden));
    for (int32_t axis = 0; axis < 3; ++axis) {
        dtr_api_def_str(ctx, obj, LOWS[axis], JS_NewFloat64(ctx, (double)low[axis]));
        dtr_api_def_str(ctx, obj, HIGHS[axis], JS_NewFloat64(ctx, (double)high[axis]));
    }
    return obj;
}

static JSValue
js_dev_scene_parts(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_scene_t *scene = prv_scene(ctx);
    JSValue            arr   = JS_NewArray(ctx);

    (void)this_val;
    (void)argc;
    (void)argv;
    for (int32_t idx = 0; scene != NULL && idx < scene->part_count; ++idx) {
        dtr_api_def_idx(ctx, arr, (uint32_t)idx, prv_part_to_js(ctx, scene, idx));
    }
    return arr;
}

/*
 * Give a part another size: 0 when it has it, -1 when it can't, and otherwise how many of its
 * cells would be lost, with nothing changed unless `force` is true
 */
static JSValue
js_dev_resize_scene_part(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const bool   force = argc >= 5 && JS_ToBool(ctx, argv[4]) > 0;
    int32_t      nums[4];
    int32_t      lost;
    dtr_scene_t *scene;

    (void)this_val;
    prv_ints(ctx, argc, argv, 0, 4, nums);
    scene = prv_scene(ctx);
    if (scene == NULL || nums[0] < 0 || nums[0] >= scene->part_count) {
        return JS_NewInt32(ctx, -1);
    }
    lost = force ? 0 : dtr_scene_cells_beyond(scene, nums[0], &nums[1]);
    if (lost == 0 && !dtr_scene_resize_part(scene, nums[0], &nums[1])) {
        lost = -1;
    }
    return JS_NewInt32(ctx, lost);
}

// Give a part a name, the places it stands at and, if it is given, what it turns about; false, with
// nothing changed, if it can't have them
static JSValue
js_dev_set_scene_part(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t      part   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    const char        *name   = (argc >= 3) ? dtr_api_get_string(ctx, argv[1]) : NULL;
    int32_t            count  = 0;
    dtr_scene_place_t *places = NULL;
    dtr_scene_t       *scene;
    const bool         turns = argc >= 4 && !JS_IsUndefined(argv[3]);
    float              pivot[2];
    bool               valid;
    bool               done = false;

    (void)this_val;
    if (name == NULL) {
        return (argc >= 3) ? JS_EXCEPTION : JS_FALSE;
    }
    places = prv_read_places(ctx, argv[2], &count);
    valid  = !turns || prv_read_pivot(ctx, argv[3], pivot);
    scene  = prv_scene(ctx);
    if (valid && scene != NULL && places != NULL && part >= 0 && part < scene->part_count) {
        char was[sizeof(scene->parts[part].name)];

        SDL_strlcpy(was, scene->parts[part].name, sizeof(was));
        done = dtr_scene_name_part(scene, part, name);
        if (done && !dtr_scene_place_part(scene, part, places, count)) {
            done = false;
            (void)dtr_scene_name_part(scene, part, was);
        }
        if (done && turns) {
            (void)dtr_scene_pivot_part(scene, part, pivot);
        }
    }
    DTR_FREE(places);
    JS_FreeCString(ctx, name);
    return JS_NewBool(ctx, done);
}

// All of a part as text, for addScenePart of the same scene; null if there is none
static JSValue
js_dev_scene_part_text(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t      part  = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    const dtr_scene_t *scene = prv_scene(ctx);
    char              *text;
    size_t             len;
    JSValue            res;

    (void)this_val;
    if (scene == NULL || part < 0 || part >= scene->part_count) {
        return JS_NULL;
    }
    text = dtr_scene_json_write_part(ctx, scene, part, &len);
    res  = (text != NULL) ? JS_NewStringLen(ctx, text, len) : JS_NULL;
    DTR_FREE(text);
    return res;
}

// Add a part, before the one with a number or after all. Gives its number, -1 if it can't be
static JSValue
js_dev_add_scene_part(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t dest  = dtr_api_opt_int(ctx, argc, argv, 1, -1);
    const bool    named = argc >= 3 && !JS_IsUndefined(argv[2]);
    const char   *text  = (argc >= 1) ? dtr_api_get_string(ctx, argv[0]) : NULL;
    const char   *name  = (text != NULL && named) ? dtr_api_get_string(ctx, argv[2]) : NULL;
    int32_t       part  = -1;
    dtr_scene_t  *scene;

    (void)this_val;
    if (text == NULL || (named && name == NULL)) {
        JS_FreeCString(ctx, text);
        return (argc >= 1) ? JS_EXCEPTION : JS_NewInt32(ctx, -1);
    }
    scene = prv_scene(ctx);
    if (scene != NULL && dtr_scene_json_add_part(ctx, scene, text, SDL_strlen(text), name)) {
        part = scene->part_count - 1;
        if (dest >= 0 && dest < part) {
            dtr_scene_order_part(scene, part, dest);
            part = dest;
        }
    }
    JS_FreeCString(ctx, text);
    JS_FreeCString(ctx, name);
    return JS_NewInt32(ctx, part);
}

static JSValue
js_dev_remove_scene_part(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t part  = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    dtr_scene_t  *scene = prv_scene(ctx);

    (void)this_val;
    if (scene == NULL || part < 0 || part >= scene->part_count) {
        return JS_FALSE;
    }
    dtr_scene_remove_part(scene, part);
    return JS_TRUE;
}

// ------------------------------------------------------------------
// dev.addSceneObject(at?), dev.removeSceneObject(id): scene.setObject does the rest
// ------------------------------------------------------------------

// Add an object with nothing but its place in the list. Gives its id, -1 if there are too many
static JSValue
js_dev_add_scene_object(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t      dest  = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    dtr_scene_t *scene = prv_scene(ctx);

    (void)this_val;
    if (scene == NULL) {
        return JS_NewInt32(ctx, -1);
    }
    dest = (dest < 0 || dest > scene->object_count) ? scene->object_count : dest;
    return JS_NewInt32(ctx, dtr_scene_add_object(scene, dest) ? dest : -1);
}

static JSValue
js_dev_remove_scene_object(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t idx   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    dtr_scene_t  *scene = prv_scene(ctx);

    (void)this_val;
    if (scene == NULL || idx < 0 || idx >= scene->object_count) {
        return JS_FALSE;
    }
    dtr_scene_remove_object(scene, ctx, idx);
    return JS_TRUE;
}

// ------------------------------------------------------------------
// dev.sceneCell(x, y, z, part?), dev.setSceneCell(part, x, y, z, blocks),
// dev.sceneBox(part, x, y, z, w, h, d), dev.setSceneBox(part, x, y, z, w, h, d, cells, halves?),
// dev.sceneBlock(shape, tiles, turn?), dev.sceneBlockAt(block, turn?)
// ------------------------------------------------------------------

/*
 * The cell at a point of the scene, of a part by its number or else as dtr_scene_cell_at finds it:
 * { part, x, y, z, half, corner, turn, blocks }, or null
 */
static JSValue
js_dev_scene_cell(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    float              pos[3];
    const bool         valid = prv_floats(ctx, argc, argv, 0, 3, pos);
    const int32_t      part  = dtr_api_opt_int(ctx, argc, argv, 3, -1);
    const dtr_scene_t *scene = prv_scene(ctx);
    dtr_scene_cell_t   cell;
    uint16_t           blocks[DTR_SCENE_CELL_BLOCKS];
    int32_t            count;
    JSValue            obj;

    (void)this_val;
    if (scene == NULL || !valid) {
        return JS_NULL;
    }
    cell = dtr_scene_cell_at(scene, pos, part);
    if (cell.stand == NULL) {
        return JS_NULL;
    }
    count = dtr_scene_read_cell(scene, cell.stand->part, cell.pos, blocks);
    obj   = JS_NewObject(ctx);
    prv_def_int(ctx, obj, "part", cell.stand->part);
    prv_def_int(ctx, obj, "x", cell.pos[0]);
    prv_def_int(ctx, obj, "y", cell.pos[1]);
    prv_def_int(ctx, obj, "z", cell.pos[2]);
    prv_def_int(ctx, obj, "half", cell.half);
    prv_def_int(ctx, obj, "corner", cell.corner);
    prv_def_int(ctx, obj, "turn", (int32_t)dtr_scene_stand_turns(cell.stand));
    dtr_api_def_str(ctx, obj, "blocks", prv_list_to_js(ctx, blocks, count));
    return obj;
}

// Put blocks in a cell of a part: the one of it, or those of its eight half-size cubes
static JSValue
js_dev_set_scene_cell(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t      nums[4];
    uint16_t     blocks[DTR_SCENE_CELL_BLOCKS];
    int32_t      count;
    dtr_scene_t *scene;

    (void)this_val;
    prv_ints(ctx, argc, argv, 0, 4, nums);
    count = (argc >= 5) ? prv_read_list(ctx, argv[4], blocks, DTR_SCENE_CELL_BLOCKS) : -1;
    scene = prv_scene(ctx);
    return JS_NewBool(ctx,
                      scene != NULL && count > 0 &&
                          dtr_scene_write_cell(scene, nums[0], &nums[1], blocks, count));
}

/** Numbers as a typed array */
static JSValue prv_nums_to_js(JSContext *ctx, const void *nums, size_t bytes, JSTypedArrayEnum type)
{
    static const uint8_t NONE[1] = {0};
    JSValue              buf;
    JSValue              arr;

    buf = JS_NewArrayBufferCopy(ctx, (nums == NULL) ? NONE : (const uint8_t *)nums, bytes);
    if (JS_IsException(buf)) {
        return buf;
    }
    arr = JS_NewTypedArray(ctx, 1, (JSValueConst *)&buf, type);
    JS_FreeValue(ctx, buf);
    return arr;
}

/** Copy the numbers of a typed array, which are to be freed. NULL if it is empty */
static void *prv_read_nums(JSContext *ctx, JSValueConst arr, size_t *out_len)
{
    const uint8_t *bytes;
    void          *nums = NULL;
    size_t         off  = 0;
    size_t         len  = 0;
    size_t         most = 0;
    JSValue        buf;

    *out_len = 0;
    buf      = JS_GetTypedArrayBuffer(ctx, arr, &off, &len, NULL);
    if (JS_IsException(buf)) {
        dtr_api_drop_exception(ctx);
        return NULL;
    }
    bytes = JS_GetArrayBuffer(ctx, &most, buf);
    if (bytes != NULL && len > 0 && off <= most && len <= most - off) {
        nums = DTR_MALLOC(len);
    }
    if (nums != NULL) {
        SDL_memcpy(nums, bytes + off, len);
        *out_len = len;
    }
    JS_FreeValue(ctx, buf);
    return nums;
}

/** Blocks as a Uint16Array */
static JSValue prv_blocks_to_js(JSContext *ctx, const uint16_t *nums, size_t count)
{
    return prv_nums_to_js(ctx, nums, count * sizeof(*nums), JS_TYPED_ARRAY_UINT16);
}

/** Copy the numbers of a Uint16Array, which are to be freed. NULL if it is not one, or is empty */
static uint16_t *prv_read_blocks(JSContext *ctx, JSValueConst arr, size_t *count)
{
    size_t    len = 0;
    uint16_t *nums;

    *count = 0;
    if (JS_GetTypedArrayType(arr) != JS_TYPED_ARRAY_UINT16) {
        return NULL;
    }
    nums   = prv_read_nums(ctx, arr, &len);
    *count = len / sizeof(*nums);
    return nums;
}

/** The box that arguments give from \p idx on: its lowest corner, and how many cells it has each
 * way */
static dtr_scene_box_t prv_read_box(JSContext *ctx, int argc, JSValueConst *argv, int idx)
{
    dtr_scene_box_t box;
    int32_t         nums[6];

    prv_ints(ctx, argc, argv, idx, 6, nums);
    for (int32_t axis = 0; axis < 3; ++axis) {
        // No part is as large: what is past it is refused, and does not overflow here
        box.low[axis]  = SDL_clamp(nums[axis], -1, INT16_MAX);
        box.high[axis] = box.low[axis] + SDL_clamp(nums[axis + 3], 0, INT16_MAX);
    }
    return box;
}

/*
 * dev.sceneBox(part, x, y, z, w, h, d) — all that is in a box of a part: { cells, halves }, both
 * Uint16Arrays, or null if it is not inside the part
 */
static JSValue js_dev_scene_box(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t         part  = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    const dtr_scene_box_t box   = prv_read_box(ctx, argc, argv, 1);
    const dtr_scene_t    *scene = prv_scene(ctx);
    dtr_scene_piece_t     piece = {0};
    JSValue               obj   = JS_NULL;

    (void)this_val;
    if (scene != NULL && dtr_scene_read_box(scene, part, &box, &piece)) {
        const size_t cells = (size_t)(box.high[0] - box.low[0]) *
                             (size_t)(box.high[1] - box.low[1]) *
                             (size_t)(box.high[2] - box.low[2]);

        obj = JS_NewObject(ctx);
        dtr_api_def_str(ctx, obj, "cells", prv_blocks_to_js(ctx, piece.cells, cells));
        dtr_api_def_str(ctx,
                        obj,
                        "halves",
                        prv_blocks_to_js(ctx,
                                         (const uint16_t *)piece.halves,
                                         (size_t)piece.half_count * DTR_SCENE_CELL_BLOCKS));
    }
    dtr_scene_piece_free(&piece);
    return obj;
}

// dev.setSceneBox(part, x, y, z, w, h, d, cells, halves?) — put back what dev.sceneBox gave
static JSValue
js_dev_set_scene_box(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t         part  = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    const dtr_scene_box_t box   = prv_read_box(ctx, argc, argv, 1);
    dtr_scene_piece_t     piece = {0};
    size_t                cells = 0;
    size_t                nums  = 0;
    bool                  done  = false;
    dtr_scene_t          *scene;

    (void)this_val;
    piece.cells      = (argc >= 8) ? prv_read_blocks(ctx, argv[7], &cells) : NULL;
    piece.halves     = (argc >= 9) ? (uint16_t (*)[8])prv_read_blocks(ctx, argv[8], &nums) : NULL;
    piece.half_count = (int32_t)(nums / DTR_SCENE_CELL_BLOCKS);
    scene            = prv_scene(ctx);
    if (scene != NULL && piece.cells != NULL &&
        cells == (size_t)(box.high[0] - box.low[0]) * (size_t)(box.high[1] - box.low[1]) *
                     (size_t)(box.high[2] - box.low[2])) {
        done = dtr_scene_write_box(scene, part, &box, &piece);
    }
    dtr_scene_piece_free(&piece);
    return JS_NewBool(ctx, done);
}

/** Quarter turns to the left in an argument, 0 if it is left out */
static uint32_t prv_turns(JSContext *ctx, int argc, JSValueConst *argv, int idx)
{
    return (uint32_t)dtr_api_opt_int(ctx, argc, argv, idx, 0) & 3u;
}

/*
 * The number of the kind of block that has this shape and these tiles where a part is turned so,
 * which is added if there is none like it; 0 if there can't be one
 */
static JSValue
js_dev_scene_block(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t     shape = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    const uint32_t    back  = 4u - prv_turns(ctx, argc, argv, 2);
    uint16_t          tiles[DTR_SIDE_COUNT];
    dtr_scene_block_t block = {0};
    bool              valid;
    dtr_scene_t      *scene;

    (void)this_val;
    valid = argc >= 2 && shape >= 0 && shape < DTR_SHAPE_COUNT &&
            prv_read_list(ctx, argv[1], tiles, DTR_SIDE_COUNT) == DTR_SIDE_COUNT;
    for (int32_t side = 0; side < DTR_SIDE_COUNT && valid; ++side) {
        valid                                                 = tiles[side] <= CONSOLE_MAX_SPRITES;
        block.tiles[dtr_scene_turn_side((uint8_t)side, back)] = tiles[side];
    }
    scene = prv_scene(ctx);
    if (scene == NULL || !valid) {
        return JS_NewInt32(ctx, 0);
    }
    block.shape = dtr_scene_turn_shape((uint8_t)shape, back);
    return JS_NewInt32(ctx, dtr_scene_block_like(scene, &block));
}

// The { shape, tiles } that a block has where a part is turned so, or null
static JSValue
js_dev_scene_block_at(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t      num   = dtr_api_opt_int(ctx, argc, argv, 0, 0);
    const uint32_t     turns = prv_turns(ctx, argc, argv, 1);
    const dtr_scene_t *scene = prv_scene(ctx);
    uint16_t           tiles[DTR_SIDE_COUNT];
    JSValue            obj;

    (void)this_val;
    if (scene == NULL || num < 1 || num >= scene->block_count) {
        return JS_NULL;
    }
    for (int32_t side = 0; side < DTR_SIDE_COUNT; ++side) {
        tiles[dtr_scene_turn_side((uint8_t)side, turns)] = scene->blocks[num].tiles[side];
    }
    obj = JS_NewObject(ctx);
    prv_def_int(ctx, obj, "shape", dtr_scene_turn_shape(scene->blocks[num].shape, turns));
    dtr_api_def_str(ctx, obj, "tiles", prv_list_to_js(ctx, tiles, DTR_SIDE_COUNT));
    return obj;
}

// ------------------------------------------------------------------
// dev.sceneFaces(part, at?, count?), dev.setSceneFaces(part, at, less, faces),
// dev.sceneFaceAt(sx, sy)
// ------------------------------------------------------------------

/*
 * Loose faces of a part, from one on, or all of them: 22 numbers for each, as in the scene's file,
 * in an Int32Array. null without such a part, or so many
 */
static JSValue
js_dev_scene_faces(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t      part  = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    const int32_t      first = dtr_api_opt_int(ctx, argc, argv, 1, 0);
    int32_t            count = dtr_api_opt_int(ctx, argc, argv, 2, -1);
    const dtr_scene_t *scene = prv_scene(ctx);
    int32_t           *nums;
    JSValue            arr = JS_NULL;

    (void)this_val;
    if (scene == NULL || part < 0 || part >= scene->part_count || first < 0 ||
        first > scene->parts[part].quad_count) {
        return JS_NULL;
    }
    count = (count < 0) ? scene->parts[part].quad_count - first : count;
    if (count > scene->parts[part].quad_count - first) {
        return JS_NULL;
    }
    nums = DTR_MALLOC((((size_t)count * DTR_SCENE_QUAD_NUMBERS) + 1) * sizeof(*nums));
    if (nums != NULL) {
        const size_t len = (size_t)count * DTR_SCENE_QUAD_NUMBERS;

        for (int32_t idx = 0; idx < count; ++idx) {
            dtr_scene_quad_numbers(&scene->parts[part].quads[first + idx],
                                   &nums[(size_t)idx * DTR_SCENE_QUAD_NUMBERS]);
        }
        arr = prv_nums_to_js(ctx, nums, len * sizeof(*nums), JS_TYPED_ARRAY_INT32);
        DTR_FREE(nums);
    }
    return arr;
}

/*
 * Put loose faces in a part, as sceneFaces gives them, in place of `less` of those it has from
 * `at` on. false, with nothing changed, if they can't be there
 */
static JSValue
js_dev_set_scene_faces(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t           nums[3];
    size_t            bytes = 0;
    int32_t          *from;
    dtr_scene_quad_t *quads = NULL;
    int32_t           count;
    bool              valid;
    dtr_scene_t      *scene;

    (void)this_val;
    prv_ints(ctx, argc, argv, 0, 3, nums);
    if (argc < 4 || JS_GetTypedArrayType(argv[3]) != JS_TYPED_ARRAY_INT32) {
        return JS_FALSE;
    }
    from  = prv_read_nums(ctx, argv[3], &bytes);
    valid = bytes % (DTR_SCENE_QUAD_NUMBERS * sizeof(*from)) == 0 &&
            bytes / (DTR_SCENE_QUAD_NUMBERS * sizeof(*from)) <= CONSOLE_MAX_SCENE_FACES;
    count = valid ? (int32_t)(bytes / (DTR_SCENE_QUAD_NUMBERS * sizeof(*from))) : 0;
    if (count > 0) {
        quads = DTR_MALLOC((size_t)count * sizeof(*quads));
        valid = quads != NULL;
    }
    for (int32_t idx = 0; idx < count && valid; ++idx) {
        valid = dtr_scene_quad_read(&from[(size_t)idx * DTR_SCENE_QUAD_NUMBERS], &quads[idx]);
    }
    scene = prv_scene(ctx);
    valid = valid && scene != NULL &&
            dtr_scene_change_quads(scene, nums[0], nums[1], nums[2], quads, count);
    DTR_FREE(quads);
    DTR_FREE(from);
    return JS_NewBool(ctx, valid);
}

/*
 * The loose face that shows at a pixel: { part, place, face }, the numbers of each, or null if it
 * is a block's or there is nothing
 */
static JSValue
js_dev_scene_face_at(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con   = dtr_api_get_console(ctx);
    const int32_t        x     = dtr_api_opt_pixel(ctx, argc, argv, 0, 0);
    const int32_t        y     = dtr_api_opt_pixel(ctx, argc, argv, 1, 0);
    const dtr_scene_t   *scene = prv_scene(ctx);
    dtr_scene_hit_t      hit;
    JSValue              obj;
    int32_t              place = 0;

    (void)this_val;
    if (scene == NULL || con->scene_view == NULL ||
        !dtr_scene_pick(scene, con->scene_view, con->graphics, x, y, &hit) ||
        hit.side != DTR_SIDE_COUNT) {
        return JS_NULL;
    }
    // The stands of a part are in the order of its places
    for (const dtr_scene_stand_t *stand = scene->stands; stand != hit.stand; ++stand) {
        place += (stand->part == hit.stand->part) ? 1 : 0;
    }
    obj = JS_NewObject(ctx);
    prv_def_int(ctx, obj, "part", hit.stand->part);
    prv_def_int(ctx, obj, "place", place);
    prv_def_int(ctx, obj, "face", hit.face->cell[0]);
    return obj;
}

// ------------------------------------------------------------------
// The view: dev.sceneView(x, y, w, h), dev.sceneCut(height),
// dev.sceneMarks(shown, inks), dev.sceneLine(x0, y0, z0, x1, y1, z1,
// col), dev.sceneWay(sx, sy)
// ------------------------------------------------------------------

// Have the camera look at the middle of a part of the screen, until the next scene.look
static JSValue
js_dev_scene_view(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con = dtr_api_get_console(ctx);
    int32_t              nums[4];

    (void)this_val;
    prv_ints(ctx, argc, argv, 0, 4, nums);
    if (con->scene_view != NULL) {
        dtr_scene_view_within(con->scene_view, nums[0], nums[1], nums[2], nums[3]);
    }
    return JS_UNDEFINED;
}

// Leave out what is above a height, until it is another or the scene is: null has all of it
static JSValue js_dev_scene_cut(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_scene_t *scene = prv_scene(ctx);
    const bool   cuts  = argc > 0 && !JS_IsNull(argv[0]) && !JS_IsUndefined(argv[0]);
    int32_t      height;

    (void)this_val;
    prv_ints(ctx, argc, argv, 0, 1, &height);
    if (scene != NULL) {
        dtr_scene_cut(scene, cuts, cuts ? height : 0);
    }
    return JS_UNDEFINED;
}

// Mark the tiles of the scene that have a flag, into the layer in use, as it was drawn last
static JSValue
js_dev_scene_marks(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con   = dtr_api_get_console(ctx);
    const dtr_scene_t   *scene = prv_scene(ctx);
    dtr_scene_marks_t    marks = {0};
    uint16_t             inks[16];

    (void)this_val;
    if (scene == NULL || argc < 2 || prv_read_list(ctx, argv[1], inks, 16) != 16) {
        return JS_UNDEFINED;
    }
    marks.sheet = &con->graphics->sheet;
    marks.shown = (uint16_t)((uint32_t)dtr_api_opt_int(ctx, argc, argv, 0, 0) & 0xffffu);
    for (int32_t idx = 0; idx < 16; ++idx) {
        marks.inks[idx] = (uint8_t)(inks[idx] & 0xffu);
    }
    dtr_scene_mark(scene, con->scene_view, dtr_api_draw_target(ctx), &marks);
    return JS_UNDEFINED;
}

// Draw a line of the scene into the layer in use, where nothing hides it
static JSValue
js_dev_scene_line(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con = dtr_api_get_console(ctx);
    float                pos[6];
    const bool           valid = prv_floats(ctx, argc, argv, 0, 6, pos);
    const uint8_t        col   = dtr_api_opt_u8(ctx, argc, argv, 6, 0);

    (void)this_val;
    if (valid) {
        dtr_scene_line(con->scene_view, dtr_api_draw_target(ctx), &pos[0], &pos[3], col);
    }
    return JS_UNDEFINED;
}

// Which way a pixel of the screen looks: [x, y, z], not of length 1, or null without a camera
static JSValue js_dev_scene_way(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const int32_t           x    = dtr_api_opt_pixel(ctx, argc, argv, 0, 0);
    const int32_t           y    = dtr_api_opt_pixel(ctx, argc, argv, 1, 0);
    const dtr_scene_view_t *view = dtr_api_get_console(ctx)->scene_view;
    float                   way[3];
    JSValue                 arr;

    (void)this_val;
    if (view == NULL) {
        return JS_NULL;
    }
    dtr_scene_way(view, x, y, way);
    arr = JS_NewArray(ctx);
    for (int32_t axis = 0; axis < 3; ++axis) {
        dtr_api_def_idx(ctx, arr, (uint32_t)axis, JS_NewFloat64(ctx, (double)way[axis]));
    }
    return arr;
}

// ------------------------------------------------------------------
// dev.sceneSky(), dev.setSceneSky(sky)
// ------------------------------------------------------------------

static JSValue js_dev_scene_sky(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_scene_t *scene = prv_scene(ctx);
    JSValue            obj;

    (void)this_val;
    (void)argc;
    (void)argv;
    if (scene == NULL) {
        return JS_NULL;
    }
    obj = JS_NewObject(ctx);
    dtr_api_def_str(ctx, obj, "sky", JS_NewFloat64(ctx, (double)scene->sky.light));
    dtr_api_def_str(ctx, obj, "skyTint", JS_NewFloat64(ctx, (double)scene->sky.tint));
    dtr_api_def_str(ctx, obj, "sun", JS_NewFloat64(ctx, (double)scene->sky.sun));
    dtr_api_def_str(ctx, obj, "sunTint", JS_NewFloat64(ctx, (double)scene->sky.sun_tint));
    dtr_api_def_str(ctx, obj, "sunYaw", JS_NewFloat64(ctx, (double)scene->sky.yaw));
    dtr_api_def_str(ctx, obj, "sunPitch", JS_NewFloat64(ctx, (double)scene->sky.pitch));
    return obj;
}

// What is left out stays as it is
static JSValue
js_dev_set_scene_sky(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_scene_t    *scene = prv_scene(ctx);
    dtr_scene_sky_t sky;

    (void)this_val;
    if (scene == NULL || argc < 1 || !dtr_json_is_object(argv[0])) {
        return JS_FALSE;
    }
    sky = scene->sky;
    return JS_NewBool(ctx,
                      dtr_json_opt_float(ctx, argv[0], "sky", &sky.light) &&
                          dtr_json_opt_float(ctx, argv[0], "skyTint", &sky.tint) &&
                          dtr_json_opt_float(ctx, argv[0], "sun", &sky.sun) &&
                          dtr_json_opt_float(ctx, argv[0], "sunTint", &sky.sun_tint) &&
                          dtr_json_opt_float(ctx, argv[0], "sunYaw", &sky.yaw) &&
                          dtr_json_opt_float(ctx, argv[0], "sunPitch", &sky.pitch) &&
                          dtr_scene_set_sky(scene, &sky));
}

// dev.sceneWalk(x, y, z, w, h, dx, dy, dz, flag): scene.walk, where every tile can be in the way
static JSValue
js_dev_scene_walk(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con = dtr_api_get_console(ctx);
    float                num[8];
    const bool           valid = prv_floats(ctx, argc, argv, 0, 8, num);
    const int32_t        flag  = dtr_api_opt_int(ctx, argc, argv, 8, -1);
    const dtr_scene_t   *scene = prv_scene(ctx);
    dtr_scene_step_t     step  = {0};
    dtr_scene_stop_t     stop  = {0};
    JSValue              obj;

    (void)this_val;
    if (scene == NULL || !valid) {
        return JS_NULL;
    }
    SDL_memcpy(step.pos, num, sizeof(step.pos));
    SDL_memcpy(step.way, &num[5], sizeof(step.way));
    step.wid   = SDL_clamp(num[3], 0.0f, 64.0f);
    step.hgt   = SDL_clamp(num[4], 0.0f, 64.0f);
    step.climb = 0.5f;
    if (flag >= 0) {
        step.flags = con->graphics->sheet.flags;
        step.mask  = (uint16_t)(1U << ((uint32_t)flag & 15U));
    }
    dtr_scene_walk(scene, &step, &stop);
    obj = JS_NewObject(ctx);
    dtr_api_def_str(ctx, obj, "x", JS_NewFloat64(ctx, (double)stop.pos[0]));
    dtr_api_def_str(ctx, obj, "y", JS_NewFloat64(ctx, (double)stop.pos[1]));
    dtr_api_def_str(ctx, obj, "z", JS_NewFloat64(ctx, (double)stop.pos[2]));
    dtr_api_def_str(ctx, obj, "ground", JS_NewBool(ctx, stop.ground));
    dtr_api_def_str(ctx, obj, "wall", JS_NewBool(ctx, stop.wall));
    dtr_api_def_str(ctx, obj, "roof", JS_NewBool(ctx, stop.roof));
    return obj;
}

// ---- Function list ----------------------------------------------------

static const JSCFunctionListEntry js_dev_scene_funcs[] = {
    JS_CFUNC_DEF("loadScene", 1, js_dev_load_scene),
    JS_CFUNC_DEF("removeScene", 1, js_dev_remove_scene),
    JS_CFUNC_DEF("saveScene", 2, js_dev_save_scene),
    JS_CFUNC_DEF("sceneSlots", 0, js_dev_scene_slots),
    JS_CFUNC_DEF("sceneSlot", 1, js_dev_scene_slot),
    JS_CFUNC_DEF("nameScene", 1, js_dev_name_scene),
    JS_CFUNC_DEF("sceneParts", 0, js_dev_scene_parts),
    JS_CFUNC_DEF("resizeScenePart", 5, js_dev_resize_scene_part),
    JS_CFUNC_DEF("setScenePart", 4, js_dev_set_scene_part),
    JS_CFUNC_DEF("scenePartText", 1, js_dev_scene_part_text),
    JS_CFUNC_DEF("addScenePart", 3, js_dev_add_scene_part),
    JS_CFUNC_DEF("removeScenePart", 1, js_dev_remove_scene_part),
    JS_CFUNC_DEF("addSceneObject", 1, js_dev_add_scene_object),
    JS_CFUNC_DEF("removeSceneObject", 1, js_dev_remove_scene_object),
    JS_CFUNC_DEF("sceneCell", 4, js_dev_scene_cell),
    JS_CFUNC_DEF("setSceneCell", 5, js_dev_set_scene_cell),
    JS_CFUNC_DEF("sceneBox", 7, js_dev_scene_box),
    JS_CFUNC_DEF("setSceneBox", 9, js_dev_set_scene_box),
    JS_CFUNC_DEF("sceneBlock", 3, js_dev_scene_block),
    JS_CFUNC_DEF("sceneBlockAt", 2, js_dev_scene_block_at),
    JS_CFUNC_DEF("sceneFaces", 3, js_dev_scene_faces),
    JS_CFUNC_DEF("setSceneFaces", 4, js_dev_set_scene_faces),
    JS_CFUNC_DEF("sceneFaceAt", 2, js_dev_scene_face_at),
    JS_CFUNC_DEF("sceneView", 4, js_dev_scene_view),
    JS_CFUNC_DEF("sceneCut", 1, js_dev_scene_cut),
    JS_CFUNC_DEF("sceneMarks", 2, js_dev_scene_marks),
    JS_CFUNC_DEF("sceneLine", 7, js_dev_scene_line),
    JS_CFUNC_DEF("sceneWay", 2, js_dev_scene_way),
    JS_CFUNC_DEF("sceneWalk", 9, js_dev_scene_walk),
    JS_CFUNC_DEF("sceneSky", 0, js_dev_scene_sky),
    JS_CFUNC_DEF("setSceneSky", 1, js_dev_set_scene_sky),
};

void dtr_dev_scene_api_register(JSContext *ctx, JSValueConst dev)
{
    dtr_api_set_functions(ctx, dev, js_dev_scene_funcs, (int32_t)countof(js_dev_scene_funcs));
}

#endif // DEV_BUILD
