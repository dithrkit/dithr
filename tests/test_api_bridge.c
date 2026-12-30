/**
 * \file            test_api_bridge.c
 * \brief           Unit tests for JS API bridge functions (math, key, evt,
 *                  input, col, pad, mouse, touch, tween, sys, cart)
 *
 * Creates a minimal console stub + runtime, registers individual API
 * namespaces, and exercises them via JS_Eval.
 */

#include "api/api_common.h"
#include "audio.h"
#include "cart.h"
#include "event.h"
#include "gamepad.h"
#include "graphics.h"
#include "host.h"
#include "input.h"
#include "mouse.h"
#include "particles.h"
#include "runtime.h"
#include "test_harness.h"
#include "test_save_dir.h"
#include "touch.h"

#include <SDL3/SDL.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

#if !defined(_WIN32)
#include <unistd.h>
#endif

// ==================================================================
// Test console stub
// ==================================================================

// A number macro as a string, to put in a script
#define PRV_STR(x)  #x
#define PRV_XSTR(x) PRV_STR(x)

typedef struct test_ctx {
    dtr_console_t  con;
    dtr_runtime_t *rt;
} test_ctx_t;

static test_ctx_t *prv_setup(void)
{
    test_ctx_t *tc;

    tc = DTR_CALLOC(1, sizeof(test_ctx_t));
    DTR_ASSERT(tc != NULL);

    // Deterministic RNG seed
    tc->con.rng_state = 42;

    // Framebuffer dimensions (needed by sys.width/height and touch)
    tc->con.fb_width   = CONSOLE_FB_WIDTH;
    tc->con.fb_height  = CONSOLE_FB_HEIGHT;
    tc->con.target_fps = CONSOLE_TARGET_FPS;

    // Create subsystems needed by APIs under test
    tc->con.keys     = dtr_key_create();
    tc->con.mouse    = dtr_mouse_create();
    tc->con.gamepads = dtr_gamepad_create();
    tc->con.input    = dtr_input_create();
    tc->con.touch    = dtr_touch_create(tc->con.fb_width, tc->con.fb_height);
    tc->con.cart     = dtr_cart_create();
    tc->con.synth    = dtr_synth_store_create();

    DTR_ASSERT(tc->con.keys != NULL);
    DTR_ASSERT(tc->con.mouse != NULL);
    DTR_ASSERT(tc->con.gamepads != NULL);
    DTR_ASSERT(tc->con.input != NULL);
    DTR_ASSERT(tc->con.touch != NULL);
    DTR_ASSERT(tc->con.cart != NULL);
    DTR_ASSERT(tc->con.synth != NULL);

    /*
     * Create runtime — sets JS_SetContextOpaque(ctx, &tc->con).
     * Use a generous JS stack size (2 MB) so AppleClang ASan/UBSan, which
     * inflates C frames substantially, doesn't trip the JS engine's
     * stack-size guard during nested calls like tween.sequence().
     */
    tc->rt = dtr_runtime_create(&tc->con, 8, 2048);
    DTR_ASSERT(tc->rt != NULL);

    // Event bus needs the JSContext
    tc->con.events = dtr_event_create(tc->rt->ctx);
    DTR_ASSERT(tc->con.events != NULL);

    return tc;
}

/** Release the synth's voices, as before the audio device they are bound to closes */
static void prv_release_synth(test_ctx_t *tc)
{
    dtr_synth_store_destroy(tc->con.synth);
    tc->con.synth = NULL;
}

static void prv_teardown(test_ctx_t *tc)
{
    /*
     * Drain any pending JS jobs (Promise microtasks like .catch handlers) so
     * they don't leak into runtime destruction and trip GC asserts under
     * macOS ASan/UBSan.
     */
    dtr_runtime_drain_jobs(tc->rt);
    dtr_api_release_runtime(tc->rt);
    dtr_event_destroy(tc->con.events);
    dtr_runtime_destroy(tc->rt);
    dtr_cart_destroy(tc->con.cart);
    DTR_FREE(tc->con.clipboard);
    dtr_synth_store_destroy(tc->con.synth);
    dtr_input_destroy(tc->con.input);
    dtr_gamepad_destroy(tc->con.gamepads);
    dtr_touch_destroy(tc->con.touch);
    dtr_mouse_destroy(tc->con.mouse);
    dtr_key_destroy(tc->con.keys);
    DTR_FREE(tc);
}

/** Register a single API namespace. */
static void prv_register(test_ctx_t *tc, void (*fn)(JSContext *, JSValue))
{
    JSValue global;

    global = JS_GetGlobalObject(tc->rt->ctx);
    fn(tc->rt->ctx, global);
    JS_FreeValue(tc->rt->ctx, global);
}

/** Print a JS exception (message + stack) to stderr for diagnostics. */
static void prv_dump_exception(test_ctx_t *tc, const char *code)
{
    JSValue     exc;
    JSValue     stack;
    const char *msg;
    const char *stk;

    exc = JS_GetException(tc->rt->ctx);
    msg = JS_ToCString(tc->rt->ctx, exc);
    fprintf(stderr, "  EXC in <%s>: %s\n", code, msg ? msg : "(unknown)");
    if (msg) {
        JS_FreeCString(tc->rt->ctx, msg);
    }
    if (JS_IsError(exc)) {
        stack = JS_GetPropertyStr(tc->rt->ctx, exc, "stack");
        if (!JS_IsUndefined(stack)) {
            stk = JS_ToCString(tc->rt->ctx, stack);
            if (stk) {
                fprintf(stderr, "%s", stk);
                JS_FreeCString(tc->rt->ctx, stk);
            }
        }
        JS_FreeValue(tc->rt->ctx, stack);
    }
    JS_FreeValue(tc->rt->ctx, exc);
    fflush(stderr);
}

