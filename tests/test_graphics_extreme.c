/**
 * \file            test_graphics_extreme.c
 * \brief           Drawing with extreme coordinates and camera offsets
 *
 * Every drawing function is called with coordinates and camera offsets at
 * the ends of the int32 range. Each call must return quickly, write only
 * inside the framebuffer, and (under the asan preset's UBSan) never
 * overflow signed arithmetic.
 */

#include "graphics.h"
#include "test_harness.h"

#include <string.h>
#include <time.h>

#define TW 64
#define TH 48

static const int32_t prv_values[] = {
    INT32_MIN,
    INT32_MIN + 1,
    -2000000000,
    -1073741824,
    -100000,
    -1,
    0,
    1,
    20,
    100000,
    1073741824,
    2000000000,
    INT32_MAX - 1,
    INT32_MAX,
};

#define VALUE_COUNT ((int32_t)(sizeof(prv_values) / sizeof(prv_values[0])))

static uint8_t prv_sheet[32 * 32];

static dtr_graphics_t *prv_create(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(TW, TH);

    for (int32_t i = 0; i < 32 * 32; ++i) {
        prv_sheet[i] = (uint8_t)(1 + (i % 7));
    }
    gfx->sheet.pixels = prv_sheet;
    gfx->sheet.width  = 32;
    gfx->sheet.height = 32;
    gfx->sheet.tile_w = 8;
    gfx->sheet.tile_h = 8;
    gfx->sheet.cols   = 4;
    gfx->sheet.rows   = 4;
    gfx->sheet.count  = 16;
    return gfx;
}

static void prv_destroy(dtr_graphics_t *gfx)
{
    gfx->sheet.pixels = NULL;
    dtr_gfx_destroy(gfx);
}

/** Seconds of CPU time since start. */
static double prv_elapsed(clock_t start)
{
    return (double)(clock() - start) / (double)CLOCKS_PER_SEC;
}

/** Draw every primitive at (a, b) with size/radius c. */
static void prv_draw_primitives(dtr_graphics_t *gfx, int32_t a, int32_t b, int32_t c)
{
    int32_t pts[8] = {a, b, c, a, b, c, 10, 10};

    dtr_gfx_pset(gfx, a, b, 7);
    (void)dtr_gfx_pget(gfx, a, b);
    dtr_gfx_line(gfx, a, b, c, a, 7);
    dtr_gfx_line(gfx, a, a, b, b, 7);
    dtr_gfx_line(gfx, 0, 0, a, b, 7);
    dtr_gfx_rect(gfx, a, b, c, a, 7);
    dtr_gfx_rectfill(gfx, a, b, c, a, 7);
    dtr_gfx_circ(gfx, a, b, c, 7);
    dtr_gfx_circfill(gfx, a, b, c, 7);
    dtr_gfx_tri(gfx, a, b, c, a, 0, 0, 7);
    dtr_gfx_trifill(gfx, a, b, c, a, 0, 0, 7);
    dtr_gfx_poly(gfx, pts, 4, 7);
    dtr_gfx_polyfill(gfx, pts, 4, 7);
}

