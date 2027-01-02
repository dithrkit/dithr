/**
 * \file            gfx_api.c
 * \brief           JS gfx namespace — drawing, palette, sprites
 */

#include "../cart.h"
#include "../cart_fs.h"
#include "../graphics.h"
#include "../host.h"
#include "api_common.h"

#include <math.h>

#define GFX(ctx)  (dtr_api_get_console(ctx)->graphics)
#define DRAW(ctx) dtr_api_draw_target(ctx)

/** Largest map side gfx.tilemap accepts, in tiles. */
#define PRV_TILEMAP_MAX_DIM 4096

/** Largest tile side gfx.tilemap accepts, in pixels. */
#define PRV_TILEMAP_MAX_TILE 256

/**
 * Bytes of a Uint8Array or Uint8ClampedArray, or NULL for anything else.
 * Never leaves an exception pending.
 */
static const uint8_t *prv_u8_view(JSContext *ctx, JSValueConst val, size_t *size)
{
    int            kind;
    const uint8_t *ptr;

    *size = 0;
    kind  = JS_GetTypedArrayType(val);
    if (kind != JS_TYPED_ARRAY_UINT8 && kind != JS_TYPED_ARRAY_UINT8C) {
        return NULL;
    }
    ptr = JS_GetUint8Array(ctx, size, val);
    if (ptr == NULL) {
        JS_FreeValue(ctx, JS_GetException(ctx));
        *size = 0;
    }
    return ptr;
}

/**
 * Copy the first \p count elements of a plain array into new memory, as bytes.
 * Returns NULL with the exception pending if an element's conversion throws
 * (or memory runs out). The memory has at least one byte.
 */
static uint8_t *prv_copy_plain(JSContext *ctx, JSValueConst arr, int32_t count)
{
    uint8_t *copy;

    copy = (uint8_t *)SDL_malloc((size_t)count + 1);
    if (copy == NULL) {
        JS_ThrowOutOfMemory(ctx);
        return NULL;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        JSValue elem;
        int32_t val;

        elem = JS_GetPropertyUint32(ctx, arr, (uint32_t)idx);
        if (JS_IsException(elem) || JS_ToInt32(ctx, &val, elem) != 0) {
            JS_FreeValue(ctx, elem);
            SDL_free(copy);
            return NULL;
        }
        JS_FreeValue(ctx, elem);
        copy[idx] = (uint8_t)(val & 0xFF);
    }
    return copy;
}

/**
 * \brief  Resolve an optional colour argument: -1 → current draw colour
 */
static uint8_t prv_resolve_col(JSContext *ctx, int argc, JSValueConst *argv, int idx)
{
    int32_t raw = dtr_api_opt_int(ctx, argc, argv, idx, -1);
    return (raw < 0) ? DRAW(ctx)->color : (uint8_t)(raw & 0xFF);
}

// ---- Drawing ----------------------------------------------------------

static JSValue js_gfx_cls(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_cls(DRAW(ctx), dtr_api_opt_u8(ctx, argc, argv, 0, 0));
    return JS_UNDEFINED;
}

static JSValue js_gfx_pset(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_pset(DRAW(ctx),
                 dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                 prv_resolve_col(ctx, argc, argv, 2));
    return JS_UNDEFINED;
}

static JSValue js_gfx_pget(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewInt32(ctx,
                       dtr_gfx_pget(DRAW(ctx),
                                    dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                                    dtr_api_opt_pixel(ctx, argc, argv, 1, 0)));
}

static JSValue js_gfx_line(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_line(DRAW(ctx),
                 dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 3, 0),
                 prv_resolve_col(ctx, argc, argv, 4));
    return JS_UNDEFINED;
}

static JSValue js_gfx_rect(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_rect(DRAW(ctx),
                 dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 3, 0),
                 prv_resolve_col(ctx, argc, argv, 4));
    return JS_UNDEFINED;
}

static JSValue js_gfx_rectfill(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_rectfill(DRAW(ctx),
                     dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                     dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                     dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                     dtr_api_opt_pixel(ctx, argc, argv, 3, 0),
                     prv_resolve_col(ctx, argc, argv, 4));
    return JS_UNDEFINED;
}

/*
 * gfx.tilemap(tiles, mapW, mapH, colors [, tileW, tileH])
 * tiles  — flat JS array of tile indices (uint8)
 * mapW   — map width in tiles
 * mapH   — map height in tiles
 * colors — JS array mapping tile index → palette colour
 * tileW  — tile pixel width  (default 8)
 * tileH  — tile pixel height (default 8)
 */
static JSValue js_gfx_tilemap(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t        map_w;
    int32_t        map_h;
    int32_t        tile_w;
    int32_t        tile_h;
    int32_t        tile_cnt;
    int32_t        col_cnt;
    const uint8_t *tiles;
    const uint8_t *colors;
    uint8_t       *tiles_copy;
    uint8_t       *colors_copy;
    size_t         tile_size;
    size_t         col_size;
    bool           tile_plain;
    bool           col_plain;
    JSValue        len_val;

    (void)this_val;
    tiles_copy  = NULL;
    colors_copy = NULL;
    if (argc < 4) {
        return JS_UNDEFINED;
    }
    // Accept plain arrays or typed arrays (e.g. Uint8Array) for tiles/colors
    if (!JS_IsArray(argv[0]) && JS_GetTypedArrayType(argv[0]) < 0) {
        return JS_UNDEFINED;
    }
    if (!JS_IsArray(argv[3]) && JS_GetTypedArrayType(argv[3]) < 0) {
        return JS_UNDEFINED;
    }

    // A throwing valueOf on a size is the caller's to catch
    if (!dtr_api_arg_int(ctx, argc, argv, 1, 0, &map_w) ||
        !dtr_api_arg_int(ctx, argc, argv, 2, 0, &map_h) ||
        !dtr_api_arg_int(ctx, argc, argv, 4, 8, &tile_w) ||
        !dtr_api_arg_int(ctx, argc, argv, 5, 8, &tile_h)) {
        return JS_EXCEPTION;
    }

    if (map_w <= 0 || map_h <= 0 || tile_w <= 0 || tile_h <= 0) {
        return JS_UNDEFINED;
    }
    if (tile_w > PRV_TILEMAP_MAX_TILE || tile_h > PRV_TILEMAP_MAX_TILE) {
        return JS_UNDEFINED;
    }
    if (map_w > PRV_TILEMAP_MAX_DIM || map_h > PRV_TILEMAP_MAX_DIM) {
        return JS_UNDEFINED;
    }

    /*
     * Anything that can run cart JS (length getters, valueOf of elements) goes first.
     * A typed array's memory is only looked up afterwards, with no JS in between,
     * because that JS could transfer or resize the buffer and free the bytes.
     */
    tile_plain = prv_u8_view(ctx, argv[0], &tile_size) == NULL;
    col_plain  = prv_u8_view(ctx, argv[3], &col_size) == NULL;
    if (tile_plain) {
        len_val = JS_GetPropertyStr(ctx, argv[0], "length");
        if (JS_IsException(len_val) || JS_ToInt32(ctx, &tile_cnt, len_val) != 0) {
            JS_FreeValue(ctx, len_val);
            return JS_EXCEPTION;
        }
        JS_FreeValue(ctx, len_val);
        if (tile_cnt < map_w * map_h) {
            return JS_UNDEFINED;
        }
        tiles_copy = prv_copy_plain(ctx, argv[0], map_w * map_h);
        if (tiles_copy == NULL) {
            return JS_EXCEPTION;
        }
    }
    if (col_plain) {
        len_val = JS_GetPropertyStr(ctx, argv[3], "length");
        if (JS_IsException(len_val) || JS_ToInt32(ctx, &col_cnt, len_val) != 0) {
            JS_FreeValue(ctx, len_val);
            SDL_free(tiles_copy);
            return JS_EXCEPTION;
        }
        JS_FreeValue(ctx, len_val);
        col_cnt     = col_cnt > 256 ? 256 : (col_cnt < 0 ? 0 : col_cnt);
        colors_copy = prv_copy_plain(ctx, argv[3], col_cnt);
        if (colors_copy == NULL) {
            SDL_free(tiles_copy);
            return JS_EXCEPTION;
        }
    }

    // No JS runs from here on
    tiles  = tiles_copy;
    colors = colors_copy;
    if (!tile_plain) {
        tiles = prv_u8_view(ctx, argv[0], &tile_size);
        if (tiles == NULL || tile_size < (size_t)map_w * (size_t)map_h) {
            SDL_free(colors_copy);
            return JS_UNDEFINED;
        }
    }
    if (!col_plain) {
        colors = prv_u8_view(ctx, argv[3], &col_size);
        if (colors == NULL) {
            SDL_free(tiles_copy);
            return JS_UNDEFINED;
        }
        col_cnt = (int32_t)(col_size > 256 ? 256 : col_size);
    }

    dtr_gfx_tilemap(GFX(ctx), tiles, map_w, map_h, tile_w, tile_h, colors, col_cnt);

    SDL_free(tiles_copy);
    SDL_free(colors_copy);
    return JS_UNDEFINED;
}

