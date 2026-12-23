/**
 * \file            test_cam.c
 * \brief           Unit tests for camera helper functions
 *
 * Tests camera set/get/reset/follow via the graphics camera API.
 */

#include "graphics.h"
#include "test_harness.h"

#include <math.h>

#define TW 64
#define TH 64

// ------------------------------------------------------------------
// cam.set / cam.get
// ------------------------------------------------------------------

static void test_cam_set_get(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera(gfx, 100, 200);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 100);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 200);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_cam_set_negative(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera(gfx, -50, -75);
    DTR_ASSERT_EQ_INT(gfx->camera_x, -50);
    DTR_ASSERT_EQ_INT(gfx->camera_y, -75);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_cam_set_zero(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera(gfx, 100, 100);
    dtr_gfx_camera(gfx, 0, 0);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 0);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// cam.reset
// ------------------------------------------------------------------

static void test_cam_reset(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera(gfx, 42, 99);
    // Reset = set to (0,0)
    dtr_gfx_camera(gfx, 0, 0);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 0);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_cam_default_zero(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 0);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// cam.follow (lerp toward target)
// ------------------------------------------------------------------

static void test_cam_follow_lerp(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera_follow(gfx, 100.0, 200.0, 0.5);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 50);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 100);
    dtr_gfx_camera_follow(gfx, 100.0, 200.0, 0.5);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 75);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 150);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// However slow, it gets there, from each side, and stays
static void test_cam_follow_arrives(void)
{
    static const double speeds[] = {0.5, 0.1, 0.02};
    dtr_graphics_t     *gfx;

    gfx = dtr_gfx_create(TW, TH);
    for (size_t idx = 0; idx < sizeof(speeds) / sizeof(speeds[0]); ++idx) {
        dtr_gfx_camera_set(gfx, 0, 100);
        for (int frame = 0; frame < 400; ++frame) {
            int32_t was_x = gfx->camera_x;
            int32_t was_y = gfx->camera_y;

            dtr_gfx_camera_follow(gfx, 100.0, -100.0, speeds[idx]);
            // Never back, nor past it
            DTR_ASSERT(gfx->camera_x >= was_x && gfx->camera_x <= 100);
            DTR_ASSERT(gfx->camera_y <= was_y && gfx->camera_y >= -100);
        }
        DTR_ASSERT_EQ_INT(gfx->camera_x, 100);
        DTR_ASSERT_EQ_INT(gfx->camera_y, -100);
    }
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// A HUD, drawn with the camera at 0, 0 in every frame, is not where it goes on from
static void test_cam_follow_past_a_hud(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera_follow(gfx, 15.0, -15.0, 0.1); // 1.5
    DTR_ASSERT_EQ_INT(gfx->camera_x, 1);
    dtr_gfx_camera(gfx, 0, 0);
    dtr_gfx_camera_follow(gfx, 15.0, -15.0, 0.1); // 2.85
    dtr_gfx_camera(gfx, 0, 0);
    dtr_gfx_camera_follow(gfx, 15.0, -15.0, 0.1); // 4.065
    DTR_ASSERT_EQ_INT(gfx->camera_x, 4);
    DTR_ASSERT_EQ_INT(gfx->camera_y, -5);
    for (int frame = 0; frame < 100; ++frame) {
        dtr_gfx_camera(gfx, 0, 0);
        dtr_gfx_camera_follow(gfx, 15.0, -15.0, 0.1);
    }
    DTR_ASSERT_EQ_INT(gfx->camera_x, 15);
    DTR_ASSERT_EQ_INT(gfx->camera_y, -15);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Past 0 it goes at the pace it has elsewhere: rounding toward 0 would keep it there twice as long
static void test_cam_follow_past_zero(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera_set(gfx, -3, 3);
    for (int step = 1; step <= 24; ++step) {
        double way = 0.25 * step;

        dtr_gfx_camera_follow(gfx, -3.0 + way, 3.0 - way, 1.0);
        DTR_ASSERT_EQ_INT(gfx->camera_x, -3 + step / 4);
        DTR_ASSERT_EQ_INT(gfx->camera_y, 3 - (step + 3) / 4);
    }
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Set at the pixel it is on, it keeps the way it made past that pixel, on each axis by itself
static void test_cam_follow_set_at_its_pixel(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera_follow(gfx, 15.0, -15.0, 0.1); // 1.5
    dtr_gfx_camera(gfx, 0, 0);
    dtr_gfx_camera_set(gfx, 1, 5);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 1);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 5);
    DTR_ASSERT_NEAR(gfx->follow_x, 1.5, 1e-9);
    DTR_ASSERT_NEAR(gfx->follow_y, 5.0, 1e-9);
    // Below 0 the pixel it is on is the one below its place: -1.5 is on -2
    dtr_gfx_camera_set(gfx, 0, 0);
    dtr_gfx_camera_follow(gfx, -15.0, -15.0, 0.1);
    DTR_ASSERT_EQ_INT(gfx->camera_x, -2);
    dtr_gfx_camera_set(gfx, -2, -2);
    DTR_ASSERT_NEAR(gfx->follow_x, -1.5, 1e-9);
    DTR_ASSERT_NEAR(gfx->follow_y, -1.5, 1e-9);
    // One that is no place leaves it there
    dtr_gfx_camera_follow(gfx, (double)NAN, (double)NAN, 0.1);
    DTR_ASSERT_EQ_INT(gfx->camera_x, -2);
    DTR_ASSERT_EQ_INT(gfx->camera_y, -2);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// Set at a place, as at the start of a level, it goes on from there
static void test_cam_follow_from_where_it_is_set(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera_follow(gfx, 15.0, 15.0, 1.0);
    dtr_gfx_camera_set(gfx, 50, 50);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 50);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 50);
    dtr_gfx_camera(gfx, 0, 0);
    dtr_gfx_camera_follow(gfx, 100.0, 100.0, 0.5);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 75);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 75);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_cam_follow_speed_one(void)
{
    dtr_graphics_t *gfx;

    // There at once, at the pixel that cam.set takes for a place between two
    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera_follow(gfx, 80.9, -60.9, 1.0);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 80);
    DTR_ASSERT_EQ_INT(gfx->camera_y, -61);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_cam_follow_speed_zero(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera_set(gfx, 30, 40);
    dtr_gfx_camera_follow(gfx, 200.0, 39.6, 0.0);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 30);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 40);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// A place that is no number leaves the camera, and one out of range is the last there is
