/**
 * \file            scene_light.c
 * \brief           3D scenes: the light on the faces, with the shadows of the cells
 *
 * Each cell of dtr_scene_t.solid has one more than the shape in it in its low byte, or 0. With
 * half-size cubes the low byte is 0 and the high one has a bit for each: 1 for +x, 2 for +z and
 * 4 for +y say which.
 */

#include "scene.h"

#include <SDL3/SDL.h>
#include <math.h>

/** How far from a face the line to a light starts, so that the face does not stop it */
#define PRV_LIFT 0.04f
/** How near to the edge of a face the outer points of light are, as a part of its size */
#define PRV_EDGE 0.03f

/** Something that gives light */
typedef struct prv_lamp {
    float pos[3];
    float light;
    float tint;
    float reach;
} prv_lamp_t;

/** All that shines on a scene */
typedef struct prv_lights {
    const dtr_scene_t *scene;
    float              sun[3]; /**< The way to the sun */
    prv_lamp_t         lamps[CONSOLE_MAX_SCENE_LIGHTS];
    int32_t            count;
} prv_lights_t;

/** Light so far: how much, and how much of each times its tint */
typedef struct prv_sum {
    float light;
    float tint;
} prv_sum_t;

/** How far a point in a cell, 0 to 1 each way, is above a slope or outside a diagonal wall */
static float prv_outside(uint32_t shape, const float pos[3])
{
    switch (shape) {
        case DTR_SHAPE_SLOPE_RIGHT:
            return pos[1] - pos[0];
        case DTR_SHAPE_SLOPE_LEFT:
            return pos[1] - 1.0f + pos[0];
        case DTR_SHAPE_SLOPE_FRONT:
            return pos[1] - pos[2];
        case DTR_SHAPE_SLOPE_BACK:
            return pos[1] - 1.0f + pos[2];
        case DTR_SHAPE_CUT_RIGHT_FRONT:
            return pos[0] + pos[2] - 1.0f;
        case DTR_SHAPE_CUT_LEFT_FRONT:
            return pos[2] - pos[0];
        case DTR_SHAPE_CUT_RIGHT_BACK:
            return pos[0] - pos[2];
        case DTR_SHAPE_CUT_LEFT_BACK:
            return 1.0f - pos[0] - pos[2];
        default:
            return -1.0f;
    }
}

/** Whether a line through a cell meets one of its half-size cubes */
static bool prv_meets_half(uint32_t bits, const float from[3], const float dest[3])
{
    float cuts[5] = {0.0f, 1.0f, 1.0f, 1.0f, 1.0f};

    // Where it goes through the middle of the cell, in order
    for (int32_t axis = 0; axis < 3; ++axis) {
        const float low  = from[axis] - 0.5f;
        const float high = dest[axis] - 0.5f;

        if ((low < 0.0f) != (high < 0.0f)) {
            float   cut = low / (low - high);
            int32_t pos = axis + 1;

            while (pos > 1 && cuts[pos - 1] > cut) {
                cuts[pos] = cuts[pos - 1];
                --pos;
            }
            cuts[pos] = cut;
        }
    }
    for (int32_t idx = 0; idx < 4; ++idx) {
        const float mid  = (cuts[idx] + cuts[idx + 1]) * 0.5f;
        uint32_t    half = 0;

        half |= (from[0] + ((dest[0] - from[0]) * mid) >= 0.5f) ? 1u : 0u;
        half |= (from[2] + ((dest[2] - from[2]) * mid) >= 0.5f) ? 2u : 0u;
        half |= (from[1] + ((dest[1] - from[1]) * mid) >= 0.5f) ? 4u : 0u;
        if ((bits & (1u << half)) != 0u) {
            return true;
        }
    }
    return false;
}

/** Whether what is in a cell stops a line that goes from one point of it to another */
static bool prv_stops(uint16_t cell, const float from[3], const float dest[3])
{
    const uint32_t low = cell & 0xffu;

    if (low == 1u) {
        return true;
    }
    if (low != 0u) {
        // The surface is flat, so the line goes through it if one of the ends is behind it
        return prv_outside(low - 1u, from) < 0.0f || prv_outside(low - 1u, dest) < 0.0f;
    }
    return prv_meets_half((uint32_t)cell >> 8, from, dest);
}

