/**
 * \file            scene_play.c
 * \brief           3D scenes: what a game asks of the blocks, and changes in them
 */

#include "scene.h"

#include <SDL3/SDL.h>
#include <math.h>

/** What is less than this far into a box does not touch it */
#define PRV_SKIN 1e-4f

// ------------------------------------------------------------------
// Cells
// ------------------------------------------------------------------

int32_t dtr_scene_find_part(const dtr_scene_t *scene, const char *name)
{
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        if (SDL_strcmp(scene->parts[idx].name, name) == 0) {
            return idx;
        }
    }
    return -1;
}

/** The block of a cell of a part. For a cell of half-size cubes, of the one that \p half says */
static uint16_t prv_block(const dtr_scene_part_t *part, const int32_t pos[3], int32_t half)
{
    const uint16_t cell = dtr_scene_part_cell(part, pos[0], pos[1], pos[2]);

    if ((cell & DTR_SCENE_HALVES) != 0) {
        return part->halves[cell & (DTR_SCENE_HALVES - 1u)][SDL_max(half, 0)];
    }
    return cell;
}

dtr_scene_cell_t dtr_scene_cell_at(const dtr_scene_t *scene, const float pos[3], int32_t part)
{
    dtr_scene_cell_t none = {0};

    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        const dtr_scene_stand_t *stand = &scene->stands[idx];
        const dtr_scene_part_t  *what  = &scene->parts[stand->part];
        dtr_scene_cell_t         cell  = {0};
        float                    at[3];
        bool                     inside = true;

        if ((part < 0) ? what->hidden : stand->part != part) {
            continue;
        }
        dtr_scene_pose_from(&stand->pose, pos, at);
        dtr_scene_place_from(what, &stand->place, at, at);
        for (int32_t axis = 0; axis < 3; ++axis) {
            inside = inside && at[axis] >= 0.0f && at[axis] < (float)what->size[axis];
        }
        if (!inside) {
            continue;
        }
        for (int32_t axis = 0; axis < 3; ++axis) {
            cell.pos[axis] = (int32_t)at[axis];
            at[axis] -= (float)cell.pos[axis];
        }
        cell.stand = stand;
        cell.corner =
            ((at[1] >= 0.5f) ? 4 : 0) + ((at[2] >= 0.5f) ? 2 : 0) + ((at[0] >= 0.5f) ? 1 : 0);
        cell.half = -1;
        if ((dtr_scene_part_cell(what, cell.pos[0], cell.pos[1], cell.pos[2]) & DTR_SCENE_HALVES) !=
            0) {
            cell.half = cell.corner;
        }
        cell.block = prv_block(what, cell.pos, cell.half);
        if (cell.block != 0) {
            return cell;
        }
        if (none.stand == NULL) {
            none = cell;
        }
    }
    return none;
}

bool dtr_scene_set_cell(dtr_scene_t *scene, const dtr_scene_cell_t *cell, int32_t block)
{
    dtr_scene_part_t *part;
    uint16_t         *to;

    if (cell->stand == NULL || block < 0 || block >= scene->block_count) {
        return false;
    }
    part = &scene->parts[cell->stand->part];
    to   = &part->cells[(((cell->pos[1] * part->size[2]) + cell->pos[2]) * part->size[0]) +
                        cell->pos[0]];
    if (*to != block) {
        *to = (uint16_t)block;
        dtr_scene_cell_changed(scene, cell->stand->part, cell->pos);
    }
    return true;
}

/** The side of a cell's block that is on a side in the scene now */
static uint8_t prv_own_side(const dtr_scene_cell_t *cell, uint8_t side)
{
    return dtr_scene_turn_side(side, 4u - dtr_scene_stand_turns(cell->stand));
}

int32_t dtr_scene_cell_tile(const dtr_scene_t *scene, const dtr_scene_cell_t *cell, uint8_t side)
{
    if (cell->stand == NULL || side >= DTR_SIDE_COUNT) {
        return 0;
    }
    return scene->blocks[cell->block].tiles[prv_own_side(cell, side)];
}