/** Evaluate JS and return the float64 result. */
static double prv_eval_f64(test_ctx_t *tc, const char *code)
{
    JSValue val;
    double  result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    if (JS_IsException(val)) {
        prv_dump_exception(tc, code);
    }
    DTR_ASSERT(!JS_IsException(val));
    JS_ToFloat64(tc->rt->ctx, &result, val);
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

/** Evaluate JS and return the int32 result. */
static int32_t prv_eval_i32(test_ctx_t *tc, const char *code)
{
    JSValue val;
    int32_t result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    if (JS_IsException(val)) {
        prv_dump_exception(tc, code);
    }
    DTR_ASSERT(!JS_IsException(val));
    JS_ToInt32(tc->rt->ctx, &result, val);
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

/** Evaluate JS and return the bool result. */
static bool prv_eval_bool(test_ctx_t *tc, const char *code)
{
    JSValue val;
    bool    result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    if (JS_IsException(val)) {
        prv_dump_exception(tc, code);
    }
    DTR_ASSERT(!JS_IsException(val));
    result = JS_ToBool(tc->rt->ctx, val) != 0;
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

/** Evaluate JS expecting no exception. */
static void prv_eval_void(test_ctx_t *tc, const char *code)
{
    JSValue val;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    if (JS_IsException(val)) {
        prv_dump_exception(tc, code);
    }
    DTR_ASSERT(!JS_IsException(val));
    JS_FreeValue(tc->rt->ctx, val);
}

// ==================================================================
// Math API tests
// ==================================================================

static void test_math_flr(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.flr(3.7)"), 3.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.flr(-1.2)"), -2.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_ceil(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.ceil(3.1)"), 4.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.ceil(-1.9)"), -1.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_round(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.round(3.5)"), 4.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.round(3.4)"), 3.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_trunc(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.trunc(3.9)"), 3.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.trunc(-3.9)"), -3.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_abs(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.abs(-5)"), 5.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.abs(7)"), 7.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_sign(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.sign(10)"), 1.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.sign(-3)"), -1.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.sign(0)"), 0.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_min_max(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.min(3, 7)"), 3.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.max(3, 7)"), 7.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_mid(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.mid(1, 5, 3)"), 3.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.mid(5, 1, 3)"), 3.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.mid(3, 5, 1)"), 3.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_sqrt_pow(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.sqrt(16)"), 4.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.pow(2, 10)"), 1024.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_trig(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);

    // In radians, and not turned over
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.sin(math.PI / 2)"), 1.0, 1e-9);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.cos(math.PI)"), -1.0, 1e-9);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.tan(math.PI / 4)"), 1.0, 1e-9);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.atan2(1, 0)"), 1.5707963, 1e-6);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.atan2(-1, 0)"), -1.5707963, 1e-6);

    // Each is Math's own, all the way round and past it
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "var same = (a, b) => math.abs(a - b) <= 1e-12 * math.max(1, math.abs(b));"
                      "Array.from({ length: 101 }, (_, at) => (at - 50) / 5).every((x) =>"
                      "  same(math.sin(x), Math.sin(x)) && same(math.cos(x), Math.cos(x)) &&"
                      "  same(math.tan(x), Math.tan(x)) && same(math.atan(x), Math.atan(x)) &&"
                      "  same(math.asin(x / 10), Math.asin(x / 10)) &&"
                      "  same(math.acos(x / 10), Math.acos(x / 10)) &&"
                      "  same(math.atan2(x, 3), Math.atan2(x, 3)) &&"
                      "  same(math.atan2(x, -3), Math.atan2(x, -3)))"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_inverse_trig(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.asin(0)"), 0.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.acos(1)"), 0.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.atan(0)"), 0.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.atan2(0, 1)"), 0.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_lerp(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.lerp(0, 100, 0.5)"), 50.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.lerp(10, 20, 0)"), 10.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.lerp(10, 20, 1)"), 20.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_unlerp(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.unlerp(0, 100, 50)"), 0.5, 0.001);
    // Division by zero returns 0
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.unlerp(5, 5, 5)"), 0.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_remap(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    // remap(50, 0, 100, 0, 1000) = 500
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.remap(50, 0, 100, 0, 1000)"), 500.0, 0.001);
    // remap with zero range returns c
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.remap(5, 5, 5, 10, 20)"), 10.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_clamp(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.clamp(50, 0, 100)"), 50.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.clamp(-10, 0, 100)"), 0.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.clamp(200, 0, 100)"), 100.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_smoothstep(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.smoothstep(0, 1, 0)"), 0.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.smoothstep(0, 1, 1)"), 1.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.smoothstep(0, 1, 0.5)"), 0.5, 0.001);
    // Zero range returns 0
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.smoothstep(5, 5, 5)"), 0.0, 0.001);
    // Clamped outside range
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.smoothstep(0, 1, -1)"), 0.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.smoothstep(0, 1, 2)"), 1.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_pingpong(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.pingpong(0.5, 1)"), 0.5, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.pingpong(1.5, 1)"), 0.5, 0.001);
    // Zero length returns 0
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.pingpong(5, 0)"), 0.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_dist(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.dist(0, 0, 3, 4)"), 5.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.dist(0, 0, 0, 0)"), 0.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_angle(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    // angle(0,0, 1,0) = atan2(0,1) = 0
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.angle(0, 0, 1, 0)"), 0.0, 0.001);

    // It is what cos and sin take: a step along it goes to the other point, whichever way that is
    DTR_ASSERT(prv_eval_bool(tc,
                             "[[7, 3], [-4, 9], [-5, -2], [6, -8], [0, 5], [0, -5], [-5, 0]].every("
                             "  ([x, y]) => {"
                             "    const way = math.angle(1, 2, 1 + x, 2 + y);"
                             "    const far = math.dist(1, 2, 1 + x, 2 + y);"
                             "    return math.abs(math.cos(way) * far - x) < 1e-9 &&"
                             "      math.abs(math.sin(way) * far - y) < 1e-9 &&"
                             "      way === math.atan2(y, x);"
                             "  })"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_rnd(void)
{
    test_ctx_t *tc = prv_setup();
    double      val;

    prv_register(tc, dtr_math_api_register);
    val = prv_eval_f64(tc, "math.rnd(100)");
    DTR_ASSERT(val >= 0.0 && val < 100.0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_rnd_int(void)
{
    test_ctx_t *tc = prv_setup();
    int32_t     val;

    prv_register(tc, dtr_math_api_register);
    val = prv_eval_i32(tc, "math.rndInt(50)");
    DTR_ASSERT(val >= 0 && val < 50);
    // Zero max returns 0
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "math.rndInt(0)"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_rnd_range(void)
{
    test_ctx_t *tc = prv_setup();
    double      val;

    prv_register(tc, dtr_math_api_register);
    val = prv_eval_f64(tc, "math.rndRange(10, 20)");
    DTR_ASSERT(val >= 10.0 && val <= 20.0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_seed(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);

    // Seed then get a value, reseed and get same value
    prv_eval_void(tc, "math.seed(12345)");
    double v1 = prv_eval_f64(tc, "math.rnd(1000)");
    prv_eval_void(tc, "math.seed(12345)");
    double v2 = prv_eval_f64(tc, "math.rnd(1000)");
    DTR_ASSERT_NEAR(v1, v2, 0.001);

    // Seed with 0 should be bumped to 1
    prv_eval_void(tc, "math.seed(0)");
    DTR_ASSERT(tc->con.rng_state == 1);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_constants(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.PI"), 3.14159265, 0.0001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.TAU"), 6.28318530, 0.0001);
    DTR_ASSERT(prv_eval_f64(tc, "math.HUGE") > 1e300);
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Key API tests
// ==================================================================

static void test_key_btn_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_key_api_register);
    DTR_ASSERT(!prv_eval_bool(tc, "key.btn(key.Z)"));
    DTR_ASSERT(!prv_eval_bool(tc, "key.btn(key.SPACE)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_key_btn_after_press(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_key_api_register);
    dtr_key_set(tc->con.keys, DTR_KEY_Z, true);
    DTR_ASSERT(prv_eval_bool(tc, "key.btn(key.Z)"));
    DTR_ASSERT(!prv_eval_bool(tc, "key.btn(key.X)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_key_btnp(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_key_api_register);

    // btnp = current && !previous
    dtr_key_set(tc->con.keys, DTR_KEY_X, true);
    DTR_ASSERT(prv_eval_bool(tc, "key.btnp(key.X)"));

    // After update, previous = true → btnp false
    dtr_key_update(tc->con.keys, 1.0f / 60.0f);
    DTR_ASSERT(!prv_eval_bool(tc, "key.btnp(key.X)"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_key_btnr(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_key_api_register);

    // btnr fires on initial press (current && !previous)
    dtr_key_set(tc->con.keys, DTR_KEY_C, true);
    DTR_ASSERT(prv_eval_bool(tc, "key.btnr(key.C)"));

    // After update, it's no longer a fresh press (unless key-repeat fires)
    dtr_key_update(tc->con.keys, 1.0f / 60.0f);
    DTR_ASSERT(!prv_eval_bool(tc, "key.btnr(key.C)"));

    prv_teardown(tc);
    DTR_PASS();
}

// Every punctuation key dithr.d.ts declares is there, with its name
static void test_key_punctuation(void)
{
    static const char code[] =
        "[key.GRAVE, key.SLASH, key.MINUS, key.EQUALS, key.COMMA, key.PERIOD,"
        " key.SEMICOLON, key.APOSTROPHE, key.BACKSLASH]"
        ".map((k) => key.name(k)).join()";
    test_ctx_t *tc = prv_setup();
    JSValue     val;
    const char *str;

    prv_register(tc, dtr_key_api_register);
    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    str = JS_ToCString(tc->rt->ctx, val);
    DTR_ASSERT_EQ_STR(str, "GRAVE,SLASH,MINUS,EQUALS,COMMA,PERIOD,SEMICOLON,APOSTROPHE,BACKSLASH");
    JS_FreeCString(tc->rt->ctx, str);
    JS_FreeValue(tc->rt->ctx, val);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_key_name(void)
{
    test_ctx_t *tc = prv_setup();
    JSValue     val;
    const char *str;

    prv_register(tc, dtr_key_api_register);
    val = JS_Eval(tc->rt->ctx, "key.name(key.Z)", 15, "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    str = JS_ToCString(tc->rt->ctx, val);
    DTR_ASSERT(str != NULL);
    DTR_ASSERT(strlen(str) > 0);
    JS_FreeCString(tc->rt->ctx, str);
    JS_FreeValue(tc->rt->ctx, val);
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Event API tests
// ==================================================================

static void test_evt_on_emit(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    prv_eval_void(tc, "var _fired = false");
    prv_eval_void(tc, "evt.on('test', function() { _fired = true; })");
    prv_eval_void(tc, "evt.emit('test')");
    dtr_event_flush(tc->con.events);
    DTR_ASSERT(prv_eval_bool(tc, "_fired"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_evt_once(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    prv_eval_void(tc, "var _count = 0");
    prv_eval_void(tc, "evt.once('ping', function() { _count++; })");
    prv_eval_void(tc, "evt.emit('ping')");
    dtr_event_flush(tc->con.events);
    prv_eval_void(tc, "evt.emit('ping')");
    dtr_event_flush(tc->con.events);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_count"), 1);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_evt_off(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    prv_eval_void(tc, "var _count2 = 0");
    prv_eval_void(tc, "var _h = evt.on('foo', function() { _count2++; })");
    prv_eval_void(tc, "evt.emit('foo')");
    dtr_event_flush(tc->con.events);
    prv_eval_void(tc, "evt.off(_h)");
    prv_eval_void(tc, "evt.emit('foo')");
    dtr_event_flush(tc->con.events);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_count2"), 1);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_evt_emit_payload(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    prv_eval_void(tc, "var _payload = null");
    prv_eval_void(tc, "evt.on('data', function(p) { _payload = p; })");
    prv_eval_void(tc, "evt.emit('data', 42)");
    dtr_event_flush(tc->con.events);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_payload"), 42);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_evt_invalid_args(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    // on() with missing callback returns -1
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "evt.on('x')"), -1);
    // on() with non-function returns -1
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "evt.on('x', 42)"), -1);
    // once() with missing callback returns -1
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "evt.once('y')"), -1);
    // emit() with no args — should not crash
    prv_eval_void(tc, "evt.emit()");

    prv_teardown(tc);
    DTR_PASS();
}

/** JS-callable dtr_event_flush, so a handler can trigger a nested flush. */
static JSValue prv_js_flush(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_console_t *con;

    (void)this_val;
    (void)argc;
    (void)argv;
    con = (dtr_console_t *)JS_GetContextOpaque(ctx);
    dtr_event_flush(con->events);
    return JS_UNDEFINED;
}

static void prv_emit_flush(test_ctx_t *tc, const char *code)
{
    prv_eval_void(tc, code);
    dtr_event_flush(tc->con.events);
}

static void test_evt_once_off_self_during_flush(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    prv_eval_void(tc, "var _n = 0; var _h = evt.once('x', function() { _n++; evt.off(_h); })");
    prv_emit_flush(tc, "evt.emit('x')");
    prv_emit_flush(tc, "evt.emit('x')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_n"), 1);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_evt_off_self_during_flush(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    prv_eval_void(tc, "var _n = 0; var _other = 0");
    prv_eval_void(tc, "evt.on('z', function() { _other++; })");
    prv_eval_void(tc, "var _h = evt.on('z', function() { _n++; evt.off(_h); })");
    prv_emit_flush(tc, "evt.emit('z')");
    prv_emit_flush(tc, "evt.emit('z')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_n"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_other"), 2);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_evt_off_next_during_flush(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    // Handlers are linked at the chain head, so the second one runs first
    prv_eval_void(tc, "var _a = 0; var _ha = evt.on('y', function() { _a++; })");
    prv_eval_void(tc, "evt.on('y', function() { evt.off(_ha); })");
    prv_emit_flush(tc, "evt.emit('y')");
    prv_emit_flush(tc, "evt.emit('y')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_a"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_evt_once_reregister_during_flush(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_evt_api_register);
    prv_eval_void(tc,
                  "var _r = 0;"
                  "function _f() { _r++; evt.once('r', _f); }"
                  "evt.once('r', _f);");
    prv_emit_flush(tc, "evt.emit('r')");
    prv_emit_flush(tc, "evt.emit('r')");
    prv_emit_flush(tc, "evt.emit('r')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_r"), 3);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_evt_nested_flush(void)
{
    test_ctx_t *tc = prv_setup();
    JSValue     global;

    prv_register(tc, dtr_evt_api_register);
    global = JS_GetGlobalObject(tc->rt->ctx);
    JS_SetPropertyStr(
        tc->rt->ctx, global, "__flush", JS_NewCFunction(tc->rt->ctx, prv_js_flush, "__flush", 0));
    JS_FreeValue(tc->rt->ctx, global);

    prv_eval_void(tc,
                  "var _g = 0; var _nested = 0;"
                  "evt.on('go', function(p) {"
                  "  _g += p.v;"
                  "  if (!_nested++) { evt.emit('go', { v: 10 }); __flush(); }"
                  "});");
    prv_emit_flush(tc, "evt.emit('go', { v: 1 })");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_g"), 11);
    DTR_ASSERT_EQ_INT(tc->con.events->queue_count, 0);
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Input API tests
// ==================================================================

static void test_input_btn_unmapped(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_input_api_register);
    DTR_ASSERT(!prv_eval_bool(tc, "input.btn('jump')"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_input_map_btn(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_input_api_register);
    prv_register(tc, dtr_key_api_register);

    // Map "jump" to KEY_Z via JS
    prv_eval_void(tc, "input.map('jump', [{type: input.KEY, code: key.Z}])");

    // Not pressed yet
    dtr_input_update(tc->con.input, tc->con.keys, tc->con.gamepads, tc->con.mouse, tc->con.touch);
    DTR_ASSERT(!prv_eval_bool(tc, "input.btn('jump')"));

    // Press Z
    dtr_key_set(tc->con.keys, DTR_KEY_Z, true);
    dtr_input_update(tc->con.input, tc->con.keys, tc->con.gamepads, tc->con.mouse, tc->con.touch);
    DTR_ASSERT(prv_eval_bool(tc, "input.btn('jump')"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_input_btnp(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_input_api_register);

    // Map via C
    {
        dtr_binding_t b = {DTR_BIND_KEY, DTR_KEY_Z, 0.0f};
        dtr_input_map(tc->con.input, "jump", &b, 1);
    }

    dtr_key_set(tc->con.keys, DTR_KEY_Z, true);
    dtr_input_update(tc->con.input, tc->con.keys, tc->con.gamepads, tc->con.mouse, tc->con.touch);
    DTR_ASSERT(prv_eval_bool(tc, "input.btnp('jump')"));

    // Second frame: no longer "just pressed"
    dtr_key_update(tc->con.keys, 1.0f / 60.0f);
    dtr_input_update(tc->con.input, tc->con.keys, tc->con.gamepads, tc->con.mouse, tc->con.touch);
    DTR_ASSERT(!prv_eval_bool(tc, "input.btnp('jump')"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_input_axis(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_input_api_register);

    // No mapping → axis returns 0
    dtr_input_update(tc->con.input, tc->con.keys, tc->con.gamepads, tc->con.mouse, tc->con.touch);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "input.axis('move')"), 0.0, 0.001);

    prv_teardown(tc);
    DTR_PASS();
}

// A stick presses its action past the binding's threshold, 0.5 for one that gives none
static void test_input_axis_threshold(void)
{
    static const struct {
        const char *threshold;
        float       below;
        float       above;
    } cases[] = {
        {"", 0.45f, 0.55f},
        {", threshold: undefined", 0.45f, 0.55f},
        {", threshold: 'far'", 0.45f, 0.55f},
        {", threshold: Symbol()", 0.45f, 0.55f},
        {", threshold: 0.8", 0.75f, 0.85f},
        {", threshold: 0", 0.1f, 0.2f}, // past the dead zone, 0.15: drift does not press it
    };
    test_ctx_t *tc = prv_setup();
    char        code[128];

    prv_register(tc, dtr_input_api_register);
    prv_register(tc, dtr_pad_api_register);
    tc->con.gamepads->pads[0].connected = true;
    for (size_t idx = 0; idx < sizeof(cases) / sizeof(cases[0]); ++idx) {
        float *axis = &tc->con.gamepads->pads[0].axes[DTR_PAD_AXIS_LX];

        snprintf(code,
                 sizeof(code),
                 "input.map('move', [{type: input.PAD_AXIS, code: pad.LX%s}])",
                 cases[idx].threshold);
        prv_eval_void(tc, code);
        *axis = -cases[idx].below;
        dtr_input_update(
            tc->con.input, tc->con.keys, tc->con.gamepads, tc->con.mouse, tc->con.touch);
        DTR_ASSERT(!prv_eval_bool(tc, "input.btn('move')"));
        DTR_ASSERT_NEAR(prv_eval_f64(tc, "input.axis('move')"), 0.0, 0.001);
        *axis = -cases[idx].above;
        dtr_input_update(
            tc->con.input, tc->con.keys, tc->con.gamepads, tc->con.mouse, tc->con.touch);
        DTR_ASSERT(prv_eval_bool(tc, "input.btn('move')"));
        DTR_ASSERT_NEAR(prv_eval_f64(tc, "input.axis('move')"), -cases[idx].above, 0.001);
    }

    prv_teardown(tc);
    DTR_PASS();
}

static void test_input_clear(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_input_api_register);

    // Map, then clear specific action
    prv_eval_void(tc, "input.map('run', [{type: input.KEY, code: 1}])");
    prv_eval_void(tc, "input.clear('run')");

    // Map again, then clear all
    prv_eval_void(tc, "input.map('run', [{type: input.KEY, code: 1}])");
    prv_eval_void(tc, "input.clear()");

    prv_teardown(tc);
    DTR_PASS();
}

/** What an action is set to can be read, and given to input.map as it is */
static void test_input_get(void)
{
    static const dtr_binding_t FROM_CART[] = {
        {DTR_BIND_KEY, DTR_KEY_LEFT, 0.0f},
        {DTR_BIND_PAD_AXIS, DTR_PAD_AXIS_LX, 0.25f},
    };
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_input_api_register);
    prv_register(tc, dtr_key_api_register);
    prv_register(tc, dtr_pad_api_register);

    // As cart.json gives them
    dtr_input_map(tc->con.input, "left", FROM_CART, 2);
    DTR_ASSERT(prv_eval_bool(tc,
                             "JSON.stringify(input.get('left')) === JSON.stringify(["
                             "{ type: input.KEY, code: key.LEFT },"
                             "{ type: input.PAD_AXIS, code: pad.LX, threshold: 0.25 }])"));

    // None for an action with nothing, or that there is not
    DTR_ASSERT(prv_eval_bool(tc, "input.get('jump').length === 0 && input.get().length === 0"));
    prv_eval_void(tc, "input.map('jump', [])");
    DTR_ASSERT(prv_eval_bool(tc, "input.get('jump').length === 0"));

    // Kept as text and set again it is the same, for every type and up to the most there can be
    prv_eval_void(tc,
                  "var all = [input.KEY, input.PAD_BTN, input.PAD_AXIS, input.MOUSE_BTN,"
                  "  input.TOUCH, input.KEY, input.KEY, input.PAD_AXIS]"
                  "  .map((type, code) => ({ type, code }));"
                  "input.map('jump', all);"
                  "var kept = JSON.stringify(input.get('jump'));"
                  "input.map('other', JSON.parse(kept))");
    DTR_ASSERT(prv_eval_bool(tc,
                             "input.get('jump').length === 8 && input.get('jump').every("
                             "(one, at) => one.type === all[at].type && one.code === at &&"
                             "  one.threshold === (one.type === input.PAD_AXIS ? 0.5 : undefined))"
                             " && JSON.stringify(input.get('other')) === kept"));

    // The list is a copy
    prv_eval_void(tc, "input.get('jump').length = 0; input.get('jump')[0].code = 7");
    DTR_ASSERT(prv_eval_bool(tc, "JSON.stringify(input.get('jump')) === kept"));

    // A threshold that JSON can't hold is the default
    prv_eval_void(tc,
                  "input.map('jump', [Infinity, -Infinity, NaN, 1e39, 1n, undefined, 0, 1].map("
                  "  (threshold) => ({ type: input.PAD_AXIS, code: pad.LX, threshold })))");
    DTR_ASSERT(prv_eval_bool(tc,
                             "input.get('jump').map((one) => one.threshold).join() ==="
                             "  '0.5,0.5,0.5,0.5,0.5,0.5,0,1'"));

    prv_eval_void(tc, "input.clear('jump')");
    DTR_ASSERT(prv_eval_bool(tc, "input.get('jump').length === 0"));
    prv_eval_void(tc, "input.clear()");
    DTR_ASSERT(prv_eval_bool(tc, "input.get('other').length === 0"));
    DTR_ASSERT(prv_eval_bool(
        tc, "(() => { try { input.get(Symbol()); return false; } catch { return true; } })()"));
    prv_teardown(tc);
    DTR_PASS();
}

/** What a binding is called, whatever is given for one */
static void test_input_name(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_input_api_register);
    prv_register(tc, dtr_key_api_register);
    prv_register(tc, dtr_pad_api_register);
    prv_eval_void(
        tc,
        "input.map('jump', [{ type: input.KEY, code: key.Z },"
        "  { type: input.PAD_BTN, code: pad.A }, { type: input.PAD_AXIS, code: pad.LX }])");
    DTR_ASSERT(
        prv_eval_bool(tc, "input.get('jump').map(input.name).join() === 'Z,PAD A,LEFT STICK'"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "[undefined, null, 5, 'Z', {}, [], { type: 9, code: 1 },"
                             "  { type: input.KEY, code: NaN }]"
                             "  .every((one) => input.name(one) === 'NONE') &&"
                             "input.name() === 'NONE'"));

    // A member that throws counts as 0, or as the default threshold
    DTR_ASSERT(prv_eval_bool(
        tc,
        "input.name({ get type() { throw new Error('type'); }, code: key.X }) === 'X' &&"
        "input.name({ type: input.KEY, code: Symbol() }) === 'NONE' &&"
        "input.name({ type: input.KEY, code: key.X, threshold: 1n }) === 'X'"));

    // Only objects are bindings
    prv_eval_void(tc,
                  "input.map('jump', [null, 5, 'Z', { get type() { throw 1; } },"
                  "  { type: input.KEY, code: key.X }])");
    DTR_ASSERT(prv_eval_bool(tc, "input.get('jump').map(input.name).join() === 'NONE,X'"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_input_no_args(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_input_api_register);
    // btn/btnp/axis with no args should return false/0
    DTR_ASSERT(!prv_eval_bool(tc, "input.btn()"));
    DTR_ASSERT(!prv_eval_bool(tc, "input.btnp()"));
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "input.axis()"), 0.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Collision API tests
// ==================================================================

static void test_col_rect(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_col_api_register);
    // Overlapping rects
    DTR_ASSERT(prv_eval_bool(tc, "col.rect(0, 0, 10, 10, 5, 5, 10, 10)"));
    // Non-overlapping
    DTR_ASSERT(!prv_eval_bool(tc, "col.rect(0, 0, 5, 5, 10, 10, 5, 5)"));
    // Zero-size rect
    DTR_ASSERT(!prv_eval_bool(tc, "col.rect(0, 0, 0, 10, 0, 0, 10, 10)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_col_circ(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_col_api_register);
    // Overlapping circles
    DTR_ASSERT(prv_eval_bool(tc, "col.circ(0, 0, 5, 3, 0, 5)"));
    // Non-overlapping
    DTR_ASSERT(!prv_eval_bool(tc, "col.circ(0, 0, 1, 10, 0, 1)"));
    // Negative radius
    DTR_ASSERT(!prv_eval_bool(tc, "col.circ(0, 0, -1, 0, 0, 5)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_col_point_rect(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_col_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "col.pointRect(5, 5, 0, 0, 10, 10)"));
    DTR_ASSERT(!prv_eval_bool(tc, "col.pointRect(15, 5, 0, 0, 10, 10)"));
    // Zero-size rect
    DTR_ASSERT(!prv_eval_bool(tc, "col.pointRect(0, 0, 0, 0, 0, 10)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_col_point_circ(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_col_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "col.pointCirc(3, 4, 0, 0, 6)"));
    DTR_ASSERT(!prv_eval_bool(tc, "col.pointCirc(10, 0, 0, 0, 5)"));
    // Negative radius
    DTR_ASSERT(!prv_eval_bool(tc, "col.pointCirc(0, 0, 0, 0, -1)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_col_circ_rect(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_col_api_register);
    // Circle overlapping rect
    DTR_ASSERT(prv_eval_bool(tc, "col.circRect(5, 5, 3, 0, 0, 10, 10)"));
    // Circle outside rect
    DTR_ASSERT(!prv_eval_bool(tc, "col.circRect(20, 20, 1, 0, 0, 10, 10)"));
    // Negative radius
    DTR_ASSERT(!prv_eval_bool(tc, "col.circRect(5, 5, -1, 0, 0, 10, 10)"));
    // Zero-size rect
    DTR_ASSERT(!prv_eval_bool(tc, "col.circRect(5, 5, 1, 0, 0, 0, 10)"));
    prv_teardown(tc);
    DTR_PASS();
}

/** Shapes that only touch don't overlap, and a fraction of a pixel counts, for every function */
static void test_col_edges(void)
{
    static const struct {
        const char *call;
        bool        hits;
    } CASES[] = {
        // Side by side, each way, and a fraction into the other
        {"col.rect(0, 0, 8, 8, 8, 0, 8, 8)", false},
        {"col.rect(8, 0, 8, 8, 0, 0, 8, 8)", false},
        {"col.rect(0, 0, 8, 8, 0, 8, 8, 8)", false},
        {"col.rect(0, 8, 8, 8, 0, 0, 8, 8)", false},
        {"col.rect(0.5, 0, 8, 8, 8, 0, 8, 8)", true},
        {"col.rect(0, 0, 8, 8, 0, 7.75, 8, 8)", true},
        {"col.rect(-0.5, 0, 0.5, 1, 0, 0, 1, 1)", false},
        {"col.rect(0.25, 0.25, 0.5, 0.5, 0.5, 0.5, 0.5, 0.5)", true},
        {"col.circ(0, 0, 5, 10, 0, 5)", false},
        {"col.circ(0, 0, 5, 9.75, 0, 5)", true},
        {"col.circRect(-3, 5, 3, 0, 0, 10, 10)", false},
        {"col.circRect(-2.75, 5, 3, 0, 0, 10, 10)", true},
        // At a corner it is the way to the corner that counts
        {"col.circRect(13, 14, 5, 0, 0, 10, 10)", false},
        {"col.circRect(13, 14, 5.1, 0, 0, 10, 10)", true},
        // The left and the top edge are in the rectangle, the right and the bottom one are not
        {"col.pointRect(0, 0, 0, 0, 10, 10)", true},
        {"col.pointRect(10, 0, 0, 0, 10, 10)", false},
        {"col.pointRect(0, 10, 0, 0, 10, 10)", false},
        {"col.pointRect(9.9, 9.9, 0, 0, 10, 10)", true},
        {"col.pointRect(-0.5, 0, 0, 0, 10, 10)", false},
        {"col.pointCirc(5, 0, 0, 0, 5)", false},
        {"col.pointCirc(4.9, 0, 0, 0, 5)", true},
        // A circle with no radius is a point
        {"col.circ(1, 0, 0, 0, 0, 5)", true},
        {"col.circ(1, 0, 0, 1, 0, 0)", false},
        {"col.circRect(0, 0, 0, 0, 0, 10, 10)", true},
        {"col.circRect(10, 0, 0, 0, 0, 10, 10)", false},
        // What has no size, or less than none, is in nothing, in the middle of it too
        {"col.rect(5, 5, 0, 2, 0, 0, 10, 10)", false},
        {"col.rect(5, 5, 2, 0, 0, 0, 10, 10)", false},
        {"col.rect(0, 0, 10, 10, 5, 5, 0, 2)", false},
        {"col.rect(0, 0, 10, 10, 5, 5, 2, 0)", false},
        {"col.circ(0, 0, -1, 0, 0, 5)", false},
        {"col.circ(0, 0, 5, 0, 0, -1)", false},
        {"col.pointCirc(0, 0, 0, 0, -5)", false},
        {"col.circRect(5, 5, 6, 0, 0, 0, 10)", false},
        {"col.circRect(5, 5, 6, 0, 0, 10, 0)", false},
        // Nothing is in what is no number, and an endless rectangle has a side
        {"col.rect(NaN, 0, 8, 8, 0, 0, 8, 8)", false},
        {"col.rect(0, 0, 8, NaN, 0, 0, 8, 8)", false},
        {"col.circ(0, 0, NaN, 0, 0, 5)", false},
        {"col.pointRect(1, 1, 0, 0, NaN, 8)", false},
        {"col.pointCirc(0, 0, 0, NaN, 5)", false},
        {"col.circRect(0, 0, 5, NaN, 0, 10, 10)", false},
        {"col.circRect(NaN, 0, 5, 0, 0, 10, 10)", false},
        {"col.circRect(-1, 5, 5, 0, 0, NaN, 10)", false},
        {"col.circRect(5, -1, 5, 0, 0, 10, NaN)", false},
        {"col.rect(1e12, 0, 8, 8, 0, 0, Infinity, 8)", true},
        {"col.rect(-1e12, 0, 8, 8, 0, 0, Infinity, 8)", false},
        {"col.pointRect(1e12, 1, 0, 0, Infinity, 8)", true},
        // Far places don't come round to where they would be in 32 bits
        {"col.rect(4294967296, 0, 8, 8, 0, 0, 8, 8)", false},
        {"col.pointRect(2147483640, 0, 2147483640, 0, 100, 1)", true},
    };
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_col_api_register);
    for (size_t idx = 0; idx < SDL_arraysize(CASES); ++idx) {
        if (prv_eval_bool(tc, CASES[idx].call) != CASES[idx].hits) {
            SDL_Log("%s", CASES[idx].call);
            DTR_ASSERT(false);
        }
    }
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Pad API tests
// ==================================================================

static void test_pad_count_and_connected(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_pad_api_register);
    // No gamepads connected initially
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "pad.count()"), 0);
    DTR_ASSERT(!prv_eval_bool(tc, "pad.connected(0)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_pad_btn_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_pad_api_register);
    DTR_ASSERT(!prv_eval_bool(tc, "pad.btn(pad.A, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "pad.btnp(pad.B, 0)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_pad_axis_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_pad_api_register);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "pad.axis(pad.LX, 0)"), 0.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "pad.axis(pad.LY, 0)"), 0.0, 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_pad_name(void)
{
    test_ctx_t *tc = prv_setup();
    JSValue     val;
    const char *str;

    prv_register(tc, dtr_pad_api_register);
    val = JS_Eval(tc->rt->ctx, "pad.name(0)", 11, "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    str = JS_ToCString(tc->rt->ctx, val);
    DTR_ASSERT(str != NULL);
    JS_FreeCString(tc->rt->ctx, str);
    JS_FreeValue(tc->rt->ctx, val);
    prv_teardown(tc);
    DTR_PASS();
}

static char s_log_seen[1024];

static void SDLCALL prv_keep_log(void           *userdata,
                                 int             category,
                                 SDL_LogPriority prio,
                                 const char     *msg)
{
    (void)userdata;
    (void)category;
    (void)prio;
    SDL_strlcat(s_log_seen, msg, sizeof(s_log_seen));
}

static void test_pad_deadzone(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_pad_api_register);
    // Default deadzone
    double dz = prv_eval_f64(tc, "pad.deadzone()");
    DTR_ASSERT(dz >= 0.0 && dz <= 1.0);

    // One pad's is not another's
    prv_eval_void(tc, "pad.setDeadzone(0.25); pad.setDeadzone(0.5, 1)");
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "pad.deadzone()"), 0.25, 0.01);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "pad.deadzone(1)"), 0.5, 0.01);
    prv_eval_void(tc, "pad.setDeadzone(undefined); pad.setDeadzone()");
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "pad.deadzone(0)"), 0.25, 0.01);

    prv_teardown(tc);
    DTR_PASS();
}

/** What pad.rumble would ask of a gamepad with these arguments, as text, or "nothing" */
static JSValue js_asks(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_pad_rumble_t rumble;
    char             text[64];

    (void)this_val;
    if (!dtr_pad_rumble_args(ctx, argc, argv, &rumble)) {
        return JS_NewString(ctx, "nothing");
    }
    SDL_snprintf(text,
                 sizeof(text),
                 "%d,%d,%d,%u",
                 (int)rumble.index,
                 (int)rumble.low,
                 (int)rumble.high,
                 (unsigned)rumble.duration_ms);
    return JS_NewString(ctx, text);
}

/** The strengths go from 0 to 1, the time is in seconds and the gamepad's index is last */
static void test_pad_rumble_args(void)
{
    static const struct {
        const char *args;
        const char *asks; // the index, the strengths and the milliseconds
    } CASES[] = {
        {"", "0,65535,65535,200"},
        {"0.5, 0.25", "0,32767,16383,200"},
        {"0.5, 0.25, 1.5", "0,32767,16383,1500"},
        {"1, 0, 0.1, 2", "2,65535,0,100"},
        {"undefined, 0, undefined, 1", "1,65535,0,200"},
        {"1.0000001, -1, 60", "0,65535,0,60000"},
        {"NaN, 1, NaN", "0,0,65535,0"},
        {"0, 0, -1", "0,0,0,0"},
        // As 0.14 took it
        {"0, 30000, 60000, 150", "nothing"},
        {"1, 0xFFFF, 0, 200", "nothing"},
        {"2, 0, 0, 100", "nothing"},
        {"0, 0, 65535, 200", "nothing"},
        {"1, 0, 40000", "nothing"},
        {"1, 1, Infinity", "nothing"},
    };
    test_ctx_t *tc = prv_setup();
    JSValue     global;

    global = JS_GetGlobalObject(tc->rt->ctx);
    JS_SetPropertyStr(
        tc->rt->ctx, global, "asks", JS_NewCFunction(tc->rt->ctx, js_asks, "asks", 0));
    JS_FreeValue(tc->rt->ctx, global);
    for (size_t idx = 0; idx < sizeof(CASES) / sizeof(CASES[0]); ++idx) {
        char code[96];

        SDL_snprintf(code, sizeof(code), "asks(%s) === '%s'", CASES[idx].args, CASES[idx].asks);
        DTR_ASSERT(prv_eval_bool(tc, code));
    }
    prv_teardown(tc);
    DTR_PASS();
}

/** A call that set something in 0.14 reads now, and says once what to write instead */
static void test_old_calls_warn(void)
{
    static const struct {
        const char *old;  // a call as 0.14 took it
        const char *now;  // calls that say nothing
        const char *said; // what the warning names
    } CASES[] = {
        {"sys.volume(0.5)", "sys.volume(); sys.volume(undefined)", "sys.setVolume"},
        {"sfx.volume(0.5)", "sfx.volume()", "sfx.setVolume"},
        {"mus.volume(0.5)", "mus.volume()", "mus.setVolume"},
        {"sys.fullscreen(true)", "sys.fullscreen()", "sys.setFullscreen"},
        {"sys.vsync(true)", "sys.vsync()", "sys.setVsync"},
        {"sys.windowSize(640, 360)", "sys.windowSize()", "sys.setWindowSize"},
        {"pad.deadzone(0.2)", "pad.deadzone(); pad.deadzone(1)", "pad.setDeadzone"},
        {"pad.deadzone(undefined, 1)", "pad.deadzone(undefined)", "pad.setDeadzone"},
        {"pad.rumble(0, 30000, 60000, 150)", "pad.rumble(); pad.rumble(1, 1, 60)", "pad.rumble"},
    };
    SDL_LogOutputFunction old_fn;
    void                 *old_data;

    SDL_GetLogOutputFunction(&old_fn, &old_data);
    for (size_t idx = 0; idx < sizeof(CASES) / sizeof(CASES[0]); ++idx) {
        test_ctx_t *tc = prv_setup();

        prv_register(tc, dtr_sys_api_register);
        prv_register(tc, dtr_sfx_api_register);
        prv_register(tc, dtr_mus_api_register);
        prv_register(tc, dtr_pad_api_register);
        tc->con.vsync = false;
        s_log_seen[0] = '\0';
        SDL_SetLogOutputFunction(prv_keep_log, NULL);
        prv_eval_void(tc, CASES[idx].now);
        DTR_ASSERT(s_log_seen[0] == '\0');
        prv_eval_void(tc, CASES[idx].old);
        DTR_ASSERT(SDL_strstr(s_log_seen, CASES[idx].said) != NULL);

        // Once, and nothing is set
        s_log_seen[0] = '\0';
        prv_eval_void(tc, CASES[idx].old);
        SDL_SetLogOutputFunction(old_fn, old_data);
        DTR_ASSERT(s_log_seen[0] == '\0');
        DTR_ASSERT(prv_eval_bool(tc, "sfx.volume() === 1 && mus.volume() === 1"));
        DTR_ASSERT(!tc->con.vsync);
        prv_teardown(tc);
    }
    DTR_PASS();
}

static void test_pad_rumble(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_pad_api_register);
    // Rumble on disconnected pad should not crash
    prv_eval_void(tc, "pad.rumble(1, 1, 0.2, 0); pad.rumble(1, 1, 0.2, -1)");
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Mouse API tests
// ==================================================================

static void test_mouse_pos_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_mouse_api_register);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.x()"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.y()"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.dx()"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.dy()"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.wheel()"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_mouse_btn_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_mouse_api_register);
    DTR_ASSERT(!prv_eval_bool(tc, "mouse.btn(mouse.LEFT)"));
    DTR_ASSERT(!prv_eval_bool(tc, "mouse.btn(mouse.RIGHT)"));
    DTR_ASSERT(!prv_eval_bool(tc, "mouse.btn(mouse.MIDDLE)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_mouse_btn_press(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_mouse_api_register);

    tc->con.mouse->btn_current[DTR_MOUSE_LEFT] = true;
    DTR_ASSERT(prv_eval_bool(tc, "mouse.btn(mouse.LEFT)"));

    // btnp uses btn_pressed[] (set externally by SDL event handling)
    tc->con.mouse->btn_pressed[DTR_MOUSE_LEFT] = true;
    DTR_ASSERT(prv_eval_bool(tc, "mouse.btnp(mouse.LEFT)"));

    // After update, btn_pressed is cleared
    dtr_mouse_update(tc->con.mouse);
    DTR_ASSERT(!prv_eval_bool(tc, "mouse.btnp(mouse.LEFT)"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_mouse_show_hide(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_mouse_api_register);
    DTR_ASSERT(tc->con.mouse->visible);
    prv_eval_void(tc, "mouse.hide()");
    DTR_ASSERT(!tc->con.mouse->visible);
    prv_eval_void(tc, "mouse.show()");
    DTR_ASSERT(tc->con.mouse->visible);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_mouse_locked(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_mouse_api_register);
    DTR_ASSERT(!prv_eval_bool(tc, "mouse.locked()"));
    prv_eval_void(tc, "mouse.setLocked(true)");
    DTR_ASSERT(tc->con.mouse->lock_wanted);
    // Asking is not having: the host gives it
    DTR_ASSERT(!prv_eval_bool(tc, "mouse.locked()"));
    tc->con.mouse->dx = 1.75f;
    tc->con.mouse->dy = -0.25f;
    DTR_ASSERT(prv_eval_bool(tc, "mouse.dx() === 1 && mouse.dy() === 0"));
    tc->con.mouse->locked = true;
    DTR_ASSERT(prv_eval_bool(tc, "mouse.locked()"));
    DTR_ASSERT(prv_eval_bool(tc, "mouse.dx() === 1.75 && mouse.dy() === -0.25"));
    // Letting go counts at once
    prv_eval_void(tc, "mouse.setLocked(false)");
    DTR_ASSERT(!prv_eval_bool(tc, "mouse.locked()"));
    prv_eval_void(tc, "mouse.setLocked(true); mouse.setLocked()");
    DTR_ASSERT(!tc->con.mouse->lock_wanted);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_mouse_pos_set(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_mouse_api_register);
    tc->con.mouse->x  = 100;
    tc->con.mouse->y  = 50;
    tc->con.mouse->dx = 5;
    tc->con.mouse->dy = -3;
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.x()"), 100);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.y()"), 50);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.dx()"), 5);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.dy()"), -3);
    // Half a pixel off the screen is not its first pixel
    tc->con.mouse->x = -0.5f;
    tc->con.mouse->y = -1.5f;
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.x()"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mouse.y()"), -2);
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Touch API tests
// ==================================================================

static void test_touch_count_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_touch_api_register);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "touch.count()"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "touch.MAX_FINGERS"), DTR_MAX_FINGERS);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_touch_active_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_touch_api_register);
    DTR_ASSERT(!prv_eval_bool(tc, "touch.active(0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "touch.pressed(0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "touch.released(0)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_touch_finger_down(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_touch_api_register);
    dtr_touch_on_down(tc->con.touch, 1, 0.5f, 0.5f, 0.8f);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "touch.count()"), 1);
    DTR_ASSERT(prv_eval_bool(tc, "touch.active(0)"));
    DTR_ASSERT(prv_eval_bool(tc, "touch.pressed(0)"));
    DTR_ASSERT(prv_eval_f64(tc, "touch.pressure(0)") > 0.0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_touch_position(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_touch_api_register);
    // Normalized 0.5,0.5 maps to center of framebuffer
    dtr_touch_on_down(tc->con.touch, 1, 0.5f, 0.5f, 1.0f);
    DTR_ASSERT(prv_eval_f64(tc, "touch.x(0)") > 0.0);
    DTR_ASSERT(prv_eval_f64(tc, "touch.y(0)") > 0.0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_touch_released(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_touch_api_register);
    dtr_touch_on_down(tc->con.touch, 1, 0.5f, 0.5f, 1.0f);
    dtr_touch_update(tc->con.touch);
    dtr_touch_on_up(tc->con.touch, 1);
    DTR_ASSERT(prv_eval_bool(tc, "touch.released(0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "touch.active(0)"));
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Tween API tests
// ==================================================================

static void test_tween_ease_linear(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    double val = prv_eval_f64(tc, "tween.ease(0.5, 'linear')");
    DTR_ASSERT(fabs(val - 0.5) < 0.01);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_ease_endpoints(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    DTR_ASSERT(fabs(prv_eval_f64(tc, "tween.ease(0, 'linear')")) < 0.01);
    DTR_ASSERT(fabs(prv_eval_f64(tc, "tween.ease(1, 'linear')") - 1.0) < 0.01);
    DTR_ASSERT(fabs(prv_eval_f64(tc, "tween.ease(0, 'inQuad')")) < 0.01);
    DTR_ASSERT(fabs(prv_eval_f64(tc, "tween.ease(1, 'outQuad')") - 1.0) < 0.01);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_cancel_invalid(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "tween.cancel(-1); true"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_seq_cancel_out_of_range(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    DTR_ASSERT(prv_eval_bool(tc,
                             "tween.cancel(64); tween.cancel(65536);"
                             "tween.cancel(2147483647); true"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_release_runtime_frees_promises(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    prv_eval_void(tc, "var _t = tween.start(0, 1, 10); _t.done.catch(function() {});");
    // Leaves no callbacks owned by the runtime, so it can be destroyed
    dtr_api_release_runtime(tc->rt);
    DTR_ASSERT(prv_eval_bool(tc, "tween.cancel(_t); true"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_sequential_never_runs_out(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    // Each tween runs to completion before the next starts: 200 of them all get a slot
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "(function(){"
                      "  var ok = 0;"
                      "  for (var i = 0; i < 200; i++) {"
                      "    var h = tween.start(0, 10, 0.1);"
                      "    if (h.id < 0 || h.done === undefined) return false;"
                      "    tween.update(0.2);"
                      "    if (tween.val(h) !== 10) return false;"
                      "    ok++;"
                      "  }"
                      "  for (var j = 0; j < 40; j++) {"
                      "    var s = tween.sequence([{from:0,to:1,dur:0.1},{from:1,to:2,dur:0.1}]);"
                      "    if (s.id >= 0 || s.done === undefined) return false;"
                      "    var p = tween.parallel([{from:0,to:1,dur:0.1},{from:1,to:2,dur:0.2}]);"
                      "    if (p.done === undefined) return false;"
                      "    tween.update(0.5);"
                      "  }"
                      "  return ok === 200;"
                      "})()"));
    dtr_runtime_drain_jobs(tc->rt);
    prv_teardown(tc);
    DTR_PASS();
}

// With no time given, a tween moves on by the frame's
static void test_tween_update_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    tc->con.delta = 0.25f;
    prv_eval_void(tc, "var _t = tween.start(0, 8, 1); _t.done.catch(() => {}); tween.update();");
    DTR_ASSERT(prv_eval_bool(tc, "tween.val(_t) === 2"));
    prv_eval_void(tc, "tween.update(undefined); tween.update(0.125);");
    DTR_ASSERT(prv_eval_bool(tc, "tween.val(_t) === 5"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_finished_promise_resolves_before_reuse(void)
{
    test_ctx_t *tc = prv_setup();
    char        code[512];

    prv_register(tc, dtr_tween_api_register);
    // Fill the pool, finish only the first, and reuse its slot with no tick in between
    SDL_snprintf(code,
                 sizeof(code),
                 "globalThis.n = 0;"
                 "var first = tween.start(0, 1, 0.1); first.done.then(function(v){ n++; "
                 "globalThis.pv = v === undefined; });"
                 "tween.update(0.2);"
                 "for (var i = 1; i < %d; i++) tween.start(0, 1, 100).done.catch(function(){});"
                 "var again = tween.start(0, 1, 1);"
                 "globalThis.reused = again.id & 255; globalThis.stale = first.id === again.id;"
                 "again.done.catch(function(){});",
                 CONSOLE_MAX_TWEENS);
    prv_eval_void(tc, code);
    dtr_runtime_drain_jobs(tc->rt);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "n"), 1);
    DTR_ASSERT(prv_eval_bool(tc, "pv")); // resolves with no value, as its type says
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "reused"), 0);
    DTR_ASSERT(!prv_eval_bool(tc, "stale")); // same slot, but a different handle
    prv_eval_void(tc, "tween.cancelAll()");
    dtr_runtime_drain_jobs(tc->rt);
    prv_teardown(tc);
    DTR_PASS();
}

/** A tween with no room has a Promise too, resolved already: a game that waits for it goes on */
static void test_tween_refused_has_a_promise(void)
{
    static const char SETUP[] =
        "var two = [{from:0,to:1,dur:100},{from:1,to:2,dur:100}];"
        // Seven steps that are soon over, and one that keeps their slots
        "var eight = Array(8).fill().map((_, i) => ({from:0,to:1,dur:i < 7 ? 0.1 : 100}));"
        "var went = 0;"
        "var tweens = " PRV_XSTR(
            CONSOLE_MAX_TWEENS) ";"
                                "var seqs = " PRV_XSTR(
                                    CONSOLE_MAX_TWEEN_SEQS) ";"
                                                            "function fill(count, make) {"
                                                            "  for (let i = 0; i < count; i++) "
                                                            "make().done.catch(() => {});"
                                                            "}"
                                                            "function finishedSteps(count) {"
                                                            "  fill(count, () => "
                                                            "tween.sequence(eight));"
                                                            "  tween.update(1);"
                                                            "}";
    static const char NO_TWEEN[] = "no room among the " PRV_XSTR(CONSOLE_MAX_TWEENS) " tweens";
    static const char NO_SEQ[] =
        "all " PRV_XSTR(CONSOLE_MAX_TWEEN_SEQS) " sequences and parallels are running";
    static const struct {
        const char *fill;
        const char *call;
        const char *said; /**< Which ran out, or NULL for nothing to warn of */
    } CASES[] = {
        {"fill(tweens, () => tween.start(0, 1, 100))", "tween.start(0, 1, 1)", NO_TWEEN},
        {"fill(tweens - 1, () => tween.start(0, 1, 100))", "tween.sequence(two)", NO_TWEEN},
        {"fill(tweens - 1, () => tween.start(0, 1, 100))", "tween.parallel(two)", NO_TWEEN},
        {"fill(seqs, () => tween.sequence(two))", "tween.sequence(two)", NO_SEQ},
        {"fill(seqs, () => tween.parallel(two))", "tween.parallel(two)", NO_SEQ},
        // Far fewer run than the pool holds, and still it is the pool that is full
        {"finishedSteps(seqs); fill(tweens - seqs * 8, () => tween.start(0, 1, 100))",
         "tween.start(0, 1, 1)",
         NO_TWEEN},
        {"finishedSteps(seqs - 1); fill(tweens - (seqs - 1) * 8, () => tween.start(0, 1, 100))",
         "tween.sequence(two)",
         NO_TWEEN},
        // Nothing to run is no mistake to warn of
        {"0", "tween.sequence([])", NULL},
        {"0", "tween.parallel([])", NULL},
        {"0", "tween.sequence()", NULL},
        {"0", "tween.parallel(undefined)", NULL},
    };
    SDL_LogOutputFunction old_fn;
    void                 *old_data;

    SDL_GetLogOutputFunction(&old_fn, &old_data);
    for (size_t idx = 0; idx < SDL_arraysize(CASES); ++idx) {
        test_ctx_t *tc = prv_setup();
        char        code[256];
        int32_t     refused;
        int32_t     running;

        prv_register(tc, dtr_tween_api_register);
        prv_eval_void(tc, SETUP);
        prv_eval_void(tc, CASES[idx].fill);
        DTR_ASSERT(!tc->con.tween.warned);
        SDL_snprintf(code,
                     sizeof(code),
                     "var h = %s; h.done.then((v) => { went += v === undefined ? 1 : 9; }); h.id",
                     CASES[idx].call);
        s_log_seen[0] = '\0';
        SDL_SetLogOutputFunction(prv_keep_log, NULL);
        refused = prv_eval_i32(tc, code);
        SDL_SetLogOutputFunction(old_fn, old_data);
        DTR_ASSERT_EQ_INT(refused, -1);
        dtr_runtime_drain_jobs(tc->rt);
        DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "went"), 1);
        DTR_ASSERT(tc->con.tween.warned == (CASES[idx].said != NULL));
        if (CASES[idx].said != NULL) {
            DTR_ASSERT(SDL_strstr(s_log_seen, CASES[idx].said) != NULL);
        }
        // The usage goes past the limit when it was the pool that ran out, and only then
        DTR_ASSERT((tc->con.usage.counts[DTR_USAGE_TWEENS].most > (double)CONSOLE_MAX_TWEENS) ==
                   (CASES[idx].said == NO_TWEEN));
        // It is no tween: over, with the value that is given for one that is no more
        DTR_ASSERT(prv_eval_bool(
            tc, "tween.done(h) && tween.val(h, 7) === 7 && tween.vals(h).length === 0"));
        // and cancelling it leaves those that run
        running = dtr_tween_running(&tc->con.tween);
        prv_eval_void(tc, "tween.cancel(h)");
        DTR_ASSERT_EQ_INT(dtr_tween_running(&tc->con.tween), running);
        prv_eval_void(tc, "tween.cancelAll()");
        dtr_runtime_drain_jobs(tc->rt);
        prv_teardown(tc);
    }
    DTR_PASS();
}

/** val, done and cancel take a sequence as they take a tween */
static void test_tween_functions_take_a_sequence(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    prv_eval_void(tc,
                  "var ends = [];"
                  "var s = tween.sequence([{from:0,to:10,dur:1},{from:10,to:50,dur:1}]);"
                  "s.done.then((v) => ends.push(v ?? 'done'), () => ends.push('cancelled'));"
                  "tween.update(0.5)");
    DTR_ASSERT(prv_eval_bool(tc, "!tween.done(s) && tween.val(s, -1) === 5"));
    // By its number too, as a tween
    DTR_ASSERT(prv_eval_bool(tc, "!tween.done(s.id) && tween.val(s.id, -1) === 5"));
    prv_eval_void(tc, "tween.update(1)");
    DTR_ASSERT(prv_eval_bool(tc, "!tween.done(s) && tween.val(s, -1) === 30"));
    prv_eval_void(tc, "tween.update(1)");
    DTR_ASSERT(prv_eval_bool(tc, "tween.done(s) && tween.val(s, -1) === 50"));
    dtr_runtime_drain_jobs(tc->rt);
    DTR_ASSERT(prv_eval_bool(tc, "ends.join() === 'done'"));

    // Cancelled: its Promise is rejected once, it reads as gone, and the others run on
    prv_eval_void(tc,
                  "ends = [];"
                  "var other = tween.start(3, 4, 100); other.done.catch(() => {});"
                  "s = tween.sequence([{from:0,to:10,dur:1},{from:10,to:50,dur:1}]);"
                  "s.done.then(() => ends.push('done'), () => ends.push('cancelled'));"
                  "tween.update(0.5); tween.cancel(s); tween.cancel(s)");
    dtr_runtime_drain_jobs(tc->rt);
    DTR_ASSERT(prv_eval_bool(tc, "ends.join() === 'cancelled'"));
    DTR_ASSERT(prv_eval_bool(tc, "tween.done(s) && tween.val(s, -1) === -1"));
    DTR_ASSERT(prv_eval_bool(tc, "!tween.done(other)"));
    DTR_ASSERT_EQ_INT(dtr_tween_running(&tc->con.tween), 1);
    prv_eval_void(tc, "tween.cancelAll()");
    dtr_runtime_drain_jobs(tc->rt);
    prv_teardown(tc);
    DTR_PASS();
}

/** Every step of a parallel can be read, in the order they were given */
static void test_tween_vals(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    prv_eval_void(tc,
                  "var p = tween.parallel([{from:0,to:10,dur:1},{from:0,to:100,dur:2},"
                  "  {from:5,to:5,dur:4}]);"
                  "p.done.catch(() => {});"
                  "var s = tween.sequence([{from:0,to:10,dur:1},{from:10,to:50,dur:1}]);"
                  "s.done.catch(() => {});"
                  "var t = tween.start(0, 8, 1); t.done.catch(() => {});"
                  "tween.update(0.5)");
    DTR_ASSERT(prv_eval_bool(tc, "tween.vals(p).join() === '5,25,5'"));
    DTR_ASSERT(prv_eval_bool(tc, "tween.vals(s).join() === '5,10'"));
    DTR_ASSERT(prv_eval_bool(tc, "tween.vals(t).join() === '4'"));
    prv_eval_void(tc, "tween.update(1)");
    // The first is at its end, and stays there while the others go on
    DTR_ASSERT(prv_eval_bool(tc, "tween.vals(p).join() === '10,75,5' && !tween.done(p)"));
    prv_eval_void(tc, "tween.update(10)");
    DTR_ASSERT(prv_eval_bool(tc, "tween.vals(p).join() === '10,100,5' && tween.done(p)"));
    prv_eval_void(tc, "tween.cancel(p)");
    DTR_ASSERT(prv_eval_bool(tc, "tween.vals(p).length === 0"));
    DTR_ASSERT(prv_eval_bool(tc, "tween.vals().length === 0 && tween.vals(-1).length === 0"));
    prv_eval_void(tc, "tween.cancelAll()");
    dtr_runtime_drain_jobs(tc->rt);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_full_pool_warns(void)
{
    test_ctx_t *tc = prv_setup();
    char        code[256];

    prv_register(tc, dtr_tween_api_register);
    // Every slot runs: the next does not start, and says so
    SDL_snprintf(code,
                 sizeof(code),
                 "for (var i = 0; i < %d; i++) tween.start(0, 1, 100).done.catch(function(){});"
                 "tween.start(0, 1, 1).id",
                 CONSOLE_MAX_TWEENS);
    DTR_ASSERT(!tc->con.tween.warned);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, code), -1);
    DTR_ASSERT(tc->con.tween.warned);
    prv_eval_void(tc, "tween.cancelAll()");
    dtr_runtime_drain_jobs(tc->rt);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_stale_handle_is_not_the_new_tween(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "(function(){"
                      "  var old = tween.start(0, 255, 0.1);"
                      "  tween.update(1);"
                      "  if (tween.val(old, -1) !== 255) return false;"
                      "  for (var i = 1; i < " PRV_XSTR(
                          CONSOLE_MAX_TWEENS) "; i++) tween.start(0, 1, 0.1);"
                                              "  tween.update(1);"
                                              "  var fresh = tween.start(1000, 2000, 10);"
                                              "  if (fresh.id === old.id) return false;"
                                              "  if (tween.val(fresh, -1) !== 1000) return false;"
                                              // The old handle is unknown now: default value, done,
                                              // cancel is a no-op
                                              "  if (tween.val(old, -1) !== -1) return false;"
                                              "  if (!tween.done(old)) return false;"
                                              "  tween.cancel(old);"
                                              "  if (tween.done(fresh)) return false;"
                                              "  if (tween.val(fresh, -1) !== 1000) return false;"
                                              "  if (tween.val(old) !== 0 || "
                                              "!tween.done(old)) return false;"
                                              "  tween.cancel(old);"
                                              "  if (tween.done(fresh)) return false;"
                                              "  tween.cancelAll();"
                                              "  return true;"
                                              "})()"));
    dtr_runtime_drain_jobs(tc->rt);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_stale_sequence_handle(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "(function(){"
                      "  var steps = [{from:0,to:1,dur:0.1}];"
                      "  var old = tween.sequence(steps);"
                      "  tween.update(1);"
                      "  for (var i = 0; i < 15; i++) tween.sequence(steps);"
                      "  tween.update(1);"
                      "  var live = tween.sequence([{from:0,to:1,dur:5},{from:1,to:2,dur:5}]);"
                      "  if (live.id === old.id) return false;"
                      "  tween.cancel(old);"
                      "  if (tween.done(live)) return false;"
                      "  if (tween.val(old) !== 0 || !tween.done(old)) return false;"
                      "  tween.cancelAll();"
                      "  return true;"
                      "})()"));
    dtr_runtime_drain_jobs(tc->rt);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_sequence_basic(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    // valid steps → done is a Promise (not undefined)
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "(function(){"
                      "  var h = tween.sequence([{from:0,to:100,dur:1},{from:100,to:200,dur:1}]);"
                      "  var ok = h.done !== undefined;"
                      "  if (ok) h.done.catch(function(){});"
                      "  tween.cancel(h);"
                      "  return ok;"
                      "})()"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_sequence_invalid(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    // empty array → nothing to run: no tween, and a Promise all the same
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  var h = tween.sequence([]);"
                             "  return h.id === -1 && h.done instanceof Promise;"
                             "})()"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_parallel_basic(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    // valid steps → done is a Promise (not undefined)
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "(function(){"
                      "  var h = tween.parallel([{from:0,to:100,dur:1},{from:0,to:50,dur:0.5}]);"
                      "  var ok = h.done !== undefined;"
                      "  if (ok) h.done.catch(function(){});"
                      "  tween.cancel(h);"
                      "  return ok;"
                      "})()"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_parallel_empty(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    // empty array → nothing to run: no tween, and a Promise all the same
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  var h = tween.parallel([]);"
                             "  return h.id === -1 && h.done instanceof Promise;"
                             "})()"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_seq_val(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    // val on a live sequence returns a number
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  var h = tween.sequence([{from:0,to:100,dur:1}]);"
                             "  h.done.catch(function(){});"
                             "  var ok = typeof tween.val(h) === 'number';"
                             "  tween.cancel(h);"
                             "  return ok;"
                             "})()"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_tween_seq_done_cancel(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_tween_api_register);
    // done is false before cancel, true after
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  var h = tween.sequence([{from:0,to:100,dur:1}]);"
                             "  h.done.catch(function(){});"
                             "  var before = tween.done(h);"
                             "  tween.cancel(h);"
                             "  var after = tween.done(h);"
                             "  return !before && after;"
                             "})()"));
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Synth API tests
// ==================================================================

static void test_synth_plays_on_device(void)
{
    test_ctx_t *tc;
    int32_t     note;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    DTR_ASSERT(tc->con.audio->synth_device != 0);
    prv_register(tc, dtr_synth_api_register);

    // Looping one-tick notes: the voice only moves on if the device pulls samples
    DTR_ASSERT(prv_eval_bool(tc,
                             "synth.set(0, Array.from({length: 32}, () => "
                             "({pitch: 49, waveform: 0, volume: 7})), 1, 0, 31)"));
    prv_eval_void(tc, "synth.play(0, 0)");
    DTR_ASSERT(prv_eval_bool(tc, "synth.playing(0)"));

    note = 0;
    for (int32_t tries = 0; tries < 200 && note == 0; ++tries) {
        SDL_Delay(10);
        note = prv_eval_i32(tc, "synth.noteIdx(0)");
    }
    DTR_ASSERT(note > 0);

    // From a note on, also one after the loop. synth.play starts at the first, loop or not
    DTR_ASSERT(prv_eval_bool(tc,
                             "synth.set(1, Array.from({length: 32}, () => "
                             "({pitch: 49, waveform: 0, volume: 7})), 32, 8, 12)"));
    DTR_ASSERT(dtr_synth_sfx_play_from(tc->con.synth, tc->con.audio, 1, 0, 3));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.noteIdx(0)"), 3);
    DTR_ASSERT(dtr_synth_sfx_play_from(tc->con.synth, tc->con.audio, 1, 0, 31));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.noteIdx(0)"), 31);
    prv_eval_void(tc, "synth.play(1, 0)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.noteIdx(0)"), 0);
    // It gets to a loop at its end, and then stays in it
    DTR_ASSERT(prv_eval_bool(tc,
                             "synth.set(2, Array.from({length: 32}, () => "
                             "({pitch: 49, waveform: 0, volume: 7})), 1, 29, 30)"));
    prv_eval_void(tc, "synth.play(2, 0)");
    for (int32_t tries = 0; tries < 200 && prv_eval_i32(tc, "synth.noteIdx(0)") < 29; ++tries) {
        SDL_Delay(10);
    }
    for (int32_t tries = 0; tries < 10; ++tries) {
        note = prv_eval_i32(tc, "synth.noteIdx(0)");
        DTR_ASSERT(note == 29 || note == 30);
        SDL_Delay(5);
    }
    DTR_ASSERT(!dtr_synth_sfx_play_from(tc->con.synth, tc->con.audio, 1, 0, 32));
    DTR_ASSERT(!dtr_synth_sfx_play_from(tc->con.synth, tc->con.audio, DTR_SYNTH_MAX_SFX, 0, 0));
    DTR_ASSERT(!dtr_synth_sfx_play_from(tc->con.synth, tc->con.audio, 1, 4, 0));
    DTR_ASSERT(!dtr_synth_sfx_play_from(tc->con.synth, NULL, 1, 0, 0));

    prv_eval_void(tc, "synth.stop()");
    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_synth_without_device(void)
{
    test_ctx_t *tc;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }

    // As if the synth device had failed to open: playing must not get stuck on
    SDL_CloseAudioDevice(tc->con.audio->synth_device);
    tc->con.audio->synth_device = 0;
    prv_register(tc, dtr_synth_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(0, [{pitch: 49, waveform: 0, volume: 7}], 4)"));
    prv_eval_void(tc, "synth.play(0, 0)");
    prv_eval_void(tc, "synth.playNote(49, 0, 7, 0, 4)");
    DTR_ASSERT(!prv_eval_bool(tc, "synth.playing(0)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.noteIdx(0)"), -1);
    DTR_ASSERT(!dtr_synth_sfx_play_from(tc->con.synth, tc->con.audio, 0, 0, 0));

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

/** Two one-tick SFX (a pattern of them lasts 32 * 344 / 44100 s, about 0.25 s). */
static void prv_set_short_sfx(test_ctx_t *tc)
{
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(0, [{pitch: 49, waveform: 0, volume: 7}], 1)"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(1, [{pitch: 52, waveform: 1, volume: 7}], 1)"));
}

/** Silent patterns, then \p count patterns as `{ch0 sfx, flags}` pairs from 0 up. */
static void prv_load_patterns(test_ctx_t *tc, const int8_t (*spec)[2], int32_t count)
{
    dtr_synth_pattern_t patterns[DTR_SYNTH_MAX_PATTERNS];

    SDL_memset(patterns, 0, sizeof(patterns));
    for (int32_t idx = 0; idx < DTR_SYNTH_MAX_PATTERNS; ++idx) {
        SDL_memset(patterns[idx].sfx, -1, sizeof(patterns[idx].sfx));
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        patterns[idx].sfx[0] = spec[idx][0];
        patterns[idx].flags  = (uint8_t)spec[idx][1];
    }
    dtr_synth_api_load_music(tc->con.synth, patterns, NULL);
}

static void test_synth_load_sfx_bank(void)
{
    static const dtr_synth_waves_t NO_WAVES = {0};
    test_ctx_t                    *tc;
    dtr_synth_sfx_t               *defs;

    tc = prv_setup();
    prv_register(tc, dtr_synth_api_register);
    defs = DTR_CALLOC(DTR_SYNTH_MAX_SFX, sizeof(dtr_synth_sfx_t));
    DTR_ASSERT(defs != NULL);
    defs[5].notes[0].pitch = 40;
    defs[5].speed          = 12;
    dtr_synth_api_load_sfx(tc->con.synth, defs, &NO_WAVES, NULL);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(5).notes[0].pitch"), 40);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(5).speed"), 12);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.count()"), 6);

    // A new bank replaces the whole old one
    SDL_memset(defs, 0, sizeof(dtr_synth_sfx_t) * DTR_SYNTH_MAX_SFX);
    dtr_synth_api_load_sfx(tc->con.synth, defs, &NO_WAVES, NULL);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(5).notes[0].pitch"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.count()"), 0);
    DTR_FREE(defs);
    prv_teardown(tc);
    DTR_PASS();
}

// The voices play nothing slower than speed 32, so the music player must not time with more
static void test_synth_set_clamps_speed(void)
{
    test_ctx_t *tc;

    tc = prv_setup();
    prv_register(tc, dtr_synth_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(0, [{pitch: 49, waveform: 0, volume: 7}], 200)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).speed"), 32);
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(1, [{pitch: 49, waveform: 0, volume: 7}], 32)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(1).speed"), 32);
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(2, [{pitch: 49, waveform: 0, volume: 7}], -4)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(2).speed"), 1);
    prv_teardown(tc);
    DTR_PASS();
}

// With a device, patterns change on the sample the last one ends, however the frames fall
static void test_synth_music_audio_clock(void)
{
    static const int8_t LOOP[][2] = {
        {0, DTR_MUS_FLAG_NONE},       // 0: intro
        {1, DTR_MUS_FLAG_LOOP_START}, // 1
        {0, DTR_MUS_FLAG_NONE},       // 2
        {1, DTR_MUS_FLAG_LOOP_BACK},  // 3: back to 1
    };
    static const int8_t STOP[][2] = {{0, DTR_MUS_FLAG_STOP}};
    const int32_t       len       = DTR_SYNTH_SAMPLE_RATE / 4; // speed 1
    dtr_synth_pattern_t pat;
    test_ctx_t         *tc;
    dtr_audio_t        *aud;

    aud = dtr_audio_create();
    if (aud == NULL) {
        fprintf(stderr, "  SKIP no audio device\n");
        DTR_PASS();
        return;
    }
    SDL_PauseAudioDevice(aud->synth_device); // the test renders the voices itself
    tc = prv_setup();
    prv_register(tc, dtr_synth_api_register);
    prv_set_short_sfx(tc);
    prv_load_patterns(tc, LOOP, 4);

    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, aud, 0));
    dtr_synth_music_pump(tc->con.synth, -1, len - 1);
    dtr_synth_music_update(tc->con.synth, aud, 1.0); // frame time plays no part
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 0);
    dtr_synth_music_pump(tc->con.synth, -1, 1);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 1);

    // A pull that crosses the end carries on into the next pattern: nothing is dropped
    dtr_synth_music_pump(tc->con.synth, -1, len - 100);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    dtr_synth_music_pump(tc->con.synth, -1, 200);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);
    dtr_synth_music_pump(tc->con.synth, -1, len - 101);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);
    dtr_synth_music_pump(tc->con.synth, -1, 1);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 3);
    dtr_synth_music_pump(tc->con.synth, -1, len);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 1); // loop back

    // A stalled main thread: the voices move on once, then wait for the next to be readied
    dtr_synth_music_pump(tc->con.synth, -1, 3 * len);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);
    dtr_synth_music_pump(tc->con.synth, -1, 1);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 3);

    // mus.set on the readied pattern is heard: an empty next pattern ends the music
    SDL_memset(&pat, 0, sizeof(pat));
    SDL_memset(pat.sfx, -1, sizeof(pat.sfx));
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, aud, 0));
    DTR_ASSERT(dtr_synth_music_set(tc->con.synth, 1, &pat));
    dtr_synth_music_pump(tc->con.synth, -1, len);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);

    // A stop flag ends it on the sample, and mus.stop stops the clock
    prv_load_patterns(tc, STOP, 1);
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, aud, 0));
    dtr_synth_music_pump(tc->con.synth, -1, len);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);
    prv_load_patterns(tc, LOOP, 4);
    // Round and round: the pattern after it is itself, also with a stop flag, until play or stop
    DTR_ASSERT(dtr_synth_music_time(tc->con.synth) < 0.0);
    DTR_ASSERT(dtr_synth_music_play_round(tc->con.synth, aud, 2));
    DTR_ASSERT_NEAR(dtr_synth_music_time(tc->con.synth), 0.0, 0.001);
    // How far it is into it, and from its start again with each pass
    dtr_synth_music_pump(tc->con.synth, -1, len / 2);
    DTR_ASSERT_NEAR(
        dtr_synth_music_time(tc->con.synth), (double)(len / 2) / DTR_SYNTH_SAMPLE_RATE, 0.001);
    dtr_synth_music_pump(tc->con.synth, -1, len - (len / 2));
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_NEAR(dtr_synth_music_time(tc->con.synth), 0.0, 0.001);
    for (int32_t pass = 0; pass < 3; ++pass) {
        dtr_synth_music_pump(tc->con.synth, -1, len);
        dtr_synth_music_update(tc->con.synth, aud, 0.0);
        DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);
    }
    SDL_memset(&pat, 0, sizeof(pat));
    SDL_memset(pat.sfx, -1, sizeof(pat.sfx));
    pat.sfx[0] = 1;
    pat.flags  = DTR_MUS_FLAG_STOP;
    DTR_ASSERT(dtr_synth_music_set(tc->con.synth, 2, &pat));
    dtr_synth_music_pump(tc->con.synth, -1, 2 * len);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, aud, 2));
    dtr_synth_music_pump(tc->con.synth, -1, len);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);
    DTR_ASSERT(!dtr_synth_music_play_round(tc->con.synth, aud, 9));
    DTR_ASSERT(!dtr_synth_music_play_round(tc->con.synth, aud, -1));
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, aud, 0));
    dtr_synth_music_stop(tc->con.synth);
    dtr_synth_music_pump(tc->con.synth, -1, 2 * len);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);

    prv_teardown(tc);
    dtr_audio_destroy(aud);
    DTR_PASS();
}

