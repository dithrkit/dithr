/**
 * \file            test_limits.c
 * \brief           Tests for the loader and runtime limits of a console
 *
 * A script that never returns, a path too long for the console's buffers,
 * and maps that hold more tile data than the budget allows.
 */

#include "cart.h"
#include "console.h"
#include "event.h"
#include "runtime.h"
#include "synth.h"
#include "test_harness.h"
#include "test_save_dir.h"

#include <SDL3/SDL.h>

static void prv_save_text(const char *path, const char *text)
{
    DTR_ASSERT(SDL_SaveFile(path, text, SDL_strlen(text)));
}

// ------------------------------------------------------------------
// A callback that never returns ends in the error state
// ------------------------------------------------------------------

static void test_stuck_update_shows_error(void)
{
    dtr_console_t *con;
    uint64_t       start;
    uint64_t       took;

    prv_save_text("test_limits_stuck.json", "{\"code\":\"test_limits_stuck.js\"}");
    prv_save_text("test_limits_stuck.js", "globalThis._update = () => { for (;;) {} };");

    con = dtr_console_create("test_limits_stuck.json");
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    DTR_ASSERT(!con->runtime->error_active);

    // A short budget so the test does not wait the default 5 seconds
    dtr_runtime_set_time_budget(con->runtime, 150);
    start = SDL_GetTicks();
    dtr_console_iterate(con);
    took = SDL_GetTicks() - start;

    DTR_ASSERT(con->runtime->error_active);
    DTR_ASSERT(SDL_strstr(con->runtime->error_msg, "without returning") != NULL);
    DTR_ASSERT(took < 4000);

    // The next frame draws the error screen and returns at once
    start = SDL_GetTicks();
    dtr_console_iterate(con);
    DTR_ASSERT(SDL_GetTicks() - start < 1000);

    dtr_console_destroy(con);
    (void)SDL_RemovePath("test_limits_stuck.json");
    (void)SDL_RemovePath("test_limits_stuck.js");
    DTR_PASS();
}

// ------------------------------------------------------------------
// An event handler that never returns ends in the error state too
// ------------------------------------------------------------------

