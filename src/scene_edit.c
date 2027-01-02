/**
 * \file            scene_edit.c
 * \brief           3D scenes: what the editor does to them, and writing their files
 */

#include "scene.h"
#include "scene_json.h"

#include <SDL3/SDL.h>
#include <float.h>
#include <math.h>
#include <stdlib.h>

/** In a list of numbers for the blocks as they are written: this one is not used */
#define PRV_UNUSED 0xFFFFu

// ------------------------------------------------------------------
// Cells
// ------------------------------------------------------------------

static bool prv_in_part(const dtr_scene_t *scene, int32_t part, const int32_t cell[3])
{
    if (part < 0 || part >= scene->part_count) {
        return false;
    }
    for (int32_t axis = 0; axis < 3; ++axis) {
        if (cell[axis] < 0 || cell[axis] >= scene->parts[part].size[axis]) {
            return false;
        }
    }
    return true;
}

static int32_t prv_cell_count(const int32_t size[3])
{
    return size[0] * size[1] * size[2];
}

int32_t dtr_scene_read_cell(const dtr_scene_t *scene,
                            int32_t            part,
                            const int32_t      cell[3],
                            uint16_t           blocks[DTR_SCENE_CELL_BLOCKS])
{
    uint16_t what;

    if (!prv_in_part(scene, part, cell)) {
        return 0;
    }
    what = dtr_scene_part_cell(&scene->parts[part], cell[0], cell[1], cell[2]);
    if ((what & DTR_SCENE_HALVES) == 0) {
        blocks[0] = what;
        return 1;
    }
    SDL_memcpy(blocks,
               scene->parts[part].halves[what & (DTR_SCENE_HALVES - 1u)],
               sizeof(uint16_t) * DTR_SCENE_CELL_BLOCKS);
    return DTR_SCENE_CELL_BLOCKS;
}

/** Room for a cell of half-size cubes: what no cell uses any more, or some more. -1 without it */
static int32_t prv_halves_room(dtr_scene_part_t *part)
{
    const int32_t cells = prv_cell_count(part->size);
    bool         *used  = DTR_CALLOC((size_t)part->half_count + 1, sizeof(*used));
    uint16_t (*more)[8];
    int32_t idx = 0;

    if (used == NULL) {
        return -1;
    }
    for (int32_t at = 0; at < cells; ++at) {
        if ((part->cells[at] & DTR_SCENE_HALVES) != 0) {
            used[part->cells[at] & (DTR_SCENE_HALVES - 1u)] = true;
        }
    }
    while (used[idx]) {
        ++idx;
    }
    DTR_FREE(used);
    if (idx < part->half_count) {
        return idx;
    }
    if (idx >= (int32_t)DTR_SCENE_HALVES - 1) {
        return -1;
    }
    more = DTR_REALLOC(part->halves, ((size_t)idx + 1) * sizeof(*more));
    if (more == NULL) {
        return -1;
    }
    part->halves     = more;
    part->half_count = idx + 1;
    return idx;
}

bool dtr_scene_write_cell(dtr_scene_t    *scene,
                          int32_t         part,
                          const int32_t   cell[3],
                          const uint16_t *blocks,
                          int32_t         count)
{
    dtr_scene_part_t *what;
    uint16_t         *to;
    uint16_t          now  = 0;
    bool              some = false;

    if (!prv_in_part(scene, part, cell) || (count != 1 && count != DTR_SCENE_CELL_BLOCKS)) {
        return false;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        if (blocks[idx] >= scene->block_count ||
            (count > 1 && scene->blocks[blocks[idx]].shape != DTR_SHAPE_CUBE)) {
            return false;
        }
        some = some || blocks[idx] != 0;
    }
    what = &scene->parts[part];
    to   = &what->cells[(((cell[1] * what->size[2]) + cell[2]) * what->size[0]) + cell[0]];
    if (count == 1) {
        now = blocks[0];
    } else if (some) {
        const int32_t idx = ((*to & DTR_SCENE_HALVES) != 0) ?
                                (int32_t)(*to & (DTR_SCENE_HALVES - 1u)) :
                                prv_halves_room(what);

        if (idx < 0) {
            return false;
        }
        SDL_memcpy(what->halves[idx], blocks, sizeof(*what->halves));
        now = (uint16_t)(DTR_SCENE_HALVES | (uint32_t)idx);
    }
    *to = now;
    if (scene->built) {
        dtr_scene_cell_changed(scene, part, cell);
    }
    return true;
}

// ------------------------------------------------------------------
// Boxes of cells
// ------------------------------------------------------------------