// The voices move on before the main thread hears of it: what it does meanwhile goes by them
static void test_synth_music_audio_clock_lag(void)
{
    static const int8_t SONG[][2] = {{0, DTR_MUS_FLAG_NONE}, {0, DTR_MUS_FLAG_STOP}};
    const int32_t       len       = DTR_SYNTH_SAMPLE_RATE / 4; // speed 1
    dtr_synth_pattern_t pat;
    test_ctx_t         *tc;
    dtr_audio_t        *aud;

    aud = dtr_audio_create();
    if (aud == NULL) {
        fprintf(stderr, "  SKIP no audio device\n");
        DTR_PASS();
        return;
    }
    SDL_PauseAudioDevice(aud->synth_device);
    tc = prv_setup();
    prv_register(tc, dtr_synth_api_register);
    prv_set_short_sfx(tc);
    prv_load_patterns(tc, SONG, 2);
    // Pattern 1 also plays SFX 1 on channel 1
    DTR_ASSERT(dtr_synth_music_get(tc->con.synth, 1, &pat));
    pat.sfx[1] = 1;
    DTR_ASSERT(dtr_synth_music_set(tc->con.synth, 1, &pat));

    // sfx.stop() just after the change leaves the music's new channel alone
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, aud, 0));
    dtr_synth_music_pump(tc->con.synth, -1, len);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 0); // not heard of yet
    dtr_synth_sfx_stop(tc->con.synth, -1);
    DTR_ASSERT_EQ_INT(dtr_synth_sfx_play(tc->con.synth, aud, 0, -1), 2); // and sfx keep off it
    dtr_synth_music_pump(tc->con.synth, -1, 1000);
    DTR_ASSERT(dtr_synth_sfx_playing(tc->con.synth, 1));
    DTR_ASSERT(!dtr_synth_sfx_playing(tc->con.synth, -1) ||
               dtr_synth_sfx_playing(tc->con.synth, 2));

    // mus.stop() then fades it out, though this thread still thinks pattern 0 plays
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, aud, 0));
    dtr_synth_music_pump(tc->con.synth, -1, len);
    dtr_synth_music_stop(tc->con.synth);
    dtr_synth_music_pump(tc->con.synth, -1, 1000);
    DTR_ASSERT(!dtr_synth_sfx_playing(tc->con.synth, 0));
    DTR_ASSERT(!dtr_synth_sfx_playing(tc->con.synth, 1));

    prv_teardown(tc);
    dtr_audio_destroy(aud);
    DTR_PASS();
}

