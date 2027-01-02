/**
 * \file            test_api_bridge_gfx.c
 * \brief           Unit tests for JS API bridge functions that need a
 *                  graphics context (gfx, cam, ui)
 *
 * Uses a small framebuffer and no windowing — safe for headless CI.
 */

#include "api/api_common.h"
#include "cart.h"
#include "graphics.h"
#include "input.h"
#include "mouse.h"
#include "runtime.h"
#include "test_harness.h"
#include "ui.h"
#include "ui_text.h"

#include <math.h>
#include <stdio.h>
#include <string.h>

#define TW 32
#define TH 32

// ==================================================================
// Test context
// ==================================================================

typedef struct test_ctx {
    dtr_console_t  con;
    dtr_runtime_t *rt;
} test_ctx_t;

static test_ctx_t *prv_setup(void)
{
    test_ctx_t *tc;

    tc = DTR_CALLOC(1, sizeof(test_ctx_t));
    DTR_ASSERT(tc != NULL);

    tc->con.fb_width  = TW;
    tc->con.fb_height = TH;

    tc->con.graphics = dtr_gfx_create(TW, TH);
    tc->con.cart     = dtr_cart_create();

    DTR_ASSERT(tc->con.graphics != NULL);
    DTR_ASSERT(tc->con.cart != NULL);

    tc->rt = dtr_runtime_create(&tc->con, 8, 2048);
    DTR_ASSERT(tc->rt != NULL);
    tc->con.runtime = tc->rt;

    return tc;
}

static void prv_teardown(test_ctx_t *tc)
{
    dtr_runtime_destroy(tc->rt);
    dtr_cart_destroy(tc->con.cart);
    dtr_gfx_destroy(tc->con.graphics);
    DTR_FREE(tc);
}

static void prv_register(test_ctx_t *tc, void (*fn)(JSContext *, JSValue))
{
    JSValue global;

    global = JS_GetGlobalObject(tc->rt->ctx);
    fn(tc->rt->ctx, global);
    JS_FreeValue(tc->rt->ctx, global);
}

static double prv_eval_f64(test_ctx_t *tc, const char *code)
{
    JSValue val;
    double  result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_ToFloat64(tc->rt->ctx, &result, val);
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

static int32_t prv_eval_i32(test_ctx_t *tc, const char *code)
{
    JSValue val;
    int32_t result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_ToInt32(tc->rt->ctx, &result, val);
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

static bool prv_eval_bool(test_ctx_t *tc, const char *code)
{
    JSValue val;
    bool    result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    result = JS_ToBool(tc->rt->ctx, val) != 0;
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

static void prv_eval_void(test_ctx_t *tc, const char *code)
{
    JSValue val;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_FreeValue(tc->rt->ctx, val);
}

// ==================================================================
// GFX API tests
// ==================================================================

static void test_gfx_cls(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(7)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(15, 15)"), 7);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_dl_end_warns_once(void)
{
    test_ctx_t *tc = prv_setup();
    char        code[160];

    prv_register(tc, dtr_gfx_api_register);
    // A full list draws without a warning
    SDL_snprintf(code,
                 sizeof(code),
                 "gfx.dlBegin(); for (let i = 0; i < %d; i++) gfx.dlSpr(0, 0, 0, 0); gfx.dlEnd()",
                 CONSOLE_MAX_DRAW_CMDS);
    prv_eval_void(tc, code);
    DTR_ASSERT(!tc->con.graphics->draw_list.warned);
    // One more is dropped, and warned of
    SDL_snprintf(code,
                 sizeof(code),
                 "gfx.dlBegin(); for (let i = 0; i <= %d; i++) gfx.dlSpr(0, 0, 0, 0); gfx.dlEnd()",
                 CONSOLE_MAX_DRAW_CMDS);
    prv_eval_void(tc, code);
    DTR_ASSERT(tc->con.graphics->draw_list.warned);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_pset_pget(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc, "gfx.pset(5, 5, 12)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(5, 5)"), 12);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_line(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc, "gfx.line(0, 0, 10, 0, 3)");
    // First pixel on the line should be colored
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 3);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(5, 0)"), 3);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_rectfill(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc, "gfx.rectfill(2, 2, 6, 6, 9)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(4, 4)"), 9);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_rect(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc, "gfx.rect(2, 2, 10, 10, 5)");
    // Corner pixel on the outline
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(2, 2)"), 5);
    // Interior should be transparent (cls color)
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(5, 5)"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_circ(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc, "gfx.circfill(16, 16, 5, 11)");
    // Center should be filled
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(16, 16)"), 11);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_print(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(0)");
    // print should not crash; textWidth gives the advance
    prv_eval_void(tc, "gfx.print('A', 0, 0, 7)");
    int32_t w = prv_eval_i32(tc, "gfx.textWidth('A')");
    DTR_ASSERT(w > 0);

    // A scale: each font pixel a block, the text as many times the size
    prv_eval_void(tc, "gfx.cls(0); gfx.print('A', 0, 0, 7, 2)");
    // The top row of 'A' is .XX. : at 2, x 2 to 5 of rows 0 and 1
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc,
                                   "gfx.pget(1, 0) * 1000 + gfx.pget(2, 0) * 100 + "
                                   "gfx.pget(5, 1) * 10 + gfx.pget(6, 0)"),
                      770);
    prv_eval_void(tc, "gfx.cls(0); gfx.print('A', 0, 0, 7, undefined)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(2, 0) * 10 + gfx.pget(3, 0)"), 70);
    // Not a whole number from 1 to 16: a RangeError
    DTR_ASSERT(prv_eval_bool(tc,
                             "['0', '1.5', '17', 'NaN', '-2'].every(s => {"
                             "  try { gfx.print('A', 0, 0, 7, Number(s)); return false; }"
                             "  catch (e) { return e instanceof RangeError; } })"));
    prv_teardown(tc);
    DTR_PASS();
}

/** -1 is a place like any other; the text cursor's is for what is left out, each on its own */
static void test_gfx_print_place(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    // Where the text's top left pixel is: the cursor is left at the text's end, on its line
    prv_eval_void(tc,
                  "function at(...place) {"
                  "  gfx.cls(0); gfx.cursor(12, 16); gfx.print('#', ...place);"
                  "  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++)"
                  "    if (gfx.pget(x, y) !== 0) return x + ',' + y;"
                  "  return 'none';"
                  "}"
                  "var from = (x, y) => { gfx.cls(0); gfx.camera(-x, -y); gfx.print('#', 0, 0);"
                  "  gfx.camera(); for (let j = 0; j < 32; j++) for (let i = 0; i < 32; i++)"
                  "    if (gfx.pget(i, j) !== 0) return i + ',' + j; return 'none'; };");
    DTR_ASSERT(prv_eval_bool(tc, "at(-1, -1) === from(-1, -1)"));
    DTR_ASSERT(prv_eval_bool(tc, "at(-1, 5) === from(-1, 5)"));
    DTR_ASSERT(prv_eval_bool(tc, "at() === from(12, 16)"));
    DTR_ASSERT(prv_eval_bool(tc, "at(undefined, 5) === from(12, 5)"));
    DTR_ASSERT(prv_eval_bool(tc, "at(5) === from(5, 16)"));
    // The places differ, or the ones above would say nothing
    DTR_ASSERT(prv_eval_bool(tc, "from(-1, -1) !== from(12, 16) && from(12, 16) !== 'none'"));
    prv_teardown(tc);
    DTR_PASS();
}

/** sspr and dlSspr take flipX and flipY last, and draw a sprite then as spr does */
static void test_gfx_sspr_flips_like_spr(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc,
                  "gfx.sheetCreate(16, 16, 8, 8);"
                  "for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)"
                  "  gfx.sset(8 + x, y, 1 + x + 8 * y);"
                  "function picture(draw) {"
                  "  gfx.cls(0); draw();"
                  "  let seen = '';"
                  "  for (let j = 0; j < 16; j++) for (let i = 0; i < 16; i++)"
                  "    seen += gfx.pget(i, j) + ',';"
                  "  return seen;"
                  "}"
                  "function same(...flips) {"
                  "  const want = picture(() => gfx.spr(1, 3, 4, 1, 1, ...flips));"
                  "  const now = picture(() => gfx.sspr(8, 0, 8, 8, 3, 4, 8, 8, ...flips));"
                  "  const listed = picture(() => {"
                  "    gfx.dlBegin(); gfx.dlSspr(0, 8, 0, 8, 8, 3, 4, 8, 8, ...flips); gfx.dlEnd();"
                  "  });"
                  "  return now === want && listed === want;"
                  "}");
    DTR_ASSERT(prv_eval_bool(tc, "same()"));
    DTR_ASSERT(prv_eval_bool(tc, "same(true)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(false, true)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(true, true)"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "picture(() => gfx.spr(1, 3, 4)) !== "
                             "picture(() => gfx.sspr(8, 0, 8, 8, 3, 4, 8, 8, true))"));
    prv_teardown(tc);
    DTR_PASS();
}

/** Every function rounds a place down: one toward 0 would draw -0.5 where it draws 0 */
static void test_gfx_places_round_down(void)
{
    static const char *const CALLS[] = {
        "gfx.pset(x, y, 5)",
        "gfx.line(x, y, x + 6, y + 3, 5)",
        "gfx.line(3, 9, x, y, 5)",
        "gfx.rect(x, y, x + 6, y + 6, 5)",
        "gfx.rect(-6, -6, x, y, 5)",
        "gfx.rectfill(x, y, 6, 6, 5)",
        "gfx.rectfill(-6, -6, x, y, 5)",
        "gfx.circ(x, y, 4, 5)",
        "gfx.circfill(x, y, 4, 5)",
        "gfx.tri(x, y, 7, -2, x, y + 7, 5)",
        "gfx.tri(7, -2, x, y, 3, 8, 5)",
        "gfx.tri(7, -2, 3, 8, x, y, 5)",
        "gfx.trifill(x, y, 7, -2, x + 7, y + 7, 5)",
        "gfx.trifill(9, -6, x, y, 7, 9, 5)",
        "gfx.trifill(9, -6, 7, 9, x, y, 5)",
        "gfx.poly([x, y, 7, -2, x + 7, y + 7], 5)",
        "gfx.polyfill([x, y, 7, -2, x + 7, y + 7], 5)",
        "gfx.print('#', x, y, 5)",
        "gfx.printWrapped('#', x, y, 20, 5)",
        "gfx.cursor(x, y); gfx.print('#')",
        "gfx.spr(1, x, y)",
        "gfx.sspr(8, 0, 8, 8, x, y, 12, 12)",
        "gfx.nineSlice(8, 0, 8, 8, x, y, 12, 12, 2)",
        "gfx.sspr(x, y, 16, 8, 0, 0, 16, 8)",
        "gfx.nineSlice(x, y, 16, 8, 0, 0, 20, 12, 2)",
        "gfx.sprRot(1, x, y, 0.5)",
        "gfx.tex(8, 0, 8, 8); gfx.tline(x, y, x + 9, y, 0, 3, 1, 0)",
        "gfx.tex(8, 0, 8, 8); gfx.tline(x, y, x + 4, y + 9, 3, 0, 0, 1)",
        "gfx.tex(x + 8, y + 1, 8, 7); gfx.tline(0, 0, 9, 0, 0, 0, 1, 0)",
        "gfx.sprRot(1, 0, 0, 0, x, y)",
        "gfx.sprAffine(1, x, y, 4, 4, 1, 0)",
        "gfx.dlBegin(); gfx.dlSpr(0, 1, x, y); gfx.dlEnd()",
        "gfx.dlBegin(); gfx.dlSspr(0, 8, 0, 8, 8, x, y, 12, 12); gfx.dlEnd()",
        "gfx.dlBegin(); gfx.dlNineSlice(0, 8, 0, 8, 8, x, y, 12, 12, 2); gfx.dlEnd()",
        "gfx.dlBegin(); gfx.dlSspr(0, x, y, 16, 8, 0, 0, 16, 8); gfx.dlEnd()",
        "gfx.dlBegin(); gfx.dlNineSlice(0, x, y, 16, 8, 0, 0, 20, 12, 2); gfx.dlEnd()",
        "gfx.dlBegin(); gfx.dlSprRot(0, 1, x, y, 0.5); gfx.dlEnd()",
        "gfx.dlBegin(); gfx.dlSprRot(0, 1, 0, 0, 0, x, y); gfx.dlEnd()",
        "gfx.dlBegin(); gfx.dlSprAffine(0, 1, x, y, 4, 4, 1, 0); gfx.dlEnd()",
        "gfx.camera(x, y); gfx.spr(1, 4, 4)",
        "cam.set(x, y); gfx.spr(1, 4, 4)",
        "gfx.camera(); gfx.clip(x, y, 4, 4); gfx.rectfill(0, 0, 31, 31, 5)",
        "gfx.pset(9, 9, 1 + gfx.pget(x - 15, y - 15))",
    };
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_register(tc, dtr_cam_api_register);
    // Each pixel of a sprite differs from its neighbours, and so do those of the screen's corner
    prv_eval_void(tc,
                  "gfx.sheetCreate(16, 16, 8, 8);"
                  "for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++)"
                  "  gfx.sset(8 + x, y, 1 + x + 8 * y);"
                  "function picture(draw, x, y) {"
                  "  gfx.clip(); gfx.camera(); gfx.cls(0); gfx.color(5);"
                  "  gfx.pset(0, 0, 60); gfx.pset(1, 1, 61);"
                  "  gfx.camera(-16, -16); draw(x, y); gfx.camera(); gfx.clip();"
                  "  let seen = '';"
                  "  for (let j = 0; j < 40; j++) for (let i = 0; i < 40; i++)"
                  "    seen += gfx.pget(i, j) + ',';"
                  "  return seen;"
                  "}"
                  "function down(draw) {"
                  "  const at = (x, y) => picture(draw, x, y);"
                  "  return at(-0.5, -0.5) === at(-1, -1) && at(-0.1, 0.9) === at(-1, 0) &&"
                  "    at(0.9, -1.5) === at(0, -2) && at(-1, 0) !== at(0, 0) &&"
                  "    at(0, -1) !== at(0, 0);"
                  "}");
    for (size_t idx = 0; idx < countof(CALLS); ++idx) {
        char code[200];

        (void)snprintf(code, sizeof(code), "down((x, y) => { %s; })", CALLS[idx]);
        if (!prv_eval_bool(tc, code)) {
            (void)printf("%s\n", CALLS[idx]);
            DTR_ASSERT(false);
        }
    }
    // On the sheet as on the screen: beside it there is no pixel
    prv_eval_void(tc, "gfx.sset(0, 0, 3); gfx.sset(-0.5, 0, 9); gfx.sset(0, -0.5, 9)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.sget(0.9, 0.9)"), 3);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.sget(-0.5, 0) + gfx.sget(0, -0.5)"), 0);
    // What is no number is 0, as ever, and what is too far for 32 bits doesn't come round
    prv_eval_void(tc, "gfx.camera(NaN, undefined)");
    DTR_ASSERT(prv_eval_bool(tc, "cam.get().x === 0 && cam.get().y === 0"));
    prv_eval_void(tc, "gfx.camera(4294967301, -Infinity)");
    DTR_ASSERT(prv_eval_bool(tc, "cam.get().x === 2147483647 && cam.get().y === -2147483648"));
    prv_eval_void(tc, "gfx.camera('-2.5', { valueOf() { throw new Error('no'); } })");
    DTR_ASSERT(prv_eval_bool(tc, "cam.get().x === -3 && cam.get().y === 0"));
    prv_teardown(tc);
    DTR_PASS();
}