/** Whether a cell stops the way from \p pos along \p way, of 1 for the whole of it */
static bool prv_blocked(const dtr_scene_t *scene, const float pos[3], const float way[3])
{
    float   begin = 0.0f;
    float   end   = 1.0f;
    float   next[3];
    float   step[3];
    int32_t cell[3];
    int32_t turn[3];

    // The part of it that is in the grid
    for (int32_t axis = 0; axis < 3; ++axis) {
        const float size = (float)scene->size[axis];

        if (fabsf(way[axis]) < 1e-6f) {
            if (pos[axis] < 0.0f || pos[axis] >= size) {
                return false;
            }
            continue;
        }
        begin = fmaxf(begin, ((way[axis] > 0.0f ? 0.0f : size) - pos[axis]) / way[axis]);
        end   = fminf(end, ((way[axis] > 0.0f ? size : 0.0f) - pos[axis]) / way[axis]);
    }
    if (begin >= end) {
        return false;
    }
    for (int32_t axis = 0; axis < 3; ++axis) {
        const float at = pos[axis] + (way[axis] * begin);

        // Going in through a side, a rounded number can be on the wrong side of it
        cell[axis] = SDL_clamp((int32_t)floorf(at), 0, scene->size[axis] - 1);
        turn[axis] = (way[axis] > 0.0f) ? 1 : -1;
        if (fabsf(way[axis]) < 1e-6f) {
            next[axis] = 2.0f;
            step[axis] = 0.0f;
        } else {
            step[axis] = fabsf(1.0f / way[axis]);
            next[axis] = ((float)(cell[axis] + (way[axis] > 0.0f ? 1 : 0)) - pos[axis]) / way[axis];
        }
    }
    for (;;) {
        int32_t  axis = (next[0] < next[1]) ? 0 : 1;
        float    leave;
        uint16_t what;

        axis  = (next[2] < next[axis]) ? 2 : axis;
        leave = fminf(next[axis], end);
        what  = scene->solid[(((cell[1] * scene->size[2]) + cell[2]) * scene->size[0]) + cell[0]];
        if (what == 1u) {
            return true;
        }
        if (what != 0u) {
            float from[3];
            float dest[3];

            for (int32_t idx = 0; idx < 3; ++idx) {
                from[idx] = pos[idx] + (way[idx] * begin) - (float)cell[idx];
                dest[idx] = pos[idx] + (way[idx] * leave) - (float)cell[idx];
            }
            if (prv_stops(what, from, dest)) {
                return true;
            }
        }
        if (leave >= end) {
            return false;
        }
        begin = leave;
        next[axis] += step[axis];
        cell[axis] += turn[axis];
        if (cell[axis] < 0 || cell[axis] >= scene->size[axis]) {
            return false;
        }
    }
}

// ------------------------------------------------------------------
// The light at a point
// ------------------------------------------------------------------

/**
 * Add a light to what is at a point. \p way goes to the light, and \p len is its length. What is
 * thin is lit from both of its sides, and softly, as leaves are: with no normal, from all sides
 */
static void prv_shine(const dtr_scene_t *scene,
                      const float        pos[3],
                      const float       *normal,
                      bool               thin,
                      const float        way[3],
                      float              len,
                      float              light,
                      float              tint,
                      prv_sum_t         *sum)
{
    float from[3] = {pos[0], pos[1], pos[2]};
    float dot     = 1.0f;

    if (normal != NULL) {
        float lift = PRV_LIFT;

        dot = ((way[0] * normal[0]) + (way[1] * normal[1]) + (way[2] * normal[2])) / len;
        if (thin) {
            lift = (dot < 0.0f) ? -lift : lift;
            dot  = 0.5f + (fabsf(dot) * 0.5f);
        } else if (dot <= 0.0f) {
            return;
        }
        for (int32_t axis = 0; axis < 3; ++axis) {
            from[axis] += normal[axis] * lift;
        }
    }
    if (prv_blocked(scene, from, way)) {
        return;
    }
    sum->light += light * dot;
    sum->tint += light * dot * tint;
}

/** How much light of a lamp is left at a part of its reach */
static float prv_fade(const prv_lamp_t *lamp, float part)
{
    return lamp->light * (1.0f - part) / (1.0f + (3.5f * part));
}

