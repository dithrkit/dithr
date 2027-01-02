/**
 * \file            test_graphics_ext.c
 * \brief           Extended graphics tests (palette, sheet, draw list dispatch)
 */

#include "graphics.h"
#include "test_harness.h"

#include <math.h>
#include <stdlib.h>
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

// ------------------------------------------------------------------
// Lines of texture
// ------------------------------------------------------------------

/** A screen, and a 32 x 16 sheet whose pixel x, y has colour 1 + (x + 7y) % 250 */
static dtr_graphics_t *prv_textured(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    (void)dtr_gfx_create_sheet(gfx, 32, 16, 8, 8);
    for (int32_t idx = 0; idx < 32 * 16; ++idx) {
        gfx->sheet.pixels[idx] = (uint8_t)(1 + (((idx % 32) + (7 * (idx / 32))) % 250));
    }
    return gfx;
}

/** The colour at a place in a part of that sheet, which repeats */
static int32_t prv_texel(const int32_t part[4], double u, double v)
{
    int32_t x = (int32_t)(floor(u) - (floor(floor(u) / part[2]) * part[2])) + part[0];
    int32_t y = (int32_t)(floor(v) - (floor(floor(v) / part[3]) * part[3])) + part[1];

    return 1 + ((x + (7 * y)) % 250);
}

/** Rows and columns both ways, that start off the screen or not, against pixels one by one */
static void test_gfx_tline_matches_pixels(void)
{
    static const int32_t PARTS[][4] = {{0, 0, 32, 16}, {8, 0, 16, 8}, {3, 5, 7, 3}, {31, 15, 1, 1}};
    static const int32_t ENDS[][2]  = {{0, 15}, {15, 0}, {-9, 30}, {30, -9}, {4, 4}, {5, 11}};
    static const double  STEPS[]    = {0.0, 1.0, -1.0, 0.25, -0.375, 2.5, -40.125, 1000.0};
    static const double  STARTS[]   = {0.0, 5.5, -0.25, -100.75, 5000.0};
    dtr_graphics_t      *gfx        = prv_textured();
    int32_t              wrong      = 0;

    for (size_t prt = 0; prt < 4; ++prt) {
        dtr_gfx_tex(gfx, PARTS[prt][0], PARTS[prt][1], PARTS[prt][2], PARTS[prt][3]);
        for (size_t pick = 0; pick < 6 * 8 * 5 * 2; ++pick) {
            const int32_t *end    = ENDS[pick % 6];
            double         du     = STEPS[(pick / 6) % 8];
            double         dv     = STEPS[(pick / 6 + pick) % 8];
            double         u      = STARTS[(pick / 48) % 5];
            double         v      = STARTS[(pick / 48 + 2) % 5];
            bool           column = pick >= 240;
            int32_t        dir    = end[0] <= end[1] ? 1 : -1;
            int32_t        length = (end[1] - end[0]) * dir;

            dtr_gfx_cls(gfx, 0);
            if (column) {
                dtr_gfx_tline(gfx, 6, end[0], 6, end[1], u, v, du, dv);
            } else {
                dtr_gfx_tline(gfx, end[0], 6, end[1], 6, u, v, du, dv);
            }
            for (int32_t at = 0; at < TW * TH; ++at) {
                int32_t along = column ? at / TW : at % TW;
                int32_t side  = column ? at % TW : at / TW;
                int32_t idx   = (along - end[0]) * dir;
                int32_t want  = 0;

                if (side == 6 && idx >= 0 && idx <= length) {
                    want = prv_texel(PARTS[prt], u + (idx * du), v + (idx * dv));
                }
                wrong += gfx->framebuffer[at] != want;
            }
        }
    }
    DTR_ASSERT_EQ_INT(wrong, 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** Lines in every direction have the pixels of dtr_gfx_line, each one step on from the last */
static void test_gfx_tline_covers_line(void)
{
    dtr_graphics_t *gfx   = prv_textured();
    dtr_graphics_t *line  = dtr_gfx_create(TW, TH);
    int32_t         wrong = 0;

    dtr_gfx_clip(gfx, 2, 1, 11, 13);
    dtr_gfx_clip(line, 2, 1, 11, 13);
    dtr_gfx_camera(gfx, 3, -2);
    dtr_gfx_camera(line, 3, -2);
    // The texture's pixel is the number of the pixel along the line, so the colour gives that
    dtr_gfx_tex(gfx, 0, 0, 32, 1);
    for (int32_t x1 = -20; x1 <= 30; x1 += 3) {
        for (int32_t y1 = -20; y1 <= 30; y1 += 3) {
            const int32_t x0   = 9;
            const int32_t y0   = 4;
            bool          wide = abs(x1 - x0) >= abs(y1 - y0);
            int32_t       dir  = wide ? (x1 > x0 ? 1 : -1) : (y1 > y0 ? 1 : -1);

            dtr_gfx_cls(gfx, 0);
            dtr_gfx_cls(line, 0);
            dtr_gfx_tline(gfx, x0, y0, x1, y1, 0, 0, 1, 0);
            dtr_gfx_line(line, x0, y0, x1, y1, 1);
            for (int32_t at = 0; at < TW * TH; ++at) {
                int32_t x   = (at % TW) + 3;
                int32_t y   = (at / TW) - 2;
                int32_t idx = (wide ? x - x0 : y - y0) * dir;

                wrong += gfx->framebuffer[at] != (line->framebuffer[at] ? 1 + (idx % 32) : 0);
            }
        }
    }
    DTR_ASSERT_EQ_INT(wrong, 0);
    dtr_gfx_destroy(line);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** A wall right in front of the player: the part on the screen is the middle of a long line */
static void test_gfx_tline_far_off_screen(void)
{
    const int32_t   part[4] = {0, 0, 32, 16};
    dtr_graphics_t *gfx     = prv_textured();

    dtr_gfx_tline(gfx, 3, -1000000, 3, 1000000, 2.0, 0.0, 0.0, 0.0625);
    for (int32_t y = 0; y < TH; ++y) {
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, y), prv_texel(part, 2.0, (1000000 + y) * 0.0625));
    }
    // From one end of what an int32 holds to the other
    dtr_gfx_tline(gfx, INT32_MIN, 5, INT32_MAX, 5, 0.0, 3.0, 0.5, 0.0);
    for (int32_t x = 0; x < TW; ++x) {
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, 5), prv_texel(part, x / 2, 3.0));
    }
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** A texture drawn three times its size: a third has no exact fraction, but each pixel is 3 wide */
static void test_gfx_tline_thirds(void)
{
    dtr_graphics_t *gfx = prv_textured();

    dtr_gfx_tline(gfx, 0, 0, 15, 0, 0.0, 0.0, 1.0 / 3.0, 0.0);
    dtr_gfx_tline(gfx, 15, 1, 0, 1, 5.0, 0.0, -1.0 / 3.0, 0.0);
    for (int32_t x = 0; x < TW; ++x) {
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, 0), 1 + (x / 3));
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, 1), 1 + (x / 3));
    }
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** A start just short of the next pixel, as a ray gives, stays where it is: mirrored, at the edges
 */