/** How many cells a box of a part has, or 0 if it is not one */
static int32_t prv_box_cells(const dtr_scene_t *scene, int32_t part, const dtr_scene_box_t *box)
{
    const int32_t size[3] = {
        box->high[0] - box->low[0], box->high[1] - box->low[1], box->high[2] - box->low[2]};
    const int32_t last[3] = {box->high[0] - 1, box->high[1] - 1, box->high[2] - 1};

    if (!prv_in_part(scene, part, box->low) || !prv_in_part(scene, part, last) || size[0] < 1 ||
        size[1] < 1 || size[2] < 1) {
        return 0;
    }
    return prv_cell_count(size);
}

/** A cell of a part, by its place in a box of it */
static uint16_t *prv_box_cell(const dtr_scene_part_t *part, const dtr_scene_box_t *box, int32_t idx)
{
    const int32_t wide = box->high[0] - box->low[0];
    const int32_t deep = box->high[2] - box->low[2];
    const int32_t x    = box->low[0] + (idx % wide);
    const int32_t z    = box->low[2] + ((idx / wide) % deep);
    const int32_t y    = box->low[1] + (idx / (wide * deep));

    return &part->cells[(((y * part->size[2]) + z) * part->size[0]) + x];
}

void dtr_scene_piece_free(dtr_scene_piece_t *piece)
{
    DTR_FREE(piece->cells);
    DTR_FREE(piece->halves);
    SDL_zerop(piece);
}

bool dtr_scene_read_box(const dtr_scene_t     *scene,
                        int32_t                part,
                        const dtr_scene_box_t *box,
                        dtr_scene_piece_t     *piece)
{
    const int32_t           count = prv_box_cells(scene, part, box);
    const dtr_scene_part_t *what;

    SDL_zerop(piece);
    if (count == 0) {
        return false;
    }
    what         = &scene->parts[part];
    piece->cells = DTR_MALLOC((size_t)count * sizeof(*piece->cells));
    if (piece->cells == NULL) {
        return false;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        piece->cells[idx] = *prv_box_cell(what, box, idx);
        if ((piece->cells[idx] & DTR_SCENE_HALVES) != 0) {
            ++piece->half_count;
        }
    }
    if (piece->half_count == 0) {
        return true;
    }
    piece->halves = DTR_MALLOC((size_t)piece->half_count * sizeof(*piece->halves));
    if (piece->halves == NULL) {
        return false;
    }
    piece->half_count = 0;
    for (int32_t idx = 0; idx < count; ++idx) {
        uint16_t *cell = &piece->cells[idx];

        if ((*cell & DTR_SCENE_HALVES) != 0) {
            SDL_memcpy(piece->halves[piece->half_count],
                       what->halves[*cell & (DTR_SCENE_HALVES - 1u)],
                       sizeof(*piece->halves));
            *cell = (uint16_t)(DTR_SCENE_HALVES | (uint32_t)piece->half_count);
            ++piece->half_count;
        }
    }
    return true;
}

/** How many cells of a piece have half-size cubes, or -1 if it has blocks that can't be */
static int32_t
prv_piece_halves(const dtr_scene_t *scene, const dtr_scene_piece_t *piece, int32_t cells)
{
    int32_t count = 0;

    for (int32_t idx = 0; idx < cells; ++idx) {
        const uint16_t cell = piece->cells[idx];

        if ((cell & DTR_SCENE_HALVES) != 0) {
            if ((int32_t)(cell & (DTR_SCENE_HALVES - 1u)) >= piece->half_count) {
                return -1;
            }
            ++count;
        } else if (cell >= scene->block_count) {
            return -1;
        }
    }
    for (int32_t idx = 0; idx < piece->half_count; ++idx) {
        for (int32_t half = 0; half < DTR_SCENE_CELL_BLOCKS; ++half) {
            const uint16_t block = piece->halves[idx][half];

            if (block >= scene->block_count || scene->blocks[block].shape != DTR_SHAPE_CUBE) {
                return -1;
            }
        }
    }
    return count;
}

/**
 * Which half-size cubes of a part are used outside a box, with room for \p more of them. NULL if
 * there can't be so many
 */
