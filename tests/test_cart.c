/**
 * \file            test_cart.c
 * \brief           Unit tests for cart parsing and validation
 */

#include "cart.h"
#include "quickjs_compat.h"
#include "test_harness.h"
#include "test_save_dir.h"

#include <assert.h>
#include <math.h>
#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// ------------------------------------------------------------------
// Helper: create a minimal QuickJS context for JSON parsing
// ------------------------------------------------------------------

static JSRuntime *s_rt;
static JSContext *s_ctx;

static void prv_setup(void)
{
    s_rt  = JS_NewRuntime();
    s_ctx = JS_NewContext(s_rt);
}

static void prv_teardown(void)
{
    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    s_ctx = NULL;
    s_rt  = NULL;
}

// ------------------------------------------------------------------
// Defaults
// ------------------------------------------------------------------

static void test_cart_defaults(void)
{
    dtr_cart_t *cart;

    cart = dtr_cart_create();
    assert(cart != NULL);
    assert(cart->display.width == CONSOLE_FB_WIDTH);
    assert(cart->display.height == CONSOLE_FB_HEIGHT);
    assert(cart->display.window_width == 0);
    assert(cart->display.window_height == 0);
    assert(cart->timing.fps == CONSOLE_FPS);
    assert(cart->audio.enabled);
    assert(cart->sprites.tile_w == CONSOLE_TILE_W);
    assert(cart->sprites.sheet_w == 128);
    assert(cart->sprites.sheet_h == 128);
    assert(strcmp(cart->meta.title, "Untitled") == 0);
    assert(cart->meta.version[0] == '\0');
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_defaults\n");
}

// ------------------------------------------------------------------
// Parse minimal JSON
// ------------------------------------------------------------------

static void test_cart_parse_minimal(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    assert(ok);
    // Should keep defaults
    assert(cart->display.width == CONSOLE_FB_WIDTH);
    assert(cart->timing.fps == CONSOLE_FPS);
    assert(cart->meta.version[0] == '\0');
    prv_teardown();
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_parse_minimal\n");
}

// ------------------------------------------------------------------
// Parse display overrides
// ------------------------------------------------------------------

static void test_cart_parse_display(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"display\": {"
                       "    \"width\": 128,"
                       "    \"height\": 128,"
                       "    \"windowWidth\": 512,"
                       "    \"windowHeight\": 384,"
                       "    \"pauseKey\": false"
                       "  }"
                       "}";

    // pauseKey was dropped: a cart.json that still has it loads as before
    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    assert(ok);
    assert(cart->display.width == 128);
    assert(cart->display.height == 128);
    assert(cart->display.window_width == 512);
    assert(cart->display.window_height == 384);
    prv_teardown();
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_parse_display\n");
}

static void test_cart_parse_scale_mode(void)
{
    static const struct {
        const char *json;
        int32_t     mode;
    } cases[] = {
        {"{}", DTR_SCALE_INTEGER},
        {"{\"display\":{\"scaleMode\":\"integer\"}}", DTR_SCALE_INTEGER},
        {"{\"display\":{\"scaleMode\":\"letterbox\"}}", DTR_SCALE_LETTERBOX},
        {"{\"display\":{\"scaleMode\":\"stretch\"}}", DTR_SCALE_STRETCH},
        {"{\"display\":{\"scaleMode\":\"overscan\"}}", DTR_SCALE_OVERSCAN},
        {"{\"display\":{\"scaleMode\":\"expand\"}}", DTR_SCALE_EXPAND},
        {"{\"display\":{\"scaleMode\":\"sideways\"}}", DTR_SCALE_INTEGER},
    };

    for (size_t idx = 0; idx < sizeof(cases) / sizeof(cases[0]); ++idx) {
        dtr_cart_t *cart = dtr_cart_create();

        prv_setup();
        assert(dtr_cart_parse(cart, s_ctx, cases[idx].json, strlen(cases[idx].json)));
        assert(cart->display.scale_mode == cases[idx].mode);
        prv_teardown();
        dtr_cart_destroy(cart);
    }
    printf("  PASS test_cart_parse_scale_mode\n");
}

// ------------------------------------------------------------------
// Parse meta
// ------------------------------------------------------------------

static void test_cart_parse_meta(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"title\": \"My Game\","
                       "  \"author\": \"Dev\","
                       "  \"version\": \"1.0.0\""
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    assert(ok);
    assert(strcmp(cart->meta.title, "My Game") == 0);
    assert(strcmp(cart->meta.author, "Dev") == 0);
    assert(strcmp(cart->meta.version, "1.0.0") == 0);
    prv_teardown();
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_parse_meta\n");
}

// ------------------------------------------------------------------
// Parse input mappings
// ------------------------------------------------------------------

static void test_cart_parse_input(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"input\": {"
                       "    \"mappings\": {"
                       "      \"jump\": [\"KEY_Z\", \"PAD_A\"],"
                       "      \"fire\": [\"KEY_X\"]"
                       "    }"
                       "  }"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    assert(ok);
    assert(cart->input.mapping_count == 2);

    // Find jump mapping
    {
        bool found = false;
        for (int32_t i = 0; i < cart->input.mapping_count; i++) {
            if (strcmp(cart->input.mappings[i].action, "jump") == 0) {
                found = true;
                assert(cart->input.mappings[i].bind_count == 2);
                assert(strcmp(cart->input.mappings[i].bindings[0], "KEY_Z") == 0);
                assert(strcmp(cart->input.mappings[i].bindings[1], "PAD_A") == 0);
            }
        }
        assert(found);
    }

    prv_teardown();
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_parse_input\n");
}

// input.mappings was input.default_mappings: that is still read, and the new name wins
static void test_cart_parse_input_old_name(void)
{
    dtr_cart_t *cart;
    const char *old  = "{\"input\":{\"default_mappings\":{\"jump\":[\"KEY_Z\"]}}}";
    const char *both = "{\"input\":{\"default_mappings\":{\"old\":[\"KEY_Z\"]},"
                       "\"mappings\":{\"new\":[\"KEY_X\"]}}}";

    prv_setup();
    cart = dtr_cart_create();
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, old, SDL_strlen(old)));
    DTR_ASSERT_EQ_INT(cart->input.mapping_count, 1);
    DTR_ASSERT_EQ_STR(cart->input.mappings[0].action, "jump");
    DTR_ASSERT_EQ_STR(cart->input.mappings[0].bindings[0], "KEY_Z");
    dtr_cart_destroy(cart);

    cart = dtr_cart_create();
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, both, SDL_strlen(both)));
    DTR_ASSERT_EQ_INT(cart->input.mapping_count, 1);
    DTR_ASSERT_EQ_STR(cart->input.mappings[0].action, "new");
    dtr_cart_destroy(cart);
    prv_teardown();
    DTR_PASS();
}

static void test_cart_parse_input_most_actions(void)
{
    dtr_cart_t *cart;
    char        json[4096];
    size_t      pos;

    // One action more than is read: the first 32 are kept
    pos = (size_t)SDL_snprintf(json, sizeof(json), "{\"input\":{\"mappings\":{");
    for (int32_t i = 0; i <= DTR_CART_MAX_INPUT_ACTIONS; ++i) {
        pos += (size_t)SDL_snprintf(
            json + pos, sizeof(json) - pos, "%s\"act%d\":[\"KEY_Z\"]", i > 0 ? "," : "", (int)i);
    }
    SDL_strlcpy(json + pos, "}}}", sizeof(json) - pos);

    cart = dtr_cart_create();
    prv_setup();
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, json, SDL_strlen(json)));
    DTR_ASSERT_EQ_INT(DTR_CART_MAX_INPUT_ACTIONS, 32);
    DTR_ASSERT_EQ_INT(cart->input.mapping_count, DTR_CART_MAX_INPUT_ACTIONS);
    DTR_ASSERT_EQ_STR(cart->input.mappings[31].action, "act31");
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Parse invalid JSON
// ------------------------------------------------------------------

