/**
 * \file            dev_api.c
 * \brief           JS dev namespace — the editor's calls into the dev runtime
 *
 * Only the editor program has this namespace, and only the dev runtime is
 * built with it. It is internal to the dev runtime and the editor bundle, so
 * it is not in dithr.d.ts or the API reference; the editor declares its types.
 */

#include "../cart.h"
#include "../cart_fs.h"
#include "../graphics.h"
#include "../host.h"
#include "../map_json.h"
#include "../mouse.h"
#include "../utf8.h"
#include "api_common.h"

#if DEV_BUILD

// The largest picture a cartridge's label may be (MAX_LABEL in packages/sdk/lib/cartridge.js)
#define LABEL_MAX_W 640
#define LABEL_MAX_H 360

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

// dev.palette() — the project's palette, as 0xRRGGBB numbers
static JSValue js_dev_palette(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx = dtr_api_get_console(ctx)->graphics;
    JSValue         out;

    (void)this_val;
    (void)argc;
    (void)argv;
    out = JS_NewArray(ctx);
    for (int32_t idx = 0; idx < gfx->palette_count; ++idx) {
        uint32_t rgb = (gfx->colors[idx] >> 8) & 0xFFFFFFu;

        JS_SetPropertyUint32(ctx, out, (uint32_t)idx, JS_NewUint32(ctx, rgb));
    }
    return out;
}

/**
 * \brief           Read an array of 0xRRGGBB numbers
 * \param[out]      rgb: room for \p most
 * \return          How many there are, -1 if it is not an array of \p most at most, or -2
 *                  with an exception pending
 */
static int32_t prv_read_colors(JSContext *ctx, JSValueConst list, uint32_t *rgb, int32_t most)
{
    int64_t len;

    if (!JS_IsArray(list)) {
        return -1;
    }
    if (JS_GetLength(ctx, list, &len) != 0) {
        return -2;
    }
    if (len < 0 || len > most) {
        return -1;
    }
    for (int64_t idx = 0; idx < len; ++idx) {
        JSValue item = JS_GetPropertyUint32(ctx, list, (uint32_t)idx);
        int     err  = JS_ToUint32(ctx, &rgb[idx], item);

        JS_FreeValue(ctx, item);
        if (err != 0) {
            return -2;
        }
    }
    return (int32_t)len;
}

// dev.setPalette(colors) — replace the palette with 1 to 256 0xRRGGBB numbers
static JSValue
js_dev_set_palette(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    uint32_t rgb[CONSOLE_PALETTE_SIZE];
    int32_t  count;

    (void)this_val;
    count = argc < 1 ? -1 : prv_read_colors(ctx, argv[0], rgb, CONSOLE_PALETTE_SIZE);
    if (count == -2) {
        return JS_EXCEPTION;
    }
    if (count < 1) {
        return JS_FALSE;
    }
    return JS_NewBool(ctx, dtr_gfx_set_palette(dtr_api_get_console(ctx)->graphics, rgb, count));
}

// dev.uiColors(colors) — colours of the interface layer's own, numbered from 17
static JSValue js_dev_ui_colors(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    uint32_t rgb[DTR_OVERLAY_EXTRA_MAX];
    int32_t  count;

    (void)this_val;
    count = argc < 1 ? -1 : prv_read_colors(ctx, argv[0], rgb, DTR_OVERLAY_EXTRA_MAX);
    if (count == -2) {
        return JS_EXCEPTION;
    }
    if (count < 0) {
        return JS_FALSE;
    }
    return JS_NewBool(ctx, dtr_gfx_overlay_colors(dtr_api_get_console(ctx)->graphics, rgb, count));
}

// dev.loadPalette(text) — replace the palette with palette.hex text
static JSValue
js_dev_load_palette(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *text;
    size_t      len;
    bool        loaded;

    (void)this_val;
    if (argc < 1 || !JS_IsString(argv[0])) {
        return JS_FALSE;
    }
    text = JS_ToCStringLen(ctx, &len, argv[0]);
    if (text == NULL) {
        return JS_EXCEPTION;
    }
    loaded = dtr_gfx_load_palette_hex(dtr_api_get_console(ctx)->graphics, text, len);
    JS_FreeCString(ctx, text);
    return JS_NewBool(ctx, loaded);
}

// dev.removeColor(index, replacement) — remove a colour, renumbering the sheet
static JSValue
js_dev_remove_color(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;
    int32_t replacement;

    (void)this_val;
    if (argc < 2 || JS_ToInt32(ctx, &idx, argv[0]) != 0 ||
        JS_ToInt32(ctx, &replacement, argv[1]) != 0) {
        return JS_FALSE;
    }
    return JS_NewBool(ctx,
                      dtr_gfx_remove_color(dtr_api_get_console(ctx)->graphics, idx, replacement));
}

// dev.sheetNewColors() — the PNG sheet's colours that are not in the palette
static JSValue
js_dev_sheet_new_colors(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con = dtr_api_get_console(ctx);
    uint32_t       found[CONSOLE_PALETTE_SIZE];
    int32_t        count;
    JSValue        out;

    (void)this_val;
    (void)argc;
    (void)argv;
    out   = JS_NewArray(ctx);
    count = dtr_gfx_missing_colors(con->graphics,
                                   con->cart->sprite_rgba,
                                   con->cart->sprite_rgba_w,
                                   con->cart->sprite_rgba_h,
                                   found,
                                   CONSOLE_PALETTE_SIZE);
    for (int32_t idx = 0; idx < count; ++idx) {
        JS_SetPropertyUint32(ctx, out, (uint32_t)idx, JS_NewUint32(ctx, found[idx]));
    }
    return out;
}

// ------------------------------------------------------------------
// dev.loadSheet(path?) — read the project's sprite sheet again, as it changed on disk, from
// path when cart.json names another file for it now
// ------------------------------------------------------------------

static JSValue
js_dev_load_sheet(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *path;
    bool        loaded;

    (void)this_val;
    path = NULL;
    if (argc >= 1 && !JS_IsUndefined(argv[0])) {
        path = JS_ToCString(ctx, argv[0]);
        if (path == NULL) {
            return JS_EXCEPTION;
        }
    }
    loaded = dtr_console_reload_sheet(dtr_api_get_console(ctx), path);
    JS_FreeCString(ctx, path);
    return JS_NewBool(ctx, loaded);
}

// dev.loadFonts(paths) — replace the project's fonts with those in the project files, and
// return the paths of the files that could not be loaded
static JSValue
js_dev_load_fonts(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con                       = dtr_api_get_console(ctx);
    bool           loaded[CONSOLE_MAX_FONTS] = {false};
    JSValue        failed;
    int64_t        count;
    uint32_t       failures;

    (void)this_val;
    count = 0;
    if (argc >= 1 && JS_IsArray(argv[0]) && JS_GetLength(ctx, argv[0], &count) < 0) {
        return JS_EXCEPTION;
    }
    con->cart->font_count = (int32_t)SDL_min(count, CONSOLE_MAX_FONTS);
    for (int32_t idx = 0; idx < con->cart->font_count; ++idx) {
        JSValue     elem = JS_GetPropertyUint32(ctx, argv[0], (uint32_t)idx);
        const char *path = JS_ToCString(ctx, elem);

        JS_FreeValue(ctx, elem);
        if (path == NULL) {
            con->cart->font_count = idx;
            return JS_EXCEPTION;
        }
        SDL_strlcpy(con->cart->font_paths[idx], path, sizeof(con->cart->font_paths[idx]));
        JS_FreeCString(ctx, path);
    }
    dtr_console_reload_fonts(con, loaded);

    failed   = JS_NewArray(ctx);
    failures = 0;
    for (int64_t idx = 0; idx < count; ++idx) {
        if (idx >= CONSOLE_MAX_FONTS || !loaded[idx]) {
            JS_SetPropertyUint32(
                ctx, failed, failures, JS_GetPropertyUint32(ctx, argv[0], (uint32_t)idx));
            ++failures;
        }
    }
    return failed;
}

// dev.setFont(path, text) — replace the font of a listed file with one given as text
static JSValue js_dev_set_font(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *path;
    const char *text;
    size_t      len;
    bool        set = false;

    (void)this_val;
    if (argc < 2) {
        return JS_FALSE;
    }
    path = JS_ToCString(ctx, argv[0]);
    text = path != NULL ? JS_ToCStringLen(ctx, &len, argv[1]) : NULL;
    if (text != NULL) {
        set = dtr_console_set_font(dtr_api_get_console(ctx), path, text, len);
    }
    JS_FreeCString(ctx, path);
    if (text == NULL) {
        return JS_EXCEPTION;
    }
    JS_FreeCString(ctx, text);
    return JS_NewBool(ctx, set);
}

// The letters of one weight of a font, as its file has them: { A: { width, rows: "c0 a0" } }
static JSValue prv_font_letters(JSContext *ctx, const dtr_cart_font_t *font, int32_t weight)
{
    JSValue letters = JS_NewObject(ctx);

    for (int32_t idx = 0; idx < DTR_CART_FONT_COUNT; ++idx) {
        // Eight digits and a space for each row
        char    text[(CONSOLE_MAX_FONT_SIZE * 9) + 1] = "";
        char    chr[]                                 = {(char)(DTR_CART_FONT_FIRST + idx), '\0'};
        JSValue letter                                = JS_NewObject(ctx);
        size_t  len                                   = 0;

        for (int32_t row = 0; row < font->height; ++row) {
            len += (size_t)SDL_snprintf(text + len,
                                        sizeof(text) - len,
                                        "%s%08" PRIx32,
                                        row > 0 ? " " : "",
                                        font->rows[weight][idx][row]);
        }
        JS_SetPropertyStr(
            ctx, letter, "width", JS_NewInt32(ctx, font->advance[weight][idx] - font->gap));
        JS_SetPropertyStr(ctx, letter, "rows", JS_NewString(ctx, text));
        JS_SetPropertyStr(ctx, letters, chr, letter);
    }
    return letters;
}

// dev.standIns(on) — whether text shows those shapes, or the box as a game's does
static JSValue js_dev_stand_ins(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx   = dtr_api_get_console(ctx)->graphics;
    bool            shown = argc < 1 || JS_ToBool(ctx, argv[0]) > 0;

    (void)this_val;
    gfx->stand_in = shown;
    if (gfx->overlay != NULL) {
        gfx->overlay->stand_in = shown;
    }
    return JS_UNDEFINED;
}

// dev.standIn(char) — the shape shown for a character that a font lacks, as a font has a letter
static JSValue js_dev_stand_in(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char    *text;
    dtr_stand_in_t shape;
    int32_t        len;
    bool           found;
    JSValue        letter;
    JSValue        list;

    (void)this_val;
    if (argc < 1) {
        return JS_NULL;
    }
    text = JS_ToCString(ctx, argv[0]);
    if (text == NULL) {
        return JS_EXCEPTION;
    }
    found = dtr_gfx_stand_in(dtr_utf8_read(text, &len), &shape);
    JS_FreeCString(ctx, text);
    if (!found) {
        return JS_NULL;
    }
    letter = JS_NewObject(ctx);
    list   = JS_NewArray(ctx);
    for (int32_t row = 0; row < shape.height; ++row) {
        uint32_t bits = (uint32_t)shape.rows[row] << (32 - shape.width);

        JS_SetPropertyUint32(ctx, list, (uint32_t)row, JS_NewUint32(ctx, bits));
    }
    JS_SetPropertyStr(ctx, letter, "width", JS_NewInt32(ctx, shape.width));
    JS_SetPropertyStr(ctx, letter, "rows", list);
    return letter;
}

