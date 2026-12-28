/**
 * \file            test_boot.c
 * \brief           Unit tests for the boot screen, and for the host that shows it
 */

#include "audio.h"
#include "boot.h"
#include "cart.h"
#include "console.h"
#include "gamepad.h"
#include "host.h"
#include "mouse.h"
#include "runtime.h"
#include "synth.h"
#include "test_harness.h"
#include "test_save_dir.h"

#include <SDL3/SDL.h>

#define TEST_CART "test_boot.json"
#define TEST_CODE "test_boot.js"

// The colours of the finished logo and of the sky behind it
#define CREAM 0xFFF4EFE3u
#define BACK  0xFF14151Du

#define WIDE_W 216
#define WIDE_H 120

static uint32_t pic[WIDE_W * WIDE_H];

// ------------------------------------------------------------------
// Picture (pure)
// ------------------------------------------------------------------

/** Fit the picture to a window; checks its scale and size */
static void prv_expect_fit(int32_t out_w, int32_t out_h, int32_t scale, int32_t w, int32_t h)
{
    int32_t got_w;
    int32_t got_h;

    DTR_ASSERT_EQ_INT(dtr_boot_fit(out_w, out_h, &got_w, &got_h), scale);
    DTR_ASSERT_EQ_INT(got_w, w);
    DTR_ASSERT_EQ_INT(got_h, h);
}

static void test_boot_fit(void)
{
    static const int32_t sides[] = {-5, 0, 1, 64, 200, 1023, 1025, 4096, 16384};

    // Wide windows: the logo's 54 pixels are about a quarter of the width
    prv_expect_fit(1920, 1080, 9, 214, 120);
    prv_expect_fit(1280, 720, 6, 214, 120);
    prv_expect_fit(960, 540, 5, 192, 108);
    // 4:3, and a phone held upright
    prv_expect_fit(1024, 768, 6, 171, 128);
    prv_expect_fit(1170, 2532, 9, 130, 282);
    // Smaller than the picture is drawn for: never below one pixel each
    prv_expect_fit(64, 64, 1, 64, 64);
    // A strip: larger pixels, rather than a picture too large to draw
    prv_expect_fit(8000, 100, 8, 1000, 13);

    for (size_t iw = 0; iw < SDL_arraysize(sides); ++iw) {
        for (size_t ih = 0; ih < SDL_arraysize(sides); ++ih) {
            int32_t w;
            int32_t h;
            int32_t scale = dtr_boot_fit(sides[iw], sides[ih], &w, &h);

            DTR_ASSERT(w >= 1 && w <= DTR_BOOT_MAX_SIDE && h >= 1 && h <= DTR_BOOT_MAX_SIDE);
            // It covers the window
            DTR_ASSERT(w * scale >= sides[iw] && h * scale >= sides[ih]);
        }
    }
    DTR_PASS();
}

/** How many pixels of the picture are of a colour, in the middle where the logo goes */
static int32_t prv_count_middle(uint32_t color)
{
    int32_t count = 0;

    for (int32_t y = (WIDE_H - 18) / 2; y < (WIDE_H + 18) / 2; ++y) {
        for (int32_t x = (WIDE_W - 54) / 2; x < (WIDE_W + 54) / 2; ++x) {
            count += pic[(y * WIDE_W) + x] == color ? 1 : 0;
        }
    }
    return count;
}

/** How many pixels are lighter than the sky, or clear */
static int32_t prv_count_lit(bool clear)
{
    int32_t count = 0;

    for (int32_t idx = 0; idx < WIDE_W * WIDE_H; ++idx) {
        count += clear ? (pic[idx] == 0 ? 1 : 0) : ((pic[idx] & 0xFF0000u) > 0x300000u ? 1 : 0);
    }
    return count;
}

