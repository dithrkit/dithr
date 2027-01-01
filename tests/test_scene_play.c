/**
 * \file            test_scene_play.c
 * \brief           Unit tests for what a game does with a 3D scene: parts that move, cells that
 *                  change, and the questions it asks (hits, ray, pick, project)
 */

#include "scene.h"
#include "scene_json.h"
#include "test_harness.h"

#include <SDL3/SDL.h>
#include <math.h>
#include <stdio.h>
#include <string.h>

#define SIDE 64
#define PI   3.14159265f

static JSRuntime      *s_rt;
static JSContext      *s_ctx;
static dtr_graphics_t *s_gfx;
static uint16_t        s_flags[CONSOLE_MAX_SPRITES];

/** A scene of JSON, built for tiles of 8 by 8 */
static dtr_scene_t *prv_scene(const char *json)
{
    dtr_scene_t *scene = NULL;

    DTR_ASSERT(dtr_scene_json_parse(s_ctx, json, strlen(json), &scene));
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    return scene;
}

/** The next of some numbers that look random, from 0 to just under \p top */
static float prv_dice(float top)
{
    static uint32_t seed = 11;

    seed = (seed * 1664525u) + 1013904223u;
    return (float)(seed >> 12) / 1048576.0f * top;
}

static bool prv_near(float one, float two)
{
    return fabsf(one - two) < 1e-3f;
}

/**
 * Three parts with all shapes, half-size cubes and loose faces, one of them in three places, and
 * three lamps. The tiles are 1 to 7 by block: the cells of block 10 have tile 7
 */
static dtr_scene_t *prv_mixed(void)
{
    static const char head[] =
        "{\"light\":{\"sky\":20,\"sun\":120},\"blocks\":[[0,1,1,1,1,1,1],[1,2,2,2,2,2,2],"
        "[2,2,2,2,2,2,2],[3,3,3,3,3,3,3],[4,3,3,3,3,3,3],[5,4,4,4,4,4,4],[6,4,4,4,4,4,4],"
        "[7,5,5,5,5,5,5],[8,5,5,5,5,5,5],[0,7,7,7,7,7,7]],\"objects\":["
        "{\"x\":3.5,\"y\":3.5,\"z\":3.5,\"light\":200},{\"x\":9,\"y\":2,\"z\":6,\"light\":220,"
        "\"reach\":9},{\"x\":6,\"y\":4,\"z\":9,\"tile\":6,\"light\":120}],\"parts\":[";
    char  *json = SDL_malloc(16384);
    size_t len  = SDL_strlcpy(json, head, 16384);

    for (int32_t part = 0; part < 3; ++part) {
        static const char *const TAIL[3] = {
            "],\"halves\":[[2,1,2,1,0,1,1,0,1,0,1],[5,1,5,0,0,10,1,0,0,0,1]]},",
            "],\"at\":[[0,1,0],[7,1,2,1],[3,2,7,3]],\"faces\":[[6,2,0,40,8,0,0,16,48,8,8,0,16,32,"
            "8,8,8,0,24,8,0,8]]},",
            "],\"at\":[[5,1,4,2]],\"halves\":[[0,0,0,1,1,0,1,0,1,1,0]]}]}"};
        static const int32_t SIZES[3][3] = {{11, 2, 11}, {3, 2, 4}, {2, 3, 1}};
        const int32_t       *size        = SIZES[part];
        const int32_t        count       = size[0] * size[1] * size[2];

        len += (size_t)SDL_snprintf(json + len,
                                    16384 - len,
                                    "{\"name\":\"%c\",\"size\":[%d,%d,%d],\"cells\":[",
                                    (char)('a' + part),
                                    (int)size[0],
                                    (int)size[1],
                                    (int)size[2]);
        for (int32_t idx = 0; idx < count; ++idx) {
            const bool full = part == 0 && idx < 121;
            const bool some = prv_dice(1.0f) < ((part == 0) ? 0.15f : 0.6f);

            len += (size_t)SDL_snprintf(json + len,
                                        16384 - len,
                                        "%s%d",
                                        (idx > 0) ? "," : "",
                                        full ? 1 : (some ? 1 + (int)prv_dice(10.0f) : 0));
        }
        len += (size_t)SDL_snprintf(json + len, 16384 - len, "%s", TAIL[part]);
    }
    {
        dtr_scene_t *scene = prv_scene(json);

        SDL_free(json);
        return scene;
    }
}

static void prv_move(dtr_scene_t *scene, const char *name, float x, float y, float z, float turn)
{
    const float move[3] = {x, y, z};

    dtr_scene_move(scene, dtr_scene_find_part(scene, name), move, turn);
}

// ------------------------------------------------------------------
// Changes
// ------------------------------------------------------------------