uint16_t dtr_scene_block_like(dtr_scene_t *scene, const dtr_scene_block_t *block)
{
    dtr_scene_block_t *blocks;

    for (int32_t idx = 1; idx < scene->block_count; ++idx) {
        const dtr_scene_block_t *other = &scene->blocks[idx];

        if (other->shape == block->shape &&
            SDL_memcmp(other->tiles, block->tiles, sizeof(block->tiles)) == 0) {
            return (uint16_t)idx;
        }
    }
    if (scene->block_count > DTR_SCENE_MAX_BLOCKS) {
        return 0;
    }
    blocks = DTR_REALLOC(scene->blocks, ((size_t)scene->block_count + 1) * sizeof(*scene->blocks));
    if (blocks == NULL) {
        return 0;
    }
    scene->blocks              = blocks;
    blocks[scene->block_count] = *block;
    ++scene->block_count;
    return (uint16_t)(scene->block_count - 1);
}

bool dtr_scene_set_cell_tile(dtr_scene_t            *scene,
                             const dtr_scene_cell_t *cell,
                             uint8_t                 side,
                             uint16_t                tile)
{
    dtr_scene_block_t block;
    dtr_scene_part_t *part;
    uint16_t          made;

    if (cell->stand == NULL || cell->block == 0 || side >= DTR_SIDE_COUNT) {
        return false;
    }
    block = scene->blocks[cell->block];
    side  = prv_own_side(cell, side);
    if (block.tiles[side] == tile) {
        return true;
    }
    block.tiles[side] = tile;
    made              = dtr_scene_block_like(scene, &block);
    if (made == 0) {
        return false;
    }
    if (cell->half < 0) {
        return dtr_scene_set_cell(scene, cell, made);
    }
    part                                              = &scene->parts[cell->stand->part];
    part->halves[dtr_scene_part_cell(part, cell->pos[0], cell->pos[1], cell->pos[2]) &
                 (DTR_SCENE_HALVES - 1u)][cell->half] = made;
    dtr_scene_cell_changed(scene, cell->stand->part, cell->pos);
    return true;
}

// ------------------------------------------------------------------
// Boxes
// ------------------------------------------------------------------

/** An upright box that may be turned */
typedef struct prv_box {
    float mid[3];
    float half[3];
    float ways[3][3]; /**< Its sides: across, up and along */
    bool  straight;   /**< It is not turned */
} prv_box_t;

static float prv_dot(const float one[3], const float two[3])
{
    return (one[0] * two[0]) + (one[1] * two[1]) + (one[2] * two[2]);
}

/** Whether the box and some corners are apart along a direction */
static bool
prv_apart(const prv_box_t *box, const float corners[][3], int32_t count, const float way[3])
{
    const float len  = sqrtf(prv_dot(way, way));
    float       low  = INFINITY;
    float       high = -INFINITY;
    float       half = 0.0f;
    float       mid;

    if (len < 1e-3f) {
        return false;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        const float at = prv_dot(corners[idx], way);

        low  = fminf(low, at);
        high = fmaxf(high, at);
    }
    for (int32_t axis = 0; axis < 3; ++axis) {
        half += fabsf(prv_dot(box->ways[axis], way)) * box->half[axis];
    }
    mid  = prv_dot(box->mid, way);
    half = half - (PRV_SKIN * len);
    return mid + half <= low || mid - half >= high;
}

/**
 * Whether the box meets what is between some corners. They are apart only if they are so along
 * one of: the sides of the box, \p ways of the other, and what is square to an edge of each
 */