/** Draw every sprite, text and map function at (a, b) with size c. */
static void prv_draw_sprites(dtr_graphics_t *gfx, int32_t a, int32_t b, int32_t c)
{
    const int32_t tiles[4] = {1, 2, 3, 4};
    int32_t       size     = (c > 0 && c < 64) ? c : 16;

    (void)dtr_gfx_print(gfx, "Hi", a, b, 7);
    (void)dtr_gfx_print_wrapped(gfx, "Hello world", a, b, 20, 7);
    dtr_gfx_spr(gfx, 1, a, b, 1, 1, false, false);
    dtr_gfx_spr(gfx, 1, a, b, 2, 2, true, true);
    dtr_gfx_sspr(gfx, 0, 0, 16, 16, a, b, size, size, false, false);
    dtr_gfx_nine_slice(gfx, 0, 0, 24, 24, a, b, size, size, 8);
    dtr_gfx_spr_rot(gfx, 1, a, b, 0.5f, 4, 4);
    dtr_gfx_spr_affine(gfx, 1, a, b, 4.0f, 4.0f, 0.7f, 0.7f);
    dtr_gfx_map_draw(gfx, tiles, 2, 2, 0, 0, 2, 2, a, b, 8, 8);
    dtr_gfx_tex(gfx, a, b, c, size);
    dtr_gfx_tline(gfx, a, b, c, a, a, b, 0.5, -0.5);
    dtr_gfx_tline(gfx, 0, 0, a, b, 1e300, -1e300, 1e300, c);
    dtr_gfx_tex_reset(gfx);
    dtr_gfx_tline(gfx, a, 0, b, 0, c, a, b, c);
    dtr_gfx_tline(gfx, 0, a, 0, b, a, b, c, a);
    // Lit from a map of a single point, from as far away as the line is
    (void)dtr_gfx_shades(gfx, gfx->sheet.pixels, 1, 1, true);
    (void)dtr_gfx_light_map(gfx, 1, 1, gfx->sheet.pixels, NULL);
    dtr_gfx_light_from(gfx, a, b, c);
    dtr_gfx_tline(gfx, 0, a, b, 0, a, b, c, a);
    {
        const dtr_lamp_t lamps[] = {
            {a, b, c, size}, {b, a, 1e300, 1e-300}, {0, 0, 1e-300, 1e300}, {1e300, -1e300, c, c}};
        const double rings[] = {1.0, (double)c, 1e300};

        (void)dtr_gfx_relight(gfx, lamps, 4, rings, 3, c);
        (void)dtr_gfx_relight(gfx, lamps, 4, rings, 3, size);
    }
    dtr_gfx_shades_reset(gfx);
}

static void test_extreme_coordinates_no_camera(void)
{
    dtr_graphics_t *gfx   = prv_create();
    clock_t         start = clock();

    for (int32_t i = 0; i < VALUE_COUNT; ++i) {
        for (int32_t j = 0; j < VALUE_COUNT; ++j) {
            for (int32_t k = 0; k < VALUE_COUNT; ++k) {
                prv_draw_primitives(gfx, prv_values[i], prv_values[j], prv_values[k]);
            }
            prv_draw_sprites(gfx, prv_values[i], prv_values[j], 16);
        }
    }

    // About 40,000 calls: each must clip instead of walking the whole shape
    DTR_ASSERT(prv_elapsed(start) < 20.0);
    prv_destroy(gfx);
    DTR_PASS();
}

static void test_extreme_camera_offsets(void)
{
    dtr_graphics_t *gfx   = prv_create();
    clock_t         start = clock();

    for (int32_t cx = 0; cx < VALUE_COUNT; ++cx) {
        for (int32_t cy = 0; cy < VALUE_COUNT; cy += 3) {
            dtr_gfx_camera(gfx, prv_values[cx], prv_values[cy]);
            for (int32_t i = 0; i < VALUE_COUNT; i += 2) {
                for (int32_t j = 0; j < VALUE_COUNT; j += 2) {
                    prv_draw_primitives(gfx, prv_values[i], prv_values[j], 1000000000);
                    prv_draw_primitives(gfx, prv_values[i], prv_values[j], 5);
                    prv_draw_sprites(gfx, prv_values[i], prv_values[j], 16);
                }
            }
        }
    }
    dtr_gfx_camera(gfx, 0, 0);

    DTR_ASSERT(prv_elapsed(start) < 20.0);
    prv_destroy(gfx);
    DTR_PASS();
}

static void test_huge_outline_circle_draws_visible_arc(void)
{
    dtr_graphics_t *gfx = prv_create();

    // Centre far left: the right edge of the circle crosses x = 10
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_circ(gfx, 10 - 1000000, 20, 1000000, 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 10, 20), 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 9, 20), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 11, 20), 0);

    // A circle around the whole screen draws nothing on it
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_circ(gfx, 30, 20, 2000000000, 7);
    for (int32_t y = 0; y < TH; ++y) {
        for (int32_t x = 0; x < TW; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, x, y), 0);
        }
    }
    prv_destroy(gfx);
    DTR_PASS();
}

