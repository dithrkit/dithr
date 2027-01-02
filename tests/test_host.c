/**
 * \file            test_host.c
 * \brief           Unit tests for the host: views, pacing, input routing, several programs
 */

#include "api/api_common.h"
#include "audio.h"
#include "cart.h"
#include "console.h"
#include "event.h"
#include "gamepad.h"
#include "graphics.h"
#include "host.h"
#include "input.h"
#include "mouse.h"
#include "panel.h"
#include "runtime.h"
#include "test_harness.h"
#include "test_save_dir.h"
#include "touch.h"

#include <SDL3/SDL.h>
#ifndef _WIN32
#include <signal.h>
#include <unistd.h>
#endif

#define TEST_GAME_CART "test_host_game.json"
#define TEST_FIT_CART  "test_host_fit.json"
#define TEST_CODE_CART "test_host_code.json"
#define TEST_CODE_JS   "test_host_code.js"

// ------------------------------------------------------------------
// View layout (pure)
// ------------------------------------------------------------------

static dtr_host_view_t prv_layout_from(SDL_FRect panel, int32_t scale, float px, float off)
{
    dtr_host_view_t view;

    SDL_zero(view);
    view.panel = panel;
    view.scale = scale;
    dtr_host_layout_view(&view, 320, 180, px, px, off, off);
    return view;
}

static dtr_host_view_t prv_layout(SDL_FRect panel, int32_t scale, float px)
{
    return prv_layout_from(panel, scale, px, 0.0f);
}

// A fraction of an editor pixel in physical pixels, and a screen that starts
// part-way into one: the game's corner and size are whole physical pixels
static void test_host_layout_fraction(void)
{
    static const float PX[]  = {1.25f, 1.41f, 1.6667f, 1.9989f};
    static const float OFF[] = {0.0f, 0.5f, 3.3f};
    dtr_host_view_t    view;

    for (int ipx = 0; ipx < 4; ++ipx) {
        for (int ioff = 0; ioff < 3; ++ioff) {
            float left;
            float top;

            view =
                prv_layout_from((SDL_FRect){641.0f, 21.0f, 317.0f, 199.0f}, 0, PX[ipx], OFF[ioff]);
            left = OFF[ioff] + view.rect.x * PX[ipx];
            top  = OFF[ioff] + view.rect.y * PX[ipx];
            DTR_ASSERT_NEAR(left, SDL_roundf(left), 0.01f);
            DTR_ASSERT_NEAR(top, SDL_roundf(top), 0.01f);
            DTR_ASSERT_NEAR(view.rect.w * PX[ipx], 320.0f * view.zoom, 0.01f);
            DTR_ASSERT_NEAR(view.zoom, SDL_floorf(view.zoom), 0.0001f);
            // ... inside its panel
            DTR_ASSERT(view.rect.x >= 641.0f - 1.0f / PX[ipx]);
            DTR_ASSERT(view.rect.x + view.rect.w <= 641.0f + 317.0f + 0.01f);
        }
    }
    DTR_PASS();
}

static void test_host_layout_fit(void)
{
    dtr_host_view_t view;

    // 400x300 editor pixels at 2 physical pixels each: the game fits at 2x physical
    view = prv_layout((SDL_FRect){0.0f, 0.0f, 400.0f, 300.0f}, 0, 2.0f);
    DTR_ASSERT(!view.shrunk);
    DTR_ASSERT_NEAR(view.rect.w, 320.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.h, 180.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.x, 40.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.y, 60.0f, 0.001f);

    // The same panel at 1 physical pixel each: 1x, centred
    view = prv_layout((SDL_FRect){10.0f, 20.0f, 400.0f, 300.0f}, 0, 1.0f);
    DTR_ASSERT_NEAR(view.rect.w, 320.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.x, 50.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.y, 80.0f, 0.001f);

    // A fractional pixel scale still gives whole physical pixels: 1x is 320 physical
    view = prv_layout((SDL_FRect){0.0f, 0.0f, 320.0f, 180.0f}, 0, 1.5f);
    DTR_ASSERT_NEAR(view.rect.w * 1.5f, 320.0f, 0.01f);
    DTR_ASSERT_NEAR(view.rect.x * 1.5f, 80.0f, 0.01f);
    DTR_PASS();
}

static void test_host_layout_shrinks_below_1x(void)
{
    dtr_host_view_t view;

    view = prv_layout((SDL_FRect){0.0f, 0.0f, 160.0f, 120.0f}, 0, 1.0f);
    DTR_ASSERT(view.shrunk);
    DTR_ASSERT_NEAR(view.rect.w, 160.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.h, 90.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.x, 0.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.y, 15.0f, 0.001f);
    DTR_PASS();
}

static void test_host_layout_fixed_crops(void)
{
    dtr_host_view_t view;

    // Fixed 2x does not fit a 400x300 panel at 1 physical pixel each: centred, overflowing
    view = prv_layout((SDL_FRect){0.0f, 0.0f, 400.0f, 300.0f}, 2, 1.0f);
    DTR_ASSERT(!view.shrunk);
    DTR_ASSERT_NEAR(view.rect.w, 640.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.h, 360.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.x, -120.0f, 0.001f);
    DTR_ASSERT_NEAR(view.rect.y, -30.0f, 0.001f);

    // Fixed 1x at 2 physical pixels each covers half as many editor pixels
    view = prv_layout((SDL_FRect){0.0f, 0.0f, 400.0f, 300.0f}, 1, 2.0f);
    DTR_ASSERT_NEAR(view.rect.w, 160.0f, 0.001f);

    // No panel: nothing shown
    view = prv_layout((SDL_FRect){5.0f, 5.0f, 0.0f, 100.0f}, 0, 1.0f);
    DTR_ASSERT_NEAR(view.rect.w, 0.0f, 0.001f);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Expanding screens (pure)
// ------------------------------------------------------------------

/**
 * \brief           Fit a 320x180 cart's expanding screen; checks the scale and size
 */
static void prv_expect_expand(int32_t out_w,
                              int32_t out_h,
                              int32_t scale_in,
                              int32_t max_size,
                              int32_t scale,
                              int32_t width,
                              int32_t height)
{
    int32_t got_w;
    int32_t got_h;

    DTR_ASSERT_EQ_INT(
        dtr_host_fit_expand(out_w, out_h, 320, 180, scale_in, max_size, &got_w, &got_h), scale);
    DTR_ASSERT_EQ_INT(got_w, width);
    DTR_ASSERT_EQ_INT(got_h, height);
}

static void test_host_fit_expand(void)
{
    int32_t width;
    int32_t height;

    // A 16:9 display is the cart's own shape
    prv_expect_expand(1920, 1080, 0, 0, 6, 320, 180);
    // A phone held sideways and upright: the same 6 physical pixels a game pixel,
    // the screen turned to fill each way
    prv_expect_expand(2532, 1170, 0, 0, 6, 422, 195);
    prv_expect_expand(1170, 2532, 0, 0, 6, 195, 422);
    // A tablet, and an ultrawide monitor
    prv_expect_expand(2360, 1640, 0, 0, 7, 337, 234);
    prv_expect_expand(3440, 1440, 0, 0, 8, 430, 180);
    // Wider than twice the cart: capped, the rest shown as bars
    prv_expect_expand(7680, 1440, 0, 0, 8, 640, 180);
    // Too small even for 1x: the cart's size, shrunk to fit
    prv_expect_expand(200, 100, 0, 0, 0, 320, 180);
    prv_expect_expand(0, 0, 0, 0, 0, 320, 180);
    // At a fixed scale it is the cart's own size, whatever the room's shape
    prv_expect_expand(1920, 1080, 4, 0, 4, 320, 180);
    prv_expect_expand(3435, 936, 4, 0, 4, 320, 180);
    prv_expect_expand(1170, 2532, 1, 0, 1, 320, 180);
    // Also one over what fits: the rest is cropped
    prv_expect_expand(1920, 1080, 20, 0, 20, 320, 180);
    // Larger game pixels until the screen fits the largest texture
    prv_expect_expand(3440, 1440, 0, 400, 9, 382, 180);
    // A limit below the cart's own size: no larger, and stops at the cart's size
    prv_expect_expand(3440, 1440, 0, 100, 11, 320, 180);

    // A portrait cart is turned the same way: its longer side along the window's
    DTR_ASSERT_EQ_INT(dtr_host_fit_expand(1920, 1080, 180, 320, 0, 0, &width, &height), 6);
    DTR_ASSERT_EQ_INT(width, 320);
    DTR_ASSERT_EQ_INT(height, 180);
    DTR_PASS();
}

/**
 * \brief           Fit a 640x480 cart's window in a display, and check the size it gets
 */
static void prv_expect_window(int32_t avail_w,
                              int32_t avail_h,
                              int32_t ask_w,
                              int32_t ask_h,
                              int32_t width,
                              int32_t height)
{
    bool changed;

    changed = (ask_w != width || ask_h != height);
    DTR_ASSERT(dtr_host_fit_window(avail_w, avail_h, 640, 480, &ask_w, &ask_h) == changed);
    DTR_ASSERT_EQ_INT(ask_w, width);
    DTR_ASSERT_EQ_INT(ask_h, height);
}

#if DEV_BUILD
// The main display has a bar of 40 at its top; the other is to its right, and lower
static const SDL_Rect displays[2] = {{0, 40, 1600, 960}, {1600, 300, 1200, 700}};

static void prv_check_place(SDL_Rect rect, SDL_Rect want, bool kept)
{
    DTR_ASSERT(dtr_host_place_window(displays, 2, 30, &rect) == kept);
    DTR_ASSERT_EQ_INT(rect.x, want.x);
    DTR_ASSERT_EQ_INT(rect.y, want.y);
    DTR_ASSERT_EQ_INT(rect.w, want.w);
    DTR_ASSERT_EQ_INT(rect.h, want.h);
}

// A window opens where it was if its title bar can be taken hold of there, else in the middle of
// the main display, and no larger than the display either way
static void test_host_place_window(void)
{
    SDL_Rect rect = {5, 6, 70, 80};

    prv_check_place((SDL_Rect){100, 120, 800, 600}, (SDL_Rect){100, 120, 800, 600}, true);
    prv_check_place((SDL_Rect){1700, 400, 800, 500}, (SDL_Rect){1700, 400, 800, 500}, true);
    // Right under the bar at the top, and hanging off the foot and the left
    prv_check_place((SDL_Rect){0, 70, 800, 600}, (SDL_Rect){0, 70, 800, 600}, true);
    prv_check_place((SDL_Rect){-700, 900, 800, 600}, (SDL_Rect){-700, 900, 800, 600}, true);
    // Too little of the title bar left; over the top; under the foot; off every display
    prv_check_place((SDL_Rect){-720, 120, 800, 600}, (SDL_Rect){400, 235, 800, 600}, false);
    prv_check_place((SDL_Rect){100, 40, 800, 600}, (SDL_Rect){400, 235, 800, 600}, false);
    prv_check_place((SDL_Rect){100, 1040, 800, 600}, (SDL_Rect){400, 235, 800, 600}, false);
    prv_check_place((SDL_Rect){-900000, 900000, 800, 600}, (SDL_Rect){400, 235, 800, 600}, false);
    // Beside the lower display, where only the body of the window is on it
    prv_check_place((SDL_Rect){1700, 200, 800, 600}, (SDL_Rect){400, 235, 800, 600}, false);
    // Too large: made to fit the display it is on, or the main one
    prv_check_place((SDL_Rect){1700, 400, 3000, 2000}, (SDL_Rect){1600, 330, 1200, 670}, true);
    prv_check_place((SDL_Rect){200, 100, 800, 2000}, (SDL_Rect){200, 70, 800, 930}, true);
    prv_check_place((SDL_Rect){9000, 0, 3000, 2000}, (SDL_Rect){0, 70, 1600, 930}, false);
    // A title bar taller than it is on the window's own display, right at that one's top
    rect = (SDL_Rect){1700, 331, 800, 500};
    DTR_ASSERT(dtr_host_place_window(displays, 2, 70, &rect));
    DTR_ASSERT_EQ_INT(rect.y, 331);
    // Wayland: at the corner of its display, whose size limits it
    rect = (SDL_Rect){1600, 300, 1100, 900};
    DTR_ASSERT(dtr_host_place_window(displays, 2, 0, &rect));
    DTR_ASSERT_EQ_INT(rect.w, 1100);
    DTR_ASSERT_EQ_INT(rect.h, 700);
    rect = (SDL_Rect){5, 6, 70, 80};
    // No display that says what it has: left as it is
    DTR_ASSERT(!dtr_host_place_window(NULL, 0, 30, &rect));
    DTR_ASSERT_EQ_INT(rect.w, 70);
    DTR_PASS();
}

// The place kept is the one given until the window has been somewhere else than it opened
static void test_host_editor_at(void)
{
    const SDL_Rect saved  = {5000, 100, 900, 600};
    const SDL_Rect opened = {200, 150, 900, 600};
    dtr_host_t     host;

    SDL_zero(host);
    host.edit_rect  = saved;
    host.edit_shown = opened;
    host.edit_on    = 1;
    // Its display was gone: it opened in the middle, and its place is kept for when it is back
    dtr_host_editor_at(&host, opened, false, 1);
    DTR_ASSERT_EQ_INT(host.edit_rect.x, 5000);
    // Moved, and moved back to where it opened
    dtr_host_editor_at(&host, (SDL_Rect){250, 150, 900, 600}, false, 1);
    DTR_ASSERT_EQ_INT(host.edit_rect.x, 250);
    dtr_host_editor_at(&host, opened, false, 1);
    DTR_ASSERT_EQ_INT(host.edit_rect.x, 200);
    // Maximised, it keeps its ordinary place, and has it again
    dtr_host_editor_at(&host, (SDL_Rect){0, 0, 1600, 900}, true, 1);
    DTR_ASSERT(host.edit_max);
    DTR_ASSERT_EQ_INT(host.edit_rect.w, 900);
    dtr_host_editor_at(&host, opened, false, 1);
    DTR_ASSERT(!host.edit_max);

    // One that opened maximised is the same until it is not
    SDL_zero(host);
    host.edit_rect    = saved;
    host.edit_max     = true;
    host.edit_was_max = true;
    host.edit_on      = 1;
    dtr_host_editor_at(&host, (SDL_Rect){0, 0, 1600, 900}, true, 1);
    DTR_ASSERT(!host.edit_moved);
    dtr_host_editor_at(&host, saved, false, 1);
    DTR_ASSERT(host.edit_moved && !host.edit_max);

    // Taken to another display while maximised: it opens, and goes back to a window, there
    SDL_zero(host);
    host.edit_rect    = opened;
    host.edit_max     = true;
    host.edit_was_max = true;
    host.edit_on      = 1;
    dtr_host_editor_at(&host, (SDL_Rect){1600, 30, 1200, 500}, true, 2);
    DTR_ASSERT(host.edit_moved && host.edit_max);
    DTR_ASSERT_EQ_INT(host.edit_rect.x, 1750);
    DTR_ASSERT_EQ_INT(host.edit_rect.y, 30);
    DTR_ASSERT_EQ_INT(host.edit_rect.w, 900);
    DTR_ASSERT_EQ_INT(host.edit_rect.h, 500);

    // Maximised where it opened, as its display was gone: that is where it goes back to
    SDL_zero(host);
    host.edit_rect  = saved;
    host.edit_shown = opened;
    host.edit_on    = 1;
    dtr_host_editor_at(&host, (SDL_Rect){0, 0, 1600, 900}, true, 1);
    DTR_ASSERT_EQ_INT(host.edit_rect.x, 200);

    // Maximised at its default place, which nothing had moved it from
    SDL_zero(host);
    host.edit_shown = opened;
    host.edit_on    = 1;
    dtr_host_editor_at(&host, (SDL_Rect){0, 0, 1600, 900}, true, 1);
    DTR_ASSERT_EQ_INT(host.edit_rect.x, 200);
    DTR_PASS();
}

#endif

static void test_host_fit_window(void)
{
    int32_t width;
    int32_t height;

    // It fits: any size is kept, also one that is no multiple of the screen
    prv_expect_window(2560, 1400, 1920, 1440 - 40, 1920, 1400);
    prv_expect_window(1920, 1440, 1920, 1440, 1920, 1440);
    prv_expect_window(1920, 1000, 1000, 700, 1000, 700);
    // Three times the screen on a Full HD display, and on a laptop's
    prv_expect_window(1920, 1009, 1920, 1440, 1280, 960);
    prv_expect_window(1366, 697, 1920, 1440, 640, 480);
    // Too large on one side only, and never larger than asked on the other
    prv_expect_window(1000, 1400, 1300, 500, 640, 480);
    // Not even the screen itself fits: its shape, as large as fits
    prv_expect_window(800, 360, 1920, 1440, 480, 360);
    prv_expect_window(320, 900, 1920, 1440, 320, 240);
    prv_expect_window(1, 1, 1920, 1440, 1, 1);
    // A display that gives no size
    prv_expect_window(0, 0, 1920, 1440, 1920, 1440);
    prv_expect_window(1920, -40, 1920, 1440, 1920, 1440);

    // A game held upright
    width  = 540;
    height = 960;
    DTR_ASSERT(dtr_host_fit_window(1366, 697, 180, 320, &width, &height));
    DTR_ASSERT_EQ_INT(width, 360);
    DTR_ASSERT_EQ_INT(height, 640);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Pacing (pure)
// ------------------------------------------------------------------

/**
 * \brief           Count a program's steps over host frames with alternating jitter
 */
static int32_t prv_count_steps(int32_t host_fps, int32_t fps, int32_t frames, uint64_t jitter_ns)
{
    uint64_t frame_ns;
    uint64_t next_due;
    int32_t  steps;

    frame_ns = SDL_NS_PER_SECOND / (uint64_t)host_fps;
    next_due = 0;
    steps    = 0;
    for (int32_t idx = 0; idx < frames; ++idx) {
        uint64_t now = SDL_NS_PER_SECOND + (uint64_t)idx * frame_ns;

        now = (idx % 2 == 0) ? now + jitter_ns : now - jitter_ns;
        if (dtr_host_frame_due(now, &next_due, fps, frame_ns)) {
            ++steps;
        }
    }
    return steps;
}

static void test_host_ui_scale(void)
{
#if DEV_BUILD
    int32_t width;
    int32_t height;

    dtr_host_t     host;
    volatile float huge;
    float          inf;
    float          not_num;

    // Made at run time, so no compiler folds them into a warning
    huge    = 3.0e38f;
    inf     = huge * 10.0f;
    not_num = inf - inf;

    // A window opens at the largest scale that fits 960x500 on the display:
    // a whole number from 2 up, a quarter step below it
    DTR_ASSERT_NEAR(dtr_host_auto_ui_scale(1920.0f, 1040.0f), 2.0f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_host_auto_ui_scale(1920.0f, 980.0f), 1.75f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_host_auto_ui_scale(1366.0f, 728.0f), 1.25f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_host_auto_ui_scale(3024.0f, 1890.0f), 3.0f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_host_auto_ui_scale(640.0f, 480.0f), 1.0f, 0.0001f);

    // Panel pixels per drawn pixel: a MacBook Pro's "More Space", and that without the
    // rows beside the camera
    DTR_ASSERT_NEAR(dtr_panel_fit(3600, 2338, 3024, 1964), 0.84f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_panel_fit(3600, 2250, 3024, 1964), 0.84f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_panel_fit(5120, 2880, 3840, 2160), 0.75f, 0.0001f);
    // As large as the panel or smaller, of another shape, or not known
    DTR_ASSERT_NEAR(dtr_panel_fit(3024, 1964, 3024, 1964), 1.0f, 0.0f);
    DTR_ASSERT_NEAR(dtr_panel_fit(2560, 1440, 3440, 1440), 1.0f, 0.0f);
    DTR_ASSERT_NEAR(dtr_panel_fit(3840, 2160, 3440, 1440), 1.0f, 0.0f);
    DTR_ASSERT_NEAR(dtr_panel_fit(5120, 1440, 3840, 2160), 1.0f, 0.0f);
    DTR_ASSERT_NEAR(dtr_panel_fit(3600, 2338, 0, 0), 1.0f, 0.0f);

    // The place nearest an offset that is a whole panel pixel from the display's edge
    DTR_ASSERT_NEAR(dtr_host_panel_align(0.0f, 0.0f, 0.84f), 0.0f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_host_panel_align(100.0f, 0.0f, 0.84f), 0.0f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_host_panel_align(101.0f, 0.0f, 0.84f), 0.1905f, 0.001f);
    DTR_ASSERT_NEAR(dtr_host_panel_align(102.0f, 0.0f, 0.84f), 0.381f, 0.001f);
    DTR_ASSERT_NEAR(dtr_host_panel_align(104.0f, 0.0f, 0.84f), -0.4286f, 0.001f);
    DTR_ASSERT_NEAR(dtr_host_panel_align(-100.0f, 3.2f, 0.5f), 4.0f, 0.0001f);
    DTR_ASSERT_NEAR(
        dtr_host_auto_ui_scale(100000.0f, 100000.0f), (float)DTR_HOST_MAX_UI_SCALE, 0.0001f);

    // The screen fills the window at the scale
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1920, 1000, 2.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 960);
    DTR_ASSERT_EQ_INT(height, 500);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1921, 1203, 2.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 960);
    DTR_ASSERT_EQ_INT(height, 601);
    // A taller or wider window gives the editor the space
    DTR_ASSERT_NEAR(dtr_host_fit_editor(2400, 1800, 2.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 1200);
    DTR_ASSERT_EQ_INT(height, 900);
    // A scale chosen is kept when it fits, a fraction too
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1920, 1000, 1.0f, 16384, &width, &height), 1.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 1920);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1920, 1000, 1.5f, 0, &width, &height), 1.5f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 1280);
    DTR_ASSERT_EQ_INT(height, 666);
    // As far as 640x480 fits: the editor folds a pane for larger text
    DTR_ASSERT_NEAR(dtr_host_fit_editor(3000, 2000, 4.0f, 0, &width, &height), 4.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 750);
    DTR_ASSERT_EQ_INT(height, 500);
    // Too small for 640x480 at the scale: what automatic gives
    DTR_ASSERT_NEAR(dtr_host_fit_editor(3000, 2000, 5.0f, 0, &width, &height), 3.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 1000);
    DTR_ASSERT_EQ_INT(height, 666);
    // Automatic: whole editor pixels when 2 or more fits
    DTR_ASSERT_NEAR(dtr_host_fit_editor(3000, 2000, 0.0f, 0, &width, &height), 3.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 1000);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1920, 1000, 0.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 960);
    DTR_ASSERT_EQ_INT(height, 500);
    // A window that opens at 1 shows 1, and one that is shorter too
    DTR_ASSERT_NEAR(dtr_host_fit_editor(960, 500, 0.0f, 0, &width, &height), 1.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 960);
    DTR_ASSERT_EQ_INT(height, 500);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(960, 480, 0.0f, 0, &width, &height), 1.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 960);
    DTR_ASSERT_EQ_INT(height, 480);
    // Too short for 500 at 2, or too narrow for 960: still 2, with a smaller screen
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1920, 960, 0.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 960);
    DTR_ASSERT_EQ_INT(height, 480);
    // The next whole scale waits for 500: a wide, low window keeps its room
    DTR_ASSERT_NEAR(dtr_host_fit_editor(5120, 1440, 0.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(height, 720);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1919, 1000, 0.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 959);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1600, 1100, 0.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 800);
    DTR_ASSERT_EQ_INT(height, 550);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1280, 1370, 0.0f, 0, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 640);
    DTR_ASSERT_EQ_INT(height, 685);
    // No room for 640x480 at 2: 640x500, at the fraction that fills the window
    DTR_ASSERT_NEAR(dtr_host_fit_editor(960, 1010, 0.0f, 0, &width, &height), 1.5f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 640);
    DTR_ASSERT_EQ_INT(height, 673);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1279, 1370, 0.0f, 0, &width, &height), 1.998f, 0.001f);
    DTR_ASSERT_EQ_INT(width, 640);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1600, 900, 0.0f, 0, &width, &height), 1.8f, 0.001f);
    DTR_ASSERT_EQ_INT(width, 888);
    DTR_ASSERT_EQ_INT(height, 500);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1366, 705, 0.0f, 0, &width, &height), 1.41f, 0.001f);
    DTR_ASSERT_EQ_INT(width, 968);
    DTR_ASSERT_EQ_INT(height, 500);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1919, 959, 0.0f, 0, &width, &height), 1.918f, 0.001f);
    DTR_ASSERT_EQ_INT(width, 1000);
    DTR_ASSERT_EQ_INT(height, 500);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1600, 900, 1.0f, 0, &width, &height), 1.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 1600);
    DTR_ASSERT_EQ_INT(height, 900);
    // A window of no size, and a scale that is no scale: the smallest screen at 1
    DTR_ASSERT_NEAR(dtr_host_fit_editor(0, 0, 0.0f, 4096, &width, &height), 1.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 640);
    DTR_ASSERT_EQ_INT(height, 480);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1, 1, 2.0f, 4096, &width, &height), 1.0f, 0.0001f);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1920, 1000, 0.5f, 4096, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 960);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1920, 1000, not_num, 4096, &width, &height), 2.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 960);
    // A scale chosen that does not fit gives way to that fraction as well
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1600, 900, 2.0f, 0, &width, &height), 1.8f, 0.001f);
    DTR_ASSERT_EQ_INT(width, 888);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(1366, 705, 1.75f, 0, &width, &height), 1.41f, 0.001f);
    // Under 640x480 pixels: 640x480 at 1, shown smaller
    DTR_ASSERT_NEAR(dtr_host_fit_editor(600, 360, 2.0f, 0, &width, &height), 1.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 640);
    DTR_ASSERT_EQ_INT(height, 480);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(600, 360, 0.0f, 0, &width, &height), 1.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 640);
    // Larger editor pixels when the screen would not fit in one texture
    DTR_ASSERT_NEAR(dtr_host_fit_editor(9000, 3000, 1.0f, 4096, &width, &height), 3.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 3000);
    DTR_ASSERT_EQ_INT(height, 1000);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(9000, 3000, 4.0f, 4096, &width, &height), 4.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 2250);
    DTR_ASSERT_NEAR(dtr_host_fit_editor(9000, 3000, 1.5f, 4096, &width, &height), 3.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(width, 3000);

    // The scales that can be chosen: automatic, whole numbers, quarter steps below 2
    SDL_memset(&host, 0, sizeof(host));
    DTR_ASSERT(dtr_host_set_ui_scale(&host, 0.0f));
    DTR_ASSERT(dtr_host_set_ui_scale(&host, 1.0f));
    DTR_ASSERT(dtr_host_set_ui_scale(&host, 1.25f));
    DTR_ASSERT(dtr_host_set_ui_scale(&host, 1.5f));
    DTR_ASSERT(dtr_host_set_ui_scale(&host, 1.75f));
    DTR_ASSERT(dtr_host_set_ui_scale(&host, (float)DTR_HOST_MAX_UI_SCALE));
    DTR_ASSERT_NEAR(host.ui_scale, (float)DTR_HOST_MAX_UI_SCALE, 0.0001f);
    DTR_ASSERT(host.refit);
    DTR_ASSERT(!dtr_host_set_ui_scale(&host, 1.1f));
    DTR_ASSERT(!dtr_host_set_ui_scale(&host, 2.5f));
    DTR_ASSERT(!dtr_host_set_ui_scale(&host, 0.5f));
    DTR_ASSERT(!dtr_host_set_ui_scale(&host, -1.0f));
    DTR_ASSERT(!dtr_host_set_ui_scale(&host, (float)DTR_HOST_MAX_UI_SCALE + 1.0f));
    DTR_ASSERT(!dtr_host_set_ui_scale(&host, not_num));
    DTR_ASSERT(!dtr_host_set_ui_scale(&host, inf));
    DTR_ASSERT(!dtr_host_set_ui_scale(&host, -inf));
    DTR_ASSERT(!dtr_host_set_ui_scale(NULL, 1.0f));
    DTR_ASSERT_NEAR(host.ui_scale, (float)DTR_HOST_MAX_UI_SCALE, 0.0001f);
    DTR_ASSERT(dtr_host_valid_ui_scale(1.75f));
    DTR_ASSERT(!dtr_host_valid_ui_scale(2.25f));
    // A value a hair off a step is taken as the step
    DTR_ASSERT(dtr_host_set_ui_scale(&host, 3.00005f));
    DTR_ASSERT_NEAR(host.ui_scale, 3.0f, 0.0f);
#endif
    DTR_PASS();
}