static bool prv_meets(const prv_box_t *box,
                      const float      corners[][3],
                      int32_t          count,
                      const float      ways[][3],
                      int32_t          way_count,
                      const float      edges[][3],
                      int32_t          edge_count)
{
    for (int32_t idx = 0; idx < 3; ++idx) {
        if (prv_apart(box, corners, count, box->ways[idx])) {
            return false;
        }
    }
    for (int32_t idx = 0; idx < way_count; ++idx) {
        if (prv_apart(box, corners, count, ways[idx])) {
            return false;
        }
    }
    for (int32_t idx = 0; idx < edge_count * 3; ++idx) {
        const float *one    = edges[idx / 3];
        const float *two    = box->ways[idx % 3];
        const float  way[3] = {(one[1] * two[2]) - (one[2] * two[1]),
                               (one[2] * two[0]) - (one[0] * two[2]),
                               (one[0] * two[1]) - (one[1] * two[0])};

        if (prv_apart(box, corners, count, way)) {
            return false;
        }
    }
    return true;
}

/** Whether the box meets a shape in the cube at \p low with sides of \p size */
static bool prv_meets_shape(const prv_box_t *box, const float low[3], float size, uint8_t shape)
{
    // What the slanted side faces, and the way up it, or along it for a diagonal wall
    static const float SLANT[DTR_SHAPE_COUNT][2][3] = {{{0, 0, 0}, {0, 0, 0}},
                                                       {{-1, 1, 0}, {1, 1, 0}},
                                                       {{1, 1, 0}, {-1, 1, 0}},
                                                       {{0, 1, -1}, {0, 1, 1}},
                                                       {{0, 1, 1}, {0, 1, -1}},
                                                       {{1, 0, 1}, {1, 0, -1}},
                                                       {{-1, 0, 1}, {1, 0, 1}},
                                                       {{1, 0, -1}, {1, 0, 1}},
                                                       {{-1, 0, -1}, {1, 0, -1}}};
    const float        ways[4][3] = {{1, 0, 0},
                                     {0, 1, 0},
                                     {0, 0, 1},
                                     {SLANT[shape][0][0], SLANT[shape][0][1], SLANT[shape][0][2]}};
    const float        mid[3]     = {0.5f, 0.5f, 0.5f};
    float              corners[8][3];
    int32_t            count = 0;

    for (int32_t idx = 0; idx < 8; ++idx) {
        const float at[3] = {(float)(idx & 1), (float)((idx >> 1) & 1), (float)(idx >> 2)};

        // The slanted side goes through the middle of the cube
        if (prv_dot(at, SLANT[shape][0]) > prv_dot(mid, SLANT[shape][0]) + 0.1f) {
            continue;
        }
        for (int32_t axis = 0; axis < 3; ++axis) {
            corners[count][axis] = low[axis] + (at[axis] * size);
        }
        ++count;
    }
    return prv_meets(box,
                     (const float (*)[3])corners,
                     count,
                     ways,
                     4,
                     &SLANT[shape][1],
                     (shape == DTR_SHAPE_CUBE) ? 0 : 1);
}

static bool prv_has_flag(const uint16_t *flags, uint16_t mask, uint16_t tile)
{
    return tile > 0 && tile <= CONSOLE_MAX_SPRITES &&
           (flags == NULL || (flags[tile - 1] & mask) != 0);
}

/** Whether one of the tiles of a block has a flag */
static bool prv_block_flag(const dtr_scene_block_t *block, const uint16_t *flags, uint16_t mask)
{
    for (int32_t side = 0; side < DTR_SIDE_COUNT; ++side) {
        if (prv_has_flag(flags, mask, block->tiles[side])) {
            return true;
        }
    }
    return false;
}

