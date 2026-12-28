/**
 * \file            test_graphics.c
 * \brief           Unit tests for the graphics subsystem
 */

#include "font.h"
#include "graphics.h"
#include "test_harness.h"

#include <string.h>

// Small framebuffer for fast tests
#define TW 16
#define TH 16

// ------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------

static void test_gfx_create_destroy(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    DTR_ASSERT(gfx != NULL);
    DTR_ASSERT_EQ_INT(gfx->width, TW);
    DTR_ASSERT_EQ_INT(gfx->height, TH);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_destroy_null(void)
{
    dtr_gfx_destroy(NULL); // must not crash
    DTR_PASS();
}

// ------------------------------------------------------------------
// cls / pset / pget
// ------------------------------------------------------------------

static void test_gfx_cls(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 5);
    for (int i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 5);
    }
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_pset_pget(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_pset(gfx, 3, 4, 9);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, 4), 9);

    // Unset pixel should be 0
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_pget_out_of_bounds(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 7);

    // Out-of-bounds pget returns 0
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, -1, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, TW, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, TH), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_pset_clipped(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Drawing outside framebuffer should not crash or write
    dtr_gfx_pset(gfx, -1, -1, 3);
    dtr_gfx_pset(gfx, TW, TH, 3);

    // No pixel should have changed to 3
    for (int i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Camera
// ------------------------------------------------------------------

static void test_gfx_camera(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Camera shifts drawing coordinates
    dtr_gfx_camera(gfx, 5, 5);
    dtr_gfx_pset(gfx, 7, 7, 2);

    // Screen position: (7-5, 7-5) = (2, 2)
    DTR_ASSERT_EQ_INT(gfx->framebuffer[2 * TW + 2], 2);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Clip
// ------------------------------------------------------------------

static void test_gfx_clip(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Restrict clip to a 4x4 region at (2, 2)
    dtr_gfx_clip(gfx, 2, 2, 4, 4);
    DTR_ASSERT_EQ_INT(gfx->clip_x, 2);
    DTR_ASSERT_EQ_INT(gfx->clip_y, 2);
    DTR_ASSERT_EQ_INT(gfx->clip_w, 4);
    DTR_ASSERT_EQ_INT(gfx->clip_h, 4);

    // Drawing inside clip should work
    dtr_gfx_pset(gfx, 3, 3, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, 3), 1);

    // Drawing outside clip should be rejected
    dtr_gfx_pset(gfx, 0, 0, 5);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[0], 0);

    dtr_gfx_pset(gfx, 6, 6, 5);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[6 * TW + 6], 0);

    // Reset clip
    dtr_gfx_clip_reset(gfx);
    DTR_ASSERT_EQ_INT(gfx->clip_x, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_w, TW);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Palette
// ------------------------------------------------------------------

static void test_gfx_draw_pal(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Remap colour 5 → 9 in the draw palette
    dtr_gfx_pal(gfx, 5, 9, false);
    dtr_gfx_pset(gfx, 0, 0, 5);

    // The framebuffer should store the remapped colour
    DTR_ASSERT_EQ_INT(gfx->framebuffer[0], 9);

    dtr_gfx_pal_reset(gfx);
    dtr_gfx_pset(gfx, 1, 0, 5);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[1], 5);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_palette_hex(void)
{
    static const char TEXT[] = "#000000\n1d2b53\r\n\n  7E2553  \nffffff";
    dtr_graphics_t   *gfx    = dtr_gfx_create(TW, TH);

    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);
    DTR_ASSERT(dtr_gfx_load_palette_hex(gfx, TEXT, sizeof(TEXT) - 1));
    DTR_ASSERT_EQ_INT(gfx->palette_count, 4);
    DTR_ASSERT_EQ_INT(gfx->colors[0], 0x000000FF);
    DTR_ASSERT_EQ_INT(gfx->colors[1], 0x1D2B53FF);
    DTR_ASSERT_EQ_INT(gfx->colors[2], 0x7E2553FF);
    DTR_ASSERT_EQ_INT(gfx->colors[3], 0xFFFFFFFF);
    // The drawing colour becomes the lightest
    DTR_ASSERT_EQ_INT(gfx->color, 3);
    // The slots after the palette turn black
    DTR_ASSERT_EQ_INT(gfx->colors[4], 0x000000FF);
    DTR_ASSERT_EQ_INT(gfx->colors[CONSOLE_PALETTE_SIZE - 1], 0x000000FF);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_palette_hex_rejects(void)
{
    static const char *const BAD[] = {
        "",
        "\n \n",
        "12345",
        "1234567",
        "12345g\n",
        "##123456",
        "0x123456",
        "123456 ff",
        "12 34 56",
    };
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint32_t        before;
    char            big[CONSOLE_PALETTE_SIZE * 7 + 8];
    size_t          len;

    before = gfx->colors[1];
    for (size_t idx = 0; idx < sizeof(BAD) / sizeof(BAD[0]); ++idx) {
        DTR_ASSERT(!dtr_gfx_load_palette_hex(gfx, BAD[idx], strlen(BAD[idx])));
    }
    // A NUL inside a line, and no text at all
    DTR_ASSERT(!dtr_gfx_load_palette_hex(gfx,
                                         "12\0"
                                         "456",
                                         6));
    DTR_ASSERT(!dtr_gfx_load_palette_hex(gfx, NULL, 0));
    DTR_ASSERT(!dtr_gfx_load_palette_hex(NULL, "123456", 6));
    DTR_ASSERT_EQ_INT(gfx->colors[1], before);
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);

    // Exactly CONSOLE_PALETTE_SIZE colours load; one more does not
    len = 0;
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        memcpy(big + len, "a0b0c0\n", 7);
        len += 7;
    }
    DTR_ASSERT(dtr_gfx_load_palette_hex(gfx, big, len));
    DTR_ASSERT_EQ_INT(gfx->palette_count, CONSOLE_PALETTE_SIZE);
    memcpy(big + len, "a0b0c0", 6);
    DTR_ASSERT(!dtr_gfx_load_palette_hex(gfx, big, len + 6));

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_pal_set(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    DTR_ASSERT(dtr_gfx_load_palette_hex(gfx, "000000\nffffff", 13));
    dtr_gfx_pal_set(gfx, 1, 0xFF004D);
    DTR_ASSERT_EQ_INT(gfx->colors[1], 0xFF004DFF);
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);

    // A slot past the end changes colour but the palette does not grow; bits
    // above 0xFFFFFF are ignored
    dtr_gfx_pal_set(gfx, 5, 0xAB29ADFF);
    DTR_ASSERT_EQ_INT(gfx->colors[5], 0x29ADFFFF);
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);

    // Slots out of range are ignored
    dtr_gfx_pal_set(gfx, -1, 0x123456);
    dtr_gfx_pal_set(gfx, CONSOLE_PALETTE_SIZE, 0x123456);
    dtr_gfx_pal_set(NULL, 0, 0x123456);
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);

    // The new colour reaches the screen at the next flip
    dtr_gfx_cls(gfx, 1);
    dtr_gfx_flip(gfx);
    DTR_ASSERT_EQ_INT(gfx->pixels[0], 0xFF004DFF);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_set_palette(void)
{
    static const uint32_t COLORS[] = {0x000000, 0xFF004D, 0xAB29ADFF, 0xFFF1E8};
    dtr_graphics_t       *gfx      = dtr_gfx_create(TW, TH);

    DTR_ASSERT(dtr_gfx_set_palette(gfx, COLORS, 4));
    DTR_ASSERT_EQ_INT(gfx->palette_count, 4);
    DTR_ASSERT_EQ_INT(gfx->colors[1], 0xFF004DFF);
    // Bits above 0xFFFFFF are ignored; slots past the end turn black
    DTR_ASSERT_EQ_INT(gfx->colors[2], 0x29ADFFFF);
    DTR_ASSERT_EQ_INT(gfx->colors[4], 0x000000FF);

    // A drawing colour past a smaller palette's end becomes its last colour
    gfx->color = 3;
    DTR_ASSERT(dtr_gfx_set_palette(gfx, COLORS, 2));
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);
    DTR_ASSERT_EQ_INT(gfx->colors[2], 0x000000FF);
    DTR_ASSERT_EQ_INT(gfx->color, 1);

    // No colours, too many, or nothing to set: the palette stays
    DTR_ASSERT(!dtr_gfx_set_palette(gfx, COLORS, 0));
    DTR_ASSERT(!dtr_gfx_set_palette(gfx, COLORS, CONSOLE_PALETTE_SIZE + 1));
    DTR_ASSERT(!dtr_gfx_set_palette(gfx, NULL, 2));
    DTR_ASSERT(!dtr_gfx_set_palette(NULL, COLORS, 2));
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);
    DTR_ASSERT_EQ_INT(gfx->colors[1], 0xFF004DFF);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_remove_color(void)
{
    static const uint32_t COLORS[] = {0x000000, 0x111111, 0x222222, 0x333333, 0x444444};
    // One pixel of each colour, plus one past the palette
    static const char SHEET[] = "0001020304050f00";
    dtr_graphics_t   *gfx     = dtr_gfx_create(TW, TH);

    DTR_ASSERT(dtr_gfx_set_palette(gfx, COLORS, 5));
    DTR_ASSERT(dtr_gfx_load_sheet_hex(gfx, SHEET, sizeof(SHEET) - 1, 4, 2, 2, 2));
    gfx->color = 4;

    // Colour 2 becomes colour 4, now numbered 3: 3 and 4 move down one
    DTR_ASSERT(dtr_gfx_remove_color(gfx, 2, 4));
    DTR_ASSERT_EQ_INT(gfx->palette_count, 4);
    DTR_ASSERT_EQ_INT(gfx->colors[1], 0x111111FF);
    DTR_ASSERT_EQ_INT(gfx->colors[2], 0x333333FF);
    DTR_ASSERT_EQ_INT(gfx->colors[3], 0x444444FF);
    DTR_ASSERT_EQ_INT(gfx->colors[4], 0x000000FF);
    DTR_ASSERT_EQ_INT(gfx->colors[CONSOLE_PALETTE_SIZE - 1], 0x000000FF);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[1], 1);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[2], 3);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[3], 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[4], 3);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[5], 4);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[6], 14);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[7], 0);
    DTR_ASSERT_EQ_INT(gfx->color, 3);

    // A replacement below the colour keeps its number
    DTR_ASSERT(dtr_gfx_remove_color(gfx, 3, 1));
    DTR_ASSERT_EQ_INT(gfx->palette_count, 3);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[2], 1);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[3], 2);
    DTR_ASSERT_EQ_INT(gfx->color, 1);

    // Colour 0, colours out of range and a colour replacing itself are refused
    DTR_ASSERT(!dtr_gfx_remove_color(gfx, 0, 1));
    DTR_ASSERT(!dtr_gfx_remove_color(gfx, 3, 1));
    DTR_ASSERT(!dtr_gfx_remove_color(gfx, 1, 3));
    DTR_ASSERT(!dtr_gfx_remove_color(gfx, 1, -1));
    DTR_ASSERT(!dtr_gfx_remove_color(gfx, 2, 2));
    DTR_ASSERT(!dtr_gfx_remove_color(NULL, 1, 0));
    DTR_ASSERT_EQ_INT(gfx->palette_count, 3);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[1], 1);

    dtr_gfx_destroy(gfx);

    // Without a sheet only the palette changes
    gfx = dtr_gfx_create(TW, TH);
    DTR_ASSERT(dtr_gfx_set_palette(gfx, COLORS, 3));
    DTR_ASSERT(dtr_gfx_remove_color(gfx, 1, 0));
    DTR_ASSERT_EQ_INT(gfx->palette_count, 2);
    DTR_ASSERT_EQ_INT(gfx->colors[1], 0x222222FF);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_missing_colors(void)
{
    static const uint32_t COLORS[] = {0x000000, 0xFF004D};
    // Pixels: in the palette, new, new again, transparent, another new, a
    // transparent pixel of a new colour, and the second new colour again
    static const uint8_t RGBA[] = {
        0xFF, 0x00, 0x4D, 0xFF, 0x12, 0x34, 0x56, 0xFF, 0x12, 0x34, 0x56,
        0x80, 0x00, 0x00, 0x00, 0x00, 0xAB, 0xCD, 0xEF, 0xFF, 0x99, 0x99,
        0x99, 0x7F, 0xAB, 0xCD, 0xEF, 0xFF, 0x00, 0x00, 0x00, 0xFF,
    };
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint32_t        found[4];

    DTR_ASSERT(dtr_gfx_set_palette(gfx, COLORS, 2));
    DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(gfx, RGBA, 4, 2, found, 4), 2);
    DTR_ASSERT_EQ_INT(found[0], 0x123456);
    DTR_ASSERT_EQ_INT(found[1], 0xABCDEF);

    // The search stops at max
    DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(gfx, RGBA, 4, 2, found, 1), 1);
    DTR_ASSERT_EQ_INT(found[0], 0x123456);
    DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(gfx, RGBA, 4, 2, NULL, 0), 0);

    // Once added to the palette they are not missing
    {
        static const uint32_t MORE[] = {0x000000, 0xFF004D, 0x123456, 0xABCDEF};

        DTR_ASSERT(dtr_gfx_set_palette(gfx, MORE, 4));
        DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(gfx, RGBA, 4, 2, found, 4), 0);
    }

    // Bad arguments
    DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(gfx, NULL, 4, 2, found, 4), -1);
    DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(gfx, RGBA, 0, 2, found, 4), -1);
    DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(gfx, RGBA, 4, DTR_SHEET_MAX_DIM + 1, found, 4), -1);
    DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(gfx, RGBA, 4, 2, NULL, 4), -1);
    DTR_ASSERT_EQ_INT(dtr_gfx_missing_colors(NULL, RGBA, 4, 2, found, 4), -1);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_overlay(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_graphics_t *layer;
    const int32_t   last = TW * TH - 1;

    DTR_ASSERT(dtr_gfx_overlay(NULL) == NULL);
    dtr_gfx_overlay_clear(NULL);

    // The cart's palette has no black: the overlay's colours do not come from it
    DTR_ASSERT(dtr_gfx_load_palette_hex(gfx, "123456\n29adff", 13));
    dtr_gfx_cls(gfx, 1);
    dtr_gfx_camera(gfx, 5, 5);
    dtr_gfx_pal(gfx, DTR_OVERLAY_RED, 0, false);

    layer = dtr_gfx_overlay(gfx);
    DTR_ASSERT_NOT_NULL(layer);
    DTR_ASSERT_EQ_INT(layer->width, TW);
    DTR_ASSERT_EQ_INT(layer->height, TH);
    // Its own state: no camera, no remapping, white by default
    dtr_gfx_pset(layer, 0, 0, DTR_OVERLAY_RED);
    DTR_ASSERT_EQ_INT(layer->color, DTR_OVERLAY_WHITE);
    dtr_gfx_pset(layer, TW - 1, TH - 1, layer->color);
    dtr_gfx_pset(layer, 3, 0, 200); // not an overlay colour: shows the frame
    dtr_gfx_flip(gfx);
    DTR_ASSERT_EQ_INT(gfx->pixels[0], 0xFF004DFF);
    DTR_ASSERT_EQ_INT(gfx->pixels[last], 0xFFF1E8FF);
    DTR_ASSERT_EQ_INT(gfx->pixels[1], 0x29ADFFFF);
    DTR_ASSERT_EQ_INT(gfx->pixels[3], 0x29ADFFFF);
    // The frame's own pixels are untouched
    DTR_ASSERT_EQ_INT(gfx->framebuffer[0], 1);

    // Colours of the caller's own follow the editor palette, until others replace them
    {
        static const uint32_t OWN[2]                          = {0x010203, 0xABCDEF};
        static const uint32_t FULL[DTR_OVERLAY_EXTRA_MAX + 1] = {[DTR_OVERLAY_EXTRA_MAX - 1] =
                                                                     0x445566};

        DTR_ASSERT(dtr_gfx_overlay_colors(gfx, OWN, 2));
        dtr_gfx_pset(layer, 4, 0, DTR_OVERLAY_COLOR_COUNT + 1);
        dtr_gfx_flip(gfx);
        DTR_ASSERT_EQ_INT(gfx->pixels[4], 0xABCDEFFF);
        DTR_ASSERT_EQ_INT(gfx->pixels[0], 0xFF004DFF);
        dtr_gfx_flip_argb_to(gfx, gfx->pixels);
        DTR_ASSERT_EQ_INT(gfx->pixels[4], 0xFFABCDEF);
        // ... up to the last number, and no further
        DTR_ASSERT(dtr_gfx_overlay_colors(gfx, FULL, DTR_OVERLAY_EXTRA_MAX));
        DTR_ASSERT(!dtr_gfx_overlay_colors(gfx, FULL, DTR_OVERLAY_EXTRA_MAX + 1));
        DTR_ASSERT(!dtr_gfx_overlay_colors(gfx, NULL, 1));
        DTR_ASSERT(!dtr_gfx_overlay_colors(gfx, OWN, -1));
        DTR_ASSERT(!dtr_gfx_overlay_colors(NULL, OWN, 2));
        dtr_gfx_pset(layer, 4, 0, 255);
        dtr_gfx_flip(gfx);
        DTR_ASSERT_EQ_INT(gfx->pixels[4], 0x445566FF);
        // With none, such a number shows the frame again
        DTR_ASSERT(dtr_gfx_overlay_colors(gfx, NULL, 0));
        dtr_gfx_flip(gfx);
        DTR_ASSERT_EQ_INT(gfx->pixels[4], 0x29ADFFFF);
    }

    // Asking again keeps what was drawn
    DTR_ASSERT(dtr_gfx_overlay(gfx) == layer);
    dtr_gfx_flip(gfx);
    DTR_ASSERT_EQ_INT(gfx->pixels[0], 0xFF004DFF);

    // After a clear the overlay is not drawn, and the next use starts empty
    dtr_gfx_overlay_clear(gfx);
    dtr_gfx_flip(gfx);
    DTR_ASSERT_EQ_INT(gfx->pixels[0], 0x29ADFFFF);
    DTR_ASSERT(dtr_gfx_overlay(gfx) == layer);
    DTR_ASSERT_EQ_INT(layer->framebuffer[0], DTR_OVERLAY_NONE);
    DTR_ASSERT_EQ_INT(layer->framebuffer[last], DTR_OVERLAY_NONE);
    dtr_gfx_flip(gfx);
    DTR_ASSERT_EQ_INT(gfx->pixels[last], 0x29ADFFFF);
    dtr_gfx_destroy(gfx);

    // A frame whose size is not a multiple of eight: the last pixels still draw
    gfx   = dtr_gfx_create(3, 3);
    layer = dtr_gfx_overlay(gfx);
    DTR_ASSERT_NOT_NULL(layer);
    dtr_gfx_pset(layer, 2, 2, DTR_OVERLAY_GREEN);
    dtr_gfx_flip(gfx);
    DTR_ASSERT_EQ_INT(gfx->pixels[8], 0x00E436FF);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_png_quantises_to_palette(void)
{
    // Black is not in this palette, so a black pixel takes grey (slot 1), not a black spare slot
    uint8_t         rgba[8 * 8 * 4];
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    memset(rgba, 0, sizeof(rgba));
    for (int32_t idx = 0; idx < 8 * 8; ++idx) {
        rgba[idx * 4 + 3] = 255;
    }
    rgba[4] = 250; // pixel 1 is near white
    rgba[5] = 250;
    rgba[6] = 250;
    DTR_ASSERT(dtr_gfx_load_palette_hex(gfx, "ffffff\n808080", 13));
    DTR_ASSERT(dtr_gfx_load_sheet(gfx, rgba, 8, 8, 8, 8));
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 1);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[1], 0);

    // A slot set past the palette's end is not matched, even when it is closer
    dtr_gfx_pal_set(gfx, 2, 0x000000);
    DTR_ASSERT(dtr_gfx_load_sheet(gfx, rgba, 8, 8, 8, 8));
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 1);
    // A slot inside it is matched by its new colour
    dtr_gfx_pal_set(gfx, 0, 0x000000);
    DTR_ASSERT(dtr_gfx_load_sheet(gfx, rgba, 8, 8, 8, 8));
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_transparency(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Colour 0 transparent by default
    DTR_ASSERT(gfx->transparent[0] == true);
    DTR_ASSERT(gfx->transparent[1] == false);

    dtr_gfx_palt(gfx, 3, true);
    DTR_ASSERT(gfx->transparent[3] == true);

    dtr_gfx_palt_reset(gfx);
    DTR_ASSERT(gfx->transparent[3] == false);
    DTR_ASSERT(gfx->transparent[0] == true); // 0 remains transparent

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Color / cursor state
// ------------------------------------------------------------------

static void test_gfx_color(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    DTR_ASSERT_EQ_INT(gfx->color, 1); // default: white
    dtr_gfx_color(gfx, 12);
    DTR_ASSERT_EQ_INT(gfx->color, 12);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_cursor(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_cursor(gfx, 5, 10);
    DTR_ASSERT_EQ_INT(gfx->cursor_x, 5);
    DTR_ASSERT_EQ_INT(gfx->cursor_y, 10);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Primitives: line, rect, rectfill
// ------------------------------------------------------------------

static void test_gfx_line_horizontal(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_line(gfx, 2, 3, 8, 3, 4);

    // All pixels on row 3 from x=2..8 should be colour 4
    for (int x = 2; x <= 8; ++x) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[3 * TW + x], 4);
    }
    // Pixel just outside shouldn't be set
    DTR_ASSERT_EQ_INT(gfx->framebuffer[3 * TW + 1], 0);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[3 * TW + 9], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_line_vertical(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_line(gfx, 5, 2, 5, 10, 6);

    // All pixels in column 5 from y=2..10 should be colour 6
    for (int y = 2; y <= 10; ++y) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[y * TW + 5], 6);
    }
    // Pixels just outside
    DTR_ASSERT_EQ_INT(gfx->framebuffer[1 * TW + 5], 0);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[11 * TW + 5], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_line_diagonal_clip(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Draw a diagonal line that extends well outside the framebuffer
    dtr_gfx_line(gfx, -10, -10, TW + 10, TH + 10, 3);

    // Should not corrupt memory — just verify no crash and some pixels drawn
    int count = 0;
    for (int i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 3) {
            ++count;
        }
    }
    DTR_ASSERT(count > 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_line_single_point(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Line from a point to itself — should draw a single pixel
    dtr_gfx_line(gfx, 7, 7, 7, 7, 5);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[7 * TW + 7], 5);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_rectfill(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_rectfill(gfx, 2, 2, 5, 5, 3);

    // Pixels inside the filled rect
    for (int y = 2; y <= 5; ++y) {
        for (int x = 2; x <= 5; ++x) {
            DTR_ASSERT_EQ_INT(gfx->framebuffer[y * TW + x], 3);
        }
    }
    // Pixel just outside
    DTR_ASSERT_EQ_INT(gfx->framebuffer[1 * TW + 2], 0);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[6 * TW + 2], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_rect_outline(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_rect(gfx, 2, 2, 6, 6, 8);

    // Corners should be set
    DTR_ASSERT_EQ_INT(gfx->framebuffer[2 * TW + 2], 8);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[2 * TW + 6], 8);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[6 * TW + 2], 8);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[6 * TW + 6], 8);

    // Interior should be empty
    DTR_ASSERT_EQ_INT(gfx->framebuffer[4 * TW + 4], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Circle
// ------------------------------------------------------------------

static void test_gfx_circ_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_circ(gfx, 8, 8, 3, 2);

    // Top, bottom, left, right of circle should be drawn
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 5), 2);  // top
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 11), 2); // bottom
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 5, 8), 2);  // left
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 11, 8), 2); // right

    // Centre should not be filled (outline only)
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_circfill_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_circfill(gfx, 8, 8, 3, 4);

    // Centre should be filled
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 4);

    // Cardinal edges should be filled
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 5), 4);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 5, 8), 4);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_circ_at_boundary(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Circle centred at corner — should clip without crashing
    dtr_gfx_circ(gfx, 0, 0, 5, 1);
    dtr_gfx_circfill(gfx, TW - 1, TH - 1, 5, 2);

    // Just verify no crash and some pixels were drawn
    int count = 0;
    for (int i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] != 0) {
            ++count;
        }
    }
    DTR_ASSERT(count > 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_circ_zero_radius(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Radius 0 — should draw a single pixel
    dtr_gfx_circ(gfx, 8, 8, 0, 6);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 6);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Rect boundary tests
// ------------------------------------------------------------------

static void test_gfx_rectfill_clipped(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Rect that extends beyond all edges — should not crash
    dtr_gfx_rectfill(gfx, -5, -5, TW + 5, TH + 5, 1);

    // Entire framebuffer should be filled
    for (int i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 1);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_rect_fully_outside(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Rect completely outside the framebuffer — should draw nothing
    dtr_gfx_rectfill(gfx, TW + 1, TH + 1, TW + 10, TH + 10, 5);

    for (int i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sprite flags
// ------------------------------------------------------------------

static void test_gfx_sprite_flags(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Default flags are 0
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, 0), 0);

    dtr_gfx_fset(gfx, 0, 0xFF);
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, 0), 0xFF);

    // Per-bit set/get
    dtr_gfx_fset(gfx, 1, 0);
    dtr_gfx_fset_bit(gfx, 1, 2, true);
    DTR_ASSERT(dtr_gfx_fget_bit(gfx, 1, 2));
    DTR_ASSERT(!dtr_gfx_fget_bit(gfx, 1, 0));

    dtr_gfx_fset_bit(gfx, 1, 2, false);
    DTR_ASSERT(!dtr_gfx_fget_bit(gfx, 1, 2));

    // The last of the 16, beside the first
    DTR_ASSERT_EQ_INT(CONSOLE_SPRITE_FLAGS, 16);
    dtr_gfx_fset_bit(gfx, 1, 0, true);
    dtr_gfx_fset_bit(gfx, 1, 15, true);
    DTR_ASSERT(dtr_gfx_fget_bit(gfx, 1, 15));
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, 1), 0x8001);
    dtr_gfx_fset_bit(gfx, 1, 0, false);
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, 1), 0x8000);
    dtr_gfx_fset(gfx, 1, 0xFFFF);
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, 1), 0xFFFF);
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, 2), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_sprite_flags_oob(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Out-of-bounds index should return 0 and not crash
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, -1), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, CONSOLE_MAX_SPRITES), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_fget(gfx, CONSOLE_MAX_SPRITES + 100), 0);

    // Out-of-bounds set should not crash
    dtr_gfx_fset(gfx, -1, 0xFF);
    dtr_gfx_fset(gfx, CONSOLE_MAX_SPRITES, 0xFF);

    // Out-of-bounds bit flag should return false
    DTR_ASSERT(!dtr_gfx_fget_bit(gfx, 0, -1));
    DTR_ASSERT(!dtr_gfx_fget_bit(gfx, 0, CONSOLE_SPRITE_FLAGS));

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Spritesheet pixel access (sget / sset)
// ------------------------------------------------------------------