static JSValue js_gfx_circ(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_circ(DRAW(ctx),
                 dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                 dtr_api_opt_int(ctx, argc, argv, 2, 4),
                 prv_resolve_col(ctx, argc, argv, 3));
    return JS_UNDEFINED;
}

static JSValue js_gfx_circfill(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_circfill(DRAW(ctx),
                     dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                     dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                     dtr_api_opt_int(ctx, argc, argv, 2, 4),
                     prv_resolve_col(ctx, argc, argv, 3));
    return JS_UNDEFINED;
}

static JSValue js_gfx_tri(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_tri(DRAW(ctx),
                dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                dtr_api_opt_pixel(ctx, argc, argv, 3, 0),
                dtr_api_opt_pixel(ctx, argc, argv, 4, 0),
                dtr_api_opt_pixel(ctx, argc, argv, 5, 0),
                prv_resolve_col(ctx, argc, argv, 6));
    return JS_UNDEFINED;
}

static JSValue js_gfx_trifill(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_trifill(DRAW(ctx),
                    dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 3, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 4, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 5, 0),
                    prv_resolve_col(ctx, argc, argv, 6));
    return JS_UNDEFINED;
}

// Max vertices for polygon calls (stack-allocated)
#define PRV_MAX_POLY_PTS 64

/**
 * \\brief  Read a JS array of places into a stack-allocated int32 array, rounded down
 * \\return Number of elements read, or 0 on failure
 */
static int32_t prv_read_pixels(JSContext *ctx, JSValueConst arr, int32_t *out, int32_t max)
{
    int32_t len;
    JSValue len_val;

    if (!JS_IsArray(arr)) {
        return 0;
    }

    len_val = JS_GetPropertyStr(ctx, arr, "length");
    JS_ToInt32(ctx, &len, len_val);
    JS_FreeValue(ctx, len_val);

    if (len > max) {
        len = max;
    }

    for (int32_t idx = 0; idx < len; ++idx) {
        JSValue elem;

        elem     = JS_GetPropertyUint32(ctx, arr, (uint32_t)idx);
        out[idx] = dtr_api_opt_pixel(ctx, 1, &elem, 0, 0);
        JS_FreeValue(ctx, elem);
    }
    return len;
}

static JSValue js_gfx_poly(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t pts[PRV_MAX_POLY_PTS * 2];
    int32_t n;
    int32_t vert_count;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    n          = prv_read_pixels(ctx, argv[0], pts, PRV_MAX_POLY_PTS * 2);
    vert_count = n / 2;

    if (vert_count >= 2) {
        dtr_gfx_poly(DRAW(ctx), pts, vert_count, prv_resolve_col(ctx, argc, argv, 1));
    }
    return JS_UNDEFINED;
}

static JSValue js_gfx_polyfill(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t pts[PRV_MAX_POLY_PTS * 2];
    int32_t n;
    int32_t vert_count;

    (void)this_val;
    if (argc < 1) {
        return JS_UNDEFINED;
    }

    n          = prv_read_pixels(ctx, argv[0], pts, PRV_MAX_POLY_PTS * 2);
    vert_count = n / 2;

    if (vert_count >= 3) {
        dtr_gfx_polyfill(DRAW(ctx), pts, vert_count, prv_resolve_col(ctx, argc, argv, 1));
    }
    return JS_UNDEFINED;
}

// ---- Text -------------------------------------------------------------

static JSValue js_gfx_print(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *text;
    int32_t     x;
    int32_t     y;
    uint8_t     col;
    int32_t     scale;

    (void)this_val;

    if (argc < 1) {
        return JS_UNDEFINED;
    }

    // A whole number of pixels per font pixel
    scale = 1;
    if (argc > 4 && !JS_IsUndefined(argv[4])) {
        double num;

        if (JS_ToFloat64(ctx, &num, argv[4]) != 0) {
            return JS_EXCEPTION;
        }
        if (!(num >= 1.0 && num <= (double)DTR_GFX_MAX_TEXT_SCALE) || num != SDL_floor(num)) {
            return JS_ThrowRangeError(ctx,
                                      "gfx.print: scale must be a whole number from 1 to %d",
                                      DTR_GFX_MAX_TEXT_SCALE);
        }
        scale = (int32_t)num;
    }

    text = JS_ToCString(ctx, argv[0]);
    if (text == NULL) {
        return JS_UNDEFINED;
    }

    // The text cursor's, for each that is left out
    x   = dtr_api_opt_pixel(ctx, argc, argv, 1, DRAW(ctx)->cursor_x);
    y   = dtr_api_opt_pixel(ctx, argc, argv, 2, DRAW(ctx)->cursor_y);
    col = prv_resolve_col(ctx, argc, argv, 3);
    dtr_gfx_print_scaled(DRAW(ctx), text, x, y, col, scale);

    JS_FreeCString(ctx, text);
    return JS_UNDEFINED;
}

static JSValue
js_gfx_text_width(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *text;
    int32_t     w;

    (void)this_val;
    if (argc < 1) {
        return JS_NewInt32(ctx, 0);
    }
    text = JS_ToCString(ctx, argv[0]);
    if (text == NULL) {
        return JS_NewInt32(ctx, 0);
    }
    w = dtr_gfx_text_width(DRAW(ctx), text);
    JS_FreeCString(ctx, text);
    return JS_NewInt32(ctx, w);
}

static JSValue
js_gfx_text_height(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *text;
    int32_t     h;

    (void)this_val;
    if (argc < 1) {
        return JS_NewInt32(ctx, 0);
    }
    text = JS_ToCString(ctx, argv[0]);
    if (text == NULL) {
        return JS_NewInt32(ctx, 0);
    }
    h = dtr_gfx_text_height(DRAW(ctx), text);
    JS_FreeCString(ctx, text);
    return JS_NewInt32(ctx, h);
}

static JSValue
js_gfx_print_wrapped(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *text;
    int32_t     x;
    int32_t     y;
    int32_t     max_w;
    uint8_t     col;
    int32_t     h;

    (void)this_val;
    if (argc < 1) {
        return JS_NewInt32(ctx, 0);
    }
    text = JS_ToCString(ctx, argv[0]);
    if (text == NULL) {
        return JS_NewInt32(ctx, 0);
    }
    x     = dtr_api_opt_pixel(ctx, argc, argv, 1, 0);
    y     = dtr_api_opt_pixel(ctx, argc, argv, 2, 0);
    max_w = dtr_api_opt_int(ctx, argc, argv, 3, 320);
    col   = prv_resolve_col(ctx, argc, argv, 4);
    h     = dtr_gfx_print_wrapped(DRAW(ctx), text, x, y, max_w, col);
    JS_FreeCString(ctx, text);
    return JS_NewInt32(ctx, h);
}

static JSValue
js_gfx_text_wrap_height(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const char *text;
    int32_t     max_w;
    int32_t     h;

    (void)this_val;
    if (argc < 1) {
        return JS_NewInt32(ctx, 0);
    }
    text = JS_ToCString(ctx, argv[0]);
    if (text == NULL) {
        return JS_NewInt32(ctx, 0);
    }
    max_w = dtr_api_opt_int(ctx, argc, argv, 1, 320);
    h     = dtr_gfx_text_wrap_height(DRAW(ctx), text, max_w);
    JS_FreeCString(ctx, text);
    return JS_NewInt32(ctx, h);
}

// ---- Sprites ----------------------------------------------------------

static JSValue js_gfx_spr(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_spr(GFX(ctx),
                dtr_api_opt_int(ctx, argc, argv, 0, 0),
                dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                dtr_api_opt_int(ctx, argc, argv, 3, 1),
                dtr_api_opt_int(ctx, argc, argv, 4, 1),
                dtr_api_opt_int(ctx, argc, argv, 5, 0) != 0,
                dtr_api_opt_int(ctx, argc, argv, 6, 0) != 0);
    return JS_UNDEFINED;
}

/**
 * \brief           Batch draw single-tile sprites from an Int32Array.
 *
 * Layout: 5 ints per sprite [idx, x, y, flipX, flipY, ...].
 * One JS→C call replaces N individual spr() calls.
 */
