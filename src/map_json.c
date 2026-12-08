/**
 * \file            map_json.c
 * \brief           Map files in the format the editor saves (map.json)
 */

#include "map_json.h"

#include <float.h>
#include <math.h>
#include <stdint.h>

// ------------------------------------------------------------------
// Property helpers
// ------------------------------------------------------------------

/*
 * Read an own property. Parsed JSON holds only plain data properties, so a
 * missing key reads as undefined without reaching Object.prototype, where a
 * getter defined by the cart could run in the middle of a load.
 */
static JSValue prv_get_own(JSContext *ctx, JSValueConst obj, const char *key)
{
    JSPropertyDescriptor desc;
    JSAtom               atom;
    int                  found;

    atom = JS_NewAtom(ctx, key);
    if (atom == JS_ATOM_NULL) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        return JS_UNDEFINED;
    }
    found = JS_GetOwnProperty(ctx, &desc, obj, atom);
    JS_FreeAtom(ctx, atom);
    if (found < 0) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
    if (found <= 0) {
        return JS_UNDEFINED;
    }
    JS_FreeValue(ctx, desc.getter);
    JS_FreeValue(ctx, desc.setter);
    return desc.value;
}

/**
 * \brief           Read an optional integer property
 * \return          false if the property is present but not an integral
 *                  number in int32 range; \p out is left unchanged when the
 *                  property is absent
 */
static bool prv_opt_int(JSContext *ctx, JSValueConst obj, const char *key, int32_t *out)
{
    JSValue val;
    double  num;
    bool    valid;

    val = prv_get_own(ctx, obj, key);
    if (JS_IsUndefined(val) || JS_IsNull(val)) {
        return true; // null is how JSON.stringify writes NaN
    }
    valid = false;
    if (JS_IsNumber(val) && JS_ToFloat64(ctx, &num, val) == 0 && isfinite(num) &&
        num == floor(num) && num >= (double)INT32_MIN && num <= (double)INT32_MAX) {
        *out  = (int32_t)num;
        valid = true;
    }
    JS_FreeValue(ctx, val);
    return valid;
}

/**
 * \brief           Read an optional finite number property
 * \return          false if the property is present but not a finite number
 */
static bool prv_opt_float(JSContext *ctx, JSValueConst obj, const char *key, float *out)
{
    JSValue val;
    double  num;
    bool    valid;

    val = prv_get_own(ctx, obj, key);
    if (JS_IsUndefined(val) || JS_IsNull(val)) {
        return true; // null is how JSON.stringify writes NaN
    }
    valid = false;
    if (JS_IsNumber(val) && JS_ToFloat64(ctx, &num, val) == 0 && isfinite(num) &&
        fabs(num) <= (double)FLT_MAX) {
        *out  = (float)num;
        valid = true;
    }
    JS_FreeValue(ctx, val);
    return valid;
}

/**
 * \brief           Copy an optional string property into a fixed buffer
 * \return          false if the property is present but not a string
 */
static bool
prv_opt_str(JSContext *ctx, JSValueConst obj, const char *key, char *dst, size_t dst_size)
{
    JSValue     val;
    const char *str;
    bool        valid;

    val = prv_get_own(ctx, obj, key);
    if (JS_IsUndefined(val)) {
        return true;
    }
    valid = false;
    if (JS_IsString(val)) {
        str = JS_ToCString(ctx, val);
        if (str != NULL) {
            SDL_strlcpy(dst, str, dst_size);
            JS_FreeCString(ctx, str);
            valid = true;
        }
    }
    JS_FreeValue(ctx, val);
    return valid;
}

/** True for a plain JSON object (not an array, not null). */
static bool prv_is_plain_object(JSValueConst val)
{
    return JS_IsObject(val) && !JS_IsArray(val);
}

/**
 * \brief           Get the length of an array property
 * \return          false if the value is not an array
 */
static bool prv_array_length(JSContext *ctx, JSValueConst arr, int64_t *out)
{
    JSValue len_val;
    int64_t len;
    bool    valid;

    if (!JS_IsArray(arr)) {
        return false;
    }
    len_val = JS_GetPropertyStr(ctx, arr, "length");
    valid   = JS_ToInt64(ctx, &len, len_val) == 0 && len >= 0;
    JS_FreeValue(ctx, len_val);
    if (valid) {
        *out = len;
    }
    return valid;
}

// ------------------------------------------------------------------
// Layers
// ------------------------------------------------------------------