static void test_host_frame_due(void)
{
    uint64_t next_due;

    // At the host's rate: every host frame, despite 2 ms of jitter
    DTR_ASSERT_EQ_INT(prv_count_steps(60, 60, 120, 2000000), 120);
    // Half the host's rate: every other host frame
    DTR_ASSERT_EQ_INT(prv_count_steps(60, 30, 120, 2000000), 60);
    DTR_ASSERT_EQ_INT(prv_count_steps(120, 60, 240, 1000000), 120);
    // A third
    DTR_ASSERT_EQ_INT(prv_count_steps(60, 20, 120, 0), 40);

    // A program far behind carries on from now instead of catching up
    next_due = SDL_NS_PER_SECOND;
    DTR_ASSERT(dtr_host_frame_due(10 * SDL_NS_PER_SECOND, &next_due, 60, 16666666));
    DTR_ASSERT(next_due > 10 * SDL_NS_PER_SECOND);
    DTR_ASSERT(!dtr_host_frame_due(10 * SDL_NS_PER_SECOND + 1, &next_due, 60, 16666666));
    DTR_PASS();
}

static void test_host_vsync_held(void)
{
    // Frames a refresh apart, or slower, hold; frames far faster do not
    DTR_ASSERT(dtr_host_vsync_held(16666666, 60.0f));
    DTR_ASSERT(dtr_host_vsync_held(33333333, 60.0f));
    DTR_ASSERT(dtr_host_vsync_held(8333333, 120.0f));
    DTR_ASSERT(!dtr_host_vsync_held(1000000, 60.0f));
    DTR_ASSERT(!dtr_host_vsync_held(3000000, 144.0f));
    // An unknown rate is taken as 240 Hz
    DTR_ASSERT(dtr_host_vsync_held(3000000, 0.0f));
    DTR_ASSERT(!dtr_host_vsync_held(1000000, 0.0f));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Several programs
// ------------------------------------------------------------------

/**
 * \brief           A game cart at half the editor's default resolution
 */
static void prv_write_game_cart(void)
{
    static const char json[] =
        "{\"display\":{\"width\":160,\"height\":90},\"audio\":{\"channels\":0}}";

    DTR_ASSERT(SDL_SaveFile(TEST_GAME_CART, json, sizeof(json) - 1));
}

static dtr_host_t *prv_host_with_game(int32_t *game)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;

    prv_write_game_cart();
    host = dtr_host_create("__nonexistent_cart__.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    *game = dtr_host_add_program(host, TEST_GAME_CART, &options);
    return host;
}

/**
 * \brief           Send a mouse event at a point in a window, in its renderer's coordinates
 */
static void prv_mouse_in(dtr_host_t   *host,
                         SDL_Window   *window,
                         SDL_Renderer *renderer,
                         SDL_EventType type,
                         float         x,
                         float         y)
{
    SDL_Event event;
    float     win_x;
    float     win_y;

    // Events arrive in window coordinates; the host converts them back
    DTR_ASSERT(SDL_RenderCoordinatesToWindow(renderer, x, y, &win_x, &win_y));
    SDL_zero(event);
    event.type = type;
    if (type == SDL_EVENT_MOUSE_MOTION) {
        event.motion.windowID = SDL_GetWindowID(window);
        event.motion.x        = win_x;
        event.motion.y        = win_y;
    } else {
        event.button.windowID = SDL_GetWindowID(window);
        event.button.button   = SDL_BUTTON_LEFT;
        event.button.clicks   = 1;
        event.button.x        = win_x;
        event.button.y        = win_y;
    }
    dtr_host_event(host, &event);
}

/**
 * \brief           Send a mouse event at a point in the main program's pixels
 */
static void prv_mouse(dtr_host_t *host, SDL_EventType type, float x, float y)
{
    prv_mouse_in(host, host->window, host->renderer, type, x, y);
}

/**
 * \brief           Send a window event from a window
 */
static void prv_window_event(dtr_host_t *host, SDL_Window *window, SDL_EventType type)
{
    SDL_Event event;

    SDL_zero(event);
    event.type            = type;
    event.window.windowID = SDL_GetWindowID(window);
    dtr_host_event(host, &event);
}

static void prv_key(dtr_host_t *host, SDL_EventType type, SDL_Scancode scancode)
{
    SDL_Event event;

    SDL_zero(event);
    event.type         = type;
    event.key.scancode = scancode;
    dtr_host_event(host, &event);
}

/**
 * \brief           How many events named \p name a program has queued
 */
static int32_t prv_queued(const dtr_console_t *con, const char *name)
{
    int32_t count = 0;

    for (int32_t idx = 0; idx < con->events->queue_count; ++idx) {
        if (SDL_strcmp(con->events->queue[idx].name, name) == 0) {
            ++count;
        }
    }
    return count;
}

#define TEST_EXPAND_CART "test_host_expand.json"

static void test_host_expanding_main_screen(void)
{
    static const char           json[]  = "{\"display\":{\"width\":160,\"height\":90,"
                                          "\"scaleMode\":\"expand\"},\"audio\":{\"channels\":0}}";
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *con;
    SDL_Event                   event;
    int                         tex_w;
    int                         tex_h;

    DTR_ASSERT(SDL_SaveFile(TEST_EXPAND_CART, json, sizeof(json) - 1));
    host = dtr_host_create(TEST_EXPAND_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    con = dtr_host_main(host);
    DTR_ASSERT_EQ_INT(con->cart->display.scale_mode, DTR_SCALE_EXPAND);
    // The default window is 3x the cart: its own shape
    DTR_ASSERT_EQ_INT(con->fb_width, 160);
    DTR_ASSERT_EQ_INT(con->fb_height, 90);
    DTR_ASSERT(dtr_host_iterate(host));

    // The player widens the window: the screen widens at the same scale, and the game
    // hears of it once
    DTR_ASSERT(SDL_SetWindowSize(host->window, 600, 270));
    (void)SDL_SyncWindow(host->window);
    SDL_zero(event);
    event.type            = SDL_EVENT_WINDOW_RESIZED;
    event.window.windowID = SDL_GetWindowID(host->window);
    dtr_host_event(host, &event);
    DTR_ASSERT_EQ_INT(con->fb_width, 200);
    DTR_ASSERT_EQ_INT(con->fb_height, 90);
    DTR_ASSERT_EQ_INT(prv_queued(con, "sys:resize"), 1);
    {
        float tw;
        float th;

        DTR_ASSERT(SDL_GetTextureSize(host->programs[DTR_HOST_MAIN].texture, &tw, &th));
        tex_w = (int)tw;
        tex_h = (int)th;
    }
    DTR_ASSERT_EQ_INT(tex_w, 200);
    DTR_ASSERT_EQ_INT(tex_h, 90);
    // Touches map to the new size
    DTR_ASSERT_EQ_INT(con->touch->fb_width, 200);

    // The cart resizes its window mid-frame (sys.windowSize): what it has drawn stays,
    // and the screen turns upright before its next frame
    DTR_ASSERT(dtr_host_set_window_size(host, con, 270, 480));
    DTR_ASSERT_EQ_INT(con->fb_width, 200);
    DTR_ASSERT(host->expand_due);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->expand_due);
    DTR_ASSERT_EQ_INT(con->fb_width, 90);
    DTR_ASSERT_EQ_INT(con->fb_height, 160);

    // Smaller than the cart: its size, shrunk to fit
    DTR_ASSERT(dtr_host_set_window_size(host, con, 100, 100));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(con->fb_width, 160);
    DTR_ASSERT_EQ_INT(con->fb_height, 90);

    dtr_host_destroy(host);
    SDL_RemovePath(TEST_EXPAND_CART);
    DTR_PASS();
}

static void test_host_expanding_game_in_a_panel(void)
{
    static const char           json[]  = "{\"display\":{\"width\":160,\"height\":90,"
                                          "\"scaleMode\":\"expand\"},\"audio\":{\"channels\":0}}";
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *game;
    int32_t                     index;
    SDL_FRect                   rect;

    DTR_ASSERT(SDL_SaveFile(TEST_EXPAND_CART, json, sizeof(json) - 1));
    host = dtr_host_create("__nonexistent_cart__.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    index = dtr_host_add_program(host, TEST_EXPAND_CART, &options);
    DTR_ASSERT(index > DTR_HOST_MAIN);
    game = dtr_host_program(host, index);

    // The main program is 320x180 at 3 physical pixels each: a 300x90 panel is
    // 900x270 physical, so the game is 300x90 at 3x and fills it
    rect = dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 300.0f, 90.0f}, 0);
    DTR_ASSERT_EQ_INT(game->fb_width, 300);
    DTR_ASSERT_EQ_INT(game->fb_height, 90);
    DTR_ASSERT_NEAR(rect.w, 300.0f, 0.001f);
    DTR_ASSERT_NEAR(rect.h, 90.0f, 0.001f);

    // A wider panel stops at twice the cart's width, centred
    rect = dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 400.0f, 90.0f}, 0);
    DTR_ASSERT_EQ_INT(game->fb_width, 320);
    DTR_ASSERT_NEAR(rect.x, 40.0f, 0.001f);

    // At a fixed 1x it is the cart's own size, centred
    rect = dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 400.0f, 90.0f}, 1);
    DTR_ASSERT_EQ_INT(game->fb_width, 160);
    DTR_ASSERT_EQ_INT(game->fb_height, 90);
    DTR_ASSERT_NEAR(rect.w, 160.0f / 3.0f, 0.001f);
    DTR_ASSERT_NEAR(rect.h, 30.0f, 0.001f);

    // So it is at a fixed 6x, which the panel has no room for: cropped
    (void)dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 400.0f, 90.0f}, 6);
    DTR_ASSERT_EQ_INT(game->fb_width, 160);
    DTR_ASSERT_EQ_INT(game->fb_height, 90);
    DTR_ASSERT(dtr_host_iterate(host));

    /*
     * A panel with no room hides the game: its screen stays the size it was,
     * and it does not keep the keyboard
     */
    dtr_host_set_focus(host, index);
    DTR_ASSERT_EQ_INT(host->focus, index);
    rect = dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 0.0f, 0.0f}, 6);
    DTR_ASSERT_NEAR(rect.w, 0.0f, 0.001f);
    DTR_ASSERT_EQ_INT(game->fb_width, 160);
    DTR_ASSERT_EQ_INT(game->fb_height, 90);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    DTR_ASSERT(dtr_host_iterate(host));
    rect = dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 400.0f, 90.0f}, 6);
    DTR_ASSERT_NEAR(rect.w, 320.0f, 0.001f);
    DTR_ASSERT_EQ_INT(game->fb_width, 160);
    // Shown again, it has the keyboard only when it is given it
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);

    dtr_host_destroy(host);
    SDL_RemovePath(TEST_EXPAND_CART);
    DTR_PASS();
}

static void test_host_adds_and_removes_programs(void)
{
    dtr_host_t    *host;
    dtr_console_t *game;
    int32_t        index;

    host = prv_host_with_game(&index);
    DTR_ASSERT_EQ_INT(index, 1);
    game = dtr_host_program(host, index);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT(game != dtr_host_main(host));
    DTR_ASSERT(game->host == host);
    DTR_ASSERT_EQ_INT(game->fb_width, 160);
    DTR_ASSERT_EQ_INT(dtr_host_program_index(host, game), 1);
    DTR_ASSERT_NOT_NULL(host->programs[index].texture);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);

    // Both step on the first host frame, each in its own console
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT((int32_t)dtr_host_main(host)->frame_count, 1);
    DTR_ASSERT_EQ_INT((int32_t)game->frame_count, 1);

    // The slots fill up; the main slot is never offered
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, NULL), 2);
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, NULL), 3);
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, NULL), -1);
    dtr_host_remove_program(host, 2);
    dtr_host_remove_program(host, 3);
    DTR_ASSERT_NULL(dtr_host_program(host, 2));

    // The main program cannot be removed; a removed slot is reused
    dtr_host_remove_program(host, DTR_HOST_MAIN);
    DTR_ASSERT_NOT_NULL(dtr_host_main(host));
    dtr_host_remove_program(host, index);
    DTR_ASSERT_NULL(dtr_host_program(host, index));
    DTR_ASSERT_NULL(host->programs[index].texture);
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, NULL), 1);
    DTR_ASSERT_NULL(dtr_host_program(host, DTR_HOST_MAX_PROGRAMS));
    DTR_ASSERT_EQ_INT(dtr_host_program_index(host, NULL), -1);

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_view_draws_and_maps_mouse(void)
{
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    int32_t        index;
    SDL_FRect      rect;

    host   = prv_host_with_game(&index);
    editor = dtr_host_main(host);
    game   = dtr_host_program(host, index);

    // Without a panel the game is not shown and the editor gets the mouse
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 50.0f, 40.0f);
    DTR_ASSERT_NEAR(editor->mouse->x, 50.0f, 0.5f);

    rect = dtr_host_set_view(host, index, (SDL_FRect){20.0f, 20.0f, 200.0f, 120.0f}, 0);
    DTR_ASSERT(rect.w > 0.0f && rect.h > 0.0f);
    DTR_ASSERT(rect.x >= 20.0f && rect.x + rect.w <= 220.0f + 0.01f);
    DTR_ASSERT_NEAR(rect.w / rect.h, 160.0f / 90.0f, 0.01f);
    DTR_ASSERT(dtr_host_set_view(host, DTR_HOST_MAIN, rect, 0).w == 0.0f);

    // Presenting with the view exercises the second texture
    DTR_ASSERT(dtr_host_iterate(host));

    /* Pointer over the game: the game has it in its own pixels, and the editor
     * knows where it went, so nothing stays lit under the place it left */
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, rect.x + rect.w * 0.5f, rect.y + rect.h * 0.25f);
    DTR_ASSERT_NEAR(game->mouse->x, 80.0f, 1.0f);
    DTR_ASSERT_NEAR(game->mouse->y, 22.5f, 1.0f);
    DTR_ASSERT_NEAR(editor->mouse->x, rect.x + rect.w * 0.5f, 0.5f);
    DTR_ASSERT_NEAR(editor->mouse->y, rect.y + rect.h * 0.25f, 0.5f);

    // Clicking in the game gives it focus, and the button stays with it while held
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, rect.x + 1.0f, rect.y + 1.0f);
    DTR_ASSERT_EQ_INT(host->focus, index);
    DTR_ASSERT(game->mouse->btn_current[0]);
    DTR_ASSERT(!editor->mouse->btn_current[0]);
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 2.0f, 2.0f);
    DTR_ASSERT(game->mouse->x < 0.0f);
    DTR_ASSERT_NEAR(editor->mouse->x, 2.0f, 0.5f);
    DTR_ASSERT(!editor->mouse->btn_current[0]);
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, 2.0f, 2.0f);
    DTR_ASSERT(!game->mouse->btn_current[0]);
    DTR_ASSERT_EQ_INT(host->mouse_capture, -1);

    // Clicking anywhere else gives focus back to the editor
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, 2.0f, 2.0f);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    DTR_ASSERT(editor->mouse->btn_current[0]);
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, 2.0f, 2.0f);

    dtr_host_destroy(host);
    DTR_PASS();
}