/** Sprites gfx.sprBatch draws between two looks at the script time limit */
#define DTR_SPR_BATCH_RUN 4096

static JSValue js_gfx_spr_batch(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    size_t         byte_len;
    size_t         byte_off;
    size_t         buf_len;
    size_t         total_ints;
    int32_t        count;
    int32_t        done;
    int32_t        run;
    const int32_t *data;
    uint8_t       *buf_ptr;
    JSValue        ab;

    (void)this_val;
    if (argc < 1 || JS_GetTypedArrayType(argv[0]) != JS_TYPED_ARRAY_INT32) {
        return JS_UNDEFINED;
    }

    /*
     * Convert the optional count before taking the buffer pointer: the
     * conversion can run JS (valueOf) that detaches or resizes the buffer.
     */
    count = 0;
    if (dtr_api_has_arg(argc, argv, 1)) {
        count = dtr_api_opt_int(ctx, argc, argv, 1, 0);
        if (count <= 0) {
            return JS_UNDEFINED;
        }
    }

    ab = JS_GetTypedArrayBuffer(ctx, argv[0], &byte_off, &byte_len, NULL);
    if (JS_IsException(ab)) {
        // Detached / out-of-bounds view: draw nothing, like other bad input
        JS_FreeValue(ctx, JS_GetException(ctx));
        return JS_UNDEFINED;
    }

    buf_ptr = JS_GetArrayBuffer(ctx, &buf_len, ab);
    JS_FreeValue(ctx, ab);
    if (buf_ptr == NULL || byte_off > buf_len || byte_len > buf_len - byte_off) {
        return JS_UNDEFINED;
    }

    buf_ptr += byte_off;
    // Bound by the typed array view, not the whole backing buffer
    total_ints = byte_len / sizeof(int32_t);

    // Sprite count defaults to the whole view (length / 5)
    if (!dtr_api_has_arg(argc, argv, 1)) {
        count = (int32_t)(total_ints / 5);
    }
    if (count <= 0 || (size_t)count * 5 > total_ints) {
        return JS_UNDEFINED;
    }

    /*
     * In runs, with a look at the time limit between them: a sprite costs up
     * to a screenful of pixels, and a cart's array can hold millions. Nothing
     * here runs script code, so the buffer stays where it is.
     */
    data = (const int32_t *)buf_ptr;
    for (done = 0; done < count; done += run) {
        run = count - done;
        if (run > DTR_SPR_BATCH_RUN) {
            run = DTR_SPR_BATCH_RUN;
        }
        // Before the first run too: a loop of small batches is checked at each call
        if (dtr_runtime_out_of_time(dtr_runtime_of(ctx))) {
            return JS_EXCEPTION;
        }
        dtr_gfx_spr_batch(GFX(ctx), data + (ptrdiff_t)done * 5, run);
    }
    return JS_UNDEFINED;
}

static JSValue js_gfx_sspr(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_sspr(GFX(ctx),
                 dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                 dtr_api_opt_int(ctx, argc, argv, 2, 8),
                 dtr_api_opt_int(ctx, argc, argv, 3, 8),
                 dtr_api_opt_pixel(ctx, argc, argv, 4, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 5, 0),
                 dtr_api_opt_int(ctx, argc, argv, 6, 8),
                 dtr_api_opt_int(ctx, argc, argv, 7, 8),
                 dtr_api_opt_int(ctx, argc, argv, 8, 0) != 0,
                 dtr_api_opt_int(ctx, argc, argv, 9, 0) != 0);
    return JS_UNDEFINED;
}

static JSValue js_gfx_tex(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_arg_count(argc, argv) == 0) {
        dtr_gfx_tex_reset(GFX(ctx));
        return JS_UNDEFINED;
    }
    dtr_gfx_tex(GFX(ctx),
                dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                dtr_api_opt_int(ctx, argc, argv, 2, 8),
                dtr_api_opt_int(ctx, argc, argv, 3, 8));
    return JS_UNDEFINED;
}

static JSValue js_gfx_tex_map(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    bool    current = !dtr_api_has_arg(argc, argv, 1);
    int32_t layer   = dtr_api_opt_int(ctx, argc, argv, 0, 0);
    int32_t slot    = dtr_api_opt_int(ctx, argc, argv, 1, 0);

    (void)this_val;
    dtr_gfx_tex_map(GFX(ctx), layer, slot, current);
    return JS_UNDEFINED;
}

/** The map layer that gfx.texMap named; false if there is none now. Look it up for each line */
static bool prv_tex_cells(const dtr_console_t *con, dtr_map_cells_t *cells)
{
    const dtr_tex_t       *tex   = &con->graphics->tex;
    const dtr_cart_t      *cart  = con->cart;
    const dtr_map_layer_t *layer = NULL;
    int32_t                slot  = tex->map_current ? cart->current_map : tex->map_slot;

    if (slot >= 0 && slot < cart->map_count) {
        layer = dtr_map_level_tile_layer(cart->maps[slot], tex->map_layer);
    }
    if (layer == NULL) {
        return false;
    }
    cells->tiles  = layer->tiles;
    cells->map_w  = layer->width;
    cells->map_h  = layer->height;
    cells->cell_w = cart->sprites.tile_w;
    cells->cell_h = cart->sprites.tile_h;
    return true;
}

static JSValue js_gfx_tline(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_map_cells_t cells;
    double          arg[8];

    (void)this_val;
    for (int32_t idx = 0; idx < 8; ++idx) {
        arg[idx] = dtr_api_opt_float(ctx, argc, argv, idx, 0.0);
        // A game divides by a distance, which may be 0: there is no such line
        if (!isfinite(arg[idx])) {
            return JS_UNDEFINED;
        }
    }
    // From here on no code of the cart runs, which could remove the map
    if (GFX(ctx)->tex.map) {
        if (prv_tex_cells(dtr_api_get_console(ctx), &cells)) {
            dtr_gfx_tline_map(GFX(ctx),
                              &cells,
                              dtr_gfx_pixel(arg[0]),
                              dtr_gfx_pixel(arg[1]),
                              dtr_gfx_pixel(arg[2]),
                              dtr_gfx_pixel(arg[3]),
                              arg[4],
                              arg[5],
                              arg[6],
                              arg[7]);
        }
        return JS_UNDEFINED;
    }
    dtr_gfx_tline(GFX(ctx),
                  dtr_gfx_pixel(arg[0]),
                  dtr_gfx_pixel(arg[1]),
                  dtr_gfx_pixel(arg[2]),
                  dtr_gfx_pixel(arg[3]),
                  arg[4],
                  arg[5],
                  arg[6],
                  arg[7]);
    return JS_UNDEFINED;
}

/**
 * The bytes of an argument of gfx.shades or gfx.lightMap, which must be a Uint8Array of \p size.
 * NULL with the exception pending if it is not. Nothing may run cart JS while they are in use.
 */
static const uint8_t *
prv_light_bytes(JSContext *ctx, JSValueConst val, const char *what, int32_t size)
{
    size_t         len;
    const uint8_t *bytes = prv_u8_view(ctx, val, &len);

    if (bytes == NULL && len == 0 && JS_GetTypedArrayType(val) != JS_TYPED_ARRAY_UINT8 &&
        JS_GetTypedArrayType(val) != JS_TYPED_ARRAY_UINT8C) {
        (void)JS_ThrowTypeError(ctx, "%s must be a Uint8Array", what);
        return NULL;
    }
    if (bytes == NULL || len != (size_t)size) {
        (void)JS_ThrowRangeError(
            ctx, "%s must have %d elements, not %u", what, (int)size, (unsigned)len);
        return NULL;
    }
    return bytes;
}

static JSValue js_gfx_shades(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const uint8_t *table;
    int32_t        levels;
    int32_t        tints;
    bool           dither;

    (void)this_val;
    if (dtr_api_arg_count(argc, argv) == 0) {
        dtr_gfx_shades_reset(GFX(ctx));
        return JS_UNDEFINED;
    }
    // A throwing valueOf on a size is the caller's to catch
    if (!dtr_api_arg_int(ctx, argc, argv, 1, 0, &levels) ||
        !dtr_api_arg_int(ctx, argc, argv, 2, 1, &tints)) {
        return JS_EXCEPTION;
    }
    dither = dtr_api_opt_int(ctx, argc, argv, 3, 1) != 0;
    if (levels < 1 || levels > DTR_MAX_LIGHT_LEVELS) {
        return JS_ThrowRangeError(
            ctx, "gfx.shades: levels must be from 1 to %d", DTR_MAX_LIGHT_LEVELS);
    }
    if (tints < 1 || tints > DTR_MAX_LIGHT_TINTS) {
        return JS_ThrowRangeError(
            ctx, "gfx.shades: tints must be from 1 to %d", DTR_MAX_LIGHT_TINTS);
    }
    table = prv_light_bytes(
        ctx, argv[0], "gfx.shades: the table", levels * tints * CONSOLE_PALETTE_SIZE);
    if (table == NULL) {
        return JS_EXCEPTION;
    }
    if (!dtr_gfx_shades(GFX(ctx), table, levels, tints, dither)) {
        return JS_ThrowOutOfMemory(ctx);
    }
    return JS_UNDEFINED;
}