/** Whether the faces and the light are as they would be from scratch */
static void prv_same_as_new(dtr_scene_t *scene)
{
    dtr_scene_stand_t *was   = scene->stands;
    const int32_t      count = scene->stand_count;
    const int32_t      faces = scene->face_count;
    uint8_t            lit[2];

    SDL_memcpy(lit, scene->objects[2].lit, sizeof(lit));
    scene->stands      = NULL;
    scene->stand_count = 0;
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    DTR_ASSERT_EQ_INT(scene->stand_count, count);
    DTR_ASSERT_EQ_INT(scene->face_count, faces);
    DTR_ASSERT(SDL_memcmp(lit, scene->objects[2].lit, sizeof(lit)) == 0);
    for (int32_t idx = 0; idx < count; ++idx) {
        const dtr_scene_stand_t *now = &scene->stands[idx];

        DTR_ASSERT_EQ_INT(now->face_count, was[idx].face_count);
        DTR_ASSERT_EQ_INT(now->block_faces, was[idx].block_faces);
        for (int32_t at = 0; at < now->face_count; ++at) {
            const dtr_scene_face_t *one = &now->faces[at];
            const dtr_scene_face_t *two = &was[idx].faces[at];

            DTR_ASSERT(SDL_memcmp(one->pos, two->pos, sizeof(one->pos)) == 0);
            DTR_ASSERT(SDL_memcmp(one->tex, two->tex, sizeof(one->tex)) == 0);
            DTR_ASSERT_EQ_INT(one->tile, two->tile);
            // The light on what is hidden waits until it is shown
            DTR_ASSERT(scene->parts[now->part].hidden ||
                       (!two->stale && SDL_memcmp(one->lit, two->lit, sizeof(one->lit)) == 0 &&
                        one->even == two->even));
        }
        DTR_FREE(was[idx].faces);
    }
    DTR_FREE(was);
}

static void test_changes(void)
{
    dtr_scene_t *scene = prv_mixed();

    for (int32_t round = 0; round < 60; ++round) {
        const int32_t count = 1 + (int32_t)prv_dice((round % 10 == 0) ? 60.0f : 6.0f);

        for (int32_t idx = 0; idx < count; ++idx) {
            const float      pos[3]  = {prv_dice(11.0f), prv_dice(5.0f), prv_dice(11.0f)};
            const float      what    = prv_dice(10.0f);
            const char      *names   = "bc";
            const char       name[2] = {names[(int32_t)prv_dice(2.0f)], '\0'};
            dtr_scene_cell_t cell    = dtr_scene_cell_at(scene, pos, (int32_t)prv_dice(4.0f) - 1);

            if (what < 6.0f) {
                (void)dtr_scene_set_cell(
                    scene, &cell, (what < 3.0f) ? 0 : (int32_t)prv_dice(11.0f));
            } else if (what < 7.5f) {
                (void)dtr_scene_set_cell_tile(scene,
                                              &cell,
                                              (uint8_t)prv_dice((float)DTR_SIDE_COUNT),
                                              (uint16_t)prv_dice(4.0f));
            } else if (what < 9.5f) {
                prv_move(scene,
                         name,
                         prv_dice(6.0f) - 3.0f,
                         prv_dice(3.0f) - 1.0f,
                         prv_dice(6.0f) - 3.0f,
                         (what < 8.5f) ? 0.0f : prv_dice(12.0f) - 6.0f);
            } else {
                dtr_scene_show(scene, dtr_scene_find_part(scene, name), prv_dice(1.0f) < 0.6f);
            }
        }
        dtr_scene_refresh(scene);
        DTR_ASSERT(!scene->stale);
        prv_same_as_new(scene);
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_change_limits(void)
{
    dtr_scene_t     *scene  = prv_mixed();
    const float      pos[3] = {0.5f, 0.5f, 0.5f};
    const float      out[3] = {0.5f, -0.5f, 0.5f};
    dtr_scene_cell_t cell   = dtr_scene_cell_at(scene, pos, -1);
    dtr_scene_cell_t none   = dtr_scene_cell_at(scene, out, -1);

    DTR_ASSERT_EQ_INT(cell.block, 1);
    DTR_ASSERT_NULL(none.stand);
    DTR_ASSERT(!dtr_scene_set_cell(scene, &cell, -1));
    DTR_ASSERT(!dtr_scene_set_cell(scene, &cell, scene->block_count));
    DTR_ASSERT(!dtr_scene_set_cell(scene, &none, 1));
    DTR_ASSERT(!dtr_scene_set_cell_tile(scene, &none, 0, 1));
    DTR_ASSERT(!dtr_scene_set_cell_tile(scene, &cell, DTR_SIDE_COUNT, 1));
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &none, 0), 0);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &cell, DTR_SIDE_COUNT), 0);

    // Other tiles on a side make other kinds of block, as many as there can be
    for (uint16_t tile = 10; scene->block_count <= DTR_SCENE_MAX_BLOCKS; ++tile) {
        cell = dtr_scene_cell_at(scene, pos, -1);
        DTR_ASSERT(
            dtr_scene_set_cell_tile(scene, &cell, (uint8_t)(tile / 4000), (uint16_t)(tile % 4000)));
    }
    cell = dtr_scene_cell_at(scene, pos, -1);
    DTR_ASSERT(!dtr_scene_set_cell_tile(scene, &cell, DTR_SIDE_TOP, 4001));
    // One there is already can still be used, and is not added again
    cell = dtr_scene_cell_at(scene, pos, -1);
    DTR_ASSERT(dtr_scene_set_cell(scene, &cell, 2));
    cell = dtr_scene_cell_at(scene, pos, -1);
    DTR_ASSERT_EQ_INT(cell.block, 2);
    DTR_ASSERT_EQ_INT(scene->block_count, DTR_SCENE_MAX_BLOCKS + 1);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Most faces there can be, and a change that would make one more */