// dev.builtInFont(size, family) — one of dithr's own fonts, as a font's file has it, with no name
static JSValue
js_dev_built_in_font(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_cart_font_t  *font;
    dtr_font_size_t   size   = DTR_FONT_SIZE_XS;
    dtr_font_family_t family = DTR_FONT_FAMILY_MAVEE_MONO;
    const char       *name;
    bool              found = argc >= 2;
    JSValue           made;

    (void)this_val;
    if (found) {
        name  = JS_ToCString(ctx, argv[0]);
        found = name != NULL && dtr_gfx_font_size_from_name(name, &size);
        JS_FreeCString(ctx, name);
        name  = found ? JS_ToCString(ctx, argv[1]) : NULL;
        found = name != NULL && dtr_gfx_font_family_from_name(name, &family);
        JS_FreeCString(ctx, name);
        if (JS_HasException(ctx)) {
            return JS_EXCEPTION;
        }
    }
    font = found ? DTR_MALLOC(sizeof(*font)) : NULL;
    if (found && font == NULL) {
        return JS_ThrowOutOfMemory(ctx);
    }
    if (!found || !dtr_gfx_font_copy(family, size, font)) {
        DTR_FREE(font);
        return JS_NULL;
    }
    made = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, made, "height", JS_NewInt32(ctx, font->height));
    JS_SetPropertyStr(ctx, made, "gap", JS_NewInt32(ctx, font->gap));
    if (family == DTR_FONT_FAMILY_MAVEE_MONO) {
        JS_SetPropertyStr(ctx, made, "width", JS_NewInt32(ctx, font->advance[0][0] - font->gap));
    }
    if (font->has_italic) {
        JSValue italic = JS_NewObject(ctx);

        JS_SetPropertyStr(ctx, italic, "right", JS_NewInt32(ctx, font->upright));
        JS_SetPropertyStr(ctx, italic, "left", JS_NewInt32(ctx, font->back));
        JS_SetPropertyStr(ctx, made, "italic", italic);
    }
    JS_SetPropertyStr(ctx, made, "letters", prv_font_letters(ctx, font, 0));
    if (font->has_bold) {
        JS_SetPropertyStr(ctx, made, "bold", prv_font_letters(ctx, font, 1));
    }
    DTR_FREE(font);
    return made;
}

// dev.loadMap(path, slot?) — replace the map in a slot (the first) with the project file,
// as it changed on disk
static JSValue js_dev_load_map(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *path;
    bool        loaded;
    int32_t     slot;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }
    slot = 0;
    if (argc >= 2 && !JS_IsUndefined(argv[1]) && JS_ToInt32(ctx, &slot, argv[1]) < 0) {
        return JS_EXCEPTION;
    }
    path = JS_ToCString(ctx, argv[0]);
    if (path == NULL) {
        return JS_EXCEPTION;
    }
    loaded = dtr_console_reload_map(dtr_api_get_console(ctx), path, slot);
    JS_FreeCString(ctx, path);
    return JS_NewBool(ctx, loaded);
}

// dev.removeMap(slot) — take a map out of the project, the ones after it moving down a slot
static JSValue
js_dev_remove_map(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t slot;

    (void)this_val;
    slot = -1;
    if (argc >= 1 && JS_ToInt32(ctx, &slot, argv[0]) < 0) {
        return JS_EXCEPTION;
    }
    return JS_NewBool(ctx, dtr_console_remove_map(dtr_api_get_console(ctx), slot));
}

// dev.moveLayer(from, to) — put a layer of the map in use at another place in its stack
static JSValue
js_dev_move_layer(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_cart_t *cart;
    int32_t     from;
    int32_t     to;

    (void)this_val;
    from = -1;
    to   = -1;
    if (argc >= 2 && (JS_ToInt32(ctx, &from, argv[0]) < 0 || JS_ToInt32(ctx, &to, argv[1]) < 0)) {
        return JS_EXCEPTION;
    }
    cart = dtr_api_get_console(ctx)->cart;
    if (cart->current_map < 0 || cart->current_map >= cart->map_count) {
        return JS_FALSE;
    }
    return JS_NewBool(ctx, dtr_map_level_move_layer(cart->maps[cart->current_map], from, to));
}

// The level in a slot of the project, or NULL
static dtr_map_level_t *prv_level_at(const dtr_cart_t *cart, int32_t slot)
{
    return (slot >= 0 && slot < cart->map_count) ? cart->maps[slot] : NULL;
}

/*
 * Write a number into a new result object, or into a result list. Defined, not set: a
 * setter on Object.prototype or Array.prototype would run JS, which can change the maps
 */
static void prv_def_int(JSContext *ctx, JSValueConst obj, const char *key, int32_t num)
{
    JS_DefinePropertyValueStr(ctx, obj, key, JS_NewInt32(ctx, num), JS_PROP_C_W_E);
}

static void prv_def_cell(JSContext *ctx, JSValueConst arr, uint32_t idx, int32_t num)
{
    JS_DefinePropertyValueUint32(ctx, arr, idx, JS_NewInt32(ctx, num), JS_PROP_C_W_E);
}

/*
 * dev.roomSize(slot?) — the room size of the map in a slot (the one in use) as { w, h }, zeroes
 * for a map with no rooms and for no map
 */
static JSValue js_dev_room_size(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t      *cart  = dtr_api_get_console(ctx)->cart;
    int32_t                slot  = dtr_api_opt_int(ctx, argc, argv, 0, cart->current_map);
    const dtr_map_level_t *level = prv_level_at(cart, slot);
    int32_t                wid   = level != NULL ? level->room_w : 0;
    int32_t                hgt   = level != NULL ? level->room_h : 0;
    JSValue                size;

    (void)this_val;
    size = JS_NewObject(ctx);
    if (!JS_IsException(size)) {
        prv_def_int(ctx, size, "w", wid);
        prv_def_int(ctx, size, "h", hgt);
    }
    return size;
}

// dev.setRoomSize(w, h) — give the map in use a room size in tiles; 0, 0 is no rooms
static JSValue
js_dev_set_room_size(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t *cart = dtr_api_get_console(ctx)->cart;
    // The numbers first: reading them may run JS that changes the maps
    int32_t          wid = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    int32_t          hgt = dtr_api_opt_int(ctx, argc, argv, 1, -1);
    dtr_map_level_t *level;

    (void)this_val;
    level = prv_level_at(cart, cart->current_map);
    return JS_NewBool(ctx, level != NULL && dtr_map_level_set_rooms(level, wid, hgt));
}

/*
 * dev.saveMap(path, slot?, name?) — write the map in a slot (the one in use) to a
 * project file, with another name if one is given. The JSON of map.data(slot) without its
 * tile size, laid out to be read: a line for each row of tiles. The tiles do not pass
 * through the heap
 */
static JSValue js_dev_save_map(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t *cart = dtr_api_get_console(ctx)->cart;
    dtr_map_level_t  *level;
    const char       *path;
    const char       *doc;
    char             *text;
    size_t            len;
    size_t            text_len;
    int32_t           slot;
    JSValue           obj;
    JSValue           json;
    JSValue           res;

    (void)this_val;
    slot = cart->current_map;
    if (argc >= 2 && !JS_IsUndefined(argv[1]) && JS_ToInt32(ctx, &slot, argv[1]) < 0) {
        return JS_EXCEPTION;
    }
    level = prv_level_at(cart, slot);
    if (argc < 1 || level == NULL) {
        return JS_FALSE;
    }

    obj = dtr_map_level_to_js(ctx, level, false);
    if (argc >= 3 && JS_IsString(argv[2])) {
        JS_SetPropertyStr(ctx, obj, "name", JS_DupValue(ctx, argv[2]));
    }
    json = JS_JSONStringify(ctx, obj, JS_UNDEFINED, JS_NewInt32(ctx, 4));
    JS_FreeValue(ctx, obj);
    doc = JS_IsException(json) ? NULL : JS_ToCStringLen(ctx, &len, json);
    JS_FreeValue(ctx, json);
    if (doc == NULL) {
        return JS_EXCEPTION;
    }
    // Again: making the document may run JS that changes the maps. No text comes of no level
    level = prv_level_at(cart, slot);
    text  = dtr_map_json_write(doc, len, level, &text_len);
    JS_FreeCString(ctx, doc);
    if (text == NULL) {
        return JS_FALSE;
    }

    path = JS_ToCString(ctx, argv[0]);
    res  = JS_EXCEPTION;
    if (path != NULL) {
        res = dtr_api_save_file(ctx, "saveMap", path, text, text_len);
        JS_FreeCString(ctx, path);
    }
    DTR_FREE(text);
    return res;
}

/*
 * dev.mapName(path) — the name a map file gives its map, '' if it gives none, null
 * if it is not valid JSON, and undefined if it cannot be read
 */
static JSValue js_dev_map_name(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con = dtr_api_get_console(ctx);
    const char          *path;
    char                *json;
    char                 name[256];
    size_t               len;
    bool                 valid;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }
    path = JS_ToCString(ctx, argv[0]);
    if (path == NULL) {
        return JS_EXCEPTION;
    }
    json = dtr_cart_fs_path_ok(path) ?
               (char *)dtr_cart_fs_load(con->cart, DTR_CART_FS_CART, path, &len) :
               NULL;
    JS_FreeCString(ctx, path);
    if (json == NULL) {
        return JS_UNDEFINED;
    }
    valid = dtr_map_json_name(ctx, json, len, name, sizeof(name));
    SDL_free(json);
    return valid ? JS_NewString(ctx, name) : JS_NULL;
}

// The tiles of a tile layer of the map in use, or NULL
static dtr_map_layer_t *prv_tile_layer(JSContext *ctx, int argc, JSValueConst *argv)
{
    const dtr_cart_t *cart = dtr_api_get_console(ctx)->cart;
    // The number first: reading it may run JS that changes the maps
    int32_t                idx = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    const dtr_map_level_t *level;

    level = prv_level_at(cart, cart->current_map);
    if (level == NULL || idx < 0 || idx >= level->layer_count || level->layers[idx].tiles == NULL) {
        return NULL;
    }
    return &level->layers[idx];
}

/*
 * dev.layerTiles(layer) — { w, tiles }: how wide a tile layer of the map in use is, and
 * its tiles, an Int32Array, row by row; null for another layer
 */
static JSValue
js_dev_layer_tiles(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_map_layer_t *layer = prv_tile_layer(ctx, argc, argv);
    JSValue                buf;
    JSValue                tiles;
    JSValue                res;

    (void)this_val;
    if (layer == NULL) {
        return JS_NULL;
    }
    buf = JS_NewArrayBufferCopy(ctx,
                                (const uint8_t *)layer->tiles,
                                (size_t)layer->width * (size_t)layer->height * sizeof(int32_t));
    if (JS_IsException(buf)) {
        return JS_EXCEPTION;
    }
    tiles = JS_NewTypedArray(ctx, 1, (JSValueConst *)&buf, JS_TYPED_ARRAY_INT32);
    JS_FreeValue(ctx, buf);
    if (JS_IsException(tiles)) {
        return JS_EXCEPTION;
    }
    res = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, res, "w", JS_NewInt32(ctx, layer->width));
    JS_SetPropertyStr(ctx, res, "tiles", tiles);
    return res;
}

/*
 * dev.drawMapSmall(layer, sx, sy, dx, dy, cols, rows, cellW, cellH) — draw a part of a tile
 * layer of the map in use as map.draw does, with each tile shrunk to cellW by cellH pixels,
 * no larger than the cart's tile: the MAP tab's view below zoom 1, a layer in one call
 */
static JSValue
js_dev_draw_map_small(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t         *con    = dtr_api_get_console(ctx);
    int32_t                sx     = dtr_api_opt_int(ctx, argc, argv, 1, 0);
    int32_t                sy     = dtr_api_opt_int(ctx, argc, argv, 2, 0);
    int32_t                dx     = dtr_api_opt_int(ctx, argc, argv, 3, 0);
    int32_t                dy     = dtr_api_opt_int(ctx, argc, argv, 4, 0);
    int32_t                cols   = dtr_api_opt_int(ctx, argc, argv, 5, 0);
    int32_t                rows   = dtr_api_opt_int(ctx, argc, argv, 6, 0);
    int32_t                cell_w = dtr_api_opt_int(ctx, argc, argv, 7, 0);
    int32_t                cell_h = dtr_api_opt_int(ctx, argc, argv, 8, 0);
    const dtr_map_layer_t *layer;

    (void)this_val;
    // The layer is looked up last: reading a number may run JS that changes the maps
    layer = prv_tile_layer(ctx, argc, argv);
    if (layer == NULL) {
        return JS_UNDEFINED;
    }
    dtr_gfx_map_draw_small(con->graphics,
                           layer->tiles,
                           layer->width,
                           layer->height,
                           sx,
                           sy,
                           cols,
                           rows,
                           dx,
                           dy,
                           cell_w,
                           cell_h);
    return JS_UNDEFINED;
}