static void test_boot_draw(void)
{
    const float logo_s = (float)DTR_BOOT_LOGO_MS / 1000.0f;
    int32_t     few;
    int32_t     whole;

    // Stars come out one after another, none where the logo goes
    dtr_boot_draw(pic, WIDE_W, WIDE_H, 0.1f, 0.0f);
    few = prv_count_lit(false);
    DTR_ASSERT(few > 0);
    dtr_boot_draw(pic, WIDE_W, WIDE_H, logo_s - 0.01f, 0.0f);
    DTR_ASSERT(prv_count_lit(false) > few);
    DTR_ASSERT_EQ_INT(prv_count_middle(CREAM), 0);

    // The logo is written from left to right, and is whole and cream before the end
    dtr_boot_draw(pic, WIDE_W, WIDE_H, logo_s + 0.25f, 0.0f);
    few = prv_count_middle(CREAM);
    dtr_boot_draw(pic, WIDE_W, WIDE_H, (float)DTR_BOOT_SHOW_MS / 1000.0f, 0.0f);
    whole = prv_count_middle(CREAM);
    DTR_ASSERT(few > 0 && few < whole);
    // Its first and last columns, a row down its d and its r (packages/sdk/lib/logo.js)
    DTR_ASSERT(pic[(((WIDE_H - 18) / 2 + 6) * WIDE_W) + (WIDE_W - 54) / 2] == CREAM);
    DTR_ASSERT(pic[(((WIDE_H - 18) / 2 + 6) * WIDE_W) + (WIDE_W + 54) / 2 - 1] == CREAM);
    DTR_ASSERT(pic[(((WIDE_H - 18) / 2) * WIDE_W) + (WIDE_W - 54) / 2] == BACK);
    dtr_boot_draw(pic, WIDE_W, WIDE_H, 9.0f, 0.0f);
    DTR_ASSERT_EQ_INT(prv_count_middle(CREAM), whole);
    DTR_ASSERT_EQ_INT(prv_count_lit(true), 0);
    DTR_PASS();
}

static void test_boot_gives_way(void)
{
    int32_t before = 0;

    // More of it is clear each time, and in the end all of it
    for (int32_t step = 1; step <= 4; ++step) {
        int32_t clear;

        dtr_boot_draw(pic, WIDE_W, WIDE_H, 2.0f, (float)step / 4.0f);
        clear = prv_count_lit(true);
        DTR_ASSERT(clear > before);
        before = clear;
    }
    DTR_ASSERT_EQ_INT(before, WIDE_W * WIDE_H);
    DTR_PASS();
}

static void test_boot_draws_any_size(void)
{
    static const int32_t sizes[][2] = {{1, 1}, {1, 40}, {40, 1}, {20, 20}, {137, 244}};

    // Also one the logo does not fit in: ASan watches the edges
    for (size_t idx = 0; idx < SDL_arraysize(sizes); ++idx) {
        size_t    count  = (size_t)sizes[idx][0] * (size_t)sizes[idx][1];
        uint32_t *pixels = DTR_MALLOC(count * sizeof(uint32_t));

        DTR_ASSERT_NOT_NULL(pixels);
        for (int32_t frame = 0; frame < 40; ++frame) {
            dtr_boot_draw(pixels, sizes[idx][0], sizes[idx][1], (float)frame * 0.06f, 0.0f);
        }
        DTR_ASSERT((pixels[0] >> 24) == 0xFFu);
        DTR_FREE(pixels);
    }
    DTR_PASS();
}

// ------------------------------------------------------------------
// Chime
// ------------------------------------------------------------------

/** The loudest of some samples from a place on */
static int32_t prv_loudest(const int16_t *pcm, size_t from, size_t count)
{
    int32_t peak = 0;

    for (size_t idx = from; idx < from + count; ++idx) {
        peak = SDL_max(peak, SDL_abs(pcm[idx]));
    }
    return peak;
}

