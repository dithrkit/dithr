/**
 * \file            fuzz_graphics.c
 * \brief           Fuzz harness for everything that draws into the framebuffer
 *
 * The input is a list of drawing calls with their arguments: shapes, sprites,
 * tilemaps, text and draw lists, under any camera, clip, palette and fill
 * pattern, on a screen and a sprite sheet whose sizes change on the way.
 * Arrays are allocated at their exact size, so a read past one is caught.
 */

#include "graphics.h"

#include <stddef.h>
#include <stdint.h>
#include <string.h>

// Calls in one input, at most: enough to mix them, few enough to stay fast
#define PRV_MAX_CALLS 256

// A prime width, so rows end in the middle of a SIMD block
#define PRV_SCREEN_W 67
#define PRV_SCREEN_H 41

typedef struct prv_input {
    const uint8_t *ptr;
    const uint8_t *end;
} prv_input_t;

static uint8_t prv_u8(prv_input_t *in)
{
    return in->ptr < in->end ? *in->ptr++ : 0;
}

static int32_t prv_i32(prv_input_t *in)
{
    uint32_t val = 0;

    for (int32_t idx = 0; idx < 4; ++idx) {
        val = (val << 8) | prv_u8(in);
    }
    return (int32_t)val;
}

/** Any float, infinities and NaN too, or a small one that leaves something on the screen */
static float prv_f32(prv_input_t *in)
{
    float   val;
    int32_t bits;

    if ((prv_u8(in) & 3) != 0) {
        return ((float)prv_u8(in) - 128.0f) / 16.0f;
    }
    bits = prv_i32(in);
    memcpy(&val, &bits, sizeof(val));
    return val;
}

/** Mostly a number near the screen, else any int32 */
static int32_t prv_coord(prv_input_t *in)
{
    uint8_t kind = prv_u8(in);

    return (kind & 7) != 0 ? (int32_t)prv_u8(in) - 96 : prv_i32(in);
}

/** 1 to max */
static int32_t prv_size(prv_input_t *in, int32_t max)
{
    return 1 + (prv_u8(in) % max);
}

/**
 * A radius. Up to CONSOLE_MAX_WINDOW_SIZE it sizes the loop that draws the circle, so
 * those are kept short; past it only the rows on the screen are drawn
 */
static int32_t prv_radius(prv_input_t *in)
{
    int32_t radius = prv_coord(in);

    return radius > 2048 && radius <= CONSOLE_MAX_WINDOW_SIZE ? 2048 : radius;
}

static bool prv_flag(prv_input_t *in)
{
    return (prv_u8(in) & 1) != 0;
}

// ------------------------------------------------------------------
// State
// ------------------------------------------------------------------

static void prv_new_sheet(dtr_graphics_t *gfx, prv_input_t *in)
{
    int32_t width  = prv_size(in, 160);
    int32_t height = prv_size(in, 160);
    // At times past the 128 x 128 that a batch keeps a copy of
    int32_t most   = prv_flag(in) ? 40 : 160;
    int32_t tile_w = prv_size(in, most);
    int32_t tile_h = prv_size(in, most);
    uint8_t step   = prv_u8(in);

    if (!dtr_gfx_create_sheet(gfx, width, height, tile_w, tile_h)) {
        return;
    }
    for (int32_t idx = 0; idx < width * height; ++idx) {
        // Some of colour 0, which is transparent until palt says otherwise
        gfx->sheet.pixels[idx] = (uint8_t)((idx % 5) * step);
    }
}