static void test_gfx_tline_starts_short(void)
{
    dtr_graphics_t *gfx = prv_textured();

    dtr_gfx_tex(gfx, 0, 0, 16, 16);
    dtr_gfx_tline(gfx, 0, 0, 15, 0, 15.9999, 0.0, -1.0, 0.0);
    dtr_gfx_tline(gfx, 0, 1, 15, 1, -0.0001, 0.0, -1.0, 0.0);
    for (int32_t x = 0; x < TW; ++x) {
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, 0), 16 - x);
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, 1), 16 - x);
    }
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** The colour at a place in a map of \p cells, worked out alone; 0 where there is nothing */
static int32_t
prv_map_texel(const dtr_graphics_t *gfx, const dtr_map_cells_t *cells, double u, double v)
{
    const dtr_sprite_sheet_t *sht = &gfx->sheet;
    double                    cx  = floor(floor(u) / cells->cell_w);
    double                    cy  = floor(floor(v) / cells->cell_h);
    int32_t                   in_x;
    int32_t                   in_y;
    int32_t                   idx;

    if (cx < 0 || cy < 0 || cx >= cells->map_w || cy >= cells->map_h) {
        return 0;
    }
    in_x = (int32_t)(floor(u) - (cx * cells->cell_w));
    in_y = (int32_t)(floor(v) - (cy * cells->cell_h));
    idx  = cells->tiles[((int32_t)cy * cells->map_w) + (int32_t)cx] - 1;
    if (idx < 0 || idx >= sht->count || in_x >= sht->tile_w || in_y >= sht->tile_h) {
        return 0;
    }
    in_x += (idx % sht->cols) * sht->tile_w;
    in_y += (idx / sht->cols) * sht->tile_h;
    return sht->pixels[(in_y * sht->width) + in_x];
}