static bool prv_parse_tile_layer(JSContext       *ctx,
                                 JSValueConst     layer_obj,
                                 dtr_map_level_t *level,
                                 dtr_map_layer_t *layer)
{
    JSValue data;
    int64_t len;
    size_t  count;
    bool    valid;

    layer->is_tile_layer = true;
    layer->width         = level->width;
    layer->height        = level->height;
    if (!prv_opt_int(ctx, layer_obj, "width", &layer->width) ||
        !prv_opt_int(ctx, layer_obj, "height", &layer->height) || layer->width <= 0 ||
        layer->height <= 0 || layer->width > DTR_MAP_JSON_MAX_DIM ||
        layer->height > DTR_MAP_JSON_MAX_DIM) {
        SDL_Log("map.json: layer '%s' has an invalid size", layer->name);
        return false;
    }

    count = (size_t)layer->width * (size_t)layer->height;
    data  = prv_get_own(ctx, layer_obj, "data");
    if (JS_IsUndefined(data)) {
        // map.data() leaves out data for a layer with no tiles
        layer->tiles = DTR_CALLOC(count, sizeof(int32_t));
        return layer->tiles != NULL;
    }
    if (!prv_array_length(ctx, data, &len) || (uint64_t)len != (uint64_t)count) {
        SDL_Log("map.json: layer '%s' data must hold %d x %d tiles",
                layer->name,
                layer->width,
                layer->height);
        JS_FreeValue(ctx, data);
        return false;
    }

    layer->tiles = DTR_CALLOC(count, sizeof(int32_t));
    if (layer->tiles == NULL) {
        JS_FreeValue(ctx, data);
        return false;
    }

    valid = true;
    for (size_t idx = 0; idx < count && valid; ++idx) {
        JSValue cell;
        double  num;

        cell  = JS_GetPropertyUint32(ctx, data, (uint32_t)idx);
        valid = JS_IsNumber(cell) && JS_ToFloat64(ctx, &num, cell) == 0 && isfinite(num) &&
                num == floor(num) && num >= (double)INT32_MIN && num <= (double)INT32_MAX;
        if (valid) {
            layer->tiles[idx] = (int32_t)num;
        }
        JS_FreeValue(ctx, cell);
    }
    JS_FreeValue(ctx, data);
    if (!valid) {
        SDL_Log("map.json: layer '%s' has a tile that is not a whole number", layer->name);
    }
    return valid;
}

static bool prv_parse_object(JSContext *ctx, JSValueConst src, dtr_map_object_t *obj)
{
    JSValue props;

    obj->props = JS_UNDEFINED;
    if (!prv_is_plain_object(src)) {
        return false;
    }
    if (!prv_opt_str(ctx, src, "name", obj->name, sizeof(obj->name)) ||
        !prv_opt_str(ctx, src, "type", obj->type, sizeof(obj->type)) ||
        !prv_opt_float(ctx, src, "x", &obj->x) || !prv_opt_float(ctx, src, "y", &obj->y) ||
        !prv_opt_float(ctx, src, "w", &obj->w) || !prv_opt_float(ctx, src, "h", &obj->h) ||
        !prv_opt_int(ctx, src, "gid", &obj->gid)) {
        return false;
    }

    props = prv_get_own(ctx, src, "props");
    if (JS_IsUndefined(props)) {
        return true;
    }
    if (!prv_is_plain_object(props)) {
        JS_FreeValue(ctx, props);
        return false;
    }
    obj->props = props; // ownership moves to the object
    return true;
}

static bool prv_parse_object_layer(JSContext       *ctx,
                                   JSValueConst     layer_obj,
                                   dtr_map_level_t *level,
                                   dtr_map_layer_t *layer)
{
    JSValue objects;
    int64_t len;
    bool    valid;

    layer->is_tile_layer = false;
    layer->width         = level->width;
    layer->height        = level->height;

    objects = prv_get_own(ctx, layer_obj, "objects");
    if (JS_IsUndefined(objects)) {
        return true;
    }
    if (!prv_array_length(ctx, objects, &len) || len > CONSOLE_MAX_MAP_OBJECTS) {
        SDL_Log("map.json: layer '%s' objects must be an array of at most %d",
                layer->name,
                CONSOLE_MAX_MAP_OBJECTS);
        JS_FreeValue(ctx, objects);
        return false;
    }
    if (len == 0) {
        JS_FreeValue(ctx, objects);
        return true;
    }

    layer->objects = DTR_CALLOC((size_t)len, sizeof(dtr_map_object_t));
    if (layer->objects == NULL) {
        JS_FreeValue(ctx, objects);
        return false;
    }
    layer->object_capacity = (int32_t)len;

    valid = true;
    for (int64_t idx = 0; idx < len && valid; ++idx) {
        JSValue src;

        src = JS_GetPropertyUint32(ctx, objects, (uint32_t)idx);
        // Count the object before parsing so a failure still frees its props
        layer->object_count += 1;
        valid = prv_parse_object(ctx, src, &layer->objects[idx]);
        JS_FreeValue(ctx, src);
    }
    JS_FreeValue(ctx, objects);
    if (!valid) {
        SDL_Log("map.json: layer '%s' has a malformed object", layer->name);
    }
    return valid;
}