/*
 * dev.tilesOver(layer, most, slot) — { tile, x, y, cells }: the first cell, row by row, of a
 * tile layer of the map in a slot (the one in use) whose tile is not one of 0 to most, and
 * how many such cells the layer has; null when it has none, and for another layer. The
 * tiles stay out of the JS heap
 */
static JSValue
js_dev_tiles_over(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t      *cart = dtr_api_get_console(ctx)->cart;
    int32_t                idx  = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    int32_t                most = dtr_api_opt_int(ctx, argc, argv, 1, 0);
    int32_t                slot = dtr_api_opt_int(ctx, argc, argv, 2, cart->current_map);
    const dtr_map_level_t *level;
    const dtr_map_layer_t *layer;
    size_t                 count;
    size_t                 first;
    int32_t                cells;
    JSValue                res;

    (void)this_val;
    level = prv_level_at(cart, slot);
    if (level == NULL || idx < 0 || idx >= level->layer_count || level->layers[idx].tiles == NULL) {
        return JS_NULL;
    }
    layer = &level->layers[idx];
    count = (size_t)layer->width * (size_t)layer->height;
    first = 0;
    cells = 0;
    for (size_t pos = 0; pos < count; ++pos) {
        if (layer->tiles[pos] > most || layer->tiles[pos] < 0) {
            if (cells == 0) {
                first = pos;
            }
            ++cells;
        }
    }
    if (cells == 0) {
        return JS_NULL;
    }
    res = JS_NewObject(ctx);
    if (!JS_IsException(res)) {
        prv_def_int(ctx, res, "tile", layer->tiles[first]);
        prv_def_int(ctx, res, "x", (int32_t)(first % (size_t)layer->width));
        prv_def_int(ctx, res, "y", (int32_t)(first / (size_t)layer->width));
        prv_def_int(ctx, res, "cells", cells);
    }
    return res;
}

/** The most tiles dev.tilesWith looks for, the highest of them, and the most cells it hands back.
 */
#define DEV_TILES_WITH_LIST  4096
#define DEV_TILES_WITH_TILE  (1 << 20)
#define DEV_TILES_WITH_CELLS 4096

/*
 * The tiles of a list for dev.tilesWith: each item that is a whole number a layer can hold, in
 * `out`, which has room for DEV_TILES_WITH_LIST. Returns how many there are and sets `highest`,
 * or -1 with an exception pending. Reading an item may run the game's JS, which may change the
 * maps: nothing of theirs is looked at before the list is read
 */
static int32_t
prv_read_tiles(JSContext *ctx, JSValueConst list, int64_t len, int32_t *out, int32_t *highest)
{
    int32_t kept = 0;

    *highest = 0;
    for (int64_t pos = 0; pos < len; ++pos) {
        JSValue item = JS_GetPropertyUint32(ctx, list, (uint32_t)pos);
        double  num  = 0.0;
        int     err  = JS_ToFloat64(ctx, &num, item);

        JS_FreeValue(ctx, item);
        if (err != 0) {
            return -1;
        }
        if (num >= 1.0 && num <= (double)DEV_TILES_WITH_TILE && num == SDL_floor(num)) {
            out[kept] = (int32_t)num;
            *highest  = out[kept] > *highest ? out[kept] : *highest;
            ++kept;
        }
    }
    return kept;
}

/*
 * dev.tilesWith(layer, tiles, slot?, most?) — the cells of a tile layer of the map in a slot
 * (the one in use) that hold one of the tiles of a list: how many there are, and the first
 * `most` of them row by row, each as x, y and its tile in one array. Null for another layer
 * and for a list that is none
 */
static JSValue
js_dev_tiles_with(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_cart_t      *cart  = dtr_api_get_console(ctx)->cart;
    int32_t                idx   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    int32_t                slot  = dtr_api_opt_int(ctx, argc, argv, 2, cart->current_map);
    double                 asked = (double)DEV_TILES_WITH_CELLS;
    int32_t                most;
    const dtr_map_level_t *level;
    const dtr_map_layer_t *layer;
    int32_t               *list;
    uint8_t               *wanted;
    int32_t                kept;
    int32_t                highest;
    int64_t                len;
    size_t                 count;
    int32_t                cells;
    uint32_t               put;
    JSValue                found;
    JSValue                res;

    (void)this_val;
    if (argc < 2 || !JS_IsArray(argv[1])) {
        return JS_NULL;
    }
    if (argc >= 4 && !JS_IsUndefined(argv[3]) && JS_ToFloat64(ctx, &asked, argv[3]) != 0) {
        return JS_EXCEPTION;
    }
    // A count that is not a number is the default one
    if (asked != asked) {
        asked = (double)DEV_TILES_WITH_CELLS;
    }
    most = asked <= 0.0                          ? 0 :
           asked >= (double)DEV_TILES_WITH_CELLS ? DEV_TILES_WITH_CELLS :
                                                   (int32_t)asked;
    if (JS_GetLength(ctx, argv[1], &len) != 0) {
        return JS_EXCEPTION;
    }
    if (len > DEV_TILES_WITH_LIST) {
        return JS_NULL;
    }
    list = DTR_MALLOC(((size_t)len + 1) * sizeof(*list));
    if (list == NULL) {
        return JS_ThrowOutOfMemory(ctx);
    }
    kept = prv_read_tiles(ctx, argv[1], len, list, &highest);
    if (kept < 0) {
        DTR_FREE(list);
        return JS_EXCEPTION;
    }
    // Only now the map: reading the list may have changed it
    level = prv_level_at(cart, slot);
    if (level == NULL || idx < 0 || idx >= level->layer_count || level->layers[idx].tiles == NULL) {
        DTR_FREE(list);
        return JS_NULL;
    }
    // Which tiles are looked for, a byte each, up to the highest
    wanted = DTR_CALLOC((size_t)highest + 1, sizeof(*wanted));
    if (wanted == NULL) {
        DTR_FREE(list);
        return JS_ThrowOutOfMemory(ctx);
    }
    for (int32_t pos = 0; pos < kept; ++pos) {
        wanted[list[pos]] = 1;
    }
    DTR_FREE(list);
    layer = &level->layers[idx];
    count = (size_t)layer->width * (size_t)layer->height;
    cells = 0;
    put   = 0;
    found = JS_NewArray(ctx);
    if (JS_IsException(found)) {
        DTR_FREE(wanted);
        return JS_EXCEPTION;
    }
    for (size_t pos = 0; pos < count; ++pos) {
        int32_t tile = layer->tiles[pos];

        if (tile <= 0 || tile > highest || wanted[tile] == 0) {
            continue;
        }
        if (cells < most) {
            prv_def_cell(ctx, found, put++, (int32_t)(pos % (size_t)layer->width));
            prv_def_cell(ctx, found, put++, (int32_t)(pos / (size_t)layer->width));
            prv_def_cell(ctx, found, put++, tile);
        }
        ++cells;
    }
    DTR_FREE(wanted);
    res = JS_NewObject(ctx);
    if (JS_IsException(res)) {
        JS_FreeValue(ctx, found);
        return JS_EXCEPTION;
    }
    prv_def_int(ctx, res, "cells", cells);
    JS_DefinePropertyValueStr(ctx, res, "found", found, JS_PROP_C_W_E);
    return res;
}

/*
 * dev.setLayerTiles(layer, tiles, w) — give a tile layer of the map in use the tiles of an
 * Int32Array with rows of w. What does not fit is left out, and what it lacks is empty
 */
static JSValue
js_dev_set_layer_tiles(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t          wid = dtr_api_opt_int(ctx, argc, argv, 2, 0);
    dtr_map_layer_t *layer;
    JSValue          buf;
    const uint8_t   *bytes;
    size_t           off;
    size_t           len;
    size_t           buf_len;

    (void)this_val;
    // The layer is looked up last: reading a number may run JS that changes the maps
    layer = prv_tile_layer(ctx, argc, argv);
    if (layer == NULL || wid <= 0 || JS_GetTypedArrayType(argv[1]) != JS_TYPED_ARRAY_INT32) {
        return JS_FALSE;
    }
    buf = JS_GetTypedArrayBuffer(ctx, argv[1], &off, &len, NULL);
    if (JS_IsException(buf)) {
        return JS_EXCEPTION;
    }
    bytes = JS_GetArrayBuffer(ctx, &buf_len, buf);
    if (bytes == NULL || off > buf_len || len > buf_len - off) {
        JS_FreeValue(ctx, buf);
        return JS_FALSE;
    }
    SDL_memset(
        layer->tiles, 0, (size_t)layer->width * (size_t)layer->height * sizeof(*layer->tiles));
    for (int32_t row = 0; row < layer->height; ++row) {
        size_t start = (size_t)row * (size_t)wid * sizeof(int32_t);

        if (start >= len) {
            break;
        }
        SDL_memcpy(&layer->tiles[(size_t)row * (size_t)layer->width],
                   bytes + off + start,
                   SDL_min((size_t)SDL_min(wid, layer->width) * sizeof(int32_t), len - start));
    }
    JS_FreeValue(ctx, buf);
    return JS_TRUE;
}

// dev.playSfx(idx, note, channel) — play one of the editor's sounds from a note on
static JSValue js_dev_play_sfx(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    con = dtr_api_get_console(ctx);
    return JS_NewBool(ctx,
                      dtr_synth_sfx_play_from(con->synth,
                                              con->audio,
                                              dtr_api_opt_int(ctx, argc, argv, 0, -1),
                                              dtr_api_opt_int(ctx, argc, argv, 2, 0),
                                              dtr_api_opt_int(ctx, argc, argv, 1, 0)));
}

// dev.playPattern(idx) — play one of the editor's music patterns round and round
static JSValue
js_dev_play_pattern(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    con = dtr_api_get_console(ctx);
    return JS_NewBool(ctx,
                      dtr_synth_music_play_round(
                          con->synth, con->audio, dtr_api_opt_int(ctx, argc, argv, 0, -1)));
}

_Static_assert(DTR_SYNTH_MAX_SFX == DTR_SYNTH_MAX_PATTERNS, "dev.setNames: one list does for both");

/**
 * dev.setNames(kind, names) — what the editor calls its sounds ('sfx') or its
 * music patterns ('music'). The game that plays gets them as well, at once: a
 * push of the music would stop what plays
 */
static JSValue js_dev_set_names(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_name_t names[DTR_SYNTH_MAX_SFX];
    dtr_console_t   *con;
    dtr_console_t   *game;
    const char      *kind;
    bool             music;
    bool             known;

    (void)this_val;
    kind = (argc >= 2) ? JS_ToCString(ctx, argv[0]) : NULL;
    if (kind == NULL) {
        return JS_ThrowTypeError(ctx, "dev.setNames: expected 'sfx' or 'music', and the names");
    }
    music = SDL_strcmp(kind, "music") == 0;
    known = music || SDL_strcmp(kind, "sfx") == 0;
    JS_FreeCString(ctx, kind);
    if (!known || !JS_IsArray(argv[1])) {
        return JS_ThrowTypeError(ctx, "dev.setNames: expected 'sfx' or 'music', and the names");
    }

    SDL_zeroa(names);
    for (uint32_t idx = 0; idx < countof(names); ++idx) {
        JSValue     val;
        const char *text;

        val  = JS_GetPropertyUint32(ctx, argv[1], idx);
        text = JS_IsString(val) ? JS_ToCString(ctx, val) : NULL;
        if (text != NULL) {
            SDL_strlcpy(names[idx].text, text, sizeof(names[idx].text));
            JS_FreeCString(ctx, text);
        }
        JS_FreeValue(ctx, val);
    }
    con = dtr_api_get_console(ctx);
    dtr_synth_api_set_names(con->synth, names, music);
    game = dtr_host_game(con->host);
    if (game != NULL) {
        dtr_synth_api_set_names(game->synth, names, music);
    }
    return JS_UNDEFINED;
}

