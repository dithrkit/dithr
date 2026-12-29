/**
 * \file            test_api_bridge_map.c
 * \brief           Unit tests for the JS map API bridge (27 endpoints)
 *
 * Needs a graphics context for map.draw / map.flag, so follows the
 * same pattern as test_api_bridge_gfx.c.
 */

#include "api/api_common.h"
#include "cart.h"
#include "graphics.h"
#include "map_json.h"
#include "runtime.h"
#include "test_harness.h"

#include <stdio.h>
#include <string.h>

#define TW 32
#define TH 32

// ==================================================================
// Test context
// ==================================================================

typedef struct test_ctx {
    dtr_console_t  con;
    dtr_runtime_t *rt;
} test_ctx_t;

static test_ctx_t *prv_setup(void)
{
    test_ctx_t *tc;

    tc = DTR_CALLOC(1, sizeof(test_ctx_t));
    DTR_ASSERT(tc != NULL);

    tc->con.fb_width  = TW;
    tc->con.fb_height = TH;

    tc->con.graphics = dtr_gfx_create(TW, TH);
    tc->con.cart     = dtr_cart_create();

    DTR_ASSERT(tc->con.graphics != NULL);
    DTR_ASSERT(tc->con.cart != NULL);

    tc->rt = dtr_runtime_create(&tc->con, 8, 2048); // ASan inflates C frames
    DTR_ASSERT(tc->rt != NULL);

    return tc;
}

/**
 * Setup with a pre-populated 4x4 tile layer so most getters work
 * without calling map.create first.
 */
static test_ctx_t *prv_setup_with_map(void)
{
    test_ctx_t      *tc;
    dtr_map_level_t *level;
    dtr_map_layer_t *layer;

    tc = prv_setup();

    level = DTR_CALLOC(1, sizeof(dtr_map_level_t));
    DTR_ASSERT(level != NULL);

    level->width       = 4;
    level->height      = 4;
    level->layer_count = 1;
    SDL_strlcpy(level->name, "testmap", sizeof(level->name));

    level->layers = DTR_CALLOC(1, sizeof(dtr_map_layer_t));
    DTR_ASSERT(level->layers != NULL);

    layer                = &level->layers[0];
    layer->is_tile_layer = true;
    layer->width         = 4;
    layer->height        = 4;
    SDL_strlcpy(layer->name, "ground", sizeof(layer->name));

    layer->tiles = DTR_CALLOC(16, sizeof(int32_t));
    DTR_ASSERT(layer->tiles != NULL);

    // Fill with some tile IDs: row-major, 1-based
    for (int32_t i = 0; i < 16; ++i) {
        layer->tiles[i] = i + 1;
    }

    tc->con.cart->maps[0]     = level;
    tc->con.cart->map_count   = 1;
    tc->con.cart->current_map = 0;

    return tc;
}

static void prv_teardown(test_ctx_t *tc)
{
    dtr_runtime_destroy(tc->rt);
    dtr_cart_destroy(tc->con.cart);
    dtr_gfx_destroy(tc->con.graphics);
    DTR_FREE(tc);
}

static void prv_register(test_ctx_t *tc, void (*fn)(JSContext *, JSValue))
{
    JSValue global;

    global = JS_GetGlobalObject(tc->rt->ctx);
    fn(tc->rt->ctx, global);
    JS_FreeValue(tc->rt->ctx, global);
}