static bool *prv_halves_used(dtr_scene_part_t *part, const dtr_scene_box_t *box, int32_t more)
{
    const int32_t most = part->half_count + more;
    bool         *used = DTR_CALLOC((size_t)most + 1, sizeof(*used));
    uint16_t (*halves)[8];
    int32_t count = more;
    int32_t at    = 0;

    if (used == NULL) {
        return NULL;
    }
    for (int32_t y = 0; y < part->size[1]; ++y) {
        for (int32_t z = 0; z < part->size[2]; ++z) {
            for (int32_t x = 0; x < part->size[0]; ++x) {
                const uint16_t cell   = part->cells[at];
                const bool     inside = x >= box->low[0] && x < box->high[0] && y >= box->low[1] &&
                                        y < box->high[1] && z >= box->low[2] && z < box->high[2];

                if ((cell & DTR_SCENE_HALVES) != 0 && !inside) {
                    used[cell & (DTR_SCENE_HALVES - 1u)] = true;
                    ++count;
                }
                ++at;
            }
        }
    }
    count = SDL_max(count, part->half_count);
    if (count > part->half_count) {
        halves = (count < (int32_t)DTR_SCENE_HALVES) ?
                     DTR_REALLOC(part->halves, (size_t)count * sizeof(*halves)) :
                     NULL;
        if (halves == NULL) {
            DTR_FREE(used);
            return NULL;
        }
        // Those that no cell has are read too, as when all of them are copied
        SDL_memset(
            &halves[part->half_count], 0, (size_t)(count - part->half_count) * sizeof(*halves));
        part->halves     = halves;
        part->half_count = count;
    }
    return used;
}

bool dtr_scene_write_box(dtr_scene_t             *scene,
                         int32_t                  part,
                         const dtr_scene_box_t   *box,
                         const dtr_scene_piece_t *piece)
{
    static const uint16_t NONE[DTR_SCENE_CELL_BLOCKS] = {0};
    const int32_t         count                       = prv_box_cells(scene, part, box);
    const int32_t         more = (count == 0) ? -1 : prv_piece_halves(scene, piece, count);
    dtr_scene_part_t     *what;
    bool                 *used = NULL;
    int32_t               next = 0;

    if (more < 0) {
        return false;
    }
    what = &scene->parts[part];
    if (more > 0) {
        used = prv_halves_used(what, box, more);
        if (used == NULL) {
            return false;
        }
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        uint16_t cell = piece->cells[idx];

        if ((cell & DTR_SCENE_HALVES) != 0) {
            const uint16_t *halves = piece->halves[cell & (DTR_SCENE_HALVES - 1u)];

            cell = 0;
            if (used != NULL && SDL_memcmp(halves, NONE, sizeof(NONE)) != 0) {
                while (next < what->half_count - 1 && used[next]) {
                    ++next;
                }
                SDL_memcpy(what->halves[next], halves, sizeof(*what->halves));
                cell = (uint16_t)(DTR_SCENE_HALVES | (uint32_t)next);
                ++next;
            }
        }
        *prv_box_cell(what, box, idx) = cell;
    }
    DTR_FREE(used);
    if (scene->built) {
        dtr_scene_box_changed(scene, part, box);
    }
    return true;
}

// ------------------------------------------------------------------
// The size of a part
// ------------------------------------------------------------------

/** Whether a part may have a size and stand at some places, by what a file may have */
static bool prv_may_be(const dtr_scene_t       *scene,
                       int32_t                  part,
                       const int32_t            size[3],
                       const dtr_scene_place_t *places,
                       int32_t                  count)
{
    static const int32_t MOST[3] = {
        CONSOLE_MAX_SCENE_SIDE, CONSOLE_MAX_SCENE_HEIGHT, CONSOLE_MAX_SCENE_SIDE};
    int64_t cells  = 0;
    int64_t placed = 0;
    int64_t stands = count;

    for (int32_t axis = 0; axis < 3; ++axis) {
        if (size[axis] < 1 || size[axis] > MOST[axis]) {
            return false;
        }
        for (int32_t idx = 0; idx < count; ++idx) {
            const dtr_scene_place_t *place = &places[idx];
            const bool               aside = (place->turn & 1u) != 0 && axis != 1;

            if (place->pos[axis] < 0 ||
                place->pos[axis] + size[aside ? 2 - axis : axis] > MOST[axis]) {
                return false;
            }
        }
    }
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        const dtr_scene_part_t *other = &scene->parts[idx];
        const int32_t           own   = prv_cell_count((idx == part) ? size : other->size);

        cells += own;
        placed += (int64_t)own * ((idx == part) ? count : other->place_count);
        stands += (idx == part) ? 0 : other->place_count;
    }
    return stands <= DTR_SCENE_MAX_PLACES && cells <= DTR_SCENE_MAX_PART_CELLS &&
           placed <= DTR_SCENE_MAX_PLACE_CELLS;
}

int32_t dtr_scene_cells_beyond(const dtr_scene_t *scene, int32_t part, const int32_t size[3])
{
    const dtr_scene_part_t *what = &scene->parts[part];
    int32_t                 used = 0;
    int32_t                 at   = 0;

    if (!prv_may_be(scene, part, size, what->places, what->place_count)) {
        return -1;
    }
    for (int32_t y = 0; y < what->size[1]; ++y) {
        for (int32_t z = 0; z < what->size[2]; ++z) {
            for (int32_t x = 0; x < what->size[0]; ++x) {
                if (what->cells[at] != 0 && (x >= size[0] || y >= size[1] || z >= size[2])) {
                    ++used;
                }
                ++at;
            }
        }
    }
    return used;
}

