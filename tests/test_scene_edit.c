/**
 * \file            test_scene_edit.c
 * \brief           Unit tests for what the editor does to 3D scenes: cells, sizes, files and lines
 */

#include "graphics.h"
#include "scene.h"
#include "scene_json.h"
#include "test_harness.h"

#include <SDL3/SDL.h>
#include <string.h>

static JSRuntime *s_rt;
static JSContext *s_ctx;

/** A yard with a block, a slope, half-size cubes, a loose face, and a part that stands twice */
static const char *const YARD =
    "{\"name\":\"y\\\"ard\",\"light\":{\"sky\":10,\"skyTint\":20,\"sun\":30.5,\"sunTint\":40,"
    "\"sunYaw\":-1.1,\"sunPitch\":0.1},"
    "\"blocks\":[[0,1,2,3,4,5,6],[1,7,7,7,7,7,7],[0,8,8,8,8,8,8]],"
    "\"parts\":[{\"name\":\"ground\",\"size\":[3,2,2],\"cells\":[1,1,0,1,2,0,0,0,0,0,0,0],"
    "\"halves\":[[0,1,0,1,0,3,0,0,0,0,1]],"
    "\"faces\":[[9,2, 0,16,0,0,0, 16,16,-8,8,0, 16,0,0,8,8, 0,0,0,0,8]]},"
    "{\"size\":[1,1,2],\"at\":[[1,1,1],[5,0,0,3]],\"pivotX\":0,\"cells\":[1,0]}],"
    "\"objects\":[{\"name\":\"lamp\",\"type\":\"light\",\"x\":1.5,\"y\":2,\"z\":-3.3,"
    "\"tile\":5,\"h\":2,\"light\":300,\"tint\":255,\"reach\":4,\"props\":{\"on\":[true,\"a\"]}},"
    "{\"lightY\":1,\"light\":5},{}]}";

static dtr_scene_t *prv_parse(const char *json)
{
    dtr_scene_t *scene = NULL;

    DTR_ASSERT(dtr_scene_json_parse(s_ctx, json, strlen(json), &scene));
    DTR_ASSERT_NOT_NULL(scene);
    return scene;
}

/** Write a scene and read it again */
static dtr_scene_t *prv_again(const dtr_scene_t *scene)
{
    size_t       len  = 0;
    char        *text = dtr_scene_json_write(s_ctx, scene, &len);
    dtr_scene_t *back;

    DTR_ASSERT_NOT_NULL(text);
    DTR_ASSERT_EQ_INT((int)len, (int)strlen(text));
    back = prv_parse(text);
    DTR_FREE(text);
    return back;
}

static void test_write(void)
{
    dtr_scene_t *scene = prv_parse(YARD);
    dtr_scene_t *back  = prv_again(scene);
    size_t       len   = 0;
    size_t       more  = 0;
    char        *text  = dtr_scene_json_write(s_ctx, scene, &len);
    char        *same  = dtr_scene_json_write(s_ctx, back, &more);

    DTR_ASSERT_NOT_NULL(text);
    DTR_ASSERT_NOT_NULL(same);
    DTR_ASSERT_EQ_STR(text, same);
    DTR_ASSERT_EQ_STR(back->name, "y\"ard");
    DTR_ASSERT(SDL_memcmp(&back->sky, &scene->sky, sizeof(back->sky)) == 0);
    DTR_ASSERT_EQ_INT(back->block_count, 4);
    DTR_ASSERT_EQ_INT(back->part_count, 2);
    DTR_ASSERT_EQ_INT(back->parts[0].half_count, 1);
    DTR_ASSERT_EQ_INT(back->parts[0].halves[0][1], 0);
    DTR_ASSERT_EQ_INT(back->parts[0].halves[0][2], 3);
    DTR_ASSERT_EQ_INT(back->parts[0].quad_count, 1);
    DTR_ASSERT_EQ_INT(back->parts[1].place_count, 2);
    DTR_ASSERT_EQ_INT(back->parts[1].places[1].turn, 3);
    DTR_ASSERT(back->parts[1].pivot[0] == 0.0f && back->parts[1].pivot[1] == 1.0f);
    DTR_ASSERT(back->objects[0].pos[2] == -3.3f);
    DTR_ASSERT(back->objects[0].light_y == 1.5f);
    DTR_ASSERT(back->objects[1].light_y == 1.0f);
    // To be read: short numbers, a line for each row of cells, and no more than is needed
    DTR_ASSERT_NOT_NULL(strstr(text, "{ \"sky\": 10, \"skyTint\": 20, \"sun\": 30.5, "));
    DTR_ASSERT_NOT_NULL(strstr(text, "\"sunYaw\": -1.1,"));
    DTR_ASSERT_NOT_NULL(strstr(text, "\"light\": 300, "));
    DTR_ASSERT_NOT_NULL(strstr(text, "\n                1, 1, 0,\n                1, 2, 0,\n"));
    DTR_ASSERT_NOT_NULL(strstr(text, "{ \"x\": 0, \"y\": 0, \"z\": 0 }\n    ]\n}\n"));
    DTR_ASSERT_NOT_NULL(strstr(text, "\"props\": {\"on\":[true,\"a\"]} }"));
    DTR_ASSERT_NULL(strstr(text, "\"name\": \"\""));
    DTR_FREE(text);
    DTR_FREE(same);
    dtr_scene_destroy(scene, s_ctx);
    dtr_scene_destroy(back, s_ctx);

    // An empty one is a file too
    scene = prv_parse("{}");
    back  = prv_again(scene);
    DTR_ASSERT_EQ_INT(back->part_count, 0);
    dtr_scene_destroy(scene, s_ctx);
    dtr_scene_destroy(back, s_ctx);
    DTR_PASS();
}