/** The light at a point of a face, or with no normal on what faces all ways */
static void prv_light_point(const prv_lights_t *lights,
                            const float         pos[3],
                            const float        *normal,
                            bool                thin,
                            uint8_t             lit[2])
{
    const dtr_scene_sky_t *sky = &lights->scene->sky;
    prv_sum_t              sum;
    float                  way[3];

    // What faces up sees more of the sky
    sum.light = sky->light * (1.0f + (0.4f * ((normal == NULL) ? 0.5f : fmaxf(normal[1], 0.0f))));
    sum.tint  = sum.light * sky->tint;
    if (sky->sun > 0.0f) {
        // Far enough to be out of any scene
        for (int32_t axis = 0; axis < 3; ++axis) {
            way[axis] = lights->sun[axis] * 256.0f;
        }
        prv_shine(lights->scene, pos, normal, thin, way, 256.0f, sky->sun, sky->sun_tint, &sum);
    }
    for (int32_t idx = 0; idx < lights->count; ++idx) {
        const prv_lamp_t *lamp = &lights->lamps[idx];
        float             len;
        float             part;

        for (int32_t axis = 0; axis < 3; ++axis) {
            way[axis] = lamp->pos[axis] - pos[axis];
        }
        len  = sqrtf((way[0] * way[0]) + (way[1] * way[1]) + (way[2] * way[2]));
        part = len / lamp->reach;
        if (part >= 1.0f || len < 1e-4f) {
            continue;
        }
        prv_shine(
            lights->scene, pos, normal, thin, way, len, prv_fade(lamp, part), lamp->tint, &sum);
    }
    lit[0] = (uint8_t)fminf(sum.light + 0.5f, 255.0f);
    lit[1] = (sum.light > 0.0f) ? (uint8_t)fminf((sum.tint / sum.light) + 0.5f, 255.0f) : 0;
}

static void prv_find_lights(const dtr_scene_t *scene, prv_lights_t *lights)
{
    lights->scene  = scene;
    lights->count  = 0;
    lights->sun[0] = -sinf(scene->sky.yaw) * cosf(scene->sky.pitch);
    lights->sun[1] = sinf(scene->sky.pitch);
    lights->sun[2] = -cosf(scene->sky.yaw) * cosf(scene->sky.pitch);
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        const dtr_scene_object_t *obj  = &scene->objects[idx];
        prv_lamp_t               *lamp = &lights->lamps[lights->count];

        if (obj->light > 0.0f && obj->reach > 0.0f && lights->count < CONSOLE_MAX_SCENE_LIGHTS) {
            lamp->pos[0] = obj->pos[0];
            lamp->pos[1] = obj->pos[1] + obj->light_y;
            lamp->pos[2] = obj->pos[2];
            lamp->light  = obj->light;
            lamp->tint   = obj->tint;
            lamp->reach  = obj->reach;
            ++lights->count;
        }
    }
}

/** Keep the lamps that can reach what is within \p size of a point: the strongest there */
static void
prv_near_lights(const prv_lights_t *all, const float mid[3], float size, prv_lights_t *near)
{
    float most[DTR_SCENE_FACE_LAMPS];

    near->scene = all->scene;
    near->count = 0;
    SDL_memcpy(near->sun, all->sun, sizeof(near->sun));
    for (int32_t idx = 0; idx < all->count; ++idx) {
        const prv_lamp_t *lamp = &all->lamps[idx];
        const float       x    = lamp->pos[0] - mid[0];
        const float       y    = lamp->pos[1] - mid[1];
        const float       z    = lamp->pos[2] - mid[2];
        const float       len  = sqrtf((x * x) + (y * y) + (z * z)) - size;
        float             light;
        int32_t           pos;

        if (len >= lamp->reach) {
            continue;
        }
        light = prv_fade(lamp, fmaxf(len, 0.0f) / lamp->reach);
        if (near->count < DTR_SCENE_FACE_LAMPS) {
            ++near->count;
        } else if (light <= most[DTR_SCENE_FACE_LAMPS - 1]) {
            continue;
        }
        pos = near->count - 1;
        while (pos > 0 && most[pos - 1] < light) {
            most[pos]        = most[pos - 1];
            near->lamps[pos] = near->lamps[pos - 1];
            --pos;
        }
        most[pos]        = light;
        near->lamps[pos] = *lamp;
    }
}

