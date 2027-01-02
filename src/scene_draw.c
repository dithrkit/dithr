/**
 * \file            scene_draw.c
 * \brief           3D scenes: the camera, and faces with a tile on them drawn into the screen
 *
 * A face is turned to the camera, cut where it comes too near, and drawn row by row. Along a row
 * 1 / distance and the place in the tile over the distance go in a straight line. The place in
 * the tile is worked out from those at every eighth pixel, and the light there with it.
 */

#include "graphics.h"
#include "graphics_internal.h"
#include "scene.h"

#include <math.h>
#include <string.h>

/** Pixels from one place in the tile that is exact to the next */
#define PRV_RUN 8
/** What a colour that is not drawn is in prv_skin_t.pal */
#define PRV_CLEAR 256u
/** Sixteenths of a level of light have this many bits after the point */
#define PRV_LIGHT_BITS 16
/** Corners a face can have once its near part is cut off */
#define PRV_CORNERS 6
/** A mark is in front of what is nearer than it by no more than this part of the distance */
#define PRV_MARK_NEARER 1.002f
/** The narrowest part of a face that one of its flags is given, in pixels of the tile */
#define PRV_MARK_BAND 2
/** From one dot of a mark to the next, in pixels of the tile */
#define PRV_MARK_DOTS 8

/** A corner as the camera sees it: right, up, ahead, and its place in the tile */
typedef struct prv_corner {
    float x;
    float y;
    float z;
    float u;
    float v;
} prv_corner_t;

/** What marks are made with: a picture for each face, as its tile would be */
typedef struct prv_marker {
    const dtr_scene_marks_t *marks;
    const dtr_scene_t       *scene;
    const dtr_scene_stand_t *stand; /**< The one that is drawn */
    uint8_t                 *pixels;
    size_t                   room;
    uint32_t                 flags; /**< What the picture is of: kept while the next is the same */
    int32_t                  part[4];
    uint8_t                  clear; /**< The colour of what is not drawn */
} prv_marker_t;

/** What is the same for each face of a call */
typedef struct prv_target {
    const dtr_scene_view_t *view;
    dtr_graphics_t         *gfx;
    int32_t                 left; /**< The part of the screen that is drawn in */
    int32_t                 top;
    int32_t                 right; /**< Just past it */
    int32_t                 foot;
    float                   mid_x; /**< The pixel the camera looks at */
    float                   mid_y;
    float                   scale; /**< Pixels of 1 at a distance of 1 */
    float                   wide;  /**< How far to the side is in view at a distance of 1 */
    float                   high;
    float                   level_scale; /**< From 0 to 255 to sixteenths of a level */
    float                   tint_scale;
    prv_marker_t           *marker;                    /**< To draw marks and not tiles, or NULL */
    int64_t                 fill;                      /**< Pixels that may still be gone over */
    uint16_t                pal[CONSOLE_PALETTE_SIZE]; /**< The colour each is drawn in */
} prv_target_t;

/** What is on a face */
typedef struct prv_skin {
    const uint8_t *pixels; /**< The tile's corner in the sheet */
    const uint8_t *lit;    /**< As dtr_scene_face_t.lit */
    int32_t        stride;
    int32_t        low_u; /**< The pixels that are used */
    int32_t        low_v;
    int32_t        last_u;
    int32_t        last_v;
    float          lit_u; /**< Points of light to a pixel of the tile */
    float          lit_v;
    bool           even;   /**< The light is the same everywhere */
    bool           both;   /**< It shows from behind too */
    float          nearer; /**< 1, or a little more to be in front of what is as far away */
} prv_skin_t;

/** A value that changes evenly over the screen */
typedef struct prv_slant {
    float at; /**< At the first corner */
    float dx;
    float dy;
} prv_slant_t;

// ------------------------------------------------------------------
// The camera
// ------------------------------------------------------------------

void dtr_scene_view_destroy(dtr_scene_view_t *view)
{
    if (view == NULL) {
        return;
    }
    DTR_FREE(view->depth);
    DTR_FREE(view->edges);
    DTR_FREE(view);
}

void dtr_scene_view_within(dtr_scene_view_t *view, int32_t x, int32_t y, int32_t wid, int32_t hgt)
{
    view->mid[0] = (float)x + ((float)wid * 0.5f);
    view->mid[1] = (float)y + ((float)hgt * 0.5f);
    view->tall   = (hgt > 1) ? (float)hgt : 1.0f;
}

/** Memory for the depth of the screen as it is now */
static bool prv_view_fit(dtr_scene_view_t *view, const dtr_graphics_t *gfx)
{
    const size_t pixels = (size_t)gfx->width * (size_t)gfx->height;
    const size_t rows   = (size_t)gfx->height;

    if (view->depth == NULL || view->pixels < pixels) {
        float *depth = DTR_REALLOC(view->depth, pixels * sizeof(*depth));

        if (depth == NULL) {
            return false;
        }
        view->depth  = depth;
        view->pixels = pixels;
    }
    if (view->edges == NULL || view->rows < rows) {
        float *edges = DTR_REALLOC(view->edges, rows * 2 * sizeof(*edges));

        if (edges == NULL) {
            return false;
        }
        view->edges = edges;
        view->rows  = rows;
    }
    view->width  = gfx->width;
    view->height = gfx->height;
    dtr_scene_view_within(view, 0, 0, gfx->width, gfx->height);
    return true;
}

/** A number of the cart's within what the drawing can work with */
static float prv_limit(double val, double most)
{
    return (float)((val > most) ? most : ((val < -most) ? -most : val));
}

dtr_scene_view_t *dtr_scene_look(dtr_scene_view_t     *view,
                                 const dtr_graphics_t *gfx,
                                 const double          pos[3],
                                 double                yaw,
                                 double                pitch,
                                 double                zoom)
{
    dtr_scene_view_t *made = view;
    float             turn[4];

    if (!isfinite(pos[0]) || !isfinite(pos[1]) || !isfinite(pos[2]) || !isfinite(yaw) ||
        !isfinite(pitch) || !isfinite(zoom)) {
        return view;
    }
    if (made == NULL) {
        made = DTR_CALLOC(1, sizeof(*made));
        if (made == NULL) {
            return NULL;
        }
    }
    if (!prv_view_fit(made, gfx)) {
        dtr_scene_view_destroy(made);
        return NULL;
    }
    memset(made->depth, 0, (size_t)made->width * (size_t)made->height * sizeof(*made->depth));
    turn[0] = (float)cos(yaw);
    turn[1] = (float)sin(yaw);
    turn[2] = (float)cos(pitch);
    turn[3] = (float)sin(pitch);
    for (int32_t axis = 0; axis < 3; ++axis) {
        made->eye[axis] = prv_limit(pos[axis], 1e5);
    }
    made->right[0] = turn[0];
    made->right[1] = 0.0f;
    made->right[2] = -turn[1];
    made->up[0]    = turn[1] * turn[3];
    made->up[1]    = turn[2];
    made->up[2]    = turn[0] * turn[3];
    made->ahead[0] = -turn[1] * turn[2];
    made->ahead[1] = turn[3];
    made->ahead[2] = -turn[0] * turn[2];
    made->zoom     = prv_limit(zoom, 100.0);
    made->zoom     = (made->zoom < 0.01f) ? 0.01f : made->zoom;
    return made;
}

