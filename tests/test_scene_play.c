/**
 * \file            test_scene_play.c
 * \brief           Unit tests for what a game does with a 3D scene: parts that move, cells that
 *                  change, and the questions it asks (hits, ray, pick, project). Walking,
 *                  objects that change, and shadows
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

/** What the next of prv_dice is made from: each test sets it, and gets the same numbers always */
static uint32_t s_seed;

/** The next of some numbers that look random, from 0 to just under \p top */
static float prv_dice(float top)
{
    s_seed = (s_seed * 1664525u) + 1013904223u;
    return (float)(s_seed >> 12) / 1048576.0f * top;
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
    dtr_scene_stand_t *was    = scene->stands;
    const int32_t      count  = scene->stand_count;
    const int32_t      faces  = scene->face_count;
    const bool         sign   = scene->object_count > 2;
    uint8_t            lit[2] = {0, 0};

    if (sign) {
        SDL_memcpy(lit, scene->objects[2].lit, sizeof(lit));
    }
    scene->stands      = NULL;
    scene->stand_count = 0;
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    DTR_ASSERT_EQ_INT(scene->stand_count, count);
    DTR_ASSERT_EQ_INT(scene->face_count, faces);
    DTR_ASSERT(!sign || SDL_memcmp(lit, scene->objects[2].lit, sizeof(lit)) == 0);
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

/** Loose faces that come and go one after another are as those of a file that has them */
static void test_change_quads(void)
{
    dtr_scene_t      *scene = prv_mixed();
    dtr_scene_part_t *parts = scene->parts;
    dtr_scene_quad_t  quads[3];
    dtr_scene_quad_t *many;
    int32_t           total;
    uint8_t           lit[DTR_SCENE_POINTS * DTR_SCENE_POINTS][2];

    SDL_zeroa(quads);
    for (int32_t round = 0; round < 60; ++round) {
        const int32_t part  = (int32_t)prv_dice(3.0f);
        const int32_t first = (int32_t)prv_dice((float)parts[part].quad_count + 1.0f);
        const int32_t less  = (int32_t)prv_dice((float)(parts[part].quad_count - first) + 1.0f);
        const int32_t count = (int32_t)prv_dice(4.0f);
        const int32_t had   = parts[part].quad_count;

        for (int32_t idx = 0; idx < count; ++idx) {
            const int32_t x    = (int32_t)prv_dice(48.0f);
            const int32_t y    = (int32_t)prv_dice(48.0f);
            const int32_t z    = (int32_t)prv_dice(48.0f);
            const int32_t slip = (int32_t)prv_dice(3.0f); // Of two slants, unless it is 0
            const int32_t num[DTR_SCENE_QUAD_NUMBERS] = {6, 2, x, y + 16, z, 0, 0, x + 16,   y + 16,
                                                         z, 8, 0, x + 16, y, z, 8, 8 - slip, x,
                                                         y, z, 0, 8};
            int32_t       back[DTR_SCENE_QUAD_NUMBERS];

            DTR_ASSERT(dtr_scene_quad_read(num, &quads[idx]));
            dtr_scene_quad_numbers(&quads[idx], back);
            DTR_ASSERT(SDL_memcmp(num, back, sizeof(num)) == 0);
        }
        DTR_ASSERT(dtr_scene_change_quads(scene, part, first, less, quads, count));
        DTR_ASSERT(scene->built);
        DTR_ASSERT_EQ_INT(parts[part].quad_count, had - less + count);
        if (round % 4 == 0) {
            prv_move(scene, "b", prv_dice(3.0f), 0.0f, prv_dice(3.0f), prv_dice(6.0f));
        }
        dtr_scene_refresh(scene);
        for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
            const dtr_scene_stand_t *stand = &scene->stands[idx];
            int32_t                  last  = -1;

            // Each has the number of its own, which both halves of one with two slants have
            for (int32_t at = stand->block_faces; at < stand->face_count; ++at) {
                DTR_ASSERT(stand->faces[at].cell[0] == last ||
                           stand->faces[at].cell[0] == last + 1);
                last = stand->faces[at].cell[0];
            }
            DTR_ASSERT_EQ_INT(last, parts[stand->part].quad_count - 1);
        }
        prv_same_as_new(scene);
    }

    // The light on the others is not worked out again
    DTR_ASSERT(dtr_scene_change_quads(scene, 0, 0, parts[0].quad_count, quads, 1));
    dtr_scene_refresh(scene);
    {
        dtr_scene_face_t *face = &scene->stands[0].faces[scene->stands[0].block_faces];

        face->lit[0][0] = 77;
        SDL_memcpy(lit, face->lit, sizeof(lit));
        DTR_ASSERT(dtr_scene_change_quads(scene, 0, 1, 0, quads, 1));
        dtr_scene_refresh(scene);
        face = &scene->stands[0].faces[scene->stands[0].block_faces];
        DTR_ASSERT(SDL_memcmp(lit, face->lit, sizeof(lit)) == 0);
    }

    // What can't be leaves all as it is
    total = parts[0].quad_count;
    DTR_ASSERT(!dtr_scene_change_quads(scene, -1, 0, 0, quads, 1));
    DTR_ASSERT(!dtr_scene_change_quads(scene, 3, 0, 0, quads, 1));
    DTR_ASSERT(!dtr_scene_change_quads(scene, 0, total + 1, 0, quads, 1));
    DTR_ASSERT(!dtr_scene_change_quads(scene, 0, 0, total + 1, quads, 1));
    DTR_ASSERT(!dtr_scene_change_quads(scene, 0, 0, -1, quads, 1));
    DTR_ASSERT(!dtr_scene_change_quads(scene, 0, 0, 0, quads, -1));
    DTR_ASSERT_EQ_INT(parts[0].quad_count, total);

    // As many as there may be, which are more than can show here, and then none
    many = SDL_malloc((size_t)CONSOLE_MAX_SCENE_FACES * sizeof(*many));
    for (int32_t idx = 0; idx < CONSOLE_MAX_SCENE_FACES; ++idx) {
        many[idx] = quads[0];
    }
    DTR_ASSERT(!dtr_scene_change_quads(scene, 0, total, 0, many, CONSOLE_MAX_SCENE_FACES));
    DTR_ASSERT(dtr_scene_change_quads(scene, 0, 0, total, many, CONSOLE_MAX_SCENE_FACES));
    DTR_ASSERT_EQ_INT(scene->face_count, CONSOLE_MAX_SCENE_FACES);
    DTR_ASSERT(scene->missed);
    DTR_ASSERT(dtr_scene_change_quads(scene, 0, 0, CONSOLE_MAX_SCENE_FACES, NULL, 0));
    dtr_scene_refresh(scene);
    DTR_ASSERT(!scene->missed);
    prv_same_as_new(scene);
    SDL_free(many);

    // One that is not built is when it is next asked for
    dtr_scene_unbuild(scene);
    DTR_ASSERT(dtr_scene_change_quads(scene, 0, 0, 0, quads, 2));
    DTR_ASSERT(!scene->built);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** What is over a cut has no faces and no shadow, and what is under it shows its top */
static void test_cut(void)
{
    static const char column[] =
        "{\"light\":{\"sky\":20,\"sun\":120,\"sunPitch\":80},\"blocks\":[[0,1,1,1,1,1,1]],"
        "\"parts\":[{\"name\":\"a\",\"size\":[3,%d,1],\"at\":[[0,1,0]],\"cells\":[1,1,1,1,0,0%s]%s}"
        "]}";
    static const char faces[] = ",\"faces\":[[6,2,0,40,8,0,0,16,40,8,8,0,16,25,8,8,8,0,25,8,0,8],"
                                "[6,2,0,40,8,0,0,16,40,8,8,0,16,24,8,8,8,0,24,8,0,8]]";
    char              json[512];
    dtr_scene_t      *scene;
    dtr_scene_t      *less;

    // Three high, standing at 1, with a roof over an empty cell: cut at 3 it is as one of two high
    SDL_snprintf(json, sizeof(json), column, 3, ",1,1,1", faces);
    scene = prv_scene(json);
    SDL_snprintf(json, sizeof(json), column, 2, "", "");
    less = prv_scene(json);
    dtr_scene_cut(scene, true, 3);
    dtr_scene_refresh(scene);
    // Of the loose faces the one that is over half a cell up in the lower cells goes too
    DTR_ASSERT_EQ_INT(scene->stands[0].block_faces, less->stands[0].face_count);
    DTR_ASSERT_EQ_INT(scene->stands[0].face_count, scene->stands[0].block_faces + 1);
    DTR_ASSERT_EQ_INT(scene->stands[0].faces[scene->stands[0].block_faces].cell[0], 1);
    for (int32_t idx = 0; idx < scene->stands[0].block_faces; ++idx) {
        const dtr_scene_face_t *one = &scene->stands[0].faces[idx];
        const dtr_scene_face_t *two = &less->stands[0].faces[idx];

        DTR_ASSERT(SDL_memcmp(one->pos, two->pos, sizeof(one->pos)) == 0);
        DTR_ASSERT(SDL_memcmp(one->lit, two->lit, sizeof(one->lit)) == 0);
    }
    // It takes up as much as before, and its blocks are in their cells
    DTR_ASSERT_EQ_INT((int32_t)scene->stands[0].high[1], 4);
    DTR_ASSERT_EQ_INT(dtr_scene_part_cell(&scene->parts[0], 1, 2, 0), 1);
    dtr_scene_cut(scene, false, 0);
    dtr_scene_refresh(scene);
    DTR_ASSERT(scene->stands[0].face_count > less->stands[0].face_count + 2);
    prv_same_as_new(scene);
    // Lower than all of it, and higher
    dtr_scene_cut(scene, true, INT32_MIN);
    DTR_ASSERT_EQ_INT(scene->face_count, 0);
    dtr_scene_cut(scene, true, INT32_MAX);
    dtr_scene_refresh(scene);
    prv_same_as_new(scene);
    dtr_scene_destroy(less, s_ctx);
    dtr_scene_destroy(scene, s_ctx);

    // By chance, with changes on both sides of it: always as if it was built so
    scene = prv_mixed();
    for (int32_t round = 0; round < 60; ++round) {
        const float      pos[3] = {prv_dice(11.0f), prv_dice(5.0f), prv_dice(11.0f)};
        dtr_scene_cell_t cell   = dtr_scene_cell_at(scene, pos, (int32_t)prv_dice(4.0f) - 1);

        (void)dtr_scene_set_cell(scene, &cell, (int32_t)prv_dice(11.0f));
        if (round % 5 == 0) {
            prv_move(scene, "b", prv_dice(3.0f), prv_dice(2.0f), prv_dice(3.0f), prv_dice(6.0f));
        }
        dtr_scene_cut(scene, prv_dice(1.0f) < 0.8f, (int32_t)prv_dice(7.0f) - 1);
        DTR_ASSERT(scene->built);
        dtr_scene_refresh(scene);
        prv_same_as_new(scene);
    }

    // One that is not built is so when it is next asked for
    dtr_scene_cut(scene, false, 0);
    dtr_scene_unbuild(scene);
    dtr_scene_cut(scene, true, 1);
    DTR_ASSERT(!scene->built);
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        for (int32_t at = 0; at < scene->stands[idx].face_count; ++at) {
            DTR_ASSERT(scene->stands[idx].faces[at].pos[0][1] <= 1.0f);
        }
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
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

/** Blocks for a box of cells by chance, some of them half-size */
static dtr_scene_piece_t prv_chance_piece(int32_t cells)
{
    dtr_scene_piece_t piece = {0};

    piece.cells  = DTR_CALLOC((size_t)cells, sizeof(*piece.cells));
    piece.halves = DTR_CALLOC(4, sizeof(*piece.halves));
    DTR_ASSERT(piece.cells != NULL && piece.halves != NULL);
    piece.half_count = 4;
    for (int32_t half = 0; half < 24; ++half) {
        // Cubes only, and the last of the four has none
        piece.halves[half / 8][half % 8] = (uint16_t)((prv_dice(1.0f) < 0.5f) ? 1 : 0);
    }
    for (int32_t idx = 0; idx < cells; ++idx) {
        const float what = prv_dice(10.0f);

        if (what < 5.0f) {
            piece.cells[idx] = (uint16_t)prv_dice(11.0f);
        } else if (what < 7.0f) {
            piece.cells[idx] = (uint16_t)(DTR_SCENE_HALVES | (uint32_t)prv_dice(4.0f));
        }
    }
    return piece;
}

/** Whether two pieces have the same in their cells, wherever that is among their halves */
static bool
prv_same_piece(const dtr_scene_piece_t *one, const dtr_scene_piece_t *two, int32_t cells)
{
    static const uint16_t NONE[8] = {0};

    for (int32_t idx = 0; idx < cells; ++idx) {
        const uint16_t *pair[2];
        const uint16_t  nums[2] = {one->cells[idx], two->cells[idx]};

        for (int32_t at = 0; at < 2; ++at) {
            const dtr_scene_piece_t *piece = (at == 0) ? one : two;

            pair[at] = NULL;
            if ((nums[at] & DTR_SCENE_HALVES) != 0) {
                pair[at] = piece->halves[nums[at] & (DTR_SCENE_HALVES - 1u)];
            } else if (nums[at] == 0) {
                pair[at] = NONE;
            }
        }
        if ((pair[0] == NULL || pair[1] == NULL) ?
                nums[0] != nums[1] :
                SDL_memcmp(pair[0], pair[1], sizeof(NONE)) != 0) {
            return false;
        }
    }
    return true;
}

static void test_box_changes(void)
{
    dtr_scene_t *scene = prv_mixed();

    for (int32_t round = 0; round < 80; ++round) {
        const int32_t           part  = (int32_t)prv_dice(3.0f);
        const dtr_scene_part_t *what  = &scene->parts[part];
        int32_t                 cells = 1;
        dtr_scene_box_t         box;
        dtr_scene_piece_t       was;
        dtr_scene_piece_t       now;
        dtr_scene_piece_t       back;

        for (int32_t axis = 0; axis < 3; ++axis) {
            const float room = (float)what->size[axis];

            box.low[axis]  = (int32_t)prv_dice(room);
            box.high[axis] = box.low[axis] + 1 + (int32_t)prv_dice(room - (float)box.low[axis]);
            box.high[axis] = SDL_min(box.high[axis], what->size[axis]);
            cells *= box.high[axis] - box.low[axis];
        }
        if (round % 4 == 1) {
            prv_move(scene, "b", prv_dice(4.0f) - 2.0f, 0.0f, 1.0f, prv_dice(12.0f) - 6.0f);
        } else if (round % 4 == 2) {
            dtr_scene_show(scene, 1 + (round / 4) % 2, (round / 8) % 2 == 0);
        }
        now = prv_chance_piece(cells);
        DTR_ASSERT(dtr_scene_read_box(scene, part, &box, &was));
        DTR_ASSERT(dtr_scene_write_box(scene, part, &box, &now));
        DTR_ASSERT(dtr_scene_read_box(scene, part, &box, &back));
        DTR_ASSERT(prv_same_piece(&now, &back, cells));
        dtr_scene_refresh(scene);
        prv_same_as_new(scene);
        // Every second one is taken back
        if (round % 2 == 0) {
            dtr_scene_piece_free(&back);
            DTR_ASSERT(dtr_scene_write_box(scene, part, &box, &was));
            DTR_ASSERT(dtr_scene_read_box(scene, part, &box, &back));
            DTR_ASSERT(prv_same_piece(&was, &back, cells));
            dtr_scene_refresh(scene);
            prv_same_as_new(scene);
        }
        // Room is used again: no more than a cell each
        DTR_ASSERT(what->half_count <= what->size[0] * what->size[1] * what->size[2]);
        dtr_scene_piece_free(&was);
        dtr_scene_piece_free(&now);
        dtr_scene_piece_free(&back);
        DTR_ASSERT_NULL(back.cells);
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_box_limits(void)
{
    dtr_scene_t          *scene        = prv_mixed();
    const dtr_scene_box_t one          = {{0, 0, 0}, {2, 1, 1}};
    const dtr_scene_box_t flat         = {{0, 0, 0}, {2, 0, 1}};
    const dtr_scene_box_t past         = {{10, 0, 0}, {12, 1, 1}};
    const dtr_scene_box_t low          = {{-1, 0, 0}, {1, 1, 1}};
    uint16_t              cells[2]     = {1, 1};
    uint16_t              halves[1][8] = {{1, 0, 0, 0, 0, 0, 0, 0}};
    dtr_scene_piece_t     piece        = {cells, halves, 1};
    dtr_scene_piece_t     got;

    DTR_ASSERT(!dtr_scene_read_box(scene, 0, &flat, &got));
    DTR_ASSERT(!dtr_scene_read_box(scene, 0, &past, &got));
    DTR_ASSERT(!dtr_scene_read_box(scene, 0, &low, &got));
    DTR_ASSERT(!dtr_scene_read_box(scene, 3, &one, &got));
    DTR_ASSERT(!dtr_scene_read_box(scene, -1, &one, &got));
    DTR_ASSERT_NULL(got.cells);
    DTR_ASSERT(!dtr_scene_write_box(scene, 0, &past, &piece));
    DTR_ASSERT(!dtr_scene_write_box(scene, 3, &one, &piece));

    // A kind there is none of, small cubes there are none of, and a small one that is no cube
    cells[1] = (uint16_t)scene->block_count;
    DTR_ASSERT(!dtr_scene_write_box(scene, 0, &one, &piece));
    cells[1] = (uint16_t)(DTR_SCENE_HALVES | 1u);
    DTR_ASSERT(!dtr_scene_write_box(scene, 0, &one, &piece));
    cells[1]     = (uint16_t)DTR_SCENE_HALVES;
    halves[0][3] = (uint16_t)scene->block_count;
    DTR_ASSERT(!dtr_scene_write_box(scene, 0, &one, &piece));
    for (uint16_t idx = 1; idx < scene->block_count; ++idx) {
        halves[0][3] = (scene->blocks[idx].shape != DTR_SHAPE_CUBE) ? idx : halves[0][3];
    }
    DTR_ASSERT(!dtr_scene_write_box(scene, 0, &one, &piece));
    DTR_ASSERT_EQ_INT(dtr_scene_part_cell(&scene->parts[0], 0, 0, 0), 1);
    prv_same_as_new(scene);

    // One that is not built yet only keeps it
    halves[0][3] = 1;
    dtr_scene_unbuild(scene);
    DTR_ASSERT(dtr_scene_write_box(scene, 0, &one, &piece));
    DTR_ASSERT(!scene->built);
    DTR_ASSERT((dtr_scene_part_cell(&scene->parts[0], 1, 0, 0) & DTR_SCENE_HALVES) != 0);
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

/** The picture of an object is cut off with what it stands on, by its foot */
static void test_cut_pictures(void)
{
    const double pos[3] = {0.5, 6.0, 6.0};
    dtr_scene_t *scene  = prv_scene("{\"objects\":[{\"x\":0.5,\"y\":3,\"z\":0.5,\"tile\":6}],"
                                    "\"parts\":[{\"size\":[1,1,1],\"cells\":[0]}]}");

    for (int32_t cut = 2; cut < 5; ++cut) {
        int32_t count = 0;

        dtr_scene_cut(scene, true, cut);
        dtr_scene_view_destroy(prv_picture(scene, pos, 0.0));
        for (int32_t idx = 0; idx < SIDE * SIDE; ++idx) {
            count += (s_gfx->framebuffer[idx] != 1) ? 1 : 0;
        }
        DTR_ASSERT((count > 0) == (cut == 4));
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Draw a scene and mark its tiles, on an empty picture: how many pixels are not empty */
static int32_t prv_mark(const dtr_scene_t *scene, const double pos[3], double yaw, uint16_t shown)
{
    dtr_scene_view_t *view  = prv_picture(scene, pos, yaw);
    dtr_scene_marks_t marks = {0};
    int32_t           count = 0;

    marks.sheet = &s_gfx->sheet;
    marks.shown = shown;
    for (int32_t flag = 0; flag < 16; ++flag) {
        marks.inks[flag] = (uint8_t)(flag + 100);
    }
    dtr_gfx_cls(s_gfx, 1);
    dtr_scene_mark(scene, view, s_gfx, &marks);
    dtr_scene_view_destroy(view);
    for (int32_t idx = 0; idx < SIDE * SIDE; ++idx) {
        count += (s_gfx->framebuffer[idx] != 1) ? 1 : 0;
    }
    return count;
}

/** How many pixels of the picture have a colour */
static int32_t prv_inked(uint8_t ink)
{
    int32_t count = 0;

    for (int32_t idx = 0; idx < SIDE * SIDE; ++idx) {
        count += (s_gfx->framebuffer[idx] == ink) ? 1 : 0;
    }
    return count;
}

/** What has a flag is marked in its colour, where nothing hides it */
static void test_marks(void)
{
    const double      pos[3] = {1.5, 3.0, 4.0};
    uint16_t         *flags  = s_gfx->sheet.flags;
    dtr_scene_marks_t marks  = {0};
    dtr_scene_view_t *view;
    dtr_scene_t      *scene =
        prv_scene("{\"blocks\":[[0,1,1,1,1,1,1],[0,2,2,2,2,2,2]],\"parts\":["
                  "{\"name\":\"box\",\"size\":[1,1,1],\"at\":[[1,0,0]],\"cells\":[1]},"
                  "{\"name\":\"wall\",\"size\":[3,3,1],\"at\":[[0,0,1]],"
                  "\"cells\":[2,2,2,2,2,2,2,2,2]}]}");
    int32_t whole;
    int32_t edge;

    SDL_memset(flags, 0, sizeof(s_gfx->sheet.flags));
    dtr_scene_show(scene, dtr_scene_find_part(scene, "wall"), false);

    // No tile has a flag, then another has, and then the one of the box
    DTR_ASSERT_EQ_INT(prv_mark(scene, pos, 0.0, 0xffff), 0);
    flags[1] = 1;
    DTR_ASSERT_EQ_INT(prv_mark(scene, pos, 0.0, 0xffff), 0);
    flags[1] = 0;
    flags[0] = 1;
    whole    = prv_mark(scene, pos, 0.0, 0xffff);
    DTR_ASSERT(whole > 40);
    DTR_ASSERT_EQ_INT(prv_inked(100), whole);
    DTR_ASSERT_EQ_INT(prv_mark(scene, pos, 0.0, 0), 0);
    DTR_ASSERT_EQ_INT(prv_mark(scene, pos, 0.0, 0xfffe), 0);

    // The second eight have the edge and no dots
    flags[0] = 0x100;
    edge     = prv_mark(scene, pos, 0.0, 0xffff);
    DTR_ASSERT(edge > 20 && edge < whole);
    DTR_ASSERT_EQ_INT(prv_inked(108), edge);

    // Two share a side, and one that is not shown leaves it to the other
    flags[0] = 0x101;
    DTR_ASSERT(prv_mark(scene, pos, 0.0, 0xffff) >= edge);
    DTR_ASSERT(prv_inked(100) > edge / 4 && prv_inked(108) > edge / 4);
    DTR_ASSERT_EQ_INT(prv_mark(scene, pos, 0.0, 1), whole);

    // All of them: there is room for four on a tile of 8 pixels
    flags[0] = 0xffff;
    DTR_ASSERT(prv_mark(scene, pos, 0.0, 0xffff) >= edge);
    for (int32_t flag = 0; flag < 16; ++flag) {
        DTR_ASSERT((prv_inked((uint8_t)(flag + 100)) > 0) == (flag < 4));
    }

    // Each colour can be a flag's, those that come first too
    flags[0]    = 1;
    marks.sheet = &s_gfx->sheet;
    marks.shown = 1;
    for (int32_t flag = 0; flag < 16; ++flag) {
        marks.inks[flag] = (uint8_t)flag;
    }
    view = prv_picture(scene, pos, 0.0);
    dtr_gfx_cls(s_gfx, 50);
    dtr_scene_mark(scene, view, s_gfx, &marks);
    DTR_ASSERT_EQ_INT(prv_inked(0), whole);
    DTR_ASSERT_EQ_INT(prv_inked(50), (SIDE * SIDE) - whole);

    // A wall in front of the box hides its marks
    dtr_scene_view_destroy(view);
    dtr_scene_show(scene, dtr_scene_find_part(scene, "wall"), true);
    DTR_ASSERT_EQ_INT(prv_mark(scene, pos, 0.0, 0xffff), 0);
    dtr_scene_mark(scene, NULL, s_gfx, &marks);
    DTR_ASSERT_EQ_INT(prv_inked(1), SIDE * SIDE);
    SDL_memset(flags, 0, sizeof(s_gfx->sheet.flags));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** A block has the flags of all its tiles, as it is solid by any: also by one that is not seen */
static void test_marks_whole_block(void)
{
    const double pos[3] = {1.5, 3.0, 4.0};
    uint16_t    *flags  = s_gfx->sheet.flags;
    dtr_scene_t *scene =
        prv_scene("{\"blocks\":[[0,1,1,2,3,1,1],[0,4,4,4,4,4,4]],\"parts\":["
                  "{\"name\":\"box\",\"size\":[2,1,1],\"at\":[[1,0,0]],\"cells\":[1,0],"
                  "\"halves\":[[1,0,0,2,2,2,2,2,2,2,2]]}]}");
    int32_t whole;

    SDL_memset(flags, 0, sizeof(s_gfx->sheet.flags));
    flags[0] = 1;
    flags[1] = 1;
    flags[2] = 1;
    whole    = prv_mark(scene, pos, 0.0, 1);
    DTR_ASSERT(whole > 40);
    // Its top is another tile, and the one under it is not seen: hits and the marks agree
    for (int32_t tile = 0; tile < 4; ++tile) {
        const float mid[3]  = {1.5f, 0.5f, 0.5f};
        const float size[3] = {0.1f, 0.1f, 0.1f};

        SDL_memset(flags, 0, sizeof(s_gfx->sheet.flags));
        flags[tile] = 1;
        DTR_ASSERT(dtr_scene_hits(scene, mid, size, flags, 1) == (tile < 3));
        DTR_ASSERT((prv_mark(scene, pos, 0.0, 1) == whole) == (tile < 3));
    }
    SDL_memset(flags, 0, sizeof(s_gfx->sheet.flags));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Each face says which block it is a side of: here all tiles of a block are the same */
static void test_face_block(void)
{
    dtr_scene_t *scene      = prv_mixed();
    int32_t      small_ones = 0;
    int32_t      loose      = 0;

    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        const dtr_scene_stand_t *stand = &scene->stands[idx];

        for (int32_t at = 0; at < stand->face_count; ++at) {
            const dtr_scene_face_t *face  = &stand->faces[at];
            const int32_t           block = dtr_scene_face_block(scene, stand, face);

            if (face->side == DTR_SIDE_COUNT) {
                DTR_ASSERT_EQ_INT(block, 0);
                ++loose;
                continue;
            }
            DTR_ASSERT(block > 0 && block < scene->block_count);
            DTR_ASSERT_EQ_INT(scene->blocks[block].tiles[face->side], face->tile);
            small_ones +=
                ((dtr_scene_part_cell(
                      &scene->parts[stand->part], face->cell[0], face->cell[1], face->cell[2]) &
                  DTR_SCENE_HALVES) != 0) ?
                    1 :
                    0;
        }
    }
    DTR_ASSERT(small_ones > 20 && loose > 0);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Marks are on what is drawn, wherever it stands and whatever its shape */
static void test_marks_on_what_is_drawn(void)
{
    static uint8_t drawn[SIDE * SIDE];
    dtr_scene_t   *scene = prv_mixed();

    // No tile is see-through: that has its mark where nothing is drawn
    s_seed = 11;
    for (int32_t idx = 0; idx < 64 * 64; ++idx) {
        s_gfx->sheet.pixels[idx] = 20;
    }
    for (int32_t tile = 0; tile < 16; ++tile) {
        s_gfx->sheet.flags[tile] = (uint16_t)((tile + 1) * 37);
    }
    for (int32_t turn = 0; turn < 40; ++turn) {
        const double pos[3] = {(double)prv_dice(10.0f), 2.0 + (double)prv_dice(6.0f), 9.0};
        const double yaw    = (double)prv_dice(1.0f) - 0.5;
        int32_t      marked;

        for (int32_t part = 0; part < scene->part_count; ++part) {
            prv_move(scene,
                     scene->parts[part].name,
                     prv_dice(6.0f),
                     prv_dice(3.0f),
                     prv_dice(6.0f),
                     prv_dice(1.0f));
        }
        dtr_scene_view_destroy(prv_picture(scene, pos, yaw));
        SDL_memcpy(drawn, s_gfx->framebuffer, sizeof(drawn));
        marked = prv_mark(scene, pos, yaw, 0xffff);
        DTR_ASSERT(marked > 0 || turn > 0);
        for (int32_t idx = 0; idx < SIDE * SIDE; ++idx) {
            bool beside = false;

            // A line may be on the pixel next to the last of a side
            for (int32_t at = 0; at < 9; ++at) {
                const int32_t col = (idx % SIDE) + (at % 3) - 1;
                const int32_t row = (idx / SIDE) + (at / 3) - 1;

                beside = beside || col < 0 || row < 0 || col >= SIDE || row >= SIDE ||
                         drawn[(row * SIDE) + col] != 1;
            }
            DTR_ASSERT(s_gfx->framebuffer[idx] == 1 || beside);
        }
    }
    SDL_memset(s_gfx->sheet.flags, 0, sizeof(s_gfx->sheet.flags));
    prv_sheet();
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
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

/**
 * Whether one of many points of a box is in a shape turned about the middle of its cell. The box is
 * larger by \p more. \p steps is how many points there are each way
 */
static bool prv_point_in(int32_t     shape,
                         float       turn,
                         const float mid[3],
                         const float size[3],
                         float       more,
                         int32_t     steps)
{
    const float cosine = cosf(turn);
    const float sine   = sinf(turn);

    for (int32_t at = 0; at < steps * steps * steps; ++at) {
        const float part[3] = {((float)(at % steps) / (float)(steps - 1)) - 0.5f,
                               ((float)((at / steps) % steps) / (float)(steps - 1)) - 0.5f,
                               ((float)(at / (steps * steps)) / (float)(steps - 1)) - 0.5f};
        const float x       = mid[0] + (part[0] * (size[0] + more)) - 0.5f;
        const float y       = mid[1] + (part[1] * (size[1] + more));
        const float z       = mid[2] + (part[2] * (size[2] + more)) - 0.5f;

        if (prv_inside(
                shape, (x * cosine) - (z * sine) + 0.5f, y, (z * cosine) + (x * sine) + 0.5f)) {
            return true;
        }
    }
    return false;
}

/** Boxes of all sizes against each shape: the same as trying many points of the box */
static void prv_try_boxes(dtr_scene_t *scene, int32_t shape, float turn)
{
    int32_t hits = 0;

    for (int32_t idx = 0; idx < 400; ++idx) {
        const float mid[3]  = {prv_dice(3.0f) - 1.0f, prv_dice(3.0f) - 1.0f, prv_dice(3.0f) - 1.0f};
        const float size[3] = {prv_dice(1.2f), prv_dice(1.2f), prv_dice(1.2f)};

        if (dtr_scene_hits(scene, mid, size, s_flags, 1)) {
            // One of its points is in the shape, or one just round it. A thin end of the shape may
            // lie between them, where more points find it
            DTR_ASSERT(prv_point_in(shape, turn, mid, size, 0.01f, 12) ||
                       prv_point_in(shape, turn, mid, size, 0.03f, 160));
            ++hits;
        } else {
            // What is less far in than the engine's skin only touches it
            DTR_ASSERT(!prv_point_in(shape, turn, mid, size, -0.002f, 12));
        }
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
    static const float SIDE_WAYS[DTR_SIDE_COUNT][3] = {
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
            const float from[3] = {2.4f + (SIDE_WAYS[side][0] * 1.5f),
                                   2.4f + (SIDE_WAYS[side][1] * 1.5f),
                                   2.4f + (SIDE_WAYS[side][2] * 1.5f)};
            const float way[3]  = {
                -SIDE_WAYS[side][0] * 0.5f, -SIDE_WAYS[side][1] * 0.5f, -SIDE_WAYS[side][2] * 0.5f};

            prv_move(scene, "one", 0.0f, 0.0f, 0.0f, (float)turns * PI * 0.5f);
            DTR_ASSERT(dtr_scene_ray(scene, from, way, 0.0f, 9.0f, &all, &hit));
            DTR_ASSERT_EQ_INT(hit.side, side);
            DTR_ASSERT_EQ_INT(dtr_scene_turn_side((uint8_t)(hit.face->tile - 1), turns), side);
            for (int32_t axis = 0; axis < 3; ++axis) {
                DTR_ASSERT(prv_near(hit.normal[axis], SIDE_WAYS[side][axis]));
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

// ------------------------------------------------------------------
// Walking
// ------------------------------------------------------------------

/** Move a box of 0.6 by 1.5 that takes steps of half a cell, and put it where it came to */
static dtr_scene_stop_t prv_walk(const dtr_scene_t *scene, float pos[3], float x, float y, float z)
{
    dtr_scene_step_t step = {{pos[0], pos[1], pos[2]}, 0.6f, 1.5f, {x, y, z}, 0.5f, s_flags, 1};
    dtr_scene_stop_t stop;

    dtr_scene_walk(scene, &step, &stop);
    SDL_memcpy(pos, stop.pos, sizeof(stop.pos));
    return stop;
}

static bool prv_stands(const dtr_scene_stop_t *stop, float y)
{
    return stop->ground && !stop->roof && fabsf(stop->pos[1] - y) < 0.01f;
}

/** Floor, a slope up to a block, a ledge down from that, and a wall. Something is over the start */
static void test_walk(void)
{
    dtr_scene_t *scene = prv_scene(
        "{\"blocks\":[[0,1,1,1,1,1,1],[1,1,1,1,1,1,1]],\"parts\":[{\"size\":[8,4,2],\"cells\":["
        "1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,2,1,0,0,1,0,0,0,2,1,0,0,1,0,"
        "0,0,0,0,0,0,1,0,0,0,0,0,0,0,1,0,1,0,0,0,0,0,0,0,1,0,0,0,0,0,0,0]}]}");
    float            pos[3] = {0.5f, 1.0f, 1.0f};
    dtr_scene_stop_t stop   = prv_walk(scene, pos, 0.0f, -0.1f, 0.0f);

    DTR_ASSERT(prv_stands(&stop, 1.0f) && !stop.wall);
    DTR_ASSERT(pos[1] == 1.0f);
    // Up until its head is at the ceiling
    stop = prv_walk(scene, pos, 0.0f, 1.0f, 0.0f);
    DTR_ASSERT(stop.roof && !stop.ground && !stop.wall && prv_near(pos[1], 1.5f));
    stop = prv_walk(scene, pos, 0.0f, 0.0f, 0.0f);
    DTR_ASSERT(!stop.ground && !stop.roof && prv_near(pos[1], 1.5f));
    stop = prv_walk(scene, pos, 0.0f, -9.0f, 0.0f);
    DTR_ASSERT(prv_stands(&stop, 1.0f));

    // Where every tile is in the way, those without the flag are too
    {
        const float      size[3]  = {0.6f, 1.5f, 0.6f};
        const float      mid[3]   = {0.5f, 1.2f, 1.0f};
        const uint16_t   was      = s_flags[0];
        dtr_scene_step_t fall     = {{0.5f, 1.2f, 1.0f}, 0.6f, 1.5f, {0.0f, -9.0f, 0.0f}, 0.5f};
        dtr_scene_stop_t at_floor = {0};

        s_flags[0] = 0;
        DTR_ASSERT(!dtr_scene_hits(scene, mid, size, s_flags, 1));
        DTR_ASSERT(dtr_scene_hits(scene, mid, size, NULL, 1));
        dtr_scene_walk(scene, &fall, &at_floor);
        DTR_ASSERT(prv_stands(&at_floor, 1.0f));
        fall.flags = s_flags;
        fall.mask  = 1;
        dtr_scene_walk(scene, &fall, &at_floor);
        DTR_ASSERT(!at_floor.ground && prv_near(at_floor.pos[1], -7.8f));
        s_flags[0] = was;
    }

    // Along the slope its middle is on it, both ways
    for (int32_t turn = 0; turn < 2; ++turn) {
        for (int32_t idx = 0; idx < 60; ++idx) {
            stop = prv_walk(scene, pos, (turn == 0) ? 0.05f : -0.05f, -0.1f, 0.0f);
            DTR_ASSERT(!stop.wall);
            DTR_ASSERT(prv_stands(&stop, SDL_clamp(pos[0] - 1.0f, 1.0f, 2.0f)));
        }
        DTR_ASSERT(prv_near(pos[0], (turn == 0) ? 3.5f : 0.5f));
    }
    // In one go too
    stop = prv_walk(scene, pos, 2.0f, -0.1f, 0.0f);
    DTR_ASSERT(prv_near(pos[0], 2.5f) && prv_stands(&stop, 1.5f));

    // Over the ledge it falls no faster than it is told to, and it does not go up that again
    pos[0] = 3.9f;
    pos[1] = 2.0f;
    stop   = prv_walk(scene, pos, 0.3f, -0.1f, 0.0f);
    DTR_ASSERT(prv_stands(&stop, 2.0f));
    stop = prv_walk(scene, pos, 0.3f, -0.1f, 0.0f);
    DTR_ASSERT(!stop.ground && prv_near(pos[0], 4.5f) && prv_near(pos[1], 1.9f));
    stop = prv_walk(scene, pos, 0.0f, -2.0f, 0.0f);
    DTR_ASSERT(prv_stands(&stop, 1.0f));
    stop = prv_walk(scene, pos, -1.0f, -0.1f, 0.0f);
    DTR_ASSERT(stop.wall && prv_stands(&stop, 1.0f) && prv_near(pos[0], 4.3f));

    // Along the wall, and not through it however far it is to go
    stop = prv_walk(scene, pos, 60.0f, -0.1f, 0.2f);
    DTR_ASSERT(stop.wall && prv_near(pos[0], 5.7f) && prv_near(pos[2], 1.2f));
    DTR_ASSERT(prv_stands(&stop, 1.0f));

    // Inside something there is no way out, and a slope or the floor lifts it
    pos[0] = 6.5f;
    stop   = prv_walk(scene, pos, 0.5f, -1.0f, 0.0f);
    DTR_ASSERT(stop.wall && !stop.ground && pos[0] == 6.5f && pos[1] == 1.0f);
    pos[0] = 2.5f;
    pos[1] = 1.3f;
    stop   = prv_walk(scene, pos, 0.0f, -0.1f, 0.0f);
    DTR_ASSERT(prv_stands(&stop, 1.5f));
    pos[0] = 4.5f;
    pos[1] = 0.8f;
    stop   = prv_walk(scene, pos, 0.0f, -0.1f, 0.0f);
    DTR_ASSERT(prv_stands(&stop, 1.0f));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** A walk that says all of it */
static dtr_scene_stop_t prv_walk_as(const dtr_scene_t *scene,
                                    const float        pos[3],
                                    float              wid,
                                    float              hgt,
                                    const float        way[3],
                                    float              climb)
{
    const dtr_scene_step_t step = {
        {pos[0], pos[1], pos[2]}, wid, hgt, {way[0], way[1], way[2]}, climb, s_flags, 1};
    dtr_scene_stop_t stop;

    dtr_scene_walk(scene, &step, &stop);
    return stop;
}

/** Up a slope to where there is just room for the head, and back, at many heights and speeds */
static void test_walk_under_ceiling(void)
{
    dtr_scene_t *scene = prv_scene(
        "{\"blocks\":[[0,1,1,1,1,1,1],[1,1,1,1,1,1,1]],\"parts\":[{\"size\":[6,5,1],\"cells\":["
        "1,1,1,1,1,1,0,0,2,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0,1,1,1,1,1,1]}]}");

    for (int32_t idx = 0; idx < 60; ++idx) {
        const float hgt    = 1.5f + ((float)(idx % 20) * 0.025f);
        const float speed  = 0.02f + ((float)(idx / 20) * 0.03f);
        float       pos[3] = {0.5f, 1.0f, 0.5f};

        for (int32_t turn = 0; turn < 2; ++turn) {
            const float way[3] = {(turn == 0) ? speed : -speed, -0.1f, 0.0f};

            for (int32_t frame = 0; frame < 250 && ((turn == 0) ? pos[0] < 4.5f : pos[0] > 0.8f);
                 ++frame) {
                const dtr_scene_stop_t stop = prv_walk_as(scene, pos, 0.6f, hgt, way, 0.5f);

                DTR_ASSERT(stop.ground);
                SDL_memcpy(pos, stop.pos, sizeof(pos));
            }
            DTR_ASSERT((turn == 0) ? pos[0] > 4.0f : pos[0] < 1.0f);
        }
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** On a slope that is turned, or steep, the middle of the foot is on it. On a ledge it is not */
static void test_walk_foot(void)
{
    const float  fall[3]  = {0.0f, -9.0f, 0.0f};
    const float  ramp[3]  = {1.5f, 6.0f, 1.5f};
    const float  steep[3] = {11.0f, 6.0f, 1.0f};
    const float  ledge[3] = {20.6f, 4.0f, 1.0f};
    dtr_scene_t *scene    = prv_scene(
        "{\"blocks\":[[1,1,1,1,1,1,1],[0,1,1,1,1,1,1]],\"parts\":["
        "{\"name\":\"ramp\",\"size\":[3,3,3],\"cells\":[1,0,0,1,0,0,1,0,0,0,1,0,0,1,0,0,1,0,"
        "0,0,1,0,0,1,0,0,1]},"
        "{\"name\":\"steep\",\"size\":[2,4,2],\"at\":[[10,0,0]],\"faces\":["
        "[1,2,0,0,0,0,0,32,64,0,8,0,32,64,32,8,8,0,0,32,0,8]]},"
        "{\"name\":\"shelf\",\"size\":[2,1,2],\"at\":[[20,0,0]],\"cells\":[2,2,2,2]},"
        "{\"name\":\"half\",\"size\":[1,1,2],\"at\":[[21,1,0]],\"halves\":["
        "[0,0,0,2,2,2,2,0,0,0,0],[0,0,1,2,2,2,2,0,0,0,0]]}]}");
    dtr_scene_stop_t stop;

    for (int32_t idx = 0; idx <= 16; ++idx) {
        prv_move(scene, "ramp", 0.0f, 0.0f, 0.0f, (float)idx * 0.1f);
        stop = prv_walk_as(scene, ramp, 0.6f, 1.5f, fall, 0.5f);
        DTR_ASSERT(prv_stands(&stop, 1.5f));
        // It can walk on from there
        stop = prv_walk_as(scene, stop.pos, 0.6f, 1.5f, (float[3]){0.1f, -0.1f, 0.1f}, 0.5f);
        DTR_ASSERT(!stop.wall && prv_near(stop.pos[0], 1.6f) && prv_near(stop.pos[2], 1.6f));
    }
    stop = prv_walk_as(scene, steep, 0.6f, 1.5f, fall, 0.5f);
    DTR_ASSERT(stop.ground && fabsf(stop.pos[1] - 2.0f) < 0.02f);
    stop = prv_walk_as(scene, ledge, 1.2f, 1.5f, fall, 0.5f);
    DTR_ASSERT(prv_stands(&stop, 1.5f));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Up a stair of planks with nothing under them, and along it */
static void test_walk_planks(void)
{
    const float  way[3] = {0.06f, -0.1f, 0.0f};
    dtr_scene_t *scene  = prv_scene(
        "{\"blocks\":[[0,1,1,1,1,1,1]],\"parts\":[{\"size\":[5,1,1],\"cells\":[1,1,1,1,1],"
        "\"faces\":[[1,2,16,21,0,0,0,32,21,0,8,0,32,21,16,8,8,16,21,16,0,8],"
        "[1,2,32,26,0,0,0,48,26,0,8,0,48,26,16,8,8,32,26,16,0,8]]}]}");
    float pos[3] = {0.5f, 1.0f, 0.5f};

    for (int32_t idx = 0; idx < 30; ++idx) {
        const dtr_scene_stop_t stop = prv_walk_as(scene, pos, 0.6f, 1.5f, way, 0.5f);

        DTR_ASSERT(stop.ground && !stop.wall);
        SDL_memcpy(pos, stop.pos, sizeof(pos));
        if (pos[0] > 1.0f && pos[0] < 1.7f) {
            DTR_ASSERT(prv_near(pos[1], 21.0f / 16.0f));
        }
    }
    DTR_ASSERT(prv_near(pos[0], 2.3f) && prv_near(pos[1], 26.0f / 16.0f));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** A step is not taken through what is overhead, and nothing is passed for its size or speed */
static void test_walk_limits(void)
{
    const float  low[3]  = {1.0f, 1.0f, 1.0f};
    const float  side[3] = {1.5f, -0.1f, 0.0f};
    const float  high[3] = {4.0f, 60.0f, 1.0f};
    const float  drop[3] = {0.0f, -9000.0f, 0.0f};
    const float  away[3] = {99999.0f, -0.1f, 0.0f};
    dtr_scene_t *scene =
        prv_scene("{\"blocks\":[[0,1,1,1,1,1,1]],\"parts\":[{\"size\":[6,2,2],\"cells\":["
                  "1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0],"
                  "\"halves\":[[2,1,0,1,1,1,1,0,0,0,0],[2,1,1,1,1,1,1,0,0,0,0]],"
                  "\"faces\":[[1,2,0,23,0,0,0,48,23,0,8,0,48,23,32,8,8,0,23,32,0,8],"
                  "[1,2,88,16,0,0,0,88,48,0,8,0,88,48,32,8,8,88,16,32,0,8]]}]}");
    dtr_scene_stop_t stop = prv_walk_as(scene, low, 0.3f, 0.25f, side, 0.5f);

    DTR_ASSERT(stop.wall && prv_stands(&stop, 1.0f) && prv_near(stop.pos[0], 1.85f));
    for (int32_t idx = 0; idx < 3; ++idx) {
        const float size = 0.5f * (float)idx;

        stop = prv_walk_as(scene, high, size, size, drop, 0.5f);
        DTR_ASSERT(prv_stands(&stop, 1.0f));
        stop = prv_walk_as(scene, stop.pos, size, size, away, 0.5f);
        DTR_ASSERT(stop.wall && stop.pos[0] < 5.5f && prv_stands(&stop, 1.0f));
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Steps of half a cell */
static void test_walk_steps(void)
{
    dtr_scene_t *scene =
        prv_scene("{\"blocks\":[[0,1,1,1,1,1,1]],\"parts\":[{\"size\":[4,3,2],\"cells\":["
                  "1,1,1,1,1,1,1,1,0,0,1,1,0,0,1,1,0,0,0,0,0,0,0,0],"
                  "\"halves\":[[1,1,0,1,1,1,1,0,0,0,0],[1,1,1,1,1,1,1,0,0,0,0]]}]}");
    float            pos[3] = {0.5f, 1.0f, 1.0f};
    dtr_scene_step_t step = {{0.5f, 1.0f, 1.0f}, 0.6f, 1.5f, {2.0f, -0.1f, 0.0f}, 0.4f, s_flags, 1};
    dtr_scene_stop_t stop;

    dtr_scene_walk(scene, &step, &stop);
    DTR_ASSERT(stop.wall && prv_stands(&stop, 1.0f) && prv_near(stop.pos[0], 0.7f));
    stop = prv_walk(scene, pos, 2.0f, -0.1f, 0.0f);
    DTR_ASSERT(!stop.wall && prv_stands(&stop, 2.0f) && prv_near(pos[0], 2.5f));
    stop = prv_walk(scene, pos, -1.0f, -0.1f, 0.0f);
    DTR_ASSERT(!stop.wall && prv_stands(&stop, 1.5f));
    stop = prv_walk(scene, pos, -1.0f, -0.1f, 0.0f);
    DTR_ASSERT(!stop.wall && prv_stands(&stop, 1.0f));
    // It jumps from a step, and is not held to it
    stop = prv_walk(scene, pos, 0.0f, 0.3f, 0.0f);
    DTR_ASSERT(!stop.ground && prv_near(pos[1], 1.3f));
    // In the air it takes no steps
    stop = prv_walk(scene, pos, 1.0f, 0.0f, 0.0f);
    DTR_ASSERT(stop.wall && prv_near(pos[1], 1.3f) && prv_near(pos[0], 0.7f));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Among all shapes, moved and turned: a box that fits is never anywhere it does not */
static void prv_walk_about(uint32_t seed)
{
    dtr_scene_t *scene;
    int32_t      walked = 0;

    s_seed = seed;
    scene  = prv_mixed();
    for (int32_t round = 0; round < 1200; ++round) {
        float       pos[3]   = {prv_dice(11.0f), prv_dice(5.0f), prv_dice(11.0f)};
        const float first[3] = {pos[0], pos[1], pos[2]};

        if (round % 20 == 0) {
            prv_move(scene, "b", prv_dice(3.0f), prv_dice(1.0f), prv_dice(3.0f), prv_dice(6.0f));
        }
        for (int32_t idx = 0; idx < 20; ++idx) {
            const float      was[3]  = {pos[0], pos[1], pos[2]};
            const float      size[3] = {0.6f, 1.5f, 0.6f};
            const float      way_x   = prv_dice(0.6f) - 0.3f;
            const float      way_y   = prv_dice(0.6f) - 0.4f;
            const float      way_z   = prv_dice(0.6f) - 0.3f;
            dtr_scene_stop_t stop    = prv_walk(scene, pos, way_x, way_y, way_z);
            bool             fits    = false;

            DTR_ASSERT(fabsf(pos[0] - was[0]) <= fabsf(way_x) + 6e-4f);
            DTR_ASSERT(fabsf(pos[2] - was[2]) <= fabsf(way_z) + 6e-4f);
            // On a slope it is drawn a little lower than it fits. Under a ceiling there may be just
            // one height where it does
            for (int32_t at = 0; at <= 6060 && !fits; ++at) {
                const float up     = (at <= 60) ? (float)at * 0.01f : (float)(at - 60) * 0.0001f;
                const float mid[3] = {pos[0], pos[1] + up + 0.75f, pos[2]};

                fits = !dtr_scene_hits(scene, mid, size, s_flags, 1);
            }
            if (!fits) {
                // It did not fit at the start, and has not moved
                DTR_ASSERT_EQ_INT(idx, 0);
                DTR_ASSERT(stop.wall && SDL_memcmp(pos, was, sizeof(was)) == 0);
                break;
            }
            // Wherever a walk ends, the next one gets on from there
            DTR_ASSERT(SDL_memcmp(was, first, sizeof(was)) == 0 || stop.ground || way_y >= 0.0f ||
                       SDL_memcmp(pos, was, sizeof(was)) != 0);
            ++walked;
        }
    }
    DTR_ASSERT(walked > 6000);
    dtr_scene_destroy(scene, s_ctx);
}

static void test_walk_ends_where_it_fits(void)
{
    // In some of these a walk once ended on a slope where the next one could not begin
    static const uint32_t SEEDS[5] = {11, 47525, 63363, 269257, 332609};

    for (int32_t idx = 0; idx < 8; ++idx) {
        s_flags[idx] = 1;
    }
    for (int32_t idx = 0; idx < 5; ++idx) {
        prv_walk_about(SEEDS[idx]);
    }
    for (int32_t idx = 0; idx < 8; ++idx) {
        s_flags[idx] = (uint16_t)(1u << (uint32_t)idx);
    }
    DTR_PASS();
}

// ------------------------------------------------------------------
// Objects
// ------------------------------------------------------------------

/** Lamps that move, change and go out, and pictures, with other changes: the light is as new */
static void test_set_object(void)
{
    dtr_scene_t *scene = prv_mixed();

    for (int32_t round = 0; round < 60; ++round) {
        const int32_t count = 1 + (int32_t)prv_dice(3.0f);

        for (int32_t idx = 0; idx < count; ++idx) {
            const int32_t      which = (int32_t)prv_dice(3.0f);
            dtr_scene_object_t now   = scene->objects[which];
            const float        what  = prv_dice(10.0f);

            if (what < 5.0f) {
                now.pos[0] += prv_dice(2.0f) - 1.0f;
                now.pos[1] += prv_dice(1.0f) - 0.5f;
                now.pos[2] += prv_dice(2.0f) - 1.0f;
            } else if (what < 6.0f) {
                now.light = (now.light > 0.0f) ? 0.0f : 200.0f;
            } else if (what < 7.0f) {
                now.reach   = prv_dice(9.0f);
                now.tint    = prv_dice(200.0f);
                now.light_y = prv_dice(3.0f);
            } else if (what < 8.0f) {
                now.tile = (now.tile > 0) ? 0 : 6;
                now.hgt  = 1 + (int32_t)prv_dice(3.0f);
            } else if (what < 9.0f) {
                prv_move(scene, "c", prv_dice(4.0f) - 2.0f, 0.0f, prv_dice(4.0f) - 2.0f, 0.0f);
            } else {
                dtr_scene_show(scene, 1, prv_dice(1.0f) < 0.6f);
            }
            DTR_ASSERT(dtr_scene_set_object(scene, which, &now));
        }
        dtr_scene_refresh(scene);
        DTR_ASSERT(!scene->stale);
        prv_same_as_new(scene);
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** The light is that of a scene whose file has the sky so, also where a part was hidden */
static void test_set_sky(void)
{
    dtr_scene_t    *scene = prv_mixed();
    dtr_scene_sky_t was;

    for (int32_t round = 0; round < 12; ++round) {
        const dtr_scene_sky_t now = {prv_dice(150.0f),
                                     prv_dice(255.0f),
                                     (round % 4 == 3) ? 0.0f : prv_dice(200.0f),
                                     prv_dice(255.0f),
                                     prv_dice(6.0f) - 3.0f,
                                     prv_dice(1.5f)};

        dtr_scene_show(scene, 1, round % 3 != 1);
        DTR_ASSERT(dtr_scene_set_sky(scene, &now));
        DTR_ASSERT(scene->stale);
        dtr_scene_refresh(scene);
        prv_same_as_new(scene);
    }

    was = scene->sky;
#define PRV_REFUSES(field, val)                                                                    \
    do {                                                                                           \
        dtr_scene_sky_t now = was;                                                                 \
                                                                                                   \
        (now.field) = (val);                                                                       \
        DTR_ASSERT(!dtr_scene_set_sky(scene, &now));                                               \
    } while (0)
    PRV_REFUSES(light, -1.0f);
    PRV_REFUSES(light, NAN);
    PRV_REFUSES(tint, 5000.0f);
    PRV_REFUSES(sun, INFINITY);
    PRV_REFUSES(sun_tint, -0.1f);
    PRV_REFUSES(yaw, NAN);
    PRV_REFUSES(pitch, 2000.0f);
#undef PRV_REFUSES
    DTR_ASSERT(!scene->stale && SDL_memcmp(&was, &scene->sky, sizeof(was)) == 0);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_set_object_limits(void)
{
    dtr_scene_t       *scene = prv_mixed();
    dtr_scene_object_t was   = scene->objects[0];
    dtr_scene_object_t now;

    // What does not change the light leaves it alone
    now        = was;
    now.tint   = 0.0f;
    now.pos[0] = was.pos[0];
    SDL_strlcpy(now.name, "lamp", sizeof(now.name));
    DTR_ASSERT(dtr_scene_set_object(scene, 0, &now));
    DTR_ASSERT(!scene->stale && SDL_strcmp(scene->objects[0].name, "lamp") == 0);

#define PRV_REFUSES(field, val)                                                                    \
    do {                                                                                           \
        now         = was;                                                                         \
        (now.field) = (val);                                                                       \
        DTR_ASSERT(!dtr_scene_set_object(scene, 0, &now));                                         \
    } while (0)
    PRV_REFUSES(pos[0], NAN);
    PRV_REFUSES(pos[1], 1025.0f);
    PRV_REFUSES(light, -1.0f);
    PRV_REFUSES(light, 5000.0f);
    PRV_REFUSES(tint, NAN);
    PRV_REFUSES(reach, INFINITY);
    PRV_REFUSES(reach, -1.0f);
    PRV_REFUSES(light_y, -2000.0f);
    PRV_REFUSES(tile, -1);
    PRV_REFUSES(tile, CONSOLE_MAX_SPRITES + 1);
    PRV_REFUSES(wid, 0);
    PRV_REFUSES(hgt, CONSOLE_MAX_SPRITES + 1);
#undef PRV_REFUSES
    DTR_ASSERT(!scene->stale && prv_near(scene->objects[0].pos[0], was.pos[0]));
    dtr_scene_destroy(scene, s_ctx);

    // One more lamp than there may be
    {
        char  *json = SDL_malloc(16384);
        size_t len  = SDL_strlcpy(json, "{\"objects\":[{\"x\":1}", 16384);

        for (int32_t idx = 0; idx < CONSOLE_MAX_SCENE_LIGHTS; ++idx) {
            len += SDL_strlcpy(json + len, ",{\"light\":9,\"reach\":1}", 16384 - len);
        }
        (void)SDL_strlcpy(json + len, "]}", 16384 - len);
        scene = prv_scene(json);
        SDL_free(json);
    }
    now       = scene->objects[0];
    now.light = 9.0f;
    DTR_ASSERT(!dtr_scene_set_object(scene, 0, &now));
    now       = scene->objects[1];
    now.light = 20.0f;
    DTR_ASSERT(dtr_scene_set_object(scene, 1, &now));
    now.light = 0.0f;
    DTR_ASSERT(dtr_scene_set_object(scene, 1, &now));
    now       = scene->objects[0];
    now.light = 9.0f;
    DTR_ASSERT(dtr_scene_set_object(scene, 0, &now));
    dtr_scene_refresh(scene);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Shadows
// ------------------------------------------------------------------

/** How many pixels near a point of the scene are not as they were */
static int32_t
prv_changed(const dtr_scene_view_t *view, const uint8_t *was, float x, float y, float z)
{
    const float pos[3] = {x, y, z};
    float       out[3];
    int32_t     count = 0;

    DTR_ASSERT(dtr_scene_project(view, pos, out));
    for (int32_t idx = 0; idx < 16; ++idx) {
        const int32_t at =
            (((int32_t)out[1] - 2 + (idx / 4)) * SIDE) + (int32_t)out[0] - 2 + (idx % 4);

        count += (s_gfx->framebuffer[at] != was[at]) ? 1 : 0;
    }
    return count;
}

static void test_shadow(void)
{
    static uint8_t was[SIDE * SIDE];
    const double   eye[3]  = {4.0, 7.0, 7.0};
    const float    low[3]  = {4.0f, 1.0f, 4.0f};
    const float    air[3]  = {4.0f, 3.0f, 4.0f};
    const float    top[3]  = {4.0f, 5.5f, 4.0f};
    dtr_scene_t   *scene   = prv_scene("{\"blocks\":[[0,1,1,1,1,1,1]],\"parts\":[{\"size\":[8,1,8],"
                                       "\"cells\":[1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,"
                                       "1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,"
                                       "1,1,1,1,1,1,1,1,1,1,1,1,1]}]}");
    dtr_scene_view_t *view = dtr_scene_look(NULL, s_gfx, eye, 0.0, -1.1, 1.0);
    int32_t           part;

    DTR_ASSERT_NOT_NULL(view);
    s_gfx->palette_count = 12;
    s_gfx->colors[2]     = 0x646464FFu;
    s_gfx->colors[10]    = 0xC8C8C8FFu;
    dtr_gfx_cls(s_gfx, 1);
    dtr_scene_draw(scene, view, s_gfx);
    SDL_memcpy(was, s_gfx->framebuffer, sizeof(was));
    dtr_scene_shadow(view, s_gfx, low, 1.0f);
    DTR_ASSERT_EQ_INT(prv_changed(view, was, 4.0f, 1.0f, 4.0f), 16);
    DTR_ASSERT_EQ_INT(prv_changed(view, was, 5.4f, 1.0f, 4.0f), 0);
    DTR_ASSERT_EQ_INT(prv_changed(view, was, 4.0f, 1.0f, 2.6f), 0);

    // From higher up it is a pattern, and from too high it is gone
    SDL_memcpy(s_gfx->framebuffer, was, sizeof(was));
    dtr_scene_shadow(view, s_gfx, air, 1.0f);
    part = prv_changed(view, was, 4.0f, 1.0f, 4.0f);
    DTR_ASSERT(part == 7 || part == 8);
    SDL_memcpy(s_gfx->framebuffer, was, sizeof(was));
    dtr_scene_shadow(view, s_gfx, top, 1.0f);
    DTR_ASSERT_EQ_INT(SDL_memcmp(s_gfx->framebuffer, was, sizeof(was)), 0);

    // Nothing outside the clip, with no size, where nothing is drawn, or without a camera
    dtr_gfx_clip(s_gfx, 0, 0, SIDE, 2);
    dtr_scene_shadow(view, s_gfx, low, 1.0f);
    dtr_gfx_clip_reset(s_gfx);
    dtr_scene_shadow(view, s_gfx, low, 0.0f);
    dtr_scene_shadow(view, s_gfx, low, NAN);
    dtr_scene_shadow(NULL, s_gfx, low, 1.0f);
    view = dtr_scene_look(view, s_gfx, eye, 0.0, -1.1, 1.0);
    dtr_scene_shadow(view, s_gfx, low, 1.0f);
    DTR_ASSERT_EQ_INT(SDL_memcmp(s_gfx->framebuffer, was, sizeof(was)), 0);

    // A wall gets none, and a slope does
    {
        const double from[3] = {3.2, 3.5, 6.0};
        const float  foot[3] = {2.0f, 2.0f, 2.3f};
        const float  ramp[3] = {4.5f, 1.5f, 2.5f};
        dtr_scene_t *wall    = prv_scene(
            "{\"blocks\":[[0,1,1,1,1,1,1],[1,1,1,1,1,1,1]],\"parts\":[{\"size\":[6,3,4],\"cells\":["
            "1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,2,1,0,"
            "0,0,0,"
            "2,1,1,1,1,1,1,1,1,1,1,1,1,1,0,0,0,0,0,0,0,0,0,0,0,0]}]}");

        view = dtr_scene_look(view, s_gfx, from, 0.0, -0.5, 1.0);
        dtr_gfx_cls(s_gfx, 1);
        dtr_scene_draw(wall, view, s_gfx);
        SDL_memcpy(was, s_gfx->framebuffer, sizeof(was));
        dtr_scene_shadow(view, s_gfx, foot, 1.0f);
        DTR_ASSERT_EQ_INT(prv_changed(view, was, 2.0f, 1.9f, 2.0f), 0);
        DTR_ASSERT(prv_changed(view, was, 2.0f, 1.0f, 2.6f) > 8);
        dtr_scene_shadow(view, s_gfx, ramp, 0.5f);
        DTR_ASSERT(prv_changed(view, was, 4.5f, 1.5f, 2.5f) > 8);
        dtr_scene_destroy(wall, s_ctx);
    }

    // With the camera in it
    {
        const double inside[3] = {4.0, 1.3, 4.2};

        view = dtr_scene_look(view, s_gfx, inside, 0.0, -0.3, 1.0);
        dtr_scene_draw(scene, view, s_gfx);
        SDL_memcpy(was, s_gfx->framebuffer, sizeof(was));
        dtr_scene_shadow(view, s_gfx, low, 1.0f);
        DTR_ASSERT(s_gfx->framebuffer[(SIDE * (SIDE - 2)) + 32] != was[(SIDE * (SIDE - 2)) + 32]);
    }
    dtr_scene_view_destroy(view);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** Run a test with the same numbers whatever was run before it */
#define PRV_RUN(test)                                                                              \
    do {                                                                                           \
        s_seed = 11;                                                                               \
        DTR_RUN_TEST(test);                                                                        \
    } while (0)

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

    PRV_RUN(test_changes);
    PRV_RUN(test_change_quads);
    PRV_RUN(test_cut);
    PRV_RUN(test_change_limits);
    PRV_RUN(test_change_at_face_limit);
    PRV_RUN(test_cells);
    PRV_RUN(test_cut_pictures);
    PRV_RUN(test_marks);
    PRV_RUN(test_marks_whole_block);
    PRV_RUN(test_face_block);
    PRV_RUN(test_marks_on_what_is_drawn);
    PRV_RUN(test_move_as_placed);
    PRV_RUN(test_show);
    PRV_RUN(test_hits_shapes);
    PRV_RUN(test_hits);
    PRV_RUN(test_ray);
    PRV_RUN(test_pick);
    PRV_RUN(test_face_on_wall);
    PRV_RUN(test_pick_past_sheet);
    PRV_RUN(test_project);
    PRV_RUN(test_walk);
    PRV_RUN(test_walk_under_ceiling);
    PRV_RUN(test_walk_foot);
    PRV_RUN(test_walk_planks);
    PRV_RUN(test_walk_limits);
    PRV_RUN(test_walk_steps);
    PRV_RUN(test_walk_ends_where_it_fits);
    PRV_RUN(test_set_object);
    PRV_RUN(test_set_object_limits);
    PRV_RUN(test_set_sky);
    PRV_RUN(test_shadow);
    PRV_RUN(test_box_changes);
    PRV_RUN(test_box_limits);

    dtr_gfx_destroy(s_gfx);
    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    DTR_TEST_END();
}
