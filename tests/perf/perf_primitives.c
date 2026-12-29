/**
 * \file            perf_primitives.c
 * \brief           Throughput micro-benchmarks for drawing primitives
 *                  and the per-frame palette flip.
 */

#include "font.h"
#include "graphics.h"
#include "perf_harness.h"

#include <stdio.h>
#include <stdlib.h>

#define FB_W 320
#define FB_H 180

/** Give a font Russian letters, U+0410 to U+044F, that look like the ones from '@' on */
static void prv_wide_letters(dtr_cart_font_t *font)
{
    static dtr_wide_letters_t wide;
    static uint32_t           codes[64];
    static uint32_t           rows[64 * DTR_FONT_VAR_MD_H];
    static uint8_t            advance[64];

    // Never freed: this is one more than the fonts that have them
    wide.refs    = 1;
    wide.count   = 64;
    wide.weights = 1;
    wide.height  = font->height;
    wide.codes   = codes;
    wide.rows    = rows;
    wide.advance = advance;
    for (int32_t idx = 0; idx < wide.count; ++idx) {
        int32_t like = '@' - DTR_CART_FONT_FIRST + (idx % 60);

        codes[idx]   = (uint32_t)(0x410 + idx);
        advance[idx] = font->advance[0][like];
        for (int32_t row = 0; row < font->height; ++row) {
            rows[(idx * font->height) + row] = font->rows[0][like][row];
        }
    }
    font->wide = &wide;
}

/** Give the cart a font with the letters of mavee at md, and set it */
static void prv_use_cart_font(dtr_graphics_t *gfx)
{
    dtr_cart_font_t *font = (dtr_cart_font_t *)calloc(1, sizeof(*font));

    if (font == NULL) {
        return;
    }
    (void)snprintf(font->name, sizeof(font->name), "perf");
    font->height = DTR_FONT_VAR_MD_H;
    font->gap    = DTR_FONT_VAR_MD_GAP;
    for (int32_t idx = 0; idx < DTR_CART_FONT_COUNT; ++idx) {
        font->advance[0][idx] = DTR_FONT_VAR_MD_ADVANCE[idx];
        for (int32_t row = 0; row < font->height; ++row) {
            font->rows[0][idx][row] = (uint32_t)DTR_FONT_VAR_MD_DATA[idx][row]
                                      << (32 - DTR_FONT_VAR_MD_W);
        }
    }
    prv_wide_letters(font);
    (void)dtr_gfx_set_fonts(gfx, font, 1);
    (void)dtr_gfx_cart_font(gfx, dtr_gfx_find_font(gfx, "perf"), 0);
    free(font);
}