bool dtr_scene_resize_part(dtr_scene_t *scene, int32_t part, const int32_t size[3])
{
    dtr_scene_part_t *what;
    uint16_t         *cells;

    if (part < 0 || part >= scene->part_count) {
        return false;
    }
    what = &scene->parts[part];
    if (!prv_may_be(scene, part, size, what->places, what->place_count)) {
        return false;
    }
    cells = DTR_CALLOC((size_t)prv_cell_count(size), sizeof(*cells));
    if (cells == NULL) {
        return false;
    }
    for (int32_t y = 0; y < SDL_min(size[1], what->size[1]); ++y) {
        for (int32_t z = 0; z < SDL_min(size[2], what->size[2]); ++z) {
            const size_t dest = (size_t)((y * size[2]) + z) * (size_t)size[0];
            const size_t from = (size_t)((y * what->size[2]) + z) * (size_t)what->size[0];

            SDL_memcpy(&cells[dest],
                       &what->cells[from],
                       (size_t)SDL_min(size[0], what->size[0]) * sizeof(*cells));
        }
    }
    DTR_FREE(what->cells);
    what->cells = cells;
    // One that turns about its middle still does
    for (int32_t idx = 0; idx < 2; ++idx) {
        if (!what->pivot_own[idx]) {
            what->pivot[idx] = (float)size[(size_t)idx * 2u] * 0.5f;
        }
    }
    SDL_memcpy(what->size, size, sizeof(what->size));
    dtr_scene_unbuild(scene);
    return true;
}

// ------------------------------------------------------------------
// Loose faces
// ------------------------------------------------------------------

void dtr_scene_quad_numbers(const dtr_scene_quad_t *quad, int32_t num[DTR_SCENE_QUAD_NUMBERS])
{
    int32_t *out = num + 2;

    num[0] = quad->tile;
    num[1] = quad->both ? 2 : 1;
    for (int32_t corner = 0; corner < 4; ++corner) {
        for (int32_t at = 0; at < 5; ++at) {
            *out = (at < 3) ? quad->pos[corner][at] : quad->tex[corner][at - 3];
            ++out;
        }
    }
}

bool dtr_scene_change_quads(dtr_scene_t            *scene,
                            int32_t                 part,
                            int32_t                 first,
                            int32_t                 less,
                            const dtr_scene_quad_t *quads,
                            int32_t                 count)
{
    dtr_scene_part_t *what;
    dtr_scene_quad_t *own;
    int32_t           after;
    int32_t           total;

    if (part < 0 || part >= scene->part_count || first < 0 || less < 0 || count < 0) {
        return false;
    }
    what = &scene->parts[part];
    if (first > what->quad_count || less > what->quad_count - first) {
        return false;
    }
    after = what->quad_count - first - less;
    if (count > CONSOLE_MAX_SCENE_FACES - first - after) {
        return false;
    }
    total = first + count + after;
    own   = DTR_MALLOC(((size_t)total + 1) * sizeof(*own));
    if (own == NULL) {
        return false;
    }
    if (first > 0) {
        SDL_memcpy(own, what->quads, (size_t)first * sizeof(*own));
    }
    if (count > 0) {
        SDL_memcpy(&own[first], quads, (size_t)count * sizeof(*own));
    }
    if (after > 0) {
        SDL_memcpy(&own[first + count], &what->quads[first + less], (size_t)after * sizeof(*own));
    }
    DTR_FREE(what->quads);
    what->quads      = own;
    what->quad_count = total;
    if (scene->built) {
        dtr_scene_quads_changed(scene, part, first, less, count);
    }
    return true;
}

// ------------------------------------------------------------------
// The list of parts
// ------------------------------------------------------------------

void dtr_scene_remove_part(dtr_scene_t *scene, int32_t part)
{
    dtr_scene_part_t *what = &scene->parts[part];

    dtr_scene_unbuild(scene);
    dtr_scene_part_free(what);
    scene->part_count -= 1;
    SDL_memmove(what, what + 1, (size_t)(scene->part_count - part) * sizeof(*what));
}

void dtr_scene_order_part(dtr_scene_t *scene, int32_t part, int32_t dest)
{
    const dtr_scene_part_t what = scene->parts[part];
    const int32_t          step = (dest > part) ? 1 : -1;

    dtr_scene_unbuild(scene);
    for (int32_t idx = part; idx != dest; idx += step) {
        scene->parts[idx] = scene->parts[idx + step];
    }
    scene->parts[dest] = what;
}

