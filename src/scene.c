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

/** ...and each side */
static const uint8_t TURNED_SIDE[DTR_SIDE_COUNT] =
    {DTR_SIDE_BACK, DTR_SIDE_FRONT, DTR_SIDE_TOP, DTR_SIDE_BOTTOM, DTR_SIDE_RIGHT, DTR_SIDE_LEFT};

/** Most faces of one cell: eight cubes of half the size */
#define PRV_CELL_FACES (8 * DTR_SIDE_COUNT)

/** Higher than any scene, and than its loose faces */
#define PRV_NO_CUT (1 << 20)

/** Where the faces of a part that stands somewhere go */
typedef struct prv_maker {
    dtr_scene_t            *scene;
    const dtr_scene_part_t *part;
    dtr_scene_place_t       place;
    float                   tile_w;
    float                   tile_h;
    dtr_scene_face_t       *faces;
    int32_t                 count;
    int32_t                 room;    /**< For faces */
    bool                    grows;   /**< There can be more room, as faces is from DTR_MALLOC */
    int32_t                 cell[3]; /**< What the faces belong to */
    int32_t                 side;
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
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        DTR_FREE(scene->stands[idx].faces);
    }
    DTR_FREE(scene->stands);
    DTR_FREE(scene->solid);
    scene->stands       = NULL;
    scene->solid        = NULL;
    scene->stand_count  = 0;
    scene->face_count   = 0;
    scene->change_count = 0;
    scene->missed       = false;
    scene->stale        = false;
    scene->built        = false;
}

void dtr_scene_part_free(dtr_scene_part_t *part)
{
    DTR_FREE(part->cells);
    DTR_FREE(part->halves);
    DTR_FREE(part->quads);
    DTR_FREE(part->places);
}

