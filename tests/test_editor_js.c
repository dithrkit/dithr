/**
 * \file            test_editor_js.c
 * \brief           Run self-contained JS test files via QuickJS
 *
 * Each JS file defines __failures (int) which is checked after eval.
 * Test files are standalone scripts (no ES module imports) so they
 * run in a bare QuickJS context created with dtr_runtime_create(NULL).
 */

#include "runtime.h"
#include "test_harness.h"

#include <stdio.h>
#include <stdlib.h>
#include <string.h>

// JS_TEST_DIR is defined by CMake — absolute path to tests/js/
#ifndef JS_TEST_DIR
#error "JS_TEST_DIR must be defined at compile time"
#endif

// ASan inflates stack frames; give QuickJS more room.
#if defined(__SANITIZE_ADDRESS__)
#define TEST_STACK_KB 4096
#elif defined(__has_feature)
#if __has_feature(address_sanitizer)
#define TEST_STACK_KB 4096
#endif
#endif
#ifndef TEST_STACK_KB
#define TEST_STACK_KB 256
#endif

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

static char *prv_read_file(const char *path)
{
    FILE *f = fopen(path, "rb");
    if (!f)
        return NULL;
    fseek(f, 0, SEEK_END);
    long len = ftell(f);
    if (len < 0) {
        fclose(f);
        return NULL;
    }
    fseek(f, 0, SEEK_SET);
    char *buf = (char *)malloc((size_t)len + 1);
    if (!buf) {
        fclose(f);
        return NULL;
    }
    size_t read = fread(buf, 1, (size_t)len, f);
    buf[read]   = '\0';
    fclose(f);
    return buf;
}

/** Run a script of test code (freed) and assert zero failures. */
static void prv_run_js_code(const char *filename, char *code)
{
    dtr_runtime_t *rt = dtr_runtime_create(NULL, 8, TEST_STACK_KB);
    DTR_ASSERT_NOT_NULL(rt);
    // No limit on time: a busy machine with sanitizers on must not fail a test. CTest stops a hang
    dtr_runtime_set_time_budget(rt, 0);

    bool ok = dtr_runtime_eval(rt, code, strlen(code), filename);
    if (!ok) {
        fprintf(stderr, "  JS error in %s: %s\n", filename, rt->error_msg);
    }
    DTR_ASSERT(ok);
    DTR_ASSERT(!rt->error_active);

    // Read __failures and __tests from global scope
    JSValue global   = JS_GetGlobalObject(rt->ctx);
    JSValue failures = JS_GetPropertyStr(rt->ctx, global, "__failures");
    JSValue tests    = JS_GetPropertyStr(rt->ctx, global, "__tests");

    int32_t fail_count = 0;
    int32_t test_count = 0;
    if (!JS_IsUndefined(failures))
        JS_ToInt32(rt->ctx, &fail_count, failures);
    if (!JS_IsUndefined(tests))
        JS_ToInt32(rt->ctx, &test_count, tests);

    JS_FreeValue(rt->ctx, tests);
    JS_FreeValue(rt->ctx, failures);
    JS_FreeValue(rt->ctx, global);

    printf("  %s: %d assertions, %d failures\n", filename, test_count, fail_count);

    free(code);
    dtr_runtime_destroy(rt);

    DTR_ASSERT_EQ_INT(fail_count, 0);
}

/** Evaluate a JS test file and assert zero failures. */
static void prv_run_js_test(const char *filename)
{
    char path[1024];
    snprintf(path, sizeof(path), "%s/%s", JS_TEST_DIR, filename);

    char *code = prv_read_file(path);
    DTR_ASSERT_NOT_NULL(code);
    prv_run_js_code(filename, code);
}

/*
 * As above for a test of the editor's own source: `module` is bundled by
 * CMake into JS_REAL_DIR and runs before the test file. Skipped without it.
 */
static void prv_run_js_test_with(const char *filename, const char *module)
{
#ifdef JS_REAL_DIR
    char  path[1024];
    char *test;
    char *prelude;
    char *code;

    snprintf(path, sizeof(path), "%s/%s", JS_TEST_DIR, filename);
    test = prv_read_file(path);
    DTR_ASSERT_NOT_NULL(test);
    snprintf(path, sizeof(path), "%s/%s.js", JS_REAL_DIR, module);
    prelude = prv_read_file(path);
    DTR_ASSERT_NOT_NULL(prelude);
    code = (char *)malloc(strlen(prelude) + strlen(test) + 2);
    DTR_ASSERT_NOT_NULL(code);
    sprintf(code, "%s\n%s", prelude, test);
    free(test);
    free(prelude);
    prv_run_js_code(filename, code);
#else
    (void)filename;
    (void)module;
    printf("  SKIP %s: needs esbuild\n", filename);
#endif
}

// ------------------------------------------------------------------
// Test functions
// ------------------------------------------------------------------

static void test_helpers(void)
{
    prv_run_js_test("test_helpers.js");
    DTR_PASS();
}

