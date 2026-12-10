/**
 * \file            perf_blit.c
 * \brief           Sprite blit throughput micro-benchmark
 *
 * Measures \c dtr_gfx_spr, \c dtr_gfx_spr_batch and \c dtr_gfx_map_draw on
 * sheets of sprite-like tiles (about 40% transparent, in runs), then
 * \c dtr_gfx_spr forward, flipped and mixed on a noise sheet, and the rotated
 * and affine sprite paths.  Run with `ctest -L perf` after a Release build.
 */

#include "graphics.h"
#include "perf_harness.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

#define FB_W       320
#define FB_H       180
#define SHEET_W    128
#define SHEET_H    128
#define TILE_W     8
#define TILE_H     8
#define BATCH_SIZE 1024

static dtr_graphics_t *prv_make_gfx(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(FB_W, FB_H);
    /*
     * Build a synthetic spritesheet whose tiles are non-trivial
     * (mix of opaque + transparent) so the blit path is realistic.
     */
    dtr_gfx_create_sheet(gfx, SHEET_W, SHEET_H, TILE_W, TILE_H);
    for (int32_t i = 0; i < SHEET_W * SHEET_H; ++i) {
        gfx->sheet.pixels[i] = (uint8_t)(((uint32_t)i * 31u ^ (uint32_t)i >> 3) & 0x0Fu);
    }
    return gfx;
}

/*
 * A sheet drawn the way sprites are: each tile a shape on colour 0, so about
 * 40% of its pixels are transparent and they come in runs, not as noise.
 */
static dtr_graphics_t *prv_make_shaped_gfx(int32_t tile)
{
    dtr_graphics_t *gfx = dtr_gfx_create(FB_W, FB_H);

    dtr_gfx_create_sheet(gfx, tile * 16, tile * 16, tile, tile);
    for (int32_t y = 0; y < tile * 16; ++y) {
        for (int32_t x = 0; x < tile * 16; ++x) {
            int32_t dx   = (x % tile) * 2 - (tile - 1);
            int32_t dy   = (y % tile) * 2 - (tile - 1);
            int32_t kind = (x / tile + y / tile * 16) & 3;
            int32_t dist = (kind == 0) ? dx * dx + dy * dy : abs(dx) * tile + abs(dy) * (kind + 2);
            int32_t edge = (kind == 0) ? tile * tile * 3 / 4 : tile * tile * 3 / 2;

            gfx->sheet.pixels[y * tile * 16 + x] =
                (dist > edge) ? 0 : (uint8_t)(1 + ((x ^ y) & 7) + kind);
        }
    }
    return gfx;
}

/** Sprites scattered over the screen, a few tile kinds, some flipped: [idx, x, y, flipX, flipY] */
static void prv_fill_batch(int32_t *data, int32_t tile)
{
    uint32_t seed = 12345u;

    for (int32_t i = 0; i < BATCH_SIZE; ++i) {
        seed            = seed * 1664525u + 1013904223u;
        data[i * 5 + 0] = (int32_t)((seed >> 8) % 24u);
        data[i * 5 + 1] = (int32_t)((seed >> 12) % (uint32_t)(FB_W + tile)) - tile;
        data[i * 5 + 2] = (int32_t)((seed >> 20) % (uint32_t)(FB_H + tile)) - tile;
        data[i * 5 + 3] = (int32_t)((seed >> 5) & 1u);
        data[i * 5 + 4] = 0;
    }
}