void dtr_scene_light_at(const dtr_scene_t *scene, const float pos[3], uint8_t lit[2])
{
    prv_lights_t lights;

    lit[0] = 255;
    lit[1] = 0;
    if (scene->solid != NULL) {
        prv_find_lights(scene, &lights);
        prv_light_point(&lights, pos, NULL, false, lit);
    }
}

// ------------------------------------------------------------------
// The light on a face
// ------------------------------------------------------------------

/**
 * Where on a face the tile has a pixel, as parts of the ways from the first corner to the second
 * and to the last. Kept on the face. false if the tile has no surface there
 */
static bool prv_on_face(const dtr_scene_face_t *face, float tex_u, float tex_v, float part[2])
{
    const float *last  = face->tex[(face->count == 3) ? 2 : 3];
    const float  one_u = face->tex[1][0] - face->tex[0][0];
    const float  one_v = face->tex[1][1] - face->tex[0][1];
    const float  two_u = last[0] - face->tex[0][0];
    const float  two_v = last[1] - face->tex[0][1];
    const float  det   = (one_u * two_v) - (one_v * two_u);

    if (fabsf(det) < 1e-3f) {
        return false;
    }
    tex_u -= face->tex[0][0];
    tex_v -= face->tex[0][1];
    part[0] = SDL_clamp(((tex_u * two_v) - (tex_v * two_u)) / det, PRV_EDGE, 1.0f - PRV_EDGE);
    part[1] = SDL_clamp(((one_u * tex_v) - (one_v * tex_u)) / det, PRV_EDGE, 1.0f - PRV_EDGE);
    if (face->count == 3 && part[0] + part[1] > 1.0f - PRV_EDGE) {
        const float over = (1.0f - PRV_EDGE) / (part[0] + part[1]);

        part[0] *= over;
        part[1] *= over;
    }
    return true;
}

/** The middle of a face, and how far its corners are from that */
static float prv_face_mid(const dtr_scene_face_t *face, float mid[3])
{
    float most = 0.0f;

    for (int32_t axis = 0; axis < 3; ++axis) {
        mid[axis] = 0.0f;
        for (int32_t idx = 0; idx < face->count; ++idx) {
            mid[axis] += face->pos[idx][axis];
        }
        mid[axis] /= (float)face->count;
    }
    for (int32_t idx = 0; idx < face->count; ++idx) {
        const float x = face->pos[idx][0] - mid[0];
        const float y = face->pos[idx][1] - mid[1];
        const float z = face->pos[idx][2] - mid[2];

        most = fmaxf(most, (x * x) + (y * y) + (z * z));
    }
    return sqrtf(most);
}

static void prv_light_face(const prv_lights_t *all, dtr_scene_face_t *face)
{
    prv_lights_t near;
    const float *last   = face->pos[(face->count == 3) ? 2 : 3];
    float        low[2] = {face->tex[0][0], face->tex[0][1]};
    float        top[2] = {face->tex[0][0], face->tex[0][1]};
    float        mid[3];
    float        size;

    for (int32_t idx = 1; idx < face->count; ++idx) {
        for (int32_t axis = 0; axis < 2; ++axis) {
            low[axis] = fminf(low[axis], face->tex[idx][axis]);
            top[axis] = fmaxf(top[axis], face->tex[idx][axis]);
        }
    }
    size = prv_face_mid(face, mid);
    prv_near_lights(all, mid, size, &near);
    for (int32_t idx = 0; idx < DTR_SCENE_POINTS * DTR_SCENE_POINTS; ++idx) {
        const int32_t row    = idx / DTR_SCENE_POINTS;
        const float   across = (float)(idx % DTR_SCENE_POINTS) / (float)(DTR_SCENE_POINTS - 1);
        const float   down   = (float)row / (float)(DTR_SCENE_POINTS - 1);
        float         part[2];
        float         pos[3] = {mid[0], mid[1], mid[2]};

        if (prv_on_face(face,
                        low[0] + ((top[0] - low[0]) * across),
                        low[1] + ((top[1] - low[1]) * down),
                        part)) {
            for (int32_t axis = 0; axis < 3; ++axis) {
                pos[axis] = face->pos[0][axis] +
                            ((face->pos[1][axis] - face->pos[0][axis]) * part[0]) +
                            ((last[axis] - face->pos[0][axis]) * part[1]);
            }
        }
        prv_light_point(&near, pos, face->normal, face->both, face->lit[idx]);
        face->even = (idx == 0) || (face->even && face->lit[idx][0] == face->lit[0][0] &&
                                    face->lit[idx][1] == face->lit[0][1]);
    }
}