/** Read the colours of gfx.makeShades. Returns how many there are, or 0 with the exception pending
 */
static int32_t prv_read_tints(JSContext *ctx, JSValueConst val, uint32_t *tints)
{
    int64_t len = 0;

    if (!JS_IsArray(val)) {
        (void)JS_ThrowTypeError(ctx, "gfx.makeShades: tints must be an array of colours");
        return 0;
    }
    if (JS_GetLength(ctx, val, &len) < 0) {
        return 0;
    }
    if (len < 1 || len > DTR_MAX_LIGHT_TINTS) {
        (void)JS_ThrowRangeError(
            ctx, "gfx.makeShades: there must be from 1 to %d tints", DTR_MAX_LIGHT_TINTS);
        return 0;
    }
    for (int64_t idx = 0; idx < len; ++idx) {
        JSValue    item = JS_GetPropertyInt64(ctx, val, idx);
        int32_t    num  = 0;
        const bool read = !JS_IsException(item) && JS_ToInt32(ctx, &num, item) == 0;

        JS_FreeValue(ctx, item);
        if (!read) {
            return 0;
        }
        tints[idx] = (uint32_t)num & 0xFFFFFFu;
    }
    return (int32_t)len;
}

static JSValue
js_gfx_make_shades(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    uint32_t tints[DTR_MAX_LIGHT_TINTS] = {0xFFFFFFu};
    int32_t  count                      = 1;
    int32_t  levels;
    double   bright;
    JSValue  buf;
    JSValue  table;

    (void)this_val;
    if (dtr_api_has_arg(argc, argv, 0)) {
        count = prv_read_tints(ctx, argv[0], tints);
        if (count == 0) {
            return JS_EXCEPTION;
        }
    }
    if (!dtr_api_arg_int(ctx, argc, argv, 1, 16, &levels)) {
        return JS_EXCEPTION;
    }
    bright = dtr_api_opt_float(ctx, argc, argv, 2, 1.0);
    if (levels < 2 || levels > DTR_MAX_LIGHT_LEVELS) {
        return JS_ThrowRangeError(
            ctx, "gfx.makeShades: levels must be from 2 to %d", DTR_MAX_LIGHT_LEVELS);
    }
    if (!(bright > 0.0 && bright <= 16.0)) {
        return JS_ThrowRangeError(ctx, "gfx.makeShades: bright must be more than 0, and up to 16");
    }
    if (!dtr_gfx_make_shades(GFX(ctx), tints, count, levels, bright)) {
        return JS_ThrowOutOfMemory(ctx);
    }
    buf = JS_NewArrayBufferCopy(
        ctx, GFX(ctx)->shades.table, (size_t)levels * (size_t)count * CONSOLE_PALETTE_SIZE);
    if (JS_IsException(buf)) {
        return JS_EXCEPTION;
    }
    table = JS_NewTypedArray(ctx, 1, (JSValueConst *)&buf, JS_TYPED_ARRAY_UINT8);
    JS_FreeValue(ctx, buf);
    return table;
}

static JSValue js_gfx_light_map(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const uint8_t *levels;
    const uint8_t *tints;
    int32_t        width;
    int32_t        height;

    (void)this_val;
    if (dtr_api_arg_count(argc, argv) == 0) {
        dtr_gfx_light_map_reset(GFX(ctx));
        return JS_UNDEFINED;
    }
    if (!dtr_api_arg_int(ctx, argc, argv, 0, 0, &width) ||
        !dtr_api_arg_int(ctx, argc, argv, 1, 0, &height)) {
        return JS_EXCEPTION;
    }
    if (width < 1 || width > DTR_MAX_LIGHT_MAP || height < 1 || height > DTR_MAX_LIGHT_MAP) {
        return JS_ThrowRangeError(
            ctx, "gfx.lightMap: width and height must be from 1 to %d", DTR_MAX_LIGHT_MAP);
    }
    levels = prv_light_bytes(
        ctx, argc > 2 ? argv[2] : JS_UNDEFINED, "gfx.lightMap: levels", width * height);
    if (levels == NULL) {
        return JS_EXCEPTION;
    }
    tints = NULL;
    if (dtr_api_has_arg(argc, argv, 3)) {
        tints = prv_light_bytes(ctx, argv[3], "gfx.lightMap: tints", width * height);
        if (tints == NULL) {
            return JS_EXCEPTION;
        }
    }
    if (!dtr_gfx_light_map(GFX(ctx), width, height, levels, tints)) {
        return JS_ThrowOutOfMemory(ctx);
    }
    return JS_UNDEFINED;
}

static JSValue js_gfx_light(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_light(GFX(ctx),
                  dtr_api_opt_float(ctx, argc, argv, 0, 255.0),
                  dtr_api_opt_float(ctx, argc, argv, 1, 0.0));
    return JS_UNDEFINED;
}

static JSValue
js_gfx_light_from(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_light_from(GFX(ctx),
                       dtr_api_opt_float(ctx, argc, argv, 0, 0.0),
                       dtr_api_opt_float(ctx, argc, argv, 1, 0.0),
                       dtr_api_opt_float(ctx, argc, argv, 2, 1.0));
    return JS_UNDEFINED;
}

/**
 * Read a number of an object. A property that is not there leaves \p out alone.
 * \return false with the exception pending if reading or converting it throws
 */
static bool prv_read_number(JSContext *ctx, JSValueConst obj, const char *key, double *out)
{
    JSValue val = JS_GetPropertyStr(ctx, obj, key);
    bool    okay;

    okay = !JS_IsException(val) && (JS_IsUndefined(val) || JS_ToFloat64(ctx, out, val) == 0);
    JS_FreeValue(ctx, val);
    return okay;
}

/** The length of a list that gfx.relight reads, or -1 with the exception pending */
static int32_t prv_list_length(JSContext *ctx, JSValueConst list, const char *what, int32_t most)
{
    int64_t len;

    if (!JS_IsArray(list)) {
        (void)JS_ThrowTypeError(ctx, "gfx.relight: %s must be an array", what);
        return -1;
    }
    if (JS_GetLength(ctx, list, &len) != 0) {
        return -1;
    }
    if (len > most) {
        (void)JS_ThrowRangeError(ctx, "gfx.relight: there can be at most %d %s", (int)most, what);
        return -1;
    }
    return (int32_t)len;
}

static JSValue js_gfx_relight(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_lamp_t lamps[DTR_MAX_LAMPS];
    double     rings[DTR_MAX_LAMP_RINGS] = {1.0};
    int32_t    count;
    int32_t    ring_count = 1;
    int32_t    step;

    (void)this_val;
    count = prv_list_length(ctx, argc > 0 ? argv[0] : JS_UNDEFINED, "lights", DTR_MAX_LAMPS);
    if (count < 0) {
        return JS_EXCEPTION;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        JSValue one   = JS_GetPropertyUint32(ctx, argv[0], (uint32_t)idx);
        double  reach = 0.0;
        double  tall  = 0.0;
        bool    okay  = !JS_IsException(one);
        lamps[idx].x  = 0.0;
        lamps[idx].y  = 0.0;
        if (okay && !JS_IsObject(one)) {
            (void)JS_ThrowTypeError(ctx, "gfx.relight: each light must be an object");
            okay = false;
        }
        okay = okay && prv_read_number(ctx, one, "x", &lamps[idx].x) &&
               prv_read_number(ctx, one, "y", &lamps[idx].y) &&
               prv_read_number(ctx, one, "r", &reach);
        // As far up and down as to the side, unless the light says otherwise
        tall = reach;
        okay = okay && prv_read_number(ctx, one, "ry", &tall);
        JS_FreeValue(ctx, one);
        if (!okay) {
            return JS_EXCEPTION;
        }
        lamps[idx].reach_x = reach;
        lamps[idx].reach_y = tall;
    }
    if (dtr_api_has_arg(argc, argv, 1)) {
        ring_count = prv_list_length(ctx, argv[1], "rings", DTR_MAX_LAMP_RINGS);
        if (ring_count < 0) {
            return JS_EXCEPTION;
        }
        for (int32_t idx = 0; idx < ring_count; ++idx) {
            JSValue one  = JS_GetPropertyUint32(ctx, argv[1], (uint32_t)idx);
            bool    okay = !JS_IsException(one) && JS_ToFloat64(ctx, &rings[idx], one) == 0;

            JS_FreeValue(ctx, one);
            if (!okay) {
                return JS_EXCEPTION;
            }
        }
    }
    if (!dtr_api_arg_int(ctx, argc, argv, 2, 1, &step)) {
        return JS_EXCEPTION;
    }
    // Only now the table, as reading the arguments may have changed it
    if (!dtr_gfx_relight(GFX(ctx), lamps, count, rings, ring_count, step)) {
        return JS_ThrowOutOfMemory(ctx);
    }
    return JS_UNDEFINED;
}