static void test_boot_chime(void)
{
    int16_t *pcm;
    size_t   len;
    int32_t  peak = 0;
    size_t   logo;

    pcm = dtr_boot_chime(&len);
    DTR_ASSERT_NOT_NULL(pcm);
    DTR_ASSERT_EQ_INT(len, 64 * dtr_synth_samples_per_note(8));
    for (size_t idx = 0; idx < len; ++idx) {
        peak = SDL_max(peak, SDL_abs(pcm[idx]));
    }
    // Loud enough to hear, and never cut off at the top
    DTR_ASSERT(peak > 16000 && peak < 32767);
    // It ends as the last of the picture goes, to within a frame
    DTR_ASSERT_NEAR((float)(len * 1000 / DTR_SYNTH_SAMPLE_RATE),
                    (float)(DTR_BOOT_SHOW_MS + DTR_BOOT_LEAVE_MS),
                    16.0f);
    // It comes in from silence, but at once, and each part of its end is softer than the last
    DTR_ASSERT(prv_loudest(pcm, 0, 100) < 200 && prv_loudest(pcm, 0, 6000) > 3000);
    for (size_t part = 0; part < 8; ++part) {
        DTR_ASSERT(prv_loudest(pcm, len - ((part + 1) * 6000), 6000) <
                   prv_loudest(pcm, len - ((part + 2) * 6000), 6000));
    }
    DTR_ASSERT(SDL_abs(pcm[0]) < 10 && SDL_abs(pcm[len - 1]) < 10);
    // The logo starts with note 16
    logo = (size_t)16 * (size_t)dtr_synth_samples_per_note(8) * 1000 / DTR_SYNTH_SAMPLE_RATE;
    DTR_ASSERT_NEAR((float)logo, (float)DTR_BOOT_LOGO_MS, 1.0f);
    DTR_FREE(pcm);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Its time (made up, in nanoseconds)
// ------------------------------------------------------------------

#define MS(num) ((uint64_t)(num) * SDL_NS_PER_MS)

static void test_boot_phases(void)
{
    dtr_boot_t *boot;

    // It begins with its first frame, whenever that is
    boot = dtr_boot_create(NULL, 0.0f);
    DTR_ASSERT_NOT_NULL(boot);
    DTR_ASSERT_NULL(boot->chime);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(5000)), DTR_BOOT_SHOWING);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(5000 + DTR_BOOT_SHOW_MS - 1)), DTR_BOOT_SHOWING);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(5000 + DTR_BOOT_SHOW_MS)), DTR_BOOT_LEAVING);
    // A skip now changes nothing
    dtr_boot_skip(boot);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(5000 + DTR_BOOT_SHOW_MS + 300)), DTR_BOOT_LEAVING);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(5000 + DTR_BOOT_SHOW_MS + DTR_BOOT_LEAVE_MS)),
                      DTR_BOOT_OVER);
    dtr_boot_destroy(boot);

    // Skipped: it gives way from the next frame on
    boot = dtr_boot_create(NULL, 0.0f);
    DTR_ASSERT_NOT_NULL(boot);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(100)), DTR_BOOT_SHOWING);
    dtr_boot_skip(boot);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(400)), DTR_BOOT_LEAVING);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(400 + DTR_BOOT_SKIP_MS)), DTR_BOOT_OVER);
    dtr_boot_destroy(boot);

    dtr_boot_destroy(NULL);
    DTR_PASS();
}

static void test_boot_skip_fades_the_chime(void)
{
    dtr_boot_t *boot;
    float       full;

    boot = dtr_boot_create(NULL, 0.5f);
    DTR_ASSERT_NOT_NULL(boot);
    DTR_ASSERT_NOT_NULL(boot->chime);
    full = SDL_GetAudioStreamGain(boot->chime);
    DTR_ASSERT(full > 0.0f && full < 0.5f);
    // It plays from the first frame
    DTR_ASSERT(SDL_AudioStreamDevicePaused(boot->chime));
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(100)), DTR_BOOT_SHOWING);
    DTR_ASSERT(!SDL_AudioStreamDevicePaused(boot->chime));
    DTR_ASSERT_NEAR(SDL_GetAudioStreamGain(boot->chime), full, 0.0001f);

    dtr_boot_skip(boot);
    (void)dtr_boot_advance(boot, MS(200));
    (void)dtr_boot_advance(boot, MS(350));
    DTR_ASSERT_NEAR(SDL_GetAudioStreamGain(boot->chime), full * 0.5f, 0.001f);
    (void)dtr_boot_advance(boot, MS(510));
    DTR_ASSERT_NEAR(SDL_GetAudioStreamGain(boot->chime), 0.0f, 0.0001f);
    DTR_ASSERT_EQ_INT(dtr_boot_advance(boot, MS(200 + DTR_BOOT_SKIP_MS)), DTR_BOOT_OVER);
    dtr_boot_destroy(boot);
    DTR_PASS();
}

// ------------------------------------------------------------------
// In the host
// ------------------------------------------------------------------

/** Write a cart: what is in "display" after its size, and its code */
static void prv_write_cart(const char *display, const char *code)
{
    char json[512];

    (void)SDL_snprintf(json,
                       sizeof(json),
                       "{\"display\":{\"width\":160,\"height\":90%s},\"code\":\"%s\"}",
                       display,
                       TEST_CODE);
    DTR_ASSERT(SDL_SaveFile(TEST_CART, json, SDL_strlen(json)));
    DTR_ASSERT(SDL_SaveFile(TEST_CODE, code, SDL_strlen(code)));
}