// ------------------------------------------------------------------
// Drawing a face
// ------------------------------------------------------------------

/** The first pixel with its middle at or after a place, from \p low to \p high */
static inline int32_t prv_pixel(float place, int32_t low, int32_t high)
{
    if (!(place > (float)low)) {
        return low;
    }
    if (place >= (float)high) {
        return high;
    }
    return (int32_t)ceilf(place - 0.5f);
}

/** A place in the tile, kept on the pixels that are used: what is between two of them is too */
static inline float prv_keep(float place, int32_t low, int32_t last)
{
    const float least = (float)low + 0.01f;
    const float most  = (float)last + 0.99f;

    return (place > least) ? ((place < most) ? place : most) : least;
}

/** The light at a place in the tile: between the four points round it */
static inline void prv_light(const prv_target_t *target,
                             const prv_skin_t   *skin,
                             float               tex_u,
                             float               tex_v,
                             int32_t             out[2])
{
    const float    most = (float)(DTR_SCENE_POINTS - 1);
    float          at_x = (tex_u - (float)skin->low_u) * skin->lit_u;
    float          at_y = (tex_v - (float)skin->low_v) * skin->lit_v;
    int32_t        col;
    int32_t        row;
    const uint8_t *from;
    float          val[2];

    at_x = (at_x > 0.0f) ? ((at_x < most) ? at_x : most) : 0.0f;
    at_y = (at_y > 0.0f) ? ((at_y < most) ? at_y : most) : 0.0f;
    col  = (int32_t)at_x;
    row  = (int32_t)at_y;
    col  = (col == DTR_SCENE_POINTS - 1) ? col - 1 : col;
    row  = (row == DTR_SCENE_POINTS - 1) ? row - 1 : row;
    from = skin->lit + (ptrdiff_t)(((row * DTR_SCENE_POINTS) + col) * 2);
    at_x -= (float)col;
    at_y -= (float)row;
    for (int32_t idx = 0; idx < 2; ++idx) {
        const uint8_t *next = from + (ptrdiff_t)(DTR_SCENE_POINTS * 2);
        const float    high = (float)from[0] + ((float)(from[2] - from[0]) * at_x);
        const float    low  = (float)next[0] + ((float)(next[2] - next[0]) * at_x);

        val[idx] = high + ((low - high) * at_y);
        ++from;
    }
    out[0] = (int32_t)(val[0] * target->level_scale);
    out[1] = (int32_t)(val[1] * target->tint_scale);
}

#if defined(_MSC_VER)
#define PRV_ALWAYS_INLINE __forceinline
#elif defined(__GNUC__)
#define PRV_ALWAYS_INLINE inline __attribute__((always_inline))
#else
#define PRV_ALWAYS_INLINE inline
#endif

/** Draw some pixels of a row. \p vals has depth, u and v over it. Inlined once for each \p lit */
static PRV_ALWAYS_INLINE void prv_row(const prv_target_t *target,
                                      const prv_skin_t   *skin,
                                      const prv_slant_t   slants[3],
                                      const float         start[3],
                                      int32_t             row,
                                      int32_t             from,
                                      int32_t             last,
                                      bool                lit)
{
    // Kept here: the compiler can't know that what is drawn does not change them
    const uint8_t  *table  = target->gfx->shades.table;
    const uint32_t  levels = (uint32_t)target->gfx->shades.levels;
    const uint8_t  *pixels = skin->pixels;
    const int32_t   stride = skin->stride;
    const uint16_t *pal    = target->pal;
    const ptrdiff_t begin  = (ptrdiff_t)row * target->gfx->width;
    uint8_t        *out    = target->gfx->framebuffer + begin;
    float          *depth  = target->view->depth + begin;
    float           val_z  = start[0];
    float           val_u  = start[1];
    float           val_v  = start[2];
    float           dist   = 1.0f / val_z;
    float           tex_u  = prv_keep(val_u * dist, skin->low_u, skin->last_u);
    float           tex_v  = prv_keep(val_v * dist, skin->low_v, skin->last_v);
    int32_t         now[2] = {0, 0};
    int32_t         end[2];
    uint32_t        order[4] = {0, 0, 0, 0};

    if (lit) {
        for (int32_t idx = 0; idx < 4; ++idx) {
            order[idx] = dtr_light_order(target->gfx->shades.dither, idx, row);
        }
        prv_light(target, skin, tex_u, tex_v, now);
    }
    while (from < last) {
        const int32_t len    = (last - from < PRV_RUN) ? last - from : PRV_RUN;
        const float   part   = 1.0f / (float)len;
        float         to_z   = val_z + (slants[0].dx * (float)len);
        float         to_u   = tex_u;
        float         to_v   = tex_v;
        float         step_u = 0.0f;
        float         step_v = 0.0f;
        int32_t       add[2] = {0, 0};

        val_u += slants[1].dx * (float)len;
        val_v += slants[2].dx * (float)len;
        if (to_z > 0.0f) {
            dist   = 1.0f / to_z;
            to_u   = prv_keep(val_u * dist, skin->low_u, skin->last_u);
            to_v   = prv_keep(val_v * dist, skin->low_v, skin->last_v);
            step_u = (to_u - tex_u) * part;
            step_v = (to_v - tex_v) * part;
        }
        if (lit && !skin->even) {
            prv_light(target, skin, to_u, to_v, end);
            add[0] = (end[0] - now[0]) / len;
            add[1] = (end[1] - now[1]) / len;
        }
        for (const int32_t stop = from + len; from < stop; ++from) {
            if (val_z > depth[from]) {
                const ptrdiff_t at    = ((ptrdiff_t)tex_v * stride) + (ptrdiff_t)tex_u;
                uint32_t        color = pal[pixels[at]];

                if (color != PRV_CLEAR) {
                    depth[from] = val_z;
                    if (lit) {
                        // The tint takes the pattern the other way round, as lines do
                        const uint32_t pat = order[from & 3];
                        const uint32_t level =
                            ((uint32_t)now[0] + (pat << PRV_LIGHT_BITS)) >> (PRV_LIGHT_BITS + 4);
                        const uint32_t tint =
                            ((uint32_t)now[1] + ((15u - pat) << PRV_LIGHT_BITS)) >>
                            (PRV_LIGHT_BITS + 4);

                        color = table[(((tint * levels) + level) * CONSOLE_PALETTE_SIZE) + color];
                    }
                    out[from] = (uint8_t)color;
                }
            }
            val_z += slants[0].dx;
            tex_u += step_u;
            tex_v += step_v;
            now[0] += add[0];
            now[1] += add[1];
        }
        tex_u = to_u;
        tex_v = to_v;
        if (lit && !skin->even) {
            now[0] = end[0];
            now[1] = end[1];
        }
    }
}