static void test_stuck_event_handler_shows_error(void)
{
    dtr_console_t *con;
    JSValue        val;
    const char    *code = "evt.on('limits:ping', () => { for (;;) {} });";
    uint64_t       start;

    prv_save_text("test_limits_evt.json", "{\"code\":\"test_limits_evt.js\"}");
    prv_save_text("test_limits_evt.js", "globalThis._update = () => {};");

    con = dtr_console_create("test_limits_evt.json");
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    dtr_runtime_set_time_budget(con->runtime, 150);

    val = JS_Eval(con->runtime->ctx, code, SDL_strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    JS_FreeValue(con->runtime->ctx, val);
    dtr_event_emit(con->events, "limits:ping", JS_UNDEFINED);

    // The bus is flushed at the start of the frame
    start = SDL_GetTicks();
    dtr_console_iterate(con);
    DTR_ASSERT(SDL_GetTicks() - start < 4000);
    DTR_ASSERT(con->runtime->error_active);
    DTR_ASSERT(SDL_strstr(con->runtime->error_msg, "without returning") != NULL);

    dtr_console_destroy(con);
    (void)SDL_RemovePath("test_limits_evt.json");
    (void)SDL_RemovePath("test_limits_evt.js");
    DTR_PASS();
}

// ------------------------------------------------------------------
// The limit also holds where no script line is running
// ------------------------------------------------------------------

/**
 * \brief           Run one frame of a cart whose code is \p code, under a short limit
 * \return          The console, for the test to look at and destroy
 */
static dtr_console_t *prv_run_frame(const char *code, uint32_t budget_ms, uint64_t *took)
{
    dtr_console_t *con;
    uint64_t       start;

    prv_save_text("test_limits_cart.json", "{\"code\":\"test_limits_cart.js\"}");
    prv_save_text("test_limits_cart.js", code);
    con = dtr_console_create("test_limits_cart.json");
    DTR_ASSERT_NOT_NULL(con);
    con->running = true;
    DTR_ASSERT(!con->runtime->error_active);
    dtr_runtime_set_time_budget(con->runtime, budget_ms);
    start = SDL_GetTicks();
    dtr_console_iterate(con);
    *took = SDL_GetTicks() - start;
    (void)SDL_RemovePath("test_limits_cart.json");
    (void)SDL_RemovePath("test_limits_cart.js");
    return con;
}

/** A global number of the cart's, or -1 */
static int32_t prv_global_int(dtr_console_t *con, const char *name)
{
    JSContext *ctx    = con->runtime->ctx;
    JSValue    global = JS_GetGlobalObject(ctx);
    JSValue    val    = JS_GetPropertyStr(ctx, global, name);
    int32_t    out    = -1;

    if (JS_ToInt32(ctx, &out, val) != 0) {
        out = -1;
    }
    JS_FreeValue(ctx, val);
    JS_FreeValue(ctx, global);
    return out;
}

/** \p code's value in \p con as a whole number, or -999 when it throws */
static int32_t prv_eval_int(dtr_console_t *con, const char *code)
{
    JSContext *ctx = con->runtime->ctx;
    JSValue    val = JS_Eval(ctx, code, SDL_strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    int32_t    out = -999;

    if (JS_IsException(val)) {
        JS_FreeValue(ctx, JS_GetException(ctx));
    } else if (JS_ToInt32(ctx, &out, val) != 0) {
        out = -999;
    }
    JS_FreeValue(ctx, val);
    return out;
}

// Reading a thrown value runs its toString and getters: they are stopped too
static void test_stuck_error_text_is_stopped(void)
{
    static const char *const CARTS[] = {
        "globalThis._update = () => { throw { toString() { for (;;) {} } }; };",
        "globalThis._update = () => { const e = new Error('boom');"
        " Object.defineProperty(e, 'stack', { get() { for (;;) {} } }); throw e; };",
        "globalThis._update = () => { const e = new Error('boom');"
        " Object.defineProperty(e, 'lineNumber', { get() { for (;;) {} } }); throw e; };",
        "Error.prototype.toString = () => { for (;;) {} };"
        "globalThis._update = () => { throw new Error('boom'); };",
        // After the limit stopped the callback itself
        "Error.prototype.toString = () => { for (;;) {} };"
        "globalThis._update = () => { for (;;) {} };",
        // The callback's name is a getter: looking it up runs the cart's code
        "Object.defineProperty(globalThis, '_update', { get() { for (;;) {} } });",
        "Object.defineProperty(globalThis, '_draw', { get() { throw new Error('no draw'); } });",
    };
    dtr_console_t *con;
    uint64_t       took;

    for (size_t idx = 0; idx < sizeof(CARTS) / sizeof(CARTS[0]); ++idx) {
        con = prv_run_frame(CARTS[idx], 150, &took);
        DTR_ASSERT(con->runtime->error_active);
        DTR_ASSERT(con->runtime->error_msg[0] != '\0');
        DTR_ASSERT(took < 3000);
        // Nothing is left pending for the next call into the script
        DTR_ASSERT(!JS_HasException(con->runtime->ctx));
        DTR_ASSERT(con->runtime->deadline_ms == 0);
        dtr_console_destroy(con);
    }

    // An ordinary error still reads as it did, with its stack
    con = prv_run_frame("globalThis._update = () => { throw new Error('boom'); };", 150, &took);
    DTR_ASSERT(con->runtime->error_active);
    DTR_ASSERT(SDL_strstr(con->runtime->error_msg, "Error: boom") != NULL);
    DTR_ASSERT(SDL_strstr(con->runtime->error_msg, "\n") != NULL);
    dtr_console_destroy(con);

    // A thrown object with a getter that throws is still an error with its message
    con = prv_run_frame("globalThis._update = () => { throw { toString() { return 'mine'; },"
                        " get stack() { throw new Error('no'); } }; };",
                        150,
                        &took);
    DTR_ASSERT(con->runtime->error_active);
    DTR_ASSERT(SDL_strstr(con->runtime->error_msg, "mine") != NULL);
    DTR_ASSERT(!JS_HasException(con->runtime->ctx));
    dtr_console_destroy(con);
    DTR_PASS();
}

// A burst of particles is no larger than the pool, whatever count says
static void test_particle_burst_is_bounded(void)
{
    dtr_console_t *con;
    uint64_t       took;

    con = prv_run_frame("globalThis.first = -1; globalThis.second = -1;"
                        "globalThis._update = () => {"
                        "  first = particles.emit({ count: 2147483647, life: 100, spread: 1 });"
                        "  second = particles.emit({ count: 300000000, life: 100 }); };",
                        2000,
                        &took);
    DTR_ASSERT(!con->runtime->error_active);
    DTR_ASSERT(took < 1500);
    // The first burst filled the pool; the second made none
    DTR_ASSERT_EQ_INT(prv_global_int(con, "first"), CONSOLE_MAX_PARTICLES);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "second"), 0);
    dtr_console_destroy(con);
    DTR_PASS();
}