/** Lines that cross the screen edges in different ways (x0, y0, x1, y1). */
static const int32_t prv_lines[][4] = {
    {-300, 3, 600, 30},
    {600, 30, -300, 3},
    {-50, -70, 90, 120},
    {10, -500, 20, 900},
    {-900, 47, 900, -1},
    {63, -2, -1, 49},
    {-5, 10, 70, 11},
    {31, 100, 33, -100},
    {-77, -77, 33, 200},
    {200, -13, -40, 30},
    {0, 0, 63, 47},
    {64, 48, -1, -1},
};

/** Bresenham with dtr_gfx_pset per pixel: the expected output. */
static void prv_reference_line(dtr_graphics_t *gfx, int32_t x0, int32_t y0, int32_t x1, int32_t y1)
{
    int32_t dx_val = (x1 > x0) ? x1 - x0 : x0 - x1;
    int32_t dy_val = -((y1 > y0) ? y1 - y0 : y0 - y1);
    int32_t sx_val = (x0 < x1) ? 1 : -1;
    int32_t sy_val = (y0 < y1) ? 1 : -1;
    int32_t err    = dx_val + dy_val;

    for (;;) {
        int32_t err2;

        dtr_gfx_pset(gfx, x0, y0, 7);
        if (x0 == x1 && y0 == y1) {
            break;
        }
        err2 = 2 * err;
        if (err2 >= dy_val) {
            err += dy_val;
            x0 += sx_val;
        }
        if (err2 <= dx_val) {
            err += dx_val;
            y0 += sy_val;
        }
    }
}

static void test_long_line_draws_visible_part(void)
{
    dtr_graphics_t *gfx = prv_create();

    // A diagonal far longer than the screen still passes through (5, 5)
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_line(gfx, -1000000000, -1000000000, 1000000000, 1000000000, 7);
    for (int32_t i = 0; i < TH; ++i) {
        DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, i, i), 7);
    }
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 6, 5), 0);

    // Clipping must not move pixels: compare with plain Bresenham via pset
    for (int32_t n = 0; n < (int32_t)(sizeof(prv_lines) / sizeof(prv_lines[0])); ++n) {
        const int32_t *ln = prv_lines[n];
        uint8_t        expected[TW * TH];

        dtr_gfx_cls(gfx, 0);
        prv_reference_line(gfx, ln[0], ln[1], ln[2], ln[3]);
        memcpy(expected, gfx->framebuffer, sizeof(expected));
        dtr_gfx_cls(gfx, 0);
        dtr_gfx_line(gfx, ln[0], ln[1], ln[2], ln[3], 7);
        DTR_ASSERT(memcmp(expected, gfx->framebuffer, sizeof(expected)) == 0);
    }
    prv_destroy(gfx);
    DTR_PASS();
}

static void test_negative_radius_circ_draws_a_pixel(void)
{
    dtr_graphics_t *gfx = prv_create();

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_circ(gfx, 10, 10, -5, 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 10, 10), 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 15, 10), 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 5, 10), 0);
    prv_destroy(gfx);
    DTR_PASS();
}