static void test_cart_parse_invalid_json(void)
{
    dtr_cart_t *cart;
    bool        ok;

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, "{bad json!!!", 13);
    assert(!ok);
    prv_teardown();
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_parse_invalid_json\n");
}

// ------------------------------------------------------------------
// Validate — good values
// ------------------------------------------------------------------

static void test_cart_validate_defaults(void)
{
    dtr_cart_t *cart;

    cart = dtr_cart_create();
    assert(dtr_cart_validate(cart));
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_validate_defaults\n");
}

// ------------------------------------------------------------------
// Validate — out of range width triggers clamp
// ------------------------------------------------------------------

static void test_cart_validate_clamp_width(void)
{
    dtr_cart_t *cart;

    cart                = dtr_cart_create();
    cart->display.width = 9999;
    dtr_cart_validate(cart);
    assert(cart->display.width == CONSOLE_FB_WIDTH);
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_validate_clamp_width\n");
}

// ------------------------------------------------------------------
// Validate — FPS clamped
// ------------------------------------------------------------------

static void test_cart_validate_clamp_fps(void)
{
    dtr_cart_t *cart;

    cart             = dtr_cart_create();
    cart->timing.fps = 1;
    dtr_cart_validate(cart);
    assert(cart->timing.fps == 15);
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_validate_clamp_fps\n");
}

// ------------------------------------------------------------------
// Validate — tile dimensions clamped
// ------------------------------------------------------------------

static void test_cart_validate_clamp_tile(void)
{
    dtr_cart_t *cart;

    cart                 = dtr_cart_create();
    cart->sprites.tile_w = 2;
    cart->sprites.tile_h = 128;
    dtr_cart_validate(cart);
    assert(cart->sprites.tile_w == CONSOLE_TILE_W);
    assert(cart->sprites.tile_h == CONSOLE_TILE_H);
    dtr_cart_destroy(cart);
    printf("  PASS test_cart_validate_clamp_tile\n");
}

// ------------------------------------------------------------------
// dset / dget — numeric persistence slots
// ------------------------------------------------------------------

static void test_cart_dset_dget(void)
{
    dtr_cart_t *cart;

    cart = dtr_cart_create();

    // Default slot value is 0
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 0), 0.0, 0.001);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 63), 0.0, 0.001);

    // Set and retrieve
    dtr_cart_dset(cart, 0, 42.5);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 0), 42.5, 0.001);

    dtr_cart_dset(cart, 63, -100.0);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 63), -100.0, 0.001);

    // Overwrite
    dtr_cart_dset(cart, 0, 99.0);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 0), 99.0, 0.001);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_cart_dset_dget_out_of_range(void)
{
    dtr_cart_t *cart;

    cart = dtr_cart_create();

    // Out-of-range indices should be safe
    dtr_cart_dset(cart, -1, 1.0);
    dtr_cart_dset(cart, DTR_CART_MAX_DSLOTS, 1.0);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, -1), 0.0, 0.001);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, DTR_CART_MAX_DSLOTS), 0.0, 0.001);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Key-value persistence
// ------------------------------------------------------------------

static void test_cart_kv_save_load(void)
{
    dtr_cart_t *cart;
    const char *val;

    cart = dtr_cart_create();

    // No keys initially
    DTR_ASSERT(!dtr_cart_has_key(cart, "score"));
    val = dtr_cart_load_key(cart, "score");
    DTR_ASSERT(val == NULL);

    // Save and load
    dtr_cart_save(cart, "score", "100");
    DTR_ASSERT(dtr_cart_has_key(cart, "score"));
    val = dtr_cart_load_key(cart, "score");
    DTR_ASSERT(val != NULL);
    DTR_ASSERT(strcmp(val, "100") == 0);

    // Overwrite existing key
    dtr_cart_save(cart, "score", "200");
    val = dtr_cart_load_key(cart, "score");
    DTR_ASSERT(strcmp(val, "200") == 0);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_cart_persist_limits(void)
{
    dtr_cart_t *cart;
    size_t      size;
    char       *big;

    cart = dtr_cart_create();

    // A save file's JSON is parsed in a runtime with a memory limit
    size = (size_t)DTR_CART_SAVE_MEM_BYTES + (size_t)4 * 1024 * 1024;
    big  = (char *)malloc(size);
    DTR_ASSERT_NOT_NULL(big);
    memset(big, 'x', size);
    memcpy(big, "{\"kv\":{\"a\":\"", 12);
    memcpy(big + size - 4, "\"}}", 4);
    DTR_ASSERT(!dtr_cart_persist_parse(cart, big, size));
    DTR_ASSERT_EQ_INT(cart->kv_count, 0);
    free(big);

    // Small saves still load
    DTR_ASSERT(dtr_cart_persist_parse(cart, "{\"kv\":{\"a\":\"b\"}}", 16));
    DTR_ASSERT_EQ_INT(cart->kv_count, 1);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_cart_kv_delete(void)
{
    dtr_cart_t *cart;

    cart = dtr_cart_create();

    dtr_cart_save(cart, "a", "1");
    dtr_cart_save(cart, "b", "2");
    dtr_cart_save(cart, "c", "3");
    DTR_ASSERT_EQ_INT(cart->kv_count, 3);

    // Delete middle key
    dtr_cart_delete_key(cart, "b");
    DTR_ASSERT_EQ_INT(cart->kv_count, 2);
    DTR_ASSERT(!dtr_cart_has_key(cart, "b"));
    DTR_ASSERT(dtr_cart_has_key(cart, "a"));
    DTR_ASSERT(dtr_cart_has_key(cart, "c"));

    // Delete non-existent key — no crash
    dtr_cart_delete_key(cart, "zzz");
    DTR_ASSERT_EQ_INT(cart->kv_count, 2);

    // Delete remaining keys
    dtr_cart_delete_key(cart, "a");
    dtr_cart_delete_key(cart, "c");
    DTR_ASSERT_EQ_INT(cart->kv_count, 0);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_cart_kv_max_keys(void)
{
    dtr_cart_t *cart;
    char        key[DTR_CART_KEY_LEN];

    cart = dtr_cart_create();

    // Fill to capacity
    for (int32_t i = 0; i < DTR_CART_MAX_KV; ++i) {
        snprintf(key, sizeof(key), "key%d", i);
        dtr_cart_save(cart, key, "val");
    }
    DTR_ASSERT_EQ_INT(cart->kv_count, DTR_CART_MAX_KV);

    // One more is refused, and says so; a key in use still takes a new value
    DTR_ASSERT_EQ_INT(dtr_cart_save(cart, "overflow", "nope"), DTR_CART_SAVE_FULL);
    DTR_ASSERT_EQ_INT(cart->kv_count, DTR_CART_MAX_KV);
    DTR_ASSERT(!dtr_cart_has_key(cart, "overflow"));
    DTR_ASSERT_EQ_INT(dtr_cart_save(cart, "key0", "new"), DTR_CART_SAVE_CHANGED);
    DTR_ASSERT_EQ_INT(dtr_cart_save(cart, "key0", "new"), DTR_CART_SAVE_SAME);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Validate — height out of range
// ------------------------------------------------------------------

static void test_cart_validate_clamp_height(void)
{
    dtr_cart_t *cart;

    cart                 = dtr_cart_create();
    cart->display.height = 9999;
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->display.height, CONSOLE_FB_HEIGHT);
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Validate — the largest screen, either way up
// ------------------------------------------------------------------

static void prv_expect_screen(int32_t width, int32_t height, bool is_editor, bool allowed)
{
    dtr_cart_t *cart;

    cart                    = dtr_cart_create();
    cart->display.width     = width;
    cart->display.height    = height;
    cart->display.is_editor = is_editor;
    DTR_ASSERT(dtr_cart_validate(cart) == allowed);
    // One that is not allowed is replaced whole
    DTR_ASSERT_EQ_INT(cart->display.width, allowed ? width : CONSOLE_FB_WIDTH);
    DTR_ASSERT_EQ_INT(cart->display.height, allowed ? height : CONSOLE_FB_HEIGHT);
    dtr_cart_destroy(cart);
}

static void test_cart_validate_screen_size(void)
{
    prv_expect_screen(640, 480, false, true);
    prv_expect_screen(480, 640, false, true);
    prv_expect_screen(360, 640, false, true);
    prv_expect_screen(64, 64, false, true);
    prv_expect_screen(641, 480, false, false);
    prv_expect_screen(640, 481, false, false);
    prv_expect_screen(481, 640, false, false);
    prv_expect_screen(480, 641, false, false);
    prv_expect_screen(600, 600, false, false);
    prv_expect_screen(1280, 200, false, false);
    prv_expect_screen(63, 200, false, false);
    prv_expect_screen(200, 63, false, false);
    // The editor has a limit of its own
    prv_expect_screen(960, 500, false, false);
    prv_expect_screen(960, 500, true, true);
    prv_expect_screen(1921, 500, true, false);
    DTR_PASS();
}

static void test_cart_json_is_never_the_editor(void)
{
    dtr_cart_t *cart;
    const char *json = "{\"display\": {\"width\": 960, \"height\": 500, \"is_editor\": true, "
                       "\"isEditor\": true}}";

    cart = dtr_cart_create();
    prv_setup();
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, json, strlen(json)));
    DTR_ASSERT(!dtr_cart_validate(cart));
    DTR_ASSERT_EQ_INT(cart->display.width, CONSOLE_FB_WIDTH);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Parse timing overrides
// ------------------------------------------------------------------

static void test_cart_parse_timing(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"timing\": {"
                       "    \"fps\": 30,"
                       "    \"ups\": 2"
                       "  }"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(cart->timing.fps, 30);
    DTR_ASSERT_EQ_INT(cart->timing.ups, 2);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Parse audio overrides
// ------------------------------------------------------------------

static void test_cart_parse_audio(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"audio\": {"
                       "    \"enabled\": false,"
                       "    \"frequency\": 22050,"
                       "    \"bufferSize\": 512"
                       "  }"
                       "}";
    // audio.enabled was audio.channels, 0 being off: that is still read, and the new name wins
    struct {
        const char *json;
        bool        enabled;
    } const cases[] = {
        {"{\"audio\":{}}", true},
        {"{\"audio\":{\"enabled\":true}}", true},
        {"{\"audio\":{\"enabled\":\"no\"}}", true},
        {"{\"audio\":{\"channels\":4}}", true},
        {"{\"audio\":{\"channels\":-10}}", true},
        {"{\"audio\":{\"channels\":0}}", false},
        {"{\"audio\":{\"channels\":0,\"enabled\":true}}", true},
        {"{\"audio\":{\"channels\":4,\"enabled\":false}}", false},
    };

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    // frequency and bufferSize were removed; older carts that set them still load
    DTR_ASSERT(!cart->audio.enabled);
    dtr_cart_destroy(cart);
    for (size_t idx = 0; idx < SDL_arraysize(cases); ++idx) {
        cart = dtr_cart_create();
        DTR_ASSERT(dtr_cart_parse(cart, s_ctx, cases[idx].json, SDL_strlen(cases[idx].json)));
        DTR_ASSERT_EQ_INT(cart->audio.enabled, cases[idx].enabled);
        dtr_cart_destroy(cart);
    }
    prv_teardown();
    DTR_PASS();
}

static void test_cart_parse_palette(void)
{
    dtr_cart_t *cart;
    const char *json    = "{\"display\": {\"palette\": \"art/palette.hex\"}}";
    const char *old_num = "{\"display\": {\"palette\": 0}}";

    prv_setup();
    cart = dtr_cart_create();
    DTR_ASSERT_EQ_STR(cart->palette_path, "");
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, json, strlen(json)));
    DTR_ASSERT_EQ_STR(cart->palette_path, "art/palette.hex");
    dtr_cart_destroy(cart);

    // The old numeric display.palette was never used: it is ignored
    cart = dtr_cart_create();
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, old_num, strlen(old_num)));
    DTR_ASSERT_EQ_STR(cart->palette_path, "");
    dtr_cart_destroy(cart);
    prv_teardown();
    DTR_PASS();
}

