/**
 * \file            map_json.c
 * \brief           Map files in the format the editor saves (map.json)
 *
 * QuickJS parses the file, except for the tiles. A JavaScript array takes 16
 * bytes a tile, so a large map would not fit in a cart's heap. The tiles are
 * read from the text first, straight into the map's own arrays, and a short
 * stand-in takes their place in the text that QuickJS gets. Saving does the
 * same the other way round.
 */

#include "map_json.h"

#include "json_read.h"

#include <stdint.h>

/** The most tiles a layer can have */
#define PRV_MAX_TILES ((size_t)CONSOLE_MAX_MAP_SIZE * (size_t)CONSOLE_MAX_MAP_SIZE)

// Lists of tiles taken from one file; what is over is left for QuickJS to parse
#define PRV_MAX_LIFTS (CONSOLE_MAX_MAP_LAYERS * 2)
// Room for a stand-in's text, with its quotes
#define PRV_STAND_IN_SIZE 24
// Spaces for each level of a document laid out in lines, as dev.saveMap writes it
#define PRV_INDENT 4

// ------------------------------------------------------------------
// Finding the layers' data in the text
// ------------------------------------------------------------------

/**
 * \brief           A walk over the tokens of a JSON text
 *
 * It only tells strings from structure, and does not check the text: that is
 * QuickJS's part.
 */
typedef struct prv_scan {
    const char *text;
    size_t      len;
    size_t      pos;
    const char *str; // the string just passed, or NULL
    size_t      str_len;
    const char *key; // the key whose value is next, or NULL
    size_t      key_len;
    int32_t     depth;
    int32_t     layer;     // index in the top object's layers
    bool        in_layers; // inside that array
} prv_scan_t;

static bool prv_key_is(const prv_scan_t *scan, const char *name)
{
    size_t len = SDL_strlen(name);

    return scan->key != NULL && scan->key_len == len && SDL_memcmp(scan->key, name, len) == 0;
}

// Step over the string that starts at pos
static void prv_skip_string(prv_scan_t *scan)
{
    size_t at = scan->pos + 1;

    while (at < scan->len && scan->text[at] != '"') {
        at += (scan->text[at] == '\\') ? 2 : 1;
    }
    at            = SDL_min(at, scan->len);
    scan->str     = scan->text + scan->pos + 1;
    scan->str_len = at - scan->pos - 1;
    scan->pos     = SDL_min(at + 1, scan->len);
}

/**
 * \brief           Go on to the next layer's data
 * \return          true with pos at the first character of its value, and layer
 *                  saying whose it is; false at the end of the text
 *
 * A key written with escapes is not found.
 */
static bool prv_next_data(prv_scan_t *scan)
{
    while (scan->pos < scan->len) {
        char chr = scan->text[scan->pos];

        if (chr == ' ' || chr == '\t' || chr == '\n' || chr == '\r') {
            ++scan->pos;
            continue;
        }
        if (chr == ':') {
            scan->key     = scan->str;
            scan->key_len = scan->str_len;
            scan->str     = NULL;
            ++scan->pos;
            continue;
        }
        scan->str = NULL;
        // A key inside a layer: the top object, its layers and the layer are around it
        if (scan->in_layers && scan->depth == 3 && prv_key_is(scan, "data")) {
            scan->key = NULL;
            return true;
        }
        if (chr == '"') {
            scan->key = NULL;
            prv_skip_string(scan);
            continue;
        }
        if (chr == '{' || chr == '[') {
            if (chr == '[' && scan->depth == 1 && prv_key_is(scan, "layers")) {
                scan->in_layers = true;
                scan->layer     = 0;
            }
            ++scan->depth;
        } else if (chr == '}' || chr == ']') {
            --scan->depth;
            if (scan->depth < 2) {
                scan->in_layers = false;
            }
        } else if (chr == ',' && scan->in_layers && scan->depth == 2) {
            ++scan->layer;
        }
        scan->key = NULL;
        ++scan->pos;
    }
    return false;
}

static void prv_scan_begin(prv_scan_t *scan, const char *text, size_t len)
{
    SDL_memset(scan, 0, sizeof(*scan));
    scan->text = text;
    scan->len  = len;
}

