/**
 * \file            scene.c
 * \brief           3D scenes: from the cells and the loose faces to the faces that can show
 */

#include "scene.h"

#include <SDL3/SDL.h>
#include <math.h>

/** The corners of each side of a cube, so that a tile stands upright on it */
static const uint8_t CORNERS[DTR_SIDE_COUNT][4][3] = {
    {{1, 1, 1}, {1, 1, 0}, {1, 0, 0}, {1, 0, 1}},
    {{0, 1, 0}, {0, 1, 1}, {0, 0, 1}, {0, 0, 0}},
    {{0, 1, 0}, {1, 1, 0}, {1, 1, 1}, {0, 1, 1}},
    {{0, 0, 1}, {1, 0, 1}, {1, 0, 0}, {0, 0, 0}},
    {{0, 1, 1}, {1, 1, 1}, {1, 0, 1}, {0, 0, 1}},
    {{1, 1, 0}, {0, 1, 0}, {0, 0, 0}, {1, 0, 0}},
};

/** Where in the tile those are */
static const float TEX[4][2] = {{0.0f, 0.0f}, {1.0f, 0.0f}, {1.0f, 1.0f}, {0.0f, 1.0f}};

/** The cell next to each side */
static const int8_t WAYS[DTR_SIDE_COUNT][3] =
    {{1, 0, 0}, {-1, 0, 0}, {0, 1, 0}, {0, -1, 0}, {0, 0, 1}, {0, 0, -1}};

/** The side a slope is high on, and the two sides a diagonal wall goes between, by shape */
static const uint8_t HIGH[5]   = {0, DTR_SIDE_RIGHT, DTR_SIDE_LEFT, DTR_SIDE_FRONT, DTR_SIDE_BACK};
static const uint8_t CUT[4][2] = {{DTR_SIDE_RIGHT, DTR_SIDE_FRONT},
                                  {DTR_SIDE_LEFT, DTR_SIDE_FRONT},
                                  {DTR_SIDE_RIGHT, DTR_SIDE_BACK},
                                  {DTR_SIDE_LEFT, DTR_SIDE_BACK}};
/** The ends of a diagonal wall, x and z, from left to right as seen from outside */
static const uint8_t WALL[4][2][2] = {{{0, 1}, {1, 0}},
                                      {{0, 0}, {1, 1}},
                                      {{1, 1}, {0, 0}},
                                      {{1, 0}, {0, 1}}};

/** Which shape each shape is after a quarter turn to the left */
static const uint8_t TURNED[DTR_SHAPE_COUNT] = {DTR_SHAPE_CUBE,
                                                DTR_SHAPE_SLOPE_BACK,
                                                DTR_SHAPE_SLOPE_FRONT,
                                                DTR_SHAPE_SLOPE_RIGHT,
                                                DTR_SHAPE_SLOPE_LEFT,
                                                DTR_SHAPE_CUT_RIGHT_BACK,
                                                DTR_SHAPE_CUT_RIGHT_FRONT,
                                                DTR_SHAPE_CUT_LEFT_BACK,
                                                DTR_SHAPE_CUT_LEFT_FRONT};

/** Where the faces of a part that stands somewhere go */
typedef struct prv_maker {
    dtr_scene_t            *scene;
    const dtr_scene_part_t *part;
    dtr_scene_place_t       place;
    float                   tile_w;
    float                   tile_h;
    int32_t                 room;   /**< For faces, in the scene's list */
    int32_t                 missed; /**< Faces over the limit */
    bool                    full;   /**< Out of memory */
} prv_maker_t;

// ------------------------------------------------------------------
// Making and freeing
// ------------------------------------------------------------------

void dtr_scene_unbuild(dtr_scene_t *scene)
{
    if (scene == NULL) {
        return;
    }
    DTR_FREE(scene->faces);
    DTR_FREE(scene->solid);
    scene->faces      = NULL;
    scene->solid      = NULL;
    scene->face_count = 0;
    scene->built      = false;
}