DTR_GFX_TEST(test_gfx_sget_sset_basic, TW, TH)
{
    uint8_t sheet_data[8 * 8];

    memset(sheet_data, 0, sizeof(sheet_data));
    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;

    // Default pixel should be 0
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(gfx, 0, 0), 0);

    // Set and get a pixel
    dtr_gfx_sset(gfx, 3, 4, 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(gfx, 3, 4), 7);

    // Other pixels unchanged
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(gfx, 0, 0), 0);

    gfx->sheet.pixels = NULL;
    DTR_PASS();
}

DTR_GFX_TEST(test_gfx_sget_oob, TW, TH)
{
    uint8_t sheet_data[8 * 8];

    memset(sheet_data, 5, sizeof(sheet_data));
    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;

    // Out-of-bounds reads return 0
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(gfx, -1, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(gfx, 0, -1), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(gfx, 8, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(gfx, 0, 8), 0);

    gfx->sheet.pixels = NULL;
    DTR_PASS();
}

DTR_GFX_TEST(test_gfx_sset_oob, TW, TH)
{
    uint8_t sheet_data[8 * 8];

    memset(sheet_data, 0, sizeof(sheet_data));
    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;

    // Out-of-bounds writes should not crash or corrupt memory
    dtr_gfx_sset(gfx, -1, 0, 5);
    dtr_gfx_sset(gfx, 0, -1, 5);
    dtr_gfx_sset(gfx, 8, 0, 5);
    dtr_gfx_sset(gfx, 0, 8, 5);

    // All pixels should still be 0
    for (int i = 0; i < 8 * 8; ++i) {
        DTR_ASSERT_EQ_INT(sheet_data[i], 0);
    }

    gfx->sheet.pixels = NULL;
    DTR_PASS();
}

DTR_GFX_TEST(test_gfx_sget_null_sheet, TW, TH)
{
    // With no sheet loaded, sget returns 0 and sset doesn't crash
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(gfx, 0, 0), 0);
    dtr_gfx_sset(gfx, 0, 0, 5);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Fill pattern
// ------------------------------------------------------------------

static void test_gfx_fill_pattern(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Checkerboard pattern: alternating bits in a 4x4 grid
    dtr_gfx_fillp(gfx, 0x5A5A);

    // Draw a filled rect — only pattern-enabled pixels should be set
    dtr_gfx_rectfill(gfx, 0, 0, 3, 3, 2);

    // Count filled pixels — should be exactly half of 4x4 = 8
    int count = 0;
    for (int y = 0; y < 4; ++y) {
        for (int x = 0; x < 4; ++x) {
            if (gfx->framebuffer[y * TW + x] == 2)
                ++count;
        }
    }
    DTR_ASSERT_EQ_INT(count, 8);

    // Reset pattern
    dtr_gfx_fillp(gfx, 0);
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_rectfill(gfx, 0, 0, 3, 3, 2);

    // All 16 pixels should be filled now
    count = 0;
    for (int y = 0; y < 4; ++y) {
        for (int x = 0; x < 4; ++x) {
            if (gfx->framebuffer[y * TW + x] == 2)
                ++count;
        }
    }
    DTR_ASSERT_EQ_INT(count, 16);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Flip (palette → RGBA)
// ------------------------------------------------------------------

static void test_gfx_flip(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_pset(gfx, 0, 0, 1);
    dtr_gfx_flip(gfx);

    // Pixel at (0,0) should be colour 1 from the palette
    DTR_ASSERT_EQ_INT(gfx->pixels[0], gfx->colors[gfx->screen_pal[1]]);

    // Pixel at (1,0) should be colour 0
    DTR_ASSERT_EQ_INT(gfx->pixels[1], gfx->colors[gfx->screen_pal[0]]);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Reset
// ------------------------------------------------------------------

static void test_gfx_reset(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Mutate state
    dtr_gfx_color(gfx, 12);
    dtr_gfx_camera(gfx, 3, 3);
    dtr_gfx_clip(gfx, 1, 1, 4, 4);
    dtr_gfx_cursor(gfx, 5, 5);
    dtr_gfx_fillp(gfx, 0xAAAA);

    dtr_gfx_reset(gfx);

    DTR_ASSERT_EQ_INT(gfx->color, 1);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 0);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_x, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_y, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_w, TW);
    DTR_ASSERT_EQ_INT(gfx->clip_h, TH);
    DTR_ASSERT_EQ_INT(gfx->cursor_x, 0);
    DTR_ASSERT_EQ_INT(gfx->cursor_y, 0);
    DTR_ASSERT_EQ_INT(gfx->fill_pattern, 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Polygon
// ------------------------------------------------------------------

static void test_gfx_poly_outline(void)
{
    dtr_graphics_t *gfx   = dtr_gfx_create(TW, TH);
    int32_t         pts[] = {2, 2, 8, 2, 8, 8, 2, 8};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_poly(gfx, pts, 4, 7);

    // Corners should be drawn
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 2), 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 2), 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 8), 7);

    // Centre should not be filled
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 5, 5), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_polyfill(void)
{
    dtr_graphics_t *gfx   = dtr_gfx_create(TW, TH);
    int32_t         pts[] = {2, 2, 8, 2, 8, 8, 2, 8};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_polyfill(gfx, pts, 4, 3);

    // Centre should be filled
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 5, 5), 3);

    // Corners should be filled
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 2), 3);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_poly_degenerate(void)
{
    dtr_graphics_t *gfx   = dtr_gfx_create(TW, TH);
    int32_t         pts[] = {0, 0, 1, 1};

    dtr_gfx_cls(gfx, 0);

    // Less than 3 vertices — should not crash
    dtr_gfx_poly(gfx, pts, 1, 7);
    dtr_gfx_polyfill(gfx, pts, 2, 7);
    dtr_gfx_poly(gfx, NULL, 0, 7);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Custom font
// ------------------------------------------------------------------

static void test_gfx_font_custom_and_reset(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Set custom font
    dtr_gfx_font(gfx, 0, 0, 8, 8, ' ', 95);
    DTR_ASSERT(gfx->custom_font.active);
    DTR_ASSERT_EQ_INT(gfx->custom_font.char_w, 8);
    DTR_ASSERT_EQ_INT(gfx->custom_font.char_h, 8);
    DTR_ASSERT_EQ_INT(gfx->custom_font.first, ' ');
    DTR_ASSERT_EQ_INT(gfx->custom_font.count, 95);

    // Reset
    dtr_gfx_font_reset(gfx);
    DTR_ASSERT(!gfx->custom_font.active);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Draw list
// ------------------------------------------------------------------

static void test_gfx_dl_begin_end(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_dl_begin(gfx);
    DTR_ASSERT(gfx->draw_list.active);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, 0);

    dtr_gfx_dl_end(gfx);
    DTR_ASSERT(!gfx->draw_list.active);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_queue_and_sort(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_dl_begin(gfx);

    // Queue sprites at different layers (higher layer first)
    dtr_gfx_dl_spr(gfx, 10, 0, 0, 0, 1, 1, false, false);
    dtr_gfx_dl_spr(gfx, 1, 0, 0, 0, 1, 1, false, false);
    dtr_gfx_dl_spr(gfx, 5, 0, 0, 0, 1, 1, false, false);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, 3);

    // dl_end sorts by layer and flushes
    dtr_gfx_dl_end(gfx);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_overflow(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_dl_begin(gfx);

    // Fill to capacity
    for (int i = 0; i < CONSOLE_MAX_DRAW_CMDS; ++i) {
        dtr_gfx_dl_spr(gfx, 0, 0, 0, 0, 1, 1, false, false);
    }
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);

    // One more should be silently dropped
    dtr_gfx_dl_spr(gfx, 0, 0, 0, 0, 1, 1, false, false);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);

    // Clear queue before dl_end to avoid rendering 1024 sprites
    gfx->draw_list.count = 0;
    dtr_gfx_dl_end(gfx);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Draw list overflow — each command type caps at max
// ------------------------------------------------------------------

static void test_gfx_dl_overflow_sspr(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_dl_begin(gfx);
    for (int i = 0; i < CONSOLE_MAX_DRAW_CMDS; ++i) {
        dtr_gfx_dl_sspr(gfx, 0, 0, 0, 1, 1, 0, 0, 1, 1, false, false);
    }
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);

    // Overflow
    dtr_gfx_dl_sspr(gfx, 0, 0, 0, 1, 1, 0, 0, 1, 1, false, false);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);

    gfx->draw_list.count = 0;
    dtr_gfx_dl_end(gfx);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_overflow_spr_rot(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_dl_begin(gfx);
    for (int i = 0; i < CONSOLE_MAX_DRAW_CMDS; ++i) {
        dtr_gfx_dl_spr_rot(gfx, 0, 0, 0, 0, 0.0f, 0, 0);
    }
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);

    dtr_gfx_dl_spr_rot(gfx, 0, 0, 0, 0, 0.0f, 0, 0);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);

    gfx->draw_list.count = 0;
    dtr_gfx_dl_end(gfx);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_dl_overflow_spr_affine(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_dl_begin(gfx);
    for (int i = 0; i < CONSOLE_MAX_DRAW_CMDS; ++i) {
        dtr_gfx_dl_spr_affine(gfx, 0, 0, 0, 0, 0.0f, 0.0f, 1.0f, 0.0f);
    }
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);

    dtr_gfx_dl_spr_affine(gfx, 0, 0, 0, 0, 0.0f, 0.0f, 1.0f, 0.0f);
    DTR_ASSERT_EQ_INT(gfx->draw_list.count, CONSOLE_MAX_DRAW_CMDS);

    gfx->draw_list.count = 0;
    dtr_gfx_dl_end(gfx);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Flip with larger framebuffer — exercises SIMD tail handling
// ------------------------------------------------------------------

static void test_gfx_flip_odd_size(void)
{
    // Non-multiple-of-4 pixel count to test SIMD tail loop
    dtr_graphics_t *gfx = dtr_gfx_create(13, 7);

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_pset(gfx, 0, 0, 1);
    dtr_gfx_pset(gfx, 12, 6, 7);
    dtr_gfx_flip(gfx);

    // Verify the RGBA output matches palette lookup
    DTR_ASSERT(gfx->pixels[0] != 0);                   // color 1 → non-black
    DTR_ASSERT(gfx->pixels[12 + 6 * 13] != 0);         // color 7 → non-black
    DTR_ASSERT_EQ_INT(gfx->pixels[1], gfx->pixels[2]); // both color 0 → same

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_rgba_to_argb(void)
{
    uint32_t pixels[3] = {0x11223344u, 0xFF0000FFu, 0x000000FFu};

    dtr_gfx_rgba_to_argb(pixels, 3);
    DTR_ASSERT_EQ_INT(pixels[0], 0x44112233u);
    DTR_ASSERT_EQ_INT(pixels[1], 0xFFFF0000u);
    DTR_ASSERT_EQ_INT(pixels[2], 0xFF000000u);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Polygon with fewer than 3 vertices — edge cases
// ------------------------------------------------------------------

static void test_gfx_polyfill_single_point(void)
{
    dtr_graphics_t *gfx   = dtr_gfx_create(TW, TH);
    int32_t         pts[] = {5, 5};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_polyfill(gfx, pts, 1, 3);

    // 1 vertex — nothing drawn
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 5, 5), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_polyfill_two_points(void)
{
    dtr_graphics_t *gfx   = dtr_gfx_create(TW, TH);
    int32_t         pts[] = {2, 2, 10, 2};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_polyfill(gfx, pts, 2, 5);

    // 2 vertices — draws a line
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 2), 5);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 10, 2), 5);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Circle with negative radius
// ------------------------------------------------------------------

static void test_gfx_circ_negative_radius(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_cls(gfx, 0);

    // Negative radius — should not crash
    dtr_gfx_circ(gfx, 8, 8, -3, 5);
    dtr_gfx_circfill(gfx, 8, 8, -3, 5);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Fill pattern with all patterns active
// ------------------------------------------------------------------

static void test_gfx_fill_pattern_all(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Solid fill pattern (all bits set) — all pixels drawn
    dtr_gfx_fillp(gfx, 0xFFFF);
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_rectfill(gfx, 0, 0, 3, 3, 5);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 5);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 3, 3), 5);

    // Checkerboard pattern — alternating pixels drawn
    dtr_gfx_fillp(gfx, 0x5555);
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_rectfill(gfx, 0, 0, 3, 3, 7);
    // bit 0 is set → (0,0) drawn
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 7);
    // bit 1 is not set → (1,0) not drawn
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 0), 0);

    // Reset to solid
    dtr_gfx_fillp(gfx, 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Triangle outline
// ------------------------------------------------------------------

static void test_gfx_tri_outline(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_tri(gfx, 2, 2, 10, 2, 6, 10, 5);

    // Vertices should be drawn
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 2), 5);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 10, 2), 5);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 6, 10), 5);

    // Interior should not be filled
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 6, 5), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_trifill(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_trifill(gfx, 2, 2, 12, 2, 7, 12, 3);

    // Interior should be filled
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 7, 5), 3);

    // Vertices should be filled
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 2, 2), 3);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 12, 2), 3);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_trifill_clipped(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Triangle extending outside — should not crash
    dtr_gfx_trifill(gfx, -5, -5, TW + 5, 0, TW / 2, TH + 5, 2);

    int count = 0;
    for (int i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 2)
            ++count;
    }
    DTR_ASSERT(count > 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Print (built-in font)
// ------------------------------------------------------------------

static void test_gfx_print_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    int32_t         advance;

    dtr_gfx_cls(gfx, 0);
    advance = dtr_gfx_print(gfx, "AB", 0, 0, 7);

    // Each built-in char is 4px wide + 1px spacing = 5 per char, 2 chars = 10
    DTR_ASSERT(advance > 0);

    // Some pixels should have been drawn
    int count = 0;
    for (int i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 7)
            ++count;
    }
    DTR_ASSERT(count > 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_print_newline(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    dtr_gfx_print(gfx, "A\nB", 0, 0, 7);

    // Cursor Y should have advanced past the first line
    DTR_ASSERT(gfx->cursor_y > 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_print_empty(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    int32_t         advance;

    dtr_gfx_cls(gfx, 0);
    advance = dtr_gfx_print(gfx, "", 0, 0, 7);
    DTR_ASSERT_EQ_INT(advance, 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

DTR_GFX_TEST(test_gfx_print_scaled, 64, 64)
{
    uint8_t one[64 * 64];
    int32_t advance;

    // Scale 1 is dtr_gfx_print
    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, "AB", 0, 0, 7, 1), 10);
    memcpy(one, gfx->framebuffer, sizeof(one));
    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, "AB", 0, 0, 7), 10);
    DTR_ASSERT(memcmp(one, gfx->framebuffer, sizeof(one)) == 0);

    // At 3 each font pixel is a 3x3 block, and the advance is three times as far
    dtr_gfx_cls(gfx, 0);
    advance = dtr_gfx_print_scaled(gfx, "AB", 2, 1, 7, 3);
    DTR_ASSERT_EQ_INT(advance, 30);
    for (int32_t y = 0; y < 64; ++y) {
        for (int32_t x = 0; x < 64; ++x) {
            bool    in_text = x >= 2 && y >= 1 && x < 2 + 30 && y < 1 + 18;
            uint8_t want    = in_text ? one[(((y - 1) / 3) * 64) + ((x - 2) / 3)] : 0;

            DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], want);
        }
    }

    // A new line is three lines of font pixels down
    dtr_gfx_print_scaled(gfx, "A\nB", 0, 0, 7, 3);
    DTR_ASSERT_EQ_INT(gfx->cursor_y, 18);

    // Out of range: the nearest scale allowed
    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, "A", 0, 0, 7, 0), 5);
    DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, "A", 0, 0, 7, 99), 5 * DTR_GFX_MAX_TEXT_SCALE);

    // Clipped as other drawing is, partly off the screen too
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_clip(gfx, 0, 0, 4, 4);
    dtr_gfx_print_scaled(gfx, "AAAA", -3, -3, 7, 4);
    for (int32_t y = 0; y < 64; ++y) {
        for (int32_t x = 0; x < 64; ++x) {
            if (x >= 4 || y >= 4) {
                DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], 0);
            }
        }
    }
    dtr_gfx_clip_reset(gfx);
    DTR_PASS();
}