bool dtr_scene_name_part(dtr_scene_t *scene, int32_t part, const char *name)
{
    const int32_t other = dtr_scene_find_part(scene, name);

    if (name[0] == '\0' || SDL_strlen(name) >= sizeof(scene->parts[part].name) ||
        (other >= 0 && other != part)) {
        return false;
    }
    SDL_strlcpy(scene->parts[part].name, name, sizeof(scene->parts[part].name));
    return true;
}

bool dtr_scene_place_part(dtr_scene_t             *scene,
                          int32_t                  part,
                          const dtr_scene_place_t *places,
                          int32_t                  count)
{
    dtr_scene_part_t  *what = &scene->parts[part];
    dtr_scene_place_t *own;

    if (!prv_may_be(scene, part, what->size, places, count)) {
        return false;
    }
    own = DTR_CALLOC((size_t)count + 1, sizeof(*own));
    if (own == NULL) {
        return false;
    }
    SDL_memcpy(own, places, (size_t)count * sizeof(*own));
    DTR_FREE(what->places);
    what->places      = own;
    what->place_count = count;
    dtr_scene_unbuild(scene);
    return true;
}

bool dtr_scene_pivot_part(dtr_scene_t *scene, int32_t part, const float pivot[2])
{
    dtr_scene_part_t *what = &scene->parts[part];

    for (int32_t idx = 0; idx < 2; ++idx) {
        if (!isnan(pivot[idx]) && !(fabsf(pivot[idx]) <= DTR_SCENE_MAX_DIST)) {
            return false;
        }
    }
    for (int32_t idx = 0; idx < 2; ++idx) {
        what->pivot_own[idx] = !isnan(pivot[idx]);
        what->pivot[idx] =
            what->pivot_own[idx] ? pivot[idx] : (float)what->size[(size_t)idx * 2u] * 0.5f;
    }
    dtr_scene_unbuild(scene);
    return true;
}

bool dtr_scene_rename(dtr_scene_t *scene, const char *name)
{
    if (name[0] == '\0' || SDL_strlen(name) >= sizeof(scene->name)) {
        return false;
    }
    SDL_strlcpy(scene->name, name, sizeof(scene->name));
    return true;
}

// ------------------------------------------------------------------
// The list of objects
// ------------------------------------------------------------------

bool dtr_scene_add_object(dtr_scene_t *scene, int32_t dest)
{
    dtr_scene_object_t *more;

    if (scene->object_count >= CONSOLE_MAX_SCENE_OBJECTS) {
        return false;
    }
    more = DTR_REALLOC(scene->objects, ((size_t)scene->object_count + 1) * sizeof(*more));
    if (more == NULL) {
        return false;
    }
    scene->objects = more;
    SDL_memmove(&more[dest + 1], &more[dest], (size_t)(scene->object_count - dest) * sizeof(*more));
    SDL_memset(&more[dest], 0, sizeof(*more));
    more[dest].wid   = 1;
    more[dest].hgt   = 1;
    more[dest].reach = 6.0f;
    more[dest].props = JS_UNDEFINED;
    scene->object_count += 1;
    return true;
}

void dtr_scene_remove_object(dtr_scene_t *scene, JSContext *ctx, int32_t idx)
{
    dtr_scene_object_t *obj = &scene->objects[idx];

    if (obj->light > 0.0f || obj->shone_reach > 0.0f) {
        dtr_scene_object_t dark = *obj;

        // What it shone on is dark before it goes: nothing says later where that was
        dark.light = 0.0f;
        (void)dtr_scene_set_object(scene, idx, &dark);
        dtr_scene_refresh(scene);
    }
    JS_FreeValue(ctx, obj->props);
    scene->object_count -= 1;
    SDL_memmove(obj, obj + 1, (size_t)(scene->object_count - idx) * sizeof(*obj));
}

// ------------------------------------------------------------------
// Writing
// ------------------------------------------------------------------

/** Text that grows. Once there is no memory for it, or something can't be written, it is broken */
typedef struct prv_text {
    JSContext *ctx;
    char      *chars;
    size_t     used;
    size_t     room;
    bool       broken;
} prv_text_t;

static void prv_put(prv_text_t *out, const char *chars)
{
    const size_t len = SDL_strlen(chars);

    if (out->used + len + 1 > out->room && !out->broken) {
        const size_t room = (out->used + len + 1) * 2;
        char        *more = DTR_REALLOC(out->chars, room);

        if (more == NULL) {
            out->broken = true;
        } else {
            out->chars = more;
            out->room  = room;
        }
    }
    if (!out->broken) {
        SDL_memcpy(out->chars + out->used, chars, len + 1);
        out->used += len;
    }
}

static void prv_put_int(prv_text_t *out, int32_t num)
{
    char chars[16];

    (void)SDL_snprintf(chars, sizeof(chars), "%d", (int)num);
    prv_put(out, chars);
}

/** The shortest text that is read as the same number. A whole number has no exponent: 120, not
 *  1.2e+02 */
