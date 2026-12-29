/**
 * \file            test_web_stack.c
 * \brief           The stack limits of the web player: built for Emscripten only, and run in Node,
 *                  whose own stack is as large as Chromium's
 */

#include "cart.h"
#include "json_read.h"
#include "runtime.h"
#include "test_harness.h"

#include <string.h>

/** Data nested so deep that it would end the browser's own stack is an error instead */
static void test_deep_data(void)
{
    static const char *const CODE =
        "function thrown(f) { try { f(); return ''; } catch (e) { return e.name; } }\n"
        "function text(n) { return '['.repeat(n) + ']'.repeat(n); }\n"
        "function list(n) { let l = null; while (n--) l = { next: l }; return l; }\n"
        "function check(ok, what) { if (!ok) throw new Error(what); }\n"
        "function under(n, f) { return n ? under(n - 1, f) : f(); }\n"
        "function tree(n) {\n"
        "    const kids = n ? [tree(n - 1)] : [];\n"
        "    return { toJSON: () => ({ kids: kids.map((kid) => kid.toJSON()) }) };\n"
        "}\n"
        "for (let i = 0; i < 3; i++) {\n"
        "    check(thrown(() => JSON.parse(text(1500))) === '', 'parse 1500');\n"
        "    check(thrown(() => JSON.stringify(list(1500))) === '', 'stringify 1500');\n"
        "    check(thrown(() => JSON.parse(text(100000))) === 'RangeError', 'parse');\n"
        "    check(thrown(() => JSON.stringify(list(100000))) === 'RangeError', 'stringify');\n"
        "}\n"
        // What is in use already is not taken from it, and the script has its own limit back after
        "check(under(300, () => JSON.parse(text(1000))).length === 1, 'parse under calls');\n"
        "check(under(500, () => 7) === 7, 'calls after');\n"
        // The cart's own functions have room to go deep in it
        "check(JSON.parse('[1]', (k, v) => under(150, () => v))[0] === 1, 'under a reviver');\n"
        "check(JSON.stringify(tree(45)).length > 45, 'a tree of toJSON');\n"
        // One inside another gets no more than the outer one
        "const inner = { toJSON: () => JSON.parse(text(100000)) };\n"
        "check(thrown(() => JSON.stringify(inner)) === 'RangeError', 'inner');\n"
        // They are otherwise as they were
        "check(JSON.stringify({ a: [1, 'b'] }, null, 1) === '{\\n \"a\": [\\n  1,\\n  \"b\"\\n "
        "]\\n}', "
        "'indent');\n"
        "check(JSON.parse('[1,2]', (k, v) => (k === '0' ? 5 : v))[0] === 5, 'reviver');\n"
        "check(JSON.stringify(undefined) === undefined, 'undefined');\n"
        "check(thrown(() => JSON.parse('{')) === 'SyntaxError', 'syntax');\n"
        "check(JSON.parse.name === 'parse' && JSON.parse.length === 2, 'parse.name');\n"
        "check(JSON.stringify.name === 'stringify' && JSON.stringify.length === 3, 'name');\n"
        "check(Object.keys(JSON).length === 0, 'keys');\n"
        // Array.prototype.flat too
        "const self = []; self.push(self);\n"
        "check(thrown(() => self.flat(Infinity)) === 'RangeError', 'flat itself');\n"
        "check([1, [2, [3]]].flat().length === 3 && [1, [2, [3]]].flat(2)[2] === 3, 'flat');\n"
        "let nested = [7]; for (let i = 0; i < 60; i++) nested = [nested];\n"
        "check(nested.flat(Infinity)[0] === 7, 'flat 60');\n"
        "check(Object.keys([].flat).length === 0 && [].flat.name === 'flat', 'flat name');\n";
    dtr_runtime_t *rt;

    rt = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    DTR_ASSERT_NOT_NULL(rt);
    if (!dtr_runtime_eval(rt, CODE, strlen(CODE), "<test>")) {
        printf("%s\n", rt->error_msg);
    }
    DTR_ASSERT(!rt->error_active);

    dtr_runtime_destroy(rt);
    DTR_PASS();
}

/** So is a file of the cart that is nested so deep, and a save */
static void test_deep_files(void)
{
    enum { DEEP = 100000 };
    dtr_runtime_t *rt;
    dtr_cart_t    *cart;
    char          *text;
    JSValue        root;

    rt   = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    cart = dtr_cart_create();
    text = DTR_MALLOC(DEEP + 1);
    DTR_ASSERT_NOT_NULL(rt);
    DTR_ASSERT_NOT_NULL(cart);
    DTR_ASSERT_NOT_NULL(text);
    SDL_memset(text, '[', DEEP);
    text[DEEP] = '\0';

    DTR_ASSERT(!dtr_json_parse(rt->ctx, text, DEEP, "map.json", &root));
    DTR_ASSERT(!dtr_cart_parse(cart, rt->ctx, text, DEEP));
    DTR_ASSERT(!dtr_cart_persist_parse(cart, text, DEEP));
    // The runtime is fine after it
    DTR_ASSERT(dtr_json_parse(rt->ctx, "[[1]]", 5, "map.json", &root));
    JS_FreeValue(rt->ctx, root);
    DTR_ASSERT(dtr_cart_persist_parse(cart, "{\"kv\":{\"a\":\"b\"}}", 16));

    DTR_FREE(text);
    dtr_cart_destroy(cart);
    dtr_runtime_destroy(rt);
    DTR_PASS();
}

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_web_stack");
    DTR_RUN_TEST(test_deep_data);
    DTR_RUN_TEST(test_deep_files);
    DTR_TEST_END();
}