/** tex and tline as a cart calls them */
static void test_gfx_tline(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    // Color 1 + x + 16 * y of the sheet at x, y
    prv_eval_void(tc,
                  "gfx.sheetCreate(16, 8, 8, 8);"
                  "for (let y = 0; y < 8; y++) for (let x = 0; x < 16; x++)"
                  "  gfx.sset(x, y, 1 + x + 16 * y);"
                  "function row(...args) {"
                  "  gfx.cls(0); gfx.tline(...args);"
                  "  return [0, 1, 2, 3, 4, 5].map((x) => gfx.pget(x, 2)).join();"
                  "}");
    // The whole sheet until tex says otherwise, and again after tex()
    DTR_ASSERT(prv_eval_bool(tc, "row(0, 2, 4, 2, 14, 1, 1, 0) === '31,32,17,18,19,0'"));
    prv_eval_void(tc, "gfx.tex(8, 0, 2, 8)");
    DTR_ASSERT(prv_eval_bool(tc, "row(0, 2, 4, 2, 0, 1, 1, 0) === '25,26,25,26,25,0'"));
    DTR_ASSERT(prv_eval_bool(tc, "row(0, 2, 4, 2, 0, 0, 0, 0.5) === '9,9,25,25,41,0'"));
    prv_eval_void(tc, "gfx.tex(undefined)");
    DTR_ASSERT(prv_eval_bool(tc, "row(0, 2, 4, 2, 14, 1, 1, 0) === '31,32,17,18,19,0'"));

    // A wall at distance 0 divides by it: whichever number that spoils, there is no line
    DTR_ASSERT(prv_eval_bool(tc,
                             "[0, 1, 2, 3, 4, 5, 6, 7].every((at) =>"
                             "  [NaN, Infinity, -Infinity].every((bad) => {"
                             "    const args = [0, 2, 4, 2, 0, 0, 1, 0];"
                             "    args[at] = bad;"
                             "    return row(...args) === '0,0,0,0,0,0';"
                             "  }))"));
    // What is left out is 0
    DTR_ASSERT(prv_eval_bool(tc, "row(0, 2, 2, 2) === '1,1,1,0,0,0'"));
    prv_eval_void(tc, "gfx.tex(0, 0, 0, 8)");
    DTR_ASSERT(prv_eval_bool(tc, "row(0, 2, 4, 2, 0, 0, 1, 0) === '0,0,0,0,0,0'"));
    prv_teardown(tc);
    DTR_PASS();
}

/** The light on tline as a cart sets it, and what it is told when a size is wrong */
static void test_gfx_light(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc,
                  "gfx.sheetCreate(8, 8, 8, 8);"
                  "for (let x = 0; x < 8; x++) gfx.sset(x, 0, 1);"
                  "const table = new Uint8Array(2 * 2 * 256);"
                  "for (let i = 0; i < 1024; i++) table[i] = 10 + (i >> 8);"
                  "function row() {"
                  "  gfx.cls(0); gfx.tline(0, 0, 3, 0, 0, 0, 1, 0);"
                  "  return [0, 1, 2, 3].map((x) => gfx.pget(x, 0)).join();"
                  "}"
                  "function error(fn) {"
                  "  try { fn(); } catch (err) { return err.name + ': ' + err.message; }"
                  "  return 'none';"
                  "}");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '1,1,1,1'"));
    // Full light and the first tint until light says otherwise
    prv_eval_void(tc, "gfx.shades(table, 2, 2); table.fill(0)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '11,11,11,11'"));
    prv_eval_void(tc, "gfx.light(0)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '10,10,10,10'"));
    prv_eval_void(tc, "gfx.light(0, 255)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '12,12,12,12'"));
    prv_eval_void(tc, "gfx.light()");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '11,11,11,11'"));
    // A pattern of two levels, or the nearer one
    prv_eval_void(tc, "gfx.light(100)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '10,10,10,11'"));
    prv_eval_void(tc,
                  "for (let i = 0; i < 1024; i++) table[i] = 10 + (i >> 8);"
                  "gfx.shades(table, 2, 2, false)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '10,10,10,10'"));

    // From a map, with a view of a part of a buffer
    prv_eval_void(tc,
                  "const points = new Uint8Array([9, 0, 0, 255, 255, 9]);"
                  "gfx.lightMap(4, 1, points.subarray(1, 5)); gfx.lightFrom(0, 0, 1)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '10,10,11,11'"));
    prv_eval_void(tc, "gfx.lightMap(4, 1, points.subarray(1, 5), points.subarray(1, 5))");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '10,10,13,13'"));
    prv_eval_void(tc, "gfx.lightFrom(2)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '13,13,13,13'"));
    prv_eval_void(tc, "gfx.lightMap()");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '11,11,11,11'"));
    prv_eval_void(tc, "gfx.shades()");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '1,1,1,1'"));

    // What is wrong is said, and changes nothing
    DTR_ASSERT(prv_eval_bool(tc,
                             "error(() => gfx.shades([1, 2], 1)) ==="
                             " 'TypeError: gfx.shades: the table must be a Uint8Array'"));
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "error(() => gfx.shades(table, 3)) ==="
                      " 'RangeError: gfx.shades: the table must have 768 elements, not 1024'"));
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "error(() => gfx.shades(table)).startsWith('RangeError: gfx.shades: levels')"
                      " && error(() => gfx.shades(table, 65)).startsWith('RangeError')"
                      " && error(() => gfx.shades(table, 1, 9)).startsWith('RangeError')"));
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "error(() => gfx.lightMap(4, 1)).startsWith('TypeError')"
                      " && error(() => gfx.lightMap(4, 2, points)).startsWith('RangeError')"
                      " && error(() => gfx.lightMap(3, 2, points, [1])).startsWith('TypeError')"
                      " && error(() => gfx.lightMap(513, 1, points)).startsWith('RangeError')"
                      " && error(() => gfx.lightMap(0, 1, points)).startsWith('RangeError')"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "const bad = { valueOf() { throw new Error('mine'); } };"
                             "error(() => gfx.shades(table, bad)) === 'Error: mine'"
                             " && error(() => gfx.lightMap(bad, 1, points)) === 'Error: mine'"));
    // An array whose memory went to another one while the sizes were read
    DTR_ASSERT(prv_eval_bool(tc,
                             "const gone = new Uint8Array(256);"
                             "const thief = { valueOf() { gone.buffer.transfer(); return 1; } };"
                             "error(() => gfx.shades(gone, thief)).startsWith('RangeError')"));
    DTR_ASSERT(prv_eval_bool(tc, "row() === '1,1,1,1'"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_make_shades(void)
{
    test_ctx_t *tc = prv_setup();

    DTR_ASSERT_NOT_NULL(tc);
    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc,
                  "function error(fn) {"
                  "  try { fn(); } catch (err) { return err.name + ': ' + err.message; }"
                  "  return 'none';"
                  "}"
                  "const table = gfx.makeShades();");
    // A table as gfx.shades takes it: all light leaves a colour as it is
    DTR_ASSERT(prv_eval_bool(tc,
                             "table instanceof Uint8Array && table.length === 16 * 256"
                             " && table[15 * 256 + 1] === 1 && table[1] !== 1"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "gfx.makeShades([0xffffff, 0xff8040], 20, 1.5).length === 40 * 256"
                             " && gfx.shades(table, 16) === undefined"));
    DTR_ASSERT(prv_eval_bool(
        tc,
        "error(() => gfx.makeShades(5)).startsWith('TypeError: gfx.makeShades: tints')"
        " && error(() => gfx.makeShades([])).startsWith('RangeError')"
        " && error(() => gfx.makeShades(Array(9).fill(1))).startsWith('RangeError')"
        " && error(() => gfx.makeShades([1], 1)).startsWith('RangeError: gfx.makeShades: levels')"
        " && error(() => gfx.makeShades([1], 65)).startsWith('RangeError')"
        " && error(() => gfx.makeShades([1], 4, 0)).startsWith('RangeError: gfx.makeShades: "
        "bright')"
        " && error(() => gfx.makeShades([1], 4, NaN)).startsWith('RangeError')"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "const bad = { valueOf() { throw new Error('mine'); } };"
                             "error(() => gfx.makeShades([bad])) === 'Error: mine'"
                             " && error(() => gfx.makeShades([1], bad)) === 'Error: mine'"
                             " && error(() => gfx.makeShades([, 1])) === 'none'"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_relight(void)
{
    test_ctx_t *tc = prv_setup();

    DTR_ASSERT_NOT_NULL(tc);
    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc,
                  "const table = new Uint8Array(3 * 256);"
                  "for (let i = 0; i < 768; i++) table[i] = 10 + (i >> 8);"
                  "const at = (...xs) => xs.map((x) => gfx.pget(x, 20)).join();"
                  "function error(fn) {"
                  "  try { fn(); } catch (err) { return err.name + ': ' + err.message; }"
                  "  return 'none';"
                  "}"
                  "gfx.cls(3); gfx.relight([{ x: 20, y: 20, r: 10 }]);");
    // Without a table it does nothing
    DTR_ASSERT(prv_eval_bool(tc, "at(0, 20) === '3,3'"));
    prv_eval_void(tc,
                  "gfx.shades(table, 3, 1, false);"
                  "gfx.relight([{ x: 20, y: 20, r: 10 }, { x: 5, y: 20, r: 4 }], [1, 0.5])");
    DTR_ASSERT(prv_eval_bool(tc, "at(0, 4, 11, 16, 20, 23, 27, 31) === '10,12,11,12,12,12,11,10'"));
    // One ring to the lights' reach unless given, and as far up as `ry` says
    prv_eval_void(tc, "gfx.relight([{ x: 20, y: 20, r: 10, ry: 5 }])");
    DTR_ASSERT(prv_eval_bool(tc, "at(0, 11, 28, 31) === '10,12,12,10'"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.pget(20, 23) === 12 && gfx.pget(20, 26) === 10"));
    // The camera, and blocks at the edge
    prv_eval_void(tc,
                  "gfx.camera(100, 0); gfx.relight([{ x: 120, y: 20, r: 10 }], [1], 4);"
                  "gfx.camera(0, 0)");
    DTR_ASSERT(prv_eval_bool(tc, "at(11, 12, 27, 28) === '10,12,12,10'"));
    // No lights are the dark, and what has no reach gives none
    prv_eval_void(tc, "gfx.relight([{ x: 20, y: 20 }, {}])");
    DTR_ASSERT(prv_eval_bool(tc, "at(0, 20) === '10,10'"));

    // What is wrong is said, and changes nothing
    prv_eval_void(tc, "gfx.cls(3)");
    DTR_ASSERT(prv_eval_bool(tc,
                             "error(() => gfx.relight()) ==="
                             " 'TypeError: gfx.relight: lights must be an array'"
                             " && error(() => gfx.relight([], 3)) ==="
                             " 'TypeError: gfx.relight: rings must be an array'"
                             " && error(() => gfx.relight([7])) ==="
                             " 'TypeError: gfx.relight: each light must be an object'"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "error(() => gfx.relight(new Array(257).fill({}))) ==="
                             " 'RangeError: gfx.relight: there can be at most 256 lights'"
                             " && error(() => gfx.relight([], new Array(17).fill(1))) ==="
                             " 'RangeError: gfx.relight: there can be at most 16 rings'"));
    DTR_ASSERT(prv_eval_bool(
        tc,
        "const bad = { valueOf() { throw new Error('mine'); } };"
        "const got = { get x() { throw new Error('mine'); } };"
        "const list = [1]; Object.defineProperty(list, 0, { get() { throw new Error('mine'); } });"
        "[[[got]], [[{ x: bad }]], [[{ y: bad }]], [[{ r: bad }]], [[{ ry: bad }]], [list],"
        " [[], [bad]], [[], list], [[], [1], bad]]"
        ".every((args) => error(() => gfx.relight(...args)) === 'Error: mine')"));
    DTR_ASSERT(prv_eval_bool(tc, "at(0, 20) === '3,3'"));
    // A light that takes the table away while it is read
    prv_eval_void(tc, "gfx.relight([{ get x() { gfx.shades(); return 1; }, y: 1, r: 9 }])");
    DTR_ASSERT(prv_eval_bool(tc, "at(0, 20) === '3,3'"));
    prv_teardown(tc);
    DTR_PASS();
}

/** A sprite that points right in the sheet points along the angle, so math.angle aims it */
static void test_spr_rot_points_along_its_angle(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_register(tc, dtr_math_api_register);
    // Only its tip, on the right, is drawn
    prv_eval_void(tc,
                  "gfx.sheetCreate(16, 16, 8, 8);"
                  "for (let y = 2; y < 6; y++) gfx.sset(15, y, 5);"
                  "var points = (draw, way) => {"
                  "  gfx.cls(0); draw(way);"
                  "  let sumX = 0, sumY = 0, seen = 0;"
                  "  for (let y = 0; y < 32; y++) for (let x = 0; x < 32; x++)"
                  "    if (gfx.pget(x, y) === 5) { sumX += x + 0.5; sumY += y + 0.5; seen++; }"
                  "  const off = math.angle(16, 16, sumX / seen, sumY / seen) - way;"
                  "  return seen > 0 && math.abs(math.atan2(math.sin(off), math.cos(off))) < 0.2;"
                  "};"
                  "var DRAWS = [(way) => gfx.sprRot(1, 16, 16, way),"
                  "  (way) => { gfx.dlBegin(); gfx.dlSprRot(0, 1, 16, 16, way); gfx.dlEnd(); }]");
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "DRAWS.every((draw) => [[1, 0], [0, 1], [-1, 0], [0, -1], [1, 1], [-1, 1]]"
                      "  .every(([x, y]) => points(draw, math.angle(0, 0, x, y))))"));
    prv_teardown(tc);
    DTR_PASS();
}

/** A pivot of -1 is a point beside the sprite, and one left out is the sprite's middle */
static void test_gfx_spr_rot_pivot(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc,
                  "gfx.sheetCreate(16, 16, 8, 8);"
                  "for (let y = 0; y < 8; y++) for (let x = 0; x < 8; x++) gfx.sset(8 + x, y, 5);"
                  "function left() {"
                  "  for (let x = 0; x < 32; x++) for (let y = 0; y < 32; y++)"
                  "    if (gfx.pget(x, y) !== 0) return x * 100 + y;"
                  "  return -1;"
                  "}");
    prv_eval_void(tc, "gfx.cls(0); gfx.sprRot(1, 14, 15, 0)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "left()"), 1011);
    prv_eval_void(tc, "gfx.cls(0); gfx.sprRot(1, 14, 15, 0, undefined, 0)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "left()"), 1015);
    prv_eval_void(tc, "gfx.cls(0); gfx.sprRot(1, 14, 15, 0, -1, -1)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "left()"), 1516);
    prv_eval_void(tc, "gfx.cls(0); gfx.dlBegin(); gfx.dlSprRot(0, 1, 14, 15, 0); gfx.dlEnd()");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "left()"), 1011);
    prv_eval_void(tc,
                  "gfx.cls(0); gfx.dlBegin(); gfx.dlSprRot(0, 1, 14, 15, 0, -1, -1); gfx.dlEnd()");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "left()"), 1516);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_text_width(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    int32_t w = prv_eval_i32(tc, "gfx.textWidth('Hello')");
    DTR_ASSERT(w > 0);
    DTR_ASSERT(prv_eval_i32(tc, "gfx.textHeight('Hello')") > 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_clip(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc, "gfx.clip(5, 5, 10, 10)");
    // Draw across the entire row, only clipped pixels are set
    prv_eval_void(tc, "gfx.line(0, 7, 31, 7, 4)");
    // Inside clip region
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(7, 7)"), 4);
    // Outside clip region — should remain 0
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 7)"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_camera(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.camera(10, 20)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->camera_x, 10);
    DTR_ASSERT_EQ_INT(tc->con.graphics->camera_y, 20);
    prv_eval_void(tc, "gfx.camera(0, 0)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->camera_x, 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_pal(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    // Remap color 1 to color 7
    prv_eval_void(tc, "gfx.pal(1, 7)");
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc, "gfx.pset(0, 0, 1)");
    // After pal(1,7), drawing 1 should produce 7
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 7);
    // Reset palette
    prv_eval_void(tc, "gfx.pal()");
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_pal_set(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.palSet(3, 0xFF004D)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->colors[3], 0xFF004DFF);
    // A missing or non-number argument throws and changes nothing
    DTR_ASSERT(prv_eval_bool(tc,
                             "[() => gfx.palSet(3), () => gfx.palSet(3, '#ff004d'),"
                             " () => gfx.palSet(3, undefined), () => gfx.palSet('3', 0),"
                             " () => gfx.palSet(3, Symbol())].every((fn) => {"
                             " try { fn(); return false; }"
                             " catch (e) { return e instanceof TypeError; } })"));
    // A slot out of range changes nothing
    prv_eval_void(tc, "gfx.palSet(-1, 0x123456)");
    prv_eval_void(tc, "gfx.palSet(256, 0x123456)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->colors[3], 0xFF004DFF);
    DTR_ASSERT(prv_eval_bool(tc, "gfx.palSet(4, 0x29ADFF) === undefined"));
    DTR_ASSERT_EQ_INT(tc->con.graphics->colors[4], 0x29ADFFFF);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_peek_poke(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc, "gfx.poke(0, 42)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.peek(0)"), 42);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_spr_batch_bounds(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    DTR_ASSERT(dtr_gfx_create_sheet(tc->con.graphics, 8, 8, 8, 8));
    memset(tc->con.graphics->sheet.pixels, 5, 64);

    // Subarray view: draws the sprite at the view's offset
    prv_eval_void(tc, "gfx.cls(0)");
    prv_eval_void(tc,
                  "var buf = new Int32Array(15); buf[6] = 8;"
                  "gfx.sprBatch(buf.subarray(5, 10))");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(8, 0)"), 5);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 0);

    // Count past the end of the view (but inside the buffer) is rejected
    prv_eval_void(tc, "gfx.cls(0); gfx.sprBatch(buf.subarray(5), 3)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(8, 0)"), 0);

    // Non-Int32Array input is rejected
    prv_eval_void(tc, "gfx.cls(0); gfx.sprBatch(new Uint8Array(20))");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 0);

    // Detaching the buffer while converting count draws nothing, cleanly
    prv_eval_void(tc,
                  "gfx.cls(0); var det = new Int32Array(5);"
                  "gfx.sprBatch(det, { valueOf() { det.buffer.transfer(); return 1; } })");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 0);
    DTR_ASSERT(prv_eval_bool(tc, "det.length === 0"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_color(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    // color() sets the default drawing color
    prv_eval_void(tc, "gfx.color(9)");
    prv_eval_void(tc, "gfx.cls(0)");
    // pset without explicit color uses the default
    prv_eval_void(tc, "gfx.pset(0, 0)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 9);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_fget_fset(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    // Default flag should be false
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.fget(0, 0)"));
    prv_eval_void(tc, "gfx.fset(0, 0, true)");
    DTR_ASSERT(prv_eval_bool(tc, "gfx.fget(0, 0)"));
    // All 16, one at a time and as a mask
    prv_eval_void(tc, "gfx.fset(0, 15, 1)");
    DTR_ASSERT(prv_eval_bool(tc, "gfx.fget(0, 15) && !gfx.fget(0, 16)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.fget(0)"), 0x8001);
    prv_eval_void(tc, "gfx.fset(0, 0x1234)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.fget(0)"), 0x1234);
    prv_eval_void(tc, "gfx.fset(0, -1)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.fget(0)"), 0xffff);
    prv_teardown(tc);
    DTR_PASS();
}

/** An argument passed as undefined draws and sets what leaving it out does */
static void test_gfx_undefined_is_left_out(void)
{
    static const char *const PAIRS[][2] = {
        {"gfx.pset(3, 3, undefined)", "gfx.pset(3, 3)"},
        {"gfx.circfill(9, 9, undefined, 5)", "gfx.circfill(9, 9, 4, 5)"},
        {"gfx.print('A', 1, 1, undefined, 2)", "gfx.print('A', 1, 1, 9, 2)"},
        {"gfx.print('A', undefined, undefined, 5)", "gfx.print('A', 0, 0, 5)"},
        {"gfx.spr(0, 2, 2, undefined, undefined, true)", "gfx.spr(0, 2, 2, 1, 1, true)"},
        {"gfx.sprAffine(0, 8, 8, 0, 0, undefined, 0)", "gfx.sprAffine(0, 8, 8, 0, 0, 1, 0)"},
        {"gfx.sprBatch(one, undefined)", "gfx.sprBatch(one)"},
        {"gfx.tilemap([0], 1, 1, [5], undefined, undefined)", "gfx.tilemap([0], 1, 1, [5])"},
        {"gfx.pal(1, 5); gfx.pal(undefined); gfx.spr(0, 2, 2)", "gfx.spr(0, 2, 2)"},
        {"gfx.palt(1, true); gfx.palt(undefined); gfx.spr(0, 2, 2)", "gfx.spr(0, 2, 2)"},
        {"gfx.palt(1, undefined); gfx.spr(0, 2, 2)", "gfx.palt(1, true); gfx.spr(0, 2, 2)"},
        {"gfx.clip(0, 0, 4, 4); gfx.clip(undefined); gfx.rectfill(0, 0, 31, 31, 3)",
         "gfx.rectfill(0, 0, 31, 31, 3)"},
        {"gfx.font('lg'); gfx.font(undefined); gfx.print('A', 1, 1, 5)", "gfx.print('A', 1, 1, 5)"},
        {"gfx.color(undefined); gfx.pset(3, 3)", "gfx.pset(3, 3, 7)"},
    };
    static uint8_t s_want[TW * TH];
    static char    s_code[512];
    test_ctx_t    *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    DTR_ASSERT(dtr_gfx_create_sheet(tc->con.graphics, 8, 8, 8, 8));
    // Not the same from the left as from the right
    for (int32_t idx = 0; idx < 64; ++idx) {
        tc->con.graphics->sheet.pixels[idx] = (uint8_t)(idx % 8 < 4 ? 1 : 2);
    }
    prv_eval_void(tc, "var one = new Int32Array([0, 4, 4, 0, 0])");

    for (size_t idx = 0; idx < sizeof(PAIRS) / sizeof(PAIRS[0]); ++idx) {
        for (int32_t side = 1; side >= 0; --side) {
            (void)snprintf(s_code,
                           sizeof(s_code),
                           "gfx.pal(); gfx.palt(); gfx.clip(); gfx.font(); gfx.cursor(); "
                           "gfx.color(9); gfx.cls(0); %s;",
                           PAIRS[idx][side]);
            prv_eval_void(tc, s_code);
            if (side == 1) {
                memcpy(s_want, tc->con.graphics->framebuffer, sizeof(s_want));
                prv_eval_void(tc, "gfx.clip(); gfx.cls(0)");
                if (memcmp(s_want, tc->con.graphics->framebuffer, sizeof(s_want)) == 0) {
                    printf("  %s draws nothing\n", PAIRS[idx][1]);
                    DTR_ASSERT(false);
                }
            }
        }
        if (memcmp(s_want, tc->con.graphics->framebuffer, sizeof(s_want)) != 0) {
            printf("  %s does not draw as %s\n", PAIRS[idx][0], PAIRS[idx][1]);
            DTR_ASSERT(false);
        }
    }

    // The third argument of fset is not optional: undefined clears the flag, as false does
    prv_eval_void(tc, "gfx.fset(0, 0x16); gfx.fset(0, 2, undefined)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.fget(0, undefined)"), 0x12);
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetCreate(undefined, 64) && gfx.sheetW() === 128"));
    // null is a value, as in JavaScript: it reads as 0
    prv_eval_void(tc, "gfx.cls(3); gfx.pset(2, 2, null)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(2, 2)"), 0);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_no_transitions(void)
{
    test_ctx_t *tc = prv_setup();

    // Screen transitions were removed; carts fade with palette changes instead
    prv_register(tc, dtr_gfx_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "typeof gfx.fade === 'undefined'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof gfx.wipe === 'undefined'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof gfx.dissolve === 'undefined'"));
    DTR_ASSERT(prv_eval_bool(tc, "typeof gfx.transitioning === 'undefined'"));
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Camera API tests
// ==================================================================