static void test_change_at_face_limit(void)
{
    char        *json = SDL_malloc(300000);
    size_t       len;
    dtr_scene_t *scene;
    int32_t      left;

    // Cubes with nothing beside them: 6 faces each
    len = (size_t)SDL_snprintf(
        json, 300000, "{\"blocks\":[[0,1,1,1,1,1,1]],\"parts\":[{\"size\":[64,4,64],\"cells\":[");
    for (int32_t idx = 0; idx < 64 * 4 * 64; ++idx) {
        const int32_t odd = (idx % 64) + ((idx / 64) % 64) + (idx / 4096);

        len += (size_t)SDL_snprintf(
            json + len, 300000 - len, "%s%d", (idx > 0) ? "," : "", (int)(odd & 1));
    }
    (void)SDL_snprintf(json + len, 300000 - len, "]}]}");
    scene = prv_scene(json);
    SDL_free(json);
    DTR_ASSERT_EQ_INT(scene->face_count, CONSOLE_MAX_SCENE_FACES);
    for (int32_t idx = 0; idx < 200; ++idx) {
        const float      pos[3] = {prv_dice(64.0f), prv_dice(4.0f), prv_dice(64.0f)};
        dtr_scene_cell_t cell   = dtr_scene_cell_at(scene, pos, -1);

        DTR_ASSERT(dtr_scene_set_cell(scene, &cell, (cell.block == 0) ? 1 : 0));
        DTR_ASSERT(scene->face_count <= CONSOLE_MAX_SCENE_FACES);
        DTR_ASSERT_EQ_INT(scene->face_count, scene->stands[0].face_count);
    }
    dtr_scene_refresh(scene);
    DTR_ASSERT(scene->missed);
    DTR_ASSERT(scene->face_count > CONSOLE_MAX_SCENE_FACES - DTR_SCENE_MISSED_ROOM);

    // With all but the top floor gone there is room for that: what was left out is there again
    for (int32_t idx = 0; idx < 64 * 3 * 64; ++idx) {
        const float pos[3] = {
            (float)(idx % 64) + 0.5f, (float)(idx / 4096) + 0.5f, (float)((idx / 64) % 64) + 0.5f};
        dtr_scene_cell_t cell = dtr_scene_cell_at(scene, pos, -1);

        DTR_ASSERT(dtr_scene_set_cell(scene, &cell, 0));
    }
    dtr_scene_refresh(scene);
    DTR_ASSERT(!scene->missed && !scene->stale);
    left = scene->face_count;
    DTR_ASSERT(left > 11000);
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    DTR_ASSERT_EQ_INT(scene->face_count, left);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_cells(void)
{
    // A block with other tiles on each side, turned once in the file and once by the game
    dtr_scene_t *scene =
        prv_scene("{\"blocks\":[[0,1,2,3,4,5,6],[0,7,7,7,7,7,7]],\"parts\":[{\"name\":\"floor\","
                  "\"size\":[4,1,4]},{\"name\":\"box\",\"size\":[2,1,1],\"cells\":[1,0],\"at\":"
                  "[[1,0,1,1]]},{\"name\":\"half\",\"size\":[1,1,1],\"at\":[[3,0,3]],\"halves\":"
                  "[[0,0,0,1,0,0,0,0,0,0,2]]}]}");
    // The box reaches from (1, 1) to (2, 3). Its first cell is at the front
    const float      full[3]  = {1.5f, 0.5f, 2.5f};
    const float      empty[3] = {1.5f, 0.5f, 1.5f};
    const float      low[3]   = {3.2f, 0.2f, 3.2f};
    const float      high[3]  = {3.7f, 0.7f, 3.7f};
    const float      other[3] = {3.7f, 0.2f, 3.2f};
    dtr_scene_cell_t cell     = dtr_scene_cell_at(scene, full, -1);

    DTR_ASSERT_EQ_INT(cell.block, 1);
    DTR_ASSERT_EQ_INT(cell.half, -1);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &cell, DTR_SIDE_BACK), 1);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &cell, DTR_SIDE_FRONT), 2);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &cell, DTR_SIDE_TOP), 3);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &cell, DTR_SIDE_RIGHT), 5);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &cell, DTR_SIDE_LEFT), 6);
    // Where there is no block, it is the first part that is there, or the one that is asked for
    cell = dtr_scene_cell_at(scene, empty, -1);
    DTR_ASSERT_EQ_INT(cell.block, 0);
    DTR_ASSERT_EQ_INT(cell.stand->part, 0);
    cell = dtr_scene_cell_at(scene, empty, 1);
    DTR_ASSERT_EQ_INT(cell.stand->part, 1);
    DTR_ASSERT_EQ_INT(cell.pos[0], 1);
    DTR_ASSERT_NULL(dtr_scene_cell_at(scene, low, 1).stand);

    // A half turn more puts the cells in each other's places
    prv_move(scene, "box", 0.0f, 0.0f, 0.0f, PI);
    cell = dtr_scene_cell_at(scene, empty, -1);
    DTR_ASSERT_EQ_INT(cell.block, 1);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &cell, DTR_SIDE_FRONT), 1);
    DTR_ASSERT(dtr_scene_set_cell_tile(scene, &cell, DTR_SIDE_FRONT, 9));
    cell = dtr_scene_cell_at(scene, empty, -1);
    DTR_ASSERT_EQ_INT(scene->blocks[cell.block].tiles[DTR_SIDE_RIGHT], 9);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_at(scene, full, -1).block, 0);
    // What is hidden is not there, but can be asked for
    dtr_scene_show(scene, 1, false);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_at(scene, empty, -1).block, 0);
    DTR_ASSERT(dtr_scene_cell_at(scene, empty, 1).block != 0);

    // A half-size cube has a block of its own, and a tile of it changes only that
    cell = dtr_scene_cell_at(scene, low, -1);
    DTR_ASSERT_EQ_INT(cell.block, 1);
    DTR_ASSERT_EQ_INT(cell.half, 0);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_at(scene, other, 2).block, 0);
    DTR_ASSERT(dtr_scene_set_cell_tile(scene, &cell, DTR_SIDE_TOP, 8));
    cell = dtr_scene_cell_at(scene, low, -1);
    DTR_ASSERT_EQ_INT(dtr_scene_cell_tile(scene, &cell, DTR_SIDE_TOP), 8);
    cell = dtr_scene_cell_at(scene, high, -1);
    DTR_ASSERT_EQ_INT(cell.block, 2);
    DTR_ASSERT_EQ_INT(cell.half, 7);
    // A block takes the place of all eight
    DTR_ASSERT(dtr_scene_set_cell(scene, &cell, 1));
    cell = dtr_scene_cell_at(scene, other, 2);
    DTR_ASSERT_EQ_INT(cell.block, 1);
    DTR_ASSERT_EQ_INT(cell.half, -1);
    DTR_ASSERT_EQ_INT(dtr_scene_find_part(scene, "attic"), -1);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Drawing what is moved