static void test_clip_extremes(void)
{
    dtr_graphics_t *gfx = prv_create();

    dtr_gfx_clip(gfx, 10, 10, INT32_MAX, INT32_MAX);
    DTR_ASSERT_EQ_INT(gfx->clip_x, 10);
    DTR_ASSERT_EQ_INT(gfx->clip_y, 10);
    DTR_ASSERT_EQ_INT(gfx->clip_w, TW - 10);
    DTR_ASSERT_EQ_INT(gfx->clip_h, TH - 10);

    // A rectangle far off to either side is empty, with a non-negative size
    dtr_gfx_clip(gfx, INT32_MAX, INT32_MAX, 5, 5);
    DTR_ASSERT_EQ_INT(gfx->clip_w, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_h, 0);
    dtr_gfx_clip(gfx, INT32_MIN, INT32_MIN, 5, 5);
    DTR_ASSERT_EQ_INT(gfx->clip_w, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_h, 0);

    // Straddling the left edge keeps the part inside
    dtr_gfx_clip(gfx, -5, -5, 15, 15);
    DTR_ASSERT_EQ_INT(gfx->clip_x, 0);
    DTR_ASSERT_EQ_INT(gfx->clip_w, 10);

    for (int32_t i = 0; i < VALUE_COUNT; ++i) {
        for (int32_t j = 0; j < VALUE_COUNT; ++j) {
            dtr_gfx_clip(gfx, prv_values[i], prv_values[j], prv_values[j], prv_values[i]);
            DTR_ASSERT(gfx->clip_w >= 0 && gfx->clip_x + gfx->clip_w <= TW);
            DTR_ASSERT(gfx->clip_h >= 0 && gfx->clip_y + gfx->clip_h <= TH);
        }
    }
    dtr_gfx_clip_reset(gfx);
    prv_destroy(gfx);
    DTR_PASS();
}

static void test_sspr_extreme_source_sizes(void)
{
    dtr_graphics_t *gfx = prv_create();

    // sw << 16 overflowed an int32 from 32768 up
    for (int32_t i = 0; i < VALUE_COUNT; ++i) {
        for (int32_t j = 0; j < VALUE_COUNT; ++j) {
            dtr_gfx_sspr(gfx, 0, 0, prv_values[i], prv_values[j], 0, 0, 16, 16, false, false);
            dtr_gfx_sspr(
                gfx, prv_values[i], prv_values[j], 40000, 70000, 3, 3, 16, 16, false, false);
            dtr_gfx_sspr(gfx, 0, 0, prv_values[i], prv_values[j], 0, 0, 16, 16, true, true);
            dtr_gfx_sspr(gfx, prv_values[i], prv_values[j], 40000, 70000, 3, 3, 16, 16, true, true);
            dtr_gfx_sspr(
                gfx, 5, 5, 40000, 40000, prv_values[i], prv_values[j], 16000, 16000, true, true);
            dtr_gfx_sspr(
                gfx, 5, 5, 40000, 40000, prv_values[i], prv_values[j], 16000, 16000, false, false);
        }
    }
    prv_destroy(gfx);
    DTR_PASS();
}

/** Opaque pixels drawn after clearing the framebuffer. */
static int32_t prv_count_drawn(const dtr_graphics_t *gfx)
{
    int32_t count = 0;

    for (int32_t i = 0; i < TW * TH; ++i) {
        count += gfx->framebuffer[i] != 0;
    }
    return count;
}

static void test_spr_rot_footprint(void)
{
    // An opaque 8x8 sprite covers 64 pixels at any angle, give or take the edge
    for (int32_t step = 0; step < 24; ++step) {
        dtr_graphics_t *gfx   = prv_create();
        float           angle = 0.3f + 0.2f * (float)step;
        int32_t         count;

        dtr_gfx_cls(gfx, 0);
        dtr_gfx_spr_rot(gfx, 1, 30, 24, angle, 4, 4);
        count = prv_count_drawn(gfx);
        DTR_ASSERT(count >= 58 && count <= 70);
        prv_destroy(gfx);
    }
    DTR_PASS();
}

static void test_spr_rot_right_angles_are_exact(void)
{
    const float angles[4] = {0.0f, 1.5707964f, 3.1415927f, 4.712389f};

    for (int32_t idx = 0; idx < 4; ++idx) {
        dtr_graphics_t *gfx   = prv_create();
        int32_t         min_x = TW;
        int32_t         max_x = -1;

        dtr_gfx_cls(gfx, 0);
        dtr_gfx_spr_rot(gfx, 1, 30, 24, angles[idx], 4, 4);
        DTR_ASSERT_EQ_INT(prv_count_drawn(gfx), 64);
        for (int32_t y = 0; y < TH; ++y) {
            for (int32_t x = 0; x < TW; ++x) {
                if (gfx->framebuffer[y * TW + x] != 0) {
                    min_x = x < min_x ? x : min_x;
                    max_x = x > max_x ? x : max_x;
                }
            }
        }
        // Turned about its centre, a square covers the same 8x8 block
        DTR_ASSERT_EQ_INT(min_x, 26);
        DTR_ASSERT_EQ_INT(max_x, 33);
        prv_destroy(gfx);
    }
    DTR_PASS();
}