/*
 * Scaled text against a model: the text at scale 1, each of its pixels made
 * a block, cut by the clip rectangle and by the fill pattern as a filled
 * rectangle is.
 */
static void test_gfx_print_scaled_matches_model(void)
{
    enum { TXT_W = 160, TXT_H = 96 };
    static const int32_t SCALES[] = {2, 3, 4, 5, 7, 16};
    static const char    TEXT[]   = "Ag#\nq1";
    dtr_graphics_t      *gfx      = dtr_gfx_create(TXT_W, TXT_H);
    dtr_graphics_t      *one      = dtr_gfx_create(TXT_W, TXT_H);
    dtr_graphics_t      *fill     = dtr_gfx_create(TXT_W, TXT_H);

    DTR_ASSERT(gfx != NULL && one != NULL && fill != NULL);
    for (int32_t size = 0; size < DTR_FONT_SIZE_COUNT; ++size) {
        dtr_gfx_font_size(gfx, (dtr_font_size_t)size);
        dtr_gfx_font_size(one, (dtr_font_size_t)size);
        dtr_gfx_cls(one, 0);
        dtr_gfx_print(one, TEXT, 0, 0, 1);

        for (size_t pick = 0; pick < sizeof(SCALES) / sizeof(SCALES[0]); ++pick) {
            int32_t scale = SCALES[pick];

            for (int32_t pass = 0; pass < 6; ++pass) {
                int32_t  pos_x   = (pass == 3) ? -7 : 3;
                int32_t  pos_y   = (pass == 3) ? -5 : 2;
                int32_t  cam_x   = (pass == 1 || pass == 5) ? 5 : 0;
                int32_t  cam_y   = (pass == 1 || pass == 5) ? -3 : 0;
                int32_t  clip_x  = 0;
                int32_t  clip_y  = 0;
                int32_t  clip_w  = TXT_W;
                int32_t  clip_h  = TXT_H;
                uint16_t pattern = (pass == 2 || pass >= 4) ? 0xA5C3u : 0;

                if (pass == 1 || pass == 4) {
                    clip_x = 11;
                    clip_y = 6;
                    clip_w = 57;
                    clip_h = 31;
                }
                dtr_gfx_clip(gfx, clip_x, clip_y, clip_w, clip_h);
                dtr_gfx_camera(gfx, cam_x, cam_y);
                dtr_gfx_fillp(gfx, 0);
                dtr_gfx_clip_reset(gfx);
                dtr_gfx_cls(gfx, 13);
                dtr_gfx_clip(gfx, clip_x, clip_y, clip_w, clip_h);
                dtr_gfx_fillp(gfx, pattern);
                dtr_gfx_print_scaled(gfx, TEXT, pos_x, pos_y, 7, scale);

                // Where the pattern lets a pixel through
                dtr_gfx_cls(fill, 0);
                dtr_gfx_fillp(fill, pattern);
                dtr_gfx_rectfill(fill, 0, 0, TXT_W - 1, TXT_H - 1, 1);

                for (int32_t scr_y = 0; scr_y < TXT_H; ++scr_y) {
                    for (int32_t scr_x = 0; scr_x < TXT_W; ++scr_x) {
                        int32_t off_x = scr_x + cam_x - pos_x;
                        int32_t off_y = scr_y + cam_y - pos_y;
                        uint8_t want  = 13;

                        if (off_x >= 0 && off_y >= 0 && off_x / scale < TXT_W &&
                            off_y / scale < TXT_H && scr_x >= clip_x && scr_x < clip_x + clip_w &&
                            scr_y >= clip_y && scr_y < clip_y + clip_h &&
                            one->framebuffer[((off_y / scale) * TXT_W) + (off_x / scale)] != 0 &&
                            fill->framebuffer[(scr_y * TXT_W) + scr_x] != 0) {
                            want = 7;
                        }
                        DTR_ASSERT_EQ_INT(gfx->framebuffer[(scr_y * TXT_W) + scr_x], want);
                    }
                }
            }
        }
    }
    dtr_gfx_destroy(fill);
    dtr_gfx_destroy(one);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

DTR_GFX_TEST(test_gfx_print_scaled_custom_font, 32, 32)
{
    // A 2x2 font of one glyph, '!': a diagonal
    uint8_t sheet_data[2 * 2] = {5, 0, 0, 5};

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 2;
    gfx->sheet.height = 2;
    dtr_gfx_font(gfx, 0, 0, 2, 2, '!', 1);

    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, "!!", 1, 1, 9, 2), 12);
    for (int32_t y = 0; y < 32; ++y) {
        for (int32_t x = 0; x < 32; ++x) {
            int32_t gx   = x - 1;
            int32_t gy   = y - 1;
            bool    lit  = false;
            int32_t cell = gx >= 0 ? gx % 6 : -1;

            // Glyphs at 1 and 7, each 4x4 with a 2-pixel gap after it
            if (gx >= 0 && gx < 12 && gy >= 0 && gy < 4 && cell < 4) {
                lit = (cell / 2) == (gy / 2);
            }
            DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 32) + x], lit ? 9 : 0);
        }
    }

    // A cart may set a huge cell: the sizes saturate rather than overflow,
    // and only the rows inside the clip are visited
    dtr_gfx_font(gfx, 0, 0, 200000000, 2, '!', 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, "!", 0, 0, 9, 16), INT32_MAX);
    dtr_gfx_font(gfx, 0, 0, 2, 100000000, '!', 1);
    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, "!\n!", 0, 0, 9, 16), 48);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[0], 9);
    DTR_ASSERT_EQ_INT(gfx->cursor_y, 1600000000);

    dtr_gfx_font_reset(gfx);
    gfx->sheet.pixels = NULL;
    DTR_PASS();
}

// Found by fuzz_graphics: a huge cell put a later glyph's place past int32, back onto the sheet
DTR_GFX_TEST(test_gfx_custom_font_far_glyph, 32, 32)
{
    uint8_t sheet_data[2 * 2] = {5, 5, 5, 5};

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 2;
    gfx->sheet.height = 2;

    // One glyph to a row: the fifth is 4 * 2^30 rows down, where the sheet has nothing
    dtr_gfx_font(gfx, 0, 0, 2, 1 << 30, '!', 8);
    dtr_gfx_cls(gfx, 0);
    (void)dtr_gfx_print(gfx, "%", 0, 0, 9);
    for (int32_t idx = 0; idx < 32 * 32; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[idx], 0);
    }
    // The first one is on the sheet
    (void)dtr_gfx_print(gfx, "!", 0, 0, 9);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[0], 9);

    // As far left of the sheet as there is: a row there holds more glyphs than int32 counts
    dtr_gfx_font(gfx, INT32_MIN, 0, 1, 1, '!', 8);
    DTR_ASSERT_EQ_INT(gfx->custom_font.cols, INT32_MAX);
    dtr_gfx_cls(gfx, 0);
    (void)dtr_gfx_print(gfx, "!%", 0, 0, 9);
    for (int32_t idx = 0; idx < 32 * 32; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[idx], 0);
    }

    dtr_gfx_font_reset(gfx);
    gfx->sheet.pixels = NULL;
    DTR_PASS();
}

/** Each built-in size: its cells, the gap after each, its glyph rows and how italic moves them */
typedef struct test_face {
    const char     *name;
    dtr_font_size_t size;
    int32_t         cell_w;
    int32_t         cell_h;
    int32_t         gap;
    const uint16_t *rows;
    const uint16_t *bold;
    int32_t         upright;
    int32_t         back;
} test_face_t;

#define TEST_FACE(name, size, prefix)                                                              \
    {name,                                                                                         \
     size,                                                                                         \
     prefix##_W,                                                                                   \
     prefix##_H,                                                                                   \
     0,                                                                                            \
     &prefix##_DATA[0][0],                                                                         \
     &prefix##_BOLD[0][0],                                                                         \
     prefix##_UPRIGHT,                                                                             \
     prefix##_BACK}

static const test_face_t TEST_FACES[DTR_FONT_SIZE_COUNT] = {
    {"xs", DTR_FONT_SIZE_XS, DTR_FONT_W, DTR_FONT_H, 1, &DTR_FONT_DATA[0][0], NULL, 0, 0},
    TEST_FACE("sm", DTR_FONT_SIZE_SM, DTR_FONT_SM),
    TEST_FACE("md", DTR_FONT_SIZE_MD, DTR_FONT_MD),
    TEST_FACE("lg", DTR_FONT_SIZE_LG, DTR_FONT_LG),
    TEST_FACE("xl", DTR_FONT_SIZE_XL, DTR_FONT_XL),
};

/** Whether the face's glyph for chr has the pixel at x, y of its cell */
static bool prv_face_pixel(const test_face_t *face, char chr, int32_t x, int32_t y)
{
    uint16_t row = face->rows[((chr - DTR_FONT_FIRST) * face->cell_h) + y];

    return (row & (1U << (face->cell_w - 1 - x))) != 0;
}

/** The same for the face in a style, at any x: false outside the cell */
static bool prv_styled_pixel(const test_face_t *face, char chr, int32_t x, int32_t y, uint8_t style)
{
    test_face_t styled = *face;

    if ((style & DTR_FONT_STYLE_BOLD) != 0) {
        styled.rows = face->bold;
    }
    if ((style & DTR_FONT_STYLE_ITALIC) != 0 && chr != DTR_FONT_CORGI) {
        x -= y < face->upright ? 1 : 0;
        x += y >= face->back ? 1 : 0;
    }
    return x >= 0 && x < face->cell_w && y >= 0 && y < face->cell_h &&
           prv_face_pixel(&styled, chr, x, y);
}

// Bold is drawn apart, and italic is either one slanted within its cells
DTR_GFX_TEST(test_gfx_font_styles, 64, 48)
{
    static const char *const NAMES[] = {"regular", "bold", "italic", "bold italic"};
    uint8_t                  style;

    for (uint8_t i = 0; i < 4; ++i) {
        style = 9;
        DTR_ASSERT(dtr_gfx_font_style_from_name(NAMES[i], &style));
        DTR_ASSERT_EQ_INT(style, i);
    }
    DTR_ASSERT_EQ_INT(DTR_FONT_STYLE_BOLD, 1);
    DTR_ASSERT_EQ_INT(DTR_FONT_STYLE_ITALIC, 2);
    DTR_ASSERT(!dtr_gfx_font_style_from_name("italic bold", &style));
    DTR_ASSERT(!dtr_gfx_font_style_from_name("", &style));
    DTR_ASSERT(!dtr_gfx_font_style_from_name(NULL, &style));
    DTR_ASSERT_EQ_INT(gfx->font_style, 0);

    // xs has no room for a style, and stays plain
    DTR_ASSERT(!dtr_gfx_font_has_styles(DTR_FONT_SIZE_XS));
    DTR_ASSERT(!dtr_gfx_font_has_styles(DTR_FONT_SIZE_COUNT));
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_XS);
    dtr_gfx_font_style(gfx, DTR_FONT_STYLE_BOLD);
    DTR_ASSERT_EQ_INT(gfx->font_style, 0);

    for (int32_t i = DTR_FONT_SIZE_SM; i < DTR_FONT_SIZE_COUNT; ++i) {
        const test_face_t *face = &TEST_FACES[i];

        DTR_ASSERT(dtr_gfx_font_has_styles(face->size));
        for (style = 1; style < 4; ++style) {
            dtr_gfx_font_size(gfx, face->size);
            dtr_gfx_font_style(gfx, style);
            DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "A&"), face->cell_w * 2);
            for (int32_t chr = DTR_FONT_FIRST; chr <= DTR_FONT_LAST; ++chr) {
                char    text[] = {(char)chr, '\0'};
                int32_t drawn  = 0;
                int32_t plain  = 0;

                dtr_gfx_cls(gfx, 0);
                DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, text, 5, 4, 7), face->cell_w);
                for (int32_t y = 0; y < 48; ++y) {
                    for (int32_t x = 0; x < 64; ++x) {
                        bool want = prv_styled_pixel(face, (char)chr, x - 5, y - 4, style);

                        DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], want ? 7 : 0);
                        drawn += want ? 1 : 0;
                        plain += prv_styled_pixel(
                                     face, (char)chr, x - 5, y - 4, style & DTR_FONT_STYLE_BOLD) ?
                                     1 :
                                     0;
                    }
                }
                // The slant loses no pixel
                DTR_ASSERT_EQ_INT(drawn, plain);
            }
        }
    }

    // Seen for what they are: the top of the "I" in sm, and its stem
    {
        static const uint8_t BOLD[][6]   = {{7, 7, 7, 7, 0, 0}, {0, 7, 7, 0, 0, 0}};
        static const uint8_t ITALIC[][6] = {{0, 0, 7, 7, 7, 0}, {0, 0, 7, 0, 0, 0}};

        dtr_gfx_font_size(gfx, DTR_FONT_SIZE_SM);
        dtr_gfx_font_style(gfx, DTR_FONT_STYLE_BOLD);
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print(gfx, "I", 0, 0, 7);
        DTR_ASSERT(memcmp(&gfx->framebuffer[64], BOLD[0], 6) == 0);
        DTR_ASSERT(memcmp(&gfx->framebuffer[64 * 5], BOLD[1], 6) == 0);
        dtr_gfx_font_style(gfx, DTR_FONT_STYLE_ITALIC);
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print(gfx, "I", 0, 0, 7);
        DTR_ASSERT(memcmp(&gfx->framebuffer[64], ITALIC[0], 6) == 0);
        DTR_ASSERT(memcmp(&gfx->framebuffer[64 * 5], ITALIC[1], 6) == 0);
    }

    // At a scale, each pixel of the styled letter is a block; wrapped text is styled too
    {
        uint8_t one[64 * 48];

        dtr_gfx_font_style(gfx, DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print(gfx, "Hg", 0, 0, 7);
        memcpy(one, gfx->framebuffer, sizeof(one));
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print_scaled(gfx, "Hg", 0, 0, 7, 2);
        for (int32_t y = 0; y < DTR_FONT_SM_H * 2; ++y) {
            for (int32_t x = 0; x < DTR_FONT_SM_W * 4; ++x) {
                DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], one[((y / 2) * 64) + (x / 2)]);
            }
        }
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print_wrapped(gfx, "Hg", 0, 0, 64, 7);
        DTR_ASSERT(memcmp(one, gfx->framebuffer, sizeof(one)) == 0);
    }

    // Within a clip, through a fill pattern and with the camera moved, the pixels that are
    // drawn are those of the whole text
    {
        uint8_t whole[64 * 48];
        int32_t shown = 0;

        dtr_gfx_font_size(gfx, DTR_FONT_SIZE_LG);
        dtr_gfx_font_style(gfx, DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print(gfx, "Wag", 10, 10, 7);
        memcpy(whole, gfx->framebuffer, sizeof(whole));
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_camera(gfx, 3, 2);
        dtr_gfx_clip(gfx, 13, 12, 17, 9);
        dtr_gfx_fillp(gfx, 0x5A5A);
        dtr_gfx_print(gfx, "Wag", 13, 12, 7);
        dtr_gfx_fillp(gfx, 0);
        dtr_gfx_camera(gfx, 0, 0);
        dtr_gfx_clip_reset(gfx);
        for (int32_t y = 0; y < 48; ++y) {
            for (int32_t x = 0; x < 64; ++x) {
                bool inside = x >= 13 && x < 30 && y >= 12 && y < 21;
                bool lit    = (0x5A5A & (1 << (((y & 3) * 4) + (x & 3)))) != 0;
                int  want   = inside && lit ? whole[(y * 64) + x] : 0;

                DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], want);
                shown += want != 0 ? 1 : 0;
            }
        }
        DTR_ASSERT(shown > 0);
    }

    // A font from the sprite sheet has no styles: it is drawn as it is on the sheet
    {
        uint8_t sheet_data[2 * 2] = {5, 0, 0, 5};

        gfx->sheet.pixels = sheet_data;
        gfx->sheet.width  = 2;
        gfx->sheet.height = 2;
        dtr_gfx_font(gfx, 0, 0, 2, 2, '!', 1);
        DTR_ASSERT_EQ_INT(gfx->font_style, DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print(gfx, "!", 0, 0, 7);
        DTR_ASSERT_EQ_INT(gfx->framebuffer[0], 7);
        DTR_ASSERT_EQ_INT(gfx->framebuffer[1], 0);
        DTR_ASSERT_EQ_INT(gfx->framebuffer[64], 0);
        DTR_ASSERT_EQ_INT(gfx->framebuffer[65], 7);
        gfx->sheet.pixels = NULL;
        gfx->sheet.width  = 0;
        gfx->sheet.height = 0;
    }

    // A size alone is plain, and so is a reset; other bits are no style
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_SM);
    DTR_ASSERT_EQ_INT(gfx->font_style, 0);
    dtr_gfx_font_style(gfx, 0xFF);
    DTR_ASSERT_EQ_INT(gfx->font_style, DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
    dtr_gfx_reset(gfx);
    DTR_ASSERT_EQ_INT(gfx->font_style, 0);
    DTR_PASS();
}

/** A size of mavee, whose glyphs have their own widths, in regular or in bold */
typedef struct test_var_face {
    dtr_font_size_t size;
    uint8_t         style;
    const uint16_t *rows;
    const uint8_t  *advance;
    int32_t         cell_w;
    int32_t         cell_h;
    int32_t         gap;
    int32_t         upright;
    int32_t         back;
} test_var_face_t;

#define TEST_VAR_FACE(size, style, prefix, rows, advance)                                          \
    {size,                                                                                         \
     style,                                                                                        \
     &prefix##_##rows[0][0],                                                                       \
     prefix##_##advance,                                                                           \
     prefix##_W,                                                                                   \
     prefix##_H,                                                                                   \
     prefix##_GAP,                                                                                 \
     prefix##_UPRIGHT,                                                                             \
     prefix##_BACK}

static const test_var_face_t TEST_VAR_FACES[] = {
    TEST_VAR_FACE(DTR_FONT_SIZE_SM, 0, DTR_FONT_VAR_SM, DATA, ADVANCE),
    TEST_VAR_FACE(DTR_FONT_SIZE_SM, DTR_FONT_STYLE_BOLD, DTR_FONT_VAR_SM, BOLD, BOLD_ADVANCE),
    TEST_VAR_FACE(DTR_FONT_SIZE_MD, 0, DTR_FONT_VAR_MD, DATA, ADVANCE),
    TEST_VAR_FACE(DTR_FONT_SIZE_MD, DTR_FONT_STYLE_BOLD, DTR_FONT_VAR_MD, BOLD, BOLD_ADVANCE),
    TEST_VAR_FACE(DTR_FONT_SIZE_LG, 0, DTR_FONT_VAR_LG, DATA, ADVANCE),
    TEST_VAR_FACE(DTR_FONT_SIZE_LG, DTR_FONT_STYLE_BOLD, DTR_FONT_VAR_LG, BOLD, BOLD_ADVANCE),
    TEST_VAR_FACE(DTR_FONT_SIZE_XL, 0, DTR_FONT_VAR_XL, DATA, ADVANCE),
    TEST_VAR_FACE(DTR_FONT_SIZE_XL, DTR_FONT_STYLE_BOLD, DTR_FONT_VAR_XL, BOLD, BOLD_ADVANCE),
};

/** Whether a line of text printed at 0, 0 has the pixel at x, y */
static bool
prv_var_pixel(const test_var_face_t *face, const char *str, int32_t x, int32_t y, bool italic)
{
    for (const char *ptr = str; *ptr != '\0'; ++ptr) {
        const int32_t glyph = *ptr - DTR_FONT_FIRST;
        int32_t       col   = x;

        if (italic && *ptr != DTR_FONT_CORGI) {
            col -= y < face->upright ? 1 : 0;
            col += y >= face->back ? 1 : 0;
        }
        if (col >= 0 && col < face->cell_w && y >= 0 && y < face->cell_h &&
            (face->rows[(glyph * face->cell_h) + y] & (1U << (face->cell_w - 1 - col))) != 0) {
            return true;
        }
        x -= face->advance[glyph];
    }
    return false;
}

// Text is read by character. One that the built-in font does not have is a box, never slanted
DTR_GFX_TEST(test_gfx_text_past_ascii, 64, 48)
{
    // Of two, three and four bytes, and a byte that is no character
    static const char *const TEXTS[] = {"\xC3\xA9", "\xE3\x81\x8B", "\xF0\x9F\x98\x80", "\xFF"};

    for (int32_t i = 0; i < DTR_FONT_SIZE_COUNT; ++i) {
        const test_face_t *face = &TEST_FACES[i];
        const uint16_t    *rows = &face->rows[(ptrdiff_t)DTR_FONT_COUNT * face->cell_h];
        int32_t            step;

        dtr_gfx_font_size(gfx, face->size);
        step = dtr_gfx_text_width(gfx, "HH") - dtr_gfx_text_width(gfx, "H");
        for (int32_t txt = 0; txt < 8; ++txt) {
            int32_t drawn = 0;

            // The second time in italic, which xs does not have
            dtr_gfx_font_style(gfx, txt < 4 ? 0 : DTR_FONT_STYLE_ITALIC);
            dtr_gfx_cls(gfx, 0);
            DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, TEXTS[txt % 4], 5, 4, 7), step);
            DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, TEXTS[txt % 4]), face->cell_w);
            for (int32_t y = 0; y < 48; ++y) {
                for (int32_t x = 0; x < 64; ++x) {
                    int32_t col = x - 5;
                    int32_t row = y - 4;
                    bool want = col >= 0 && col < face->cell_w && row >= 0 && row < face->cell_h &&
                                (rows[row] & (1U << (face->cell_w - 1 - col))) != 0;

                    DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], want ? 7 : 0);
                    drawn += want ? 1 : 0;
                }
            }
            DTR_ASSERT(drawn > 10);
        }
    }
    DTR_PASS();
}