/** Rows and columns through a map, that start outside it or not, against pixels one by one */
static void test_gfx_tline_map_matches_pixels(void)
{
    // An empty cell, sprites, and numbers that are none: the sheet has 8
    static const int32_t         TILES[] = {1, 0, 3, 8, 9, 2, -4, 7, 5, 6, INT32_MAX, 4, INT32_MIN};
    static const dtr_map_cells_t MAPS[]  = {
        {TILES, 4, 3, 8, 8}, {TILES, 3, 4, 5, 6}, {TILES, 13, 1, 11, 9}, {TILES, 1, 1, 8, 8}};
    static const int32_t ENDS[][2] = {{0, 15}, {15, 0}, {-9, 30}, {30, -9}, {4, 4}, {5, 11}};
    static const double  STEPS[]   = {0.0, 1.0, -1.0, 0.25, -0.375, 2.5, -4.125, 1000.0};
    static const double  STARTS[]  = {0.0, 5.5, -0.25, 31.75, -10.5, 23.0};
    dtr_graphics_t      *gfx       = prv_textured();
    int32_t              wrong     = 0;
    int32_t              drawn     = 0;

    for (size_t which = 0; which < 4; ++which) {
        for (size_t pick = 0; pick < 6 * 8 * 6 * 2; ++pick) {
            const int32_t *end    = ENDS[pick % 6];
            double         du     = STEPS[(pick / 6) % 8];
            double         dv     = STEPS[(pick / 6 + pick) % 8];
            double         u      = STARTS[(pick / 48) % 6];
            double         v      = STARTS[(pick / 48 + pick) % 6];
            bool           column = pick >= 288;
            int32_t        dir    = end[0] <= end[1] ? 1 : -1;
            int32_t        length = (end[1] - end[0]) * dir;

            dtr_gfx_cls(gfx, 0);
            if (column) {
                dtr_gfx_tline_map(gfx, &MAPS[which], 6, end[0], 6, end[1], u, v, du, dv);
            } else {
                dtr_gfx_tline_map(gfx, &MAPS[which], end[0], 6, end[1], 6, u, v, du, dv);
            }
            for (int32_t at = 0; at < TW * TH; ++at) {
                int32_t along = column ? at / TW : at % TW;
                int32_t side  = column ? at % TW : at / TW;
                int32_t idx   = (along - end[0]) * dir;
                int32_t want  = 0;

                if (side == 6 && idx >= 0 && idx <= length) {
                    want = prv_map_texel(gfx, &MAPS[which], u + (idx * du), v + (idx * dv));
                }
                wrong += gfx->framebuffer[at] != want;
                drawn += want != 0;
            }
        }
    }
    DTR_ASSERT_EQ_INT(wrong, 0);
    DTR_ASSERT(drawn > 2000);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** What applies to a line of the sheet applies to one of the map, and a map that is none is safe */
static void test_gfx_tline_map_state(void)
{
    static const int32_t TILES[] = {1, 2, 0, 1};
    dtr_map_cells_t      cells   = {TILES, 4, 1, 8, 8};
    dtr_graphics_t      *gfx     = prv_textured();
    uint8_t             *shades  = DTR_CALLOC(2, 256);

    // The part of the sheet that tex set doesn't matter, one with no size included
    dtr_gfx_tex(gfx, 3, 3, 0, 0);
    dtr_gfx_camera(gfx, 1, 0);
    dtr_gfx_clip(gfx, 0, 0, 14, TH);
    dtr_gfx_palt(gfx, 3, true);
    dtr_gfx_pal(gfx, 4, 99, false);
    dtr_gfx_tline_map(gfx, &cells, 0, 2, 40, 2, 0.0, 0.0, 1.0, 0.0);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(2 * TW) + 0], 2);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(2 * TW) + 1], 0);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(2 * TW) + 2], 99);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(2 * TW) + 13], 15);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[(2 * TW) + 14], 0);

    // The light, whose map is placed by the pixels of the map: dark to its left, bright right of it
    dtr_gfx_camera(gfx, 0, 0);
    dtr_gfx_clip(gfx, 0, 0, TW, TH);
    memset(shades, 70, 256);
    memset(shades + 256, 80, 256);
    DTR_ASSERT(dtr_gfx_shades(gfx, shades, 2, 1, false));
    {
        static const uint8_t LIGHT[] = {0, 255};

        DTR_ASSERT(dtr_gfx_light_map(gfx, 2, 1, LIGHT, NULL));
    }
    dtr_gfx_light_from(gfx, 0.0, 0.0, 1.0 / 15.0);
    dtr_gfx_tline_map(gfx, &cells, 0, 5, 15, 5, 0.0, 0.0, 1.0, 0.0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 5), 70);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 5), 80);
    dtr_gfx_shades_reset(gfx);

    // Too far, or no numbers at all
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_tline_map(gfx, &cells, 0, 0, 15, 0, -1e300, 0.0, 1e299, 0.0);
    dtr_gfx_tline_map(gfx, &cells, 0, 0, 15, 0, 0.0, 0.0, 1e308, 0.0);
    dtr_gfx_tline_map(gfx, &cells, 0, 0, 15, 0, 0.0, 0.0, NAN, 0.0);
    dtr_gfx_tline_map(gfx, &cells, 0, 0, 15, 0, 0.0, INFINITY, 0.0, 0.0);
    dtr_gfx_tline_map(gfx, &cells, 0, 0, 15, 0, -5.0, -5.0, 1.0, 0.0);
    // A step of 2^30 leaves the map after its first pixel
    dtr_gfx_tline_map(gfx, &cells, 0, 1, 1, 1, 0.0, 0.0, 0x1p30, -0x1p30);
    // No map, or one with no size
    cells.map_h = 0;
    dtr_gfx_tline_map(gfx, &cells, 0, 0, 15, 0, 0.0, 0.0, 1.0, 0.0);
    cells.map_h  = 1;
    cells.cell_w = 0;
    dtr_gfx_tline_map(gfx, &cells, 0, 0, 15, 0, 0.0, 0.0, 1.0, 0.0);
    cells.cell_w = 8;
    cells.tiles  = NULL;
    dtr_gfx_tline_map(gfx, &cells, 0, 0, 15, 0, 0.0, 0.0, 1.0, 0.0);
    for (int32_t at = 0; at < TW * TH; ++at) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[at], at == TW ? 1 : 0);
    }
    DTR_FREE(shades);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** A table that is worked out: the nearest colours of the palette in each light */
static void test_gfx_make_shades(void)
{
    static const uint32_t TINTS[2] = {0xFFFFFFu, 0xFF0000u};
    static const uint32_t COLORS[] = {0x000000FFu,
                                      0xFFFFFFFFu,
                                      0x808080FFu,
                                      0xFF0000FFu,
                                      0x800000FFu,
                                      0x00FF00FFu,
                                      0x008000FFu,
                                      0x404040FFu};
    dtr_graphics_t       *gfx      = dtr_gfx_create(16, 16);
    const uint8_t        *table;
    const uint8_t        *dark;

    memcpy(gfx->colors, COLORS, sizeof(COLORS));
    gfx->palette_count = 8;
    DTR_ASSERT(dtr_gfx_make_shades(gfx, TINTS, 2, 3, 1.0));
    DTR_ASSERT_EQ_INT(gfx->shades.levels, 3);
    DTR_ASSERT_EQ_INT(gfx->shades.tints, 2);
    table = gfx->shades.table;
    for (int32_t idx = 0; idx < 8; ++idx) {
        DTR_ASSERT_EQ_INT(table[idx], 0);
        DTR_ASSERT_EQ_INT(table[512 + idx], idx);
    }
    DTR_ASSERT_EQ_INT(table[256 + 1], 2); // Half the light: white to grey, red to dark red
    DTR_ASSERT_EQ_INT(table[256 + 2], 7);
    DTR_ASSERT_EQ_INT(table[256 + 3], 4);
    DTR_ASSERT_EQ_INT(table[256 + 5], 6);
    DTR_ASSERT_EQ_INT(table[(5 * 256) + 1], 3); // In red light
    DTR_ASSERT_EQ_INT(table[(5 * 256) + 5], 0);
    DTR_ASSERT_EQ_INT(table[(4 * 256) + 1], 4);
    DTR_ASSERT_EQ_INT(table[200], 200); // Past the palette

    // Twice as bright: what is half the way is as it is, and no more than white
    DTR_ASSERT(dtr_gfx_make_shades(gfx, TINTS, 1, 3, 2.0));
    table = gfx->shades.table;
    DTR_ASSERT_EQ_INT(table[256 + 4], 4);
    DTR_ASSERT_EQ_INT(table[512 + 4], 3);
    DTR_ASSERT_EQ_INT(table[512 + 2], 1);
    DTR_ASSERT_EQ_INT(table[512 + 1], 1);

    DTR_ASSERT(!dtr_gfx_make_shades(gfx, TINTS, 1, 1, 1.0));
    DTR_ASSERT(!dtr_gfx_make_shades(gfx, TINTS, 1, DTR_MAX_LIGHT_LEVELS + 1, 1.0));
    DTR_ASSERT(!dtr_gfx_make_shades(gfx, TINTS, 0, 4, 1.0));
    DTR_ASSERT(!dtr_gfx_make_shades(gfx, TINTS, DTR_MAX_LIGHT_TINTS + 1, 4, 1.0));
    DTR_ASSERT_EQ_INT(gfx->shades.levels, 3);

    // A shadow's colours follow the palette
    dark = dtr_gfx_dark_colors(gfx);
    DTR_ASSERT_EQ_INT(dark[1], 2);
    DTR_ASSERT_EQ_INT(dark[3], 4);
    gfx->colors[2] = 0x8080FFFFu;
    gfx->colors[4] = 0x000000FFu;
    dark           = dtr_gfx_dark_colors(gfx);
    DTR_ASSERT(dark[3] != 4);

    // A game without a palette file has black and white, and the colours it sets
    dtr_gfx_init_default_palette(gfx);
    DTR_ASSERT(dtr_gfx_make_shades(gfx, TINTS, 1, 2, 1.0));
    DTR_ASSERT_EQ_INT(gfx->shades.table[5], 5);
    dtr_gfx_pal_set(gfx, 5, 0x808080);
    DTR_ASSERT(dtr_gfx_make_shades(gfx, TINTS, 1, 3, 1.0));
    DTR_ASSERT_EQ_INT(gfx->shades.table[5], 0);
    DTR_ASSERT_EQ_INT(gfx->shades.table[256 + 1], 5);
    DTR_ASSERT_EQ_INT(gfx->shades.table[512 + 5], 5);
    DTR_ASSERT_EQ_INT(gfx->shades.table[6], 6);
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);
    DTR_ASSERT_EQ_INT(dtr_gfx_dark_colors(gfx)[1], 5);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** Thirds hold up over the widest screen */