static void test_stroke_history(void)
{
    prv_run_js_test("test_stroke_history.js");
    DTR_PASS();
}

static void test_sprite_algo(void)
{
    prv_run_js_test("test_sprite_algo.js");
    DTR_PASS();
}

static void test_music_editor(void)
{
    prv_run_js_test_with("test_music_editor.js", "music_song");
    DTR_PASS();
}

static void test_complete(void)
{
    prv_run_js_test_with("test_complete.js", "complete");
    DTR_PASS();
}

static void test_call_args(void)
{
    prv_run_js_test_with("test_call_args.js", "call_args");
    DTR_PASS();
}

static void test_api_page(void)
{
    prv_run_js_test_with("test_api_page.js", "api_page");
    DTR_PASS();
}

static void test_code_text(void)
{
    prv_run_js_test_with("test_code_text.js", "code_text");
    DTR_PASS();
}

static void test_waves(void)
{
    prv_run_js_test_with("test_waves.js", "waves");
    DTR_PASS();
}

static void test_json_text(void)
{
    prv_run_js_test_with("test_json_text.js", "json_text");
    DTR_PASS();
}

static void test_fonts(void)
{
    prv_run_js_test_with("test_fonts.js", "fonts");
    DTR_PASS();
}

static void test_sfx_editor(void)
{
    prv_run_js_test_with("test_sfx_editor.js", "sfx_notes");
    DTR_PASS();
}

static void test_color_math(void)
{
    prv_run_js_test_with("test_color_math.js", "color_math");
    DTR_PASS();
}

static void test_tokenizer(void)
{
    prv_run_js_test("test_tokenizer.js");
    DTR_PASS();
}

static void test_search_text(void)
{
    prv_run_js_test_with("test_search_text.js", "search_text");
    DTR_PASS();
}

static void test_mark_text(void)
{
    prv_run_js_test_with("test_mark_text.js", "mark_text");
    DTR_PASS();
}

static void test_object_props(void)
{
    prv_run_js_test_with("test_object_props.js", "object_props");
}

static void test_asset_rules(void)
{
    prv_run_js_test_with("test_asset_rules.js", "asset_rules");
}

static void test_name_rules(void)
{
    prv_run_js_test_with("test_name_rules.js", "name_rules");
}

static void test_perf_data(void)
{
    prv_run_js_test_with("test_perf_data.js", "perf_data");
}

static void test_uses_rules(void)
{
    prv_run_js_test_with("test_uses_rules.js", "uses_rules");
    DTR_PASS();
}

static void test_contrast(void)
{
    prv_run_js_test_with("test_contrast.js", "contrast");
    DTR_PASS();
}

static void test_theme_files(void)
{
    prv_run_js_test_with("test_theme_files.js", "theme_files");
    DTR_PASS();
}

static void test_cart_format(void)
{
    prv_run_js_test_with("test_cart_format.js", "cart_format");
    DTR_PASS();
}

static void test_outline_text(void)
{
    prv_run_js_test_with("test_outline_text.js", "outline_text");
}

static void test_goto_find(void)
{
    prv_run_js_test_with("test_goto_find.js", "goto_find");
}

static void test_limit_rules(void)
{
    prv_run_js_test_with("test_limit_rules.js", "limit_rules");
}

static void test_sprite_frames(void)
{
    prv_run_js_test_with("test_sprite_frames.js", "sprite_frames");
    DTR_PASS();
}

static void test_uikit(void)
{
    prv_run_js_test_with("test_uikit.js", "uikit");
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("editor_js");

    DTR_RUN_TEST(test_helpers);
    DTR_RUN_TEST(test_stroke_history);
    DTR_RUN_TEST(test_sprite_algo);
    DTR_RUN_TEST(test_music_editor);
    DTR_RUN_TEST(test_sfx_editor);
    DTR_RUN_TEST(test_complete);
    DTR_RUN_TEST(test_call_args);
    DTR_RUN_TEST(test_api_page);
    DTR_RUN_TEST(test_code_text);
    DTR_RUN_TEST(test_waves);
    DTR_RUN_TEST(test_json_text);
    DTR_RUN_TEST(test_fonts);
    DTR_RUN_TEST(test_color_math);
    DTR_RUN_TEST(test_tokenizer);
    DTR_RUN_TEST(test_search_text);
    DTR_RUN_TEST(test_mark_text);
    DTR_RUN_TEST(test_object_props);
    DTR_RUN_TEST(test_asset_rules);
    DTR_RUN_TEST(test_name_rules);
    DTR_RUN_TEST(test_perf_data);
    DTR_RUN_TEST(test_uses_rules);
    DTR_RUN_TEST(test_contrast);
    DTR_RUN_TEST(test_theme_files);
    DTR_RUN_TEST(test_cart_format);
    DTR_RUN_TEST(test_outline_text);
    DTR_RUN_TEST(test_goto_find);
    DTR_RUN_TEST(test_limit_rules);
    DTR_RUN_TEST(test_sprite_frames);
    DTR_RUN_TEST(test_uikit);

    DTR_TEST_END();
}