static JSValue
js_gfx_nine_slice(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_nine_slice(GFX(ctx),
                       dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                       dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                       dtr_api_opt_int(ctx, argc, argv, 2, 8),
                       dtr_api_opt_int(ctx, argc, argv, 3, 8),
                       dtr_api_opt_pixel(ctx, argc, argv, 4, 0),
                       dtr_api_opt_pixel(ctx, argc, argv, 5, 0),
                       dtr_api_opt_int(ctx, argc, argv, 6, 8),
                       dtr_api_opt_int(ctx, argc, argv, 7, 8),
                       dtr_api_opt_int(ctx, argc, argv, 8, 2));
    return JS_UNDEFINED;
}

static JSValue js_gfx_spr_rot(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_spr_rot(GFX(ctx),
                    dtr_api_opt_int(ctx, argc, argv, 0, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                    (float)dtr_api_opt_float(ctx, argc, argv, 3, 0.0),
                    dtr_api_opt_pixel(ctx, argc, argv, 4, DTR_GFX_PIVOT_CENTRE),
                    dtr_api_opt_pixel(ctx, argc, argv, 5, DTR_GFX_PIVOT_CENTRE));
    return JS_UNDEFINED;
}

static JSValue
js_gfx_spr_affine(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_spr_affine(GFX(ctx),
                       dtr_api_opt_int(ctx, argc, argv, 0, 0),
                       dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                       dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                       (float)dtr_api_opt_float(ctx, argc, argv, 3, 0.0),
                       (float)dtr_api_opt_float(ctx, argc, argv, 4, 0.0),
                       (float)dtr_api_opt_float(ctx, argc, argv, 5, 1.0),
                       (float)dtr_api_opt_float(ctx, argc, argv, 6, 0.0));
    return JS_UNDEFINED;
}

// ---- Sprite flags -----------------------------------------------------

static JSValue js_gfx_fget(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t n;
    int32_t bit;

    (void)this_val;
    n   = dtr_api_opt_int(ctx, argc, argv, 0, 0);
    bit = dtr_api_opt_int(ctx, argc, argv, 1, -1);

    if (bit < 0) {
        return JS_NewInt32(ctx, dtr_gfx_fget(GFX(ctx), n));
    }
    return JS_NewBool(ctx, dtr_gfx_fget_bit(GFX(ctx), n, bit) != 0);
}

static JSValue js_gfx_fset(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t idx;

    (void)this_val;
    idx = dtr_api_opt_int(ctx, argc, argv, 0, 0);

    if (argc <= 2) {
        // fset(n, mask): every flag of the sprite at once
        dtr_gfx_fset(GFX(ctx), idx, (uint16_t)(dtr_api_opt_int(ctx, argc, argv, 1, 0) & 0xFFFF));
    } else {
        // fset(n, bit, val) — set a single flag bit; val is not optional, so undefined clears it
        dtr_gfx_fset_bit(GFX(ctx),
                         idx,
                         dtr_api_opt_int(ctx, argc, argv, 1, 0),
                         dtr_api_opt_int(ctx, argc, argv, 2, 0) != 0);
    }
    return JS_UNDEFINED;
}

// ---- Palette ----------------------------------------------------------

static JSValue js_gfx_pal(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_arg_count(argc, argv) == 0) {
        dtr_gfx_pal_reset(GFX(ctx));
    } else {
        dtr_gfx_pal(GFX(ctx),
                    dtr_api_opt_u8(ctx, argc, argv, 0, 0),
                    dtr_api_opt_u8(ctx, argc, argv, 1, 0),
                    dtr_api_opt_int(ctx, argc, argv, 2, 0));
    }
    return JS_UNDEFINED;
}

// gfx.palSet(idx, rgb): set palette slot idx to the colour 0xRRGGBB
static JSValue js_gfx_pal_set(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t  idx;
    uint32_t rgb;

    (void)this_val;
    if (argc < 2 || !JS_IsNumber(argv[0]) || !JS_IsNumber(argv[1])) {
        return JS_ThrowTypeError(ctx, "palSet(index, rgb) takes two numbers");
    }
    if (JS_ToInt32(ctx, &idx, argv[0]) != 0 || JS_ToUint32(ctx, &rgb, argv[1]) != 0) {
        return JS_EXCEPTION;
    }
    dtr_gfx_pal_set(GFX(ctx), idx, rgb);
    return JS_UNDEFINED;
}

static JSValue js_gfx_palt(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_arg_count(argc, argv) == 0) {
        dtr_gfx_palt_reset(GFX(ctx));
    } else {
        dtr_gfx_palt(GFX(ctx),
                     dtr_api_opt_u8(ctx, argc, argv, 0, 0),
                     dtr_api_opt_int(ctx, argc, argv, 1, 1) != 0);
    }
    return JS_UNDEFINED;
}

// ---- State ------------------------------------------------------------

static JSValue js_gfx_camera(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_camera(DRAW(ctx),
                   dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                   dtr_api_opt_pixel(ctx, argc, argv, 1, 0));
    return JS_UNDEFINED;
}

static JSValue js_gfx_clip(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_arg_count(argc, argv) == 0) {
        dtr_gfx_clip(DRAW(ctx), 0, 0, DRAW(ctx)->width, DRAW(ctx)->height);
    } else {
        dtr_gfx_clip(DRAW(ctx),
                     dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                     dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                     dtr_api_opt_int(ctx, argc, argv, 2, 0),
                     dtr_api_opt_int(ctx, argc, argv, 3, 0));
    }
    return JS_UNDEFINED;
}

static JSValue js_gfx_fillp(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_fillp(DRAW(ctx), (uint16_t)(dtr_api_opt_int(ctx, argc, argv, 0, 0) & 0xFFFF));
    return JS_UNDEFINED;
}

static JSValue js_gfx_color(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_color(DRAW(ctx), dtr_api_opt_u8(ctx, argc, argv, 0, 7));
    return JS_UNDEFINED;
}

static JSValue js_gfx_cursor(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_cursor(DRAW(ctx),
                   dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                   dtr_api_opt_pixel(ctx, argc, argv, 1, 0));
    return JS_UNDEFINED;
}

/** The string at argv[idx], or NULL with an exception when it cannot be one */
static const char *prv_font_arg(JSContext *ctx, JSValueConst *argv, int idx)
{
    if (!JS_IsString(argv[idx])) {
        (void)JS_ThrowTypeError(ctx, "gfx.font: the family and the style are strings");
        return NULL;
    }
    return JS_ToCString(ctx, argv[idx]);
}

/** The style argv[idx] names, regular without one; false with an exception when it names none */
static bool prv_font_style_arg(JSContext *ctx, int argc, JSValueConst *argv, int idx, uint8_t *out)
{
    const char *name;
    bool        known;

    *out = 0;
    if (argc <= idx || JS_IsUndefined(argv[idx])) {
        return true;
    }
    name = prv_font_arg(ctx, argv, idx);
    if (name == NULL) {
        return false;
    }
    known = dtr_gfx_font_style_from_name(name, out);
    JS_FreeCString(ctx, name);
    if (!known) {
        (void)JS_ThrowRangeError(
            ctx, "gfx.font: style must be 'regular', 'bold', 'italic' or 'bold italic'");
    }
    return known;
}