// The system has one pointer: it is the one of the program that the mouse is over
static void test_host_pointer_of_each_program(void)
{
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    int32_t        index;
    SDL_FRect      rect;

    host   = prv_host_with_game(&index);
    editor = dtr_host_main(host);
    game   = dtr_host_program(host, index);
    rect   = dtr_host_set_view(host, index, (SDL_FRect){20.0f, 20.0f, 200.0f, 120.0f}, 0);

    // The game hides its pointer, and the editor shows the beam
    dtr_mouse_hide(game->mouse);
    editor->mouse->cursor = DTR_CURSOR_TEXT;
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 2.0f, 2.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->cursor_hidden);
    DTR_ASSERT(SDL_CursorVisible());
    DTR_ASSERT_EQ_INT(host->cursor, DTR_CURSOR_TEXT);

    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, rect.x + 5.0f, rect.y + 5.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->cursor_hidden);
    DTR_ASSERT(!SDL_CursorVisible());
    DTR_ASSERT_EQ_INT(host->cursor, DTR_CURSOR_ARROW);

    // A drag from the game keeps the game's pointer outside it
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, rect.x + 5.0f, rect.y + 5.0f);
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 2.0f, 2.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->cursor_hidden);
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, 2.0f, 2.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->cursor_hidden);
    DTR_ASSERT_EQ_INT(host->cursor, DTR_CURSOR_TEXT);

    // The game's view goes from under a pointer that rests, as when another tab is shown
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, rect.x + 5.0f, rect.y + 5.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->cursor_hidden);
    (void)dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 0.0f, 0.0f}, 0);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->cursor_hidden);

    // ... and so does the game itself
    (void)dtr_host_set_view(host, index, (SDL_FRect){20.0f, 20.0f, 200.0f, 120.0f}, 0);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->cursor_hidden);
    dtr_host_remove_program(host, index);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->cursor_hidden);

    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Mouse lock
// ------------------------------------------------------------------

/**
 * \brief           Move the mouse as it does while locked: SDL gives the distance alone
 */
static void prv_move_locked(dtr_host_t *host, SDL_Window *window, float xrel, float yrel)
{
    SDL_Event event;

    SDL_zero(event);
    event.type            = SDL_EVENT_MOUSE_MOTION;
    event.motion.windowID = SDL_GetWindowID(window);
    event.motion.xrel     = xrel;
    event.motion.yrel     = yrel;
    dtr_host_event(host, &event);
}

/**
 * \brief           A key that stays down repeats
 */
static void prv_repeat_key(dtr_host_t *host, SDL_Scancode scancode)
{
    SDL_Event event;

    SDL_zero(event);
    event.type         = SDL_EVENT_KEY_DOWN;
    event.key.scancode = scancode;
    event.key.repeat   = true;
    dtr_host_event(host, &event);
}

/**
 * \brief           One click of the left button
 */
static void prv_click(dtr_host_t *host, float x, float y)
{
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, x, y);
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, x, y);
}

static void test_host_mouse_lock(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_mouse_state_t          *mouse;
    float                       at_x;
    float                       at_y;

    host = dtr_host_create("__nonexistent_cart__.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    mouse = dtr_host_main(host)->mouse;

    // Nothing to lock while there is no mouse, as on a phone; a finger is not one
    dtr_mouse_set_locked(mouse, true);
    DTR_ASSERT(dtr_host_iterate(host));
    {
        SDL_Event event;

        SDL_zero(event);
        event.type            = SDL_EVENT_MOUSE_MOTION;
        event.motion.windowID = SDL_GetWindowID(host->window);
        event.motion.which    = SDL_TOUCH_MOUSEID;
        dtr_host_event(host, &event);
    }
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(mouse));
    DTR_ASSERT(!SDL_GetWindowRelativeMouseMode(host->window));

    // It gets it once a mouse moves
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 30.0f, 20.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(mouse));
    DTR_ASSERT(SDL_GetWindowRelativeMouseMode(host->window));
    at_x = mouse->x;
    at_y = mouse->y;
    DTR_ASSERT_NEAR(at_x, 30.0f, 0.5f);

    // The mouse's own distance, whatever the window's size; the pointer stays
    prv_move_locked(host, host->window, 1.5f, -0.25f);
    prv_move_locked(host, host->window, 1000.0f, 0.0f);
    DTR_ASSERT_NEAR(mouse->dx, 1001.5f, 0.001f);
    DTR_ASSERT_NEAR(mouse->dy, -0.25f, 0.001f);
    DTR_ASSERT_NEAR(mouse->x, at_x, 0.001f);
    DTR_ASSERT_NEAR(mouse->y, at_y, 0.001f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_NEAR(mouse->dx, 0.0f, 0.001f);

    // Buttons and the wheel work as ever
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, 1.0f, 1.0f);
    DTR_ASSERT(mouse->btn_current[0]);
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, 1.0f, 1.0f);
    DTR_ASSERT(!mouse->btn_current[0]);

    // The game lets go: at once for its code, and it may ask again with no press
    dtr_mouse_set_locked(mouse, false);
    DTR_ASSERT(!dtr_mouse_locked(mouse));
    prv_move_locked(host, host->window, 5.0f, 5.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!mouse->locked);
    DTR_ASSERT_NEAR(mouse->dx, 0.0f, 0.001f);
    DTR_ASSERT(!SDL_GetWindowRelativeMouseMode(host->window));
    dtr_mouse_set_locked(mouse, true);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(mouse));

    dtr_host_destroy(host);
    DTR_PASS();
}

// Esc always gives the pointer back, also from a game that asks again in every frame
static void test_host_mouse_lock_ends(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *con;
    dtr_mouse_state_t          *mouse;

    host = dtr_host_create("__nonexistent_cart__.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    con   = dtr_host_main(host);
    mouse = con->mouse;
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 30.0f, 20.0f);
    dtr_mouse_set_locked(mouse, true);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(mouse));

    // The game sees the Esc that ended it
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT(!dtr_mouse_locked(mouse));
    DTR_ASSERT(!SDL_GetWindowRelativeMouseMode(host->window));
    DTR_ASSERT(con->keys->current[DTR_KEY_ESCAPE]);
    for (int32_t idx = 0; idx < 3; ++idx) {
        dtr_mouse_set_locked(mouse, true);
        prv_repeat_key(host, SDL_SCANCODE_ESCAPE);
        DTR_ASSERT(dtr_host_iterate(host));
        DTR_ASSERT(!dtr_mouse_locked(mouse));
    }

    // Nor does Alt, which may begin Alt+Tab
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_LALT);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(mouse));
    // Nor does starting again
    con->restart = true;
    DTR_ASSERT(dtr_host_iterate(host));
    con   = dtr_host_main(host);
    mouse = con->mouse;
    dtr_mouse_set_locked(mouse, true);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(mouse));

    // The player's next press gives it what it asked for: a key, a click or a gamepad's button
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_W);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(mouse));

    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!mouse->lock_wanted);
    prv_click(host, 5.0f, 5.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(mouse)); // it did not ask again
    dtr_mouse_set_locked(mouse, true);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(mouse));

    // The window loses the focus
    prv_window_event(host, host->window, SDL_EVENT_WINDOW_FOCUS_LOST);
    DTR_ASSERT(!dtr_mouse_locked(mouse));
    dtr_mouse_set_locked(mouse, true);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(mouse));
    {
        SDL_Event event;

        SDL_zero(event);
        event.type = SDL_EVENT_GAMEPAD_BUTTON_DOWN;
        dtr_host_event(host, &event);
    }
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(mouse));

    // The game fails
    con->runtime->error_active = true;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(mouse));
    DTR_ASSERT(!SDL_GetWindowRelativeMouseMode(host->window));

    dtr_host_destroy(host);
    DTR_PASS();
}

// In the editor's panel the game has the mouse, wherever the pointer would be
static void test_host_mouse_lock_in_panel(void)
{
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    int32_t        index;
    SDL_FRect      rect;

    host   = prv_host_with_game(&index);
    editor = dtr_host_main(host);
    game   = dtr_host_program(host, index);
    rect   = dtr_host_set_view(host, index, (SDL_FRect){20.0f, 20.0f, 200.0f, 120.0f}, 0);

    // Not while the editor has the keyboard
    host->game = index;
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 2.0f, 2.0f);
    dtr_mouse_set_locked(game->mouse, true);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(game->mouse));
    prv_click(host, rect.x + 5.0f, rect.y + 5.0f);
    DTR_ASSERT_EQ_INT(host->focus, index);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(game->mouse));

    // Not while the editor has a button held either, as of a click on RUN: it hears of the release
    dtr_mouse_set_locked(game->mouse, false);
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    DTR_ASSERT(dtr_host_iterate(host));
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, 2.0f, 2.0f);
    dtr_host_set_focus(host, index);
    dtr_mouse_set_locked(game->mouse, true);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_W);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(game->mouse));
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, 2.0f, 2.0f);
    DTR_ASSERT(!editor->mouse->btn_current[0]);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(game->mouse));

    // A click beside the panel, and what the pointer is, are still the game's
    prv_move_locked(host, host->window, 0.5f, 0.0f);
    DTR_ASSERT_NEAR(game->mouse->dx, 0.5f, 0.001f);
    DTR_ASSERT_NEAR(editor->mouse->dx, 0.0f, 0.001f);
    editor->mouse->cursor = DTR_CURSOR_TEXT;
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_DOWN, 2.0f, 2.0f);
    DTR_ASSERT(game->mouse->btn_current[0]);
    DTR_ASSERT(!editor->mouse->btn_current[0]);
    prv_mouse(host, SDL_EVENT_MOUSE_BUTTON_UP, 2.0f, 2.0f);
    DTR_ASSERT_EQ_INT(host->focus, index);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(host->cursor, DTR_CURSOR_ARROW);

    // Esc gives the keyboard and the mouse back, and the game does not see it
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT(!dtr_mouse_locked(game->mouse));
    DTR_ASSERT(!game->keys->current[DTR_KEY_ESCAPE]);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    dtr_mouse_set_locked(game->mouse, true);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_W);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(game->mouse));

    // So does pausing the game, showing another tab, and stopping it
    prv_click(host, rect.x + 5.0f, rect.y + 5.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(game->mouse));
    dtr_host_pause_game(host, true);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(game->mouse));
    dtr_host_pause_game(host, false);

    dtr_mouse_set_locked(game->mouse, true);
    prv_click(host, rect.x + 5.0f, rect.y + 5.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(game->mouse));
    (void)dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 0.0f, 0.0f}, 0);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_mouse_locked(game->mouse));

    (void)dtr_host_set_view(host, index, (SDL_FRect){20.0f, 20.0f, 200.0f, 120.0f}, 0);
    dtr_mouse_set_locked(game->mouse, true);
    prv_click(host, rect.x + 5.0f, rect.y + 5.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(game->mouse));
    dtr_host_remove_program(host, index);
    DTR_ASSERT(!SDL_GetWindowRelativeMouseMode(host->window));
    DTR_ASSERT_EQ_INT(host->mouse_lock, -1);
    DTR_ASSERT(dtr_host_iterate(host));

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_routes_keys_touch_and_text(void)
{
    dtr_host_t    *host;
    dtr_console_t *editor;
    dtr_console_t *game;
    int32_t        index;
    SDL_FRect      rect;
    SDL_Event      event;
    float          win_x;
    float          win_y;

    host   = prv_host_with_game(&index);
    editor = dtr_host_main(host);
    game   = dtr_host_program(host, index);
    rect   = dtr_host_set_view(host, index, (SDL_FRect){20.0f, 20.0f, 200.0f, 120.0f}, 0);

    // Keys go to the focused program; releases go to every program
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_A);
    DTR_ASSERT(editor->keys->current[DTR_KEY_A]);
    DTR_ASSERT(!game->keys->current[DTR_KEY_A]);
    dtr_host_set_focus(host, index);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_A);
    DTR_ASSERT(!editor->keys->current[DTR_KEY_A]);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_B);
    DTR_ASSERT(game->keys->current[DTR_KEY_B]);
    DTR_ASSERT(!editor->keys->current[DTR_KEY_B]);

    // A key held before focus moved does not repeat into the newly focused program
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_B);
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_C);
    dtr_host_set_focus(host, index);
    SDL_zero(event);
    event.type         = SDL_EVENT_KEY_DOWN;
    event.key.scancode = SDL_SCANCODE_C;
    event.key.repeat   = true;
    dtr_host_event(host, &event);
    DTR_ASSERT(!game->keys->current[DTR_KEY_C]);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_C);
    // ...but a key held in the focused program keeps repeating there
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_C);
    dtr_host_event(host, &event);
    DTR_ASSERT(game->keys->current[DTR_KEY_C]);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_C);

    // Text input: the window has it while the focused program wants it
    dtr_host_text_input(host, editor, true);
    DTR_ASSERT(!SDL_TextInputActive(host->window));
    dtr_host_text_input(host, game, true);
    DTR_ASSERT(SDL_TextInputActive(host->window));
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    DTR_ASSERT(SDL_TextInputActive(host->window));
    dtr_host_text_input(host, editor, false);
    DTR_ASSERT(!SDL_TextInputActive(host->window));
    dtr_host_text_input(host, NULL, true);

    // A touch point stays with the program it went down in
    DTR_ASSERT(SDL_RenderCoordinatesToWindow(
        host->renderer, rect.x + rect.w * 0.5f, rect.y + rect.h * 0.5f, &win_x, &win_y));
    SDL_zero(event);
    event.type             = SDL_EVENT_FINGER_DOWN;
    event.tfinger.windowID = SDL_GetWindowID(host->window);
    event.tfinger.fingerID = 7;
    // Touch positions arrive as fractions of the window
    event.tfinger.x = win_x / (float)host->win_width;
    event.tfinger.y = win_y / (float)host->win_height;
    dtr_host_event(host, &event);
    DTR_ASSERT_EQ_INT(dtr_touch_count(game->touch), 1);
    DTR_ASSERT_EQ_INT(dtr_touch_count(editor->touch), 0);
    DTR_ASSERT_NEAR(game->touch->fingers[0].x, 80.0f, 1.0f);
    event.type      = SDL_EVENT_FINGER_MOTION;
    event.tfinger.x = 0.01f;
    dtr_host_event(host, &event);
    DTR_ASSERT_EQ_INT(dtr_touch_count(editor->touch), 0);
    event.type = SDL_EVENT_FINGER_UP;
    dtr_host_event(host, &event);
    DTR_ASSERT_EQ_INT(host->finger_count, 0);

    // Window focus reaches every program
    SDL_zero(event);
    event.type = SDL_EVENT_WINDOW_FOCUS_LOST;
    dtr_host_event(host, &event);

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_game_window_calls_and_lifecycle(void)
{
    dtr_host_t    *host;
    dtr_console_t *game;
    int32_t        index;

    host = prv_host_with_game(&index);
    game = dtr_host_program(host, index);

    // Only the main program controls the window
    DTR_ASSERT(!dtr_host_set_fullscreen(host, game, true));
    DTR_ASSERT(!host->fullscreen);
    DTR_ASSERT(!dtr_host_set_window_size(host, game, 640, 360));

    // sys.restart() in the focused game restarts only the game, which keeps focus
    DTR_ASSERT(dtr_host_iterate(host));
    dtr_host_set_focus(host, index);
    game->restart = true;
    // Not due again yet, whatever the time the first frame took
    host->programs[DTR_HOST_MAIN].next_due_ns = UINT64_MAX / 2;
    DTR_ASSERT(dtr_host_iterate(host));
    game = dtr_host_program(host, index);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_INT((int32_t)game->frame_count, 0);
    DTR_ASSERT_EQ_INT((int32_t)dtr_host_main(host)->frame_count, 1);
    DTR_ASSERT_EQ_INT(host->focus, index);

    // sys.quit() in the game stops it; the editor keeps running
    dtr_host_set_focus(host, index);
    game->running = false;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_NULL(dtr_host_program(host, index));
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);

    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Playing the main program's cart as the game (the editor's Play)
// ------------------------------------------------------------------

/** Evaluate \p code in \p con and return it as an integer (-999 on an exception) */
static int32_t prv_eval(dtr_console_t *con, const char *code)
{
    JSContext *ctx;
    JSValue    val;
    int32_t    out;

    ctx = con->runtime->ctx;
    val = JS_Eval(ctx, code, SDL_strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    out = -999;
    if (!JS_IsException(val)) {
        JS_ToInt32(ctx, &out, val);
    } else {
        JS_FreeValue(ctx, JS_GetException(ctx));
    }
    JS_FreeValue(ctx, val);
    return out;
}

// Going to the background writes a save whose last write failed
static void test_host_background_retries_save(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *con;
    SDL_Event                   event;

    prv_write_game_cart();
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    con = dtr_host_main(host);
    DTR_ASSERT(!con->is_editor);

    // Nothing changed since, so no frame would write it
    con->cart->save_unwritten = true;
    DTR_ASSERT(dtr_cart_persist_flush(con->cart));
    DTR_ASSERT(con->cart->save_unwritten);

    SDL_zero(event);
    event.type = SDL_EVENT_WILL_ENTER_BACKGROUND;
    dtr_host_event(host, &event);
    DTR_ASSERT(!con->cart->save_unwritten);

    dtr_host_destroy(host);
    DTR_PASS();
}

// A cart whose window would be larger than the display opens at a size that fits
static void test_host_window_fits_display(void)
{
    static const char           JSON[]  = "{\"display\": {\"width\": 640, \"height\": 480}}";
    const dtr_console_options_t options = {.mute = true};
    const dtr_console_options_t sized = {.mute = true, .window_width = 1920, .window_height = 1440};
    dtr_host_t                 *host;
    SDL_Rect                    usable;
    int32_t                     width;
    int32_t                     height;
    int                         win_w;
    int                         win_h;

    DTR_ASSERT(SDL_GetDisplayUsableBounds(SDL_GetPrimaryDisplay(), &usable));
    if (usable.h >= 1440 || usable.w < 640 || usable.h < 480 + DTR_HOST_TITLE_BAR) {
        printf("  SKIP needs a display between 640x520 and 1440 pixels high\n");
        DTR_PASS();
        return;
    }
    DTR_ASSERT(SDL_SaveFile(TEST_FIT_CART, JSON, sizeof(JSON) - 1));

    host = dtr_host_create(TEST_FIT_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(SDL_GetWindowSize(host->window, &win_w, &win_h));
    DTR_ASSERT(win_w <= usable.w);
    DTR_ASSERT(win_h <= usable.h);
    DTR_ASSERT_EQ_INT(win_w * 3, win_h * 4);
    DTR_ASSERT_EQ_INT(host->win_width, win_w);
    DTR_ASSERT_EQ_INT(host->win_height, win_h);
    DTR_ASSERT((SDL_GetWindowFlags(host->window) & SDL_WINDOW_HIDDEN) == 0);
    // The cart keeps what it asked for: sys.config() gives it
    DTR_ASSERT_EQ_INT(dtr_host_main(host)->cart->display.window_width, 1920);

    // A game's own window fits too
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    DTR_ASSERT(dtr_host_pop_out(host, true));
    dtr_host_window_size(host, dtr_host_game(host), &width, &height);
    DTR_ASSERT_EQ_INT(width, win_w);
    DTR_ASSERT_EQ_INT(height, win_h);
    dtr_host_destroy(host);

    // A size given on the command line is kept
    host = dtr_host_create(TEST_FIT_CART, &sized);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT_EQ_INT(host->win_width, 1920);
    DTR_ASSERT_EQ_INT(host->win_height, 1440);
    dtr_host_destroy(host);
    SDL_RemovePath(TEST_FIT_CART);
    DTR_PASS();
}

static void test_host_play_push_and_stop(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *main_con;
    dtr_console_t              *game;
    int32_t                     index;

    prv_write_game_cart();
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    main_con = dtr_host_main(host);
    DTR_ASSERT_NULL(dtr_host_game(host));

    // Play starts a fresh program from the same cart, which takes the keyboard
    index = dtr_host_play(host);
    DTR_ASSERT(index > DTR_HOST_MAIN);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT(game != main_con);
    DTR_ASSERT_EQ_STR(game->cart_path, main_con->cart_path);
    DTR_ASSERT_EQ_INT(host->focus, index);

    // Edits in the main program reach the game before its next frame
    DTR_ASSERT(dtr_gfx_create_sheet(main_con->graphics, 16, 16, 8, 8));
    dtr_gfx_sset(main_con->graphics, 3, 2, 1);
    main_con->graphics->sheet.flags[1] = 0x8001;
    main_con->graphics->colors[1]      = 0x123456FFu;
    DTR_ASSERT_EQ_INT(prv_eval(main_con, "map.create(6, 4, 'level'), map.set(1, 1, 7), 0"), 0);
    DTR_ASSERT_EQ_INT(
        prv_eval(main_con, "synth.set(5, [{pitch: 40, waveform: 1, volume: 5}], 8), 0"), 0);
    dtr_host_push(host, DTR_ASSET_ALL);
    DTR_ASSERT_EQ_INT(game->graphics->sheet.width, 0);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(host->pushes, 0);
    DTR_ASSERT_EQ_INT(game->graphics->sheet.width, 16);
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(game->graphics, 3, 2), 1);
    DTR_ASSERT_EQ_INT(game->graphics->sheet.flags[1], 0x8001);
    DTR_ASSERT_EQ_INT((int32_t)game->graphics->colors[1], 0x123456FF);
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.width() * 10 + map.get(1, 1)"), 67);
    DTR_ASSERT_EQ_INT(prv_eval(game, "synth.get(5).speed"), 8);

    // A push replaces the game's own changes; the main program's copy was never touched
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.set(1, 1, 9), map.get(1, 1)"), 9);
    DTR_ASSERT_EQ_INT(prv_eval(main_con, "map.get(1, 1)"), 7);
    dtr_host_push(host, DTR_ASSET_MAP);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.get(1, 1)"), 7);

    // The game's view reports its zoom
    DTR_ASSERT(dtr_host_set_view(host, index, (SDL_FRect){0.0f, 0.0f, 320.0f, 180.0f}, 1).w > 0.0f);
    DTR_ASSERT_NEAR(host->programs[index].view.zoom, 1.0f, 0.001f);

    // sys.restart() is playing again: still the game
    game->restart = true;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(host->game, index);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));

    // Esc gives the keyboard back to the editor; the game goes on, and neither sees the key
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    dtr_host_set_focus(host, index);
    main_con->keys->current[DTR_KEY_ESCAPE] = false;
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    DTR_ASSERT(!dtr_host_game(host)->keys->current[DTR_KEY_ESCAPE]);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    DTR_ASSERT(!main_con->keys->current[DTR_KEY_ESCAPE]);
    dtr_host_stop_game(host);
    DTR_ASSERT_EQ_INT(host->game, -1);

    // Pushes without a game do nothing
    dtr_host_push(host, DTR_ASSET_SHEET);
    DTR_ASSERT_EQ_INT(host->pushes, 0);

    // Requests from a program's code take effect after the frame
    dtr_host_request_game(host, true);
    DTR_ASSERT_NULL(dtr_host_game(host));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_NOT_NULL(dtr_host_game(host));
    dtr_host_request_game(host, false);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_NULL(dtr_host_game(host));

    // Playing and stopping many times leaves nothing behind (checked under ASan and leaks)
    for (int32_t idx = 0; idx < 100; ++idx) {
        DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
        if (idx % 10 == 0) {
            DTR_ASSERT(dtr_host_iterate(host));
        }
        dtr_host_stop_game(host);
    }
    DTR_ASSERT_NULL(dtr_host_game(host));

    dtr_host_destroy(host);
    DTR_PASS();
}