/** Whether the box meets what has the flag in a cell. \p low is where the cell is, \p turns how */
static bool prv_meets_cell(const dtr_scene_t      *scene,
                           const dtr_scene_part_t *part,
                           uint16_t                cell,
                           uint32_t                turns,
                           const prv_box_t        *box,
                           const float             low[3],
                           const uint16_t         *flags,
                           uint16_t                mask)
{
    if ((cell & DTR_SCENE_HALVES) == 0) {
        const dtr_scene_block_t *block = &scene->blocks[cell];

        if (!prv_block_flag(block, flags, mask)) {
            return false;
        }
        // With none of them turned, the cells were chosen by the box
        return (block->shape == DTR_SHAPE_CUBE && box->straight) ||
               prv_meets_shape(box, low, 1.0f, dtr_scene_turn_shape(block->shape, turns));
    }
    for (int32_t half = 0; half < 8; ++half) {
        const uint16_t block = part->halves[cell & (DTR_SCENE_HALVES - 1u)][half];
        float          x     = (float)(half & 1) * 0.5f;
        float          z     = (float)((half >> 1) & 1) * 0.5f;
        float          at[3];

        for (uint32_t turn = 0; turn < turns; ++turn) {
            const float was = x;

            x = z;
            z = 0.5f - was;
        }
        at[0] = low[0] + x;
        at[1] = low[1] + ((float)(half >> 2) * 0.5f);
        at[2] = low[2] + z;
        if (prv_block_flag(&scene->blocks[block], flags, mask) &&
            prv_meets_shape(box, at, 0.5f, DTR_SHAPE_CUBE)) {
            return true;
        }
    }
    return false;
}

static bool prv_meets_face(const prv_box_t *box, const dtr_scene_face_t *face)
{
    const float *last = face->pos[face->count - 1];
    float        edges[3][3];

    for (int32_t axis = 0; axis < 3; ++axis) {
        edges[0][axis] = face->pos[1][axis] - face->pos[0][axis];
        edges[1][axis] = last[axis] - face->pos[0][axis];
        edges[2][axis] = last[axis] - face->pos[1][axis];
    }
    return prv_meets(box,
                     face->pos,
                     face->count,
                     &face->normal,
                     1,
                     (const float (*)[3])edges,
                     (face->count == 3) ? 3 : 2);
}

/** Whether the box, where it is from a part that is not moved, meets something of it */
static bool prv_meets_stand(const dtr_scene_t       *scene,
                            const dtr_scene_stand_t *stand,
                            const prv_box_t         *box,
                            const uint16_t          *flags,
                            uint16_t                 mask)
{
    const dtr_scene_part_t *part = &scene->parts[stand->part];
    int32_t                 from[3];
    int32_t                 last[3];

    for (int32_t axis = 0; axis < 3; ++axis) {
        const float half = (fabsf(box->ways[0][axis]) * box->half[0]) +
                           (fabsf(box->ways[1][axis]) * box->half[1]) +
                           (fabsf(box->ways[2][axis]) * box->half[2]) - PRV_SKIN;
        const float low  = box->mid[axis] - half;
        const float high = box->mid[axis] + half;

        if (low >= stand->high[axis] || high <= stand->low[axis]) {
            return false;
        }
        from[axis] = SDL_max((int32_t)floorf(fmaxf(low, -4096.0f)), stand->place.pos[axis]);
        last[axis] =
            SDL_min((int32_t)ceilf(fminf(high, 4096.0f)),
                    stand->place.pos[axis] + dtr_scene_part_side(part, stand->place.turn, axis));
    }
    for (int32_t y = from[1]; y < last[1]; ++y) {
        for (int32_t z = from[2]; z < last[2]; ++z) {
            for (int32_t x = from[0]; x < last[0]; ++x) {
                const float low[3] = {(float)x, (float)y, (float)z};
                float       mid[3] = {low[0] + 0.5f, low[1] + 0.5f, low[2] + 0.5f};
                uint16_t    cell;

                dtr_scene_place_from(part, &stand->place, mid, mid);
                cell = dtr_scene_part_cell(part, (int32_t)mid[0], (int32_t)mid[1], (int32_t)mid[2]);
                if (cell != 0 &&
                    prv_meets_cell(scene, part, cell, stand->place.turn, box, low, flags, mask)) {
                    return true;
                }
            }
        }
    }
    for (int32_t idx = stand->block_faces; idx < stand->face_count; ++idx) {
        const dtr_scene_face_t *face = &stand->faces[idx];

        if (prv_has_flag(flags, mask, face->tile) && prv_meets_face(box, face)) {
            return true;
        }
    }
    return false;
}