static void prv_state(dtr_graphics_t *gfx, prv_input_t *in)
{
    switch (prv_u8(in) % 9) {
        case 0:
            prv_new_sheet(gfx, in);
            break;
        case 1: {
            int32_t width  = prv_size(in, 128);
            int32_t height = prv_size(in, 128);

            (void)dtr_gfx_resize(gfx, width, height);
            break;
        }
        case 2: {
            int32_t x = prv_coord(in);
            int32_t y = prv_coord(in);

            dtr_gfx_camera(gfx, x, y);
            break;
        }
        case 3: {
            double tx    = (double)prv_f32(in);
            double ty    = (double)prv_f32(in);
            double speed = (double)prv_f32(in);

            dtr_gfx_camera_follow(gfx, tx, ty, speed);
            break;
        }
        case 4: {
            int32_t x = prv_coord(in);
            int32_t y = prv_coord(in);
            int32_t w = prv_coord(in);
            int32_t h = prv_coord(in);

            dtr_gfx_clip(gfx, x, y, w, h);
            break;
        }
        case 5: {
            uint8_t src = prv_u8(in);
            uint8_t dst = prv_u8(in);

            dtr_gfx_pal(gfx, src, dst, prv_flag(in));
            break;
        }
        case 6: {
            uint8_t col = prv_u8(in) % 8;

            dtr_gfx_palt(gfx, col, prv_flag(in));
            break;
        }
        case 7: {
            uint8_t high = prv_u8(in);

            dtr_gfx_fillp(gfx, (uint16_t)((high << 8) | prv_u8(in)));
            break;
        }
        default:
            // Back to where the row copies are used: no pattern and the plain palette
            dtr_gfx_fillp(gfx, 0);
            dtr_gfx_pal_reset(gfx);
            dtr_gfx_palt_reset(gfx);
            dtr_gfx_clip_reset(gfx);
            dtr_gfx_camera(gfx, 0, 0);
            break;
    }
}

// ------------------------------------------------------------------
// Shapes
// ------------------------------------------------------------------

static void prv_shape(dtr_graphics_t *gfx, prv_input_t *in)
{
    uint8_t kind = prv_u8(in) % 13;
    uint8_t col  = prv_u8(in);
    int32_t pts[32];

    if (kind == 0) {
        dtr_gfx_cls(gfx, col);
        return;
    }
    if (kind <= 2) {
        int32_t count = prv_u8(in) % 17;

        for (int32_t idx = 0; idx < count * 2; ++idx) {
            pts[idx] = prv_coord(in);
        }
        if (kind == 1) {
            dtr_gfx_poly(gfx, pts, count, col);
        } else {
            dtr_gfx_polyfill(gfx, pts, count, col);
        }
        return;
    }
    if (kind <= 4) {
        int32_t x = prv_coord(in);
        int32_t y = prv_coord(in);

        if (kind == 3) {
            dtr_gfx_circ(gfx, x, y, prv_radius(in), col);
        } else {
            dtr_gfx_circfill(gfx, x, y, prv_radius(in), col);
        }
        return;
    }

    for (int32_t idx = 0; idx < 6; ++idx) {
        pts[idx] = prv_coord(in);
    }
    switch (kind) {
        case 5:
            dtr_gfx_line(gfx, pts[0], pts[1], pts[2], pts[3], col);
            break;
        case 6:
            dtr_gfx_rect(gfx, pts[0], pts[1], pts[2], pts[3], col);
            break;
        case 7:
            dtr_gfx_rectfill(gfx, pts[0], pts[1], pts[2], pts[3], col);
            break;
        case 8:
            dtr_gfx_tri(gfx, pts[0], pts[1], pts[2], pts[3], pts[4], pts[5], col);
            break;
        case 9:
            dtr_gfx_trifill(gfx, pts[0], pts[1], pts[2], pts[3], pts[4], pts[5], col);
            break;
        case 10:
            dtr_gfx_pset(gfx, pts[0], pts[1], col);
            break;
        case 11:
            (void)dtr_gfx_pget(gfx, pts[0], pts[1]);
            (void)dtr_gfx_sget(gfx, pts[2], pts[3]);
            break;
        default:
            dtr_gfx_sset(gfx, pts[0], pts[1], col);
            break;
    }
}

// ------------------------------------------------------------------
// Sprites: at once, or queued in the draw list
// ------------------------------------------------------------------

