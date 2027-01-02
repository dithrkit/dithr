/**
 * \file            scene_json.c
 * \brief           Scene files (docs/cart-format.md, "Scenes")
 */

#include "scene_json.h"

#include "json_read.h"

#include <math.h>

/** Numbers in the lists of the file: a block, a cell of half-size cubes, a loose face, a place */
#define PRV_BLOCK_NUMBERS 7
#define PRV_HALF_NUMBERS  11
#define PRV_PLACE_NUMBERS 4

/** Goes over a list of lists of numbers, one of them at a time */
typedef struct prv_rows {
    JSContext  *ctx;
    JSValue     list;
    int32_t     count;
    const char *what; /**< For the log */
} prv_rows_t;

/**
 * Open a list of a part or of the scene. One that the file does not have is empty.
 * false, with a log message, if it is not a list or has more than \p most in it
 */
static bool
prv_rows_open(JSContext *ctx, JSValueConst obj, const char *key, int32_t most, prv_rows_t *rows)
{
    int64_t len = 0;

    rows->ctx   = ctx;
    rows->what  = key;
    rows->count = 0;
    rows->list  = dtr_json_get_own(ctx, obj, key);
    if (JS_IsUndefined(rows->list)) {
        return true;
    }
    if (!dtr_json_array_length(ctx, rows->list, &len) || len > most) {
        SDL_Log("scene: %s must be an array of at most %d", key, (int)most);
        JS_FreeValue(ctx, rows->list);
        rows->list = JS_UNDEFINED;
        return false;
    }
    rows->count = (int32_t)len;
    return true;
}

static void prv_rows_close(prv_rows_t *rows)
{
    JS_FreeValue(rows->ctx, rows->list);
    rows->list = JS_UNDEFINED;
}

/**
 * Read the numbers of a row. The last ones may be left out, down to \p least of them, and are 0.
 * false, with a log message, if it has others or something else
 */
static bool
prv_rows_read(const prv_rows_t *rows, int32_t idx, int32_t *out, int32_t least, int32_t most)
{
    JSValue row   = JS_GetPropertyUint32(rows->ctx, rows->list, (uint32_t)idx);
    int64_t len   = 0;
    bool    valid = dtr_json_array_length(rows->ctx, row, &len) && len >= least && len <= most;

    for (int32_t pos = 0; pos < most && valid; ++pos) {
        out[pos] = 0;
        if (pos < len) {
            valid = dtr_json_index_int(rows->ctx, row, (uint32_t)pos, &out[pos]);
        }
    }
    JS_FreeValue(rows->ctx, row);
    if (!valid) {
        SDL_Log("scene: %s %d must be %d whole numbers", rows->what, (int)idx, (int)most);
    }
    return valid;
}

static bool prv_in(int32_t val, int32_t low, int32_t high)
{
    return val >= low && val <= high;
}

/** Read a number of at most \p most. Below 0 only with \p minus */
static bool
prv_number(JSContext *ctx, JSValueConst obj, const char *key, float most, bool minus, float *out)
{
    if (!dtr_json_opt_float(ctx, obj, key, out) || fabsf(*out) > most || (*out < 0.0f && !minus)) {
        SDL_Log("scene: %s must be a number from %d to %d", key, minus ? -(int)most : 0, (int)most);
        return false;
    }
    return true;
}

// ------------------------------------------------------------------
// Light and blocks
// ------------------------------------------------------------------

static bool prv_parse_sky(JSContext *ctx, JSValueConst root, dtr_scene_sky_t *sky)
{
    JSValue val = dtr_json_get_own(ctx, root, "light");
    bool    valid;

    // By day, from behind the left shoulder of a camera that is not turned
    sky->light = 120.0f;
    sky->sun   = 120.0f;
    sky->yaw   = 2.5f;
    sky->pitch = 0.9f;
    if (JS_IsUndefined(val)) {
        return true;
    }
    valid = dtr_json_is_object(val);
    if (!valid) {
        SDL_Log("scene: light must be an object");
    }
    valid = valid && prv_number(ctx, val, "sky", DTR_SCENE_MAX_LIGHT, false, &sky->light) &&
            prv_number(ctx, val, "skyTint", DTR_SCENE_MAX_LIGHT, false, &sky->tint) &&
            prv_number(ctx, val, "sun", DTR_SCENE_MAX_LIGHT, false, &sky->sun) &&
            prv_number(ctx, val, "sunTint", DTR_SCENE_MAX_LIGHT, false, &sky->sun_tint) &&
            prv_number(ctx, val, "sunYaw", DTR_SCENE_MAX_DIST, true, &sky->yaw) &&
            prv_number(ctx, val, "sunPitch", DTR_SCENE_MAX_DIST, true, &sky->pitch);
    JS_FreeValue(ctx, val);
    return valid;
}