/** Throw a RangeError for a name that is no font, with those there are */
static JSValue prv_throw_no_font(JSContext *ctx, const char *name)
{
    const dtr_graphics_t *gfx = GFX(ctx);
    dtr_font_family_t     family;
    // QuickJS cuts a message at 255 bytes
    char   list[128];
    size_t used;

    if (dtr_gfx_font_family_from_name(name, &family)) {
        return JS_ThrowRangeError(
            ctx, "gfx.font: '%s' needs a size first, as in gfx.font('md', '%s')", name, name);
    }
    used    = 0;
    list[0] = '\0';
    for (int32_t idx = 0; idx < gfx->font_count; ++idx) {
        size_t need = SDL_strlen(gfx->fonts[idx].name) + 4;

        // Those that fit, and a sign of the rest
        if (used + need + 5 > sizeof(list)) {
            (void)SDL_strlcat(list, ", ...", sizeof(list));
            break;
        }
        (void)SDL_strlcat(list, idx == 0 ? "'" : ", '", sizeof(list));
        (void)SDL_strlcat(list, gfx->fonts[idx].name, sizeof(list));
        used = SDL_strlcat(list, "'", sizeof(list));
    }
    return JS_ThrowRangeError(ctx,
                              "gfx.font: '%s' is not a size ('xs', 'sm', 'md', 'lg' or 'xl')%s%s",
                              name,
                              used > 0 ? ", nor one of the cart's fonts: " :
                                         ", and the cart has no fonts",
                              list);
}

/** gfx.font(name, style?): one of the cart's fonts */
static JSValue prv_font_cart(JSContext *ctx, const char *name, int argc, JSValueConst *argv)
{
    const dtr_cart_font_t *font;
    uint8_t                style;

    font = dtr_gfx_find_font(GFX(ctx), name);
    if (font == NULL) {
        return prv_throw_no_font(ctx, name);
    }
    if (!prv_font_style_arg(ctx, argc, argv, 1, &style)) {
        return JS_EXCEPTION;
    }
    if (!dtr_gfx_cart_font(DRAW(ctx), font, style)) {
        return JS_ThrowRangeError(ctx,
                                  "gfx.font: '%s' has no %s",
                                  name,
                                  (style & DTR_FONT_STYLE_BOLD) != 0 && !font->has_bold ? "bold" :
                                                                                          "italic");
    }
    return JS_UNDEFINED;
}

/** gfx.font(size, family?, style?), or a cart font's name: nothing changes unless all are known */
static JSValue prv_font_named(JSContext *ctx, int argc, JSValueConst *argv)
{
    const char       *name;
    dtr_font_size_t   size;
    dtr_font_family_t family;
    uint8_t           style;
    bool              known;

    name = JS_ToCString(ctx, argv[0]);
    if (name == NULL) {
        return JS_EXCEPTION;
    }
    if (!dtr_gfx_font_size_from_name(name, &size)) {
        JSValue result = prv_font_cart(ctx, name, argc, argv);

        JS_FreeCString(ctx, name);
        return result;
    }
    JS_FreeCString(ctx, name);

    family = DTR_FONT_FAMILY_MAVEE_MONO;
    if (argc > 1 && !JS_IsUndefined(argv[1])) {
        name = prv_font_arg(ctx, argv, 1);
        if (name == NULL) {
            return JS_EXCEPTION;
        }
        known = dtr_gfx_font_family_from_name(name, &family);
        JS_FreeCString(ctx, name);
        if (!known) {
            return JS_ThrowRangeError(ctx, "gfx.font: family must be 'mavee mono' or 'mavee'");
        }
        if (!dtr_gfx_font_family_has(family, size)) {
            return JS_ThrowRangeError(
                ctx, "gfx.font: 'mavee' has no 'xs'; use 'sm' or larger, or 'mavee mono'");
        }
    }

    if (!prv_font_style_arg(ctx, argc, argv, 2, &style)) {
        return JS_EXCEPTION;
    }
    if (style != 0 && !dtr_gfx_font_has_styles(size)) {
        return JS_ThrowRangeError(
            ctx, "gfx.font: 'xs' is too small for bold or italic; use 'sm' or larger");
    }

    dtr_gfx_font_size(DRAW(ctx), size);
    (void)dtr_gfx_font_family(DRAW(ctx), family);
    dtr_gfx_font_style(DRAW(ctx), style);
    return JS_UNDEFINED;
}

static JSValue js_gfx_font(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    if (dtr_api_arg_count(argc, argv) == 0) {
        dtr_gfx_font_reset(DRAW(ctx));
    } else if (JS_IsString(argv[0])) {
        return prv_font_named(ctx, argc, argv);
    } else {
        dtr_gfx_font(GFX(ctx),
                     dtr_api_opt_int(ctx, argc, argv, 0, 0),
                     dtr_api_opt_int(ctx, argc, argv, 1, 0),
                     dtr_api_opt_int(ctx, argc, argv, 2, 8),
                     dtr_api_opt_int(ctx, argc, argv, 3, 8),
                     dtr_api_opt_int(ctx, argc, argv, 4, ' '),
                     dtr_api_opt_int(ctx, argc, argv, 5, 95));
    }
    return JS_UNDEFINED;
}

// ---- Draw list (sprite batch) -----------------------------------------

static JSValue js_gfx_dl_begin(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    dtr_gfx_dl_begin(GFX(ctx));
    return JS_UNDEFINED;
}

static JSValue js_gfx_dl_end(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx;
    int32_t         queued;
    int32_t         dropped;

    (void)this_val;
    (void)argc;
    (void)argv;
    gfx     = GFX(ctx);
    queued  = gfx->draw_list.count;
    dropped = dtr_gfx_dl_end(gfx);
    // The list as the game asked for it: past the limit when some were dropped
    dtr_usage_set(&dtr_api_get_console(ctx)->usage, DTR_USAGE_DRAW_CMDS, (double)queued + dropped);
    // Once a run: a game that overflows does so every frame
    if (dropped > 0 && !gfx->draw_list.warned) {
        gfx->draw_list.warned = true;
        dtr_api_warn(ctx,
                     "gfx.dlEnd: %d draws did not fit in the list of %d, and were not drawn",
                     (int)dropped,
                     CONSOLE_MAX_DRAW_CMDS);
    }
    return JS_UNDEFINED;
}

static JSValue js_gfx_dl_spr(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_dl_spr(GFX(ctx),
                   dtr_api_opt_int(ctx, argc, argv, 0, 0),
                   dtr_api_opt_int(ctx, argc, argv, 1, 0),
                   dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                   dtr_api_opt_pixel(ctx, argc, argv, 3, 0),
                   dtr_api_opt_int(ctx, argc, argv, 4, 1),
                   dtr_api_opt_int(ctx, argc, argv, 5, 1),
                   dtr_api_opt_int(ctx, argc, argv, 6, 0) != 0,
                   dtr_api_opt_int(ctx, argc, argv, 7, 0) != 0);
    return JS_UNDEFINED;
}

static JSValue js_gfx_dl_sspr(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_dl_sspr(GFX(ctx),
                    dtr_api_opt_int(ctx, argc, argv, 0, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                    dtr_api_opt_int(ctx, argc, argv, 3, 0),
                    dtr_api_opt_int(ctx, argc, argv, 4, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 5, 0),
                    dtr_api_opt_pixel(ctx, argc, argv, 6, 0),
                    dtr_api_opt_int(ctx, argc, argv, 7, 0),
                    dtr_api_opt_int(ctx, argc, argv, 8, 0),
                    dtr_api_opt_int(ctx, argc, argv, 9, 0) != 0,
                    dtr_api_opt_int(ctx, argc, argv, 10, 0) != 0);
    return JS_UNDEFINED;
}

static JSValue
js_gfx_dl_nine_slice(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_dl_nine_slice(GFX(ctx),
                          dtr_api_opt_int(ctx, argc, argv, 0, 0),
                          dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                          dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                          dtr_api_opt_int(ctx, argc, argv, 3, 8),
                          dtr_api_opt_int(ctx, argc, argv, 4, 8),
                          dtr_api_opt_pixel(ctx, argc, argv, 5, 0),
                          dtr_api_opt_pixel(ctx, argc, argv, 6, 0),
                          dtr_api_opt_int(ctx, argc, argv, 7, 8),
                          dtr_api_opt_int(ctx, argc, argv, 8, 8),
                          dtr_api_opt_int(ctx, argc, argv, 9, 2));
    return JS_UNDEFINED;
}

static JSValue
js_gfx_dl_spr_rot(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_dl_spr_rot(GFX(ctx),
                       dtr_api_opt_int(ctx, argc, argv, 0, 0),
                       dtr_api_opt_int(ctx, argc, argv, 1, 0),
                       dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                       dtr_api_opt_pixel(ctx, argc, argv, 3, 0),
                       (float)dtr_api_opt_float(ctx, argc, argv, 4, 0.0),
                       dtr_api_opt_pixel(ctx, argc, argv, 5, DTR_GFX_PIVOT_CENTRE),
                       dtr_api_opt_pixel(ctx, argc, argv, 6, DTR_GFX_PIVOT_CENTRE));
    return JS_UNDEFINED;
}

static JSValue
js_gfx_dl_spr_affine(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_dl_spr_affine(GFX(ctx),
                          dtr_api_opt_int(ctx, argc, argv, 0, 0),
                          dtr_api_opt_int(ctx, argc, argv, 1, 0),
                          dtr_api_opt_pixel(ctx, argc, argv, 2, 0),
                          dtr_api_opt_pixel(ctx, argc, argv, 3, 0),
                          (float)dtr_api_opt_float(ctx, argc, argv, 4, 0.0),
                          (float)dtr_api_opt_float(ctx, argc, argv, 5, 0.0),
                          (float)dtr_api_opt_float(ctx, argc, argv, 6, 1.0),
                          (float)dtr_api_opt_float(ctx, argc, argv, 7, 0.0));
    return JS_UNDEFINED;
}

// ---- Spritesheet pixel access -----------------------------------------

static JSValue js_gfx_sget(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    return JS_NewInt32(ctx,
                       dtr_gfx_sget(GFX(ctx),
                                    dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                                    dtr_api_opt_pixel(ctx, argc, argv, 1, 0)));
}

static JSValue js_gfx_sset(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    dtr_gfx_sset(GFX(ctx),
                 dtr_api_opt_pixel(ctx, argc, argv, 0, 0),
                 dtr_api_opt_pixel(ctx, argc, argv, 1, 0),
                 prv_resolve_col(ctx, argc, argv, 2));
    return JS_UNDEFINED;
}

static JSValue js_gfx_sheet_w(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, GFX(ctx)->sheet.width);
}