static void prv_sprite(dtr_graphics_t *gfx, prv_input_t *in, bool queued)
{
    uint8_t kind  = prv_u8(in) % 5;
    int32_t layer = queued ? prv_coord(in) : 0;

    if (kind == 0) {
        int32_t idx    = prv_coord(in);
        int32_t x      = prv_coord(in);
        int32_t y      = prv_coord(in);
        int32_t w      = prv_coord(in);
        int32_t h      = prv_coord(in);
        bool    flip_x = prv_flag(in);
        bool    flip_y = prv_flag(in);

        if (queued) {
            dtr_gfx_dl_spr(gfx, layer, idx, x, y, w, h, flip_x, flip_y);
        } else {
            dtr_gfx_spr(gfx, idx, x, y, w, h, flip_x, flip_y);
        }
    } else if (kind <= 2) {
        int32_t arg[8];

        for (int32_t idx = 0; idx < 8; ++idx) {
            arg[idx] = prv_coord(in);
        }
        if (kind == 1) {
            bool flip_x = prv_flag(in);
            bool flip_y = prv_flag(in);

            if (queued) {
                dtr_gfx_dl_sspr(gfx,
                                layer,
                                arg[0],
                                arg[1],
                                arg[2],
                                arg[3],
                                arg[4],
                                arg[5],
                                arg[6],
                                arg[7],
                                flip_x,
                                flip_y);
            } else {
                dtr_gfx_sspr(gfx,
                             arg[0],
                             arg[1],
                             arg[2],
                             arg[3],
                             arg[4],
                             arg[5],
                             arg[6],
                             arg[7],
                             flip_x,
                             flip_y);
            }
        } else {
            int32_t border = prv_coord(in);

            if (queued) {
                dtr_gfx_dl_nine_slice(gfx,
                                      layer,
                                      arg[0],
                                      arg[1],
                                      arg[2],
                                      arg[3],
                                      arg[4],
                                      arg[5],
                                      arg[6],
                                      arg[7],
                                      border);
            } else {
                dtr_gfx_nine_slice(
                    gfx, arg[0], arg[1], arg[2], arg[3], arg[4], arg[5], arg[6], arg[7], border);
            }
        }
    } else {
        int32_t idx = prv_coord(in);
        int32_t x   = prv_coord(in);
        int32_t y   = prv_coord(in);

        if (kind == 3) {
            float   angle = prv_f32(in);
            int32_t cx    = prv_coord(in);
            int32_t cy    = prv_coord(in);

            if (queued) {
                dtr_gfx_dl_spr_rot(gfx, layer, idx, x, y, angle, cx, cy);
            } else {
                dtr_gfx_spr_rot(gfx, idx, x, y, angle, cx, cy);
            }
        } else {
            float ox    = prv_f32(in);
            float oy    = prv_f32(in);
            float rot_x = prv_f32(in);
            float rot_y = prv_f32(in);

            if (queued) {
                dtr_gfx_dl_spr_affine(gfx, layer, idx, x, y, ox, oy, rot_x, rot_y);
            } else {
                dtr_gfx_spr_affine(gfx, idx, x, y, ox, oy, rot_x, rot_y);
            }
        }
    }
}

/** Any double at times, and at others one near the sheet's size */
static double prv_place(prv_input_t *in)
{
    return prv_flag(in) ? (double)prv_f32(in) * (double)prv_f32(in) : (double)prv_coord(in) / 16.0;
}

static void prv_texture_line(dtr_graphics_t *gfx, prv_input_t *in)
{
    int32_t arg[4];
    double  tex[4];
    uint8_t part = prv_u8(in);

    if ((part & 3) == 0) {
        dtr_gfx_tex_reset(gfx);
    } else if ((part & 3) == 1) {
        for (int32_t idx = 0; idx < 4; ++idx) {
            arg[idx] = prv_coord(in);
        }
        dtr_gfx_tex(gfx, arg[0], arg[1], arg[2], arg[3]);
    }
    for (int32_t idx = 0; idx < 4; ++idx) {
        arg[idx] = prv_coord(in);
    }
    for (int32_t idx = 0; idx < 4; ++idx) {
        tex[idx] = prv_place(in);
    }
    // A row or a column, as games draw them, or any line
    if ((part & 0x30) == 0x10) {
        arg[3] = arg[1];
    } else if ((part & 0x30) == 0x20) {
        arg[2] = arg[0];
    }
    if ((part & 0xC0) == 0xC0) {
        int32_t         tiles[7 * 5];
        dtr_map_cells_t cells;
        int32_t         first = (int32_t)prv_u8(in) - 8;

        for (int32_t idx = 0; idx < 7 * 5; ++idx) {
            tiles[idx] = first + (idx * 3);
        }
        cells.tiles  = tiles;
        cells.map_w  = (int32_t)prv_u8(in) % 8;
        cells.map_h  = (int32_t)prv_u8(in) % 6;
        cells.cell_w = (int32_t)prv_u8(in) % 65;
        cells.cell_h = (int32_t)prv_u8(in) % 65;
        dtr_gfx_tline_map(
            gfx, &cells, arg[0], arg[1], arg[2], arg[3], tex[0], tex[1], tex[2], tex[3]);
        return;
    }
    dtr_gfx_tline(gfx, arg[0], arg[1], arg[2], arg[3], tex[0], tex[1], tex[2], tex[3]);
}