static bool prv_parse_blocks(JSContext *ctx, JSValueConst root, dtr_scene_t *scene)
{
    prv_rows_t rows;
    int32_t    num[PRV_BLOCK_NUMBERS];
    bool       valid;

    if (!prv_rows_open(ctx, root, "blocks", DTR_SCENE_MAX_BLOCKS, &rows)) {
        return false;
    }
    scene->blocks      = DTR_CALLOC((size_t)rows.count + 1, sizeof(*scene->blocks));
    scene->block_count = rows.count + 1;
    scene->file_blocks = scene->block_count;
    valid              = scene->blocks != NULL;
    for (int32_t idx = 0; idx < rows.count && valid; ++idx) {
        dtr_scene_block_t *block = &scene->blocks[idx + 1];

        valid = prv_rows_read(&rows, idx, num, PRV_BLOCK_NUMBERS, PRV_BLOCK_NUMBERS);
        if (!valid) {
            break;
        }
        valid        = prv_in(num[0], 0, DTR_SHAPE_COUNT - 1);
        block->shape = valid ? (uint8_t)num[0] : 0;
        for (int32_t side = 0; side < DTR_SIDE_COUNT && valid; ++side) {
            valid              = prv_in(num[side + 1], 0, CONSOLE_MAX_SPRITES);
            block->tiles[side] = (uint16_t)num[side + 1];
        }
        if (!valid) {
            SDL_Log("scene: blocks %d has an unknown shape or tile", (int)idx);
        }
    }
    prv_rows_close(&rows);
    return valid;
}

// ------------------------------------------------------------------
// Parts
// ------------------------------------------------------------------

static bool prv_parse_size(JSContext *ctx, JSValueConst src, dtr_scene_part_t *part)
{
    JSValue val   = dtr_json_get_own(ctx, src, "size");
    int64_t len   = 0;
    bool    valid = dtr_json_array_length(ctx, val, &len) && len == 3;

    for (uint32_t idx = 0; idx < 3 && valid; ++idx) {
        valid = dtr_json_index_int(ctx, val, idx, &part->size[idx]) &&
                prv_in(part->size[idx],
                       1,
                       idx == 1 ? CONSOLE_MAX_SCENE_HEIGHT : CONSOLE_MAX_SCENE_SIDE);
    }
    JS_FreeValue(ctx, val);
    if (!valid) {
        SDL_Log("scene: part '%s' size must be [width, height, depth], at most %d, %d, %d cells",
                part->name,
                CONSOLE_MAX_SCENE_SIDE,
                CONSOLE_MAX_SCENE_HEIGHT,
                CONSOLE_MAX_SCENE_SIDE);
    }
    return valid;
}