static void prv_bench_shaped(int32_t tile)
{
    static int32_t  data[BATCH_SIZE * 5];
    static int32_t  cells[64 * 64];
    dtr_graphics_t *gfx = prv_make_shaped_gfx(tile);
    char            name[64];

    prv_fill_batch(data, tile);
    for (int32_t i = 0; i < 64 * 64; ++i) {
        cells[i] = 1 + (int32_t)(((uint32_t)i * 2654435761u >> 20) % 40u);
    }

    snprintf(name, sizeof(name), "spr %dx%d scattered x1024", (int)tile, (int)tile);
    DTR_BENCH(name, 2000, 20, {
        for (int32_t i = 0; i < BATCH_SIZE; ++i) {
            dtr_gfx_spr(gfx,
                        data[i * 5],
                        data[i * 5 + 1],
                        data[i * 5 + 2],
                        1,
                        1,
                        data[i * 5 + 3] != 0,
                        false);
        }
    });

    snprintf(name, sizeof(name), "spr %dx%d scattered, pal set", (int)tile, (int)tile);
    dtr_gfx_pal(gfx, 3, 9, false);
    DTR_BENCH(name, 2000, 20, {
        for (int32_t i = 0; i < BATCH_SIZE; ++i) {
            dtr_gfx_spr(gfx,
                        data[i * 5],
                        data[i * 5 + 1],
                        data[i * 5 + 2],
                        1,
                        1,
                        data[i * 5 + 3] != 0,
                        false);
        }
    });
    dtr_gfx_pal_reset(gfx);

    // Mirrored rows are read backwards
    snprintf(name, sizeof(name), "spr %dx%d scattered, flipped", (int)tile, (int)tile);
    DTR_BENCH(name, 2000, 20, {
        for (int32_t i = 0; i < BATCH_SIZE; ++i) {
            dtr_gfx_spr(gfx, data[i * 5], data[i * 5 + 1], data[i * 5 + 2], 1, 1, true, false);
        }
    });

    // Nothing transparent: rows are plain copies
    dtr_gfx_palt(gfx, 0, false);
    snprintf(name, sizeof(name), "spr %dx%d scattered, opaque", (int)tile, (int)tile);
    DTR_BENCH(name, 2000, 20, {
        for (int32_t i = 0; i < BATCH_SIZE; ++i) {
            dtr_gfx_spr(gfx,
                        data[i * 5],
                        data[i * 5 + 1],
                        data[i * 5 + 2],
                        1,
                        1,
                        data[i * 5 + 3] != 0,
                        false);
        }
    });
    dtr_gfx_palt_reset(gfx);

    snprintf(name, sizeof(name), "sprBatch %dx%d x1024", (int)tile, (int)tile);
    DTR_BENCH(name, 2000, 20, { dtr_gfx_spr_batch(gfx, data, BATCH_SIZE); });

    snprintf(name, sizeof(name), "map.draw %dx%d full screen", (int)tile, (int)tile);
    DTR_BENCH(name, 2000, 20, {
        dtr_gfx_map_draw(
            gfx, cells, 64, 64, 0, 0, FB_W / tile + 1, FB_H / tile + 1, -3, -3, tile, tile);
    });

    // A remapped colour takes map.draw off the straight copy from the sheet
    snprintf(name, sizeof(name), "map.draw %dx%d full screen, pal set", (int)tile, (int)tile);
    dtr_gfx_pal(gfx, 3, 9, false);
    DTR_BENCH(name, 2000, 20, {
        dtr_gfx_map_draw(
            gfx, cells, 64, 64, 0, 0, FB_W / tile + 1, FB_H / tile + 1, -3, -3, tile, tile);
    });
    dtr_gfx_pal_reset(gfx);

    // Every cell a different tile: nothing for a per-call tile cache to reuse
    for (int32_t i = 0; i < 64 * 64; ++i) {
        cells[i] = 1 + (i % 64) % 16 + ((i / 64) % 16) * 16;
    }
    snprintf(name, sizeof(name), "map.draw %dx%d all distinct", (int)tile, (int)tile);
    DTR_BENCH(
        name, 2000, 20, { dtr_gfx_map_draw(gfx, cells, 64, 64, 0, 0, 16, 16, 0, 0, tile, tile); });

    dtr_gfx_destroy(gfx);
}

int main(void)
{
    dtr_graphics_t *gfx = prv_make_gfx();
    DTR_PERF_BEGIN("blit");

    prv_bench_shaped(8);
    prv_bench_shaped(16);

    DTR_BENCH("spr 8x8 forward (single)", 200000, 1000, {
        dtr_gfx_spr(gfx, 0, 16, 16, 1, 1, false, false);
    });

    DTR_BENCH("spr 8x8 flipped (single)", 200000, 1000, {
        dtr_gfx_spr(gfx, 0, 16, 16, 1, 1, true, false);
    });

    DTR_BENCH("spr 16x16 forward (single)", 100000, 500, {
        dtr_gfx_spr(gfx, 0, 16, 16, 2, 2, false, false);
    });

    DTR_BENCH("spr 8x8 batch x1024", 1000, 10, {
        for (int32_t i = 0; i < BATCH_SIZE; ++i) {
            int32_t x = (i * 7) & (FB_W - 1);
            int32_t y = (i * 11) & (FB_H - 1);
            dtr_gfx_spr(gfx, i & 0xFF, x, y, 1, 1, (i & 1) != 0, false);
        }
    });

    DTR_BENCH(
        "sprRot 8x8 (single)", 100000, 500, { dtr_gfx_spr_rot(gfx, 1, 100, 80, 0.7f, 4, 4); });

    DTR_BENCH("sprAffine 8x8 scale 2 (single)", 100000, 500, {
        dtr_gfx_spr_affine(gfx, 1, 100, 80, 0.0f, 0.0f, 2.0f, 0.0f);
    });

    DTR_BENCH("sprAffine 8x8 shrunk and skewed (single)", 100000, 500, {
        dtr_gfx_spr_affine(gfx, 1, 100, 80, 4.0f, 4.0f, 0.5f, 0.2f);
    });

    dtr_gfx_destroy(gfx);
    DTR_PERF_END();
}