void dtr_scene_destroy(dtr_scene_t *scene, JSContext *ctx)
{
    if (scene == NULL) {
        return;
    }
    dtr_scene_unbuild(scene);
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        dtr_scene_part_t *part = &scene->parts[idx];

        DTR_FREE(part->cells);
        DTR_FREE(part->halves);
        DTR_FREE(part->quads);
        DTR_FREE(part->places);
    }
    for (int32_t idx = 0; idx < scene->object_count && ctx != NULL; ++idx) {
        JS_FreeValue(ctx, scene->objects[idx].props);
    }
    DTR_FREE(scene->parts);
    DTR_FREE(scene->objects);
    DTR_FREE(scene->blocks);
    DTR_FREE(scene);
}

// ------------------------------------------------------------------
// Faces
// ------------------------------------------------------------------

/** The size of a part along x or z once it is turned */
static int32_t prv_side(const dtr_scene_part_t *part, uint8_t turn, int32_t axis)
{
    return part->size[((turn & 1u) != 0u && axis != 1) ? 2 - axis : axis];
}

/** A point of a part, in the scene */
static void prv_to_scene(const prv_maker_t *maker, const float pos[3], float out[3])
{
    const dtr_scene_part_t *part = maker->part;
    float                   x    = pos[0];
    float                   z    = pos[2];

    for (uint8_t turn = 0; turn < maker->place.turn; ++turn) {
        float was = x;

        x = z;
        z = (float)prv_side(part, turn, 0) - was;
    }
    out[0] = x + (float)maker->place.pos[0];
    out[1] = pos[1] + (float)maker->place.pos[1];
    out[2] = z + (float)maker->place.pos[2];
}

/** Room for another face, or NULL */
static dtr_scene_face_t *prv_face(prv_maker_t *maker)
{
    dtr_scene_t *scene = maker->scene;

    if (scene->face_count == CONSOLE_MAX_SCENE_FACES) {
        ++maker->missed;
        return NULL;
    }
    if (scene->face_count == maker->room && !maker->full) {
        int32_t           room  = SDL_max(256, maker->room * 2);
        dtr_scene_face_t *faces = DTR_REALLOC(scene->faces, (size_t)room * sizeof(*faces));

        maker->full = faces == NULL;
        if (faces != NULL) {
            scene->faces = faces;
            maker->room  = room;
        }
    }
    return maker->full ? NULL : &scene->faces[scene->face_count];
}

/**
 * Add a face of a part. A corner has x, y, z in the part, and a place in the tile in pixels. One
 * with no surface is left out
 */
static void
prv_add(prv_maker_t *maker, const float corners[][5], uint8_t count, uint16_t tile, bool both)
{
    dtr_scene_face_t *face = (tile == 0) ? NULL : prv_face(maker);
    float             len;

    if (face == NULL) {
        return;
    }
    SDL_zerop(face);
    for (uint8_t idx = 0; idx < count; ++idx) {
        prv_to_scene(maker, corners[idx], face->pos[idx]);
        face->tex[idx][0] = corners[idx][3];
        face->tex[idx][1] = corners[idx][4];
    }
    dtr_scene_cross(face->pos[0], face->pos[1], face->pos[count == 3 ? 2 : 3], face->normal);
    len = sqrtf((face->normal[0] * face->normal[0]) + (face->normal[1] * face->normal[1]) +
                (face->normal[2] * face->normal[2]));
    if (len < 1e-5f) {
        return;
    }
    for (int32_t axis = 0; axis < 3; ++axis) {
        face->normal[axis] /= len;
    }
    face->tile  = tile;
    face->count = count;
    face->both  = both;
    ++maker->scene->face_count;
}

/** How high a slope is over a corner of its cell. 1 for the other shapes */
static float prv_height(uint8_t shape, float x, float z)
{
    switch (shape) {
        case DTR_SHAPE_SLOPE_RIGHT:
            return x;
        case DTR_SHAPE_SLOPE_LEFT:
            return 1.0f - x;
        case DTR_SHAPE_SLOPE_FRONT:
            return z;
        case DTR_SHAPE_SLOPE_BACK:
            return 1.0f - z;
        default:
            return 1.0f;
    }
}

/** Whether a side of a shape is a whole square on the edge of its cell */
static bool prv_whole(uint8_t shape, int32_t side)
{
    if (shape == DTR_SHAPE_CUBE) {
        return true;
    }
    if (shape <= DTR_SHAPE_SLOPE_BACK) {
        return side == DTR_SIDE_BOTTOM || side == HIGH[shape];
    }
    return side != DTR_SIDE_TOP && side != DTR_SIDE_BOTTOM &&
           side != CUT[shape - DTR_SHAPE_CUT_RIGHT_FRONT][0] &&
           side != CUT[shape - DTR_SHAPE_CUT_RIGHT_FRONT][1];
}