// ------------------------------------------------------------------
// Taking the tiles out of the text
// ------------------------------------------------------------------

typedef struct prv_lift {
    size_t   start; // of the list in the text
    size_t   end;   // just past it
    size_t   count;
    int32_t  layer; // it was found in
    int32_t *tiles; // NULL when there are more than a layer can have
} prv_lift_t;

typedef struct prv_lifts {
    prv_lift_t list[PRV_MAX_LIFTS];
    int32_t    count;
} prv_lifts_t;

static size_t prv_skip_space(const char *text, size_t len, size_t pos)
{
    while (pos < len &&
           (text[pos] == ' ' || text[pos] == '\t' || text[pos] == '\n' || text[pos] == '\r')) {
        ++pos;
    }
    return pos;
}

/**
 * \brief           Read a whole number in int32 range, as JSON writes one
 * \return          Just past it, or 0 if there is none; a fraction or an exponent
 *                  is left for the caller to stumble over
 */
static size_t prv_read_int(const char *text, size_t len, size_t pos, int32_t *out)
{
    bool    minus = pos < len && text[pos] == '-';
    int64_t value = 0;
    size_t  first;

    pos += minus ? 1 : 0;
    first = pos;
    while (pos < len && text[pos] >= '0' && text[pos] <= '9') {
        value = value * 10 + (text[pos] - '0');
        if (value > (int64_t)INT32_MAX + 1) {
            return 0;
        }
        ++pos;
    }
    if (pos == first || (text[first] == '0' && pos - first > 1)) {
        return 0;
    }
    value = minus ? -value : value;
    if (value > INT32_MAX) {
        return 0;
    }
    *out = (int32_t)value;
    return pos;
}

/**
 * \brief           Read a list of whole numbers that starts at \p pos
 * \param[out]      out: Receives the numbers, or NULL to only count them
 * \param[in]       cap: How many \p out has room for
 * \param[out]      count: How many there are
 * \return          Just past the list, or 0 if it is not a list of only those
 */
static size_t
prv_read_list(const char *text, size_t len, size_t pos, int32_t *out, size_t cap, size_t *count)
{
    size_t found = 0;

    *count = 0;
    if (pos >= len || text[pos] != '[') {
        return 0;
    }
    pos = prv_skip_space(text, len, pos + 1);
    if (pos < len && text[pos] == ']') {
        return pos + 1;
    }
    for (;;) {
        int32_t value;

        pos = prv_read_int(text, len, prv_skip_space(text, len, pos), &value);
        if (pos == 0) {
            return 0;
        }
        if (out != NULL && found < cap) {
            out[found] = value;
        }
        ++found;
        pos = prv_skip_space(text, len, pos);
        if (pos >= len || (text[pos] != ',' && text[pos] != ']')) {
            return 0;
        }
        if (text[pos] == ']') {
            *count = found;
            return pos + 1;
        }
        ++pos;
    }
}

// The text of a list's stand-in, a string no one would write as a layer's data
static size_t prv_stand_in(char *out, int32_t idx)
{
    return (size_t)SDL_snprintf(out, PRV_STAND_IN_SIZE, "\"=tiles %d=\"", (int)idx);
}

static void prv_free_lifts(prv_lifts_t *lifts)
{
    for (int32_t idx = 0; idx < lifts->count; ++idx) {
        DTR_FREE(lifts->list[idx].tiles);
    }
    lifts->count = 0;
}

/**
 * \brief           Read the tiles of every layer whose data is a plain list of whole numbers
 * \param[out]      lifts: The lists; free them with prv_free_lifts
 * \return          The text with a stand-in for each list in its place, to free with
 *                  DTR_FREE, or NULL when out of memory
 */