bool dtr_scene_hits(const dtr_scene_t *scene,
                    const float        mid[3],
                    const float        size[3],
                    const uint16_t    *flags,
                    uint16_t           mask)
{
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        const dtr_scene_stand_t *stand = &scene->stands[idx];
        prv_box_t                box   = {{0}, {0}, {{1, 0, 0}, {0, 1, 0}, {0, 0, 1}}, true};

        if (scene->parts[stand->part].hidden) {
            continue;
        }
        for (int32_t axis = 0; axis < 3; ++axis) {
            // A point has nothing left once its skin is off
            box.half[axis] = fmaxf(size[axis] * 0.5f, PRV_SKIN);
        }
        dtr_scene_pose_from(&stand->pose, mid, box.mid);
        if (fabsf(stand->pose.sine) > 1e-5f || stand->pose.cosine < 0.0f) {
            dtr_scene_pose_unturn(&stand->pose, box.ways[0], box.ways[0]);
            dtr_scene_pose_unturn(&stand->pose, box.ways[2], box.ways[2]);
            box.straight = false;
        }
        if (prv_meets_stand(scene, stand, &box, flags, mask)) {
            return true;
        }
    }
    return false;
}

// ------------------------------------------------------------------
// Objects
// ------------------------------------------------------------------

/** Whether a number is one of these. NaN is not */
static bool prv_within(float val, float low, float high)
{
    return val >= low && val <= high;
}

/** Whether an object is one that a file may have */
static bool prv_object_valid(const dtr_scene_object_t *obj)
{
    bool valid = prv_within(obj->light, 0.0f, DTR_SCENE_MAX_LIGHT) &&
                 prv_within(obj->tint, 0.0f, DTR_SCENE_MAX_LIGHT) &&
                 prv_within(obj->reach, 0.0f, (float)CONSOLE_MAX_SCENE_SIDE) &&
                 prv_within(obj->light_y, -DTR_SCENE_MAX_DIST, DTR_SCENE_MAX_DIST);

    for (int32_t axis = 0; axis < 3; ++axis) {
        valid = valid && prv_within(obj->pos[axis], -DTR_SCENE_MAX_DIST, DTR_SCENE_MAX_DIST);
    }
    return valid && obj->tile >= 0 && obj->tile <= CONSOLE_MAX_SPRITES && obj->wid >= 1 &&
           obj->wid <= CONSOLE_MAX_SPRITES && obj->hgt >= 1 && obj->hgt <= CONSOLE_MAX_SPRITES;
}

bool dtr_scene_set_object(dtr_scene_t *scene, int32_t idx, const dtr_scene_object_t *now)
{
    dtr_scene_object_t *obj    = &scene->objects[idx];
    int32_t             lights = 0;
    bool                moved  = false;
    bool                shines;

    if (!prv_object_valid(now)) {
        return false;
    }
    for (int32_t at = 0; now->light > 0.0f && at < scene->object_count; ++at) {
        lights += (at == idx || scene->objects[at].light > 0.0f) ? 1 : 0;
    }
    if (lights > CONSOLE_MAX_SCENE_LIGHTS) {
        return false;
    }
    for (int32_t axis = 0; axis < 3; ++axis) {
        moved = moved || obj->pos[axis] != now->pos[axis];
    }
    shines = obj->light != now->light ||
             ((now->light > 0.0f) && (moved || obj->tint != now->tint || obj->reach != now->reach ||
                                      obj->light_y != now->light_y));
    // The light on a picture is that at its middle
    if (shines || (now->tile > 0 && (moved || obj->tile == 0 || obj->hgt != now->hgt))) {
        obj->stale   = true;
        scene->stale = true;
    }
    SDL_memcpy(obj->name, now->name, sizeof(obj->name));
    SDL_memcpy(obj->type, now->type, sizeof(obj->type));
    SDL_memcpy(obj->pos, now->pos, sizeof(obj->pos));
    obj->tile    = now->tile;
    obj->wid     = now->wid;
    obj->hgt     = now->hgt;
    obj->light   = now->light;
    obj->tint    = now->tint;
    obj->reach   = now->reach;
    obj->light_y = now->light_y;
    return true;
}