static void test_cam_follow_odd_places(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_camera_set(gfx, 30, 40);
    dtr_gfx_camera_follow(gfx, (double)NAN, (double)INFINITY, 0.5);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 30);
    DTR_ASSERT_EQ_INT(gfx->camera_y, 40);
    dtr_gfx_camera_follow(gfx, 1e12, -1e12, 1.0);
    DTR_ASSERT_EQ_INT(gfx->camera_x, INT32_MAX);
    DTR_ASSERT_EQ_INT(gfx->camera_y, INT32_MIN);
    dtr_gfx_camera_follow(gfx, 10.0, 10.0, 1.0);
    DTR_ASSERT_EQ_INT(gfx->camera_x, 10);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Camera affects drawing
// ------------------------------------------------------------------

static void test_cam_offset_drawing(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    dtr_gfx_cls(gfx, 0);

    // Draw a pixel at (10,10) with camera offset (-5,-5)
    dtr_gfx_camera(gfx, -5, -5);
    dtr_gfx_pset(gfx, 10, 10, 7);

    // The pixel should appear at (10 - (-5), 10 - (-5)) = (15, 15)
    DTR_ASSERT_EQ_INT(gfx->framebuffer[15 * TW + 15], 7);

    // The raw position (10,10) should still be 0
    DTR_ASSERT_EQ_INT(gfx->framebuffer[10 * TW + 10], 0);

    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Text width / height
// ------------------------------------------------------------------

static void test_text_width_empty(void)
{
    dtr_graphics_t *gfx;

    gfx = dtr_gfx_create(TW, TH);
    DTR_ASSERT_EQ_INT(dtr_gfx_text_width(gfx, ""), 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_text_width_single_char(void)
{
    dtr_graphics_t *gfx;
    int32_t         w;

    gfx = dtr_gfx_create(TW, TH);
    w   = dtr_gfx_text_width(gfx, "A");
    // Default font: 4px wide, no trailing gap for single char
    DTR_ASSERT(w > 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_text_width_multichar(void)
{
    dtr_graphics_t *gfx;
    int32_t         w1;
    int32_t         w2;

    gfx = dtr_gfx_create(TW, TH);
    w1  = dtr_gfx_text_width(gfx, "AB");
    w2  = dtr_gfx_text_width(gfx, "ABCD");
    // Longer string should be wider
    DTR_ASSERT(w2 > w1);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_text_height_single_line(void)
{
    dtr_graphics_t *gfx;
    int32_t         h;

    gfx = dtr_gfx_create(TW, TH);
    h   = dtr_gfx_text_height(gfx, "hello");
    DTR_ASSERT(h > 0);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

static void test_text_height_multiline(void)
{
    dtr_graphics_t *gfx;
    int32_t         h1;
    int32_t         h2;

    gfx = dtr_gfx_create(TW, TH);
    h1  = dtr_gfx_text_height(gfx, "line1");
    h2  = dtr_gfx_text_height(gfx, "line1\nline2");
    // Two lines should be taller than one
    DTR_ASSERT(h2 > h1);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("cam (camera helpers) + text metrics");

    // set / get
    DTR_RUN_TEST(test_cam_set_get);
    DTR_RUN_TEST(test_cam_set_negative);
    DTR_RUN_TEST(test_cam_set_zero);

    // reset
    DTR_RUN_TEST(test_cam_reset);
    DTR_RUN_TEST(test_cam_default_zero);

    // follow (lerp)
    DTR_RUN_TEST(test_cam_follow_lerp);
    DTR_RUN_TEST(test_cam_follow_arrives);
    DTR_RUN_TEST(test_cam_follow_past_a_hud);
    DTR_RUN_TEST(test_cam_follow_past_zero);
    DTR_RUN_TEST(test_cam_follow_set_at_its_pixel);
    DTR_RUN_TEST(test_cam_follow_from_where_it_is_set);
    DTR_RUN_TEST(test_cam_follow_odd_places);
    DTR_RUN_TEST(test_cam_follow_speed_one);
    DTR_RUN_TEST(test_cam_follow_speed_zero);

    // camera affects drawing
    DTR_RUN_TEST(test_cam_offset_drawing);

    // text width / height
    DTR_RUN_TEST(test_text_width_empty);
    DTR_RUN_TEST(test_text_width_single_char);
    DTR_RUN_TEST(test_text_width_multichar);
    DTR_RUN_TEST(test_text_height_single_line);
    DTR_RUN_TEST(test_text_height_multiline);

    DTR_TEST_END();
}
