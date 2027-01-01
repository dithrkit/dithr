/**
 * \file            test_scene.c
 * \brief           Unit tests for 3D scenes: the faces of the blocks, their light, and drawing them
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

/** A scene of JSON, built for tiles of 8 by 8 */
static dtr_scene_t *prv_scene(const char *json)
{
    dtr_scene_t *scene = NULL;

    DTR_ASSERT(dtr_scene_json_parse(s_ctx, json, strlen(json), &scene));
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    return scene;
}

/** One cell with a block of a shape, turned. Its tiles are 1 to 6 by their sides */
static dtr_scene_t *prv_block(int32_t shape, int32_t turn)
{
    char json[256];

    (void)SDL_snprintf(json,
                       sizeof(json),
                       "{\"blocks\":[[%d,1,2,3,4,5,6]],\"light\":{\"sky\":0,\"sun\":200,"
                       "\"sunPitch\":1.5707963},\"parts\":[{\"size\":[1,1,1],\"cells\":[1],"
                       "\"at\":[[0,0,0,%d]]}]}",
                       (int)shape,
                       (int)turn);
    return prv_scene(json);
}

/** A face of a built scene, counting through those of all its parts */
static dtr_scene_face_t *prv_face(const dtr_scene_t *scene, int32_t idx)
{
    for (int32_t at = 0; at < scene->stand_count; ++at) {
        if (idx < scene->stands[at].face_count) {
            return &scene->stands[at].faces[idx];
        }
        idx -= scene->stands[at].face_count;
    }
    return NULL;
}

/**
 * What is inside the faces. Each adds the volume between it and the origin, and takes it away
 * when it is seen from behind: so this is right only if they are all there and face outwards
 */
static float prv_volume(const dtr_scene_t *scene)
{
    float sum = 0.0f;

    for (int32_t idx = 0; idx < scene->face_count; ++idx) {
        const dtr_scene_face_t *face = prv_face(scene, idx);

        for (int32_t at = 1; at + 1 < face->count; ++at) {
            float cross[3];

            dtr_scene_cross(face->pos[0], face->pos[at], face->pos[at + 1], cross);
            for (int32_t axis = 0; axis < 3; ++axis) {
                sum += cross[axis] * face->pos[0][axis] / 6.0f;
            }
        }
    }
    return sum;
}

static bool prv_near(float one, float two)
{
    return fabsf(one - two) < 1e-3f;
}

// ------------------------------------------------------------------
// Faces
// ------------------------------------------------------------------

static void test_shapes(void)
{
    for (int32_t shape = 0; shape < DTR_SHAPE_COUNT; ++shape) {
        for (int32_t turn = 0; turn < 4; ++turn) {
            dtr_scene_t *scene = prv_block(shape, turn);

            DTR_ASSERT_EQ_INT(scene->face_count, (shape == DTR_SHAPE_CUBE) ? 6 : 5);
            DTR_ASSERT(prv_near(prv_volume(scene), (shape == DTR_SHAPE_CUBE) ? 1.0f : 0.5f));
            dtr_scene_destroy(scene, s_ctx);
        }
    }
    DTR_PASS();
}

/** The light at points in the one cell of a scene with the sun above it: a bit for each */
static uint64_t prv_lit_points(const dtr_scene_t *scene)
{
    uint64_t bits = 0;

    for (uint32_t idx = 0; idx < 64; ++idx) {
        const float pos[3] = {((float)(idx & 3u) * 0.25f) + 0.1f,
                              ((float)((idx >> 2) & 3u) * 0.25f) + 0.13f,
                              ((float)(idx >> 4) * 0.25f) + 0.16f};
        uint8_t     lit[2];

        dtr_scene_light_at(scene, pos, lit);
        bits |= (lit[0] > 0) ? (uint64_t)1 << idx : 0u;
    }
    return bits;
}

/** The same by where the sides of the shape are */
static uint64_t prv_open_points(int32_t shape)
{
    uint64_t bits = 0;

    for (uint32_t idx = 0; idx < 64; ++idx) {
        const float x    = ((float)(idx & 3u) * 0.25f) + 0.1f;
        const float y    = ((float)((idx >> 2) & 3u) * 0.25f) + 0.13f;
        const float z    = ((float)(idx >> 4) * 0.25f) + 0.16f;
        bool        open = false;

        switch (shape) {
            case DTR_SHAPE_SLOPE_RIGHT:
                open = y > x;
                break;
            case DTR_SHAPE_SLOPE_LEFT:
                open = y > 1.0f - x;
                break;
            case DTR_SHAPE_SLOPE_FRONT:
                open = y > z;
                break;
            case DTR_SHAPE_SLOPE_BACK:
                open = y > 1.0f - z;
                break;
            case DTR_SHAPE_CUT_RIGHT_FRONT:
                open = x + z > 1.0f;
                break;
            case DTR_SHAPE_CUT_LEFT_FRONT:
                open = z > x;
                break;
            case DTR_SHAPE_CUT_RIGHT_BACK:
                open = x > z;
                break;
            case DTR_SHAPE_CUT_LEFT_BACK:
                open = x + z < 1.0f;
                break;
            default:
                break;
        }
        bits |= open ? (uint64_t)1 << idx : 0u;
    }
    return bits;
}