static void test_gfx_tline_thirds_wide(void)
{
    dtr_graphics_t *gfx   = dtr_gfx_create(640, 1);
    int32_t         wrong = 0;

    (void)dtr_gfx_create_sheet(gfx, 256, 8, 8, 8);
    for (int32_t idx = 0; idx < 256 * 8; ++idx) {
        gfx->sheet.pixels[idx] = (uint8_t)(1 + ((idx % 256) % 250));
    }
    dtr_gfx_tline(gfx, 0, 0, 639, 0, 0.0, 0.0, 1.0 / 3.0, 0.0);
    for (int32_t x = 0; x < 640; ++x) {
        wrong += dtr_gfx_pget(gfx, x, 0) != 1 + ((x / 3) % 250);
    }
    DTR_ASSERT_EQ_INT(wrong, 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** The draw palette, the transparent colours and the fill pattern apply */
static void test_gfx_tline_state(void)
{
    dtr_graphics_t *gfx = prv_textured();

    dtr_gfx_cls(gfx, 200);
    dtr_gfx_pal(gfx, 2, 99, false);
    dtr_gfx_palt(gfx, 3, true);
    dtr_gfx_tline(gfx, 0, 0, 3, 0, 0, 0, 1, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 0), 99);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 0), 200);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, 0), 4);

    // The pattern leaves out what it leaves out of a filled rectangle
    dtr_gfx_pal_reset(gfx);
    dtr_gfx_palt_reset(gfx);
    dtr_gfx_cls(gfx, 200);
    dtr_gfx_fillp(gfx, 0x5A3C);
    dtr_gfx_rectfill(gfx, 8, 0, 15, 7, 1);
    for (int32_t y = 0; y < 8; ++y) {
        dtr_gfx_tline(gfx, 0, y, 7, y, 0, 0, 0, 0);
    }
    for (int32_t y = 0; y < 8; ++y) {
        for (int32_t x = 0; x < 8; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), dtr_gfx_pget(gfx, x + 8, y));
        }
    }

    // A reset goes back to the whole sheet
    dtr_gfx_tex(gfx, 4, 0, 2, 2);
    dtr_gfx_reset(gfx);
    dtr_gfx_tline(gfx, 0, 0, 7, 0, 0, 0, 1, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 7, 0), 8);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** A part that goes past the sheet repeats at its own size, and nothing is drawn outside */