// ------------------------------------------------------------------
// Validate — window size defaults, derivation and range
// ------------------------------------------------------------------

static void test_cart_validate_window_size(void)
{
    dtr_cart_t *cart;

    // Unset: framebuffer x CONSOLE_WINDOW_SCALE
    cart = dtr_cart_create();
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->display.window_width, CONSOLE_FB_WIDTH * CONSOLE_WINDOW_SCALE);
    DTR_ASSERT_EQ_INT(cart->display.window_height, CONSOLE_FB_HEIGHT * CONSOLE_WINDOW_SCALE);

    // Only width: height follows the framebuffer aspect
    cart->display.width         = 320;
    cart->display.height        = 180;
    cart->display.window_width  = 1280;
    cart->display.window_height = 0;
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->display.window_height, 720);

    // Only height: width follows the framebuffer aspect
    cart->display.window_width  = 0;
    cart->display.window_height = 540;
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->display.window_width, 960);

    // Both set, including a non-integer multiple and a different aspect
    cart->display.window_width  = 1000;
    cart->display.window_height = 800;
    DTR_ASSERT(dtr_cart_validate(cart));
    DTR_ASSERT_EQ_INT(cart->display.window_width, 1000);
    DTR_ASSERT_EQ_INT(cart->display.window_height, 800);

    // A size derived from the aspect ratio stays within the limit too
    cart->display.width         = 64;
    cart->display.height        = 640;
    cart->display.window_width  = CONSOLE_MAX_WINDOW_SIZE;
    cart->display.window_height = 0;
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->display.window_width, CONSOLE_MAX_WINDOW_SIZE);
    DTR_ASSERT_EQ_INT(cart->display.window_height, CONSOLE_MAX_WINDOW_SIZE);
    cart->display.width  = 320;
    cart->display.height = 180;

    // Out of range: reset to the default and report it
    cart->display.window_width  = -1;
    cart->display.window_height = CONSOLE_MAX_WINDOW_SIZE + 1;
    DTR_ASSERT(!dtr_cart_validate(cart));
    DTR_ASSERT_EQ_INT(cart->display.window_width, 320 * CONSOLE_WINDOW_SCALE);
    DTR_ASSERT_EQ_INT(cart->display.window_height, 180 * CONSOLE_WINDOW_SCALE);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Validate — FPS upper bound
// ------------------------------------------------------------------

static void test_cart_validate_clamp_fps_upper(void)
{
    dtr_cart_t *cart;

    cart             = dtr_cart_create();
    cart->timing.fps = 999;
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->timing.fps, CONSOLE_FPS);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Validate — ups clamped
// ------------------------------------------------------------------

static void test_cart_validate_clamp_ups_lower(void)
{
    dtr_cart_t *cart;

    cart             = dtr_cart_create();
    cart->timing.ups = 1;
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->timing.ups, 15);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_cart_validate_clamp_ups_upper(void)
{
    dtr_cart_t *cart;

    cart             = dtr_cart_create();
    cart->timing.ups = 999;
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->timing.ups, 240);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Validate — runtime limits
// ------------------------------------------------------------------

static void test_cart_validate_clamp_runtime(void)
{
    dtr_cart_t *cart;
    uint32_t    max_mem;
    uint32_t    max_stack;

    cart = dtr_cart_create();

    max_mem   = (uint32_t)CONSOLE_JS_MEM_MB * 1024u * 1024u;
    max_stack = (uint32_t)CONSOLE_JS_STACK_KB * 1024u;

    // Exceed limits
    cart->runtime.mem_limit   = max_mem + 1;
    cart->runtime.stack_limit = max_stack + 1;
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->runtime.mem_limit, max_mem);
    DTR_ASSERT_EQ_INT(cart->runtime.stack_limit, max_stack);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Parse — runtime overrides