// After a stall the device has pulled some voices further than others: they still start together
static void test_synth_music_audio_clock_stall(void)
{
    static const int8_t LOOP[][2] = {
        {0, DTR_MUS_FLAG_NONE}, {1, DTR_MUS_FLAG_NONE}, {0, DTR_MUS_FLAG_NONE}};
    const int32_t len = DTR_SYNTH_SAMPLE_RATE / 4;
    test_ctx_t   *tc;
    dtr_audio_t  *aud;

    aud = dtr_audio_create();
    if (aud == NULL) {
        fprintf(stderr, "  SKIP no audio device\n");
        DTR_PASS();
        return;
    }
    SDL_PauseAudioDevice(aud->synth_device);
    tc = prv_setup();
    prv_register(tc, dtr_synth_api_register);
    prv_set_short_sfx(tc);
    prv_load_patterns(tc, LOOP, 3);

    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, aud, 0));
    dtr_synth_music_pump(tc->con.synth, -1, 2 * len + 300); // 1 started, 2 not readied: overdue
    dtr_synth_music_pump(tc->con.synth, 0, 500);            // the device got to channels 0 and 1
    dtr_synth_music_pump(tc->con.synth, 1, 500);
    DTR_ASSERT_EQ_INT(dtr_synth_music_left(tc->con.synth, 0), -800);
    DTR_ASSERT_EQ_INT(dtr_synth_music_left(tc->con.synth, 2), -300);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 1);
    // Readied late: channels 0 and 1 start at once, 2 and 3 when they reach the same sample
    DTR_ASSERT_EQ_INT(dtr_synth_music_left(tc->con.synth, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_left(tc->con.synth, 2), 500);
    dtr_synth_music_pump(tc->con.synth, 0, 1);
    dtr_synth_music_pump(tc->con.synth, 1, 1);
    dtr_synth_music_pump(tc->con.synth, 2, 501);
    dtr_synth_music_pump(tc->con.synth, 3, 501);
    for (int32_t ci = 1; ci < DTR_SYNTH_CHANNELS; ++ci) {
        DTR_ASSERT_EQ_INT(dtr_synth_music_left(tc->con.synth, ci),
                          dtr_synth_music_left(tc->con.synth, 0));
    }
    DTR_ASSERT_EQ_INT(dtr_synth_music_left(tc->con.synth, 0), len - 1);
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);

    // A slower SFX lengthens the playing pattern by the change, as the frame-timed player did
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(0, [{pitch: 49, waveform: 0, volume: 7}], 2)"));
    dtr_synth_music_update(tc->con.synth, aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_left(tc->con.synth, 0), 2 * len - 1);

    prv_teardown(tc);
    dtr_audio_destroy(aud);
    DTR_PASS();
}

static void test_synth_music_sequence(void)
{
    static const int8_t LOOP[][2] = {
        {0, DTR_MUS_FLAG_NONE},       // 0: intro
        {1, DTR_MUS_FLAG_LOOP_START}, // 1
        {0, DTR_MUS_FLAG_NONE},       // 2
        {1, DTR_MUS_FLAG_LOOP_BACK},  // 3: back to 1
    };
    static const int8_t STOP[][2]    = {{0, DTR_MUS_FLAG_STOP}};
    static const int8_t RUN_OUT[][2] = {{0, DTR_MUS_FLAG_NONE}}; // pattern 1 is silent
    test_ctx_t         *tc;
    dtr_audio_t         aud;

    // A device-less audio struct: the timing runs without playing anything
    SDL_memset(&aud, 0, sizeof(aud));
    tc = prv_setup();
    prv_register(tc, dtr_synth_api_register);
    prv_set_short_sfx(tc); // speed 1: each pattern lasts 1 / 4 s

    prv_load_patterns(tc, LOOP, 4);
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, &aud, 0));
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 0);
    dtr_synth_music_update(tc->con.synth, &aud, 0.2);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 0);
    dtr_synth_music_update(tc->con.synth, &aud, 0.1);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 1);
    dtr_synth_music_update(tc->con.synth, &aud, 0.2); // the overshoot was dropped: 1 starts afresh
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 1);
    dtr_synth_music_update(tc->con.synth, &aud, 0.1);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);
    dtr_synth_music_update(tc->con.synth, &aud, 0.3);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 3);
    dtr_synth_music_update(tc->con.synth, &aud, 0.3); // loop back to the loop start
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 1);
    dtr_synth_music_update(tc->con.synth, &aud, 600.0); // a long stall moves on one pattern
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);
    dtr_synth_music_update(tc->con.synth, &aud, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 2);

    // A stop flag ends the music after its pattern
    prv_load_patterns(tc, STOP, 1);
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, &aud, 0));
    dtr_synth_music_update(tc->con.synth, &aud, 0.3);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);

    // So does reaching a pattern with no SFX
    prv_load_patterns(tc, RUN_OUT, 1);
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, &aud, 0));
    dtr_synth_music_update(tc->con.synth, &aud, 0.3);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);

    // Nothing to play
    DTR_ASSERT(!dtr_synth_music_play(tc->con.synth, &aud, 1));
    DTR_ASSERT(!dtr_synth_music_play(tc->con.synth, &aud, -1));
    DTR_ASSERT(!dtr_synth_music_play(tc->con.synth, &aud, DTR_SYNTH_MAX_PATTERNS));
    DTR_ASSERT(!dtr_synth_music_play(tc->con.synth, NULL, 0));
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);

    // Stop
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, &aud, 0));
    dtr_synth_music_stop(tc->con.synth);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);

    prv_load_patterns(tc, LOOP, 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_mus_set_get(void)
{
    static dtr_synth_pattern_t s_bank[DTR_SYNTH_MAX_PATTERNS];
    static const char *const   bad[] = {
        "mus.set(256, {sfx: [1]})",
        "mus.set(-1, {sfx: [1]})",
        "mus.set(0)",
        "mus.set(0, 5)",
        "mus.set(0, null)",
        "mus.set(0, {sfx: 3})",
        "mus.set(0, {sfx: [1, 2, 3, 4, 5]})",
        "mus.set(0, {sfx: [256]})",
        "mus.set(0, {sfx: [-2]})",
        "mus.set(0, {sfx: [1.5]})",
        "mus.set(0, {sfx: ['3']})",
        "mus.set(0, {sfx: [NaN]})",
        "mus.set(0, {sfx: [1, , 2]})",
        "mus.set(0, {flags: 4})",
        "mus.set(0, {flags: -1})",
        "mus.set(0, {flags: true})",
    };
    dtr_synth_pattern_t pat;
    test_ctx_t         *tc;
    dtr_audio_t         aud;

    SDL_memset(&aud, 0, sizeof(aud));
    tc = prv_setup();
    prv_register(tc, dtr_synth_api_register);
    prv_register(tc, dtr_mus_api_register);

    // Patterns start empty
    DTR_ASSERT(prv_eval_bool(
        tc, "JSON.stringify(mus.get(7)) === JSON.stringify({sfx: [-1, -1, -1, -1], flags: 0})"));

    // Set and read back; channels and the flag left out are empty and 0
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(7, {sfx: [3, -1, 127, 0], flags: 2})"));
    DTR_ASSERT(prv_eval_bool(
        tc, "JSON.stringify(mus.get(7)) === JSON.stringify({sfx: [3, -1, 127, 0], flags: 2})"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(8, {sfx: [5]})"));
    DTR_ASSERT(prv_eval_bool(
        tc, "JSON.stringify(mus.get(8)) === JSON.stringify({sfx: [5, -1, -1, -1], flags: 0})"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(8, {})"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.get(8).sfx[0] === -1"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.get(256) === undefined && mus.get(-1) === undefined"));
    // The last pattern, and sounds past what a byte holds
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(255, {sfx: [255, 128]})"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.get(255).sfx[0] === 255 && mus.get(255).sfx[1] === 128"));

    // What get returns, set takes
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(9, mus.get(7)) && mus.get(9).sfx[2] === 127"));

    // Anything else is refused and changes nothing
    for (size_t idx = 0; idx < countof(bad); ++idx) {
        if (prv_eval_bool(tc, bad[idx])) {
            fprintf(stderr, "  accepted: %s\n", bad[idx]);
            DTR_ASSERT(false);
        }
    }
    DTR_ASSERT(prv_eval_bool(tc, "mus.get(0).sfx[0] === -1 && mus.get(0).flags === 0"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "(() => { try { mus.set(0, {get sfx() { throw 1; }}); } catch (e) { "
                             "return e === 1; } })()"));

    // The music player plays what mus.set gave it
    prv_set_short_sfx(tc); // speed 1: a pattern lasts 1 / 4 s
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(0, {sfx: [0]}) && mus.set(1, {sfx: [1], flags: 3})"));
    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, &aud, 0));
    dtr_synth_music_update(tc->con.synth, &aud, 0.3);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), 1);
    dtr_synth_music_update(tc->con.synth, &aud, 0.3);
    DTR_ASSERT_EQ_INT(dtr_synth_music_current(tc->con.synth), -1);

    // C side
    DTR_ASSERT(!dtr_synth_music_set(NULL, 0, NULL));
    DTR_ASSERT(!dtr_synth_music_get(tc->con.synth, 0, NULL));
    // A channel's SFX past the bank is refused, so that nothing reads past its end
    SDL_memset(&pat, 0, sizeof(pat));
    SDL_memset(pat.sfx, -1, sizeof(pat.sfx));
    pat.sfx[2] = DTR_SYNTH_MAX_SFX;
    DTR_ASSERT(!dtr_synth_music_set(tc->con.synth, 0, &pat));
    pat.sfx[2] = DTR_SYNTH_MAX_SFX - 1;
    DTR_ASSERT(dtr_synth_music_set(tc->con.synth, 0, &pat));
    // and a bank loaded with one plays nothing on that channel
    for (int32_t idx = 0; idx < DTR_SYNTH_MAX_PATTERNS; ++idx) {
        SDL_memset(&s_bank[idx], 0, sizeof(s_bank[idx]));
        SDL_memset(s_bank[idx].sfx, -1, sizeof(s_bank[idx].sfx));
    }
    s_bank[3].sfx[0] = DTR_SYNTH_MAX_SFX - 1;
    s_bank[3].sfx[1] = 300;
    s_bank[3].sfx[2] = -7;
    dtr_synth_api_load_music(tc->con.synth, s_bank, NULL);
    DTR_ASSERT(dtr_synth_music_get(tc->con.synth, 3, &pat));
    DTR_ASSERT_EQ_INT(pat.sfx[0], DTR_SYNTH_MAX_SFX - 1);
    DTR_ASSERT_EQ_INT(pat.sfx[1], -1);
    DTR_ASSERT_EQ_INT(pat.sfx[2], -1);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_mus_mute(void)
{
    test_ctx_t *tc;

    tc = prv_setup();
    prv_register(tc, dtr_synth_api_register);
    prv_register(tc, dtr_mus_api_register);

    // Muted by default when the second argument is left out; out of range does nothing
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        DTR_ASSERT(!dtr_synth_music_muted(tc->con.synth, ci));
    }
    prv_eval_void(tc, "mus.mute(1)");
    prv_eval_void(tc, "mus.mute(2, true)");
    prv_eval_void(tc, "mus.mute(4, true)");
    prv_eval_void(tc, "mus.mute(-1, true)");
    DTR_ASSERT(!dtr_synth_music_muted(tc->con.synth, 0));
    DTR_ASSERT(dtr_synth_music_muted(tc->con.synth, 1));
    DTR_ASSERT(dtr_synth_music_muted(tc->con.synth, 2));
    DTR_ASSERT(!dtr_synth_music_muted(tc->con.synth, 3));
    prv_eval_void(tc, "mus.mute(1, false)");
    DTR_ASSERT(!dtr_synth_music_muted(tc->con.synth, 1));
    DTR_ASSERT(!dtr_synth_music_muted(tc->con.synth, 4));
    DTR_ASSERT(!dtr_synth_music_muted(NULL, 0));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_mus_mute_keeps_time(void)
{
    static const int8_t SONG[][2] = {{1, DTR_MUS_FLAG_LOOP_BACK}};
    test_ctx_t         *tc;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    prv_register(tc, dtr_sfx_api_register);
    prv_register(tc, dtr_mus_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(1, [{pitch: 49, waveform: 0, volume: 7}], 32)"));
    prv_load_patterns(tc, SONG, 1);

    // A muted channel plays on silently, so it is in time when restored
    DTR_ASSERT(prv_eval_bool(tc, "mus.play(0)"));
    prv_eval_void(tc, "mus.mute(0)");
    SDL_Delay(20);
    DTR_ASSERT(prv_eval_bool(tc, "sfx.playing(0) && mus.current() === 0"));
    prv_eval_void(tc, "mus.mute(0, false)");
    DTR_ASSERT(prv_eval_bool(tc, "sfx.playing(0)"));

    // The setting lasts across plays; a sound effect is not the music's to mute
    prv_eval_void(tc, "mus.mute(0)");
    prv_eval_void(tc, "mus.stop()");
    DTR_ASSERT(prv_eval_bool(tc, "mus.play(0) && sfx.playing(0)"));
    DTR_ASSERT(dtr_synth_music_muted(tc->con.synth, 0));
    prv_eval_void(tc, "mus.stop()");
    prv_eval_void(tc, "mus.mute(3)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1, 3)"), 3);

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_load_patterns(tc, SONG, 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_mus_set_while_playing(void)
{
    test_ctx_t *tc;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    prv_register(tc, dtr_sfx_api_register);
    prv_register(tc, dtr_mus_api_register);
    // Speed 32: each voice plays for 8 s, so it is still going when checked
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(1, [{pitch: 49, waveform: 0, volume: 7}], 32)"));

    // A channel taken out of the playing pattern is still the music's to stop
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(0, {sfx: [1, 1], flags: 2}) && mus.play(0)"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(0, {sfx: [1], flags: 2})"));
    prv_eval_void(tc, "mus.stop()");
    SDL_Delay(100);
    DTR_ASSERT(prv_eval_bool(tc, "!sfx.playing(0) && !sfx.playing(1)"));

    // A channel added to it does not take over a sound effect there
    DTR_ASSERT(prv_eval_bool(tc, "mus.play(0)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1, 2)"), 2);
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(0, {sfx: [1, -1, 1], flags: 2})"));
    prv_eval_void(tc, "mus.stop()");
    SDL_Delay(100);
    DTR_ASSERT(prv_eval_bool(tc, "!sfx.playing(0) && sfx.playing(2)"));

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_synth_music_plays_voices(void)
{
    static const int8_t ONE[][2] = {{1, DTR_MUS_FLAG_STOP}};
    test_ctx_t         *tc;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    // Speed 32: the voice plays for 8 s, so it is still going when checked
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(1, [{pitch: 52, waveform: 1, volume: 7}], 32)"));
    prv_load_patterns(tc, ONE, 1);

    DTR_ASSERT(dtr_synth_music_play(tc->con.synth, tc->con.audio, 0));
    DTR_ASSERT(prv_eval_bool(tc, "synth.playing(0)"));

    dtr_synth_music_stop(tc->con.synth);
    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_load_patterns(tc, ONE, 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_synth_env_set_get(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_synth_api_register);
    DTR_ASSERT(prv_eval_bool(
        tc, "synth.set(0, [{pitch:49,waveform:1,volume:7}], 8, 0, 0, 50, 60, 128, 70)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envAttack"), 50);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envDecay"), 60);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envSustain"), 128);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envRelease"), 70);
    // Out of range: as near as it can be
    DTR_ASSERT(prv_eval_bool(
        tc, "synth.set(0, [{pitch:49,waveform:1,volume:7}], 8, 0, 0, -5, 300, 128, 70)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envAttack"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envDecay"), 255);
    prv_teardown(tc);
    DTR_PASS();
}

/** The largest step from one sample to the next, with \p last the one before them. */
static int32_t prv_largest_step(const int16_t *pcm, int32_t count, int16_t last)
{
    int32_t most;

    most = 0;
    for (int32_t idx = 0; idx < count; ++idx) {
        int32_t step;

        step = abs((int32_t)pcm[idx] - (int32_t)last);
        most = step > most ? step : most;
        last = pcm[idx];
    }
    return most;
}

static int32_t prv_peak(const int16_t *pcm, int32_t count)
{
    int32_t most;

    most = 0;
    for (int32_t idx = 0; idx < count; ++idx) {
        most = abs((int32_t)pcm[idx]) > most ? abs((int32_t)pcm[idx]) : most;
    }
    return most;
}

// The envelope as it is heard: no click between two notes, nor when it is changed as it plays
static void test_synth_env_played(void)
{
    // A low triangle moves 50 a sample at most, and a crossfade 130 more. A click is thousands
    enum { NOTE = 32 * (DTR_SYNTH_SAMPLE_RATE / 128), SMOOTH = 300, LOUD = 10000 };
    static const char *const EDITS[] = {
        "low(32, 0, 0, 255, 0)",   // off, from half the volume
        "low(32, 0, 1, 10, 0)",    // nearly silent
        "low(4, 26, 64, 153, 51)", // faster: the note is past its end
        "low(32, 255, 0, 255, 0)", // slower again, with a slow attack
    };
    static const char *const SHORT_CALLS[] = {
        "synth.playNote(49, 0)",
        "synth.playNote(49, 0, 5)",
        "synth.playNote(49, 0, 5, 0)",
        "synth.playNote(49, 0, undefined, undefined, undefined)"};
    static int16_t s_short[NOTE];
    static int16_t s_pcm[2 * NOTE];
    test_ctx_t    *tc;
    int16_t        last;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    SDL_PauseAudioDevice(tc->con.audio->synth_device); // the test reads the voices itself
    prv_eval_void(tc,
                  "globalThis.low = (speed, ...env) => synth.set(0, Array.from({ length: 32 }, "
                  "() => ({ pitch: 13, waveform: 0, volume: 7 })), speed, 0, 0, ...env)");

    // Each note starts at once and dies out, so the next one starts far from where it ends
    prv_eval_void(tc, "low(32, 0, 0, 255, 128); synth.play(0, 0)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, 2 * NOTE);
    DTR_ASSERT(prv_peak(s_pcm, NOTE / 4) > LOUD);
    DTR_ASSERT(prv_peak(s_pcm + NOTE * 9 / 10, NOTE / 10) < LOUD / 2);
    DTR_ASSERT(prv_peak(s_pcm + NOTE, NOTE / 4) > LOUD);
    DTR_ASSERT(prv_largest_step(s_pcm, 2 * NOTE, 0) < SMOOTH);

    prv_eval_void(tc, "low(32, 0, 1, 128, 0); synth.play(0, 0)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 2);
    last = s_pcm[(NOTE / 2) - 1];
    for (size_t idx = 0; idx < sizeof(EDITS) / sizeof(EDITS[0]); ++idx) {
        prv_eval_void(tc, EDITS[idx]);
        dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 8);
        DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 8, last) < SMOOTH);
        last = s_pcm[(NOTE / 8) - 1];
    }

    // The speed alone: the same place is now twice as far into the note
    prv_eval_void(tc, "low(32, 255, 0, 255, 0); synth.play(0, 0)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE * 3 / 8);
    last = s_pcm[(NOTE * 3 / 8) - 1];
    prv_eval_void(tc, "low(16, 255, 0, 255, 0)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 8);
    DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 8, last) < SMOOTH);

    // Once the last note has died out, or faded, it is not heard again as the sound ends
    for (int32_t fades = 0; fades < 2; ++fades) {
        static int16_t s_end[(NOTE / 8 * DTR_SYNTH_NOTES) + 1000];

        prv_eval_void(tc,
                      fades ? "synth.set(0, Array.from({ length: 32 }, () => ({ pitch: 49, "
                              "waveform: 3, volume: 7, effect: 5 })), 4)" :
                              "low(4, 0, 255, 0, 0)");
        prv_eval_void(tc, "synth.play(0, 0)");
        dtr_synth_voice_read(tc->con.synth, 0, s_end, NOTE / 8 * DTR_SYNTH_NOTES + 1000);
        DTR_ASSERT(prv_peak(s_end, NOTE / 8) > LOUD / 2);
        DTR_ASSERT(prv_peak(s_end + (NOTE / 8 * DTR_SYNTH_NOTES), 1000) < LOUD / 20);
    }

    // The note that playNote plays has the envelope it is given: here it swells to its end
    prv_eval_void(tc, "synth.playNote(49, 0, 7, 0, 32, 0, 255, 0, 255, 0)");
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_pcm, NOTE);
    DTR_ASSERT(prv_peak(s_pcm, NOTE / 10) < LOUD / 5);
    DTR_ASSERT(prv_peak(s_pcm + NOTE * 8 / 10, NOTE / 10) > LOUD);

    // With only a pitch and a waveform it is as loud as with a volume of 5, for a speed of 8
    prv_eval_void(tc, "synth.playNote(49, 0, 5, 0, 8)");
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_pcm, NOTE);
    DTR_ASSERT(prv_peak(s_pcm, NOTE) > LOUD / 2);
    for (size_t idx = 0; idx < sizeof(SHORT_CALLS) / sizeof(SHORT_CALLS[0]); ++idx) {
        prv_eval_void(tc, SHORT_CALLS[idx]);
        dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_short, NOTE);
        DTR_ASSERT(memcmp(s_short, s_pcm, sizeof(s_short)) == 0);
    }

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