// One sprBatch call over a huge array is stopped by the limit, and no catch takes it
static void test_sprite_batch_is_stopped(void)
{
    dtr_console_t *con;
    uint64_t       took;

    // One call that would take minutes: stopped part way, before it returns
    con = prv_run_frame("globalThis.caught = 0; globalThis.calls = 0;"
                        "gfx.sheetCreate(512, 512, 512, 512);"
                        "for (let y = 0; y < 512; y += 7) gfx.sset(y, y, 3);"
                        "const batch = new Int32Array(5 * 400000);"
                        "globalThis._draw = () => {"
                        "  try { for (;;) { gfx.sprBatch(batch); calls++; } }"
                        "  catch (e) { caught = 1; } };",
                        200,
                        &took);
    DTR_ASSERT(con->runtime->error_active);
    DTR_ASSERT(SDL_strstr(con->runtime->error_msg, "without returning") != NULL);
    DTR_ASSERT(took < 4000);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "caught"), 0);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "calls"), 0);
    dtr_console_destroy(con);

    /*
     * A loop of small batches: the script between two calls is too short for
     * QuickJS to look at the limit more than once in thousands of them, so
     * each call looks itself
     */
    con = prv_run_frame("gfx.sheetCreate(512, 512, 512, 512);"
                        "for (let y = 0; y < 512; y += 7) gfx.sset(y, y, 3);"
                        "const batch = new Int32Array(5 * 2048);"
                        "globalThis._draw = () => { for (;;) gfx.sprBatch(batch); };",
                        200,
                        &took);
    DTR_ASSERT(con->runtime->error_active);
    DTR_ASSERT(SDL_strstr(con->runtime->error_msg, "without returning") != NULL);
    DTR_ASSERT(took < 4000);
    dtr_console_destroy(con);
    DTR_PASS();
}