static void prv_put_float(prv_text_t *out, float num)
{
    char chars[32];

    if (SDL_fabsf(num) < 1.0e6f && SDL_floorf(num) == num) {
        prv_put_int(out, (int32_t)num);
        return;
    }
    for (int32_t digits = 1; digits <= FLT_DECIMAL_DIG; ++digits) {
        (void)SDL_snprintf(chars, sizeof(chars), "%.*g", (int)digits, (double)num);
        if ((float)SDL_atof(chars) == num) {
            break;
        }
    }
    prv_put(out, chars);
}

/** What JSON.stringify makes of a value, which is freed */
static void prv_put_value(prv_text_t *out, JSValue val)
{
    JSValue     json = JS_JSONStringify(out->ctx, val, JS_UNDEFINED, JS_UNDEFINED);
    const char *chars;

    JS_FreeValue(out->ctx, val);
    chars = JS_IsString(json) ? JS_ToCString(out->ctx, json) : NULL;
    if (chars != NULL) {
        prv_put(out, chars);
        JS_FreeCString(out->ctx, chars);
    } else {
        JS_FreeValue(out->ctx, JS_GetException(out->ctx));
        out->broken = true;
    }
    JS_FreeValue(out->ctx, json);
}

/** A member of an object on one line, with a comma before it unless it is the first */
static void prv_put_key(prv_text_t *out, const char *key)
{
    const bool first = out->used > 0 && !out->broken && out->chars[out->used - 1] == '{';

    prv_put(out, first ? " \"" : ", \"");
    prv_put(out, key);
    prv_put(out, "\": ");
}

static void prv_put_number(prv_text_t *out, const char *key, float num, float usual)
{
    if (num != usual) {
        prv_put_key(out, key);
        prv_put_float(out, num);
    }
}

static void prv_put_string(prv_text_t *out, const char *key, const char *chars)
{
    if (chars[0] != '\0') {
        prv_put_key(out, key);
        prv_put_value(out, JS_NewString(out->ctx, chars));
    }
}

/** An item of a list that has each on a line of its own */
static void prv_put_row(prv_text_t *out, int32_t idx, const char *indent)
{
    prv_put(out, (idx == 0) ? "\n" : ",\n");
    prv_put(out, indent);
}

/**
 * The number that each block is written with. Those of the file keep theirs, as the game's code may
 * have them; of the others, only what is used is written. NULL when out of memory
 */
static uint16_t *prv_numbers(const dtr_scene_t *scene, int32_t *count)
{
    uint16_t *nums = DTR_MALLOC((size_t)scene->block_count * sizeof(*nums));
    int32_t   next = scene->file_blocks;

    if (nums == NULL) {
        return NULL;
    }
    for (int32_t idx = 0; idx < scene->block_count; ++idx) {
        nums[idx] = (idx < next) ? (uint16_t)idx : (uint16_t)PRV_UNUSED;
    }
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        const dtr_scene_part_t *part  = &scene->parts[idx];
        const int32_t           cells = prv_cell_count(part->size);

        for (int32_t at = 0; at < cells; ++at) {
            const uint16_t cell = part->cells[at];

            if ((cell & DTR_SCENE_HALVES) == 0) {
                nums[cell] = (nums[cell] == PRV_UNUSED) ? 0 : nums[cell];
                continue;
            }
            for (int32_t half = 0; half < DTR_SCENE_CELL_BLOCKS; ++half) {
                const uint16_t own = part->halves[cell & (DTR_SCENE_HALVES - 1u)][half];

                nums[own] = (nums[own] == PRV_UNUSED) ? 0 : nums[own];
            }
        }
    }
    for (int32_t idx = scene->file_blocks; idx < scene->block_count; ++idx) {
        if (nums[idx] != PRV_UNUSED) {
            nums[idx] = (uint16_t)next;
            ++next;
        }
    }
    *count = next;
    return nums;
}

static void prv_write_light(prv_text_t *out, const dtr_scene_sky_t *sky)
{
    prv_put(out, ",\n    \"light\": {");
    prv_put_number(out, "sky", sky->light, -1.0f);
    prv_put_number(out, "skyTint", sky->tint, 0.0f);
    prv_put_number(out, "sun", sky->sun, -1.0f);
    prv_put_number(out, "sunTint", sky->sun_tint, 0.0f);
    prv_put_number(out, "sunYaw", sky->yaw, INFINITY);
    prv_put_number(out, "sunPitch", sky->pitch, INFINITY);
    prv_put(out, " }");
}