/** Cut off what is too near. Returns how many corners are left */
static int32_t prv_cut_near(const prv_corner_t *from, int32_t count, prv_corner_t *out)
{
    int32_t kept = 0;

    for (int32_t idx = 0; idx < count; ++idx) {
        const prv_corner_t *one = &from[idx];
        const prv_corner_t *two = &from[(idx + 1 < count) ? idx + 1 : 0];

        if (one->z >= DTR_SCENE_NEAR) {
            out[kept] = *one;
            ++kept;
        }
        if ((one->z >= DTR_SCENE_NEAR) != (two->z >= DTR_SCENE_NEAR)) {
            const float part = (DTR_SCENE_NEAR - one->z) / (two->z - one->z);

            out[kept].x = one->x + ((two->x - one->x) * part);
            out[kept].y = one->y + ((two->y - one->y) * part);
            out[kept].z = DTR_SCENE_NEAR;
            out[kept].u = one->u + ((two->u - one->u) * part);
            out[kept].v = one->v + ((two->v - one->v) * part);
            ++kept;
        }
    }
    return kept;
}

/** Whether all corners are past the same side of the screen */
static bool prv_out_of_view(const prv_target_t *target, const prv_corner_t *corners, int32_t count)
{
    bool left  = true;
    bool right = true;
    bool above = true;
    bool under = true;

    for (int32_t idx = 0; idx < count; ++idx) {
        const float wide = corners[idx].z * target->wide;
        const float high = corners[idx].z * target->high;

        left  = left && corners[idx].x < -wide;
        right = right && corners[idx].x > wide;
        above = above && corners[idx].y > high;
        under = under && corners[idx].y < -high;
    }
    return left || right || above || under;
}

/** Widen the rows a side of a face goes through to it */
static void prv_edge(const prv_target_t *target, const float one[2], const float two[2])
{
    const float *high = (one[1] < two[1]) ? one : two;
    const float *low  = (high == one) ? two : one;
    float       *edges;
    float        step;
    float        place;
    int32_t      row;
    int32_t      last;

    if (high[1] == low[1]) {
        return;
    }
    row   = prv_pixel(high[1], target->top, target->foot);
    last  = prv_pixel(low[1], target->top, target->foot);
    step  = (low[0] - high[0]) / (low[1] - high[1]);
    place = high[0] + (((float)row + 0.5f - high[1]) * step);
    edges = target->view->edges + ((ptrdiff_t)row * 2);
    for (; row < last; ++row) {
        edges[0] = (place < edges[0]) ? place : edges[0];
        edges[1] = (place > edges[1]) ? place : edges[1];
        edges += 2;
        place += step;
    }
}

/** Draw a face from its corners, clockwise as seen from its front */
static void
prv_draw_face(prv_target_t *target, const prv_skin_t *skin, const prv_corner_t *from, int32_t count)
{
    prv_corner_t corners[PRV_CORNERS];
    float        pos[PRV_CORNERS][2];
    float        vals[3][PRV_CORNERS];
    prv_slant_t  slants[3];
    float       *edges = target->view->edges;
    float        area  = 0.0f;
    float        widest;
    float        one[2];
    float        two[2];
    float        top;
    float        foot;
    int32_t      best = 1;
    int32_t      row;
    int32_t      last;
    const bool   lit = target->gfx->shades.table != NULL;

    count = prv_cut_near(from, count, corners);
    if (count < 3 || target->fill <= 0 || prv_out_of_view(target, corners, count)) {
        return;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        const float near = 1.0f / corners[idx].z;

        pos[idx][0]  = target->mid_x + (corners[idx].x * target->scale * near);
        pos[idx][1]  = target->mid_y - (corners[idx].y * target->scale * near);
        vals[0][idx] = near * skin->nearer;
        vals[1][idx] = corners[idx].u * vals[0][idx];
        vals[2][idx] = corners[idx].v * vals[0][idx];
    }

    // The widest of the triangles it is made of says how those change from pixel to pixel
    widest = 0.0f;
    for (int32_t idx = 1; idx + 1 < count; ++idx) {
        const float size = ((pos[idx][0] - pos[0][0]) * (pos[idx + 1][1] - pos[0][1])) -
                           ((pos[idx + 1][0] - pos[0][0]) * (pos[idx][1] - pos[0][1]));

        area += size;
        if (fabsf(size) > fabsf(widest)) {
            widest = size;
            best   = idx;
        }
    }
    if (!(fabsf(widest) > 1e-4f) || (area < 0.0f && !skin->both)) {
        return;
    }
    for (int32_t axis = 0; axis < 2; ++axis) {
        one[axis] = (pos[best][axis] - pos[0][axis]) / widest;
        two[axis] = (pos[best + 1][axis] - pos[0][axis]) / widest;
    }
    for (int32_t idx = 0; idx < 3; ++idx) {
        const float to_one = vals[idx][best] - vals[idx][0];
        const float to_two = vals[idx][best + 1] - vals[idx][0];

        slants[idx].at = vals[idx][0];
        slants[idx].dx = (to_one * two[1]) - (to_two * one[1]);
        slants[idx].dy = (to_two * one[0]) - (to_one * two[0]);
    }

    top  = pos[0][1];
    foot = pos[0][1];
    for (int32_t idx = 1; idx < count; ++idx) {
        top  = (pos[idx][1] < top) ? pos[idx][1] : top;
        foot = (pos[idx][1] > foot) ? pos[idx][1] : foot;
    }
    row  = prv_pixel(top, target->top, target->foot);
    last = prv_pixel(foot, target->top, target->foot);
    for (int32_t idx = row; idx < last; ++idx) {
        edges[(ptrdiff_t)idx * 2]       = 1e9f;
        edges[((ptrdiff_t)idx * 2) + 1] = -1e9f;
    }
    for (int32_t idx = 0; idx < count; ++idx) {
        prv_edge(target, pos[idx], pos[(idx + 1 < count) ? idx + 1 : 0]);
    }
    for (; row < last; ++row) {
        const int32_t begin = prv_pixel(edges[(ptrdiff_t)row * 2], target->left, target->right);
        const int32_t stop =
            prv_pixel(edges[((ptrdiff_t)row * 2) + 1], target->left, target->right);
        const float aside = (float)begin + 0.5f - pos[0][0];
        const float below = (float)row + 0.5f - pos[0][1];
        float       start[3];

        if (begin >= stop) {
            continue;
        }
        target->fill -= stop - begin;
        for (int32_t idx = 0; idx < 3; ++idx) {
            start[idx] = slants[idx].at + (slants[idx].dx * aside) + (slants[idx].dy * below);
        }
        if (!(start[0] > 0.0f)) {
            continue;
        }
        if (lit) {
            prv_row(target, skin, slants, start, row, begin, stop, true);
        } else {
            prv_row(target, skin, slants, start, row, begin, stop, false);
        }
    }
}