// ------------------------------------------------------------------

static void test_cart_parse_runtime(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"runtime\": {"
                       "    \"memoryLimitMB\": 32,"
                       "    \"stackLimitKB\": 256"
                       "  }"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(cart->runtime.mem_limit, 32u * 1024u * 1024u);
    DTR_ASSERT_EQ_INT(cart->runtime.stack_limit, 256u * 1024u);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Parse — synth sound and music files
// ------------------------------------------------------------------

static void test_cart_parse_sfx_music(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"audio\": {\"sfx\": \"sfx.json\", \"music\": \"music.json\"}"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    DTR_ASSERT(strcmp(cart->synth_sfx_path, "sfx.json") == 0);
    DTR_ASSERT(strcmp(cart->synth_music_path, "music.json") == 0);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Parse — code path and maps
// ------------------------------------------------------------------

static void test_cart_parse_code_maps(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"code\": \"main.js\","
                       "  \"maps\": [\"level1.json\", \"level2.json\"]"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    DTR_ASSERT(strcmp(cart->code_path, "main.js") == 0);
    DTR_ASSERT_EQ_INT(cart->map_count, 2);
    DTR_ASSERT(strcmp(cart->map_paths[0], "level1.json") == 0);
    DTR_ASSERT(strcmp(cart->map_paths[1], "level2.json") == 0);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// startMap gives the file of the map in use at start; the first is, unless it is one of maps
static void test_cart_parse_start_map(void)
{
    static const struct {
        const char *json;
        int32_t     slot;
    } cases[] = {
        {"{\"maps\": [\"a.json\", \"b.json\", \"c.json\"], \"startMap\": \"b.json\"}", 1},
        {"{\"startMap\": \"c.json\", \"maps\": [\"a.json\", \"b.json\", \"c.json\"]}", 2},
        {"{\"maps\": [\"a.json\", \"b.json\"], \"startMap\": \"a.json\"}", 0},
        {"{\"maps\": [\"a.json\", \"b.json\"]}", 0},
        {"{\"maps\": [\"a.json\", \"b.json\"], \"startMap\": \"gone.json\"}", 0},
        {"{\"maps\": [\"a.json\", \"b.json\"], \"startMap\": 1}", 0},
        {"{\"maps\": [\"a.json\", 5], \"startMap\": \"\"}", 0},
        {"{\"startMap\": \"a.json\"}", 0},
    };

    for (size_t idx = 0; idx < sizeof(cases) / sizeof(cases[0]); ++idx) {
        dtr_cart_t *cart;

        cart = dtr_cart_create();
        prv_setup();
        DTR_ASSERT(dtr_cart_parse(cart, s_ctx, cases[idx].json, strlen(cases[idx].json)));
        DTR_ASSERT_EQ_INT(cart->current_map, cases[idx].slot);
        prv_teardown();
        dtr_cart_destroy(cart);
    }
    DTR_PASS();
}

static void test_cart_parse_fonts(void)
{
    dtr_cart_t *cart;
    char        json[1024];
    size_t      len;

    cart = dtr_cart_create();
    prv_setup();
    // What is not a path is no file: its place in the list is kept
    (void)SDL_strlcpy(json, "{\"fonts\": [\"fonts/talk.json\", 5, \"big.json\"]}", sizeof(json));
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, json, strlen(json)));
    DTR_ASSERT_EQ_INT(cart->font_count, 3);
    DTR_ASSERT_EQ_STR(cart->font_paths[0], "fonts/talk.json");
    DTR_ASSERT_EQ_STR(cart->font_paths[1], "");
    DTR_ASSERT_EQ_STR(cart->font_paths[2], "big.json");
    // A cart.json read again may have none
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, "{}", 2));
    DTR_ASSERT_EQ_INT(cart->font_count, 0);
    (void)SDL_strlcpy(json, "{\"fonts\": \"talk.json\"}", sizeof(json));
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, json, strlen(json)));
    DTR_ASSERT_EQ_INT(cart->font_count, 0);

    // More than there can be
    len = (size_t)snprintf(json, sizeof(json), "{\"fonts\": [");
    for (int32_t idx = 0; idx < CONSOLE_MAX_FONTS + 3; ++idx) {
        len += (size_t)snprintf(
            json + len, sizeof(json) - len, "%s\"%d.json\"", idx > 0 ? "," : "", (int)idx);
    }
    (void)snprintf(json + len, sizeof(json) - len, "]}");
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, json, strlen(json)));
    DTR_ASSERT_EQ_INT(cart->font_count, CONSOLE_MAX_FONTS);
    DTR_ASSERT_EQ_STR(cart->font_paths[CONSOLE_MAX_FONTS - 1], "15.json");
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_cart_parse_sprites(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"sprites\": {"
                       "    \"tileW\": 16,"
                       "    \"tileH\": 16"
                       "  }"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(cart->sprites.tile_w, 16);
    DTR_ASSERT_EQ_INT(cart->sprites.tile_h, 16);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Destroy null safety
// ------------------------------------------------------------------

static void test_cart_destroy_null(void)
{
    dtr_cart_destroy(NULL);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Edge case: extremely large display dimensions are clamped
// ------------------------------------------------------------------

static void test_cart_parse_huge_display(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"display\": {"
                       "    \"width\": 99999,"
                       "    \"height\": 99999,"
                       "    \"windowWidth\": 99999"
                       "  }"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    // Validate should clamp these back to defaults
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->display.width, CONSOLE_FB_WIDTH);
    DTR_ASSERT_EQ_INT(cart->display.height, CONSOLE_FB_HEIGHT);
    DTR_ASSERT_EQ_INT(cart->display.window_width, CONSOLE_FB_WIDTH * CONSOLE_WINDOW_SCALE);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Edge case: negative values in numeric fields
// ------------------------------------------------------------------

static void test_cart_parse_negative_values(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"display\": { \"width\": -1, \"height\": -100 },"
                       "  \"timing\": { \"fps\": -5 },"
                       "  \"audio\": { \"channels\": -10, \"frequency\": -1 }"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    // All should be clamped by validate
    dtr_cart_validate(cart);
    DTR_ASSERT(cart->display.width >= 64);
    DTR_ASSERT(cart->display.height >= 64);
    DTR_ASSERT(cart->timing.fps >= 15);
    DTR_ASSERT(cart->audio.enabled);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Edge case: huge runtime memory limit is clamped
// ------------------------------------------------------------------

static void test_cart_parse_huge_runtime(void)
{
    dtr_cart_t *cart;
    bool        ok;
    uint32_t    max_mem;
    uint32_t    max_stack;
    const char *json = "{"
                       "  \"runtime\": {"
                       "    \"memoryLimitMB\": 99999,"
                       "    \"stackLimitKB\": 99999"
                       "  }"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    dtr_cart_validate(cart);
    max_mem   = (uint32_t)CONSOLE_JS_MEM_MB * 1024u * 1024u;
    max_stack = (uint32_t)CONSOLE_JS_STACK_KB * 1024u;
    DTR_ASSERT(cart->runtime.mem_limit <= max_mem);
    DTR_ASSERT(cart->runtime.stack_limit <= max_stack);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

static void test_cart_parse_runtime_limit_wrap(void)
{
    dtr_cart_t *cart;
    const char *json = "{"
                       "  \"runtime\": {"
                       "    \"memoryLimitMB\": 4096,"
                       "    \"stackLimitKB\": 4194304"
                       "  }"
                       "}";

    // 4096 MB and 4194304 KB are exactly 2^32 bytes: they must not wrap to 0
    cart = dtr_cart_create();
    prv_setup();
    DTR_ASSERT(dtr_cart_parse(cart, s_ctx, json, strlen(json)));
    dtr_cart_validate(cart);
    DTR_ASSERT_EQ_INT(cart->runtime.mem_limit, (uint32_t)CONSOLE_JS_MEM_MB * 1024u * 1024u);
    DTR_ASSERT_EQ_INT(cart->runtime.stack_limit, (uint32_t)CONSOLE_JS_STACK_KB * 1024u);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Edge case: empty string fields
// ------------------------------------------------------------------

static void test_cart_parse_empty_strings(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"title\": \"\", \"author\": \"\","
                       "  \"code\": \"\","
                       "  \"audio\": {\"sfx\": \"\", \"music\": \"\"},"
                       "  \"maps\": []"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(cart->synth_sfx_path[0], '\0');
    DTR_ASSERT_EQ_INT(cart->synth_music_path[0], '\0');
    DTR_ASSERT_EQ_INT(cart->map_count, 0);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Edge case: unknown top-level keys are safely ignored
// ------------------------------------------------------------------

static void test_cart_parse_unknown_keys(void)
{
    dtr_cart_t *cart;
    bool        ok;
    const char *json = "{"
                       "  \"unknown_key\": 42,"
                       "  \"another\": { \"nested\": true },"
                       "  \"display\": { \"width\": 256 }"
                       "}";

    cart = dtr_cart_create();
    prv_setup();
    ok = dtr_cart_parse(cart, s_ctx, json, strlen(json));
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(cart->display.width, 256);
    prv_teardown();
    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Persist round-trip — dslots and KV survive save/load
// ------------------------------------------------------------------

static void test_cart_persist_title_cannot_escape_pref_dir(void)
{
    dtr_cart_t *cart;
    char       *safe_dir;
    char        safe_file[1024];

    /*
     * "../" in the title must not move the save file out of dithr's folder:
     * the title becomes the single folder "_._dithr_test_escape".
     */
    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "../dithr_test_escape", sizeof(cart->meta.title));
    dtr_cart_dset(cart, 0, 1.0);
    DTR_ASSERT(dtr_cart_persist_save(cart));
    dtr_cart_destroy(cart);

    safe_dir = dtr_cart_save_root("_._dithr_test_escape-0000000000000000", true);
    DTR_ASSERT_NOT_NULL(safe_dir);
    SDL_snprintf(safe_file, sizeof(safe_file), "%ssave.json", safe_dir);
    DTR_ASSERT(SDL_GetPathInfo(safe_file, NULL));
    SDL_RemovePath(safe_file);
    SDL_RemovePath(safe_dir);
    SDL_free(safe_dir);

    DTR_PASS();
}

static void test_cart_persist_escapes_values(void)
{
    dtr_cart_t *cart;
    char       *dir;
    char        file[1024];
    const char *tricky = "{\"a\":\"b\\c\"}\nline2\t\x01"
                         "end";

    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_persist_escape", sizeof(cart->meta.title));
    dtr_cart_save(cart, "json", tricky);
    dtr_cart_save(cart, "quote\"key", "plain");
    dtr_cart_dset(cart, 0, NAN);
    dtr_cart_dset(cart, 1, INFINITY);
    dtr_cart_dset(cart, 2, 7.5);
    DTR_ASSERT(dtr_cart_persist_save(cart));
    dtr_cart_destroy(cart);

    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_persist_escape", sizeof(cart->meta.title));
    DTR_ASSERT(dtr_cart_persist_load(cart));
    DTR_ASSERT_NOT_NULL(dtr_cart_load_key(cart, "json"));
    DTR_ASSERT_EQ_STR(dtr_cart_load_key(cart, "json"), tricky);
    DTR_ASSERT_NOT_NULL(dtr_cart_load_key(cart, "quote\"key"));
    DTR_ASSERT_EQ_STR(dtr_cart_load_key(cart, "quote\"key"), "plain");
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 0), 0.0, 0.001);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 1), 0.0, 0.001);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 2), 7.5, 0.001);
    dtr_cart_destroy(cart);

    dir = dtr_cart_save_root("dithr_test_persist_escape-0000000000000000", true);
    DTR_ASSERT_NOT_NULL(dir);
    SDL_snprintf(file, sizeof(file), "%ssave.json", dir);
    SDL_RemovePath(file);
    SDL_RemovePath(dir);
    SDL_free(dir);
    DTR_PASS();
}