static void prv_write_blocks(prv_text_t *out, const dtr_scene_t *scene, const uint16_t *nums)
{
    int32_t rows = 0;

    prv_put(out, ",\n    \"blocks\": [");
    for (int32_t idx = 1; idx < scene->block_count; ++idx) {
        const dtr_scene_block_t *block = &scene->blocks[idx];

        if (nums[idx] == PRV_UNUSED) {
            continue;
        }
        prv_put_row(out, rows, "        [");
        prv_put_int(out, block->shape);
        for (int32_t side = 0; side < DTR_SIDE_COUNT; ++side) {
            prv_put(out, ", ");
            prv_put_int(out, block->tiles[side]);
        }
        prv_put(out, "]");
        ++rows;
    }
    prv_put(out, (rows > 0) ? "\n    ]" : "]");
}

/** The cells of a part, and after them those of half-size cubes */
static void prv_write_cells(prv_text_t *out, const dtr_scene_part_t *part, const uint16_t *nums)
{
    const int32_t cells = prv_cell_count(part->size);
    const int32_t wide  = part->size[0];
    bool          some  = false;
    int32_t       rows  = 0;

    for (int32_t at = 0; at < cells; ++at) {
        some = some || part->cells[at] != 0;
    }
    if (!some) {
        return;
    }
    prv_put(out, ",\n            \"cells\": [");
    for (int32_t at = 0; at < cells; ++at) {
        const uint16_t cell = part->cells[at];

        if (at % wide == 0) {
            prv_put_row(out, at, "                ");
        } else {
            prv_put(out, ", ");
        }
        prv_put_int(out, ((cell & DTR_SCENE_HALVES) != 0) ? 0 : nums[cell]);
    }
    prv_put(out, "\n            ]");
    for (int32_t at = 0; at < cells; ++at) {
        const uint16_t cell = part->cells[at];

        if ((cell & DTR_SCENE_HALVES) == 0) {
            continue;
        }
        prv_put(out, (rows == 0) ? ",\n            \"halves\": [" : "");
        prv_put_row(out, rows, "                [");
        prv_put_int(out, at % wide);
        prv_put(out, ", ");
        prv_put_int(out, at / (wide * part->size[2]));
        prv_put(out, ", ");
        prv_put_int(out, (at / wide) % part->size[2]);
        for (int32_t half = 0; half < DTR_SCENE_CELL_BLOCKS; ++half) {
            prv_put(out, ", ");
            prv_put_int(out, nums[part->halves[cell & (DTR_SCENE_HALVES - 1u)][half]]);
        }
        prv_put(out, "]");
        ++rows;
    }
    prv_put(out, (rows > 0) ? "\n            ]" : "");
}

static void prv_write_faces(prv_text_t *out, const dtr_scene_part_t *part)
{
    for (int32_t idx = 0; idx < part->quad_count; ++idx) {
        int32_t num[DTR_SCENE_QUAD_NUMBERS];

        dtr_scene_quad_numbers(&part->quads[idx], num);
        prv_put(out, (idx == 0) ? ",\n            \"faces\": [" : "");
        prv_put_row(out, idx, "                [");
        for (int32_t at = 0; at < DTR_SCENE_QUAD_NUMBERS; ++at) {
            prv_put(out, (at == 0) ? "" : ", ");
            prv_put_int(out, num[at]);
        }
        prv_put(out, "]");
    }
    prv_put(out, (part->quad_count > 0) ? "\n            ]" : "");
}

/** Where a part stands: nothing when that is once in the corner, as it is without the list */
static void prv_write_places(prv_text_t *out, const dtr_scene_part_t *part)
{
    const dtr_scene_place_t corner = {0};

    if (part->place_count == 1 &&
        SDL_memcmp(part->places[0].pos, corner.pos, sizeof(corner.pos)) == 0 &&
        part->places[0].turn == 0) {
        return;
    }
    prv_put(out, ",\n            \"at\": [");
    for (int32_t idx = 0; idx < part->place_count; ++idx) {
        const dtr_scene_place_t *place = &part->places[idx];

        prv_put(out, (idx == 0) ? "[" : ", [");
        for (int32_t axis = 0; axis < 3; ++axis) {
            prv_put(out, (axis == 0) ? "" : ", ");
            prv_put_int(out, place->pos[axis]);
        }
        if (place->turn != 0) {
            prv_put(out, ", ");
            prv_put_int(out, place->turn);
        }
        prv_put(out, "]");
    }
    prv_put(out, "]");
}

static void prv_write_part(prv_text_t *out, const dtr_scene_part_t *part, const uint16_t *nums)
{
    prv_put(out, "{\n            \"name\": ");
    prv_put_value(out, JS_NewString(out->ctx, part->name));
    prv_put(out, ",\n            \"size\": [");
    for (int32_t axis = 0; axis < 3; ++axis) {
        prv_put(out, (axis == 0) ? "" : ", ");
        prv_put_int(out, part->size[axis]);
    }
    prv_put(out, "]");
    prv_write_places(out, part);
    for (int32_t at = 0; at < 2; ++at) {
        if (part->pivot_own[at]) {
            prv_put(out, (at == 0) ? ",\n            \"pivotX\": " : ",\n            \"pivotZ\": ");
            prv_put_float(out, part->pivot[at]);
        }
    }
    prv_write_cells(out, part, nums);
    prv_write_faces(out, part);
    prv_put(out, "\n        }");
}