void dtr_scene_destroy(dtr_scene_t *scene, JSContext *ctx)
{
    if (scene == NULL) {
        return;
    }
    dtr_scene_unbuild(scene);
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        dtr_scene_part_free(&scene->parts[idx]);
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

void dtr_scene_place_to(const dtr_scene_part_t  *part,
                        const dtr_scene_place_t *place,
                        const float              pos[3],
                        float                    out[3])
{
    float x = pos[0];
    float z = pos[2];

    for (uint32_t turn = 0; turn < place->turn; ++turn) {
        const float was = x;

        x = z;
        z = (float)dtr_scene_part_side(part, turn, 0) - was;
    }
    out[0] = x + (float)place->pos[0];
    out[1] = pos[1] + (float)place->pos[1];
    out[2] = z + (float)place->pos[2];
}

void dtr_scene_place_from(const dtr_scene_part_t  *part,
                          const dtr_scene_place_t *place,
                          const float              pos[3],
                          float                    out[3])
{
    float x = pos[0] - (float)place->pos[0];
    float z = pos[2] - (float)place->pos[2];

    for (uint32_t turn = place->turn; turn > 0; --turn) {
        const float was = z;

        z = x;
        x = (float)dtr_scene_part_side(part, turn - 1, 0) - was;
    }
    out[0] = x;
    out[1] = pos[1] - (float)place->pos[1];
    out[2] = z;
}

uint8_t dtr_scene_turn_shape(uint8_t shape, uint32_t turns)
{
    for (uint32_t turn = 0; turn < (turns & 3u); ++turn) {
        shape = TURNED[shape];
    }
    return shape;
}

uint8_t dtr_scene_turn_side(uint8_t side, uint32_t turns)
{
    for (uint32_t turn = 0; turn < (turns & 3u); ++turn) {
        side = TURNED_SIDE[side];
    }
    return side;
}

/** Room for another face, or NULL */
static dtr_scene_face_t *prv_face(prv_maker_t *maker)
{
    if (maker->scene->face_count >= CONSOLE_MAX_SCENE_FACES) {
        ++maker->missed;
        return NULL;
    }
    if (maker->count == maker->room && !maker->full) {
        int32_t           room  = SDL_max(16, maker->room * 2);
        dtr_scene_face_t *faces = NULL;

        if (maker->grows) {
            faces = DTR_REALLOC(maker->faces, (size_t)room * sizeof(*faces));
        }
        maker->full = faces == NULL;
        if (faces != NULL) {
            maker->faces = faces;
            maker->room  = room;
        }
    }
    return maker->full ? NULL : &maker->faces[maker->count];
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
        dtr_scene_place_to(maker->part, &maker->place, corners[idx], face->pos[idx]);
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
    face->stale = true;
    face->side  = (uint8_t)maker->side;
    for (int32_t axis = 0; axis < 3; ++axis) {
        face->cell[axis] = (int16_t)maker->cell[axis];
    }
    ++maker->count;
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

/** The height that cells are left out from: past the highest one when none are */
static int32_t prv_cut(const dtr_scene_t *scene)
{
    return scene->cuts ? scene->cut : PRV_NO_CUT;
}

/** What is in a cell of the part that faces are made for: 0 when it is left out */
static uint16_t prv_cell(const prv_maker_t *maker, int32_t x, int32_t y, int32_t z)
{
    if (y + maker->place.pos[1] >= prv_cut(maker->scene)) {
        return 0;
    }
    return dtr_scene_part_cell(maker->part, x, y, z);
}

/** The block of a half-size cube, by its place in the part in half cells: 0 is none */
static uint16_t prv_half(const prv_maker_t *maker, int32_t x, int32_t y, int32_t z)
{
    uint16_t cell;

    if (x < 0 || y < 0 || z < 0) {
        return 0;
    }
    cell = prv_cell(maker, x / 2, y / 2, z / 2);
    if ((cell & DTR_SCENE_HALVES) == 0) {
        return cell;
    }
    return maker->part
        ->halves[cell & (DTR_SCENE_HALVES - 1u)][(((y & 1) * 4) + ((z & 1) * 2)) + (x & 1)];
}

/** Whether a side of a cell shows: nothing whole is against it */
static bool prv_shows(const prv_maker_t *maker, const int32_t pos[3], uint8_t shape, int32_t side)
{
    const int8_t            *way  = WAYS[side];
    const int32_t            back = side ^ 1;
    const dtr_scene_block_t *near;
    uint16_t                 cell;

    cell = prv_cell(maker, pos[0] + way[0], pos[1] + way[1], pos[2] + way[2]);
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
        maker->side = side;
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

    near =
        &maker->scene->blocks[prv_half(maker, pos[0] + way[0], pos[1] + way[1], pos[2] + way[2])];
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
            maker->side = side;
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

/** Whether a loose face is left out. One a little lower than the cut is of the cells over it */
static bool prv_quad_cut(const prv_maker_t *maker, const dtr_scene_quad_t *quad)
{
    const int32_t over = prv_cut(maker->scene) - maker->place.pos[1];
    int32_t       low  = quad->pos[0][1];

    for (int32_t idx = 1; idx < 4; ++idx) {
        low = SDL_min(low, quad->pos[idx][1]);
    }
    return low > (over * DTR_SCENE_STEPS) - (DTR_SCENE_STEPS / 2);
}

static void prv_add_quad(prv_maker_t *maker, const dtr_scene_quad_t *quad)
{
    float corners[4][5];

    if (prv_quad_cut(maker, quad)) {
        return;
    }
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
static uint32_t prv_half_bits(const uint16_t halves[8], uint32_t turns)
{
    uint32_t bits = 0;

    for (uint32_t half = 0; half < 8; ++half) {
        uint32_t x = half & 1u;
        uint32_t z = (half >> 1) & 1u;

        for (uint32_t idx = 0; idx < turns; ++idx) {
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

/** Put a cell in the scene's grid. Where there is something already, the larger stays */
static void prv_fill(const dtr_scene_t      *scene,
                     const dtr_scene_part_t *part,
                     uint32_t                turns,
                     uint16_t                cell,
                     uint16_t               *to)
{
    uint16_t what;

    if ((cell & DTR_SCENE_HALVES) != 0) {
        uint32_t bits = prv_half_bits(part->halves[cell & (DTR_SCENE_HALVES - 1u)], turns);

        what = (bits == 0xffu) ? 1u : (uint16_t)(bits << 8);
        // Two parts can each have some of a cell's
        if (*to == 0 || (*to & 0xffu) == 0) {
            what |= *to;
        }
    } else {
        what = (uint16_t)(dtr_scene_turn_shape(scene->blocks[cell].shape, turns) + 1u);
    }
    if (*to == 0 || what == 1 || (*to & 0xffu) == 0) {
        *to = what;
    }
}

/** Where a part is in the grid, by the nearest cells. Some of that can be outside it */
static dtr_scene_box_t prv_stand_box(const dtr_scene_t *scene, const dtr_scene_stand_t *stand)
{
    const dtr_scene_part_t *part = &scene->parts[stand->part];
    dtr_scene_box_t         box;
    float                   low[3];
    float                   high[3];

    for (int32_t axis = 0; axis < 3; ++axis) {
        low[axis]  = (float)stand->place.pos[axis];
        high[axis] = low[axis] + (float)dtr_scene_part_side(part, stand->place.turn, axis);
    }
    dtr_scene_pose_to(&stand->snap, low, low);
    dtr_scene_pose_to(&stand->snap, high, high);
    for (int32_t axis = 0; axis < 3; ++axis) {
        box.low[axis]  = (int32_t)lroundf(fminf(low[axis], high[axis]));
        box.high[axis] = (int32_t)lroundf(fmaxf(low[axis], high[axis]));
    }
    return box;
}

/** Keep what is in both boxes. false if nothing is */
static bool prv_box_cut(dtr_scene_box_t *box, const dtr_scene_box_t *other)
{
    bool some = true;

    for (int32_t axis = 0; axis < 3; ++axis) {
        box->low[axis]  = SDL_max(box->low[axis], other->low[axis]);
        box->high[axis] = SDL_min(box->high[axis], other->high[axis]);
        some            = some && box->low[axis] < box->high[axis];
    }
    return some;
}

/** Work out a box of the grid from the parts that are not hidden */
static void prv_stamp(dtr_scene_t *scene, const dtr_scene_box_t *box)
{
    for (int32_t y = box->low[1]; y < box->high[1]; ++y) {
        for (int32_t z = box->low[2]; z < box->high[2]; ++z) {
            SDL_memset(&scene->solid[(((y * scene->size[2]) + z) * scene->size[0]) + box->low[0]],
                       0,
                       (size_t)(box->high[0] - box->low[0]) * sizeof(*scene->solid));
        }
    }
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        const dtr_scene_stand_t *stand = &scene->stands[idx];
        const dtr_scene_part_t  *part  = &scene->parts[stand->part];
        const uint32_t           turns = dtr_scene_stand_turns(stand);
        dtr_scene_box_t          both  = prv_stand_box(scene, stand);

        if (part->hidden || !prv_box_cut(&both, box)) {
            continue;
        }
        both.high[1] = SDL_min(both.high[1], prv_cut(scene));
        for (int32_t y = both.low[1]; y < both.high[1]; ++y) {
            for (int32_t z = both.low[2]; z < both.high[2]; ++z) {
                uint16_t *to =
                    &scene->solid[(ptrdiff_t)((y * scene->size[2]) + z) * scene->size[0]];

                for (int32_t x = both.low[0]; x < both.high[0]; ++x) {
                    float    pos[3] = {(float)x + 0.5f, (float)y + 0.5f, (float)z + 0.5f};
                    uint16_t cell;

                    if (!stand->snap.still) {
                        dtr_scene_pose_from(&stand->snap, pos, pos);
                    }
                    dtr_scene_place_from(part, &stand->place, pos, pos);
                    cell = dtr_scene_part_cell(
                        part, (int32_t)pos[0], (int32_t)pos[1], (int32_t)pos[2]);
                    if (cell != 0) {
                        prv_fill(scene, part, turns, cell, &to[x]);
                    }
                }
            }
        }
    }
}

/** Work out a box of the grid again, and keep the part of it that is not as it was in \p box */
static bool prv_stamp_again(dtr_scene_t *scene, dtr_scene_box_t *box)
{
    const dtr_scene_box_t all  = {{0, 0, 0}, {scene->size[0], scene->size[1], scene->size[2]}};
    dtr_scene_box_t       less = {{0, 0, 0}, {0, 0, 0}};
    bool                  some = false;
    uint16_t             *old;
    size_t                used = 0;
    size_t                wide;

    if (!prv_box_cut(box, &all)) {
        return false;
    }
    wide = (size_t)(box->high[0] - box->low[0]);
    old  = DTR_MALLOC(wide * (size_t)(box->high[1] - box->low[1]) *
                      (size_t)(box->high[2] - box->low[2]) * sizeof(*old));
    for (int32_t pass = 0; pass < 2; ++pass) {
        used = 0;
        for (int32_t y = box->low[1]; y < box->high[1] && old != NULL; ++y) {
            for (int32_t z = box->low[2]; z < box->high[2]; ++z) {
                const uint16_t *row =
                    &scene->solid[(((y * scene->size[2]) + z) * scene->size[0]) + box->low[0]];

                if (pass == 0) {
                    SDL_memcpy(&old[used], row, wide * sizeof(*old));
                }
                for (int32_t x = 0; x < (int32_t)wide && pass == 1; ++x) {
                    const int32_t pos[3] = {box->low[0] + x, y, z};

                    if (row[x] == old[used + (size_t)x]) {
                        continue;
                    }
                    for (int32_t axis = 0; axis < 3; ++axis) {
                        less.low[axis] = some ? SDL_min(less.low[axis], pos[axis]) : pos[axis];
                        less.high[axis] =
                            some ? SDL_max(less.high[axis], pos[axis] + 1) : pos[axis] + 1;
                    }
                    some = true;
                }
                used += wide;
            }
        }
        if (pass == 0) {
            prv_stamp(scene, box);
        }
    }
    if (old == NULL) {
        return true; // With no memory to compare them, all of it may have changed
    }
    DTR_FREE(old);
    *box = less;
    return some;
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
                int32_t end = place->pos[axis] + dtr_scene_part_side(part, place->turn, axis);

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

/** The faces of a cell of the part */
static void prv_add_cell(prv_maker_t *maker, const int32_t pos[3])
{
    const uint16_t cell = prv_cell(maker, pos[0], pos[1], pos[2]);

    for (int32_t axis = 0; axis < 3; ++axis) {
        maker->cell[axis] = pos[axis];
    }
    if ((cell & DTR_SCENE_HALVES) != 0) {
        prv_add_halves(maker, pos, maker->part->halves[cell & (DTR_SCENE_HALVES - 1u)]);
    } else if (cell != 0) {
        prv_add_block(maker, pos, &maker->scene->blocks[cell]);
    }
}

/** Make the loose faces of the part from one on. Each keeps its number */
static void prv_add_quads(prv_maker_t *maker, int32_t first, int32_t count)
{
    maker->side = DTR_SIDE_COUNT;
    SDL_zeroa(maker->cell);
    for (int32_t idx = first; idx < first + count; ++idx) {
        maker->cell[0] = idx;
        prv_add_quad(maker, &maker->part->quads[idx]);
    }
}

/** Work out the box that a stand is in: its cells, and its loose faces, also those left out */
static void prv_bounds(const dtr_scene_part_t *part, dtr_scene_stand_t *stand)
{
    for (int32_t axis = 0; axis < 3; ++axis) {
        stand->low[axis] = (float)stand->place.pos[axis];
        stand->high[axis] =
            stand->low[axis] + (float)dtr_scene_part_side(part, stand->place.turn, axis);
    }
    for (int32_t idx = 0; idx < part->quad_count * 4; ++idx) {
        const int16_t *corner = part->quads[idx / 4].pos[idx % 4];
        float          pos[3];

        for (int32_t axis = 0; axis < 3; ++axis) {
            pos[axis] = (float)corner[axis] / (float)DTR_SCENE_STEPS;
        }
        dtr_scene_place_to(part, &stand->place, pos, pos);
        for (int32_t axis = 0; axis < 3; ++axis) {
            stand->low[axis]  = fminf(stand->low[axis], pos[axis]);
            stand->high[axis] = fmaxf(stand->high[axis], pos[axis]);
        }
    }
}

/** Make the faces of a part at one of its places */
static void prv_make_stand(prv_maker_t *maker, dtr_scene_stand_t *stand)
{
    const dtr_scene_part_t *part = maker->part;
    int32_t                 pos[3];

    maker->faces = NULL;
    maker->count = 0;
    maker->room  = 0;
    for (pos[1] = 0; pos[1] < part->size[1]; ++pos[1]) {
        for (pos[2] = 0; pos[2] < part->size[2]; ++pos[2]) {
            for (pos[0] = 0; pos[0] < part->size[0]; ++pos[0]) {
                prv_add_cell(maker, pos);
            }
        }
    }
    stand->block_faces = maker->count;
    prv_add_quads(maker, 0, part->quad_count);
    stand->faces      = maker->faces;
    stand->face_count = maker->count;
    stand->room       = maker->room;
    prv_bounds(part, stand);
}

/** Work out where a part that is moved is now */
static void prv_pose(const dtr_scene_part_t *part, dtr_scene_stand_t *stand)
{
    static const float ACROSS[4] = {1.0f, 0.0f, -1.0f, 0.0f};
    dtr_scene_pose_t  *pose      = &stand->pose;
    const int32_t      turns     = (int32_t)lroundf(part->turn / 1.57079633f) & 3;
    const float        pivot[3]  = {part->pivot[0], 0.0f, part->pivot[1]};
    const float        corner[3] = {
        (float)stand->place.pos[0], (float)stand->place.pos[1], (float)stand->place.pos[2]};
    float at[3];

    dtr_scene_place_to(part, &stand->place, pivot, at);
    pose->mid[0] = at[0];
    pose->mid[1] = at[2];
    pose->cosine = cosf(part->turn);
    pose->sine   = sinf(part->turn);
    pose->still  = part->turn == 0.0f && part->move[0] == 0.0f && part->move[1] == 0.0f &&
                   part->move[2] == 0.0f;
    SDL_memcpy(pose->move, part->move, sizeof(pose->move));

    // The corner of a cell has to be on one
    stand->snap        = *pose;
    stand->snap.cosine = ACROSS[turns];
    stand->snap.sine   = ACROSS[(turns + 3) & 3];
    dtr_scene_pose_to(&stand->snap, corner, at);
    for (int32_t axis = 0; axis < 3; ++axis) {
        stand->snap.move[axis] += roundf(at[axis]) - at[axis];
    }
}

uint32_t dtr_scene_stand_turns(const dtr_scene_stand_t *stand)
{
    const dtr_scene_pose_t *snap  = &stand->snap;
    uint32_t                turns = (snap->cosine < -0.5f) ? 2u : 0u;

    if (fabsf(snap->sine) > 0.5f) {
        turns = (snap->sine > 0.0f) ? 1u : 3u;
    }
    return (turns + stand->place.turn) & 3u;
}

static void prv_maker_start(prv_maker_t *maker, dtr_scene_t *scene)
{
    SDL_zerop(maker);
    maker->scene  = scene;
    maker->tile_w = (float)scene->tile_w;
    maker->tile_h = (float)scene->tile_h;
}

/** Make a stand for each place of each part, with its faces */
static bool prv_make_stands(dtr_scene_t *scene, prv_maker_t *maker)
{
    int32_t count = 0;

    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        count += scene->parts[idx].place_count;
    }
    if (count == 0) {
        return true;
    }
    scene->stands = DTR_CALLOC((size_t)count, sizeof(*scene->stands));
    if (scene->stands == NULL) {
        return false;
    }
    maker->grows = true;
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        maker->part = &scene->parts[idx];
        for (int32_t at = 0; at < maker->part->place_count; ++at) {
            dtr_scene_stand_t *stand = &scene->stands[scene->stand_count];

            stand->part  = idx;
            stand->place = maker->part->places[at];
            stand->stale = true;
            maker->place = stand->place;
            prv_make_stand(maker, stand);
            prv_pose(maker->part, stand);
            ++scene->stand_count;
        }
    }
    return !maker->full;
}

/** Keep that faces are left out, with a log message the first time */
static void prv_tell_missed(const prv_maker_t *maker)
{
    if (maker->missed > 0 && !maker->scene->missed) {
        maker->scene->missed = true;
        SDL_Log("scene '%s': %d faces are left out, as there can be at most %d",
                maker->scene->name,
                (int)maker->missed,
                CONSOLE_MAX_SCENE_FACES);
    }
}

bool dtr_scene_build(dtr_scene_t *scene, int32_t tile_w, int32_t tile_h)
{
    prv_maker_t     maker;
    dtr_scene_box_t all = {0};

    dtr_scene_unbuild(scene);
    scene->tile_w = tile_w;
    scene->tile_h = tile_h;
    prv_maker_start(&maker, scene);
    if (!prv_make_stands(scene, &maker) || !prv_make_grid(scene)) {
        SDL_Log("scene '%s': out of memory", scene->name);
        dtr_scene_unbuild(scene);
        // Once, also when it fails: a game asks for it in every frame
        scene->built = true;
        return false;
    }
    prv_tell_missed(&maker);
    SDL_memcpy(all.high, scene->size, sizeof(all.high));
    prv_stamp(scene, &all);
    dtr_scene_light(scene, &all, 1);
    scene->built = true;
    return true;
}

// ------------------------------------------------------------------
// Changes
// ------------------------------------------------------------------

/** Keep for dtr_scene_refresh that something in a box may have changed */
static void prv_changed(dtr_scene_t *scene, const dtr_scene_box_t *box)
{
    dtr_scene_box_t *with = NULL;

    scene->stale = true;
    for (int32_t idx = 0; idx < scene->change_count && with == NULL; ++idx) {
        dtr_scene_box_t both = scene->changes[idx];

        if (prv_box_cut(&both, box)) {
            with = &scene->changes[idx];
        }
    }
    if (with == NULL && scene->change_count < DTR_SCENE_MAX_CHANGES) {
        scene->changes[scene->change_count] = *box;
        ++scene->change_count;
        return;
    }
    with = (with == NULL) ? &scene->changes[DTR_SCENE_MAX_CHANGES - 1] : with;
    for (int32_t axis = 0; axis < 3; ++axis) {
        with->low[axis]  = SDL_min(with->low[axis], box->low[axis]);
        with->high[axis] = SDL_max(with->high[axis], box->high[axis]);
    }
}

void dtr_scene_refresh(dtr_scene_t *scene)
{
    int32_t count = 0;

    if (!scene->stale || scene->solid == NULL) {
        return;
    }
    if (scene->missed && scene->face_count <= CONSOLE_MAX_SCENE_FACES - DTR_SCENE_MISSED_ROOM) {
        // There is room for some of those that were left out
        (void)dtr_scene_build(scene, scene->tile_w, scene->tile_h);
        return;
    }
    for (int32_t idx = 0; idx < scene->change_count; ++idx) {
        dtr_scene_box_t box = scene->changes[idx];

        if (prv_stamp_again(scene, &box)) {
            scene->changes[count] = box;
            ++count;
        }
    }
    dtr_scene_light(scene, scene->changes, count);
    scene->change_count = 0;
    scene->stale        = false;
}

void dtr_scene_move(dtr_scene_t *scene, int32_t part, const float move[3], float turn)
{
    dtr_scene_part_t *what = &scene->parts[part];

    if (what->turn == turn && what->move[0] == move[0] && what->move[1] == move[1] &&
        what->move[2] == move[2]) {
        return;
    }
    SDL_memcpy(what->move, move, sizeof(what->move));
    what->turn = turn;
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        dtr_scene_stand_t *stand = &scene->stands[idx];
        dtr_scene_box_t    was;
        dtr_scene_box_t    box;
        uint32_t           turns;

        if (stand->part != part) {
            continue;
        }
        was   = prv_stand_box(scene, stand);
        turns = dtr_scene_stand_turns(stand);
        prv_pose(what, stand);
        box = prv_stand_box(scene, stand);
        if (turns == dtr_scene_stand_turns(stand) && SDL_memcmp(&was, &box, sizeof(box)) == 0) {
            continue;
        }
        stand->stale = true;
        if (!what->hidden) {
            prv_changed(scene, &was);
            prv_changed(scene, &box);
        }
    }
}

void dtr_scene_show(dtr_scene_t *scene, int32_t part, bool shown)
{
    if (scene->parts[part].hidden != shown) {
        return;
    }
    scene->parts[part].hidden = !shown;
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        if (scene->stands[idx].part == part) {
            const dtr_scene_box_t box = prv_stand_box(scene, &scene->stands[idx]);

            // What changed near it while it was hidden is not in its light
            scene->stands[idx].stale = scene->stands[idx].stale || shown;
            prv_changed(scene, &box);
        }
    }
}

/** The first of a stand's faces that is of this cell, or of one after it */
static int32_t prv_find_faces(const dtr_scene_stand_t *stand, const int32_t cell[3])
{
    int32_t low  = 0;
    int32_t high = stand->block_faces;

    while (low < high) {
        const int32_t  mid  = (low + high) / 2;
        const int16_t *at   = stand->faces[mid].cell;
        int32_t        diff = at[1] - cell[1];

        diff = (diff == 0) ? at[2] - cell[2] : diff;
        diff = (diff == 0) ? at[0] - cell[0] : diff;
        if (diff < 0) {
            low = mid + 1;
        } else {
            high = mid;
        }
    }
    return low;
}

/** Make the faces of a cell again, in place of those it had */
static void prv_remake_cell(prv_maker_t *maker, dtr_scene_stand_t *stand, const int32_t cell[3])
{
    const int32_t after = prv_find_faces(stand, (const int32_t[3]){cell[0] + 1, cell[1], cell[2]});
    const int32_t first = prv_find_faces(stand, cell);
    const int32_t rest  = stand->face_count - after;
    int32_t       more;

    maker->count = 0;
    maker->scene->face_count -= after - first;
    prv_add_cell(maker, cell);
    more = maker->count - (after - first);
    if (stand->face_count + more > stand->room) {
        const int32_t     room  = (stand->face_count + more) * 2;
        dtr_scene_face_t *faces = DTR_REALLOC(stand->faces, (size_t)room * sizeof(*faces));

        if (faces == NULL) {
            // The faces there were stay, as there is no room for others
            maker->scene->face_count -= more;
            return;
        }
        stand->faces = faces;
        stand->room  = room;
    }
    if (rest > 0 && more != 0) {
        SDL_memmove(&stand->faces[after + more],
                    &stand->faces[after],
                    (size_t)rest * sizeof(*stand->faces));
    }
    if (maker->count > 0) {
        SDL_memcpy(
            &stand->faces[first], maker->faces, (size_t)maker->count * sizeof(*stand->faces));
    }
    stand->face_count += more;
    stand->block_faces += more;
}

void dtr_scene_cell_changed(dtr_scene_t *scene, int32_t part, const int32_t cell[3])
{
    const dtr_scene_part_t *what = &scene->parts[part];
    prv_maker_t             maker;
    dtr_scene_face_t        faces[PRV_CELL_FACES];

    prv_maker_start(&maker, scene);
    maker.part  = what;
    maker.faces = faces;
    maker.room  = PRV_CELL_FACES;
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        dtr_scene_stand_t *stand = &scene->stands[idx];
        const float mid[3] = {(float)cell[0] + 0.5f, (float)cell[1] + 0.5f, (float)cell[2] + 0.5f};
        float       pos[3];
        dtr_scene_box_t box;

        if (stand->part != part) {
            continue;
        }
        maker.place = stand->place;
        prv_remake_cell(&maker, stand, cell);
        for (int32_t side = 0; side < DTR_SIDE_COUNT; ++side) {
            const int32_t near[3] = {
                cell[0] + WAYS[side][0], cell[1] + WAYS[side][1], cell[2] + WAYS[side][2]};

            if (near[0] >= 0 && near[1] >= 0 && near[2] >= 0 && near[0] < what->size[0] &&
                near[1] < what->size[1] && near[2] < what->size[2]) {
                prv_remake_cell(&maker, stand, near);
            }
        }
        dtr_scene_place_to(what, &stand->place, mid, pos);
        dtr_scene_pose_to(&stand->snap, pos, pos);
        for (int32_t axis = 0; axis < 3; ++axis) {
            box.low[axis]  = (int32_t)floorf(pos[axis]);
            box.high[axis] = box.low[axis] + 1;
        }
        scene->stale = true;
        if (!what->hidden) {
            prv_changed(scene, &box);
        }
    }
    prv_tell_missed(&maker);
}

/** Which of two cells is first in the order that faces are in: below 0 for the first */
static int32_t prv_cell_order(const int16_t one[3], const int16_t two[3])
{
    int32_t diff = one[1] - two[1];

    diff = (diff == 0) ? one[2] - two[2] : diff;
    return (diff == 0) ? one[0] - two[0] : diff;
}

/** Whether a face is of a block in a box of the part's cells */
static bool prv_face_in(const dtr_scene_stand_t *stand, int32_t idx, const dtr_scene_box_t *box)
{
    const int16_t *cell = stand->faces[idx].cell;

    return idx < stand->block_faces && cell[0] >= box->low[0] && cell[0] < box->high[0] &&
           cell[1] >= box->low[1] && cell[1] < box->high[1] && cell[2] >= box->low[2] &&
           cell[2] < box->high[2];
}

/** Make the faces of a box of cells again, in place of those it had. false without memory */
static bool prv_remake_box(prv_maker_t *maker, dtr_scene_stand_t *stand, const dtr_scene_box_t *box)
{
    dtr_scene_face_t *faces;
    int32_t           kept = 0;
    int32_t           made = 0;
    int32_t           used = 0;
    int32_t           pos[3];

    for (int32_t idx = 0; idx < stand->face_count; ++idx) {
        kept += prv_face_in(stand, idx, box) ? 0 : 1;
    }
    maker->scene->face_count -= stand->face_count - kept;
    maker->faces = NULL;
    maker->count = 0;
    maker->room  = 0;
    for (pos[1] = box->low[1]; pos[1] < box->high[1]; ++pos[1]) {
        for (pos[2] = box->low[2]; pos[2] < box->high[2]; ++pos[2]) {
            for (pos[0] = box->low[0]; pos[0] < box->high[0]; ++pos[0]) {
                prv_add_cell(maker, pos);
            }
        }
    }
    faces = DTR_MALLOC(((size_t)kept + (size_t)maker->count + 1) * sizeof(*faces));
    if (maker->full || faces == NULL) {
        DTR_FREE(maker->faces);
        DTR_FREE(faces);
        return false;
    }
    // Both are in the order of their cells
    for (int32_t idx = 0; idx < stand->face_count; ++idx) {
        const bool loose = idx >= stand->block_faces;

        if (prv_face_in(stand, idx, box)) {
            continue;
        }
        while (made < maker->count &&
               (loose || prv_cell_order(maker->faces[made].cell, stand->faces[idx].cell) < 0)) {
            faces[used++] = maker->faces[made++];
        }
        faces[used++] = stand->faces[idx];
    }
    while (made < maker->count) {
        faces[used++] = maker->faces[made++];
    }
    stand->block_faces += used - stand->face_count;
    stand->face_count = used;
    stand->room       = kept + maker->count + 1;
    DTR_FREE(maker->faces);
    DTR_FREE(stand->faces);
    stand->faces = faces;
    return true;
}

/** Where a box of a part's cells is in the scene, for a part at one of its places */
static dtr_scene_box_t
prv_box_to(const dtr_scene_part_t *part, const dtr_scene_stand_t *stand, const dtr_scene_box_t *box)
{
    dtr_scene_box_t to = {{0, 0, 0}, {0, 0, 0}};

    for (int32_t end = 0; end < 2; ++end) {
        float mid[3];
        float pos[3];

        for (int32_t axis = 0; axis < 3; ++axis) {
            mid[axis] = (float)((end == 0) ? box->low[axis] : box->high[axis] - 1) + 0.5f;
        }
        dtr_scene_place_to(part, &stand->place, mid, pos);
        dtr_scene_pose_to(&stand->snap, pos, pos);
        for (int32_t axis = 0; axis < 3; ++axis) {
            const int32_t cell = (int32_t)floorf(pos[axis]);

            to.low[axis]  = (end == 0) ? cell : SDL_min(to.low[axis], cell);
            to.high[axis] = (end == 0) ? cell + 1 : SDL_max(to.high[axis], cell + 1);
        }
    }
    return to;
}

void dtr_scene_box_changed(dtr_scene_t *scene, int32_t part, const dtr_scene_box_t *box)
{
    const dtr_scene_part_t *what = &scene->parts[part];
    dtr_scene_box_t         near = *box;
    prv_maker_t             maker;

    // What is next to it shows a side more, or one less
    for (int32_t axis = 0; axis < 3; ++axis) {
        near.low[axis]  = SDL_max(0, near.low[axis] - 1);
        near.high[axis] = SDL_min(what->size[axis], near.high[axis] + 1);
    }
    prv_maker_start(&maker, scene);
    maker.part  = what;
    maker.grows = true;
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        dtr_scene_stand_t *stand = &scene->stands[idx];

        if (stand->part != part) {
            continue;
        }
        maker.place = stand->place;
        if (!prv_remake_box(&maker, stand, &near)) {
            // It is built from the start when it is next asked for
            dtr_scene_unbuild(scene);
            return;
        }
        scene->stale = true;
        if (!what->hidden) {
            const dtr_scene_box_t dest = prv_box_to(what, stand, box);

            prv_changed(scene, &dest);
        }
    }
    prv_tell_missed(&maker);
}

/** Make loose faces of a stand in place of others. false without memory */
static bool prv_remake_quads(prv_maker_t       *maker,
                             dtr_scene_stand_t *stand,
                             int32_t            first,
                             int32_t            less,
                             int32_t            count)
{
    int32_t low = SDL_max(0, stand->block_faces); // Never less, which clang-tidy can't tell
    int32_t end;
    int32_t total;

    while (low < stand->face_count && stand->faces[low].cell[0] < first) {
        ++low;
    }
    end = low;
    while (end < stand->face_count && stand->faces[end].cell[0] < first + less) {
        ++end;
    }
    maker->scene->face_count -= end - low;
    maker->faces = NULL;
    maker->count = 0;
    maker->room  = 0;
    prv_add_quads(maker, first, count);
    total = stand->face_count - (end - low) + maker->count;
    if (!maker->full && total > stand->room) {
        const int32_t     room  = total + (total / 2);
        dtr_scene_face_t *faces = DTR_REALLOC(stand->faces, (size_t)room * sizeof(*faces));

        maker->full = faces == NULL;
        if (faces != NULL) {
            stand->faces = faces;
            stand->room  = room;
        }
    }
    if (maker->full) {
        DTR_FREE(maker->faces);
        return false;
    }
    for (int32_t idx = end; idx < stand->face_count; ++idx) {
        stand->faces[idx].cell[0] = (int16_t)(stand->faces[idx].cell[0] + count - less);
    }
    if (stand->face_count > end) {
        SDL_memmove(&stand->faces[low + maker->count],
                    &stand->faces[end],
                    (size_t)(stand->face_count - end) * sizeof(*stand->faces));
    }
    if (maker->count > 0) {
        SDL_memcpy(&stand->faces[low], maker->faces, (size_t)maker->count * sizeof(*stand->faces));
    }
    stand->face_count = total;
    DTR_FREE(maker->faces);
    return true;
}

void dtr_scene_quads_changed(dtr_scene_t *scene,
                             int32_t      part,
                             int32_t      first,
                             int32_t      less,
                             int32_t      count)
{
    const dtr_scene_part_t *what = &scene->parts[part];
    prv_maker_t             maker;

    prv_maker_start(&maker, scene);
    maker.part  = what;
    maker.grows = true;
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        dtr_scene_stand_t *stand = &scene->stands[idx];

        if (stand->part != part) {
            continue;
        }
        maker.place = stand->place;
        if (!prv_remake_quads(&maker, stand, first, less, count)) {
            // It is built from the start when it is next asked for
            dtr_scene_unbuild(scene);
            return;
        }
        prv_bounds(what, stand);
        // They throw no shadow, so that no other light changes
        scene->stale = true;
    }
    prv_tell_missed(&maker);
}