// ------------------------------------------------------------------
// Drawing a scene
// ------------------------------------------------------------------

/** Set up what the faces of a call share. false when nothing would be drawn */
static bool
prv_target_start(prv_target_t *target, const dtr_scene_view_t *view, dtr_graphics_t *gfx)
{
    const int32_t right = gfx->clip_x + gfx->clip_w;
    const int32_t foot  = gfx->clip_y + gfx->clip_h;

    if (view == NULL || view->width != gfx->width || view->height != gfx->height) {
        return false;
    }
    target->view        = view;
    target->gfx         = gfx;
    target->marker      = NULL;
    target->left        = (gfx->clip_x > 0) ? gfx->clip_x : 0;
    target->top         = (gfx->clip_y > 0) ? gfx->clip_y : 0;
    target->right       = (right < gfx->width) ? right : gfx->width;
    target->foot        = (foot < gfx->height) ? foot : gfx->height;
    target->mid_x       = view->mid[0];
    target->mid_y       = view->mid[1];
    target->scale       = view->zoom * view->tall;
    target->wide        = fmaxf(target->mid_x, (float)gfx->width - target->mid_x) / target->scale;
    target->high        = fmaxf(target->mid_y, (float)gfx->height - target->mid_y) / target->scale;
    target->fill        = (int64_t)gfx->width * gfx->height * DTR_SCENE_MAX_FILL;
    target->level_scale = 0.0f;
    target->tint_scale  = 0.0f;
    if (gfx->shades.table != NULL) {
        const float sixteenth = (float)(16 << PRV_LIGHT_BITS) / 255.0f;

        target->level_scale = (float)(gfx->shades.levels - 1) * sixteenth;
        target->tint_scale  = (float)(gfx->shades.tints - 1) * sixteenth;
    }
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        target->pal[idx] = gfx->transparent[idx] ? (uint16_t)PRV_CLEAR : gfx->draw_pal[idx];
    }
    return target->left < target->right && target->top < target->foot;
}

/** The corner of a sprite in the sheet, or NULL if the pixels of it that are used are not in it */
static const uint8_t *
prv_sprite_pixels(const dtr_sprite_sheet_t *sheet, int32_t sprite, const int32_t last[2])
{
    int32_t left;
    int32_t top;

    if (sheet->pixels == NULL || sprite < 0 || sprite >= sheet->count || sheet->cols <= 0) {
        return NULL;
    }
    left = (sprite % sheet->cols) * sheet->tile_w;
    top  = (sprite / sheet->cols) * sheet->tile_h;
    if (last[0] >= sheet->width - left || last[1] >= sheet->height - top) {
        return NULL;
    }
    return sheet->pixels + ((ptrdiff_t)top * sheet->width) + left;
}

/** A point of the scene as the camera sees it, from where the camera is */
static void prv_see(const dtr_scene_view_t *view, const float pos[3], prv_corner_t *out)
{
    const float x = pos[0] - view->eye[0];
    const float y = pos[1] - view->eye[1];
    const float z = pos[2] - view->eye[2];

    out->x = (x * view->right[0]) + (y * view->right[1]) + (z * view->right[2]);
    out->y = (x * view->up[0]) + (y * view->up[1]) + (z * view->up[2]);
    out->z = (x * view->ahead[0]) + (y * view->ahead[1]) + (z * view->ahead[2]);
}

/** Work out what a face shows of its tile, from its corners */
static void prv_face_part(const dtr_scene_face_t *face, prv_skin_t *skin)
{
    float   low[2] = {face->tex[0][0], face->tex[0][1]};
    float   top[2] = {face->tex[0][0], face->tex[0][1]};
    int32_t last[2];

    for (int32_t idx = 1; idx < face->count; ++idx) {
        for (int32_t axis = 0; axis < 2; ++axis) {
            const float val = face->tex[idx][axis];

            low[axis] = (val < low[axis]) ? val : low[axis];
            top[axis] = (val > top[axis]) ? val : top[axis];
        }
    }
    skin->low_u  = (int32_t)low[0];
    skin->low_v  = (int32_t)low[1];
    last[0]      = (int32_t)ceilf(top[0]) - 1;
    last[1]      = (int32_t)ceilf(top[1]) - 1;
    last[0]      = (last[0] < skin->low_u) ? skin->low_u : last[0];
    last[1]      = (last[1] < skin->low_v) ? skin->low_v : last[1];
    skin->last_u = last[0];
    skin->last_v = last[1];
    skin->lit_u  = (float)(DTR_SCENE_POINTS - 1) / ((top[0] > low[0]) ? top[0] - low[0] : 1.0f);
    skin->lit_v  = (float)(DTR_SCENE_POINTS - 1) / ((top[1] > low[1]) ? top[1] - low[1] : 1.0f);
    skin->lit    = &face->lit[0][0];
    skin->even   = face->even;
    skin->both   = face->both;
    skin->nearer = (face->side == DTR_SIDE_COUNT) ? 1.0f + DTR_SCENE_LOOSE_NEARER : 1.0f;
}