int main(void)
{
    static uint8_t      light[256 * 256];
    static uint8_t      colors[256 * 256];
    static const double rings[] = {0.95, 0.77, 0.56};
    dtr_lamp_t          lamps[8];
    static int32_t      tiles[128 * 128];
    dtr_map_cells_t     cells = {tiles, 128, 128, 8, 8};
    dtr_graphics_t     *gfx   = dtr_gfx_create(FB_W, FB_H);
    uint32_t           *out   = (uint32_t *)malloc((size_t)FB_W * (size_t)FB_H * sizeof(uint32_t));
    DTR_PERF_BEGIN("primitives");

    DTR_BENCH("cls", 50000, 200, { dtr_gfx_cls(gfx, 0); });

    DTR_BENCH("rectfill 64x32", 50000, 200, { dtr_gfx_rectfill(gfx, 8, 8, 71, 39, 7); });

    DTR_BENCH("rect 64x32 outline", 50000, 200, { dtr_gfx_rect(gfx, 8, 8, 71, 39, 7); });

    DTR_BENCH("line diagonal 200px", 50000, 200, { dtr_gfx_line(gfx, 0, 0, 200, 150, 7); });

    // A first-person view: rows of floor and ceiling, then a column of wall over each of them
    (void)dtr_gfx_create_sheet(gfx, 256, 256, 8, 8);
    for (int32_t idx = 0; idx < 256 * 256; ++idx) {
        gfx->sheet.pixels[idx] = (uint8_t)(1 + (idx % 255));
    }
    DTR_BENCH("tline 320x180 rows and columns", 2000, 50, {
        dtr_gfx_tex(gfx, 128, 0, 128, 128);
        for (int32_t row = 0; row < FB_H; ++row) {
            dtr_gfx_tline(gfx, 0, row, FB_W - 1, row, 3.3, 7.7, 0.41, 0.23);
        }
        dtr_gfx_tex(gfx, 0, 0, 64, 128);
        for (int32_t col = 0; col < FB_W; ++col) {
            dtr_gfx_tline(gfx, col, 45, col, 134, col * 0.3, 0.0, 0.0, 1.42);
        }
    });

    // Rows of floor from a map of 128 x 128 cells, near and far
    for (int32_t idx = 0; idx < 128 * 128; ++idx) {
        tiles[idx] = 1 + ((idx * 7) % 1024);
    }
    DTR_BENCH("tline 320x180 rows from a map", 2000, 50, {
        for (int32_t row = 0; row < FB_H; ++row) {
            dtr_gfx_tline_map(
                gfx, &cells, 0, row, FB_W - 1, row, 3.3, 7.7, 0.2 + (row * 0.015), 0.23);
        }
    });

    // The first view, lit from a map with 3 tints
    for (int32_t idx = 0; idx < 256 * 256; ++idx) {
        light[idx]  = (uint8_t)((idx * 7) % 256);
        colors[idx] = (uint8_t)idx;
    }
    (void)dtr_gfx_shades(gfx, colors, 64, 3, true);
    (void)dtr_gfx_light_map(gfx, 160, 160, light, light + 7);
    dtr_gfx_light_from(gfx, 0.0, 0.0, 0.125);
    DTR_BENCH("tline 320x180 rows and columns, lit", 1000, 50, {
        dtr_gfx_tex(gfx, 128, 0, 128, 128);
        for (int32_t row = 0; row < FB_H; ++row) {
            dtr_gfx_tline(gfx, 0, row, FB_W - 1, row, 3.3, 7.7, 0.41, 0.23);
        }
        dtr_gfx_tex(gfx, 0, 0, 64, 128);
        for (int32_t col = 0; col < FB_W; ++col) {
            dtr_gfx_tline(gfx, col, 45, col, 134, col * 0.3, 0.0, 0.0, 1.42);
        }
    });

    // A screen in the light of lamps that overlap
    for (int32_t idx = 0; idx < 8; ++idx) {
        lamps[idx].x       = (idx * 97) % FB_W;
        lamps[idx].y       = (idx * 61) % FB_H;
        lamps[idx].reach_x = 60.0;
        lamps[idx].reach_y = 60.0;
    }
    DTR_BENCH("relight 320x180, 8 lamps in 3 rings", 2000, 50, {
        (void)dtr_gfx_relight(gfx, lamps, 8, rings, 3, 2);
    });
    dtr_gfx_shades_reset(gfx);

    DTR_BENCH("circ r=20", 50000, 200, { dtr_gfx_circ(gfx, 100, 90, 20, 7); });

    DTR_BENCH("circfill r=20", 20000, 100, { dtr_gfx_circfill(gfx, 100, 90, 20, 7); });

    DTR_BENCH("print 40 chars", 20000, 100, {
        dtr_gfx_print(gfx, "The quick brown fox jumps over the lazy", 4, 80, 7);
    });
    DTR_BENCH("print 40 chars at 2x", 20000, 100, {
        dtr_gfx_print_scaled(gfx, "The quick brown fox jumps over the lazy", 4, 80, 7, 2);
    });
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_SM);
    DTR_BENCH("print 40 chars sm", 20000, 100, {
        dtr_gfx_print(gfx, "The quick brown fox jumps over the lazy", 4, 80, 7);
    });
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_MD);
    DTR_BENCH("print 30 chars md", 20000, 100, {
        dtr_gfx_print(gfx, "The quick brown fox jumps over", 4, 80, 7);
    });
    dtr_gfx_font_family(gfx, DTR_FONT_FAMILY_MAVEE);
    DTR_BENCH("print 30 chars md, variable width", 20000, 100, {
        dtr_gfx_print(gfx, "The quick brown fox jumps over", 4, 80, 7);
    });
    dtr_gfx_font_style(gfx, DTR_FONT_STYLE_BOLD);
    DTR_BENCH("print 30 chars md, variable width, bold", 20000, 100, {
        dtr_gfx_print(gfx, "The quick brown fox jumps over", 4, 80, 7);
    });
    prv_use_cart_font(gfx);
    DTR_BENCH("print 30 chars md, a cart's font", 20000, 100, {
        dtr_gfx_print(gfx, "The quick brown fox jumps over", 4, 80, 7);
    });
    // 30 Russian letters, of two bytes each
    DTR_BENCH("print 30 chars md, a cart's font, past ASCII", 20000, 100, {
        dtr_gfx_print(
            gfx,
            "\xD0\x90\xD0\x91\xD0\x92\xD0\x93\xD0\x94\xD0\x95\xD0\x96\xD0\x97\xD0\x98\xD0\x99"
            "\xD0\x9A\xD0\x9B\xD0\x9C\xD0\x9D\xD0\x9E\xD0\x9F\xD0\xA0\xD0\xA1\xD0\xA2\xD0\xA3"
            "\xD0\xA4\xD0\xA5\xD0\xA6\xD0\xA7\xD0\xA8\xD0\xA9\xD0\xAA\xD0\xAB\xD0\xAC\xD0\xAD",
            4,
            80,
            7);
    });
    dtr_gfx_font_reset(gfx);

    DTR_BENCH("flip_to (320x180 palette->RGBA)", 5000, 50, { dtr_gfx_flip_to(gfx, out); });

    // The engine's FPS widget drawn on the overlay, as sys.drawFps does
    dtr_gfx_rectfill(dtr_gfx_overlay(gfx), 266, 0, 319, 25, DTR_OVERLAY_BLACK);
    DTR_BENCH("flip_to + FPS widget overlay", 5000, 50, { dtr_gfx_flip_to(gfx, out); });
    dtr_gfx_overlay_clear(gfx);

    free(out);
    dtr_gfx_destroy(gfx);

    /*
     * The editor's frame at the sizes its screen takes as the window grows:
     * palette to ARGB, as the host uploads it, with the interface layer composited over the
     * content. Half the interface is colour 0, where the content shows through.
     */
    {
        static const int32_t SIZES[][2] = {{800, 450}, {1280, 720}, {1920, 1080}};

        for (size_t idx = 0; idx < sizeof(SIZES) / sizeof(SIZES[0]); ++idx) {
            int32_t         width  = SIZES[idx][0];
            int32_t         height = SIZES[idx][1];
            dtr_graphics_t *screen = dtr_gfx_create(width, height);
            dtr_graphics_t *layer  = dtr_gfx_overlay(screen);
            uint32_t       *argb   = (uint32_t *)malloc((size_t)width * (size_t)height * 4u);
            char            name[64];

            dtr_gfx_cls(screen, 5);
            dtr_gfx_rectfill(layer, 0, 0, width / 2 - 1, height - 1, DTR_OVERLAY_PANEL);
            snprintf(name, sizeof(name), "editor frame %dx%d (flip + layer)", width, height);
            DTR_BENCH(name, 500, 20, { dtr_gfx_flip_argb_to(screen, argb); });
            free(argb);
            dtr_gfx_destroy(screen);
        }
    }
    DTR_PERF_END();
}