// ------------------------------------------------------------------
// What a change in the grid can have changed the light of
// ------------------------------------------------------------------

/** Cells that changed, as a ball round them, and the lamps that shine on that */
typedef struct prv_change {
    float   mid[3];
    float   size;
    int32_t lamps[CONSOLE_MAX_SCENE_LIGHTS];
    int32_t count;
} prv_change_t;

/** Light that came or went: what is this near to a point can have changed */
typedef struct prv_ball {
    float mid[3];
    float reach;
} prv_ball_t;

/** All that has changed since the light was worked out */
typedef struct prv_work {
    prv_change_t changes[DTR_SCENE_MAX_CHANGES];
    int32_t      count;
    prv_ball_t   balls[CONSOLE_MAX_SCENE_LIGHTS * 2]; /**< Of each lamp, before and now */
    int32_t      ball_count;
} prv_work_t;

static void prv_add_ball(prv_work_t *work, const float mid[3], float reach)
{
    if (reach > 0.0f && work->ball_count < (int32_t)SDL_arraysize(work->balls)) {
        prv_ball_t *ball = &work->balls[work->ball_count];

        SDL_memcpy(ball->mid, mid, sizeof(ball->mid));
        ball->reach = reach;
        ++work->ball_count;
    }
}

/** Where an object shines from, and how far. 0: it does not */
static float prv_shines(const dtr_scene_object_t *obj, float pos[3])
{
    pos[0] = obj->pos[0];
    pos[1] = obj->pos[1] + obj->light_y;
    pos[2] = obj->pos[2];
    return (obj->light > 0.0f) ? obj->reach : 0.0f;
}

static void
prv_change_start(const prv_lights_t *all, const dtr_scene_box_t *box, prv_change_t *change)
{
    float sum = 0.0f;

    for (int32_t axis = 0; axis < 3; ++axis) {
        const float half = (float)(box->high[axis] - box->low[axis]) * 0.5f;

        change->mid[axis] = (float)box->low[axis] + half;
        sum += half * half;
    }
    // Lines to a light start a little in front of a face
    change->size  = sqrtf(sum) + (PRV_LIFT * 2.0f);
    change->count = 0;
    for (int32_t idx = 0; idx < all->count; ++idx) {
        const prv_lamp_t *lamp = &all->lamps[idx];
        const float       x    = lamp->pos[0] - change->mid[0];
        const float       y    = lamp->pos[1] - change->mid[1];
        const float       z    = lamp->pos[2] - change->mid[2];
        const float       far  = lamp->reach + change->size;

        if ((x * x) + (y * y) + (z * z) < far * far) {
            change->lamps[change->count] = idx;
            ++change->count;
        }
    }
}

/** Whether the change is on a line from what is round \p mid along \p way, of 1 for all of it */
static bool prv_on_way(const prv_change_t *change, const float mid[3], float size, const float *way)
{
    const float far     = change->size + size;
    const float from[3] = {
        change->mid[0] - mid[0], change->mid[1] - mid[1], change->mid[2] - mid[2]};
    const float along = (from[0] * way[0]) + (from[1] * way[1]) + (from[2] * way[2]);
    const float len   = (way[0] * way[0]) + (way[1] * way[1]) + (way[2] * way[2]);
    const float part  = SDL_clamp(along / fmaxf(len, 1e-6f), 0.0f, 1.0f);
    const float x     = from[0] - (way[0] * part);
    const float y     = from[1] - (way[1] * part);
    const float z     = from[2] - (way[2] * part);

    return (x * x) + (y * y) + (z * z) < far * far;
}