#if DEV_BUILD
/** Whether a screen has just a shape in color 7, with its top left corner at x, y, `scale` large */
static bool prv_only_shape(const dtr_graphics_t *gfx,
                           const dtr_stand_in_t *shape,
                           int32_t               x,
                           int32_t               y,
                           int32_t               scale)
{
    for (int32_t idx = 0; idx < gfx->width * gfx->height; ++idx) {
        int32_t col  = (idx % gfx->width) - x;
        int32_t row  = (idx / gfx->width) - y;
        bool    want = col >= 0 && col < shape->width * scale && row >= 0 &&
                       row < shape->height * scale &&
                       (shape->rows[row / scale] & (1U << (shape->width - 1 - (col / scale)))) != 0;

        if (gfx->framebuffer[idx] != (want ? 7 : 0)) {
            return false;
        }
    }
    return true;
}

// The editor's text shows a letter past ASCII in place of the box, on the font's baseline
DTR_GFX_TEST(test_gfx_stand_in, 64, 48)
{
    static const char ZHE[] = "\xD0\x96";
    // Where the shape is in the cells of sm, md, lg and xl
    static const int32_t LEFT[] = {0, 1, 1, 2};
    static const int32_t TOP[]  = {0, 4, 5, 9};
    dtr_stand_in_t       zhe;
    dtr_stand_in_t       box;
    uint8_t              want[64 * 48];

    // The first and the last of them, and characters with none
    DTR_ASSERT(dtr_gfx_stand_in(0xA0, &zhe));
    DTR_ASSERT(dtr_gfx_stand_in(0xFFFD, &zhe));
    DTR_ASSERT(!dtr_gfx_stand_in('A', &zhe));
    DTR_ASSERT(!dtr_gfx_stand_in(0x4E00, &zhe));
    DTR_ASSERT(!dtr_gfx_stand_in(0x1F600, &zhe));
    // A kana's is of another size, too wide for the text: a list of letters has it
    DTR_ASSERT(dtr_gfx_stand_in(0x304B, &zhe));
    DTR_ASSERT_EQ_INT((zhe.width * 100) + zhe.height, 1213);
    DTR_ASSERT(!dtr_gfx_stand_in(0x3000, &zhe));
    DTR_ASSERT(!dtr_gfx_stand_in(0x3100, &zhe));
    DTR_ASSERT(dtr_gfx_stand_in(0x416, &zhe));

    // A game's text has the box
    box = (dtr_stand_in_t){&DTR_FONT_SM_DATA[DTR_FONT_COUNT][0], DTR_FONT_SM_W, DTR_FONT_SM_H, 7};
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_SM);
    (void)dtr_gfx_print(gfx, ZHE, 5, 4, 7);
    DTR_ASSERT(prv_only_shape(gfx, &box, 5, 4, 1));

    gfx->stand_in = true;
    for (int32_t i = 0; i < 4; ++i) {
        const test_face_t *face = &TEST_FACES[i + 1];

        dtr_gfx_font_size(gfx, face->size);
        for (int32_t scale = 1; scale <= 2; ++scale) {
            // The second time in bold and italic, where it is the same
            dtr_gfx_font_style(gfx, scale == 1 ? 0 : DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
            dtr_gfx_cls(gfx, 0);
            DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, ZHE, 5, 4, 7, scale), face->cell_w * scale);
            DTR_ASSERT(
                prv_only_shape(gfx, &zhe, 5 + (LEFT[i] * scale), 4 + (TOP[i] * scale), scale));
        }
    }

    // The box where it does not fit, in a font with a width for each letter, and for a character
    // that has no shape
    for (int32_t i = 0; i < 3; ++i) {
        const char *text = i == 2 ? "\xE4\xB8\x80" : ZHE;

        dtr_gfx_font_size(gfx, i == 0 ? DTR_FONT_SIZE_XS : DTR_FONT_SIZE_SM);
        if (i == 1) {
            dtr_gfx_font_family(gfx, DTR_FONT_FAMILY_MAVEE);
        }
        gfx->stand_in = false;
        dtr_gfx_cls(gfx, 0);
        (void)dtr_gfx_print(gfx, text, 5, 4, 7);
        memcpy(want, gfx->framebuffer, sizeof(want));
        gfx->stand_in = true;
        dtr_gfx_cls(gfx, 0);
        (void)dtr_gfx_print(gfx, text, 5, 4, 7);
        DTR_ASSERT(memcmp(want, gfx->framebuffer, sizeof(want)) == 0);
    }

    // The layer over the project's content has them too
    DTR_ASSERT(dtr_gfx_overlay(gfx)->stand_in);
    DTR_PASS();
}
#endif

// Lines break between characters, never inside one, and not at a no-break space
DTR_GFX_TEST(test_gfx_wrap_past_ascii, 64, 48)
{
    // Three of three bytes each, on a line with room for two
    static const char KANA[] = "\xE3\x81\x8B\xE3\x81\x8B\xE3\x81\x8B";
    uint8_t           want[64 * 48];

    DTR_ASSERT_EQ_INT(dtr_gfx_text_wrap_height(gfx, KANA, 9), DTR_FONT_H * 2);
    dtr_gfx_cls(gfx, 0);
    (void)dtr_gfx_print(gfx, "\xE3\x81\x8B\xE3\x81\x8B\n\xE3\x81\x8B", 3, 2, 7);
    memcpy(want, gfx->framebuffer, sizeof(want));
    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print_wrapped(gfx, KANA, 3, 2, 9, 7), DTR_FONT_H * 2);
    DTR_ASSERT(memcmp(want, gfx->framebuffer, sizeof(want)) == 0);

    // "aa bb" on a line for four letters: a space breaks it before "bb", a no-break one after
    // as many letters as fit
    dtr_gfx_cls(gfx, 0);
    (void)dtr_gfx_print(gfx, "aa\nbb", 3, 2, 7);
    memcpy(want, gfx->framebuffer, sizeof(want));
    dtr_gfx_cls(gfx, 0);
    (void)dtr_gfx_print_wrapped(gfx, "aa bb", 3, 2, 19, 7);
    DTR_ASSERT(memcmp(want, gfx->framebuffer, sizeof(want)) == 0);
    dtr_gfx_cls(gfx, 0);
    (void)dtr_gfx_print(gfx, "aa b\nb", 3, 2, 7);
    memcpy(want, gfx->framebuffer, sizeof(want));
    dtr_gfx_cls(gfx, 0);
    (void)dtr_gfx_print_wrapped(gfx,
                                "aa\xC2\xA0"
                                "bb",
                                3,
                                2,
                                19,
                                7);
    DTR_ASSERT(memcmp(want, gfx->framebuffer, sizeof(want)) == 0);
    DTR_PASS();
}

// A grid on the sprite sheet may start at any character: here the Russian ones from U+0410
DTR_GFX_TEST(test_gfx_custom_font_past_ascii, 32, 32)
{
    // Two glyphs of 2x2: empty, and full
    uint8_t sheet_data[4 * 2] = {0, 0, 5, 5, 0, 0, 5, 5};
    int32_t lit               = 0;

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 4;
    gfx->sheet.height = 2;
    dtr_gfx_font(gfx, 0, 0, 2, 2, 0x410, 2);

    // U+0411, then what the grid does not have: U+0412, a letter, and a byte that is no
    // character. Each takes a cell
    dtr_gfx_cls(gfx, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, "\xD0\x91\xD0\x92!\xFF", 1, 1, 9), 4 * 3);
    for (int32_t idx = 0; idx < 32 * 32; ++idx) {
        lit += gfx->framebuffer[idx] == 9 ? 1 : 0;
    }
    DTR_ASSERT_EQ_INT(lit, 4);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[33], 9);

    dtr_gfx_font_reset(gfx);
    gfx->sheet.pixels = NULL;
    DTR_PASS();
}

// mavee: each glyph as wide as it is, in the same engine calls
DTR_GFX_TEST(test_gfx_font_variable, 64, 48)
{
    // The corgi sits up among slanted letters
    static const char TEXT[] = "jWi'lm\x7fg";
    dtr_font_family_t family = DTR_FONT_FAMILY_COUNT;

    // The names
    DTR_ASSERT(dtr_gfx_font_family_from_name("mavee", &family));
    DTR_ASSERT_EQ_INT(family, DTR_FONT_FAMILY_MAVEE);
    DTR_ASSERT(dtr_gfx_font_family_from_name("mavee mono", &family));
    DTR_ASSERT_EQ_INT(family, DTR_FONT_FAMILY_MAVEE_MONO);
    DTR_ASSERT(!dtr_gfx_font_family_from_name("Mavee", &family));
    DTR_ASSERT(!dtr_gfx_font_family_from_name("", &family));
    DTR_ASSERT(!dtr_gfx_font_family_from_name(NULL, &family));

    // Each size but xs
    for (int32_t i = 0; i < DTR_FONT_SIZE_COUNT; ++i) {
        DTR_ASSERT(dtr_gfx_font_family_has(DTR_FONT_FAMILY_MAVEE_MONO, (dtr_font_size_t)i));
        DTR_ASSERT(dtr_gfx_font_family_has(DTR_FONT_FAMILY_MAVEE, (dtr_font_size_t)i) ==
                   (i != DTR_FONT_SIZE_XS));
    }
    DTR_ASSERT(!dtr_gfx_font_family_has(DTR_FONT_FAMILY_MAVEE, DTR_FONT_SIZE_COUNT));
    DTR_ASSERT(!dtr_gfx_font_family_has(DTR_FONT_FAMILY_MAVEE, (dtr_font_size_t)-1));

    // Only the sizes that are drawn; mavee mono is the default, and what a size goes back to
    DTR_ASSERT_EQ_INT(gfx->font_family, DTR_FONT_FAMILY_MAVEE_MONO);
    DTR_ASSERT(!dtr_gfx_font_family(gfx, DTR_FONT_FAMILY_MAVEE));
    DTR_ASSERT(!dtr_gfx_font_family(gfx, DTR_FONT_FAMILY_COUNT));
    DTR_ASSERT(!dtr_gfx_font_family(gfx, (dtr_font_family_t)-1));
    DTR_ASSERT_EQ_INT(gfx->font_family, DTR_FONT_FAMILY_MAVEE_MONO);
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_MD);
    DTR_ASSERT(dtr_gfx_font_family(gfx, DTR_FONT_FAMILY_MAVEE));
    DTR_ASSERT(dtr_gfx_font_family(gfx, DTR_FONT_FAMILY_MAVEE_MONO));
    DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "i"), DTR_FONT_MD_W);
    DTR_ASSERT(dtr_gfx_font_family(gfx, DTR_FONT_FAMILY_MAVEE));
    DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "i"), 1);
    dtr_gfx_font_size(gfx, DTR_FONT_SIZE_MD);
    DTR_ASSERT_EQ_INT(gfx->font_family, DTR_FONT_FAMILY_MAVEE_MONO);

    for (size_t i = 0; i < sizeof(TEST_VAR_FACES) / sizeof(TEST_VAR_FACES[0]); ++i) {
        const test_var_face_t *face  = &TEST_VAR_FACES[i];
        int32_t                total = 0;

        for (const char *ptr = TEXT; *ptr != '\0'; ++ptr) {
            total += face->advance[*ptr - DTR_FONT_FIRST];
        }
        dtr_gfx_font_size(gfx, face->size);
        DTR_ASSERT(dtr_gfx_font_family(gfx, DTR_FONT_FAMILY_MAVEE));
        // A number takes the same room in bold, and a letter its own
        {
            const int32_t number = dtr_gfx_text_width(gfx, "0123456789");
            const int32_t letter = dtr_gfx_text_width(gfx, "i");

            dtr_gfx_font_style(gfx, face->style);
            DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "0123456789"), number);
            DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "i"), letter + (face->style != 0 ? 1 : 0));
        }

        // Measured by the glyphs, with no gap after the last of a line
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, TEXT), total - face->gap);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "i\njWi'lm\x7fg\ni"), total - face->gap);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, ""), 0);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "i\nW"), face->cell_h * 2);
        DTR_ASSERT(dtr_gfx_text_width(gfx, "i") < dtr_gfx_text_width(gfx, "n"));
        DTR_ASSERT(dtr_gfx_text_width(gfx, "n") < dtr_gfx_text_width(gfx, "m"));
        // Digits keep in step; a control character is a space, and a byte that is no character
        // is the box, as wide as an H
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "1111"), dtr_gfx_text_width(gfx, "0482"));
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "n\t\x80\xff\x1fn"),
                          dtr_gfx_text_width(gfx, "n HH n"));

        // Every pixel, upright and slanted, at each edge of the screen and at a scale. What
        // reaches out of the screen is cut off, and italic may reach out at the left by one
        for (int32_t slant = 0; slant <= DTR_FONT_STYLE_ITALIC; slant += DTR_FONT_STYLE_ITALIC) {
            for (int32_t scale = 1; scale <= 3; ++scale) {
                for (int32_t org = -total * scale - 2; org <= 66; ++org) {
                    const int32_t top = org % 5;

                    dtr_gfx_font_style(gfx, (uint8_t)(face->style | slant));
                    dtr_gfx_cls(gfx, 0);
                    DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, TEXT, org, top, 7, scale),
                                      total * scale);
                    DTR_ASSERT_EQ_INT(gfx->cursor_x, org + (total * scale));
                    for (int32_t y = 0; y < 48; ++y) {
                        for (int32_t x = 0; x < 64; ++x) {
                            // Rounded down, left of the text and above it too
                            int32_t tx   = ((x - org + (1000 * scale)) / scale) - 1000;
                            int32_t ty   = ((y - top + (1000 * scale)) / scale) - 1000;
                            bool    want = prv_var_pixel(face, TEXT, tx, ty, slant != 0);

                            if (gfx->framebuffer[(y * 64) + x] != (want ? 7 : 0)) {
                                DTR_ASSERT_EQ_INT((y * 64) + x, -1);
                            }
                        }
                    }
                }
            }
        }
        dtr_gfx_font_style(gfx, face->style);

        // Wrapped in exactly the room that two words take, and a pixel less
        {
            uint8_t       wrapped[64 * 48];
            const int32_t room = dtr_gfx_text_width(gfx, "ill mi");

            DTR_ASSERT_EQ_INT(dtr_gfx_text_wrap_height(gfx, "ill mi", room), face->cell_h);
            DTR_ASSERT_EQ_INT(dtr_gfx_text_wrap_height(gfx, "ill mi", room - 1), face->cell_h * 2);
            dtr_gfx_cls(gfx, 0);
            DTR_ASSERT_EQ_INT(dtr_gfx_print_wrapped(gfx, "ill mi", 3, 2, room - 1, 7),
                              face->cell_h * 2);
            memcpy(wrapped, gfx->framebuffer, sizeof(wrapped));
            dtr_gfx_cls(gfx, 0);
            dtr_gfx_print(gfx, "ill\nmi", 3, 2, 7);
            DTR_ASSERT(memcmp(wrapped, gfx->framebuffer, sizeof(wrapped)) == 0);

            // On one line it is the same text as printed at once
            dtr_gfx_cls(gfx, 0);
            dtr_gfx_print_wrapped(gfx, "ill mi", 3, 2, room, 7);
            memcpy(wrapped, gfx->framebuffer, sizeof(wrapped));
            dtr_gfx_cls(gfx, 0);
            dtr_gfx_print(gfx, "ill mi", 3, 2, 7);
            DTR_ASSERT(memcmp(wrapped, gfx->framebuffer, sizeof(wrapped)) == 0);

            // A word with no room is broken where its own letters no longer fit
            DTR_ASSERT_EQ_INT(dtr_gfx_text_wrap_height(gfx, "iiim", dtr_gfx_text_width(gfx, "iii")),
                              face->cell_h * 2);
        }
    }

    // A font from the sheet goes by its own cells, whatever the family
    {
        uint8_t sheet_data[2 * 2] = {5, 5, 5, 5};

        gfx->sheet.pixels = sheet_data;
        gfx->sheet.width  = 2;
        gfx->sheet.height = 2;
        dtr_gfx_font(gfx, 0, 0, 2, 2, '!', 1);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "!i!"), 8);
        DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, "!i!", 0, 0, 7), 9);
        gfx->sheet.pixels = NULL;
    }
    dtr_gfx_reset(gfx);
    DTR_ASSERT_EQ_INT(gfx->font_family, DTR_FONT_FAMILY_MAVEE_MONO);
}

DTR_GFX_TEST(test_gfx_font_sizes, 64, 48)
{
    dtr_font_size_t size;

    // The names
    for (int32_t i = 0; i < DTR_FONT_SIZE_COUNT; ++i) {
        size = DTR_FONT_SIZE_COUNT;
        DTR_ASSERT(dtr_gfx_font_size_from_name(TEST_FACES[i].name, &size));
        DTR_ASSERT_EQ_INT(size, TEST_FACES[i].size);
    }
    DTR_ASSERT(!dtr_gfx_font_size_from_name("XL", &size));
    DTR_ASSERT(!dtr_gfx_font_size_from_name("", &size));
    DTR_ASSERT(!dtr_gfx_font_size_from_name("xxl", &size));
    DTR_ASSERT(!dtr_gfx_font_size_from_name(NULL, &size));

    // The default is xs
    DTR_ASSERT_EQ_INT(gfx->font_size, DTR_FONT_SIZE_XS);

    for (int32_t i = 0; i < DTR_FONT_SIZE_COUNT; ++i) {
        const test_face_t *face    = &TEST_FACES[i];
        int32_t            advance = face->cell_w + face->gap;
        int32_t            lit     = 0;

        dtr_gfx_font_size(gfx, face->size);
        DTR_ASSERT_EQ_INT(gfx->font_size, face->size);

        // Every pixel of "A&" at 1, 2 is the glyphs' own, cell after cell
        dtr_gfx_cls(gfx, 0);
        DTR_ASSERT_EQ_INT(dtr_gfx_print(gfx, "A&", 1, 2, 7), advance * 2);
        for (int32_t y = 0; y < 48; ++y) {
            for (int32_t x = 0; x < 64; ++x) {
                int32_t gx   = x - 1;
                int32_t gy   = y - 2;
                bool    want = false;

                if (gy >= 0 && gy < face->cell_h && gx >= 0 && gx < advance * 2 &&
                    gx % advance < face->cell_w) {
                    want = prv_face_pixel(face, gx < advance ? 'A' : '&', gx % advance, gy);
                }
                DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], want ? 7 : 0);
                lit += want ? 1 : 0;
            }
        }
        DTR_ASSERT(lit > 10);

        // Measured in the same cells; a new line is one cell further down
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "A&"), (advance * 2) - face->gap);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "A\nBCD"), (advance * 3) - face->gap);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "A\nB"), face->cell_h * 2);
        dtr_gfx_print(gfx, "A\nB", 0, 0, 7);
        DTR_ASSERT_EQ_INT(gfx->cursor_y, face->cell_h);

        // Wrapped: two words fit side by side only in their full width
        DTR_ASSERT_EQ_INT(dtr_gfx_text_wrap_height(gfx, "ab cd", (advance * 5) - face->gap),
                          face->cell_h);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_wrap_height(gfx, "ab cd", (advance * 5) - face->gap - 1),
                          face->cell_h * 2);

        // Clipped, partly off the screen too
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_clip(gfx, 2, 3, 3, 4);
        dtr_gfx_print(gfx, "@@@@", -2, -1, 7);
        for (int32_t y = 0; y < 48; ++y) {
            for (int32_t x = 0; x < 64; ++x) {
                bool inside = x >= 2 && x < 5 && y >= 3 && y < 7;

                if (!inside) {
                    DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], 0);
                }
            }
        }
        dtr_gfx_clip_reset(gfx);
    }

    // At a scale, each pixel of the size is a block
    {
        uint8_t one[64 * 48];

        dtr_gfx_font_size(gfx, DTR_FONT_SIZE_SM);
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_print(gfx, "Hg", 0, 0, 7);
        memcpy(one, gfx->framebuffer, sizeof(one));
        dtr_gfx_cls(gfx, 0);
        DTR_ASSERT_EQ_INT(dtr_gfx_print_scaled(gfx, "Hg", 0, 0, 7, 2), DTR_FONT_SM_W * 4);
        for (int32_t y = 0; y < DTR_FONT_SM_H * 2; ++y) {
            for (int32_t x = 0; x < DTR_FONT_SM_W * 4; ++x) {
                DTR_ASSERT_EQ_INT(gfx->framebuffer[(y * 64) + x], one[((y / 2) * 64) + (x / 2)]);
            }
        }
    }

    // A custom font is used in place of the size until a size is set again
    {
        uint8_t sheet_data[2 * 2] = {5, 5, 5, 5};

        gfx->sheet.pixels = sheet_data;
        gfx->sheet.width  = 2;
        gfx->sheet.height = 2;
        dtr_gfx_font_size(gfx, DTR_FONT_SIZE_LG);
        dtr_gfx_font(gfx, 0, 0, 2, 2, '!', 1);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "!"), 2);
        DTR_ASSERT_EQ_INT(gfx->font_size, DTR_FONT_SIZE_LG);
        dtr_gfx_font_size(gfx, DTR_FONT_SIZE_MD);
        DTR_ASSERT(!gfx->custom_font.active);
        DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "!"), DTR_FONT_MD_H);

        // Reset is xs, and a size out of range is xs
        dtr_gfx_font(gfx, 0, 0, 2, 2, '!', 1);
        dtr_gfx_font_reset(gfx);
        DTR_ASSERT(!gfx->custom_font.active);
        DTR_ASSERT_EQ_INT(gfx->font_size, DTR_FONT_SIZE_XS);
        dtr_gfx_font_size(gfx, DTR_FONT_SIZE_XL);
        dtr_gfx_font_size(gfx, DTR_FONT_SIZE_COUNT);
        DTR_ASSERT_EQ_INT(gfx->font_size, DTR_FONT_SIZE_XS);
        dtr_gfx_font_size(gfx, (dtr_font_size_t)-1);
        DTR_ASSERT_EQ_INT(gfx->font_size, DTR_FONT_SIZE_XS);

        // A reset of the draw state, as the engine's own screens do, is xs too
        dtr_gfx_font_size(gfx, DTR_FONT_SIZE_SM);
        dtr_gfx_reset(gfx);
        DTR_ASSERT_EQ_INT(gfx->font_size, DTR_FONT_SIZE_XS);
        gfx->sheet.pixels = NULL;
    }
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sprite drawing
// ------------------------------------------------------------------

