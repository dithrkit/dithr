/**
 * \file            test_scene_json.c
 * \brief           Unit tests for the scene file loader
 */

#include "scene_json.h"
#include "test_harness.h"

#include <SDL3/SDL.h>
#include <stdio.h>
#include <string.h>

static JSRuntime *s_rt;
static JSContext *s_ctx;

static dtr_scene_t *prv_parse(const char *json)
{
    dtr_scene_t *scene = NULL;

    DTR_ASSERT(dtr_scene_json_parse(s_ctx, json, strlen(json), &scene));
    DTR_ASSERT_NOT_NULL(scene);
    return scene;
}

/** Assert that \p json is rejected and nothing is returned */
static void prv_refused(const char *json)
{
    dtr_scene_t  other;
    dtr_scene_t *scene = &other; // must be overwritten with NULL

    if (dtr_scene_json_parse(s_ctx, json, strlen(json), &scene)) {
        fprintf(stderr, "  not refused: %s\n", json);
    }
    DTR_ASSERT_NULL(scene);
}

/** The same for a scene with one block, and a part with this in it after its size of 2, 1, 1 */
static void prv_part_refused(const char *more)
{
    char json[1024];

    (void)SDL_snprintf(json,
                       sizeof(json),
                       "{\"blocks\":[[0,1,1,1,1,1,1],[1,1,1,1,1,1,1]],"
                       "\"parts\":[{\"name\":\"a\",\"size\":[2,1,1]%s}]}",
                       more);
    prv_refused(json);
}

static void test_empty(void)
{
    dtr_scene_t *scene = prv_parse("{}");

    DTR_ASSERT_EQ_STR(scene->name, "");
    DTR_ASSERT_EQ_INT(scene->part_count, 0);
    DTR_ASSERT_EQ_INT(scene->object_count, 0);
    // By day
    DTR_ASSERT(scene->sky.light > 0.0f && scene->sky.sun > 0.0f);
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    DTR_ASSERT_EQ_INT(scene->face_count, 0);
    dtr_scene_destroy(scene, s_ctx);
    dtr_scene_destroy(NULL, s_ctx);
    dtr_scene_unbuild(NULL);
    DTR_PASS();
}