/** Whether a change can have put what is round a point in the shadow, or in the light */
static bool
prv_touched(const prv_lights_t *all, const prv_work_t *work, const float mid[3], float size)
{
    const float sun[3] = {all->sun[0] * 256.0f, all->sun[1] * 256.0f, all->sun[2] * 256.0f};

    for (int32_t idx = 0; idx < work->ball_count; ++idx) {
        const prv_ball_t *ball = &work->balls[idx];
        const float       x    = ball->mid[0] - mid[0];
        const float       y    = ball->mid[1] - mid[1];
        const float       z    = ball->mid[2] - mid[2];
        const float       far  = ball->reach + size;

        if ((x * x) + (y * y) + (z * z) < far * far) {
            return true;
        }
    }
    for (int32_t idx = 0; idx < work->count; ++idx) {
        const prv_change_t *change = &work->changes[idx];

        if (all->scene->sky.sun > 0.0f && prv_on_way(change, mid, size, sun)) {
            return true;
        }
        for (int32_t at = 0; at < change->count; ++at) {
            const prv_lamp_t *lamp   = &all->lamps[change->lamps[at]];
            const float       way[3] = {
                lamp->pos[0] - mid[0], lamp->pos[1] - mid[1], lamp->pos[2] - mid[2]};
            const float far = lamp->reach + size;

            if ((way[0] * way[0]) + (way[1] * way[1]) + (way[2] * way[2]) < far * far &&
                prv_on_way(change, mid, size, way)) {
                return true;
            }
        }
    }
    return false;
}

/** The faces of a part that stands somewhere. Where it is moved to, they are on whole cells */
static void
prv_light_stand(const prv_lights_t *all, const prv_work_t *work, dtr_scene_stand_t *stand)
{
    for (int32_t idx = 0; idx < stand->face_count; ++idx) {
        dtr_scene_face_t *face  = &stand->faces[idx];
        bool              stale = face->stale || stand->stale;
        dtr_scene_face_t  moved;

        if (stand->snap.still) {
            if (!stale) {
                float       mid[3];
                const float size = prv_face_mid(face, mid);

                stale = prv_touched(all, work, mid, size);
            }
            if (stale) {
                prv_light_face(all, face);
            }
        } else {
            float mid[3];
            float size;

            moved = *face;
            for (int32_t at = 0; at < face->count; ++at) {
                dtr_scene_pose_to(&stand->snap, face->pos[at], moved.pos[at]);
            }
            size  = prv_face_mid(&moved, mid);
            stale = stale || prv_touched(all, work, mid, size);
            if (stale) {
                dtr_scene_pose_turn(&stand->snap, face->normal, moved.normal);
                prv_light_face(all, &moved);
                SDL_memcpy(face->lit, moved.lit, sizeof(face->lit));
                face->even = moved.even;
            }
        }
        face->stale = false;
    }
    stand->stale = false;
}

void dtr_scene_light(dtr_scene_t *scene, const dtr_scene_box_t *changes, int32_t count)
{
    prv_lights_t lights;
    prv_work_t   work;

    prv_find_lights(scene, &lights);
    work.count      = SDL_min(count, DTR_SCENE_MAX_CHANGES);
    work.ball_count = 0;
    for (int32_t idx = 0; idx < work.count; ++idx) {
        prv_change_start(&lights, &changes[idx], &work.changes[idx]);
    }
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        const dtr_scene_object_t *obj = &scene->objects[idx];

        if (obj->stale) {
            float       pos[3];
            const float reach = prv_shines(obj, pos);

            prv_add_ball(&work, obj->shone, obj->shone_reach);
            prv_add_ball(&work, pos, reach);
        }
    }
    for (int32_t idx = 0; idx < scene->stand_count; ++idx) {
        dtr_scene_stand_t *stand = &scene->stands[idx];

        if (!scene->parts[stand->part].hidden) {
            prv_light_stand(&lights, &work, stand);
        }
    }
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        dtr_scene_object_t *obj = &scene->objects[idx];

        if (obj->tile > 0) {
            const float pos[3] = {obj->pos[0], obj->pos[1] + ((float)obj->hgt * 0.5f), obj->pos[2]};

            if (!scene->built || obj->stale || prv_touched(&lights, &work, pos, 0.0f)) {
                prv_light_point(&lights, pos, NULL, false, obj->lit);
            }
        }
    }
    for (int32_t idx = 0; idx < scene->object_count; ++idx) {
        dtr_scene_object_t *obj = &scene->objects[idx];

        obj->shone_reach = prv_shines(obj, obj->shone);
        obj->stale       = false;
    }
}