// ------------------------------------------------------------------

/** A sheet of 64 tiles: each in one colour, but the eighth is see-through at its top */
static void prv_sheet(void)
{
    DTR_ASSERT(dtr_gfx_create_sheet(s_gfx, 64, 64, 8, 8));
    for (int32_t idx = 0; idx < 64 * 64; ++idx) {
        const int32_t tile = ((idx / 512) * 8) + ((idx % 64) / 8);

        s_gfx->sheet.pixels[idx] = (uint8_t)((tile == 6 && (idx / 64) % 8 < 4) ? 0 : tile + 10);
    }
}

static dtr_scene_view_t *prv_picture(const dtr_scene_t *scene, const double pos[3], double yaw)
{
    dtr_scene_view_t *view = dtr_scene_look(NULL, s_gfx, pos, yaw, -0.5, 1.0);

    DTR_ASSERT_NOT_NULL(view);
    dtr_gfx_cls(s_gfx, 1);
    dtr_scene_draw(scene, view, s_gfx);
    return view;
}

/** A part the game moves by whole cells and quarter turns is as one the file puts there */
static void test_move_as_placed(void)
{
    static uint8_t table[64 * CONSOLE_PALETTE_SIZE];
    static uint8_t first[SIDE * SIDE];
    const double   pos[3] = {5.3, 6.1, 13.7};

    for (int32_t idx = 0; idx < 64 * CONSOLE_PALETTE_SIZE; ++idx) {
        table[idx] =
            (uint8_t)((idx / CONSOLE_PALETTE_SIZE) + (((idx % CONSOLE_PALETTE_SIZE) & 3) * 64));
    }
    DTR_ASSERT(dtr_gfx_shades(s_gfx, table, 64, 1, false));
    for (int32_t turn = 0; turn < 4; ++turn) {
        int32_t other = 0;

        for (int32_t moved = 0; moved < 2; ++moved) {
            char              json[1024];
            dtr_scene_t      *scene;
            dtr_scene_view_t *view;

            (void)SDL_snprintf(
                json,
                sizeof(json),
                "{\"blocks\":[[0,1,2,3,4,5,6],[1,1,2,3,4,5,6],[5,1,2,3,4,5,6]],"
                "\"objects\":[{\"x\":2,\"y\":4,\"z\":7,\"light\":200,\"reach\":12}],"
                "\"parts\":[{\"size\":[9,1,9],\"cells\":[%s]},{\"name\":\"it\",\"size\":[3,2,3],"
                "\"cells\":[1,1,2,0,3,0,1,0,0,3,0,0,0,1,0,2,0,0],\"at\":[[%d,1,%d,%d]],"
                "\"faces\":[[7,2,0,40,8,0,0,16,40,8,8,0,16,24,8,8,8,0,24,8,0,8]]}]}",
                "1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,"
                "1,1,"
                "1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1",
                moved ? 1 : 4,
                moved ? 0 : 5,
                moved ? 0 : (int)turn);
            scene = prv_scene(json);
            if (moved) {
                prv_move(scene, "it", 3.0f, 0.0f, 5.0f, (float)turn * PI * 0.5f);
                dtr_scene_refresh(scene);
            }
            view = prv_picture(scene, pos, 0.1);
            for (int32_t idx = 0; idx < SIDE * SIDE; ++idx) {
                if (!moved) {
                    first[idx] = s_gfx->framebuffer[idx];
                } else {
                    other += (first[idx] != s_gfx->framebuffer[idx]) ? 1 : 0;
                }
            }
            dtr_scene_view_destroy(view);
            dtr_scene_destroy(scene, s_ctx);
        }
        // Rounding may put the edge of a face on the next pixel
        DTR_ASSERT(other < 12);
    }
    dtr_gfx_shades_reset(s_gfx);
    DTR_PASS();
}