/**
 * \brief           Run a host frame in which every program is due
 */
static void prv_due_frame(dtr_host_t *host)
{
    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        host->programs[idx].next_due_ns = 0;
    }
    DTR_ASSERT(dtr_host_iterate(host));
}

// A paused game runs nothing and makes no sound until it goes on; a step is one frame of it
static void test_host_pause_and_step(void)
{
    static const char json[] = "{\"display\":{\"width\":160,\"height\":90}}";
    dtr_host_t       *host;
    dtr_console_t    *game;
    int32_t           index;
    double            time;
    SDL_AudioDeviceID device;

    // With sound, on the dummy driver
    DTR_ASSERT(SDL_SaveFile(TEST_GAME_CART, json, sizeof(json) - 1));
    host = dtr_host_create(TEST_GAME_CART, NULL);
    DTR_ASSERT_NOT_NULL(host);

    // Without a game there is nothing to pause
    dtr_host_pause_game(host, true);
    DTR_ASSERT(!dtr_host_game_paused(host));
    DTR_ASSERT(!dtr_host_step_game(host));

    index = dtr_host_play(host);
    DTR_ASSERT(index > DTR_HOST_MAIN);
    game = dtr_host_program(host, index);
    DTR_ASSERT_NOT_NULL(game->audio);
    device = game->audio->synth_device;
    DTR_ASSERT_NOT_NULL(dtr_host_main(host)->audio);
    DTR_ASSERT(!dtr_host_game_paused(host));
    DTR_ASSERT_EQ_INT(prv_eval(game,
                               "globalThis.ups = 0; globalThis.fixed = 0; globalThis.dts = [];"
                               "globalThis.down = 0; globalThis.hits = 0; globalThis.evts = 0;"
                               "globalThis._fixedUpdate = () => { ++fixed; };"
                               "globalThis._update = (dt) => { ++ups; dts.push(dt);"
                               " down = key.btn(key.SPACE) ? 1 : 0;"
                               " if (key.btnp(key.SPACE)) ++hits; };"
                               "evt.on('ping', () => { ++evts; }); 0"),
                      0);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "ups"), 1);

    // Not running: a step is refused, and then nothing runs however long it takes
    DTR_ASSERT(!dtr_host_step_game(host));
    dtr_host_pause_game(host, true);
    DTR_ASSERT(dtr_host_game_paused(host));
    time = game->time;
    DTR_ASSERT_EQ_INT(prv_eval(game, "evt.emit('ping'), 0"), 0);
    prv_due_frame(host);
    SDL_Delay(150);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "ups * 10 + evts"), 10);
    DTR_ASSERT(game->time == time);
    DTR_ASSERT(SDL_AudioDevicePaused(device));
    // The main program runs on, with its sound
    DTR_ASSERT(dtr_host_main(host)->frame_count >= 3);
    DTR_ASSERT(!SDL_AudioDevicePaused(dtr_host_main(host)->audio->synth_device));

    // A step is one frame, of the length its rate gives, with one fixed step; a key pressed
    // since the last frame is newly pressed in it, and only there
    DTR_ASSERT_EQ_INT(prv_eval(game, "fixed = 0"), 0);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_SPACE);
    DTR_ASSERT(dtr_host_step_game(host));
    DTR_ASSERT_EQ_INT(prv_eval(game, "ups"), 1);
    DTR_ASSERT(dtr_host_iterate(host)); // due or not
    DTR_ASSERT_EQ_INT(prv_eval(game, "ups * 1000 + fixed * 100 + hits * 10 + down"), 2111);
    DTR_ASSERT_NEAR(game->time - time, 1.0 / 60.0, 1.0e-6);
    DTR_ASSERT_EQ_INT(prv_eval(game, "evts"), 1);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "ups"), 2);
    DTR_ASSERT(SDL_AudioDevicePaused(device));
    DTR_ASSERT(dtr_host_step_game(host));
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "ups * 1000 + fixed * 100 + hits * 10 + down"), 3211);

    // Going on: the pause is not handed to the game, and a key pressed in it is down, not new
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_SPACE);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_SPACE);
    SDL_Delay(150);
    time = game->time;
    dtr_host_pause_game(host, false);
    prv_due_frame(host);
    DTR_ASSERT(!dtr_host_game_paused(host));
    DTR_ASSERT_EQ_INT(prv_eval(game, "ups * 100 + hits * 10 + down"), 411);
    DTR_ASSERT(game->time - time < 0.05);
    DTR_ASSERT(!SDL_AudioDevicePaused(device));
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_SPACE);

    // A step asked for and given up by going on is not left for the next pause
    dtr_host_pause_game(host, true);
    prv_due_frame(host);
    DTR_ASSERT(dtr_host_step_game(host));
    dtr_host_pause_game(host, false);
    dtr_host_pause_game(host, true);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "ups"), 4);

    // The main program's assets still reach it
    DTR_ASSERT_EQ_INT(prv_eval(dtr_host_main(host), "map.create(4, 4, 'one'), map.set(1, 1, 7), 0"),
                      0);
    dtr_host_push(host, DTR_ASSET_MAP);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.get(1, 1) * 10 + ups"), 74);

    // Restarting itself it stays paused; played anew it is not
    game->restart = true;
    prv_due_frame(host);
    DTR_ASSERT(dtr_host_game_paused(host));
    prv_due_frame(host);
    DTR_ASSERT(host->game_held);
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    DTR_ASSERT(!dtr_host_game_paused(host));
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT((int32_t)dtr_host_game(host)->frame_count, 1);

    // Stopped while paused, with a step waiting
    dtr_host_pause_game(host, true);
    prv_due_frame(host);
    DTR_ASSERT(dtr_host_step_game(host));
    dtr_host_stop_game(host);
    DTR_ASSERT(!dtr_host_game_paused(host));
    prv_due_frame(host);

    dtr_host_destroy(host);
    DTR_PASS();
}

// Paused, a game takes no text; and one that restarts itself in a step shows its empty screen, not
// a texture that was never written
static void test_host_paused_game_input_and_restart(void)
{
    static const char           json[]  = "{\"display\":{\"width\":160,\"height\":90},"
                                          "\"audio\":{\"channels\":0}}";
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *game;
    SDL_Surface                *shot;
    SDL_Event                   event;
    int32_t                     index;
    uint8_t                     red;
    uint8_t                     green;

    DTR_ASSERT(SDL_SaveFile(TEST_GAME_CART, json, sizeof(json) - 1));
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    // The main program's palette is the game's: its colour 0 tells an empty screen
    dtr_host_main(host)->graphics->colors[0] = 0xFF0000FFu;
    DTR_ASSERT(dtr_host_pop_out(host, true));
    index = dtr_host_play(host);
    DTR_ASSERT(index > DTR_HOST_MAIN);
    game = dtr_host_game(host);
    DTR_ASSERT_EQ_INT(prv_eval(game,
                               "globalThis.texts = 0; evt.on('text:input', () => { ++texts; });"
                               "globalThis._update = () => { if (key.btnp(key.R)) sys.restart(); };"
                               "globalThis._draw = () => { gfx.cls(7); }; 0"),
                      0);
    prv_due_frame(host);
    dtr_host_pause_game(host, true);
    prv_due_frame(host);

    SDL_zero(event);
    event.type      = SDL_EVENT_TEXT_INPUT;
    event.text.text = "a";
    dtr_host_event(host, &event);
    dtr_host_pause_game(host, false);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "texts"), 0);
    // ... and playing it takes both
    dtr_host_event(host, &event);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "texts"), 1);

    dtr_host_pause_game(host, true);
    prv_due_frame(host);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_R);
    DTR_ASSERT(dtr_host_step_game(host));
    prv_due_frame(host);
    prv_due_frame(host);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT(dtr_host_game_paused(host));
    DTR_ASSERT_EQ_INT((int32_t)game->frame_count, 0);
    // What the window shows: its back buffer is undefined once presented, so draw it again
    DTR_ASSERT(SDL_RenderTexture(
        host->programs[index].renderer, host->programs[index].texture, NULL, NULL));
    shot = SDL_RenderReadPixels(host->programs[index].renderer, NULL);
    DTR_ASSERT_NOT_NULL(shot);
    DTR_ASSERT(SDL_ReadSurfacePixel(shot, shot->w / 2, shot->h / 2, &red, &green, NULL, NULL));
    SDL_DestroySurface(shot);
    DTR_ASSERT_EQ_INT(red, 255);
    DTR_ASSERT_EQ_INT(green, 0);

    dtr_host_destroy(host);
    DTR_PASS();
}

// Paused in a window of its own: its picture is shown on, and an expanding screen is sized to
// the window only once the game goes on, as a new size has no picture
static void test_host_pause_in_own_window(void)
{
    static const char           json[]  = "{\"display\":{\"width\":160,\"height\":90,\"scaleMode\":"
                                          "\"expand\"},\"audio\":{\"channels\":0}}";
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *game;
    dtr_host_program_t         *prog;
    int32_t                     width;
    int32_t                     height;

    DTR_ASSERT(SDL_SaveFile(TEST_GAME_CART, json, sizeof(json) - 1));
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(dtr_host_pop_out(host, true));
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    prog = &host->programs[host->game];
    game = prog->con;
    DTR_ASSERT_NOT_NULL(prog->window);
    DTR_ASSERT_EQ_INT(prv_eval(game, "globalThis._draw = () => { gfx.cls(7); }; 0"), 0);
    prv_due_frame(host);
    width  = game->fb_width;
    height = game->fb_height;
    DTR_ASSERT_EQ_INT(game->graphics->framebuffer[0], 7);

    dtr_host_pause_game(host, true);
    prv_due_frame(host);
    DTR_ASSERT(SDL_SetWindowSize(prog->window, 500, 700));
    prv_window_event(host, prog->window, SDL_EVENT_WINDOW_RESIZED);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(game->fb_width, width);
    DTR_ASSERT_EQ_INT(game->fb_height, height);
    DTR_ASSERT_EQ_INT(game->graphics->framebuffer[0], 7);

    dtr_host_pause_game(host, false);
    prv_due_frame(host);
    prv_due_frame(host);
    DTR_ASSERT(game->fb_width < game->fb_height);
    DTR_ASSERT_EQ_INT(game->graphics->framebuffer[0], 7);

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_game_window(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_host_program_t         *prog;
    dtr_console_t              *main_con;
    dtr_console_t              *game;
    SDL_Window                 *window;
    SDL_WindowID                window_id;
    SDL_Event                   evt;
    SDL_FRect                   rect;
    int32_t                     index;
    int32_t                     width;
    int32_t                     height;
    int                         out_w;
    int                         out_h;
    int                         pos_x;
    int                         pos_y;

    prv_write_game_cart();
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    main_con = dtr_host_main(host);

    // Chosen with no game playing, it is kept for the next Play
    DTR_ASSERT(dtr_host_pop_out(host, true));
    DTR_ASSERT(host->pop_out);
    index = dtr_host_play(host);
    DTR_ASSERT(index > DTR_HOST_MAIN);
    prog = &host->programs[index];
    game = prog->con;
    DTR_ASSERT_NOT_NULL(prog->window);
    DTR_ASSERT(prog->window != host->window);
    DTR_ASSERT_NOT_NULL(prog->renderer);
    DTR_ASSERT(SDL_GetRendererFromTexture(prog->texture) == prog->renderer);
    DTR_ASSERT_EQ_INT(host->focus, index);

    // It fills its window; the editor's panel is kept for its return, and the scale applies
    DTR_ASSERT(SDL_GetRenderOutputSize(prog->renderer, &out_w, &out_h));
    rect = dtr_host_set_view(host, index, (SDL_FRect){10.0f, 10.0f, 100.0f, 60.0f}, 1);
    DTR_ASSERT_NEAR(prog->view.docked.x, 10.0f, 0.001f);
    DTR_ASSERT_NEAR(prog->view.panel.w, (float)out_w, 0.001f);
    DTR_ASSERT_NEAR(rect.w, 160.0f, 0.001f);
    DTR_ASSERT_NEAR(rect.x, SDL_floorf((float)(out_w - 160) * 0.5f), 0.001f);

    // Its frames are presented in its window
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT((int32_t)game->frame_count, 1);

    // The pointer in its window is in the game's pixels; in the main window it is the editor's
    prv_mouse_in(
        host, prog->window, prog->renderer, SDL_EVENT_MOUSE_MOTION, rect.x + 80.0f, rect.y + 45.0f);
    DTR_ASSERT_NEAR(game->mouse->x, 80.0f, 0.5f);
    DTR_ASSERT_NEAR(game->mouse->y, 45.0f, 0.5f);
    // ...and so is what it looks like
    dtr_mouse_hide(game->mouse);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->cursor_hidden);
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 30.0f, 20.0f);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->cursor_hidden);
    dtr_mouse_show(game->mouse);
    // ...even at a point its window's view covers (fit: from 0, 0 there)
    DTR_ASSERT_NEAR(dtr_host_set_view(host, index, prog->view.docked, 0).x, 0.0f, 0.001f);
    prv_mouse(host, SDL_EVENT_MOUSE_MOTION, 30.0f, 20.0f);
    DTR_ASSERT_NEAR(main_con->mouse->x, 30.0f, 0.5f);
    DTR_ASSERT_NEAR(game->mouse->x, 80.0f, 0.5f);
    (void)dtr_host_set_view(host, index, prog->view.docked, 1);

    // The keyboard follows the window that has focus, and a click in it
    prv_window_event(host, host->window, SDL_EVENT_WINDOW_FOCUS_GAINED);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    prv_window_event(host, prog->window, SDL_EVENT_WINDOW_FOCUS_GAINED);
    DTR_ASSERT_EQ_INT(host->focus, index);
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_mouse_in(
        host, prog->window, prog->renderer, SDL_EVENT_MOUSE_BUTTON_DOWN, rect.x + 1.0f, rect.y);
    DTR_ASSERT_EQ_INT(host->focus, index);
    DTR_ASSERT(game->mouse->btn_current[0]);
    DTR_ASSERT(!main_con->mouse->btn_current[0]);
    prv_mouse_in(
        host, prog->window, prog->renderer, SDL_EVENT_MOUSE_BUTTON_UP, rect.x + 1.0f, rect.y);
    DTR_ASSERT_EQ_INT(host->mouse_capture, -1);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_B);
    DTR_ASSERT(game->keys->current[DTR_KEY_B]);
    DTR_ASSERT(!main_con->keys->current[DTR_KEY_B]);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_B);

    // The mouse is locked in its window. There the game sees the Esc that ends the lock
    dtr_mouse_set_locked(game->mouse, true);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(game->mouse));
    DTR_ASSERT(SDL_GetWindowRelativeMouseMode(prog->window));
    DTR_ASSERT(!SDL_GetWindowRelativeMouseMode(host->window));
    prv_move_locked(host, prog->window, 0.25f, 0.0f);
    DTR_ASSERT_NEAR(game->mouse->dx, 0.25f, 0.001f);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_ESCAPE);
    DTR_ASSERT(!dtr_mouse_locked(game->mouse));
    DTR_ASSERT(game->keys->current[DTR_KEY_ESCAPE]);
    DTR_ASSERT_EQ_INT(host->focus, index);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_ESCAPE);
    dtr_mouse_set_locked(game->mouse, true);
    prv_key(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_B);
    prv_key(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_B);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_mouse_locked(game->mouse));
    prv_window_event(host, prog->window, SDL_EVENT_WINDOW_FOCUS_LOST);
    DTR_ASSERT(!dtr_mouse_locked(game->mouse));

    // Text input is turned on in the window of the program that wants it
    dtr_host_text_input(host, game, true);
    DTR_ASSERT(SDL_TextInputActive(prog->window));
    DTR_ASSERT(!SDL_TextInputActive(host->window));
    dtr_host_text_input(host, game, false);
    DTR_ASSERT(!SDL_TextInputActive(prog->window));

    // The game's window calls act on its own window, not the main one
    DTR_ASSERT(dtr_host_set_window_size(host, game, 400, 300));
    dtr_host_window_size(host, game, &width, &height);
    DTR_ASSERT_EQ_INT(width, 400);
    DTR_ASSERT_EQ_INT(height, 300);
    DTR_ASSERT_EQ_INT(host->pop_rect.w, 400);
    dtr_host_window_size(host, main_con, &width, &height);
    DTR_ASSERT_EQ_INT(width, host->win_width);
    DTR_ASSERT(!dtr_host_set_window_size(host, game, 0, 300));
    DTR_ASSERT(dtr_host_set_fullscreen(host, game, true));
    DTR_ASSERT(dtr_host_fullscreen(host, game));
    DTR_ASSERT(!dtr_host_fullscreen(host, main_con));
    DTR_ASSERT(dtr_host_set_fullscreen(host, game, false));
    DTR_ASSERT(!dtr_host_fullscreen(host, game));

    // A touch point in its window is the game's
    SDL_zero(evt);
    evt.type             = SDL_EVENT_FINGER_DOWN;
    evt.tfinger.windowID = SDL_GetWindowID(prog->window);
    evt.tfinger.fingerID = 3;
    evt.tfinger.x        = 0.5f;
    evt.tfinger.y        = 0.5f;
    dtr_host_event(host, &evt);
    DTR_ASSERT_EQ_INT(dtr_touch_count(game->touch), 1);
    DTR_ASSERT_EQ_INT(dtr_touch_count(main_con->touch), 0);

    // A restart keeps its window, and lets go of the touch point rather than
    // handing it to the main program, which is not in that window
    window        = prog->window;
    game->restart = true;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(prog->window == window);
    DTR_ASSERT_EQ_INT(host->finger_count, 0);
    DTR_ASSERT(SDL_GetRendererFromTexture(prog->texture) == prog->renderer);
    DTR_ASSERT(host->pop_out);

    // Closing its window brings the game back to its panel, still playing,
    // and lets go of a button held there
    dtr_host_set_focus(host, index);
    window_id = SDL_GetWindowID(window);
    prv_mouse_in(host, window, prog->renderer, SDL_EVENT_MOUSE_BUTTON_DOWN, rect.x + 1.0f, rect.y);
    DTR_ASSERT(prog->con->mouse->btn_current[0]);
    prv_window_event(host, window, SDL_EVENT_WINDOW_CLOSE_REQUESTED);
    DTR_ASSERT_NULL(prog->window);
    DTR_ASSERT(!prog->con->mouse->btn_current[0]);
    DTR_ASSERT_EQ_INT(host->mouse_capture, -1);
    // Pointer events still queued from the closed window are dropped
    SDL_zero(evt);
    evt.type            = SDL_EVENT_MOUSE_MOTION;
    evt.motion.windowID = window_id;
    evt.motion.x        = 5.0f;
    evt.motion.y        = 5.0f;
    dtr_host_event(host, &evt);
    DTR_ASSERT_NEAR(main_con->mouse->x, 30.0f, 0.5f);
    DTR_ASSERT(!host->pop_out);
    DTR_ASSERT(dtr_host_game(host) == prog->con);
    DTR_ASSERT_NEAR(prog->view.panel.x, 10.0f, 0.001f);
    DTR_ASSERT(SDL_GetRendererFromTexture(prog->texture) == host->renderer);
    DTR_ASSERT_EQ_INT(host->focus, DTR_HOST_MAIN);
    DTR_ASSERT(dtr_host_iterate(host));
    // ...where its window calls are ignored again
    DTR_ASSERT(!dtr_host_set_window_size(host, prog->con, 400, 300));

    // Popping out while it plays opens its window at once, the size it was
    DTR_ASSERT(dtr_host_pop_out(host, true));
    DTR_ASSERT_NOT_NULL(prog->window);
    dtr_host_window_size(host, prog->con, &width, &height);
    DTR_ASSERT_EQ_INT(width, 400);
    DTR_ASSERT_EQ_INT(height, 300);

    // Closing the main window quits: SDL sends no SDL_EVENT_QUIT while another is open
    prv_window_event(host, host->window, SDL_EVENT_WINDOW_CLOSE_REQUESTED);
    DTR_ASSERT(!main_con->running);
    main_con->running = true;

    // Stopping the game closes its window, remembering where it was
    host->pop_rect.w = 0;
    dtr_host_stop_game(host);
    DTR_ASSERT_EQ_INT(host->pop_rect.w, 400);
    DTR_ASSERT(host->pop_out);

    // A window that would open off every display opens on the main window's
    DTR_ASSERT(!dtr_host_set_pop_rect(host, (SDL_Rect){0, 0, 0, 10}));
    DTR_ASSERT(!dtr_host_set_pop_rect(host, (SDL_Rect){0, 0, 10, CONSOLE_MAX_WINDOW_SIZE + 1}));
    DTR_ASSERT(dtr_host_set_pop_rect(host, (SDL_Rect){-100000, -100000, 300, 200}));
    index = dtr_host_play(host);
    prog  = &host->programs[index];
    DTR_ASSERT_NOT_NULL(prog->window);
    DTR_ASSERT(SDL_GetWindowPosition(prog->window, &pos_x, &pos_y));
    DTR_ASSERT(pos_x > -100000);
    dtr_host_window_size(host, prog->con, &width, &height);
    DTR_ASSERT_EQ_INT(width, 300);

    // Destroyed with the host while open (checked under ASan and leaks)
    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_game_keeps_main_assets(void)
{
    static const char json[]            = "{\"display\":{\"width\":160,\"height\":90},"
                                          "\"audio\":{\"channels\":0},\"code\":\"" TEST_CODE_JS "\"}";
    static const char code[]            = "export function _init() {\n"
                                          "    globalThis.seen = gfx.sheetW() > 0 ? gfx.sget(3, 2) : -1;\n"
                                          "}\n";
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *main_con;
    dtr_console_t              *game;

    DTR_ASSERT(SDL_SaveFile(TEST_CODE_CART, json, sizeof(json) - 1));
    DTR_ASSERT(SDL_SaveFile(TEST_CODE_JS, code, sizeof(code) - 1));
    host = dtr_host_create(TEST_CODE_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    main_con = dtr_host_main(host);
    DTR_ASSERT_EQ_INT(prv_eval(main_con, "globalThis.seen"), -1);

    // The game's code first runs on the main program's sheet, not the one on disk
    DTR_ASSERT(dtr_gfx_create_sheet(main_con->graphics, 16, 16, 8, 8));
    dtr_gfx_sset(main_con->graphics, 3, 2, 1);
    DTR_ASSERT_EQ_INT(prv_eval(main_con, "mus.set(4, {sfx: [9, -1, -1, 2], flags: 1}) ? 1 : 0"), 1);
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    game = dtr_host_game(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "globalThis.seen"), 1);
    // Its music too
    DTR_ASSERT_EQ_INT(prv_eval(game, "mus.get(4).sfx[0] * 10 + mus.get(4).flags"), 91);

    // Reloading its assets from disk (its file watcher, F6) gets the main program's back
    dtr_gfx_sset(game->graphics, 3, 2, 0);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(game->graphics, 3, 2), 0);
    DTR_ASSERT(dtr_console_reload_assets(game));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(dtr_gfx_sget(game->graphics, 3, 2), 1);

    // So does restarting
    game->restart = true;
    DTR_ASSERT(dtr_host_iterate(host));
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT_EQ_INT(prv_eval(game, "globalThis.seen"), 1);

    dtr_host_destroy(host);
    (void)SDL_RemovePath(TEST_CODE_CART);
    (void)SDL_RemovePath(TEST_CODE_JS);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Console panel messages (dev runtime)