// A cart's own waves: set, read back, refused, and heard
static void test_synth_own_waves(void)
{
    enum { NOTE = 32 * (DTR_SYNTH_SAMPLE_RATE / 128), SMOOTH = 300, LOUD = 10000 };
    static int16_t s_pcm[NOTE];
    test_ctx_t    *tc;
    int16_t        last;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    prv_register(tc, dtr_synth_api_register);

    prv_eval_void(tc,
                  "globalThis.tri = (high) => Array.from({ length: 64 }, (_, at) => "
                  "Math.round(high * (1 - Math.abs(at / 16 - 2))))");
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(8).length === 64"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(8).every((step) => step === 0)"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.setWave(15, tri(127))"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(15).join() === tri(127).join()"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(14).every((step) => step === 0)"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.setWave(9, tri(1000))"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(9)[32] === 127 && synth.getWave(9)[0] === -127"));

    // Steps are rounded and kept in range, however far out they are; what is no number is 0
    DTR_ASSERT(prv_eval_bool(tc,
                             "synth.setWave(10, [2.6, -2.6, 3e9, -Infinity, NaN, 'x']"
                             ".concat(new Array(58).fill(0)))"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(10).slice(0, 7).join() === '3,-3,127,-127,0,0,0'"));

    // The built-in ones cannot be changed, and there is no 16
    DTR_ASSERT(prv_eval_bool(tc, "!synth.setWave(7, tri(9)) && !synth.setWave(16, tri(9))"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(7) === undefined"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(16) === undefined"));
    DTR_ASSERT(prv_eval_bool(tc, "!synth.setWave(8, [1, 2]) && !synth.setWave(8, 5)"));
    DTR_ASSERT(prv_eval_bool(tc, "!synth.setWave(8)"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "(() => { try { synth.setWave(8, tri(9).fill(Symbol())); return false;"
                             " } catch { return true; } })()"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(8).every((step) => step === 0)"));

    // A note takes 0 to 15
    DTR_ASSERT(prv_eval_bool(tc,
                             "synth.set(0, [{ pitch: 13, waveform: 15, volume: 7 }, "
                             "{ pitch: 13, waveform: 99, volume: 7 }], 32)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).notes[0].waveform"), 15);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).notes[1].waveform"), 15);

    // The console's copy for the game takes them along
    {
        dtr_synth_store_t *game;

        game = dtr_synth_store_create();
        dtr_synth_api_copy(game, tc->con.synth, true, false);
        dtr_synth_store_destroy(tc->con.synth);
        tc->con.synth = game;
        DTR_ASSERT(prv_eval_bool(tc, "synth.getWave(15).join() === tri(127).join()"));
    }

    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    SDL_PauseAudioDevice(tc->con.audio->synth_device); // the test reads the voices itself
    prv_eval_void(tc, "synth.play(0, 0)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE * 3 / 8);
    DTR_ASSERT(prv_peak(s_pcm, NOTE * 3 / 8) > LOUD);
    last = s_pcm[(NOTE * 3 / 8) - 1];
    // Drawn upside down as it plays: no click. Emptied, it is silent
    DTR_ASSERT(prv_eval_bool(tc, "synth.setWave(15, tri(-127))"));
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 8);
    DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 8, last) < SMOOTH);
    DTR_ASSERT(prv_peak(s_pcm, NOTE / 8) > LOUD / 2);
    DTR_ASSERT(prv_eval_bool(tc, "synth.setWave(15, new Array(64).fill(0))"));
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 8);
    DTR_ASSERT_EQ_INT(prv_peak(s_pcm + NOTE / 16, NOTE / 16), 0);

    // The same for waves that come with a whole bank, as the editor gives them to a game
    {
        dtr_synth_store_t *bank;

        bank = dtr_synth_store_create();
        DTR_ASSERT(prv_eval_bool(tc, "synth.setWave(15, tri(-127))"));
        dtr_synth_api_copy(bank, tc->con.synth, true, false);
        DTR_ASSERT(prv_eval_bool(tc, "synth.setWave(15, tri(127))"));
        prv_eval_void(tc, "synth.play(0, 0)");
        dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE * 3 / 8);
        last = s_pcm[(NOTE * 3 / 8) - 1];
        dtr_synth_api_copy(tc->con.synth, bank, true, false);
        dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 8);
        DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 8, last) < SMOOTH);
        DTR_ASSERT(prv_peak(s_pcm, NOTE / 8) > LOUD / 2);
        dtr_synth_store_destroy(bank);
    }

    // ... and playNote and render have them
    DTR_ASSERT(prv_eval_bool(tc, "synth.setWave(15, tri(127))"));
    prv_eval_void(tc, "synth.playNote(49, 15, 7, 0, 32)");
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_pcm, NOTE / 2);
    DTR_ASSERT(prv_peak(s_pcm, NOTE / 2) > LOUD);
    DTR_ASSERT(prv_eval_bool(
        tc, "Math.max(...new Int16Array(synth.render(0)).subarray(0, 9000)) > 10000"));

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

/** The peak of the next quarter of a note on a voice, after some code has run */
static int32_t prv_peak_after(test_ctx_t *tc, const char *code, int32_t channel)
{
    enum { COUNT = 8 * (DTR_SYNTH_SAMPLE_RATE / 128) };
    static int16_t s_pcm[COUNT];

    prv_eval_void(tc, code);
    dtr_synth_voice_read(tc->con.synth, channel, s_pcm, COUNT);
    return prv_peak(s_pcm, COUNT);
}

/** Set and read back, with no audio device too */
static void test_volume_values(void)
{
    static const char *const NAMES[] = {"sfx", "mus"};
    test_ctx_t              *tc;

    tc = prv_setup();
    prv_register(tc, dtr_sfx_api_register);
    prv_register(tc, dtr_mus_api_register);
    for (size_t idx = 0; idx < sizeof(NAMES) / sizeof(NAMES[0]); ++idx) {
        char code[256];

        SDL_snprintf(code,
                     sizeof(code),
                     "var set = (vol) => { %s.setVolume(vol); return %s.volume(); };"
                     "%s.volume() === 1 && set(0.25) === 0.25 && set(undefined) === 0.25 &&"
                     "set(7) === 1 && set(-1) === 0 && set(0.5) === 0.5 && set(NaN) === 0 &&"
                     "set(0.75) === 0.75",
                     NAMES[idx],
                     NAMES[idx],
                     NAMES[idx]);
        DTR_ASSERT(prv_eval_bool(tc, code));
    }
    // Each has its own, and so has the next console
    DTR_ASSERT(
        prv_eval_bool(tc, "sfx.setVolume(0.5); sfx.volume() === 0.5 && mus.volume() === 0.75"));
    prv_teardown(tc);

    tc = prv_setup();
    prv_register(tc, dtr_sfx_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "sfx.volume() === 1"));
    prv_release_synth(tc);
    dtr_synth_set_volume(NULL, true, 0.5f);
    DTR_ASSERT(prv_eval_bool(tc, "sfx.setVolume(0.5); sfx.volume() === 0"));
    prv_teardown(tc);
    DTR_PASS();
}

/** The sounds and the music are as loud as each is set to be, and a change does not click */
static void test_volume_heard(void)
{
    enum {
        NOTE    = 32 * (DTR_SYNTH_SAMPLE_RATE / 128),
        PATTERN = 8 * DTR_SYNTH_SAMPLE_RATE, // speed 32
        SMOOTH  = 300,
        RAMP    = 128,
        SLACK   = 4,
        // The note is three octaves higher, and moves faster
        NOTE_STEP = 700
    };
    static int16_t s_pcm[NOTE];
    test_ctx_t    *tc;
    int32_t        full;
    int16_t        last;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    prv_register(tc, dtr_sfx_api_register);
    prv_register(tc, dtr_mus_api_register);
    SDL_PauseAudioDevice(tc->con.audio->synth_device); // the test reads the voices itself
    // Sound 1 is a low triangle. The music plays it on channel 0 twice, and then on channel 1
    prv_eval_void(tc,
                  "synth.set(1, Array.from({ length: 32 }, () => "
                  "({ pitch: 13, waveform: 0, volume: 7 })), 32);"
                  "mus.set(0, { sfx: [1], flags: 0 });"
                  "mus.set(1, { sfx: [1], flags: 0 });"
                  "mus.set(2, { sfx: [-1, 1], flags: 3 });");

    // A sound follows the sounds' volume alone, however it is played
    full = prv_peak_after(tc, "sfx.play(1, 3)", 3);
    DTR_ASSERT(full > 10000);
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "mus.setVolume(0); sfx.play(1, 3)", 3), full);
    DTR_ASSERT_NEAR(prv_peak_after(tc, "sfx.setVolume(0.5); sfx.play(1, 3)", 3), full / 2, SLACK);
    DTR_ASSERT_NEAR(prv_peak_after(tc, "synth.play(1, 3)", 3), full / 2, SLACK);

    // The note of playNote too, set before its first or after. It starts at the volume at once ...
    DTR_ASSERT_EQ_INT(
        prv_peak_after(tc, "sfx.setVolume(0); synth.playNote(49, 0, 7, 0, 32)", DTR_SYNTH_CHANNELS),
        0);
    // ... and one that is silent is not heard as it stops
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "synth.stop(); sfx.setVolume(0.5)", DTR_SYNTH_CHANNELS),
                      0);
    full = prv_peak_after(tc, "synth.playNote(49, 0, 7, 0, 32)", DTR_SYNTH_CHANNELS);
    DTR_ASSERT_NEAR(
        prv_peak_after(tc, "sfx.setVolume(1); synth.playNote(49, 0, 7, 0, 32)", DTR_SYNTH_CHANNELS),
        2 * full,
        SLACK);
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_pcm, NOTE / 4);
    last = s_pcm[(NOTE / 4) - 1];
    prv_eval_void(tc, "sfx.setVolume(0)");
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_pcm, NOTE / 4);
    DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 4, last) < NOTE_STEP);
    DTR_ASSERT_EQ_INT(prv_peak(s_pcm + RAMP, (NOTE / 4) - RAMP), 0);
    // A note over one that plays goes on from the gain of that one
    prv_eval_void(tc, "sfx.setVolume(1); synth.playNote(49, 0, 7, 0, 32)");
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_pcm, NOTE / 4);
    prv_eval_void(tc, "sfx.setVolume(0); synth.playNote(49, 0, 7, 0, 32)");
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_pcm, NOTE / 4);
    DTR_ASSERT(prv_peak(s_pcm, RAMP) > 0);
    DTR_ASSERT_EQ_INT(prv_peak(s_pcm + RAMP, (NOTE / 4) - RAMP), 0);

    // Changed as it plays: over to the new volume within the ramp, with no click
    prv_eval_void(tc, "sfx.setVolume(1); sfx.play(1, 3)");
    dtr_synth_voice_read(tc->con.synth, 3, s_pcm, NOTE * 3 / 8);
    last = s_pcm[(NOTE * 3 / 8) - 1];
    DTR_ASSERT(abs(last) > 1000);
    prv_eval_void(tc, "sfx.setVolume(0)");
    dtr_synth_voice_read(tc->con.synth, 3, s_pcm, NOTE / 4);
    DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 4, last) < SMOOTH);
    DTR_ASSERT(prv_peak(s_pcm, RAMP / 2) > 0);
    DTR_ASSERT_EQ_INT(prv_peak(s_pcm + RAMP, (NOTE / 4) - RAMP), 0);
    prv_eval_void(tc, "sfx.setVolume(1)");
    dtr_synth_voice_read(tc->con.synth, 3, s_pcm, NOTE / 4);
    DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 4, 0) < SMOOTH);
    DTR_ASSERT(prv_peak(s_pcm, NOTE / 4) > 10000);

    // The ramp ends at the new volume, from above and from below: then it is as if set before
    for (int32_t from = 0; from < 2; ++from) {
        static int16_t s_ramped[NOTE];

        prv_eval_void(tc, "sfx.setVolume(0.3); sfx.play(1, 3)");
        dtr_synth_voice_read(tc->con.synth, 3, s_pcm, NOTE / 2);
        prv_eval_void(tc,
                      from == 0 ? "sfx.setVolume(0); sfx.play(1, 3)" :
                                  "sfx.setVolume(1); sfx.play(1, 3)");
        dtr_synth_voice_read(tc->con.synth, 3, s_ramped, NOTE / 4);
        prv_eval_void(tc, "sfx.setVolume(0.3)");
        dtr_synth_voice_read(tc->con.synth, 3, s_ramped, NOTE / 4);
        DTR_ASSERT(memcmp(s_ramped + RAMP,
                          s_pcm + (NOTE / 4) + RAMP,
                          ((NOTE / 4) - RAMP) * sizeof(int16_t)) == 0);
    }

    // The music has its own, from pattern to pattern
    full = prv_peak_after(tc, "sfx.setVolume(0); mus.setVolume(1); mus.play(0)", 0);
    DTR_ASSERT(full > 10000);
    DTR_ASSERT_NEAR(prv_peak_after(tc, "mus.setVolume(0.5); mus.play(0)", 0), full / 2, SLACK);
    dtr_synth_music_pump(tc->con.synth, -1, PATTERN);
    dtr_synth_music_update(tc->con.synth, tc->con.audio, 0.0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mus.current()"), 1);
    DTR_ASSERT_NEAR(prv_peak_after(tc, "", 0), full / 2, SLACK);
    // Changed as it plays, with no click; a muted channel is silent whatever the volume
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 4);
    last = s_pcm[(NOTE / 4) - 1];
    prv_eval_void(tc, "mus.setVolume(1)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 4);
    DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 4, last) < SMOOTH);
    DTR_ASSERT_NEAR(prv_peak(s_pcm, NOTE / 4), full, SLACK);
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "mus.mute(0); mus.play(1)", 0), 0);
    DTR_ASSERT_NEAR(prv_peak_after(tc, "mus.mute(0, false); mus.play(1)", 0), full, SLACK);
    // A sound on a channel of the music is still a sound
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "sfx.play(1, 0)", 0), 0);

    // What stops fades out at its own volume: silent music is not heard as it ends ...
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "sfx.setVolume(1); mus.setVolume(0); mus.play(0)", 0), 0);
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "mus.stop()", 0), 0);
    // ... nor when the volume is turned up for what plays next
    prv_eval_void(tc, "mus.play(0)");
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "mus.stop(); mus.setVolume(1)", 0), 0);
    DTR_ASSERT(prv_peak_after(tc, "mus.play(0)", 0) > 10000);
    prv_eval_void(tc, "mus.setVolume(0); mus.play(0)");
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "mus.setVolume(1); mus.play(2)", 0), 0);
    prv_eval_void(tc, "mus.stop(); sfx.setVolume(0); sfx.play(1, 3)");
    dtr_synth_voice_read(tc->con.synth, 3, s_pcm, NOTE / 4);
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "sfx.stop(3); sfx.setVolume(1)", 3), 0);
    prv_eval_void(tc, "mus.setVolume(0)");
    // ... nor where the next pattern leaves its channel free
    prv_eval_void(tc, "mus.play(1)");
    dtr_synth_music_pump(tc->con.synth, 0, PATTERN);
    DTR_ASSERT_EQ_INT(prv_peak_after(tc, "", 0), 0);
    DTR_ASSERT(!prv_eval_bool(tc, "sfx.playing(0)"));

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_synth_env_zero_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_synth_api_register);
    // no ADSR args → all env fields default to 0
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(0, [{pitch:49,waveform:1,volume:7}])"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envAttack"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envDecay"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envSustain"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "synth.get(0).envRelease"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Sys API tests
// ==================================================================

