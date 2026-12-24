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

/** Parse \p json in the test's context. */
static bool prv_parse(const char *json, dtr_map_level_t **out_level)
{
    return dtr_map_json_parse(s_ctx, json, strlen(json), out_level);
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
    DTR_ASSERT(prv_parse("{\"name\":\"start\",\"width\":3,\"height\":2,"
                         "\"layers\":[{\"name\":\"Base\",\"type\":\"tilelayer\",\"width\":3,"
                         "\"height\":2,\"data\":[1,2,3,4,5,-1]}]}",
                         &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_STR(level->name, "start");
    DTR_ASSERT_EQ_INT(level->width, 3);
    DTR_ASSERT_EQ_INT(level->height, 2);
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

/** Files saved by dithr 0.15 and before have a tile size, which nothing reads, whatever it is */
static void test_old_tile_size(void)
{
    static const char *const SIZES[] = {"16", "0", "-4", "99999", "null", "\"wide\""};
    char                     json[128];
    dtr_map_level_t         *level;

    prv_setup();
    for (size_t idx = 0; idx < sizeof(SIZES) / sizeof(SIZES[0]); ++idx) {
        snprintf(json,
                 sizeof(json),
                 "{\"width\":2,\"height\":3,\"tileW\":%s,\"tileH\":%s,\"layers\":[]}",
                 SIZES[idx],
                 SIZES[idx]);
        DTR_ASSERT(prv_parse(json, &level));
        DTR_ASSERT_NOT_NULL(level);
        DTR_ASSERT_EQ_INT(level->width, 2);
        DTR_ASSERT_EQ_INT(level->height, 3);
        dtr_map_level_destroy(level, s_ctx);
    }
    prv_teardown();
    DTR_PASS();
}

static void test_defaults(void)
{
    dtr_map_level_t *level;

    // No name, and a tile layer that takes the map's size
    prv_setup();
    DTR_ASSERT(prv_parse("{\"width\":2,\"height\":1,"
                         "\"layers\":[{\"type\":\"tilelayer\",\"data\":[7,8]}]}",
                         &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_STR(level->name, "");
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
    DTR_ASSERT(prv_parse("{\"width\":2,\"height\":2,\"roomW\":null,\"layers\":["
                         "{\"name\":\"empty\",\"type\":\"tilelayer\"},"
                         "{\"type\":\"objectgroup\",\"objects\":[{\"x\":null,\"y\":4}]}]}",
                         &level));
    DTR_ASSERT_NOT_NULL(level);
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

// The tiles of the only layer of a 3x1 map whose layer holds \p member, or false
static bool prv_three_tiles(const char *member, int32_t *out)
{
    dtr_map_level_t *level;
    char             json[512];

    SDL_snprintf(json,
                 sizeof(json),
                 "{\"width\":3,\"height\":1,\"layers\":[{\"type\":\"tilelayer\",%s}]}",
                 member);
    if (!prv_parse(json, &level)) {
        return false;
    }
    SDL_memcpy(out, level->layers[0].tiles, 3 * sizeof(int32_t));
    dtr_map_level_destroy(level, s_ctx);
    return true;
}

static void test_tiles_from_the_text(void)
{
    static const char *const bad[] = {
        "\"data\":[100,200,300,]",
        "\"data\":[100,,200,300]",
        "\"data\":[,100,200,300]",
        "\"data\":[100 200,300]",
        "\"data\":[100,0200,300]",
        "\"data\":[100,-,300]",
        "\"data\":[100,+200,300]",
        "\"data\":[100,200,0x300]",
        "\"data\":[100,200,300",
        "\"data\":[100,200,300}",
        "\"data\":[100,200,2147483648]",
        "\"data\":[100,200,-2147483649]",
        "\"data\":[100,200,99999999999999999999999]",
        "\"data\":[100,200,[300]]",
        "\"data\":[100,200,null]",
        "\"data\":[100,200]",
        "\"data\":[100,200,300,400]",
        "\"data\":[        ]",
        "\"data\":0",
        // After a list that was read ahead of the rest
        "\"data\":[100,200,300],\"data\":0",
        "\"data\":[100,200,300],\"data\":0.5",
        "\"data\":[100,200,300].5",
        "\"data\":[100,200,300]e0",
        "\"data\":[100,200,300]]",
    };
    dtr_map_level_t *level;
    int32_t          got[3];

    prv_setup();
    // However a list is written, its tiles are the same
    DTR_ASSERT(prv_three_tiles("\"data\":[100,200,300]", got));
    DTR_ASSERT_EQ_INT(got[0] + got[1] * 10 + got[2], 2400);
    DTR_ASSERT(prv_three_tiles("\"data\" :\n[ 100 ,\t200,\r\n 300 ]", got));
    DTR_ASSERT_EQ_INT(got[0] + got[1] * 10 + got[2], 2400);
    DTR_ASSERT(prv_three_tiles("\"data\":[2147483647,-2147483648,-0]", got));
    DTR_ASSERT_EQ_INT(got[0], INT32_MAX);
    DTR_ASSERT(got[1] == INT32_MIN);
    DTR_ASSERT_EQ_INT(got[2], 0);
    // What is not a plain list of whole numbers, QuickJS reads
    DTR_ASSERT(prv_three_tiles("\"data\":[100.0,2e2,300]", got));
    DTR_ASSERT_EQ_INT(got[0] + got[1] * 10 + got[2], 2400);
    DTR_ASSERT(prv_three_tiles("\"d\\u0061ta\":[100,200,300]", got));
    DTR_ASSERT_EQ_INT(got[0] + got[1] * 10 + got[2], 2400);
    // Of two, the last counts, as in JSON.parse
    DTR_ASSERT(prv_three_tiles("\"data\":[100,200,300],\"data\":[400,500,600]", got));
    DTR_ASSERT_EQ_INT(got[0], 400);
    DTR_ASSERT(prv_three_tiles("\"data\":[100,200,300],\"d\\u0061ta\":[7,8,9]", got));
    DTR_ASSERT_EQ_INT(got[0], 7);
    DTR_ASSERT(!prv_three_tiles("\"data\":[100,200,300],\"data\":\"x\"", got));
    // Text that looks like a list is not one
    DTR_ASSERT(prv_three_tiles("\"name\":\"\\\"data\\\":[100,200,300]\",\"data\":[1,2,3]", got));
    DTR_ASSERT_EQ_INT(got[0], 1);

    for (size_t idx = 0; idx < SDL_arraysize(bad); ++idx) {
        if (prv_three_tiles(bad[idx], got)) {
            printf("  accepted: %s\n", bad[idx]);
            DTR_ASSERT(false);
        }
    }

    // Nor can a layer have another's list, whatever it says
    DTR_ASSERT(!prv_parse("{\"width\":3,\"height\":1,\"layers\":["
                          "{\"type\":\"tilelayer\",\"data\":\"=tiles 0=\"},"
                          "{\"type\":\"objectgroup\",\"data\":[100,200,300]}]}",
                          &level));

    // Only a layer's own data: an object's props keep theirs, and so does another key
    DTR_ASSERT(prv_parse(
        "{\"data\":[100,200,300],\"width\":1,\"height\":1,"
        "\"x\":{\"layers\":[{\"data\":[100,200,300]}]},"
        "\"layers\":[{\"type\":\"objectgroup\",\"objects\":[{\"props\":"
        "{\"data\":[100,200,300],\"layers\":[{\"data\":[100,200,300]}]}}]},"
        "{\"type\":\"tilelayer\",\"width\":4,\"height\":1,\"data\":[1000,2000,3000,4000]}]}",
        &level));
    DTR_ASSERT_EQ_INT(level->layers[1].tiles[3], 4000);
    {
        JSValue data = JS_GetPropertyStr(s_ctx, level->layers[0].objects[0].props, "data");
        int64_t len  = 0;

        DTR_ASSERT(JS_IsArray(data));
        DTR_ASSERT_EQ_INT(JS_GetLength(s_ctx, data, &len), 0);
        DTR_ASSERT_EQ_INT((int32_t)len, 3);
        JS_FreeValue(s_ctx, data);
    }
    dtr_map_level_destroy(level, s_ctx);
    prv_teardown();
    DTR_PASS();
}

// The largest map there is loads in a cart's heap, and is written as it was
static void test_largest_map(void)
{
    const size_t     side  = CONSOLE_MAX_MAP_SIZE;
    const size_t     count = side * side;
    const size_t     room  = (size_t)CONSOLE_MAX_MAP_LAYERS * (count * 5 + 128) + 64;
    dtr_map_level_t *level;
    char            *json;
    char            *doc;
    char            *out;
    size_t           pos;
    size_t           doc_len;
    size_t           out_len;

    json = SDL_malloc(room);
    doc  = SDL_malloc(room);
    DTR_ASSERT_NOT_NULL(json);
    DTR_ASSERT_NOT_NULL(doc);
    pos = (size_t)SDL_snprintf(json,
                               room,
                               "{\"name\":\"big\",\"width\":%d,\"height\":%d,\"layers\":[",
                               (int)side,
                               (int)side);
    SDL_memcpy(doc, json, pos);
    doc_len = pos;
    for (int32_t li = 0; li < CONSOLE_MAX_MAP_LAYERS; ++li) {
        size_t start = pos;

        pos += (size_t)SDL_snprintf(json + pos,
                                    room - pos,
                                    "%s{\"name\":\"l\",\"type\":\"tilelayer\",\"data\":",
                                    li > 0 ? "," : "");
        SDL_memcpy(doc + doc_len, json + start, pos - start);
        doc_len += pos - start;
        doc_len += (size_t)SDL_snprintf(doc + doc_len, room - doc_len, "%d}", (int)li);
        for (size_t idx = 0; idx < count; ++idx) {
            int32_t tile = 1000 + (int32_t)((idx + (size_t)li) % 24);

            json[pos++] = idx == 0 ? '[' : ',';
            json[pos++] = (char)('0' + tile / 1000);
            json[pos++] = (char)('0' + tile / 100 % 10);
            json[pos++] = (char)('0' + tile / 10 % 10);
            json[pos++] = (char)('0' + tile % 10);
        }
        json[pos++] = ']';
        json[pos++] = '}';
    }
    json[pos++] = ']';
    json[pos++] = '}';
    SDL_memcpy(doc + doc_len, "]}", 3);
    doc_len += 2;
    DTR_ASSERT(pos < room && pos <= CONSOLE_MAX_CART_FILE_BYTES);

    prv_setup();
    JS_SetMemoryLimit(s_rt, (size_t)CONSOLE_JS_HEAP_MB * 1024 * 1024);
    DTR_ASSERT(dtr_map_json_parse(s_ctx, json, pos, &level));
    DTR_ASSERT_EQ_INT(level->layer_count, CONSOLE_MAX_MAP_LAYERS);
    DTR_ASSERT_EQ_INT(level->layers[1].tiles[count - 1], 1000 + (int32_t)(count % 24));

    out = dtr_map_json_write(doc, doc_len, level, &out_len);
    DTR_ASSERT_NOT_NULL(out);
    DTR_ASSERT(out_len == pos && SDL_memcmp(out, json, pos) == 0);
    DTR_FREE(out);
    dtr_map_level_destroy(level, s_ctx);
    prv_teardown();
    SDL_free(json);
    SDL_free(doc);
    DTR_PASS();
}

static void test_most_objects(void)
{
    const size_t     room = (size_t)(CONSOLE_MAX_MAP_OBJECTS + 1) * 16 + 128;
    dtr_map_level_t *level;
    char            *json;
    size_t           pos;

    // An object layer holds CONSOLE_MAX_MAP_OBJECTS objects, and one more is refused
    json = SDL_malloc(room);
    DTR_ASSERT_NOT_NULL(json);
    prv_setup();
    for (int32_t extra = 0; extra < 2; ++extra) {
        const int32_t count = CONSOLE_MAX_MAP_OBJECTS + extra;

        pos = (size_t)SDL_snprintf(
            json,
            room,
            "{\"width\":1,\"height\":1,\"layers\":[{\"type\":\"objectgroup\",\"objects\":[");
        for (int32_t oi = 0; oi < count; ++oi) {
            pos +=
                (size_t)SDL_snprintf(json + pos, room - pos, "%s{\"x\":%d}", oi > 0 ? "," : "", oi);
        }
        pos += (size_t)SDL_snprintf(json + pos, room - pos, "]}]}");
        DTR_ASSERT(pos < room);
        if (extra == 0) {
            DTR_ASSERT(dtr_map_json_parse(s_ctx, json, pos, &level));
            DTR_ASSERT_EQ_INT(level->layers[0].object_count, CONSOLE_MAX_MAP_OBJECTS);
            DTR_ASSERT_NEAR(level->layers[0].objects[count - 1].x, (double)(count - 1), 0.0001);
            dtr_map_level_destroy(level, s_ctx);
        } else {
            prv_expect_reject(json);
        }
    }
    prv_teardown();
    SDL_free(json);
    DTR_PASS();
}

static void test_write(void)
{
    const char      *json = "{\"width\":3,\"height\":1,\"layers\":[{\"type\":\"objectgroup\"},"
                            "{\"type\":\"tilelayer\",\"data\":[0,-2147483648,2147483647]}]}";
    const char      *doc  = "{\"name\":\"\\\"data\\\":1\",\"layers\":[{\"objects\":[{\"data\":5}]},"
                            "{\"data\":1,\"width\":3}]}";
    dtr_map_level_t *level;
    char            *out;
    size_t           len;

    prv_setup();
    DTR_ASSERT(prv_parse(json, &level));
    out = dtr_map_json_write(doc, strlen(doc), level, &len);
    DTR_ASSERT_NOT_NULL(out);
    DTR_ASSERT_EQ_STR(out,
                      "{\"name\":\"\\\"data\\\":1\",\"layers\":[{\"objects\":[{\"data\":5}]},"
                      "{\"data\":[0,-2147483648,2147483647],\"width\":3}]}");
    DTR_ASSERT(len == strlen(out));
    DTR_FREE(out);
    dtr_map_level_destroy(level, s_ctx);

    // In a document of several lines: a line for each row of the map, under the layer's other keys
    DTR_ASSERT(prv_parse("{\"width\":2,\"height\":3,\"layers\":[{\"type\":\"tilelayer\","
                         "\"data\":[1,2,-3,4,50,6]}]}",
                         &level));
    doc = "{\n    \"layers\": [\n        {\n            \"data\": 0,\n"
          "            \"width\": 2\n        }\n    ]\n}";
    out = dtr_map_json_write(doc, strlen(doc), level, &len);
    DTR_ASSERT_NOT_NULL(out);
    DTR_ASSERT_EQ_STR(out,
                      "{\n    \"layers\": [\n        {\n            \"data\": [\n"
                      "                1,2,\n                -3,4,\n                50,6\n"
                      "            ],\n            \"width\": 2\n        }\n    ]\n}\n");
    DTR_ASSERT(len == strlen(out));
    DTR_FREE(out);
    // Not the document of this level: it has tiles where the level has none
    DTR_ASSERT_NULL(dtr_map_json_write("{\"layers\":[{},{\"data\":1}]}", 26, level, &len));
    DTR_ASSERT_NULL(dtr_map_json_write(NULL, 0, level, &len));
    dtr_map_level_destroy(level, s_ctx);
    prv_teardown();
    DTR_PASS();
}

// The size of the rooms is optional: a wrong one is ignored, and the map loads
static void test_rooms(void)
{
    static const char *const wrong[] = {"\"roomW\":10",
                                        "\"roomH\":8",
                                        "\"roomW\":0,\"roomH\":8",
                                        "\"roomW\":10,\"roomH\":0",
                                        "\"roomW\":-1,\"roomH\":8",
                                        "\"roomW\":10,\"roomH\":-8",
                                        "\"roomW\":1025,\"roomH\":8",
                                        "\"roomW\":10,\"roomH\":1025",
                                        "\"roomW\":\"ten\",\"roomH\":8",
                                        "\"roomW\":10,\"roomH\":{}"};
    dtr_map_level_t         *level;
    char                     json[256];

    prv_setup();
    DTR_ASSERT(
        prv_parse("{\"width\":4,\"height\":4,\"roomW\":1024,\"roomH\":1,\"layers\":[]}", &level));
    DTR_ASSERT_EQ_INT(level->room_w, 1024);
    DTR_ASSERT_EQ_INT(level->room_h, 1);

    DTR_ASSERT(!dtr_map_level_set_rooms(level, 0, 5));
    DTR_ASSERT(!dtr_map_level_set_rooms(level, 5, 1025));
    DTR_ASSERT_EQ_INT(level->room_w, 1024);
    DTR_ASSERT(dtr_map_level_set_rooms(level, 0, 0));
    DTR_ASSERT_EQ_INT(level->room_w, 0);
    DTR_ASSERT_EQ_INT(level->room_h, 0);
    dtr_map_level_destroy(level, s_ctx);

    for (size_t idx = 0; idx < sizeof(wrong) / sizeof(wrong[0]); ++idx) {
        snprintf(json, sizeof(json), "{\"width\":4,\"height\":4,%s,\"layers\":[]}", wrong[idx]);
        DTR_ASSERT(prv_parse(json, &level));
        DTR_ASSERT_EQ_INT(level->room_w, 0);
        DTR_ASSERT_EQ_INT(level->room_h, 0);
        dtr_map_level_destroy(level, s_ctx);
    }
    prv_teardown();
    DTR_PASS();
}

static void test_name(void)
{
    char name[8];

    prv_setup();
    DTR_ASSERT(dtr_map_json_name(s_ctx, "{\"name\":\"a\"}", 12, name, sizeof(name)));
    DTR_ASSERT_EQ_STR(name, "a");
    DTR_ASSERT(dtr_map_json_name(s_ctx, "{\"name\":\"abcdefghi\"}", 20, name, sizeof(name)));
    DTR_ASSERT_EQ_STR(name, "abcdefg");
    DTR_ASSERT(dtr_map_json_name(s_ctx, "{\"name\":5}", 10, name, sizeof(name)));
    DTR_ASSERT_EQ_STR(name, "");
    DTR_ASSERT(dtr_map_json_name(s_ctx, "[1]", 3, name, sizeof(name)));
    DTR_ASSERT_EQ_STR(name, "");
    DTR_ASSERT(!dtr_map_json_name(s_ctx, "{bad", 4, name, sizeof(name)));
    prv_teardown();
    DTR_PASS();
}

static void test_ignores_prototype(void)
{
    static const char *const SETUP = "globalThis.calls = 0;"
                                     "Object.defineProperty(Object.prototype, 'roomW',"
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
    DTR_ASSERT_EQ_INT(level->room_w, 0);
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
    DTR_ASSERT(dtr_map_json_parse(s_ctx, buf, sizeof(buf) - 1 - 7, &level));
    DTR_ASSERT_NOT_NULL(level);
    DTR_ASSERT_EQ_INT(level->width, 1);
    dtr_map_level_destroy(level, s_ctx);

    // A one-byte document with no terminator after it
    DTR_ASSERT(!dtr_map_json_parse(s_ctx, "[[", 1, &level));
    DTR_ASSERT_NULL(level);
    prv_teardown();
    DTR_PASS();
}

static void test_null_arguments(void)
{
    dtr_map_level_t *level;

    prv_setup();
    DTR_ASSERT(!dtr_map_json_parse(s_ctx, "{}", 2, NULL));
    DTR_ASSERT(!dtr_map_json_parse(NULL, "{}", 2, &level));
    DTR_ASSERT_NULL(level);
    DTR_ASSERT(!dtr_map_json_parse(s_ctx, NULL, 0, &level));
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
    DTR_ASSERT(dtr_map_json_parse(s_ctx, json, len, &level));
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
    DTR_RUN_TEST(test_old_tile_size);
    DTR_RUN_TEST(test_defaults);
    DTR_RUN_TEST(test_no_layers);
    DTR_RUN_TEST(test_object_layer);
    DTR_RUN_TEST(test_reject_malformed);
    DTR_RUN_TEST(test_map_data_output);
    DTR_RUN_TEST(test_tiles_from_the_text);
    DTR_RUN_TEST(test_largest_map);
    DTR_RUN_TEST(test_most_objects);
    DTR_RUN_TEST(test_write);
    DTR_RUN_TEST(test_rooms);
    DTR_RUN_TEST(test_name);
    DTR_RUN_TEST(test_ignores_prototype);
    DTR_RUN_TEST(test_unterminated_input);
    DTR_RUN_TEST(test_null_arguments);
    DTR_RUN_TEST(test_editor_map_file);

    DTR_TEST_END();
}