static char *prv_lift_tiles(const char *json, size_t len, prv_lifts_t *lifts, size_t *out_len)
{
    prv_scan_t scan;
    char      *text;
    size_t     used;
    size_t     from;

    lifts->count = 0;
    used         = len;
    prv_scan_begin(&scan, json, len);
    while (lifts->count < PRV_MAX_LIFTS && prv_next_data(&scan)) {
        prv_lift_t *lift = &lifts->list[lifts->count];
        size_t      next;

        lift->start = scan.pos;
        lift->layer = scan.layer;
        lift->tiles = NULL;
        lift->end   = prv_read_list(json, len, scan.pos, NULL, 0, &lift->count);
        // An empty list, or one as short as its stand-in, is not worth one
        if (lift->end == 0 || lift->count == 0 || lift->end - lift->start < 8) {
            continue;
        }
        // What can't follow a value, as in `[1,2].5`, is an error for QuickJS to find
        next = prv_skip_space(json, len, lift->end);
        if (next >= len || (json[next] != ',' && json[next] != '}')) {
            continue;
        }
        ++lifts->count;
        if (lift->count <= PRV_MAX_TILES && scan.layer < CONSOLE_MAX_MAP_LAYERS) {
            lift->tiles = DTR_MALLOC(lift->count * sizeof(int32_t));
            if (lift->tiles == NULL) {
                prv_free_lifts(lifts);
                return NULL;
            }
            (void)prv_read_list(json, len, lift->start, lift->tiles, lift->count, &lift->count);
        }
        scan.pos = lift->end;
        used -= lift->end - lift->start;
    }

    text = DTR_MALLOC(used + (size_t)lifts->count * (PRV_STAND_IN_SIZE - 1) + 1);
    if (text == NULL) {
        prv_free_lifts(lifts);
        return NULL;
    }
    used = 0;
    from = 0;
    for (int32_t idx = 0; idx < lifts->count; ++idx) {
        const prv_lift_t *lift = &lifts->list[idx];

        SDL_memcpy(text + used, json + from, lift->start - from);
        used += lift->start - from;
        used += prv_stand_in(text + used, idx);
        from = lift->end;
    }
    SDL_memcpy(text + used, json + from, len - from);
    used += len - from;
    text[used] = '\0';
    *out_len   = used;
    return text;
}

/**
 * \brief           The lifted list a layer's data stands for, or NULL if it is not a stand-in
 */
static prv_lift_t *
prv_find_lift(JSContext *ctx, JSValueConst data, prv_lifts_t *lifts, int32_t layer)
{
    prv_lift_t *found = NULL;
    const char *str;
    size_t      len;

    if (!JS_IsString(data)) {
        return NULL;
    }
    str = JS_ToCStringLen(ctx, &len, data);
    if (str == NULL) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        return NULL;
    }
    for (int32_t idx = 0; idx < lifts->count && found == NULL; ++idx) {
        char   want[PRV_STAND_IN_SIZE];
        size_t want_len = prv_stand_in(want, idx);

        // Without its quotes
        if (lifts->list[idx].layer == layer && len == want_len - 2 &&
            SDL_memcmp(str, want + 1, len) == 0) {
            found = &lifts->list[idx];
        }
    }
    JS_FreeCString(ctx, str);
    return found;
}

// ------------------------------------------------------------------
// Layers
// ------------------------------------------------------------------