static void test_gfx_spr_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);

    // Set up a minimal 8x8 sprite sheet with one 8x8 tile
    memset(sheet_data, 0, sizeof(sheet_data));
    sheet_data[0] = 5; // top-left pixel

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Draw sprite 0 at (0, 0)
    dtr_gfx_spr(gfx, 0, 0, 0, 1, 1, false, false);

    // Top-left pixel should be colour 5
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 5);

    // Clean up
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_null_sheet(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Drawing with no sprite sheet should not crash
    dtr_gfx_spr(gfx, 0, 0, 0, 1, 1, false, false);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_out_of_range(void)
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

    // Negative index and beyond-count index: should not crash or draw
    dtr_gfx_spr(gfx, -1, 0, 0, 1, 1, false, false);
    dtr_gfx_spr(gfx, 1, 0, 0, 1, 1, false, false);

    for (int i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_flip(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 0, sizeof(sheet_data));

    // Only top-left pixel has colour
    sheet_data[0] = 3;

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Flip X: top-left pixel should appear at top-right (x=7)
    dtr_gfx_spr(gfx, 0, 0, 0, 1, 1, true, false);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 7, 0), 3);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);

    // Flip Y: top-left pixel should appear at bottom-left (y=7)
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr(gfx, 0, 0, 0, 1, 1, false, true);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 7), 3);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/*
 * Verify that flip_x with a wide tile (16px) produces the same result
 * via the prv_blit_span_flip fast path as the scalar fallback.  Uses a
 * gradient pattern so every column is distinguishable.
 */
static void test_gfx_spr_flip_x_wide(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(32, 16);
    uint8_t         sheet_data[16 * 8];

    memset(sheet_data, 0, sizeof(sheet_data));
    // Fill first row with a gradient: col 0→1, 1→2, ... 15→16
    for (int c = 0; c < 16; ++c) {
        sheet_data[c] = (uint8_t)(c + 1);
    }

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 16;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 16;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Draw unflipped at row 0
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr(gfx, 0, 0, 0, 1, 1, false, false);

    // Draw flipped at row 8
    dtr_gfx_spr(gfx, 0, 0, 8, 1, 1, true, false);

    // Verify every column is mirrored
    for (int c = 0; c < 16; ++c) {
        uint8_t normal  = dtr_gfx_pget(gfx, c, 0);
        uint8_t flipped = dtr_gfx_pget(gfx, 15 - c, 8);
        DTR_ASSERT_EQ_INT(normal, flipped);
    }

    // Verify first pixel of each row specifically
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 8), 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 8), 16);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// spr_batch
// ------------------------------------------------------------------

// Verify that spr_batch produces the same output as individual spr calls
// ------------------------------------------------------------------
// Row copies: gfx.spr and map.draw against a pixel-by-pixel model
// ------------------------------------------------------------------

#define COPY_FB_W 67
#define COPY_FB_H 41

/** A next value of a small generator, so the cases are the same on every run */
static uint32_t prv_copy_rand(uint32_t *seed)
{
    *seed = *seed * 1664525u + 1013904223u;
    return *seed >> 8;
}

/** A sheet of 6x4 tiles with colour 0 in runs and singly, and every other colour below 12 */
static dtr_graphics_t *prv_copy_gfx(int32_t tile_w, int32_t tile_h)
{
    dtr_graphics_t *gfx  = dtr_gfx_create(COPY_FB_W, COPY_FB_H);
    uint32_t        seed = (uint32_t)(tile_w * 131 + tile_h);

    if (gfx == NULL || !dtr_gfx_create_sheet(gfx, tile_w * 6, tile_h * 4, tile_w, tile_h)) {
        dtr_gfx_destroy(gfx);
        return NULL;
    }
    for (int32_t idx = 0; idx < tile_w * 6 * tile_h * 4; ++idx) {
        uint32_t val = prv_copy_rand(&seed);

        gfx->sheet.pixels[idx] = ((val & 7u) < 3u) ? 0 : (uint8_t)(1u + (val >> 4) % 11u);
    }
    return gfx;
}

/** What one single-tile sprite leaves in \p out, by the rules alone */
static void prv_copy_model(const dtr_graphics_t *gfx,
                           uint8_t              *out,
                           int32_t               idx,
                           int32_t               x,
                           int32_t               y,
                           bool                  flip_x,
                           bool                  flip_y)
{
    const dtr_sprite_sheet_t *sht = &gfx->sheet;

    if (idx < 0 || idx >= sht->count) {
        return;
    }
    for (int32_t row = 0; row < sht->tile_h; ++row) {
        for (int32_t col = 0; col < sht->tile_w; ++col) {
            int32_t scr_x = x - gfx->camera_x + col;
            int32_t scr_y = y - gfx->camera_y + row;
            int32_t src_x =
                (idx % sht->cols) * sht->tile_w + (flip_x ? sht->tile_w - 1 - col : col);
            int32_t src_y =
                (idx / sht->cols) * sht->tile_h + (flip_y ? sht->tile_h - 1 - row : row);
            uint8_t pix = sht->pixels[src_y * sht->width + src_x];

            if (scr_x < gfx->clip_x || scr_x >= gfx->clip_x + gfx->clip_w || scr_y < gfx->clip_y ||
                scr_y >= gfx->clip_y + gfx->clip_h || gfx->transparent[pix]) {
                continue;
            }
            out[scr_y * COPY_FB_W + scr_x] = gfx->draw_pal[pix];
        }
    }
}

/** Put the palette state in one of the kinds the row copies tell apart */
static void prv_copy_state(dtr_graphics_t *gfx, int32_t state)
{
    dtr_gfx_pal_reset(gfx);
    dtr_gfx_palt_reset(gfx);
    switch (state) {
        case 1: // nothing transparent
            dtr_gfx_palt(gfx, 0, false);
            break;
        case 2: // a second transparent colour
            dtr_gfx_palt(gfx, 4, true);
            break;
        case 3: // another colour transparent in place of 0
            dtr_gfx_palt(gfx, 0, false);
            dtr_gfx_palt(gfx, 5, true);
            break;
        case 4: // a colour remapped
            dtr_gfx_pal(gfx, 2, 9, false);
            break;
        case 5: // colour 0 remapped and drawn
            dtr_gfx_pal(gfx, 0, 7, false);
            dtr_gfx_palt(gfx, 0, false);
            break;
        case 6: // remapped and put back: the default again
            dtr_gfx_pal(gfx, 3, 8, false);
            dtr_gfx_pal(gfx, 3, 3, false);
            dtr_gfx_palt(gfx, 0, false);
            dtr_gfx_palt(gfx, 0, true);
            break;
        default:
            break;
    }
}

#define COPY_STATES 7

static void test_gfx_spr_rows_match_model(void)
{
    static const int32_t SIZES[][2] = {{8, 8}, {16, 16}, {5, 7}, {24, 9}, {33, 3}};
    static uint8_t       expect[COPY_FB_W * COPY_FB_H];

    for (size_t size = 0; size < sizeof(SIZES) / sizeof(SIZES[0]); ++size) {
        dtr_graphics_t *gfx  = prv_copy_gfx(SIZES[size][0], SIZES[size][1]);
        uint32_t        seed = 77u + (uint32_t)size;

        DTR_ASSERT(gfx != NULL);
        for (int32_t state = 0; state < COPY_STATES; ++state) {
            prv_copy_state(gfx, state);
            for (int32_t pass = 0; pass < 3; ++pass) {
                dtr_gfx_clip_reset(gfx);
                dtr_gfx_camera(gfx, 0, 0);
                if (pass == 1) {
                    dtr_gfx_clip(gfx, 9, 5, 41, 23);
                } else if (pass == 2) {
                    dtr_gfx_camera(gfx, -6, 3);
                }
                dtr_gfx_cls(gfx, 13);
                memset(expect, 13, sizeof(expect));
                for (int32_t draw = 0; draw < 60; ++draw) {
                    int32_t idx    = (int32_t)(prv_copy_rand(&seed) % 26u) - 1;
                    int32_t x      = (int32_t)(prv_copy_rand(&seed) % 120u) - 40;
                    int32_t y      = (int32_t)(prv_copy_rand(&seed) % 80u) - 25;
                    bool    flip_x = (prv_copy_rand(&seed) & 1u) != 0;
                    bool    flip_y = (prv_copy_rand(&seed) & 1u) != 0;

                    dtr_gfx_spr(gfx, idx, x, y, 1, 1, flip_x, flip_y);
                    prv_copy_model(gfx, expect, idx, x, y, flip_x, flip_y);
                }
                DTR_ASSERT(memcmp(gfx->framebuffer, expect, sizeof(expect)) == 0);
            }
        }
        dtr_gfx_destroy(gfx);
    }
    DTR_PASS();
}

static void test_gfx_map_rows_match_model(void)
{
    static const int32_t SIZES[][2] = {{8, 8}, {16, 16}, {5, 7}, {24, 9}};
    static const int32_t batch[]    = {1, 3, 2, 0, 0, 2, 20, 9, 1, 0, 1, 30, 4, 0, 1};
    static uint8_t       expect[COPY_FB_W * COPY_FB_H];
    static int32_t       cells[12 * 9];

    for (size_t size = 0; size < sizeof(SIZES) / sizeof(SIZES[0]); ++size) {
        int32_t         tile_w = SIZES[size][0];
        int32_t         tile_h = SIZES[size][1];
        dtr_graphics_t *gfx    = prv_copy_gfx(tile_w, tile_h);
        uint32_t        seed   = 5u + (uint32_t)size;

        DTR_ASSERT(gfx != NULL);
        // Some tiles once, some many times, some cells empty or past the sheet
        for (int32_t idx = 0; idx < 12 * 9; ++idx) {
            uint32_t val = prv_copy_rand(&seed) % 40u;

            cells[idx] = (val < 28u) ? (int32_t)val : (val < 36u ? 3 : 0);
        }
        for (int32_t state = 0; state < COPY_STATES; ++state) {
            prv_copy_state(gfx, state);
            for (int32_t pass = 0; pass < 4; ++pass) {
                int32_t dst_x  = (pass == 2) ? -11 : 2;
                int32_t dst_y  = (pass == 2) ? -4 : 1;
                int32_t step_x = tile_w;
                int32_t step_y = tile_h;

                dtr_gfx_clip_reset(gfx);
                dtr_gfx_camera(gfx, 0, 0);
                if (pass == 1) {
                    dtr_gfx_clip(gfx, 9, 5, 41, 23);
                    dtr_gfx_camera(gfx, 4, -2);
                }
                if (pass == 3) {
                    // Cells closer together than a tile is wide, so tiles overlap,
                    // and a batch has used the tile cache just before
                    step_x = tile_w - 2;
                    step_y = tile_h + 1;
                    dtr_gfx_spr_batch(gfx, batch, 3);
                }
                dtr_gfx_cls(gfx, 13);
                memset(expect, 13, sizeof(expect));
                dtr_gfx_map_draw(gfx, cells, 12, 9, 0, 0, 12, 9, dst_x, dst_y, step_x, step_y);
                for (int32_t cell = 0; cell < 12 * 9; ++cell) {
                    prv_copy_model(gfx,
                                   expect,
                                   cells[cell] - 1,
                                   dst_x + (cell % 12) * step_x,
                                   dst_y + (cell / 12) * step_y,
                                   false,
                                   false);
                }
                DTR_ASSERT(memcmp(gfx->framebuffer, expect, sizeof(expect)) == 0);
            }
        }
        dtr_gfx_destroy(gfx);
    }
    DTR_PASS();
}

// The counts that pick a row copy follow every way of changing the tables
static void test_gfx_pal_counts_follow_state(void)
{
    dtr_graphics_t *gfx   = dtr_gfx_create(8, 8);
    uint32_t        seed  = 9u;
    int32_t         count = 0;

    DTR_ASSERT(gfx != NULL);
    DTR_ASSERT_EQ_INT(gfx->pal_remapped, 0);
    DTR_ASSERT_EQ_INT(gfx->transp_count, 1);
    for (int32_t step = 0; step < 4000; ++step) {
        uint32_t val = prv_copy_rand(&seed);
        int32_t  remapped;
        int32_t  transp;

        switch (val % 13u) {
            case 0:
                dtr_gfx_pal_reset(gfx);
                break;
            case 1:
                dtr_gfx_palt_reset(gfx);
                break;
            case 2:
                dtr_gfx_reset(gfx);
                break;
            case 3:
            case 4:
            case 5:
                dtr_gfx_palt(gfx, (uint8_t)(val >> 8), ((val >> 4) & 1u) != 0);
                break;
            case 6: // the screen palette is not the draw palette
                dtr_gfx_pal(gfx, (uint8_t)(val >> 8), (uint8_t)(val >> 16), true);
                break;
            case 7: // back to its own index
                dtr_gfx_pal(gfx, (uint8_t)(val >> 8), (uint8_t)(val >> 8), false);
                break;
            default:
                dtr_gfx_pal(gfx, (uint8_t)(val >> 8), (uint8_t)(val >> 16), false);
                break;
        }
        remapped = gfx->pal_remapped;
        transp   = gfx->transp_count;
        dtr_gfx_pal_sync(gfx);
        DTR_ASSERT_EQ_INT(gfx->pal_remapped, remapped);
        DTR_ASSERT_EQ_INT(gfx->transp_count, transp);
    }

    // Tables written directly are picked up by the recount
    gfx->draw_pal[3]    = 4;
    gfx->transparent[9] = !gfx->transparent[9];
    dtr_gfx_pal_sync(gfx);
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        count += gfx->draw_pal[idx] != (uint8_t)idx;
    }
    DTR_ASSERT_EQ_INT(gfx->pal_remapped, count);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// The flip in both byte orders, with and without the interface layer, at sizes that
// leave a tail after the eight-pixel steps
static void test_gfx_flip_matches_model(void)
{
    static const int32_t SIZES[][2] = {{13, 7}, {16, 4}, {1, 1}, {31, 3}};

    for (size_t size = 0; size < sizeof(SIZES) / sizeof(SIZES[0]); ++size) {
        int32_t         width  = SIZES[size][0];
        int32_t         height = SIZES[size][1];
        int32_t         total  = width * height;
        dtr_graphics_t *gfx    = dtr_gfx_create(width, height);
        uint32_t       *out    = (uint32_t *)malloc((size_t)total * sizeof(uint32_t));
        uint32_t        seed   = 3u + (uint32_t)size;

        DTR_ASSERT(gfx != NULL && out != NULL);
        for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
            gfx->colors[idx] = 0x01020300u * (uint32_t)(idx + 1) + 0xFFu;
        }
        dtr_gfx_pal(gfx, 5, 200, true);
        for (int32_t idx = 0; idx < total; ++idx) {
            gfx->framebuffer[idx] = (uint8_t)prv_copy_rand(&seed);
        }
        for (int32_t layered = 0; layered < 3; ++layered) {
            const dtr_graphics_t *layer = NULL;

            if (layered > 0) {
                dtr_graphics_t *over = dtr_gfx_overlay(gfx);

                DTR_ASSERT(over != NULL);
                // Mostly empty, then mostly drawn
                for (int32_t idx = 0; idx < total; ++idx) {
                    uint32_t val = prv_copy_rand(&seed);

                    over->framebuffer[idx] = ((val & 15u) < (layered == 1 ? 14u : 3u)) ?
                                                 0 :
                                                 (uint8_t)(1u + (val >> 4) % 3u);
                }
                layer = over;
            }
            for (int32_t argb = 0; argb < 2; ++argb) {
                if (argb != 0) {
                    dtr_gfx_flip_argb_to(gfx, out);
                } else {
                    dtr_gfx_flip_to(gfx, out);
                }
                for (int32_t idx = 0; idx < total; ++idx) {
                    uint32_t want = gfx->colors[gfx->screen_pal[gfx->framebuffer[idx]]];

                    if (layer != NULL && layer->framebuffer[idx] != 0) {
                        want = layer->colors[layer->framebuffer[idx]];
                    }
                    if (argb != 0) {
                        want = (want >> 8) | (want << 24);
                    }
                    DTR_ASSERT(out[idx] == want);
                }
            }
        }
        free(out);
        dtr_gfx_destroy(gfx);
    }
    DTR_PASS();
}

static void test_gfx_spr_batch_matches_individual(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(32, 16);
    uint8_t         sheet_data[8 * 8];
    uint8_t         expected[32 * 16];
    int32_t         batch_data[3 * 5]; // 3 sprites × 5 ints each

    // Sheet: fill with colour 5
    memset(sheet_data, 5, sizeof(sheet_data));
    sheet_data[0] = 3; // top-left pixel distinct

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Draw 3 sprites individually and save the framebuffer
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr(gfx, 0, 0, 0, 1, 1, false, false);
    dtr_gfx_spr(gfx, 0, 10, 0, 1, 1, true, false);
    dtr_gfx_spr(gfx, 0, 20, 5, 1, 1, false, true);
    memcpy(expected, gfx->framebuffer, sizeof(expected));

    // Draw the same 3 sprites via batch and compare
    dtr_gfx_cls(gfx, 0);
    batch_data[0]  = 0;
    batch_data[1]  = 0;
    batch_data[2]  = 0;
    batch_data[3]  = 0;
    batch_data[4]  = 0; // no flip
    batch_data[5]  = 0;
    batch_data[6]  = 10;
    batch_data[7]  = 0;
    batch_data[8]  = 1;
    batch_data[9]  = 0; // flip_x
    batch_data[10] = 0;
    batch_data[11] = 20;
    batch_data[12] = 5;
    batch_data[13] = 0;
    batch_data[14] = 1; // flip_y
    dtr_gfx_spr_batch(gfx, batch_data, 3);

    for (int i = 0; i < 32 * 16; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], expected[i]);
    }

    // With a fill pattern set a batch is masked as single sprites are
    {
        int masked = 0;

        dtr_gfx_fillp(gfx, 0x5A5A);
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_spr(gfx, 0, 0, 0, 1, 1, false, false);
        dtr_gfx_spr(gfx, 0, 10, 0, 1, 1, true, false);
        dtr_gfx_spr(gfx, 0, 20, 5, 1, 1, false, true);
        for (int i = 0; i < 32 * 16; ++i) {
            masked += (gfx->framebuffer[i] != expected[i]) ? 1 : 0;
        }
        DTR_ASSERT(masked > 0);
        memcpy(expected, gfx->framebuffer, sizeof(expected));

        dtr_gfx_cls(gfx, 0);
        dtr_gfx_spr_batch(gfx, batch_data, 3);
        for (int i = 0; i < 32 * 16; ++i) {
            DTR_ASSERT_EQ_INT(gfx->framebuffer[i], expected[i]);
        }
        dtr_gfx_fillp(gfx, 0);
    }

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