/** The flags that are marked on a face, a bit each: a block has those of all its tiles */
static uint32_t prv_mark_flags(const prv_marker_t *marker, const dtr_scene_face_t *face)
{
    const int32_t   number = dtr_scene_face_block(marker->scene, marker->stand, face);
    const uint16_t *tiles  = (number == 0) ? &face->tile : marker->scene->blocks[number].tiles;
    uint32_t        flags  = 0;

    for (int32_t side = 0; side < ((number == 0) ? 1 : DTR_SIDE_COUNT); ++side) {
        if (tiles[side] > 0 && tiles[side] <= CONSOLE_MAX_SPRITES) {
            flags |= marker->marks->sheet->flags[tiles[side] - 1];
        }
    }
    return flags & marker->marks->shown;
}

/** How many of some flags there is room for on a face: one too narrow has the first. At least 1 */
static int32_t prv_mark_count(uint32_t flags, int32_t wide)
{
    const int32_t most  = (wide < 2 * PRV_MARK_BAND) ? 1 : wide / PRV_MARK_BAND;
    int32_t       count = 1;

    for (uint32_t left = flags & (flags - 1u); left != 0; left &= left - 1u) {
        ++count;
    }
    return (count < most) ? count : most;
}

/** The flag that is so many after the first of some */
static int32_t prv_mark_flag(uint32_t flags, int32_t after)
{
    int32_t flag = 0;

    while (after > 0 || (flags & 1u) == 0) {
        after -= (int32_t)(flags & 1u);
        flags >>= 1;
        ++flag;
    }
    return flag;
}

/** Draw the edge of a mark round a face: each flag has a part of it, as wide as the others */
static void prv_mark_edge(const prv_target_t *target, const dtr_scene_face_t *face, uint32_t flags)
{
    const dtr_scene_pose_t *pose = &target->marker->stand->pose;
    prv_skin_t              skin;
    int32_t                 wide;
    int32_t                 count;

    prv_face_part(face, &skin);
    wide  = skin.last_u - skin.low_u + 1;
    count = prv_mark_count(flags, wide);
    for (int32_t idx = 0; idx < face->count; ++idx) {
        const int32_t next = (idx + 1 < face->count) ? idx + 1 : 0;

        for (int32_t at = 0; at < count; ++at) {
            const float part[3] = {(float)at / (float)count,
                                   (float)(at + 1) / (float)count,
                                   ((float)at + 0.5f) / (float)count};
            const float tex_u =
                face->tex[idx][0] + ((face->tex[next][0] - face->tex[idx][0]) * part[2]);
            int32_t band = (int32_t)((tex_u - (float)skin.low_u) * (float)count / (float)wide);
            float   ends[2][3];

            band = (band < 0) ? 0 : ((band < count) ? band : count - 1);
            for (int32_t end = 0; end < 2; ++end) {
                for (int32_t axis = 0; axis < 3; ++axis) {
                    ends[end][axis] = face->pos[idx][axis] +
                                      ((face->pos[next][axis] - face->pos[idx][axis]) * part[end]);
                }
                dtr_scene_pose_to(pose, ends[end], ends[end]);
            }
            dtr_scene_line(target->view,
                           target->gfx,
                           ends[0],
                           ends[1],
                           target->marker->marks->inks[prv_mark_flag(flags, band)]);
        }
    }
}

/** The colour of a pixel of a mark, by its place in the part of the tile that a face has */
static uint8_t
prv_mark_pixel(const prv_marker_t *marker, const int32_t part[4], int32_t col, int32_t row)
{
    const int32_t wide  = part[2] - part[0] + 1;
    const int32_t count = prv_mark_count(marker->flags, wide);
    const int32_t band  = ((col - part[0]) * count) / wide;
    const int32_t flag  = prv_mark_flag(marker->flags, band);
    const int32_t start = ((band * wide) + count - 1) / count;
    const int32_t room  = wide / count;
    const int32_t mid   = ((room < PRV_MARK_DOTS) ? room : PRV_MARK_DOTS) / 2;

    return (flag < 8 && (col - part[0] - start) % PRV_MARK_DOTS == mid &&
            (row - part[1]) % PRV_MARK_DOTS == PRV_MARK_DOTS / 2) ?
               marker->marks->inks[flag] :
               marker->clear;
}

/** Set up the mark on a face in place of its tile. false if it has none, or there is no memory */
static bool prv_mark_skin(prv_marker_t *marker, const dtr_scene_face_t *face, prv_skin_t *skin)
{
    const int32_t  part[4] = {skin->low_u, skin->low_v, skin->last_u, skin->last_v};
    const size_t   size    = ((size_t)part[2] + 1) * ((size_t)part[3] + 1);
    const uint32_t flags   = prv_mark_flags(marker, face);

    if (flags == 0 || part[0] < 0 || part[1] < 0 || part[2] >= marker->marks->sheet->width ||
        part[3] >= marker->marks->sheet->height) {
        return false;
    }
    if (size > marker->room) {
        uint8_t *pixels = DTR_REALLOC(marker->pixels, size);

        if (pixels == NULL) {
            return false;
        }
        marker->pixels = pixels;
        marker->room   = size;
    }
    skin->stride = part[2] + 1;
    skin->pixels = marker->pixels;
    if (flags == marker->flags && memcmp(part, marker->part, sizeof(part)) == 0) {
        return true;
    }
    marker->flags = flags;
    memcpy(marker->part, part, sizeof(part));
    for (int32_t row = part[1]; row <= part[3]; ++row) {
        for (int32_t col = part[0]; col <= part[2]; ++col) {
            marker->pixels[((ptrdiff_t)row * skin->stride) + col] =
                prv_mark_pixel(marker, part, col, row);
        }
    }
    return true;
}

/** Set up the part of the sheet a face shows, or its mark. false if there is none */
static bool
prv_face_skin(const prv_target_t *target, const dtr_scene_face_t *face, prv_skin_t *skin)
{
    const dtr_sprite_sheet_t *sheet = &target->gfx->sheet;
    int32_t                   last[2];

    prv_face_part(face, skin);
    if (target->marker != NULL) {
        skin->nearer *= PRV_MARK_NEARER;
        return prv_mark_skin(target->marker, face, skin);
    }
    last[0]      = skin->last_u;
    last[1]      = skin->last_v;
    skin->stride = sheet->width;
    skin->pixels = prv_sprite_pixels(sheet, face->tile - 1, last);
    return skin->pixels != NULL;
}