// dev.musicTime() — seconds into the pattern that the editor's music plays, or -1
static JSValue
js_dev_music_time(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewFloat64(ctx, dtr_synth_music_time(dtr_api_get_console(ctx)->synth));
}

// dev.fileChanges(now) — project files changed on disk since the last call;
// now looks at once instead of using the host's last look
static JSValue
js_dev_file_changes(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = dtr_api_get_console(ctx)->host;

    (void)this_val;
    if (argc >= 1 && JS_ToBool(ctx, argv[0]) > 0) {
        (void)dtr_host_watch_files(host);
    }
    return dtr_host_take_changes(host, ctx);
}

// ------------------------------------------------------------------
// The game: dev.play(), dev.stop(), dev.playing(), dev.gameFocused()
// ------------------------------------------------------------------

/** The host the editor runs in, or NULL (a console made without one) */
static dtr_host_t *prv_host(JSContext *ctx)
{
    return dtr_api_get_console(ctx)->host;
}

// Play the project from its saved files, after this frame (a game playing restarts)
static JSValue js_dev_play(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    dtr_host_request_game(prv_host(ctx), true);
    return JS_UNDEFINED;
}

// Stop the game after this frame, discarding what it changed
static JSValue js_dev_stop(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    dtr_host_request_game(prv_host(ctx), false);
    return JS_UNDEFINED;
}

static JSValue js_dev_playing(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewBool(ctx, dtr_host_game(prv_host(ctx)) != NULL);
}

// The table of light that the game has, as gfx.shades takes it: { table, levels, tints, dither },
// or null when none is playing or it has no light
static JSValue
js_dev_game_shades(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *game   = dtr_host_game(prv_host(ctx));
    const dtr_shades_t  *shades = (game != NULL) ? &game->graphics->shades : NULL;
    JSValue              obj;

    (void)this_val;
    (void)argc;
    (void)argv;
    if (shades == NULL || shades->table == NULL) {
        return JS_NULL;
    }
    obj = JS_NewObject(ctx);
    dtr_api_def_str(ctx,
                    obj,
                    "table",
                    JS_NewUint8ArrayCopy(ctx,
                                         shades->table,
                                         (size_t)shades->levels * (size_t)shades->tints *
                                             CONSOLE_PALETTE_SIZE));
    dtr_api_def_str(ctx, obj, "levels", JS_NewInt32(ctx, shades->levels));
    dtr_api_def_str(ctx, obj, "tints", JS_NewInt32(ctx, shades->tints));
    dtr_api_def_str(ctx, obj, "dither", JS_NewBool(ctx, shades->dither));
    return obj;
}

/*
 * Whether the game has the keyboard. true gives it to a game in its panel; one
 * in a window of its own has it while that window does.
 */
static JSValue
js_dev_game_focused(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);

    (void)this_val;
    if (argc >= 1 && JS_IsBool(argv[0]) && JS_ToBool(ctx, argv[0]) == 1 &&
        dtr_host_game(host) != NULL && host->programs[host->game].window == NULL) {
        dtr_host_set_focus(host, host->game);
    }
    return JS_NewBool(ctx, dtr_host_game(host) != NULL && host->focus == host->game);
}

// ------------------------------------------------------------------
// dev.listFolder(dir?) — what one folder of the project holds
// ------------------------------------------------------------------

typedef struct {
    JSContext *ctx;
    JSValue    files;
    JSValue    dirs;
    uint32_t   file_count;
    uint32_t   dir_count;
    bool       failed;
} prv_folder_t;

static SDL_EnumerationResult prv_folder_cb(void *userdata, const char *dirname, const char *fname)
{
    prv_folder_t *out = (prv_folder_t *)userdata;
    char          full[1024];
    SDL_PathInfo  info;
    JSValue       name;

    // Never through a link, as sys.listFiles never goes
    if (SDL_snprintf(full, sizeof(full), "%s%s", dirname, fname) >= (int)sizeof(full) ||
        dtr_cart_fs_is_link(full) || !SDL_GetPathInfo(full, &info)) {
        return SDL_ENUM_CONTINUE;
    }
    if (info.type != SDL_PATHTYPE_DIRECTORY && info.type != SDL_PATHTYPE_FILE) {
        return SDL_ENUM_CONTINUE;
    }
    name = JS_NewString(out->ctx, fname);
    if (JS_IsException(name)) {
        out->failed = true;
        return SDL_ENUM_FAILURE;
    }
    if (info.type == SDL_PATHTYPE_DIRECTORY) {
        JS_SetPropertyUint32(out->ctx, out->dirs, out->dir_count, name);
        ++out->dir_count;
    } else {
        JS_SetPropertyUint32(out->ctx, out->files, out->file_count, name);
        ++out->file_count;
    }
    return SDL_ENUM_CONTINUE;
}

/*
 * { files, dirs }: the names of the files and of the folders in one folder of
 * the project (its own folder with no argument), in no order, or null when it
 * cannot be listed. Nothing below the folder is read: sys.listFiles reads the
 * whole tree, which from a project's own folder is all of node_modules.
 */
static JSValue
js_dev_list_folder(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *con = dtr_api_get_console(ctx);
    const char          *rel = NULL;
    char                 full[1024];
    prv_folder_t         out;
    JSValue              res;
    bool                 found;

    (void)this_val;
    if (con->cart == NULL || dtr_cart_fs_is_archive(con->cart)) {
        return JS_NULL;
    }
    if (argc >= 1 && !JS_IsUndefined(argv[0])) {
        rel = JS_ToCString(ctx, argv[0]);
        if (rel == NULL) {
            return JS_EXCEPTION;
        }
    }
    if (rel != NULL && rel[0] != '\0') {
        found = dtr_cart_fs_resolve_for(
            con->cart, rel, DTR_CART_FS_READ, con->is_editor, full, sizeof(full));
    } else {
        found = SDL_snprintf(full, sizeof(full), "%s/", con->cart->base_path) < (int)sizeof(full);
    }
    if (rel != NULL) {
        JS_FreeCString(ctx, rel);
    }
    if (!found) {
        return JS_NULL;
    }
    out.ctx        = ctx;
    out.files      = JS_NewArray(ctx);
    out.dirs       = JS_NewArray(ctx);
    out.file_count = 0;
    out.dir_count  = 0;
    out.failed     = false;
    if (!SDL_EnumerateDirectory(full, prv_folder_cb, &out)) {
        JS_FreeValue(ctx, out.files);
        JS_FreeValue(ctx, out.dirs);
        // Out of memory for a name is the exception it left; a folder not there is null
        return out.failed ? JS_EXCEPTION : JS_NULL;
    }
    res = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, res, "files", out.files);
    JS_SetPropertyStr(ctx, res, "dirs", out.dirs);
    return res;
}

// ------------------------------------------------------------------
// dev.moveFile(from, to), dev.copyFile(from, to) — a project file under another name
// ------------------------------------------------------------------

/*
 * Give a project file another name (move) or make a second one of it (copy),
 * its bytes as they are. false when from is not a file, to is there already,
 * a path is refused, to's folder is not there or the disk said no. Neither is
 * told to the editor as a change on disk.
 */
static JSValue prv_file_to(JSContext *ctx, int argc, JSValueConst *argv, bool move)
{
    dtr_console_t *con = dtr_api_get_console(ctx);
    const char    *from;
    const char    *dest;
    char           from_full[1024];
    char           dest_full[1024];
    SDL_PathInfo   info;
    bool           done = false;

    if (argc < 2 || con->cart == NULL || dtr_cart_fs_is_archive(con->cart)) {
        return JS_FALSE;
    }
    from = JS_ToCString(ctx, argv[0]);
    if (from == NULL) {
        return JS_EXCEPTION;
    }
    dest = JS_ToCString(ctx, argv[1]);
    if (dest == NULL) {
        JS_FreeCString(ctx, from);
        return JS_EXCEPTION;
    }
    if (dtr_cart_fs_resolve_for(con->cart,
                                from,
                                move ? DTR_CART_FS_WRITE : DTR_CART_FS_READ,
                                con->is_editor,
                                from_full,
                                sizeof(from_full)) &&
        dtr_cart_fs_resolve_for(
            con->cart, dest, DTR_CART_FS_WRITE, con->is_editor, dest_full, sizeof(dest_full)) &&
        SDL_GetPathInfo(from_full, &info) && info.type == SDL_PATHTYPE_FILE &&
        !SDL_GetPathInfo(dest_full, NULL)) {
        done = move ? SDL_RenamePath(from_full, dest_full) : SDL_CopyFile(from_full, dest_full);
        // A copy that stopped part of the way is not left as if it were the file
        if (!done && !move) {
            (void)SDL_RemovePath(dest_full);
        }
    }
    if (done) {
        if (move) {
            dtr_host_wrote(con->host, con, from);
            dtr_console_wrote(con, from_full);
        }
        dtr_host_wrote(con->host, con, dest);
        dtr_console_wrote(con, dest_full);
    }
    JS_FreeCString(ctx, from);
    JS_FreeCString(ctx, dest);
    return JS_NewBool(ctx, done);
}

static JSValue js_dev_move_file(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return prv_file_to(ctx, argc, argv, true);
}

static JSValue js_dev_copy_file(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return prv_file_to(ctx, argc, argv, false);
}

// ------------------------------------------------------------------
// dev.makeFolder(path), dev.moveFolder(from, to), dev.deleteFolder(path)
// ------------------------------------------------------------------

/**
 * \brief           Where a folder that may be made, moved or deleted is on disk
 *
 * No name in it starts with a dot (.git, .dithr, and "." itself) or is empty:
 * the project's own folder is never one.
 */
static bool prv_folder_path(const dtr_console_t *con, const char *rel, char *full, size_t size)
{
    bool fresh = true;

    if (con->cart == NULL || dtr_cart_fs_is_archive(con->cart) || rel == NULL) {
        return false;
    }
    for (const char *pos = rel; *pos != '\0'; ++pos) {
        bool sep = *pos == '/' || *pos == '\\';

        if (fresh && (sep || *pos == '.')) {
            return false;
        }
        fresh = sep;
    }
    return !fresh &&
           dtr_cart_fs_resolve_for(con->cart, rel, DTR_CART_FS_WRITE, con->is_editor, full, size);
}

static bool prv_is_folder(const char *full)
{
    SDL_PathInfo info;

    return SDL_GetPathInfo(full, &info) && info.type == SDL_PATHTYPE_DIRECTORY;
}

/** Whether a new folder can be put at \p full: nothing is there, and the folder it is to be in is
 */
static bool prv_folder_free(const char *full)
{
    char  parent[1024];
    char *cut;

    if (SDL_GetPathInfo(full, NULL) || dtr_cart_fs_is_link(full)) {
        return false;
    }
    (void)SDL_strlcpy(parent, full, sizeof(parent));
    cut = SDL_strrchr(parent, '/');
    if (cut == NULL) {
        return true; // in the working folder
    }
    *cut = '\0';
    return parent[0] == '\0' || prv_is_folder(parent);
}

// Make a folder in one that is there. false when something has the name or it cannot be
static JSValue
js_dev_make_folder(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *rel;
    char        full[1024];
    bool        done;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }
    rel = JS_ToCString(ctx, argv[0]);
    if (rel == NULL) {
        return JS_EXCEPTION;
    }
    done = prv_folder_path(dtr_api_get_console(ctx), rel, full, sizeof(full)) &&
           prv_folder_free(full) && SDL_CreateDirectory(full);
    JS_FreeCString(ctx, rel);
    return JS_NewBool(ctx, done);
}

/*
 * Put a folder somewhere else, with all that is in it. false when from is not a
 * folder, something is at to, or to's folder is not there or is in from. Not
 * told to the editor as a change on disk.
 */
static JSValue
js_dev_move_folder(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con = dtr_api_get_console(ctx);
    const char    *from;
    const char    *dest;
    char           from_full[1024];
    char           dest_full[1024];
    bool           done;

    (void)this_val;
    if (argc < 2) {
        return JS_FALSE;
    }
    from = JS_ToCString(ctx, argv[0]);
    if (from == NULL) {
        return JS_EXCEPTION;
    }
    dest = JS_ToCString(ctx, argv[1]);
    if (dest == NULL) {
        JS_FreeCString(ctx, from);
        return JS_EXCEPTION;
    }
    // The disk refuses a folder put inside itself
    done = prv_folder_path(con, from, from_full, sizeof(from_full)) &&
           prv_folder_path(con, dest, dest_full, sizeof(dest_full)) && prv_is_folder(from_full) &&
           prv_folder_free(dest_full) && SDL_RenamePath(from_full, dest_full);
    if (done) {
        dtr_host_moved(con->host, con, from, dest);
    }
    JS_FreeCString(ctx, from);
    JS_FreeCString(ctx, dest);
    return JS_NewBool(ctx, done);
}