#define WIDE_TILE_W  29 // exercises 16-wide, 8-wide and scalar tail stages
#define WIDE_TILE_H  3
#define WIDE_FB_W    64
#define WIDE_FB_H    12
#define WIDE_SPRITES 64

/*
 * Compare spr_batch against individual spr calls for wide, clipped and
 * flipped sprites with every palette quarter remapped.
 */
static void prv_check_wide_batch(dtr_graphics_t *gfx, const int32_t *batch_data)
{
    uint8_t expected[WIDE_FB_W * WIDE_FB_H];

    dtr_gfx_cls(gfx, 1);
    for (int32_t i = 0; i < WIDE_SPRITES; ++i) {
        const int32_t *cmd = &batch_data[(ptrdiff_t)i * 5];

        dtr_gfx_spr(gfx, cmd[0], cmd[1], cmd[2], 1, 1, cmd[3] != 0, cmd[4] != 0);
    }
    memcpy(expected, gfx->framebuffer, sizeof(expected));

    dtr_gfx_cls(gfx, 1);
    dtr_gfx_spr_batch(gfx, batch_data, WIDE_SPRITES);

    for (int32_t i = 0; i < WIDE_FB_W * WIDE_FB_H; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], expected[i]);
    }
}

static void test_gfx_spr_batch_wide_matches_individual(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(WIDE_FB_W, WIDE_FB_H);
    uint8_t         sheet_data[WIDE_TILE_W * 2 * WIDE_TILE_H];
    int32_t         batch_data[WIDE_SPRITES * 5];
    uint32_t        seed = 12345u;

    for (size_t i = 0; i < sizeof(sheet_data); ++i) {
        seed = seed * 1103515245u + 12345u;
        // ~1/4 transparent, the rest spread across all 256 indices
        sheet_data[i] = ((seed >> 16) & 3u) == 0u ? 0 : (uint8_t)(seed >> 24);
    }
    sheet_data[1] = 7;

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = WIDE_TILE_W * 2;
    gfx->sheet.height = WIDE_TILE_H;
    gfx->sheet.tile_w = WIDE_TILE_W;
    gfx->sheet.tile_h = WIDE_TILE_H;
    gfx->sheet.cols   = 2;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 2;

    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        dtr_gfx_pal(gfx, (uint8_t)idx, (uint8_t)(CONSOLE_PALETTE_SIZE - 1 - idx), false);
    }

    for (int32_t i = 0; i < WIDE_SPRITES; ++i) {
        int32_t *cmd = &batch_data[(ptrdiff_t)i * 5];

        cmd[0] = i & 1;
        cmd[1] = (i * 7) % (WIDE_FB_W + WIDE_TILE_W) - WIDE_TILE_W + 4; // clips both edges
        cmd[2] = (i * 5) % (WIDE_FB_H + WIDE_TILE_H) - WIDE_TILE_H + 1;
        cmd[3] = (i >> 1) & 1;
        cmd[4] = (i >> 2) & 1;
    }

    // Default transparency: only colour 0
    prv_check_wide_batch(gfx, batch_data);

    // An extra transparent colour must also be masked out
    dtr_gfx_palt(gfx, 7, true);
    prv_check_wide_batch(gfx, batch_data);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Many distinct tiles and flips force the tile cache to grow
static void test_gfx_spr_batch_many_tiles(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(64, 32);
    int32_t         batch_data[128 * 5];
    uint8_t         expected[64 * 32];
    uint32_t        seed = 99u;

    DTR_ASSERT(dtr_gfx_create_sheet(gfx, 64, 16, 4, 4)); // 64 tiles
    for (int32_t i = 0; i < 64 * 16; ++i) {
        seed                 = seed * 1103515245u + 12345u;
        gfx->sheet.pixels[i] = (uint8_t)((seed >> 16) & 0x1Fu);
    }
    for (int32_t i = 0; i < 128; ++i) {
        int32_t *cmd = &batch_data[(ptrdiff_t)i * 5];

        cmd[0] = i % 64;
        cmd[1] = (i * 9) % 64 - 2;
        cmd[2] = (i * 5) % 32 - 2;
        cmd[3] = i / 64;
        cmd[4] = i & 1;
    }

    dtr_gfx_cls(gfx, 3);
    for (int32_t i = 0; i < 128; ++i) {
        const int32_t *cmd = &batch_data[(ptrdiff_t)i * 5];

        dtr_gfx_spr(gfx, cmd[0], cmd[1], cmd[2], 1, 1, cmd[3] != 0, cmd[4] != 0);
    }
    memcpy(expected, gfx->framebuffer, sizeof(expected));

    dtr_gfx_cls(gfx, 3);
    dtr_gfx_spr_batch(gfx, batch_data, 128);
    DTR_ASSERT(memcmp(gfx->framebuffer, expected, sizeof(expected)) == 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Palette and sheet edits between batch calls must not reuse stale tiles
static void test_gfx_spr_batch_refreshes_tiles(void)
{
    dtr_graphics_t *gfx           = dtr_gfx_create(TW, TH);
    int32_t         batch_data[5] = {0, 0, 0, 0, 0};

    DTR_ASSERT(dtr_gfx_create_sheet(gfx, 8, 8, 8, 8));
    memset(gfx->sheet.pixels, 5, 64);

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr_batch(gfx, batch_data, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 5);

    dtr_gfx_pal(gfx, 5, 9, false);
    dtr_gfx_spr_batch(gfx, batch_data, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 9);

    dtr_gfx_pal_reset(gfx);
    gfx->sheet.pixels[0] = 6;
    dtr_gfx_spr_batch(gfx, batch_data, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 6);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 0), 5);

    dtr_gfx_palt(gfx, 6, true);
    dtr_gfx_cls(gfx, 2);
    dtr_gfx_spr_batch(gfx, batch_data, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 2);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Verify batch with NULL/zero input doesn't crash
static void test_gfx_spr_batch_empty(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr_batch(gfx, NULL, 0);
    dtr_gfx_spr_batch(gfx, NULL, 5);

    // Framebuffer should be untouched
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// sspr (stretch sprite)
// ------------------------------------------------------------------

static void test_gfx_sspr_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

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

    // Copy 4x4 source region → 4x4 destination
    dtr_gfx_sspr(gfx, 0, 0, 4, 4, 2, 2, 4, 4, false, false);

    // Destination pixels should have colour 4
    for (int y = 2; y < 6; ++y) {
        for (int x = 2; x < 6; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), 4);
        }
    }

    // Outside should remain 0
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 2), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_sspr_null_sheet(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Should not crash with no sheet
    dtr_gfx_sspr(gfx, 0, 0, 4, 4, 0, 0, 4, 4, false, false);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// spr_rot — rotated sprite drawing
// ------------------------------------------------------------------

static void test_gfx_spr_rot_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         found;

    dtr_gfx_cls(gfx, 0);

    // Fill sheet with colour 3
    memset(sheet_data, 3, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Rotate 0 radians around center (4,4): should draw sprite normally
    dtr_gfx_spr_rot(gfx, 0, 4, 4, 0.0f, 4, 4);

    // At least some pixels should be drawn with colour 3
    found = 0;
    for (int32_t idx = 0; idx < TW * TH; ++idx) {
        if (gfx->framebuffer[idx] == 3) {
            ++found;
        }
    }
    DTR_ASSERT(found > 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_rot_null_sheet(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Should not crash with no sheet
    dtr_gfx_spr_rot(gfx, 0, 4, 4, 1.0f, 4, 4);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_rot_out_of_range(void)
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

    // Invalid index: negative and beyond count
    dtr_gfx_spr_rot(gfx, -1, 4, 4, 0.0f, 4, 4);
    dtr_gfx_spr_rot(gfx, 99, 4, 4, 0.0f, 4, 4);

    // Framebuffer should be untouched
    for (int32_t idx = 0; idx < TW * TH; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[idx], 0);
    }

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// spr_affine — affine-transformed sprite drawing
// ------------------------------------------------------------------

static void test_gfx_spr_affine_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         found;

    dtr_gfx_cls(gfx, 0);

    // Fill sheet with colour 6
    memset(sheet_data, 6, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Identity affine: rot_x=1, rot_y=0 → no rotation
    dtr_gfx_spr_affine(gfx, 0, 4, 4, 4.0f, 4.0f, 1.0f, 0.0f);

    // Some pixels should have been drawn
    found = 0;
    for (int32_t idx = 0; idx < TW * TH; ++idx) {
        if (gfx->framebuffer[idx] == 6) {
            ++found;
        }
    }
    DTR_ASSERT(found > 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_affine_null_sheet(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Should not crash with no sheet
    dtr_gfx_spr_affine(gfx, 0, 4, 4, 4.0f, 4.0f, 1.0f, 0.0f);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_affine_zero_det(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 7, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Zero determinant (rot_x=0, rot_y=0) → nothing should draw
    dtr_gfx_spr_affine(gfx, 0, 4, 4, 4.0f, 4.0f, 0.0f, 0.0f);

    for (int32_t idx = 0; idx < TW * TH; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[idx], 0);
    }

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Tilemap
// ------------------------------------------------------------------

static void test_gfx_tilemap_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // 2x2 tile map, 8x8 tiles
    uint8_t tiles[]  = {0, 1, 2, 0};
    uint8_t colors[] = {1, 2, 3};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_tilemap(gfx, tiles, 2, 2, 8, 8, colors, 3);

    // Tile (0,0) = index 0 → colour 1
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 1);
    // Tile (1,0) = index 1 → colour 2
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 0), 2);
    // Tile (0,1) = index 2 → colour 3
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 8), 3);
    // Tile (1,1) = index 0 → colour 1
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 1);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sums at the edge of int32
// ------------------------------------------------------------------

static void test_gfx_text_metrics_saturate(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // A custom font whose cell is wider than half of int32: two glyphs overflow a plain sum
    gfx->custom_font.active = true;
    gfx->custom_font.char_w = 1500000000;
    gfx->custom_font.char_h = 1500000000;
    gfx->custom_font.count  = 1;
    DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, "a"), 1500000000);
    DTR_ASSERT(dtr_gfx_text_width(gfx, "aaaa") > 2000000000); // saturated, not wrapped negative
    DTR_ASSERT_EQ_INT(dtr_gfx_text_height(gfx, "a\na\na"), INT32_MAX);

    dtr_gfx_font_reset(gfx);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// A camera at the edge of int32 draws nothing (and must not wrap the view round to tile 0)
static void test_gfx_tilemap_camera_at_int_limit(void)
{
    dtr_graphics_t *gfx      = dtr_gfx_create(TW, TH);
    uint8_t         tiles[]  = {1, 1, 1, 1};
    uint8_t         colors[] = {0, 5};

    dtr_gfx_cls(gfx, 0);
    gfx->camera_x = INT32_MAX - 4;
    gfx->camera_y = INT32_MAX - 4;
    dtr_gfx_tilemap(gfx, tiles, 2, 2, 8, 8, colors, 2);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 0);

    gfx->camera_x = INT32_MIN;
    gfx->camera_y = INT32_MIN;
    dtr_gfx_tilemap(gfx, tiles, 2, 2, 8, 8, colors, 2);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Screen palette (display pal)
// ------------------------------------------------------------------

static void test_gfx_screen_pal(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Remap colour 1 → 5 in screen palette
    dtr_gfx_pal(gfx, 1, 5, true);
    DTR_ASSERT_EQ_INT(gfx->screen_pal[1], 5);

    // Reset should restore identity
    dtr_gfx_pal_reset(gfx);
    DTR_ASSERT_EQ_INT(gfx->screen_pal[1], 1);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Hex sheet loading
// ------------------------------------------------------------------

static void test_gfx_load_sheet_hex_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    bool            ret;

    // 4×2 sheet, tile 2×2: "00010203 04050607" = 8 pixels, 16 hex chars
    ret = dtr_gfx_load_sheet_hex(gfx, "0001020304050607", 16, 4, 2, 2, 2);
    DTR_ASSERT(ret);
    DTR_ASSERT_EQ_INT(gfx->sheet.width, 4);
    DTR_ASSERT_EQ_INT(gfx->sheet.height, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.tile_w, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.tile_h, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.cols, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.rows, 1);
    DTR_ASSERT_EQ_INT(gfx->sheet.count, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0x00);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[1], 0x01);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[7], 0x07);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_sheet_hex_bad_length(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    bool            ret;

    // Too short
    ret = dtr_gfx_load_sheet_hex(gfx, "0001", 4, 4, 2, 2, 2);
    DTR_ASSERT(!ret);

    // Too long
    ret = dtr_gfx_load_sheet_hex(gfx, "000102030405060708", 18, 4, 2, 2, 2);
    DTR_ASSERT(!ret);

    // Odd length
    ret = dtr_gfx_load_sheet_hex(gfx, "00010", 5, 4, 2, 2, 2);
    DTR_ASSERT(!ret);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_sheet_hex_bad_char(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    bool            ret;

    // 'g' is not a valid hex char
    ret = dtr_gfx_load_sheet_hex(gfx, "00010203040506g7", 16, 4, 2, 2, 2);
    DTR_ASSERT(!ret);

    // Sheet pixels should not have been modified on failure
    DTR_ASSERT(gfx->sheet.pixels == NULL);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_sheet_hex_null(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    bool            ret;

    ret = dtr_gfx_load_sheet_hex(gfx, NULL, 0, 4, 2, 2, 2);
    DTR_ASSERT(!ret);

    // Zero dimensions
    ret = dtr_gfx_load_sheet_hex(gfx, "0001020304050607", 16, 0, 2, 2, 2);
    DTR_ASSERT(!ret);

    ret = dtr_gfx_load_sheet_hex(gfx, "0001020304050607", 16, 4, 0, 2, 2);
    DTR_ASSERT(!ret);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_sheet_hex_uppercase(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    bool            ret;

    // Mixed case: 0A0B0C0D
    ret = dtr_gfx_load_sheet_hex(gfx, "0A0b0C0d", 8, 2, 2, 2, 2);
    DTR_ASSERT(ret);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0x0A);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[1], 0x0B);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[2], 0x0C);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[3], 0x0D);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

/*
 * A line for each row of pixels: the lines give the sheet's size, whatever size the caller
 * has for a sheet on one line
 */
static void test_gfx_load_sheet_hex_rows(void)
{
    static const char ROWS[] = "00010203\n04050607\n";
    static const char CRLF[] = "0a0b\r\n0c0d\r\n0e0F\r\n";
    dtr_graphics_t   *gfx    = dtr_gfx_create(TW, TH);

    DTR_ASSERT(dtr_gfx_load_sheet_hex(gfx, ROWS, sizeof(ROWS) - 1, 128, 128, 2, 2));
    DTR_ASSERT_EQ_INT(gfx->sheet.width, 4);
    DTR_ASSERT_EQ_INT(gfx->sheet.height, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.cols, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.count, 2);
    for (int32_t idx = 0; idx < 8; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->sheet.pixels[idx], idx);
    }

    // Without the last newline, and with the line ends of Windows
    DTR_ASSERT(dtr_gfx_load_sheet_hex(gfx, ROWS, sizeof(ROWS) - 2, 4, 2, 2, 2));
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[7], 7);
    DTR_ASSERT(dtr_gfx_load_sheet_hex(gfx, CRLF, sizeof(CRLF) - 1, 0, 0, 1, 1));
    DTR_ASSERT_EQ_INT(gfx->sheet.width, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.height, 3);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0x0a);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[2], 0x0c);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[5], 0x0f);

    // A sheet that was always of an odd height, which cart.json gives, still loads
    DTR_ASSERT(dtr_gfx_load_sheet_hex(gfx, CRLF, sizeof(CRLF) - 1, 2, 3, 2, 2));
    DTR_ASSERT_EQ_INT(gfx->sheet.height, 3);
    DTR_ASSERT_EQ_INT(gfx->sheet.rows, 1);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Text that is not whole rows of one length changes nothing
static void test_gfx_load_sheet_hex_bad_rows(void)
{
    static const char *const BAD[] = {
        "",
        "\n",
        "\n00010203\n04050607", // a line with nothing on it
        "00010203\n\n04050607",
        "00010203\n0405\n",           // the last cut short
        "0001\n02030405\n",           // ... or longer
        "00010203\n0405\n06070809\n", // one in the middle cut short
        "000\n102\n",                 // half a pixel
        "0001 \n0203",                // whitespace before the end of the text
        "0001\r0203",
        "0001\n02\r03",
        "0001\n02g3",
    };
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t        *pixels;
    char           *wide;
    size_t          digits;

    DTR_ASSERT(dtr_gfx_load_sheet_hex(gfx, "0102", 4, 2, 1, 1, 1));
    pixels = gfx->sheet.pixels;
    for (size_t idx = 0; idx < sizeof(BAD) / sizeof(BAD[0]); ++idx) {
        DTR_ASSERT(!dtr_gfx_load_sheet_hex(gfx, BAD[idx], strlen(BAD[idx]), 4, 2, 1, 1));
    }
    // Tiles of no size
    DTR_ASSERT(!dtr_gfx_load_sheet_hex(gfx, "0001\n0203", 9, 2, 2, 0, 1));

    // Not whole tiles high, as with a row lost in a merge, unless that is the height given
    DTR_ASSERT(!dtr_gfx_load_sheet_hex(gfx, "0001\n0203\n0405", 14, 2, 4, 2, 2));
    DTR_ASSERT(!dtr_gfx_load_sheet_hex(gfx, "0001\n0203\n0405\n0607\n0809", 24, 2, 4, 2, 2));

    // Rows wider than a sheet can be
    digits = ((size_t)DTR_SHEET_MAX_DIM + 1) * 2;
    wide   = DTR_MALLOC(digits * 2 + 1);
    DTR_ASSERT(wide != NULL);
    memset(wide, '0', digits * 2 + 1);
    wide[digits] = '\n';
    DTR_ASSERT(!dtr_gfx_load_sheet_hex(gfx, wide, digits * 2 + 1, 2, 1, 1, 1));
    DTR_FREE(wide);

    DTR_ASSERT(gfx->sheet.pixels == pixels);
    DTR_ASSERT_EQ_INT(gfx->sheet.width, 2);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[1], 2);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_sheet_hex_trailing_whitespace(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    bool            ret;

    // 4×2 sheet with trailing newline — should be stripped
    ret = dtr_gfx_load_sheet_hex(gfx, "0001020304050607\n", 17, 4, 2, 2, 2);
    DTR_ASSERT(ret);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0x00);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[7], 0x07);

    // Trailing \r\n
    ret = dtr_gfx_load_sheet_hex(gfx, "ff00ff00ff00ff00\r\n", 18, 4, 2, 2, 2);
    DTR_ASSERT(ret);
    DTR_ASSERT_EQ_INT(gfx->sheet.pixels[0], 0xFF);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Flags hex loading
// ------------------------------------------------------------------

static void test_gfx_load_flags_hex_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    bool            ret;
    static char     hex[CONSOLE_MAX_SPRITES * 4];

    // Four digits a sprite: the first has 0xabcd, the last 0x0012
    memset(hex, '0', sizeof(hex));
    memcpy(hex, "abcd", 4);
    memcpy(&hex[sizeof(hex) - 4], "0012", 4);

    ret = dtr_gfx_load_flags_hex(gfx, hex, sizeof(hex));
    DTR_ASSERT(ret);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[0], 0xABCD);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[1], 0x0000);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[CONSOLE_MAX_SPRITES - 1], 0x0012);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Two digits a sprite, as files had when there were eight flags, are the first eight
