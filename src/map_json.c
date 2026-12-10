/**
 * \file            map_json.c
 * \brief           Map files in the format the editor saves (map.json)
 */

#include "map_json.h"

#include "json_read.h"

#include <stdint.h>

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
    size_t  used;
    bool    valid;

    layer->is_tile_layer = true;
    layer->width         = level->width;
    layer->height        = level->height;
    if (!dtr_json_opt_int(ctx, layer_obj, "width", &layer->width) ||
        !dtr_json_opt_int(ctx, layer_obj, "height", &layer->height) || layer->width <= 0 ||
        layer->height <= 0 || layer->width > DTR_MAP_JSON_MAX_DIM ||
        layer->height > DTR_MAP_JSON_MAX_DIM) {
        SDL_Log("map.json: layer '%s' has an invalid size", layer->name);
        return false;
    }

    count = (size_t)layer->width * (size_t)layer->height;
    // One file may not hold more tile data than a console's budget, checked before allocating
    used = dtr_map_level_tile_bytes(level);
    if (used > DTR_MAP_TILE_BUDGET || count * sizeof(int32_t) > DTR_MAP_TILE_BUDGET - used) {
        SDL_Log("map.json: the tile layers hold more than %d MiB of tiles",
                (int)(DTR_MAP_TILE_BUDGET >> 20));
        return false;
    }
    data = dtr_json_get_own(ctx, layer_obj, "data");
    if (JS_IsUndefined(data)) {
        // map.data() leaves out data for a layer with no tiles
        layer->tiles = DTR_CALLOC(count, sizeof(int32_t));
        return layer->tiles != NULL;
    }
    if (!dtr_json_array_length(ctx, data, &len) || (uint64_t)len != (uint64_t)count) {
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
        valid = dtr_json_index_int(ctx, data, (uint32_t)idx, &layer->tiles[idx]);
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
    if (!dtr_json_is_object(src)) {
        return false;
    }
    if (!dtr_json_opt_str(ctx, src, "name", obj->name, sizeof(obj->name)) ||
        !dtr_json_opt_str(ctx, src, "type", obj->type, sizeof(obj->type)) ||
        !dtr_json_opt_float(ctx, src, "x", &obj->x) ||
        !dtr_json_opt_float(ctx, src, "y", &obj->y) ||
        !dtr_json_opt_float(ctx, src, "w", &obj->w) ||
        !dtr_json_opt_float(ctx, src, "h", &obj->h) ||
        !dtr_json_opt_int(ctx, src, "gid", &obj->gid)) {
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

    objects = dtr_json_get_own(ctx, layer_obj, "objects");
    if (JS_IsUndefined(objects)) {
        return true;
    }
    if (!dtr_json_array_length(ctx, objects, &len) || len > CONSOLE_MAX_MAP_OBJECTS) {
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
    if (!dtr_json_is_object(layer_obj) ||
        !dtr_json_opt_str(ctx, layer_obj, "name", layer->name, sizeof(layer->name)) ||
        !dtr_json_opt_str(ctx, layer_obj, "type", type, sizeof(type))) {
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

    if (!dtr_json_parse(ctx, json, len, "map.json", &root)) {
        return false;
    }
    if (!dtr_json_is_object(root)) {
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

    valid = dtr_json_opt_str(ctx, root, "name", level->name, sizeof(level->name)) &&
            dtr_json_opt_int(ctx, root, "width", &level->width) &&
            dtr_json_opt_int(ctx, root, "height", &level->height) &&
            dtr_json_opt_int(ctx, root, "tileW", &level->tile_w) &&
            dtr_json_opt_int(ctx, root, "tileH", &level->tile_h) && level->width > 0 &&
            level->height > 0 && level->width <= DTR_MAP_JSON_MAX_DIM &&
            level->height <= DTR_MAP_JSON_MAX_DIM && level->tile_w > 0 && level->tile_h > 0 &&
            level->tile_w <= DTR_MAP_JSON_MAX_DIM && level->tile_h <= DTR_MAP_JSON_MAX_DIM;
    if (!valid) {
        SDL_Log("map.json: width, height, tileW and tileH must be whole numbers from 1 to %d",
                DTR_MAP_JSON_MAX_DIM);
    }

    layers = JS_UNDEFINED;
    if (valid) {
        layers = dtr_json_get_own(ctx, root, "layers");
        valid  = dtr_json_array_length(ctx, layers, &layer_count) &&
                 layer_count <= CONSOLE_MAX_MAP_LAYERS;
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