static bool prv_parse_places(JSContext *ctx, JSValueConst src, dtr_scene_part_t *part)
{
    prv_rows_t rows;
    bool       valid;
    bool       given;

    if (!prv_rows_open(ctx, src, "at", DTR_SCENE_MAX_PLACES, &rows)) {
        return false;
    }
    // Without the list it stands once, in the scene's corner
    given        = !JS_IsUndefined(rows.list);
    part->places = DTR_CALLOC((size_t)rows.count + 1, sizeof(*part->places));
    valid        = part->places != NULL;
    for (int32_t idx = 0; idx < rows.count && valid; ++idx) {
        dtr_scene_place_t *place = &part->places[idx];
        int32_t            num[PRV_PLACE_NUMBERS];
        bool               aside;

        valid = prv_rows_read(&rows, idx, num, 3, PRV_PLACE_NUMBERS);
        if (!valid) {
            break;
        }
        aside = (num[3] & 1) != 0;
        valid = prv_in(num[3], 0, 3) &&
                prv_in(num[0], 0, CONSOLE_MAX_SCENE_SIDE - part->size[aside ? 2 : 0]) &&
                prv_in(num[1], 0, CONSOLE_MAX_SCENE_HEIGHT - part->size[1]) &&
                prv_in(num[2], 0, CONSOLE_MAX_SCENE_SIDE - part->size[aside ? 0 : 2]);
        if (!valid) {
            SDL_Log("scene: part '%s' at %d is outside the scene", part->name, (int)idx);
            break;
        }
        for (int32_t axis = 0; axis < 3; ++axis) {
            place->pos[axis] = (int16_t)num[axis];
        }
        place->turn = (uint8_t)num[3];
    }
    part->place_count = given ? rows.count : 1;
    prv_rows_close(&rows);
    return valid;
}

static bool
prv_parse_cells(JSContext *ctx, JSValueConst src, const dtr_scene_t *scene, dtr_scene_part_t *part)
{
    JSValue val   = dtr_json_get_own(ctx, src, "cells");
    int32_t count = part->size[0] * part->size[1] * part->size[2];
    int64_t len   = 0;
    bool    valid;

    part->cells = DTR_CALLOC((size_t)count, sizeof(*part->cells));
    valid       = part->cells != NULL;
    if (!JS_IsUndefined(val) && valid) {
        valid = dtr_json_array_length(ctx, val, &len) && len == count;
        for (int32_t idx = 0; idx < count && valid; ++idx) {
            int32_t num = 0;

            valid            = dtr_json_index_int(ctx, val, (uint32_t)idx, &num) &&
                               prv_in(num, 0, scene->block_count - 1);
            part->cells[idx] = (uint16_t)num;
        }
        if (!valid) {
            SDL_Log("scene: part '%s' cells must be %d numbers of blocks", part->name, (int)count);
        }
    }
    JS_FreeValue(ctx, val);
    return valid;
}

static bool
prv_parse_halves(JSContext *ctx, JSValueConst src, const dtr_scene_t *scene, dtr_scene_part_t *part)
{
    prv_rows_t rows;
    bool       valid;
    int32_t    most = part->size[0] * part->size[1] * part->size[2];

    most = SDL_min(most, (int32_t)DTR_SCENE_HALVES - 1);
    if (!prv_rows_open(ctx, src, "halves", most, &rows)) {
        return false;
    }
    if (rows.count == 0) {
        prv_rows_close(&rows);
        return true;
    }
    part->halves = DTR_CALLOC((size_t)rows.count, sizeof(*part->halves));
    valid        = part->halves != NULL;
    for (int32_t idx = 0; idx < rows.count && valid; ++idx) {
        int32_t num[PRV_HALF_NUMBERS];

        valid = prv_rows_read(&rows, idx, num, PRV_HALF_NUMBERS, PRV_HALF_NUMBERS);
        if (!valid) {
            break;
        }
        for (int32_t axis = 0; axis < 3; ++axis) {
            valid = valid && prv_in(num[axis], 0, part->size[axis] - 1);
        }
        for (int32_t half = 0; half < 8 && valid; ++half) {
            int32_t block = num[half + 3];

            valid                   = prv_in(block, 0, scene->block_count - 1) &&
                                      scene->blocks[block].shape == DTR_SHAPE_CUBE;
            part->halves[idx][half] = (uint16_t)block;
        }
        if (!valid) {
            SDL_Log("scene: part '%s' halves %d must be a cell and 8 blocks that are cubes",
                    part->name,
                    (int)idx);
            break;
        }
        part->cells[((((num[1] * part->size[2]) + num[2]) * part->size[0]) + num[0])] =
            (uint16_t)(DTR_SCENE_HALVES | (uint32_t)idx);
    }
    part->half_count = rows.count;
    prv_rows_close(&rows);
    return valid;
}