// What an event handler throws is logged and gone, whatever its toString does
static void test_event_error_leaves_nothing_pending(void)
{
    dtr_console_t *con;
    uint64_t       took;

    con = prv_run_frame("evt.on('boom', () => { throw { toString() { throw 'STALE'; } }; });"
                        "evt.emit('boom');"
                        "globalThis._update = () => {};",
                        2000,
                        &took);
    DTR_ASSERT(!con->runtime->error_active);
    DTR_ASSERT(!JS_HasException(con->runtime->ctx));
    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// A binding that carries on after the cart's code threw inside it
// ------------------------------------------------------------------

/*
 * The limit stops a valueOf or a getter that never returns, but the binding
 * that called it reads a default and returns: a loop of such calls must end.
 */
static void test_stuck_argument_is_stopped(void)
{
    static const char *const CARTS[] = {
        "globalThis._update = () => {"
        "  for (;;) gfx.pset({ valueOf() { for (;;) {} } }, 0, 0);"
        "};",
        "globalThis._update = () => {"
        "  for (;;) ui.press('a', { get x() { for (;;) {} }, y: 0, w: 1, h: 1 });"
        "};",
        "globalThis._update = () => {"
        "  for (;;) { try { math.flr({ valueOf() { for (;;) {} } }); } catch (err) {} }"
        "};",
        // The binding goes on to another argument, which throws what a catch can take
        "globalThis._update = () => {"
        "  for (;;) {"
        "    try {"
        "      ui.press({ toString() { throw 1; } }, { x: 0, y: 0, w: 1, h: 1 },"
        "               { valueOf() { for (;;) {} } });"
        "    } catch (err) {}"
        "  }"
        "};",
    };

    for (size_t idx = 0; idx < SDL_arraysize(CARTS); ++idx) {
        dtr_console_t *con;
        uint64_t       took;

        con = prv_run_frame(CARTS[idx], 150, &took);
        DTR_ASSERT(con->runtime->error_active);
        DTR_ASSERT(SDL_strstr(con->runtime->error_msg, "without returning") != NULL);
        DTR_ASSERT(took < 4000);
        dtr_console_destroy(con);
    }
    DTR_PASS();
}

/** What an argument threw inside one binding does not come out of a later one */
static void test_binding_leaves_no_exception(void)
{
    dtr_console_t *con;
    uint64_t       took;

    con = prv_run_frame("globalThis._update = () => {"
                        "  const bad = { valueOf() { throw new Error('old'); } };"
                        "  ui.press('a', { x: bad, y: 0, w: 1, h: 1 });"
                        "  globalThis.left = mus.set(0, 5) === false ? 1 : 0;"
                        "};",
                        2000,
                        &took);
    DTR_ASSERT(!con->runtime->error_active);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "left"), 1);
    DTR_ASSERT(!JS_HasException(con->runtime->ctx));
    dtr_console_destroy(con);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Paths that do not fit are refused, not cut short
// ------------------------------------------------------------------

