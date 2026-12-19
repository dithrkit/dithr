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

    SDL_Quit();
    DTR_TEST_END();
}