/** Draw a sprite that turns to the camera */
static void prv_draw_sprite(prv_target_t *target, const dtr_scene_spr_t *spr)
{
    const dtr_scene_view_t   *view  = target->view;
    const dtr_sprite_sheet_t *sheet = &target->gfx->sheet;
    prv_corner_t              corners[4];
    uint8_t                   lit[DTR_SCENE_POINTS * DTR_SCENE_POINTS][2];
    prv_skin_t                skin;
    int32_t                   last[2];

    if (spr->wid < 1 || spr->hgt < 1 || spr->wid > sheet->width || spr->hgt > sheet->height) {
        return;
    }
    last[0]     = (spr->wid * sheet->tile_w) - 1;
    last[1]     = (spr->hgt * sheet->tile_h) - 1;
    skin.pixels = prv_sprite_pixels(sheet, spr->sprite, last);
    if (skin.pixels == NULL) {
        return;
    }
    for (int32_t idx = 0; idx < DTR_SCENE_POINTS * DTR_SCENE_POINTS; ++idx) {
        lit[idx][0] = spr->lit[0];
        lit[idx][1] = spr->lit[1];
    }
    skin.lit    = &lit[0][0];
    skin.stride = sheet->width;
    skin.low_u  = 0;
    skin.low_v  = 0;
    skin.last_u = last[0];
    skin.last_v = last[1];
    skin.lit_u  = 0.0f;
    skin.lit_v  = 0.0f;
    skin.even   = true;
    skin.both   = true;
    skin.nearer = 1.0f;
    for (int32_t idx = 0; idx < 4; ++idx) {
        const bool  right  = idx == 1 || idx == 2;
        const bool  top    = idx < 2;
        const float aside  = (right ? 0.5f : -0.5f) * (float)spr->wid;
        const float pos[3] = {spr->pos[0] + (view->right[0] * aside),
                              spr->pos[1] + (top ? (float)spr->hgt : 0.0f),
                              spr->pos[2] + (view->right[2] * aside)};

        prv_see(view, pos, &corners[idx]);
        corners[idx].u = (right != spr->flip_x) ? (float)(last[0] + 1) : 0.0f;
        corners[idx].v = (top == spr->flip_y) ? (float)(last[1] + 1) : 0.0f;
    }
    prv_draw_face(target, &skin, corners, 4);
}

void dtr_scene_spr(const dtr_scene_spr_t *spr, const dtr_scene_view_t *view, dtr_graphics_t *gfx)
{
    prv_target_t target;

    if (prv_target_start(&target, view, gfx)) {
        prv_draw_sprite(&target, spr);
    }
}

/** How far in front of a face a point is: below 0 behind it */
static float prv_front(const dtr_scene_face_t *face, const float pos[3])
{
    float front = 0.0f;

    for (int32_t axis = 0; axis < 3; ++axis) {
        front += (pos[axis] - face->pos[0][axis]) * face->normal[axis];
    }
    return front;
}

/** Draw the faces of a part that stands somewhere. The view of \p target is from before it moved */
static void prv_draw_stand(prv_target_t *target, const dtr_scene_stand_t *stand)
{
    const dtr_scene_view_t *view = target->view;

    for (int32_t idx = 0; idx < stand->face_count; ++idx) {
        const dtr_scene_face_t *face = &stand->faces[idx];
        prv_corner_t            corners[4];
        prv_skin_t              skin;

        if (!face->both && prv_front(face, view->eye) <= 0.0f) {
            continue;
        }
        for (int32_t at = 0; at < face->count; ++at) {
            prv_see(view, face->pos[at], &corners[at]);
            corners[at].u = face->tex[at][0];
            corners[at].v = face->tex[at][1];
        }
        if (prv_face_skin(target, face, &skin)) {
            prv_draw_face(target, &skin, corners, face->count);
        }
    }
}

/** Draw all the parts that are not hidden */
static void prv_draw_stands(prv_target_t *target, const dtr_scene_t *scene)
{
    const dtr_scene_view_t *view = target->view;

    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        const dtr_scene_stand_t *stand = &scene->stands[idx];
        const dtr_scene_pose_t  *pose  = &stand->pose;
        dtr_scene_view_t         from;

        if (scene->parts[stand->part].hidden) {
            continue;
        }
        if (!pose->still) {
            // The camera moves the other way, in place of all of its faces
            from = *view;
            dtr_scene_pose_from(pose, view->eye, from.eye);
            dtr_scene_pose_unturn(pose, view->right, from.right);
            dtr_scene_pose_unturn(pose, view->up, from.up);
            dtr_scene_pose_unturn(pose, view->ahead, from.ahead);
            target->view = &from;
        }
        if (target->marker != NULL) {
            target->marker->stand = stand;
        }
        prv_draw_stand(target, stand);
        target->view = view;
    }
}

void dtr_scene_mark(const dtr_scene_t       *scene,
                    const dtr_scene_view_t  *view,
                    dtr_graphics_t          *gfx,
                    const dtr_scene_marks_t *marks)
{
    prv_marker_t marker = {0};
    prv_target_t target;

    if (marks->shown == 0 || !prv_target_start(&target, view, gfx)) {
        return;
    }
    marker.marks = marks;
    marker.scene = scene;
    for (int32_t idx = 0; idx < 16; ++idx) {
        // One that no flag has: each that is taken is passed once at most
        for (int32_t at = 0; at < 16; ++at) {
            marker.clear += (marks->inks[at] == marker.clear) ? 1 : 0;
        }
    }
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        target.pal[idx] =
            (uint16_t)((idx == marker.clear) ? PRV_CLEAR : (uint32_t)gfx->draw_pal[idx]);
    }
    target.marker = &marker;
    prv_draw_stands(&target, scene);
    DTR_FREE(marker.pixels);
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        const dtr_scene_stand_t *stand = &scene->stands[idx];
        float                    eye[3];

        if (scene->parts[stand->part].hidden) {
            continue;
        }
        marker.stand = stand;
        dtr_scene_pose_from(&stand->pose, view->eye, eye);
        for (int32_t at = 0; at < stand->face_count; ++at) {
            const dtr_scene_face_t *face = &stand->faces[at];

            if (face->both || prv_front(face, eye) > 0.0f) {
                const uint32_t flags = prv_mark_flags(&marker, face);

                if (flags != 0) {
                    prv_mark_edge(&target, face, flags);
                }
            }
        }
    }
}