/** Whether both shapes leave the same part of the side between two cells open */
static bool prv_alike(uint8_t shape, uint8_t near, int32_t side)
{
    const bool level = side == DTR_SIDE_TOP || side == DTR_SIDE_BOTTOM;

    if (shape != near || shape == DTR_SHAPE_CUBE) {
        return false;
    }
    if (shape > DTR_SHAPE_SLOPE_BACK) {
        return level; // Diagonal walls on top of each other
    }
    // Slopes beside each other. One behind the other, the high side of one is over the other's foot
    return !level && side / 2 != HIGH[shape] / 2;
}

/** What is in a cell of a part: 0 outside it */
static uint16_t prv_cell(const dtr_scene_part_t *part, int32_t x, int32_t y, int32_t z)
{
    if (x < 0 || y < 0 || z < 0 || x >= part->size[0] || y >= part->size[1] || z >= part->size[2]) {
        return 0;
    }
    return part->cells[(((y * part->size[2]) + z) * part->size[0]) + x];
}

/** The block of a half-size cube, by its place in the part in half cells: 0 is none */
static uint16_t prv_half(const dtr_scene_part_t *part, int32_t x, int32_t y, int32_t z)
{
    uint16_t cell;

    if (x < 0 || y < 0 || z < 0) {
        return 0;
    }
    cell = prv_cell(part, x / 2, y / 2, z / 2);
    if ((cell & DTR_SCENE_HALVES) == 0) {
        return cell;
    }
    return part->halves[cell & (DTR_SCENE_HALVES - 1u)][(((y & 1) * 4) + ((z & 1) * 2)) + (x & 1)];
}

/** Whether a side of a cell shows: nothing whole is against it */
static bool prv_shows(const prv_maker_t *maker, const int32_t pos[3], uint8_t shape, int32_t side)
{
    const int8_t            *way  = WAYS[side];
    const int32_t            back = side ^ 1;
    const dtr_scene_block_t *near;
    uint16_t                 cell;

    cell = prv_cell(maker->part, pos[0] + way[0], pos[1] + way[1], pos[2] + way[2]);
    if (cell == 0) {
        return true;
    }
    if ((cell & DTR_SCENE_HALVES) != 0) {
        // The four half-size cubes on that side
        const uint16_t *halves = maker->part->halves[cell & (DTR_SCENE_HALVES - 1u)];

        for (int32_t half = 0; half < 8; ++half) {
            const int32_t at[3] = {half & 1, half >> 2, (half >> 1) & 1};
            const bool    faces = at[side / 2] == ((way[side / 2] > 0) ? 0 : 1);

            if (faces && maker->scene->blocks[halves[half]].tiles[back] == 0) {
                return true;
            }
        }
        return false;
    }
    near = &maker->scene->blocks[cell];
    return near->tiles[back] == 0 ||
           (!prv_whole(near->shape, back) && !prv_alike(shape, near->shape, side));
}

/** The top of a slope: the rows of its tile run along it, with the top one where it is high */
static void prv_add_slope(prv_maker_t *maker, const int32_t pos[3], const dtr_scene_block_t *block)
{
    float corners[4][5];

    for (int32_t idx = 0; idx < 4; ++idx) {
        const uint8_t *corner = CORNERS[DTR_SIDE_TOP][idx];
        const float    x      = corner[0];
        const float    z      = corner[2];
        const float    high   = prv_height(block->shape, x, z);
        float          tex_u  = x;

        if (block->shape == DTR_SHAPE_SLOPE_RIGHT) {
            tex_u = z;
        } else if (block->shape == DTR_SHAPE_SLOPE_LEFT) {
            tex_u = 1.0f - z;
        } else if (block->shape == DTR_SHAPE_SLOPE_FRONT) {
            tex_u = 1.0f - x;
        }
        corners[idx][0] = (float)pos[0] + x;
        corners[idx][1] = (float)pos[1] + high;
        corners[idx][2] = (float)pos[2] + z;
        corners[idx][3] = tex_u * maker->tile_w;
        corners[idx][4] = (1.0f - high) * maker->tile_h;
    }
    prv_add(maker, (const float (*)[5])corners, 4, block->tiles[DTR_SIDE_TOP], false);
}