static void test_write_blocks(void)
{
    dtr_scene_t      *scene   = prv_parse(YARD);
    dtr_scene_block_t block   = {0, {9, 9, 9, 9, 9, 9}};
    const int32_t     cell[3] = {2, 0, 0};
    uint16_t          num[1];
    dtr_scene_t      *back;

    // Of blocks added since, what is used is written. Those of the file keep their numbers
    DTR_ASSERT_EQ_INT(dtr_scene_block_like(scene, &block), 4);
    block.tiles[0] = 10;
    num[0]         = dtr_scene_block_like(scene, &block);
    DTR_ASSERT_EQ_INT(num[0], 5);
    DTR_ASSERT_EQ_INT(dtr_scene_block_like(scene, &block), 5);
    DTR_ASSERT(dtr_scene_write_cell(scene, 0, cell, num, 1));
    num[0] = 0;
    DTR_ASSERT(dtr_scene_write_cell(scene, 0, (const int32_t[3]){1, 0, 1}, num, 1));
    back = prv_again(scene);
    DTR_ASSERT_EQ_INT(back->block_count, 5);
    DTR_ASSERT_EQ_INT(back->blocks[2].shape, 1);
    DTR_ASSERT_EQ_INT(back->blocks[4].tiles[0], 10);
    DTR_ASSERT_EQ_INT(dtr_scene_part_cell(&back->parts[0], 2, 0, 0), 4);
    dtr_scene_destroy(back, s_ctx);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_cells(void)
{
    dtr_scene_t   *scene    = prv_parse(YARD);
    const int32_t  half[3]  = {0, 1, 0};
    const int32_t  other[3] = {2, 1, 1};
    uint16_t       blocks[DTR_SCENE_CELL_BLOCKS];
    const uint16_t none[DTR_SCENE_CELL_BLOCKS]  = {0};
    const uint16_t slope[DTR_SCENE_CELL_BLOCKS] = {2};
    const uint16_t gone[1]                      = {0};
    const uint16_t past[1]                      = {4};
    int32_t        faces;

    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    faces = scene->face_count;
    DTR_ASSERT_EQ_INT(dtr_scene_read_cell(scene, 0, (const int32_t[3]){1, 0, 1}, blocks), 1);
    DTR_ASSERT_EQ_INT(blocks[0], 2);
    DTR_ASSERT_EQ_INT(dtr_scene_read_cell(scene, 0, half, blocks), 8);
    DTR_ASSERT_EQ_INT(blocks[2], 3);
    DTR_ASSERT_EQ_INT(dtr_scene_read_cell(scene, 2, half, blocks), 0);
    DTR_ASSERT_EQ_INT(dtr_scene_read_cell(scene, 0, (const int32_t[3]){3, 0, 0}, blocks), 0);

    // Taken away and put back, in the room that it had
    DTR_ASSERT(dtr_scene_write_cell(scene, 0, half, gone, 1));
    DTR_ASSERT(scene->face_count < faces);
    DTR_ASSERT(dtr_scene_write_cell(scene, 0, half, blocks, 8));
    DTR_ASSERT_EQ_INT(scene->face_count, faces);
    DTR_ASSERT_EQ_INT(scene->parts[0].half_count, 1);
    // One more needs more, and one of nothing is an empty cell
    DTR_ASSERT(dtr_scene_write_cell(scene, 0, other, blocks, 8));
    DTR_ASSERT_EQ_INT(scene->parts[0].half_count, 2);
    DTR_ASSERT(dtr_scene_write_cell(scene, 0, other, none, 8));
    DTR_ASSERT_EQ_INT(dtr_scene_part_cell(&scene->parts[0], 2, 1, 1), 0);
    DTR_ASSERT_EQ_INT(scene->face_count, faces);

    DTR_ASSERT(!dtr_scene_write_cell(scene, 0, other, slope, 8));
    DTR_ASSERT(!dtr_scene_write_cell(scene, 0, other, past, 1));
    DTR_ASSERT(!dtr_scene_write_cell(scene, 0, other, none, 2));
    DTR_ASSERT(!dtr_scene_write_cell(scene, -1, other, none, 1));
    DTR_ASSERT(!dtr_scene_write_cell(scene, 0, (const int32_t[3]){0, 2, 0}, none, 1));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_resize(void)
{
    dtr_scene_t  *scene   = prv_parse(YARD);
    const int32_t more[3] = {5, 3, 4};
    const int32_t less[3] = {2, 1, 2};
    const int32_t high[3] = {1, 33, 1};
    const int32_t wide[3] = {1, 1, 60};

    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    DTR_ASSERT_EQ_INT(dtr_scene_cells_beyond(scene, 0, more), 0);
    DTR_ASSERT(dtr_scene_resize_part(scene, 0, more));
    DTR_ASSERT(!scene->built);
    DTR_ASSERT_EQ_INT(dtr_scene_part_cell(&scene->parts[0], 1, 0, 1), 2);
    DTR_ASSERT((dtr_scene_part_cell(&scene->parts[0], 0, 1, 0) & DTR_SCENE_HALVES) != 0);
    DTR_ASSERT(scene->parts[0].pivot[0] == 2.5f && scene->parts[0].pivot[1] == 2.0f);
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));

    DTR_ASSERT_EQ_INT(dtr_scene_cells_beyond(scene, 0, less), 1);
    DTR_ASSERT(dtr_scene_resize_part(scene, 0, less));
    DTR_ASSERT_EQ_INT(dtr_scene_part_cell(&scene->parts[0], 1, 0, 1), 2);
    dtr_scene_destroy(prv_again(scene), s_ctx);

    DTR_ASSERT(!dtr_scene_resize_part(scene, 0, high));
    DTR_ASSERT_EQ_INT(dtr_scene_cells_beyond(scene, 0, high), -1);
    DTR_ASSERT(!dtr_scene_resize_part(scene, 2, less));
    // The second stands turned at 5, 0, 0, so that its depth goes to the right
    DTR_ASSERT(!dtr_scene_resize_part(scene, 1, wide));
    DTR_ASSERT(dtr_scene_resize_part(scene, 1, (const int32_t[3]){1, 1, 59}));
    DTR_ASSERT(scene->parts[1].pivot[0] == 0.0f && scene->parts[1].pivot[1] == 29.5f);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

// What a part turns about stays where the file puts it, also where that is the middle for a while
static void test_resize_pivot(void)
{
    dtr_scene_t *scene = prv_parse("{\"parts\":[{\"size\":[3,1,1],\"pivotX\":0.5}]}");
    dtr_scene_t *back;

    DTR_ASSERT(dtr_scene_resize_part(scene, 0, (const int32_t[3]){1, 1, 3}));
    back = prv_again(scene);
    DTR_ASSERT(dtr_scene_resize_part(back, 0, (const int32_t[3]){3, 1, 1}));
    DTR_ASSERT(back->parts[0].pivot[0] == 0.5f && back->parts[0].pivot[1] == 0.5f);
    dtr_scene_destroy(back, s_ctx);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Pixels of a colour in the box from x0, y0 to just before x1, y1 */
static int32_t
prv_count(const dtr_graphics_t *gfx, int32_t x0, int32_t y0, int32_t x1, int32_t y1, uint8_t col)
{
    int32_t count = 0;

    for (int32_t y = y0; y < y1; ++y) {
        for (int32_t x = x0; x < x1; ++x) {
            count += gfx->framebuffer[(y * gfx->width) + x] == col;
        }
    }
    return count;
}

static void test_view_and_lines(void)
{
    dtr_graphics_t *gfx = dtr_gfx_create(64, 48);
    dtr_scene_t    *scene =
        prv_parse("{\"blocks\":[[0,1,1,1,1,1,1]],\"parts\":[{\"size\":[1,1,1],\"cells\":[1]}]}");
    const double      pos[3]     = {0.5, 0.5, 5.0};
    const float       left[3]    = {-50.0f, 0.5f, 1.0f};
    const float       right[3]   = {50.0f, 0.5f, 1.0f};
    const float       behind[3]  = {-50.0f, 0.5f, -1.0f};
    const float       beyond[3]  = {50.0f, 0.5f, -1.0f};
    const float       ahead[3]   = {0.5f, 0.0f, -50.0f};
    const float       back[3]    = {0.5f, 0.0f, 50.0f};
    const float       nowhere[3] = {0.5f, 0.0f, 90.0f};
    const float       mid[3]     = {0.5f, 0.5f, 1.0f};
    float             out[3];
    float             way[3];
    dtr_scene_hit_t   hit;
    dtr_scene_view_t *view;

    DTR_ASSERT_NOT_NULL(gfx);
    DTR_ASSERT(dtr_gfx_create_sheet(gfx, 8, 8, 8, 8));
    SDL_memset(gfx->sheet.pixels, 2, 64);
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    view = dtr_scene_look(NULL, gfx, pos, 0.0, 0.0, 1.0);
    DTR_ASSERT_NOT_NULL(view);

    // In the right half, as large as if the screen were 24 high
    dtr_scene_view_within(view, 32, 12, 32, 24);
    DTR_ASSERT(dtr_scene_project(view, mid, out));
    DTR_ASSERT(out[0] == 48.0f && out[1] == 24.0f && out[2] == 6.0f);
    DTR_ASSERT(dtr_scene_pick(scene, view, gfx, 48, 24, &hit));
    DTR_ASSERT(!dtr_scene_pick(scene, view, gfx, 32, 24, &hit));
    dtr_scene_way(view, 48, 23, way);
    DTR_ASSERT(way[2] == -1.0f && way[0] > 0.0f && way[0] < 0.05f && way[1] > 0.0f);
    dtr_scene_draw(scene, view, gfx);
    DTR_ASSERT_EQ_INT(prv_count(gfx, 0, 0, 64, 48, 2), 36);
    DTR_ASSERT_EQ_INT(prv_count(gfx, 45, 21, 51, 27, 2), 36);

    // On the front of the block a line shows, and behind it not
    dtr_scene_line(view, gfx, left, right, 7);
    DTR_ASSERT_EQ_INT(prv_count(gfx, 0, 24, 64, 25, 7), 64);
    DTR_ASSERT_EQ_INT(prv_count(gfx, 0, 0, 64, 48, 7), 64);
    dtr_scene_line(view, gfx, beyond, behind, 8);
    DTR_ASSERT_EQ_INT(prv_count(gfx, 0, 24, 64, 25, 8), 64 - 6);
    DTR_ASSERT_EQ_INT(prv_count(gfx, 45, 24, 51, 25, 7), 6);
    // The clip holds, and what is behind the camera is cut off
    gfx->clip_x = 48;
    gfx->clip_y = 26;
    gfx->clip_w = 8;
    gfx->clip_h = 12;
    dtr_scene_line(view, gfx, ahead, back, 9);
    DTR_ASSERT_EQ_INT(prv_count(gfx, 0, 0, 64, 48, 9), prv_count(gfx, 48, 26, 56, 38, 9));
    DTR_ASSERT(prv_count(gfx, 48, 27, 49, 38, 9) >= 10);
    dtr_scene_line(view, gfx, back, nowhere, 10);
    dtr_scene_line(view, gfx, behind, beyond, 10);
    dtr_scene_line(NULL, gfx, left, right, 10);
    DTR_ASSERT_EQ_INT(prv_count(gfx, 0, 0, 64, 48, 10), 0);

    dtr_scene_view_destroy(view);
    dtr_scene_destroy(scene, s_ctx);
    dtr_gfx_destroy(gfx);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("scene edit");
    s_rt = JS_NewRuntime();
    // The sanitizers make the frames of the parser larger
    JS_SetMaxStackSize(s_rt, 0);
    s_ctx = JS_NewContext(s_rt);
    DTR_RUN_TEST(test_write);
    DTR_RUN_TEST(test_write_blocks);
    DTR_RUN_TEST(test_cells);
    DTR_RUN_TEST(test_resize);
    DTR_RUN_TEST(test_resize_pivot);
    DTR_RUN_TEST(test_view_and_lines);
    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    DTR_TEST_END();
}