static void test_cart_persist_truncates_utf8_on_boundary(void)
{
    dtr_cart_t *cart;
    char       *dir;
    char        file[1024];
    char        long_key[160];
    const char *loaded;

    // Two-byte characters, longer than the key buffer (64)
    long_key[0] = '\0';
    for (int i = 0; i < 40; ++i) {
        SDL_strlcat(long_key, "\xC3\xA9", sizeof(long_key));
    }

    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_persist_utf8", sizeof(cart->meta.title));
    dtr_cart_save(cart, "name", "x");
    dtr_cart_save(cart, long_key, "v");
    dtr_cart_dset(cart, 3, 42.0);
    DTR_ASSERT(dtr_cart_persist_save(cart));
    dtr_cart_destroy(cart);

    // A cut in the middle of a character would make save.json invalid and
    // drop every entry on load
    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_persist_utf8", sizeof(cart->meta.title));
    DTR_ASSERT(dtr_cart_persist_load(cart));
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 3), 42.0, 0.001);
    DTR_ASSERT_EQ_STR(dtr_cart_load_key(cart, "name"), "x");
    DTR_ASSERT_EQ_INT(cart->kv_count, 2);
    DTR_ASSERT(SDL_strlen(cart->kv_keys[1]) % 2 == 0);
    // The full long key still finds its truncated entry
    loaded = dtr_cart_load_key(cart, long_key);
    DTR_ASSERT_NOT_NULL(loaded);
    DTR_ASSERT_EQ_STR(loaded, "v");
    dtr_cart_save(cart, long_key, "w");
    DTR_ASSERT_EQ_INT(cart->kv_count, 2);
    dtr_cart_destroy(cart);

    dir = dtr_cart_save_root("dithr_test_persist_utf8-0000000000000000", true);
    DTR_ASSERT_NOT_NULL(dir);
    SDL_snprintf(file, sizeof(file), "%ssave.json", dir);
    SDL_RemovePath(file);
    SDL_RemovePath(dir);
    SDL_free(dir);
    DTR_PASS();
}

static void test_cart_save_long_value_refused(void)
{
    dtr_cart_t *cart;
    char       *fits;
    char       *over;
    size_t      most;

    most = (size_t)DTR_CART_VAL_LEN - 1;
    fits = SDL_malloc(most + 2);
    over = SDL_malloc(most + 2);
    DTR_ASSERT_NOT_NULL(fits);
    DTR_ASSERT_NOT_NULL(over);
    SDL_memset(fits, 'a', most);
    fits[most] = '\0';
    SDL_memset(over, 'b', most + 1);
    over[most + 1] = '\0';

    cart = dtr_cart_create();

    // The longest value is kept whole
    DTR_ASSERT_EQ_INT(dtr_cart_save(cart, "state", fits), DTR_CART_SAVE_CHANGED);
    DTR_ASSERT_EQ_INT((int)SDL_strlen(dtr_cart_load_key(cart, "state")), (int)most);

    // One byte more is refused, and the value before it stays
    DTR_ASSERT_EQ_INT(dtr_cart_save(cart, "state", over), DTR_CART_SAVE_TOO_LONG);
    DTR_ASSERT_EQ_STR(dtr_cart_load_key(cart, "state"), fits);

    // A new key with a value too long is not added
    DTR_ASSERT_EQ_INT(dtr_cart_save(cart, "other", over), DTR_CART_SAVE_TOO_LONG);
    DTR_ASSERT(!dtr_cart_has_key(cart, "other"));
    DTR_ASSERT_EQ_INT(cart->kv_count, 1);

    dtr_cart_destroy(cart);
    SDL_free(fits);
    SDL_free(over);
    DTR_PASS();
}