/** The slanted side of a diagonal wall */
static void prv_add_wall(prv_maker_t *maker, const int32_t pos[3], const dtr_scene_block_t *block)
{
    const int32_t cut = block->shape - DTR_SHAPE_CUT_RIGHT_FRONT;
    float         corners[4][5];

    for (int32_t idx = 0; idx < 4; ++idx) {
        const uint8_t *end = WALL[cut][(idx == 1 || idx == 2) ? 1 : 0];

        corners[idx][0] = (float)(pos[0] + end[0]);
        corners[idx][1] = (float)(pos[1] + ((idx < 2) ? 1 : 0));
        corners[idx][2] = (float)(pos[2] + end[1]);
        corners[idx][3] = TEX[idx][0] * maker->tile_w;
        corners[idx][4] = TEX[idx][1] * maker->tile_h;
    }
    prv_add(maker, (const float (*)[5])corners, 4, block->tiles[CUT[cut][0]], false);
}

/** Whether a corner of a cell, seen from above, is the one a shape has cut away */
static bool prv_cut_away(uint8_t shape, const uint8_t corner[3])
{
    const uint8_t *cut;

    if (shape < DTR_SHAPE_CUT_RIGHT_FRONT) {
        return false;
    }
    cut = CUT[shape - DTR_SHAPE_CUT_RIGHT_FRONT];
    return corner[0] == ((cut[0] == DTR_SIDE_RIGHT) ? 1 : 0) &&
           corner[2] == ((cut[1] == DTR_SIDE_FRONT) ? 1 : 0);
}

/** A side of a cell that is on the edge of it: a square, or what the shape leaves of it */
static void
prv_add_side(prv_maker_t *maker, const int32_t pos[3], const dtr_scene_block_t *block, int32_t side)
{
    float   corners[4][5];
    uint8_t count = 0;

    for (int32_t idx = 0; idx < 4; ++idx) {
        const uint8_t *corner = CORNERS[side][idx];
        const float    high   = prv_height(block->shape, corner[0], corner[2]);

        // A corner is gone when it is cut away, or where a slope comes down to the floor
        if (prv_cut_away(block->shape, corner) || (corner[1] == 1 && high == 0.0f)) {
            continue;
        }
        for (int32_t axis = 0; axis < 3; ++axis) {
            corners[count][axis] = (float)(pos[axis] + corner[axis]);
        }
        corners[count][3] = TEX[idx][0] * maker->tile_w;
        corners[count][4] = TEX[idx][1] * maker->tile_h;
        ++count;
    }
    if (count >= 3) {
        prv_add(maker, (const float (*)[5])corners, count, block->tiles[side], false);
    }
}

static void prv_add_block(prv_maker_t *maker, const int32_t pos[3], const dtr_scene_block_t *block)
{
    const bool slope =
        block->shape >= DTR_SHAPE_SLOPE_RIGHT && block->shape < DTR_SHAPE_CUT_RIGHT_FRONT;
    const bool wall = block->shape >= DTR_SHAPE_CUT_RIGHT_FRONT;

    for (int32_t side = 0; side < DTR_SIDE_COUNT; ++side) {
        if (slope && side == DTR_SIDE_TOP) {
            prv_add_slope(maker, pos, block);
            continue;
        }
        if (wall && side == CUT[block->shape - DTR_SHAPE_CUT_RIGHT_FRONT][0]) {
            prv_add_wall(maker, pos, block);
            continue;
        }
        if (prv_shows(maker, pos, block->shape, side)) {
            prv_add_side(maker, pos, block, side);
        }
    }
}

/** Whether the side of a half-size cube shows, by its place in half cells */
static bool prv_half_shows(const prv_maker_t *maker, const int32_t pos[3], int32_t side)
{
    const int8_t            *way = WAYS[side];
    const dtr_scene_block_t *near;

    near = &maker->scene
                ->blocks[prv_half(maker->part, pos[0] + way[0], pos[1] + way[1], pos[2] + way[2])];
    return near->tiles[side ^ 1] == 0 || !prv_whole(near->shape, side ^ 1);
}