// ------------------------------------------------------------------

#if DEV_BUILD
/** Evaluate \p code in \p con and say whether it is true */
static bool prv_true(dtr_console_t *con, const char *code)
{
    return prv_eval(con, code) == 1;
}

/** Wait, up to two seconds, for the reader thread to reach the end of its input */
// What was written to a stream opened to be read too, from its start; writing goes on after it
static const char *prv_written(FILE *stream)
{
    static char text[8192];
    size_t      len;

    (void)fflush(stream);
    (void)fseek(stream, 0, SEEK_SET);
    len       = fread(text, 1, sizeof(text) - 1, stream);
    text[len] = '\0';
    (void)fseek(stream, 0, SEEK_END);
    return text;
}

static bool prv_wait_channel(dtr_host_t *host)
{
    for (int32_t idx = 0; idx < 200 && !dtr_dev_channel_ended(host->channel); ++idx) {
        SDL_Delay(10);
    }
    return dtr_dev_channel_ended(host->channel);
}

static void test_host_console_messages(void)
{
    static const char json[]  = "{\"display\":{\"width\":160,\"height\":90},"
                                "\"audio\":{\"channels\":0},\"code\":\"" TEST_CODE_JS "\"}";
    static const char code[]  = "export function _init() { sys.log('hello from init'); }\n"
                                "export function _update() {\n"
                                "    if (globalThis.boom) { globalThis.boom = false; "
                                "throw new Error('boom'); }\n"
                                "}\n";
    static const char lines[] = "{\"source\":\"types\",\"level\":\"error\",\"text\":\"Bad type\","
                                "\"file\":\"src/main.ts\",\"line\":3,\"col\":5}\n"
                                "not a message\n"
                                "{\"reply\":{\"hello\":[\"export\"]}}\n"
                                "{\"source\":\"build\",\"clear\":true}\n"
                                "{\"reply\":{\"id\":1,\"ok\":true}}\n";
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *main_con;
    dtr_console_t              *game;
    FILE                       *input;
    FILE                       *output;
#ifndef _WIN32
    FILE *gone;
    void (*was_pipe)(int);
    int pipe_fds[2];
#endif
    const char *asked;
    char        many[64];
    JSValue     global;
    char       *cwd;
    char        cart_path[1024];

    DTR_ASSERT(SDL_SaveFile(TEST_CODE_CART, json, sizeof(json) - 1));
    DTR_ASSERT(SDL_SaveFile(TEST_CODE_JS, code, sizeof(code) - 1));
    // An absolute path, as dithrkit gives: a code reload needs the cart's folder
    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_snprintf(cart_path, sizeof(cart_path), "%s%s", cwd, TEST_CODE_CART);
    SDL_free(cwd);
    host = dtr_host_create(cart_path, &options);
    DTR_ASSERT_NOT_NULL(host);
    main_con = dtr_host_main(host);

    // A cart run alone has no console panel: nothing is kept for one
    dtr_host_note(host, DTR_DEV_INFO, "unseen");
    DTR_ASSERT_EQ_INT(host->messages.count, 0);

    // The editor takes them with dev.messages()
    main_con->is_editor = true;
    global              = JS_GetGlobalObject(main_con->runtime->ctx);
    dtr_dev_api_register(main_con->runtime->ctx, global);
    JS_FreeValue(main_con->runtime->ctx, global);
    DTR_ASSERT(prv_true(main_con, "dev.messages().length === 0"));

    // The game's notes and logs, in order; the main program's own logs are not the game's
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    game = dtr_host_game(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "sys.warn('careful'), 0"), 0);
    DTR_ASSERT_EQ_INT(prv_eval(main_con, "sys.log('the editor'), 0"), 0);
    DTR_ASSERT(prv_true(main_con,
                        "globalThis.m = dev.messages(), JSON.stringify(m) === JSON.stringify(["
                        "{source: 'dev', level: 'info', text: 'The game started'},"
                        "{source: 'game', level: 'info', text: 'hello from init'},"
                        "{source: 'game', level: 'warning', text: 'careful'}])"));
    DTR_ASSERT(prv_true(main_con, "dev.messages().length === 0"));

    // An uncaught error, an ignored window call, and a code reload, which runs _init again
    DTR_ASSERT_EQ_INT(prv_eval(game, "globalThis.boom = true, 0"), 0);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_host_set_fullscreen(host, game, true));
    game->reload = true;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(
        prv_true(main_con,
                 "globalThis.m = dev.messages(), m.length === 4 && "
                 "m[0].source === 'game' && m[0].level === 'error' && "
                 "m[0].text.includes('boom') && "
                 "m[1].source === 'dev' && m[1].text.startsWith('A fullscreen change ignored') && "
                 "m[2].text === 'hello from init' && "
                 "m[3].source === 'dev' && m[3].text.startsWith('Code reloaded in ')"));

    // Lines from dithrkit: messages are kept, anything else is skipped
    input = fopen("test_host_input.txt", "w+b");
    DTR_ASSERT_NOT_NULL(input);
    DTR_ASSERT_EQ_INT(fputs(lines, input) >= 0, 1);
    rewind(input);
    DTR_ASSERT(dtr_host_listen(host, input));
    DTR_ASSERT(!dtr_host_listen(host, input));
    DTR_ASSERT(prv_wait_channel(host));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(prv_true(main_con,
                        "globalThis.m = dev.messages(), JSON.stringify(m) === JSON.stringify(["
                        "{source: 'types', level: 'error', text: 'Bad type', file: 'src/main.ts', "
                        "line: 3, col: 5},"
                        "{source: 'build', level: 'info', text: '', clear: true}])"));

    // Stopping is noted too
    dtr_host_stop_game(host);
    DTR_ASSERT(prv_true(main_con,
                        "globalThis.m = dev.messages(), m.length === 1 && "
                        "m[0].text === 'The game stopped'"));

    // Its answers to the editor are no messages: the editor takes each line whole, once
    DTR_ASSERT(prv_true(main_con,
                        "JSON.stringify(dev.replies()) === JSON.stringify(["
                        "'{\"reply\":{\"hello\":[\"export\"]}}', "
                        "'{\"reply\":{\"id\":1,\"ok\":true}}'])"));
    DTR_ASSERT(prv_true(main_con, "dev.replies().length === 0"));

    // More answers than are kept: the oldest go
    for (int32_t idx = 0; idx < DTR_DEV_REPLIES_MAX + 2; ++idx) {
        SDL_snprintf(many, sizeof(many), "{\"reply\":%d}", idx);
        DTR_ASSERT(dtr_dev_channel_put(host->channel, many, SDL_strlen(many)));
    }
    dtr_host_read_channel(host);
    DTR_ASSERT(prv_true(main_con,
                        "globalThis.r = dev.replies(), r.length === 32 && "
                        "r[0] === '{\"reply\":2}' && r[31] === '{\"reply\":33}'"));
    // Some left untaken are freed with the host
    DTR_ASSERT(dtr_dev_channel_put(host->channel, many, SDL_strlen(many)));
    dtr_host_read_channel(host);

    // A request of the editor's: nowhere to send it at first, then one line, written at once
    DTR_ASSERT(prv_true(main_con, "dev.request('{\"id\":1}') === false"));
    output = fopen("test_host_output.txt", "w+b");
    DTR_ASSERT_NOT_NULL(output);
    dtr_host_ask_on(host, output);
    DTR_ASSERT(prv_true(main_con, "dev.request('{\"id\":1,\"do\":\"export\"}') === true"));
    // Not a text that is no one line, nor one too long, nor what is no text
    DTR_ASSERT(prv_true(main_con, "dev.request('') === false"));
    DTR_ASSERT(prv_true(main_con, "dev.request('one\\ntwo') === false"));
    DTR_ASSERT(prv_true(main_con, "dev.request('one\\rtwo') === false"));
    DTR_ASSERT(prv_true(main_con, "dev.request('x'.repeat(4097)) === false"));
    DTR_ASSERT(prv_true(main_con, "dev.request('x'.repeat(4096)) === true"));
    DTR_ASSERT(prv_true(main_con, "dev.request(7) === false && dev.request() === false"));
    // Read back through the stream: Windows opens no file again that is open to be written
    asked = prv_written(output);
    DTR_ASSERT(SDL_strncmp(asked,
                           "dithr-request: {\"id\":1,\"do\":\"export\"}\ndithr-request: xxxx",
                           57) == 0);
    DTR_ASSERT_EQ_INT((int)SDL_strlen(asked), 38 + 15 + 4096 + 1);
    dtr_host_ask_on(host, NULL);
    DTR_ASSERT(prv_true(main_con, "dev.request('{\"id\":2}') === false"));
#ifndef _WIN32
    // dithrkit is gone: nobody reads the pipe, and the request fails without ending the program
    DTR_ASSERT_EQ_INT(pipe(pipe_fds), 0);
    (void)close(pipe_fds[0]);
    gone = fdopen(pipe_fds[1], "w");
    DTR_ASSERT_NOT_NULL(gone);
    was_pipe = signal(SIGPIPE, SIG_IGN);
    dtr_host_ask_on(host, gone);
    DTR_ASSERT(prv_true(main_con, "dev.request('{\"id\":3}') === false"));
    dtr_host_ask_on(host, NULL);
    (void)fclose(gone);
    (void)signal(SIGPIPE, was_pipe);
#endif

    dtr_host_destroy(host);
    (void)fclose(input);
    (void)fclose(output);
    (void)SDL_RemovePath("test_host_input.txt");
    (void)SDL_RemovePath("test_host_output.txt");
    (void)SDL_RemovePath(TEST_CODE_CART);
    (void)SDL_RemovePath(TEST_CODE_JS);
    DTR_PASS();
}

// ------------------------------------------------------------------
// The editor is told of project files changed on disk (dev runtime)
// ------------------------------------------------------------------

#define WATCH_PROJECT "test_host_project"
#define WATCH_EDITOR  "test_host_editor"

static const char *const WATCH_FILES[] = {
    WATCH_PROJECT "/cart.json",
    WATCH_PROJECT "/main.js",
    WATCH_PROJECT "/sprites.hex",
    WATCH_PROJECT "/map.json",
    WATCH_PROJECT "/yard.json",
    WATCH_PROJECT "/hall.json",
    WATCH_PROJECT "/out.json",
    WATCH_PROJECT "/.dithr/editor.json",
    WATCH_PROJECT "/.dithr",
    WATCH_PROJECT,
    WATCH_EDITOR "/cart.json",
    WATCH_EDITOR "/editor.js",
    WATCH_EDITOR,
};

static void prv_remove_watch_files(void)
{
    for (size_t idx = 0; idx < SDL_arraysize(WATCH_FILES); ++idx) {
        (void)SDL_RemovePath(WATCH_FILES[idx]);
    }
}

/** A host on the project in WATCH_PROJECT, whose cart.json is the text given, with an editor */
static dtr_host_t *prv_watch_host(const char *cart)
{
    static const char     editor[] = "{\"audio\":{\"channels\":0},\"code\":\"editor.js\"}";
    static const char     code[]   = "export function _update() {}\n";
    dtr_console_options_t options  = {.mute = true};
    dtr_host_t           *host;
    char                 *cwd;
    char                  path[1024];
    char                  editor_dir[1024];

    DTR_ASSERT(SDL_CreateDirectory(WATCH_EDITOR));
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/cart.json", cart, SDL_strlen(cart)));
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/main.js", code, sizeof(code) - 1));
    DTR_ASSERT(SDL_SaveFile(WATCH_EDITOR "/cart.json", editor, sizeof(editor) - 1));
    DTR_ASSERT(SDL_SaveFile(WATCH_EDITOR "/editor.js", code, sizeof(code) - 1));
    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_snprintf(path, sizeof(path), "%s%s/cart.json", cwd, WATCH_PROJECT);
    SDL_snprintf(editor_dir, sizeof(editor_dir), "%s%s", cwd, WATCH_EDITOR);
    SDL_free(cwd);
    options.editor_dir = editor_dir;
    host               = dtr_host_create(path, &options);
    DTR_ASSERT_NOT_NULL(host);
    return host;
}