static bool prv_parse_layer(JSContext       *ctx,
                            JSValueConst     layer_obj,
                            dtr_map_level_t *level,
                            dtr_map_layer_t *layer)
{
    char type[16];

    type[0] = '\0';
    if (!prv_is_plain_object(layer_obj) ||
        !prv_opt_str(ctx, layer_obj, "name", layer->name, sizeof(layer->name)) ||
        !prv_opt_str(ctx, layer_obj, "type", type, sizeof(type))) {
        SDL_Log("map.json: malformed layer");
        return false;
    }
    if (SDL_strcmp(type, "tilelayer") == 0) {
        return prv_parse_tile_layer(ctx, layer_obj, level, layer);
    }
    if (SDL_strcmp(type, "objectgroup") == 0) {
        return prv_parse_object_layer(ctx, layer_obj, level, layer);
    }
    SDL_Log("map.json: layer '%s' has unknown type '%s'", layer->name, type);
    return false;
}

// ------------------------------------------------------------------
// Public API
// ------------------------------------------------------------------

bool dtr_map_json_parse(JSContext        *ctx,
                        const char       *json,
                        size_t            len,
                        int32_t           tile_w,
                        int32_t           tile_h,
                        dtr_map_level_t **out_level)
{
    JSValue          root;
    JSValue          layers;
    dtr_map_level_t *level;
    char            *text;
    int64_t          layer_count;
    bool             valid;

    layer_count = 0;
    if (out_level == NULL) {
        return false;
    }
    *out_level = NULL;
    if (ctx == NULL || json == NULL || len == SIZE_MAX) {
        return false;
    }

    // JS_ParseJSON reads up to a NUL terminator, so parse a terminated copy
    text = DTR_MALLOC(len + 1);
    if (text == NULL) {
        return false;
    }
    SDL_memcpy(text, json, len);
    text[len] = '\0';
    root      = JS_ParseJSON(ctx, text, len, "<map.json>");
    DTR_FREE(text);
    if (JS_IsException(root)) {
        JSValue     err;
        const char *msg;

        // Report the parser's reason: a syntax error, or running out of JS memory
        err = JS_GetException(ctx);
        msg = JS_ToCString(ctx, err);
        if (msg == NULL) {
            JS_FreeValue(ctx, JS_GetException(ctx));
        }
        SDL_Log("map.json: not valid JSON (%s)", msg != NULL ? msg : "unknown error");
        JS_FreeCString(ctx, msg);
        JS_FreeValue(ctx, err);
        return false;
    }
    if (!prv_is_plain_object(root)) {
        SDL_Log("map.json: the top level must be an object");
        JS_FreeValue(ctx, root);
        return false;
    }

    level = DTR_CALLOC(1, sizeof(dtr_map_level_t));
    if (level == NULL) {
        JS_FreeValue(ctx, root);
        return false;
    }
    level->tile_w = tile_w;
    level->tile_h = tile_h;

    valid = prv_opt_str(ctx, root, "name", level->name, sizeof(level->name)) &&
            prv_opt_int(ctx, root, "width", &level->width) &&
            prv_opt_int(ctx, root, "height", &level->height) &&
            prv_opt_int(ctx, root, "tileW", &level->tile_w) &&
            prv_opt_int(ctx, root, "tileH", &level->tile_h) && level->width > 0 &&
            level->height > 0 && level->width <= DTR_MAP_JSON_MAX_DIM &&
            level->height <= DTR_MAP_JSON_MAX_DIM && level->tile_w > 0 && level->tile_h > 0 &&
            level->tile_w <= DTR_MAP_JSON_MAX_DIM && level->tile_h <= DTR_MAP_JSON_MAX_DIM;
    if (!valid) {
        SDL_Log("map.json: width, height, tileW and tileH must be whole numbers from 1 to %d",
                DTR_MAP_JSON_MAX_DIM);
    }

    layers = JS_UNDEFINED;
    if (valid) {
        layers = prv_get_own(ctx, root, "layers");
        valid =
            prv_array_length(ctx, layers, &layer_count) && layer_count <= CONSOLE_MAX_MAP_LAYERS;
        if (!valid) {
            SDL_Log("map.json: layers must be an array of at most %d", CONSOLE_MAX_MAP_LAYERS);
        }
    }

    if (valid && layer_count > 0) {
        level->layers = DTR_CALLOC((size_t)layer_count, sizeof(dtr_map_layer_t));
        valid         = level->layers != NULL;
    }

    for (int64_t idx = 0; valid && idx < layer_count; ++idx) {
        JSValue layer_obj;

        layer_obj = JS_GetPropertyUint32(ctx, layers, (uint32_t)idx);
        // Count the layer before parsing so a failure still frees what it holds
        level->layer_count += 1;
        valid = prv_parse_layer(ctx, layer_obj, level, &level->layers[idx]);
        JS_FreeValue(ctx, layer_obj);
    }

    JS_FreeValue(ctx, layers);
    JS_FreeValue(ctx, root);

    if (!valid) {
        dtr_map_level_destroy(level, ctx);
        return false;
    }
    *out_level = level;
    return true;
}