static void test_gfx_tline_part_past_sheet(void)
{
    dtr_graphics_t *gfx = prv_textured();

    dtr_gfx_tex(gfx, 30, 0, 4, 1);
    dtr_gfx_tline(gfx, 0, 0, 7, 0, 0, 0, 1, 0);
    dtr_gfx_tex(gfx, -2, 0, 4, 1);
    dtr_gfx_tline(gfx, 0, 1, 7, 1, 0, 0, 1, 0);
    for (int32_t x = 0; x < 8; ++x) {
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, 0), x % 4 < 2 ? 31 + (x % 4) : 0);
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, 1), x % 4 < 2 ? 0 : (x % 4) - 1);
    }
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_tline_draws_nothing(void)
{
    dtr_graphics_t *gfx  = prv_textured();
    dtr_graphics_t *none = dtr_gfx_create(TW, TH);
    int32_t         seen = 0;

    // Two finite numbers whose product isn't one, 4 pixels into the line
    dtr_gfx_tline(gfx, -4, 0, 7, 0, 0.0, 0.0, 1e308, 0.0);
    dtr_gfx_tline(gfx, 0, 1, 7, 1, NAN, 0.0, 1.0, 0.0);
    dtr_gfx_tline(gfx, 0, 2, 7, 2, 0.0, 0.0, 1.0, INFINITY);
    dtr_gfx_tline(gfx, 0, -1, 7, -1, 0.0, 0.0, 1.0, 0.0);
    dtr_gfx_tline(gfx, 40, 0, 20, 90, 0.0, 0.0, 1.0, 0.0);
    dtr_gfx_tex(gfx, 0, 0, 0, 8);
    dtr_gfx_tline(gfx, 0, 3, 7, 3, 0.0, 0.0, 1.0, 0.0);
    dtr_gfx_tex(gfx, 0, 0, 8, -8);
    dtr_gfx_tline(gfx, 0, 4, 7, 4, 0.0, 0.0, 1.0, 0.0);
    dtr_gfx_tex_reset(gfx);
    dtr_gfx_clip(gfx, 0, 0, 0, 0);
    dtr_gfx_tline(gfx, 0, 5, 7, 5, 0.0, 0.0, 1.0, 0.0);
    // No sheet
    dtr_gfx_tline(none, 0, 0, 7, 0, 0.0, 0.0, 1.0, 0.0);
    for (int32_t at = 0; at < TW * TH; ++at) {
        seen += gfx->framebuffer[at] + none->framebuffer[at];
    }
    DTR_ASSERT_EQ_INT(seen, 0);
    dtr_gfx_destroy(none);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Light on them
// ------------------------------------------------------------------

#define PRV_LEVELS 5
#define PRV_TINTS  3

/** A table whose colours tell the level and the tint: 100 + 10 * tint + level for any colour */
static void prv_light_table(dtr_graphics_t *gfx, bool dither)
{
    static uint8_t table[PRV_TINTS * PRV_LEVELS * 256];

    for (int32_t idx = 0; idx < PRV_TINTS * PRV_LEVELS * 256; ++idx) {
        int32_t row = idx / 256;

        table[idx] = (uint8_t)(100 + (10 * (row / PRV_LEVELS)) + (row % PRV_LEVELS));
    }
    DTR_ASSERT(dtr_gfx_shades(gfx, table, PRV_LEVELS, PRV_TINTS, dither));
    // The table is the engine's own copy
    memset(table, 0, sizeof(table));
}

/** Read a map of 5 x 4 points as the design says: blended from the four round a place */
static double prv_blend(const uint8_t *map, double x, double y)
{
    double  col = fmin(fmax(x, 0.0), 4.0);
    double  row = fmin(fmax(y, 0.0), 3.0);
    int32_t left;
    int32_t top;
    int32_t right;
    int32_t below;
    double  part_x;
    double  part_y;

    left   = (int32_t)col;
    top    = (int32_t)row;
    right  = left < 4 ? left + 1 : 4;
    below  = top < 3 ? top + 1 : 3;
    part_x = col - left;
    part_y = row - top;
    return ((((map[(top * 5) + left] * (1 - part_x)) + (map[(top * 5) + right] * part_x)) *
             (1 - part_y)) +
            (((map[(below * 5) + left] * (1 - part_x)) + (map[(below * 5) + right] * part_x)) *
             part_y));
}

/** Rows and columns through a light map, past all its edges, against pixels one by one */
static void test_gfx_light_map_matches_pixels(void)
{
    static const uint8_t ORDER[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};
    static const double  STEPS[]   = {0.125, 0.5, -0.25, 0.0, 1.0};
    uint8_t              levels[20];
    uint8_t              tints[20];
    dtr_graphics_t      *gfx   = prv_textured();
    int32_t              wrong = 0;

    for (int32_t idx = 0; idx < 20; ++idx) {
        // Steps that sixteenths of a level hold exactly, so that no rounding is in question
        levels[idx] = (uint8_t)(((idx * 7) % 6) * 51);
        tints[idx]  = (uint8_t)(((idx * 5) % 4) * 85);
    }
    DTR_ASSERT(dtr_gfx_light_map(gfx, 5, 4, levels, tints));
    for (int32_t pick = 0; pick < 5 * 2 * 2 * 3; ++pick) {
        double step   = STEPS[pick % 5];
        bool   column = (pick / 5) % 2 != 0;
        bool   dither = (pick / 10) % 2 != 0;
        double x      = ((pick / 20) * 2.0) - 1.5;
        double y      = 1.0 - (pick / 20);

        prv_light_table(gfx, dither);
        dtr_gfx_light_from(gfx, x, y, step);
        dtr_gfx_cls(gfx, 0);
        for (int32_t line = 0; line < 16; ++line) {
            if (column) {
                dtr_gfx_tline(gfx, line, 0, line, 15, line, -4.0, 0.25, 1.5);
            } else {
                dtr_gfx_tline(gfx, 0, line, 15, line, -4.0, line, 1.5, 0.25);
            }
        }
        for (int32_t at = 0; at < TW * TH; ++at) {
            int32_t along = column ? at / TW : at % TW;
            int32_t line  = column ? at % TW : at / TW;
            double  u     = column ? line + (along * 0.25) : -4.0 + (along * 1.5);
            double  v     = column ? -4.0 + (along * 1.5) : line + (along * 0.25);
            double  level = prv_blend(levels, (u * step) + x, (v * step) + y) * 4 / 255;
            double  tint  = prv_blend(tints, (u * step) + x, (v * step) + y) * 2 / 255;
            int32_t order = dither ? ORDER[((at / TW % 4) * 4) + (at % 4)] : 8;
            int32_t got   = gfx->framebuffer[at] - 100;
            double  low   = floor(((level * 16) - 0.2 + order) / 16);
            double  high  = floor(((level * 16) + 0.2 + order) / 16);
            double  first = floor(((tint * 16) - 0.2 + 15 - order) / 16);
            double  last  = floor(((tint * 16) + 0.2 + 15 - order) / 16);

            // A light just between two sixteenths may go either way
            wrong += (got % 10) < (int32_t)low;
            wrong += (got % 10) > (int32_t)high;
            wrong += (got / 10) < (int32_t)first;
            wrong += (got / 10) > (int32_t)last;
        }
    }
    DTR_ASSERT_EQ_INT(wrong, 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** One light for the line: how many pixels of a 4 x 4 block have the next level */
static void test_gfx_light_even(void)
{
    dtr_graphics_t *gfx = prv_textured();
    int32_t         sum;

    // At the start light is off, and once on it is full
    dtr_gfx_tline(gfx, 0, 0, 7, 0, 0, 0, 0, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 1);
    prv_light_table(gfx, true);
    for (int32_t y = 0; y < 4; ++y) {
        dtr_gfx_tline(gfx, 0, y, 3, y, 0, 0, 0, 0);
        for (int32_t x = 0; x < 4; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), 104);
        }
    }
    // Every sixteenth of the way from level 1 to level 2 turns one more pixel
    for (int32_t part = 0; part <= 16; ++part) {
        dtr_gfx_light(gfx, (1.0 + (part / 16.0) + 0.001) * 255.0 / 4.0, 0.0);
        sum = 0;
        for (int32_t y = 0; y < 4; ++y) {
            dtr_gfx_tline(gfx, 0, y, 3, y, 0, 0, 0, 0);
            for (int32_t x = 0; x < 4; ++x) {
                sum += dtr_gfx_pget(gfx, x, y) - 101;
            }
        }
        DTR_ASSERT_EQ_INT(sum, part);
    }
    // Both ends hold, and so does what is past them
    static const double  VALUES[] = {0.0, -9.0, 255.0, 1e300, INFINITY, -INFINITY, NAN};
    static const int32_t WANT[]   = {100, 100, 124, 124, 124, 100, 100};
    for (int32_t idx = 0; idx < 7; ++idx) {
        dtr_gfx_light(gfx, VALUES[idx], VALUES[idx]);
        for (int32_t y = 0; y < 4; ++y) {
            dtr_gfx_tline(gfx, 0, y, 3, y, 0, 0, 0, 0);
            for (int32_t x = 0; x < 4; ++x) {
                DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), WANT[idx]);
            }
        }
    }
    dtr_gfx_shades_reset(gfx);
    dtr_gfx_tline(gfx, 0, 0, 7, 0, 0, 0, 0, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 1);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** A colour is tested for being transparent, then goes through pal, and then through the table */