static void test_cart_persist_load_cuts_long_value(void)
{
    dtr_cart_t *cart;
    char       *dir;
    char        file[1024];
    char       *json;
    size_t      cap;
    size_t      pos;
    const char *loaded;

    // A save.json edited by hand, with a value of 2500 two-byte characters
    cap  = 6000;
    json = SDL_malloc(cap);
    DTR_ASSERT_NOT_NULL(json);
    pos = (size_t)SDL_snprintf(json, cap, "{\"dslots\":[],\"kv\":{\"long\":\"");
    for (int i = 0; i < 2500; ++i) {
        json[pos++] = (char)0xC3;
        json[pos++] = (char)0xA9;
    }
    SDL_strlcpy(json + pos, "\"}}", cap - pos);

    dir = dtr_cart_save_root("dithr_test_persist_cut-0000000000000000", true);
    DTR_ASSERT_NOT_NULL(dir);
    SDL_snprintf(file, sizeof(file), "%ssave.json", dir);
    DTR_ASSERT(SDL_SaveFile(file, json, SDL_strlen(json)));

    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_persist_cut", sizeof(cart->meta.title));
    DTR_ASSERT(dtr_cart_persist_load(cart));
    loaded = dtr_cart_load_key(cart, "long");
    DTR_ASSERT_NOT_NULL(loaded);
    // Cut between characters, to fit
    DTR_ASSERT(SDL_strlen(loaded) < DTR_CART_VAL_LEN);
    DTR_ASSERT(SDL_strlen(loaded) > DTR_CART_VAL_LEN - 3);
    DTR_ASSERT(SDL_strlen(loaded) % 2 == 0);
    dtr_cart_destroy(cart);

    SDL_RemovePath(file);
    SDL_RemovePath(dir);
    SDL_free(dir);
    SDL_free(json);
    DTR_PASS();
}

static void test_cart_persist_round_trip(void)
{
    dtr_cart_t *cart;
    dtr_cart_t *cart2;
    bool        ok;

    // Save cart with data
    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_persist", sizeof(cart->meta.title));

    dtr_cart_dset(cart, 0, 42.5);
    dtr_cart_dset(cart, 63, -100.0);
    dtr_cart_save(cart, "score", "9999");
    dtr_cart_save(cart, "name", "test");

    ok = dtr_cart_persist_save(cart);
    DTR_ASSERT(ok);
    dtr_cart_destroy(cart);

    // Load into a fresh cart
    cart2 = dtr_cart_create();
    SDL_strlcpy(cart2->meta.title, "dithr_test_persist", sizeof(cart2->meta.title));

    ok = dtr_cart_persist_load(cart2);
    DTR_ASSERT(ok);

    // Verify dslots restored
    DTR_ASSERT_NEAR(dtr_cart_dget(cart2, 0), 42.5, 0.001);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart2, 63), -100.0, 0.001);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart2, 1), 0.0, 0.001);

    // Verify KV restored
    DTR_ASSERT(dtr_cart_has_key(cart2, "score"));
    DTR_ASSERT_EQ_STR(dtr_cart_load_key(cart2, "score"), "9999");
    DTR_ASSERT(dtr_cart_has_key(cart2, "name"));
    DTR_ASSERT_EQ_STR(dtr_cart_load_key(cart2, "name"), "test");

    dtr_cart_destroy(cart2);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Persist — empty data round-trip
// ------------------------------------------------------------------