static JSValue js_gfx_sheet_h(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, GFX(ctx)->sheet.height);
}

static JSValue
js_gfx_sheet_create(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t         wid;
    int32_t         hei;
    int32_t         til_w;
    int32_t         til_h;
    dtr_graphics_t *gfx;

    (void)this_val;

    wid   = dtr_api_opt_int(ctx, argc, argv, 0, 128);
    hei   = dtr_api_opt_int(ctx, argc, argv, 1, 128);
    til_w = dtr_api_opt_int(ctx, argc, argv, 2, 8);
    til_h = dtr_api_opt_int(ctx, argc, argv, 3, 8);
    gfx   = GFX(ctx);

    return JS_NewBool(ctx, dtr_gfx_create_sheet(gfx, wid, hei, til_w, til_h));
}

// ---- Sheet data export / import (hex encoding) ------------------------

static const char prv_hex_table[] = "0123456789abcdef";

/**
 * \brief  gfx.sheetData() → hex string of the entire pixel buffer
 *
 * Returns a hex-encoded string where each byte (palette index 0-255) is
 * represented as two hex characters.  Returns "" if no sheet is allocated.
 */
static JSValue
js_gfx_sheet_data(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx;
    const uint8_t  *px;
    int32_t         total;
    char           *hex;
    JSValue         result;

    (void)this_val;
    (void)argc;
    (void)argv;

    gfx = GFX(ctx);
    if (gfx->sheet.pixels == NULL || gfx->sheet.width <= 0 || gfx->sheet.height <= 0) {
        return JS_NewString(ctx, "");
    }

    px    = gfx->sheet.pixels;
    total = gfx->sheet.width * gfx->sheet.height;

    hex = js_malloc(ctx, (size_t)total * 2 + 1);
    if (hex == NULL) {
        return JS_EXCEPTION;
    }

    for (int32_t i = 0; i < total; i++) {
        hex[(size_t)i * 2]     = prv_hex_table[px[i] >> 4];
        hex[(size_t)i * 2 + 1] = prv_hex_table[px[i] & 0x0F];
    }
    hex[(size_t)total * 2] = '\0';

    result = JS_NewStringLen(ctx, hex, (size_t)total * 2);
    js_free(ctx, hex);
    return result;
}

/**
 * \brief  gfx.sheetLoad(hexStr) → boolean
 *
 * Load a sprite sheet from hex text, as a .hex file holds it: width×height×2
 * digits of the current sheet's size, or a line for each row of pixels, which
 * gives the size itself.  Returns false, leaving the sheet as it was, on error.
 */
static JSValue
js_gfx_sheet_load(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx;
    const char     *str;
    size_t          str_len;
    bool            loaded;

    (void)this_val;

    if (argc < 1) {
        return JS_FALSE;
    }

    gfx = GFX(ctx);
    if (gfx->sheet.pixels == NULL) {
        return JS_FALSE;
    }

    str = JS_ToCStringLen(ctx, &str_len, argv[0]);
    if (str == NULL) {
        return JS_FALSE;
    }

    loaded = dtr_gfx_load_sheet_hex(gfx,
                                    str,
                                    str_len,
                                    gfx->sheet.width,
                                    gfx->sheet.height,
                                    gfx->sheet.tile_w,
                                    gfx->sheet.tile_h);
    JS_FreeCString(ctx, str);
    return JS_NewBool(ctx, loaded);
}

/**
 * \brief  gfx.flagsData() → hex string of all sprite flags
 *
 * Four digits for each of the first DTR_FLAGS_SHORT sprites, or for all of them
 * if one past those has a flag; "" if no sheet is allocated.
 */
static JSValue
js_gfx_flags_data(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx;
    char           *hex;
    size_t          count;
    JSValue         result;

    (void)this_val;
    (void)argc;
    (void)argv;

    gfx = GFX(ctx);
    if (gfx->sheet.pixels == NULL) {
        return JS_NewString(ctx, "");
    }

    count = (size_t)dtr_gfx_flags_count(gfx);
    hex   = js_malloc(ctx, count * 4);
    if (hex == NULL) {
        return JS_EXCEPTION;
    }

    for (size_t idx = 0; idx < count; ++idx) {
        const uint16_t flags = gfx->sheet.flags[idx];

        hex[idx * 4]     = prv_hex_table[flags >> 12];
        hex[idx * 4 + 1] = prv_hex_table[(flags >> 8) & 0x0F];
        hex[idx * 4 + 2] = prv_hex_table[(flags >> 4) & 0x0F];
        hex[idx * 4 + 3] = prv_hex_table[flags & 0x0F];
    }

    result = JS_NewStringLen(ctx, hex, count * 4);
    js_free(ctx, hex);
    return result;
}

/**
 * \brief  gfx.flagsLoad(hexStr) → boolean
 *
 * Decode a hex string into the sprite flag array, as a flags .hex file holds
 * it: see dtr_gfx_load_flags_hex.
 */
static JSValue
js_gfx_flags_load(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx;
    const char     *str;
    size_t          str_len;
    bool            loaded;

    (void)this_val;

    if (argc < 1) {
        return JS_FALSE;
    }

    gfx = GFX(ctx);
    str = JS_ToCStringLen(ctx, &str_len, argv[0]);
    if (str == NULL) {
        return JS_FALSE;
    }

    loaded = dtr_gfx_load_flags_hex(gfx, str, str_len);
    JS_FreeCString(ctx, str);
    return JS_NewBool(ctx, loaded);
}

// ------------------------------------------------------------------
// Raw framebuffer access (no camera/clip/palette remap)
// ------------------------------------------------------------------

static JSValue js_gfx_poke(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx;
    int32_t         addr;
    int32_t         col;
    int32_t         size;

    (void)this_val;
    gfx  = dtr_api_get_console(ctx)->graphics;
    addr = dtr_api_opt_int(ctx, argc, argv, 0, 0);
    col  = dtr_api_opt_int(ctx, argc, argv, 1, 0);
    size = gfx->width * gfx->height;

    if (addr < 0 || addr >= size) {
        return JS_UNDEFINED;
    }
    gfx->framebuffer[addr] = (uint8_t)(col & 0xFF);
    return JS_UNDEFINED;
}

static JSValue js_gfx_peek(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx;
    int32_t         addr;
    int32_t         size;

    (void)this_val;
    gfx  = dtr_api_get_console(ctx)->graphics;
    addr = dtr_api_opt_int(ctx, argc, argv, 0, 0);
    size = gfx->width * gfx->height;

    if (addr < 0 || addr >= size) {
        return JS_NewInt32(ctx, 0);
    }
    return JS_NewInt32(ctx, gfx->framebuffer[addr]);
}

// ---- exportPNG --------------------------------------------------------

