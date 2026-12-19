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
    (void)dtr_gfx_set_fonts(gfx, font, 1);
    (void)dtr_gfx_cart_font(gfx, dtr_gfx_find_font(gfx, "perf"), 0);
    free(font);
}

int main(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(FB_W, FB_H);
    uint32_t       *out = (uint32_t *)malloc((size_t)FB_W * (size_t)FB_H * sizeof(uint32_t));
    DTR_PERF_BEGIN("primitives");

    DTR_BENCH("cls", 50000, 200, { dtr_gfx_cls(gfx, 0); });

    DTR_BENCH("rectfill 64x32", 50000, 200, { dtr_gfx_rectfill(gfx, 8, 8, 71, 39, 7); });

    DTR_BENCH("rect 64x32 outline", 50000, 200, { dtr_gfx_rect(gfx, 8, 8, 71, 39, 7); });

    DTR_BENCH("line diagonal 200px", 50000, 200, { dtr_gfx_line(gfx, 0, 0, 200, 150, 7); });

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