static void test_gfx_load_flags_hex_eight(void)
{
    static char     hex[DTR_FLAGS_SHORT * 2];
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_fset(gfx, 1, 0xFFFF);
    dtr_gfx_fset(gfx, DTR_FLAGS_SHORT, 0xFFFF);
    memset(hex, '0', sizeof(hex));
    memcpy(hex, "abcd", 4);
    memcpy(&hex[sizeof(hex) - 2], "ef", 2);
    DTR_ASSERT(dtr_gfx_load_flags_hex(gfx, hex, sizeof(hex)));
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[0], 0x00AB);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[1], 0x00CD);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[2], 0x0000);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[DTR_FLAGS_SHORT - 1], 0x00EF);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[DTR_FLAGS_SHORT], 0x0000);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Four digits for each sprite there was up to 0.15: those past them have no flag
static void test_gfx_load_flags_hex_short(void)
{
    static char     hex[DTR_FLAGS_SHORT * 4 + 4];
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    DTR_ASSERT_EQ_INT(dtr_gfx_flags_count(gfx), DTR_FLAGS_SHORT);
    dtr_gfx_fset(gfx, DTR_FLAGS_SHORT - 1, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_flags_count(gfx), DTR_FLAGS_SHORT);
    dtr_gfx_fset(gfx, DTR_FLAGS_SHORT, 1);
    DTR_ASSERT_EQ_INT(dtr_gfx_flags_count(gfx), CONSOLE_MAX_SPRITES);
    dtr_gfx_fset(gfx, DTR_FLAGS_SHORT, 0);
    dtr_gfx_fset(gfx, CONSOLE_MAX_SPRITES - 1, 0x8000);
    DTR_ASSERT_EQ_INT(dtr_gfx_flags_count(gfx), CONSOLE_MAX_SPRITES);

    memset(hex, '0', sizeof(hex));
    memcpy(hex, "abcd", 4);
    memcpy(&hex[DTR_FLAGS_SHORT * 4 - 4], "8001", 4);
    // One sprite more than that is no flags file
    DTR_ASSERT(!dtr_gfx_load_flags_hex(gfx, hex, sizeof(hex)));
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[CONSOLE_MAX_SPRITES - 1], 0x8000);
    DTR_ASSERT(dtr_gfx_load_flags_hex(gfx, hex, sizeof(hex) - 4));
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[0], 0xABCD);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[DTR_FLAGS_SHORT - 1], 0x8001);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[DTR_FLAGS_SHORT], 0x0000);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[CONSOLE_MAX_SPRITES - 1], 0x0000);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_flags_hex_bad_length(void)
{
    static char     three[CONSOLE_MAX_SPRITES * 3];
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    DTR_ASSERT(!dtr_gfx_load_flags_hex(gfx, "00", 2));
    // Neither two digits a sprite nor four
    memset(three, '1', sizeof(three));
    DTR_ASSERT(!dtr_gfx_load_flags_hex(gfx, three, sizeof(three)));
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[0], 0);
    DTR_ASSERT(!dtr_gfx_load_flags_hex(gfx, NULL, 0));

    // A bad digit anywhere leaves every flag as it was, not only those after it
    {
        static char hex[CONSOLE_MAX_SPRITES * 4];

        dtr_gfx_fset(gfx, 0, 0x12);
        memset(hex, 'f', sizeof(hex));
        hex[sizeof(hex) - 1] = 'g';
        DTR_ASSERT(!dtr_gfx_load_flags_hex(gfx, hex, sizeof(hex)));
        DTR_ASSERT_EQ_INT(gfx->sheet.flags[0], 0x12);
        DTR_ASSERT_EQ_INT(gfx->sheet.flags[1], 0x00);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_load_flags_hex_trailing_newline(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    bool            ret;
    static char     hex[CONSOLE_MAX_SPRITES * 4 + 1];

    memset(hex, '0', sizeof(hex));
    memcpy(hex, "01ff", 4);
    hex[sizeof(hex) - 1] = '\n';

    ret = dtr_gfx_load_flags_hex(gfx, hex, sizeof(hex));
    DTR_ASSERT(ret);
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[0], 0x01FF);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// The flags on lines, as the editor saves them: 16 to a line
static void test_gfx_load_flags_hex_lines(void)
{
    static char     hex[CONSOLE_MAX_SPRITES * 5 + 1];
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    size_t          len = 0;

    for (int32_t idx = 0; idx < CONSOLE_MAX_SPRITES; ++idx) {
        (void)snprintf(&hex[len], 5, "%04x", (unsigned)(idx * 77) & 0xffffu);
        len += 4;
        if (idx % 16 == 15) {
            hex[len++] = '\n';
        }
    }
    DTR_ASSERT(dtr_gfx_load_flags_hex(gfx, hex, len));
    for (int32_t idx = 0; idx < CONSOLE_MAX_SPRITES; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->sheet.flags[idx], (idx * 77) & 0xffff);
    }

    // A line gone, as a bad merge leaves it, changes nothing
    memset(&hex[0], 'f', 64);
    DTR_ASSERT(!dtr_gfx_load_flags_hex(gfx, hex, len - 65));
    DTR_ASSERT_EQ_INT(gfx->sheet.flags[1], 77);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sprite + fill pattern
// ------------------------------------------------------------------

static void test_gfx_spr_fill_pattern(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);

    // Fill the entire tile with colour 3
    memset(sheet_data, 3, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Checkerboard fill pattern — half of pixels should be masked
    dtr_gfx_fillp(gfx, 0x5A5A);

    dtr_gfx_spr(gfx, 0, 0, 0, 1, 1, false, false);

    // Count drawn pixels in the 8x8 tile area
    int count = 0;
    for (int y = 0; y < 8; ++y) {
        for (int x = 0; x < 8; ++x) {
            if (dtr_gfx_pget(gfx, x, y) == 3)
                ++count;
        }
    }
    // Checkerboard pattern should mask exactly half the pixels
    DTR_ASSERT_EQ_INT(count, 32);

    dtr_gfx_fillp(gfx, 0);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sprite + camera (exercises fast path)
// ------------------------------------------------------------------

static void test_gfx_spr_with_camera(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 0, sizeof(sheet_data));
    sheet_data[0] = 5; // top-left pixel

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Camera offset shifts the draw position
    dtr_gfx_camera(gfx, 3, 2);

    // Draw at world (3, 2) → screen (0, 0)
    dtr_gfx_spr(gfx, 0, 3, 2, 1, 1, false, false);

    // pget also applies camera, so use framebuffer directly
    DTR_ASSERT_EQ_INT(gfx->framebuffer[0 * TW + 0], 5);
    // Screen position (3, 2) should be untouched
    DTR_ASSERT_EQ_INT(gfx->framebuffer[2 * TW + 3], 0);

    dtr_gfx_camera(gfx, 0, 0);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sprite fast-path clipping (1x1 tile partially off-screen)
// ------------------------------------------------------------------

static void test_gfx_spr_fast_path_clip(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 7, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Draw 1x1 sprite at x=TW-4 — only 4 columns should be visible
    dtr_gfx_spr(gfx, 0, TW - 4, 0, 1, 1, false, false);

    // Visible columns: x = TW-4 .. TW-1
    for (int y = 0; y < 8; ++y) {
        for (int x = TW - 4; x < TW; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), 7);
        }
    }

    // Column just before the sprite should be untouched
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, TW - 5, 0), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// sspr — scale up (4x4 → 8x8)
// ------------------------------------------------------------------

static void test_gfx_sspr_scale_up(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 6, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;

    // Scale 4x4 source → 8x8 destination at (0, 0)
    dtr_gfx_sspr(gfx, 0, 0, 4, 4, 0, 0, 8, 8, false, false);

    // All 8x8 destination pixels should be colour 6
    for (int y = 0; y < 8; ++y) {
        for (int x = 0; x < 8; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), 6);
        }
    }

    // Pixel just outside should be 0
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 0), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// sspr — scale down (8x8 → 4x4)
// ------------------------------------------------------------------

static void test_gfx_sspr_scale_down(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 9, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;

    // Scale 8x8 source → 4x4 destination at (2, 2)
    dtr_gfx_sspr(gfx, 0, 0, 8, 8, 2, 2, 4, 4, false, false);

    // All 4x4 destination pixels should be colour 9
    for (int y = 2; y < 6; ++y) {
        for (int x = 2; x < 6; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), 9);
        }
    }

    // Just outside should be 0
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 2), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 6, 2), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// sspr — clip (destination extends past framebuffer edge)
// ------------------------------------------------------------------

static void test_gfx_sspr_clip(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 2, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;

    // Destination extends 4 pixels past right edge — should not crash
    dtr_gfx_sspr(gfx, 0, 0, 8, 8, TW - 4, 0, 8, 8, false, false);

    // Visible part: x = TW-4 .. TW-1
    for (int y = 0; y < 8; ++y) {
        for (int x = TW - 4; x < TW; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), 2);
        }
    }

    // Just before the visible region
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, TW - 5, 0), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// sspr — zero/negative dimensions (safety)
// ------------------------------------------------------------------

static void test_gfx_sspr_zero_dims(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 4, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;

    // Zero source width — should be a no-op
    dtr_gfx_sspr(gfx, 0, 0, 0, 4, 0, 0, 4, 4, false, false);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);

    // Zero destination height — should be a no-op
    dtr_gfx_sspr(gfx, 0, 0, 4, 4, 0, 0, 4, 0, false, false);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// map_draw (batch tilemap blit from sprite sheet)
// ------------------------------------------------------------------

static void test_gfx_map_draw_basic(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // 16x16 sheet, one 8x8 tile filled with colour 5
    uint8_t sheet_data[16 * 16];

    memset(sheet_data, 0, sizeof(sheet_data));
    // Fill tile 0 (top-left 8x8 region) with colour 5
    for (int r = 0; r < 8; ++r) {
        for (int c = 0; c < 8; ++c) {
            sheet_data[r * 16 + c] = 5;
        }
    }
    // Fill tile 1 (top-right 8x8 region) with colour 7
    for (int r = 0; r < 8; ++r) {
        for (int c = 0; c < 8; ++c) {
            sheet_data[r * 16 + 8 + c] = 7;
        }
    }

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 16;
    gfx->sheet.height = 16;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 2;
    gfx->sheet.rows   = 2;
    gfx->sheet.count  = 4;

    // 2x1 map: tile indices 1-based (1 = sprite 0, 2 = sprite 1)
    int32_t tiles[] = {1, 2};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_map_draw(gfx, tiles, 2, 1, 0, 0, 2, 1, 0, 0, 8, 8);

    // Tile 0 → colour 5 at (0,0)
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 5);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 7, 7), 5);
    // Tile 1 → colour 7 at (8,0)
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 0), 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 7), 7);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_map_draw_empty_tiles(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    memset(sheet_data, 3, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Tile value 0 = empty, should not draw anything
    int32_t tiles[] = {0, 0, 0, 0};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_map_draw(gfx, tiles, 2, 2, 0, 0, 2, 2, 0, 0, 8, 8);

    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_map_draw_null_inputs(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // NULL tiles — should not crash
    dtr_gfx_map_draw(gfx, NULL, 2, 2, 0, 0, 2, 2, 0, 0, 8, 8);

    // NULL sheet — should not crash
    int32_t tiles[] = {1};
    dtr_gfx_map_draw(gfx, tiles, 1, 1, 0, 0, 1, 1, 0, 0, 8, 8);

    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_map_draw_with_camera(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    memset(sheet_data, 9, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    int32_t tiles[] = {1};

    // Camera offset shifts tile left by 4 pixels
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_camera(gfx, 4, 0);
    dtr_gfx_map_draw(gfx, tiles, 1, 1, 0, 0, 1, 1, 0, 0, 8, 8);

    /*
     * Tile at world (0,0) drawn at screen (-4,0); pget uses world coords.
     * World x=4 → screen x=0 → visible, filled with colour 9.
     * World x=7 → screen x=3 → visible.
     * World x=8 → screen x=4 → past the tile → should be 0.
     */
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 4, 0), 9);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 7, 0), 9);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 0), 0);

    dtr_gfx_camera(gfx, 0, 0);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// spr_rot — fill pattern and camera paths
// ------------------------------------------------------------------

static void test_gfx_spr_rot_with_pattern(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         drawn;
    int32_t         blank;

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

    // Checkerboard fill pattern
    gfx->fill_pattern = 0x5A5A;
    dtr_gfx_spr_rot(gfx, 0, 4, 4, 0.0f, 4, 4);

    // Some pixels drawn, some masked by pattern
    drawn = 0;
    blank = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 5) {
            ++drawn;
        } else {
            ++blank;
        }
    }
    DTR_ASSERT(drawn > 0);
    DTR_ASSERT(blank > 0);

    gfx->fill_pattern = 0;
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_rot_with_camera(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         found;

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

    // Camera shifts drawing; some pixels should still appear
    dtr_gfx_camera(gfx, 2, 2);
    dtr_gfx_spr_rot(gfx, 0, 4, 4, 0.5f, 4, 4);

    found = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 4) {
            ++found;
        }
    }
    DTR_ASSERT(found > 0);

    dtr_gfx_camera(gfx, 0, 0);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_rot_offscreen(void)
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

    // Entirely off-screen: early reject path
    dtr_gfx_spr_rot(gfx, 0, -100, -100, 0.0f, 4, 4);

    for (int32_t i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// spr_affine — fill pattern and camera paths
// ------------------------------------------------------------------

static void test_gfx_spr_affine_with_pattern(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         drawn;
    int32_t         blank;

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 8, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    gfx->fill_pattern = 0x5A5A;
    dtr_gfx_spr_affine(gfx, 0, 4, 4, 4.0f, 4.0f, 1.0f, 0.0f);

    drawn = 0;
    blank = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 8) {
            ++drawn;
        } else {
            ++blank;
        }
    }
    DTR_ASSERT(drawn > 0);
    DTR_ASSERT(blank > 0);

    gfx->fill_pattern = 0;
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_affine_with_camera(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         found;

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

    dtr_gfx_camera(gfx, 3, 3);
    dtr_gfx_spr_affine(gfx, 0, 4, 4, 4.0f, 4.0f, 1.0f, 0.0f);

    found = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 2) {
            ++found;
        }
    }
    DTR_ASSERT(found > 0);

    dtr_gfx_camera(gfx, 0, 0);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_affine_offscreen(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 1, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // Entirely off-screen
    dtr_gfx_spr_affine(gfx, 0, -100, -100, 4.0f, 4.0f, 1.0f, 0.0f);

    for (int32_t i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_spr_affine_rotated(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         found;

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 10, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    // 45-degree rotation: rot_x=cos(45°)≈0.707, rot_y=sin(45°)≈0.707
    dtr_gfx_spr_affine(gfx, 0, 8, 8, 4.0f, 4.0f, 0.707f, 0.707f);

    found = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 10) {
            ++found;
        }
    }
    DTR_ASSERT(found > 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// sspr — fill pattern and camera paths
// ------------------------------------------------------------------

static void test_gfx_sspr_with_pattern(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         drawn;
    int32_t         blank;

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

    gfx->fill_pattern = 0x5A5A;
    dtr_gfx_sspr(gfx, 0, 0, 8, 8, 0, 0, 8, 8, false, false);

    drawn = 0;
    blank = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 6) {
            ++drawn;
        } else {
            ++blank;
        }
    }
    DTR_ASSERT(drawn > 0);
    DTR_ASSERT(blank > 0);

    gfx->fill_pattern = 0;
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_sspr_with_camera(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    dtr_gfx_cls(gfx, 0);
    memset(sheet_data, 11, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    dtr_gfx_camera(gfx, 4, 4);
    dtr_gfx_sspr(gfx, 0, 0, 8, 8, 0, 0, 8, 8, false, false);

    // Drawn at screen (-4,-4) to (3,3); pixel at world (4,4)→screen (0,0)
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 4, 4), 11);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 7, 7), 11);
    // World (8,8) → screen (4,4): past the 8x8 dest region
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 8, 8), 0);

    dtr_gfx_camera(gfx, 0, 0);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_sspr_offscreen(void)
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

    dtr_gfx_sspr(gfx, 0, 0, 8, 8, -20, -20, 8, 8, false, false);

    for (int32_t i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// map_draw — fill pattern and transparency paths
// ------------------------------------------------------------------

static void test_gfx_map_draw_transparency(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];

    // Fill sheet with colour 0 (transparent by default)
    memset(sheet_data, 0, sizeof(sheet_data));
    // Set a few pixels to non-transparent colour
    sheet_data[0] = 5;

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    int32_t tiles[] = {1};

    dtr_gfx_cls(gfx, 7);
    dtr_gfx_map_draw(gfx, tiles, 1, 1, 0, 0, 1, 1, 0, 0, 8, 8);

    // Pixel (0,0) has colour 5 from sprite
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 5);
    // Pixel (1,0) was transparent (colour 0), so background 7 shows through
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 1, 0), 7);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_map_draw_with_pattern(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[8 * 8];
    int32_t         drawn;
    int32_t         bg;

    memset(sheet_data, 3, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 8;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    int32_t tiles[] = {1};

    dtr_gfx_cls(gfx, 0);
    gfx->fill_pattern = 0x5A5A;
    dtr_gfx_map_draw(gfx, tiles, 1, 1, 0, 0, 1, 1, 0, 0, 8, 8);

    drawn = 0;
    bg    = 0;
    for (int32_t y = 0; y < 8; ++y) {
        for (int32_t x = 0; x < 8; ++x) {
            if (gfx->framebuffer[y * TW + x] == 3) {
                ++drawn;
            } else {
                ++bg;
            }
        }
    }
    DTR_ASSERT(drawn > 0);
    DTR_ASSERT(bg > 0);

    gfx->fill_pattern = 0;
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_map_draw_pattern_second_column(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t        *sheet_data;
    int32_t         fives;
    int32_t         others;

    // 16x8 sheet: tile 1 (left half) is colour 3, tile 2 (right half) is 5
    sheet_data = DTR_MALLOC(16 * 8);
    DTR_ASSERT_NOT_NULL(sheet_data);
    for (int32_t y = 0; y < 8; ++y) {
        memset(&sheet_data[y * 16], 3, 8);
        memset(&sheet_data[(y * 16) + 8], 5, 8);
    }

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 16;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 2;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 2;

    int32_t tiles[] = {2};

    // A fill pattern forces the per-pixel path on every SIMD backend
    dtr_gfx_cls(gfx, 0);
    gfx->fill_pattern = 0x5A5A;
    dtr_gfx_map_draw(gfx, tiles, 1, 1, 0, 0, 1, 1, 0, 0, 8, 8);

    fives  = 0;
    others = 0;
    for (int32_t y = 0; y < 8; ++y) {
        for (int32_t x = 0; x < 8; ++x) {
            uint8_t px = gfx->framebuffer[(y * TW) + x];

            if (px == 5) {
                ++fives;
            } else if (px != 0) {
                ++others;
            }
        }
    }
    DTR_ASSERT(fives > 0);
    DTR_ASSERT_EQ_INT(others, 0);

    gfx->fill_pattern = 0;
    gfx->sheet.pixels = NULL;
    DTR_FREE(sheet_data);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_fill_huge_extents(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    // Rows are clamped to the clip area first, so these return immediately
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_rectfill(gfx, 0, 0, 0, INT32_MAX, 7);
    dtr_gfx_rectfill(gfx, 1, INT32_MIN, 1, INT32_MAX, 7);
    dtr_gfx_trifill(gfx, 2, INT32_MIN, 2, INT32_MAX, 3, INT32_MAX, 7);
    dtr_gfx_circfill(gfx, 0, 0, INT32_MAX, 9);

    DTR_ASSERT_EQ_INT(gfx->framebuffer[(5 * TW) + 0], 9);
    DTR_ASSERT_EQ_INT(gfx->framebuffer[((TH - 1) * TW) + TW - 1], 9);

    // Fully off-screen: nothing drawn
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_rectfill(gfx, 0, -100, 4, -50, 7);
    dtr_gfx_circfill(gfx, 0, 100000000, 50000, 7);
    for (int32_t idx = 0; idx < TW * TH; ++idx) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[idx], 0);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Found by fuzz_graphics: r * r - dy * dy rounded below 0 at the top of such a circle
static void test_gfx_circfill_huge_top_rows(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    const int32_t   rad = 2112305005;
    // The row under the top one reaches this far each way: the root of 2 * rad - 1
    const int32_t half = 64997;

    // The top row is on row 4 of the screen, and is one pixel wide
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_circfill(gfx, 8, rad + 4, rad, 7);
    for (int32_t x = 0; x < TW; ++x) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[(3 * TW) + x], 0);
        DTR_ASSERT_EQ_INT(gfx->framebuffer[(4 * TW) + x], x == 8 ? 7 : 0);
        DTR_ASSERT_EQ_INT(gfx->framebuffer[(5 * TW) + x], 7);
    }

    // The left end of the row under it, on column 8
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_circfill(gfx, 8 + half, rad + 4, rad, 7);
    for (int32_t x = 0; x < TW; ++x) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[(4 * TW) + x], 0);
        DTR_ASSERT_EQ_INT(gfx->framebuffer[(5 * TW) + x], x >= 8 ? 7 : 0);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_map_draw_partial_clip(void)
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

    // 3x3 tile map drawn at (-4,-4): partially off-screen
    int32_t tiles[] = {1, 1, 1, 1, 1, 1, 1, 1, 1};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_map_draw(gfx, tiles, 3, 3, 0, 0, 3, 3, -4, -4, 8, 8);

    // Top-left tile is mostly off-screen, but pixels at (4,4) visible
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 4);
    // Bottom-right corner of last tile at (19,19): off-screen (fb=16x16)
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 15), 4);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// print — camera and clipping paths
// ------------------------------------------------------------------