static void test_spr_affine_infinite_basis_stays_bounded(void)
{
    dtr_graphics_t *gfx = prv_create();
    const float     inf = 1.0e30f * 1.0e30f;
    const float     nan = inf - inf;

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr_affine(gfx, 1, 30, 24, 4.0f, 4.0f, inf, 0.0f);
    dtr_gfx_spr_affine(gfx, 1, 30, 24, 4.0f, 4.0f, 0.0f, -inf);
    dtr_gfx_spr_affine(gfx, 1, 30, 24, 4.0f, 4.0f, nan, 1.0f);
    dtr_gfx_spr_affine(gfx, 1, 30, 24, nan, inf, 1.0f, 0.0f);
    dtr_gfx_spr_rot(gfx, 1, 30, 24, inf, 4, 4);
    // Nothing legitimate maps onto the sprite: no clip-rect-sized fill
    DTR_ASSERT(prv_count_drawn(gfx) < 64);
    prv_destroy(gfx);
    DTR_PASS();
}

// The centre has a value of its own: -1 is a point like any other, a pixel outside the sprite
static void test_spr_rot_pivot_centre(void)
{
    dtr_graphics_t *gfx = prv_create();
    uint8_t         expected[TW * TH];

    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr_rot(gfx, 1, 30, 24, 0.9f, 4, 4);
    memcpy(expected, gfx->framebuffer, sizeof(expected));
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr_rot(gfx, 1, 30, 24, 0.9f, DTR_GFX_PIVOT_CENTRE, DTR_GFX_PIVOT_CENTRE);
    DTR_ASSERT(memcmp(expected, gfx->framebuffer, sizeof(expected)) == 0);
    DTR_ASSERT(prv_count_drawn(gfx) > 0);

    // Not turned, a pivot is where the sprite's corner is from x, y
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr(gfx, 1, 31, 25, 1, 1, false, false);
    memcpy(expected, gfx->framebuffer, sizeof(expected));
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr_rot(gfx, 1, 30, 24, 0.0f, -1, -1);
    DTR_ASSERT(memcmp(expected, gfx->framebuffer, sizeof(expected)) == 0);
    prv_destroy(gfx);
    DTR_PASS();
}

static void test_spr_affine_scale_footprint(void)
{
    dtr_graphics_t *gfx = prv_create();

    // Scale 2 (rot_x = 2): the 8x8 sprite fills 16x16, not 15x15
    dtr_gfx_cls(gfx, 0);
    dtr_gfx_spr_affine(gfx, 1, 10, 10, 0.0f, 0.0f, 2.0f, 0.0f);
    DTR_ASSERT_EQ_INT(prv_count_drawn(gfx), 256);
    DTR_ASSERT(dtr_gfx_pget(gfx, 25, 25) != 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(gfx, 26, 26), 0);
    prv_destroy(gfx);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("test_graphics_extreme");
    DTR_RUN_TEST(test_negative_radius_circ_draws_a_pixel);
    DTR_RUN_TEST(test_huge_outline_circle_draws_visible_arc);
    DTR_RUN_TEST(test_long_line_draws_visible_part);
    DTR_RUN_TEST(test_extreme_coordinates_no_camera);
    DTR_RUN_TEST(test_extreme_camera_offsets);
    DTR_RUN_TEST(test_clip_extremes);
    DTR_RUN_TEST(test_sspr_extreme_source_sizes);
    DTR_RUN_TEST(test_spr_rot_footprint);
    DTR_RUN_TEST(test_spr_rot_right_angles_are_exact);
    DTR_RUN_TEST(test_spr_affine_scale_footprint);
    DTR_RUN_TEST(test_spr_rot_pivot_centre);
    DTR_RUN_TEST(test_spr_affine_infinite_basis_stays_bounded);
    DTR_TEST_END();
}
