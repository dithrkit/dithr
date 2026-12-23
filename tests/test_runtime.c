/**
 * \file            test_runtime.c
 * \brief           Unit tests for the QuickJS-NG runtime wrapper
 */

#include "runtime.h"
#include "test_harness.h"

#include <SDL3/SDL.h>
#include <stdio.h>
#include <string.h>

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

// ASan inflates stack frames; give QuickJS more room.
#if defined(__SANITIZE_ADDRESS__)
#define TEST_STACK_KB 1024
#elif defined(__has_feature)
#if __has_feature(address_sanitizer)
#define TEST_STACK_KB 1024
#endif
#endif
#ifndef TEST_STACK_KB
#define TEST_STACK_KB 256
#endif

/** Create a runtime with no console (safe for pure JS tests). */
static dtr_runtime_t *prv_make_rt(void)
{
    return dtr_runtime_create(NULL, 8, TEST_STACK_KB);
}

// ------------------------------------------------------------------
// Lifecycle tests
// ------------------------------------------------------------------

static void test_create_destroy(void)
{
    dtr_runtime_t *rt;

    rt = prv_make_rt();
    DTR_ASSERT(rt != NULL);
    DTR_ASSERT(rt->ctx != NULL);
    DTR_ASSERT(rt->rt != NULL);
    DTR_ASSERT(!rt->error_active);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_destroy_null(void)
{
    dtr_runtime_destroy(NULL); // must not crash
    DTR_PASS();
}

// ------------------------------------------------------------------
// Eval tests
// ------------------------------------------------------------------

static void test_eval_valid(void)
{
    dtr_runtime_t *rt;
    bool           ok;

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, "var x = 42;", 11, "<test>");
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_syntax_error(void)
{
    dtr_runtime_t *rt;
    bool           ok;

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, "var x = ;", 9, "<test>");
    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strlen(rt->error_msg) > 0);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_runtime_error(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "undefined_var.foo;";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_import_without_cart(void)
{
    dtr_runtime_t *rt;
    const char    *code = "import { x } from 'lib.js';";

    // No console, so no cart to import from: an error, not a crash
    rt = prv_make_rt();
    DTR_ASSERT(!dtr_runtime_eval(rt, code, strlen(code), "<test>"));
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strstr(rt->error_msg, "there is no cart") != NULL);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Call tests
// ------------------------------------------------------------------

static void test_call_existing(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "globalThis.__val = 0; function _init() { globalThis.__val = 1; }";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    ok = dtr_runtime_call(rt, rt->atom_init);
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);

    // Verify the function ran by reading __val
    {
        JSValue global;
        JSValue val;
        int32_t result;

        global = JS_GetGlobalObject(rt->ctx);
        val    = JS_GetPropertyStr(rt->ctx, global, "__val");
        JS_ToInt32(rt->ctx, &result, val);
        DTR_ASSERT_EQ_INT(result, 1);
        JS_FreeValue(rt->ctx, val);
        JS_FreeValue(rt->ctx, global);
    }

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_call_missing_function(void)
{
    dtr_runtime_t *rt;
    bool           ok;

    rt = prv_make_rt();
    // _init is not defined — call should succeed (skip silently)
    ok = dtr_runtime_call(rt, rt->atom_init);
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_call_throwing_function(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "function _update() { throw new Error('boom'); }";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    ok = dtr_runtime_call(rt, rt->atom_update);
    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strstr(rt->error_msg, "boom") != NULL);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_call_blocked_after_error(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "function _update() { throw new Error('fail'); }\n"
                          "function _draw() { globalThis.__draw_ran = 1; }";

    rt = prv_make_rt();
    dtr_runtime_eval(rt, code, strlen(code), "<test>");

    // Trigger error in _update
    ok = dtr_runtime_call(rt, rt->atom_update);
    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);

    // _draw should be blocked while error is active
    ok = dtr_runtime_call(rt, rt->atom_draw);
    DTR_ASSERT(!ok);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ------------------------------------------------------------------
// The line an error is on
// ------------------------------------------------------------------

static void test_error_line(void)
{
    static const struct {
        const char *code;
        int32_t     line;
    } CARTS[] = {
        {"\n\nthrow new Error('here');", 3},
        // Where it is thrown, not where that is called from
        {"function hit() {\n  null.hp = 1;\n}\n\nhit();", 2},
        // Through a function of the engine's, which has no line
        {"\n[1].map(\n  () => { throw new TypeError('here'); });", 3},
        {"\n'x'.repeat(-1);", 2},
        // Code that does not compile
        {"let a = 1;\nlet b = ;", 2},
        // What is thrown need not be an error, and its stack need not be one
        {"\nthrow 'text';", 0},
        {"throw { stack: 5 };", 0},
        {"throw { stack: 'at 12:5) nothing\\n:\\n)\\n' };", 0},
        {"throw { stack: 'at :7:' };", 0},
        {"throw { stack: 'odd\\nat here (a b.js:41:2)' };", 41},
    };
    dtr_runtime_t *rt;

    for (size_t idx = 0; idx < sizeof(CARTS) / sizeof(CARTS[0]); ++idx) {
        rt             = prv_make_rt();
        rt->error_line = 99; // left by an error before it
        DTR_ASSERT(!dtr_runtime_eval(rt, CARTS[idx].code, strlen(CARTS[idx].code), "main.js"));
        DTR_ASSERT(rt->error_active);
        DTR_ASSERT_EQ_INT(rt->error_line, CARTS[idx].line);
        dtr_runtime_destroy(rt);
    }
    DTR_PASS();
}

// ------------------------------------------------------------------
// Clear error tests
// ------------------------------------------------------------------

static void test_clear_error(void)
{
    dtr_runtime_t *rt;
    const char    *code = "function _update() { throw new Error('oops'); }";

    rt = prv_make_rt();
    dtr_runtime_eval(rt, code, strlen(code), "<test>");
    dtr_runtime_call(rt, rt->atom_update);
    DTR_ASSERT(rt->error_active);

    dtr_runtime_clear_error(rt);
    DTR_ASSERT(!rt->error_active);
    DTR_ASSERT_EQ_INT(rt->error_line, 0);
    DTR_ASSERT_EQ_INT(rt->error_msg[0], '\0');

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ------------------------------------------------------------------
// JSON parsing tests
// ------------------------------------------------------------------

static void test_parse_json_valid(void)
{
    dtr_runtime_t *rt;
    JSValue        val;
    JSValue        prop;
    int32_t        num;
    const char    *json = "{\"x\":42}";

    rt  = prv_make_rt();
    val = dtr_runtime_parse_json(rt, json, strlen(json));
    DTR_ASSERT(!JS_IsException(val));
    DTR_ASSERT(!rt->error_active);

    prop = JS_GetPropertyStr(rt->ctx, val, "x");
    JS_ToInt32(rt->ctx, &num, prop);
    DTR_ASSERT_EQ_INT(num, 42);

    JS_FreeValue(rt->ctx, prop);
    JS_FreeValue(rt->ctx, val);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_parse_json_invalid(void)
{
    dtr_runtime_t *rt;
    JSValue        val;

    rt  = prv_make_rt();
    val = dtr_runtime_parse_json(rt, "{bad", 4);
    DTR_ASSERT(JS_IsException(val));
    DTR_ASSERT(rt->error_active);

    JS_FreeValue(rt->ctx, val);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Drain jobs tests
// ------------------------------------------------------------------

static void test_drain_jobs(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "globalThis.__resolved = 0;\n"
                          "Promise.resolve().then(() => { globalThis.__resolved = 1; });\n";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    // Before draining, promise callback hasn't run
    dtr_runtime_drain_jobs(rt);

    // After draining, callback should have executed
    {
        JSValue global;
        JSValue val;
        int32_t result;

        global = JS_GetGlobalObject(rt->ctx);
        val    = JS_GetPropertyStr(rt->ctx, global, "__resolved");
        JS_ToInt32(rt->ctx, &result, val);
        DTR_ASSERT_EQ_INT(result, 1);
        JS_FreeValue(rt->ctx, val);
        JS_FreeValue(rt->ctx, global);
    }

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ------------------------------------------------------------------
// call_argv — call function with arguments
// ------------------------------------------------------------------

static void test_call_argv_existing(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "globalThis.__sum = 0;\n"
                          "function _init(a) { globalThis.__sum = a; }\n";
    JSValue        argv[1];

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    argv[0] = JS_NewInt32(rt->ctx, 99);
    ok      = dtr_runtime_call_argv(rt, rt->atom_init, 1, argv);
    JS_FreeValue(rt->ctx, argv[0]);
    DTR_ASSERT(ok);

    // Verify the argument was received
    {
        JSValue global;
        JSValue val;
        int32_t result;

        global = JS_GetGlobalObject(rt->ctx);
        val    = JS_GetPropertyStr(rt->ctx, global, "__sum");
        JS_ToInt32(rt->ctx, &result, val);
        DTR_ASSERT_EQ_INT(result, 99);
        JS_FreeValue(rt->ctx, val);
        JS_FreeValue(rt->ctx, global);
    }

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_call_argv_missing(void)
{
    dtr_runtime_t *rt;
    bool           ok;

    rt = prv_make_rt();
    // _init not defined — should silently succeed
    ok = dtr_runtime_call_argv(rt, rt->atom_init, 0, NULL);
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_call_argv_throwing(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "function _init(x) { throw new Error('arg_fail'); }";
    JSValue        argv[1];

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    argv[0] = JS_NewInt32(rt->ctx, 1);
    ok      = dtr_runtime_call_argv(rt, rt->atom_init, 1, argv);
    JS_FreeValue(rt->ctx, argv[0]);

    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strstr(rt->error_msg, "arg_fail") != NULL);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_call_argv_blocked_after_error(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "function _init() { throw new Error('e'); }";

    rt = prv_make_rt();
    dtr_runtime_eval(rt, code, strlen(code), "<test>");
    dtr_runtime_call(rt, rt->atom_init); // trigger error
    DTR_ASSERT(rt->error_active);

    // call_argv should also be blocked
    ok = dtr_runtime_call_argv(rt, rt->atom_update, 0, NULL);
    DTR_ASSERT(!ok);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ==================================================================
// _fixedUpdate atom
// ==================================================================

static void test_call_fixed_update(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    JSValue        argv[1];
    const char    *code = "globalThis.__fu_dt = 0;"
                          "function _fixedUpdate(dt) { globalThis.__fu_dt = dt; }";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    argv[0] = JS_NewFloat64(rt->ctx, 0.02);
    ok      = dtr_runtime_call_argv(rt, rt->atom_fixed_update, 1, argv);
    JS_FreeValue(rt->ctx, argv[0]);
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);

    // Verify argument was received correctly
    {
        JSValue global;
        JSValue val;
        double  result;

        global = JS_GetGlobalObject(rt->ctx);
        val    = JS_GetPropertyStr(rt->ctx, global, "__fu_dt");
        JS_ToFloat64(rt->ctx, &result, val);
        DTR_ASSERT_NEAR(result, 0.02, 1e-9);
        JS_FreeValue(rt->ctx, val);
        JS_FreeValue(rt->ctx, global);
    }

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_call_fixed_update_missing(void)
{
    dtr_runtime_t *rt;
    bool           ok;

    rt = prv_make_rt();
    // _fixedUpdate not defined — should silently succeed
    ok = dtr_runtime_call_argv(rt, rt->atom_fixed_update, 0, NULL);
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_call_fixed_update_throwing(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    JSValue        argv[1];
    const char    *code = "function _fixedUpdate(dt) { throw new Error('boom'); }";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    argv[0] = JS_NewFloat64(rt->ctx, 0.02);
    ok      = dtr_runtime_call_argv(rt, rt->atom_fixed_update, 1, argv);
    JS_FreeValue(rt->ctx, argv[0]);

    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strstr(rt->error_msg, "boom") != NULL);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ==================================================================
// Module detection — prv_code_is_module (via eval path)
// ==================================================================

/** Helper: read a globalThis property as int32. */
static int32_t prv_read_global_int(dtr_runtime_t *rt, const char *name)
{
    JSValue global;
    JSValue val;
    int32_t result;

    global = JS_GetGlobalObject(rt->ctx);
    val    = JS_GetPropertyStr(rt->ctx, global, name);
    JS_ToInt32(rt->ctx, &result, val);
    JS_FreeValue(rt->ctx, val);
    JS_FreeValue(rt->ctx, global);
    return result;
}

static void test_eval_export_detected_as_module(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    // export triggers the module path; promoted _init should be callable
    const char *code = "export function _init() { globalThis.__mod = 1; }";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);

    // _init should have been promoted to global
    ok = dtr_runtime_call(rt, rt->atom_init);
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__mod"), 1);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// An export's code is minified: `export{...}` follows the rest on the same line
static void test_eval_minified_module(void)
{
    dtr_runtime_t *rt;
    const char    *code = "function n(){globalThis.__min=5}export{n as _init};\n";

    rt = prv_make_rt();
    DTR_ASSERT(dtr_runtime_eval(rt, code, strlen(code), "<test>"));
    DTR_ASSERT(!rt->error_active);
    DTR_ASSERT(dtr_runtime_call(rt, rt->atom_init));
    DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__min"), 5);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// Text that looks like an export does not make a script a module, which would
// keep its functions from being found
static void test_eval_script_with_module_text(void)
{
    static const char *const scripts[] = {
        "var help='buy;export goods';\nfunction _init(){globalThis.__txt=1}",
        "var a=1; // was: b();import x\nfunction _init(){globalThis.__txt=1}",
        "var t=`a{b}export {c}`;function _init(){globalThis.__txt=1}",
    };

    for (size_t idx = 0; idx < sizeof(scripts) / sizeof(scripts[0]); ++idx) {
        dtr_runtime_t *rt = prv_make_rt();

        DTR_ASSERT(dtr_runtime_eval(rt, scripts[idx], strlen(scripts[idx]), "<test>"));
        DTR_ASSERT(!rt->error_active);
        DTR_ASSERT(dtr_runtime_call(rt, rt->atom_init));
        DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__txt"), 1);
        dtr_runtime_destroy(rt);
    }
    DTR_PASS();
}

static void test_eval_import_keyword_not_module(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    // "import" appears mid-line inside a string literal — script path
    const char *code = "var s = 'import something';";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_no_module_keywords(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "globalThis.__plain = 99;";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__plain"), 99);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_comment_then_export(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    // Single-line comment before export keyword — still a module
    const char *code = "// header comment\n"
                       "export function _init() { globalThis.__commented = 7; }";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    ok = dtr_runtime_call(rt, rt->atom_init);
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__commented"), 7);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_block_comment_then_export(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    // Block comment before export
    const char *code = "/* block */\n"
                       "export function _draw() { globalThis.__blk = 3; }";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    ok = dtr_runtime_call(rt, rt->atom_draw);
    DTR_ASSERT(ok);
    DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__blk"), 3);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_module_multiple_exports(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "export function _init()   { globalThis.__mi = 10; }\n"
                          "export function _update() { globalThis.__mu = 20; }\n"
                          "export function _draw()   { globalThis.__md = 30; }\n";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    dtr_runtime_call(rt, rt->atom_init);
    dtr_runtime_call(rt, rt->atom_update);
    dtr_runtime_call(rt, rt->atom_draw);

    DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__mi"), 10);
    DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__mu"), 20);
    DTR_ASSERT_EQ_INT(prv_read_global_int(rt, "__md"), 30);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_module_syntax_error(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    // Malformed export — should trigger module compilation error
    const char *code = "export {";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_eval_module_runtime_error(void)
{
    dtr_runtime_t *rt;
    bool           ok;
    const char    *code = "export function _init() { throw new Error('mod_boom'); }";

    rt = prv_make_rt();
    ok = dtr_runtime_eval(rt, code, strlen(code), "<test>");
    DTR_ASSERT(ok);

    ok = dtr_runtime_call(rt, rt->atom_init);
    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strstr(rt->error_msg, "mod_boom") != NULL);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ==================================================================
// Memory & stack limits
// ==================================================================

static void test_memory_limit(void)
{
    dtr_runtime_t *rt;
    bool           ok;

    // Create a tiny 1 MB runtime
    rt = dtr_runtime_create(NULL, 1, TEST_STACK_KB);
    DTR_ASSERT_NOT_NULL(rt);

    // Try to allocate a huge array — should exceed the 1 MB heap limit
    const char *code = "var arr = new Uint8Array(8 * 1024 * 1024);";
    ok               = dtr_runtime_eval(rt, code, strlen(code), "<test>");

    // Allocation should fail, producing an error
    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_time_budget_stops_loops(void)
{
    dtr_runtime_t *rt;
    const char    *code;
    uint64_t       start;

    rt = prv_make_rt();
    DTR_ASSERT_NOT_NULL(rt);
    dtr_runtime_set_time_budget(rt, 100);

    // A module that never finishes evaluating
    code  = "export const x = 1;\nfor (;;) {}";
    start = SDL_GetTicks();
    DTR_ASSERT(!dtr_runtime_eval(rt, code, strlen(code), "<loop>"));
    DTR_ASSERT(SDL_GetTicks() - start < 4000);
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strstr(rt->error_msg, "without returning") != NULL);
    // The stack stays after the message
    DTR_ASSERT(strstr(rt->error_msg, "\n") != NULL);

    // A callback that never returns; try/catch does not get in the way
    dtr_runtime_clear_error(rt);
    code = "globalThis._update = () => { for (;;) { try { for (;;) {} } catch (e) {} } };";
    DTR_ASSERT(dtr_runtime_eval(rt, code, strlen(code), "<cb>"));
    start = SDL_GetTicks();
    DTR_ASSERT(!dtr_runtime_call(rt, rt->atom_update));
    DTR_ASSERT(SDL_GetTicks() - start < 4000);
    DTR_ASSERT(rt->error_active);

    // The clock restarts with each call: a short callback after a slow one is fine
    dtr_runtime_clear_error(rt);
    code = "globalThis._update = () => {};";
    DTR_ASSERT(dtr_runtime_eval(rt, code, strlen(code), "<ok>"));
    DTR_ASSERT(dtr_runtime_call(rt, rt->atom_update));

    // A promise reaction that never returns (what a tween's promise resolving runs)
    dtr_runtime_clear_error(rt);
    code = "Promise.resolve().then(() => { for (;;) {} });";
    DTR_ASSERT(dtr_runtime_eval(rt, code, strlen(code), "<job>"));
    start = SDL_GetTicks();
    dtr_runtime_drain_jobs(rt);
    DTR_ASSERT(SDL_GetTicks() - start < 4000);
    DTR_ASSERT(rt->error_active);

    // A budget of 0 turns the limit off (a loop that ends by itself)
    dtr_runtime_set_time_budget(rt, 0);
    code = "var n = 0; while (n < 3000000) { n++; }";
    DTR_ASSERT(dtr_runtime_eval(rt, code, strlen(code), "<free>"));

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_module_late_failures_reported(void)
{
    dtr_runtime_t *rt;
    const char    *code;

    rt = prv_make_rt();
    DTR_ASSERT_NOT_NULL(rt);

    // A throw after a top-level await
    code = "export const a = 1;\nawait Promise.resolve();\nthrow new Error('late failure');";
    DTR_ASSERT(!dtr_runtime_eval(rt, code, strlen(code), "<tla>"));
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strstr(rt->error_msg, "late failure") != NULL);

    // A job that throws while the pending jobs run
    dtr_runtime_clear_error(rt);
    code = "export const b = 1;\nqueueMicrotask(() => { throw new Error('job failure'); });";
    DTR_ASSERT(!dtr_runtime_eval(rt, code, strlen(code), "<job>"));
    DTR_ASSERT(rt->error_active);
    DTR_ASSERT(strstr(rt->error_msg, "job failure") != NULL);

    // A module that finishes after its await is fine
    dtr_runtime_clear_error(rt);
    code = "export const c = 1;\nawait Promise.resolve();";
    DTR_ASSERT(dtr_runtime_eval(rt, code, strlen(code), "<fine>"));
    DTR_ASSERT(!rt->error_active);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

static void test_stack_overflow(void)
{
    dtr_runtime_t *rt;
    bool           ok;

    rt = prv_make_rt();
    DTR_ASSERT_NOT_NULL(rt);

    // Infinite recursion — should hit stack limit
    const char *code = "function boom() { return boom(); } boom();";
    ok               = dtr_runtime_eval(rt, code, strlen(code), "<test>");

    DTR_ASSERT(!ok);
    DTR_ASSERT(rt->error_active);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Bytecode cache
// ------------------------------------------------------------------

/** The cache is process-global; clearing an empty cache or clearing twice
 *  must be a safe no-op. */
static void test_bc_cache_clear_idempotent(void)
{
    dtr_runtime_bc_cache_clear();
    dtr_runtime_bc_cache_clear();
    DTR_PASS();
}

// ==================================================================
// Main
// ==================================================================

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_runtime");

    // Lifecycle
    DTR_RUN_TEST(test_create_destroy);
    DTR_RUN_TEST(test_destroy_null);

    // Eval
    DTR_RUN_TEST(test_eval_valid);
    DTR_RUN_TEST(test_eval_syntax_error);
    DTR_RUN_TEST(test_eval_runtime_error);
    DTR_RUN_TEST(test_eval_import_without_cart);

    // Call
    DTR_RUN_TEST(test_call_existing);
    DTR_RUN_TEST(test_call_missing_function);
    DTR_RUN_TEST(test_call_throwing_function);
    DTR_RUN_TEST(test_call_blocked_after_error);

    // Error management
    DTR_RUN_TEST(test_error_line);
    DTR_RUN_TEST(test_clear_error);

    // JSON
    DTR_RUN_TEST(test_parse_json_valid);
    DTR_RUN_TEST(test_parse_json_invalid);

    // Microtasks
    DTR_RUN_TEST(test_drain_jobs);

    // call_argv
    DTR_RUN_TEST(test_call_argv_existing);
    DTR_RUN_TEST(test_call_argv_missing);
    DTR_RUN_TEST(test_call_argv_throwing);
    DTR_RUN_TEST(test_call_argv_blocked_after_error);

    // _fixedUpdate
    DTR_RUN_TEST(test_call_fixed_update);
    DTR_RUN_TEST(test_call_fixed_update_missing);
    DTR_RUN_TEST(test_call_fixed_update_throwing);

    // Module detection + eval
    DTR_RUN_TEST(test_eval_export_detected_as_module);
    DTR_RUN_TEST(test_eval_minified_module);
    DTR_RUN_TEST(test_eval_script_with_module_text);
    DTR_RUN_TEST(test_eval_import_keyword_not_module);
    DTR_RUN_TEST(test_eval_no_module_keywords);
    DTR_RUN_TEST(test_eval_comment_then_export);
    DTR_RUN_TEST(test_eval_block_comment_then_export);
    DTR_RUN_TEST(test_eval_module_multiple_exports);
    DTR_RUN_TEST(test_eval_module_syntax_error);
    DTR_RUN_TEST(test_eval_module_runtime_error);

    // Memory & stack limits
    DTR_RUN_TEST(test_memory_limit);
    DTR_RUN_TEST(test_stack_overflow);
    DTR_RUN_TEST(test_time_budget_stops_loops);
    DTR_RUN_TEST(test_module_late_failures_reported);

    // Bytecode cache
    DTR_RUN_TEST(test_bc_cache_clear_idempotent);

    DTR_TEST_END();
}