/** Lamps anywhere, of any reach, on what is drawn already */
static void prv_relight(dtr_graphics_t *gfx, prv_input_t *in)
{
    dtr_lamp_t lamps[8];
    double     rings[DTR_MAX_LAMP_RINGS];
    int32_t    count      = prv_size(in, 8);
    int32_t    ring_count = prv_size(in, DTR_MAX_LAMP_RINGS);

    for (int32_t idx = 0; idx < count; ++idx) {
        lamps[idx].x       = prv_place(in);
        lamps[idx].y       = prv_place(in);
        lamps[idx].reach_x = prv_place(in);
        lamps[idx].reach_y = prv_flag(in) ? prv_place(in) : lamps[idx].reach_x;
    }
    for (int32_t idx = 0; idx < ring_count; ++idx) {
        rings[idx] = prv_flag(in) ? prv_place(in) : (double)prv_u8(in) / 255.0;
    }
    (void)dtr_gfx_relight(gfx, lamps, count, rings, ring_count, prv_coord(in));
}

/** Tables and light maps of any size, read from anywhere, and lines through them */
static void prv_texture_light(dtr_graphics_t *gfx, prv_input_t *in)
{
    static uint8_t bytes[DTR_MAX_LIGHT_MAP * DTR_MAX_LIGHT_MAP];
    uint8_t        part = prv_u8(in);
    int32_t        width;
    int32_t        height;
    double         place[3];

    for (int32_t idx = 0; idx < 64; ++idx) {
        bytes[idx * 101] = (uint8_t)(part + (idx * 37));
    }
    if ((part & 7) == 0) {
        dtr_gfx_shades_reset(gfx);
    } else if ((part & 7) < 4) {
        width  = (int32_t)prv_u8(in) % (DTR_MAX_LIGHT_LEVELS + 2);
        height = (int32_t)prv_u8(in) % (DTR_MAX_LIGHT_TINTS + 2);
        (void)dtr_gfx_shades(gfx, bytes, width, height, prv_flag(in));
    }
    if ((part & 0x18) == 0) {
        dtr_gfx_light_map_reset(gfx);
    } else if ((part & 0x18) == 8) {
        width  = 1 + ((int32_t)prv_u8(in) * (prv_flag(in) ? 2 : 1));
        height = 1 + ((int32_t)prv_u8(in) * (prv_flag(in) ? 2 : 1));
        (void)dtr_gfx_light_map(gfx, width, height, bytes, prv_flag(in) ? bytes + 1 : NULL);
    }
    for (int32_t idx = 0; idx < 3; ++idx) {
        place[idx] = prv_place(in);
    }
    if ((part & 0x20) != 0) {
        dtr_gfx_light_from(gfx, place[0], place[1], place[2]);
    } else {
        dtr_gfx_light(gfx, place[0], place[1]);
    }
    if ((part & 0x40) != 0) {
        prv_relight(gfx, in);
    }
    prv_texture_line(gfx, in);
}