// What the editor's 3D tab does to scenes, and how the game that plays gets them
static void test_host_scenes(void)
{
    static const char project[] = "{\"display\":{\"width\":160,\"height\":90},"
                                  "\"audio\":{\"channels\":0},\"code\":\"main.js\","
                                  "\"scenes\":[\"yard.json\",\"gone.json\"]}";
    // A part that is turned a quarter to the left where it stands, and one with a loose face
    static const char yard[] = "{\"name\":\"yard\",\"blocks\":[[0,1,1,1,1,1,1]],\"parts\":["
                               "{\"name\":\"ground\",\"size\":[2,2,2],\"cells\":[1,0,0,0,0,0,0,0]},"
                               "{\"name\":\"door\",\"size\":[1,1,3],\"at\":[[4,0,0,1]],"
                               "\"faces\":[[1,2,0,0,0,0,0,8,0,0,8,0,8,8,0,8,8,0,8,0,0,8]]}]}";
    static const char hall[] =
        "{\"name\":\"hall\",\"parts\":[{\"name\":\"floor\",\"size\":[1,1,1]}]}";
    dtr_host_t    *host;
    dtr_console_t *main_con;
    dtr_console_t *game;

    prv_remove_watch_files();
    DTR_ASSERT(SDL_CreateDirectory(WATCH_PROJECT));
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/yard.json", yard, sizeof(yard) - 1));
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/hall.json", hall, sizeof(hall) - 1));
    host     = prv_watch_host(project);
    main_con = dtr_host_main(host);

    // A slot for each file, and nothing in that of one that did not load
    DTR_ASSERT(prv_true(main_con, "JSON.stringify(dev.sceneSlots()) === '[\"yard\",null]'"));
    DTR_ASSERT(prv_true(main_con, "dev.sceneSlot() === 0 && dev.sceneSlot(1) === 0"));
    DTR_ASSERT(
        prv_true(main_con, "dev.loadScene('hall.json', 1) && dev.sceneSlots().length === 2"));
    DTR_ASSERT(prv_true(main_con, "dev.sceneSlot(1) === 1 && dev.sceneSlot(7) === 1"));
    DTR_ASSERT(prv_true(main_con, "scene.current() === 'hall' && dev.sceneSlot(0) === 0"));
    DTR_ASSERT(prv_true(main_con,
                        "!dev.loadScene('main.js') && !dev.loadScene('../x.json') && "
                        "!dev.loadScene() && !dev.loadScene('hall.json', sys.limit('maxScenes'))"));
    DTR_ASSERT(prv_true(main_con, "dev.sceneSlots().join() === 'yard,hall'"));

    // Its parts, with the room they take in the scene
    DTR_ASSERT(prv_true(
        main_con,
        "(() => { const [ground, door] = dev.sceneParts(); return ground.name === "
        "'ground' && ground.w === 2 && ground.right === 2 && ground.top === 2 && "
        "!ground.hidden && door.faces === 1 && door.places.length === 1 && door.d === 3 && "
        "door.right - door.left === 3 && door.front - door.back === 1; })()"));

    // A cell of it by a point, its block, and another block put there
    DTR_ASSERT(
        prv_true(main_con,
                 "(() => { const c = dev.sceneCell(0.5, 0.5, 0.5); return c.part === 0 && "
                 "c.x === 0 && c.half === -1 && c.turn === 0 && c.blocks.join() === '1'; })()"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.sceneCell(1.5, 0.5, 0.5).blocks.join() === '0' && "
                        "dev.sceneCell(1.5, 0.5, 0.5, 0).blocks.join() === '0' && "
                        "dev.sceneCell(NaN, 0, 0) === null && dev.sceneCell(9, 9, 9, 0) === null"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.sceneBlock(0, [1, 1, 1, 1, 1, 1]) === 1 && "
                        "dev.sceneBlock(1, [2, 3, 4, 5, 6, 7]) === 2 && "
                        "dev.sceneBlock(99, [1, 1, 1, 1, 1, 1]) === 0 && "
                        "dev.sceneBlock(0, [1, 1]) === 0 && dev.sceneBlock(0, 'x') === 0 && "
                        "dev.sceneBlock(0, [1, 1, 1, 1, 1, 99999]) === 0"));
    DTR_ASSERT(
        prv_true(main_con,
                 "JSON.stringify(dev.sceneBlockAt(2)) === "
                 "'{\"shape\":1,\"tiles\":[2,3,4,5,6,7]}' && dev.sceneBlockAt(0) === null && "
                 "dev.sceneBlockAt(3) === null"));
    // Of a part that is turned the block is the one that looks so where the part stands
    DTR_ASSERT(
        prv_true(main_con,
                 "(() => { const c = dev.sceneCell(dev.sceneParts()[1].left + 0.5, 0.5, "
                 "dev.sceneParts()[1].back + 0.5, 1); globalThis.turned = c; "
                 "const made = dev.sceneBlock(3, [2, 3, 4, 5, 6, 7], c.turn); "
                 "const seen = dev.sceneBlockAt(made, c.turn), own = dev.sceneBlockAt(made); "
                 "return c.turn === 1 && seen.shape === 3 && seen.tiles.join() === "
                 "'2,3,4,5,6,7' && own.shape !== 3 && own.tiles.join() !== '2,3,4,5,6,7' && "
                 "dev.setSceneCell(1, c.x, c.y, c.z, [made]); })()"));
    DTR_ASSERT(
        prv_true(main_con,
                 "dev.setSceneCell(0, 1, 0, 0, [1]) && !dev.setSceneCell(0, 2, 0, 0, [1]) && "
                 "!dev.setSceneCell(0, 1, 0, 0, []) && !dev.setSceneCell(0, 1, 0, 0) && "
                 "!dev.setSceneCell(0, 1, 0, 0, [70000]) && "
                 "scene.get(1.5, 0.5, 0.5) === 1"));
    // Many at once, and back
    DTR_ASSERT(
        prv_true(main_con,
                 "(() => { const was = dev.sceneBox(0, 0, 0, 0, 2, 1, 1); globalThis.was = was; "
                 "const now = new Uint16Array([0, 0x8000]), halves = new Uint16Array(8).fill(1); "
                 "const put = dev.setSceneBox(0, 0, 0, 0, 2, 1, 1, now, halves); "
                 "return put && was.cells.join() === '1,1' && was.halves.length === 0 && "
                 "dev.sceneCell(0.5, 0.5, 0.5, 0).blocks.join() === '0' && "
                 "dev.sceneCell(1.5, 0.5, 0.5, 0).blocks.join('') === '11111111' && "
                 "dev.sceneBox(0, 0, 0, 0, 2, 1, 1).halves.length === 8; })()"));
    DTR_ASSERT(prv_true(
        main_con,
        "dev.sceneBox(0, 0, 0, 0, 99, 1, 1) === null && dev.sceneBox(0) === null && "
        "dev.sceneBox(0, 0, 0, 0, 1e9, 1e9, 1e9) === null && "
        "!dev.setSceneBox(0, 0, 0, 0, 2, 1, 1) && "
        "!dev.setSceneBox(0, 0, 0, 0, 2, 1, 1, [1, 1], was.halves) && "
        "!dev.setSceneBox(0, 0, 0, 0, 2, 1, 1, new Uint16Array(3), was.halves) && "
        "!dev.setSceneBox(0, 0, 0, 0, 2, 1, 1, new Uint16Array([1, 0x8000]), was.halves) && "
        "dev.setSceneBox(0, 0, 0, 0, 2, 1, 1, was.cells, was.halves) && "
        "dev.sceneCell(1.5, 0.5, 0.5, 0).blocks.join() === '1'"));

    // Loose faces: read, added, changed and taken away, by their numbers
    DTR_ASSERT(prv_true(
        main_con,
        "(() => { const was = dev.sceneFaces(1); globalThis.was = was; "
        "const more = new Int32Array([...was, ...was]); more[0] = 3; more[22] = 4; "
        "const put = dev.setSceneFaces(1, 0, 1, more); const now = dev.sceneFaces(1); "
        "return was.join() === '1,2,0,0,0,0,0,8,0,0,8,0,8,8,0,8,8,0,8,0,0,8' && put && "
        "now.join() === more.join() && dev.sceneParts()[1].faces === 2 && "
        "dev.sceneFaces(1, 1)[0] === 4 && dev.sceneFaces(1, 0, 1).length === 22 && "
        "dev.sceneFaces(1, 2).length === 0 && dev.sceneFaces(0).length === 0 && "
        "dev.setSceneFaces(1, 0, 2, new Int32Array(0)) && dev.sceneParts()[1].faces === 0; })()"));
    DTR_ASSERT(prv_true(
        main_con,
        "dev.sceneFaces(2) === null && dev.sceneFaces() === null && dev.sceneFaces(1, 1) === null "
        "&& dev.sceneFaces(1, 0, 1) === null && dev.sceneFaces(1, -2) === null && "
        "!dev.setSceneFaces(1, 0, 1, was) && !dev.setSceneFaces(1, 1, 0, was) && "
        "!dev.setSceneFaces(2, 0, 0, was) && !dev.setSceneFaces(1, 0, 0) && "
        "!dev.setSceneFaces(1, 0, 0, [...was]) && "
        "!dev.setSceneFaces(1, 0, 0, was.slice(1)) && "
        "!dev.setSceneFaces(1, 0, 0, was.map((num, at) => (at === 2 ? 2049 : num))) && "
        "!dev.setSceneFaces(1, 0, 0, was.map((num, at) => (at === 0 ? 0 : num))) && "
        "dev.sceneParts()[1].faces === 0 && dev.setSceneFaces(1, 0, 0, was) && "
        "dev.sceneFaces(1).join() === was.join() && dev.sceneFaceAt(1, 1) === null"));

    // Cut off at a height there is nothing over it to see, but it is still in its cells
    DTR_ASSERT(prv_true(
        main_con,
        "(() => { const ray = () => scene.ray(0.5, 9, 0.5, 0, -1, 0); const was = ray(); "
        "const parts = JSON.stringify(dev.sceneParts()); dev.sceneCut(0); const cut = ray(); "
        "const same = JSON.stringify(dev.sceneParts()) === parts && scene.get(0.5, 0.5, 0.5) === "
        "1; "
        "dev.sceneCut(1); const over = ray(); dev.sceneCut(null); "
        "return was.y === 1 && !cut && same && over.y === 1 && ray().y === 1; })()"));

    // The sky and the sun: what is left out stays
    DTR_ASSERT(prv_true(
        main_con,
        "(() => { const was = dev.sceneSky(); "
        "const put = dev.setSceneSky({ sky: 30, sunTint: 7, sunYaw: -1 }), now = dev.sceneSky(); "
        "return put && now.sky === 30 && now.sunTint === 7 && now.sunYaw === -1 && "
        "now.sun === was.sun && now.sunPitch === was.sunPitch && "
        "!dev.setSceneSky({ sky: -1 }) && !dev.setSceneSky({ sky: 'x' }) && "
        "!dev.setSceneSky({ sun: NaN }) && !dev.setSceneSky() && !dev.setSceneSky(3) && "
        "dev.sceneSky().sky === 30 && dev.setSceneSky(was) && "
        "JSON.stringify(dev.sceneSky()) === JSON.stringify(was); })()"));

    // A walk, where no tile has a flag: all of them are in the way, or none
    DTR_ASSERT(
        prv_true(main_con,
                 "(() => { const all = dev.sceneWalk(0.5, 3, 0.5, 0.5, 0.9, 0, -2.5, 0, -1); "
                 "const none = dev.sceneWalk(0.5, 3, 0.5, 0.5, 0.9, 0, -2.5, 0, 0); "
                 "return all.ground && all.y === 1 && !none.ground && none.y === 0.5 && "
                 "dev.sceneWalk(NaN, 3, 0.5, 0.5, 0.9, 0, 0, 0) !== undefined && "
                 "dev.sceneWalk(1e9, 3, 0.5, 0.5, 0.9, 0, 0, 0, -1) === null; })()"));

    // Sizes: what would be lost is counted first
    DTR_ASSERT(
        prv_true(main_con,
                 "dev.resizeScenePart(0, 1, 2, 2) === 1 && dev.sceneParts()[0].w === 2 && "
                 "dev.resizeScenePart(0, 3, 2, 2) === 0 && dev.sceneParts()[0].w === 3 && "
                 "dev.resizeScenePart(0, 1, 1, 1, true) === 0 && dev.sceneParts()[0].w === 1 && "
                 "dev.resizeScenePart(0, 65, 1, 1) === -1 && dev.resizeScenePart(9, 1, 1, 1) "
                 "=== -1 && dev.resizeScenePart() === -1"));

    // Parts: one is named, moved and turned, taken out and put back, copied and made
    DTR_ASSERT(prv_true(
        main_con,
        "(() => { const was = dev.sceneParts()[1]; const at = [[4, 0, 5, 2], [8, 1, 0, 0]]; "
        "const done = dev.setScenePart(1, 'gate', at); const now = dev.sceneParts()[1]; "
        "return done && now.name === 'gate' && JSON.stringify(now.places) === JSON.stringify(at) "
        "&& now.left === 4 && dev.setScenePart(1, was.name, was.places); })()"));
    DTR_ASSERT(prv_true(
        main_con,
        "!dev.setScenePart(1, 'ground', [[0, 0, 0, 0]]) && !dev.setScenePart(1, '', []) && "
        "!dev.setScenePart(1, 'gate', [[64, 0, 0, 0]]) && !dev.setScenePart(1, 'gate', [[1, 2]]) "
        "&& !dev.setScenePart(1, 'gate', [[0, 0, 0, 4]]) && !dev.setScenePart(1, 'gate', 7) && "
        "!dev.setScenePart(1, 'gate', [[-1, 0, 0, 0]]) && !dev.setScenePart(1, 'gate') && "
        "!dev.setScenePart(9, 'gate', []) && dev.sceneParts()[1].name !== 'gate'"));
    // ...and what it turns about, which stays when it is not given
    DTR_ASSERT(prv_true(
        main_con,
        "(() => { const was = dev.sceneParts()[1]; const own = () => "
        "JSON.stringify(dev.sceneParts()[1].pivot); const set = (pivot) => "
        "dev.setScenePart(1, was.name, was.places, pivot); "
        "return set([0.5, null]) && own() === '[0.5,null]' && set(undefined) && "
        "own() === '[0.5,null]' && !set(7) && !set([1]) && !set(['a', 1]) && !set([NaN, 1]) && "
        "!set([1, 1e9]) && own() === '[0.5,null]' && set(was.pivot) && "
        "own() === JSON.stringify(was.pivot); })()"));
    // Which of the half-size cubes a point would be in, of a cell that has none
    DTR_ASSERT(prv_true(main_con,
                        "dev.sceneCell(0.25, 0.25, 0.25, 0).corner === 0 && "
                        "dev.sceneCell(0.75, 0.25, 0.75, 0).corner === 3 && "
                        "dev.sceneCell(0.25, 0.75, 0.25, 0).corner === 4"));
    // The scene's own name
    DTR_ASSERT(prv_true(main_con,
                        "dev.nameScene('lawn') && dev.sceneSlots()[0] === 'lawn' && "
                        "!dev.nameScene('') && !dev.nameScene('n'.repeat(64)) && !dev.nameScene() "
                        "&& dev.nameScene('yard')"));
    DTR_ASSERT(prv_true(
        main_con,
        "(() => { const list = () => JSON.stringify(dev.sceneParts()); const was = list(); "
        "const text = dev.scenePartText(0); if (!dev.removeScenePart(0)) return false; "
        "const one = dev.sceneParts().length; return dev.addScenePart(text, 0) === 0 && "
        "one === 1 && list() === was && dev.addScenePart(text) === -1 && "
        "dev.addScenePart(text, 9, 'two') === 2 && dev.removeScenePart(2) && list() === was; "
        "})()"));
    DTR_ASSERT(prv_true(
        main_con,
        "dev.addScenePart('{\"size\":[2,1,2],\"at\":[[1,0,1]]}', undefined, 'new') === 2 && "
        "dev.sceneParts()[2].left === 1 && dev.removeScenePart(2) && !dev.removeScenePart(2) && "
        "!dev.removeScenePart() && dev.scenePartText(2) === null && dev.addScenePart('x') === -1 "
        "&& dev.addScenePart() === -1"));
    // Objects: where they are in the list is their id
    DTR_ASSERT(prv_true(
        main_con,
        "(() => { const many = scene.objects().length; const id = dev.addSceneObject(); "
        "return id === many && scene.setObject(id, { name: 'late', x: 1, light: 90 }) && "
        "dev.addSceneObject(0) === 0 && scene.object('late').id === id + 1 && "
        "scene.objects()[0].name === '' && dev.removeSceneObject(0) && "
        "dev.removeSceneObject(id) && !dev.removeSceneObject(id) && !dev.removeSceneObject() && "
        "scene.objects().length === many; })()"));

    // The view: what is in the middle of it is straight ahead
    DTR_ASSERT(prv_true(main_con, "dev.sceneWay(0, 0) === null"));
    DTR_ASSERT(prv_true(main_con,
                        "(() => { scene.look(0.5, 0.5, 5, 0, 0); dev.sceneView(100, 20, 40, 20); "
                        "dev.sceneLine(0, 0, 1, 1, 1, 1, 7); dev.sceneLine(NaN, 0, 1, 1, 1, 1, 7); "
                        "const way = dev.sceneWay(120, 30); return Math.abs(way[0]) < 0.1 && "
                        "Math.abs(way[1]) < 0.1 && way[2] < 0; })()"));

    {
        const dtr_graphics_t *gfx    = main_con->graphics;
        const int32_t         pixels = gfx->width * gfx->height;
        int32_t               drawn  = 0;
        int32_t               off    = 0;

        DTR_ASSERT(prv_true(main_con,
                            "dev.layer('content'), gfx.cls(0), dev.layer('ui'), gfx.cls(0), "
                            "dev.sceneLine(0.5, 0, 3, 0.5, 1, 3, 7), true"));
        for (int32_t idx = 0; idx < pixels; ++idx) {
            const bool lit = gfx->framebuffer[idx] == 7 ||
                             (gfx->overlay != NULL && gfx->overlay->framebuffer[idx] == 7);

            drawn += lit ? 1 : 0;
            off += (lit && SDL_abs((idx % gfx->width) - 120) > 1) ? 1 : 0;
        }
        DTR_ASSERT(drawn >= 8);
        DTR_ASSERT_EQ_INT(off, 0);
    }

    // What has a flag is marked in its color, in the layer in use
    DTR_ASSERT(dtr_gfx_create_sheet(main_con->graphics, 16, 16, 8, 8));
    main_con->graphics->sheet.flags[0] = 2;
    DTR_ASSERT(
        prv_true(main_con,
                 "(() => { const inks = Array.from({ length: 16 }, (_, flag) => flag + 20); "
                 "const inked = (shown, list) => { "
                 "scene.look(0.5, 3, 4, 0, -0.5); scene.draw(); gfx.cls(0); "
                 "dev.sceneMarks(shown, list); let count = 0; "
                 "for (let y = 0; y < 500; y += 5) for (let x = 0; x < 960; x++) { "
                 "const col = gfx.pget(x, y); if (col === 21) count++; else if (col) return -1; } "
                 "return count; }; "
                 "return inked(2, inks) > 40 && inked(0xffff, inks) === inked(2, inks) && "
                 "inked(1, inks) === 0 && inked(2) === 0 && inked(2, inks.slice(1)) === 0 && "
                 "inked(0x10002, inks) > 40 && dev.sceneMarks() === undefined; })()"));

    // The game gets what was edited, in the scene it is in, and keeps what it did to the parts
    (void)dtr_host_play(host);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);
    DTR_ASSERT(prv_true(
        game,
        "scene.load('yard') && (scene.show('door', false), scene.move('door', 1, 2, 3), true)"));
    DTR_ASSERT(
        prv_true(main_con, "dev.setSceneCell(0, 0, 0, 0, [2]) && dev.push('scene') === undefined"));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(prv_true(game, "scene.current() === 'yard' && scene.list().join() === 'yard,hall'"));
    DTR_ASSERT(prv_true(game, "scene.get(0.5, 0.5, 0.5) === 2"));
    DTR_ASSERT(game->cart->scenes[0]->parts[1].hidden);
    DTR_ASSERT(game->cart->scenes[0]->parts[1].move[1] == 2.0f);
    // ...also once the scene has another name
    DTR_ASSERT(prv_true(main_con, "dev.nameScene('lawn') && dev.push('scene') === undefined"));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(prv_true(game, "scene.current() === 'lawn'"));
    DTR_ASSERT(game->cart->scenes[0]->parts[1].hidden);
    DTR_ASSERT(game->cart->scenes[0]->parts[1].move[1] == 2.0f);
    DTR_ASSERT(prv_true(main_con, "dev.nameScene('yard') && dev.push('scene') === undefined"));
    DTR_ASSERT(dtr_host_iterate(host));

    // The light that the game has set
    DTR_ASSERT(prv_true(main_con, "dev.gameShades() === null"));
    DTR_ASSERT(prv_true(game, "gfx.makeShades([0xffffff, 0xff8000], 5).length === 2560"));
    DTR_ASSERT(
        prv_true(main_con,
                 "(() => { const at = dev.gameShades(); return at.levels === 5 && "
                 "at.tints === 2 && !at.dither === false && at.table.length === 2560; })()"));

    // Saved, it loads as it is; the slots after one that is taken out move down
    DTR_ASSERT(prv_true(main_con, "dev.saveScene('out.json')"));
    DTR_ASSERT(prv_true(main_con, "!dev.saveScene('out.json', 5)"));
    DTR_ASSERT(prv_eval(main_con, "dev.saveScene('../out.json')") == -999);
    DTR_ASSERT(prv_true(main_con, "!dev.saveScene()"));
    DTR_ASSERT(prv_true(main_con,
                        "JSON.parse(sys.readFile('out.json')).parts[0].size.join() === '1,1,1'"));
    DTR_ASSERT(prv_true(main_con, "dev.loadScene('out.json', 2) && dev.sceneSlot(2) === 2"));
    DTR_ASSERT(prv_true(main_con, "dev.removeScene(1) && dev.sceneSlots().join() === 'yard,yard'"));
    DTR_ASSERT(
        prv_true(main_con, "dev.sceneSlot() === 1 && !dev.removeScene(2) && !dev.removeScene()"));
    DTR_ASSERT(
        prv_true(main_con, "dev.removeScene(1) && dev.removeScene(0) && dev.sceneSlot() === -1"));
    DTR_ASSERT(
        prv_true(main_con,
                 "dev.sceneParts().length === 0 && dev.sceneCell(0, 0, 0) === null && "
                 "dev.sceneBlock(0, [1, 1, 1, 1, 1, 1]) === 0 && !dev.saveScene('out.json') && "
                 "dev.resizeScenePart(0, 1, 1, 1) === -1 && dev.addSceneObject() === -1 && "
                 "dev.addScenePart('{\"size\":[1,1,1]}') === -1 && !dev.removeScenePart(0) && "
                 "!dev.removeSceneObject(0) && dev.scenePartText(0) === null && "
                 "!dev.setScenePart(0, 'a', []) && !dev.nameScene('a')"));
    DTR_ASSERT(prv_true(main_con, "dev.push('scene') === undefined"));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(prv_true(game, "scene.list().length === 0"));

    dtr_host_destroy(host);
    prv_remove_watch_files();
    DTR_PASS();
}

// Code saved while the game is paused is loaded at once, and the game stays paused
static void test_host_paused_game_reloads_code(void)
{
    static const char json[]   = "{\"audio\":{\"channels\":0},\"code\":\"" TEST_CODE_JS "\"}";
    static const char first[]  = "globalThis.made = 1; globalThis.ups = 0;\n"
                                 "export function _update() { ++ups; }\n";
    static const char second[] = "globalThis.made = 2; globalThis.ups = 0;\n"
                                 "export function _update() { ++ups; }\n";
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *game;
    char                       *cwd;
    char                        cart_path[1024];
    uint64_t                    until;

    DTR_ASSERT(SDL_SaveFile(TEST_CODE_CART, json, sizeof(json) - 1));
    DTR_ASSERT(SDL_SaveFile(TEST_CODE_JS, first, sizeof(first) - 1));
    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_snprintf(cart_path, sizeof(cart_path), "%s%s", cwd, TEST_CODE_CART);
    SDL_free(cwd);
    host = dtr_host_create(cart_path, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    game = dtr_host_game(host);
    prv_due_frame(host);
    dtr_host_pause_game(host, true);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "made * 10 + ups"), 11);

    // Another time than the first save's, whatever the disk's clock counts in
    DTR_ASSERT(SDL_SaveFile(TEST_CODE_JS, second, sizeof(second) - 1));
    game->watch_mtime -= 1;
    until = SDL_GetTicks() + 10000;
    while (prv_eval(game, "made") != 2 && SDL_GetTicks() < until) {
        prv_due_frame(host);
        SDL_Delay(5);
    }
    DTR_ASSERT_EQ_INT(prv_eval(game, "made * 10 + ups"), 20);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "made * 10 + ups"), 20);
    dtr_host_pause_game(host, false);
    prv_due_frame(host);
    DTR_ASSERT_EQ_INT(prv_eval(game, "made * 10 + ups"), 21);

    dtr_host_destroy(host);
    (void)SDL_RemovePath(TEST_CODE_CART);
    (void)SDL_RemovePath(TEST_CODE_JS);
    DTR_PASS();
}

