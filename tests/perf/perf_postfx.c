/**
 * \file            perf_postfx.c
 * \brief           Native post-processing throughput benchmark
 */

#include "perf_harness.h"
#include "postfx.h"

#include <string.h>

#define WIDTH  320
#define HEIGHT 180

int main(void)
{
    dtr_postfx_t *postfx = dtr_postfx_create(WIDTH, HEIGHT);
    uint32_t      pixels[WIDTH * HEIGHT];

    if (postfx == NULL) {
        return 1;
    }
    dtr_postfx_push(postfx, DTR_POSTFX_TINT, 0.5f);
    dtr_postfx_set_param(postfx, 0, 0, 255.0f);
    dtr_postfx_set_param(postfx, 0, 1, 64.0f);
    dtr_postfx_set_param(postfx, 0, 2, 32.0f);

    for (int32_t idx = 0; idx < WIDTH * HEIGHT; ++idx) {
        pixels[idx] = 0x102030FFu;
    }

    DTR_PERF_BEGIN("postfx");
    const uint64_t start = dtr_perf_ns_();
    dtr_postfx_apply(postfx, pixels, WIDTH, HEIGHT);
    const uint64_t elapsed = dtr_perf_ns_() - start;
    if (elapsed > 25000000ULL) {
        fprintf(stderr, "native postfx frame exceeded 25ms: %.2fms\n", (double)elapsed / 1e6);
        dtr_postfx_destroy(postfx);
        return 1;
    }
    DTR_BENCH("native tint 320x180", 20, 2, { dtr_postfx_apply(postfx, pixels, WIDTH, HEIGHT); });
    dtr_postfx_destroy(postfx);
    DTR_PERF_END();
}