/**
 * \brief  gfx.exportPNG(path) — save the sprite sheet as a PNG file
 *
 * Converts the palette-indexed sprite sheet to RGBA using the current
 * palette colours and writes it to the cart directory.
 */
static JSValue
js_gfx_export_png(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_graphics_t *gfx;
    dtr_console_t  *con;
    const char     *rel;
    char            full[1024];
    SDL_Surface    *surface;
    uint32_t       *rgba;
    int32_t         w;
    int32_t         h;
    int32_t         total;
    bool            ok;

    (void)this_val;
    if (argc < 1) {
        return JS_FALSE;
    }

    gfx = GFX(ctx);
    con = dtr_api_get_console(ctx);

    if (gfx->sheet.pixels == NULL || gfx->sheet.width <= 0 || gfx->sheet.height <= 0) {
        return JS_FALSE;
    }

    rel = JS_ToCString(ctx, argv[0]);
    if (rel == NULL) {
        return JS_FALSE;
    }

    // Only inside the cart's folder: not outside it, and not into a cart file
    if (dtr_cart_fs_is_archive(con->cart) ||
        !dtr_cart_fs_resolve_for(
            con->cart, rel, DTR_CART_FS_WRITE, con->is_editor, full, sizeof(full))) {
        // For the editor to show (dev.saveError)
        SDL_SetError("Couldn't save the sheet: that path is not allowed");
        JS_FreeCString(ctx, rel);
        return JS_FALSE;
    }

    w     = gfx->sheet.width;
    h     = gfx->sheet.height;
    total = w * h;

    rgba = (uint32_t *)SDL_calloc((size_t)total, sizeof(uint32_t));
    if (rgba == NULL) {
        JS_FreeCString(ctx, rel);
        return JS_FALSE;
    }

    // Convert palette indices → RGBA (0xRRGGBBAA → SDL RGBA byte order)
    for (int32_t i = 0; i < total; i++) {
        uint32_t c = gfx->colors[gfx->sheet.pixels[i]];
        uint8_t  r = (uint8_t)(c >> 24);
        uint8_t  g = (uint8_t)(c >> 16);
        uint8_t  b = (uint8_t)(c >> 8);
        uint8_t  a = (uint8_t)(c);
        rgba[i]    = ((uint32_t)a << 24) | ((uint32_t)b << 16) | ((uint32_t)g << 8) | (uint32_t)r;
    }

    surface =
        SDL_CreateSurfaceFrom(w, h, SDL_PIXELFORMAT_ABGR8888, rgba, w * (int32_t)sizeof(uint32_t));
    if (surface == NULL) {
        SDL_free(rgba);
        JS_FreeCString(ctx, rel);
        return JS_FALSE;
    }

    ok = SDL_SavePNG(surface, full);
    SDL_DestroySurface(surface);
    SDL_free(rgba);
#if DEV_BUILD
    // The editor's own save is not a change on disk to tell it about
    if (ok) {
        dtr_host_wrote(con->host, con, rel);
        dtr_console_wrote(con, full);
    }
#endif
    JS_FreeCString(ctx, rel);

    return ok ? JS_TRUE : JS_FALSE;
}

// ---- Function list ----------------------------------------------------

static const JSCFunctionListEntry js_gfx_funcs[] = {
    JS_CFUNC_DEF("cls", 1, js_gfx_cls),
    JS_CFUNC_DEF("pset", 3, js_gfx_pset),
    JS_CFUNC_DEF("pget", 2, js_gfx_pget),
    JS_CFUNC_DEF("line", 5, js_gfx_line),
    JS_CFUNC_DEF("rect", 5, js_gfx_rect),
    JS_CFUNC_DEF("rectfill", 5, js_gfx_rectfill),
    JS_CFUNC_DEF("tilemap", 4, js_gfx_tilemap),
    JS_CFUNC_DEF("circ", 4, js_gfx_circ),
    JS_CFUNC_DEF("circfill", 4, js_gfx_circfill),
    JS_CFUNC_DEF("tri", 7, js_gfx_tri),
    JS_CFUNC_DEF("trifill", 7, js_gfx_trifill),
    JS_CFUNC_DEF("poly", 2, js_gfx_poly),
    JS_CFUNC_DEF("polyfill", 2, js_gfx_polyfill),
    JS_CFUNC_DEF("print", 5, js_gfx_print),
    JS_CFUNC_DEF("textWidth", 1, js_gfx_text_width),
    JS_CFUNC_DEF("textHeight", 1, js_gfx_text_height),
    JS_CFUNC_DEF("printWrapped", 5, js_gfx_print_wrapped),
    JS_CFUNC_DEF("textWrapHeight", 2, js_gfx_text_wrap_height),
    JS_CFUNC_DEF("spr", 7, js_gfx_spr),
    JS_CFUNC_DEF("sprBatch", 2, js_gfx_spr_batch),
    JS_CFUNC_DEF("sspr", 10, js_gfx_sspr),
    JS_CFUNC_DEF("tex", 4, js_gfx_tex),
    JS_CFUNC_DEF("texMap", 2, js_gfx_tex_map),
    JS_CFUNC_DEF("tline", 8, js_gfx_tline),
    JS_CFUNC_DEF("shades", 4, js_gfx_shades),
    JS_CFUNC_DEF("makeShades", 3, js_gfx_make_shades),
    JS_CFUNC_DEF("light", 2, js_gfx_light),
    JS_CFUNC_DEF("lightMap", 4, js_gfx_light_map),
    JS_CFUNC_DEF("lightFrom", 3, js_gfx_light_from),
    JS_CFUNC_DEF("relight", 3, js_gfx_relight),
    JS_CFUNC_DEF("nineSlice", 9, js_gfx_nine_slice),
    JS_CFUNC_DEF("sprRot", 6, js_gfx_spr_rot),
    JS_CFUNC_DEF("sprAffine", 7, js_gfx_spr_affine),
    JS_CFUNC_DEF("fget", 2, js_gfx_fget),
    JS_CFUNC_DEF("fset", 3, js_gfx_fset),
    JS_CFUNC_DEF("pal", 3, js_gfx_pal),
    JS_CFUNC_DEF("palSet", 2, js_gfx_pal_set),
    JS_CFUNC_DEF("palt", 2, js_gfx_palt),
    JS_CFUNC_DEF("camera", 2, js_gfx_camera),
    JS_CFUNC_DEF("clip", 4, js_gfx_clip),
    JS_CFUNC_DEF("fillp", 1, js_gfx_fillp),
    JS_CFUNC_DEF("color", 1, js_gfx_color),
    JS_CFUNC_DEF("cursor", 2, js_gfx_cursor),
    JS_CFUNC_DEF("font", 6, js_gfx_font),
    JS_CFUNC_DEF("sget", 2, js_gfx_sget),
    JS_CFUNC_DEF("sset", 3, js_gfx_sset),
    JS_CFUNC_DEF("sheetW", 0, js_gfx_sheet_w),
    JS_CFUNC_DEF("sheetH", 0, js_gfx_sheet_h),
    JS_CFUNC_DEF("sheetCreate", 4, js_gfx_sheet_create),
    JS_CFUNC_DEF("sheetData", 0, js_gfx_sheet_data),
    JS_CFUNC_DEF("sheetLoad", 1, js_gfx_sheet_load),
    JS_CFUNC_DEF("flagsData", 0, js_gfx_flags_data),
    JS_CFUNC_DEF("flagsLoad", 1, js_gfx_flags_load),
    JS_CFUNC_DEF("poke", 2, js_gfx_poke),
    JS_CFUNC_DEF("peek", 1, js_gfx_peek),
    JS_CFUNC_DEF("exportPNG", 1, js_gfx_export_png),
    JS_CFUNC_DEF("dlBegin", 0, js_gfx_dl_begin),
    JS_CFUNC_DEF("dlEnd", 0, js_gfx_dl_end),
    JS_CFUNC_DEF("dlSpr", 8, js_gfx_dl_spr),
    JS_CFUNC_DEF("dlSspr", 11, js_gfx_dl_sspr),
    JS_CFUNC_DEF("dlNineSlice", 10, js_gfx_dl_nine_slice),
    JS_CFUNC_DEF("dlSprRot", 7, js_gfx_dl_spr_rot),
    JS_CFUNC_DEF("dlSprAffine", 8, js_gfx_dl_spr_affine),
};

void dtr_gfx_api_register(JSContext *ctx, JSValue global)
{
    JSValue ns;

    ns = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, ns, js_gfx_funcs, (int32_t)countof(js_gfx_funcs));
    JS_SetPropertyStr(ctx, global, "gfx", ns);
}