/** The number a global of the cart's holds */
static int32_t prv_global(const dtr_host_t *host, const char *name)
{
    JSContext *ctx = dtr_host_main(host)->runtime->ctx;
    JSValue    all = JS_GetGlobalObject(ctx);
    JSValue    val = JS_GetPropertyStr(ctx, all, name);
    int32_t    out = -999;

    (void)JS_ToInt32(ctx, &out, val);
    JS_FreeValue(ctx, val);
    JS_FreeValue(ctx, all);
    return out;
}

static void prv_event(dtr_host_t *host, SDL_EventType type, SDL_Scancode scancode)
{
    SDL_Event event;

    SDL_zero(event);
    event.type = type;
    if (type == SDL_EVENT_KEY_DOWN || type == SDL_EVENT_KEY_UP) {
        event.key.scancode = scancode;
    } else if (type == SDL_EVENT_GAMEPAD_AXIS_MOTION) {
        event.gaxis.axis  = SDL_GAMEPAD_AXIS_RIGHT_TRIGGER;
        event.gaxis.value = SDL_JOYSTICK_AXIS_MAX;
    } else if (type == SDL_EVENT_MOUSE_BUTTON_DOWN) {
        event.button.windowID = SDL_GetWindowID(host->window);
        event.button.button   = SDL_BUTTON_LEFT;
    }
    dtr_host_event(host, &event);
}

/** Run host frames until the boot screen is over */
static void prv_finish(dtr_host_t *host)
{
    for (int32_t idx = 0; idx < 20000 && host->boot != NULL; ++idx) {
        DTR_ASSERT(dtr_host_iterate(host));
        SDL_Delay(1);
    }
    DTR_ASSERT_NULL(host->boot);
}

static const char COUNTING[] =
    "globalThis.inits = 0; globalThis.ups = 0; globalThis.hits = 0;"
    "globalThis._init = () => { ++inits; };"
    "globalThis._update = () => { ++ups; if (key.btnp(key.SPACE) || mouse.btnp(0)) ++hits; };"
    "globalThis._draw = () => gfx.cls(1);";

// The cart has started and waits, silent, and runs once the boot screen gives way
static void test_boot_holds_the_game(void)
{
    const dtr_console_options_t options = {.boot_screen = true};
    dtr_host_t                 *host;
    const dtr_console_t        *con;

    prv_write_cart("", COUNTING);
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    con = dtr_host_main(host);
    DTR_ASSERT_NOT_NULL(host->boot);
    DTR_ASSERT_NOT_NULL(host->boot->chime);
    DTR_ASSERT(host->boot_hold);
    DTR_ASSERT(SDL_AudioDevicePaused(con->audio->synth_device));
    for (int32_t idx = 0; idx < 5; ++idx) {
        DTR_ASSERT(dtr_host_iterate(host));
    }
    DTR_ASSERT_EQ_INT(prv_global(host, "inits"), 1);
    DTR_ASSERT_EQ_INT(prv_global(host, "ups"), 0);
    // It covers the window, and the cart's own presentation is as it was
    DTR_ASSERT(host->boot->texture != NULL);
    {
        SDL_RendererLogicalPresentation mode;
        int                             width;
        int                             height;

        DTR_ASSERT(SDL_GetRenderLogicalPresentation(host->renderer, &width, &height, &mode));
        DTR_ASSERT_EQ_INT(width, 160);
        DTR_ASSERT_EQ_INT(height, 90);
        DTR_ASSERT(mode != SDL_LOGICAL_PRESENTATION_DISABLED);
    }

    // Its time is up: the game goes on under what is left of it, and is heard
    host->boot->leave_ns = SDL_GetTicksNS();
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->boot_hold);
    DTR_ASSERT(!SDL_AudioDevicePaused(con->audio->synth_device));
    DTR_ASSERT_EQ_INT(prv_global(host, "ups"), 1);
    prv_finish(host);
    DTR_ASSERT(prv_global(host, "ups") > 1);
    dtr_host_destroy(host);
    DTR_PASS();
}