bool dtr_scene_set_sky(dtr_scene_t *scene, const dtr_scene_sky_t *now)
{
    const bool valid = prv_within(now->light, 0.0f, DTR_SCENE_MAX_LIGHT) &&
                       prv_within(now->tint, 0.0f, DTR_SCENE_MAX_LIGHT) &&
                       prv_within(now->sun, 0.0f, DTR_SCENE_MAX_LIGHT) &&
                       prv_within(now->sun_tint, 0.0f, DTR_SCENE_MAX_LIGHT) &&
                       prv_within(now->yaw, -DTR_SCENE_MAX_DIST, DTR_SCENE_MAX_DIST) &&
                       prv_within(now->pitch, -DTR_SCENE_MAX_DIST, DTR_SCENE_MAX_DIST);

    if (!valid) {
        return false;
    }
    scene->sky = *now;
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        scene->stands[idx].stale = true;
    }
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        scene->objects[idx].stale = true;
    }
    scene->stale = true;
    return true;
}

// ------------------------------------------------------------------
// Lines
// ------------------------------------------------------------------

/** Where a line meets the box a stand takes up. false if not before \p far */
static bool
prv_meets_bounds(const dtr_scene_stand_t *stand, const float pos[3], const float way[3], float far)
{
    float begin = 0.0f;

    for (int32_t axis = 0; axis < 3; ++axis) {
        const float low  = stand->low[axis] - 0.01f - pos[axis];
        const float high = stand->high[axis] + 0.01f - pos[axis];

        if (fabsf(way[axis]) < 1e-9f) {
            if (low > 0.0f || high < 0.0f) {
                return false;
            }
            continue;
        }
        begin = fmaxf(begin, ((way[axis] > 0.0f) ? low : high) / way[axis]);
        far   = fminf(far, ((way[axis] > 0.0f) ? high : low) / way[axis]);
    }
    return begin <= far;
}

/** Whether a pixel of a face is drawn */
static bool prv_drawn(const dtr_graphics_t *gfx, const dtr_scene_face_t *face, const float part[2])
{
    const dtr_sprite_sheet_t *sheet = &gfx->sheet;
    const float              *last  = face->tex[face->count - 1];
    int32_t                   at[2];
    int32_t                   most[2];
    int32_t                   left;
    int32_t                   top;

    if (sheet->pixels == NULL || sheet->cols <= 0 || face->tile > sheet->count) {
        return false;
    }
    for (int32_t axis = 0; axis < 2; ++axis) {
        float low  = face->tex[0][axis];
        float high = face->tex[0][axis];

        for (int32_t idx = 1; idx < face->count; ++idx) {
            low  = fminf(low, face->tex[idx][axis]);
            high = fmaxf(high, face->tex[idx][axis]);
        }
        at[axis]   = (int32_t)floorf(face->tex[0][axis] +
                                     ((face->tex[1][axis] - face->tex[0][axis]) * part[0]) +
                                     ((last[axis] - face->tex[0][axis]) * part[1]));
        most[axis] = SDL_max((int32_t)ceilf(high) - 1, (int32_t)low);
        at[axis]   = SDL_clamp(at[axis], (int32_t)low, most[axis]);
    }
    left = ((face->tile - 1) % sheet->cols) * sheet->tile_w;
    top  = ((face->tile - 1) / sheet->cols) * sheet->tile_h;
    // A face with a part that is not in the sheet is not drawn at all
    return most[0] < sheet->width - left && most[1] < sheet->height - top &&
           !gfx->transparent[sheet->pixels[((ptrdiff_t)(at[1] + top) * sheet->width) + at[0] +
                                           left]];
}