static int32_t prv_eval_i32(test_ctx_t *tc, const char *code)
{
    JSValue val;
    int32_t result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_ToInt32(tc->rt->ctx, &result, val);
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

static bool prv_eval_bool(test_ctx_t *tc, const char *code)
{
    JSValue val;
    bool    result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    result = JS_ToBool(tc->rt->ctx, val) != 0;
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

static void prv_eval_void(test_ctx_t *tc, const char *code)
{
    JSValue val;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_FreeValue(tc->rt->ctx, val);
}

static double prv_eval_f64(test_ctx_t *tc, const char *code)
{
    JSValue val;
    double  result;

    val = JS_Eval(tc->rt->ctx, code, strlen(code), "<test>", JS_EVAL_TYPE_GLOBAL);
    DTR_ASSERT(!JS_IsException(val));
    JS_ToFloat64(tc->rt->ctx, &result, val);
    JS_FreeValue(tc->rt->ctx, val);
    return result;
}

// ==================================================================
// map.get / map.set
// ==================================================================

static void test_map_get(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    // Tile at (0,0) should be 1 (1-based fill)
    DTR_ASSERT(prv_eval_i32(tc, "map.get(0, 0)") == 1);
    // Tile at (1,0) should be 2
    DTR_ASSERT(prv_eval_i32(tc, "map.get(1, 0)") == 2);
    // Tile at (0,1) should be 5 (row 1, col 0 = 4*1+0+1)
    DTR_ASSERT(prv_eval_i32(tc, "map.get(0, 1)") == 5);
    // Out of bounds returns undefined
    DTR_ASSERT(prv_eval_bool(tc, "map.get(99, 99) === undefined"));
    // Negative coords return undefined
    DTR_ASSERT(prv_eval_bool(tc, "map.get(-1, 0) === undefined"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_set(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.set(0, 0, 42)");
    DTR_ASSERT(prv_eval_i32(tc, "map.get(0, 0)") == 42);

    // Out of bounds set is a no-op
    prv_eval_void(tc, "map.set(99, 99, 7)");
    DTR_ASSERT(prv_eval_bool(tc, "map.get(99, 99) === undefined"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.width / map.height
// ==================================================================

static void test_map_width_height(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    DTR_ASSERT(prv_eval_i32(tc, "map.width()") == 4);
    DTR_ASSERT(prv_eval_i32(tc, "map.height()") == 4);

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.layers
// ==================================================================

static void test_map_layers(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    DTR_ASSERT(prv_eval_i32(tc, "map.layers().length") == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.layers()[0] === 'ground'"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.list
// ==================================================================

static void test_map_list(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    DTR_ASSERT(prv_eval_i32(tc, "map.list().length") == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.list()[0] === 'testmap'"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.current
// ==================================================================

static void test_map_current(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    DTR_ASSERT(prv_eval_bool(tc, "map.current() === 'testmap'"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.load
// ==================================================================

static void test_map_load(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    // Loading existing map returns true
    DTR_ASSERT(prv_eval_bool(tc, "map.load('testmap')"));

    // Loading non-existent map returns false
    DTR_ASSERT(!prv_eval_bool(tc, "map.load('nosuchmap')"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.create
// ==================================================================

static void test_map_create(void)
{
    test_ctx_t *tc;

    tc = prv_setup();
    prv_register(tc, dtr_map_api_register);

    // Create a 8x6 map
    DTR_ASSERT(prv_eval_bool(tc, "map.create(8, 6, 'newmap')"));
    DTR_ASSERT(prv_eval_i32(tc, "map.width()") == 8);
    DTR_ASSERT(prv_eval_i32(tc, "map.height()") == 6);
    DTR_ASSERT(prv_eval_bool(tc, "map.current() === 'newmap'"));

    // All tiles should start at 0
    DTR_ASSERT(prv_eval_i32(tc, "map.get(0, 0)") == 0);
    DTR_ASSERT(prv_eval_i32(tc, "map.get(7, 5)") == 0);

    // Invalid dimensions should return false
    DTR_ASSERT(!prv_eval_bool(tc, "map.create(0, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.create(-1, 5)"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Objects in a layer
// ==================================================================

static void test_map_most_objects(void)
{
    test_ctx_t *tc;
    char        code[256];

    tc = prv_setup();
    prv_register(tc, dtr_map_api_register);

    // An object layer takes CONSOLE_MAX_MAP_OBJECTS objects, and refuses one more
    DTR_ASSERT(prv_eval_bool(tc, "map.create(8, 8, 'many')"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addObjectLayer('things')"), 1);
    (void)SDL_snprintf(
        code,
        sizeof(code),
        "let last = -1; for (let i = 0; i < %d; ++i) last = map.addObject(1, {x: i}); "
        "last",
        CONSOLE_MAX_MAP_OBJECTS);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, code), CONSOLE_MAX_MAP_OBJECTS - 1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addObject(1, {x: -1})"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.layerObjects(1).length"), CONSOLE_MAX_MAP_OBJECTS);
    // Room again once one is removed
    DTR_ASSERT(prv_eval_bool(tc, "map.removeObject(1, 0)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addObject(1, {x: -1})"), CONSOLE_MAX_MAP_OBJECTS - 1);

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Tile data budget
// ==================================================================

static void test_map_tile_budget(void)
{
    test_ctx_t *tc;

    tc = prv_setup();
    prv_register(tc, dtr_map_api_register);

    // The largest map, with the most layers: no side and no layer more
    DTR_ASSERT(prv_eval_bool(tc, "map.create(1024, 1024, 'a')"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.create(1025, 1, 'wide')"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.create(1, 1025, 'tall')"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.resize(1025, 1024)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.resize(1024, 1025)"));
    for (int32_t idx = 1; idx < CONSOLE_MAX_MAP_LAYERS; ++idx) {
        DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addLayer('more')"), idx);
    }
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addLayer('over')"), -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addObjectLayer('over')"), -1);

    // 16 layers of 1024 x 1024 tiles are the whole budget: 6 + 6 + 4
    DTR_ASSERT(prv_eval_bool(tc, "map.create(1024, 1024, 'b')"));
    for (int32_t idx = 1; idx < CONSOLE_MAX_MAP_LAYERS; ++idx) {
        DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addLayer('more')"), idx);
    }
    DTR_ASSERT(prv_eval_bool(tc, "map.create(1024, 1023, 'c')"));
    for (int32_t idx = 1; idx < 4; ++idx) {
        DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addLayer('more')"), idx);
    }
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addLayer('over')"), -1);
    DTR_ASSERT(prv_eval_bool(tc, "map.resize(1024, 1024)"));

    // No other map fits, until one is made smaller
    DTR_ASSERT(!prv_eval_bool(tc, "map.create(1, 1, 'more')"));
    DTR_ASSERT(prv_eval_bool(tc, "map.resize(512, 512)"));
    DTR_ASSERT(!prv_eval_bool(tc,
                              "map.load('a') && map.load('c') && map.resize(1024, 1024) && "
                              "map.create(1, 1, 'over')"));
    DTR_ASSERT(prv_eval_bool(tc, "map.resize(512, 512)"));
    DTR_ASSERT(prv_eval_bool(tc, "map.create(1024, 1024, 'next')"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.resize
// ==================================================================

static void test_map_resize_layer_smaller_than_level(void)
{
    test_ctx_t      *tc;
    dtr_map_level_t *level;
    dtr_map_layer_t *layer;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    // A layer smaller than its level (layers carry their own size)
    level         = tc->con.cart->maps[0];
    layer         = &level->layers[0];
    level->width  = 8;
    level->height = 8;
    DTR_ASSERT_EQ_INT(layer->width, 4);
    prv_eval_void(tc, "map.set(1, 1, 7)");
    prv_eval_void(tc, "map.set(3, 3, 9)");

    DTR_ASSERT(prv_eval_bool(tc, "map.resize(6, 6)"));
    DTR_ASSERT_EQ_INT(layer->width, 6);
    DTR_ASSERT_EQ_INT(layer->height, 6);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(1, 1)"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(3, 3)"), 9);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(5, 5)"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.width()"), 6);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.height()"), 6);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_resize_loaded_level_keeps_cell_units(void)
{
    test_ctx_t      *tc;
    dtr_map_level_t *level = NULL;
    char             json[1024];

    // A level of 16x8 cells with tile 3 at (1, 0). The tile size, from an old file, is not read
    SDL_strlcpy(json,
                "{\"width\":16,\"height\":8,\"tileW\":16,\"tileH\":16,"
                "\"layers\":[{\"name\":\"g\",\"type\":\"tilelayer\",\"data\":[0,3",
                sizeof(json));
    for (int32_t cell = 2; cell < 16 * 8; ++cell) {
        SDL_strlcat(json, ",0", sizeof(json));
    }
    SDL_strlcat(json, "]}]}", sizeof(json));

    tc = prv_setup();
    prv_register(tc, dtr_map_api_register);
    DTR_ASSERT(dtr_map_json_parse(tc->rt->ctx, json, SDL_strlen(json), &level));
    DTR_ASSERT(level != NULL);
    tc->con.cart->maps[0]     = level;
    tc->con.cart->map_count   = 1;
    tc->con.cart->current_map = 0;

    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.width()"), 16);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.height()"), 8);
    // map.data() has the cart's tile size, which the map is drawn with
    tc->con.cart->sprites.tile_w = 8;
    tc->con.cart->sprites.tile_h = 12;
    DTR_ASSERT(prv_eval_bool(tc, "map.data().tileW === 8 && map.data().tileH === 12"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(1, 0)"), 3);

    DTR_ASSERT(prv_eval_bool(tc, "map.resize(20, 10)"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.width()"), 20);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.height()"), 10);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.data().width"), 20);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(1, 0)"), 3);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(19, 9)"), 0);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_resize(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    // Set a known tile before resize
    prv_eval_void(tc, "map.set(1, 1, 99)");

    // Grow to 8x8
    DTR_ASSERT(prv_eval_bool(tc, "map.resize(8, 8)"));
    DTR_ASSERT(prv_eval_i32(tc, "map.width()") == 8);
    DTR_ASSERT(prv_eval_i32(tc, "map.height()") == 8);

    // Original tile preserved
    DTR_ASSERT(prv_eval_i32(tc, "map.get(1, 1)") == 99);

    // New area is 0
    DTR_ASSERT(prv_eval_i32(tc, "map.get(5, 5)") == 0);

    // Shrink to 2x2
    DTR_ASSERT(prv_eval_bool(tc, "map.resize(2, 2)"));
    DTR_ASSERT(prv_eval_i32(tc, "map.width()") == 2);
    DTR_ASSERT(prv_eval_i32(tc, "map.height()") == 2);
    DTR_ASSERT(prv_eval_i32(tc, "map.get(1, 1)") == 99);

    // Same-size is a no-op, returns true
    DTR_ASSERT(prv_eval_bool(tc, "map.resize(2, 2)"));

    // Invalid dimensions
    DTR_ASSERT(!prv_eval_bool(tc, "map.resize(0, 0)"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.addLayer / map.removeLayer / map.renameLayer
// ==================================================================

static void test_map_add_layer(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    // Start with 1 layer
    DTR_ASSERT(prv_eval_i32(tc, "map.layers().length") == 1);

    // Add a named layer
    DTR_ASSERT(prv_eval_i32(tc, "map.addLayer('overlay')") == 1);
    DTR_ASSERT(prv_eval_i32(tc, "map.layers().length") == 2);
    DTR_ASSERT(prv_eval_bool(tc, "map.layers()[1] === 'overlay'"));

    // New layer tiles default to 0
    DTR_ASSERT(prv_eval_i32(tc, "map.get(0, 0, 1)") == 0);

    // Set on new layer
    prv_eval_void(tc, "map.set(0, 0, 77, 1)");
    DTR_ASSERT(prv_eval_i32(tc, "map.get(0, 0, 1)") == 77);

    // Original layer untouched
    DTR_ASSERT(prv_eval_i32(tc, "map.get(0, 0, 0)") == 1);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_remove_layer(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    // Add a second layer so we can remove one
    prv_eval_void(tc, "map.addLayer('temp')");
    DTR_ASSERT(prv_eval_i32(tc, "map.layers().length") == 2);

    // Remove it
    DTR_ASSERT(prv_eval_bool(tc, "map.removeLayer(1)"));
    DTR_ASSERT(prv_eval_i32(tc, "map.layers().length") == 1);

    // Cannot remove the last layer
    DTR_ASSERT(!prv_eval_bool(tc, "map.removeLayer(0)"));

    // Cannot remove invalid index
    DTR_ASSERT(!prv_eval_bool(tc, "map.removeLayer(99)"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_rename_layer(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    DTR_ASSERT(prv_eval_bool(tc, "map.renameLayer(0, 'floor')"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layers()[0] === 'floor'"));

    // Invalid index
    DTR_ASSERT(!prv_eval_bool(tc, "map.renameLayer(99, 'x')"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.layerType
// ==================================================================

static void test_map_layer_type(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    DTR_ASSERT(prv_eval_bool(tc, "map.layerType(0) === 'tilelayer'"));

    // Invalid index returns empty string
    DTR_ASSERT(prv_eval_bool(tc, "map.layerType(99) === ''"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.addObjectLayer / map.layerObjects
// ==================================================================

static void test_map_add_object_layer(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    int32_t idx = prv_eval_i32(tc, "map.addObjectLayer('entities')");
    DTR_ASSERT(idx == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.layerType(1) === 'objectgroup'"));

    // layerObjects returns empty array for new object layer
    DTR_ASSERT(prv_eval_i32(tc, "map.layerObjects(1).length") == 0);

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.addObject / map.removeObject / map.setObject
// ==================================================================

static void test_map_add_object(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    // Add an object layer first
    prv_eval_void(tc, "map.addObjectLayer('objs')");

    // Add an object
    int32_t oidx =
        prv_eval_i32(tc, "map.addObject(1, {name:'spawn', type:'player', x:10, y:20, w:16, h:16})");
    DTR_ASSERT(oidx == 0);

    // Verify via layerObjects
    DTR_ASSERT(prv_eval_i32(tc, "map.layerObjects(1).length") == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].name === 'spawn'"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].type === 'player'"));
    DTR_ASSERT(prv_eval_f64(tc, "map.layerObjects(1)[0].x") == 10.0);
    DTR_ASSERT(prv_eval_f64(tc, "map.layerObjects(1)[0].y") == 20.0);

    prv_teardown(tc);
    DTR_PASS();
}

// addObject keeps the object's props, so a copy made from layerObjects loses nothing
static void test_map_add_object_keeps_props(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);
    // The cart's context owns the props, as in a running cart
    tc->con.cart->ctx = tc->rt->ctx;

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    DTR_ASSERT(prv_eval_i32(tc,
                            "map.addObject(1, {name:'door', x:1, y:2, w:8, h:8,"
                            " props:{to:'lvl2', n:3}})") == 0);
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].props.to === 'lvl2'"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].props.n === 3"));
    // Copy it to another layer through the objects the API hands out
    prv_eval_void(tc, "map.addObjectLayer('more')");
    prv_eval_void(tc, "map.addObject(2, map.layerObjects(1)[0])");
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(2)[0].props.to === 'lvl2'"));
    // No props, or props that are not an object, give an empty object
    prv_eval_void(tc, "map.addObject(2, {name:'bare'})");
    prv_eval_void(tc, "map.addObject(2, {name:'odd', props: 5})");
    DTR_ASSERT(prv_eval_bool(tc, "Object.keys(map.layerObjects(2)[1].props).length === 0"));
    DTR_ASSERT(prv_eval_bool(tc, "Object.keys(map.layerObjects(2)[2].props).length === 0"));
    // An object that is not added (bad layer) leaves nothing behind
    DTR_ASSERT(prv_eval_i32(tc, "map.addObject(9, {name:'x', props:{a:1}})") == -1);

    // The props are freed with the map, while the context is still there
    dtr_cart_free_map(tc->con.cart, 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_remove_object(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, {name:'a', type:'npc', x:0, y:0, w:8, h:8})");
    prv_eval_void(tc, "map.addObject(1, {name:'b', type:'npc', x:8, y:0, w:8, h:8})");
    DTR_ASSERT(prv_eval_i32(tc, "map.layerObjects(1).length") == 2);

    // Remove first object
    DTR_ASSERT(prv_eval_bool(tc, "map.removeObject(1, 0)"));
    DTR_ASSERT(prv_eval_i32(tc, "map.layerObjects(1).length") == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].name === 'b'"));

    // Invalid indices
    DTR_ASSERT(!prv_eval_bool(tc, "map.removeObject(1, 99)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.removeObject(99, 0)"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_set_object(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, {name:'e', type:'enemy', x:0, y:0, w:8, h:8})");

    // Update position and name
    DTR_ASSERT(prv_eval_bool(tc, "map.setObject(1, 0, {name:'moved', x:50, y:60})"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].name === 'moved'"));
    DTR_ASSERT(prv_eval_f64(tc, "map.layerObjects(1)[0].x") == 50.0);
    DTR_ASSERT(prv_eval_f64(tc, "map.layerObjects(1)[0].y") == 60.0);

    // Type unchanged
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].type === 'enemy'"));

    // Invalid indices
    DTR_ASSERT(!prv_eval_bool(tc, "map.setObject(1, 99, {x:0})"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.setObject(99, 0, {x:0})"));

    prv_teardown(tc);
    DTR_PASS();
}

// setObject gives an object new props, whole, and leaves them alone when it names none
static void test_map_set_object_props(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);
    // The cart's context owns the props, as in a running cart
    tc->con.cart->ctx = tc->rt->ctx;

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, {name:'door', x:1, y:2, props:{to:'lvl2', n:3}})");
    prv_eval_void(tc, "map.addObject(1, {name:'bare'})");

    // Other fields do not touch the props
    DTR_ASSERT(prv_eval_bool(tc, "map.setObject(1, 0, {x:5})"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].props.to === 'lvl2'"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].props.n === 3"));
    // New props take the place of the old ones: what they do not name is gone
    DTR_ASSERT(prv_eval_bool(tc, "map.setObject(1, 0, {props:{to:'lvl3', open:true}})"));
    DTR_ASSERT(prv_eval_bool(tc,
                             "JSON.stringify(map.layerObjects(1)[0].props) === "
                             "'{\"to\":\"lvl3\",\"open\":true}'"));
    DTR_ASSERT(prv_eval_f64(tc, "map.layerObjects(1)[0].x") == 5.0);
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].name === 'door'"));
    // Props that are not an object leave them as they are
    DTR_ASSERT(prv_eval_bool(tc, "map.setObject(1, 0, {props: 5, y: 7})"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[0].props.to === 'lvl3'"));
    DTR_ASSERT(prv_eval_f64(tc, "map.layerObjects(1)[0].y") == 7.0);
    // An empty object takes them all away
    DTR_ASSERT(prv_eval_bool(tc, "map.setObject(1, 0, {props: {}})"));
    DTR_ASSERT(prv_eval_bool(tc, "Object.keys(map.layerObjects(1)[0].props).length === 0"));
    // An object that had none gets them
    DTR_ASSERT(prv_eval_bool(tc, "map.setObject(1, 1, {props: {speed: 2}})"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[1].props.speed === 2"));
    // Props that throw when they are read are no props: the other fields are set
    DTR_ASSERT(prv_eval_bool(tc, "map.setObject(1, 1, {x: 4, get props() { throw 1; }})"));
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[1].props.speed === 2"));
    DTR_ASSERT(prv_eval_f64(tc, "map.layerObjects(1)[1].x") == 4.0);
    // An object that is not there leaves nothing behind
    DTR_ASSERT(!prv_eval_bool(tc, "map.setObject(1, 99, {props:{a:1}})"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.setObject(99, 0, {props:{a:1}})"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.setObject(1, 0, {props:{a:1}}, 99)"));

    // The props are freed with the map, while the context is still there
    dtr_cart_free_map(tc->con.cart, 0);
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.objects / map.object
// ==================================================================

static void test_map_objects(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, {name:'a', type:'npc', x:0, y:0, w:8, h:8})");
    prv_eval_void(tc, "map.addObject(1, {name:'b', type:'coin', x:16, y:0, w:8, h:8})");

    // All objects
    DTR_ASSERT(prv_eval_i32(tc, "map.objects().length") == 2);

    // Filter by name
    DTR_ASSERT(prv_eval_i32(tc, "map.objects('a').length") == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.objects('a')[0].type === 'npc'"));

    // No match
    DTR_ASSERT(prv_eval_i32(tc, "map.objects('z').length") == 0);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_object(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, {name:'hero', type:'player', x:5, y:10, w:16, h:16})");

    // Find by name
    DTR_ASSERT(prv_eval_bool(tc, "map.object('hero') !== undefined"));
    DTR_ASSERT(prv_eval_bool(tc, "map.object('hero').type === 'player'"));
    DTR_ASSERT(prv_eval_f64(tc, "map.object('hero').x") == 5.0);

    // Not found
    DTR_ASSERT(prv_eval_bool(tc, "map.object('nobody') === undefined"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.objectsIn
// ==================================================================

static void test_map_objects_in(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, {name:'a', type:'t', x:10, y:10, w:8, h:8})");
    prv_eval_void(tc, "map.addObject(1, {name:'b', type:'t', x:100, y:100, w:8, h:8})");

    // Query region that overlaps object 'a' only
    DTR_ASSERT(prv_eval_i32(tc, "map.objectsIn(0, 0, 20, 20).length") == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.objectsIn(0, 0, 20, 20)[0].name === 'a'"));

    // Query region that overlaps nothing
    DTR_ASSERT(prv_eval_i32(tc, "map.objectsIn(200, 200, 10, 10).length") == 0);

    // Query region that overlaps both
    DTR_ASSERT(prv_eval_i32(tc, "map.objectsIn(0, 0, 200, 200).length") == 2);

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.objectsWith
// ==================================================================

static void test_map_objects_with(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, {name:'a', type:'enemy', x:0, y:0, w:8, h:8})");
    prv_eval_void(tc, "map.addObject(1, {name:'b', type:'coin', x:8, y:0, w:8, h:8})");

    // Filter by type (type field match)
    DTR_ASSERT(prv_eval_i32(tc, "map.objectsWith('enemy').length") == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.objectsWith('enemy')[0].name === 'a'"));

    // No match
    DTR_ASSERT(prv_eval_i32(tc, "map.objectsWith('boss').length") == 0);

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Cart code that frees map data in the middle of a map.* call
// ==================================================================

static void test_map_add_object_getter_removes_layer(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    DTR_ASSERT_EQ_INT(
        prv_eval_i32(tc, "map.addObject(1, { get name() { map.removeLayer(1); return 'x'; } })"),
        -1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.layers().length"), 1);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_add_object_getter_grows_array(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    DTR_ASSERT_EQ_INT(
        prv_eval_i32(tc,
                     "map.addObject(1, { get name() {"
                     "  for (var i = 0; i < 20; i++) map.addObject(1, { name: 'n' + i });"
                     "  return 'outer'; } })"),
        20);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.layerObjects(1).length"), 21);
    DTR_ASSERT(prv_eval_bool(tc, "map.layerObjects(1)[20].name === 'outer'"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_set_object_getter_removes_layer(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, { name: 'a' })");
    DTR_ASSERT(!prv_eval_bool(
        tc, "map.setObject(1, 0, { get name() { map.removeLayer(1); return 'x'; } })"));

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_object_args_do_not_run_cart_code(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, { name: 'a', gid: 3 })");
    prv_eval_void(tc, "var _ran = false");

    // An object index argument is treated as missing; its valueOf never runs
    DTR_ASSERT_EQ_INT(
        prv_eval_i32(tc, "map.addObject({ valueOf() { _ran = true; return 1; } }, { name: 'b' })"),
        -1);
    DTR_ASSERT(!prv_eval_bool(tc, "_ran"));

    // Result objects are built without calling prototype setters
    prv_eval_void(tc,
                  "Object.defineProperty(Object.prototype, 'gid', {"
                  "  set(v) { _ran = true; map.removeLayer(1); }, configurable: true })");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.objects().length"), 1);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.objects()[0].gid"), 3);
    DTR_ASSERT(!prv_eval_bool(tc, "_ran"));
    prv_eval_void(tc, "delete Object.prototype.gid");

    prv_teardown(tc);
    DTR_PASS();
}

/*
 * Converting a symbol or a BigInt to a number throws, and making the error calls
 * Error.prepareStackTrace, which is the cart's to set
 */
static void test_map_args_that_cannot_convert_do_not_run_cart_code(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, { name: 'a' })");
    prv_eval_void(tc,
                  "var _ran = 0;"
                  "Error.prepareStackTrace = () => { ++_ran; return ''; };"
                  "try { +Symbol(); } catch (err) { void err.stack; }");
    DTR_ASSERT(prv_eval_bool(tc, "_ran > 0"));

    // Such an argument counts as missing. The tiles are 1 to 16, four to a row
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(Symbol(), 1)"), 5);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(2, 1n)"), 3);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.width(Symbol())"), 4);
    DTR_ASSERT(!prv_eval_bool(tc, "map.removeLayer(Symbol())"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addObject(1n, { name: 'b' })"), -1);

    // What converts without an error still does
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get('2', true)"), 7);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(null, '1')"), 5);

    /*
     * Each function with each argument in turn, the rest numbers or, for those that
     * need one, a name. objectsWith's value is left out: it is compared as text, which
     * may run cart code, after the map has been let go of
     */
    prv_eval_void(tc,
                  "_ran = 0;"
                  "const _obj = {"
                  "  valueOf() { ++_ran; return 0; }, toString() { ++_ran; return ''; } };"
                  "for (const name of Object.getOwnPropertyNames(map)) {"
                  "  for (const bad of [Symbol('s'), 1n, 2n ** 80n, _obj]) {"
                  "    for (const plain of [0, 'n']) {"
                  "      for (let at = 0; at < 8; ++at) {"
                  "        if (name === 'objectsWith' && at === 1) continue;"
                  "        const args = [plain, plain, 0, 0, 1, 1, 0, 0];"
                  "        args[at] = bad;"
                  "        map[name](...args);"
                  "      }"
                  "    }"
                  "  }"
                  "}");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "_ran"), 0);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_objects_with_props_getter_removes_layer(void)
{
    test_ctx_t       *tc;
    JSContext        *ctx;
    JSValue           global;
    dtr_map_object_t *obj;

    tc  = prv_setup_with_map();
    ctx = tc->rt->ctx;
    prv_register(tc, dtr_map_api_register);
    tc->con.cart->ctx = ctx;

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(tc, "map.addObject(1, { name: 'a' })");
    prv_eval_void(tc, "map.addObject(1, { name: 'b' })");
    prv_eval_void(tc,
                  "var _props = { get hp() { map.removeLayer(1); return 5; } };"
                  "var _props2 = { hp: 5 };");

    // Give both objects props, as a loaded map.json would
    global     = JS_GetGlobalObject(ctx);
    obj        = &tc->con.cart->maps[0]->layers[1].objects[0];
    obj->props = JS_GetPropertyStr(ctx, global, "_props");
    obj        = &tc->con.cart->maps[0]->layers[1].objects[1];
    obj->props = JS_GetPropertyStr(ctx, global, "_props2");
    JS_FreeValue(ctx, global);

    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.objectsWith('hp').length"), 2);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.layers().length"), 1);

    // Free the map while the runtime is still alive (props belong to it)
    dtr_cart_free_map(tc->con.cart, 0);
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.flag
// ==================================================================

static void test_map_flag(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);
    prv_register(tc, dtr_gfx_api_register);

    // Set flag bit 0 on sprite 0 (tile ID 1 maps to sprite index 0)
    prv_eval_void(tc, "gfx.fset(0, 0, true)");

    // Tile at (0,0) is 1, so flag(0,0, 0) checks sprite 0, bit 0
    DTR_ASSERT(prv_eval_bool(tc, "map.flag(0, 0, 0)"));

    // Flag bit 1 not set
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(0, 0, 1)"));
    // ... nor the last, until it is
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(0, 0, 15)"));
    prv_eval_void(tc, "gfx.fset(0, 15, 1)");
    DTR_ASSERT(prv_eval_bool(tc, "map.flag(0, 0, 15)"));

    // Out of bounds returns false
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(99, 99, 0)"));

    prv_teardown(tc);
    DTR_PASS();
}

/** Each layer has flags of its own, and the map comes after the layer, as for map.get */
static void test_map_flag_layer(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);
    prv_register(tc, dtr_gfx_api_register);

    prv_eval_void(tc,
                  "gfx.fset(19, 3, true);"
                  "map.addLayer('over'); map.addObjectLayer('things');"
                  "map.set(2, 1, 20, 1)");
    DTR_ASSERT(prv_eval_bool(tc, "map.flag(2, 1, 3, 1)"));
    DTR_ASSERT(prv_eval_bool(tc, "map.flag(2, 1, 3, 1, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(2, 1, 3)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(2, 1, 3, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(1, 1, 3, 1)"));
    // With no such layer, one of objects, or no such map
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(2, 1, 3, -1)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(2, 1, 3, 2)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(2, 1, 3, 3)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(2, 1, 3, 1, 1)"));

    prv_teardown(tc);
    DTR_PASS();
}

/** A cell between two is the one to the left and above: -0.5 is outside the map, not in cell 0 */
static void test_map_cells_round_down(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);
    prv_register(tc, dtr_gfx_api_register);

    // The tiles are 1 to 16, four to a row
    prv_eval_void(tc, "gfx.fset(0, 0, true)");
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.get(2.9, 1.9)"), 7);
    DTR_ASSERT(
        prv_eval_bool(tc, "map.get(-0.5, 0) === undefined && map.get(0, -0.1) === undefined"));
    DTR_ASSERT(prv_eval_bool(tc, "map.flag(0.9, 0.9, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.flag(-0.5, 0, 0) || map.flag(0, -0.5, 0)"));
    prv_eval_void(tc, "map.set(-0.5, 0, 9); map.set(0, -0.5, 9); map.set(3.5, 0.5, 11)");
    DTR_ASSERT(prv_eval_bool(tc, "map.get(0, 0) === 1 && map.get(3, 0) === 11"));

    prv_teardown(tc);
    DTR_PASS();
}

/** A rectangle hits the tiles under the pixels it covers, and no other */
static void test_map_hits(void)
{
    static const struct {
        const char *call;
        bool        hits;
    } CASES[] = {
        // Beside the tile, which is at 16, 8 to 23, 15, and a pixel nearer, from each side
        {"map.hits(8, 8, 8, 8, 0)", false},
        {"map.hits(9, 8, 8, 8, 0)", true},
        {"map.hits(24, 8, 8, 8, 0)", false},
        {"map.hits(23, 8, 8, 8, 0)", true},
        {"map.hits(16, 0, 8, 8, 0)", false},
        {"map.hits(16, 1, 8, 8, 0)", true},
        {"map.hits(16, 16, 8, 8, 0)", false},
        {"map.hits(16, 15, 8, 8, 0)", true},
        // The pixels that are drawn: a part of one is not one more
        {"map.hits(8.9, 8, 8, 8, 0)", false},
        {"map.hits(23.9, 15.9, 1, 1, 0)", true},
        {"map.hits(8, 8, 8.9, 8, 0)", false},
        // All of a large one, and not only its corners
        {"map.hits(8, 0, 24, 24, 0)", true},
        {"map.hits(0, 0, 32, 32, 0)", true},
        {"map.hits(-100, -100, 1000, 1000, 0)", true},
        {"map.hits(-2147483648, -2147483648, 2147483647, 2147483647, 0)", false},
        {"map.hits(-10, -10, 2147483647, 2147483647, 0)", true},
        {"map.hits(2147483647, 0, 2147483647, 32, 0)", false},
        {"map.hits(10, 0, 2147483647, 32, 0)", true},
        {"map.hits(0, 10, 32, 2147483647, 0)", true},
        {"map.hits(-Infinity, NaN, 8, 32, 0)", false},
        // Outside the map there are no tiles: cell 3, 3 has the flag too
        {"map.hits(31, 31, 8, 8, 0)", true},
        {"map.hits(32, 24, 8, 8, 0)", false},
        {"map.hits(24, 32, 8, 8, 0)", false},
        {"map.hits(-8, 0, 8, 8, 0, 1)", false},
        {"map.hits(0, -8, 8, 8, 0, 1)", false},
        {"map.hits(-7.5, 0, 8, 8, 0, 1)", false},
        {"map.hits(0, -7.5, 8, 8, 0, 1)", false},
        {"map.hits(-7, -7, 8, 8, 0, 1)", true},
        // With no size there is nothing to hit with
        {"map.hits(18, 10, 0, 4, 0)", false},
        {"map.hits(18, 10, 4, 0, 0)", false},
        {"map.hits(18, 10, -4, 4, 0)", false},
        {"map.hits(18, 10)", false},
        // Another flag, layer and map
        {"map.hits(16, 8, 8, 8, 1)", false},
        {"map.hits(16, 8, 8, 8, 99)", false},
        {"map.hits(16, 8, 8, 8, 0, 0, 0)", true},
        {"map.hits(16, 8, 8, 8, 0, 1)", false},
        {"map.hits(0, 0, 8, 8, 0, 1)", true},
        {"map.hits(16, 8, 8, 8, 0, 2)", false},
        {"map.hits(16, 8, 8, 8, 0, 0, 1)", false},
    };
    test_ctx_t *tc;

    tc                           = prv_setup_with_map();
    tc->con.cart->sprites.tile_w = 8;
    tc->con.cart->sprites.tile_h = 8;
    prv_register(tc, dtr_map_api_register);
    prv_register(tc, dtr_gfx_api_register);
    prv_eval_void(tc,
                  "gfx.fset(6, 0, true); gfx.fset(15, 0, true);" // cells 2, 1 and 3, 3
                  "map.addLayer('over'); map.addObjectLayer('things'); map.set(0, 0, 7, 1)");
    for (size_t idx = 0; idx < SDL_arraysize(CASES); ++idx) {
        if (prv_eval_bool(tc, CASES[idx].call) != CASES[idx].hits) {
            (void)printf("%s\n", CASES[idx].call);
            DTR_ASSERT(false);
        }
    }

    // Cells as large as the sprites are: 16 by 4 puts cell 2, 1 at 32, 4
    tc->con.cart->sprites.tile_w = 16;
    tc->con.cart->sprites.tile_h = 4;
    DTR_ASSERT(prv_eval_bool(tc, "map.hits(47, 7, 1, 1, 0) && map.hits(32, 4, 1, 1, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.hits(31, 4, 1, 1, 0) || map.hits(48, 4, 1, 4, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.hits(32, 3, 1, 1, 0) || map.hits(32, 8, 1, 1, 0)"));

    // A map wider than it is tall, with the flag on its last tile alone
    prv_eval_void(tc, "map.create(7, 3); map.set(6, 2, 7)");
    DTR_ASSERT(prv_eval_bool(tc, "map.hits(96, 8, 16, 4, 0) && map.hits(0, 0, 999, 999, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.hits(0, 0, 96, 999, 0) || map.hits(0, 0, 999, 8, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.hits(112, 0, 99, 99, 0) || map.hits(0, 12, 999, 99, 0)"));
    // and one taller than it is wide
    prv_eval_void(tc, "map.create(3, 7); map.set(2, 6, 7)");
    DTR_ASSERT(prv_eval_bool(tc, "map.hits(0, 0, 999, 999, 0) && map.hits(47, 27, 1, 1, 0)"));
    DTR_ASSERT(!prv_eval_bool(tc, "map.hits(0, 0, 32, 999, 0) || map.hits(0, 0, 999, 24, 0)"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.draw (no crash)
// ==================================================================

static void test_map_draw_no_crash(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    // Just verify it doesn't crash with valid and edge-case args
    prv_eval_void(tc, "map.draw(0, 0, 0, 0, 4, 4)");
    prv_eval_void(tc, "map.draw(0, 0, 0, 0)");

    // Invalid layer
    prv_eval_void(tc, "map.draw(0, 0, 0, 0, 4, 4, 99)");

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.data
// ==================================================================

static int32_t prv_drawn_pixels(test_ctx_t *tc, const char *code)
{
    int32_t count = 0;

    dtr_gfx_cls(tc->con.graphics, 0);
    prv_eval_void(tc, code);
    for (int32_t idx = 0; idx < TW * TH; ++idx) {
        count += tc->con.graphics->framebuffer[idx] != 0 ? 1 : 0;
    }
    return count;
}

static void test_map_draw_size_defaults_to_the_map(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);
    tc->con.cart->sprites.tile_w = 8;
    tc->con.cart->sprites.tile_h = 8;

    // 16 solid sprites for the 4x4 map's 16 tiles, which fill the screen
    DTR_ASSERT(dtr_gfx_create_sheet(tc->con.graphics, 32, 32, 8, 8));
    memset(tc->con.graphics->sheet.pixels, 5, 32 * 32);

    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(0, 0, 0, 0)"), TW * TH);
    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(0, 0, 0, 0, undefined, 1)"), 4 * 8 * 8);
    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(0, 0, 0, 0, 1)"), 4 * 8 * 8);
    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(0, 0, 0, 0, {}, Symbol())"), TW * TH);
    // None and fewer than none are sizes given, not sizes left out
    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(0, 0, 0, 0, 0, 0)"), 0);
    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(0, 0, 0, 0, -1, -1)"), 0);
    // Half a pixel or half a tile to the left is the next one
    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(0, 0, -0.5, -0.5, 1, 1)"), 7 * 7);
    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(-0.5, 0, 0, 0, 1, 1)"), 0);
    DTR_ASSERT_EQ_INT(prv_drawn_pixels(tc, "map.draw(0, -0.5, 0, 0, 1, 1)"), 0);

    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_data(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);

    DTR_ASSERT(prv_eval_bool(tc, "map.data() !== null"));
    DTR_ASSERT(prv_eval_bool(tc, "map.data().name === 'testmap'"));
    DTR_ASSERT(prv_eval_i32(tc, "map.data().width") == 4);
    DTR_ASSERT(prv_eval_i32(tc, "map.data().height") == 4);
    DTR_ASSERT(prv_eval_i32(tc, "map.data().layers.length") == 1);
    DTR_ASSERT(prv_eval_bool(tc, "map.data().layers[0].type === 'tilelayer'"));
    DTR_ASSERT(prv_eval_i32(tc, "map.data().layers[0].data.length") == 16);

    // First tile is 1
    DTR_ASSERT(prv_eval_i32(tc, "map.data().layers[0].data[0]") == 1);

    // The size of the rooms is there when the map has them, and a resize keeps it
    DTR_ASSERT(prv_eval_bool(tc, "!('roomW' in map.data()) && !('roomH' in map.data())"));
    DTR_ASSERT(dtr_map_level_set_rooms(tc->con.cart->maps[0], 10, 8));
    DTR_ASSERT(prv_eval_bool(tc, "map.data().roomW === 10 && map.data().roomH === 8"));
    DTR_ASSERT(prv_eval_bool(tc, "map.resize(9, 9) && map.data().roomW === 10"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.get / map.set with no map loaded
// ==================================================================

static void test_map_no_map_fallback(void)
{
    test_ctx_t *tc;

    tc = prv_setup(); // No map created
    prv_register(tc, dtr_map_api_register);

    // All should return undefined / 0 / empty / false without crashing
    DTR_ASSERT(prv_eval_bool(tc, "map.get(0, 0) === undefined"));
    DTR_ASSERT(prv_eval_i32(tc, "map.width()") == 0);
    DTR_ASSERT(prv_eval_i32(tc, "map.height()") == 0);
    DTR_ASSERT(prv_eval_i32(tc, "map.layers().length") == 0);
    DTR_ASSERT(prv_eval_bool(tc, "map.current() === ''"));
    DTR_ASSERT(prv_eval_bool(tc, "map.data() === null"));

    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// map.objectsWith a value, and objects without a map
// ==================================================================

static void test_map_objects_with_value(void)
{
    test_ctx_t *tc;

    tc = prv_setup_with_map();
    prv_register(tc, dtr_map_api_register);
    // The cart's context owns the props, as in a running cart
    tc->con.cart->ctx = tc->rt->ctx;

    prv_eval_void(tc, "map.addObjectLayer('objs')");
    prv_eval_void(
        tc,
        "map.addObject(1, { name: 'door', type: 'key', props: { key: 'red' } });"
        "map.addObject(1, { name: 'gate', props: { key: 'blue', hits: 3 } });"
        "map.addObject(1, { name: 'wall', props: {} });"
        "var names = (...args) => map.objectsWith(...args).map((obj) => obj.name).join()");

    // A property any object has, whatever its value, or a type of that name
    DTR_ASSERT(prv_eval_bool(tc, "names('key') === 'door,gate'"));
    // With a value, only the property counts, and it is compared as text
    DTR_ASSERT(prv_eval_bool(tc, "names('key', 'red') === 'door'"));
    DTR_ASSERT(prv_eval_bool(tc, "names('key', 'green') === ''"));
    DTR_ASSERT(prv_eval_bool(tc, "names('hits', 3) === 'gate'"));
    DTR_ASSERT(prv_eval_bool(tc, "names('hits', '3') === 'gate'"));
    // A value with no text matches nothing, and leaves no error behind
    DTR_ASSERT(prv_eval_bool(tc, "names('hits', Symbol('3')) === ''"));
    DTR_ASSERT(!JS_HasException(tc->rt->ctx));

    // The props are freed with the map, while the context is still there
    dtr_cart_free_map(tc->con.cart, 0);
    prv_teardown(tc);
    DTR_PASS();
}

static void test_map_objects_without_a_map(void)
{
    test_ctx_t *tc;

    tc = prv_setup();
    prv_register(tc, dtr_map_api_register);

    DTR_ASSERT(prv_eval_bool(tc, "map.object('hero') === undefined"));
    DTR_ASSERT(prv_eval_bool(tc, "map.object() === undefined"));
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.objects('hero').length"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.objectsIn(0, 0, 8, 8).length"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.objectsWith('key').length"), 0);
    DTR_ASSERT_EQ_INT(prv_eval_i32(tc, "map.addObject(0, { name: 'hero' })"), -1);

    prv_teardown(tc);
    DTR_PASS();
}

/** gfx.texMap: which map and layer a line is drawn from, looked up for each line */
static void test_map_lines_of_texture(void)
{
    test_ctx_t *tc = prv_setup();

    prv_register(tc, dtr_map_api_register);
    prv_register(tc, dtr_gfx_api_register);
    // Sprite n has colour n + 1 all over. A cell of a map has the sprite's number and one more
    prv_eval_void(tc,
                  "gfx.sheetCreate(32, 8, 8, 8);"
                  "for (let x = 0; x < 32; x++) for (let y = 0; y < 8; y++)"
                  "  gfx.sset(x, y, 1 + (x >> 3));"
                  "map.create(3, 1, 'one'); map.create(2, 1, 'two');"
                  "[2, 0, 3].forEach((tile, x) => map.set(x, 0, tile, 0, 0));"
                  "map.addLayer('top', 0); map.set(1, 0, 4, 1, 0);"
                  "map.set(0, 0, 1, 0, 1); map.set(1, 0, 1, 0, 1);"
                  "function row(u = 0) {"
                  "  gfx.cls(0); gfx.tline(0, 2, 5, 2, u, 3, 8, 0);"
                  "  return [0, 1, 2, 3, 4, 5].map((x) => gfx.pget(x, 2)).join('');"
                  "}");
    // The sheet until told otherwise; then the first layer of the current map
    prv_eval_void(tc, "map.load('one')");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '123412'"));
    prv_eval_void(tc, "gfx.texMap()");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '203000'"));
    DTR_ASSERT(prv_eval_bool(tc, "row(-8) === '020300'"));
    prv_eval_void(tc, "gfx.texMap(1)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '040000'"));

    // The current map is the one there is when the line is drawn, and a named one stays
    prv_eval_void(tc, "gfx.texMap(0); map.load('two')");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '110000'"));
    prv_eval_void(tc, "gfx.texMap(0, 0)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '203000'"));
    prv_eval_void(tc, "map.set(1, 0, 1, 0, 0)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '213000'"));

    // No such layer or map, or one that is gone: nothing
    DTR_ASSERT(prv_eval_bool(tc,
                             "[[9], [-1], [0, 9], [0, -1], [NaN, 5]].every((args) => {"
                             "  gfx.texMap(...args); return row() === '000000'; })"));
    prv_eval_void(tc, "gfx.texMap(1, 0); map.removeLayer(1, 0)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '000000'"));
    // A number that removes the map as it is read
    prv_eval_void(
        tc,
        "gfx.texMap(1, 0); map.addLayer('top', 0); map.set(0, 0, 4, 1, 0);"
        "gfx.cls(0);"
        "gfx.tline(0, 2, 5, 2, 0, 3, 8, { valueOf() { map.removeLayer(1, 0); return 0; } })");
    DTR_ASSERT(prv_eval_bool(tc, "gfx.pget(0, 2) === 0"));

    // Numbers that are not finite, and back to the sheet
    prv_eval_void(tc, "gfx.texMap(0, 0)");
    DTR_ASSERT(prv_eval_bool(tc, "row(NaN) === '000000' && row() === '213000'"));
    prv_eval_void(tc, "gfx.tex(8, 0, 8, 8)");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '222222'"));
    prv_eval_void(tc, "gfx.texMap(); gfx.tex()");
    DTR_ASSERT(prv_eval_bool(tc, "row() === '123412'"));
    prv_teardown(tc);
    DTR_PASS();
}

// ==================================================================
// Runner
// ==================================================================

int main(void)
{
    DTR_TEST_BEGIN("test_api_bridge_map");

    // map.get / map.set — 2 tests
    DTR_RUN_TEST(test_map_get);
    DTR_RUN_TEST(test_map_set);

    // map.width / map.height — 1 test
    DTR_RUN_TEST(test_map_width_height);

    // map.layers — 1 test
    DTR_RUN_TEST(test_map_layers);

    // map.list — 1 test
    DTR_RUN_TEST(test_map_list);

    // map.current — 1 test
    DTR_RUN_TEST(test_map_current);

    // map.load — 1 test
    DTR_RUN_TEST(test_map_load);

    // map.create — 1 test
    DTR_RUN_TEST(test_map_create);
    DTR_RUN_TEST(test_map_most_objects);
    DTR_RUN_TEST(test_map_tile_budget);

    // map.resize — 1 test
    DTR_RUN_TEST(test_map_resize);
    DTR_RUN_TEST(test_map_resize_loaded_level_keeps_cell_units);
    DTR_RUN_TEST(test_map_resize_layer_smaller_than_level);

    // map.addLayer / removeLayer / renameLayer — 3 tests
    DTR_RUN_TEST(test_map_add_layer);
    DTR_RUN_TEST(test_map_remove_layer);
    DTR_RUN_TEST(test_map_rename_layer);

    // map.layerType — 1 test
    DTR_RUN_TEST(test_map_layer_type);

    // map.addObjectLayer / layerObjects — 1 test
    DTR_RUN_TEST(test_map_add_object_layer);

    // map.addObject / removeObject / setObject — 3 tests
    DTR_RUN_TEST(test_map_add_object);
    DTR_RUN_TEST(test_map_add_object_keeps_props);
    DTR_RUN_TEST(test_map_remove_object);
    DTR_RUN_TEST(test_map_set_object);
    DTR_RUN_TEST(test_map_set_object_props);

    // map.objects / map.object — 2 tests
    DTR_RUN_TEST(test_map_objects);
    DTR_RUN_TEST(test_map_object);

    // map.objectsIn — 1 test
    DTR_RUN_TEST(test_map_objects_in);

    // map.objectsWith — 1 test
    DTR_RUN_TEST(test_map_objects_with);
    DTR_RUN_TEST(test_map_add_object_getter_removes_layer);
    DTR_RUN_TEST(test_map_add_object_getter_grows_array);
    DTR_RUN_TEST(test_map_set_object_getter_removes_layer);
    DTR_RUN_TEST(test_map_object_args_do_not_run_cart_code);
    DTR_RUN_TEST(test_map_args_that_cannot_convert_do_not_run_cart_code);
    DTR_RUN_TEST(test_map_objects_with_props_getter_removes_layer);

    // map.flag — 1 test
    DTR_RUN_TEST(test_map_flag);
    DTR_RUN_TEST(test_map_flag_layer);
    DTR_RUN_TEST(test_map_cells_round_down);
    DTR_RUN_TEST(test_map_hits);

    // map.draw — 1 test
    DTR_RUN_TEST(test_map_draw_no_crash);
    DTR_RUN_TEST(test_map_draw_size_defaults_to_the_map);

    // map.data — 1 test
    DTR_RUN_TEST(test_map_data);

    // Null-map fallback — 1 test
    DTR_RUN_TEST(test_map_no_map_fallback);
    DTR_RUN_TEST(test_map_objects_with_value);
    DTR_RUN_TEST(test_map_objects_without_a_map);
    DTR_RUN_TEST(test_map_lines_of_texture);

    DTR_TEST_END();
}