/** A cell of half-size cubes: each shows a quarter of its tiles */
static void prv_add_halves(prv_maker_t *maker, const int32_t pos[3], const uint16_t halves[8])
{
    for (int32_t half = 0; half < 8; ++half) {
        const int32_t            at[3] = {(pos[0] * 2) + (half & 1),
                                          (pos[1] * 2) + (half >> 2),
                                          (pos[2] * 2) + ((half >> 1) & 1)};
        const dtr_scene_block_t *block = &maker->scene->blocks[halves[half]];

        for (int32_t side = 0; side < DTR_SIDE_COUNT && halves[half] != 0; ++side) {
            float corners[4][5];

            if (!prv_half_shows(maker, at, side)) {
                continue;
            }
            for (int32_t idx = 0; idx < 4; ++idx) {
                const uint8_t *corner = CORNERS[side][idx];
                float          in_cell[3];
                float          across;
                float          down;

                for (int32_t axis = 0; axis < 3; ++axis) {
                    corners[idx][axis] = (float)(at[axis] + corner[axis]) * 0.5f;
                    in_cell[axis]      = corners[idx][axis] - (float)pos[axis];
                }
                // Where the corner is on the tile of a whole cube
                across = (side < DTR_SIDE_TOP) ? in_cell[2] : in_cell[0];
                down   = (side == DTR_SIDE_TOP || side == DTR_SIDE_BOTTOM) ? in_cell[2] :
                                                                             1.0f - in_cell[1];
                if (side == DTR_SIDE_RIGHT || side == DTR_SIDE_BACK) {
                    across = 1.0f - across;
                } else if (side == DTR_SIDE_BOTTOM) {
                    down = 1.0f - down;
                }
                corners[idx][3] = across * maker->tile_w;
                corners[idx][4] = down * maker->tile_h;
            }
            prv_add(maker, (const float (*)[5])corners, 4, block->tiles[side], false);
        }
    }
}

/** Whether the four corners are a flat parallelogram, in the scene and on the tile */
static bool prv_even(const float corners[4][5])
{
    for (int32_t axis = 0; axis < 5; ++axis) {
        if (corners[0][axis] + corners[2][axis] != corners[1][axis] + corners[3][axis]) {
            return false;
        }
    }
    return true;
}

static void prv_add_quad(prv_maker_t *maker, const dtr_scene_quad_t *quad)
{
    float corners[4][5];

    for (int32_t idx = 0; idx < 4; ++idx) {
        for (int32_t axis = 0; axis < 3; ++axis) {
            corners[idx][axis] = (float)quad->pos[idx][axis] / (float)DTR_SCENE_STEPS;
        }
        corners[idx][3] = (float)quad->tex[idx][0];
        corners[idx][4] = (float)quad->tex[idx][1];
    }
    if (prv_even((const float (*)[5])corners)) {
        prv_add(maker, (const float (*)[5])corners, 4, quad->tile, quad->both);
        return;
    }
    // A face is drawn with one slant, for its surface and its tile: this one has two
    prv_add(maker, (const float (*)[5])corners, 3, quad->tile, quad->both);
    SDL_memcpy(corners[1], corners[2], sizeof(corners[1]));
    SDL_memcpy(corners[2], corners[3], sizeof(corners[2]));
    prv_add(maker, (const float (*)[5])corners, 3, quad->tile, quad->both);
}

// ------------------------------------------------------------------
// What stops light
// ------------------------------------------------------------------

/** The half-size cubes of a cell there are, a bit each, after some quarter turns to the left */
static uint32_t prv_half_bits(const uint16_t halves[8], uint8_t turn)
{
    uint32_t bits = 0;

    for (uint32_t half = 0; half < 8; ++half) {
        uint32_t x = half & 1u;
        uint32_t z = (half >> 1) & 1u;

        for (uint8_t idx = 0; idx < turn; ++idx) {
            uint32_t was = x;

            x = z;
            z = 1u - was;
        }
        if (halves[half] != 0) {
            bits |= 1u << ((half & 4u) | (z << 1) | x);
        }
    }
    return bits;
}