static void prv_sprite_batch(dtr_graphics_t *gfx, prv_input_t *in)
{
    int32_t  count = prv_size(in, 24);
    int32_t *data  = DTR_MALLOC((size_t)count * 5 * sizeof(*data));

    if (data == NULL) {
        return;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        data[(idx * 5) + 0] = prv_coord(in);
        data[(idx * 5) + 1] = prv_coord(in);
        data[(idx * 5) + 2] = prv_coord(in);
        data[(idx * 5) + 3] = prv_flag(in);
        data[(idx * 5) + 4] = prv_flag(in);
    }
    dtr_gfx_spr_batch(gfx, data, count);
    DTR_FREE(data);
}

// ------------------------------------------------------------------
// Maps
// ------------------------------------------------------------------

static void prv_map(dtr_graphics_t *gfx, prv_input_t *in)
{
    bool     tiny  = prv_flag(in);
    int32_t  map_w = prv_size(in, 24);
    int32_t  map_h = prv_size(in, 24);
    uint32_t first = (uint32_t)prv_coord(in);
    uint32_t step  = (uint32_t)prv_coord(in);
    int32_t  arg[6];
    int32_t  cell_w;
    int32_t  cell_h;
    int32_t *tiles;

    for (int32_t idx = 0; idx < 6; ++idx) {
        arg[idx] = prv_coord(in);
    }
    cell_w = prv_size(in, 48);
    cell_h = prv_size(in, 48);

    tiles = DTR_MALLOC((size_t)map_w * (size_t)map_h * sizeof(*tiles));
    if (tiles == NULL) {
        return;
    }
    for (int32_t idx = 0; idx < map_w * map_h; ++idx) {
        tiles[idx] = (int32_t)(first + ((uint32_t)idx * step));
    }
    if (tiny) {
        dtr_gfx_map_draw_small(gfx,
                               tiles,
                               map_w,
                               map_h,
                               arg[0],
                               arg[1],
                               arg[2],
                               arg[3],
                               arg[4],
                               arg[5],
                               cell_w,
                               cell_h);
    } else {
        dtr_gfx_map_draw(gfx,
                         tiles,
                         map_w,
                         map_h,
                         arg[0],
                         arg[1],
                         arg[2],
                         arg[3],
                         arg[4],
                         arg[5],
                         cell_w,
                         cell_h);
    }
    DTR_FREE(tiles);
}

/** gfx.tilemap, with the sizes its binding lets through */
static void prv_tilemap(dtr_graphics_t *gfx, prv_input_t *in)
{
    int32_t  map_w      = prv_size(in, 24);
    int32_t  map_h      = prv_size(in, 24);
    int32_t  tile_w     = prv_size(in, 256);
    int32_t  tile_h     = prv_size(in, 256);
    int32_t  num_colors = prv_u8(in);
    uint8_t  step       = prv_u8(in);
    uint8_t *tiles      = DTR_MALLOC((size_t)map_w * (size_t)map_h);
    // At least a byte: malloc(0) may be NULL
    uint8_t *colors = DTR_MALLOC(num_colors > 0 ? (size_t)num_colors : 1);

    if (tiles != NULL && colors != NULL) {
        for (int32_t idx = 0; idx < map_w * map_h; ++idx) {
            tiles[idx] = (uint8_t)(idx * step);
        }
        for (int32_t idx = 0; idx < num_colors; ++idx) {
            colors[idx] = (uint8_t)(idx + step);
        }
        dtr_gfx_tilemap(gfx, tiles, map_w, map_h, tile_w, tile_h, colors, num_colors);
    }
    DTR_FREE(tiles);
    DTR_FREE(colors);
}

// ------------------------------------------------------------------
// Text
// ------------------------------------------------------------------

static void prv_font(dtr_graphics_t *gfx, prv_input_t *in)
{
    if (prv_flag(in)) {
        int32_t arg[4];
        int32_t first;

        for (int32_t idx = 0; idx < 4; ++idx) {
            arg[idx] = prv_coord(in);
        }
        first = prv_coord(in);
        dtr_gfx_font(gfx, arg[0], arg[1], arg[2], arg[3], first, prv_coord(in));
        return;
    }
    dtr_gfx_font_size(gfx, (dtr_font_size_t)(prv_u8(in) % DTR_FONT_SIZE_COUNT));
    (void)dtr_gfx_font_family(gfx, (dtr_font_family_t)(prv_u8(in) % DTR_FONT_FAMILY_COUNT));
    dtr_gfx_font_style(gfx, prv_u8(in));
}