/** The side that a slope is high on, or the corner that is cut away, by the faces there are */
static int32_t prv_shape_of(const dtr_scene_t *scene)
{
    float sum[3] = {0.0f, 0.0f, 0.0f};

    for (int32_t idx = 0; idx < scene->face_count; ++idx) {
        const dtr_scene_face_t *face = prv_face(scene, idx);

        // The slanted one
        if (fabsf(face->normal[0]) < 0.9f && fabsf(face->normal[1]) < 0.9f &&
            fabsf(face->normal[2]) < 0.9f) {
            SDL_memcpy(sum, face->normal, sizeof(sum));
        }
    }
    if (sum[1] > 0.5f) {
        return (sum[0] < -0.5f) ? DTR_SHAPE_SLOPE_RIGHT :
               (sum[0] > 0.5f)  ? DTR_SHAPE_SLOPE_LEFT :
               (sum[2] < -0.5f) ? DTR_SHAPE_SLOPE_FRONT :
                                  DTR_SHAPE_SLOPE_BACK;
    }
    return DTR_SHAPE_CUT_RIGHT_FRONT + ((sum[0] > 0.0f) ? 0 : 1) + ((sum[2] > 0.0f) ? 0 : 2);
}

static void test_shadows_of_shapes(void)
{
    // What stops the light has the same form as what is drawn, however the part is turned
    for (int32_t shape = 1; shape < DTR_SHAPE_COUNT; ++shape) {
        for (int32_t turn = 0; turn < 4; ++turn) {
            dtr_scene_t *scene = prv_block(shape, turn);

            if (turn == 0) {
                DTR_ASSERT_EQ_INT(prv_shape_of(scene), shape);
            }
            DTR_ASSERT(prv_lit_points(scene) == prv_open_points(prv_shape_of(scene)));
            dtr_scene_destroy(scene, s_ctx);
        }
    }
    DTR_PASS();
}