/** Everything in a folder, each folder before what is in it */
typedef struct prv_tree {
    char  **paths;
    int32_t count;
    int32_t cap;
    int32_t depth;
    bool    failed;
} prv_tree_t;

/** \brief          Deepest folder deleted: more is not a project's */
#define PRV_TREE_MAX_DEPTH 32

static bool prv_tree_add(prv_tree_t *tree, const char *path)
{
    if (tree->count == tree->cap) {
        int32_t cap   = tree->cap > 0 ? tree->cap * 2 : 64;
        char  **grown = DTR_REALLOC((void *)tree->paths, (size_t)cap * sizeof(*grown));

        if (grown == NULL) {
            return false;
        }
        tree->paths = grown;
        tree->cap   = cap;
    }
    tree->paths[tree->count] = SDL_strdup(path);
    if (tree->paths[tree->count] == NULL) {
        return false;
    }
    ++tree->count;
    return true;
}

static SDL_EnumerationResult SDLCALL prv_tree_cb(void       *userdata,
                                                 const char *dirname,
                                                 const char *fname)
{
    prv_tree_t *tree = (prv_tree_t *)userdata;
    char        full[1024];

    if (SDL_snprintf(full, sizeof(full), "%s%s", dirname, fname) >= (int)sizeof(full) ||
        !prv_tree_add(tree, full)) {
        tree->failed = true;
        return SDL_ENUM_FAILURE;
    }
    // A link is deleted itself: what it leads to is not the project's
    if (dtr_cart_fs_is_link(full) || !prv_is_folder(full)) {
        return SDL_ENUM_CONTINUE;
    }
    if (tree->depth >= PRV_TREE_MAX_DEPTH) {
        tree->failed = true;
        return SDL_ENUM_FAILURE;
    }
    ++tree->depth;
    if (!SDL_EnumerateDirectory(full, prv_tree_cb, tree)) {
        tree->failed = true;
    }
    --tree->depth;
    return tree->failed ? SDL_ENUM_FAILURE : SDL_ENUM_CONTINUE;
}

/*
 * Delete a folder and all that is in it. It is listed whole first: if that
 * cannot be done nothing is deleted. false when something is left.
 */
static bool prv_delete_tree(dtr_console_t *con, const char *full, const char *rel)
{
    prv_tree_t tree;
    size_t     full_len;
    bool       listed;
    bool       done;

    SDL_zero(tree);
    full_len = SDL_strlen(full);
    listed   = prv_tree_add(&tree, full) && SDL_EnumerateDirectory(full, prv_tree_cb, &tree) &&
               !tree.failed;
    done     = listed;
    // What is in a folder goes before the folder
    for (int32_t idx = tree.count - 1; idx >= 0; --idx) {
        char *path = tree.paths[idx];

        if (listed) {
            char was[1024];

            if (!SDL_RemovePath(path)) {
                done = false;
            }
            // Not a change on disk to tell the editor about, nor a game's to reload for
            if (SDL_snprintf(was, sizeof(was), "%s%s", rel, path + full_len) < (int)sizeof(was)) {
                dtr_host_wrote(con->host, con, was);
            }
            dtr_console_wrote(con, path);
        }
        SDL_free(path);
    }
    DTR_FREE((void *)tree.paths);
    return done;
}

static JSValue
js_dev_delete_folder(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con = dtr_api_get_console(ctx);
    const char    *rel;
    char           full[1024];
    bool           done;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }
    rel = JS_ToCString(ctx, argv[0]);
    if (rel == NULL) {
        return JS_EXCEPTION;
    }
    done = prv_folder_path(con, rel, full, sizeof(full)) && prv_is_folder(full) &&
           prv_delete_tree(con, full, rel);
    JS_FreeCString(ctx, rel);
    return JS_NewBool(ctx, done);
}

// ------------------------------------------------------------------
// dev.pause(on?) and dev.step() — the game standing still
// ------------------------------------------------------------------

/*
 * true makes the game stand still from its next frame on, false lets it go on.
 * Returns whether a game is playing and is paused.
 */
static JSValue js_dev_pause(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);

    (void)this_val;
    if (argc >= 1 && !JS_IsUndefined(argv[0])) {
        if (!JS_IsBool(argv[0])) {
            return JS_ThrowTypeError(ctx, "dev.pause: expected true or false");
        }
        dtr_host_pause_game(host, JS_ToBool(ctx, argv[0]) == 1);
    }
    return JS_NewBool(ctx, dtr_host_game_paused(host));
}

// Run one frame of the paused game; false when there is none
static JSValue js_dev_step(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewBool(ctx, dtr_host_step_game(prv_host(ctx)));
}

// ------------------------------------------------------------------
// dev.gameStats() — how the game is doing
// ------------------------------------------------------------------

/*
 * { fps, target, frame, error }, or null when no game is playing. fps is the
 * game's frames over the last whole second of them, 0 in its first second;
 * target is the frames a second it asks for; frame is how many it has run;
 * error is the message of the uncaught error that stopped its code, or null
 * while it runs.
 */
static JSValue
js_dev_game_stats(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *game = dtr_host_game(prv_host(ctx));
    JSValue              out;

    (void)this_val;
    (void)argc;
    (void)argv;
    if (game == NULL) {
        return JS_NULL;
    }
    out = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, out, "fps", JS_NewFloat64(ctx, (double)game->fps_run));
    JS_SetPropertyStr(ctx, out, "target", JS_NewInt32(ctx, game->target_fps));
    JS_SetPropertyStr(ctx, out, "frame", JS_NewFloat64(ctx, (double)game->frame_count));
    if (game->runtime != NULL && game->runtime->error_active) {
        JS_SetPropertyStr(ctx, out, "error", JS_NewString(ctx, game->runtime->error_msg));
    } else {
        JS_SetPropertyStr(ctx, out, "error", JS_NULL);
    }
    return out;
}

// ------------------------------------------------------------------
// dev.gameFrames(after) — the times of the game's last frames
// ------------------------------------------------------------------

/*
 * The frames the game ran after frame number `after`, oldest first, of the
 * last DTR_CONSOLE_FRAME_LOG it ran: each { frame, dt, fps, fixed, update,
 * draw, markers }. dt is the seconds the frame lasted for the game; fps is
 * the game's frames over the last whole second as the frame ended, 0 in its
 * first second; fixed, update and draw are the milliseconds its _fixedUpdate
 * steps, its _update and its _draw took; markers has the milliseconds of
 * each sys.perfBegin that was ended in the frame, by name. Empty when no
 * game is playing.
 */
static JSValue
js_dev_game_frames(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *game = dtr_host_game(prv_host(ctx));
    JSValue              out;
    double               after;
    uint64_t             first;
    uint32_t             count;

    (void)this_val;
    out = JS_NewArray(ctx);
    if (game == NULL) {
        return out;
    }
    after = 0.0;
    if (argc > 0 && JS_ToFloat64(ctx, &after, argv[0]) != 0) {
        JS_FreeValue(ctx, out);
        return JS_EXCEPTION;
    }
    // Not a number, or one before the first frame: every frame that is kept
    if (!(after >= 0.0)) {
        after = 0.0;
    }
    if (after >= (double)game->frame_count) {
        return out;
    }
    first = (uint64_t)after + 1;
    if (game->frame_count - first >= DTR_CONSOLE_FRAME_LOG) {
        first = game->frame_count - DTR_CONSOLE_FRAME_LOG + 1;
    }
    count = 0;
    for (uint64_t frame = first; frame <= game->frame_count; ++frame) {
        const dtr_frame_times_t *log = dtr_console_frame(game, frame);
        JSValue                  item;
        JSValue                  markers;

        if (log == NULL) {
            continue;
        }
        item = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, item, "frame", JS_NewFloat64(ctx, (double)log->frame));
        JS_SetPropertyStr(ctx, item, "dt", JS_NewFloat64(ctx, (double)log->delta));
        JS_SetPropertyStr(ctx, item, "fps", JS_NewFloat64(ctx, (double)log->fps));
        JS_SetPropertyStr(ctx, item, "fixed", JS_NewFloat64(ctx, (double)log->fixed_update_ms));
        JS_SetPropertyStr(ctx, item, "update", JS_NewFloat64(ctx, (double)log->update_ms));
        JS_SetPropertyStr(ctx, item, "draw", JS_NewFloat64(ctx, (double)log->draw_ms));
        markers = JS_NewObject(ctx);
        for (int32_t idx = 0; idx < log->marker_count; ++idx) {
            // Defined, not set: a marker may have any name, __proto__ too
            JS_DefinePropertyValueStr(ctx,
                                      markers,
                                      log->markers[idx].label,
                                      JS_NewFloat64(ctx, (double)log->markers[idx].elapsed_ms),
                                      JS_PROP_C_W_E);
        }
        JS_SetPropertyStr(ctx, item, "markers", markers);
        JS_SetPropertyUint32(ctx, out, count, item);
        ++count;
    }
    return out;
}

// ------------------------------------------------------------------
// dev.gameMemory() — the memory the game's code has
// ------------------------------------------------------------------

/*
 * { used, limit } in bytes, or null when no game is playing: what the game's
 * code and its values take, and the most they may (cart.json's
 * runtime.memoryLimitMB). Counting walks everything the game holds, so it is
 * not for every frame.
 */
static JSValue
js_dev_game_memory(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_console_t *game = dtr_host_game(prv_host(ctx));
    JSMemoryUsage        usage;
    JSValue              out;

    (void)this_val;
    (void)argc;
    (void)argv;
    if (game == NULL || game->runtime == NULL || game->runtime->rt == NULL) {
        return JS_NULL;
    }
    JS_ComputeMemoryUsage(game->runtime->rt, &usage);
    out = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, out, "used", JS_NewFloat64(ctx, (double)usage.malloc_size));
    JS_SetPropertyStr(ctx, out, "limit", JS_NewFloat64(ctx, (double)usage.malloc_limit));
    return out;
}

// ------------------------------------------------------------------
// dev.gameUsage() — how near the playing game came to its limits
// ------------------------------------------------------------------

/*
 * What sys.usage gives the game, for every name at once: { maxDrawCmds:
 * { now, most, limit }, ... }, or null when no game is playing. Measures the
 * game's memory too, so it is not for every frame.
 */
static JSValue
js_dev_game_usage(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *game = dtr_host_game(prv_host(ctx));
    JSValue        out;
    JSValue        item;

    (void)this_val;
    (void)argc;
    (void)argv;
    if (game == NULL || game->runtime == NULL || game->runtime->rt == NULL) {
        return JS_NULL;
    }
    dtr_console_measure_heap(game);
    out = JS_NewObject(ctx);
    for (int32_t idx = 0; idx < DTR_USAGE_KEY_COUNT; ++idx) {
        const dtr_usage_count_t *count = &game->usage.counts[idx];

        item = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, item, "now", JS_NewFloat64(ctx, count->now));
        JS_SetPropertyStr(ctx, item, "most", JS_NewFloat64(ctx, count->most));
        JS_SetPropertyStr(ctx,
                          item,
                          "limit",
                          JS_NewFloat64(ctx, dtr_console_usage_limit(game, (dtr_usage_key_t)idx)));
        JS_SetPropertyStr(ctx, out, dtr_usage_name((dtr_usage_key_t)idx), item);
    }
    return out;
}

// ------------------------------------------------------------------
// dev.savePicture(path) — the game's picture, as a file
// ------------------------------------------------------------------

/**
 * \brief           The game's picture, made as small as a cartridge's label is; NULL when there
 *                  is none
 */
