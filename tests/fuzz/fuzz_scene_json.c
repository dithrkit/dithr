/**
 * \file            fuzz_scene_json.c
 * \brief           Fuzz harness for the scene file loader, the light, the drawing, and changes
 *
 * A scene that loads is built and drawn from a few places: from outside, from inside, and from a
 * point that its first object gives. The screen is small to keep runs fast. Then the bytes of the
 * file choose cells to change and parts to move, and questions to ask, and it is drawn again.
 * What the editor writes of it then has to load.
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
        dtr_scene_shadow(view, gfx, spr.pos, 1.5f);
        dtr_scene_view_within(view, 8 * idx, 4, 40, 30);
        dtr_scene_draw(scene, view, gfx);
        dtr_scene_line(view, gfx, spr.pos, (const float[3]){(float)pos[2][0], 0.0f, 9.0f}, 3);
    }
    dtr_scene_view_destroy(view);
    dtr_gfx_destroy(gfx);
}

/** Bytes of the input, over and over */
typedef struct prv_bytes {
    const uint8_t *data;
    size_t         size;
    size_t         pos;
} prv_bytes_t;

static float prv_next(prv_bytes_t *bytes, float top)
{
    bytes->pos = (bytes->pos + 1) % bytes->size;
    return (float)bytes->data[bytes->pos] / 256.0f * top;
}

static void prv_play(dtr_scene_t *scene, const uint8_t *data, size_t size)
{
    static const uint16_t flags[CONSOLE_MAX_SPRITES] = {1, 0, 1, 2, 1};
    prv_bytes_t           bytes                      = {data, size, size / 2};

    for (int32_t idx = 0; idx < 24; ++idx) {
        const float            pos[3]  = {prv_next(&bytes, 20.0f) - 1.0f,
                                          prv_next(&bytes, 12.0f) - 1.0f,
                                          prv_next(&bytes, 20.0f) - 1.0f};
        const float            way[3]  = {prv_next(&bytes, 4.0f) - 2.0f,
                                          prv_next(&bytes, 4.0f) - 2.0f,
                                          prv_next(&bytes, 4.0f) - 2.0f};
        const int32_t          what    = (int32_t)prv_next(&bytes, 8.0f);
        const float            val     = prv_next(&bytes, 8.0f);
        const dtr_scene_cell_t cell    = dtr_scene_cell_at(scene, pos, -1);
        dtr_scene_through_t    through = {0};
        dtr_scene_hit_t        hit;

        if (what < 3) {
            (void)dtr_scene_set_cell(scene, &cell, (int32_t)val);
        } else if (what == 3) {
            (void)dtr_scene_set_cell_tile(scene, &cell, (uint8_t)val, (uint16_t)idx);
        } else if (what < 6 && scene->part_count > 0) {
            dtr_scene_move(
                scene, idx % scene->part_count, (what == 4) ? pos : way, (what == 4) ? val : 0.0f);
        } else if (what == 6 && scene->part_count > 0) {
            dtr_scene_show(scene, idx % scene->part_count, val < 5.0f);
        }
        (void)dtr_scene_hits(scene, pos, way, flags, 1);
        through.flags = (val < 4.0f) ? flags : NULL;
        through.mask  = 1;
        (void)dtr_scene_ray(scene, pos, way, 0.0f, 50.0f, &through, &hit);
        if (idx % 4 == 1) {
            const dtr_scene_step_t step = {{pos[0], pos[1], pos[2]},
                                           val * 0.2f,
                                           val * 0.3f,
                                           {way[0], way[1], way[2]},
                                           0.5f,
                                           flags,
                                           1};
            dtr_scene_stop_t       stop;

            dtr_scene_walk(scene, &step, &stop);
        }
        if (idx % 4 == 2 && scene->object_count > 0) {
            dtr_scene_object_t now = scene->objects[idx % scene->object_count];

            now.pos[0] += way[0];
            now.pos[2] += way[2];
            now.light = (val < 6.0f) ? now.light : 0.0f;
            (void)dtr_scene_set_object(scene, idx % scene->object_count, &now);
        }
        if (idx % 8 == 7) {
            dtr_scene_refresh(scene);
        }
    }
}

/** Change it as the editor does, and write its file, which has to be one that loads */
static void prv_edit(JSContext *ctx, dtr_scene_t *scene, const uint8_t *data, size_t size)
{
    prv_bytes_t  bytes = {data, size, size / 3};
    dtr_scene_t *back  = NULL;
    size_t       len   = 0;
    char        *text;

    for (int32_t idx = 0; idx < 8 && scene->part_count > 0; ++idx) {
        const int32_t part      = idx % scene->part_count;
        const int32_t cell[3]   = {(int32_t)prv_next(&bytes, 4.0f),
                                   (int32_t)prv_next(&bytes, 4.0f),
                                   (int32_t)prv_next(&bytes, 4.0f)};
        const int32_t to[3]     = {cell[1], cell[2], cell[0]};
        const int32_t sides[3]  = {cell[0] + 1, cell[1] + 1, cell[2] + 1};
        uint16_t      blocks[8] = {0};
        const int32_t count     = dtr_scene_read_cell(scene, part, cell, blocks);

        blocks[idx] = (uint16_t)prv_next(&bytes, 4.0f);
        (void)dtr_scene_write_cell(scene, part, to, blocks, count);
        if (idx == 6) {
            (void)dtr_scene_cells_beyond(scene, part, sides);
            (void)dtr_scene_resize_part(scene, part, sides);
        }
    }
    if (scene->part_count > 1) {
        const int32_t           part  = (int32_t)prv_next(&bytes, 4.0f) % scene->part_count;
        const dtr_scene_place_t place = {{(int16_t)prv_next(&bytes, 64.0f), 0, 0}, 1};

        // Out, back where it was, and a copy
        text = dtr_scene_json_write_part(ctx, scene, part, &len);
        if (text == NULL || dtr_scene_json_add_part(ctx, scene, text, len, NULL)) {
            __builtin_trap();
        }
        dtr_scene_remove_part(scene, part);
        if (!dtr_scene_json_add_part(ctx, scene, text, len, NULL)) {
            __builtin_trap();
        }
        dtr_scene_order_part(scene, scene->part_count - 1, part);
        (void)dtr_scene_json_add_part(ctx, scene, text, len, "a copy");
        (void)dtr_scene_place_part(scene, part, &place, 1);
        DTR_FREE(text);
    }
    if (dtr_scene_add_object(scene, scene->object_count / 2) && scene->object_count > 1) {
        dtr_scene_remove_object(scene, ctx, 0);
    }
    text = dtr_scene_json_write(ctx, scene, &len);
    if (text == NULL || !dtr_scene_json_parse(ctx, text, len, &back)) {
        __builtin_trap();
    }
    dtr_scene_destroy(back, ctx);
    DTR_FREE(text);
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
            prv_play(scene, data, size);
            prv_draw(scene);
        }
        prv_edit(runtime->ctx, scene, data, size);
        dtr_scene_destroy(scene, runtime->ctx);
    }

    dtr_runtime_destroy(runtime);
    return 0;
}
