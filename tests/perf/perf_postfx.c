/**
 * \file            perf_postfx.c
 * \brief           Custom JavaScript post-processing throughput benchmark
 */

#include "api/api_common.h"
#include "cart.h"
#include "perf_harness.h"
#include "postfx.h"
#include "runtime.h"

#include <string.h>

#define WIDTH  320
#define HEIGHT 180

int main(void)
{
    const char   *source = "postfx.define('identity',(r,g,b,a)=>[r,g,b,a]);postfx.use('identity');";
    dtr_console_t con;
    dtr_runtime_t *runtime;
    uint32_t       pixels[WIDTH * HEIGHT];
    JSValue        global;
    JSValue        result;

    memset(&con, 0, sizeof(con));
    con.fb_width  = WIDTH;
    con.fb_height = HEIGHT;
    con.postfx    = dtr_postfx_create(WIDTH, HEIGHT);
    con.cart      = dtr_cart_create();
    runtime       = dtr_runtime_create(&con, 8, 256);
    if (con.postfx == NULL || con.cart == NULL || runtime == NULL) {
        return 1;
    }
    con.runtime = runtime;
    dtr_api_register_all(runtime);

    global = JS_GetGlobalObject(runtime->ctx);
    result = JS_Eval(runtime->ctx, source, strlen(source), "<perf-postfx>", JS_EVAL_TYPE_GLOBAL);
    if (JS_IsException(result)) {
        JS_FreeValue(runtime->ctx, global);
        return 1;
    }
    JS_FreeValue(runtime->ctx, result);
    JS_FreeValue(runtime->ctx, global);

    for (int32_t idx = 0; idx < WIDTH * HEIGHT; ++idx) {
        pixels[idx] = 0x102030FFu;
    }

    DTR_PERF_BEGIN("postfx");
    const uint64_t start = dtr_perf_ns_();
    dtr_postfx_apply(con.postfx, pixels, WIDTH, HEIGHT);
    const uint64_t elapsed = dtr_perf_ns_() - start;
    if (elapsed > 25000000ULL) {
        fprintf(stderr, "custom postfx frame exceeded 25ms: %.2fms\n", (double)elapsed / 1e6);
        dtr_runtime_destroy(runtime);
        dtr_postfx_destroy(con.postfx);
        dtr_cart_destroy(con.cart);
        return 1;
    }
    DTR_BENCH(
        "custom identity 320x180", 20, 2, { dtr_postfx_apply(con.postfx, pixels, WIDTH, HEIGHT); });
    dtr_runtime_destroy(runtime);
    dtr_postfx_destroy(con.postfx);
    dtr_cart_destroy(con.cart);
    DTR_PERF_END();
}