static bool prv_parse_tile_layer(JSContext       *ctx,
                                 JSValueConst     layer_obj,
                                 prv_lifts_t     *lifts,
                                 dtr_map_level_t *level,
                                 dtr_map_layer_t *layer)
{
    prv_lift_t *lift;
    JSValue     data;
    int64_t     len;
    size_t      count;
    size_t      used;
    bool        valid;

    layer->is_tile_layer = true;
    layer->width         = level->width;
    layer->height        = level->height;
    if (!dtr_json_opt_int(ctx, layer_obj, "width", &layer->width) ||
        !dtr_json_opt_int(ctx, layer_obj, "height", &layer->height) || layer->width <= 0 ||
        layer->height <= 0 || layer->width > CONSOLE_MAX_MAP_SIZE ||
        layer->height > CONSOLE_MAX_MAP_SIZE) {
        SDL_Log("map.json: layer '%s' must be 1 to %d tiles wide and high",
                layer->name,
                CONSOLE_MAX_MAP_SIZE);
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
    lift = prv_find_lift(ctx, data, lifts, (int32_t)(layer - level->layers));
    if (lift != NULL) {
        len = (int64_t)lift->count;
    }
    if ((lift == NULL && !dtr_json_array_length(ctx, data, &len)) ||
        (uint64_t)len != (uint64_t)count) {
        SDL_Log("map.json: layer '%s' data must hold %d x %d tiles",
                layer->name,
                layer->width,
                layer->height);
        JS_FreeValue(ctx, data);
        return false;
    }

    if (lift != NULL) {
        JS_FreeValue(ctx, data);
        // The tiles are the layer's from here on
        layer->tiles = lift->tiles;
        lift->tiles  = NULL;
        return layer->tiles != NULL;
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
                            prv_lifts_t     *lifts,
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
        return prv_parse_tile_layer(ctx, layer_obj, lifts, level, layer);
    }
    if (SDL_strcmp(type, "objectgroup") == 0) {
        return prv_parse_object_layer(ctx, layer_obj, level, layer);
    }
    SDL_Log("map.json: layer '%s' has unknown type '%s'", layer->name, type);
    return false;
}

// ------------------------------------------------------------------
// The level
// ------------------------------------------------------------------

bool dtr_map_level_set_rooms(dtr_map_level_t *level, int32_t room_w, int32_t room_h)
{
    const bool none = room_w == 0 && room_h == 0;

    if (!none && (room_w < 1 || room_h < 1 || room_w > CONSOLE_MAX_MAP_SIZE ||
                  room_h > CONSOLE_MAX_MAP_SIZE)) {
        return false;
    }
    level->room_w = room_w;
    level->room_h = room_h;
    return true;
}

/**
 * \brief           Read the size of the rooms. The engine draws nothing from it, so a map with a
 *                  wrong one loads, without rooms
 */
static void prv_parse_rooms(JSContext *ctx, JSValueConst root, dtr_map_level_t *level)
{
    int32_t room_w = 0;
    int32_t room_h = 0;

    if (!dtr_json_opt_int(ctx, root, "roomW", &room_w) ||
        !dtr_json_opt_int(ctx, root, "roomH", &room_h) ||
        !dtr_map_level_set_rooms(level, room_w, room_h)) {
        SDL_Log("map.json: roomW and roomH must both be whole numbers from 1 to %d: ignored",
                CONSOLE_MAX_MAP_SIZE);
    }
}

/**
 * \brief           Build a level from a parsed file
 * \return          The level, or NULL with the reason logged
 */
static dtr_map_level_t *prv_parse_level(JSContext   *ctx,
                                        JSValueConst root,
                                        prv_lifts_t *lifts,
                                        int32_t      tile_w,
                                        int32_t      tile_h)
{
    JSValue          layers;
    dtr_map_level_t *level;
    int64_t          layer_count;
    bool             valid;

    layer_count = 0;
    if (!dtr_json_is_object(root)) {
        SDL_Log("map.json: the top level must be an object");
        return NULL;
    }

    level = DTR_CALLOC(1, sizeof(dtr_map_level_t));
    if (level == NULL) {
        return NULL;
    }
    level->tile_w = tile_w;
    level->tile_h = tile_h;

    valid = dtr_json_opt_str(ctx, root, "name", level->name, sizeof(level->name)) &&
            dtr_json_opt_int(ctx, root, "width", &level->width) &&
            dtr_json_opt_int(ctx, root, "height", &level->height) &&
            dtr_json_opt_int(ctx, root, "tileW", &level->tile_w) &&
            dtr_json_opt_int(ctx, root, "tileH", &level->tile_h) && level->width > 0 &&
            level->height > 0 && level->width <= CONSOLE_MAX_MAP_SIZE &&
            level->height <= CONSOLE_MAX_MAP_SIZE && level->tile_w > 0 && level->tile_h > 0 &&
            level->tile_w <= DTR_MAP_JSON_MAX_TILE && level->tile_h <= DTR_MAP_JSON_MAX_TILE;
    if (!valid) {
        SDL_Log("map.json: width and height must be whole numbers from 1 to %d, "
                "and tileW and tileH from 1 to %d",
                CONSOLE_MAX_MAP_SIZE,
                DTR_MAP_JSON_MAX_TILE);
    }

    layers = JS_UNDEFINED;
    if (valid) {
        prv_parse_rooms(ctx, root, level);
        layers = dtr_json_get_own(ctx, root, "layers");
        valid  = dtr_json_array_length(ctx, layers, &layer_count) &&
                 layer_count <= CONSOLE_MAX_MAP_LAYERS;
        if (!valid) {
            SDL_Log("map.json: layers must be a list of at most %d", CONSOLE_MAX_MAP_LAYERS);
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
        valid = prv_parse_layer(ctx, layer_obj, lifts, level, &level->layers[idx]);
        JS_FreeValue(ctx, layer_obj);
    }

    JS_FreeValue(ctx, layers);

    if (!valid) {
        dtr_map_level_destroy(level, ctx);
        return NULL;
    }
    return level;
}

// ------------------------------------------------------------------
// Public API
// ------------------------------------------------------------------

/**
 * \brief           Parse a file, its tiles taken out
 * \param[out]      lifts: The tiles; free them with prv_free_lifts
 * \param[out]      root: The parsed value; free it with JS_FreeValue
 */
static bool
prv_parse_doc(JSContext *ctx, const char *json, size_t len, prv_lifts_t *lifts, JSValue *root)
{
    char  *text;
    size_t text_len;
    bool   parsed;

    lifts->count = 0;
    *root        = JS_UNDEFINED;
    if (ctx == NULL || json == NULL || len == SIZE_MAX) {
        return false;
    }
    text = prv_lift_tiles(json, len, lifts, &text_len);
    if (text == NULL) {
        return false;
    }
    parsed = dtr_json_parse(ctx, text, text_len, "map.json", root);
    DTR_FREE(text);
    if (!parsed) {
        prv_free_lifts(lifts);
    }
    return parsed;
}

bool dtr_map_json_parse(JSContext        *ctx,
                        const char       *json,
                        size_t            len,
                        int32_t           tile_w,
                        int32_t           tile_h,
                        dtr_map_level_t **out_level)
{
    prv_lifts_t lifts;
    JSValue     root;

    if (out_level == NULL) {
        return false;
    }
    *out_level = NULL;
    if (!prv_parse_doc(ctx, json, len, &lifts, &root)) {
        return false;
    }
    *out_level = prv_parse_level(ctx, root, &lifts, tile_w, tile_h);
    JS_FreeValue(ctx, root);
    prv_free_lifts(&lifts);
    return *out_level != NULL;
}

bool dtr_map_json_name(JSContext *ctx, const char *json, size_t len, char *name, size_t size)
{
    prv_lifts_t lifts;
    JSValue     root;

    if (name == NULL || size == 0) {
        return false;
    }
    name[0] = '\0';
    if (!prv_parse_doc(ctx, json, len, &lifts, &root)) {
        return false;
    }
    if (!dtr_json_is_object(root) || !dtr_json_opt_str(ctx, root, "name", name, size)) {
        name[0] = '\0';
    }
    JS_FreeValue(ctx, root);
    prv_free_lifts(&lifts);
    return true;
}

// Characters a tile takes in a list, with the comma or bracket after it
static size_t prv_tile_chars(int32_t tile)
{
    uint32_t rest  = tile < 0 ? 0u - (uint32_t)tile : (uint32_t)tile;
    size_t   chars = tile < 0 ? 3 : 2;

    while (rest > 9) {
        rest /= 10;
        ++chars;
    }
    return chars;
}

/** Text as it is written: what does not fit is left out, and said */
typedef struct prv_text_out {
    char  *text;
    size_t size;
    size_t used;
    bool   full;
} prv_text_out_t;

static void prv_put(prv_text_out_t *out, const char *text, size_t len)
{
    if (len > out->size - out->used) {
        out->full = true;
        return;
    }
    SDL_memcpy(out->text + out->used, text, len);
    out->used += len;
}

static void prv_write_tile(prv_text_out_t *out, int32_t tile)
{
    uint32_t rest = tile < 0 ? 0u - (uint32_t)tile : (uint32_t)tile;
    char     digits[11]; // of -2147483648
    size_t   at = sizeof(digits);

    do {
        digits[--at] = (char)('0' + (char)(rest % 10));
        rest /= 10;
    } while (rest > 0);
    if (tile < 0) {
        digits[--at] = '-';
    }
    prv_put(out, digits + at, sizeof(digits) - at);
}

/**
 * \brief           The indentation of the line at \p pos, or -1 in a text of one line
 */
static int32_t prv_indent_at(const char *text, size_t pos)
{
    int32_t spaces = 0;

    while (pos > 0 && text[pos - 1] != '\n') {
        --pos;
        spaces = (text[pos] == ' ') ? spaces + 1 : 0;
    }
    return (pos > 0) ? spaces : -1;
}

// Start a line, unless the text has only one
static void prv_write_line(prv_text_out_t *out, int32_t indent)
{
    if (indent < 0) {
        return;
    }
    prv_put(out, "\n", 1);
    for (int32_t idx = 0; idx < indent; ++idx) {
        prv_put(out, " ", 1);
    }
}

// The most characters prv_write_tiles can write
static size_t prv_tiles_chars(const dtr_map_layer_t *layer, int32_t indent)
{
    size_t count = (size_t)layer->width * (size_t)layer->height;
    size_t chars = 2;

    for (size_t idx = 0; idx < count; ++idx) {
        chars += prv_tile_chars(layer->tiles[idx]);
    }
    if (indent >= 0) {
        chars += ((size_t)layer->height + 1) * ((size_t)indent + PRV_INDENT + 1);
    }
    return chars;
}

// Write a layer's tiles as a list: a line for each row of the map, at the document's indentation
static void prv_write_tiles(prv_text_out_t *out, const dtr_map_layer_t *layer, int32_t indent)
{
    size_t count = (size_t)layer->width * (size_t)layer->height;

    prv_put(out, "[", 1);
    for (size_t idx = 0; idx < count; ++idx) {
        if (idx > 0) {
            prv_put(out, ",", 1);
        }
        if (idx % (size_t)layer->width == 0) {
            prv_write_line(out, indent < 0 ? indent : indent + PRV_INDENT);
        }
        prv_write_tile(out, layer->tiles[idx]);
    }
    prv_write_line(out, indent);
    prv_put(out, "]", 1);
}

char *dtr_map_json_write(const char *doc, size_t len, const dtr_map_level_t *level, size_t *out_len)
{
    prv_scan_t     scan;
    prv_text_out_t out;
    size_t         from;

    if (doc == NULL || level == NULL || out_len == NULL) {
        return NULL;
    }
    *out_len = 0;
    SDL_zero(out);
    out.size = len + 2;
    prv_scan_begin(&scan, doc, len);
    while (prv_next_data(&scan)) {
        if (scan.layer >= level->layer_count || level->layers[scan.layer].tiles == NULL) {
            return NULL; // not the document of this level
        }
        out.size += prv_tiles_chars(&level->layers[scan.layer], prv_indent_at(doc, scan.pos));
    }
    out.text = DTR_MALLOC(out.size);
    if (out.text == NULL) {
        return NULL;
    }

    from = 0;
    prv_scan_begin(&scan, doc, len);
    while (prv_next_data(&scan)) {
        prv_put(&out, doc + from, scan.pos - from);
        prv_write_tiles(&out, &level->layers[scan.layer], prv_indent_at(doc, scan.pos));
        // Past the stand-in, the layer's index
        while (scan.pos < len && doc[scan.pos] >= '0' && doc[scan.pos] <= '9') {
            ++scan.pos;
        }
        from = scan.pos;
    }
    prv_put(&out, doc + from, len - from);
    if (prv_indent_at(doc, len) >= 0) {
        prv_put(&out, "\n", 1);
    }
    prv_put(&out, "", 1); // its end
    if (out.full) {
        DTR_FREE(out.text);
        return NULL;
    }
    *out_len = out.used - 1;
    return out.text;
}