/** Where a line goes through the plane of a face: as parts of its two sides. false if past it */
static bool prv_in_face(const dtr_scene_face_t *face, const float pos[3], float part[2])
{
    const float *last = face->pos[face->count - 1];
    float        one[3];
    float        two[3];
    float        to[3];
    float        one_one;
    float        one_two;
    float        two_two;
    float        to_one;
    float        to_two;
    float        det;

    for (int32_t axis = 0; axis < 3; ++axis) {
        one[axis] = face->pos[1][axis] - face->pos[0][axis];
        two[axis] = last[axis] - face->pos[0][axis];
        to[axis]  = pos[axis] - face->pos[0][axis];
    }
    one_one = prv_dot(one, one);
    one_two = prv_dot(one, two);
    two_two = prv_dot(two, two);
    to_one  = prv_dot(to, one);
    to_two  = prv_dot(to, two);
    det     = (one_one * two_two) - (one_two * one_two);
    if (!(det > 1e-12f)) {
        return false;
    }
    part[0] = ((to_one * two_two) - (to_two * one_two)) / det;
    part[1] = ((to_two * one_one) - (to_one * one_two)) / det;
    // A little over the edge too, so that a line does not go between two faces
    return part[0] >= -PRV_SKIN && part[1] >= -PRV_SKIN &&
           ((face->count == 3) ? part[0] + part[1] <= 1.0f + PRV_SKIN :
                                 part[0] <= 1.0f + PRV_SKIN && part[1] <= 1.0f + PRV_SKIN);
}

/** A point in the part's cells just behind the middle of a face: blocks of half the size are cubes
 */
static void prv_behind(const dtr_scene_part_t  *part,
                       const dtr_scene_stand_t *stand,
                       const dtr_scene_face_t  *face,
                       float                    out[3])
{
    for (int32_t axis = 0; axis < 3; ++axis) {
        out[axis] =
            ((face->pos[0][axis] + face->pos[2][axis]) * 0.5f) - (face->normal[axis] * 0.1f);
    }
    dtr_scene_place_from(part, &stand->place, out, out);
}

int32_t dtr_scene_face_block(const dtr_scene_t       *scene,
                             const dtr_scene_stand_t *stand,
                             const dtr_scene_face_t  *face)
{
    const dtr_scene_part_t *part = &scene->parts[stand->part];
    uint16_t                cell;
    float                   mid[3];
    int32_t                 half = 0;

    if (face->side == DTR_SIDE_COUNT) {
        return 0;
    }
    cell = dtr_scene_part_cell(part, face->cell[0], face->cell[1], face->cell[2]);
    if ((cell & DTR_SCENE_HALVES) == 0) {
        return cell;
    }
    prv_behind(part, stand, face, mid);
    half |= (mid[0] - (float)face->cell[0] >= 0.5f) ? 1 : 0;
    half |= (mid[2] - (float)face->cell[2] >= 0.5f) ? 2 : 0;
    half |= (mid[1] - (float)face->cell[1] >= 0.5f) ? 4 : 0;
    return part->halves[cell & (DTR_SCENE_HALVES - 1u)][half];
}