static void test_host_watch_project(void)
{
    static const char     project[] = "{\"display\":{\"width\":160,\"height\":90},"
                                      "\"audio\":{\"channels\":0},\"code\":\"main.js\"}";
    static const char     game[]    = "export function _update() {}\n";
    static const char     editor[]  = "{\"audio\":{\"channels\":0},\"code\":\"editor.js\"}";
    static const char     code[]    = "export function _update() {}\n";
    dtr_console_options_t options   = {.mute = true};
    dtr_host_t           *host;
    dtr_console_t        *main_con;
    char                 *cwd;
    char                  path[1024];
    char                  editor_dir[1024];
    SDL_PathInfo          info;

    prv_remove_watch_files();
    DTR_ASSERT(SDL_CreateDirectory(WATCH_PROJECT));
    DTR_ASSERT(SDL_CreateDirectory(WATCH_EDITOR));
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/cart.json", project, sizeof(project) - 1));
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/main.js", game, sizeof(game) - 1));
    DTR_ASSERT(SDL_SaveFile(WATCH_EDITOR "/cart.json", editor, sizeof(editor) - 1));
    DTR_ASSERT(SDL_SaveFile(WATCH_EDITOR "/editor.js", code, sizeof(code) - 1));

    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_snprintf(path, sizeof(path), "%s%s/cart.json", cwd, WATCH_PROJECT);
    SDL_snprintf(editor_dir, sizeof(editor_dir), "%s%s", cwd, WATCH_EDITOR);
    SDL_free(cwd);
    options.editor_dir = editor_dir;
    host               = dtr_host_create(path, &options);
    DTR_ASSERT_NOT_NULL(host);
    main_con = dtr_host_main(host);
    DTR_ASSERT(main_con->is_editor);

    // The project gets a .dithr folder for the editor's personal state
    DTR_ASSERT(host->watching);
    DTR_ASSERT(SDL_GetPathInfo(WATCH_PROJECT "/.dithr", &info));
    DTR_ASSERT_EQ_INT(info.type, SDL_PATHTYPE_DIRECTORY);

    // A file changed by something else is kept for the editor until it asks
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/sprites.hex", "00", 2));
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 1);
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/sprites.hex", "0000", 4));
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 1);
    DTR_ASSERT(prv_true(main_con, "dev.fileChanges().join() === 'sprites.hex'"));
    DTR_ASSERT(prv_true(main_con, "dev.fileChanges().length === 0"));
    // fileChanges(true) looks at once
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/sprites.hex", "00", 2));
    DTR_ASSERT(prv_true(main_con, "dev.fileChanges(true).join() === 'sprites.hex'"));

    // The editor's own writes and deletes are not changes to tell it about
    DTR_ASSERT(prv_true(main_con, "sys.writeFile('map.json', '{}')"));
    DTR_ASSERT(prv_true(main_con, "sys.writeFile('sprites.hex', '000000')"));
    DTR_ASSERT(prv_true(main_con, "sys.writeFile('.dithr/editor.json', '{}')"));
    DTR_ASSERT(prv_true(main_con, "sys.deleteFile('map.json')"));
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);

    // The game's writes are; nor does the game reload assets from disk itself:
    // the editor reloads them and pushes them into it
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    DTR_ASSERT(!dtr_host_game(host)->watch_assets);
    DTR_ASSERT(prv_true(dtr_host_game(host), "sys.writeFile('map.json', '[]')"));
    DTR_ASSERT(prv_true(main_con, "dev.fileChanges(true).join() === 'map.json'"));

    // The host looks on its own every DTR_HOST_WATCH_MS
    DTR_ASSERT(SDL_SaveFile(WATCH_PROJECT "/sprites.hex", "00000000", 8));
    SDL_Delay(DTR_HOST_WATCH_MS + 50);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(dtr_host_watch_files(host), 0);
    DTR_ASSERT(prv_true(main_con, "dev.fileChanges().join() === 'sprites.hex'"));

    // dev.loadMap replaces the first map, and keeps it when the file is bad
    DTR_ASSERT(prv_true(main_con,
                        "sys.writeFile('map.json', JSON.stringify({width: 3, height: 2, "
                        "layers: [{name: 'a', type: 'tilelayer', data: [0, 0, 0, 0, 0, 0]}]}))"));
    DTR_ASSERT(prv_true(main_con, "dev.loadMap('map.json') && map.width() === 3"));
    DTR_ASSERT(prv_true(main_con, "map.create(5, 5), map.list().length === 2"));
    DTR_ASSERT(prv_true(main_con, "sys.writeFile('map.json', '{bad')"));
    DTR_ASSERT(prv_true(main_con, "!dev.loadMap('map.json') && !dev.loadMap('../x.json')"));
    DTR_ASSERT(prv_true(main_con,
                        "sys.writeFile('map.json', JSON.stringify({width: 4, height: 1, "
                        "layers: [{name: 'b', type: 'tilelayer', data: [0, 0, 0, 0]}]}))"));
    DTR_ASSERT(prv_true(main_con, "dev.loadMap('map.json') && map.list().length === 2"));
    DTR_ASSERT(prv_true(main_con, "map.load(map.list()[0]) && map.width() === 4"));

    // A slot of the cart's maps is replaced in place
    DTR_ASSERT(prv_true(main_con,
                        "sys.writeFile('map2.json', JSON.stringify({name: 'two', width: 6, "
                        "height: 1, layers: [{name: 'c', type: 'tilelayer', "
                        "data: [0, 0, 0, 0, 0, 0]}]}))"));
    DTR_ASSERT(prv_true(main_con, "dev.loadMap('map2.json', 1)"));
    DTR_ASSERT(prv_true(main_con, "map.list().length === 2 && map.list()[1] === 'two'"));
    DTR_ASSERT(prv_true(main_con, "map.load('two') && map.width() === 6"));
    DTR_ASSERT(prv_true(main_con,
                        "!dev.loadMap('map2.json', sys.limit('maxMaps')) && "
                        "!dev.loadMap('map2.json', -1)"));
    // One after those it has is added, the slots between having no map
    DTR_ASSERT(prv_true(main_con, "dev.loadMap('map2.json', 3) && map.list().length === 4"));
    DTR_ASSERT(prv_true(main_con, "map.list()[2] === undefined && map.list()[3] === 'two'"));
    DTR_ASSERT(prv_true(main_con, "dev.removeMap(3) && dev.removeMap(2)"));
    DTR_ASSERT(prv_true(main_con, "map.list().length === 2 && map.current() === 'two'"));

    // dev.removeMap takes one out: the later ones move down, and the one in use stays in use
    DTR_ASSERT(prv_true(main_con, "map.create(7, 1, 'three') && map.list().length === 3"));
    DTR_ASSERT(prv_true(main_con, "!dev.removeMap(3) && !dev.removeMap(-1) && !dev.removeMap()"));
    DTR_ASSERT(prv_true(main_con, "map.load('three') && dev.removeMap(1)"));
    DTR_ASSERT(prv_true(main_con, "map.list().length === 2 && map.list()[1] === 'three'"));
    DTR_ASSERT(prv_true(main_con, "map.current() === 'three' && map.width() === 7"));
    DTR_ASSERT(prv_true(main_con, "!map.load('two')"));
    // The one in use removed: the one before it is, when it was the last
    DTR_ASSERT(prv_true(main_con, "dev.removeMap(1) && map.width() === 4"));
    // ... and the one after it when there is one
    DTR_ASSERT(prv_true(main_con, "map.create(8, 1, 'four') && map.load(map.list()[0])"));
    DTR_ASSERT(prv_true(main_con, "dev.removeMap(0) && map.current() === 'four'"));
    // The only map stays
    DTR_ASSERT(prv_true(main_con, "!dev.removeMap(0) && map.width() === 8"));

    // dev.loadFonts replaces the fonts, and says which files it could not load
    DTR_ASSERT(prv_true(main_con,
                        "sys.writeFile('talk.json', JSON.stringify({name: 'talk', height: 9, "
                        "letters: {}})) && sys.writeFile('bad.json', '{}')"));
    DTR_ASSERT(prv_true(main_con, "dev.loadFonts(['talk.json']).length === 0"));
    DTR_ASSERT(prv_true(main_con, "gfx.font('talk'), gfx.textHeight('A') === 9"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.loadFonts(['bad.json', 'talk.json', 'gone.json', '../x.json', "
                        "'./talk.json']).join() === 'bad.json,gone.json,../x.json,./talk.json'"));
    DTR_ASSERT(prv_true(main_con, "gfx.textHeight('A') === 9"));
    // ... as it does of those past the most there can be
    DTR_ASSERT(prv_true(main_con,
                        "dev.loadFonts([...new Array(sys.limit('maxFonts')).fill('bad.json'), "
                        "'talk.json']).length === sys.limit('maxFonts') + 1"));
    DTR_ASSERT(prv_true(main_con, "gfx.textHeight('A') === 6"));
    // The game has them when they are pushed into it
    DTR_ASSERT(prv_true(main_con, "dev.loadFonts(['talk.json']).length === 0"));
    DTR_ASSERT_EQ_INT(dtr_host_game(host)->graphics->font_count, 0);
    DTR_ASSERT(prv_true(main_con, "dev.push('font') === undefined"));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(prv_true(dtr_host_game(host), "gfx.font('talk'), gfx.textHeight('A') === 9"));

    // dev.setFont gives the font of a listed file another text, and the file is not read
    DTR_ASSERT(prv_true(main_con,
                        "sys.writeFile('bad.json', JSON.stringify({name: 'other', height: 5, "
                        "letters: {}})) && dev.loadFonts(['talk.json', 'bad.json']).length === 0"));
    DTR_ASSERT(prv_true(main_con,
                        "globalThis.fontOf = (name, height) => "
                        "JSON.stringify({name, height, letters: {}}), "
                        "dev.setFont('talk.json', fontOf('talk', 12))"));
    DTR_ASSERT(prv_true(main_con, "gfx.font('talk'), gfx.textHeight('A') === 12"));
    DTR_ASSERT(prv_true(main_con, "JSON.parse(sys.readFile('talk.json')).height === 9"));
    // ... another name too, and the other font is still there
    DTR_ASSERT(prv_true(main_con, "dev.setFont('talk.json', fontOf('speak', 13))"));
    DTR_ASSERT(prv_true(main_con, "gfx.font('speak'), gfx.textHeight('A') === 13"));
    DTR_ASSERT(prv_true(main_con, "gfx.font('other'), gfx.textHeight('A') === 5"));
    // dev.builtInFont gives one of dithr's own in the form of a file, which setFont takes
    DTR_ASSERT(prv_true(main_con,
                        "dev.setFont('talk.json', JSON.stringify({...dev.builtInFont('md', "
                        "'mavee'), name: 'speak'}))"));
    DTR_ASSERT(prv_true(main_con,
                        "globalThis.widthIn = (...font) => (gfx.font(...font), "
                        "gfx.textWidth('Quick figs') * 100 + gfx.textHeight('A')), "
                        "widthIn('speak') === widthIn('md', 'mavee') && "
                        "widthIn('speak', 'bold') === widthIn('md', 'mavee', 'bold')"));
    DTR_ASSERT(prv_true(main_con,
                        "((font) => font.width === 4 && font.gap === 1 && font.height === 6 && "
                        "!('bold' in font) && !('italic' in font) && "
                        "Object.keys(font.letters).length === 95 && !('\\x7f' in font.letters))"
                        "(dev.builtInFont('xs', 'mavee mono'))"));
    DTR_ASSERT(prv_true(main_con,
                        "[['xs', 'mavee'], ['big', 'mavee'], ['sm', 'talk'], ['sm'], []]"
                        ".every((args) => dev.builtInFont(...args) === null)"));
    DTR_ASSERT(prv_true(main_con, "dev.setFont('talk.json', fontOf('speak', 13))"));
    // dev.standIn gives the shape that the editor's text shows for a letter past ASCII
    DTR_ASSERT(prv_true(main_con,
                        "((shape) => shape.width === 6 && shape.rows.length === 9 && "
                        "shape.rows.some((row) => row >>> 31 === 1))(dev.standIn('\\u0416'))"));
    DTR_ASSERT(prv_true(main_con,
                        "[['A'], ['\\u4e00'], ['\\ud83d\\ude00'], [''], []]"
                        ".every((args) => dev.standIn(...args) === null)"));
    // dev.standIns takes them from its text, on both layers, and gives them back
    (void)dtr_gfx_overlay(main_con->graphics);
    DTR_ASSERT(prv_true(main_con, "dev.standIns(false) === undefined"));
    DTR_ASSERT(!main_con->graphics->stand_in && !main_con->graphics->overlay->stand_in);
    DTR_ASSERT(prv_true(main_con, "dev.standIns(true) === undefined"));
    DTR_ASSERT(main_con->graphics->stand_in && main_con->graphics->overlay->stand_in);
    // An error in it, the name of another, a file that is not listed: nothing changes
    DTR_ASSERT(prv_true(main_con,
                        "!dev.setFont('talk.json', '{}') && !dev.setFont('talk.json') && "
                        "!dev.setFont('talk.json', fontOf('other', 8)) && "
                        "!dev.setFont('gone.json', fontOf('new', 8)) && !dev.setFont()"));
    DTR_ASSERT_EQ_INT(main_con->graphics->font_count, 2);
    DTR_ASSERT(prv_true(main_con, "gfx.font('speak'), gfx.textHeight('A') === 13"));
    DTR_ASSERT(prv_true(main_con, "dev.loadFonts().length === 0"));
    DTR_ASSERT_EQ_INT(main_con->graphics->font_count, 0);
    DTR_ASSERT_EQ_INT(dtr_host_game(host)->graphics->font_count, 1);
    DTR_ASSERT(prv_true(main_con, "sys.deleteFile('talk.json') && sys.deleteFile('bad.json')"));

    // dev.saveMap writes the JSON of map.data() without the cart's tile size, for any slot and
    // by any name
    DTR_ASSERT(prv_true(main_con,
                        "(globalThis.savedMap = () => "
                        "JSON.stringify(JSON.parse(sys.readFile('map2.json')))) !== null"));
    DTR_ASSERT(prv_true(main_con,
                        "(globalThis.fileData = () => { const { tileW, tileH, ...rest } = "
                        "map.data(); return tileW > 0 && tileH > 0 ? rest : null; }) !== null"));
    DTR_ASSERT(
        prv_true(main_con,
                 "map.addObjectLayer('things') === 1 && map.set(2, 0, -7, 0) === undefined && "
                 "map.addObject(1, {name: '\"data\":1', x: 0.5, props: {data: [1, 2]}}) === 0"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.saveMap('map2.json') && "
                        "savedMap() === JSON.stringify(fileData())"));
    // Laid out to be read, with a line for each row of tiles
    DTR_ASSERT(
        prv_true(main_con,
                 "(() => { const rows = sys.readFile('map2.json').split('\\n'); "
                 "const at = rows.findIndex((row) => row.trim() === '\"data\": ['); "
                 "const { width, height } = map.data(); "
                 "return at > 0 && rows.pop() === '' && rows[at + 1].startsWith(' '.repeat(16)) "
                 "&& rows.slice(at + 1, at + 1 + height).every((row) => "
                 "row.split(',').filter((cell) => cell !== '').length === width) && "
                 "rows[at + 1 + height].startsWith(' '.repeat(12) + ']'); })()"));
    DTR_ASSERT(prv_true(main_con, "dev.mapName('map2.json') === 'four'"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.saveMap('map2.json', 0, 'other') && savedMap() === "
                        "JSON.stringify({...fileData(), name: 'other'})"));
    DTR_ASSERT(prv_true(main_con, "dev.mapName('map2.json') === 'other'"));
    DTR_ASSERT(prv_true(main_con, "!dev.saveMap('map2.json', 1) && !dev.saveMap('map2.json', -1)"));
    DTR_ASSERT(prv_true(main_con,
                        "(() => { try { dev.saveMap('../x.json'); return false; } "
                        "catch { return true; } })()"));
    DTR_ASSERT(prv_true(main_con, "dev.mapName('none.json') === undefined"));
    DTR_ASSERT(prv_true(main_con, "dev.mapName('../x.json') === undefined"));
    DTR_ASSERT(prv_true(main_con,
                        "sys.writeFile('map2.json', '{\"width\": 1}') && "
                        "dev.mapName('map2.json') === ''"));
    DTR_ASSERT(prv_true(main_con,
                        "sys.writeFile('map2.json', '{bad') && dev.mapName('map2.json') === null"));

    // dev.setRoomSize: the size of the rooms, saved with the map and read back with it
    DTR_ASSERT(prv_true(main_con, "dev.roomSize().w === 0 && dev.roomSize().h === 0"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.setRoomSize(4, 3) && dev.roomSize().w === 4 && "
                        "dev.roomSize().h === 3"));
    DTR_ASSERT(prv_true(main_con,
                        "!dev.setRoomSize() && !dev.setRoomSize(4) && !dev.setRoomSize(4, 0) && "
                        "!dev.setRoomSize(-1, 3) && dev.roomSize().w === 4"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.saveMap('map2.json') && "
                        "savedMap() === JSON.stringify(fileData()) && "
                        "JSON.parse(sys.readFile('map2.json')).roomH === 3"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.loadMap('map2.json', 1) && map.load(map.list()[1]) && "
                        "dev.roomSize().w === 4 && dev.removeMap(1)"));
    DTR_ASSERT(prv_true(main_con, "dev.setRoomSize(0, 0) && !('roomW' in map.data())"));
    // ... and of the map in a slot, with the one in use left as it is
    DTR_ASSERT(prv_true(main_con,
                        "dev.loadMap('map2.json', 1) && dev.roomSize(1).w === 4 && "
                        "dev.roomSize(1).h === 3 && dev.roomSize().w === 0 && "
                        "dev.roomSize(0).w === 0 && dev.roomSize(7).w === 0 && "
                        "dev.roomSize(-1).h === 0 && dev.removeMap(1)"));

    // dev.layerTiles and dev.setLayerTiles: a layer's tiles, in rows of any length
    DTR_ASSERT(prv_true(main_con,
                        "dev.layerTiles(0).w === 8 && dev.layerTiles(0).tiles.join() === "
                        "'0,0,-7,0,0,0,0,0'"));
    DTR_ASSERT(prv_true(main_con, "dev.layerTiles(1) === null && dev.layerTiles(2) === null"));
    DTR_ASSERT(prv_true(main_con,
                        "map.resize(3, 2) && dev.setLayerTiles(0, new Int32Array([1, 2, 3, 4]), 2) "
                        "&& dev.layerTiles(0).tiles.join() === '1,2,0,3,4,0'"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.setLayerTiles(0, new Int32Array([9, 1, 2, 3, 4, 5]).subarray(1), 4) "
                        "&& dev.layerTiles(0).tiles.join() === '1,2,3,5,0,0'"));

    // dev.tilesOver: the first cell of a layer whose tile is past a number, and how many are
    DTR_ASSERT(prv_true(main_con, "dev.tilesOver(0, 5) === null && dev.tilesOver(0, 99) === null"));
    DTR_ASSERT(prv_true(main_con,
                        "JSON.stringify(dev.tilesOver(0, 2)) === "
                        "'{\"tile\":3,\"x\":2,\"y\":0,\"cells\":2}'"));
    DTR_ASSERT(prv_true(main_con,
                        "JSON.stringify(dev.tilesOver(0, 4)) === "
                        "'{\"tile\":5,\"x\":0,\"y\":1,\"cells\":1}'"));
    // ... a number below none is past every number
    DTR_ASSERT(prv_true(main_con,
                        "(map.set(1, 1, -7, 0), true) && JSON.stringify(dev.tilesOver(0, 99)) === "
                        "'{\"tile\":-7,\"x\":1,\"y\":1,\"cells\":1}' && "
                        "(map.set(1, 1, 0, 0), true)"));
    // ... of the map in a slot, with the one in use left as it is
    DTR_ASSERT(prv_true(main_con,
                        "dev.loadMap('map2.json', 1) && JSON.stringify(dev.tilesOver(0, 0, 1)) === "
                        "'{\"tile\":-7,\"x\":2,\"y\":0,\"cells\":1}' && "
                        "dev.tilesOver(0, 0, 0).cells === 4 && dev.tilesOver(0, 0).cells === 4 && "
                        "dev.removeMap(1)"));
    // ... and nothing for a layer of objects, or a layer or a map that is not there
    DTR_ASSERT(prv_true(main_con,
                        "dev.tilesOver(1, 0) === null && dev.tilesOver(2, 0) === null && "
                        "dev.tilesOver(-1, 0) === null && dev.tilesOver() === null && "
                        "dev.tilesOver(0, 0, 7) === null && dev.tilesOver(0, 0, -1) === null"));
    /* dev.tilesWith: the cells of a layer that hold one of some tiles, row by row as x, y and
     * tile, and how many there are */
    DTR_ASSERT(prv_true(main_con, "dev.layerTiles(0).tiles.join() === '1,2,3,5,0,0'"));
    DTR_ASSERT(prv_true(main_con,
                        "JSON.stringify(dev.tilesWith(0, [5, 2])) === "
                        "'{\"cells\":2,\"found\":[1,0,2,0,1,5]}'"));
    DTR_ASSERT(prv_true(main_con,
                        "JSON.stringify(dev.tilesWith(0, [4, 9])) === "
                        "'{\"cells\":0,\"found\":[]}' && "
                        "JSON.stringify(dev.tilesWith(0, [])) === '{\"cells\":0,\"found\":[]}'"));
    // ... an empty cell is no tile, nor is a number no layer can hold
    DTR_ASSERT(prv_true(main_con,
                        "dev.tilesWith(0, [0, -1, 2 ** 31, 'x', 1.9, 1]).found.join() === "
                        "'0,0,1'"));
    // ... the first `most` of them, with the count of all
    DTR_ASSERT(prv_true(main_con,
                        "JSON.stringify(dev.tilesWith(0, [1, 2, 3, 5], undefined, 2)) === "
                        "'{\"cells\":4,\"found\":[0,0,1,1,0,2]}' && "
                        "JSON.stringify(dev.tilesWith(0, [1, 2, 3, 5], 0, 0)) === "
                        "'{\"cells\":4,\"found\":[]}' && "
                        "dev.tilesWith(0, [1, 2, 3, 5], 0, -3).found.length === 0 && "
                        "dev.tilesWith(0, [1, 2, 3, 5], 0, 1e9).found.length === 12"));
    // ... of the map in a slot, with the one in use left as it is
    DTR_ASSERT(prv_true(main_con,
                        "dev.loadMap('map2.json', 1) && dev.tilesWith(0, [1], 1).cells === 0 && "
                        "dev.tilesWith(0, [1], 0).cells === 1 && dev.removeMap(1)"));
    // ... and nothing for a layer of objects, a layer or a map that is not there, or no list
    DTR_ASSERT(
        prv_true(main_con,
                 "dev.tilesWith(1, [1]) === null && dev.tilesWith(2, [1]) === null && "
                 "dev.tilesWith(-1, [1]) === null && dev.tilesWith() === null && "
                 "dev.tilesWith(0) === null && dev.tilesWith(0, 1) === null && "
                 "dev.tilesWith(0, [1], 7) === null && dev.tilesWith(0, [1], -1) === null && "
                 "dev.tilesWith(0, new Array(4097).fill(1)) === null && "
                 "dev.tilesWith(0, new Array(4096).fill(1)).cells === 1"));
    // ... a number past what a layer holds does not wrap round to one it holds
    DTR_ASSERT(prv_true(main_con,
                        "dev.tilesWith(0, [2 ** 32 + 5, 2 ** 20 + 1, 5.5, NaN]).cells === 0 && "
                        "dev.tilesWith(0, ['5']).found.join() === '0,1,5' && "
                        "dev.tilesWith(0, [2 ** 20]).cells === 0"));
    // ... a count that is not a number is the default, and more than 4096 is 4096
    DTR_ASSERT(prv_true(main_con,
                        "dev.tilesWith(0, [1], 0, NaN).found.length === 3 && "
                        "dev.tilesWith(0, [1], 0, null).found.length === 0"));
    DTR_ASSERT(prv_true(main_con,
                        "(map.resize(80, 80), true) && "
                        "(() => { for (let y = 0; y < 80; ++y) for (let x = 0; x < 80; ++x) "
                        "map.set(x, y, 2, 0); return true; })() && "
                        "dev.tilesWith(0, [2]).cells === 6400"));
    DTR_ASSERT(prv_true(main_con,
                        "dev.tilesWith(0, [2]).found.length === 3 * 4096 && "
                        "dev.tilesWith(0, [2], 0, 5000).found.length === 3 * 4096"));
    DTR_ASSERT(prv_true(main_con,
                        "(map.resize(3, 2), true) && "
                        "dev.setLayerTiles(0, new Int32Array([1, 2, 3, 5, 0, 0]), 3) && "
                        "dev.layerTiles(0).tiles.join() === '1,2,3,5,0,0'"));
    // ... and a list read by the game's own code, which unloads the map meanwhile, finds nothing
    DTR_ASSERT(
        prv_true(main_con,
                 "dev.loadMap('map2.json', 1) && dev.tilesWith(0, [{ valueOf() { "
                 "dev.removeMap(1); return 1; } }], 1) === null && map.list().length === 1"));
    // ... and a list whose item cannot be a number throws, with nothing kept
    DTR_ASSERT(prv_true(main_con,
                        "(() => { try { dev.tilesWith(0, [1, Symbol()]); } catch (err) "
                        "{ return err instanceof TypeError; } return false; })()"));
    DTR_ASSERT(prv_true(main_con,
                        "!dev.setLayerTiles(0, [1, 2], 1) && !dev.setLayerTiles(0) && "
                        "!dev.setLayerTiles(0, new Int32Array(2), 0) && "
                        "!dev.setLayerTiles(1, new Int32Array(2), 1)"));
    DTR_ASSERT(prv_true(main_con, "map.removeLayer(1) && map.resize(8, 1)"));
    DTR_ASSERT(prv_true(main_con, "dev.setLayerTiles(0, new Int32Array(8), 8)"));
    // Results are made without calling a setter, which could change the map they are read from
    DTR_ASSERT(prv_true(main_con,
                        "(() => { let ran = 0; const set = () => { ++ran; }, list = [5]; "
                        "const on = [[Object.prototype, ['w', 'h', 'tile', 'x', 'y', 'cells']], "
                        "[Array.prototype, ['0', '1', '2']]]; "
                        "dev.setLayerTiles(0, new Int32Array([0, 5]), 2); dev.setRoomSize(2, 1); "
                        "for (const [proto, keys] of on) for (const key of keys) "
                        "Object.defineProperty(proto, key, { set, configurable: true }); "
                        "const size = dev.roomSize(), over = dev.tilesOver(0, 4); "
                        "const cells = dev.tilesWith(0, list).found; "
                        "for (const [proto, keys] of on) for (const key of keys) "
                        "delete proto[key]; "
                        "dev.setRoomSize(0, 0); "
                        "return ran === 0 && size.w === 2 && size.h === 1 && over.tile === 5 && "
                        "over.x === 1 && cells.join() === '1,0,5'; })()"));
    // The map in use is the one that is so once the numbers are read
    DTR_ASSERT(prv_true(main_con,
                        "(() => { const first = map.current(), slot = map.list().length; "
                        "const load = (num, name) => "
                        "({ valueOf: () => (map.load(name), num) }); "
                        "const made = map.create(2, 1, 'second') && map.load(first) && "
                        "dev.setRoomSize(load(2, 'second'), 1) && map.current() === 'second' && "
                        "dev.roomSize(slot).w === 2 && dev.roomSize(0).w === 0 && "
                        "map.load(first) && "
                        "dev.setLayerTiles(0, new Int32Array([6, 7]), load(2, 'second')) && "
                        "map.get(1, 0, 0, slot) === 7 && map.get(1, 0, 0, 0) !== 7; "
                        "return dev.removeMap(slot) && map.load(first) && made; })()"));

    // dev.moveLayer: the layers between move over, each with its tiles
    DTR_ASSERT(prv_true(main_con,
                        "map.addLayer('b') === 1 && map.addLayer('c') === 2 &&"
                        " (map.set(3, 0, 9, 0), true)"));
    DTR_ASSERT(prv_true(main_con, "dev.moveLayer(0, 2) && map.layers()[0] === 'b'"));
    DTR_ASSERT(prv_true(main_con, "map.layers()[1] === 'c' && map.get(3, 0, 2) === 9"));
    DTR_ASSERT(prv_true(main_con, "dev.moveLayer(2, 0) && map.get(3, 0, 0) === 9"));
    DTR_ASSERT(prv_true(main_con, "map.layers().slice(1).join() === 'b,c'"));
    DTR_ASSERT(prv_true(main_con, "!dev.moveLayer(0, 3) && !dev.moveLayer(-1, 0)"));
    DTR_ASSERT(prv_true(main_con, "!dev.moveLayer()"));

    dtr_host_destroy(host);
    prv_remove_watch_files();
    DTR_PASS();
}

// The times of the game's last frames, its markers, and the memory its code has
static void test_host_game_frames(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *main_con;
    dtr_console_t              *game;
    char                        code[160];
    JSValue                     global;

    prv_write_game_cart();
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    // The main program reads them as the editor does
    main_con            = dtr_host_main(host);
    main_con->is_editor = true;
    global              = JS_GetGlobalObject(main_con->runtime->ctx);
    dtr_dev_api_register(main_con->runtime->ctx, global);
    JS_FreeValue(main_con->runtime->ctx, global);
    DTR_ASSERT(prv_true(main_con, "dev.gameFrames(0).length === 0 && dev.gameMemory() === null"));
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    game = dtr_host_game(host);
    DTR_ASSERT_NOT_NULL(game);

    // Before its first frame there are none
    DTR_ASSERT_EQ_INT((int)game->frame_count, 0);
    DTR_ASSERT(
        prv_true(main_con, "dev.gameFrames(0).length === 0 && dev.gameFrames().length === 0"));
    DTR_ASSERT(dtr_console_frame(game, 0) == NULL);
    DTR_ASSERT(dtr_console_frame(game, 1) == NULL);
    DTR_ASSERT(dtr_console_frame(NULL, 1) == NULL);
    SDL_snprintf(code, sizeof(code), "dev.gameStats().target === %d", (int)game->target_fps);
    DTR_ASSERT(game->target_fps > 0);
    DTR_ASSERT(prv_true(main_con, code));

    // A marker that was ended is in its frame; one that is still open is not
    DTR_ASSERT_EQ_INT(prv_eval(game,
                               "globalThis.ups = 0;"
                               "globalThis._update = () => { ++ups;"
                               " sys.perfBegin('work'); sys.perfEnd('work');"
                               " if (ups === 2) { sys.perfBegin('second'); sys.perfEnd('second'); }"
                               " if (ups === 3) { sys.perfBegin('__proto__');"
                               " sys.perfEnd('__proto__'); }"
                               " sys.perfBegin('open'); }; 0"),
                      0);
    for (int32_t frame = 0; frame < 3; ++frame) {
        prv_due_frame(host);
    }
    DTR_ASSERT_EQ_INT((int)game->frame_count, 3);
    DTR_ASSERT(
        prv_true(main_con,
                 "(f => f.length === 3 && f.map((one) => one.frame).join() === '1,2,3' && "
                 "f.every((one) => one.dt >= 0 && one.fixed >= 0 && one.update >= 0 && "
                 "one.draw >= 0 && one.markers.work >= 0 && !('open' in one.markers)) && "
                 "f.map((one) => Object.keys(one.markers).join('+')).join() === "
                 "'work,work+second,work+__proto__' && Object.getPrototypeOf(f[2].markers) === "
                 "Object.prototype && f[2].markers['__proto__'] >= 0)(dev.gameFrames(0))"));
    DTR_ASSERT_NOT_NULL(dtr_console_frame(game, 2));
    DTR_ASSERT_EQ_INT(dtr_console_frame(game, 2)->marker_count, 2);
    DTR_ASSERT_EQ_STR(dtr_console_frame(game, 2)->markers[1].label, "second");
    DTR_ASSERT(dtr_console_frame(game, 3)->update_ms == game->update_ms);
    DTR_ASSERT(dtr_console_frame(game, 3)->draw_ms == game->draw_ms);
    DTR_ASSERT(dtr_console_frame(game, 3)->fixed_update_ms == game->fixed_update_ms);
    DTR_ASSERT(dtr_console_frame(game, 3)->delta == game->delta);
    DTR_ASSERT(dtr_console_frame(game, 3)->fps == game->fps_run);
    DTR_ASSERT(dtr_console_frame(game, 4) == NULL);

    // Only those after a frame; a number that is none gives all that are kept
    DTR_ASSERT(prv_true(main_con,
                        "dev.gameFrames(2).length === 1 && dev.gameFrames(2)[0].frame === 3 && "
                        "dev.gameFrames(3).length === 0 && dev.gameFrames(99).length === 0 && "
                        "dev.gameFrames(1.5).map((one) => one.frame).join() === '2,3' && "
                        "dev.gameFrames(-5).length === 3 && dev.gameFrames(NaN).length === 3 && "
                        "dev.gameFrames().length === 3 && dev.gameFrames(Infinity).length === 0"));
    DTR_ASSERT_EQ_INT(prv_eval(main_con, "dev.gameFrames({ valueOf() { throw 1; } })"), -999);

    // A frame in which the game stands still is not one
    dtr_host_pause_game(host, true);
    prv_due_frame(host);
    DTR_ASSERT(prv_true(main_con, "dev.gameFrames(0).length === 3"));
    dtr_host_pause_game(host, false);

    // The last 64 are kept, and no more
    while (game->frame_count < DTR_CONSOLE_FRAME_LOG + 6) {
        prv_due_frame(host);
    }
    DTR_ASSERT(prv_true(main_con,
                        "(f => f.length === 64 && f[0].frame === 7 && f[63].frame === 70 && "
                        "f.every((one, at) => one.frame === 7 + at))(dev.gameFrames(0))"));
    DTR_ASSERT(prv_true(main_con, "dev.gameFrames(68).map((one) => one.frame).join() === '69,70'"));
    DTR_ASSERT(dtr_console_frame(game, 6) == NULL);
    DTR_ASSERT_NOT_NULL(dtr_console_frame(game, 7));
    DTR_ASSERT_EQ_INT((int)dtr_console_frame(game, 70)->frame, 70);

    // Each frame has the count of frames a second as it stood then
    game->fps_run        = 42.5f;
    game->fps_run_time   = 0.0f;
    game->fps_run_frames = 0;
    prv_due_frame(host);
    DTR_ASSERT(prv_true(main_con,
                        "dev.gameFrames(70).length === 1 && dev.gameFrames(70)[0].fps === 42.5"));

    // The memory of the game's code, not the editor's: holding more takes more
    DTR_ASSERT(prv_true(main_con,
                        "(m => m.limit === 64 * 1024 * 1024 && m.used > 0 && m.used < m.limit)"
                        "(dev.gameMemory())"));
    DTR_ASSERT_EQ_INT(prv_eval(main_con, "globalThis.before = dev.gameMemory().used, 0"), 0);
    DTR_ASSERT_EQ_INT(prv_eval(game, "globalThis.held = new Uint8Array(1 << 20), 0"), 0);
    DTR_ASSERT(prv_true(main_con, "dev.gameMemory().used - before >= 1 << 20"));

    // How near the game came to each limit, by the names sys.usage takes
    DTR_ASSERT_EQ_INT(prv_eval(game, "tween.start(0, 1, 100), tween.start(0, 1, 100), 0"), 0);
    prv_due_frame(host);
    DTR_ASSERT(prv_true(main_con,
                        "(u => Object.keys(u).join() === 'maxDrawCmds,maxTweens,maxParticles,"
                        "maxSaveKeys,maxSaveValue,jsHeapMB' && "
                        "u.maxTweens.now === 2 && u.maxTweens.most === 2 && "
                        "u.maxTweens.limit === 256 && u.jsHeapMB.now >= 1 && "
                        "u.jsHeapMB.limit === 64)(dev.gameUsage())"));

    // With no game there is nothing to read
    dtr_host_stop_game(host);
    DTR_ASSERT_NULL(dtr_host_game(host));
    DTR_ASSERT(prv_true(main_con, "dev.gameFrames(0).length === 0 && dev.gameMemory() === null"));
    DTR_ASSERT(prv_true(main_con, "dev.gameUsage() === null"));

    dtr_host_destroy(host);
    DTR_PASS();
}
#endif // DEV_BUILD

// ------------------------------------------------------------------
// Gamepads handed to a new program are not added twice
// ------------------------------------------------------------------

static void test_host_gamepad_added_once(void)
{
    dtr_gamepad_state_t *pads;

    pads = dtr_gamepad_create();
    DTR_ASSERT_NOT_NULL(pads);
    pads->pads[0].connected = true;
    pads->pads[0].joy_id    = 42;
    pads->count             = 1;
    dtr_gamepad_on_added(pads, 42);
    DTR_ASSERT_EQ_INT(pads->count, 1);
    DTR_ASSERT(!pads->pads[1].connected);
    pads->pads[0].connected = false;
    dtr_gamepad_destroy(pads);
    DTR_PASS();
}

static void test_host_vsync(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *main_con;
    dtr_console_t              *game;
    dtr_host_program_t         *prog;
    uint64_t                    now;
    int32_t                     index;

    prv_write_game_cart();
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    main_con = dtr_host_main(host);

    // On by default: the main window waits, and no timer paces the host
    DTR_ASSERT(main_con->vsync);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->vsync_on);
    DTR_ASSERT(host->vsync_renderer == host->renderer);
    DTR_ASSERT(dtr_host_vsync(host, main_con));
    DTR_ASSERT_EQ_INT(host->rate, 0);

    // Turned off, the timer paces it at the target rate
    dtr_host_set_vsync(host, main_con, false);
    DTR_ASSERT(!main_con->vsync);
    DTR_ASSERT(!dtr_host_vsync(host, main_con));
    DTR_ASSERT_EQ_INT(host->rate, main_con->target_fps);
    DTR_ASSERT_NEAR(main_con->frame_hz, 0.0f, 0.0001f);
    dtr_host_set_vsync(host, main_con, true);
    DTR_ASSERT(dtr_host_vsync(host, main_con));
    DTR_ASSERT_EQ_INT(host->rate, 0);

    // Frames far faster than the display: the wait does not hold, so a timer
    // paces frames, and vsync is tried again a few seconds later
    now                = SDL_GetTicksNS();
    host->vsync_frames = 1000;
    host->frame_ns     = 500000;
    dtr_host_update_vsync(host, now);
    DTR_ASSERT(!host->vsync_on);
    DTR_ASSERT(!dtr_host_vsync(host, main_con));
    DTR_ASSERT(main_con->vsync);
    dtr_host_update_vsync(host, now + SDL_NS_PER_SECOND);
    DTR_ASSERT(!host->vsync_on);
    // A cart that asks for it every frame does not cut the wait short
    dtr_host_set_vsync(host, main_con, true);
    DTR_ASSERT(!host->vsync_on);
    DTR_ASSERT(host->vsync_retry_ns > now);
    DTR_ASSERT(host->vsync_warned);
    host->frame_ns = 16666666;
    dtr_host_update_vsync(host, now + (10 * SDL_NS_PER_SECOND));
    DTR_ASSERT(host->vsync_on);
    DTR_ASSERT_EQ_INT(host->vsync_frames, 0);
    host->vsync_retry_ns = 0; // Back to the real clock

    // A game in its own window takes the wait; the editor's window no longer waits
    DTR_ASSERT(dtr_host_pop_out(host, true));
    index = dtr_host_play(host);
    DTR_ASSERT(index > DTR_HOST_MAIN);
    prog = &host->programs[index];
    game = prog->con;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->vsync_renderer == prog->renderer);
    DTR_ASSERT(dtr_host_vsync(host, game));
    DTR_ASSERT(!dtr_host_vsync(host, main_con));
    // Host frames follow the game's display, so the editor's frame times do too
    DTR_ASSERT_NEAR(main_con->frame_hz, host->refresh_hz, 0.0001f);

    // The game's choice is the one that counts while it plays
    dtr_host_set_vsync(host, game, false);
    DTR_ASSERT(!dtr_host_vsync(host, game));
    DTR_ASSERT(host->rate > 0);
    dtr_host_set_vsync(host, game, true);

    // Back in its panel, the main window waits again
    DTR_ASSERT(dtr_host_pop_out(host, false));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->vsync_renderer == host->renderer);
    DTR_ASSERT(dtr_host_vsync(host, game));
    DTR_ASSERT(dtr_host_vsync(host, main_con));

    // Stopped, the main program's choice counts again
    dtr_host_set_vsync(host, main_con, false);
    DTR_ASSERT(dtr_host_vsync(host, main_con));
    dtr_host_stop_game(host);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!dtr_host_vsync(host, main_con));

    dtr_host_destroy(host);
    DTR_PASS();
}