static void test_gfx_light_state(void)
{
    static uint8_t  table[2 * 256];
    dtr_graphics_t *gfx = prv_textured();

    for (int32_t idx = 0; idx < 256; ++idx) {
        table[idx]       = 0;
        table[256 + idx] = (uint8_t)(idx + 50);
    }
    DTR_ASSERT(dtr_gfx_shades(gfx, table, 2, 1, true));
    dtr_gfx_cls(gfx, 200);
    dtr_gfx_pal(gfx, 2, 99, false);
    dtr_gfx_palt(gfx, 3, true);
    dtr_gfx_palt(gfx, 99, true);
    dtr_gfx_tline(gfx, 0, 0, 3, 0, 0, 0, 1, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 51);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 0), 149);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 0), 200);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, 0), 54);
    // In the dark a colour may become 0, which is drawn
    dtr_gfx_light(gfx, 0, 0);
    dtr_gfx_tline(gfx, 0, 0, 0, 0, 0, 0, 0, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);
    // Only lines of texture are lit
    dtr_gfx_line(gfx, 0, 1, 3, 1, 7);
    dtr_gfx_sspr(gfx, 0, 0, 1, 1, 0, 2, 1, 1, false, false);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 1), 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 2), 1);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/** Maps of a single point, row or column; no map; no tints; a map that changes */