bool dtr_scene_quad_read(const int32_t num[DTR_SCENE_QUAD_NUMBERS], dtr_scene_quad_t *quad)
{
    const int32_t *from  = num + 2;
    bool           valid = prv_in(num[0], 1, CONSOLE_MAX_SPRITES) && prv_in(num[1], 1, 2);

    for (int32_t corner = 0; corner < 4; ++corner) {
        for (int32_t axis = 0; axis < 3; ++axis) {
            valid = valid && prv_in(from[axis], -DTR_SCENE_REACH, DTR_SCENE_REACH);
            quad->pos[corner][axis] = (int16_t)from[axis];
        }
        for (int32_t axis = 0; axis < 2; ++axis) {
            valid                   = valid && prv_in(from[axis + 3], 0, DTR_SHEET_MAX_DIM);
            quad->tex[corner][axis] = (int16_t)from[axis + 3];
        }
        from += 5;
    }
    quad->tile = (uint16_t)num[0];
    quad->both = num[1] == 2;
    return valid;
}

static bool prv_parse_quads(JSContext *ctx, JSValueConst src, dtr_scene_part_t *part)
{
    prv_rows_t rows;
    bool       valid;

    if (!prv_rows_open(ctx, src, "faces", CONSOLE_MAX_SCENE_FACES, &rows)) {
        return false;
    }
    if (rows.count == 0) {
        prv_rows_close(&rows);
        return true;
    }
    part->quads = DTR_CALLOC((size_t)rows.count, sizeof(*part->quads));
    valid       = part->quads != NULL;
    for (int32_t idx = 0; idx < rows.count && valid; ++idx) {
        int32_t num[DTR_SCENE_QUAD_NUMBERS];

        valid = prv_rows_read(&rows, idx, num, DTR_SCENE_QUAD_NUMBERS, DTR_SCENE_QUAD_NUMBERS);
        if (!valid) {
            break;
        }
        valid = dtr_scene_quad_read(num, &part->quads[idx]);
        if (!valid) {
            SDL_Log("scene: part '%s' faces %d has a tile, a number of sides or a corner that is "
                    "out of range",
                    part->name,
                    (int)idx);
        }
    }
    part->quad_count = rows.count;
    prv_rows_close(&rows);
    return valid;
}

/** Call a part without a name by its place in the list. false if another has the name already */
static bool prv_name_part(dtr_scene_t *scene, int32_t idx)
{
    dtr_scene_part_t *part = &scene->parts[idx];

    if (part->name[0] == '\0') {
        (void)SDL_snprintf(part->name, sizeof(part->name), "part_%d", (int)idx);
    }
    if (dtr_scene_find_part(scene, part->name) != idx) {
        SDL_Log("scene: there are two parts with the name '%s'", part->name);
        return false;
    }
    return true;
}

/** Whether the parts that were read so far are no more than a scene may have */
static bool prv_parts_fit(const dtr_scene_t *scene)
{
    int32_t places = 0;
    int64_t cells  = 0;
    int64_t placed = 0;

    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        const dtr_scene_part_t *part = &scene->parts[idx];
        const int64_t           own  = (int64_t)part->size[0] * part->size[1] * part->size[2];

        places += part->place_count;
        cells += own;
        placed += own * part->place_count;
    }
    if (places <= DTR_SCENE_MAX_PLACES && cells <= DTR_SCENE_MAX_PART_CELLS &&
        placed <= DTR_SCENE_MAX_PLACE_CELLS) {
        return true;
    }
    SDL_Log("scene: the parts are too large, or stand in too many places");
    return false;
}

/**
 * \brief           Read a part into the room that the scene has for it after the others
 *
 * It is counted first, so that a failure still frees what it has.
 * \param[in]       idx: Its number: how many there are so far
 * \param[in]       name: What to call it, or NULL for what it says
 */