// Any key, button or tap skips it, and the game does not see it
static void test_boot_skipped_by_input(void)
{
    static const struct {
        SDL_EventType type;
        SDL_Scancode  key;
        bool          skips;
    } cases[] = {
        {SDL_EVENT_KEY_DOWN, SDL_SCANCODE_SPACE, true},
        {SDL_EVENT_MOUSE_BUTTON_DOWN, SDL_SCANCODE_UNKNOWN, true},
        {SDL_EVENT_FINGER_DOWN, SDL_SCANCODE_UNKNOWN, true},
        {SDL_EVENT_GAMEPAD_BUTTON_DOWN, SDL_SCANCODE_UNKNOWN, true},
        {SDL_EVENT_GAMEPAD_AXIS_MOTION, SDL_SCANCODE_UNKNOWN, true},
        {SDL_EVENT_KEY_DOWN, SDL_SCANCODE_LGUI, false},
        {SDL_EVENT_KEY_UP, SDL_SCANCODE_RETURN, false},
        {SDL_EVENT_MOUSE_WHEEL, SDL_SCANCODE_UNKNOWN, false},
        {SDL_EVENT_WINDOW_FOCUS_GAINED, SDL_SCANCODE_UNKNOWN, false},
    };
    const dtr_console_options_t options = {.boot_screen = true};

    prv_write_cart("", COUNTING);
    for (size_t idx = 0; idx < SDL_arraysize(cases); ++idx) {
        dtr_host_t *host = dtr_host_create(TEST_CART, &options);
        SDL_Event   event;

        DTR_ASSERT_NOT_NULL(host);
        DTR_ASSERT(dtr_host_iterate(host));
        prv_event(host, cases[idx].type, cases[idx].key);
        DTR_ASSERT_EQ_INT(host->boot->skipped, cases[idx].skips);
        if (cases[idx].skips) {
            DTR_ASSERT(dtr_host_iterate(host));
            DTR_ASSERT(!host->boot_hold);
            DTR_ASSERT(dtr_host_iterate(host));
            DTR_ASSERT_EQ_INT(prv_global(host, "hits"), 0);
            // Nor the repeats of a key held on
            SDL_zero(event);
            event.type         = SDL_EVENT_KEY_DOWN;
            event.key.scancode = SDL_SCANCODE_SPACE;
            event.key.repeat   = true;
            if (cases[idx].key != SDL_SCANCODE_UNKNOWN) {
                dtr_host_event(host, &event);
                host->programs[DTR_HOST_MAIN].next_due_ns = 0;
                DTR_ASSERT(dtr_host_iterate(host));
                DTR_ASSERT_EQ_INT(prv_global(host, "hits"), 0);
                prv_event(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_SPACE);
            }
            // From now on input is the game's
            prv_event(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_SPACE);
            host->programs[DTR_HOST_MAIN].next_due_ns = 0;
            DTR_ASSERT(dtr_host_iterate(host));
            DTR_ASSERT_EQ_INT(prv_global(host, "hits"), 1);
        }
        dtr_host_destroy(host);
    }
    DTR_PASS();
}

// A key let go of behind it is forgotten: text that comes later without a key is the game's
static void test_boot_forgets_a_key(void)
{
    const dtr_console_options_t options = {.boot_screen = true};
    dtr_host_t                 *host;

    prv_write_cart("", COUNTING);
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    prv_event(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_LSHIFT);
    DTR_ASSERT_EQ_INT(host->boot_key, SDL_SCANCODE_LSHIFT);
    prv_event(host, SDL_EVENT_KEY_UP, SDL_SCANCODE_LSHIFT);
    DTR_ASSERT_EQ_INT(host->boot_key, SDL_SCANCODE_UNKNOWN);
#ifdef __APPLE__
    // Cmd+W closes nothing, and is no W for the game
    dtr_host_main(host)->mac_cmd_close_frames = 2;
    dtr_boot_skip(host->boot);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(!host->boot_hold);
    DTR_ASSERT_EQ_INT(dtr_host_main(host)->mac_cmd_close_frames, 0);
#endif
    dtr_host_destroy(host);
    DTR_PASS();
}

// Only a player asks for one, a cart can go without, and an error is not kept waiting
static void test_boot_left_out(void)
{
    const dtr_console_options_t options = {.boot_screen = true};
    const dtr_console_options_t silent  = {.boot_screen = true, .mute = true};
    dtr_host_t                 *host;

    prv_write_cart("", COUNTING);
    host = dtr_host_create(TEST_CART, NULL);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT_NULL(host->boot);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(prv_global(host, "ups"), 1);
    dtr_host_destroy(host);

    host = dtr_host_create(TEST_CART, &silent);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT_NOT_NULL(host->boot);
    DTR_ASSERT_NULL(host->boot->chime);
    dtr_host_destroy(host);

    prv_write_cart(",\"bootScreen\":false", COUNTING);
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(!dtr_host_main(host)->cart->display.boot_screen);
    DTR_ASSERT_NULL(host->boot);
    DTR_ASSERT(!host->boot_hold);
    dtr_host_destroy(host);

    prv_write_cart("", "globalThis._init = () => { throw new Error('no'); };");
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(dtr_host_main(host)->runtime->error_active);
    DTR_ASSERT_NULL(host->boot);
    DTR_ASSERT(!host->boot_hold);
    dtr_host_destroy(host);
    DTR_PASS();
}