void dtr_scene_draw(const dtr_scene_t *scene, const dtr_scene_view_t *view, dtr_graphics_t *gfx)
{
    prv_target_t target;

    if (!prv_target_start(&target, view, gfx)) {
        return;
    }
    prv_draw_stands(&target, scene);
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        const dtr_scene_object_t *obj = &scene->objects[idx];

        if (obj->tile > 0 && !(scene->cuts && obj->pos[1] >= (float)scene->cut)) {
            dtr_scene_spr_t spr = {0};

            spr.sprite = obj->tile - 1;
            spr.wid    = obj->wid;
            spr.hgt    = obj->hgt;
            memcpy(spr.pos, obj->pos, sizeof(spr.pos));
            memcpy(spr.lit, obj->lit, sizeof(spr.lit));
            prv_draw_sprite(&target, &spr);
        }
    }
}

// ------------------------------------------------------------------
// Between the screen and the scene
// ------------------------------------------------------------------

bool dtr_scene_project(const dtr_scene_view_t *view, const float pos[3], float out[3])
{
    const float  scale = view->zoom * view->tall;
    prv_corner_t corner;

    prv_see(view, pos, &corner);
    if (!(corner.z >= DTR_SCENE_NEAR)) {
        return false;
    }
    out[2] = scale / corner.z;
    out[0] = view->mid[0] + (corner.x * out[2]);
    out[1] = view->mid[1] - (corner.y * out[2]);
    return true;
}

void dtr_scene_way(const dtr_scene_view_t *view, int32_t x, int32_t y, float way[3])
{
    const float scale = view->zoom * view->tall;
    const float aside = ((float)x + 0.5f - view->mid[0]) / scale;
    const float above = (view->mid[1] - (float)y - 0.5f) / scale;

    for (int32_t axis = 0; axis < 3; ++axis) {
        way[axis] = view->ahead[axis] + (view->right[axis] * aside) + (view->up[axis] * above);
    }
}

bool dtr_scene_pick(const dtr_scene_t      *scene,
                    const dtr_scene_view_t *view,
                    const dtr_graphics_t   *gfx,
                    int32_t                 x,
                    int32_t                 y,
                    dtr_scene_hit_t        *hit)
{
    dtr_scene_through_t through = {0};
    float               way[3];

    if (x < 0 || y < 0 || x >= view->width || y >= view->height) {
        return false;
    }
    through.gfx = gfx;
    dtr_scene_way(view, x, y, way);
    return dtr_scene_ray(scene, view->eye, way, DTR_SCENE_NEAR, 1e6f, &through, hit);
}

// ------------------------------------------------------------------
// Lines
// ------------------------------------------------------------------

/** A line is in front of what is nearer than it by no more than this part of the distance */
#define PRV_LINE_NEARER 1.01f

/** Keep what of a line has a value from 0 on, which changes evenly along it. false if none has */
static bool prv_line_keep(float first, float last, float *from, float *end)
{
    const float step = last - first;

    if (first < 0.0f && last < 0.0f) {
        return false;
    }
    if (first < 0.0f) {
        *from = fmaxf(*from, -first / step);
    } else if (last < 0.0f) {
        *end = fminf(*end, -first / step);
    }
    return *from < *end;
}

void dtr_scene_line(const dtr_scene_view_t *view,
                    dtr_graphics_t         *gfx,
                    const float             from[3],
                    const float             end[3],
                    uint8_t                 col)
{
    prv_corner_t  one;
    prv_corner_t  two;
    float         ends[2][3]; /**< x and y on the screen, and 1 / distance */
    float         way[3];
    float         first = 0.0f;
    float         last  = 1.0f;
    int32_t       lead;     /**< The axis it is longer along on the screen */
    int32_t       reach[2]; /**< Its first and last pixel along that */
    const int32_t low[2]  = {(gfx->clip_x > 0) ? gfx->clip_x : 0,
                             (gfx->clip_y > 0) ? gfx->clip_y : 0};
    const int32_t high[2] = {
        (gfx->clip_x + gfx->clip_w < gfx->width) ? gfx->clip_x + gfx->clip_w : gfx->width,
        (gfx->clip_y + gfx->clip_h < gfx->height) ? gfx->clip_y + gfx->clip_h : gfx->height};

    if (view == NULL || view->width != gfx->width || view->height != gfx->height) {
        return;
    }
    prv_see(view, from, &one);
    prv_see(view, end, &two);
    if (!prv_line_keep(one.z - DTR_SCENE_NEAR, two.z - DTR_SCENE_NEAR, &first, &last)) {
        return;
    }
    for (int32_t idx = 0; idx < 2; ++idx) {
        const float at    = (idx == 0) ? first : last;
        const float near  = 1.0f / fmaxf(one.z + ((two.z - one.z) * at), DTR_SCENE_NEAR);
        const float scale = view->zoom * view->tall * near;

        ends[idx][0] = view->mid[0] + ((one.x + ((two.x - one.x) * at)) * scale);
        ends[idx][1] = view->mid[1] - ((one.y + ((two.y - one.y) * at)) * scale);
        ends[idx][2] = near;
    }
    // What is in the clip
    first = 0.0f;
    last  = 1.0f;
    for (int32_t axis = 0; axis < 2; ++axis) {
        const float from_low = (float)low[axis];
        const float to_high  = (float)high[axis];

        if (!prv_line_keep(ends[0][axis] - from_low, ends[1][axis] - from_low, &first, &last) ||
            !prv_line_keep(to_high - ends[0][axis], to_high - ends[1][axis], &first, &last)) {
            return;
        }
    }
    for (int32_t axis = 0; axis < 3; ++axis) {
        way[axis] = ends[1][axis] - ends[0][axis];
    }
    // One step to a pixel, along the way that is longer, at the middle of each pixel
    lead = (fabsf(way[0]) >= fabsf(way[1])) ? 0 : 1;
    if (fabsf(way[lead]) < 1e-6f) {
        way[lead] = 1e-6f;
    }
    reach[0] = (int32_t)floorf(ends[0][lead] + (way[lead] * first));
    reach[1] = (int32_t)floorf(ends[0][lead] + (way[lead] * last));
    for (int32_t step = (reach[0] < reach[1]) ? reach[0] : reach[1];
         step <= ((reach[0] < reach[1]) ? reach[1] : reach[0]);
         ++step) {
        const float   at    = (((float)step + 0.5f) - ends[0][lead]) / way[lead];
        const float   kept  = (at < first) ? first : ((at > last) ? last : at);
        const int32_t other = (int32_t)floorf(ends[0][1 - lead] + (way[1 - lead] * kept));
        const int32_t x     = (lead == 0) ? step : other;
        const int32_t y     = (lead == 0) ? other : step;
        const float   near  = (ends[0][2] + (way[2] * kept)) * PRV_LINE_NEARER;

        if (x >= low[0] && y >= low[1] && x < high[0] && y < high[1] &&
            near >= view->depth[((ptrdiff_t)y * view->width) + x]) {
            gfx->framebuffer[((ptrdiff_t)y * gfx->width) + x] = gfx->draw_pal[col];
        }
    }
}