static void test_sys_dimensions(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.width()"), CONSOLE_FB_WIDTH);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.height()"), CONSOLE_FB_HEIGHT);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_vsync(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    // Without a window nothing waits, but the program's choice is kept
    tc->con.vsync = true;
    DTR_ASSERT(!prv_eval_bool(tc, "sys.vsync()"));
    DTR_ASSERT(tc->con.vsync);
    (void)prv_eval_bool(tc, "sys.setVsync(false), true");
    DTR_ASSERT(!tc->con.vsync);
    prv_eval_void(tc, "sys.setVsync(true)");
    DTR_ASSERT(tc->con.vsync);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_window_size(void)
{
    test_ctx_t *tc = prv_setup();
    dtr_host_t  host;

    prv_register(tc, dtr_sys_api_register);
    tc->con.cart->display.window_width  = 960;
    tc->con.cart->display.window_height = 540;
    // Without a window, the size cart.json asks for
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.windowSize().width"), 960);
    DTR_ASSERT(!prv_eval_bool(tc, "sys.fullscreen()"));

    // With one (a host without SDL objects), its current size
    SDL_memset(&host, 0, sizeof(host));
    host.win_width                   = 1280;
    host.win_height                  = 720;
    host.programs[DTR_HOST_MAIN].con = &tc->con;
    tc->con.host                     = &host;
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.windowSize().width"), 1280);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.windowSize().height"), 720);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.config('display.windowWidth')"), 960);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.config().display.windowHeight"), 540);
    // No native window, so resizing reports failure
    DTR_ASSERT(!prv_eval_bool(tc, "sys.setWindowSize(640, 360)"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.scale === undefined"));
    tc->con.host = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_config_audio(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    tc->con.cart->audio.enabled = true;
    DTR_ASSERT(prv_eval_bool(tc, "sys.config('audio.enabled') === true"));
    tc->con.cart->audio.enabled = false;
    DTR_ASSERT(prv_eval_bool(tc, "sys.config('audio.enabled') === false"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.config().audio.enabled === false"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.config('audio.frequency') === undefined"));
    DTR_ASSERT(prv_eval_bool(tc, "Object.keys(sys.config().audio).join() === 'enabled'"));
    // The paths are cart.json's own: the old ones are gone
    tc->con.cart->sprites.tile_w = 16;
    tc->con.cart->sprites.tile_h = 12;
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.config('sprites.tileW')"), 16);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.config('sprites.tileH')"), 12);
    DTR_ASSERT(prv_eval_bool(tc, "Object.keys(sys.config().sprites).join() === 'tileW,tileH'"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "['sprites.tile_w', 'sprites.tile_h', 'audio.channels']"
                             ".every((path) => sys.config(path) === undefined)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_target_fps(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetFps()"), CONSOLE_TARGET_FPS);
    prv_eval_void(tc, "sys.setTargetFps(30)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetFps()"), 30);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_version(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    // version() should return a non-empty string
    DTR_ASSERT(prv_eval_bool(tc, "typeof sys.version() === 'string'"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.version().length > 0"));
    prv_teardown(tc);
    DTR_PASS();
}

// sys.stat was a number by a number: each thing it gave has a name of its own
static void test_sys_stat_is_gone(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    prv_register(tc, dtr_mouse_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "typeof sys.stat === 'undefined'"));
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "[sys.fps, sys.time, sys.perf, mouse.x, mouse.y, mouse.btn, mouse.wheel]"
                      ".every((named) => typeof named === 'function')"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof sys.perf().cpu === 'number'"));
    // The clock that moves within a frame is the language's own
    DTR_ASSERT(prv_eval_bool(tc, "typeof performance.now() === 'number'"));
    prv_teardown(tc);
    DTR_PASS();
}

// Its times are in milliseconds, and are named as the callbacks are
static void test_sys_perf_times(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    tc->con.fixed_update_ms = 1.5f;
    tc->con.update_ms       = 2.5f;
    tc->con.draw_ms         = 3.5f;
    DTR_ASSERT(prv_eval_bool(tc,
                             "(({ fixedUpdateMs, updateMs, drawMs }) =>"
                             " fixedUpdateMs === 1.5 && updateMs === 2.5 && drawMs === 3.5)"
                             "(sys.perf())"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_platform(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "typeof sys.platform() === 'string'"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.platform().length > 0"));
    prv_teardown(tc);
    DTR_PASS();
}

// SDL's hint stands in for the system's setting, which each platform keeps its own way
static void test_sys_locales(void)
{
    static const char *const CASES[][2] = {
        {"fr_CA,en_US", "fr-CA,en-US"},
        {"ja", "ja"},
        {" de , en_GB ", "de,en-GB"},
        // As a Mac has it, with the script beside the language
        {"zh-Hans_CN,en", "zh-Hans-CN,en"},
        // Without a language, or a region after the underscore
        {"en,", "en"},
        {"fr_,en", "fr,en"},
        {"", ""},
    };
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    for (size_t idx = 0; idx < sizeof(CASES) / sizeof(CASES[0]); ++idx) {
        char code[128];

        // The setting is read each time. It goes over one in the environment
        DTR_ASSERT(
            SDL_SetHintWithPriority(SDL_HINT_PREFERRED_LOCALES, CASES[idx][0], SDL_HINT_OVERRIDE));
        (void)snprintf(code, sizeof(code), "sys.locales().join() === '%s'", CASES[idx][1]);
        DTR_ASSERT(prv_eval_bool(tc, code));
        DTR_ASSERT(prv_eval_bool(tc, "sys.locales().every((tag) => tag !== '')"));
    }
    (void)SDL_ResetHint(SDL_HINT_PREFERRED_LOCALES);
    // Whatever this computer is set to
    DTR_ASSERT(prv_eval_bool(tc,
                             "Array.isArray(sys.locales()) && "
                             "sys.locales().every((tag) => /^[^_,\\s]+$/.test(tag))"));
    prv_teardown(tc);
    DTR_PASS();
}

/*
 * A cart reads the system clipboard only in the frame the player presses the
 * paste shortcut. Otherwise it gets the text it set itself.
 */
static void test_sys_clipboard_needs_paste_shortcut(void)
{
    test_ctx_t *tc = prv_setup();

    SDL_SetHint(SDL_HINT_VIDEO_DRIVER, "dummy");
    DTR_ASSERT(SDL_InitSubSystem(SDL_INIT_VIDEO));
    prv_register(tc, dtr_sys_api_register);

    // Nothing set yet: the text another program left is not handed over
    DTR_ASSERT(SDL_SetClipboardText("from another program"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === ''"));

    // The cart's own text comes back, and reaches the system clipboard
    prv_eval_void(tc, "sys.clipboardSet('own text')");
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'own text'"));
#if !defined(__EMSCRIPTEN__)
    {
        char *text = SDL_GetClipboardText();

        DTR_ASSERT(text != NULL);
        DTR_ASSERT_EQ_STR(text, "own text");
        SDL_free(text);
    }
#endif

    // Later text of another program stays out of reach
    DTR_ASSERT(SDL_SetClipboardText("secret"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'own text'"));

    // V alone or Ctrl alone is not the shortcut
    dtr_key_set(tc->con.keys, DTR_KEY_V, true);
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'own text'"));
    dtr_key_update(tc->con.keys, 0.016f);

    // Nor is Ctrl going down on a V already held, as two game controls may
    dtr_key_set(tc->con.keys, DTR_KEY_LCTRL, true);
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'own text'"));
    dtr_key_set(tc->con.keys, DTR_KEY_V, false);
    dtr_key_update(tc->con.keys, 0.016f);
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'own text'"));

#if !defined(__EMSCRIPTEN__)
    // V pressed with Ctrl held reads the system clipboard, in that frame only
    dtr_key_set(tc->con.keys, DTR_KEY_V, true);
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'secret'"));
    dtr_key_update(tc->con.keys, 0.016f);
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'own text'"));
    dtr_key_set(tc->con.keys, DTR_KEY_V, false);
    dtr_key_set(tc->con.keys, DTR_KEY_LCTRL, false);
    dtr_key_update(tc->con.keys, 0.016f);

    // So does Cmd+V, also inside a fixed update
    dtr_key_set(tc->con.keys, DTR_KEY_RGUI, true);
    dtr_key_update(tc->con.keys, 0.016f);
    dtr_key_set(tc->con.keys, DTR_KEY_V, true);
    tc->con.keys->in_fixed_update = true;
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'secret'"));
    dtr_key_consume_presses(tc->con.keys);
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'own text'"));
    tc->con.keys->in_fixed_update = false;
    dtr_key_set(tc->con.keys, DTR_KEY_RGUI, false);
    dtr_key_set(tc->con.keys, DTR_KEY_V, false);
    dtr_key_update(tc->con.keys, 0.016f);
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'own text'"));

    // The editor reads it at any time
    tc->con.is_editor = true;
    DTR_ASSERT(prv_eval_bool(tc, "sys.clipboardGet() === 'secret'"));
    tc->con.is_editor = false;
#endif

    prv_teardown(tc);
    SDL_QuitSubSystem(SDL_INIT_VIDEO);
    DTR_PASS();
}

/** Two carts in one process don't see each other's clipboard text */
static void test_sys_clipboard_is_per_cart(void)
{
    test_ctx_t *one = prv_setup();
    test_ctx_t *two = prv_setup();

    prv_register(one, dtr_sys_api_register);
    prv_register(two, dtr_sys_api_register);
    prv_eval_void(one, "sys.clipboardSet('first cart')");
    DTR_ASSERT(prv_eval_bool(one, "sys.clipboardGet() === 'first cart'"));
    DTR_ASSERT(prv_eval_bool(two, "sys.clipboardGet() === ''"));
    prv_teardown(two);
    prv_teardown(one);
    DTR_PASS();
}

// An argument whose valueOf throws reads as the default, and leaves no exception behind
static void test_api_throwing_argument_leaves_no_exception(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    prv_register(tc, dtr_math_api_register);
    prv_eval_void(tc,
                  "globalThis.bad = { valueOf: function () { throw new Error('no number'); } };"
                  "sys.setTargetFps(30); sys.setTargetFps(bad);");
    DTR_ASSERT(!JS_HasException(tc->rt->ctx));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetFps()"), CONSOLE_TARGET_FPS);

    // A float argument too
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.flr(bad)"), 0.0, 0.001);
    DTR_ASSERT(!JS_HasException(tc->rt->ctx));

    // The exception is not handed to the next thing that fails
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "var seen = '';"
                      "try { sys.setTargetFps(bad); null.x; } catch (err) { seen = err.message; }"
                      "seen !== 'no number'"));
    prv_teardown(tc);
    DTR_PASS();
}

/** An argument passed as undefined counts as left out */
static void test_api_undefined_is_left_out(void)
{
    test_ctx_t *tc = prv_setup();
    dtr_host_t  host;
    dtr_audio_t audio;

    prv_register(tc, dtr_sys_api_register);
    prv_register(tc, dtr_math_api_register);
    prv_register(tc, dtr_tween_api_register);
    prv_eval_void(tc, "sys.setTargetFps(30); sys.setTargetFps(undefined)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetFps()"), CONSOLE_TARGET_FPS);
    DTR_ASSERT(prv_eval_bool(tc, "var num = math.rnd(undefined); num >= 0 && num < 1"));
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "math.clamp(5, undefined, undefined)"), 1.0, 0.001);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "tween.val(-1, undefined)"), 0.0, 0.001);
    // Not a number is still that, and null still 0
    DTR_ASSERT(prv_eval_bool(tc, "Number.isNaN(math.flr(NaN)) && math.pow(2, null) === 1"));

    // A volume that is not given is left as it is
    SDL_memset(&audio, 0, sizeof(audio));
    audio.master_volume = 0.25f;
    tc->con.audio       = &audio;
    prv_eval_void(tc, "sys.setVolume(undefined); sys.setVolume()");
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "sys.volume()"), 0.25, 0.001);
    tc->con.audio = NULL;

    SDL_memset(&host, 0, sizeof(host));
    host.win_width                   = 1280;
    host.programs[DTR_HOST_MAIN].con = &tc->con;
    tc->con.host                     = &host;
    prv_eval_void(tc, "sys.textInput(undefined)");
    DTR_ASSERT(host.programs[DTR_HOST_MAIN].wants_text);
    prv_eval_void(tc, "sys.textInput(false)");
    DTR_ASSERT(!host.programs[DTR_HOST_MAIN].wants_text);

    (void)SDL_SetHint(SDL_HINT_VIDEO_DRIVER, "dummy");
    if (SDL_InitSubSystem(SDL_INIT_VIDEO)) {
        host.window = SDL_CreateWindow("", 64, 64, SDL_WINDOW_HIDDEN);
        if (host.window != NULL) {
            host.fullscreen = true;
            DTR_ASSERT(prv_eval_bool(tc, "sys.fullscreen()"));
            DTR_ASSERT(!prv_eval_bool(tc, "sys.setFullscreen(false), sys.fullscreen()"));
            SDL_DestroyWindow(host.window);
        }
        SDL_QuitSubSystem(SDL_INIT_VIDEO);
    }
    tc->con.host = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