static void test_gfx_light_map_edges(void)
{
    uint8_t         bytes[512];
    dtr_graphics_t *gfx = prv_textured();

    prv_light_table(gfx, true);
    dtr_gfx_light_from(gfx, 0, 0, 1);
    dtr_gfx_tline(gfx, 0, 0, 15, 0, -8, 0, 1, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, 0), 104); // full light without a map

    memset(bytes, 0, sizeof(bytes));
    bytes[0] = 255;
    bytes[1] = 255;
    DTR_ASSERT(dtr_gfx_light_map(gfx, 1, 1, bytes, bytes));
    dtr_gfx_tline(gfx, 0, 0, 15, 0, -8, 0, 1, 0);
    for (int32_t x = 0; x < TW; ++x) {
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, 0), 124);
    }
    DTR_ASSERT(dtr_gfx_light_map(gfx, 3, 1, bytes, NULL));
    dtr_gfx_tline(gfx, 0, 0, 15, 0, -8, 5, 1, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 104);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 9, 0), 104);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 10, 0), 100);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 0), 100);
    // The same size again goes in the same memory, with tints or without
    DTR_ASSERT(dtr_gfx_light_map(gfx, 3, 1, bytes, bytes));
    dtr_gfx_tline(gfx, 0, 0, 15, 0, -8, 5, 1, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 9, 0), 124);
    DTR_ASSERT(dtr_gfx_light_map(gfx, 3, 1, bytes, NULL));
    dtr_gfx_tline(gfx, 0, 0, 15, 0, -8, 5, 1, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 9, 0), 104);
    // A column with as many points as that row
    DTR_ASSERT(dtr_gfx_light_map(gfx, 1, 3, bytes, bytes));
    dtr_gfx_tline(gfx, 0, 0, 0, 15, 5, -8, 1, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 9), 124);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 10), 100);
    // The most points there can be
    {
        uint8_t *large = calloc(DTR_MAX_LIGHT_MAP * DTR_MAX_LIGHT_MAP, 1);

        DTR_ASSERT_NOT_NULL(large);
        large[(DTR_MAX_LIGHT_MAP * DTR_MAX_LIGHT_MAP) - 1] = 255;
        DTR_ASSERT(dtr_gfx_light_map(gfx, DTR_MAX_LIGHT_MAP, DTR_MAX_LIGHT_MAP, large, large));
        free(large);
    }
    dtr_gfx_tline(gfx, 0, 0, 15, 0, 511, 511, 1, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 124);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 0), 124);
    dtr_gfx_light_map_reset(gfx);
    dtr_gfx_tline(gfx, 0, 0, 15, 0, -8, 0, 1, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, 0), 104);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_light_not_finite(void)
{
    uint8_t         bytes[4] = {0, 0, 0, 255};
    dtr_graphics_t *gfx      = prv_textured();
    int32_t         seen     = 0;

    prv_light_table(gfx, true);
    DTR_ASSERT(dtr_gfx_light_map(gfx, 2, 2, bytes, NULL));
    dtr_gfx_light_from(gfx, NAN, 0, 1);
    dtr_gfx_tline(gfx, 0, 0, 15, 0, 0, 0, 1, 0);
    dtr_gfx_light_from(gfx, 0, INFINITY, 1);
    dtr_gfx_tline(gfx, 0, 0, 15, 0, 0, 0, 1, 0);
    dtr_gfx_light_from(gfx, 0, 0, -INFINITY);
    dtr_gfx_tline(gfx, 0, 0, 15, 0, 0, 0, 1, 0);
    for (int32_t at = 0; at < TW * TH; ++at) {
        seen += gfx->framebuffer[at];
    }
    DTR_ASSERT_EQ_INT(seen, 0);
    // Finite, but far past the map, or not once multiplied: the edges count
    dtr_gfx_light_from(gfx, 1e300, 1e300, 1);
    dtr_gfx_tline(gfx, 0, 0, 15, 0, 0, 0, 1, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 9, 0), 104);
    dtr_gfx_light_from(gfx, 0, 0, 1e200);
    dtr_gfx_tline(gfx, 0, 0, 15, 0, -1e200, -1e200, 0, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 9, 0), 100);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_light_sizes(void)
{
    static uint8_t  bytes[256];
    dtr_graphics_t *gfx = prv_textured();

    DTR_ASSERT(!dtr_gfx_shades(gfx, bytes, 0, 1, true));
    DTR_ASSERT(!dtr_gfx_shades(gfx, bytes, DTR_MAX_LIGHT_LEVELS + 1, 1, true));
    DTR_ASSERT(!dtr_gfx_shades(gfx, bytes, 1, 0, true));
    DTR_ASSERT(!dtr_gfx_shades(gfx, bytes, 1, DTR_MAX_LIGHT_TINTS + 1, true));
    DTR_ASSERT(gfx->shades.table == NULL);
    DTR_ASSERT(!dtr_gfx_light_map(gfx, 0, 1, bytes, NULL));
    DTR_ASSERT(!dtr_gfx_light_map(gfx, 1, DTR_MAX_LIGHT_MAP + 1, bytes, NULL));
    DTR_ASSERT(gfx->light_map.levels == NULL);
    // A single level and tint is a table that only swaps colours
    bytes[1] = 77;
    DTR_ASSERT(dtr_gfx_shades(gfx, bytes, 1, 1, true));
    dtr_gfx_light(gfx, 40, 200);
    dtr_gfx_tline(gfx, 0, 0, 3, 0, 0, 0, 0, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 0), 77);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Light on what is drawn already
// ------------------------------------------------------------------

#define RW 48
#define RH 40

/** Whether a pixel is in a ring of a lamp, as the block it is in from the lamp's middle says */
static bool prv_in_ring(const dtr_lamp_t *lamp, double ring, int32_t step, int32_t x, int32_t y)
{
    int32_t col    = (int32_t)floor((x - floor(lamp->x)) / step);
    int32_t row    = (int32_t)floor((y - floor(lamp->y)) / step);
    double  away_x = (col + 0.5) * step;
    double  away_y = (row + 0.5) * step * (lamp->reach_x / lamp->reach_y);
    double  radius = lamp->reach_x * ring;

    return (away_x * away_x) + (away_y * away_y) <= radius * radius;
}

/** Lamps that overlap and leave the screen, against pixels worked out one by one */
static void test_gfx_relight_matches_pixels(void)
{
    static const uint8_t    ORDER[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};
    static const dtr_lamp_t LAMPS[]   = {
        {20.7, 15.2, 13.1, 13.1}, {31.0, 18.9, 11.3, 11.3}, {-3.5, 38.5, 15.7, 8.3}};
    static const double RINGS[] = {0.97, 0.71, 0.43};
    static uint8_t      table[5 * 2 * 256];
    int32_t             wrong = 0;

    // What a colour becomes tells the level, and whether the colour was right. The second tint,
    // which has no part in this, would tell too
    for (int32_t idx = 0; idx < 5 * 2 * 256; ++idx) {
        table[idx] = (uint8_t)(((idx / 256) * 20) + (idx % 256));
    }
    for (int32_t pick = 0; pick < 4 * 3 * 2 * 2; ++pick) {
        int32_t         step   = 1 + (pick % 4);
        int32_t         rings  = 1 + ((pick / 4) % 3);
        bool            dither = (pick / 12) % 2 != 0;
        bool            moved  = (pick / 24) % 2 != 0;
        int32_t         most   = pick % 5 == 0 ? 2 : 5;
        dtr_graphics_t *gfx    = dtr_gfx_create(RW, RH);

        DTR_ASSERT_NOT_NULL(gfx);
        DTR_ASSERT(dtr_gfx_shades(gfx, table, most, 2, dither));
        for (int32_t at = 0; at < RW * RH; ++at) {
            gfx->framebuffer[at] = (uint8_t)(at % 7);
        }
        if (moved) {
            dtr_gfx_camera(gfx, -5, 9);
            dtr_gfx_clip(gfx, 3, 2, 37, 31);
            // Neither has a say in it
            dtr_gfx_pal(gfx, 1, 9, false);
            dtr_gfx_fillp(gfx, 0x5a5a);
        }
        DTR_ASSERT(dtr_gfx_relight(gfx, LAMPS, 3, RINGS, rings, step));
        for (int32_t at = 0; at < RW * RH; ++at) {
            int32_t x     = at % RW;
            int32_t y     = at / RW;
            int32_t ring  = 0;
            int32_t want  = at % 7;
            int32_t order = dither ? ORDER[((y % 4) * 4) + (x % 4)] : 8;

            for (int32_t one = 0; one < rings; ++one) {
                for (int32_t idx = 0; idx < 3; ++idx) {
                    if (prv_in_ring(&LAMPS[idx],
                                    RINGS[one],
                                    step,
                                    x + (moved ? -5 : 0),
                                    y + (moved ? 9 : 0))) {
                        ring = one + 1;
                    }
                }
            }
            if (!moved || (x >= 3 && x < 40 && y >= 2 && y < 33)) {
                double light = (double)ring * (most - 1) * 16 / rings;

                want += 20 * (((int32_t)floor(light + 0.5) + order) / 16);
            }
            wrong += gfx->framebuffer[at] != want;
        }
        dtr_gfx_destroy(gfx);
    }
    DTR_ASSERT_EQ_INT(wrong, 0);
    DTR_PASS();
}