static bool
prv_parse_part(JSContext *ctx, JSValueConst src, dtr_scene_t *scene, int32_t idx, const char *name)
{
    dtr_scene_part_t *part = &scene->parts[idx];
    bool              valid;

    scene->part_count = idx + 1;
    valid             = dtr_json_is_object(src) &&
                        dtr_json_opt_str(ctx, src, "name", part->name, sizeof(part->name));
    if (!valid) {
        SDL_Log("scene: part %d must be an object with a name", (int)idx);
    } else if (name != NULL) {
        SDL_strlcpy(part->name, name, sizeof(part->name));
    }
    valid          = valid && prv_name_part(scene, idx) && prv_parse_size(ctx, src, part) &&
                     prv_parse_places(ctx, src, part);
    part->pivot[0] = NAN;
    part->pivot[1] = NAN;
    valid = valid && prv_number(ctx, src, "pivotX", DTR_SCENE_MAX_DIST, true, &part->pivot[0]) &&
            prv_number(ctx, src, "pivotZ", DTR_SCENE_MAX_DIST, true, &part->pivot[1]);
    // It turns about its middle unless the file says otherwise
    for (int32_t axis = 0; axis < 2; ++axis) {
        part->pivot_own[axis] = !isnan(part->pivot[axis]);
        if (!part->pivot_own[axis]) {
            part->pivot[axis] = (float)part->size[(size_t)axis * 2u] * 0.5f;
        }
    }
    return valid && prv_parts_fit(scene) && prv_parse_cells(ctx, src, scene, part) &&
           prv_parse_halves(ctx, src, scene, part) && prv_parse_quads(ctx, src, part);
}

static bool prv_parse_parts(JSContext *ctx, JSValueConst root, dtr_scene_t *scene)
{
    prv_rows_t rows;
    bool       valid;

    if (!prv_rows_open(ctx, root, "parts", DTR_SCENE_MAX_PARTS, &rows)) {
        return false;
    }
    scene->parts = DTR_CALLOC((size_t)rows.count + 1, sizeof(*scene->parts));
    valid        = scene->parts != NULL;
    for (int32_t idx = 0; idx < rows.count && valid; ++idx) {
        JSValue src = JS_GetPropertyUint32(ctx, rows.list, (uint32_t)idx);

        valid = prv_parse_part(ctx, src, scene, idx, NULL);
        JS_FreeValue(ctx, src);
    }
    prv_rows_close(&rows);
    return valid;
}

bool dtr_scene_json_add_part(JSContext   *ctx,
                             dtr_scene_t *scene,
                             const char  *json,
                             size_t       len,
                             const char  *name)
{
    dtr_scene_part_t *more;
    JSValue           src;
    bool              valid;

    if (scene->part_count >= DTR_SCENE_MAX_PARTS) {
        return false;
    }
    more = DTR_REALLOC(scene->parts, ((size_t)scene->part_count + 1) * sizeof(*more));
    if (more == NULL) {
        return false;
    }
    scene->parts = more;
    SDL_memset(&more[scene->part_count], 0, sizeof(*more));
    if (!dtr_json_parse(ctx, json, len, "scene", &src)) {
        return false;
    }
    valid = prv_parse_part(ctx, src, scene, scene->part_count, name);
    JS_FreeValue(ctx, src);
    dtr_scene_unbuild(scene);
    if (!valid) {
        dtr_scene_remove_part(scene, scene->part_count - 1);
    }
    return valid;
}

// ------------------------------------------------------------------
// Objects
// ------------------------------------------------------------------