// A cart pauses itself: the engine has no pause of its own
static void test_sys_has_no_pause(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    DTR_ASSERT(prv_eval_bool(tc,
                             "sys.pause === undefined && sys.resume === undefined && "
                             "sys.paused === undefined"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_time_delta(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    tc->con.time  = 1.5f;
    tc->con.delta = 0.016f;
    DTR_ASSERT(fabs(prv_eval_f64(tc, "sys.time()") - 1.5) < 0.01);
    DTR_ASSERT(fabs(prv_eval_f64(tc, "sys.delta()") - 0.016) < 0.001);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_log_no_crash(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    // Just assert these don't crash
    prv_eval_void(tc, "sys.log('test message')");
    prv_eval_void(tc, "sys.warn('test warning')");
    prv_eval_void(tc, "sys.error('test error')");
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_list_dirs_with_and_without_slash(void)
{
    test_ctx_t *tc = prv_setup();
    char       *cwd;

    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_strlcpy(tc->con.cart->base_path, cwd, sizeof(tc->con.cart->base_path));
    SDL_free(cwd);
    DTR_ASSERT(SDL_CreateDirectory("dtr_test_listdir/inner"));
    DTR_ASSERT(SDL_SaveFile("dtr_test_listdir/file.txt", "x", 1));

    prv_register(tc, dtr_sys_api_register);
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  var a = sys.listDirs('dtr_test_listdir');"
                             "  var b = sys.listDirs('dtr_test_listdir/');"
                             "  return a.length === 1 && a[0] === 'inner' &&"
                             "         JSON.stringify(a) === JSON.stringify(b);"
                             "})()"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  var a = sys.listFiles('dtr_test_listdir');"
                             "  var b = sys.listFiles('dtr_test_listdir/');"
                             "  return a.indexOf('file.txt') >= 0 &&"
                             "         JSON.stringify(a) === JSON.stringify(b);"
                             "})()"));
    // With no folder named, the cart's own
    DTR_ASSERT(prv_eval_bool(tc,
                             "sys.listDirs(undefined, 0).includes('dtr_test_listdir') && "
                             "sys.listFiles(undefined).includes('dtr_test_listdir')"));
    DTR_ASSERT(SDL_RemovePath("dtr_test_listdir/file.txt"));
    DTR_ASSERT(SDL_RemovePath("dtr_test_listdir/inner"));
    DTR_ASSERT(SDL_RemovePath("dtr_test_listdir"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_file_io_roundtrip(void)
{
    test_ctx_t *tc = prv_setup();
    char       *cwd;

    // Sandbox base — use the test binary's cwd so we have write access.
    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_strlcpy(tc->con.cart->base_path, cwd, sizeof(tc->con.cart->base_path));
    SDL_free(cwd);

    prv_register(tc, dtr_sys_api_register);

    // Write → read → verify content matches
    DTR_ASSERT(prv_eval_bool(tc, "sys.writeFile('dtr_test_io.txt', 'hello')"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.readFile('dtr_test_io.txt') === 'hello'"));

    // Delete should succeed and read should now return undefined
    DTR_ASSERT(prv_eval_bool(tc, "sys.deleteFile('dtr_test_io.txt')"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.readFile('dtr_test_io.txt') === undefined"));

    // readFile refuses a path outside the cart with a RangeError, too
    DTR_ASSERT(prv_eval_bool(tc,
                             "(()=>{ try { sys.readFile('../escape'); return false; }"
                             " catch(e){ return e instanceof RangeError; } })()"));

    // An import is read from the cart, and never from outside it, though the
    // path reaches a real file: into a folder, up out of the cart and back in
    {
        const char *ok   = "import { v } from 'dtr_test_mod.js'; globalThis.__m = v;";
        const char *base = tc->con.cart->base_path;
        size_t      end  = SDL_strlen(base);
        size_t      from = 0;
        char        folder[256];
        char        spec[512];
        char        code[700];

        while (end > 0 && (base[end - 1] == '/' || base[end - 1] == '\\')) {
            --end;
        }
        for (size_t i = 0; i < end; ++i) {
            if (base[i] == '/' || base[i] == '\\') {
                from = i + 1;
            }
        }
        SDL_strlcpy(folder, base + from, SDL_min(sizeof(folder), end - from + 1));

        DTR_ASSERT(prv_eval_bool(tc, "sys.writeFile('dtr_test_mod.js', 'export const v = 7;')"));
        DTR_ASSERT(dtr_runtime_eval(tc->rt, ok, SDL_strlen(ok), "main.js"));
        DTR_ASSERT(prv_eval_bool(tc, "globalThis.__m === 7"));

        DTR_ASSERT(SDL_CreateDirectory("dtr_test_moddir"));
        SDL_snprintf(spec, sizeof(spec), "dtr_test_moddir/../../%s/dtr_test_mod.js", folder);
        DTR_ASSERT(SDL_GetPathInfo(spec, NULL));
        SDL_snprintf(code, sizeof(code), "import { v } from '%s'; globalThis.__n = v;", spec);
        DTR_ASSERT(!dtr_runtime_eval(tc->rt, code, SDL_strlen(code), "main.js"));
        dtr_runtime_clear_error(tc->rt);
        DTR_ASSERT(prv_eval_bool(tc, "globalThis.__n === undefined"));
        DTR_ASSERT(prv_eval_bool(tc, "sys.deleteFile('dtr_test_mod.js')"));
        (void)SDL_RemovePath("dtr_test_moddir");
    }

    // Path traversal must be rejected (deleteFile throws RangeError)
    {
        const char *code = "(()=>{ try { sys.deleteFile('../escape'); return false; }"
                           " catch(e){ return true; } })()";
        JSValue     v;
        int32_t     b = 0;

        v = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
        JS_ToInt32(tc->rt->ctx, &b, v);
        JS_FreeValue(tc->rt->ctx, v);
        DTR_ASSERT(b == 1);
    }

    prv_teardown(tc);
    DTR_PASS();
}

// A JS expression that is true if sys.<fn>(<arg>[, 'x']) returned true without throwing
static bool prv_sys_ok(test_ctx_t *tc, const char *fn, const char *arg)
{
    char code[256];

    SDL_snprintf(
        code,
        sizeof(code),
        "(()=>{ try { return sys.%s('%s', 'x') === true; } catch(e) { return false; } })()",
        fn,
        arg);
    return prv_eval_bool(tc, code);
}

static void test_sys_file_sandbox(void)
{
    static const char *const refused[] = {
        ".git/config",
        ".dithr/x.json",
        "ok/.hidden",
        "dist/main.js",
        "dist/sub/x.js",
        "src/a.ts",
        "SRC/a.ts",
        "node_modules/x/y.js",
        "package.json",
        "CART.JSON",
        "tsconfig.json",
        "eslint.config.js",
        "package-lock.json",
        "./cart.json",
        "ok/sub/.x",
        "ok/name.",
    };
    test_ctx_t *tc = prv_setup();
    char       *cwd;
    char        out[512];
    char        link[512];
    bool        have_link = false;

    cwd = SDL_GetCurrentDirectory();
    DTR_ASSERT_NOT_NULL(cwd);
    SDL_snprintf(tc->con.cart->base_path, sizeof(tc->con.cart->base_path), "%sdtr_sbx/", cwd);
    SDL_snprintf(out, sizeof(out), "%sdtr_sbx_out", cwd);
    SDL_snprintf(link, sizeof(link), "%sdtr_sbx/link", cwd);
    SDL_free(cwd);
    SDL_strlcpy(tc->con.cart->code_path, "dist/main.js", sizeof(tc->con.cart->code_path));

    DTR_ASSERT(SDL_CreateDirectory("dtr_sbx"));
    DTR_ASSERT(SDL_CreateDirectory("dtr_sbx/ok"));
    DTR_ASSERT(SDL_CreateDirectory("dtr_sbx/dist"));
    DTR_ASSERT(SDL_CreateDirectory("dtr_sbx/src"));
    DTR_ASSERT(SDL_CreateDirectory("dtr_sbx/.dithr"));
    DTR_ASSERT(SDL_CreateDirectory("dtr_sbx_out"));
    DTR_ASSERT(SDL_SaveFile("dtr_sbx_out/secret.txt", "secret", 6));
#if !defined(_WIN32)
    have_link = symlink(out, link) == 0;
#endif

    prv_register(tc, dtr_sys_api_register);

    // A game: ordinary files are written and deleted, protected names are not
    DTR_ASSERT(prv_sys_ok(tc, "writeFile", "ok/a.txt"));
    DTR_ASSERT(prv_sys_ok(tc, "writeFile", "ok/./b.txt"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.deleteFile('ok/b.txt')"));
    for (size_t idx = 0; idx < SDL_arraysize(refused); ++idx) {
        DTR_ASSERT(!prv_sys_ok(tc, "writeFile", refused[idx]));
    }
    DTR_ASSERT(!SDL_GetPathInfo("dtr_sbx/package.json", NULL));
    DTR_ASSERT(!SDL_GetPathInfo("dtr_sbx/dist/main.js", NULL));
    DTR_ASSERT(!SDL_GetPathInfo("dtr_sbx/.dithr/x.json", NULL));

    // Deleting a protected file is refused too
    DTR_ASSERT(SDL_SaveFile("dtr_sbx/package.json", "{}", 2));
    DTR_ASSERT(SDL_SaveFile("dtr_sbx/dist/main.js", "1", 1));
    DTR_ASSERT(!prv_sys_ok(tc, "deleteFile", "package.json"));
    DTR_ASSERT(!prv_sys_ok(tc, "deleteFile", "dist/main.js"));
    DTR_ASSERT(SDL_GetPathInfo("dtr_sbx/package.json", NULL));
    DTR_ASSERT(SDL_GetPathInfo("dtr_sbx/dist/main.js", NULL));

    // The editor saves those
    tc->con.is_editor = true;
    DTR_ASSERT(prv_sys_ok(tc, "writeFile", "package.json"));
    DTR_ASSERT(prv_sys_ok(tc, "writeFile", "cart.json"));
    DTR_ASSERT(prv_sys_ok(tc, "writeFile", "src/a.ts"));
    DTR_ASSERT(prv_sys_ok(tc, "writeFile", ".dithr/unsaved-code"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.readFile('.dithr/unsaved-code') === 'x'"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.deleteFile('.dithr/unsaved-code')"));
    tc->con.is_editor = false;

    // A link out of the folder gives nothing, to a game or the editor
    if (have_link) {
        for (int32_t pass = 0; pass < 2; ++pass) {
            tc->con.is_editor = pass == 1;
            DTR_ASSERT(prv_eval_bool(tc, "sys.readFile('link/secret.txt') === undefined"));
            DTR_ASSERT(!prv_sys_ok(tc, "writeFile", "link/new.txt"));
            DTR_ASSERT(!prv_sys_ok(tc, "writeFile", "link/secret.txt"));
            DTR_ASSERT(!prv_sys_ok(tc, "deleteFile", "link/secret.txt"));
            DTR_ASSERT(prv_eval_bool(tc,
                                     "(()=>{ try { return sys.listFiles('link').length === 0; }"
                                     " catch(e) { return true; } })()"));
            DTR_ASSERT(prv_eval_bool(tc,
                                     "(()=>{ try { return sys.listDirs('link/').length === 0; }"
                                     " catch(e) { return true; } })()"));
            DTR_ASSERT(!SDL_GetPathInfo("dtr_sbx_out/new.txt", NULL));
            DTR_ASSERT(SDL_GetPathInfo("dtr_sbx_out/secret.txt", NULL));
        }
        tc->con.is_editor = false;
    }

    // A write replaces the file whole and leaves no temporary file behind
    DTR_ASSERT(prv_sys_ok(tc, "writeFile", "ok/a.txt"));
    DTR_ASSERT(prv_eval_bool(
        tc, "sys.writeFile('ok/a.txt', 'two') && sys.readFile('ok/a.txt') === 'two'"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.listFiles('ok').length === 1"));

    // What is in a folder has / before its name on every system
    DTR_ASSERT(SDL_CreateDirectory("dtr_sbx/ok/sub"));
    DTR_ASSERT(SDL_SaveFile("dtr_sbx/ok/sub/b.txt", "b", 1));
    DTR_ASSERT(prv_eval_bool(tc, "sys.listFiles('ok').sort().join(',') === 'a.txt,sub,sub/b.txt'"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.listFiles('ok/sub').join(',') === 'b.txt'"));
    (void)SDL_RemovePath("dtr_sbx/ok/sub/b.txt");
    (void)SDL_RemovePath("dtr_sbx/ok/sub");

    // Listings never go through a link, and a loop of links ends
#if !defined(_WIN32)
    if (have_link) {
        DTR_ASSERT(SDL_CreateDirectory("dtr_sbx/ok/sub"));
        DTR_ASSERT(SDL_SaveFile("dtr_sbx/ok/sub/b.txt", "b", 1));
        DTR_ASSERT(symlink(out, "dtr_sbx/ok/outdir") == 0);
        DTR_ASSERT(symlink("../ok", "dtr_sbx/ok/sub/loop") == 0);
        DTR_ASSERT(symlink("a.txt", "dtr_sbx/ok/alias.txt") == 0);
        DTR_ASSERT(prv_eval_bool(tc, "sys.listFiles('ok').join(',') === 'a.txt,sub,sub/b.txt'") ||
                   prv_eval_bool(tc, "sys.listFiles('ok').join(',') === 'sub,sub/b.txt,a.txt'"));
        DTR_ASSERT(prv_eval_bool(tc, "sys.listDirs('ok').join(',') === 'sub'"));
        DTR_ASSERT(prv_eval_bool(tc, "sys.listFiles('ok/sub').join(',') === 'b.txt'"));
        (void)SDL_RemovePath("dtr_sbx/ok/outdir");
        (void)SDL_RemovePath("dtr_sbx/ok/sub/loop");
        (void)SDL_RemovePath("dtr_sbx/ok/alias.txt");
        (void)SDL_RemovePath("dtr_sbx/ok/sub/b.txt");
        (void)SDL_RemovePath("dtr_sbx/ok/sub");
    }
#endif

    // Names a file system folds onto protected ones, and a protected name's own message
    DTR_ASSERT(!prv_sys_ok(tc, "writeFile", "\xC5\xBFrc/main.ts"));
    DTR_ASSERT(!prv_sys_ok(tc, "writeFile", "di\xC5\xBFt/main.js"));
    DTR_ASSERT(!prv_sys_ok(tc, "writeFile", "PACKAG~1.JSO"));
    DTR_ASSERT(!prv_sys_ok(tc, "writeFile", "nul.txt"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "(()=>{ try { sys.writeFile('package.json', 'x'); return false; }"
                             " catch(e){ return e instanceof RangeError &&"
                             " e.message.indexOf('may not change') >= 0; } })()"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "(()=>{ try { sys.writeFile('a/../b', 'x'); return false; }"
                             " catch(e){ return e.message.indexOf('outside') >= 0; } })()"));

    (void)SDL_RemovePath("dtr_sbx/link");
    (void)SDL_RemovePath("dtr_sbx_out/secret.txt");
    (void)SDL_RemovePath("dtr_sbx_out");
    (void)SDL_RemovePath("dtr_sbx/ok/a.txt");
    (void)SDL_RemovePath("dtr_sbx/ok");
    (void)SDL_RemovePath("dtr_sbx/dist/main.js");
    (void)SDL_RemovePath("dtr_sbx/dist");
    (void)SDL_RemovePath("dtr_sbx/.dithr");
    (void)SDL_RemovePath("dtr_sbx/package.json");
    (void)SDL_RemovePath("dtr_sbx/cart.json");
    (void)SDL_RemovePath("dtr_sbx/src/a.ts");
    (void)SDL_RemovePath("dtr_sbx/src");
    (void)SDL_RemovePath("dtr_sbx");
    prv_teardown(tc);
    DTR_PASS();
}

// A box at the very edge of int32 still overlaps itself: the sum must not wrap
static void test_col_rect_int_edge(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_col_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "col.rect(2147483647, 0, 1, 1, 2147483647, 0, 1, 1)"));
    DTR_ASSERT(prv_eval_bool(tc, "col.rect(0, 2147483647, 1, 1, 0, 2147483647, 1, 1)"));
    DTR_ASSERT(!prv_eval_bool(tc, "col.rect(0, 0, 1, 1, 2147483647, 0, 1, 1)"));
    prv_teardown(tc);
    DTR_PASS();
}

// Coordinates that are not numbers or far outside int32 must not reach an int cast
static void test_math_noise_extreme_inputs(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "Math.abs(math.noise2d(NaN, 1e300)) <= 1"));
    DTR_ASSERT(prv_eval_bool(tc, "Math.abs(math.noise3d(-1e300, Infinity, 5e9)) <= 1"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_math_noise(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_math_api_register);

    // noise2d at integer lattice points should be ~0 (Perlin property)
    DTR_ASSERT(fabs(prv_eval_f64(tc, "math.noise2d(1, 1)")) < 0.01);
    DTR_ASSERT(fabs(prv_eval_f64(tc, "math.noise3d(2, 3, 4)")) < 0.01);

    // Non-lattice values should fall in [-1, 1] and be deterministic
    DTR_ASSERT(prv_eval_bool(tc, "Math.abs(math.noise2d(0.37, 0.91)) <= 1"));
    DTR_ASSERT(prv_eval_bool(tc, "math.noise2d(0.5, 0.5) === math.noise2d(0.5, 0.5)"));
    DTR_ASSERT(prv_eval_bool(tc, "math.noise3d(0.1, 0.2, 0.3) === math.noise3d(0.1, 0.2, 0.3)"));

    // Different inputs should produce different outputs
    DTR_ASSERT(prv_eval_bool(tc, "math.noise2d(0.1, 0.2) !== math.noise2d(0.7, 0.4)"));

    prv_teardown(tc);
    DTR_PASS();
}

// A particle that is not a number or far beyond int32 is simply off screen
static void test_particles_draw_extreme_positions(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.particles = dtr_particles_create();
    DTR_ASSERT_NOT_NULL(tc->con.particles);
    tc->con.graphics = dtr_gfx_create(16, 16);
    DTR_ASSERT_NOT_NULL(tc->con.graphics);
    prv_register(tc, dtr_particles_api_register);

    dtr_gfx_cls(tc->con.graphics, 0);
    prv_eval_void(tc,
                  "particles.emit({x: 1e30, y: 4, life: 1, size: 3, kind: particles.RECT, "
                  "color: 7});"
                  "particles.emit({x: -1e30, y: 8, life: 1, size: 3, kind: particles.RECT, "
                  "color: 7});"
                  "particles.emit({x: NaN, y: 4, life: 1, size: 3, kind: particles.RECT, "
                  "color: 7});"
                  "particles.draw();");
    for (int32_t y = 0; y < 16; ++y) {
        for (int32_t x = 0; x < 16; ++x) {
            DTR_ASSERT_EQ_INT(dtr_gfx_pget(tc->con.graphics, x, y), 0);
        }
    }

    dtr_gfx_destroy(tc->con.graphics);
    tc->con.graphics = NULL;
    dtr_particles_destroy(tc->con.particles);
    tc->con.particles = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

/** A particle between two pixels is at the one to the left and above, on both sides of 0 */
static void test_particles_draw_rounds_down(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.particles = dtr_particles_create();
    DTR_ASSERT_NOT_NULL(tc->con.particles);
    tc->con.graphics = dtr_gfx_create(16, 16);
    DTR_ASSERT_NOT_NULL(tc->con.graphics);
    prv_register(tc, dtr_particles_api_register);

    dtr_gfx_cls(tc->con.graphics, 0);
    dtr_gfx_camera(tc->con.graphics, -4, -4);
    prv_eval_void(tc,
                  "particles.emit({x: -0.5, y: -1.5, life: 1, size: 1, kind: particles.RECT, "
                  "color: 7});"
                  "particles.emit({x: 2.5, y: 3.9, life: 1, size: 1, kind: particles.RECT, "
                  "color: 8});"
                  "particles.draw();");
    dtr_gfx_camera(tc->con.graphics, 0, 0);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(tc->con.graphics, 3, 2), 7);
    DTR_ASSERT_EQ_INT(dtr_gfx_pget(tc->con.graphics, 6, 7), 8);

    dtr_gfx_destroy(tc->con.graphics);
    tc->con.graphics = NULL;
    dtr_particles_destroy(tc->con.particles);
    tc->con.particles = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_particles_emit_update(void)
{
    test_ctx_t *tc = prv_setup();

    // particles.draw() requires graphics; only test emit/update/clear/count here
    tc->con.particles = dtr_particles_create();
    DTR_ASSERT_NOT_NULL(tc->con.particles);

    prv_register(tc, dtr_particles_api_register);

    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.count()"), 0);

    // Single emit
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.emit({x:1,y:2,life:0.5,color:7})"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.count()"), 1);

    // Burst
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.emit({x:0,y:0,vx:10,count:8,spread:1,life:0.5})"),
                      8);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.count()"), 9);

    // Update beyond all lifetimes — every particle should retire
    prv_eval_void(tc, "particles.update(2.0)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.count()"), 0);

    // Without graphics a missing colour is white, slot 1; with it, the current colour
    prv_eval_void(tc, "particles.emit({life:1})");
    DTR_ASSERT_EQ_INT(tc->con.particles->pool[0].color0, 1);
    DTR_ASSERT_EQ_INT(tc->con.particles->pool[0].color1, 1);
    prv_eval_void(tc, "particles.clear()");
    tc->con.graphics = dtr_gfx_create(8, 8);
    DTR_ASSERT_NOT_NULL(tc->con.graphics);
    dtr_gfx_color(tc->con.graphics, 9);
    prv_eval_void(tc, "particles.emit({life:1})");
    DTR_ASSERT_EQ_INT(tc->con.particles->pool[0].color0, 9);
    dtr_gfx_destroy(tc->con.graphics);
    tc->con.graphics = NULL;

    // clear() resets state
    prv_eval_void(tc, "particles.emit({life:1})");
    prv_eval_void(tc, "particles.clear()");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.count()"), 0);

    // Constants exposed
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.PIXEL"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.RECT"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "particles.CIRCLE"), 2);

    dtr_particles_destroy(tc->con.particles);
    tc->con.particles = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Cart API tests
// ==================================================================

static void test_cart_dset_dget(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cart_api_register);
    prv_eval_void(tc, "cart.dset(0, 42.5)");
    DTR_ASSERT(fabs(prv_eval_f64(tc, "cart.dget(0)") - 42.5) < 0.01);
    prv_eval_void(tc, "cart.dset(63, -1.0)");
    DTR_ASSERT(fabs(prv_eval_f64(tc, "cart.dget(63)") - (-1.0)) < 0.01);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_cart_dget_default(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cart_api_register);
    DTR_ASSERT(fabs(prv_eval_f64(tc, "cart.dget(0)")) < 0.01);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_cart_metadata(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cart_api_register);
    // Default cart has empty metadata strings
    DTR_ASSERT(prv_eval_bool(tc, "typeof cart.title() === 'string'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof cart.author() === 'string'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof cart.version() === 'string'"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_synth_set_null_leaves_no_exception(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_synth_api_register);
    DTR_ASSERT(!prv_eval_bool(tc, "synth.set(0, null)"));
    DTR_ASSERT(!prv_eval_bool(tc, "synth.set(0, 5)"));
    DTR_ASSERT(!JS_HasException(tc->rt->ctx));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_cart_save_writes_once_per_frame(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cart_api_register);
    // Writes only mark the save file dirty; dtr_cart_persist_flush (the frame end) writes it
    DTR_ASSERT(!tc->con.cart->save_dirty);
    prv_eval_void(tc, "cart.dset(1, 5); cart.dset(2, 6); cart.save('k', 'v'); cart.delete('k')");
    DTR_ASSERT(tc->con.cart->save_dirty);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "cart.dget(1) + cart.dget(2)"), 11.0, 0.001);
    DTR_ASSERT(dtr_cart_persist_flush(tc->con.cart));
    DTR_ASSERT(!tc->con.cart->save_dirty);
    // Nothing pending: flushing again writes nothing and still succeeds
    DTR_ASSERT(dtr_cart_persist_flush(tc->con.cart));
    // A direct save (quit, pause) clears the mark as well
    prv_eval_void(tc, "cart.dset(3, 1)");
    DTR_ASSERT(tc->con.cart->save_dirty);
    DTR_ASSERT(dtr_cart_persist_save(tc->con.cart));
    DTR_ASSERT(!tc->con.cart->save_dirty);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_cart_unchanged_write_is_not_saved(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cart_api_register);
    prv_eval_void(tc, "cart.dset(1, 5); cart.dset(2, NaN); cart.save('k', 'v')");
    DTR_ASSERT(tc->con.cart->save_dirty);
    DTR_ASSERT(dtr_cart_persist_flush(tc->con.cart));

    // The same values again (a high score written every frame): nothing to write
    prv_eval_void(tc, "cart.dset(1, 5); cart.dset(2, NaN); cart.save('k', 'v')");
    DTR_ASSERT(!tc->con.cart->save_dirty);
    // Nor for a key that is not there, a slot that does not exist, or a default
    prv_eval_void(tc, "cart.delete('nope'); cart.dset(-1, 9); cart.dset(9999, 9); cart.dset(3, 0)");
    DTR_ASSERT(!tc->con.cart->save_dirty);

    // Each real change marks it
    prv_eval_void(tc, "cart.dset(1, 6)");
    DTR_ASSERT(tc->con.cart->save_dirty);
    DTR_ASSERT(dtr_cart_persist_flush(tc->con.cart));
    prv_eval_void(tc, "cart.save('k', 'w')");
    DTR_ASSERT(tc->con.cart->save_dirty);
    DTR_ASSERT(dtr_cart_persist_flush(tc->con.cart));
    prv_eval_void(tc, "cart.delete('k')");
    DTR_ASSERT(tc->con.cart->save_dirty);
    DTR_ASSERT(dtr_cart_persist_flush(tc->con.cart));
    // 0 and -0 are written differently
    prv_eval_void(tc, "cart.dset(3, -0)");
    DTR_ASSERT(tc->con.cart->save_dirty);
    DTR_ASSERT(dtr_cart_persist_flush(tc->con.cart));

    // The longest value is kept, and saved once
    DTR_ASSERT_EQ_INT(
        prv_eval_i32(tc, "globalThis.big = 'x'.repeat(4095); cart.save('long', big) ? 1 : 0"), 1);
    DTR_ASSERT(tc->con.cart->save_dirty);
    DTR_ASSERT(dtr_cart_persist_flush(tc->con.cart));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "cart.save('long', big) ? 1 : 0"), 1);
    DTR_ASSERT(!tc->con.cart->save_dirty);

    // One byte more is refused: false, no write, and the value before it stays
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "cart.save('long', big + 'y') ? 1 : 0"), 0);
    DTR_ASSERT(!tc->con.cart->save_dirty);
    DTR_ASSERT(tc->con.cart->save_warned);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "cart.load('long') === big ? 1 : 0"), 1);
    // A NUL would cut it short: refused too
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "cart.save('long', 'abc\\0def') ? 1 : 0"), 0);
    DTR_ASSERT(!tc->con.cart->save_dirty);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "cart.load('long') === big ? 1 : 0"), 1);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_cart_kv_roundtrip(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cart_api_register);
    prv_eval_void(tc, "cart.save('testkey', 'testval')");
    DTR_ASSERT(prv_eval_bool(tc, "cart.has('testkey')"));
    DTR_ASSERT(prv_eval_bool(tc, "cart.load('testkey') === 'testval'"));
    prv_eval_void(tc, "cart.delete('testkey')");
    DTR_ASSERT(!prv_eval_bool(tc, "cart.has('testkey')"));
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// API registration test
// ==================================================================

static void test_register_all_namespaces(void)
{
    test_ctx_t *tc = prv_setup();

    // Register the namespaces we can safely use without graphics
    prv_register(tc, dtr_math_api_register);
    prv_register(tc, dtr_key_api_register);
    prv_register(tc, dtr_evt_api_register);
    prv_register(tc, dtr_input_api_register);
    prv_register(tc, dtr_col_api_register);
    prv_register(tc, dtr_pad_api_register);
    prv_register(tc, dtr_mouse_api_register);
    prv_register(tc, dtr_touch_api_register);
    prv_register(tc, dtr_tween_api_register);
    prv_register(tc, dtr_sys_api_register);
    prv_register(tc, dtr_cart_api_register);

    // Verify all namespaces are accessible
    DTR_ASSERT(prv_eval_bool(tc, "typeof math === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof key === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof evt === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof input === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof col === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof pad === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof mouse === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof touch === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof tween === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof sys === 'object'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof cart === 'object'"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Runner
// ==================================================================

static void test_sfx_mus_without_device(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sfx_api_register);
    prv_register(tc, dtr_mus_api_register);
    // No audio device in this console: nothing plays, and the calls say so
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(0)"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(0, 1)"), -1);
    DTR_ASSERT(!prv_eval_bool(tc, "sfx.playing()"));
    prv_eval_void(tc, "sfx.stop()");
    DTR_ASSERT(!prv_eval_bool(tc, "mus.play(0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "mus.playing()"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "mus.current()"), -1);
    prv_eval_void(tc, "mus.stop()");

    // Removed with file-based audio
    DTR_ASSERT(prv_eval_bool(tc,
                             "typeof sfx.getVolume === 'undefined' && "
                             "typeof mus.getVolume === 'undefined'"));
    prv_teardown(tc);
    DTR_PASS();
}

// sfx.play and mus.play take the names the files give, read into the store by the loaders
static void test_sfx_mus_names(void)
{
    static const int8_t SONG[][2] = {{1, 0}, {2, 0}, {1, 0}};
    dtr_synth_name_t    names[DTR_SYNTH_MAX_SFX];
    dtr_synth_store_t  *other;
    dtr_synth_store_t  *store;
    test_ctx_t         *tc;

    tc    = prv_setup();
    store = tc->con.synth;
    SDL_zeroa(names);
    SDL_strlcpy(names[2].text, "jump", sizeof(names[2].text));
    SDL_strlcpy(names[5].text, "jump", sizeof(names[5].text));
    SDL_strlcpy(names[7].text, "jump 2", sizeof(names[7].text));
    SDL_memset(names[9].text, 'x', sizeof(names[9].text) - 1);

    // The whole name, as it is written, and the first that has it
    dtr_synth_api_set_names(store, names, false);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "jump", false), 2);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "jump 2", false), 7);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "jum", false), -1);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "Jump", false), -1);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "", false), -1);
    // One longer than a slot keeps finds its own
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "globalThis.long = 'x'.repeat(80), 0"), 0);
    prv_register(tc, dtr_sfx_api_register);
    prv_register(tc, dtr_mus_api_register);
    {
        char long_name[81];

        SDL_memset(long_name, 'x', 80);
        long_name[80] = '\0';
        DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, long_name, false), 9);
        long_name[62] = '\0';
        DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, long_name, false), -1);
    }

    // The patterns have names of their own
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "jump", true), -1);
    SDL_zeroa(names);
    SDL_strlcpy(names[1].text, "theme", sizeof(names[1].text));
    dtr_synth_api_set_names(store, names, true);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "theme", true), 1);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "theme", false), -1);

    // They go with the sounds, and with the music, into another program
    other = dtr_synth_store_create();
    DTR_ASSERT(other != NULL);
    dtr_synth_api_copy(other, store, true, false);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(other, "jump", false), 2);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(other, "theme", true), -1);
    dtr_synth_api_copy(other, store, false, true);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(other, "theme", true), 1);
    dtr_synth_store_destroy(other);

    // With nothing to hear it on, or no such name, nothing plays and nothing throws
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play('jump')"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play('no such sound')"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(long)"), -1);
    DTR_ASSERT(!prv_eval_bool(tc, "mus.play('no such song')"));

    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(1, [{pitch: 49, waveform: 0, volume: 7}], 32)"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(2, [{pitch: 52, waveform: 1, volume: 7}], 32)"));
    prv_load_patterns(tc, SONG, 3);
    dtr_synth_api_set_names(store, names, true);

    // synth.set changes the notes of a sound, not what it is called
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play('jump')"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play('jump', 3)"), 3);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play('jump', 4)"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play('theme')"), -1);
    // Text is a name, also when it looks like a number
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play('2')"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play('')"), -1);

    DTR_ASSERT(prv_eval_bool(tc, "mus.play('theme') && mus.current() === 1"));
    // New names alone leave the music as it plays
    dtr_synth_api_set_names(store, NULL, true);
    DTR_ASSERT(prv_eval_bool(tc, "mus.current() === 1"));
    // A song that is not there stops what plays, as one with a bad number does
    DTR_ASSERT(prv_eval_bool(tc, "!mus.play('theme') && !mus.playing()"));

    // A new bank comes with its own names, or with none
    prv_load_patterns(tc, SONG, 3);
    DTR_ASSERT_EQ_INT(dtr_synth_api_find(store, "theme", true), -1);

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sfx_mus_play_synth(void)
{
    static const int8_t SONG[][2] = {{2, DTR_MUS_FLAG_LOOP_BACK}};
    test_ctx_t         *tc;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    prv_register(tc, dtr_sfx_api_register);
    prv_register(tc, dtr_mus_api_register);

    // Speed 32: each SFX plays for 8 s, so it is still going when checked
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(1, [{pitch: 49, waveform: 0, volume: 7}], 32)"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(2, [{pitch: 52, waveform: 1, volume: 7}], 32)"));

    // Any channel: the first silent one
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1)"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1)"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1, 3)"), 3);
    DTR_ASSERT(prv_eval_bool(tc, "sfx.playing(0) && sfx.playing(3) && sfx.playing()"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(256)"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1, 4)"), -1);

    // Music on channel 0; with every channel busy, sfx takes one the music is not using
    prv_load_patterns(tc, SONG, 1);
    DTR_ASSERT(prv_eval_bool(tc, "mus.play(0)"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.playing() && mus.current() === 0"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1)"), 2);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1)"), 1);

    // sfx.stop() leaves the music's channel alone
    prv_eval_void(tc, "sfx.stop()");
    for (int32_t tries = 0; tries < 200 && prv_eval_bool(tc, "sfx.playing()"); ++tries) {
        SDL_Delay(5); // the stopped voices fade out over 128 samples
    }
    DTR_ASSERT(!prv_eval_bool(tc, "sfx.playing()"));
    DTR_ASSERT(prv_eval_bool(tc, "sfx.playing(0)"));

    // Music only touches its own channels: a pattern change or mus.stop() keeps channel 2
    SDL_PauseAudioDevice(tc->con.audio->synth_device); // the test renders the voices itself
    SDL_Delay(50); // a pull already under way when paused finishes first
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(3, [{pitch: 49, waveform: 0, volume: 7}], 32, 0, 1)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(3, 2)"), 2); // loops: still going when checked
    dtr_synth_music_pump(tc->con.synth, -1, dtr_synth_music_left(tc->con.synth, 0));
    dtr_synth_music_update(tc->con.synth, tc->con.audio, 0.0);
    DTR_ASSERT_EQ_INT(dtr_synth_music_left(tc->con.synth, 0), 8 * DTR_SYNTH_SAMPLE_RATE);
    DTR_ASSERT(prv_eval_bool(tc, "mus.current() === 0 && sfx.playing(2)"));
    SDL_ResumeAudioDevice(tc->con.audio->synth_device);
    prv_eval_void(tc, "mus.stop()");
    DTR_ASSERT(prv_eval_bool(tc, "!mus.playing() && mus.current() === -1"));
    for (int32_t tries = 0; tries < 200 && prv_eval_bool(tc, "sfx.playing(0)"); ++tries) {
        SDL_Delay(5);
    }
    DTR_ASSERT(!prv_eval_bool(tc, "sfx.playing(0)"));
    DTR_ASSERT(prv_eval_bool(tc, "sfx.playing(2)"));
    DTR_ASSERT(!prv_eval_bool(tc, "mus.play(5)")); // an empty pattern

    // The last sound there is, and the last pattern, which plays it
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(255, [{pitch: 49, waveform: 0, volume: 7}], 32)"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.get(255).notes[0].pitch === 49"));
    DTR_ASSERT(!prv_eval_bool(tc, "synth.set(256, [{pitch: 49, waveform: 0, volume: 7}], 32)"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.get(256) === undefined"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(255, 2)"), 2);
    DTR_ASSERT(prv_eval_bool(tc, "sfx.playing(2)"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.set(255, {sfx: [255]}) && mus.play(255)"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.current() === 255 && sfx.playing(0)"));
    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sfx_skips_silent_music_channel(void)
{
    static const int8_t SONG[][2] = {{3, DTR_MUS_FLAG_LOOP_BACK}};
    test_ctx_t         *tc;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    prv_register(tc, dtr_sfx_api_register);
    prv_register(tc, dtr_mus_api_register);

    // SFX 3 lasts a few milliseconds, so the music's channel 0 falls silent mid-pattern
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(1, [{pitch: 49, waveform: 0, volume: 7}], 32)"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.set(3, [{pitch: 49, waveform: 0, volume: 7}], 1)"));
    prv_load_patterns(tc, SONG, 1);
    DTR_ASSERT(prv_eval_bool(tc, "mus.play(0)"));
    for (int32_t tries = 0; tries < 200 && prv_eval_bool(tc, "sfx.playing(0)"); ++tries) {
        SDL_Delay(5);
    }
    DTR_ASSERT(!prv_eval_bool(tc, "sfx.playing(0)"));
    DTR_ASSERT(prv_eval_bool(tc, "mus.current() === 0"));

    // Channel 0 is silent but still the music's; undefined means any channel
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1)"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sfx.play(1, undefined)"), 2);
    DTR_ASSERT(prv_eval_bool(tc, "sfx.playing(undefined)"));
    prv_eval_void(tc, "sfx.stop(undefined)");
    for (int32_t tries = 0; tries < 200 && prv_eval_bool(tc, "sfx.playing()"); ++tries) {
        SDL_Delay(5);
    }
    DTR_ASSERT(!prv_eval_bool(tc, "sfx.playing(1) || sfx.playing(2)"));

    // Asking for an empty pattern stops the music that was playing
    DTR_ASSERT(!prv_eval_bool(tc, "mus.play(5)"));
    DTR_ASSERT(!prv_eval_bool(tc, "mus.playing()"));

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