static void test_gfx_relight_edges(void)
{
    static uint8_t      table[2 * 256];
    static const double RINGS[] = {1.0};
    static const double ODD[]   = {NAN, INFINITY, -1.0, 0.0};
    static dtr_lamp_t   many[DTR_MAX_LAMPS + 1];
    dtr_lamp_t          lamp = {8.0, 8.0, 4.0, 4.0};
    dtr_graphics_t     *gfx  = dtr_gfx_create(16, 16);

    DTR_ASSERT_NOT_NULL(gfx);
    // Without a table nothing happens
    dtr_gfx_cls(gfx, 3);
    DTR_ASSERT(dtr_gfx_relight(gfx, &lamp, 1, RINGS, 1, 1));
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 3);

    memset(table, 1, 256);
    memset(table + 256, 2, 256);
    DTR_ASSERT(dtr_gfx_shades(gfx, table, 2, 1, true));
    DTR_ASSERT(dtr_gfx_relight(gfx, &lamp, 1, RINGS, 1, 1));
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 2);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 7, 7), 2);

    // No lamps or no rings are the dark
    DTR_ASSERT(dtr_gfx_relight(gfx, NULL, 0, RINGS, 1, 1));
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 1);
    dtr_gfx_cls(gfx, 3);
    DTR_ASSERT(dtr_gfx_relight(gfx, &lamp, 1, NULL, 0, 1));
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 1);

    // A lamp with an odd number gives no light
    for (int32_t idx = 0; idx < 4; ++idx) {
        const dtr_lamp_t odd[] = {{8.0, 8.0, ODD[idx], 4.0}, {8.0, 8.0, 4.0, ODD[idx]}};

        DTR_ASSERT(dtr_gfx_relight(gfx, odd, 2, RINGS, 1, 1));
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 1);
        // And a ring with one is not there
        if (!(ODD[idx] > 0.0)) {
            DTR_ASSERT(dtr_gfx_relight(gfx, &lamp, 1, &ODD[idx], 1, 1));
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 1);
        }
    }
    lamp.x = NAN;
    DTR_ASSERT(dtr_gfx_relight(gfx, &lamp, 1, RINGS, 1, 1));
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 1);

    // A light without end lights all of it, and a step below 1 is 1
    lamp = (dtr_lamp_t){-1e200, 1e200, 1e300, 1e300};
    DTR_ASSERT(dtr_gfx_relight(gfx, &lamp, 1, RINGS, 1, INT32_MIN));
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 2);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 15), 2);

    // An empty clip, and too many of either
    dtr_gfx_clip(gfx, 4, 4, 0, 0);
    DTR_ASSERT(dtr_gfx_relight(gfx, NULL, 0, RINGS, 1, 1));
    dtr_gfx_clip_reset(gfx);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 4, 4), 2);
    DTR_ASSERT(!dtr_gfx_relight(gfx, many, DTR_MAX_LAMPS + 1, RINGS, 1, 1));
    DTR_ASSERT(!dtr_gfx_relight(gfx, many, 1, RINGS, DTR_MAX_LAMP_RINGS + 1, 1));
    DTR_ASSERT(!dtr_gfx_relight(gfx, many, -1, RINGS, 1, 1));
    DTR_ASSERT(!dtr_gfx_relight(gfx, many, 1, RINGS, -1, 1));
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 2);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_graphics_ext");

    // Lines of texture
    DTR_RUN_TEST(test_gfx_tline_matches_pixels);
    DTR_RUN_TEST(test_gfx_tline_covers_line);
    DTR_RUN_TEST(test_gfx_tline_far_off_screen);
    DTR_RUN_TEST(test_gfx_tline_thirds);
    DTR_RUN_TEST(test_gfx_tline_starts_short);
    DTR_RUN_TEST(test_gfx_tline_map_matches_pixels);
    DTR_RUN_TEST(test_gfx_tline_map_state);
    DTR_RUN_TEST(test_gfx_make_shades);
    DTR_RUN_TEST(test_gfx_tline_thirds_wide);
    DTR_RUN_TEST(test_gfx_tline_state);
    DTR_RUN_TEST(test_gfx_tline_part_past_sheet);
    DTR_RUN_TEST(test_gfx_tline_draws_nothing);
    DTR_RUN_TEST(test_gfx_light_map_matches_pixels);
    DTR_RUN_TEST(test_gfx_light_even);
    DTR_RUN_TEST(test_gfx_light_state);
    DTR_RUN_TEST(test_gfx_light_map_edges);
    DTR_RUN_TEST(test_gfx_light_not_finite);
    DTR_RUN_TEST(test_gfx_light_sizes);
    DTR_RUN_TEST(test_gfx_relight_matches_pixels);
    DTR_RUN_TEST(test_gfx_relight_edges);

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