static void prv_write_parts(prv_text_t *out, const dtr_scene_t *scene, const uint16_t *nums)
{
    prv_put(out, ",\n    \"parts\": [");
    for (int32_t idx = 0; idx < scene->part_count; ++idx) {
        prv_put_row(out, idx, "        ");
        prv_write_part(out, &scene->parts[idx], nums);
    }
    prv_put(out, (scene->part_count > 0) ? "\n    ]" : "]");
}

/** Whether an object's props are an object with something in it */
static bool prv_has_props(JSContext *ctx, JSValueConst props)
{
    JSPropertyEnum *names = NULL;
    uint32_t        count = 0;

    if (!JS_IsObject(props)) {
        return false;
    }
    if (JS_GetOwnPropertyNames(ctx, &names, &count, props, JS_GPN_STRING_MASK | JS_GPN_ENUM_ONLY) <
        0) {
        // To be written, which fails then
        JS_FreeValue(ctx, JS_GetException(ctx));
        return true;
    }
    JS_FreePropertyEnum(ctx, names, count);
    return count > 0;
}

static void prv_write_objects(prv_text_t *out, const dtr_scene_t *scene)
{
    prv_put(out, ",\n    \"objects\": [");
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        const dtr_scene_object_t *obj  = &scene->objects[idx];
        const float               high = (obj->tile > 0) ? (float)obj->hgt * 0.75f : 0.0f;

        prv_put_row(out, idx, "        {");
        prv_put_string(out, "name", obj->name);
        prv_put_string(out, "type", obj->type);
        prv_put_number(out, "x", obj->pos[0], INFINITY);
        prv_put_number(out, "y", obj->pos[1], INFINITY);
        prv_put_number(out, "z", obj->pos[2], INFINITY);
        prv_put_number(out, "tile", (float)obj->tile, 0.0f);
        prv_put_number(out, "w", (float)obj->wid, 1.0f);
        prv_put_number(out, "h", (float)obj->hgt, 1.0f);
        prv_put_number(out, "light", obj->light, 0.0f);
        prv_put_number(out, "tint", obj->tint, 0.0f);
        prv_put_number(out, "reach", obj->reach, 6.0f);
        prv_put_number(out, "lightY", obj->light_y, high);
        if (prv_has_props(out->ctx, obj->props)) {
            prv_put_key(out, "props");
            prv_put_value(out, JS_DupValue(out->ctx, obj->props));
        }
        prv_put(out, " }");
    }
    prv_put(out, (scene->object_count > 0) ? "\n    ]" : "]");
}

char *dtr_scene_json_write(JSContext *ctx, const dtr_scene_t *scene, size_t *out_len)
{
    prv_text_t out   = {0};
    int32_t    count = 0;
    uint16_t  *nums;

    *out_len = 0;
    nums     = prv_numbers(scene, &count);
    // More than a file may have, as its own are kept: there is no number for the rest
    if (nums == NULL || count > DTR_SCENE_MAX_BLOCKS + 1) {
        DTR_FREE(nums);
        return NULL;
    }
    out.ctx = ctx;
    prv_put(&out, "{\n    \"name\": ");
    prv_put_value(&out, JS_NewString(ctx, scene->name));
    prv_write_light(&out, &scene->sky);
    prv_write_blocks(&out, scene, nums);
    prv_write_parts(&out, scene, nums);
    prv_write_objects(&out, scene);
    prv_put(&out, "\n}\n");
    DTR_FREE(nums);
    if (out.broken) {
        DTR_FREE(out.chars);
        return NULL;
    }
    *out_len = out.used;
    return out.chars;
}

char *
dtr_scene_json_write_part(JSContext *ctx, const dtr_scene_t *scene, int32_t part, size_t *out_len)
{
    prv_text_t out  = {0};
    uint16_t  *nums = DTR_MALLOC((size_t)scene->block_count * sizeof(*nums));

    *out_len = 0;
    if (nums == NULL) {
        return NULL;
    }
    for (int32_t idx = 0; idx < scene->block_count; ++idx) {
        nums[idx] = (uint16_t)idx;
    }
    out.ctx = ctx;
    prv_write_part(&out, &scene->parts[part], nums);
    DTR_FREE(nums);
    if (out.broken) {
        DTR_FREE(out.chars);
        return NULL;
    }
    *out_len = out.used;
    return out.chars;
}