static void test_neighbors(void)
{
    dtr_scene_t *scene;

    // Two cubes: the sides between them don't show
    scene = prv_scene("{\"blocks\":[[0,1,2,3,4,5,6]],"
                      "\"parts\":[{\"size\":[2,1,1],\"cells\":[1,1]}]}");
    DTR_ASSERT_EQ_INT(scene->face_count, 10);
    DTR_ASSERT(prv_near(prv_volume(scene), 2.0f));
    dtr_scene_destroy(scene, s_ctx);

    // One side without a tile: what is behind it shows
    scene = prv_scene("{\"blocks\":[[0,0,2,3,4,5,6],[0,1,2,3,4,5,6]],"
                      "\"parts\":[{\"size\":[2,1,1],\"cells\":[1,2]}]}");
    DTR_ASSERT_EQ_INT(scene->face_count, 5 + 6);
    dtr_scene_destroy(scene, s_ctx);

    // Slopes beside each other, with a cube that the high side is against
    scene = prv_scene("{\"blocks\":[[0,1,2,3,4,5,6],[1,1,2,3,4,5,6]],"
                      "\"parts\":[{\"size\":[2,1,2],\"cells\":[2,1,2,1]}]}");
    // The slopes: top, bottom, an outer side. The cubes: top, bottom, outer and right
    DTR_ASSERT_EQ_INT(scene->face_count, 6 + 8);
    DTR_ASSERT(prv_near(prv_volume(scene), 3.0f));
    dtr_scene_destroy(scene, s_ctx);

    // Diagonal walls on top of each other
    scene = prv_scene("{\"blocks\":[[5,1,2,3,4,5,6]],"
                      "\"parts\":[{\"size\":[1,2,1],\"cells\":[1,1]}]}");
    DTR_ASSERT_EQ_INT(scene->face_count, 8);
    DTR_ASSERT(prv_near(prv_volume(scene), 1.0f));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

/** The area of all faces that stand in the plane across \p axis at \p place */
static float prv_area_at(const dtr_scene_t *scene, int32_t axis, float place)
{
    float area = 0.0f;

    for (int32_t idx = 0; idx < scene->face_count; ++idx) {
        const dtr_scene_face_t *face = prv_face(scene, idx);
        float                   out[3];
        bool                    there = true;

        for (int32_t at = 0; at < face->count; ++at) {
            there = there && prv_near(face->pos[at][axis], place);
        }
        for (int32_t at = 1; at + 1 < face->count && there; ++at) {
            dtr_scene_cross(face->pos[0], face->pos[at], face->pos[at + 1], out);
            area += fabsf(out[axis]) * 0.5f;
        }
    }
    return area;
}

static void test_slopes_in_a_row(void)
{
    // The high side of each slope is over the foot of the next one, and shows
    for (int32_t shape = DTR_SHAPE_SLOPE_RIGHT; shape <= DTR_SHAPE_SLOPE_BACK; ++shape) {
        const bool   deep = shape >= DTR_SHAPE_SLOPE_FRONT;
        dtr_scene_t *scene;
        char         json[256];

        (void)SDL_snprintf(json,
                           sizeof(json),
                           "{\"blocks\":[[%d,1,1,1,1,1,1]],\"parts\":[{\"size\":[%d,1,%d],"
                           "\"cells\":[1,1]}]}",
                           (int)shape,
                           deep ? 1 : 2,
                           deep ? 2 : 1);
        scene = prv_scene(json);
        DTR_ASSERT(prv_near(prv_area_at(scene, deep ? 2 : 0, 1.0f), 1.0f));
        DTR_ASSERT(prv_near(prv_volume(scene), 1.0f));
        dtr_scene_destroy(scene, s_ctx);
        // Beside each other, what is between them does not
        (void)SDL_snprintf(json,
                           sizeof(json),
                           "{\"blocks\":[[%d,1,1,1,1,1,1]],\"parts\":[{\"size\":[%d,1,%d],"
                           "\"cells\":[1,1]}]}",
                           (int)shape,
                           deep ? 2 : 1,
                           deep ? 1 : 2);
        scene = prv_scene(json);
        DTR_ASSERT(prv_near(prv_area_at(scene, deep ? 0 : 2, 1.0f), 0.0f));
        dtr_scene_destroy(scene, s_ctx);
    }
    DTR_PASS();
}

static void test_halves(void)
{
    dtr_scene_t *scene;

    // All eight, which are a cube with four faces to a side, next to one that hides a side
    scene = prv_scene("{\"blocks\":[[0,1,2,3,4,5,6]],\"parts\":[{\"size\":[2,1,1],"
                      "\"cells\":[0,1],\"halves\":[[0,0,0,1,1,1,1,1,1,1,1]]}]}");
    DTR_ASSERT_EQ_INT(scene->face_count, 20 + 5);
    DTR_ASSERT(prv_near(prv_volume(scene), 2.0f));
    dtr_scene_destroy(scene, s_ctx);

    // Three, in each turn: the light goes past the others
    for (int32_t turn = 0; turn < 4; ++turn) {
        char     json[320];
        uint64_t lit;
        int32_t  count = 0;

        (void)SDL_snprintf(json,
                           sizeof(json),
                           "{\"blocks\":[[0,1,2,3,4,5,6]],\"light\":{\"sky\":0,\"sun\":200,"
                           "\"sunPitch\":1.5707963},\"parts\":[{\"size\":[1,1,1],"
                           "\"at\":[[0,0,0,%d]],\"halves\":[[0,0,0,1,1,0,0,1,0,0,0]]}]}",
                           (int)turn);
        scene = prv_scene(json);
        DTR_ASSERT(prv_near(prv_volume(scene), 3.0f / 8.0f));
        lit = prv_lit_points(scene);
        for (uint32_t idx = 0; idx < 64; ++idx) {
            const float pos[3] = {((float)(idx & 3u) * 0.25f) + 0.1f,
                                  ((float)((idx >> 2) & 3u) * 0.25f) + 0.13f,
                                  ((float)(idx >> 4) * 0.25f) + 0.16f};
            bool        under  = false;

            // Under a face that looks up, and so in the dark
            for (int32_t at = 0; at < scene->face_count; ++at) {
                const dtr_scene_face_t *face = prv_face(scene, at);

                under = under ||
                        (face->normal[1] > 0.5f && face->pos[0][1] > pos[1] &&
                         fabsf(pos[0] - ((face->pos[0][0] + face->pos[2][0]) * 0.5f)) < 0.25f &&
                         fabsf(pos[2] - ((face->pos[0][2] + face->pos[2][2]) * 0.5f)) < 0.25f);
            }
            DTR_ASSERT_EQ_INT((lit >> idx) & 1u, under ? 0 : 1);
            count += under ? 1 : 0;
        }
        DTR_ASSERT_EQ_INT(count, 8 + 16);
        dtr_scene_destroy(scene, s_ctx);
    }
    DTR_PASS();
}

static void test_loose_faces(void)
{
    dtr_scene_t *scene;

    // A parallelogram is one face; one that is bent, or has its tile bent on it, is two; one
    // with no surface is none
    scene = prv_scene("{\"parts\":[{\"size\":[1,1,1],\"faces\":["
                      "[1,1, 0,16,0,0,0, 16,16,0,8,0, 16,0,0,8,8, 0,0,0,0,8],"
                      "[1,1, 0,16,0,0,0, 16,16,4,8,0, 16,0,0,8,8, 0,0,0,0,8],"
                      "[1,1, 0,16,0,0,0, 16,16,0,8,0, 16,0,0,8,8, 0,0,0,2,8],"
                      "[1,1, 0,16,0,0,0, 16,16,0,8,0, 16,16,0,8,8, 0,16,0,0,8]]}]}");
    DTR_ASSERT_EQ_INT(scene->face_count, 1 + 2 + 2);
    DTR_ASSERT_EQ_INT(prv_face(scene, 0)->count, 4);
    DTR_ASSERT_EQ_INT(prv_face(scene, 1)->count, 3);
    DTR_ASSERT(prv_near(prv_face(scene, 0)->normal[2], 1.0f));
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_copies(void)
{
    dtr_scene_t *scene;

    // A part of 3 by 1 by 2, as it is and turned each way: it stays in its box
    scene = prv_scene("{\"blocks\":[[0,1,2,3,4,5,6]],\"parts\":[{\"size\":[3,1,2],"
                      "\"cells\":[1,1,1,1,0,0],"
                      "\"at\":[[0,0,0],[10,0,0,1],[20,0,0,2],[30,0,0,3]]}]}");
    DTR_ASSERT_EQ_INT(scene->size[0], 32);
    DTR_ASSERT_EQ_INT(scene->size[2], 3);
    DTR_ASSERT(prv_near(prv_volume(scene), 16.0f));
    for (int32_t idx = 0; idx < scene->face_count; ++idx) {
        const int32_t place = idx / (scene->face_count / 4);
        const float   wide  = (place % 2 == 0) ? 3.0f : 2.0f;

        for (int32_t at = 0; at < 4; ++at) {
            const float x = prv_face(scene, idx)->pos[at][0] - (float)(place * 10);
            const float z = prv_face(scene, idx)->pos[at][2];

            DTR_ASSERT(x >= 0.0f && x <= wide && z >= 0.0f && z <= 5.0f - wide);
        }
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_too_many_faces(void)
{
    // Every second cell of 32 by 32 by 32, with all sides showing
    dtr_scene_t *scene  = NULL;
    const char   json[] = "{\"blocks\":[[0,1,2,3,4,5,6]],\"parts\":[{\"size\":[32,32,32]}]}";

    DTR_ASSERT(dtr_scene_json_parse(s_ctx, json, strlen(json), &scene));
    for (int32_t idx = 0; idx < 32 * 32 * 32; ++idx) {
        const int32_t odd = (idx & 1) ^ ((idx >> 5) & 1) ^ ((idx >> 10) & 1);

        scene->parts[0].cells[idx] = (uint16_t)odd;
    }
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    DTR_ASSERT_EQ_INT(scene->face_count, CONSOLE_MAX_SCENE_FACES);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Light
// ------------------------------------------------------------------

/** A floor of 9 by 9 with a cube on the middle of it, and something to light it */
static dtr_scene_t *prv_yard(const char *light, const char *objects)
{
    dtr_scene_t *scene = NULL;
    char         json[6000];

    (void)SDL_snprintf(json,
                       sizeof(json),
                       "{\"light\":%s,\"objects\":[%s],\"blocks\":[[0,1,2,3,4,5,6]],"
                       "\"parts\":[{\"size\":[9,2,9]}]}",
                       light,
                       objects);
    DTR_ASSERT(dtr_scene_json_parse(s_ctx, json, strlen(json), &scene));
    for (int32_t idx = 0; idx < 81; ++idx) {
        scene->parts[0].cells[idx] = 1;
    }
    scene->parts[0].cells[81 + 40] = 1;
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    return scene;
}

/** The light in the middle of the top of a cell of its floor */
static const uint8_t *prv_floor(const dtr_scene_t *scene, int32_t x, int32_t z)
{
    for (int32_t idx = 0; idx < scene->face_count; ++idx) {
        const dtr_scene_face_t *face = prv_face(scene, idx);

        if (face->normal[1] > 0.5f && face->pos[0][1] == 1.0f && face->pos[0][0] == (float)x &&
            face->pos[0][2] == (float)z) {
            return face->lit[12];
        }
    }
    DTR_ASSERT(false);
    return NULL;
}

static void test_sun(void)
{
    // From the right, at 45 degrees: as a camera that looks to -90 degrees and up
    dtr_scene_t *scene = prv_yard("{\"sky\":50,\"skyTint\":0,\"sun\":100,\"sunTint\":255,"
                                  "\"sunYaw\":-1.5707963,\"sunPitch\":0.7853982}",
                                  "");

    // The sky is brighter for what faces it
    DTR_ASSERT_EQ_INT(prv_floor(scene, 3, 4)[0], 70);
    DTR_ASSERT_EQ_INT(prv_floor(scene, 3, 4)[1], 0);
    DTR_ASSERT_EQ_INT(prv_floor(scene, 5, 4)[0], 70 + 71);
    DTR_ASSERT_EQ_INT(prv_floor(scene, 3, 3)[0], 70 + 71);
    DTR_ASSERT_EQ_INT(prv_floor(scene, 5, 4)[1], 128);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_lamps(void)
{
    // One beside the cube, and one that doesn't reach anything
    dtr_scene_t   *scene = prv_yard("{\"sky\":0,\"sun\":0}",
                                    "{\"x\":2.5,\"y\":1,\"z\":4.5,\"light\":400,\"tint\":100,"
                                    "\"reach\":8,\"lightY\":0.5},"
                                    "{\"x\":30,\"z\":4,\"light\":4000,\"reach\":5},"
                                    "{\"x\":4,\"z\":4,\"light\":4000,\"reach\":0}");
    const uint8_t *near  = prv_floor(scene, 2, 4);
    const uint8_t *side  = prv_floor(scene, 2, 6);

    DTR_ASSERT(near[0] > side[0] && side[0] > 0);
    DTR_ASSERT_EQ_INT(near[1], 100);
    DTR_ASSERT_EQ_INT(prv_floor(scene, 6, 4)[0], 0); // Behind the cube
    DTR_ASSERT_EQ_INT(prv_floor(scene, 6, 4)[1], 0);
    DTR_ASSERT(prv_floor(scene, 6, 0)[0] > 0);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_many_lamps(void)
{
    // Only the strongest light a face, wherever they are in the list
    char         objects[4096];
    dtr_scene_t *scene;
    size_t       len = 0;

    for (int32_t idx = 0; idx < 40; ++idx) {
        len += (size_t)SDL_snprintf(objects + len,
                                    sizeof(objects) - len,
                                    "%s{\"x\":2.5,\"y\":2,\"z\":2.5,\"light\":%d,\"tint\":%d}",
                                    idx == 0 ? "" : ",",
                                    idx < 20 ? 1 : 4,
                                    idx < 20 ? 255 : 50);
    }
    scene = prv_yard("{\"sky\":0,\"sun\":0}", objects);
    DTR_ASSERT_EQ_INT(prv_floor(scene, 2, 2)[1], 50);
    DTR_ASSERT(prv_floor(scene, 2, 2)[0] > 4);
    DTR_ASSERT(prv_floor(scene, 2, 2)[0] <= DTR_SCENE_FACE_LAMPS * 4);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_light_on_pictures(void)
{
    dtr_scene_t *scene = prv_yard("{\"sky\":0,\"sun\":200,\"sunPitch\":1.5707963}",
                                  "{\"x\":2.5,\"y\":1,\"z\":2.5,\"tile\":1},"
                                  "{\"x\":4.5,\"y\":1.2,\"z\":4.5,\"tile\":1}");

    DTR_ASSERT_EQ_INT(scene->objects[0].lit[0], 200);
    DTR_ASSERT_EQ_INT(scene->objects[1].lit[0], 0); // In the cube
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_light_on_thin_faces(void)
{
    // A plant that the sun is behind, and the same with one side
    dtr_scene_t *scene = prv_scene("{\"light\":{\"sky\":0,\"sun\":100,\"sunYaw\":0,\"sunPitch\":0},"
                                   "\"parts\":[{\"size\":[1,1,1],\"faces\":["
                                   "[1,2, 0,16,8,0,0, 16,16,8,8,0, 16,0,8,8,8, 0,0,8,0,8],"
                                   "[1,1, 0,16,8,0,0, 16,16,8,8,0, 16,0,8,8,8, 0,0,8,0,8]]}]}");

    DTR_ASSERT_EQ_INT(prv_face(scene, 0)->lit[12][0], 100);
    DTR_ASSERT_EQ_INT(prv_face(scene, 1)->lit[12][0], 0);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Drawing
// ------------------------------------------------------------------

/**
 * A sheet of 8 tiles of 8 by 8. Each pixel of tile n, from 0, is 8 * n + 8, with 1 more in the
 * right half, 2 more in the lower half, and 4 more in the last column. Tile 7 is see-through
 */
static void prv_sheet(void)
{
    uint8_t pixels[64 * 8];

    for (int32_t idx = 0; idx < 64 * 8; ++idx) {
        const int32_t x = idx % 64;
        const int32_t y = idx / 64;

        pixels[idx] = (uint8_t)((x / 8) == 7 ? 0 :
                                               8 + ((x / 8) * 8) + ((x % 8 > 3) ? 1 : 0) +
                                                   ((y > 3) ? 2 : 0) + ((x % 8 == 7) ? 4 : 0));
    }
    DTR_ASSERT(dtr_gfx_create_sheet(s_gfx, 64, 8, 8, 8));
    SDL_memcpy(s_gfx->sheet.pixels, pixels, sizeof(pixels));
}

static uint8_t prv_at(int32_t x, int32_t y)
{
    return s_gfx->framebuffer[(y * SIDE) + x];
}

/** Look at a scene from a place, with an empty screen */
static dtr_scene_view_t *
prv_show(const dtr_scene_t *scene, float x, float y, float z, float yaw, float pitch)
{
    const double      pos[3] = {x, y, z};
    dtr_scene_view_t *view   = dtr_scene_look(NULL, s_gfx, pos, yaw, pitch, 1.0);

    DTR_ASSERT_NOT_NULL(view);
    dtr_gfx_cls(s_gfx, 1);
    dtr_scene_draw(scene, view, s_gfx);
    return view;
}

static void test_draw_sides(void)
{
    static const float WHERE[DTR_SIDE_COUNT][5] = {{2.5f, 0.5f, 0.5f, PI / 2.0f, 0.0f},
                                                   {-1.5f, 0.5f, 0.5f, -PI / 2.0f, 0.0f},
                                                   {0.5f, 2.5f, 0.5f, 0.0f, -PI / 2.0f},
                                                   {0.5f, -1.5f, 0.5f, 0.0f, PI / 2.0f},
                                                   {0.5f, 0.5f, 2.5f, 0.0f, 0.0f},
                                                   {0.5f, 0.5f, -1.5f, PI, 0.0f}};
    dtr_scene_t       *scene                    = prv_block(DTR_SHAPE_CUBE, 0);

    // From 1.5 away a side is 42 pixels wide: 11 to 52
    for (int32_t side = 0; side < DTR_SIDE_COUNT; ++side) {
        const uint8_t     base = (uint8_t)(8 + (side * 8));
        dtr_scene_view_t *view = prv_show(
            scene, WHERE[side][0], WHERE[side][1], WHERE[side][2], WHERE[side][3], WHERE[side][4]);

        // The tile is upright, and not mirrored
        DTR_ASSERT_EQ_INT(prv_at(20, 20), base);
        DTR_ASSERT_EQ_INT(prv_at(40, 20), base + 1);
        DTR_ASSERT_EQ_INT(prv_at(20, 40), base + 2);
        DTR_ASSERT_EQ_INT(prv_at(50, 40), base + 7);
        DTR_ASSERT_EQ_INT(prv_at(9, 32), 1);
        DTR_ASSERT_EQ_INT(prv_at(54, 32), 1);
        DTR_ASSERT_EQ_INT(prv_at(32, 9), 1);
        DTR_ASSERT_EQ_INT(prv_at(32, 54), 1);
        dtr_scene_view_destroy(view);
    }
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_draw_slopes(void)
{
    // The top of the tile is where a slope is high, seen from its low side
    static const float YAWS[5] = {0.0f, -PI / 2.0f, PI / 2.0f, PI, 0.0f};

    for (int32_t shape = DTR_SHAPE_SLOPE_RIGHT; shape <= DTR_SHAPE_SLOPE_BACK; ++shape) {
        dtr_scene_t      *scene = prv_block(shape, 0);
        const float       yaw   = YAWS[shape];
        dtr_scene_view_t *view  = prv_show(
            scene, 0.5f + (sinf(yaw) * 1.2f), 1.7f, 0.5f + (cosf(yaw) * 1.2f), yaw, -PI / 4.0f);

        DTR_ASSERT_EQ_INT(prv_at(26, 26), 24);
        DTR_ASSERT_EQ_INT(prv_at(38, 26), 25);
        DTR_ASSERT_EQ_INT(prv_at(26, 38), 26);
        DTR_ASSERT_EQ_INT(prv_at(38, 38), 27);
        dtr_scene_view_destroy(view);
        dtr_scene_destroy(scene, s_ctx);
    }
    DTR_PASS();
}

static void test_draw_walls(void)
{
    static const float YAWS[4]  = {PI / 4.0f, -PI / 4.0f, PI * 0.75f, -PI * 0.75f};
    static const int   TILES[4] = {0, 1, 0, 1};

    // The slanted side has the tile of the side that is to the right or to the left
    for (int32_t cut = 0; cut < 4; ++cut) {
        dtr_scene_t      *scene = prv_block(DTR_SHAPE_CUT_RIGHT_FRONT + cut, 0);
        const float       yaw   = YAWS[cut];
        const int32_t     base  = 8 + (TILES[cut] * 8);
        dtr_scene_view_t *view =
            prv_show(scene, 0.5f + (sinf(yaw) * 1.5f), 0.5f, 0.5f + (cosf(yaw) * 1.5f), yaw, 0.0f);

        DTR_ASSERT_EQ_INT(prv_at(20, 20), base);
        DTR_ASSERT_EQ_INT(prv_at(44, 20), base + 1);
        DTR_ASSERT_EQ_INT(prv_at(20, 44), base + 2);
        DTR_ASSERT_EQ_INT(prv_at(44, 44), base + 3);
        dtr_scene_view_destroy(view);
        dtr_scene_destroy(scene, s_ctx);
    }
    DTR_PASS();
}

static void test_draw_halves(void)
{
    // Eight of them look as one whole cube does, from all sides
    dtr_scene_t *whole = prv_block(DTR_SHAPE_CUBE, 0);
    dtr_scene_t *parts = prv_scene("{\"blocks\":[[0,1,2,3,4,5,6]],\"parts\":[{\"size\":[1,1,1],"
                                   "\"halves\":[[0,0,0,1,1,1,1,1,1,1,1]]}]}");

    for (int32_t idx = 0; idx < 12; ++idx) {
        const float yaw   = (float)idx * 0.55f;
        const float pitch = (float)((idx % 5) - 2) * 0.5f;
        const float x     = 0.5f + (sinf(yaw) * cosf(pitch) * 2.0f);
        const float y     = 0.5f - (sinf(pitch) * 2.0f);
        const float z     = 0.5f + (cosf(yaw) * cosf(pitch) * 2.0f);
        uint8_t     was[SIDE * SIDE];
        int32_t     other = 0;

        dtr_scene_view_destroy(prv_show(whole, x, y, z, yaw, pitch));
        SDL_memcpy(was, s_gfx->framebuffer, sizeof(was));
        dtr_scene_view_destroy(prv_show(parts, x, y, z, yaw, pitch));
        for (int32_t pixel = 0; pixel < SIDE * SIDE; ++pixel) {
            other += (was[pixel] != s_gfx->framebuffer[pixel]) ? 1 : 0;
        }
        // On the edge between two pixels of the tile, one of the screen can go either way
        DTR_ASSERT(other < 100);
    }
    dtr_scene_destroy(whole, s_ctx);
    dtr_scene_destroy(parts, s_ctx);
    DTR_PASS();
}

static void test_depth(void)
{
    // A face far away, one near and a see-through one in front, in an order that isn't theirs
    dtr_scene_t *scene =
        prv_scene("{\"parts\":[{\"size\":[1,1,1],\"faces\":["
                  "[2,1, 0,16,16,0,0, 16,16,16,8,0, 16,0,16,8,8, 0,0,16,0,8],"
                  "[1,1, -32,48,-32,0,0, 48,48,-32,8,0, 48,-32,-32,8,8, -32,-32,-32,0,8],"
                  "[8,1, 0,16,24,0,0, 16,16,24,8,0, 16,0,24,8,8, 0,0,24,0,8]]}]}");
    dtr_scene_view_t *view = prv_show(scene, 0.5f, 0.5f, 3.0f, 0.0f, 0.0f);
    dtr_scene_spr_t   spr  = {0};

    DTR_ASSERT_EQ_INT(prv_at(30, 30), 16);
    DTR_ASSERT_EQ_INT(prv_at(5, 32) & 0x78, 8);

    // A sprite behind the near face shows beside it only, and one in front is over it
    spr.sprite = 2;
    spr.pos[0] = 0.5f;
    spr.pos[1] = -0.5f;
    spr.pos[2] = 0.0f;
    spr.wid    = 2;
    spr.hgt    = 1;
    dtr_scene_spr(&spr, view, s_gfx);
    DTR_ASSERT_EQ_INT(prv_at(30, 30), 16);
    DTR_ASSERT_EQ_INT(prv_at(30, 50) & 0x78, 24); // Under it
    spr.pos[1] = 0.0f;
    spr.pos[2] = 1.5f;
    spr.wid    = 1;
    dtr_scene_spr(&spr, view, s_gfx);
    DTR_ASSERT_EQ_INT(prv_at(30, 30), 24);
    DTR_ASSERT_EQ_INT(prv_at(34, 34), 27);
    spr.pos[2] = 1.6f;
    spr.flip_x = true;
    spr.flip_y = true;
    dtr_scene_spr(&spr, view, s_gfx);
    DTR_ASSERT_EQ_INT(prv_at(30, 30), 27);
    DTR_ASSERT_EQ_INT(prv_at(34, 34), 24);
    // What is no sprite, or goes over the edge of the sheet, is not drawn
    dtr_gfx_cls(s_gfx, 1);
    for (int32_t idx = 0; idx < 5; ++idx) {
        static const int32_t BAD[5][3] = {{-1, 1, 1}, {8, 1, 1}, {7, 2, 1}, {0, 1, 2}, {0, 0, 1}};

        spr.sprite = BAD[idx][0];
        spr.wid    = BAD[idx][1];
        spr.hgt    = BAD[idx][2];
        spr.pos[2] = 2.0f;
        dtr_scene_spr(&spr, view, s_gfx);
    }
    DTR_ASSERT_EQ_INT(prv_at(32, 32), 1);
    dtr_scene_view_destroy(view);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_fill_limit(void)
{
    // Faces over all of the screen, each nearer than the last, and the nearest with a tile of its
    // own
    static const int32_t COUNTS[] = {200, 300};
    static char          json[40000];

    for (int32_t run = 0; run < 2; ++run) {
        size_t len =
            (size_t)SDL_snprintf(json, sizeof(json), "{\"parts\":[{\"size\":[1,1,1],\"faces\":[");
        dtr_scene_view_t *view;
        dtr_scene_t      *scene;

        for (int32_t idx = 0; idx < COUNTS[run]; ++idx) {
            const int32_t deep = idx - 400;

            len += (size_t)SDL_snprintf(json + len,
                                        sizeof(json) - len,
                                        "%s[%d,1, -999,999,%d,0,0, 999,999,%d,8,0,"
                                        " 999,-999,%d,8,8, -999,-999,%d,0,8]",
                                        idx == 0 ? "" : ",",
                                        idx + 1 < COUNTS[run] ? 1 : 2,
                                        (int)deep,
                                        (int)deep,
                                        (int)deep,
                                        (int)deep);
        }
        (void)SDL_snprintf(json + len, sizeof(json) - len, "]}]}");
        scene = prv_scene(json);
        view  = prv_show(scene, 0.0f, 0.0f, 1.0f, 0.0f, 0.0f);
        // Past the limit the rest is left out
        DTR_ASSERT_EQ_INT((prv_at(30, 30) & 0x78) == 16, COUNTS[run] == 200);
        dtr_scene_view_destroy(view);
        dtr_scene_destroy(scene, s_ctx);
    }
    DTR_PASS();
}

static void test_palette_and_clip(void)
{
    dtr_scene_t      *scene = prv_block(DTR_SHAPE_CUBE, 0);
    dtr_scene_view_t *view;

    dtr_gfx_pal(s_gfx, 40, 7, false);
    dtr_gfx_palt(s_gfx, 41, true);
    dtr_gfx_clip(s_gfx, 0, 0, 64, 30);
    view = prv_show(scene, 0.5f, 0.5f, 2.5f, 0.0f, 0.0f);
    DTR_ASSERT_EQ_INT(prv_at(20, 20), 7);
    DTR_ASSERT_EQ_INT(prv_at(40, 20), 1);
    DTR_ASSERT_EQ_INT(prv_at(20, 29), 7);
    dtr_gfx_clip_reset(s_gfx);
    DTR_ASSERT(prv_at(20, 30) != 7);
    dtr_gfx_pal_reset(s_gfx);
    dtr_gfx_palt_reset(s_gfx);
    // With nothing in the clip, and with no camera
    dtr_gfx_clip(s_gfx, 10, 10, 0, 0);
    dtr_scene_draw(scene, view, s_gfx);
    dtr_gfx_clip_reset(s_gfx);
    dtr_scene_draw(scene, NULL, s_gfx);
    dtr_scene_view_destroy(view);
    dtr_scene_view_destroy(NULL);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_draw_light(void)
{
    // 4 levels and 2 tints: the color says which
    static uint8_t table[2 * 4 * 256];
    dtr_scene_t   *scene  = NULL;
    const char     json[] = "{\"light\":{\"sky\":0,\"sun\":0},\"objects\":[{\"tile\":1}],"
                            "\"blocks\":[[0,1,2,3,4,5,6]],"
                            "\"parts\":[{\"size\":[1,1,1],\"cells\":[1]}]}";
    int32_t        half   = 0;

    for (size_t idx = 0; idx < sizeof(table); ++idx) {
        table[idx] = (uint8_t)(100 + (idx >> 8));
    }
    DTR_ASSERT(dtr_scene_json_parse(s_ctx, json, strlen(json), &scene));
    DTR_ASSERT(dtr_scene_build(scene, 8, 8));
    DTR_ASSERT(dtr_gfx_shades(s_gfx, table, 4, 2, true));
    dtr_scene_view_destroy(prv_show(scene, 0.5f, 0.5f, 2.5f, 0.0f, 0.0f));
    DTR_ASSERT_EQ_INT(prv_at(32, 32), 100);

    for (int32_t idx = 0; idx < scene->face_count; ++idx) {
        SDL_memset(prv_face(scene, idx)->lit, 255, sizeof(prv_face(scene, idx)->lit));
    }
    dtr_scene_view_destroy(prv_show(scene, 0.5f, 0.5f, 2.5f, 0.0f, 0.0f));
    for (int32_t idx = 15; idx < 48; ++idx) {
        DTR_ASSERT_EQ_INT(prv_at(idx, 32), 107);
    }

    // From dark at the left to light at the right, and half way a pattern of the levels
    for (int32_t idx = 0; idx < scene->face_count; ++idx) {
        for (int32_t at = 0; at < 25; ++at) {
            prv_face(scene, idx)->lit[at][0] = (uint8_t)((at % 5) * 255 / 4);
            prv_face(scene, idx)->lit[at][1] = 0;
        }
        prv_face(scene, idx)->even = false;
    }
    dtr_scene_view_destroy(prv_show(scene, 0.5f, 0.5f, 2.5f, 0.0f, 0.0f));
    DTR_ASSERT_EQ_INT(prv_at(12, 32), 100);
    DTR_ASSERT_EQ_INT(prv_at(51, 32), 103);
    for (int32_t idx = 0; idx < 16; ++idx) {
        const uint8_t col = prv_at(30 + (idx % 4), 30 + (idx / 4));

        DTR_ASSERT(col == 101 || col == 102);
        half += (col == 102) ? 1 : 0;
    }
    DTR_ASSERT(half > 4 && half < 12);
    // Without the pattern there is one edge between two levels
    DTR_ASSERT(dtr_gfx_shades(s_gfx, table, 4, 2, false));
    dtr_scene_view_destroy(prv_show(scene, 0.5f, 0.5f, 2.5f, 0.0f, 0.0f));
    for (int32_t idx = 13; idx < 50; ++idx) {
        DTR_ASSERT(prv_at(idx, 20) <= prv_at(idx + 1, 20));
        DTR_ASSERT_EQ_INT(prv_at(idx, 20), prv_at(idx, 44));
    }
    dtr_gfx_shades_reset(s_gfx);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

static void test_look(void)
{
    const double      pos[3] = {1.0, 2.0, 3.0};
    const double      bad[3] = {1.0, NAN, 3.0};
    dtr_scene_view_t *view;
    dtr_scene_t      *scene = prv_block(DTR_SHAPE_CUBE, 0);
    dtr_graphics_t   *other = dtr_gfx_create(128, 32);

    DTR_ASSERT_NULL(dtr_scene_look(NULL, s_gfx, bad, 0.0, 0.0, 1.0));
    DTR_ASSERT_NULL(dtr_scene_look(NULL, s_gfx, pos, 0.0, INFINITY, 1.0));
    view = dtr_scene_look(NULL, s_gfx, pos, 0.0, 0.0, 0.0);
    DTR_ASSERT_NOT_NULL(view);
    DTR_ASSERT(view->eye[1] == 2.0f && view->zoom > 0.0f);
    DTR_ASSERT(dtr_scene_look(view, s_gfx, bad, 0.0, 0.0, 1.0) == view);
    DTR_ASSERT(view->eye[1] == 2.0f);
    // For a screen of another size nothing is drawn until the next look
    dtr_gfx_cls(other, 1);
    dtr_scene_draw(scene, view, other);
    view = dtr_scene_look(view, other, pos, 0.5, -0.5, 1.0);
    DTR_ASSERT_NOT_NULL(view);
    dtr_scene_draw(scene, view, other);
    dtr_scene_view_destroy(view);
    dtr_scene_destroy(scene, s_ctx);
    dtr_gfx_destroy(other);
    DTR_PASS();
}

/** The next of some numbers that look random, 0 to 1 */
static double prv_dice(void)
{
    static uint32_t seed = 7;

    seed = (seed * 1664525u) + 1013904223u;
    return (double)(seed >> 8) / 16777216.0;
}

static void test_any_view(void)
{
    // From anywhere, also in a block or on the plane of a face, and with any light
    static uint8_t    table[8 * 64 * 256];
    dtr_scene_t      *scene = prv_yard("{}", "{\"x\":3,\"y\":1,\"z\":3,\"tile\":3,\"light\":900}");
    dtr_scene_view_t *view  = NULL;

    DTR_ASSERT(dtr_gfx_shades(s_gfx, table, 64, 8, true));
    for (int32_t idx = 0; idx < 4000; ++idx) {
        const double  size   = (idx % 50 == 0) ? 1e7 : 12.0;
        const double  pos[3] = {(prv_dice() * size) - 1.0,
                                (double)(int32_t)(prv_dice() * 4.0),
                                (double)(int32_t)(prv_dice() * 9.0)};
        const double  zoom   = (idx % 3 == 0) ? prv_dice() * 200.0 : 1.0;
        const double  pitch  = (idx % 4 == 0) ? 0.0 : (prv_dice() * 4.0) - 2.0;
        const int32_t left   = (int32_t)(prv_dice() * 70.0) - 3;

        dtr_gfx_clip(s_gfx, left, left / 2, (int32_t)(prv_dice() * 70.0), 50);
        view = dtr_scene_look(view, s_gfx, pos, (double)(idx % 16) * (double)PI / 8.0, pitch, zoom);
        DTR_ASSERT_NOT_NULL(view);
        dtr_scene_draw(scene, view, s_gfx);
    }
    dtr_gfx_clip_reset(s_gfx);
    dtr_gfx_shades_reset(s_gfx);
    dtr_scene_view_destroy(view);
    dtr_scene_destroy(scene, s_ctx);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("scene");
    s_rt = JS_NewRuntime();
    JS_SetMaxStackSize(s_rt, 0); // The sanitizers make the frames of the parser larger
    s_ctx = JS_NewContext(s_rt);
    s_gfx = dtr_gfx_create(SIDE, SIDE);
    DTR_ASSERT_NOT_NULL(s_gfx);
    prv_sheet();

    DTR_RUN_TEST(test_shapes);
    DTR_RUN_TEST(test_shadows_of_shapes);
    DTR_RUN_TEST(test_neighbors);
    DTR_RUN_TEST(test_slopes_in_a_row);
    DTR_RUN_TEST(test_halves);
    DTR_RUN_TEST(test_loose_faces);
    DTR_RUN_TEST(test_copies);
    DTR_RUN_TEST(test_too_many_faces);
    DTR_RUN_TEST(test_sun);
    DTR_RUN_TEST(test_lamps);
    DTR_RUN_TEST(test_many_lamps);
    DTR_RUN_TEST(test_light_on_pictures);
    DTR_RUN_TEST(test_light_on_thin_faces);
    DTR_RUN_TEST(test_draw_sides);
    DTR_RUN_TEST(test_draw_slopes);
    DTR_RUN_TEST(test_draw_walls);
    DTR_RUN_TEST(test_draw_halves);
    DTR_RUN_TEST(test_depth);
    DTR_RUN_TEST(test_fill_limit);
    DTR_RUN_TEST(test_palette_and_clip);
    DTR_RUN_TEST(test_draw_light);
    DTR_RUN_TEST(test_look);
    DTR_RUN_TEST(test_any_view);

    dtr_gfx_destroy(s_gfx);
    JS_FreeContext(s_ctx);
    JS_FreeRuntime(s_rt);
    DTR_TEST_END();
}
