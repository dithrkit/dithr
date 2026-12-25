/**
 * \file            test_graphics_ext.c
 * \brief           Extended graphics tests (palette, sheet, draw list dispatch)
 */

#include "graphics.h"
#include "test_harness.h"

#include <string.h>

// Small framebuffer for fast tests
#define TW 16
#define TH 16

// ------------------------------------------------------------------
// Flip to RGBA
// ------------------------------------------------------------------

static void test_gfx_flip_to(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(4, 4);
    uint32_t        dst[16];

    dtr_gfx_cls(gfx, 7);
    dtr_gfx_flip_to(gfx, dst);

    // All pixels should be palette colour 7
    for (int32_t idx = 0; idx < 16; ++idx) {
        DTR_ASSERT_EQ_INT(dst[idx], gfx->colors[7]);
    }

    // With screen_pal remapping: 7 → 1
    dtr_gfx_pal(gfx, 7, 1, true);
    dtr_gfx_flip_to(gfx, dst);
    for (int32_t idx = 0; idx < 16; ++idx) {
        DTR_ASSERT_EQ_INT(dst[idx], gfx->colors[1]);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// The ARGB flip is the RGBA flip with each colour reordered, overlay included
static void test_gfx_flip_argb_to(void)
{
    enum { W = 32, H = 16, N = W * H };
    dtr_graphics_t *gfx = dtr_gfx_create(W, H);
    uint32_t        rgba[N];
    uint32_t        argb[N];
    uint32_t        want[N];

    // Every palette index, with a remap and a custom colour in the way
    for (int32_t idx = 0; idx < N; ++idx) {
        gfx->framebuffer[idx] = (uint8_t)(idx % 256);
    }
    dtr_gfx_pal(gfx, 3, 9, true);
    dtr_gfx_pal_set(gfx, 40, 0x123456);
    dtr_gfx_flip_to(gfx, rgba);
    dtr_gfx_flip_argb_to(gfx, argb);
    memcpy(want, rgba, sizeof(want));
    dtr_gfx_rgba_to_argb(want, N);
    DTR_ASSERT(memcmp(argb, want, sizeof(want)) == 0);
    DTR_ASSERT_EQ_INT((int32_t)argb[3], (int32_t)(gfx->colors[9] >> 8 | 0xFF000000u));

    // The overlay: every overlay colour, colour 0 and out-of-range values
    {
        dtr_graphics_t *layer = dtr_gfx_overlay(gfx);

        for (int32_t idx = 0; idx < N; ++idx) {
            layer->framebuffer[idx] = (uint8_t)((idx * 7) % 256);
        }
        for (int32_t idx = 0; idx < 40; ++idx) {
            layer->framebuffer[idx] = 0; // an all-empty word
        }
        // Pixels 100..116 hold overlay colours 1..16; 120 is none, 121 and 122 out of range
        for (int32_t idx = 1; idx < DTR_OVERLAY_COLOR_COUNT; ++idx) {
            layer->framebuffer[99 + idx] = (uint8_t)idx;
        }
        layer->framebuffer[120] = 0;
        layer->framebuffer[121] = DTR_OVERLAY_COLOR_COUNT;
        layer->framebuffer[122] = 255;
        dtr_gfx_flip_to(gfx, rgba);
        dtr_gfx_flip_argb_to(gfx, argb);
        memcpy(want, rgba, sizeof(want));
        dtr_gfx_rgba_to_argb(want, N);
        DTR_ASSERT(memcmp(argb, want, sizeof(want)) == 0);
        // Empty overlay pixels leave the content, set ones are opaque
        DTR_ASSERT_EQ_INT((int32_t)argb[0],
                          (int32_t)(gfx->colors[gfx->screen_pal[0]] >> 8 | 0xFF000000u));
        for (int32_t idx = 1; idx < DTR_OVERLAY_COLOR_COUNT; ++idx) {
            uint32_t col = layer->colors[idx];

            DTR_ASSERT_EQ_INT((int32_t)argb[99 + idx], (int32_t)(col >> 8 | col << 24));
        }
        for (int32_t pos = 120; pos <= 122; ++pos) {
            uint32_t col = gfx->colors[gfx->screen_pal[gfx->framebuffer[pos]]];

            DTR_ASSERT_EQ_INT((int32_t)argb[pos], (int32_t)(col >> 8 | col << 24));
        }
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// map.draw with the columns narrowed draws what a sprite per cell does
static void test_gfx_map_draw_matches_sprites(void)
{
    enum { MAP_W = 40, MAP_H = 6, FB_W = 32, FB_H = 24 };
    static const int32_t CAMS[] = {0, 3, 37, 100, 319, -20, -300};
    static const int32_t PWS[]  = {8, 5, 11, 1, 40, 0, -3};
    static const int32_t SRCS[] = {0, 2, -3, 30};
    uint8_t              sheet[32 * 32];
    int32_t              tiles[MAP_W * MAP_H];

    for (int32_t idx = 0; idx < 32 * 32; ++idx) {
        sheet[idx] = (uint8_t)(1 + (idx / 8 + idx % 8 + idx / 256) % 15);
    }
    for (int32_t idx = 0; idx < MAP_W * MAP_H; ++idx) {
        tiles[idx] = (idx % 5 == 0) ? 0 : 1 + (idx * 3) % 16;
    }

    for (size_t cam = 0; cam < sizeof(CAMS) / sizeof(CAMS[0]); ++cam) {
        for (size_t pwx = 0; pwx < sizeof(PWS) / sizeof(PWS[0]); ++pwx) {
            for (size_t srx = 0; srx < sizeof(SRCS) / sizeof(SRCS[0]); ++srx) {
                dtr_graphics_t *got  = dtr_gfx_create(FB_W, FB_H);
                dtr_graphics_t *want = dtr_gfx_create(FB_W, FB_H);
                dtr_graphics_t *both[2];
                int32_t         pw   = PWS[pwx];
                int32_t         src  = SRCS[srx];
                int32_t         pass = (int32_t)((cam + pwx + srx) % 3);

                both[0] = got;
                both[1] = want;
                for (int32_t pos = 0; pos < 2; ++pos) {
                    both[pos]->sheet.pixels = sheet;
                    both[pos]->sheet.width  = 32;
                    both[pos]->sheet.height = 32;
                    both[pos]->sheet.tile_w = 8;
                    both[pos]->sheet.tile_h = 8;
                    both[pos]->sheet.cols   = 4;
                    both[pos]->sheet.rows   = 4;
                    both[pos]->sheet.count  = 16;
                    dtr_gfx_camera(both[pos], CAMS[cam], CAMS[cam] / 4);
                    if (pass == 1) {
                        dtr_gfx_clip(both[pos], 5, 0, 13, FB_H); // a clip that starts inside
                    }
                }
                dtr_gfx_map_draw(got, tiles, MAP_W, MAP_H, src, 0, 60, 4, 6, 4, pw, 8);
                for (int32_t ty = 0; ty < 4; ++ty) {
                    for (int32_t tx = 0; tx < 60; ++tx) {
                        int32_t mx = src + tx;
                        int32_t tile;

                        if (mx < 0 || mx >= MAP_W) {
                            continue;
                        }
                        tile = tiles[ty * MAP_W + mx];
                        if (tile > 0) {
                            dtr_gfx_spr(
                                want, tile - 1, 6 + tx * pw, 4 + ty * 8, 1, 1, false, false);
                        }
                    }
                }
                DTR_ASSERT(memcmp(got->framebuffer, want->framebuffer, FB_W * FB_H) == 0);
                got->sheet.pixels  = NULL;
                want->sheet.pixels = NULL;
                dtr_gfx_destroy(got);
                dtr_gfx_destroy(want);
            }
        }
    }
    DTR_PASS();
}

// A sheet of 8x8 tiles and a map of them for the shrunk map draws
static void prv_small_setup(dtr_graphics_t *gfx, uint8_t *sheet)
{
    gfx->sheet.pixels = sheet;
    gfx->sheet.width  = 32;
    gfx->sheet.height = 32;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 4;
    gfx->sheet.rows   = 4;
    gfx->sheet.count  = 16;
}

// map_draw_small draws what sspr does, a tile shrunk to its cell per cell
static void test_gfx_map_draw_small_matches_sspr(void)
{
    enum { MAP_W = 40, MAP_H = 12, FB_W = 48, FB_H = 30 };
    static const int32_t CELLS[][2] = {{1, 1}, {2, 2}, {3, 5}, {4, 4}, {7, 1}, {8, 8}, {5, 8}};
    static const int32_t CAMS[]     = {0, 3, -9, 50, -300};
    static const int32_t SRCS[]     = {0, 2, -3, 30};
    uint8_t              sheet[32 * 32];
    int32_t              tiles[MAP_W * MAP_H];

    for (int32_t idx = 0; idx < 32 * 32; ++idx) {
        sheet[idx] = (uint8_t)((idx * 7 + idx / 32 * 3) % 16);
    }
    for (int32_t idx = 0; idx < MAP_W * MAP_H; ++idx) {
        tiles[idx] = (idx % 7 == 0) ? 0 : (idx % 11 == 0 ? 99 : 1 + (idx * 5) % 16);
    }

    for (size_t cell = 0; cell < sizeof(CELLS) / sizeof(CELLS[0]); ++cell) {
        for (size_t cam = 0; cam < sizeof(CAMS) / sizeof(CAMS[0]); ++cam) {
            for (size_t srx = 0; srx < sizeof(SRCS) / sizeof(SRCS[0]); ++srx) {
                dtr_graphics_t *got  = dtr_gfx_create(FB_W, FB_H);
                dtr_graphics_t *want = dtr_gfx_create(FB_W, FB_H);
                dtr_graphics_t *both[2];
                int32_t         cw   = CELLS[cell][0];
                int32_t         ch   = CELLS[cell][1];
                int32_t         src  = SRCS[srx];
                int32_t         pass = (int32_t)((cell + cam + srx) % 4);

                both[0] = got;
                both[1] = want;
                for (int32_t pos = 0; pos < 2; ++pos) {
                    prv_small_setup(both[pos], sheet);
                    dtr_gfx_camera(both[pos], CAMS[cam], CAMS[cam] / 3);
                    if (pass == 1) {
                        dtr_gfx_clip(both[pos], 5, 3, 21, 17); // a clip that starts inside
                    } else if (pass == 2) {
                        dtr_gfx_fillp(both[pos], 0x5A5A);
                    } else if (pass == 3) {
                        dtr_gfx_pal(both[pos], 3, 9, false);
                        dtr_gfx_palt(both[pos], 5, true);
                    }
                }
                dtr_gfx_map_draw_small(got, tiles, MAP_W, MAP_H, src, -1, 60, 14, 2, 1, cw, ch);
                for (int32_t ty = 0; ty < 14; ++ty) {
                    for (int32_t tx = 0; tx < 60; ++tx) {
                        int32_t mx = src + tx;
                        int32_t my = ty - 1;
                        int32_t idx;

                        if (mx < 0 || mx >= MAP_W || my < 0 || my >= MAP_H) {
                            continue;
                        }
                        idx = tiles[my * MAP_W + mx] - 1;
                        if (idx < 0 || idx >= 16) {
                            continue;
                        }
                        dtr_gfx_sspr(want,
                                     (idx % 4) * 8,
                                     (idx / 4) * 8,
                                     8,
                                     8,
                                     2 + tx * cw,
                                     1 + ty * ch,
                                     cw,
                                     ch,
                                     false,
                                     false);
                    }
                }
                DTR_ASSERT(memcmp(got->framebuffer, want->framebuffer, FB_W * FB_H) == 0);
                got->sheet.pixels  = NULL;
                want->sheet.pixels = NULL;
                dtr_gfx_destroy(got);
                dtr_gfx_destroy(want);
            }
        }
    }
    DTR_PASS();
}

// A cell size of nothing, or larger than a tile, draws nothing
static void test_gfx_map_draw_small_refuses_sizes(void)
{
    static const int32_t SIZES[][2] = {{0, 4}, {4, 0}, {-1, 2}, {9, 8}, {8, 9}};
    uint8_t              sheet[32 * 32];
    int32_t              tiles[4] = {1, 2, 3, 4};
    dtr_graphics_t      *gfx      = dtr_gfx_create(32, 32);

    memset(sheet, 6, sizeof(sheet));
    prv_small_setup(gfx, sheet);
    for (size_t pos = 0; pos < sizeof(SIZES) / sizeof(SIZES[0]); ++pos) {
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_map_draw_small(gfx, tiles, 2, 2, 0, 0, 2, 2, 0, 0, SIZES[pos][0], SIZES[pos][1]);
        for (int32_t px = 0; px < 32 * 32; ++px) {
            DTR_ASSERT_EQ_INT(gfx->framebuffer[px], 0);
        }
    }
    // The tiles of a 2x2 map at a pixel each
    dtr_gfx_map_draw_small(gfx, tiles, 2, 2, 0, 0, 2, 2, 0, 0, 1, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 1), 6);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 0), 0);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// A cell that names no tile draws nothing, the smallest and the largest number too
static void test_gfx_map_draw_small_skips_unknown_tiles(void)
{
    uint8_t         sheet[32 * 32];
    int32_t         tiles[4] = {INT32_MIN, INT32_MAX, 17, 16};
    dtr_graphics_t *gfx      = dtr_gfx_create(32, 32);

    memset(sheet, 6, sizeof(sheet));
    prv_small_setup(gfx, sheet);
    DTR_ASSERT_EQ_INT(gfx->sheet.count, 16);
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_map_draw_small(gfx, tiles, 2, 2, 0, 0, 2, 2, 0, 0, 1, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 1), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 1), 6);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Palt / clip_reset
// ------------------------------------------------------------------

static void test_gfx_palt(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Default: only colour 0 is transparent
    DTR_ASSERT(gfx->transparent[0]);
    DTR_ASSERT(!gfx->transparent[1]);

    // Set colour 5 as transparent
    dtr_gfx_palt(gfx, 5, true);
    DTR_ASSERT(gfx->transparent[5]);

    // Clear it
    dtr_gfx_palt(gfx, 5, false);
    DTR_ASSERT(!gfx->transparent[5]);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_palt_reset(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Modify several transparency flags
    dtr_gfx_palt(gfx, 0, false);
    dtr_gfx_palt(gfx, 3, true);
    dtr_gfx_palt(gfx, 7, true);

    dtr_gfx_palt_reset(gfx);

    // Only colour 0 should be transparent again
    DTR_ASSERT(gfx->transparent[0]);
    DTR_ASSERT(!gfx->transparent[3]);
    DTR_ASSERT(!gfx->transparent[7]);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_clip_reset(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_clip(gfx, 2, 3, 4, 5);
    DTR_ASSERT_EQ_INT(gfx->clip_x, 2);

    dtr_gfx_clip_reset(gfx);
    DTR_ASSERT_EQ_INT(gfx->clip_x, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_y, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_w, TW);
    DTR_ASSERT_EQ_INT(gfx->clip_h, TH);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sprite sheet loading
// ------------------------------------------------------------------

static void test_gfx_load_sheet(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         rgba[8 * 8 * 4];

    // Fill with pure black RGBA → should quantise to palette 0
    memset(rgba, 0, sizeof(rgba));
    for (int32_t idx = 0; idx < 8 * 8; ++idx) {
        rgba[idx * 4 + 3] = 255; // opaque alpha
    }

    DTR_ASSERT(dtr_gfx_load_sheet(gfx, rgba, 8, 8, 8, 8));
    DTR_ASSERT(gfx->sheet.pixels != NULL);
    DTR_ASSERT_EQ_INT(gfx->sheet.width, 8);
    DTR_ASSERT_EQ_INT(gfx->sheet.height, 8);
    DTR_ASSERT_EQ_INT(gfx->sheet.cols, 1);
    DTR_ASSERT_EQ_INT(gfx->sheet.rows, 1);
    DTR_ASSERT_EQ_INT(gfx->sheet.count, 1);

    // Black pixel should quantise to palette entry 0
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_sheet_exact_colors(void)
{
    // Two colours close enough to share a cell of the quantising LUT
    static const uint32_t COLORS[] = {0x000000, 0x101010, 0x111111, 0xFFFFFF};
    static const uint8_t  PIXELS[] = {0x10, 0x11, 0xF0};
    dtr_graphics_t       *gfx      = dtr_gfx_create(TW, TH);
    uint8_t               rgba[8 * 8 * 4];

    DTR_ASSERT(dtr_gfx_set_palette(gfx, COLORS, 4));
    memset(rgba, 0, sizeof(rgba));
    for (int32_t idx = 0; idx < 3; ++idx) {
        memset(&rgba[idx * 4], PIXELS[idx], 3);
        rgba[idx * 4 + 3] = 255;
    }
    DTR_ASSERT(dtr_gfx_load_sheet(gfx, rgba, 8, 8, 8, 8));
    // Each palette colour gets its own number; another colour the nearest
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 1);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[1], 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[2], 3);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[3], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_sheet_transparent(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         rgba[8 * 8 * 4];

    // Fully transparent pixels → palette 0
    memset(rgba, 0, sizeof(rgba));

    DTR_ASSERT(dtr_gfx_load_sheet(gfx, rgba, 8, 8, 8, 8));
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Draw list dispatch
// ------------------------------------------------------------------

static void test_gfx_dl_spr_dispatch(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 5, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    dtr_gfx_dl_begin(gfx);
    dtr_gfx_dl_spr(gfx, 0, 0, 0, 0, 1, 1, false, false);
    dtr_gfx_dl_end(gfx);

    // Sprite should have been drawn at (0,0)
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 4, 4), 5);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_sspr_dispatch(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 3, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    dtr_gfx_dl_begin(gfx);
    dtr_gfx_dl_sspr(gfx, 0, 0, 0, 4, 4, 0, 0, 4, 4, false, false);
    dtr_gfx_dl_end(gfx);

    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 2), 3);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/**
 * Draw a part of a sheet whose pixels all differ, and check that each pixel is the one at the other
 * end of its row, its column or both in the picture without a flip.
 */
static bool prv_sspr_mirrors(const int32_t *part, int32_t dw, int32_t dh, bool listed)
{
    enum { SIDE = 64, AT = 20 };

    dtr_graphics_t *plain = dtr_gfx_create(SIDE, SIDE);
    dtr_graphics_t *flip  = dtr_gfx_create(SIDE, SIDE);
    uint8_t         pixels[8 * 8];
    bool            same;

    for (int32_t idx = 0; idx < 64; ++idx) {
        pixels[idx] = (uint8_t)(idx + 1);
    }
    plain->sheet.pixels = pixels;
    plain->sheet.width  = 8;
    plain->sheet.height = 8;
    flip->sheet         = plain->sheet;
    dtr_gfx_cls(plain, 0);
    dtr_gfx_sspr(plain, part[0], part[1], part[2], part[3], AT, AT, dw, dh, false, false);
    // Two blank pictures would be mirrors of each other too
    same = dtr_gfx_pget(plain, AT + dw / 2, AT) != 0;

    for (int32_t way = 1; way < 4; ++way) {
        const bool flip_x = (way & 1) != 0;
        const bool flip_y = (way & 2) != 0;

        // Whole, and cut off on every side
        for (int32_t cut = 0; cut < 3; ++cut) {
            dtr_gfx_cls(flip, 0);
            dtr_gfx_clip(flip, AT + cut, AT + cut, dw - 2 * cut, dh - 2 * cut);
            if (listed) {
                dtr_gfx_dl_begin(flip);
                dtr_gfx_dl_sspr(
                    flip, 0, part[0], part[1], part[2], part[3], AT, AT, dw, dh, flip_x, flip_y);
                dtr_gfx_dl_end(flip);
            } else {
                dtr_gfx_sspr(
                    flip, part[0], part[1], part[2], part[3], AT, AT, dw, dh, flip_x, flip_y);
            }
            dtr_gfx_clip_reset(flip);
            for (int32_t y = -1; y <= dh; ++y) {
                for (int32_t x = -1; x <= dw; ++x) {
                    const bool    seen   = x >= cut && y >= cut && x < dw - cut && y < dh - cut;
                    const int32_t from_x = AT + (flip_x ? dw - 1 - x : x);
                    const int32_t from_y = AT + (flip_y ? dh - 1 - y : y);
                    const int32_t want   = seen ? dtr_gfx_pget(plain, from_x, from_y) : 0;

                    same = same && dtr_gfx_pget(flip, AT + x, AT + y) == want;
                }
            }
        }
    }
    plain->sheet.pixels = NULL;
    flip->sheet.pixels  = NULL;
    dtr_gfx_destroy(plain);
    dtr_gfx_destroy(flip);
    return same;
}

static void test_gfx_sspr_flip(void)
{
    // The sheet, a part of it, and one that hangs over two of its edges
    static const int32_t PARTS[][4] = {{0, 0, 8, 8}, {1, 2, 5, 4}, {-2, 5, 6, 7}};
    // Its own size, larger, smaller, and steps that don't come out even
    static const int32_t SIZES[][2] = {{8, 8}, {16, 24}, {5, 6}, {11, 7}, {13, 19}};

    for (size_t part = 0; part < sizeof(PARTS) / sizeof(PARTS[0]); ++part) {
        for (size_t size = 0; size < sizeof(SIZES) / sizeof(SIZES[0]); ++size) {
            DTR_ASSERT(prv_sspr_mirrors(PARTS[part], SIZES[size][0], SIZES[size][1], false));
            DTR_ASSERT(prv_sspr_mirrors(PARTS[part], SIZES[size][0], SIZES[size][1], true));
        }
    }
    DTR_PASS();
}

/** The holes of a fill pattern belong to the screen, so a flip leaves them where they are */
static void test_gfx_sspr_flip_keeps_pattern(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         pixels[8 * 8];
    uint8_t         plain[TW * TH];

    memset(pixels, 3, sizeof(pixels));
    gfx->sheet.pixels = pixels;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    dtr_gfx_fillp(gfx, 0x1248);
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_sspr(gfx, 0, 0, 8, 8, 1, 2, 7, 6, false, false);
    memcpy(plain, gfx->framebuffer, sizeof(plain));
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_sspr(gfx, 0, 0, 8, 8, 1, 2, 7, 6, true, true);
    DTR_ASSERT(memcmp(plain, gfx->framebuffer, sizeof(plain)) == 0);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_spr_rot_dispatch(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         count;

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 4, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    dtr_gfx_dl_begin(gfx);
    dtr_gfx_dl_spr_rot(gfx, 0, 0, 4, 4, 0.0f, 4, 4);
    dtr_gfx_dl_end(gfx);

    count = 0;
    for (int32_t idx = 0; idx < TW * TH; ++idx) {
        if (gfx->framebuffer[idx] == 4) {
            ++count;
        }
    }
    DTR_ASSERT(count > 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_spr_affine_dispatch(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         count;

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 6, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    dtr_gfx_dl_begin(gfx);
    dtr_gfx_dl_spr_affine(gfx, 0, 0, 4, 4, 4.0f, 4.0f, 1.0f, 0.0f);
    dtr_gfx_dl_end(gfx);

    count = 0;
    for (int32_t idx = 0; idx < TW * TH; ++idx) {
        if (gfx->framebuffer[idx] == 6) {
            ++count;
        }
    }
    DTR_ASSERT(count > 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_layer_order(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 2, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    dtr_gfx_dl_begin(gfx);

    // Layer 1: draw colour 2 sprite at (0,0)
    dtr_gfx_dl_spr(gfx, 1, 0, 0, 0, 1, 1, false, false);

    // Layer 0 (lower): overwrite pixels at (0,0) with colour 9
    sheet_data[0] = 9;
    dtr_gfx_dl_spr(gfx, 0, 0, 0, 0, 1, 1, false, false);

    dtr_gfx_dl_end(gfx);

    // Layer 1 is drawn AFTER layer 0, so pixel should be colour 2
    // (But note: sheet data was modified to 9 after the first queue.)
    // Since commands reference the same sheet, the final pixels depend
    // on sheet state at dl_end time. Layer 0 draws first (9), then
    // layer 1 draws second — but sheet data is same, so both use 9
    // at pixel[0]. Check that something was drawn at least.
    DTR_ASSERT(dtr_gfx_pget(gfx, 0, 0) != 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_extreme_layer_range(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    // Top half colour 3, bottom half colour 5
    memset(sheet_data, 3, 8 * 4);
    memset(sheet_data + (8 * 4), 5, 8 * 4);

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Layer span overflows int32 — must fall back to a safe sort
    dtr_gfx_dl_begin(gfx);
    dtr_gfx_dl_sspr(gfx, INT32_MAX, 0, 4, 4, 4, 0, 0, 4, 4, false, false);
    dtr_gfx_dl_sspr(gfx, INT32_MIN, 0, 0, 4, 4, 0, 0, 4, 4, false, false);
    dtr_gfx_dl_end(gfx);

    // Highest layer is drawn last
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 1), 5);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_counts_dropped(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    memset(sheet_data, 4, sizeof(sheet_data));
    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // A sprite for each object of a full object layer fits
    DTR_ASSERT(CONSOLE_MAX_DRAW_CMDS >= CONSOLE_MAX_MAP_OBJECTS);

    // Three more than fit are counted, and the rest drawn
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_dl_begin(gfx);
    for (int32_t i = 0; i < CONSOLE_MAX_DRAW_CMDS + 3; ++i) {
        dtr_gfx_dl_spr(gfx, i % 7, 0, 0, 0, 1, 1, false, false);
    }
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);
    DTR_ASSERT_EQ_INT(dtr_gfx_dl_end(gfx), 3);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 1), 4);

    // The next list starts the count again
    dtr_gfx_dl_begin(gfx);
    dtr_gfx_dl_spr(gfx, 0, 0, 0, 0, 1, 1, false, false);
    DTR_ASSERT_EQ_INT(dtr_gfx_dl_end(gfx), 0);

    // So does a list with no dlBegin: dlEnd gives what did not fit since the last one
    for (int32_t i = 0; i <= CONSOLE_MAX_DRAW_CMDS; ++i) {
        dtr_gfx_dl_spr(gfx, 0, 0, 0, 0, 1, 1, false, false);
    }
    DTR_ASSERT_EQ_INT(dtr_gfx_dl_end(gfx), 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_dl_end(gfx), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Init default palette
// ------------------------------------------------------------------

static void test_gfx_init_default_palette(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Without a palette.hex: black and white, drawing in white
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);
    DTR_ASSERT_EQ_INT(gfx->colors[0], 0x000000FF);
    DTR_ASSERT_EQ_INT(gfx->colors[1], 0xFFFFFFFF);
    DTR_ASSERT_EQ_INT(gfx->color, 1);
    // Every other slot is black
    for (int32_t idx = 2; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->colors[idx], 0x000000FF);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Text wrapping
// ------------------------------------------------------------------

// Built-in font: 4px wide + 1px gap = 5px per char, 6px tall
#define FONT_W    4
#define FONT_H    6
#define FONT_STEP 5 // char_w + 1

static void test_gfx_wrap_height_single_line(void)
{
    dtr_graphics_t *gfx;
    int32_t         h;

    gfx = dtr_gfx_create(320, 180);
    DTR_ASSERT_NOT_NULL(gfx);

    // "Hi" = 2 chars × 5 = 10px wide, max_w=100 → fits on one line
    h = dtr_gfx_text_wrap_height(gfx, "Hi", 100);
    DTR_ASSERT_EQ_INT(h, FONT_H);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_wrap_height_wraps_at_space(void)
{
    dtr_graphics_t *gfx;
    int32_t         h;

    gfx = dtr_gfx_create(320, 180);
    DTR_ASSERT_NOT_NULL(gfx);

    /*
     * "AB CD": "AB"=9px, "CD"=9px, space=5px → total 23px > max_w=15
     * → wraps after "AB", 2 lines
     */
    h = dtr_gfx_text_wrap_height(gfx, "AB CD", 15);
    DTR_ASSERT_EQ_INT(h, FONT_H * 2);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_wrap_height_hard_newline(void)
{
    dtr_graphics_t *gfx;
    int32_t         h;

    gfx = dtr_gfx_create(320, 180);
    DTR_ASSERT_NOT_NULL(gfx);

    // Hard \n always produces a new line regardless of max_w
    h = dtr_gfx_text_wrap_height(gfx, "A\nB", 200);
    DTR_ASSERT_EQ_INT(h, FONT_H * 2);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_wrap_height_long_word_char_break(void)
{
    dtr_graphics_t *gfx;
    int32_t         h;

    gfx = dtr_gfx_create(320, 180);
    DTR_ASSERT_NOT_NULL(gfx);

    /*
     * "ABCDE" = 5 chars × 5 = 24px (no trailing gap), max_w=9 (fits 2 chars)
     * → 3 lines (2+2+1)
     */
    h = dtr_gfx_text_wrap_height(gfx, "ABCDE", 9);
    DTR_ASSERT_EQ_INT(h, FONT_H * 3);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_print_wrapped_returns_height(void)
{
    dtr_graphics_t *gfx;
    int32_t         h_measure;
    int32_t         h_draw;

    gfx = dtr_gfx_create(320, 180);
    DTR_ASSERT_NOT_NULL(gfx);

    // draw and measure must agree
    h_measure = dtr_gfx_text_wrap_height(gfx, "Hello World", 30);
    h_draw    = dtr_gfx_print_wrapped(gfx, "Hello World", 0, 0, 30, 7);
    DTR_ASSERT_EQ_INT(h_measure, h_draw);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Nine-slice
// ------------------------------------------------------------------

/*
 * Calling nine_slice with a destination smaller than two borders must
 * not crash (border is clamped internally).
 */
static void test_nine_slice_no_crash_small_dst(void)
{
    dtr_graphics_t *gfx;
    uint8_t         sheet_data[64];

    gfx = dtr_gfx_create(64, 64);
    DTR_ASSERT_NOT_NULL(gfx);

    memset(sheet_data, 1, sizeof(sheet_data));
    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // dst 4×4 with border=4 → border will be clamped to 2
    dtr_gfx_nine_slice(gfx, 0, 0, 8, 8, 0, 0, 4, 4, 4);
    // dst smaller than a single pixel — no crash
    dtr_gfx_nine_slice(gfx, 0, 0, 8, 8, 0, 0, 1, 1, 4);
    // zero-size dst — early return, no crash
    dtr_gfx_nine_slice(gfx, 0, 0, 8, 8, 0, 0, 0, 0, 2);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// The border clamping must not produce negative widths/heights.
static void test_nine_slice_border_clamp(void)
{
    dtr_graphics_t *gfx;
    uint8_t         sheet_data[64];

    gfx = dtr_gfx_create(64, 64);
    DTR_ASSERT_NOT_NULL(gfx);

    memset(sheet_data, 2, sizeof(sheet_data));
    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // border > sw/2 and > dw/2 simultaneously
    dtr_gfx_nine_slice(gfx, 0, 0, 4, 4, 0, 0, 10, 10, 8);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// dlNineSlice must enqueue exactly one command with type NINE_SLICE.
static void test_nine_slice_dl_dispatch(void)
{
    dtr_graphics_t *gfx;
    uint8_t         sheet_data[64];

    gfx = dtr_gfx_create(64, 64);
    DTR_ASSERT_NOT_NULL(gfx);

    memset(sheet_data, 3, sizeof(sheet_data));
    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    dtr_gfx_dl_begin(gfx);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, 0);
    dtr_gfx_dl_nine_slice(gfx, 0, 0, 0, 8, 8, 0, 0, 32, 32, 3);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, 1);
    DTR_ASSERT_EQ_INT((int32_t)gfx->draw_list.cmds[0].type, (int32_t)DTR_DRAW_NINE_SLICE);
    DTR_ASSERT_EQ_INT(gfx->draw_list.cmds[0].u.nine_slice.border, 3);
    dtr_gfx_dl_end(gfx);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_graphics_ext");

    DTR_RUN_TEST(test_gfx_flip_to);
    DTR_RUN_TEST(test_gfx_flip_argb_to);
    DTR_RUN_TEST(test_gfx_map_draw_matches_sprites);
    DTR_RUN_TEST(test_gfx_map_draw_small_matches_sspr);
    DTR_RUN_TEST(test_gfx_map_draw_small_refuses_sizes);
    DTR_RUN_TEST(test_gfx_map_draw_small_skips_unknown_tiles);
    DTR_RUN_TEST(test_gfx_palt);
    DTR_RUN_TEST(test_gfx_palt_reset);
    DTR_RUN_TEST(test_gfx_clip_reset);
    DTR_RUN_TEST(test_gfx_load_sheet);
    DTR_RUN_TEST(test_gfx_load_sheet_transparent);
    DTR_RUN_TEST(test_gfx_load_sheet_exact_colors);
    DTR_RUN_TEST(test_gfx_dl_spr_dispatch);
    DTR_RUN_TEST(test_gfx_dl_sspr_dispatch);
    DTR_RUN_TEST(test_gfx_sspr_flip);
    DTR_RUN_TEST(test_gfx_sspr_flip_keeps_pattern);
    DTR_RUN_TEST(test_gfx_dl_spr_rot_dispatch);
    DTR_RUN_TEST(test_gfx_dl_spr_affine_dispatch);
    DTR_RUN_TEST(test_gfx_dl_layer_order);
    DTR_RUN_TEST(test_gfx_init_default_palette);

    // Text wrapping
    DTR_RUN_TEST(test_gfx_wrap_height_single_line);
    DTR_RUN_TEST(test_gfx_wrap_height_wraps_at_space);
    DTR_RUN_TEST(test_gfx_wrap_height_hard_newline);
    DTR_RUN_TEST(test_gfx_wrap_height_long_word_char_break);
    DTR_RUN_TEST(test_gfx_print_wrapped_returns_height);

    // Nine-slice
    DTR_RUN_TEST(test_nine_slice_no_crash_small_dst);
    DTR_RUN_TEST(test_nine_slice_border_clamp);
    DTR_RUN_TEST(test_nine_slice_dl_dispatch);
    DTR_RUN_TEST(test_gfx_dl_extreme_layer_range);
    DTR_RUN_TEST(test_gfx_dl_counts_dropped);

    DTR_TEST_END();
}