// The rates a cart asks for are kept within what the engine runs at
static void test_sys_rates(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    tc->con.delta = 0.02f;
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "sys.fps()"), 50.0, 0.01);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "sys.perf().fps"), 50.0, 0.01);

    prv_eval_void(tc, "sys.setTargetFps(0)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetFps()"), 1);
    prv_eval_void(tc, "sys.setTargetFps(1000)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetFps()"), 240);

    prv_eval_void(tc, "sys.setTargetUps(50)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetUps()"), 50);
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "sys.fixedDelta()"), 0.02, 0.0001);
    prv_eval_void(tc, "sys.setTargetUps(1)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetUps()"), 15);
    prv_eval_void(tc, "sys.setTargetUps(1000)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.targetUps()"), 240);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_quit_and_restart(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    tc->con.running = true;
    prv_eval_void(tc, "sys.quit()");
    DTR_ASSERT(!tc->con.running);
    DTR_ASSERT(!tc->con.restart);

    tc->con.running = true;
    prv_eval_void(tc, "sys.restart()");
    DTR_ASSERT(!tc->con.running);
    DTR_ASSERT(tc->con.restart);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_config_display(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    tc->con.cart->display.width         = 160;
    tc->con.cart->display.height        = 90;
    tc->con.cart->display.window_height = 270;
    tc->con.cart->timing.fps            = 30;
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.config('display.width')"), 160);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.config('display.height')"), 90);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.config('display.windowHeight')"), 270);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "sys.config('timing.fps')"), 30);
    // The whole of it says the same
    DTR_ASSERT(prv_eval_bool(tc,
                             "(({ display, timing }) => display.width === 160 &&"
                             " display.height === 90 && timing.fps === 30)(sys.config())"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_sys_perf_markers(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_sys_api_register);
    // One that has not ended is not reported, and ending one that never began gives nothing
    prv_eval_void(tc, "sys.perfBegin('ai')");
    DTR_ASSERT(prv_eval_bool(tc, "Object.keys(sys.perf().markers).length === 0"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.perfEnd('draw') === undefined"));
    DTR_ASSERT(
        prv_eval_bool(tc, "((ms) => ms >= 0 && sys.perf().markers.ai === ms)(sys.perfEnd('ai'))"));
    DTR_ASSERT(prv_eval_bool(tc, "sys.perfEnd('ai') === undefined"));

    // The same name again is the same marker; more than there is room for are left out
    prv_eval_void(tc, "sys.perfBegin('ai'); sys.perfEnd('ai')");
    DTR_ASSERT_EQ_INT(tc->con.perf_marker_count, 1);
    prv_eval_void(
        tc, "for (let n = 0; n < 100; ++n) { sys.perfBegin('m' + n); sys.perfEnd('m' + n); }");
    DTR_ASSERT_EQ_INT(tc->con.perf_marker_count, CONSOLE_MAX_PERF_MARKERS);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "Object.keys(sys.perf().markers).length"),
                      CONSOLE_MAX_PERF_MARKERS);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_synth_set_keeps_notes_in_range(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_synth_api_register);
    prv_eval_void(tc,
                  "synth.set(0, [{ pitch: -5, waveform: -1, volume: -1, effect: -1 },"
                  " { pitch: 200, waveform: 0, volume: 99, effect: 99 }], 8, -4, 99);"
                  "var got = synth.get(0), low = got.notes[0], high = got.notes[1]");
    DTR_ASSERT(prv_eval_bool(
        tc, "low.pitch === 0 && low.waveform === 0 && low.volume === 0 && low.effect === 0"));
    DTR_ASSERT(prv_eval_bool(tc, "high.pitch === 96 && high.volume === 7 && high.effect === 7"));
    DTR_ASSERT(prv_eval_bool(tc, "got.loopStart === 0 && got.loopEnd === 31"));

    // Names and frequencies of pitches: 0 is a rest
    DTR_ASSERT(prv_eval_bool(tc, "synth.noteName(0) === '---' && synth.noteName(1) === 'C-0'"));
    DTR_ASSERT(prv_eval_bool(tc, "synth.pitchFreq(-1) === 0 && synth.pitchFreq(97) === 0"));
    DTR_ASSERT_NEAR(prv_eval_f64(tc, "synth.pitchFreq(49) / synth.pitchFreq(37)"), 2.0, 0.001);

    prv_teardown(tc);
    DTR_PASS();
}

/**
 * \brief           How often a wave goes from below 0 to above it: once a period
 */
static int32_t prv_periods(const int16_t *pcm, int32_t count)
{
    int32_t total;

    total = 0;
    for (int32_t idx = 1; idx < count; ++idx) {
        if (pcm[idx - 1] < 0 && pcm[idx] >= 0) {
            ++total;
        }
    }
    return total;
}

// The effects of notes as they are heard, told by how high and how loud each part of one is
static void test_synth_effects_played(void)
{
    enum { NOTE = 32 * (DTR_SYNTH_SAMPLE_RATE / 128), PART = NOTE / 5 };
    static int16_t s_pcm[2 * NOTE];
    test_ctx_t    *tc;
    int32_t        plain;
    int16_t        last;

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    SDL_PauseAudioDevice(tc->con.audio->synth_device); // the test reads the voices itself
    prv_eval_void(tc,
                  "globalThis.play = (effect, ...pitches) => {"
                  "  synth.set(0, pitches.map((pitch) =>"
                  "    ({ pitch, waveform: 0, volume: 7, effect })), 32);"
                  "  synth.play(0, 0); }");

    prv_eval_void(tc, "play(0, 49, 61)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, 2 * NOTE);
    plain = prv_periods(s_pcm, PART);
    DTR_ASSERT(plain > 10);
    DTR_ASSERT(abs(prv_periods(s_pcm + NOTE - PART, PART) - plain) <= 1);
    // An octave up is twice as high from the start of the note
    DTR_ASSERT(abs(prv_periods(s_pcm + NOTE, PART) - 2 * plain) <= 2);

    // Slide: the second note comes up from the first
    prv_eval_void(tc, "play(1, 49, 61)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, 2 * NOTE);
    DTR_ASSERT(abs(prv_periods(s_pcm, PART) - plain) <= 1);
    DTR_ASSERT(prv_periods(s_pcm + NOTE, PART) < plain * 3 / 2);
    DTR_ASSERT(prv_periods(s_pcm + 2 * NOTE - PART, PART) > plain * 3 / 2);

    // Vibrato: a little above and below the note, where without it each part is the same
    for (int32_t effect = 0; effect <= 2; effect += 2) {
        int32_t most  = 0;
        int32_t least = NOTE;

        prv_eval_void(tc, effect == 0 ? "play(0, 96)" : "play(2, 96)");
        dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE);
        for (int32_t at = 0; at < 8; ++at) {
            int32_t periods = prv_periods(s_pcm + at * (NOTE / 8), NOTE / 8);

            most  = periods > most ? periods : most;
            least = periods < least ? periods : least;
        }
        DTR_ASSERT(least > 100);
        DTR_ASSERT(effect == 0 ? most - least <= 1 : most - least >= 2);
        DTR_ASSERT(most - least < 8);
    }

    // Drop: down to nothing
    prv_eval_void(tc, "play(3, 49)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE);
    DTR_ASSERT(prv_periods(s_pcm, PART) > plain / 2);
    DTR_ASSERT(prv_periods(s_pcm + NOTE - PART, PART) < plain / 4);

    // Fades: from silence, and to it
    prv_eval_void(tc, "play(4, 49)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE);
    DTR_ASSERT(prv_peak(s_pcm, PART) * 3 < prv_peak(s_pcm + NOTE - PART, PART));
    prv_eval_void(tc, "play(5, 49)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE);
    DTR_ASSERT(prv_peak(s_pcm, PART) > 3 * prv_peak(s_pcm + NOTE - PART, PART));

    // Arpeggios: the four notes of a group in turn, all within the first; the slow one half as fast
    for (int32_t slow = 0; slow < 2; ++slow) {
        const int32_t step     = DTR_SYNTH_SAMPLE_RATE / (slow ? 15 : 30);
        int32_t       heard[5] = {0};

        prv_eval_void(tc, slow ? "play(7, 49, 61, 73, 85)" : "play(6, 49, 61, 73, 85)");
        dtr_synth_voice_read(tc->con.synth, 0, s_pcm, 2 * NOTE);
        for (int32_t idx = 0; idx < 5; ++idx) {
            if ((idx + 1) * step > NOTE) {
                break; // the slow one is in its second note by then
            }
            heard[idx] = prv_periods(s_pcm + idx * step, step);
            if (idx > 0 && idx < 4) {
                DTR_ASSERT(heard[idx] > heard[idx - 1] * 3 / 2);
            } else if (idx == 4) {
                DTR_ASSERT(abs(heard[4] - heard[0]) <= 2);
            }
        }
    }

    // Another pitch while the note plays is heard at once, without a click
    prv_eval_void(tc, "play(0, 13)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 2);
    last = s_pcm[NOTE / 2 - 1];
    prv_eval_void(tc, "synth.set(0, [{ pitch: 25, waveform: 0, volume: 7 }], 32)");
    dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE / 4);
    DTR_ASSERT(prv_largest_step(s_pcm, NOTE / 4, last) < 500);

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

/** Each channel has a note of synth.playNote, and the noise of a sound follows its pitch */
static void test_synth_notes_on_channels(void)
{
    enum { NOTE = 32 * (DTR_SYNTH_SAMPLE_RATE / 128), LOUD = 8000 };
    static int16_t s_pcm[NOTE];
    test_ctx_t    *tc;
    int32_t        crossings[2];

    tc            = prv_setup();
    tc->con.audio = dtr_audio_create();
    if (tc->con.audio == NULL) {
        printf("  SKIP (no audio device)\n");
        prv_teardown(tc);
        DTR_PASS();
        return;
    }
    prv_register(tc, dtr_synth_api_register);
    prv_register(tc, dtr_sfx_api_register);
    SDL_PauseAudioDevice(tc->con.audio->synth_device); // the test reads the voices itself

    // Notes on two channels are both heard
    prv_eval_void(tc, "synth.playNote(49, 0, 7, 0, 32, 2); synth.playNote(49, 0, 7, 0, 32, 3)");
    for (int32_t channel = 2; channel < DTR_SYNTH_CHANNELS; ++channel) {
        dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS + channel, s_pcm, NOTE / 4);
        DTR_ASSERT(prv_peak(s_pcm, NOTE / 4) > LOUD);
    }

    // Stopping a channel stops its note and no other. A note that fades out gets no louder, so one
    // that began silent stays so
    prv_eval_void(tc,
                  "sfx.setVolume(0); synth.playNote(49, 0, 7, 0, 32, 0); "
                  "synth.playNote(49, 0, 7, 0, 32, 1); synth.stop(0); sfx.setVolume(1)");
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS, s_pcm, NOTE / 4);
    DTR_ASSERT_EQ_INT(prv_peak(s_pcm, NOTE / 4), 0);
    dtr_synth_voice_read(tc->con.synth, DTR_SYNTH_CHANNELS + 1, s_pcm, NOTE / 4);
    DTR_ASSERT(prv_peak(s_pcm, NOTE / 4) > LOUD);

    // Noise of an SFX: a high note goes through zero far more often than a low one
    for (int32_t high = 0; high < 2; ++high) {
        prv_eval_void(tc,
                      high ? "synth.set(0, [{ pitch: 73, waveform: 6, volume: 7 }], 32)" :
                             "synth.set(0, [{ pitch: 25, waveform: 6, volume: 7 }], 32)");
        prv_eval_void(tc, "synth.play(0, 0)");
        dtr_synth_voice_read(tc->con.synth, 0, s_pcm, NOTE);
        crossings[high] = 0;
        for (int32_t idx = 1; idx < NOTE; ++idx) {
            crossings[high] += (s_pcm[idx] > 0) != (s_pcm[idx - 1] > 0) ? 1 : 0;
        }
    }
    DTR_ASSERT(crossings[0] > 0);
    DTR_ASSERT(crossings[1] > crossings[0] * 8);

    prv_release_synth(tc);
    dtr_audio_destroy(tc->con.audio);
    tc->con.audio = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("test_api_bridge");
    dtr_test_use_save_dir();

    // Math API — 22 tests
    DTR_RUN_TEST(test_math_flr);
    DTR_RUN_TEST(test_math_ceil);
    DTR_RUN_TEST(test_math_round);
    DTR_RUN_TEST(test_math_trunc);
    DTR_RUN_TEST(test_math_abs);
    DTR_RUN_TEST(test_math_sign);
    DTR_RUN_TEST(test_math_min_max);
    DTR_RUN_TEST(test_math_mid);
    DTR_RUN_TEST(test_math_sqrt_pow);
    DTR_RUN_TEST(test_math_trig);
    DTR_RUN_TEST(test_math_inverse_trig);
    DTR_RUN_TEST(test_math_lerp);
    DTR_RUN_TEST(test_math_unlerp);
    DTR_RUN_TEST(test_math_remap);
    DTR_RUN_TEST(test_math_clamp);
    DTR_RUN_TEST(test_math_smoothstep);
    DTR_RUN_TEST(test_math_pingpong);
    DTR_RUN_TEST(test_math_dist);
    DTR_RUN_TEST(test_math_angle);
    DTR_RUN_TEST(test_math_rnd);
    DTR_RUN_TEST(test_math_rnd_int);
    DTR_RUN_TEST(test_math_rnd_range);
    DTR_RUN_TEST(test_math_seed);
    DTR_RUN_TEST(test_math_constants);

    // Key API — 5 tests
    DTR_RUN_TEST(test_key_btn_default);
    DTR_RUN_TEST(test_key_btn_after_press);
    DTR_RUN_TEST(test_key_btnp);
    DTR_RUN_TEST(test_key_btnr);
    DTR_RUN_TEST(test_key_name);
    DTR_RUN_TEST(test_key_punctuation);

    // Event API — 5 tests
    DTR_RUN_TEST(test_evt_on_emit);
    DTR_RUN_TEST(test_evt_once);
    DTR_RUN_TEST(test_evt_off);
    DTR_RUN_TEST(test_evt_emit_payload);
    DTR_RUN_TEST(test_evt_invalid_args);
    DTR_RUN_TEST(test_evt_once_off_self_during_flush);
    DTR_RUN_TEST(test_evt_off_self_during_flush);
    DTR_RUN_TEST(test_evt_off_next_during_flush);
    DTR_RUN_TEST(test_evt_once_reregister_during_flush);
    DTR_RUN_TEST(test_evt_nested_flush);

    // Input API — 6 tests
    DTR_RUN_TEST(test_input_btn_unmapped);
    DTR_RUN_TEST(test_input_map_btn);
    DTR_RUN_TEST(test_input_btnp);
    DTR_RUN_TEST(test_input_axis);
    DTR_RUN_TEST(test_input_axis_threshold);
    DTR_RUN_TEST(test_input_clear);
    DTR_RUN_TEST(test_input_get);
    DTR_RUN_TEST(test_input_name);
    DTR_RUN_TEST(test_input_no_args);

    // Collision API — 6 tests
    DTR_RUN_TEST(test_col_rect);
    DTR_RUN_TEST(test_col_circ);
    DTR_RUN_TEST(test_col_point_rect);
    DTR_RUN_TEST(test_col_point_circ);
    DTR_RUN_TEST(test_col_circ_rect);
    DTR_RUN_TEST(test_col_edges);

    // Pad API — 6 tests
    DTR_RUN_TEST(test_pad_count_and_connected);
    DTR_RUN_TEST(test_pad_btn_default);
    DTR_RUN_TEST(test_pad_axis_default);
    DTR_RUN_TEST(test_pad_name);
    DTR_RUN_TEST(test_pad_deadzone);
    DTR_RUN_TEST(test_pad_rumble);
    DTR_RUN_TEST(test_pad_rumble_args);
    DTR_RUN_TEST(test_old_calls_warn);

    // Mouse API — 5 tests
    DTR_RUN_TEST(test_mouse_pos_default);
    DTR_RUN_TEST(test_mouse_btn_default);
    DTR_RUN_TEST(test_mouse_btn_press);
    DTR_RUN_TEST(test_mouse_show_hide);
    DTR_RUN_TEST(test_mouse_locked);
    DTR_RUN_TEST(test_mouse_pos_set);

    // Touch API — 5 tests
    DTR_RUN_TEST(test_touch_count_default);
    DTR_RUN_TEST(test_touch_active_default);
    DTR_RUN_TEST(test_touch_finger_down);
    DTR_RUN_TEST(test_touch_position);
    DTR_RUN_TEST(test_touch_released);

    // Tween API — 9 tests
    DTR_RUN_TEST(test_tween_ease_linear);
    DTR_RUN_TEST(test_tween_ease_endpoints);
    DTR_RUN_TEST(test_tween_cancel_invalid);
    DTR_RUN_TEST(test_tween_seq_cancel_out_of_range);
    DTR_RUN_TEST(test_tween_release_runtime_frees_promises);
    DTR_RUN_TEST(test_tween_sequence_basic);
    DTR_RUN_TEST(test_tween_sequential_never_runs_out);
    DTR_RUN_TEST(test_tween_stale_handle_is_not_the_new_tween);
    DTR_RUN_TEST(test_tween_full_pool_warns);
    DTR_RUN_TEST(test_tween_refused_has_a_promise);
    DTR_RUN_TEST(test_tween_functions_take_a_sequence);
    DTR_RUN_TEST(test_tween_vals);
    DTR_RUN_TEST(test_tween_stale_sequence_handle);
    DTR_RUN_TEST(test_tween_update_default);
    DTR_RUN_TEST(test_tween_finished_promise_resolves_before_reuse);
    DTR_RUN_TEST(test_tween_sequence_invalid);
    DTR_RUN_TEST(test_tween_parallel_basic);
    DTR_RUN_TEST(test_tween_parallel_empty);
    DTR_RUN_TEST(test_tween_seq_val);
    DTR_RUN_TEST(test_tween_seq_done_cancel);

    // Synth API — 2 tests
    DTR_RUN_TEST(test_synth_plays_on_device);
    DTR_RUN_TEST(test_synth_without_device);
    DTR_RUN_TEST(test_synth_load_sfx_bank);
    DTR_RUN_TEST(test_synth_set_clamps_speed);
    DTR_RUN_TEST(test_synth_music_sequence);
    DTR_RUN_TEST(test_synth_music_audio_clock);
    DTR_RUN_TEST(test_synth_music_audio_clock_lag);
    DTR_RUN_TEST(test_synth_music_audio_clock_stall);
    DTR_RUN_TEST(test_mus_set_get);
    DTR_RUN_TEST(test_mus_mute);
    DTR_RUN_TEST(test_synth_music_plays_voices);
    DTR_RUN_TEST(test_synth_env_set_get);
    DTR_RUN_TEST(test_synth_env_played);
    DTR_RUN_TEST(test_synth_notes_on_channels);
    DTR_RUN_TEST(test_synth_own_waves);
    DTR_RUN_TEST(test_synth_env_zero_default);

    // Sys API — 7 tests
    DTR_RUN_TEST(test_sys_dimensions);
    DTR_RUN_TEST(test_sys_vsync);
    DTR_RUN_TEST(test_sys_window_size);
    DTR_RUN_TEST(test_sys_config_audio);
    DTR_RUN_TEST(test_sys_target_fps);
    DTR_RUN_TEST(test_sys_version);
    DTR_RUN_TEST(test_sys_platform);
    DTR_RUN_TEST(test_sys_locales);
    DTR_RUN_TEST(test_sys_stat_is_gone);
    DTR_RUN_TEST(test_sys_perf_times);
    DTR_RUN_TEST(test_sys_has_no_pause);
    DTR_RUN_TEST(test_sys_clipboard_needs_paste_shortcut);
    DTR_RUN_TEST(test_sys_clipboard_is_per_cart);
    DTR_RUN_TEST(test_api_throwing_argument_leaves_no_exception);
    DTR_RUN_TEST(test_api_undefined_is_left_out);
    DTR_RUN_TEST(test_sys_time_delta);
    DTR_RUN_TEST(test_sys_log_no_crash);
    DTR_RUN_TEST(test_sys_file_io_roundtrip);
    DTR_RUN_TEST(test_sys_file_sandbox);
    DTR_RUN_TEST(test_sys_list_dirs_with_and_without_slash);
    DTR_RUN_TEST(test_math_noise);
    DTR_RUN_TEST(test_math_noise_extreme_inputs);
    DTR_RUN_TEST(test_col_rect_int_edge);
    DTR_RUN_TEST(test_particles_emit_update);
    DTR_RUN_TEST(test_particles_draw_extreme_positions);
    DTR_RUN_TEST(test_particles_draw_rounds_down);

    // Cart API — 4 tests
    DTR_RUN_TEST(test_cart_dset_dget);
    DTR_RUN_TEST(test_cart_dget_default);
    DTR_RUN_TEST(test_cart_metadata);
    DTR_RUN_TEST(test_cart_kv_roundtrip);
    DTR_RUN_TEST(test_cart_save_writes_once_per_frame);
    DTR_RUN_TEST(test_cart_unchanged_write_is_not_saved);
    DTR_RUN_TEST(test_synth_set_null_leaves_no_exception);

    // Registration — 1 test
    DTR_RUN_TEST(test_register_all_namespaces);
    DTR_RUN_TEST(test_sfx_mus_without_device);
    DTR_RUN_TEST(test_sfx_mus_names);
    DTR_RUN_TEST(test_sfx_mus_play_synth);
    DTR_RUN_TEST(test_sfx_skips_silent_music_channel);
    DTR_RUN_TEST(test_mus_mute_keeps_time);
    DTR_RUN_TEST(test_volume_values);
    DTR_RUN_TEST(test_volume_heard);
    DTR_RUN_TEST(test_mus_set_while_playing);
    DTR_RUN_TEST(test_sys_rates);
    DTR_RUN_TEST(test_sys_quit_and_restart);
    DTR_RUN_TEST(test_sys_config_display);
    DTR_RUN_TEST(test_sys_perf_markers);
    DTR_RUN_TEST(test_synth_set_keeps_notes_in_range);
    DTR_RUN_TEST(test_synth_effects_played);

    DTR_TEST_END();
}