static void test_gfx_print_with_camera(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    int32_t         found;

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_camera(gfx, 2, 0);
    dtr_gfx_print(gfx, "A", 0, 0, 7);

    // Some pixels should still be visible
    found = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 7) {
            ++found;
        }
    }
    DTR_ASSERT(found > 0);

    dtr_gfx_camera(gfx, 0, 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_print_offscreen(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_print(gfx, "A", -100, -100, 7);

    // Entirely off-screen: no pixels drawn
    for (int32_t i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_gfx_print_with_pattern(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    int32_t         drawn;
    int32_t         blank;

    dtr_gfx_cls(gfx, 0);
    gfx->fill_pattern = 0x5A5A;
    dtr_gfx_print(gfx, "W", 0, 0, 5);

    drawn = 0;
    blank = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 5) {
            ++drawn;
        } else {
            ++blank;
        }
    }
    // Pattern should mask some pixels
    DTR_ASSERT(drawn > 0);
    DTR_ASSERT(blank > 0);

    gfx->fill_pattern = 0;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Print — custom font actually renders pixels
// ------------------------------------------------------------------

static void test_gfx_print_custom_font_draws(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[16 * 8];
    int32_t         count;

    dtr_gfx_cls(gfx, 0);

    /*
     * Build a 16×8 sheet with two 8×8 character cells.
     * Cell 0 = space (blank), Cell 1 = 'A' (filled).
     */
    memset(sheet_data, 0, sizeof(sheet_data));
    // Fill the second cell (columns 8-15) with colour 5
    for (int32_t row = 0; row < 8; ++row) {
        for (int32_t col = 8; col < 16; ++col) {
            sheet_data[row * 16 + col] = 5;
        }
    }

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 16;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 2;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 2;

    // Custom font: 8×8, starting at ASCII ' ' (32), 2 chars
    dtr_gfx_font(gfx, 0, 0, 8, 8, ' ', 2);

    // Print '!' which is font index 1 → the filled cell
    dtr_gfx_print(gfx, "!", 0, 0, 5);

    count = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 5) {
            ++count;
        }
    }
    DTR_ASSERT(count > 0);

    dtr_gfx_font_reset(gfx);
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Print — out-of-range characters produce no pixels
// ------------------------------------------------------------------

static void test_gfx_print_special_chars(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    dtr_gfx_cls(gfx, 0);

    // Characters outside printable ASCII (DEL=127, tab=9) should be skipped
    dtr_gfx_print(gfx, "\x7F\x01\x09", 0, 0, 7);

    for (int32_t i = 0; i < TW * TH; ++i) {
        DTR_ASSERT_EQ_INT(gfx->framebuffer[i], 0);
    }

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Print — draw palette remap applies to text colour
// ------------------------------------------------------------------

static void test_gfx_print_pal_remap(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    int32_t         col7;
    int32_t         col3;

    dtr_gfx_cls(gfx, 0);

    // Remap colour 7 → 3 for drawing
    dtr_gfx_pal(gfx, 7, 3, false);
    dtr_gfx_print(gfx, "A", 0, 0, 7);

    col7 = 0;
    col3 = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 7) {
            ++col7;
        }
        if (gfx->framebuffer[i] == 3) {
            ++col3;
        }
    }
    // Colour 7 should NOT appear; colour 3 should have the glyph pixels
    DTR_ASSERT_EQ_INT(col7, 0);
    DTR_ASSERT(col3 > 0);

    // Reset palette
    dtr_gfx_pal(gfx, 7, 7, false);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Print — text wrapping at framebuffer right edge
// ------------------------------------------------------------------

static void test_gfx_print_right_edge(void)
{
    /*
     * FB width = 16; built-in font is 4px wide + 1px gap = 5px per char.
     * Printing 4 characters = 20px total → last char extends past edge.
     * Characters that start off-screen should be clipped but not crash.
     */
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    int32_t         adv;
    int32_t         count;

    dtr_gfx_cls(gfx, 0);
    adv = dtr_gfx_print(gfx, "AAAA", 0, 0, 7);

    DTR_ASSERT(adv > 0);

    count = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 7) {
            ++count;
        }
    }
    // Some pixels drawn, but not all 4 chars fully visible
    DTR_ASSERT(count > 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Print — very long multi-line string
// ------------------------------------------------------------------

static void test_gfx_print_multiline_stress(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    int32_t         count;

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_print(gfx, "A\nB\nC\nD\nE\nF", 0, 0, 7);

    // 6 lines × DTR_FONT_H=6 = 36px; FB height=16 → last lines clipped
    count = 0;
    for (int32_t i = 0; i < TW * TH; ++i) {
        if (gfx->framebuffer[i] == 7) {
            ++count;
        }
    }
    // At least some pixels visible
    DTR_ASSERT(count > 0);
    // cursor_y should have advanced through all lines
    DTR_ASSERT(gfx->cursor_y > TH);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Map draw — viewport offset (src_x/src_y > 0)
// ------------------------------------------------------------------

static void test_gfx_map_draw_viewport_offset(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[16 * 8]; // 2×1 tiles, each 8×8

    // Tile 0 (cols 0-7) = colour 2, Tile 1 (cols 8-15) = colour 5
    for (int32_t row = 0; row < 8; ++row) {
        for (int32_t col = 0; col < 8; ++col) {
            sheet_data[row * 16 + col] = 2;
        }
        for (int32_t col = 8; col < 16; ++col) {
            sheet_data[row * 16 + col] = 5;
        }
    }

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 16;
    gfx->sheet.height = 8;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 2;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 2;

    // 3×1 map: [tile1, tile2, tile1] (1-based tile IDs)
    int32_t tiles[] = {1, 2, 1};

    dtr_gfx_cls(gfx, 0);

    // Draw starting from tile column 1 (skip first tile), 2 tiles wide
    dtr_gfx_map_draw(gfx, tiles, 3, 1, 1, 0, 2, 1, 0, 0, 8, 8);

    // First visible tile should be tile 2 (colour 5)
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 4, 4), 5);
    // Second visible tile should be tile 1 (colour 2)
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 12, 4), 2);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Map draw — non-square tiles (tile_pw != tile_ph)
// ------------------------------------------------------------------

static void test_gfx_map_draw_nonsquare_tiles(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    uint8_t         sheet_data[16 * 4]; // 16×4 sheet

    // Single 16×4 tile filled with colour 3
    memset(sheet_data, 3, sizeof(sheet_data));

    gfx->sheet.pixels = sheet_data;
    gfx->sheet.width  = 16;
    gfx->sheet.height = 4;
    gfx->sheet.tile_w = 16;
    gfx->sheet.tile_h = 4;
    gfx->sheet.cols   = 1;
    gfx->sheet.rows   = 1;
    gfx->sheet.count  = 1;

    int32_t tiles[] = {1};

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_map_draw(gfx, tiles, 1, 1, 0, 0, 1, 1, 0, 0, 16, 4);

    // Pixels inside the tile area should be drawn
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 3);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 3), 3);

    // Pixel below the tile (row 4) should still be background
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 4), 0);

    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Zero-size framebuffer
// ------------------------------------------------------------------

static void test_gfx_create_zero_size(void)
{
    dtr_graphics_t *gfx;

    // Zero dimensions — should either return NULL or handle gracefully
    gfx = dtr_gfx_create(0, 0);
    if (gfx != NULL) {
        dtr_gfx_destroy(gfx);
    }
    // No crash is the assertion
    DTR_PASS();
}

static void test_gfx_resize(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    dtr_graphics_t *layer;

    dtr_gfx_cls(gfx, 3);
    gfx->color = 5;
    dtr_gfx_clip(gfx, 2, 2, 4, 4);
    layer = dtr_gfx_overlay(gfx);
    DTR_ASSERT_NOT_NULL(layer);
    dtr_gfx_pset(layer, 1, 1, DTR_OVERLAY_RED);

    DTR_ASSERT(dtr_gfx_resize(gfx, 200, 100));
    DTR_ASSERT_EQ_INT(gfx->width, 200);
    DTR_ASSERT_EQ_INT(gfx->height, 100);
    // Cleared, with the whole screen to draw on; the drawing colour stays
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 0);
    DTR_ASSERT_EQ_INT(gfx->clip_w, 200);
    DTR_ASSERT_EQ_INT(gfx->clip_h, 100);
    DTR_ASSERT_EQ_INT(gfx->color, 5);
    dtr_gfx_pset(gfx, 199, 99, 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 199, 99), 7);
    // The overlay follows
    DTR_ASSERT(gfx->overlay == layer);
    DTR_ASSERT_EQ_INT(layer->width, 200);
    DTR_ASSERT_EQ_INT(layer->framebuffer[1 * 200 + 1], 0);
    dtr_gfx_pset(layer, 199, 99, DTR_OVERLAY_RED);
    dtr_gfx_flip(gfx);
    DTR_ASSERT_EQ_INT((int32_t)gfx->pixels[99 * 200 + 199], (int32_t)0xFF004DFFu);

    // The same size changes nothing; a size under 1 is refused
    dtr_gfx_pset(gfx, 0, 0, 7);
    DTR_ASSERT(dtr_gfx_resize(gfx, 200, 100));
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 0, 0), 7);
    DTR_ASSERT(!dtr_gfx_resize(gfx, 0, 100));
    DTR_ASSERT(!dtr_gfx_resize(gfx, 200, -1));
    DTR_ASSERT(!dtr_gfx_resize(NULL, 10, 10));
    DTR_ASSERT_EQ_INT(gfx->width, 200);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Text measurement
// ------------------------------------------------------------------

static void test_gfx_text_width_and_height(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);
    int32_t         w;
    int32_t         h;

    // Single character: 4px wide (no trailing spacing)
    w = dtr_gfx_text_width(gfx, "A");
    DTR_ASSERT_EQ_INT(w, DTR_FONT_W);

    // Two characters: 4 + 1 + 4 = 9
    w = dtr_gfx_text_width(gfx, "AB");
    DTR_ASSERT_EQ_INT(w, DTR_FONT_W * 2 + 1);

    // Multi-line: widest line wins
    w = dtr_gfx_text_width(gfx, "AB\nC");
    DTR_ASSERT_EQ_INT(w, DTR_FONT_W * 2 + 1);

    // Height: 1 line = DTR_FONT_H, 2 lines = 2*DTR_FONT_H
    h = dtr_gfx_text_height(gfx, "A");
    DTR_ASSERT_EQ_INT(h, DTR_FONT_H);

    h = dtr_gfx_text_height(gfx, "A\nB");
    DTR_ASSERT_EQ_INT(h, DTR_FONT_H * 2);

    // Empty: width = 0, height = 1 line
    w = dtr_gfx_text_width(gfx, "");
    DTR_ASSERT_EQ_INT(w, 0);
    h = dtr_gfx_text_height(gfx, "");
    DTR_ASSERT_EQ_INT(h, DTR_FONT_H);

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

    DTR_TEST_BEGIN("test_graphics");

    DTR_RUN_TEST(test_gfx_create_destroy);
    DTR_RUN_TEST(test_gfx_destroy_null);
    DTR_RUN_TEST(test_gfx_cls);
    DTR_RUN_TEST(test_gfx_pset_pget);
    DTR_RUN_TEST(test_gfx_pget_out_of_bounds);
    DTR_RUN_TEST(test_gfx_pset_clipped);
    DTR_RUN_TEST(test_gfx_camera);
    DTR_RUN_TEST(test_gfx_clip);
    DTR_RUN_TEST(test_gfx_draw_pal);
    DTR_RUN_TEST(test_gfx_palette_hex);
    DTR_RUN_TEST(test_gfx_palette_hex_rejects);
    DTR_RUN_TEST(test_gfx_pal_set);
    DTR_RUN_TEST(test_gfx_set_palette);
    DTR_RUN_TEST(test_gfx_remove_color);
    DTR_RUN_TEST(test_gfx_missing_colors);
    DTR_RUN_TEST(test_gfx_overlay);
    DTR_RUN_TEST(test_gfx_png_quantises_to_palette);
    DTR_RUN_TEST(test_gfx_transparency);
    DTR_RUN_TEST(test_gfx_color);
    DTR_RUN_TEST(test_gfx_cursor);
    DTR_RUN_TEST(test_gfx_line_horizontal);
    DTR_RUN_TEST(test_gfx_line_vertical);
    DTR_RUN_TEST(test_gfx_line_diagonal_clip);
    DTR_RUN_TEST(test_gfx_line_single_point);
    DTR_RUN_TEST(test_gfx_rectfill);
    DTR_RUN_TEST(test_gfx_rect_outline);
    DTR_RUN_TEST(test_gfx_circ_basic);
    DTR_RUN_TEST(test_gfx_circfill_basic);
    DTR_RUN_TEST(test_gfx_circ_at_boundary);
    DTR_RUN_TEST(test_gfx_circ_zero_radius);
    DTR_RUN_TEST(test_gfx_rectfill_clipped);
    DTR_RUN_TEST(test_gfx_rect_fully_outside);
    DTR_RUN_TEST(test_gfx_sprite_flags);
    DTR_RUN_TEST(test_gfx_sprite_flags_oob);
    DTR_RUN_TEST(test_gfx_sget_sset_basic);
    DTR_RUN_TEST(test_gfx_sget_oob);
    DTR_RUN_TEST(test_gfx_sset_oob);
    DTR_RUN_TEST(test_gfx_sget_null_sheet);
    DTR_RUN_TEST(test_gfx_fill_pattern);
    DTR_RUN_TEST(test_gfx_flip);
    DTR_RUN_TEST(test_gfx_reset);
    DTR_RUN_TEST(test_gfx_poly_outline);
    DTR_RUN_TEST(test_gfx_polyfill);
    DTR_RUN_TEST(test_gfx_poly_degenerate);
    DTR_RUN_TEST(test_gfx_font_custom_and_reset);
    DTR_RUN_TEST(test_gfx_dl_begin_end);
    DTR_RUN_TEST(test_gfx_dl_queue_and_sort);
    DTR_RUN_TEST(test_gfx_dl_overflow);
    DTR_RUN_TEST(test_gfx_dl_overflow_sspr);
    DTR_RUN_TEST(test_gfx_dl_overflow_spr_rot);
    DTR_RUN_TEST(test_gfx_dl_overflow_spr_affine);
    DTR_RUN_TEST(test_gfx_flip_odd_size);
    DTR_RUN_TEST(test_gfx_rgba_to_argb);
    DTR_RUN_TEST(test_gfx_polyfill_single_point);
    DTR_RUN_TEST(test_gfx_polyfill_two_points);
    DTR_RUN_TEST(test_gfx_circ_negative_radius);
    DTR_RUN_TEST(test_gfx_fill_pattern_all);
    DTR_RUN_TEST(test_gfx_tri_outline);
    DTR_RUN_TEST(test_gfx_trifill);
    DTR_RUN_TEST(test_gfx_trifill_clipped);
    DTR_RUN_TEST(test_gfx_print_basic);
    DTR_RUN_TEST(test_gfx_print_newline);
    DTR_RUN_TEST(test_gfx_print_empty);
    DTR_RUN_TEST(test_gfx_print_scaled);
    DTR_RUN_TEST(test_gfx_print_scaled_matches_model);
    DTR_RUN_TEST(test_gfx_print_scaled_custom_font);
    DTR_RUN_TEST(test_gfx_custom_font_far_glyph);
    DTR_RUN_TEST(test_gfx_font_sizes);
    DTR_RUN_TEST(test_gfx_font_styles);
    DTR_RUN_TEST(test_gfx_text_past_ascii);
#if DEV_BUILD
    DTR_RUN_TEST(test_gfx_stand_in);
#endif
    DTR_RUN_TEST(test_gfx_wrap_past_ascii);
    DTR_RUN_TEST(test_gfx_custom_font_past_ascii);
    DTR_RUN_TEST(test_gfx_font_variable);
    DTR_RUN_TEST(test_gfx_spr_basic);
    DTR_RUN_TEST(test_gfx_spr_null_sheet);
    DTR_RUN_TEST(test_gfx_spr_out_of_range);
    DTR_RUN_TEST(test_gfx_spr_flip);
    DTR_RUN_TEST(test_gfx_spr_flip_x_wide);
    DTR_RUN_TEST(test_gfx_spr_batch_matches_individual);
    DTR_RUN_TEST(test_gfx_spr_batch_wide_matches_individual);
    DTR_RUN_TEST(test_gfx_spr_batch_many_tiles);
    DTR_RUN_TEST(test_gfx_spr_batch_refreshes_tiles);
    DTR_RUN_TEST(test_gfx_spr_batch_empty);
    DTR_RUN_TEST(test_gfx_spr_rows_match_model);
    DTR_RUN_TEST(test_gfx_map_rows_match_model);
    DTR_RUN_TEST(test_gfx_pal_counts_follow_state);
    DTR_RUN_TEST(test_gfx_flip_matches_model);
    DTR_RUN_TEST(test_gfx_sspr_basic);
    DTR_RUN_TEST(test_gfx_sspr_null_sheet);
    DTR_RUN_TEST(test_gfx_spr_rot_basic);
    DTR_RUN_TEST(test_gfx_spr_rot_null_sheet);
    DTR_RUN_TEST(test_gfx_spr_rot_out_of_range);
    DTR_RUN_TEST(test_gfx_spr_affine_basic);
    DTR_RUN_TEST(test_gfx_spr_affine_null_sheet);
    DTR_RUN_TEST(test_gfx_spr_affine_zero_det);
    DTR_RUN_TEST(test_gfx_tilemap_basic);
    DTR_RUN_TEST(test_gfx_text_metrics_saturate);
    DTR_RUN_TEST(test_gfx_tilemap_camera_at_int_limit);
    DTR_RUN_TEST(test_gfx_screen_pal);
    DTR_RUN_TEST(test_gfx_load_sheet_hex_basic);
    DTR_RUN_TEST(test_gfx_load_sheet_hex_bad_length);
    DTR_RUN_TEST(test_gfx_load_sheet_hex_bad_char);
    DTR_RUN_TEST(test_gfx_load_sheet_hex_null);
    DTR_RUN_TEST(test_gfx_load_sheet_hex_uppercase);
    DTR_RUN_TEST(test_gfx_load_sheet_hex_trailing_whitespace);
    DTR_RUN_TEST(test_gfx_load_sheet_hex_rows);
    DTR_RUN_TEST(test_gfx_load_sheet_hex_bad_rows);
    DTR_RUN_TEST(test_gfx_load_flags_hex_basic);
    DTR_RUN_TEST(test_gfx_load_flags_hex_eight);
    DTR_RUN_TEST(test_gfx_load_flags_hex_short);
    DTR_RUN_TEST(test_gfx_load_flags_hex_bad_length);
    DTR_RUN_TEST(test_gfx_load_flags_hex_trailing_newline);
    DTR_RUN_TEST(test_gfx_load_flags_hex_lines);
    DTR_RUN_TEST(test_gfx_spr_fill_pattern);
    DTR_RUN_TEST(test_gfx_spr_with_camera);
    DTR_RUN_TEST(test_gfx_spr_fast_path_clip);
    DTR_RUN_TEST(test_gfx_sspr_scale_up);
    DTR_RUN_TEST(test_gfx_sspr_scale_down);
    DTR_RUN_TEST(test_gfx_sspr_clip);
    DTR_RUN_TEST(test_gfx_sspr_zero_dims);
    DTR_RUN_TEST(test_gfx_map_draw_basic);
    DTR_RUN_TEST(test_gfx_map_draw_empty_tiles);
    DTR_RUN_TEST(test_gfx_map_draw_null_inputs);
    DTR_RUN_TEST(test_gfx_map_draw_with_camera);
    DTR_RUN_TEST(test_gfx_spr_rot_with_pattern);
    DTR_RUN_TEST(test_gfx_spr_rot_with_camera);
    DTR_RUN_TEST(test_gfx_spr_rot_offscreen);
    DTR_RUN_TEST(test_gfx_spr_affine_with_pattern);
    DTR_RUN_TEST(test_gfx_spr_affine_with_camera);
    DTR_RUN_TEST(test_gfx_spr_affine_offscreen);
    DTR_RUN_TEST(test_gfx_spr_affine_rotated);
    DTR_RUN_TEST(test_gfx_sspr_with_pattern);
    DTR_RUN_TEST(test_gfx_sspr_with_camera);
    DTR_RUN_TEST(test_gfx_sspr_offscreen);
    DTR_RUN_TEST(test_gfx_map_draw_transparency);
    DTR_RUN_TEST(test_gfx_map_draw_with_pattern);
    DTR_RUN_TEST(test_gfx_map_draw_pattern_second_column);
    DTR_RUN_TEST(test_gfx_fill_huge_extents);
    DTR_RUN_TEST(test_gfx_circfill_huge_top_rows);
    DTR_RUN_TEST(test_gfx_map_draw_partial_clip);
    DTR_RUN_TEST(test_gfx_print_with_camera);
    DTR_RUN_TEST(test_gfx_print_offscreen);
    DTR_RUN_TEST(test_gfx_print_with_pattern);
    DTR_RUN_TEST(test_gfx_print_custom_font_draws);
    DTR_RUN_TEST(test_gfx_print_special_chars);
    DTR_RUN_TEST(test_gfx_print_pal_remap);
    DTR_RUN_TEST(test_gfx_print_right_edge);
    DTR_RUN_TEST(test_gfx_print_multiline_stress);
    DTR_RUN_TEST(test_gfx_map_draw_viewport_offset);
    DTR_RUN_TEST(test_gfx_map_draw_nonsquare_tiles);
    DTR_RUN_TEST(test_gfx_create_zero_size);
    DTR_RUN_TEST(test_gfx_resize);
    DTR_RUN_TEST(test_gfx_text_width_and_height);

    DTR_TEST_END();
}