static void test_host_new_program_takes_gamepads(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *editor;

    prv_write_game_cart();
    host = dtr_host_create("__nonexistent_cart__.json", &options);
    DTR_ASSERT_NOT_NULL(host);
    editor = dtr_host_main(host);

    // A button and stick held in the editor when the game starts are let go there
    editor->gamepads->pads[0].btn_current[DTR_PAD_A] = true;
    editor->gamepads->pads[0].axes[DTR_PAD_AXIS_LX]  = 0.8f;
    DTR_ASSERT_EQ_INT(dtr_host_add_program(host, TEST_GAME_CART, &options), 1);
    DTR_ASSERT(!editor->gamepads->pads[0].btn_current[DTR_PAD_A]);
    DTR_ASSERT_NEAR(editor->gamepads->pads[0].axes[DTR_PAD_AXIS_LX], 0.0f, 0.0001f);

    dtr_host_destroy(host);
    DTR_PASS();
}

/**
 * \brief           Send a gamepad event from the pad with the id 5
 */
static void prv_pad_event(dtr_host_t *host, SDL_EventType type, int32_t code, int16_t value)
{
    SDL_Event event;

    SDL_zero(event);
    event.type = type;
    if (type == SDL_EVENT_GAMEPAD_AXIS_MOTION) {
        event.gaxis.which = 5;
        event.gaxis.axis  = (uint8_t)code;
        event.gaxis.value = value;
    } else {
        event.gbutton.which  = 5;
        event.gbutton.button = (uint8_t)code;
    }
    dtr_host_event(host, &event);
}

// The pad is the game's while it runs, and the editor's otherwise
static void test_host_routes_gamepad(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_gamepad_state_t        *main_pads;
    dtr_gamepad_state_t        *game_pads;

    prv_write_game_cart();
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    main_pads = dtr_host_main(host)->gamepads;
    game_pads = dtr_host_game(host)->gamepads;
    // No pad can be opened here: the last slot of each stands for one
    main_pads->pads[DTR_MAX_GAMEPADS - 1].connected = true;
    main_pads->pads[DTR_MAX_GAMEPADS - 1].joy_id    = 5;
    game_pads->pads[DTR_MAX_GAMEPADS - 1].connected = true;
    game_pads->pads[DTR_MAX_GAMEPADS - 1].joy_id    = 5;

    // The keyboard being the editor's makes no difference
    dtr_host_set_focus(host, DTR_HOST_MAIN);
    prv_pad_event(host, SDL_EVENT_GAMEPAD_BUTTON_DOWN, SDL_GAMEPAD_BUTTON_SOUTH, 0);
    prv_pad_event(host, SDL_EVENT_GAMEPAD_AXIS_MOTION, SDL_GAMEPAD_AXIS_LEFTX, 32767);
    DTR_ASSERT(dtr_gamepad_btn(game_pads, DTR_PAD_A, DTR_MAX_GAMEPADS - 1));
    DTR_ASSERT_NEAR(
        dtr_gamepad_axis(game_pads, DTR_PAD_AXIS_LX, DTR_MAX_GAMEPADS - 1), 1.0f, 0.001f);
    DTR_ASSERT(!dtr_gamepad_btn(main_pads, DTR_PAD_A, DTR_MAX_GAMEPADS - 1));
    DTR_ASSERT_NEAR(
        dtr_gamepad_axis(main_pads, DTR_PAD_AXIS_LX, DTR_MAX_GAMEPADS - 1), 0.0f, 0.001f);
    prv_pad_event(host, SDL_EVENT_GAMEPAD_BUTTON_UP, SDL_GAMEPAD_BUTTON_SOUTH, 0);
    DTR_ASSERT(!dtr_gamepad_btn(game_pads, DTR_PAD_A, DTR_MAX_GAMEPADS - 1));

    dtr_host_stop_game(host);
    prv_pad_event(host, SDL_EVENT_GAMEPAD_BUTTON_DOWN, SDL_GAMEPAD_BUTTON_SOUTH, 0);
    DTR_ASSERT(dtr_gamepad_btn(main_pads, DTR_PAD_A, DTR_MAX_GAMEPADS - 1));

    dtr_host_destroy(host);
    DTR_PASS();
}

// Objects of the map reach the game with their properties, as copies of its own
static void test_host_push_copies_objects(void)
{
    const dtr_console_options_t options = {.mute = true};
    dtr_host_t                 *host;
    dtr_console_t              *main_con;
    dtr_console_t              *game;

    prv_write_game_cart();
    host = dtr_host_create(TEST_GAME_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    main_con = dtr_host_main(host);
    DTR_ASSERT(dtr_host_play(host) > DTR_HOST_MAIN);
    game = dtr_host_game(host);

    DTR_ASSERT_EQ_INT(
        prv_eval(main_con,
                 "map.create(4, 4, 'level'); globalThis.layer = map.addObjectLayer('objs');"
                 "map.addObject(layer, { name: 'hero', x: 8, y: 16, props: { hp: 7 } });"
                 "map.addObject(layer, { name: 'door', x: 24, y: 0 }); 0"),
        0);
    dtr_host_push(host, DTR_ASSET_MAP);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.objects().length"), 2);
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.object('hero').x + map.object('hero').y"), 24);
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.object('hero').props.hp"), 7);
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.object('door').x"), 24);

    // What the game does to one is not done to the main program's
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.object('hero').props.hp = 1, 0"), 0);
    DTR_ASSERT_EQ_INT(prv_eval(game, "map.object('hero').props.hp"), 1);
    DTR_ASSERT_EQ_INT(prv_eval(main_con, "map.object('hero').props.hp"), 7);

    dtr_host_destroy(host);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("host");
    dtr_test_use_save_dir();

    DTR_RUN_TEST(test_host_layout_fit);
    DTR_RUN_TEST(test_host_layout_fraction);
    DTR_RUN_TEST(test_host_layout_shrinks_below_1x);
    DTR_RUN_TEST(test_host_layout_fixed_crops);
    DTR_RUN_TEST(test_host_fit_expand);
    DTR_RUN_TEST(test_host_fit_window);
#if DEV_BUILD
    DTR_RUN_TEST(test_host_place_window);
    DTR_RUN_TEST(test_host_editor_at);
#endif
    DTR_RUN_TEST(test_host_frame_due);
    DTR_RUN_TEST(test_host_vsync_held);
    DTR_RUN_TEST(test_host_ui_scale);
    DTR_RUN_TEST(test_host_gamepad_added_once);

    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) {
        fprintf(stderr, "  SKIP SDL_Init failed (no dummy drivers?): %s\n", SDL_GetError());
        DTR_TEST_END();
    }

    DTR_RUN_TEST(test_host_expanding_main_screen);
    DTR_RUN_TEST(test_host_expanding_game_in_a_panel);
    DTR_RUN_TEST(test_host_adds_and_removes_programs);
    DTR_RUN_TEST(test_host_view_draws_and_maps_mouse);
    DTR_RUN_TEST(test_host_pointer_of_each_program);
    DTR_RUN_TEST(test_host_mouse_lock);
    DTR_RUN_TEST(test_host_mouse_lock_ends);
    DTR_RUN_TEST(test_host_mouse_lock_in_panel);
    DTR_RUN_TEST(test_host_routes_keys_touch_and_text);
    DTR_RUN_TEST(test_host_game_window_calls_and_lifecycle);
    DTR_RUN_TEST(test_host_vsync);
    DTR_RUN_TEST(test_host_new_program_takes_gamepads);
    DTR_RUN_TEST(test_host_background_retries_save);
    DTR_RUN_TEST(test_host_window_fits_display);
    DTR_RUN_TEST(test_host_play_push_and_stop);
    DTR_RUN_TEST(test_host_game_window);
    DTR_RUN_TEST(test_host_pause_and_step);
    DTR_RUN_TEST(test_host_paused_game_input_and_restart);
    DTR_RUN_TEST(test_host_pause_in_own_window);
    DTR_RUN_TEST(test_host_game_keeps_main_assets);
    DTR_RUN_TEST(test_host_routes_gamepad);
    DTR_RUN_TEST(test_host_push_copies_objects);
#if DEV_BUILD
    DTR_RUN_TEST(test_host_console_messages);
    DTR_RUN_TEST(test_host_paused_game_reloads_code);
    DTR_RUN_TEST(test_host_watch_project);
    DTR_RUN_TEST(test_host_scenes);
    DTR_RUN_TEST(test_host_game_frames);
#endif

    SDL_RemovePath(TEST_GAME_CART);
    SDL_Quit();
    DTR_TEST_END();
}