static void test_cam_set_get(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cam_api_register);
    prv_eval_void(tc, "cam.set(100, 200)");
    DTR_ASSERT(prv_eval_bool(tc, "cam.get().x === 100"));
    DTR_ASSERT(prv_eval_bool(tc, "cam.get().y === 200"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_cam_follow(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cam_api_register);
    // 0.1 of the way unless given, and in the end all of it
    prv_eval_void(tc, "cam.follow(100, -50)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->camera_x, 10);
    DTR_ASSERT_EQ_INT(tc->con.graphics->camera_y, -5);
    prv_eval_void(tc, "for (let at = 0; at < 100; at++) cam.follow(100, -50)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->camera_x, 100);
    DTR_ASSERT_EQ_INT(tc->con.graphics->camera_y, -50);

    prv_teardown(tc);
    DTR_PASS();
}

/** The docs' way: follow in _update, and draw the HUD with the camera put back at 0, 0 */
static void test_cam_follow_with_a_hud(void)
{
    static const char *const HUDS[] = {
        "cam.reset()",
        "gfx.camera()",
        "gfx.camera(0, 0)",
        // Put back where it was, in whole pixels: it doesn't lose the way it made between them
        "const was = cam.get(); cam.reset(); cam.set(was.x, was.y)",
    };
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cam_api_register);
    prv_register(tc, dtr_gfx_api_register);
    for (size_t idx = 0; idx < countof(HUDS); ++idx) {
        char code[256];

        (void)snprintf(code,
                       sizeof(code),
                       "cam.set(0, 0);"
                       "for (let at = 0; at < 100; at++) { cam.follow(100, -50); %s; }"
                       "cam.follow(100, -50)",
                       HUDS[idx]);
        prv_eval_void(tc, code);
        DTR_ASSERT_EQ_INT(tc->con.graphics->camera_x, 100);
        DTR_ASSERT_EQ_INT(tc->con.graphics->camera_y, -50);
    }
    // cam.set is where it goes on from
    prv_eval_void(tc, "cam.set(200, 0); cam.reset(); cam.follow(100, 0, 0.5)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->camera_x, 150);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_cam_reset(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_cam_api_register);
    prv_eval_void(tc, "cam.set(50, 75)");
    prv_eval_void(tc, "cam.reset()");
    DTR_ASSERT(prv_eval_bool(tc, "cam.get().x === 0"));
    DTR_ASSERT(prv_eval_bool(tc, "cam.get().y === 0"));
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// UI API tests
// ==================================================================

static void test_ui_rect(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    // ui.rect returns {x, y, w, h}
    DTR_ASSERT(prv_eval_bool(tc, "var r = ui.rect(10, 20, 100, 50); r.x === 10"));
    DTR_ASSERT(prv_eval_bool(tc, "r.y === 20"));
    DTR_ASSERT(prv_eval_bool(tc, "r.w === 100"));
    DTR_ASSERT(prv_eval_bool(tc, "r.h === 50"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_inset(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var r = ui.rect(0, 0, 100, 100)");
    prv_eval_void(tc, "var inner = ui.inset(r, 10)");
    DTR_ASSERT(prv_eval_bool(tc, "inner.x === 10"));
    DTR_ASSERT(prv_eval_bool(tc, "inner.y === 10"));
    DTR_ASSERT(prv_eval_bool(tc, "inner.w === 80"));
    DTR_ASSERT(prv_eval_bool(tc, "inner.h === 80"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_hsplit(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var r = ui.rect(0, 0, 100, 50)");
    prv_eval_void(tc, "var parts = ui.hsplit(r, 0.5)");
    DTR_ASSERT(prv_eval_bool(tc, "parts[0].w === 50"));
    DTR_ASSERT(prv_eval_bool(tc, "parts[1].w === 50"));
    DTR_ASSERT(prv_eval_bool(tc, "parts[0].h === 50"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_vsplit(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var r = ui.rect(0, 0, 100, 100)");
    prv_eval_void(tc, "var parts = ui.vsplit(r, 0.5)");
    DTR_ASSERT(prv_eval_bool(tc, "parts[0].h === 50"));
    DTR_ASSERT(prv_eval_bool(tc, "parts[1].h === 50"));
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Runner
// ==================================================================

static void test_ui_with_group_at_depth_limit(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.ui = dtr_ui_create(tc->con.graphics);
    DTR_ASSERT_NOT_NULL(tc->con.ui);
    prv_register(tc, dtr_ui_api_register);

    // withGroup at the depth limit: the failed push must not pop the caller's group
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  var pushed = 0;"
                             "  while (ui.groupPush({x:0,y:0,w:10,h:10})) pushed++;"
                             "  ui.withGroup({x:0,y:0,w:5,h:5}, function(){});"
                             "  var r = ui.groupRect();"
                             "  var ok = r.w === 10;"
                             "  for (var i = 0; i < pushed; i++) ui.groupPop();"
                             "  return ok && pushed > 0;"
                             "})()"));

    // A callback that pops its own group must not make withGroup pop the caller's
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  ui.groupPush({x:0,y:0,w:10,h:10});"
                             "  ui.withGroup({x:0,y:0,w:5,h:5}, function(){ ui.groupPop(); });"
                             "  var r = ui.groupRect();"
                             "  var ok = r.w === 10;"
                             "  ui.groupPop();"
                             "  return ok;"
                             "})()"));
    // ... and one that leaves groups pushed does not leak them
    DTR_ASSERT(prv_eval_bool(tc,
                             "(function(){"
                             "  ui.groupPush({x:0,y:0,w:10,h:10});"
                             "  ui.withGroup({x:0,y:0,w:5,h:5}, function(){"
                             "    ui.groupPush({x:0,y:0,w:2,h:2}); });"
                             "  var r = ui.groupRect();"
                             "  var ok = r.w === 10;"
                             "  ui.groupPop();"
                             "  return ok;"
                             "})()"));
    dtr_ui_destroy(tc->con.ui);
    tc->con.ui = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_tilemap_leaves_no_pending_exception(void)
{
    test_ctx_t *tc = prv_setup();
    JSContext  *ctx;

    prv_register(tc, dtr_gfx_api_register);
    ctx = tc->rt->ctx;

    // A plain array is read element by element: no TypeError may stay pending
    prv_eval_void(tc, "gfx.cls(0); gfx.tilemap([1, 1, 1, 1], 2, 2, [0, 5], 8, 8)");
    DTR_ASSERT(!JS_HasException(ctx));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 5);

    // A Uint8Array is drawn in place, with a plain array of colours
    prv_eval_void(tc, "gfx.cls(0); gfx.tilemap(new Uint8Array([1, 0, 0, 1]), 2, 2, [0, 6], 8, 8)");
    DTR_ASSERT(!JS_HasException(ctx));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 6);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(9, 9)"), 6);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(9, 1)"), 0);

    // A typed-array view with an offset, and typed colours
    prv_eval_void(tc,
                  "gfx.cls(0);"
                  "var buf = new Uint8Array([9, 9, 1, 1]);"
                  "gfx.tilemap(buf.subarray(2), 2, 1, new Uint8Array([0, 4]), 8, 8)");
    DTR_ASSERT(!JS_HasException(ctx));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(12, 3)"), 4);

    // Too short, or a side over the cap: nothing is drawn and nothing is pending
    prv_eval_void(tc, "gfx.cls(0); gfx.tilemap(new Uint8Array(2), 4, 4, [0, 5], 8, 8)");
    prv_eval_void(tc, "gfx.tilemap(new Uint8Array(5000), 5000, 1, [0, 5], 8, 8)");
    prv_eval_void(tc, "gfx.tilemap(new Uint8Array(4), 2, 2, 7)");
    DTR_ASSERT(!JS_HasException(ctx));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_tilemap_buffer_freed_by_cart_js(void)
{
    test_ctx_t *tc = prv_setup();
    JSContext  *ctx;

    prv_register(tc, dtr_gfx_api_register);
    ctx = tc->rt->ctx;

    // Converting the plain colours array runs cart JS that frees the tiles' buffer:
    // the draw must not read it afterwards (AddressSanitizer catches the old order)
    prv_eval_void(tc,
                  "gfx.cls(0);"
                  "var tiles = new Uint8Array(1 << 20).fill(1);"
                  "var cols = [0, { valueOf() { tiles.buffer.transfer(); return 5; } }];"
                  "gfx.tilemap(tiles, 4, 4, cols, 8, 8)");
    DTR_ASSERT(!JS_HasException(ctx));

    // Same through a typed colours array and a plain tiles array
    prv_eval_void(tc,
                  "var cbuf = new Uint8Array([0, 7]);"
                  "var tl = [1, { valueOf() { cbuf.buffer.transfer(); return 1; } }, 1, 1];"
                  "gfx.tilemap(tl, 2, 2, cbuf, 8, 8)");
    DTR_ASSERT(!JS_HasException(ctx));

    // A throwing size is an exception for the caller too, not one left pending
    DTR_ASSERT(prv_eval_bool(
        tc,
        "(function(){"
        "  var bad = { valueOf() { throw 9; } };"
        "  var names = [[bad, 2, 2], [2, bad, 2], [2, 2, bad]];"
        "  for (var i = 0; i < 3; i++) {"
        "    var a = names[i];"
        "    try { gfx.tilemap([1, 1, 1, 1], a[0], a[1], [0, 5], a[2], 8); return false; }"
        "    catch (e) { if (e !== 9) return false; }"
        "  }"
        "  try { gfx.tilemap([1, 1, 1, 1], 2, 2, [0, 5], 8, bad); return false; }"
        "  catch (e) { return e === 9; }"
        "})()"));
    DTR_ASSERT(!JS_HasException(ctx));

    // A huge tile size is refused instead of looping for seconds
    prv_eval_void(tc, "gfx.cls(0); gfx.tilemap([1, 1, 1, 1], 2, 2, [0, 5], 1 << 30, 1 << 30)");
    prv_eval_void(tc, "gfx.tilemap([1, 1, 1, 1], 2, 2, [0, 5], 257, 8)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 0);
    prv_eval_void(tc, "gfx.tilemap([1], 1, 1, [0, 5], 16, 16)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 5);

    // A throwing element reaches the caller as an exception, none left pending
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "(function(){"
                      "  try { gfx.tilemap([{valueOf(){ throw 7; }}, 1, 1, 1], 2, 2, [0, 5]);"
                      "        return false; } catch (e) { if (e !== 7) return false; }"
                      "  try { gfx.tilemap([1, 1, 1, 1], 2, 2, [0, {valueOf(){ throw 8; }}]);"
                      "        return false; } catch (e) { return e === 8; }"
                      "})()"));
    DTR_ASSERT(!JS_HasException(ctx));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_gfx_sheet_create_rejects_huge_sizes(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    // width * height would overflow the int32 pixel index (and 32-bit size_t)
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetCreate(46341, 46341, 8, 8)"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetCreate(65536, 65536, 8, 8)"));
    // A sheet is at most 1024 pixels either way, and so is a tile
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetCreate(1025, 8, 8, 8)"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetCreate(8, 1025, 8, 8)"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetCreate(4096, 16, 8, 8)"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetCreate(16, 16, 1025, 8)"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetCreate(1024, 16, 8, 8)"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetCreate(1024, 1024, 8, 8)"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetW() === 1024 && gfx.sheetH() === 1024"));
    prv_teardown(tc);
    DTR_PASS();
}

// The last sprite there can be is drawn, alone and in a batch; the cell after it is not
static void test_gfx_last_sprite_draws(void)
{
    test_ctx_t *tc = prv_setup();
    char        code[512];

    prv_register(tc, dtr_gfx_api_register);
    // 16384 cells, 128 to a row; the last sprite's first pixel is 7, the next cell's 9
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetCreate(1024, 1024, 8, 8)"));
    (void)snprintf(code,
                   sizeof(code),
                   "globalThis.last = %d;"
                   "gfx.sset((last %% 128) * 8, Math.floor(last / 128) * 8, 7);"
                   "gfx.sset(((last + 1) %% 128) * 8, Math.floor((last + 1) / 128) * 8, 9);"
                   "gfx.cls(0); gfx.spr(last, 0, 0); gfx.spr(last + 1, 1, 0);"
                   "gfx.sprBatch(new Int32Array([last, 2, 0, 0, 0, last + 1, 3, 0, 0, 0]));",
                   CONSOLE_MAX_SPRITES - 1);
    prv_eval_void(tc, code);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(0, 0)"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(1, 0)"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(2, 0)"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(3, 0)"), 0);
    prv_teardown(tc);
    DTR_PASS();
}

// A sheet or flags text may end in whitespace, as a file a text editor saved does,
// and a text that is not the whole sheet changes nothing
static void test_gfx_sheet_and_flags_load_text(void)
{
    test_ctx_t *tc = prv_setup();
    char        code[64];

    prv_register(tc, dtr_gfx_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetCreate(8, 8, 8, 8)"));
    prv_eval_void(tc, "gfx.sset(0, 0, 5); gfx.sset(7, 7, 9)");
    prv_eval_void(tc, "globalThis.hex = gfx.sheetData(); gfx.sset(0, 0, 1); gfx.sset(7, 7, 2)");

    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetLoad(hex + '\\n')"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.sget(0, 0)"), 5);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.sget(7, 7)"), 9);
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetLoad(hex + ' \\t\\r\\n')"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetLoad(hex)"));

    // Too short, too long, a line with nothing on it, rows of two lengths, and a character
    // that is not hex
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetLoad(hex.slice(2))"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetLoad(hex + '00')"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetLoad('\\n' + hex)"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetLoad(hex.slice(0, 48) + '\\n' + hex.slice(48))"));
    // The bad character is at the end: the pixels before it are not written either
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetLoad('01'.repeat(63) + '0g')"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.sget(0, 0)"), 5);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.sget(1, 0)"), 0);

    // A line for each row of pixels gives the sheet's size; the tiles stay as they were
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetLoad(('00'.repeat(15) + '07\\n').repeat(24))"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetW() === 16 && gfx.sheetH() === 24"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.sget(15, 23)"), 7);

    prv_eval_void(tc, "gfx.fset(3, 0x12a5); globalThis.flags = gfx.flagsData(); gfx.fset(3, 0)");
    // Four digits a sprite, for as many sprites as there were up to 0.15
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "flags.length"), DTR_FLAGS_SHORT * 4);
    DTR_ASSERT(prv_eval_bool(tc, "flags.slice(8, 20) === '000012a50000'"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.flagsLoad(flags + '\\r\\n')"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.fget(3)"), 0x12a5);
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.flagsLoad(flags.slice(2))"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.flagsLoad('00'.repeat(flags.length / 2 - 1) + 'zz')"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.fget(3)"), 0x12a5);

    // A flag on a sprite past those: all of them
    (void)snprintf(code, sizeof(code), "globalThis.last = %d;", CONSOLE_MAX_SPRITES - 1);
    prv_eval_void(tc, code);
    prv_eval_void(tc,
                  "gfx.fset(last, 0x8001);"
                  " globalThis.all = gfx.flagsData(); gfx.fset(last, 0); gfx.fset(3, 0)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "all.length"), CONSOLE_MAX_SPRITES * 4);
    DTR_ASSERT(prv_eval_bool(tc, "all.startsWith(flags) && all.endsWith('00008001')"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.flagsLoad(all)"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.fget(last) === 0x8001 && gfx.fget(3) === 0x12a5"));
    // The short text again clears it
    DTR_ASSERT(prv_eval_bool(tc, "gfx.flagsLoad(flags) && gfx.fget(last) === 0"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.flagsData().length"), DTR_FLAGS_SHORT * 4);
    prv_teardown(tc);
    DTR_PASS();
}

// A tile too large to keep remapped copies of is batched from the sheet, as spr draws it
static void test_gfx_spr_batch_large_tiles(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetCreate(512, 256, 256, 256)"));
    // A tile wider than the largest sheet is refused
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetCreate(64, 64, 1025, 8)"));
    DTR_ASSERT(!prv_eval_bool(tc, "gfx.sheetCreate(64, 64, 8, 2147483647)"));
    prv_eval_void(tc,
                  "for (let i = 0; i < 16; i++) { gfx.sset(i, i, 3); gfx.sset(256 + i, 0, 5); }");
    prv_eval_void(tc, "gfx.cls(0); gfx.spr(0, 0, 0); gfx.spr(1, 2, 3, 1, 1, true)");
    prv_eval_void(tc,
                  "globalThis.want = []; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)"
                  " want.push(gfx.pget(x, y));");
    prv_eval_void(tc,
                  "gfx.cls(0); gfx.sprBatch(new Int32Array([0, 0, 0, 0, 0, 1, 2, 3, 1, 0]));"
                  "globalThis.got = []; for (let y = 0; y < 16; y++) for (let x = 0; x < 16; x++)"
                  " got.push(gfx.pget(x, y));");
    DTR_ASSERT(prv_eval_bool(tc, "want.join() === got.join() && want.includes(3)"));
    // No copies of the tiles were made: 16 of these would be 2 MiB, of a 1024 px tile 32 MiB
    DTR_ASSERT(tc->con.graphics->tile_cache.pixels == NULL);

    // A tile of an ordinary size is batched from remapped copies
    DTR_ASSERT(prv_eval_bool(tc, "gfx.sheetCreate(16, 16, 8, 8)"));
    prv_eval_void(tc, "gfx.sset(1, 1, 4); gfx.sprBatch(new Int32Array([0, 0, 0, 0, 0]))");
    DTR_ASSERT(tc->con.graphics->tile_cache.pixels != NULL);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(1, 1)"), 4);
    prv_teardown(tc);
    DTR_PASS();
}

// ------------------------------------------------------------------
// ui.layout
// ------------------------------------------------------------------

// Evaluate `expr` and return whether it throws an error named `name`
static bool prv_throws(test_ctx_t *tc, const char *expr, const char *name)
{
    char code[1024];

    snprintf(code,
             sizeof(code),
             "(function () { try { %s; return 'none'; } catch (e) { return e.name; } })() === '%s'",
             expr,
             name);
    return prv_eval_bool(tc, code);
}

static void test_gfx_font_size(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    // A size by name; the text is measured in its cells
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 6);
    prv_eval_void(tc, "gfx.font('md')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 13);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('AB')"), 16);
    prv_eval_void(tc, "gfx.font('xl', undefined)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 20);

    // A custom font from the sheet takes over, until a size is set again
    prv_eval_void(tc, "gfx.font(0, 0, 8, 7)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 7);
    prv_eval_void(tc, "gfx.font('sm')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 9);

    // No argument is xs again
    prv_eval_void(tc, "gfx.font()");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 6);

    // The family and the style; a size alone is plain again
    prv_eval_void(tc, "gfx.font('md', 'mavee mono', 'bold italic')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 13);
    DTR_ASSERT_EQ_INT(tc->con.graphics->font_style, DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
    prv_eval_void(tc, "gfx.font('md', 'mavee mono')");
    DTR_ASSERT_EQ_INT(tc->con.graphics->font_style, 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('il')"), 16);
    prv_eval_void(tc, "gfx.font('md', 'mavee')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('il')"), 4);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 13);
    prv_eval_void(tc, "gfx.font('xl', 'mavee', 'bold italic')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('il')"), 8);
    DTR_ASSERT_EQ_INT(tc->con.graphics->font_style, DTR_FONT_STYLE_BOLD | DTR_FONT_STYLE_ITALIC);
    // A size alone is mavee mono again
    prv_eval_void(tc, "gfx.font('sm', undefined, 'italic')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('il')"), 12);
    DTR_ASSERT_EQ_INT(tc->con.graphics->font_style, DTR_FONT_STYLE_ITALIC);

    // Not a size, a family or a style: a RangeError, or a TypeError if it is no string.
    // The font stays as it was
    DTR_ASSERT(prv_throws(tc, "gfx.font('XL')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('md', 'mono')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('md', 'mavee mono', 'Bold')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('md', 'default')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('md', 'Mavee')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('md', 'mavee', 'Bold')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('md', 5)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('md', undefined, null)", "TypeError"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 9);
    DTR_ASSERT_EQ_INT(tc->con.graphics->font_style, DTR_FONT_STYLE_ITALIC);

    // xs is too small for a style, and says so; "regular" is none
    DTR_ASSERT(prv_throws(tc, "gfx.font('xs', undefined, 'bold')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('xs', 'mavee mono', 'italic')", "RangeError"));
    // mavee has no xs at all
    DTR_ASSERT(prv_throws(tc, "gfx.font('xs', 'mavee')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('xs', 'mavee', 'regular')", "RangeError"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 9);
    DTR_ASSERT_EQ_INT(tc->con.graphics->font_family, DTR_FONT_FAMILY_MAVEE_MONO);
    prv_eval_void(tc, "gfx.font('xs', 'mavee mono', 'regular')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 6);
    prv_teardown(tc);
    DTR_PASS();
}

/** Whether the error that an expression throws has a text in its message */
static bool prv_throws_with(test_ctx_t *tc, const char *expr, const char *text)
{
    char code[512];

    snprintf(code,
             sizeof(code),
             "(function () { try { %s; return false; } catch (e) {"
             " return e.message.includes(\"%s\"); } })()",
             expr,
             text);
    return prv_eval_bool(tc, code);
}

// JavaScript's text reaches the engine as whole characters
static void test_gfx_text_past_ascii(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "gfx.font()");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('\\u00e9t\\u00e9')"), 14);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('\\u304b')"), 4);
    // An emoji is a pair of surrogates, and half of one is a character too
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('\\ud83d\\ude00')"), 4);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('\\ud83d')"), 4);
    prv_eval_void(tc, "gfx.font(0, 0, 8, 8, 0x410, 64)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->custom_font.first, 0x410);
    prv_teardown(tc);
    DTR_PASS();
}