static SDL_Surface *prv_label_picture(dtr_host_t *host)
{
    SDL_Surface *full;
    SDL_Surface *label;
    uint32_t    *pixels;
    int32_t      width;
    int32_t      height;
    float        scale;

    pixels = dtr_host_game_picture(host, &width, &height);
    if (pixels == NULL) {
        return NULL;
    }
    scale = SDL_min((float)LABEL_MAX_W / (float)width, (float)LABEL_MAX_H / (float)height);
    scale = SDL_min(scale, 1.0f);
    label = NULL;
    full  = SDL_CreateSurfaceFrom(
        width, height, SDL_PIXELFORMAT_ARGB8888, pixels, width * (int32_t)sizeof(uint32_t));
    if (full != NULL) {
        label = SDL_ScaleSurface(full,
                                 SDL_max(1, (int)SDL_lroundf((float)width * scale)),
                                 SDL_max(1, (int)SDL_lroundf((float)height * scale)),
                                 SDL_SCALEMODE_LINEAR);
        SDL_DestroySurface(full);
    }
    DTR_FREE(pixels);
    return label;
}

/*
 * Save the picture the game shows to a project file, as a PNG of at most
 * 640x360 pixels: a cartridge's label. An expanding game draws once more for
 * it, at its own size (dtr_host_game_picture). false when no game is playing, its
 * code threw or it could not be written; throws for a path that is not allowed.
 */
static JSValue
js_dev_save_picture(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    SDL_Surface  *picture;
    SDL_IOStream *file;
    const char   *rel;
    const char   *data;
    JSValue       res;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }
    rel = JS_ToCString(ctx, argv[0]);
    if (rel == NULL) {
        return JS_EXCEPTION;
    }
    // A path that is not allowed has the game draw nothing
    res = dtr_api_save_file(ctx, "savePicture", rel, NULL, 0);
    if (!JS_IsBool(res) || JS_ToBool(ctx, res) != 1) {
        JS_FreeCString(ctx, rel);
        return res;
    }
    res     = JS_FALSE;
    picture = prv_label_picture(prv_host(ctx));
    file    = SDL_IOFromDynamicMem();
    if (picture != NULL && file != NULL && SDL_SavePNG_IO(picture, file, false)) {
        data = SDL_GetPointerProperty(
            SDL_GetIOProperties(file), SDL_PROP_IOSTREAM_DYNAMIC_MEMORY_POINTER, NULL);
        if (data != NULL) {
            res = dtr_api_save_file(ctx, "savePicture", rel, data, (size_t)SDL_GetIOSize(file));
        }
    }
    if (file != NULL) {
        SDL_CloseIO(file);
    }
    SDL_DestroySurface(picture);
    JS_FreeCString(ctx, rel);
    return res;
}

// ------------------------------------------------------------------
// dev.pngInfo(path) — a picture of the project
// ------------------------------------------------------------------

/** What a PNG starts with: its signature and its header, the two sides first and last how it is
 * laced. */
#define DTR_PNG_START 29

/** Its size as the header has it: whether the rest reads as a picture is not looked at. */
static JSValue js_dev_png_info(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    static const uint8_t mark[] = {
        0x89, 'P', 'N', 'G', '\r', '\n', 0x1A, '\n', 0, 0, 0, 13, 'I', 'H', 'D', 'R'};
    const dtr_console_t *con = dtr_api_get_console(ctx);
    const char          *rel;
    SDL_IOStream        *file = NULL;
    char                 full[1024];
    uint8_t              head[DTR_PNG_START];
    Sint64               bytes = 0;
    Uint32               width;
    Uint32               height;
    JSValue              res;
    bool                 is_png = false;

    (void)this_val;
    if (argc < 1 || con->cart == NULL || dtr_cart_fs_is_archive(con->cart)) {
        return JS_NULL;
    }
    rel = JS_ToCString(ctx, argv[0]);
    if (rel == NULL) {
        return JS_EXCEPTION;
    }
    if (dtr_cart_fs_resolve_for(
            con->cart, rel, DTR_CART_FS_READ, con->is_editor, full, sizeof(full))) {
        file = SDL_IOFromFile(full, "rb");
    }
    JS_FreeCString(ctx, rel);
    if (file != NULL) {
        is_png = SDL_ReadIO(file, head, sizeof(head)) == sizeof(head) &&
                 SDL_memcmp(head, mark, sizeof(mark)) == 0;
        bytes  = SDL_GetIOSize(file);
        SDL_CloseIO(file);
    }
    if (!is_png) {
        return JS_NULL;
    }
    SDL_memcpy(&width, &head[sizeof(mark)], sizeof(width));
    SDL_memcpy(&height, &head[sizeof(mark) + sizeof(width)], sizeof(height));
    res = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, res, "width", JS_NewUint32(ctx, SDL_Swap32BE(width)));
    JS_SetPropertyStr(ctx, res, "height", JS_NewUint32(ctx, SDL_Swap32BE(height)));
    JS_SetPropertyStr(ctx, res, "interlaced", JS_NewBool(ctx, head[DTR_PNG_START - 1] != 0));
    JS_SetPropertyStr(ctx, res, "bytes", JS_NewInt64(ctx, bytes));
    return res;
}

// ------------------------------------------------------------------
// dev.gameView(x, y, w, h, scale?) — the game's panel
// ------------------------------------------------------------------

/*
 * Reserve a panel for the game, in editor pixels, at scale 0 (fit) or n
 * (exactly n physical pixels per game pixel). Returns where the game is drawn,
 * { x, y, w, h, zoom } with zoom in physical pixels per game pixel, or null
 * when no game is playing. While the game is in its own window the panel is
 * kept for its return, the scale applies there, and x, y, w and h are in
 * that window's physical pixels.
 */
static JSValue js_dev_game_view(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);
    double      nums[4];
    int32_t     scale;
    SDL_FRect   rect;
    JSValue     out;

    (void)this_val;
    for (int32_t idx = 0; idx < 4; ++idx) {
        nums[idx] = 0.0;
        if (idx < argc && JS_ToFloat64(ctx, &nums[idx], argv[idx]) != 0) {
            return JS_EXCEPTION;
        }
        // Editor pixels: anything else (NaN, infinities) is a mistake
        if (!(nums[idx] >= -1.0e6 && nums[idx] <= 1.0e6)) {
            return JS_ThrowRangeError(ctx, "dev.gameView: expected a rectangle in editor pixels");
        }
    }
    if (dtr_host_game(host) == NULL) {
        return JS_NULL;
    }
    scale = dtr_api_opt_int(ctx, argc, argv, 4, 0);
    rect  = dtr_host_set_view(
        host,
        host->game,
        (SDL_FRect){(float)nums[0], (float)nums[1], (float)nums[2], (float)nums[3]},
        scale);
    out = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, out, "x", JS_NewFloat64(ctx, rect.x));
    JS_SetPropertyStr(ctx, out, "y", JS_NewFloat64(ctx, rect.y));
    JS_SetPropertyStr(ctx, out, "w", JS_NewFloat64(ctx, rect.w));
    JS_SetPropertyStr(ctx, out, "h", JS_NewFloat64(ctx, rect.h));
    JS_SetPropertyStr(ctx, out, "zoom", JS_NewFloat64(ctx, host->programs[host->game].view.zoom));
    return out;
}

// ------------------------------------------------------------------
// dev.popOut(out?) and dev.gameWindow(rect?) — the game's own window
// ------------------------------------------------------------------

/*
 * true shows the game in a window of its own, at once and for every game
 * played after; false shows it in its panel. Returns whether it is shown in
 * a window of its own: false when that window could not open.
 */
static JSValue js_dev_pop_out(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);

    (void)this_val;
    if (argc >= 1 && !JS_IsUndefined(argv[0])) {
        if (!JS_IsBool(argv[0])) {
            return JS_ThrowTypeError(ctx, "dev.popOut: expected true or false");
        }
        (void)dtr_host_pop_out(host, JS_ToBool(ctx, argv[0]) == 1);
    }
    return JS_NewBool(ctx, host != NULL && host->pop_out);
}

/** Read { x, y, w, h } from an object; false with an exception thrown, which names \p call */
static bool prv_read_rect(JSContext *ctx, JSValueConst obj, const char *call, SDL_Rect *rect)
{
    static const char *const keys[4] = {"x", "y", "w", "h"};
    int32_t                  vals[4];

    if (!JS_IsObject(obj)) {
        (void)JS_ThrowTypeError(ctx, "%s: expected { x, y, w, h }", call);
        return false;
    }
    for (int32_t idx = 0; idx < 4; ++idx) {
        JSValue val;
        double  num;
        int     failed;

        val    = JS_GetPropertyStr(ctx, obj, keys[idx]);
        failed = JS_ToFloat64(ctx, &num, val);
        JS_FreeValue(ctx, val);
        if (failed != 0) {
            return false;
        }
        // Desktop coordinates: anything else (missing, NaN, infinities) is a mistake
        if (!(num >= -1.0e6 && num <= 1.0e6)) {
            (void)JS_ThrowRangeError(ctx, "%s: expected numbers x, y, w and h", call);
            return false;
        }
        vals[idx] = (int32_t)num;
    }
    *rect = (SDL_Rect){vals[0], vals[1], vals[2], vals[3]};
    return true;
}

/** A rectangle as { x, y, w, h } */
static JSValue prv_rect_object(JSContext *ctx, const SDL_Rect *rect)
{
    JSValue out = JS_NewObject(ctx);

    JS_SetPropertyStr(ctx, out, "x", JS_NewInt32(ctx, rect->x));
    JS_SetPropertyStr(ctx, out, "y", JS_NewInt32(ctx, rect->y));
    JS_SetPropertyStr(ctx, out, "w", JS_NewInt32(ctx, rect->w));
    JS_SetPropertyStr(ctx, out, "h", JS_NewInt32(ctx, rect->h));
    return out;
}

/*
 * Where the game's window opens, { x, y, w, h } in desktop coordinates, or
 * null before it has been anywhere. Give one to set it; returns whether it
 * was taken (a size from 1 to CONSOLE_MAX_WINDOW_SIZE).
 */
static JSValue
js_dev_game_window(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);
    SDL_Rect    rect;

    (void)this_val;
    if (argc >= 1 && !JS_IsUndefined(argv[0])) {
        if (!prv_read_rect(ctx, argv[0], "dev.gameWindow", &rect)) {
            return JS_EXCEPTION;
        }
        return JS_NewBool(ctx, host != NULL && dtr_host_set_pop_rect(host, rect));
    }
    if (host == NULL || host->pop_rect.w < 1) {
        return JS_NULL;
    }
    return prv_rect_object(ctx, &host->pop_rect);
}

// ------------------------------------------------------------------
// dev.editorWindow(place?) — where the editor's own window is
// ------------------------------------------------------------------

/*
 * { x, y, w, h, maximized } in desktop coordinates, the place being the one it
 * has when it is not maximised; null while it is where it opens by default.
 * Give one as the editor starts, to open there: returns whether it was taken,
 * which it is not once the window is shown.
 */
static JSValue
js_dev_editor_window(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);
    SDL_Rect    rect;
    JSValue     val;
    bool        maximized;

    (void)this_val;
    if (argc >= 1 && !JS_IsUndefined(argv[0])) {
        if (!prv_read_rect(ctx, argv[0], "dev.editorWindow", &rect)) {
            return JS_EXCEPTION;
        }
        val       = JS_GetPropertyStr(ctx, argv[0], "maximized");
        maximized = JS_IsBool(val) && JS_ToBool(ctx, val) == 1;
        JS_FreeValue(ctx, val);
        return JS_NewBool(ctx, dtr_host_set_editor_rect(host, rect, maximized));
    }
    if (host == NULL || host->edit_rect.w < 1) {
        return JS_NULL;
    }
    val = prv_rect_object(ctx, &host->edit_rect);
    JS_SetPropertyStr(ctx, val, "maximized", JS_NewBool(ctx, host->edit_max));
    return val;
}

// ------------------------------------------------------------------
// dev.uiScale(scale?) — the editor's UI scale
// ------------------------------------------------------------------

/*
 * scale: a whole number from 1 to DTR_HOST_MAX_UI_SCALE, or 1.25, 1.5 or 1.75,
 * or 0 for automatic; it applies from the next frame. Returns the scale in use
 * now: window pixels per editor pixel, which need not be one of those.
 */
