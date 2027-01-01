/**
 * \file            fuzz_scene_json.c
 * \brief           Fuzz harness for the scene file loader, the light and the drawing
 *
 * A scene that loads is built and drawn from a few places: from outside, from inside, and from a
 * point that its first object gives. The screen is small to keep runs fast.
 */

#include "console_defs.h"
#include "graphics.h"
#include "runtime.h"
#include "scene.h"
#include "scene_json.h"

#include <stddef.h>
#include <stdint.h>

// A larger scene takes too long to light under the sanitizers
#define MAX_WORK 20000

static int32_t prv_work(const dtr_scene_t *scene)
{
    int64_t faces  = 0;
    int64_t lights = 1;

    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        const dtr_scene_part_t *part = &scene->parts[idx];
        int64_t                 own  = part->quad_count;

        own += (int64_t)part->size[0] * part->size[1] * part->size[2];
        faces += own * part->place_count;
    }
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        lights += scene->objects[idx].light > 0.0f;
    }
    return (faces * lights > MAX_WORK) ? MAX_WORK + 1 : (int32_t)(faces * lights);
}

static void prv_draw(const dtr_scene_t *scene)
{
    dtr_graphics_t   *gfx       = dtr_gfx_create(64, 48);
    dtr_scene_view_t *view      = NULL;
    double            pos[3][3] = {{2.0, 3.0, 12.0}, {1.5, 1.5, 1.5}, {0.0, 0.0, 0.0}};
    uint8_t           table[16 * CONSOLE_PALETTE_SIZE] = {0};

    if (gfx == NULL) {
        return;
    }
    if (scene->object_count > 0) {
        for (int32_t axis = 0; axis < 3; ++axis) {
            pos[2][axis] = (double)scene->objects[0].pos[axis];
        }
    }
    (void)dtr_gfx_shades(gfx, table, 16, 1, true);
    for (int32_t idx = 0; idx < 3; ++idx) {
        dtr_scene_spr_t spr = {0};

        view = dtr_scene_look(view, gfx, pos[idx], (double)idx, -0.3 * (double)idx, 1.0);
        if (view == NULL) {
            break;
        }
        dtr_scene_draw(scene, view, gfx);
        spr.wid    = 2;
        spr.hgt    = 2;
        spr.pos[1] = 1.0f;
        dtr_scene_light_at(scene, spr.pos, spr.lit);
        dtr_scene_spr(&spr, view, gfx);
    }
    dtr_scene_view_destroy(view);
    dtr_gfx_destroy(gfx);
}

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    dtr_runtime_t *runtime;
    dtr_scene_t   *scene;

    // Skip very large inputs to keep runs fast
    if (size > 65536) {
        return 0;
    }

    runtime = dtr_runtime_create(NULL, CONSOLE_JS_HEAP_MB, CONSOLE_JS_STACK_KB);
    if (runtime == NULL) {
        return 0;
    }

    scene = NULL;
    if (dtr_scene_json_parse(runtime->ctx, (const char *)data, size, &scene)) {
        if (prv_work(scene) <= MAX_WORK && dtr_scene_build(scene, 8, 8)) {
            prv_draw(scene);
        }
        dtr_scene_destroy(scene, runtime->ctx);
    }

    dtr_runtime_destroy(runtime);
    return 0;
}