static bool prv_parse_object(JSContext *ctx, JSValueConst src, dtr_scene_object_t *obj)
{
    JSValue props;

    obj->wid   = 1;
    obj->hgt   = 1;
    obj->reach = 6.0f;
    if (!dtr_json_is_object(src) ||
        !dtr_json_opt_str(ctx, src, "name", obj->name, sizeof(obj->name)) ||
        !dtr_json_opt_str(ctx, src, "type", obj->type, sizeof(obj->type)) ||
        !prv_number(ctx, src, "x", DTR_SCENE_MAX_DIST, true, &obj->pos[0]) ||
        !prv_number(ctx, src, "y", DTR_SCENE_MAX_DIST, true, &obj->pos[1]) ||
        !prv_number(ctx, src, "z", DTR_SCENE_MAX_DIST, true, &obj->pos[2]) ||
        !dtr_json_opt_int(ctx, src, "tile", &obj->tile) ||
        !dtr_json_opt_int(ctx, src, "w", &obj->wid) ||
        !dtr_json_opt_int(ctx, src, "h", &obj->hgt) ||
        !prv_number(ctx, src, "light", DTR_SCENE_MAX_LIGHT, false, &obj->light) ||
        !prv_number(ctx, src, "tint", DTR_SCENE_MAX_LIGHT, false, &obj->tint) ||
        !prv_number(ctx, src, "reach", CONSOLE_MAX_SCENE_SIDE, false, &obj->reach)) {
        return false;
    }
    if (!prv_in(obj->tile, 0, CONSOLE_MAX_SPRITES) || !prv_in(obj->wid, 1, CONSOLE_MAX_SPRITES) ||
        !prv_in(obj->hgt, 1, CONSOLE_MAX_SPRITES)) {
        return false;
    }
    obj->light_y = (obj->tile > 0) ? (float)obj->hgt * 0.75f : 0.0f;
    if (!prv_number(ctx, src, "lightY", DTR_SCENE_MAX_DIST, true, &obj->light_y)) {
        return false;
    }
    props = dtr_json_get_own(ctx, src, "props");
    if (JS_IsUndefined(props)) {
        return true;
    }
    if (!dtr_json_is_object(props)) {
        JS_FreeValue(ctx, props);
        return false;
    }
    obj->props = props; // ownership moves to the object
    return true;
}

static bool prv_parse_objects(JSContext *ctx, JSValueConst root, dtr_scene_t *scene)
{
    prv_rows_t rows;
    bool       valid;
    int32_t    lights = 0;

    if (!prv_rows_open(ctx, root, "objects", CONSOLE_MAX_SCENE_OBJECTS, &rows)) {
        return false;
    }
    scene->objects = DTR_CALLOC((size_t)rows.count + 1, sizeof(*scene->objects));
    valid          = scene->objects != NULL;
    for (int32_t idx = 0; idx < rows.count && valid; ++idx) {
        dtr_scene_object_t *obj = &scene->objects[idx];
        JSValue             src = JS_GetPropertyUint32(ctx, rows.list, (uint32_t)idx);

        obj->props = JS_UNDEFINED;
        scene->object_count += 1;
        valid = prv_parse_object(ctx, src, obj);
        JS_FreeValue(ctx, src);
        if (!valid) {
            SDL_Log("scene: object %d '%s' is malformed", (int)idx, obj->name);
        }
        lights += (obj->light > 0.0f) ? 1 : 0;
    }
    prv_rows_close(&rows);
    if (valid && lights > CONSOLE_MAX_SCENE_LIGHTS) {
        SDL_Log("scene: %d objects give light, and at most %d can",
                (int)lights,
                CONSOLE_MAX_SCENE_LIGHTS);
        return false;
    }
    return valid;
}

// ------------------------------------------------------------------
// The scene
// ------------------------------------------------------------------

bool dtr_scene_json_parse(JSContext *ctx, const char *json, size_t len, dtr_scene_t **out_scene)
{
    dtr_scene_t *scene;
    JSValue      root;
    bool         valid;

    *out_scene = NULL;
    if (!dtr_json_parse(ctx, json, len, "scene", &root)) {
        return false;
    }
    scene = DTR_CALLOC(1, sizeof(*scene));
    valid = scene != NULL;
    if (valid && !dtr_json_is_object(root)) {
        SDL_Log("scene: the file must hold an object");
        valid = false;
    }
    if (valid && !dtr_json_opt_str(ctx, root, "name", scene->name, sizeof(scene->name))) {
        SDL_Log("scene: name must be a string");
        valid = false;
    }
    valid = valid && prv_parse_sky(ctx, root, &scene->sky) && prv_parse_blocks(ctx, root, scene) &&
            prv_parse_parts(ctx, root, scene) && prv_parse_objects(ctx, root, scene);
    JS_FreeValue(ctx, root);
    if (!valid) {
        dtr_scene_destroy(scene, ctx);
        return false;
    }
    *out_scene = scene;
    return true;
}