/** Make the faces of a stand again between two heights that it was cut at. false without memory */
static bool
prv_cut_stand(prv_maker_t *maker, dtr_scene_stand_t *stand, int32_t lowest, int32_t highest)
{
    const dtr_scene_part_t *part = &maker->scene->parts[stand->part];
    // The cells under the lower one show their tops, or do not any more
    const int32_t   first = lowest - stand->place.pos[1] - 1;
    const int32_t   end   = highest - stand->place.pos[1];
    dtr_scene_box_t box   = {{0, SDL_max(0, first), 0},
                             {part->size[0], SDL_min(part->size[1], end), part->size[2]}};

    maker->part  = part;
    maker->place = stand->place;
    if (box.low[1] < box.high[1] && !prv_remake_box(maker, stand, &box)) {
        return false;
    }
    return part->quad_count == 0 ||
           prv_remake_quads(maker, stand, 0, part->quad_count, part->quad_count);
}

void dtr_scene_cut(dtr_scene_t *scene, bool cuts, int32_t height)
{
    const int32_t   was = prv_cut(scene);
    dtr_scene_box_t box = {0};
    prv_maker_t     maker;
    int32_t         now;

    scene->cuts = cuts;
    scene->cut  = SDL_clamp(height, -PRV_NO_CUT, PRV_NO_CUT);
    now         = prv_cut(scene);
    if (now == was || !scene->built) {
        return;
    }
    prv_maker_start(&maker, scene);
    maker.grows = true;
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        if (!prv_cut_stand(&maker, &scene->stands[idx], SDL_min(was, now), SDL_max(was, now))) {
            // It is built from the start when it is next asked for
            dtr_scene_unbuild(scene);
            return;
        }
    }
    SDL_memcpy(box.high, scene->size, sizeof(box.high));
    box.low[1]   = SDL_clamp(SDL_min(was, now), 0, scene->size[1]);
    box.high[1]  = SDL_clamp(SDL_max(was, now), 0, scene->size[1]);
    scene->stale = true;
    if (box.low[1] < box.high[1]) {
        prv_changed(scene, &box);
    }
    prv_tell_missed(&maker);
}