/** The middle of the block a face is of, or of the half-size cube */
static void prv_hit_cell(const dtr_scene_t *scene, dtr_scene_hit_t *hit)
{
    const dtr_scene_stand_t *stand = hit->stand;
    const dtr_scene_part_t  *part  = &scene->parts[stand->part];
    const int16_t           *cell  = hit->face->cell;
    float                    mid[3];

    if (hit->face->side == DTR_SIDE_COUNT) {
        SDL_memcpy(hit->cell, hit->pos, sizeof(hit->cell));
        return;
    }
    prv_behind(part, stand, hit->face, mid);
    for (int32_t axis = 0; axis < 3; ++axis) {
        const bool second = mid[axis] - (float)cell[axis] >= 0.5f;
        float      at     = 0.5f;

        if ((dtr_scene_part_cell(part, cell[0], cell[1], cell[2]) & DTR_SCENE_HALVES) != 0) {
            at = second ? 0.75f : 0.25f;
        }
        mid[axis] = (float)cell[axis] + at;
    }
    dtr_scene_place_to(part, &stand->place, mid, mid);
    dtr_scene_pose_to(&stand->pose, mid, hit->cell);
}

bool dtr_scene_ray(const dtr_scene_t         *scene,
                   const float                pos[3],
                   const float                way[3],
                   float                      near,
                   float                      far,
                   const dtr_scene_through_t *through,
                   dtr_scene_hit_t           *hit)
{
    float best[3] = {0.0f, 0.0f, 0.0f};
    float first   = far; // How far away what was found counts as

    SDL_zerop(hit);
    hit->dist = far;
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        const dtr_scene_stand_t *stand = &scene->stands[idx];
        float                    from[3];
        float                    along[3];

        // The line moves the other way, in place of the faces
        dtr_scene_pose_from(&stand->pose, pos, from);
        dtr_scene_pose_unturn(&stand->pose, way, along);
        if (scene->parts[stand->part].hidden || !prv_meets_bounds(stand, from, along, far)) {
            continue;
        }
        for (int32_t at = 0; at < stand->face_count; ++at) {
            const dtr_scene_face_t *face  = &stand->faces[at];
            const float             slant = prv_dot(face->normal, along);
            const float             above = (face->normal[0] * (from[0] - face->pos[0][0])) +
                                            (face->normal[1] * (from[1] - face->pos[0][1])) +
                                            (face->normal[2] * (from[2] - face->pos[0][2]));
            const bool              loose = face->side == DTR_SIDE_COUNT;
            float                   dist;
            float                   counts;
            float                   spot[3];
            float                   part[2];

            // From behind, or along it
            if (slant == 0.0f || (slant > 0.0f && !face->both)) {
                continue;
            }
            dist   = -above / slant;
            counts = loose ? dist * (1.0f - DTR_SCENE_LOOSE_NEARER) : dist;
            if (!(dist >= near) || !(dist < far) || !(counts < first)) {
                continue;
            }
            for (int32_t axis = 0; axis < 3; ++axis) {
                spot[axis] = from[axis] + (along[axis] * dist);
            }
            if (!prv_in_face(face, spot, part) ||
                (through->flags != NULL &&
                 !prv_has_flag(through->flags, through->mask, face->tile)) ||
                (through->gfx != NULL && !prv_drawn(through->gfx, face, part))) {
                continue;
            }
            first      = counts;
            hit->dist  = dist;
            hit->face  = face;
            hit->stand = stand;
            SDL_memcpy(best, spot, sizeof(best));
        }
    }
    if (hit->face == NULL) {
        return false;
    }
    dtr_scene_pose_to(&hit->stand->pose, best, hit->pos);
    dtr_scene_pose_turn(&hit->stand->pose, hit->face->normal, hit->normal);
    if (prv_dot(hit->normal, way) > 0.0f) {
        for (int32_t axis = 0; axis < 3; ++axis) {
            hit->normal[axis] = -hit->normal[axis];
        }
    }
    hit->side = (hit->face->side == DTR_SIDE_COUNT) ?
                    (uint8_t)DTR_SIDE_COUNT :
                    dtr_scene_turn_side(hit->face->side, dtr_scene_stand_turns(hit->stand));
    prv_hit_cell(scene, hit);
    return true;
}