// A cart that restarts or quits as it starts does so behind it; a later restart shows none
static void test_boot_and_restart(void)
{
    const dtr_console_options_t options = {.boot_screen = true};
    dtr_host_t                 *host;

    prv_write_cart("", COUNTING);
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    dtr_host_main(host)->restart = true;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(host->boot_hold);
    DTR_ASSERT(SDL_AudioDevicePaused(dtr_host_main(host)->audio->synth_device));
    DTR_ASSERT_EQ_INT(prv_global(host, "ups"), 0);

    dtr_boot_skip(host->boot);
    prv_finish(host);
    dtr_host_main(host)->restart = true;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_NULL(host->boot);
    DTR_ASSERT(!host->boot_hold);
    dtr_host_destroy(host);

    // One that throws as it runs again shows its error at once. Its sound waits from before
    // its code runs
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    prv_write_cart("", "globalThis._init = () => { throw new Error('no'); };");
    dtr_host_main(host)->restart = true;
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT(dtr_host_main(host)->runtime->error_active);
    DTR_ASSERT_NULL(host->boot);
    DTR_ASSERT(!host->boot_hold);
    dtr_host_destroy(host);
    prv_write_cart("", COUNTING);

    // Closed while it shows
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(dtr_host_iterate(host));
    prv_event(host, SDL_EVENT_QUIT, SDL_SCANCODE_UNKNOWN);
    DTR_ASSERT(!dtr_host_iterate(host));
    dtr_host_destroy(host);
    DTR_PASS();
}

// A web page shows one of its own: the cart waits, without one here, until the page says go
static void test_boot_waits_for_a_page(void)
{
    const dtr_console_options_t options = {.hold = true};
    dtr_host_t                 *host;

    // The page knows what the cart says of the boot screen, so that is not looked at here
    prv_write_cart(",\"bootScreen\":false", COUNTING);
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT_NULL(host->boot);
    DTR_ASSERT(host->boot_hold);
    prv_event(host, SDL_EVENT_KEY_DOWN, SDL_SCANCODE_SPACE);
    prv_event(host, SDL_EVENT_MOUSE_BUTTON_DOWN, SDL_SCANCODE_UNKNOWN);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(prv_global(host, "ups"), 0);
    DTR_ASSERT(SDL_AudioDevicePaused(dtr_host_main(host)->audio->synth_device));

    dtr_host_go(host);
    DTR_ASSERT(!host->boot_hold);
    DTR_ASSERT(dtr_host_iterate(host));
    DTR_ASSERT_EQ_INT(prv_global(host, "ups"), 1);
    DTR_ASSERT_EQ_INT(prv_global(host, "hits"), 0);
    // Again does nothing
    dtr_host_go(host);
    dtr_host_destroy(host);

    prv_write_cart("", "globalThis._init = () => { throw new Error('no'); };");
    host = dtr_host_create(TEST_CART, &options);
    DTR_ASSERT_NOT_NULL(host);
    DTR_ASSERT(!host->boot_hold);
    dtr_host_destroy(host);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("boot");
    dtr_test_use_save_dir();

    DTR_RUN_TEST(test_boot_fit);
    DTR_RUN_TEST(test_boot_draw);
    DTR_RUN_TEST(test_boot_gives_way);
    DTR_RUN_TEST(test_boot_draws_any_size);
    DTR_RUN_TEST(test_boot_chime);
    DTR_RUN_TEST(test_boot_phases);

    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) {
        fprintf(stderr, "  SKIP SDL_Init failed (no dummy drivers?): %s\n", SDL_GetError());
        DTR_TEST_END();
    }
    DTR_RUN_TEST(test_boot_skip_fades_the_chime);
    DTR_RUN_TEST(test_boot_holds_the_game);
    DTR_RUN_TEST(test_boot_skipped_by_input);
    DTR_RUN_TEST(test_boot_forgets_a_key);
    DTR_RUN_TEST(test_boot_left_out);
    DTR_RUN_TEST(test_boot_and_restart);
    DTR_RUN_TEST(test_boot_waits_for_a_page);
    SDL_RemovePath(TEST_CART);
    SDL_RemovePath(TEST_CODE);
    SDL_Quit();
    DTR_TEST_END();
}