static void prv_text(dtr_graphics_t *gfx, prv_input_t *in)
{
    bool    wrapped = prv_flag(in);
    uint8_t col     = prv_u8(in);
    int32_t x       = prv_coord(in);
    int32_t y       = prv_coord(in);
    int32_t size    = prv_coord(in);
    size_t  len     = prv_u8(in) % 24;
    char   *str     = DTR_MALLOC(len + 1);

    if (str == NULL) {
        return;
    }
    for (size_t idx = 0; idx < len; ++idx) {
        str[idx] = (char)prv_u8(in);
    }
    str[len] = '\0';
    (void)dtr_gfx_text_width(gfx, str);
    (void)dtr_gfx_text_height(gfx, str);
    if (wrapped) {
        (void)dtr_gfx_text_wrap_height(gfx, str, size);
        (void)dtr_gfx_print_wrapped(gfx, str, x, y, size, col);
    } else {
        (void)dtr_gfx_print_scaled(gfx, str, x, y, col, size);
    }
    DTR_FREE(str);
}

// ------------------------------------------------------------------
// Overlay
// ------------------------------------------------------------------

/** What an engine screen and the editor do with the layer over the cart's picture */
static void prv_overlay(dtr_graphics_t *gfx, prv_input_t *in)
{
    dtr_graphics_t *over;
    uint8_t         kind = prv_u8(in) % 6;

    if (kind == 0) {
        dtr_gfx_overlay_clear(gfx);
        return;
    }
    if (kind == 1) {
        uint32_t rgb[DTR_OVERLAY_EXTRA_MAX];
        // At times one too many, which is refused
        int32_t count = prv_u8(in) % (DTR_OVERLAY_EXTRA_MAX + 2);
        uint8_t step  = prv_u8(in);

        for (int32_t idx = 0; idx < DTR_OVERLAY_EXTRA_MAX; ++idx) {
            rgb[idx] = (uint32_t)idx * step * 257U;
        }
        (void)dtr_gfx_overlay_colors(gfx, rgb, count);
        return;
    }
    if (kind == 2) {
        dtr_gfx_flip(gfx);
        return;
    }

    over = dtr_gfx_overlay(gfx);
    if (over == NULL) {
        return;
    }
    if (kind == 3) {
        prv_font(over, in);
    } else if (kind == 4) {
        prv_text(over, in);
    } else {
        prv_shape(over, in);
    }
}

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_graphics_t *gfx;
    prv_input_t     in = {data, data + size};

    if (size > 8192) {
        return 0;
    }

    gfx = dtr_gfx_create(PRV_SCREEN_W, PRV_SCREEN_H);
    if (gfx == NULL) {
        return 0;
    }
    prv_new_sheet(gfx, &in);

    for (int32_t calls = 0; calls < PRV_MAX_CALLS && in.ptr < in.end; ++calls) {
        switch (prv_u8(&in) % 14) {
            case 0:
            case 1:
                prv_state(gfx, &in);
                break;
            case 2:
                prv_shape(gfx, &in);
                break;
            case 3:
                prv_sprite(gfx, &in, false);
                break;
            case 4:
                prv_sprite(gfx, &in, true);
                break;
            case 5:
                prv_sprite_batch(gfx, &in);
                break;
            case 6:
                prv_map(gfx, &in);
                break;
            case 7:
                prv_tilemap(gfx, &in);
                break;
            case 8:
                prv_font(gfx, &in);
                break;
            case 9:
                prv_text(gfx, &in);
                break;
            case 10:
                prv_overlay(gfx, &in);
                break;
            case 11:
                prv_texture_line(gfx, &in);
                break;
            case 12:
                prv_texture_light(gfx, &in);
                break;
            default:
                if (prv_flag(&in)) {
                    dtr_gfx_dl_begin(gfx);
                } else {
                    (void)dtr_gfx_dl_end(gfx);
                }
                break;
        }
    }

    (void)dtr_gfx_dl_end(gfx);
    dtr_gfx_flip(gfx);
    dtr_gfx_destroy(gfx);
    return 0;
}