static void test_all_of_it(void)
{
    dtr_scene_t *scene = prv_parse(
        "{\"name\":\"yard\",\"light\":{\"sky\":10,\"skyTint\":20,\"sun\":30,\"sunTint\":40,"
        "\"sunYaw\":-1.5,\"sunPitch\":0.5},"
        "\"blocks\":[[0,1,2,3,4,5,6],[8,0,0,7,0,0,0]],"
        "\"parts\":[{\"name\":\"wall\",\"size\":[2,1,2],\"at\":[[1,2,3],[5,6,7,3]],"
        "\"pivotX\":0,\"cells\":[1,0,0,2],\"halves\":[[1,0,0,1,0,1,0,0,1,0,1]],"
        "\"faces\":[[9,2, 0,16,0,0,0, 16,16,-8,8,0, 16,0,0,8,8, 0,0,0,0,8]]},"
        "{\"size\":[1,1,1]}],"
        "\"objects\":[{\"name\":\"lamp\",\"type\":\"light\",\"x\":1.5,\"y\":2,\"z\":-3.5,"
        "\"tile\":5,\"w\":1,\"h\":2,\"light\":300,\"tint\":255,\"reach\":4,"
        "\"props\":{\"on\":true}},{\"lightY\":1,\"light\":5},{}]}");
    const dtr_scene_part_t   *part = &scene->parts[0];
    const dtr_scene_object_t *obj  = &scene->objects[0];
    JSValue                   val;

    DTR_ASSERT_EQ_STR(scene->name, "yard");
    DTR_ASSERT(scene->sky.light == 10.0f && scene->sky.tint == 20.0f);
    DTR_ASSERT(scene->sky.sun == 30.0f && scene->sky.sun_tint == 40.0f);
    DTR_ASSERT(scene->sky.yaw == -1.5f && scene->sky.pitch == 0.5f);
    DTR_ASSERT_EQ_INT(scene->block_count, 3);
    DTR_ASSERT_EQ_INT(scene->blocks[1].tiles[DTR_SIDE_BACK], 6);
    DTR_ASSERT_EQ_INT(scene->blocks[2].shape, DTR_SHAPE_CUT_LEFT_BACK);

    DTR_ASSERT_EQ_INT(scene->part_count, 2);
    DTR_ASSERT_EQ_STR(part->name, "wall");
    DTR_ASSERT_EQ_STR(scene->parts[1].name, "part_1");
    DTR_ASSERT_EQ_INT(part->place_count, 2);
    DTR_ASSERT_EQ_INT(part->places[0].turn, 0);
    // The one it has not is in the middle
    DTR_ASSERT(part->pivot[0] == 0.0f && part->pivot[1] == 1.0f);
    DTR_ASSERT_EQ_INT(part->places[1].pos[2], 7);
    DTR_ASSERT_EQ_INT(part->places[1].turn, 3);
    DTR_ASSERT_EQ_INT(part->cells[0], 1);
    DTR_ASSERT_EQ_INT(part->cells[1], DTR_SCENE_HALVES);
    DTR_ASSERT_EQ_INT(part->cells[3], 2);
    DTR_ASSERT_EQ_INT(part->halves[0][2], 1);
    DTR_ASSERT_EQ_INT(part->quad_count, 1);
    DTR_ASSERT(part->quads[0].both);
    DTR_ASSERT_EQ_INT(part->quads[0].tile, 9);
    DTR_ASSERT_EQ_INT(part->quads[0].pos[1][2], -8);
    DTR_ASSERT_EQ_INT(part->quads[0].tex[2][1], 8);
    // A part that doesn't say where stands once, and has no cells
    DTR_ASSERT_EQ_INT(scene->parts[1].place_count, 1);
    DTR_ASSERT_EQ_INT(scene->parts[1].cells[0], 0);

    DTR_ASSERT_EQ_INT(scene->object_count, 3);
    DTR_ASSERT_EQ_STR(obj->type, "light");
    DTR_ASSERT(obj->pos[2] == -3.5f && obj->reach == 4.0f && obj->light == 300.0f);
    DTR_ASSERT(obj->light_y == 1.5f); // By the height of its picture
    val = JS_GetPropertyStr(s_ctx, obj->props, "on");
    DTR_ASSERT(JS_ToBool(s_ctx, val) == 1);
    JS_FreeValue(s_ctx, val);
    DTR_ASSERT(scene->objects[1].light_y == 1.0f);
    DTR_ASSERT(JS_IsUndefined(scene->objects[2].props));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_no_places(void)
{
    // A part can be there and stand nowhere
    dtr_scene_t *scene = prv_parse("{\"parts\":[{\"size\":[1,1,1],\"at\":[]}]}");

    DTR_ASSERT_EQ_INT(scene->parts[0].place_count, 0);
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_refused(void)
{
    prv_refused("");
    prv_refused("{");
    prv_refused("[]");
    prv_refused("7");
    prv_refused("{\"name\":7}");
    prv_refused("{\"light\":[]}");
    prv_refused("{\"light\":{\"sky\":-1}}");
    prv_refused("{\"light\":{\"sun\":\"much\"}}");
    prv_refused("{\"light\":{\"sunYaw\":1e30}}");
    prv_refused("{\"blocks\":{}}");
    prv_refused("{\"blocks\":[7]}");
    prv_refused("{\"blocks\":[[0,1,1,1,1,1]]}");
    prv_refused("{\"blocks\":[[0,1,1,1,1,1,1,1]]}");
    prv_refused("{\"blocks\":[[9,1,1,1,1,1,1]]}");
    prv_refused("{\"blocks\":[[0,1,1,1,1,1,-1]]}");
    prv_refused("{\"blocks\":[[0,1,1,1,1,1,70000]]}");
    prv_refused("{\"blocks\":[[0,1,1,1,1,1,1.5]]}");
    prv_refused("{\"parts\":7}");
    prv_refused("{\"parts\":[7]}");
    prv_refused("{\"parts\":[{\"name\":7,\"size\":[1,1,1]}]}");
    prv_refused("{\"parts\":[{}]}");
    prv_refused("{\"parts\":[{\"size\":[1,1]}]}");
    prv_refused("{\"parts\":[{\"size\":[0,1,1]}]}");
    prv_refused("{\"parts\":[{\"size\":[65,1,1]}]}");
    prv_refused("{\"parts\":[{\"size\":[1,33,1]}]}");
    prv_refused("{\"objects\":7}");
    prv_refused("{\"objects\":[7]}");
    prv_refused("{\"objects\":[{\"x\":\"a\"}]}");
    prv_refused("{\"objects\":[{\"tile\":-1}]}");
    prv_refused("{\"objects\":[{\"w\":0}]}");
    prv_refused("{\"objects\":[{\"light\":-5}]}");
    prv_refused("{\"objects\":[{\"lightY\":1e9}]}");
    prv_refused(
        "{\"parts\":[{\"name\":\"a\",\"size\":[1,1,1]},{\"name\":\"a\",\"size\":[1,1,1]}]}");
    prv_refused("{\"parts\":[{\"size\":[1,1,1],\"pivotZ\":\"middle\"}]}");
    prv_refused("{\"objects\":[{\"reach\":65}]}");
    prv_refused("{\"objects\":[{\"props\":7}]}");
    DTR_PASS();
}

static void test_parts_refused(void)
{
    prv_part_refused(",\"at\":7");
    prv_part_refused(",\"at\":[[0,0]]");
    prv_part_refused(",\"at\":[[63,0,0]]");   // Two cells wide
    prv_part_refused(",\"at\":[[0,0,63,1]]"); // ...and that deep once turned
    prv_part_refused(",\"at\":[[0,32,0]]");
    prv_part_refused(",\"at\":[[-1,0,0]]");
    prv_part_refused(",\"at\":[[0,0,0,4]]");
    prv_part_refused(",\"cells\":7");
    prv_part_refused(",\"cells\":[1]");
    prv_part_refused(",\"cells\":[1,3]");
    prv_part_refused(",\"cells\":[1,-1]");
    prv_part_refused(",\"cells\":[1,0.5]");
    prv_part_refused(",\"halves\":7");
    prv_part_refused(",\"halves\":[[0,0,0]]");
    prv_part_refused(",\"halves\":[[2,0,0,1,1,1,1,1,1,1,1]]");
    prv_part_refused(",\"halves\":[[0,0,0,1,1,1,1,1,1,1,9]]");
    prv_part_refused(",\"halves\":[[0,0,0,1,1,1,1,1,1,1,2]]"); // A slope
    prv_part_refused(",\"faces\":7");
    prv_part_refused(",\"faces\":[[1,1]]");
    prv_part_refused(",\"faces\":[[0,1, 0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0]]");
    prv_part_refused(",\"faces\":[[1,3, 0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0]]");
    prv_part_refused(",\"faces\":[[1,1, 0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0, 0,0,9999,0,0]]");
    prv_part_refused(",\"faces\":[[1,1, 0,0,0,0,-1, 0,0,0,0,0, 0,0,0,0,0, 0,0,0,0,0]]");
    DTR_PASS();
}

/** A scene of \p count times \p item in a list */
static char *prv_many(const char *before, const char *item, int32_t count, const char *after)
{
    size_t size = strlen(before) + ((strlen(item) + 1) * (size_t)count) + strlen(after) + 1;
    char  *json = SDL_malloc(size);
    char  *pos  = json;

    DTR_ASSERT_NOT_NULL(json);
    pos += SDL_strlcpy(pos, before, size);
    for (int32_t idx = 0; idx < count; ++idx) {
        pos += SDL_strlcpy(pos, item, size - (size_t)(pos - json));
        *pos = ',';
        ++pos;
    }
    --pos;
    (void)SDL_strlcpy(pos, after, size - (size_t)(pos - json));
    return json;
}

static void test_limits(void)
{
    char *json;

    json = prv_many("{\"objects\":[", "{}", CONSOLE_MAX_SCENE_OBJECTS, "]}");
    dtr_scene_destroy(prv_parse(json), s_ctx);
    SDL_free(json);
    json = prv_many("{\"objects\":[", "{}", CONSOLE_MAX_SCENE_OBJECTS + 1, "]}");
    prv_refused(json);
    SDL_free(json);
    json = prv_many("{\"objects\":[", "{\"light\":1}", CONSOLE_MAX_SCENE_LIGHTS, "]}");
    dtr_scene_destroy(prv_parse(json), s_ctx);
    SDL_free(json);
    json = prv_many("{\"objects\":[", "{\"light\":1}", CONSOLE_MAX_SCENE_LIGHTS + 1, "]}");
    prv_refused(json);
    SDL_free(json);
    json = prv_many("{\"parts\":[", "{\"size\":[1,1,1]}", DTR_SCENE_MAX_PARTS + 1, "]}");
    prv_refused(json);
    SDL_free(json);
    // Two parts as large as a scene, and no more
    json = prv_many("{\"parts\":[", "{\"size\":[64,32,64]}", 2, "]}");
    dtr_scene_destroy(prv_parse(json), s_ctx);
    SDL_free(json);
    json = prv_many("{\"parts\":[", "{\"size\":[64,32,64]}", 3, "]}");
    prv_refused(json);
    SDL_free(json);
    json = prv_many("{\"parts\":[{\"size\":[64,32,64],\"at\":[", "[0,0,0]", 9, "]}]}");
    prv_refused(json);
    SDL_free(json);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("scene json");
    s_rt = JS_NewRuntime();
    // The sanitizers make the frames of the parser larger
    JS_SetMaxStackSize(s_rt, 0);
    s_ctx = JS_NewContext(s_rt);

    DTR_RUN_TEST(test_empty);
    DTR_RUN_TEST(test_all_of_it);
    DTR_RUN_TEST(test_no_places);
    DTR_RUN_TEST(test_refused);
    DTR_RUN_TEST(test_parts_refused);
    DTR_RUN_TEST(test_limits);

    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    DTR_TEST_END();
}