/** Put a cell of a part in the scene's grid. Where there is something already, the larger stays */
static void prv_fill(const prv_maker_t *maker, const int32_t pos[3], uint16_t cell)
{
    dtr_scene_t *scene  = maker->scene;
    const float  mid[3] = {(float)pos[0] + 0.5f, (float)pos[1] + 0.5f, (float)pos[2] + 0.5f};
    float        out[3];
    uint8_t      shape = 0;
    uint16_t     what;
    uint16_t    *to;

    prv_to_scene(maker, mid, out);
    to = &scene->solid[((((int32_t)out[1] * scene->size[2]) + (int32_t)out[2]) * scene->size[0]) +
                       (int32_t)out[0]];
    if ((cell & DTR_SCENE_HALVES) != 0) {
        uint32_t bits =
            prv_half_bits(maker->part->halves[cell & (DTR_SCENE_HALVES - 1u)], maker->place.turn);

        what = (bits == 0xffu) ? 1u : (uint16_t)(bits << 8);
        // Two parts can each have some of a cell's
        if (*to == 0 || (*to & 0xffu) == 0) {
            what |= *to;
        }
    } else {
        shape = scene->blocks[cell].shape;
        for (uint8_t turn = 0; turn < maker->place.turn; ++turn) {
            shape = TURNED[shape];
        }
        what = (uint16_t)(shape + 1u);
    }
    if (*to == 0 || what == 1 || (*to & 0xffu) == 0) {
        *to = what;
    }
}

/** Make the grid, as large as the parts reach */
static bool prv_make_grid(dtr_scene_t *scene)
{
    for (int32_t axis = 0; axis < 3; ++axis) {
        scene->size[axis] = 1;
    }
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        const dtr_scene_part_t *part = &scene->parts[idx];

        for (int32_t at = 0; at < part->place_count; ++at) {
            const dtr_scene_place_t *place = &part->places[at];

            for (int32_t axis = 0; axis < 3; ++axis) {
                int32_t end = place->pos[axis] + prv_side(part, place->turn, axis);

                scene->size[axis] = SDL_max(scene->size[axis], end);
            }
        }
    }
    scene->solid =
        DTR_CALLOC((size_t)scene->size[0] * (size_t)scene->size[1] * (size_t)scene->size[2],
                   sizeof(*scene->solid));
    return scene->solid != NULL;
}

// ------------------------------------------------------------------
// Building
// ------------------------------------------------------------------

static void prv_place_part(prv_maker_t *maker)
{
    const dtr_scene_part_t *part = maker->part;
    int32_t                 pos[3];

    for (pos[1] = 0; pos[1] < part->size[1]; ++pos[1]) {
        for (pos[2] = 0; pos[2] < part->size[2]; ++pos[2]) {
            for (pos[0] = 0; pos[0] < part->size[0]; ++pos[0]) {
                const uint16_t cell = prv_cell(part, pos[0], pos[1], pos[2]);

                if (cell == 0) {
                    continue;
                }
                prv_fill(maker, pos, cell);
                if ((cell & DTR_SCENE_HALVES) != 0) {
                    prv_add_halves(maker, pos, part->halves[cell & (DTR_SCENE_HALVES - 1u)]);
                } else {
                    prv_add_block(maker, pos, &maker->scene->blocks[cell]);
                }
            }
        }
    }
    for (int32_t idx = 0; idx < part->quad_count; ++idx) {
        prv_add_quad(maker, &part->quads[idx]);
    }
}

bool dtr_scene_build(dtr_scene_t *scene, int32_t tile_w, int32_t tile_h)
{
    prv_maker_t maker = {0};

    dtr_scene_unbuild(scene);
    maker.scene   = scene;
    maker.tile_w  = (float)tile_w;
    maker.tile_h  = (float)tile_h;
    scene->tile_w = tile_w;
    scene->tile_h = tile_h;
    // Once, also when it fails: a game asks for it in every frame
    scene->built = true;
    if (!prv_make_grid(scene)) {
        return false;
    }
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        maker.part = &scene->parts[idx];
        for (int32_t at = 0; at < maker.part->place_count; ++at) {
            maker.place = maker.part->places[at];
            prv_place_part(&maker);
        }
    }
    if (maker.missed > 0) {
        SDL_Log("scene '%s': %d faces are left out, as at most %d can show",
                scene->name,
                (int)maker.missed,
                CONSOLE_MAX_SCENE_FACES);
    }
    if (maker.full) {
        SDL_Log("scene '%s': out of memory", scene->name);
        dtr_scene_unbuild(scene);
        scene->built = true;
        return false;
    }
    dtr_scene_light(scene);
    return true;
}