static void test_long_cart_path_refused(void)
{
    char path[700];

    SDL_memset(path, 'a', sizeof(path));
    path[sizeof(path) - 1] = '\0';
    SDL_memcpy(path + sizeof(path) - 6, ".json", 6);
    DTR_ASSERT_NULL(dtr_console_open(path, NULL));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Maps: one console's tile data has a budget
// ------------------------------------------------------------------

#define LAYER "{\"type\":\"tilelayer\"}"

static void test_map_list_over_budget(void)
{
    dtr_console_t *con;

    prv_save_text("test_limits_maps.json",
                  "{\"maps\":[\"test_limits_big.json\",\"test_limits_big.json\","
                  "\"test_limits_rest.json\",\"test_limits_small.json\"]}");
    // 16 layers of 1024 x 1024 tiles are the whole budget; no data: they start empty
    prv_save_text("test_limits_big.json",
                  "{\"width\":1024,\"height\":1024,\"layers\":[" LAYER "," LAYER "," LAYER "," LAYER
                  "," LAYER "," LAYER "]}");
    prv_save_text("test_limits_rest.json",
                  "{\"width\":1024,\"height\":1024,\"layers\":[" LAYER "," LAYER "," LAYER "," LAYER
                  "]}");
    prv_save_text("test_limits_small.json", "{\"width\":1,\"height\":1,\"layers\":[" LAYER "]}");

    con = dtr_console_create("test_limits_maps.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_NOT_NULL(con->cart->maps[0]);
    DTR_ASSERT_NOT_NULL(con->cart->maps[1]);
    DTR_ASSERT_NOT_NULL(con->cart->maps[2]);
    DTR_ASSERT_EQ_INT((long long)dtr_cart_map_tile_bytes(con->cart, -1),
                      (long long)DTR_MAP_TILE_BUDGET);
    // One more map would go over the budget
    DTR_ASSERT_NULL(con->cart->maps[3]);
    dtr_console_destroy(con);

    // A map larger than one can be, or with more layers, is refused
    prv_save_text("test_limits_maps.json",
                  "{\"maps\":[\"test_limits_big.json\",\"test_limits_rest.json\"]}");
    prv_save_text("test_limits_big.json", "{\"width\":1025,\"height\":1,\"layers\":[" LAYER "]}");
    prv_save_text("test_limits_rest.json",
                  "{\"width\":1,\"height\":1,\"layers\":[" LAYER "," LAYER "," LAYER "," LAYER
                  "," LAYER "," LAYER "," LAYER "]}");
    con = dtr_console_create("test_limits_maps.json");
    DTR_ASSERT_NOT_NULL(con);
    DTR_ASSERT_NULL(con->cart->maps[0]);
    DTR_ASSERT_NULL(con->cart->maps[1]);
    DTR_ASSERT_EQ_INT((long long)dtr_cart_map_tile_bytes(con->cart, -1), 0);
    dtr_console_destroy(con);

    (void)SDL_RemovePath("test_limits_maps.json");
    (void)SDL_RemovePath("test_limits_big.json");
    (void)SDL_RemovePath("test_limits_rest.json");
    (void)SDL_RemovePath("test_limits_small.json");
    DTR_PASS();
}

// ------------------------------------------------------------------
// sys.usage: how much of each limit the game uses, and the most it has
// ------------------------------------------------------------------

/** The limits that nothing counts, by the names sys.limit takes */
static void prv_check_fixed_limits(dtr_console_t *con)
{
    const struct {
        const char *name;
        int32_t     value;
    } LIMITS[] = {
        {"fbWidth", con->fb_width},
        {"fbHeight", con->fb_height},
        {"paletteSize", CONSOLE_PALETTE_SIZE},
        {"maxSprites", CONSOLE_MAX_SPRITES},
        {"maxMaps", CONSOLE_MAX_MAPS},
        {"maxMapSize", CONSOLE_MAX_MAP_SIZE},
        {"maxMapLayers", CONSOLE_MAX_MAP_LAYERS},
        {"maxMapObjects", CONSOLE_MAX_MAP_OBJECTS},
        {"maxFonts", CONSOLE_MAX_FONTS},
        {"maxFontSize", CONSOLE_MAX_FONT_SIZE},
        {"maxChannels", DTR_SYNTH_CHANNELS},
        {"jsStackKB", CONSOLE_JS_STACK_KB},
    };

    for (size_t idx = 0; idx < sizeof(LIMITS) / sizeof(LIMITS[0]); ++idx) {
        char code[64];

        SDL_snprintf(code, sizeof(code), "sys.limit('%s')", LIMITS[idx].name);
        DTR_ASSERT_EQ_INT(prv_eval_int(con, code), LIMITS[idx].value);
    }
    // The names of 0.14
    DTR_ASSERT_EQ_INT(
        prv_eval_int(con,
                     "['fb_width', 'palette_size', 'max_sprites', 'js_heap_mb', 'targetFps']"
                     ".every((name) => sys.limit(name) === undefined) ? 1 : 0"),
        1);
}

/** A cart that uses a little of each pool, and its names cleared of other runs */
static const char *const USES_A_LITTLE =
    "for (let i = 0; i < 70; i++) cart.delete('u' + i); cart.delete('kept');"
    "tween.start(0, 1, 100); tween.start(0, 1, 100); tween.start(0, 1, 100);"
    "particles.emit({ count: 5, life: 100 });"
    "cart.save('u0', 'abcdefghij'); cart.save('u1', 'ab');"
    "globalThis._draw = () => {"
    "  gfx.dlBegin(); for (let i = 0; i < 7; i++) gfx.dlSpr(0, 0, 0, 0); gfx.dlEnd(); };";

static void test_usage_counts_what_runs(void)
{
    dtr_console_t *con;
    uint64_t       took;

    con = prv_run_frame(USES_A_LITTLE, 2000, &took);
    DTR_ASSERT(!con->runtime->error_active);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "(u => u.now * 1000 + u.most)(sys.usage('maxDrawCmds'))"),
                      7007);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxDrawCmds').limit"), 4096);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "(u => u.now * 1000 + u.most)(sys.usage('maxTweens'))"),
                      3003);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxTweens').limit"), CONSOLE_MAX_TWEENS);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "(u => u.now * 1000 + u.most)(sys.usage('maxParticles'))"),
                      5005);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxParticles').limit"), CONSOLE_MAX_PARTICLES);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveKeys').now"),
                      (int32_t)con->cart->kv_count);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveKeys').limit"), DTR_CART_MAX_KV);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveValue').now"), 10);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveValue').limit"), DTR_CART_VAL_LEN - 1);
    // Memory in MiB, of the cart's runtime.memoryLimitMB
    DTR_ASSERT_EQ_INT(
        prv_eval_int(con, "(u => u.now > 0 && u.now < u.limit ? 1 : 0)(sys.usage('jsHeapMB'))"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('jsHeapMB').limit"), CONSOLE_JS_MEM_MB);

    // A shorter value next: the longest is measured again
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "cart.save('u0', 'abc') ? 1 : 0"), 1);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "(u => u.now * 1000 + u.most)(sys.usage('maxSaveValue'))"),
                      3010);

    // Names it does not count, and sys.limit for the same names
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSprites') === undefined ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage() === undefined ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.limit('maxDrawCmds')"), 4096);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.limit('maxTweens')"), CONSOLE_MAX_TWEENS);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.limit('maxParticles')"), CONSOLE_MAX_PARTICLES);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.limit('maxSaveKeys')"), DTR_CART_MAX_KV);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.limit('maxSaveValue')"), DTR_CART_VAL_LEN - 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.limit('jsHeapMB')"), CONSOLE_JS_HEAP_MB);
    prv_check_fixed_limits(con);

    DTR_ASSERT_EQ_INT(prv_eval_int(con, "for (let i = 0; i < 70; i++) cart.delete('u' + i); 0"), 0);
    dtr_console_destroy(con);
    DTR_PASS();
}