static void test_cart_persist_empty(void)
{
    dtr_cart_t *cart;
    dtr_cart_t *cart2;
    bool        ok;

    // Save cart with no data at all
    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_empty", sizeof(cart->meta.title));

    ok = dtr_cart_persist_save(cart);
    DTR_ASSERT(ok);
    dtr_cart_destroy(cart);

    // Load into fresh cart
    cart2 = dtr_cart_create();
    SDL_strlcpy(cart2->meta.title, "dithr_test_empty", sizeof(cart2->meta.title));

    ok = dtr_cart_persist_load(cart2);
    DTR_ASSERT(ok);

    // All slots should still be zero
    for (int32_t i = 0; i < DTR_CART_MAX_DSLOTS; ++i) {
        DTR_ASSERT_NEAR(dtr_cart_dget(cart2, i), 0.0, 0.001);
    }
    DTR_ASSERT_EQ_INT(cart2->kv_count, 0);

    dtr_cart_destroy(cart2);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Persist load — missing file returns true (not an error)
// ------------------------------------------------------------------

static void test_cart_persist_load_missing(void)
{
    dtr_cart_t *cart;
    bool        ok;

    cart = dtr_cart_create();
    // Use a title that has no save file
    SDL_strlcpy(cart->meta.title, "dithr_test_nosuchgame_xyz", sizeof(cart->meta.title));

    ok = dtr_cart_persist_load(cart);
    // Missing file is not an error
    DTR_ASSERT(ok);

    dtr_cart_destroy(cart);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Persist — overwrite existing save
// ------------------------------------------------------------------

static void test_cart_persist_overwrite(void)
{
    dtr_cart_t *cart;
    dtr_cart_t *cart2;
    bool        ok;

    // First save
    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_overwrite", sizeof(cart->meta.title));
    dtr_cart_dset(cart, 0, 1.0);
    ok = dtr_cart_persist_save(cart);
    DTR_ASSERT(ok);
    dtr_cart_destroy(cart);

    // Overwrite with different data
    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_overwrite", sizeof(cart->meta.title));
    dtr_cart_dset(cart, 0, 999.0);
    dtr_cart_save(cart, "key", "val");
    ok = dtr_cart_persist_save(cart);
    DTR_ASSERT(ok);
    dtr_cart_destroy(cart);

    // Load and verify latest data
    cart2 = dtr_cart_create();
    SDL_strlcpy(cart2->meta.title, "dithr_test_overwrite", sizeof(cart2->meta.title));
    ok = dtr_cart_persist_load(cart2);
    DTR_ASSERT(ok);
    DTR_ASSERT_NEAR(dtr_cart_dget(cart2, 0), 999.0, 0.001);
    DTR_ASSERT(dtr_cart_has_key(cart2, "key"));
    DTR_ASSERT_EQ_STR(dtr_cart_load_key(cart2, "key"), "val");

    dtr_cart_destroy(cart2);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Persist — saves are kept by where the cart came from, not its title
// ------------------------------------------------------------------

static void test_cart_persist_keyed_by_origin(void)
{
    dtr_cart_t *cart;
    dtr_cart_t *other;
    char        folder[256];
    char       *dir;
    char        file[1024];

    // The title, then the origin's FNV-1a hash
    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_origin", sizeof(cart->meta.title));
    dtr_cart_save_folder(cart, folder, sizeof(folder));
    DTR_ASSERT_EQ_STR(folder, "dithr_test_origin-0000000000000000");
    dtr_cart_set_origin(cart, "");
    dtr_cart_save_folder(cart, folder, sizeof(folder));
    DTR_ASSERT_EQ_STR(folder, "dithr_test_origin-cbf29ce484222325");
    dtr_cart_set_origin(cart, "/games/a/cart.json");
    dtr_cart_save_folder(cart, folder, sizeof(folder));
    DTR_ASSERT_EQ_STR(folder, "dithr_test_origin-0431135276d28808");
    dtr_cart_save(cart, "who", "a");
    DTR_ASSERT(dtr_cart_persist_save(cart));

    // Another cart with the same title, from elsewhere, sees nothing of it
    other = dtr_cart_create();
    SDL_strlcpy(other->meta.title, "dithr_test_origin", sizeof(other->meta.title));
    dtr_cart_set_origin(other, "/games/b/cart.json");
    DTR_ASSERT(dtr_cart_persist_load(other));
    DTR_ASSERT(!dtr_cart_has_key(other, "who"));
    dtr_cart_destroy(other);

    // ...while the same cart, from the same place, does
    other = dtr_cart_create();
    SDL_strlcpy(other->meta.title, "dithr_test_origin", sizeof(other->meta.title));
    dtr_cart_set_origin(other, "/games/a/cart.json");
    DTR_ASSERT(dtr_cart_persist_load(other));
    DTR_ASSERT_EQ_STR(dtr_cart_load_key(other, "who"), "a");
    dtr_cart_destroy(other);

    // Parsing cart.json clears it
    dtr_cart_defaults(cart);
    DTR_ASSERT(cart->origin == 0);
    dtr_cart_destroy(cart);

    dir = dtr_cart_save_root("dithr_test_origin-0431135276d28808", true);
    DTR_ASSERT_NOT_NULL(dir);
    SDL_snprintf(file, sizeof(file), "%ssave.json", dir);
    SDL_RemovePath(file);
    SDL_RemovePath(dir);
    SDL_free(dir);
    // Loading made no folder for the cart that saved nothing
    dir = dtr_cart_save_root("dithr_test_origin-5275a8b9f599fb55", false);
    DTR_ASSERT_NOT_NULL(dir);
    DTR_ASSERT(!SDL_GetPathInfo(dir, NULL));
    SDL_free(dir);
    DTR_PASS();
}

/** Remove every file in \p dir, then the folder. */
static void prv_remove_dir(const char *dir)
{
    int    count = 0;
    char **files = SDL_GlobDirectory(dir, NULL, 0, &count);
    char   path[1100];

    for (int32_t idx = 0; files != NULL && idx < count; ++idx) {
        SDL_snprintf(path, sizeof(path), "%s%s", dir, files[idx]);
        (void)SDL_RemovePath(path);
    }
    SDL_free(files);
    (void)SDL_RemovePath(dir);
}

/** Count the files in \p dir whose name starts with \p prefix. */
static int32_t prv_count_prefixed(const char *dir, const char *prefix)
{
    int     count = 0;
    char  **files = SDL_GlobDirectory(dir, NULL, 0, &count);
    int32_t found = 0;

    for (int32_t idx = 0; files != NULL && idx < count; ++idx) {
        if (SDL_strncmp(files[idx], prefix, SDL_strlen(prefix)) == 0) {
            ++found;
        }
    }
    SDL_free(files);
    return found;
}

// A save that would not load is kept beside the new one, and the write leaves no temporary file
static void test_cart_persist_keeps_damaged_save(void)
{
    dtr_cart_t *cart;
    char       *dir;
    char        file[1100];
    char       *text;
    size_t      len;

    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_damaged_save", sizeof(cart->meta.title));
    dtr_cart_dset(cart, 0, 1.0);
    DTR_ASSERT(dtr_cart_persist_save(cart));
    dtr_cart_destroy(cart);

    dir = dtr_cart_save_root("dithr_test_damaged_save-0000000000000000", true);
    DTR_ASSERT_NOT_NULL(dir);
    SDL_snprintf(file, sizeof(file), "%ssave.json", dir);
    DTR_ASSERT_EQ_INT(prv_count_prefixed(dir, "save.json.tmp"), 0);

    // Cut off mid-write, say
    DTR_ASSERT(SDL_SaveFile(file, "{\"dslots\":[1,2", 14));
    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_damaged_save", sizeof(cart->meta.title));
    DTR_ASSERT(!dtr_cart_persist_load(cart));
    DTR_ASSERT(cart->save_load_failed);

    // Nothing changed, nothing written: the file is still the one the player has
    DTR_ASSERT(dtr_cart_persist_flush(cart));
    text = (char *)SDL_LoadFile(file, &len);
    DTR_ASSERT_NOT_NULL(text);
    DTR_ASSERT_EQ_INT((long long)len, 14);
    SDL_free(text);
    DTR_ASSERT_EQ_INT(prv_count_prefixed(dir, "save.json.damaged"), 0);

    // The cart saves: the damaged file goes aside, whole
    dtr_cart_dset(cart, 0, 5.0);
    DTR_ASSERT(dtr_cart_persist_save(cart));
    DTR_ASSERT(!cart->save_load_failed);
    DTR_ASSERT_EQ_INT(prv_count_prefixed(dir, "save.json.damaged"), 1);
    DTR_ASSERT_EQ_INT(prv_count_prefixed(dir, "save.json.tmp"), 0);
    dtr_cart_destroy(cart);

    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_damaged_save", sizeof(cart->meta.title));
    DTR_ASSERT(dtr_cart_persist_load(cart));
    DTR_ASSERT_NEAR(dtr_cart_dget(cart, 0), 5.0, 0.001);
    dtr_cart_destroy(cart);

    prv_remove_dir(dir);
    SDL_free(dir);
    DTR_PASS();
}

// A write that fails is not tried again each frame, but once more as the cart closes
static void test_cart_persist_retries_failed_write_at_close(void)
{
    dtr_cart_t *cart;
    char       *dir;
    char        file[1100];
    char        inner[1200];

    dir = dtr_cart_save_root("dithr_test_retry_save-0000000000000000", true);
    DTR_ASSERT_NOT_NULL(dir);
    SDL_snprintf(file, sizeof(file), "%ssave.json", dir);
    SDL_snprintf(inner, sizeof(inner), "%ssave.json/keep", dir);

    // A folder in the save file's place: nothing can be written over it
    DTR_ASSERT(SDL_CreateDirectory(file));
    DTR_ASSERT(SDL_SaveFile(inner, "x", 1));

    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_retry_save", sizeof(cart->meta.title));
    dtr_cart_dset(cart, 0, 7.0);
    cart->save_dirty = true;
    DTR_ASSERT(!dtr_cart_persist_flush(cart));
    DTR_ASSERT(!cart->save_dirty);
    DTR_ASSERT(cart->save_unwritten);
    // The next frame has nothing to write
    DTR_ASSERT(dtr_cart_persist_flush(cart));
    DTR_ASSERT(cart->save_unwritten);

    // The way is clear by the time the cart closes
    DTR_ASSERT(SDL_RemovePath(inner));
    DTR_ASSERT(SDL_RemovePath(file));
    DTR_ASSERT(dtr_cart_persist_close(cart));
    DTR_ASSERT(!cart->save_unwritten);
    // Written once: closing again has nothing to do
    DTR_ASSERT(SDL_RemovePath(file));
    DTR_ASSERT(dtr_cart_persist_close(cart));
    DTR_ASSERT(!SDL_GetPathInfo(file, NULL));
    dtr_cart_destroy(cart);

    prv_remove_dir(dir);
    SDL_free(dir);
    DTR_PASS();
}

// DITHR_SAVE_DIR moves the saves out of the user's settings folder
static void test_cart_save_root_follows_env(void)
{
    SDL_PathInfo info;
    const char  *was;
    char         before[1024];
    char        *dir;

    was = SDL_getenv_unsafe("DITHR_SAVE_DIR");
    SDL_strlcpy(before, was != NULL ? was : "", sizeof(before));

    DTR_ASSERT(SDL_setenv_unsafe("DITHR_SAVE_DIR", "dithr_test_moved", 1) == 0);
    dir = dtr_cart_save_root("abc-0000000000000000", true);
    DTR_ASSERT_NOT_NULL(dir);
    DTR_ASSERT_EQ_STR(dir, "dithr_test_moved/abc-0000000000000000/");
    DTR_ASSERT(SDL_GetPathInfo(dir, &info));
    DTR_ASSERT(info.type == SDL_PATHTYPE_DIRECTORY);
    (void)SDL_RemovePath("dithr_test_moved/abc-0000000000000000");
    (void)SDL_RemovePath("dithr_test_moved");
    SDL_free(dir);

    DTR_ASSERT(SDL_setenv_unsafe("DITHR_SAVE_DIR", before, 1) == 0);
    DTR_PASS();
}

// A cart that is opened and never saves leaves no folder: the first write makes it
static void test_cart_save_folder_made_by_first_write(void)
{
    SDL_PathInfo info;
    dtr_cart_t  *cart;
    char        *dir;
    char         file[1100];

    dir = dtr_cart_save_root("dithr_test_no_folder-0000000000000000", false);
    DTR_ASSERT_NOT_NULL(dir);
    SDL_snprintf(file, sizeof(file), "%ssave.json", dir);
    (void)SDL_RemovePath(file);
    (void)SDL_RemovePath(dir);

    cart = dtr_cart_create();
    SDL_strlcpy(cart->meta.title, "dithr_test_no_folder", sizeof(cart->meta.title));
    DTR_ASSERT(dtr_cart_persist_load(cart));
    DTR_ASSERT(!cart->save_load_failed);
    DTR_ASSERT(!SDL_GetPathInfo(dir, NULL));

    // Closing a cart that changed nothing writes nothing
    dtr_cart_persist_close(cart);
    DTR_ASSERT(!SDL_GetPathInfo(dir, NULL));

    dtr_cart_dset(cart, 0, 7.0);
    DTR_ASSERT(dtr_cart_persist_save(cart));
    DTR_ASSERT(SDL_GetPathInfo(dir, &info));
    DTR_ASSERT(info.type == SDL_PATHTYPE_DIRECTORY);
    DTR_ASSERT(SDL_GetPathInfo(file, NULL));
    dtr_cart_destroy(cart);

    (void)SDL_RemovePath(file);
    (void)SDL_RemovePath(dir);
    SDL_free(dir);
    DTR_PASS();
}

/*
 * Without DITHR_SAVE_DIR the folder is where SDL_GetPrefPath("dithr", folder) puts
 * it, so saves made by earlier versions are still found. Asking SDL makes the
 * folder, in the user's own settings folder: it is removed again.
 */
static void test_cart_save_root_is_the_pref_path(void)
{
    const char *name = "dithr_test_pref_path-0000000000000000";
    const char *was;
    char        before[1024];
    char       *dir;
    char       *pref;

    was = SDL_getenv_unsafe("DITHR_SAVE_DIR");
    SDL_strlcpy(before, was != NULL ? was : "", sizeof(before));
    DTR_ASSERT(SDL_setenv_unsafe("DITHR_SAVE_DIR", "", 1) == 0);

    dir = dtr_cart_save_root(name, false);
    DTR_ASSERT_NOT_NULL(dir);
    // This folder is not in the build folder: one left by a run that stopped early goes first
    (void)SDL_RemovePath(dir);
    DTR_ASSERT(!SDL_GetPathInfo(dir, NULL));

    pref = SDL_GetPrefPath("dithr", name);
    DTR_ASSERT_NOT_NULL(pref);
    DTR_ASSERT_EQ_STR(dir, pref);
    (void)SDL_RemovePath(pref);
    DTR_ASSERT(!SDL_GetPathInfo(dir, NULL));

    // Asked to make it, it is there
    SDL_free(dir);
    dir = dtr_cart_save_root(name, true);
    DTR_ASSERT_NOT_NULL(dir);
    DTR_ASSERT_EQ_STR(dir, pref);
    DTR_ASSERT(SDL_GetPathInfo(dir, NULL));
    (void)SDL_RemovePath(dir);
    SDL_free(dir);
    SDL_free(pref);

    DTR_ASSERT(SDL_setenv_unsafe("DITHR_SAVE_DIR", before, 1) == 0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_cart");
    dtr_test_use_save_dir();

    DTR_RUN_TEST(test_cart_defaults);
    DTR_RUN_TEST(test_cart_parse_minimal);
    DTR_RUN_TEST(test_cart_parse_display);
    DTR_RUN_TEST(test_cart_parse_scale_mode);
    DTR_RUN_TEST(test_cart_parse_meta);
    DTR_RUN_TEST(test_cart_parse_input);
    DTR_RUN_TEST(test_cart_parse_input_old_name);
    DTR_RUN_TEST(test_cart_parse_input_most_actions);
    DTR_RUN_TEST(test_cart_parse_invalid_json);
    DTR_RUN_TEST(test_cart_validate_defaults);
    DTR_RUN_TEST(test_cart_validate_clamp_width);
    DTR_RUN_TEST(test_cart_validate_clamp_fps);
    DTR_RUN_TEST(test_cart_validate_clamp_tile);
    DTR_RUN_TEST(test_cart_dset_dget);
    DTR_RUN_TEST(test_cart_dset_dget_out_of_range);
    DTR_RUN_TEST(test_cart_kv_save_load);
    DTR_RUN_TEST(test_cart_kv_delete);
    DTR_RUN_TEST(test_cart_kv_max_keys);
    DTR_RUN_TEST(test_cart_persist_limits);
    DTR_RUN_TEST(test_cart_validate_clamp_height);
    DTR_RUN_TEST(test_cart_validate_screen_size);
    DTR_RUN_TEST(test_cart_json_is_never_the_editor);
    DTR_RUN_TEST(test_cart_parse_timing);
    DTR_RUN_TEST(test_cart_parse_audio);
    DTR_RUN_TEST(test_cart_parse_palette);
    DTR_RUN_TEST(test_cart_validate_window_size);
    DTR_RUN_TEST(test_cart_validate_clamp_fps_upper);
    DTR_RUN_TEST(test_cart_validate_clamp_ups_lower);
    DTR_RUN_TEST(test_cart_validate_clamp_ups_upper);
    DTR_RUN_TEST(test_cart_validate_clamp_runtime);
    DTR_RUN_TEST(test_cart_parse_runtime);
    DTR_RUN_TEST(test_cart_parse_sfx_music);
    DTR_RUN_TEST(test_cart_parse_code_maps);
    DTR_RUN_TEST(test_cart_parse_start_map);
    DTR_RUN_TEST(test_cart_parse_fonts);
    DTR_RUN_TEST(test_cart_parse_sprites);
    DTR_RUN_TEST(test_cart_destroy_null);
    DTR_RUN_TEST(test_cart_parse_huge_display);
    DTR_RUN_TEST(test_cart_parse_negative_values);
    DTR_RUN_TEST(test_cart_parse_huge_runtime);
    DTR_RUN_TEST(test_cart_parse_runtime_limit_wrap);
    DTR_RUN_TEST(test_cart_parse_empty_strings);
    DTR_RUN_TEST(test_cart_parse_unknown_keys);
    DTR_RUN_TEST(test_cart_persist_title_cannot_escape_pref_dir);
    DTR_RUN_TEST(test_cart_persist_escapes_values);
    DTR_RUN_TEST(test_cart_persist_truncates_utf8_on_boundary);
    DTR_RUN_TEST(test_cart_save_long_value_refused);
    DTR_RUN_TEST(test_cart_persist_load_cuts_long_value);
    DTR_RUN_TEST(test_cart_persist_round_trip);
    DTR_RUN_TEST(test_cart_persist_empty);
    DTR_RUN_TEST(test_cart_persist_load_missing);
    DTR_RUN_TEST(test_cart_persist_keeps_damaged_save);
    DTR_RUN_TEST(test_cart_persist_retries_failed_write_at_close);
    DTR_RUN_TEST(test_cart_save_root_follows_env);
    DTR_RUN_TEST(test_cart_save_folder_made_by_first_write);
    DTR_RUN_TEST(test_cart_save_root_is_the_pref_path);
    DTR_RUN_TEST(test_cart_persist_keyed_by_origin);
    DTR_RUN_TEST(test_cart_persist_overwrite);

    DTR_TEST_END();
}