// The cart's own fonts go by the name in their file
static void test_gfx_font_cart(void)
{
    static dtr_cart_font_t fonts[CONSOLE_MAX_FONTS];
    test_ctx_t            *tc = prv_setup();

    prv_register(tc, dtr_gfx_api_register);
    DTR_ASSERT(prv_throws(tc, "gfx.font('talk')", "RangeError"));
    DTR_ASSERT(prv_throws_with(tc, "gfx.font('talk')", "the cart has no fonts"));

    for (int32_t idx = 0; idx < CONSOLE_MAX_FONTS; ++idx) {
        snprintf(fonts[idx].name, sizeof(fonts[idx].name), "font%d", (int)idx);
        fonts[idx].height = 10 + idx;
        memset(fonts[idx].advance, 5, sizeof(fonts[idx].advance));
    }
    snprintf(fonts[0].name, sizeof(fonts[0].name), "talk");
    fonts[0].has_bold = true;
    memset(fonts[0].advance[1], 7, sizeof(fonts[0].advance[1]));
    fonts[1].has_italic = true;
    DTR_ASSERT(dtr_gfx_set_fonts(tc->con.graphics, fonts, 2));

    prv_eval_void(tc, "gfx.font('talk')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 10);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('AB')"), 10);
    prv_eval_void(tc, "gfx.font('talk', 'bold')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textWidth('AB')"), 14);
    prv_eval_void(tc, "gfx.font('font1', 'italic')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 11);
    DTR_ASSERT_EQ_INT(tc->con.graphics->font_style, DTR_FONT_STYLE_ITALIC);
    prv_eval_void(tc, "gfx.font('font1', undefined)");
    DTR_ASSERT_EQ_INT(tc->con.graphics->font_style, 0);

    // No such name or style: the font stays, and the error says what there is
    DTR_ASSERT(prv_throws(tc, "gfx.font('Talk')", "RangeError"));
    DTR_ASSERT(prv_throws_with(tc, "gfx.font('tall')", "fonts: 'talk', 'font1'"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('talk', 'italic')", "RangeError"));
    DTR_ASSERT(prv_throws_with(tc, "gfx.font('talk', 'italic')", "'talk' has no italic"));
    DTR_ASSERT(prv_throws_with(tc, "gfx.font('talk', 'bold italic')", "'talk' has no italic"));
    DTR_ASSERT(prv_throws_with(tc, "gfx.font('font1', 'bold italic')", "'font1' has no bold"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('talk', 'heavy')", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "gfx.font('talk', 5)", "TypeError"));
    DTR_ASSERT(prv_throws_with(tc, "gfx.font('mavee')", "gfx.font('md', 'mavee')"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 11);

    // A list of them that does not fit in the message ends in dots
    for (int32_t idx = 0; idx < CONSOLE_MAX_FONTS; ++idx) {
        memset(fonts[idx].name, 'a' + (int)idx, sizeof(fonts[idx].name) - 1);
    }
    DTR_ASSERT(dtr_gfx_set_fonts(tc->con.graphics, fonts, CONSOLE_MAX_FONTS));
    DTR_ASSERT(prv_throws_with(tc, "gfx.font('tall')", "aaa', 'bbb"));
    DTR_ASSERT(prv_throws_with(tc, "gfx.font('tall')", "ccc', ..."));

    // The built-in font comes back
    prv_eval_void(tc, "gfx.font('md')");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.textHeight('A')"), 13);
    prv_teardown(tc);
    DTR_PASS();
}

// The editor's sprite tab: a 17 px tab row, 160 px sheet, 2 px divider, 14 px footer
static void test_ui_layout_editor_shell(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "var L = ui.layout(ui.rect(0, 0, 640, 360), { dir: 'col', children: ["
                  "  { id: 'tabs', h: 17 },"
                  "  { id: 'body', dir: 'row', grow: 1, children: ["
                  "    { id: 'sheet', w: 160 },"
                  "    { id: 'divider', w: 2 },"
                  "    { id: 'canvas', grow: 1 },"
                  "  ] },"
                  "  { id: 'footer', h: 14 },"
                  "] });"
                  "function same(r, x, y, w, h) {"
                  "  return r.x === x && r.y === y && r.w === w && r.h === h;"
                  "}");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.tabs, 0, 0, 640, 17)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.body, 0, 17, 640, 329)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.sheet, 0, 17, 160, 329)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.divider, 160, 17, 2, 329)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.canvas, 162, 17, 478, 329)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.footer, 0, 346, 640, 14)"));
    // Nodes are returned in document order
    DTR_ASSERT(
        prv_eval_bool(tc, "Object.keys(L).join() === 'tabs,body,sheet,divider,canvas,footer'"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_layout_properties(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "function same(r, x, y, w, h) {"
                  "  return r.x === x && r.y === y && r.w === w && r.h === h;"
                  "}");

    // pad as [top, right, bottom, left], plus gap
    prv_eval_void(tc,
                  "var L = ui.layout({ x: 10, y: 10, w: 100, h: 50 },"
                  "  { pad: [1, 2, 3, 4], gap: 6, children: ["
                  "    { id: 'a', grow: 1 }, { id: 'b', grow: 1 } ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 14, 11, 44, 46)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 64, 11, 44, 46)"));

    // pad as a single number
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 20, 20),"
                  "  { pad: 3, children: [{ id: 'a', grow: 1 }] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 3, 3, 14, 14)"));
    // Nodes without an id take up space but are not returned
    DTR_ASSERT(prv_eval_bool(tc, "Object.keys(L).join() === 'a'"));

    // justify and align by name, alignSelf override
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 100, 50),"
                  "  { justify: 'between', align: 'center', children: ["
                  "    { id: 'a', w: 10, h: 10 },"
                  "    { id: 'b', w: 10, h: 10, alignSelf: 'end' } ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 0, 20, 10, 10)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 90, 40, 10, 10)"));

    // min/max limits and shrink
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 100, 10), { children: ["
                  "    { id: 'a', grow: 1, maxW: 20 },"
                  "    { id: 'b', grow: 1, maxW: Infinity },"
                  "  ] });");
    DTR_ASSERT(prv_eval_bool(tc, "L.a.w === 20 && L.b.w === 80"));
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 100, 10), { children: ["
                  "    { id: 'a', w: 100, minW: 80 },"
                  "    { id: 'b', w: 100 },"
                  "    { id: 'c', w: 0, minH: 30, shrink: 0 },"
                  "  ] });");
    DTR_ASSERT(prv_eval_bool(tc, "L.a.w === 80 && L.b.w === 20 && L.c.h === 30"));

    // Children packed at the end of a growing parent overlay its right edge
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 30, 640, 316), { children: ["
                  "    { id: 'gutter', w: 25 },"
                  "    { id: 'text', grow: 1, justify: 'end', children: ["
                  "      { id: 'minimap', w: 10 }, { w: 1 }, { id: 'scrollbar', w: 2 } ] },"
                  "  ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.text, 25, 30, 615, 316)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.minimap, 627, 30, 10, 316)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.scrollbar, 638, 30, 2, 316)"));

    // Ids are plain keys, even ones that exist on Object.prototype
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 10, 10),"
                  "  { id: 'constructor', children: [{ id: 7, grow: 1 }] });");
    DTR_ASSERT(prv_eval_bool(tc, "L.constructor.w === 10 && L[7].w === 10"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_layout_positioning(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "function same(r, x, y, w, h) {"
                  "  return r.x === x && r.y === y && r.w === w && r.h === h;"
                  "}");

    // Percentages and basis
    prv_eval_void(tc,
                  "var L = ui.layout(ui.rect(0, 0, 200, 100), { children: ["
                  "    { id: 'a', w: '25%' },"
                  "    { id: 'b', basis: '50%' },"
                  "    { id: 'c', basis: 20, w: 90 },"
                  "    { id: 'd', grow: 1, maxW: '5%' },"
                  "  ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 0, 0, 50, 100)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 50, 0, 100, 100)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.c, 150, 0, 20, 100)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.d, 170, 0, 10, 100)"));

    // Spaces, fractions and exponents are accepted; negative sizes are 0
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 200, 100), { align: 'start', children: ["
                  "    { id: 'a', w: ' 12.5 % ', h: '50%', minH: '60%' },"
                  "    { id: 'b', w: '1e1%', h: '-50%' },"
                  "    { id: 'c', w: -5, h: 5 },"
                  "  ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 0, 0, 25, 60)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 25, 0, 20, 0)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.c, 45, 0, 0, 5)"));

    // Equal columns whatever the text
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 90, 10), { children: ["
                  "    { id: 'a', text: 'A', basis: 0, grow: 1 },"
                  "    { id: 'b', text: 'A much longer label', basis: 0, grow: 1 },"
                  "    { id: 'c', basis: 0, grow: 1 },"
                  "  ] });");
    DTR_ASSERT(prv_eval_bool(tc, "L.a.w === 30 && L.b.w === 30 && L.c.w === 30"));

    // Reverse directions
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 100, 10), { dir: 'row-reverse', children: ["
                  "    { id: 'a', w: 10 }, { id: 'b', w: 20 } ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 90, 0, 10, 10) && same(L.b, 70, 0, 20, 10)"));
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 10, 100), { dir: 'col-reverse', children: ["
                  "    { id: 'a', h: 10 }, { id: 'b', grow: 1 } ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 0, 90, 10, 10) && same(L.b, 0, 0, 10, 90)"));

    // Absolute nodes sit on the parent's rect and leave the flow alone
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(10, 10, 100, 50), { pad: 5, children: ["
                  "    { id: 'flow', grow: 1 },"
                  "    { id: 'badge', position: 'absolute', right: 2, top: -3, w: 8, h: 8 },"
                  "    { id: 'fill', position: 'absolute',"
                  "      left: '10%', right: '10%', top: 0, bottom: 0,"
                  "      children: [{ id: 'inner', grow: 1 }] },"
                  "    { id: 'toast', position: 'absolute', bottom: '10%', w: 20, h: 10,"
                  "      alignSelf: 'center' },"
                  "  ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.flow, 15, 15, 90, 40)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.badge, 100, 7, 8, 8)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.fill, 20, 10, 80, 50)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.inner, 20, 10, 80, 50)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.toast, 15, 45, 20, 10)"));

    // Insets shift a relative node without moving its siblings
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 100, 50), { children: ["
                  "    { id: 'a', w: 10, left: 3, top: '10%' },"
                  "    { id: 'b', w: 10, position: 'relative', right: 2, bottom: 1 },"
                  "    { id: 'c', w: 10 },"
                  "  ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 3, 5, 10, 50)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 8, -1, 10, 50)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.c, 20, 0, 10, 50)"));

    // Hidden nodes take no space but are still returned, as empty rects
    prv_eval_void(tc,
                  "function panel(open) {"
                  "  return ui.layout(ui.rect(2, 3, 100, 10), { gap: 4, children: ["
                  "    { id: 'a', w: 10 },"
                  "    { id: 'side', w: 30, hidden: !open, children: [{ id: 'list', grow: 1 }] },"
                  "    { id: 'b', grow: 1 },"
                  "  ] });"
                  "}"
                  "L = panel(false);");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 2, 3, 10, 10) && same(L.b, 16, 3, 86, 10)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.side, 2, 3, 0, 0) && same(L.list, 2, 3, 0, 0)"));
    prv_eval_void(tc, "L = panel(true);");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.side, 16, 3, 30, 10) && same(L.list, 16, 3, 30, 10)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 50, 3, 52, 10)"));
    // Any truthy or falsy value works
    DTR_ASSERT(prv_eval_bool(tc,
                             "ui.layout(ui.rect(0, 0, 9, 9),"
                             "  { children: [{ id: 'a', grow: 1, hidden: 0 }] }).a.w === 9"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "ui.layout(ui.rect(0, 0, 9, 9),"
                             "  { children: [{ id: 'a', grow: 1, hidden: 'yes' }] }).a.w === 0"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_layout_text(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc,
                  "var L = ui.layout(ui.rect(0, 0, 200, 100), { align: 'start', children: ["
                  "  { id: 'label', text: 'SAVE' },"
                  "  { id: 'button', text: 'SAVE', pad: [1, 3, 1, 3] },"
                  "  { id: 'fixed', text: 'SAVE', w: 50 },"
                  "] });");
    DTR_ASSERT(prv_eval_bool(tc, "gfx.textWidth('SAVE') > 0"));
    DTR_ASSERT(prv_eval_bool(tc, "L.label.w === gfx.textWidth('SAVE')"));
    DTR_ASSERT(prv_eval_bool(tc, "L.label.h === gfx.textHeight('SAVE')"));
    DTR_ASSERT(prv_eval_bool(tc, "L.button.w === gfx.textWidth('SAVE') + 6"));
    DTR_ASSERT(prv_eval_bool(tc, "L.button.h === gfx.textHeight('SAVE') + 2"));
    DTR_ASSERT(prv_eval_bool(tc, "L.button.x === L.label.w"));
    DTR_ASSERT(prv_eval_bool(tc, "L.fixed.w === 50"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_layout_wrap(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "function same(r, x, y, w, h) {"
                  "  return r.x === x && r.y === y && r.w === w && r.h === h;"
                  "}"
                  "var R = ui.rect(0, 0, 100, 100);"
                  "function boxes(w, h, w3, h3) {"
                  "  return [{ id: 'a', w: w, h: h }, { id: 'b', w: w, h: h },"
                  "          { id: 'c', w: w3, h: h3 }];"
                  "}");

    // b does not fit beside a, and c fits beside b; gap applies on both axes
    prv_eval_void(tc,
                  "var L = ui.layout(R, { wrap: true, gap: 4, alignContent: 'start',"
                  "  children: boxes(60, 10, 30, 10) });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 0, 0, 60, 10)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 0, 14, 60, 10)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.c, 64, 14, 30, 10)"));

    // rowGap and colGap each override gap on one axis
    prv_eval_void(tc,
                  "L = ui.layout(R, { wrap: true, gap: 4, rowGap: 10, colGap: 2,"
                  "  alignContent: 'start', children: boxes(60, 10, 30, 10) });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 0, 20, 60, 10)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.c, 62, 20, 30, 10)"));

    // In a column rowGap separates the children and colGap the columns
    prv_eval_void(tc,
                  "L = ui.layout(R, { dir: 'col', wrap: true, rowGap: 10, colGap: 2,"
                  "  alignContent: 'start', children: boxes(10, 60, 10, 30) });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 0, 0, 10, 60)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 12, 0, 10, 60)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.c, 12, 70, 10, 30)"));

    // Without wrap, rowGap does nothing in a row
    prv_eval_void(tc,
                  "L = ui.layout(R, { rowGap: 10, colGap: 2, children: boxes(20, 10, 20, 10) });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 22, 0, 20, 10)"));

    // alignContent places the lines; by default they stretch
    prv_eval_void(tc,
                  "L = ui.layout(R, { wrap: true, alignContent: 'end',"
                  "  children: [{ id: 'a', w: 60, h: 10 }, { id: 'b', w: 60, h: 10 }] });");
    DTR_ASSERT(prv_eval_bool(tc, "L.a.y === 80 && L.b.y === 90"));
    prv_eval_void(tc,
                  "L = ui.layout(R, { wrap: true,"
                  "  children: [{ id: 'a', w: 60 }, { id: 'b', w: 60 }] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.a, 0, 0, 60, 50)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.b, 0, 50, 60, 50)"));

    // A wrapping node as tall as its lines pushes its sibling down
    prv_eval_void(tc,
                  "L = ui.layout(R, { dir: 'col', children: ["
                  "  { id: 'grid', wrap: true, children: boxes(60, 10, 30, 10) },"
                  "  { id: 'below', h: 5 } ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.grid, 0, 0, 100, 20)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.below, 0, 20, 100, 5)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_layout_text_wrap(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc,
                  "var T = 'aaaa bbbb cccc dddd';"
                  "var ONE = gfx.textHeight(T);"
                  "function col(w, kids) {"
                  "  return ui.layout(ui.rect(0, 0, w, 100), { dir: 'col', children: kids });"
                  "}");
    DTR_ASSERT(prv_eval_bool(tc, "gfx.textWidth(T) > 50"));
    DTR_ASSERT(prv_eval_bool(tc, "gfx.textWrapHeight(T, 50) > ONE"));

    // The height follows the width, and the next node follows the text
    prv_eval_void(tc,
                  "var L = col(50, [{ id: 'wrapped', text: T, wrap: true },"
                  "  { id: 'plain', text: T }, { id: 'below', h: 5 }]);");
    DTR_ASSERT(prv_eval_bool(tc, "L.wrapped.w === 50"));
    DTR_ASSERT(prv_eval_bool(tc, "L.wrapped.h === gfx.textWrapHeight(T, 50)"));
    DTR_ASSERT(prv_eval_bool(tc, "L.plain.y === L.wrapped.h && L.plain.h === ONE"));
    DTR_ASSERT(prv_eval_bool(tc, "L.below.y === L.wrapped.h + ONE"));

    // Measured at the width inside the padding
    prv_eval_void(tc, "L = col(200, [{ id: 'box', text: T, wrap: true, w: 60, pad: 5 }]);");
    DTR_ASSERT(prv_eval_bool(tc, "L.box.h === gfx.textWrapHeight(T, 50) + 10"));

    // Text that fits stays on one line
    prv_eval_void(tc, "L = col(500, [{ id: 'fits', text: T, wrap: true, alignSelf: 'start' }]);");
    DTR_ASSERT(prv_eval_bool(tc, "L.fits.w === gfx.textWidth(T) && L.fits.h === ONE"));

    // An auto-sized parent takes the wrapped height
    prv_eval_void(tc,
                  "L = col(200, [{ id: 'tip', alignSelf: 'start', maxW: 60, pad: 5,"
                  "  children: [{ id: 'label', text: T, wrap: true }] }]);");
    DTR_ASSERT(prv_eval_bool(tc, "L.tip.w === 60 && L.label.w === 50"));
    DTR_ASSERT(prv_eval_bool(tc, "L.tip.h === gfx.textWrapHeight(T, 50) + 10"));

    // Hard line breaks count with and without wrap
    prv_eval_void(tc, "L = col(500, [{ id: 'two', text: 'ab\\ncd', wrap: true }]);");
    DTR_ASSERT(prv_eval_bool(tc, "L.two.h === 2 * ONE"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_layout_scroll_aspect_snap(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "function same(r, x, y, w, h) {"
                  "  return r.x === x && r.y === y && r.w === w && r.h === h;"
                  "}"
                  "var R = ui.rect(0, 0, 100, 50);"
                  "function rows(n) {"
                  "  var kids = [];"
                  "  for (var i = 0; i < n; i++) kids.push({ id: 'row' + i, h: 20 });"
                  "  return kids;"
                  "}");

    // Every result carries the size its content needs
    prv_eval_void(tc, "var L = ui.layout(R, { id: 'list', dir: 'col', children: rows(4) });");
    DTR_ASSERT(prv_eval_bool(tc, "L.list.contentW === 100 && L.list.contentH === 50"));
    DTR_ASSERT(prv_eval_bool(tc, "L.row0.h === 13 && L.row0.contentH === 13"));

    // A scroll area keeps its rows at full size and reports how far they run
    prv_eval_void(tc,
                  "L = ui.layout(R, { id: 'list', dir: 'col', scroll: true, pad: 2,"
                  "  children: rows(4) });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.row3, 2, 62, 96, 20)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.list, 0, 0, 100, 50)"));
    DTR_ASSERT(prv_eval_bool(tc, "L.list.contentW === 100 && L.list.contentH === 84"));

    // aspect: one size gives the other; a stretched node takes its width from its height
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 200, 50), { children: ["
                  "  { id: 'wide', w: 40, aspect: 2 }, { id: 'tall', h: 30, aspect: 0.5 },"
                  "  { id: 'fill', aspect: 1 } ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.wide, 0, 0, 40, 20)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.tall, 40, 0, 15, 30)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.fill, 55, 0, 50, 50)"));

    // snap: one cell size for both axes, or one per axis
    prv_eval_void(tc,
                  "L = ui.layout(R, { children: ["
                  "  { id: 'grid', grow: 1, snap: 8 }, { id: 'side', w: 30, snap: [0, 12] } ] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.grid, 0, 0, 64, 48)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(L.side, 64, 0, 30, 48)"));
    prv_eval_void(tc, "L = ui.layout(R, { children: [{ id: 'grid', grow: 1, snap: [8] }] });");
    DTR_ASSERT(prv_eval_bool(tc, "same(L.grid, 0, 0, 96, 50)"));

    // Values that mean nothing switch the property off
    DTR_ASSERT(prv_eval_bool(
        tc, "ui.layout(R, { id: 'a', aspect: -1, snap: -4, scroll: 0 }).a.w === 100"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_layout_errors(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "var R = ui.rect(0, 0, 100, 100);"
                  "function chain(depth) {"
                  "  var node = {};"
                  "  for (var i = 1; i < depth; i++) node = { children: [node] };"
                  "  return node;"
                  "}"
                  "function wide(count) {"
                  "  var kids = [];"
                  "  for (var i = 0; i < count; i++) kids.push({});"
                  "  return { children: kids };"
                  "}");

    DTR_ASSERT(prv_throws(tc, "ui.layout()", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(5, {})", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, 5)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, [])", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { children: [null] })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { children: {} })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { dir: 'diagonal' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { justify: 'middle' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { align: 'auto' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { position: 'fixed' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { alignContent: 'middle' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { alignContent: 'stretch', wrap: 1 })", "none"));
    // Strings must be percentages
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { w: '50' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { h: '10px' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { basis: 'half%' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { minW: '%' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { maxH: '50%%' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { left: 'Infinity%' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { top: 'NaN%' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { right: '' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { bottom: '5% 5%' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { w: '50%', left: '-200%', top: -9 })", "none"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, { id: 'a', children: [{ id: 'a' }] })", "TypeError"));

    // Limits: 256 nodes and 16 levels are accepted, one more is not
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, wide(255))", "none"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, wide(256))", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, chain(16))", "none"));
    DTR_ASSERT(prv_throws(tc, "ui.layout(R, chain(17))", "RangeError"));

    // An exception thrown while reading the spec propagates unchanged
    DTR_ASSERT(prv_throws(tc,
                          "ui.layout(R, { children: [{ get w() { throw new EvalError('x'); } }] })",
                          "EvalError"));

    // A failed call leaves the API usable
    DTR_ASSERT(prv_eval_bool(tc, "ui.layout(R, { id: 'ok' }).ok.w === 100"));
    prv_teardown(tc);
    DTR_PASS();
}

// ------------------------------------------------------------------
// ui.press
// ------------------------------------------------------------------

// Start the next frame with the mouse at (x, y) and the left button up or down
static void prv_mouse_frame(test_ctx_t *tc, float x, float y, bool down)
{
    dtr_mouse_state_t *mouse = tc->con.mouse;

    tc->con.frame_count++;
    mouse->x              = x;
    mouse->y              = y;
    mouse->btn_pressed[0] = down && !mouse->btn_current[0];
    mouse->btn_current[0] = down;
}

/** The place of a rectangle is rounded down too, so it is where gfx draws at it */
static void test_ui_place_rounds_down(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    DTR_ASSERT(prv_eval_bool(
        tc, "const r = ui.rect(-0.5, -1.5, 8.9, 4); r.x === -1 && r.y === -2 && r.w === 8"));
    DTR_ASSERT(
        prv_eval_bool(tc,
                      "const s = ui.inset({ x: -0.5, y: -2.5, w: 8, h: 8 }, 1); s.x === 0 && "
                      "s.y === -2 && s.w === 6"));
    // Beside the screen is not on it: the mouse half a pixel off is not over what is at 0
    tc->con.mouse = dtr_mouse_create();
    DTR_ASSERT(tc->con.mouse != NULL);
    prv_mouse_frame(tc, -0.5f, 3.0f, false);
    DTR_ASSERT(prv_eval_bool(tc, "!ui.press('edge', ui.rect(0, 0, 8, 8)).hover"));
    DTR_ASSERT(prv_eval_bool(tc, "!ui.cell(ui.rect(0, 0, 8, 8), 4)"));
    prv_mouse_frame(tc, 3.0f, -0.5f, false);
    DTR_ASSERT(prv_eval_bool(tc, "!ui.press('edge', ui.rect(0, 0, 8, 8)).hover"));
    DTR_ASSERT(prv_eval_bool(tc, "!ui.cell(ui.rect(0, 0, 8, 8), 4)"));
    prv_mouse_frame(tc, 0.5f, 0.5f, false);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('edge', ui.rect(0, 0, 8, 8)).hover"));
    DTR_ASSERT(prv_eval_bool(tc, "!!ui.cell(ui.rect(0, 0, 8, 8), 4)"));
    dtr_mouse_destroy(tc->con.mouse);
    tc->con.mouse = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_press_click(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.mouse = dtr_mouse_create();
    DTR_ASSERT(tc->con.mouse != NULL);
    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var R = ui.rect(4, 4, 8, 8); var p;");

    prv_mouse_frame(tc, 5.9f, 5.0f, false);
    prv_eval_void(tc, "p = ui.press('ok', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.hover && !p.held && !p.pressed && !p.released && !p.clicked"));

    prv_mouse_frame(tc, 5.0f, 5.0f, true);
    prv_eval_void(tc, "p = ui.press('ok', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.hover && p.held && p.pressed && !p.released && !p.clicked"));

    // Dragged off the rect: still held, and other rects see nothing
    prv_mouse_frame(tc, 20.0f, 20.0f, true);
    prv_eval_void(tc, "p = ui.press('ok', R)");
    DTR_ASSERT(prv_eval_bool(tc, "!p.hover && p.held && !p.pressed"));
    DTR_ASSERT(prv_eval_bool(tc, "!ui.press('other', ui.rect(16, 16, 8, 8)).hover"));

    prv_mouse_frame(tc, 5.0f, 5.0f, false);
    prv_eval_void(tc, "p = ui.press('ok', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.hover && !p.held && p.released && p.clicked"));

    // Numbers and strings name the same rect
    prv_mouse_frame(tc, 5.0f, 5.0f, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press(7, R).pressed"));
    prv_mouse_frame(tc, 5.0f, 5.0f, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('7', R).held"));

    dtr_mouse_destroy(tc->con.mouse);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_press_buttons(void)
{
    test_ctx_t        *tc = prv_setup();
    dtr_mouse_state_t *mouse;

    tc->con.mouse = dtr_mouse_create();
    DTR_ASSERT(tc->con.mouse != NULL);
    mouse = tc->con.mouse;
    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var R = ui.rect(4, 4, 8, 8);");

    tc->con.frame_count++;
    mouse->x              = 5.0f;
    mouse->y              = 5.0f;
    mouse->btn_pressed[2] = true;
    mouse->btn_current[2] = true;
    DTR_ASSERT(prv_eval_bool(tc, "!ui.press('tab', R).pressed"));
    DTR_ASSERT(prv_eval_bool(tc, "!ui.press('tab', R, 1).pressed"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('tab', R, 2).pressed"));

    dtr_mouse_destroy(tc->con.mouse);
    prv_teardown(tc);
    DTR_PASS();
}

// A rect inside a group is only hit where the group shows it
static void test_ui_press_group_clip(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.mouse = dtr_mouse_create();
    tc->con.ui    = dtr_ui_create(tc->con.graphics);
    DTR_ASSERT(tc->con.mouse != NULL);
    DTR_ASSERT(tc->con.ui != NULL);
    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var ROW = ui.rect(0, 8, 16, 8); var VIEW = ui.rect(0, 0, 16, 12); var p;");

    // y = 13 is inside the row but below the view
    prv_mouse_frame(tc, 2.0f, 13.0f, true);
    prv_eval_void(tc, "ui.withGroup(VIEW, function () { p = ui.press('row', ROW); })");
    DTR_ASSERT(prv_eval_bool(tc, "!p.hover && !p.pressed"));
    prv_mouse_frame(tc, 2.0f, 13.0f, false);

    prv_mouse_frame(tc, 2.0f, 11.0f, true);
    prv_eval_void(tc, "ui.withGroup(VIEW, function () { p = ui.press('row', ROW); })");
    DTR_ASSERT(prv_eval_bool(tc, "p.hover && p.pressed"));

    // Outside the group the whole rect counts
    prv_mouse_frame(tc, 2.0f, 13.0f, false);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('row', ROW).clicked"));

    dtr_ui_destroy(tc->con.ui);
    dtr_mouse_destroy(tc->con.mouse);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_press_position(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.mouse = dtr_mouse_create();
    tc->con.ui    = dtr_ui_create(tc->con.graphics);
    DTR_ASSERT(tc->con.mouse != NULL);
    DTR_ASSERT(tc->con.ui != NULL);
    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var R = ui.rect(4, 4, 8, 8); var p;");

    // Whole pixels, counted from the rect; no drag without a press
    prv_mouse_frame(tc, 5.9f, 9.2f, false);
    prv_eval_void(tc, "p = ui.press('ok', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.x === 1 && p.y === 5 && p.dragX === 0 && p.dragY === 0"));

    prv_mouse_frame(tc, 6.0f, 7.0f, true);
    prv_eval_void(tc, "p = ui.press('ok', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.pressed && p.x === 2 && p.y === 3 && p.dragX === 0"));

    // Dragged off the rect, up and to the right
    prv_mouse_frame(tc, 30.0f, 1.0f, true);
    prv_eval_void(tc, "p = ui.press('ok', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.held && p.x === 26 && p.y === -3"));
    DTR_ASSERT(prv_eval_bool(tc, "p.dragX === 24 && p.dragY === -6"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('other', ui.rect(28, 0, 8, 8)).dragX === 0"));

    // Kept for the frame the button comes up
    prv_mouse_frame(tc, 31.0f, 1.0f, false);
    prv_eval_void(tc, "p = ui.press('ok', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.released && p.dragX === 25 && p.dragY === -6"));
    prv_mouse_frame(tc, 31.0f, 1.0f, false);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('ok', R).dragX === 0"));

    // In a group that hides the top of the rect, still counted from the rect itself
    prv_eval_void(tc, "var ROW = ui.rect(0, 8, 16, 8); var VIEW = ui.rect(0, 10, 16, 12);");
    prv_mouse_frame(tc, 5.0f, 12.0f, true);
    prv_eval_void(tc, "ui.withGroup(VIEW, function () { p = ui.press('row', ROW); })");
    DTR_ASSERT(prv_eval_bool(tc, "p.pressed && p.x === 5 && p.y === 4"));
    prv_mouse_frame(tc, 5.0f, 9.0f, false);
    prv_eval_void(tc, "ui.withGroup(VIEW, function () { p = ui.press('row', ROW); })");
    DTR_ASSERT(prv_eval_bool(tc, "p.released && !p.clicked && p.y === 1 && p.dragY === -3"));

    dtr_ui_destroy(tc->con.ui);
    dtr_mouse_destroy(tc->con.mouse);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_press_clicks(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.mouse = dtr_mouse_create();
    DTR_ASSERT(tc->con.mouse != NULL);
    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var R = ui.rect(4, 4, 8, 8); var p;");

    prv_mouse_frame(tc, 6.0f, 6.0f, false);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('word', R).clicks === 0"));

    // The mouse's count for the press comes through, and stays to the release
    tc->con.mouse->btn_clicks[0] = 1;
    prv_mouse_frame(tc, 6.0f, 6.0f, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('word', R).clicks === 1"));
    prv_mouse_frame(tc, 6.0f, 6.0f, false);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('word', R).clicks === 1"));

    tc->con.mouse->btn_clicks[0] = 2;
    prv_mouse_frame(tc, 6.0f, 6.0f, true);
    prv_eval_void(tc, "p = ui.press('word', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.pressed && p.clicks === 2"));
    prv_mouse_frame(tc, 7.0f, 6.0f, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('word', R).clicks === 2"));
    prv_mouse_frame(tc, 7.0f, 6.0f, false);
    prv_eval_void(tc, "p = ui.press('word', R)");
    DTR_ASSERT(prv_eval_bool(tc, "p.clicked && p.clicks === 2"));

    // A quick press on another rect starts again at 1
    tc->con.mouse->btn_clicks[0] = 3;
    prv_mouse_frame(tc, 30.0f, 6.0f, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('next', ui.rect(28, 4, 8, 8)).clicks === 1"));

    dtr_mouse_destroy(tc->con.mouse);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_press_errors(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var R = ui.rect(0, 0, 8, 8);");

    DTR_ASSERT(prv_throws(tc, "ui.press()", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.press('a')", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.press('a', 5)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.press('a', R, -1)", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "ui.press('a', R, 3)", "RangeError"));
    DTR_ASSERT(prv_throws(tc, "ui.press(Symbol('a'), R)", "TypeError"));
    // Without a mouse nothing is hit, and nothing throws
    DTR_ASSERT(prv_throws(tc, "ui.press('a', R)", "none"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('a', R).hover === true"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('a', R).pressed === false"));

    prv_teardown(tc);
    DTR_PASS();
}

// ------------------------------------------------------------------
// ui.scroll
// ------------------------------------------------------------------

static void test_ui_cell(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.mouse = dtr_mouse_create();
    tc->con.ui    = dtr_ui_create(tc->con.graphics);
    DTR_ASSERT(tc->con.mouse != NULL);
    DTR_ASSERT(tc->con.ui != NULL);
    prv_register(tc, dtr_ui_api_register);
    // Five columns and four rows of 8 x 6 cells
    prv_eval_void(tc, "var G = ui.rect(10, 20, 40, 24); var c;");

    // The cell under the pointer, with its rect on screen
    prv_mouse_frame(tc, 18.5f, 26.0f, false);
    prv_eval_void(tc, "c = ui.cell(G, 8, 6)");
    DTR_ASSERT(prv_eval_bool(tc, "c.col === 1 && c.row === 1 && c.index === 6"));
    DTR_ASSERT(prv_eval_bool(tc, "c.x === 18 && c.y === 26 && c.w === 8 && c.h === 6"));

    // Square cells when the height is left out, also with options
    prv_eval_void(tc, "c = ui.cell(G, 8)");
    DTR_ASSERT(prv_eval_bool(tc, "c.row === 0 && c.index === 1 && c.y === 20 && c.h === 8"));
    prv_eval_void(tc, "c = ui.cell(G, 8, { firstRow: 2 })");
    DTR_ASSERT(prv_eval_bool(tc, "c.row === 2 && c.index === 11 && c.h === 8"));
    prv_eval_void(tc, "c = ui.cell(G, 8, undefined, { firstRow: 2 })");
    DTR_ASSERT(prv_eval_bool(tc, "c.row === 2 && c.h === 8"));

    // Scrolled, and limited to a number of cells
    prv_eval_void(tc, "c = ui.cell(G, 8, 6, { firstRow: 3, count: 22 })");
    DTR_ASSERT(prv_eval_bool(tc, "c.row === 4 && c.index === 21 && c.y === 26"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { firstRow: 3, count: 21 }) === null"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { count: -5 }) === null"));
    prv_eval_void(tc, "c = ui.cell(G, 8, 6, { cols: 32, firstCol: 29 })");
    DTR_ASSERT(prv_eval_bool(tc, "c.col === 30 && c.index === 62 && c.x === 18"));

    // A point of the cart's own instead of the pointer; fractions round down
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { x: 49, y: 43 }).index === 19"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { x: 17.9, y: 25.9 }).index === 0"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(ui.rect(0, 0, 16, 16), 8, { x: -0.5, y: 0 }) === null"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { firstRow: -0.5, x: 10, y: 20 }) === null"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { y: 43 }).index === 16"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { x: 9, y: 20 }) === null"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { x: 50, y: 20 }) === null"));

    // No cells of no size
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 0) === null"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, -1) === null"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, NaN) === null"));

    // Inside a group only the part it shows can be hit
    prv_eval_void(tc, "var VIEW = ui.rect(0, 27, 64, 10);");
    prv_eval_void(tc,
                  "ui.withGroup(VIEW, function () { c = ui.cell(G, 8, 6, { x: 12, y: 26 }); })");
    DTR_ASSERT(prv_eval_bool(tc, "c === null"));
    prv_eval_void(tc,
                  "ui.withGroup(VIEW, function () { c = ui.cell(G, 8, 6, { x: 12, y: 27 }); })");
    DTR_ASSERT(prv_eval_bool(tc, "c.row === 1 && c.y === 26"));

    DTR_ASSERT(prv_throws(tc, "ui.cell()", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.cell(G)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.cell(5, 8)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.cell(G, Symbol('a'))", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.cell(G, 8, 6, { cols: Symbol('a') })", "TypeError"));

    // Without a mouse there is no pointer to test, but a given point still works
    dtr_mouse_destroy(tc->con.mouse);
    tc->con.mouse = NULL;
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6) === null"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { x: 12 }) === null"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.cell(G, 8, 6, { x: 12, y: 21 }).index === 0"));

    dtr_ui_destroy(tc->con.ui);
    prv_teardown(tc);
    DTR_PASS();
}

// Put text in the console's buffer of text typed this frame
static void prv_type(test_ctx_t *tc, const char *str)
{
    tc->con.text_typed_len = dtr_ui_text_append(
        tc->con.text_typed, tc->con.text_typed_len, sizeof(tc->con.text_typed), str);
}

// End the frame the way the console does: keys age, typed text is dropped
static void prv_key_frame(test_ctx_t *tc)
{
    dtr_key_update(tc->con.keys, 1.0f / 60.0f);
    tc->con.text_typed_len = 0;
}

static void test_ui_text_field(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.keys = dtr_key_create();
    DTR_ASSERT(tc->con.keys != NULL);
    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var s = 'ab'; var f;");

    // Nothing typed: the same string comes back, caret at the end
    prv_eval_void(tc, "f = ui.textField(s)");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'ab' && f.caret === 2 && !f.changed"));
    DTR_ASSERT(prv_eval_bool(tc, "!f.submitted && !f.cancelled"));

    // Typed text goes in at the caret
    prv_type(tc, "c");
    prv_eval_void(tc, "f = ui.textField(s)");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'abc' && f.caret === 3 && f.changed"));
    prv_eval_void(tc, "f = ui.textField(s, { caret: 1 })");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'acb' && f.caret === 2"));
    prv_eval_void(tc, "f = ui.textField(s, { caret: -4 })");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'cab' && f.caret === 1"));
    prv_key_frame(tc);

    // Keys: Backspace now, and again when it repeats, but not in between
    dtr_key_set(tc->con.keys, DTR_KEY_BACKSPACE, true);
    prv_eval_void(tc, "f = ui.textField('abcd')");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'abc' && f.caret === 3 && f.changed"));
    prv_key_frame(tc);
    prv_eval_void(tc, "f = ui.textField('abc')");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'abc' && !f.changed"));
    dtr_key_update(tc->con.keys, DTR_KEY_REPEAT_DELAY);
    prv_eval_void(tc, "f = ui.textField('abc')");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'ab' && f.changed"));
    dtr_key_set(tc->con.keys, DTR_KEY_BACKSPACE, false);
    prv_key_frame(tc);

    dtr_key_set(tc->con.keys, DTR_KEY_LEFT, true);
    dtr_key_set(tc->con.keys, DTR_KEY_DELETE, true);
    prv_eval_void(tc, "f = ui.textField('abcd', { caret: 2 })");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'acd' && f.caret === 1"));
    dtr_key_set(tc->con.keys, DTR_KEY_LEFT, false);
    dtr_key_set(tc->con.keys, DTR_KEY_DELETE, false);
    prv_key_frame(tc);

    dtr_key_set(tc->con.keys, DTR_KEY_HOME, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('abcd').caret === 0"));
    dtr_key_set(tc->con.keys, DTR_KEY_HOME, false);
    prv_key_frame(tc);
    dtr_key_set(tc->con.keys, DTR_KEY_END, true);
    dtr_key_set(tc->con.keys, DTR_KEY_RIGHT, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('abcd', { caret: 1 }).caret === 4"));
    dtr_key_set(tc->con.keys, DTR_KEY_END, false);
    dtr_key_set(tc->con.keys, DTR_KEY_RIGHT, false);
    prv_key_frame(tc);

    // Enter and Escape
    dtr_key_set(tc->con.keys, DTR_KEY_ENTER, true);
    prv_type(tc, "!");
    prv_eval_void(tc, "f = ui.textField('ok')");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'ok!' && f.submitted && !f.cancelled"));
    dtr_key_set(tc->con.keys, DTR_KEY_ENTER, false);
    prv_key_frame(tc);
    dtr_key_set(tc->con.keys, DTR_KEY_ESCAPE, true);
    prv_eval_void(tc, "f = ui.textField('ok')");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'ok' && f.cancelled && !f.submitted"));
    dtr_key_set(tc->con.keys, DTR_KEY_ESCAPE, false);
    prv_key_frame(tc);

    // Limits
    prv_type(tc, "12a3456");
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('', { allow: '0123456789' }).text === '123456'"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('x', { max: 4 }).text === 'x12a'"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('x', { max: 0 }).text === 'x'"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('x', { max: -3 }).changed === false"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('', { allow: '', max: 9 }).text === ''"));
    prv_key_frame(tc);

    // The caret counts the way JavaScript strings do: an emoji is two units
    prv_type(tc, "\xF0\x9F\x98\x80\xC3\xA9");
    prv_eval_void(tc, "f = ui.textField('ab', { caret: 1 })");
    DTR_ASSERT(prv_eval_bool(tc, "f.text === 'a\\u{1F600}\\u00E9b' && f.caret === 4"));
    DTR_ASSERT(prv_eval_bool(tc, "f.text.length === 5 && f.text.slice(f.caret) === 'b'"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('', { max: 1 }).text === '\\u00E9'"));
    prv_key_frame(tc);
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('a\\u{1F600}b', { caret: 2 }).caret === 1"));

    // A shortcut types nothing; AltGr (Ctrl+Alt) does
    prv_type(tc, "s");
    dtr_key_set(tc->con.keys, DTR_KEY_LCTRL, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('a').text === 'a'"));
    dtr_key_set(tc->con.keys, DTR_KEY_RALT, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('a').text === 'as'"));
    dtr_key_set(tc->con.keys, DTR_KEY_LCTRL, false);
    dtr_key_set(tc->con.keys, DTR_KEY_RALT, false);
    dtr_key_set(tc->con.keys, DTR_KEY_RGUI, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('a').text === 'a'"));
    dtr_key_set(tc->con.keys, DTR_KEY_RGUI, false);
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('a').text === 'as'"));
    prv_key_frame(tc);

    DTR_ASSERT(prv_throws(tc, "ui.textField()", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.textField(5)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.textField('a', { caret: Symbol('a') })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.textField('a', { max: Symbol('a') })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.textField('a', { allow: Symbol('a') })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.textField('a', 5)", "none"));

    // Without a keyboard nothing is typed, and nothing throws
    prv_type(tc, "z");
    dtr_key_destroy(tc->con.keys);
    tc->con.keys = NULL;
    DTR_ASSERT(prv_eval_bool(tc, "ui.textField('a').text === 'a'"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_scroll_wheel(void)
{
    test_ctx_t        *tc = prv_setup();
    dtr_mouse_state_t *mouse;

    tc->con.mouse = dtr_mouse_create();
    DTR_ASSERT(tc->con.mouse != NULL);
    mouse = tc->con.mouse;
    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "var L = ui.layout(ui.rect(0, 0, 16, 20), { id: 'list', dir: 'col',"
                  "  scroll: true, children: [{ h: 100 }] });"
                  "var s;");

    // Defaults come from the layout result: 20 of 100 px show, a notch is an eighth of that
    prv_mouse_frame(tc, 2.0f, 2.0f, false);
    mouse->wheel = -1.0f;
    prv_eval_void(tc, "s = ui.scroll('list', L.list, 10)");
    DTR_ASSERT(prv_eval_bool(tc, "s.pos === 12 && s.max === 80"));
    DTR_ASSERT(prv_eval_bool(tc, "s.thumb === null && s.dragging === false"));

    // The position is optional and is kept within the content
    prv_mouse_frame(tc, 2.0f, 2.0f, false);
    mouse->wheel = 0.0f;
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('list', L.list).pos === 0"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('list', L.list, 999).pos === 80"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('list', L.list, -3).pos === 0"));

    // Any unit works when size, content and step are given in it: 2 of 10 rows show
    prv_mouse_frame(tc, 2.0f, 2.0f, false);
    mouse->wheel = -1.0f;
    prv_eval_void(tc, "s = ui.scroll('list', L.list, 3, { size: 2, content: 10, step: 1 })");
    DTR_ASSERT(prv_eval_bool(tc, "s.pos === 4 && s.max === 8"));

    // Wheel up goes back, and only one area takes the wheel in a frame
    prv_mouse_frame(tc, 2.0f, 2.0f, false);
    mouse->wheel = 1.0f;
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('list', L.list, 10).pos === 8"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('other', L.list, 10).pos === 10"));

    // Not over the view: nothing moves
    prv_mouse_frame(tc, 2.0f, 25.0f, false);
    mouse->wheel = -1.0f;
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('list', L.list, 10).pos === 10"));

    // dir: 'row' scrolls sideways and reads contentW
    prv_eval_void(tc,
                  "L = ui.layout(ui.rect(0, 0, 16, 20), { id: 'strip', scroll: true,"
                  "  children: [{ w: 48 }] });");
    prv_mouse_frame(tc, 2.0f, 2.0f, false);
    mouse->wheel   = 0.0f;
    mouse->wheel_x = 1.0f;
    prv_eval_void(tc, "s = ui.scroll('strip', L.strip, 0, { dir: 'row', step: 8 })");
    DTR_ASSERT(prv_eval_bool(tc, "s.pos === 8 && s.max === 32"));
    prv_mouse_frame(tc, 2.0f, 2.0f, false);
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('strip', L.strip, 0, { dir: 'col' }).max === 0"));

    // A plain rect has no content size, so there is nothing to scroll
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('plain', ui.rect(0, 0, 16, 20), 5).max === 0"));

    dtr_mouse_destroy(tc->con.mouse);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_scroll_bar(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.mouse = dtr_mouse_create();
    DTR_ASSERT(tc->con.mouse != NULL);
    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "function same(r, x, y, w, h) {"
                  "  return r.x === x && r.y === y && r.w === w && r.h === h;"
                  "}"
                  "var VIEW = ui.rect(0, 0, 16, 20);"
                  "var BAR = ui.rect(16, 0, 2, 20);"
                  "function ask(pos, extra) {"
                  "  var opts = { size: 5, content: 20, bar: BAR };"
                  "  for (var k in extra) opts[k] = extra[k];"
                  "  return ui.scroll('list', VIEW, pos, opts);"
                  "}"
                  "var s;");

    // 5 of 20 rows show: the thumb is a quarter of the 20 px bar
    prv_mouse_frame(tc, 30.0f, 30.0f, false);
    DTR_ASSERT(prv_eval_bool(tc, "same(ask(0).thumb, 16, 0, 2, 5)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(ask(15).thumb, 16, 15, 2, 5)"));
    DTR_ASSERT(prv_eval_bool(tc, "same(ask(0, { minThumb: 8 }).thumb, 16, 0, 2, 8)"));
    // The default minimum is 4 px
    DTR_ASSERT(prv_eval_bool(tc, "ask(0, { content: 2000 }).thumb.h === 4"));
    // Nothing to scroll: no thumb
    DTR_ASSERT(prv_eval_bool(tc, "ask(0, { content: 5 }).thumb === null"));

    // Drag the thumb 6 px down: 6 of 15 px of travel is 6 of 15 rows
    prv_mouse_frame(tc, 17.0f, 2.0f, true);
    prv_eval_void(tc, "s = ask(0)");
    DTR_ASSERT(prv_eval_bool(tc, "s.dragging && s.pos === 0"));
    prv_mouse_frame(tc, 40.0f, 8.0f, true);
    prv_eval_void(tc, "s = ask(0)");
    DTR_ASSERT(prv_eval_bool(tc, "s.dragging && s.pos === 6 && s.thumb.y === 6"));
    // While it is dragged, rects asked with ui.press see nothing
    DTR_ASSERT(prv_eval_bool(tc, "!ui.press('row', ui.rect(30, 0, 20, 20)).hover"));
    prv_mouse_frame(tc, 40.0f, 8.0f, false);
    prv_eval_void(tc, "s = ask(6)");
    DTR_ASSERT(prv_eval_bool(tc, "!s.dragging && s.pos === 6"));

    // The same id names different things for ui.press and ui.scroll
    prv_mouse_frame(tc, 17.0f, 2.0f, true);
    DTR_ASSERT(prv_eval_bool(tc, "ui.press('list', BAR).pressed"));
    DTR_ASSERT(prv_eval_bool(tc, "!ask(0).dragging"));

    dtr_mouse_destroy(tc->con.mouse);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_scroll_errors(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc, "var R = ui.rect(0, 0, 8, 8);");

    DTR_ASSERT(prv_throws(tc, "ui.scroll()", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.scroll('a')", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.scroll('a', 5)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.scroll('a', R, 0, { dir: 'up' })", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.scroll(Symbol('a'), R)", "TypeError"));
    DTR_ASSERT(prv_throws(tc, "ui.scroll('a', R, Symbol('a'))", "TypeError"));
    DTR_ASSERT(prv_throws(
        tc, "ui.scroll('a', R, 0, { get step() { throw new EvalError('x'); } })", "EvalError"));
    DTR_ASSERT(prv_throws(tc,
                          "ui.scroll('a', { x: 0, y: 0, w: 8, h: 8,"
                          "  get contentH() { throw new EvalError('x'); } })",
                          "EvalError"));
    // Options that mean nothing are ignored, and it works without a mouse
    DTR_ASSERT(prv_throws(tc, "ui.scroll('a', R, 0, 5)", "none"));
    DTR_ASSERT(prv_throws(tc, "ui.scroll('a', R, 0, { bar: 5, step: -1, minThumb: -1 })", "none"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('a', R, 9, { content: 20 }).pos === 9"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('a', R, 99, { content: 20 }).pos === 12"));
    // Amounts are not held to the layout's size limit, only to what an int32 holds
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('a', R, 5e6, { content: 9e6 }).pos === 5000000"));
    DTR_ASSERT(
        prv_eval_bool(tc, "ui.scroll('a', R, 1e300, { content: 1e300 }).max === 2147483639"));
    DTR_ASSERT(prv_eval_bool(tc, "ui.scroll('a', R, NaN, { content: 20, size: NaN }).max === 20"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_places_and_stacks(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_ui_api_register);
    prv_eval_void(tc,
                  "var at = (r) => [r.x, r.y, r.w, r.h].join();"
                  "var all = (rects) => rects.map(at).join(' ')");

    // On the screen, 32 by 32 here, and in a rectangle: the middle when no place is given
    DTR_ASSERT(prv_eval_bool(tc, "at(ui.anchor(0, 0, 10, 8)) === '0,0,10,8'"));
    DTR_ASSERT(prv_eval_bool(tc, "at(ui.anchor(1, 0.5, 10, 8)) === '22,12,10,8'"));
    prv_eval_void(tc, "var box = ui.rect(10, 20, 30, 40)");
    DTR_ASSERT(prv_eval_bool(tc, "at(ui.place(box, 1, 0, 10, 10)) === '30,20,10,10'"));
    DTR_ASSERT(
        prv_eval_bool(tc, "at(ui.place(box, undefined, undefined, 10, 10)) === '20,35,10,10'"));

    // Cells of one size, with the gap between them
    DTR_ASSERT(prv_eval_bool(tc, "all(ui.hstack(box, 2)) === '10,20,15,40 25,20,15,40'"));
    DTR_ASSERT(prv_eval_bool(tc, "all(ui.hstack(box, 2, 4)) === '10,20,13,40 27,20,13,40'"));
    DTR_ASSERT(prv_eval_bool(tc, "all(ui.vstack(box, 2)) === '10,20,30,20 10,40,30,20'"));
    DTR_ASSERT(prv_eval_bool(tc, "all(ui.vstack(box, 2, 4)) === '10,20,30,18 10,42,30,18'"));
    // At least one of them, and at most 64
    DTR_ASSERT(prv_eval_bool(tc, "all(ui.hstack(box, 0)) === at(box)"));
    DTR_ASSERT(prv_eval_bool(tc, "all(ui.vstack(box, -3)) === at(box)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "ui.hstack(box, 1000).length"), 64);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "ui.vstack(box, 1000).length"), 64);

    // Without a rectangle there is nothing to place
    DTR_ASSERT(prv_eval_bool(tc,
                             "[ui.inset, ui.hsplit, ui.vsplit, ui.hstack, ui.vstack, ui.place]"
                             ".every((fn) => fn() === undefined)"));
    prv_teardown(tc);
    DTR_PASS();
}

static void test_ui_group_fits_and_clips(void)
{
    test_ctx_t *tc = prv_setup();

    tc->con.ui = dtr_ui_create(tc->con.graphics);
    DTR_ASSERT_NOT_NULL(tc->con.ui);
    prv_register(tc, dtr_ui_api_register);
    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc, "var at = (r) => [r.x, r.y, r.w, r.h].join()");

    // fit keeps a rectangle inside its group, and leaves it alone outside one
    DTR_ASSERT(prv_eval_bool(tc, "at(ui.fit(ui.rect(20, 20, 50, 50))) === '20,20,50,50'"));
    prv_eval_void(tc,
                  "var fitted;"
                  "ui.withGroup(ui.rect(4, 4, 16, 16),"
                  " () => { fitted = at(ui.fit(ui.rect(10, 0, 50, 10))); })");
    DTR_ASSERT(prv_eval_bool(tc, "fitted === '10,4,10,6'"));

    // clip: what is drawn outside the group does not show, until the group ends
    prv_eval_void(tc,
                  "gfx.cls(0);"
                  "ui.withGroup(ui.rect(4, 4, 8, 8), () => gfx.rectfill(0, 0, 32, 32, 3),"
                  " { clip: true })");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(4, 4)"), 3);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(3, 4)"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(12, 4)"), 0);
    prv_eval_void(tc, "gfx.pset(20, 20, 5)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(20, 20)"), 5);
    prv_eval_void(tc,
                  "ui.withGroup(ui.rect(4, 4, 8, 8), () => gfx.pset(24, 24, 6), { clip: false });"
                  "ui.withGroup(ui.rect(4, 4, 8, 8), () => gfx.pset(25, 24, 6), {})");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(24, 24) * 10 + gfx.pget(25, 24)"), 66);

    // A panel is drawn from the sheet, and no larger than the group it is in
    DTR_ASSERT(dtr_gfx_create_sheet(tc->con.graphics, 8, 8, 8, 8));
    SDL_memset(tc->con.graphics->sheet.pixels, 7, 64);
    prv_eval_void(tc,
                  "gfx.cls(0);"
                  "ui.withGroup(ui.rect(4, 4, 12, 12),"
                  " () => ui.panel(ui.rect(0, 0, 32, 32), 0, 0, 8, 8, 2))");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(4, 4)"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(10, 10)"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(15, 15)"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(3, 4)"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "gfx.pget(16, 15)"), 0);

    dtr_ui_destroy(tc->con.ui);
    tc->con.ui = NULL;
    prv_teardown(tc);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("test_api_bridge_gfx");

    // GFX API — 14 tests
    DTR_RUN_TEST(test_gfx_cls);
    DTR_RUN_TEST(test_gfx_pset_pget);
    DTR_RUN_TEST(test_gfx_line);
    DTR_RUN_TEST(test_gfx_rectfill);
    DTR_RUN_TEST(test_gfx_rect);
    DTR_RUN_TEST(test_gfx_circ);
    DTR_RUN_TEST(test_gfx_print);
    DTR_RUN_TEST(test_gfx_print_place);
    DTR_RUN_TEST(test_gfx_sspr_flips_like_spr);
    DTR_RUN_TEST(test_gfx_tline);
    DTR_RUN_TEST(test_gfx_light);
    DTR_RUN_TEST(test_gfx_make_shades);
    DTR_RUN_TEST(test_gfx_relight);
    DTR_RUN_TEST(test_gfx_places_round_down);
    DTR_RUN_TEST(test_spr_rot_points_along_its_angle);
    DTR_RUN_TEST(test_gfx_spr_rot_pivot);
    DTR_RUN_TEST(test_gfx_font_size);
    DTR_RUN_TEST(test_gfx_text_past_ascii);
    DTR_RUN_TEST(test_gfx_font_cart);
    DTR_RUN_TEST(test_gfx_text_width);
    DTR_RUN_TEST(test_gfx_clip);
    DTR_RUN_TEST(test_gfx_camera);
    DTR_RUN_TEST(test_gfx_pal);
    DTR_RUN_TEST(test_gfx_pal_set);
    DTR_RUN_TEST(test_gfx_peek_poke);
    DTR_RUN_TEST(test_gfx_spr_batch_bounds);
    DTR_RUN_TEST(test_gfx_color);
    DTR_RUN_TEST(test_gfx_fget_fset);
    DTR_RUN_TEST(test_gfx_undefined_is_left_out);
    DTR_RUN_TEST(test_gfx_no_transitions);

    // Camera API — 2 tests
    DTR_RUN_TEST(test_cam_set_get);
    DTR_RUN_TEST(test_cam_follow);
    DTR_RUN_TEST(test_cam_follow_with_a_hud);
    DTR_RUN_TEST(test_cam_reset);

    // UI API — 8 tests
    DTR_RUN_TEST(test_ui_rect);
    DTR_RUN_TEST(test_ui_place_rounds_down);
    DTR_RUN_TEST(test_ui_inset);
    DTR_RUN_TEST(test_ui_hsplit);
    DTR_RUN_TEST(test_ui_vsplit);
    DTR_RUN_TEST(test_ui_layout_editor_shell);
    DTR_RUN_TEST(test_ui_layout_properties);
    DTR_RUN_TEST(test_ui_layout_positioning);
    DTR_RUN_TEST(test_ui_layout_text);
    DTR_RUN_TEST(test_ui_layout_wrap);
    DTR_RUN_TEST(test_ui_layout_text_wrap);
    DTR_RUN_TEST(test_ui_layout_scroll_aspect_snap);
    DTR_RUN_TEST(test_ui_layout_errors);
    DTR_RUN_TEST(test_ui_press_click);
    DTR_RUN_TEST(test_ui_press_buttons);
    DTR_RUN_TEST(test_ui_press_group_clip);
    DTR_RUN_TEST(test_ui_press_position);
    DTR_RUN_TEST(test_ui_press_clicks);
    DTR_RUN_TEST(test_ui_press_errors);
    DTR_RUN_TEST(test_ui_cell);
    DTR_RUN_TEST(test_ui_text_field);
    DTR_RUN_TEST(test_ui_scroll_wheel);
    DTR_RUN_TEST(test_ui_scroll_bar);
    DTR_RUN_TEST(test_ui_scroll_errors);

    DTR_RUN_TEST(test_gfx_sheet_create_rejects_huge_sizes);
    DTR_RUN_TEST(test_gfx_last_sprite_draws);
    DTR_RUN_TEST(test_gfx_sheet_and_flags_load_text);
    DTR_RUN_TEST(test_gfx_spr_batch_large_tiles);
    DTR_RUN_TEST(test_gfx_tilemap_leaves_no_pending_exception);
    DTR_RUN_TEST(test_gfx_tilemap_buffer_freed_by_cart_js);
    DTR_RUN_TEST(test_ui_with_group_at_depth_limit);
    DTR_RUN_TEST(test_gfx_dl_end_warns_once);
    DTR_RUN_TEST(test_ui_places_and_stacks);
    DTR_RUN_TEST(test_ui_group_fits_and_clips);

    DTR_TEST_END();
}