static JSValue js_dev_ui_scale(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);

    (void)this_val;
    if (argc >= 1 && !JS_IsUndefined(argv[0])) {
        double scale;

        if (JS_ToFloat64(ctx, &scale, argv[0]) != 0) {
            return JS_EXCEPTION;
        }
        // A NaN fails the comparisons; a number in range is safe to narrow
        if (!(scale >= 0.0 && scale <= (double)DTR_HOST_MAX_UI_SCALE) ||
            !dtr_host_valid_ui_scale((float)scale) ||
            (host != NULL && !dtr_host_set_ui_scale(host, (float)scale))) {
            return JS_ThrowRangeError(ctx,
                                      "dev.uiScale: expected 0, 1.25, 1.5, 1.75 or a whole "
                                      "number from 1 to %d",
                                      DTR_HOST_MAX_UI_SCALE);
        }
    }
    return JS_NewFloat64(ctx, host != NULL ? (double)host->ui_scale_now : 1.0);
}

// ------------------------------------------------------------------
// dev.cursor(name) — the system pointer over the editor
// ------------------------------------------------------------------

static JSValue js_dev_cursor(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    static const char *const names[DTR_CURSOR_COUNT] = {
        [DTR_CURSOR_ARROW]    = "arrow",
        [DTR_CURSOR_TEXT]     = "text",
        [DTR_CURSOR_RESIZE_X] = "resizeX",
        [DTR_CURSOR_RESIZE_Y] = "resizeY",
        [DTR_CURSOR_MOVE]     = "move",
    };
    const char *name;
    int32_t     found = -1;

    (void)this_val;
    name = argc >= 1 ? JS_ToCString(ctx, argv[0]) : NULL;
    if (argc >= 1 && name == NULL) {
        return JS_EXCEPTION;
    }
    for (int32_t idx = 0; name != NULL && idx < DTR_CURSOR_COUNT; ++idx) {
        if (SDL_strcmp(name, names[idx]) == 0) {
            found = idx;
        }
    }
    JS_FreeCString(ctx, name);
    if (found < 0) {
        return JS_ThrowRangeError(
            ctx, "dev.cursor: expected 'arrow', 'text', 'resizeX', 'resizeY' or 'move'");
    }
    dtr_api_get_console(ctx)->mouse->cursor = (dtr_cursor_t)found;
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// dev.windowTitle(text) — the title of the editor's window
// ------------------------------------------------------------------

static JSValue
js_dev_window_title(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);
    const char *text;

    (void)this_val;
    if (argc < 1 || !JS_IsString(argv[0])) {
        return JS_ThrowTypeError(ctx, "dev.windowTitle: expected a string");
    }
    text = JS_ToCString(ctx, argv[0]);
    if (text == NULL) {
        return JS_EXCEPTION;
    }
    if (host != NULL && !SDL_SetWindowTitle(host->window, text)) {
        SDL_Log("SDL_SetWindowTitle failed: %s", SDL_GetError());
    }
    JS_FreeCString(ctx, text);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// dev.systemTheme() — whether the system is light or dark
// ------------------------------------------------------------------

// SDL keeps the answer as the system's events come in, so it can be asked every frame
static JSValue
js_dev_system_theme(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    switch (SDL_GetSystemTheme()) {
        case SDL_SYSTEM_THEME_LIGHT:
            return JS_NewString(ctx, "light");
        case SDL_SYSTEM_THEME_DARK:
            return JS_NewString(ctx, "dark");
        default:
            return JS_NULL;
    }
}

// ------------------------------------------------------------------
// dev.push(kind) — copy an edited asset into the game
// ------------------------------------------------------------------

static JSValue js_dev_push(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    static const struct {
        const char *name;
        uint32_t    kind;
    } kinds[] = {
        {"sheet", DTR_ASSET_SHEET},
        {"flags", DTR_ASSET_FLAGS},
        {"map", DTR_ASSET_MAP},
        {"sfx", DTR_ASSET_SFX},
        {"music", DTR_ASSET_MUSIC},
        {"palette", DTR_ASSET_PALETTE},
        {"font", DTR_ASSET_FONT},
        {"scene", DTR_ASSET_SCENE},
    };
    const char *name;
    uint32_t    kind;

    (void)this_val;
    name = (argc >= 1) ? JS_ToCString(ctx, argv[0]) : NULL;
    if (name == NULL) {
        return JS_ThrowTypeError(ctx, "dev.push: expected an asset name");
    }
    kind = 0;
    for (size_t idx = 0; idx < countof(kinds); ++idx) {
        if (SDL_strcmp(name, kinds[idx].name) == 0) {
            kind = kinds[idx].kind;
        }
    }
    JS_FreeCString(ctx, name);
    if (kind == 0) {
        return JS_ThrowTypeError(
            ctx,
            "dev.push: expected 'sheet', 'flags', 'map', 'sfx', 'music', 'palette', 'font' "
            "or 'scene'");
    }
    dtr_host_push(prv_host(ctx), kind);
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// dev.settings(text?) — the editor's personal settings file
// ------------------------------------------------------------------

/*
 * A file or folder in the folder the editor keeps its personal settings in,
 * the same for every project: the settings_dir option's folder, or else
 * dithr's folder in the operating system's user settings folder, beside the
 * folders of the games' saves. False when there is none.
 */
static bool prv_settings_file(const dtr_host_t *host, const char *name, char *out, size_t out_sz)
{
    const char *dir  = host->programs[DTR_HOST_MAIN].options.settings_dir;
    char       *pref = NULL;
    const char *sep;
    size_t      len;
    int         written;

    if (dir == NULL) {
        // With no organisation, the folder is <user settings>/dithr/
        pref = SDL_GetPrefPath(NULL, "dithr");
        if (pref == NULL) {
            return false;
        }
        dir = pref;
    }
    len     = SDL_strlen(dir);
    sep     = len > 0 && (dir[len - 1] == '/' || dir[len - 1] == '\\') ? "" : "/";
    written = SDL_snprintf(out, out_sz, "%s%s%s", dir, sep, name);
    SDL_free(pref);
    return written > 0 && (size_t)written < out_sz;
}

// The editor's settings file
static bool prv_settings_path(const dtr_host_t *host, char *out, size_t out_sz)
{
    return prv_settings_file(host, "editor.json", out, out_sz);
}

/*
 * No argument: the file's text, or undefined when there is none. A string:
 * write it as the file's text; returns whether it was written.
 */
static JSValue js_dev_settings(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_host_t *host = prv_host(ctx);
    bool              writing;
    char              path[1024];
    size_t            len;
    void             *data;
    JSValue           out;

    (void)this_val;
    writing = argc >= 1 && !JS_IsUndefined(argv[0]);
    if (writing && !JS_IsString(argv[0])) {
        return JS_ThrowTypeError(ctx, "dev.settings: expected a string");
    }
    if (host == NULL || !prv_settings_path(host, path, sizeof(path))) {
        return writing ? JS_FALSE : JS_UNDEFINED;
    }
    if (writing) {
        const char *text;
        bool        saved;

        text = JS_ToCStringLen(ctx, &len, argv[0]);
        if (text == NULL) {
            return JS_EXCEPTION;
        }
        saved = dtr_cart_fs_save_atomic(path, text, len);
        JS_FreeCString(ctx, text);
        return JS_NewBool(ctx, saved);
    }
    data = SDL_LoadFile(path, &len);
    if (data == NULL) {
        return JS_UNDEFINED;
    }
    out = JS_NewStringLen(ctx, (const char *)data, len);
    SDL_free(data);
    return out;
}

// dev.settingsPath() — where that file is, for the editor to show
static JSValue
js_dev_settings_path(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_host_t *host = prv_host(ctx);
    char              path[1024];

    (void)this_val;
    (void)argc;
    (void)argv;
    if (host == NULL || !prv_settings_path(host, path, sizeof(path))) {
        return JS_UNDEFINED;
    }
    return JS_NewString(ctx, path);
}

// ------------------------------------------------------------------
// dev.themeFiles(), dev.themeFile(name), dev.showThemes() — your own themes
// ------------------------------------------------------------------

// The folder of the theme files, in the settings folder
#define THEMES_DIR "themes"
// The most theme files listed, and the largest one read
#define THEME_FILES_MAX 32
#define THEME_FILE_MAX  65536 // 64 KiB

/*
 * Whether the first `len` characters of a name are one of Windows' devices
 * (CON, NUL, COM1, ...), which a file of that name opens on older Windows.
 */
static bool prv_device_name(const char *name, size_t len)
{
    static const char *const devices[] = {"CON", "PRN", "AUX", "NUL"};

    for (size_t idx = 0; idx < sizeof(devices) / sizeof(devices[0]); ++idx) {
        if (len == 3 && SDL_strncasecmp(name, devices[idx], 3) == 0) {
            return true;
        }
    }
    return len == 4 &&
           (SDL_strncasecmp(name, "COM", 3) == 0 || SDL_strncasecmp(name, "LPT", 3) == 0) &&
           name[3] >= '1' && name[3] <= '9';
}

/*
 * Whether a name is one of a theme file: `<name>.json`, in the themes folder
 * itself, not hidden. Case is ignored in the extension.
 */
static bool prv_theme_name_ok(const char *name)
{
    size_t len = SDL_strlen(name);

    if (len <= 5 || len > 64 || name[0] == '.' || SDL_strcasecmp(name + len - 5, ".json") != 0) {
        return false;
    }
    for (const char *at = name; *at != '\0'; ++at) {
        if (*at == '/' || *at == '\\' || *at == ':' || (unsigned char)*at < 32) {
            return false;
        }
    }
    return !prv_device_name(name, len - 5);
}

typedef struct {
    JSContext *ctx;
    JSValue    files;
    uint32_t   count;
    bool       failed;
} prv_themes_t;

static SDL_EnumerationResult prv_themes_cb(void *userdata, const char *dirname, const char *fname)
{
    prv_themes_t *out = (prv_themes_t *)userdata;
    char          full[1024];
    SDL_PathInfo  info;
    JSValue       file;

    if (out->count >= THEME_FILES_MAX) {
        return SDL_ENUM_SUCCESS;
    }
    // Never through a link
    if (!prv_theme_name_ok(fname) ||
        SDL_snprintf(full, sizeof(full), "%s%s", dirname, fname) >= (int)sizeof(full) ||
        dtr_cart_fs_is_link(full) || !SDL_GetPathInfo(full, &info) ||
        info.type != SDL_PATHTYPE_FILE) {
        return SDL_ENUM_CONTINUE;
    }
    file = JS_NewObject(out->ctx);
    if (JS_IsException(file)) {
        out->failed = true;
        return SDL_ENUM_FAILURE;
    }
    JS_SetPropertyStr(out->ctx, file, "file", JS_NewString(out->ctx, fname));
    // In milliseconds, as Date has it
    JS_SetPropertyStr(
        out->ctx, file, "modified", JS_NewFloat64(out->ctx, (double)info.modify_time / 1e6));
    JS_SetPropertyStr(out->ctx, file, "size", JS_NewFloat64(out->ctx, (double)info.size));
    JS_SetPropertyUint32(out->ctx, out->files, out->count, file);
    ++out->count;
    return SDL_ENUM_CONTINUE;
}

/*
 * { path, files }: the themes folder, and its theme files as
 * { file, modified, size }, in no order and at most THEME_FILES_MAX of them;
 * files is empty while there is no folder. Undefined without a settings folder.
 */
static JSValue
js_dev_theme_files(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_host_t *host = prv_host(ctx);
    char              path[1024];
    char              dir[1024];
    prv_themes_t      out;
    JSValue           res;

    (void)this_val;
    (void)argc;
    (void)argv;
    if (host == NULL || !prv_settings_file(host, THEMES_DIR, path, sizeof(path)) ||
        SDL_snprintf(dir, sizeof(dir), "%s/", path) >= (int)sizeof(dir)) {
        return JS_UNDEFINED;
    }
    out.ctx    = ctx;
    out.files  = JS_NewArray(ctx);
    out.count  = 0;
    out.failed = false;
    if (JS_IsException(out.files)) {
        return JS_EXCEPTION;
    }
    if (!dtr_cart_fs_is_link(path)) {
        // A folder not there yet lists nothing
        (void)SDL_EnumerateDirectory(dir, prv_themes_cb, &out);
    }
    if (out.failed) {
        JS_FreeValue(ctx, out.files);
        return JS_EXCEPTION;
    }
    res = JS_NewObject(ctx);
    JS_SetPropertyStr(ctx, res, "path", JS_NewString(ctx, path));
    JS_SetPropertyStr(ctx, res, "files", out.files);
    return res;
}

// dev.themeFile(name) — a theme file's text, or undefined when it cannot be read
static JSValue
js_dev_theme_file(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_host_t *host = prv_host(ctx);
    const char       *name;
    char              folder[1024];
    char              path[1024];
    SDL_PathInfo      info;
    bool              found;
    size_t            len;
    void             *data;
    JSValue           out;

    (void)this_val;
    if (argc < 1 || !JS_IsString(argv[0])) {
        return JS_ThrowTypeError(ctx, "dev.themeFile: expected a file name");
    }
    name = JS_ToCString(ctx, argv[0]);
    if (name == NULL) {
        return JS_EXCEPTION;
    }
    found = host != NULL && prv_theme_name_ok(name) &&
            prv_settings_file(host, THEMES_DIR, folder, sizeof(folder)) &&
            SDL_snprintf(path, sizeof(path), "%s/%s", folder, name) < (int)sizeof(path);
    JS_FreeCString(ctx, name);
    // Never through a link: the folder's or the file's
    if (!found || dtr_cart_fs_is_link(folder) || dtr_cart_fs_is_link(path) ||
        !SDL_GetPathInfo(path, &info) || info.type != SDL_PATHTYPE_FILE ||
        info.size > THEME_FILE_MAX) {
        return JS_UNDEFINED;
    }
    data = SDL_LoadFile(path, &len);
    if (data == NULL) {
        return JS_UNDEFINED;
    }
    out = len <= THEME_FILE_MAX ? JS_NewStringLen(ctx, (const char *)data, len) : JS_UNDEFINED;
    SDL_free(data);
    return out;
}

/*
 * dev.showThemes() — open the themes folder in the system's file manager,
 * making it first when it is not there. Whether the system was asked.
 */
static JSValue
js_dev_show_themes(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_host_t *host = prv_host(ctx);
    char              path[1024];
    char              url[3200];

    (void)this_val;
    (void)argc;
    (void)argv;
    if (host == NULL || host->open_url == NULL ||
        !prv_settings_file(host, THEMES_DIR, path, sizeof(path)) || dtr_cart_fs_is_link(path) ||
        !SDL_CreateDirectory(path) || !dtr_cart_fs_folder_link(path, url, sizeof(url))) {
        return JS_FALSE;
    }
    return JS_NewBool(ctx, host->open_url(url));
}

// dev.saveError() — why the last write of a file failed; asked right after it did
static JSValue
js_dev_save_error(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *why = SDL_GetError();

    (void)this_val;
    (void)argc;
    (void)argv;
    // The reason comes last, after ": " (dtr_cart_fs_save_atomic)
    for (const char *next = SDL_strstr(why, ": "); next != NULL; next = SDL_strstr(why, ": ")) {
        why = next + 2;
    }
    return JS_NewString(ctx, why);
}

// ------------------------------------------------------------------
// dev.messages() — new console panel messages
// ------------------------------------------------------------------

/*
 * Every message since the last call, oldest first, as
 * { source, level, text, file?, line?, col?, clear? }. source is "game",
 * "dev", "build" or "types"; level "info", "warning" or "error". clear asks
 * to drop the source's earlier messages first.
 */
static JSValue js_dev_messages(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t   *host = prv_host(ctx);
    dtr_dev_msg_t msg;
    JSValue       out;
    JSValue       item;
    uint32_t      count;

    (void)this_val;
    (void)argc;
    (void)argv;
    out = JS_NewArray(ctx);
    if (host == NULL) {
        return out;
    }
    count = 0;
    while (dtr_dev_log_take(&host->messages, &msg)) {
        item = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, item, "source", JS_NewString(ctx, dtr_dev_source_name(msg.source)));
        JS_SetPropertyStr(ctx, item, "level", JS_NewString(ctx, dtr_dev_level_name(msg.level)));
        JS_SetPropertyStr(ctx, item, "text", JS_NewString(ctx, msg.text));
        if (msg.file[0] != '\0') {
            JS_SetPropertyStr(ctx, item, "file", JS_NewString(ctx, msg.file));
        }
        if (msg.line > 0) {
            JS_SetPropertyStr(ctx, item, "line", JS_NewInt32(ctx, msg.line));
        }
        if (msg.col > 0) {
            JS_SetPropertyStr(ctx, item, "col", JS_NewInt32(ctx, msg.col));
        }
        if (msg.clear) {
            JS_SetPropertyStr(ctx, item, "clear", JS_TRUE);
        }
        JS_SetPropertyUint32(ctx, out, count++, item);
    }
    return out;
}

// ------------------------------------------------------------------------
// dev.request(text), dev.replies() — work asked of dithrkit dev
// ------------------------------------------------------------------------

/*
 * Ask dithrkit dev for something, as one line of JSON. false when there is
 * nowhere to send it, or the text is empty, has a line break or is too long.
 */
static JSValue js_dev_request(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *text;
    bool        sent;

    (void)this_val;
    if (argc < 1 || !JS_IsString(argv[0])) {
        return JS_FALSE;
    }
    text = JS_ToCString(ctx, argv[0]);
    if (text == NULL) {
        return JS_EXCEPTION;
    }
    sent = dtr_host_request(prv_host(ctx), text);
    JS_FreeCString(ctx, text);
    return JS_NewBool(ctx, sent);
}

// The lines dithrkit dev answered with since the last call, oldest first, each whole
static JSValue js_dev_replies(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_host_t *host = prv_host(ctx);
    JSValue     out;
    char       *line;
    uint32_t    count;

    (void)this_val;
    (void)argc;
    (void)argv;
    out   = JS_NewArray(ctx);
    count = 0;
    for (line = dtr_host_take_reply(host); line != NULL; line = dtr_host_take_reply(host)) {
        JS_SetPropertyUint32(ctx, out, count++, JS_NewString(ctx, line));
        DTR_FREE(line);
    }
    return out;
}

// ---- Function list ----------------------------------------------------

static const JSCFunctionListEntry js_dev_funcs[] = {
    JS_CFUNC_DEF("layer", 1, js_dev_layer),
    JS_CFUNC_DEF("paletteSize", 0, js_dev_palette_size),
    JS_CFUNC_DEF("palette", 0, js_dev_palette),
    JS_CFUNC_DEF("setPalette", 1, js_dev_set_palette),
    JS_CFUNC_DEF("uiColors", 1, js_dev_ui_colors),
    JS_CFUNC_DEF("loadPalette", 1, js_dev_load_palette),
    JS_CFUNC_DEF("removeColor", 2, js_dev_remove_color),
    JS_CFUNC_DEF("sheetNewColors", 0, js_dev_sheet_new_colors),
    JS_CFUNC_DEF("loadSheet", 1, js_dev_load_sheet),
    JS_CFUNC_DEF("loadFonts", 1, js_dev_load_fonts),
    JS_CFUNC_DEF("setFont", 2, js_dev_set_font),
    JS_CFUNC_DEF("builtInFont", 2, js_dev_built_in_font),
    JS_CFUNC_DEF("standIn", 1, js_dev_stand_in),
    JS_CFUNC_DEF("standIns", 1, js_dev_stand_ins),
    JS_CFUNC_DEF("loadMap", 1, js_dev_load_map),
    JS_CFUNC_DEF("removeMap", 1, js_dev_remove_map),
    JS_CFUNC_DEF("saveMap", 3, js_dev_save_map),
    JS_CFUNC_DEF("mapName", 1, js_dev_map_name),
    JS_CFUNC_DEF("layerTiles", 1, js_dev_layer_tiles),
    JS_CFUNC_DEF("setLayerTiles", 3, js_dev_set_layer_tiles),
    JS_CFUNC_DEF("drawMapSmall", 9, js_dev_draw_map_small),
    JS_CFUNC_DEF("tilesOver", 3, js_dev_tiles_over),
    JS_CFUNC_DEF("tilesWith", 4, js_dev_tiles_with),
    JS_CFUNC_DEF("moveLayer", 2, js_dev_move_layer),
    JS_CFUNC_DEF("roomSize", 1, js_dev_room_size),
    JS_CFUNC_DEF("setRoomSize", 2, js_dev_set_room_size),
    JS_CFUNC_DEF("playSfx", 2, js_dev_play_sfx),
    JS_CFUNC_DEF("playPattern", 1, js_dev_play_pattern),
    JS_CFUNC_DEF("setNames", 2, js_dev_set_names),
    JS_CFUNC_DEF("musicTime", 0, js_dev_music_time),
    JS_CFUNC_DEF("fileChanges", 1, js_dev_file_changes),
    JS_CFUNC_DEF("listFolder", 1, js_dev_list_folder),
    JS_CFUNC_DEF("moveFile", 2, js_dev_move_file),
    JS_CFUNC_DEF("copyFile", 2, js_dev_copy_file),
    JS_CFUNC_DEF("makeFolder", 1, js_dev_make_folder),
    JS_CFUNC_DEF("moveFolder", 2, js_dev_move_folder),
    JS_CFUNC_DEF("deleteFolder", 1, js_dev_delete_folder),
    JS_CFUNC_DEF("play", 0, js_dev_play),
    JS_CFUNC_DEF("stop", 0, js_dev_stop),
    JS_CFUNC_DEF("playing", 0, js_dev_playing),
    JS_CFUNC_DEF("gameShades", 0, js_dev_game_shades),
    JS_CFUNC_DEF("gameFocused", 1, js_dev_game_focused),
    JS_CFUNC_DEF("pause", 1, js_dev_pause),
    JS_CFUNC_DEF("step", 0, js_dev_step),
    JS_CFUNC_DEF("gameStats", 0, js_dev_game_stats),
    JS_CFUNC_DEF("gameFrames", 1, js_dev_game_frames),
    JS_CFUNC_DEF("gameMemory", 0, js_dev_game_memory),
    JS_CFUNC_DEF("gameUsage", 0, js_dev_game_usage),
    JS_CFUNC_DEF("savePicture", 1, js_dev_save_picture),
    JS_CFUNC_DEF("pngInfo", 1, js_dev_png_info),
    JS_CFUNC_DEF("gameView", 5, js_dev_game_view),
    JS_CFUNC_DEF("popOut", 1, js_dev_pop_out),
    JS_CFUNC_DEF("gameWindow", 1, js_dev_game_window),
    JS_CFUNC_DEF("editorWindow", 1, js_dev_editor_window),
    JS_CFUNC_DEF("push", 1, js_dev_push),
    JS_CFUNC_DEF("uiScale", 1, js_dev_ui_scale),
    JS_CFUNC_DEF("cursor", 1, js_dev_cursor),
    JS_CFUNC_DEF("windowTitle", 1, js_dev_window_title),
    JS_CFUNC_DEF("systemTheme", 0, js_dev_system_theme),
    JS_CFUNC_DEF("settings", 1, js_dev_settings),
    JS_CFUNC_DEF("settingsPath", 0, js_dev_settings_path),
    JS_CFUNC_DEF("themeFiles", 0, js_dev_theme_files),
    JS_CFUNC_DEF("themeFile", 1, js_dev_theme_file),
    JS_CFUNC_DEF("showThemes", 0, js_dev_show_themes),
    JS_CFUNC_DEF("saveError", 0, js_dev_save_error),
    JS_CFUNC_DEF("messages", 0, js_dev_messages),
    JS_CFUNC_DEF("request", 1, js_dev_request),
    JS_CFUNC_DEF("replies", 0, js_dev_replies),
};

void dtr_dev_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_dev_funcs, (int32_t)countof(js_dev_funcs));
    dtr_dev_scene_api_register(ctx, ns);
    JS_SetPropertyStr(ctx, global, "dev", ns);
}

#endif // DEV_BUILD