static void test_show(void)
{
    const double      pos[3] = {2.5, 3.0, 6.0};
    dtr_scene_view_t *view;
    dtr_scene_t      *scene =
        prv_scene("{\"blocks\":[[0,1,1,1,1,1,1],[0,2,2,2,2,2,2]],\"parts\":[{\"size\":[5,3,1],"
                  "\"cells\":[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]},{\"name\":\"door\",\"size\":[3,3,1],"
                  "\"cells\":[2,2,2,2,2,2,2,2,2],\"at\":[[1,0,2]]}]}");
    const int32_t mid = (SIDE * SIDE / 2) + (SIDE / 2);

    view = prv_picture(scene, pos, 0.0);
    DTR_ASSERT_EQ_INT(s_gfx->framebuffer[mid], 11);
    dtr_scene_view_destroy(view);
    dtr_scene_show(scene, 1, false);
    dtr_scene_show(scene, 1, false);
    view = prv_picture(scene, pos, 0.0);
    DTR_ASSERT_EQ_INT(s_gfx->framebuffer[mid], 10);
    dtr_scene_view_destroy(view);
    dtr_scene_show(scene, 1, true);
    // Half a turn about its end: the door is beside where it was
    scene->parts[1].pivot[0] = 0.0f;
    prv_move(scene, "door", -1.0f, 0.0f, 0.0f, PI);
    view = prv_picture(scene, pos, 0.0);
    DTR_ASSERT_EQ_INT(s_gfx->framebuffer[mid], 10);
    dtr_scene_view_destroy(view);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Boxes
// ------------------------------------------------------------------

/** Whether a point is in a shape in the cell at 0, 0, 0 */
static bool prv_inside(int32_t shape, float x, float y, float z)
{
    const bool cell = x > 0.0f && y > 0.0f && z > 0.0f && x < 1.0f && y < 1.0f && z < 1.0f;

    switch (shape) {
        case DTR_SHAPE_SLOPE_RIGHT:
            return cell && y < x;
        case DTR_SHAPE_SLOPE_LEFT:
            return cell && y < 1.0f - x;
        case DTR_SHAPE_SLOPE_FRONT:
            return cell && y < z;
        case DTR_SHAPE_SLOPE_BACK:
            return cell && y < 1.0f - z;
        case DTR_SHAPE_CUT_RIGHT_FRONT:
            return cell && x + z < 1.0f;
        case DTR_SHAPE_CUT_LEFT_FRONT:
            return cell && z < x;
        case DTR_SHAPE_CUT_RIGHT_BACK:
            return cell && x < z;
        case DTR_SHAPE_CUT_LEFT_BACK:
            return cell && x + z > 1.0f;
        default:
            return cell;
    }
}

/** Boxes of all sizes against each shape: the same as trying many points of the box */
static void prv_try_boxes(dtr_scene_t *scene, int32_t shape, float turn)
{
    const int32_t steps = 12;
    int32_t       hits  = 0;

    for (int32_t idx = 0; idx < 400; ++idx) {
        const float mid[3]  = {prv_dice(3.0f) - 1.0f, prv_dice(3.0f) - 1.0f, prv_dice(3.0f) - 1.0f};
        const float size[3] = {prv_dice(1.2f), prv_dice(1.2f), prv_dice(1.2f)};
        const bool  hit     = dtr_scene_hits(scene, mid, size, s_flags, 1);
        bool        in_it   = false;
        bool        round_it = false;

        for (int32_t at = 0; at < steps * steps * steps; ++at) {
            const float part[3] = {((float)(at % steps) / (float)(steps - 1)) - 0.5f,
                                   ((float)((at / steps) % steps) / (float)(steps - 1)) - 0.5f,
                                   ((float)(at / (steps * steps)) / (float)(steps - 1)) - 0.5f};

            for (int32_t wide = 0; wide < 2; ++wide) {
                const float more = (wide == 0) ? 0.0f : 0.16f;
                const float x    = mid[0] + (part[0] * (size[0] + more)) - 0.5f;
                const float y    = mid[1] + (part[1] * (size[1] + more));
                const float z    = mid[2] + (part[2] * (size[2] + more)) - 0.5f;
                // Turned back about the middle of the cell
                const bool inside = prv_inside(shape,
                                               (x * cosf(turn)) - (z * sinf(turn)) + 0.5f,
                                               y,
                                               (z * cosf(turn)) + (x * sinf(turn)) + 0.5f);

                in_it    = in_it || (inside && wide == 0);
                round_it = round_it || inside;
            }
        }
        // One of its points is in the shape; or one just round it is, if it only touches a corner
        DTR_ASSERT(hit || !in_it);
        DTR_ASSERT(!hit || round_it);
        hits += hit ? 1 : 0;
    }
    DTR_ASSERT(hits > 20 && hits < 300);
}

static void test_hits_shapes(void)
{
    for (int32_t shape = 0; shape < DTR_SHAPE_COUNT; ++shape) {
        char         json[200];
        dtr_scene_t *scene;

        (void)SDL_snprintf(json,
                           sizeof(json),
                           "{\"blocks\":[[%d,1,1,1,1,1,1]],\"parts\":[{\"name\":\"it\",\"size\":"
                           "[1,1,1],\"cells\":[1]}]}",
                           (int)shape);
        scene = prv_scene(json);
        prv_try_boxes(scene, shape, 0.0f);
        prv_move(scene, "it", 0.0f, 0.0f, 0.0f, 0.7f);
        prv_try_boxes(scene, shape, 0.7f);
        prv_move(scene, "it", 0.0f, 0.0f, 0.0f, 3.5f);
        prv_try_boxes(scene, shape, 3.5f);
        dtr_scene_destroy(scene, s_ctx);
    }
    DTR_PASS();
}

static bool prv_hits(const dtr_scene_t *scene, float x, float y, float z, float size, uint16_t mask)
{
    const float mid[3]  = {x, y, z};
    const float wide[3] = {size, size, size};

    return dtr_scene_hits(scene, mid, wide, s_flags, mask);
}

static void test_hits(void)
{
    // A slope high on the right, turned to be high at the back; half-size cubes; a loose face
    dtr_scene_t *scene = prv_scene(
        "{\"blocks\":[[1,1,1,1,1,1,1],[0,1,2,1,1,1,1],[0,3,3,3,3,3,3]],\"parts\":["
        "{\"size\":[1,1,1],\"cells\":[1],\"at\":[[0,0,0,1]]},"
        "{\"name\":\"h\",\"size\":[1,1,1],\"at\":[[2,0,0,1]],\"halves\":"
        "[[0,0,0,0,3,0,0,2,0,0,0]]},"
        "{\"size\":[1,1,1],\"at\":[[5,0,0]],\"faces\":[[1,1,0,16,8,0,0,16,16,8,8,0,16,0,8,"
        "8,8,0,0,8,0,8]]}]}");

    DTR_ASSERT(prv_hits(scene, 0.5f, 0.8f, 0.1f, 0.0f, 1));
    DTR_ASSERT(!prv_hits(scene, 0.5f, 0.8f, 0.9f, 0.0f, 1));
    // Block 2 has the flag on one of its tiles, block 3 on none
    DTR_ASSERT(prv_hits(scene, 2.25f, 0.75f, 0.75f, 0.1f, 2));
    DTR_ASSERT(!prv_hits(scene, 2.25f, 0.25f, 0.25f, 0.1f, 2));
    DTR_ASSERT(prv_hits(scene, 2.25f, 0.25f, 0.25f, 0.1f, 4));
    DTR_ASSERT(!prv_hits(scene, 2.25f, 0.25f, 0.75f, 0.1f, 7));
    DTR_ASSERT(!prv_hits(scene, 2.25f, 0.75f, 0.75f, 0.1f, 0));
    // What stands against something does not touch it, also where that is not a round number
    DTR_ASSERT(!prv_hits(scene, 2.25f, 1.05f, 0.75f, 0.1f, 2));
    DTR_ASSERT(prv_hits(scene, 2.25f, 1.049f, 0.75f, 0.1f, 2));
    DTR_ASSERT(prv_hits(scene, 5.5f, 0.5f, 0.54f, 0.1f, 1));
    DTR_ASSERT(!prv_hits(scene, 5.5f, 0.5f, 0.56f, 0.1f, 1));
    DTR_ASSERT(!prv_hits(scene, 6.1f, 0.5f, 0.5f, 0.1f, 1));
    DTR_ASSERT(prv_hits(scene, 0.0f, 0.0f, 0.0f, 1e5f, 1));
    DTR_ASSERT(!prv_hits(scene, -9e4f, 0.0f, 9e4f, 1.0f, 1));
    // Moved away, and hidden
    prv_move(scene, "h", 0.0f, 0.3f, 0.0f, 0.0f);
    DTR_ASSERT(!prv_hits(scene, 2.25f, 0.75f, 0.75f, 0.0f, 2));
    DTR_ASSERT(prv_hits(scene, 2.25f, 1.25f, 0.75f, 0.0f, 2));
    dtr_scene_show(scene, 1, false);
    DTR_ASSERT(!prv_hits(scene, 2.25f, 1.25f, 0.75f, 0.0f, 2));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Lines
// ------------------------------------------------------------------

static void test_ray(void)
{
    static const float OUT[DTR_SIDE_COUNT][3] = {
        {1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}};
    dtr_scene_through_t all   = {0};
    dtr_scene_through_t some  = {s_flags, 64, NULL};
    dtr_scene_t        *scene = prv_scene(
        "{\"blocks\":[[0,1,2,3,4,5,6],[0,3,3,3,3,3,3]],\"parts\":[{\"name\":\"one\",\"size\":"
        "[1,1,1],\"cells\":[1],\"at\":[[2,2,2]]},{\"name\":\"wall\",\"size\":[1,5,5],\"at\":"
        "[[8,0,0]],\"faces\":[[8,2,8,80,0,0,0,8,80,80,8,0,8,0,80,8,8,8,0,0,0,8]]},"
        "{\"name\":\"small\",\"size\":[1,1,1],\"at\":[[2,2,5]],\"halves\":"
        "[[0,0,0,0,0,0,0,0,0,2,0]]}]}");
    dtr_scene_hit_t hit;

    for (uint8_t side = 0; side < DTR_SIDE_COUNT; ++side) {
        for (uint32_t turns = 0; turns < 4; ++turns) {
            const float from[3] = {2.4f + (OUT[side][0] * 1.5f),
                                   2.4f + (OUT[side][1] * 1.5f),
                                   2.4f + (OUT[side][2] * 1.5f)};
            const float way[3] = {-OUT[side][0] * 0.5f, -OUT[side][1] * 0.5f, -OUT[side][2] * 0.5f};

            prv_move(scene, "one", 0.0f, 0.0f, 0.0f, (float)turns * PI * 0.5f);
            DTR_ASSERT(dtr_scene_ray(scene, from, way, 0.0f, 9.0f, &all, &hit));
            DTR_ASSERT_EQ_INT(hit.side, side);
            DTR_ASSERT_EQ_INT(dtr_scene_turn_side((uint8_t)(hit.face->tile - 1), turns), side);
            for (int32_t axis = 0; axis < 3; ++axis) {
                DTR_ASSERT(prv_near(hit.normal[axis], OUT[side][axis]));
                DTR_ASSERT(prv_near(hit.cell[axis], 2.5f));
                DTR_ASSERT(prv_near(hit.pos[axis], from[axis] + (way[axis] * hit.dist)));
            }
            // Not before it, not after it, and not from inside
            DTR_ASSERT(!dtr_scene_ray(scene, from, way, 0.0f, hit.dist - 0.01f, &all, &hit));
            DTR_ASSERT(!dtr_scene_ray(
                scene, (const float[3]){2.4f, 2.4f, 2.4f}, way, 0.0f, 2.0f, &all, &hit));
        }
    }
    {
        const float from[3]  = {1.0f, 2.4f, 2.5f};
        const float right[3] = {1.0f, 0.0f, 0.0f};
        const float past[3]  = {12.0f, 2.4f, 2.5f};
        const float left[3]  = {-1.0f, 0.0f, 0.0f};
        const float above[3] = {2.3f, 9.0f, 5.7f};
        const float down[3]  = {0.0f, -1.0f, 0.0f};

        // Only what has the flag: through the cube, to nothing. Then past it, to the thin wall
        DTR_ASSERT(!dtr_scene_ray(scene, from, right, 0.0f, 100.0f, &some, &hit));
        some.mask = 128;
        DTR_ASSERT(dtr_scene_ray(scene, from, right, 0.0f, 100.0f, &some, &hit));
        DTR_ASSERT(prv_near(hit.dist, 7.5f) && prv_near(hit.normal[0], -1.0f));
        DTR_ASSERT_EQ_INT(hit.side, DTR_SIDE_COUNT);
        DTR_ASSERT(prv_near(hit.cell[0], 8.5f) && prv_near(hit.cell[1], 2.4f));
        DTR_ASSERT(dtr_scene_ray(scene, past, left, 0.0f, 100.0f, &all, &hit));
        DTR_ASSERT(prv_near(hit.dist, 3.5f) && prv_near(hit.normal[0], 1.0f));
        // A half-size cube says where it is, not its cell
        DTR_ASSERT(dtr_scene_ray(scene, above, down, 0.0f, 100.0f, &all, &hit));
        DTR_ASSERT(prv_near(hit.pos[1], 3.0f) && prv_near(hit.cell[0], 2.25f) &&
                   prv_near(hit.cell[1], 2.75f) && prv_near(hit.cell[2], 5.75f));
        dtr_scene_show(scene, 2, false);
        DTR_ASSERT(!dtr_scene_ray(scene, above, down, 0.0f, 100.0f, &all, &hit));
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** What is picked at a pixel is what is drawn there, and is there on the screen */
static void test_pick(void)
{
    dtr_scene_t *scene = prv_mixed();
    int32_t      other = 0;
    int32_t      met   = 0;

    scene->objects[2].tile = 0; // A picture is not picked
    for (int32_t round = 0; round < 12; ++round) {
        const double      yaw    = (double)round * 0.55;
        const double      pos[3] = {5.5 + (sin(yaw) * 9.0), 7.2, 5.5 + (cos(yaw) * 9.0)};
        dtr_scene_view_t *view;

        if (round > 3) {
            prv_move(scene, "b", 0.3f, prv_dice(1.0f), 0.2f, prv_dice(6.0f));
            prv_move(scene, "c", 0.0f, 0.5f, 0.0f, (float)round);
            dtr_scene_refresh(scene);
        }
        view = prv_picture(scene, pos, yaw);
        for (int32_t idx = 0; idx < SIDE * SIDE; ++idx) {
            const uint8_t   drawn = s_gfx->framebuffer[idx];
            const int32_t   x     = idx % SIDE;
            const int32_t   y     = idx / SIDE;
            dtr_scene_hit_t hit;

            if (!dtr_scene_pick(scene, view, s_gfx, x, y, &hit)) {
                other += (drawn != 1) ? 1 : 0;
                continue;
            }
            other += (drawn != hit.face->tile + 9) ? 1 : 0;
            ++met;
            {
                float out[3];

                DTR_ASSERT(dtr_scene_project(view, hit.pos, out));
                DTR_ASSERT(fabsf(out[0] - (float)x - 0.5f) < 0.02f);
                DTR_ASSERT(fabsf(out[1] - (float)y - 0.5f) < 0.02f);
                DTR_ASSERT(prv_near(out[2] * hit.dist, (float)SIDE));
            }
        }
        {
            dtr_scene_hit_t hit;

            DTR_ASSERT(!dtr_scene_pick(scene, view, s_gfx, -1, 5, &hit));
            DTR_ASSERT(!dtr_scene_pick(scene, view, s_gfx, 5, SIDE, &hit));
        }
        dtr_scene_view_destroy(view);
    }
    // Along the edge of a face, rounding can choose the one beside it
    DTR_ASSERT(met > 20000);
    DTR_ASSERT(other * 200 < met);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** A loose face that lies on a wall hides all of the wall that is behind it, from anywhere */
static void test_face_on_wall(void)
{
    static uint8_t alone[SIDE * SIDE];
    dtr_scene_t   *scene = prv_scene(
        "{\"blocks\":[[0,1,1,1,1,1,1]],\"parts\":[{\"name\":\"wall\",\"size\":[7,5,1],\"cells\":"
        "[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1]},"
        "{\"name\":\"banner\",\"size\":[1,1,1],\"faces\":[[2,2,20,70,16,0,0,90,70,16,8,0,90,10,16,"
        "8,"
        "8,20,10,16,0,8]]}]}");
    int32_t seen = 0;

    for (int32_t idx = 0; idx < 300; ++idx) {
        const double      pos[3] = {((double)prv_dice(20.0f)) - 6.5,
                                    (double)prv_dice(9.0f) - 1.0,
                                    (double)prv_dice(20.0f) + 1.3};
        const double      yaw    = atan2(pos[0] - 3.5, pos[2] - 1.0);
        dtr_scene_view_t *view   = NULL;

        for (int32_t both = 0; both < 2; ++both) {
            dtr_scene_show(scene, 0, both == 1);
            view = dtr_scene_look(view, s_gfx, pos, yaw, 0.0, 1.0);
            dtr_gfx_cls(s_gfx, 1);
            dtr_scene_draw(scene, view, s_gfx);
            if (both == 0) {
                SDL_memcpy(alone, s_gfx->framebuffer, sizeof(alone));
            }
        }
        for (int32_t at = 0; at < SIDE * SIDE; ++at) {
            dtr_scene_hit_t hit;

            if (alone[at] != 11) {
                continue;
            }
            ++seen;
            DTR_ASSERT_EQ_INT(s_gfx->framebuffer[at], 11);
            if (at % 7 == 0 && at >= SIDE && at < SIDE * (SIDE - 1) &&
                dtr_scene_pick(scene, view, s_gfx, at % SIDE, at / SIDE, &hit)) {
                // Right at its edge the line can go past it
                DTR_ASSERT(hit.stand->part == 1 || alone[at - 1] != 11 || alone[at + 1] != 11 ||
                           alone[at - SIDE] != 11 || alone[at + SIDE] != 11);
            }
        }
        dtr_scene_view_destroy(view);
    }
    DTR_ASSERT(seen > 50000);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** A face with a tile that is not all in the sheet is not drawn, so it is not picked either */
static void test_pick_past_sheet(void)
{
    const double pos[3] = {0.5, 0.5, 3.0};
    dtr_scene_t *scene  = prv_scene(
        "{\"parts\":[{\"size\":[1,1,1],\"faces\":[[8,1,0,16,0,0,0,16,16,0,16,0,16,0,0,16,8,0,0,0,0,"
        "8]]}]}");
    dtr_scene_view_t *view = dtr_scene_look(NULL, s_gfx, pos, 0.0, 0.0, 1.0);
    dtr_scene_hit_t   hit;

    DTR_ASSERT_NOT_NULL(view);
    dtr_gfx_cls(s_gfx, 1);
    dtr_scene_draw(scene, view, s_gfx);
    DTR_ASSERT_EQ_INT(s_gfx->framebuffer[(SIDE * SIDE / 2) + (SIDE / 2)], 1);
    DTR_ASSERT(!dtr_scene_pick(scene, view, s_gfx, SIDE / 2, SIDE / 2, &hit));
    dtr_scene_view_destroy(view);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_project(void)
{
    const double      pos[3]   = {1.0, 2.0, 3.0};
    const float       ahead[3] = {1.0f, 2.0f, -1.0f};
    const float       aside[3] = {2.0f, 3.0f, -1.0f};
    const float       after[3] = {1.0f, 2.0f, 4.0f};
    dtr_scene_view_t *view     = dtr_scene_look(NULL, s_gfx, pos, 0.0, 0.0, 2.0);
    float             out[3];

    DTR_ASSERT_NOT_NULL(view);
    DTR_ASSERT(dtr_scene_project(view, ahead, out));
    DTR_ASSERT(prv_near(out[0], 32.0f) && prv_near(out[1], 32.0f) && prv_near(out[2], 32.0f));
    DTR_ASSERT(dtr_scene_project(view, aside, out));
    DTR_ASSERT(prv_near(out[0], 64.0f) && prv_near(out[1], 0.0f));
    DTR_ASSERT(!dtr_scene_project(view, after, out));
    DTR_ASSERT(!dtr_scene_project(view, view->eye, out));
    dtr_scene_view_destroy(view);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("scene_play");
    s_rt = JS_NewRuntime();
    JS_SetMaxStackSize(s_rt, 0); // The sanitizers make the frames of the parser larger
    s_ctx = JS_NewContext(s_rt);
    s_gfx = dtr_gfx_create(SIDE, SIDE);
    DTR_ASSERT_NOT_NULL(s_gfx);
    prv_sheet();
    // The first tile has flag 0, the second flag 1 and so on
    for (int32_t idx = 0; idx < 8; ++idx) {
        s_flags[idx] = (uint16_t)(1u << (uint32_t)idx);
    }

    DTR_RUN_TEST(test_changes);
    DTR_RUN_TEST(test_change_limits);
    DTR_RUN_TEST(test_change_at_face_limit);
    DTR_RUN_TEST(test_cells);
    DTR_RUN_TEST(test_move_as_placed);
    DTR_RUN_TEST(test_show);
    DTR_RUN_TEST(test_hits_shapes);
    DTR_RUN_TEST(test_hits);
    DTR_RUN_TEST(test_ray);
    DTR_RUN_TEST(test_pick);
    DTR_RUN_TEST(test_face_on_wall);
    DTR_RUN_TEST(test_pick_past_sheet);
    DTR_RUN_TEST(test_project);

    dtr_gfx_destroy(s_gfx);
    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    DTR_TEST_END();
}