/** A cart that asks each pool for more than it holds */
static const char *const ASKS_TOO_MUCH =
    "for (let i = 0; i < 70; i++) cart.delete('u' + i); cart.delete('kept');"
    "for (let i = 0; i < 257; i++) tween.start(0, 1, 100);"
    "particles.emit({ count: 2000, life: 100 }); particles.emit({ x: 1, life: 100 });"
    "for (let i = 0; i < 70; i++) cart.save('u' + i, 'x');"
    "cart.save('u0', 'y'.repeat(5000));"
    "globalThis._draw = () => {"
    "  gfx.dlBegin(); for (let i = 0; i < 4100; i++) gfx.dlSpr(0, 0, 0, 0); gfx.dlEnd(); };";

static void test_usage_most_passes_refused_limits(void)
{
    dtr_console_t *con;
    uint64_t       took;

    con = prv_run_frame(ASKS_TOO_MUCH, 2000, &took);
    DTR_ASSERT(!con->runtime->error_active);
    // The most is what was asked for; now is what the pool holds
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxDrawCmds').most"), 4100);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "(u => u.now * 1000 + u.most)(sys.usage('maxTweens'))"),
                      256257);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxParticles').now"), CONSOLE_MAX_PARTICLES);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxParticles').most"), 2000);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveKeys').now"), DTR_CART_MAX_KV);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveKeys').most"), DTR_CART_MAX_KV + 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveValue').now"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveValue').most"), 5000);

    // Fewer later: now comes down, the most stays
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "tween.cancelAll(), 0"), 0);
    dtr_console_iterate(con);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "(u => u.now * 1000 + u.most)(sys.usage('maxTweens'))"),
                      257);

    DTR_ASSERT_EQ_INT(prv_eval_int(con, "for (let i = 0; i < 70; i++) cart.delete('u' + i); 0"), 0);
    dtr_console_destroy(con);
    DTR_PASS();
}