// ------------------------------------------------------------------
// Shadows
// ------------------------------------------------------------------

/** A round shadow, and the pixels it can be on */
typedef struct prv_shadow {
    float   pos[3];
    float   reach;
    int32_t left;
    int32_t top;
    int32_t right; /**< Just past it */
    int32_t foot;
} prv_shadow_t;

/** Leave out the pixels that are not in front of the box the shadow is in */
static void
prv_shadow_bounds(const prv_target_t *target, const dtr_scene_view_t *view, prv_shadow_t *shade)
{
    float low[2]  = {1e9f, 1e9f};
    float high[2] = {-1e9f, -1e9f};

    shade->left  = target->left;
    shade->top   = target->top;
    shade->right = target->right;
    shade->foot  = target->foot;
    for (uint32_t idx = 0; idx < 8; ++idx) {
        const float pos[3] = {
            shade->pos[0] + (((idx & 1u) != 0u) ? shade->reach : -shade->reach),
            shade->pos[1] + (((idx & 2u) != 0u) ? shade->reach + 0.1f : -DTR_SCENE_SHADOW_FALL),
            shade->pos[2] + (((idx & 4u) != 0u) ? shade->reach : -shade->reach)};
        float out[3];

        // With a corner behind the camera it can be anywhere
        if (!dtr_scene_project(view, pos, out)) {
            return;
        }
        for (int32_t axis = 0; axis < 2; ++axis) {
            low[axis]  = fminf(low[axis], out[axis]);
            high[axis] = fmaxf(high[axis], out[axis]);
        }
    }
    shade->left  = prv_pixel(low[0], target->left, target->right);
    shade->top   = prv_pixel(low[1], target->top, target->foot);
    shade->right = prv_pixel(high[0], target->left, target->right);
    shade->foot  = prv_pixel(high[1], target->top, target->foot);
}

/** How dark the shadow is at a point, in sixteenths */
static inline uint32_t prv_shadow_at(const prv_shadow_t *shade, const float pos[3])
{
    const float x    = pos[0] - shade->pos[0];
    const float z    = pos[2] - shade->pos[2];
    const float drop = shade->pos[1] - pos[1];
    const float far  = sqrtf((x * x) + (z * z));
    float       dark;

    // What stands on a slope has ground above its foot, by no more than that is away
    if (!(far < shade->reach) || drop < -(far + 0.05f) || !(drop < DTR_SCENE_SHADOW_FALL)) {
        return 0;
    }
    dark = 1.0f - (fmaxf(drop, 0.0f) / DTR_SCENE_SHADOW_FALL);
    if (far > shade->reach * 0.7f) {
        dark *= (shade->reach - far) / (shade->reach * 0.3f);
    }
    return (uint32_t)(dark * 16.0f);
}

/** How 1 / distance changes to the next pixel, by the one before or after that is more alike */
static inline float prv_depth_step(const float *depth, int32_t at, int32_t count, ptrdiff_t next)
{
    const float before = (at > 0) ? depth[0] - depth[-next] : INFINITY;
    const float after  = (at + 1 < count) ? depth[next] - depth[0] : INFINITY;
    const float step   = (fabsf(before) < fabsf(after)) ? before : after;

    return isfinite(step) ? step : 0.0f;
}

/**
 * Whether what is drawn at a pixel is ground, and no wall: it is level, or a slope. On a flat face
 * 1 / distance goes in a straight line over the screen, and that line says how the face is turned.
 */
static bool prv_is_ground(const prv_target_t *target, int32_t col, int32_t row, const float dir[2])
{
    const dtr_scene_view_t *view  = target->view;
    const float            *depth = view->depth + ((ptrdiff_t)row * view->width) + col;
    const float             x     = prv_depth_step(depth, col, view->width, 1) * target->scale;
    const float y    = -prv_depth_step(depth, row, view->height, view->width) * target->scale;
    const float z    = depth[0] - (x * dir[0]) - (y * dir[1]);
    const float rise = (y * view->up[1]) + (z * view->ahead[1]);

    return rise * rise > 0.25f * ((x * x) + (y * y) + (z * z));
}

void dtr_scene_shadow(const dtr_scene_view_t *view,
                      dtr_graphics_t         *gfx,
                      const float             pos[3],
                      float                   reach)
{
    prv_target_t   target;
    prv_shadow_t   shade;
    const uint8_t *dark;

    if (!(reach > 0.0f) || !prv_target_start(&target, view, gfx)) {
        return;
    }
    memcpy(shade.pos, pos, sizeof(shade.pos));
    shade.reach = reach;
    prv_shadow_bounds(&target, view, &shade);
    dark = dtr_gfx_dark_colors(gfx);
    for (int32_t row = shade.top; row < shade.foot; ++row) {
        const ptrdiff_t begin = (ptrdiff_t)row * gfx->width;
        const float     above = (target.mid_y - (float)row - 0.5f) / target.scale;

        for (int32_t col = shade.left; col < shade.right; ++col) {
            const float near   = view->depth[begin + col];
            const float dir[2] = {((float)col + 0.5f - target.mid_x) / target.scale, above};
            float       place[3];

            if (near <= 0.0f) {
                continue;
            }
            for (int32_t axis = 0; axis < 3; ++axis) {
                const float way =
                    view->ahead[axis] + (view->right[axis] * dir[0]) + (view->up[axis] * dir[1]);

                place[axis] = view->eye[axis] + (way / near);
            }
            if (prv_shadow_at(&shade, place) > dtr_light_order(true, col, row) &&
                prv_is_ground(&target, col, row, dir)) {
                gfx->framebuffer[begin + col] = dark[gfx->framebuffer[begin + col]];
            }
        }
    }
}
