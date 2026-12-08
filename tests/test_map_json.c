/**
 * \file            test_map_json.c
 * \brief           Unit tests for the map.json loader
 */

#include "map_json.h"
#include "quickjs_compat.h"
#include "test_harness.h"

#include <stdio.h>
#include <string.h>

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

static JSRuntime *s_rt;
static JSContext *s_ctx;

static void prv_setup(void)
{
    s_rt  = JS_NewRuntime();
    s_ctx = JS_NewContext(s_rt);
}

static void prv_teardown(void)
{
    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    s_ctx = NULL;
    s_rt  = NULL;
}

/** Parse \p json with an 8x8 default tile size. */
static bool prv_parse(const char *json, dtr_map_level_t **out_level)
{
    return dtr_map_json_parse(s_ctx, json, strlen(json), 8, 8, out_level);
}

/** Assert that \p json is rejected and nothing is returned. */
static void prv_expect_reject(const char *json)
{
    dtr_map_level_t *level;

    static dtr_map_level_t sentinel;

    level = &sentinel; // must be overwritten with NULL
    DTR_ASSERT(!prv_parse(json, &level));
    DTR_ASSERT_NULL(level);
}

// ------------------------------------------------------------------
// Tile layers
// ------------------------------------------------------------------

static void test_tile_layer(void)
{
    dtr_map_level_t *level;

    prv_setup();
    DTR_ASSERT(prv_parse("{\"name\":\"start\",\"width\":3,\"height\":2,\"tileW\":16,\"tileH\":12,"
                         "\"layers\":[{\"name\":\"Base\",\"type\":\"tilelayer\",\"width\":3,"
                         "\"height\":2,\"data\":[1,2,3,4,5,-1]}]}",
                         &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_STR(level->name, "start");
    DTR_ASSERT_EQ_INT(level->width, 3);
    DTR_ASSERT_EQ_INT(level->height, 2);
    DTR_ASSERT_EQ_INT(level->tile_w, 16);
    DTR_ASSERT_EQ_INT(level->tile_h, 12);
    DTR_ASSERT_EQ_INT(level->layer_count, 1);
    DTR_ASSERT_EQ_STR(level->layers[0].name, "Base");
    DTR_ASSERT(level->layers[0].is_tile_layer);
    DTR_ASSERT_EQ_INT(level->layers[0].width, 3);
    DTR_ASSERT_EQ_INT(level->layers[0].height, 2);
    DTR_ASSERT_EQ_INT(level->layers[0].tiles[0], 1);
    DTR_ASSERT_EQ_INT(level->layers[0].tiles[4], 5);
    DTR_ASSERT_EQ_INT(level->layers[0].tiles[5], -1);
    dtr_map_level_destroy(level, s_ctx);
    prv_teardown();
    DTR_PASS();
}

static void test_defaults(void)
{
    dtr_map_level_t *level;

    // No name, no tile size, and a tile layer that takes the map's size
    prv_setup();
    DTR_ASSERT(prv_parse("{\"width\":2,\"height\":1,"
                         "\"layers\":[{\"type\":\"tilelayer\",\"data\":[7,8]}]}",
                         &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_STR(level->name, "");
    DTR_ASSERT_EQ_INT(level->tile_w, 8);
    DTR_ASSERT_EQ_INT(level->tile_h, 8);
    DTR_ASSERT_EQ_INT(level->layers[0].width, 2);
    DTR_ASSERT_EQ_INT(level->layers[0].height, 1);
    DTR_ASSERT_EQ_INT(level->layers[0].tiles[1], 8);
    dtr_map_level_destroy(level, s_ctx);
    prv_teardown();
    DTR_PASS();
}

static void test_no_layers(void)
{
    dtr_map_level_t *level;

    prv_setup();
    DTR_ASSERT(prv_parse("{\"width\":4,\"height\":4,\"layers\":[]}", &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_INT(level->layer_count, 0);
    DTR_ASSERT_NULL(level->layers);
    dtr_map_level_destroy(level, s_ctx);
    prv_teardown();
    DTR_PASS();
}

// ------------------------------------------------------------------
// Object layers
// ------------------------------------------------------------------

static void test_object_layer(void)
{
    dtr_map_level_t  *level;
    dtr_map_object_t *obj;
    JSValue           val;
    int32_t           num;

    prv_setup();
    DTR_ASSERT(prv_parse("{\"width\":4,\"height\":4,\"layers\":["
                         "{\"name\":\"Base\",\"type\":\"tilelayer\",\"width\":4,\"height\":4,"
                         "\"data\":[0,0,0,0,0,0,0,0,0,0,0,0,0,0,0,0]},"
                         "{\"name\":\"Things\",\"type\":\"objectgroup\",\"objects\":["
                         "{\"name\":\"door\",\"type\":\"exit\",\"x\":8,\"y\":16.5,\"w\":8,"
                         "\"h\":4,\"gid\":3,\"props\":{\"to\":\"cave\",\"hp\":5}},"
                         "{\"name\":\"spawn\"}]}]}",
                         &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_INT(level->layer_count, 2);
    DTR_ASSERT(!level->layers[1].is_tile_layer);
    DTR_ASSERT_EQ_INT(level->layers[1].width, 4);
    DTR_ASSERT_EQ_INT(level->layers[1].object_count, 2);

    obj = &level->layers[1].objects[0];
    DTR_ASSERT_EQ_STR(obj->name, "door");
    DTR_ASSERT_EQ_STR(obj->type, "exit");
    DTR_ASSERT_NEAR(obj->x, 8.0f, 0.001f);
    DTR_ASSERT_NEAR(obj->y, 16.5f, 0.001f);
    DTR_ASSERT_NEAR(obj->w, 8.0f, 0.001f);
    DTR_ASSERT_NEAR(obj->h, 4.0f, 0.001f);
    DTR_ASSERT_EQ_INT(obj->gid, 3);
    DTR_ASSERT(JS_IsObject(obj->props));
    val = JS_GetPropertyStr(s_ctx, obj->props, "hp");
    DTR_ASSERT(JS_ToInt32(s_ctx, &num, val) == 0);
    DTR_ASSERT_EQ_INT(num, 5);
    JS_FreeValue(s_ctx, val);

    // An object without props keeps them undefined
    obj = &level->layers[1].objects[1];
    DTR_ASSERT_EQ_STR(obj->name, "spawn");
    DTR_ASSERT(JS_IsUndefined(obj->props));

    dtr_map_level_destroy(level, s_ctx);
    prv_teardown();
    DTR_PASS();
}

// ------------------------------------------------------------------
// Rejected files
// ------------------------------------------------------------------

static void test_reject_malformed(void)
{
    char json[2048];
    int  pos;

    prv_setup();

    // Not JSON, or not an object at the top
    prv_expect_reject("{ nope");
    prv_expect_reject("[1, 2, 3]");
    prv_expect_reject("null");

    // Map size missing, out of range or not a whole number
    prv_expect_reject("{\"height\":2,\"layers\":[]}");
    prv_expect_reject("{\"width\":0,\"height\":2,\"layers\":[]}");
    prv_expect_reject("{\"width\":4097,\"height\":2,\"layers\":[]}");
    prv_expect_reject("{\"width\":2.5,\"height\":2,\"layers\":[]}");
    prv_expect_reject("{\"width\":\"2\",\"height\":2,\"layers\":[]}");
    prv_expect_reject("{\"width\":2,\"height\":2,\"tileW\":0,\"layers\":[]}");

    // Layers missing or not an array
    prv_expect_reject("{\"width\":2,\"height\":2}");
    prv_expect_reject("{\"width\":2,\"height\":2,\"layers\":{}}");

    // Bad layers: unknown type, wrong tile count, non-integer tiles
    prv_expect_reject("{\"width\":1,\"height\":1,\"layers\":[{\"type\":\"image\"}]}");
    prv_expect_reject("{\"width\":1,\"height\":1,\"layers\":[7]}");
    prv_expect_reject(
        "{\"width\":2,\"height\":1,\"layers\":[{\"type\":\"tilelayer\",\"data\":[1]}]}");
    prv_expect_reject(
        "{\"width\":2,\"height\":1,\"layers\":[{\"type\":\"tilelayer\",\"data\":[1,2,3]}]}");
    prv_expect_reject(
        "{\"width\":2,\"height\":1,\"layers\":[{\"type\":\"tilelayer\",\"data\":[1,\"2\"]}]}");
    prv_expect_reject(
        "{\"width\":2,\"height\":1,\"layers\":[{\"type\":\"tilelayer\",\"data\":[1,0.5]}]}");
    prv_expect_reject("{\"width\":1,\"height\":1,\"layers\":[{\"type\":\"tilelayer\","
                      "\"width\":0,\"data\":[]}]}");

    // Bad objects; the earlier object's props must still be freed (leak check)
    prv_expect_reject("{\"width\":1,\"height\":1,\"layers\":[{\"type\":\"objectgroup\","
                      "\"objects\":{}}]}");
    prv_expect_reject("{\"width\":1,\"height\":1,\"layers\":[{\"type\":\"objectgroup\","
                      "\"objects\":[{\"props\":{\"a\":1}},{\"x\":\"left\"}]}]}");
    prv_expect_reject("{\"width\":1,\"height\":1,\"layers\":[{\"type\":\"objectgroup\","
                      "\"objects\":[{\"props\":[1,2]}]}]}");

    // One layer more than the engine allows
    pos = SDL_snprintf(json, sizeof(json), "{\"width\":1,\"height\":1,\"layers\":[");
    for (int32_t idx = 0; idx <= CONSOLE_MAX_MAP_LAYERS; ++idx) {
        pos += SDL_snprintf(json + pos,
                            sizeof(json) - (size_t)pos,
                            "%s{\"type\":\"objectgroup\"}",
                            idx > 0 ? "," : "");
    }
    SDL_snprintf(json + pos, sizeof(json) - (size_t)pos, "]}");
    prv_expect_reject(json);

    prv_teardown();
    DTR_PASS();
}

static void test_map_data_output(void)
{
    dtr_map_level_t *level;

    /*
     * map.data() leaves out data for a layer with no tiles, and
     * JSON.stringify writes NaN as null: both load
     */
    prv_setup();
    DTR_ASSERT(prv_parse("{\"width\":2,\"height\":2,\"tileW\":null,\"layers\":["
                         "{\"name\":\"empty\",\"type\":\"tilelayer\"},"
                         "{\"type\":\"objectgroup\",\"objects\":[{\"x\":null,\"y\":4}]}]}",
                         &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_INT(level->tile_w, 8);
    DTR_ASSERT_NOT_NULL(level->layers[0].tiles);
    DTR_ASSERT_EQ_INT(level->layers[0].tiles[3], 0);
    DTR_ASSERT_NEAR(level->layers[1].objects[0].x, 0.0, 0.0001);
    DTR_ASSERT_NEAR(level->layers[1].objects[0].y, 4.0, 0.0001);
    dtr_map_level_destroy(level, s_ctx);

    // A data value that is present but not an array is still rejected
    prv_expect_reject(
        "{\"width\":2,\"height\":1,\"layers\":[{\"type\":\"tilelayer\",\"data\":null}]}");
    prv_teardown();
    DTR_PASS();
}

static void test_ignores_prototype(void)
{
    static const char *const SETUP = "globalThis.calls = 0;"
                                     "Object.defineProperty(Object.prototype, 'tileW',"
                                     "    { get() { calls++; return 99; }, configurable: true });"
                                     "Object.defineProperty(Object.prototype, 'gid',"
                                     "    { get() { calls++; return 7; }, configurable: true });";
    dtr_map_level_t         *level;
    JSValue                  val;
    int32_t                  calls;

    // Missing keys must not reach getters a cart defined on Object.prototype
    prv_setup();
    val = JS_Eval(s_ctx, SETUP, strlen(SETUP), "<setup>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_FreeValue(s_ctx, val);

    DTR_ASSERT(prv_parse("{\"width\":1,\"height\":1,\"layers\":["
                         "{\"type\":\"objectgroup\",\"objects\":[{\"name\":\"a\"}]}]}",
                         &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_INT(level->tile_w, 8);
    DTR_ASSERT_EQ_INT(level->layers[0].objects[0].gid, 0);
    dtr_map_level_destroy(level, s_ctx);

    val = JS_Eval(s_ctx, "calls", 5, "<check>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(JS_ToInt32(s_ctx, &calls, val) == 0);
    JS_FreeValue(s_ctx, val);
    DTR_ASSERT_EQ_INT(calls, 0);
    prv_teardown();
    DTR_PASS();
}

static void test_unterminated_input(void)
{
    // A valid map followed by junk that is not part of len
    static const char buf[] = "{\"width\":1,\"height\":1,\"layers\":[]}garbage";
    dtr_map_level_t  *level;

    prv_setup();
    DTR_ASSERT(dtr_map_json_parse(s_ctx, buf, sizeof(buf) - 1 - 7, 8, 8, &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_INT(level->width, 1);
    dtr_map_level_destroy(level, s_ctx);

    // A one-byte document with no terminator after it
    DTR_ASSERT(!dtr_map_json_parse(s_ctx, "[[", 1, 8, 8, &level));
    DTR_ASSERT_NULL(level);
    prv_teardown();
    DTR_PASS();
}

static void test_null_arguments(void)
{
    dtr_map_level_t *level;

    prv_setup();
    DTR_ASSERT(!dtr_map_json_parse(s_ctx, "{}", 2, 8, 8, NULL));
    DTR_ASSERT(!dtr_map_json_parse(NULL, "{}", 2, 8, 8, &level));
    DTR_ASSERT_NULL(level);
    DTR_ASSERT(!dtr_map_json_parse(s_ctx, NULL, 0, 8, 8, &level));
    DTR_ASSERT_NULL(level);
    prv_teardown();
    DTR_PASS();
}

// ------------------------------------------------------------------
// The editor's own map file
// ------------------------------------------------------------------

static void test_editor_map_file(void)
{
#ifndef __EMSCRIPTEN__ // the WASM test runner cannot read the source tree
    dtr_map_level_t *level;
    char            *json;
    size_t           len;

    json = (char *)SDL_LoadFile(DTR_SOURCE_DIR "/tests/editor_ui/project/map.json", &len);
    DTR_ASSERT_NOT_NULL(json);

    prv_setup();
    DTR_ASSERT(dtr_map_json_parse(s_ctx, json, len, 8, 8, &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_STR(level->name, "default");
    DTR_ASSERT_EQ_INT(level->width, 64);
    DTR_ASSERT_EQ_INT(level->height, 64);
    DTR_ASSERT(level->layer_count >= 1);
    DTR_ASSERT(level->layers[0].is_tile_layer);
    dtr_map_level_destroy(level, s_ctx);
    prv_teardown();
    SDL_free(json);
#endif
    DTR_PASS();
}

int main(int argc, char *argv[])
{
    (void)argc;
    (void)argv;

    DTR_TEST_BEGIN("test_map_json");

    DTR_RUN_TEST(test_tile_layer);
    DTR_RUN_TEST(test_defaults);
    DTR_RUN_TEST(test_no_layers);
    DTR_RUN_TEST(test_object_layer);
    DTR_RUN_TEST(test_reject_malformed);
    DTR_RUN_TEST(test_map_data_output);
    DTR_RUN_TEST(test_ignores_prototype);
    DTR_RUN_TEST(test_unterminated_input);
    DTR_RUN_TEST(test_null_arguments);
    DTR_RUN_TEST(test_editor_map_file);

    DTR_TEST_END();
}