// Finished tweens keep their slots, but run no more: they are not counted
static void test_usage_counts_running_tweens(void)
{
    dtr_console_t *con;
    uint64_t       took;

    // A short tween every other frame, ticked as a game ticks them: one runs at once
    con = prv_run_frame("globalThis._update = () => { tween.update(0.1);"
                        "  if (sys.frame() % 2 === 0) tween.start(0, 1, 0.05); };",
                        2000,
                        &took);
    for (int32_t frame = 0; frame < 40; ++frame) {
        dtr_console_iterate(con);
    }
    DTR_ASSERT(!con->runtime->error_active);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxTweens').most"), 1);
    dtr_console_destroy(con);

    // A sequence or a group refused for want of room goes past the limit, by its steps
    con = prv_run_frame("globalThis.steps = (n) => Array.from({ length: n },"
                        "  () => ({ from: 0, to: 1, dur: 100 }));"
                        "for (let i = 0; i < 250; i++) tween.start(0, 1, 100);"
                        "globalThis.seq = tween.sequence(steps(7)).id;"
                        "globalThis._update = () => {};",
                        2000,
                        &took);
    DTR_ASSERT_EQ_INT(prv_global_int(con, "seq"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxTweens').most"), 257);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "tween.parallel(steps(8)).id"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxTweens').most"), 258);
    // One with room is no refusal
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "tween.sequence(steps(2)).id !== -1 ? 1 : 0"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxTweens').most"), 258);
    dtr_console_destroy(con);
    DTR_PASS();
}

// A value the game saved before it started is measured on its first frame
static void test_usage_counts_saved_values(void)
{
    dtr_console_t *con;
    uint64_t       took;

    con = prv_run_frame(
        "cart.save('kept', 'k'.repeat(300)); globalThis._update = () => {};", 2000, &took);
    dtr_console_destroy(con);
    con = prv_run_frame("globalThis._update = () => {};", 2000, &took);
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage('maxSaveValue').most"), 300);
    // A name that throws to be read is an exception, not an answer
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "sys.usage({ toString() { throw 1; } }), 7"), -999);
    DTR_ASSERT(!JS_HasException(con->runtime->ctx));
    DTR_ASSERT_EQ_INT(prv_eval_int(con, "cart.delete('kept'), cart.has('kept') ? 0 : 1"), 1);
    dtr_console_destroy(con);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("limits");
    dtr_test_use_save_dir();

    if (!SDL_Init(SDL_INIT_VIDEO | SDL_INIT_AUDIO)) {
        fprintf(stderr, "  SKIP SDL_Init failed (no dummy drivers?): %s\n", SDL_GetError());
        DTR_TEST_END();
    }

    DTR_RUN_TEST(test_stuck_update_shows_error);
    DTR_RUN_TEST(test_stuck_event_handler_shows_error);
    DTR_RUN_TEST(test_stuck_error_text_is_stopped);
    DTR_RUN_TEST(test_particle_burst_is_bounded);
    DTR_RUN_TEST(test_sprite_batch_is_stopped);
    DTR_RUN_TEST(test_event_error_leaves_nothing_pending);
    DTR_RUN_TEST(test_stuck_argument_is_stopped);
    DTR_RUN_TEST(test_binding_leaves_no_exception);
    DTR_RUN_TEST(test_long_cart_path_refused);
    DTR_RUN_TEST(test_map_list_over_budget);
    DTR_RUN_TEST(test_usage_counts_what_runs);
    DTR_RUN_TEST(test_usage_most_passes_refused_limits);
    DTR_RUN_TEST(test_usage_counts_running_tweens);
    DTR_RUN_TEST(test_usage_counts_saved_values);

    SDL_Quit();
    DTR_TEST_END();
}
