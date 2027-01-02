/**
 * \file            scene_walk.c
 * \brief           3D scenes: moving a box about without going into what is solid
 *
 * All of it is asked of dtr_scene_hits, so that where a walk ends is a place where the box fits.
 * A box moves in strides, one way after the other, and each is made smaller until it fits. On a
 * slope the box rests on its edge, and what is drawn has its middle on the slope: so the height
 * that a walk ends at is that of the slope under the middle, and the next walk lifts the box up
 * from there first.
 */

#include "scene.h"

#include <SDL3/SDL.h>
#include <math.h>

/** How far a box goes at once at most */
#define PRV_STRIDE 0.25f
/** How wide and high it is at least: with less it could be right between two cells */
#define PRV_LEAST 0.0625f
/** ...and how far in all */
#define PRV_FAR 64.0f
/** What is as near under a box as this holds it up */
#define PRV_NEAR 0.002f
/** A slope this far under a corner of a box is what holds it */
#define PRV_TOUCH 0.06f
/** Halvings to find where a box fits: of a stride, 1/16384 is left */
#define PRV_HALVINGS 12
/** Heights a step is looked for from */
#define PRV_TRIES 8
/** Heights are put on steps of 1 / this where the box fits there too: 1, and not 0.99994 */
#define PRV_ROUND 1024.0f

/** The box that moves, and what stops it */
typedef struct prv_walker {
    const dtr_scene_t *scene;
    const uint16_t    *flags;
    uint16_t           mask;
    float              size[3];
    float              limit;  /**< How high it can step */
    float              pos[3]; /**< The middle of its foot */
} prv_walker_t;

static bool prv_fits(const prv_walker_t *box, const float pos[3])
{
    const float mid[3] = {pos[0], pos[1] + (box->size[1] * 0.5f), pos[2]};

    return !dtr_scene_hits(box->scene, mid, box->size, box->flags, box->mask);
}

/** Whether it fits with one of the numbers of its place changed */
static bool prv_fits_at(const prv_walker_t *box, int32_t axis, float val)
{
    float pos[3] = {box->pos[0], box->pos[1], box->pos[2]};

    pos[axis] = val;
    return prv_fits(box, pos);
}

/** Between a number where it fits and one where it does not: the last where it does */
static float prv_last_fit(const prv_walker_t *box, int32_t axis, float good, float bad)
{
    float even;

    for (int32_t idx = 0; idx < PRV_HALVINGS; ++idx) {
        const float mid = (good + bad) * 0.5f;

        if (prv_fits_at(box, axis, mid)) {
            good = mid;
        } else {
            bad = mid;
        }
    }
    even = roundf(good * PRV_ROUND) / PRV_ROUND;
    return (fabsf(even - good) < 0.5f / PRV_ROUND && prv_fits_at(box, axis, even)) ? even : good;
}

/**
 * Go up or down until something is in the way. true if something is. Half its height at once, so
 * that a thin floor is not passed
 */
static bool prv_rise(prv_walker_t *box, float way)
{
    const float stride = fminf(box->size[1] * 0.5f, PRV_STRIDE);
    int32_t     count;

    way   = SDL_clamp(way, -PRV_FAR, PRV_FAR);
    count = (int32_t)ceilf(fabsf(way) / stride);
    for (; count > 0; --count) {
        const float next = box->pos[1] + (way / (float)count);

        if (!prv_fits_at(box, 1, next)) {
            box->pos[1] = prv_last_fit(box, 1, box->pos[1], next);
            return true;
        }
        way -= next - box->pos[1];
        box->pos[1] = next;
    }
    return false;
}

/**
 * Lift it onto what is at its feet, by up to \p most. false, with nothing changed, if it does not
 * fit there. A plate as wide as the box comes down to find the ground, and then the box is put on
 * that: between a slope and a ceiling there may be just one height where it fits
 */
static bool prv_lift(prv_walker_t *box, float most)
{
    const float  low   = box->pos[1];
    float        found = INFINITY;
    prv_walker_t plate = *box;

    plate.size[1] = PRV_LEAST;
    for (int32_t idx = PRV_TRIES; idx > 0; --idx) {
        const float from = low + (most * (float)idx / (float)PRV_TRIES);

        plate.pos[1] = from;
        // From above the ground that was found already it would come to the same
        if (from >= found || !prv_fits(&plate, plate.pos)) {
            continue;
        }
        (void)prv_rise(&plate, low - from);
        found = plate.pos[1];
        if (prv_fits_at(box, 1, plate.pos[1])) {
            box->pos[1] = plate.pos[1];
            return true;
        }
    }
    return false;
}

/** Whether it stands on something */
static bool prv_held(const prv_walker_t *box)
{
    return !prv_fits_at(box, 1, box->pos[1] - PRV_NEAR);
}

/** Go along x or z, and up a step if it stands. true if something is in the way */
static bool prv_aside(prv_walker_t *box, int32_t axis, float way, bool stands)
{
    const float was[3] = {box->pos[0], box->pos[1], box->pos[2]};

    if (way == 0.0f) {
        return false;
    }
    box->pos[axis] += way;
    if (prv_fits(box, box->pos)) {
        return false;
    }
    if (stands) {
        prv_walker_t up = *box;

        // No higher than there is room for where it comes from
        up.pos[axis] = was[axis];
        (void)prv_rise(&up, box->limit);
        if (up.pos[1] > was[1] && prv_lift(box, up.pos[1] - was[1])) {
            return false;
        }
    }
    box->pos[axis] = was[axis];
    box->pos[axis] = prv_last_fit(box, axis, was[axis], was[axis] + way);
    return true;
}

/** What is under a point, by up to \p far. false if nothing is */
static bool
prv_under(const prv_walker_t *box, float aside, float ahead, float far, dtr_scene_hit_t *hit)
{
    static const float        DOWN[3] = {0.0f, -1.0f, 0.0f};
    const dtr_scene_through_t through = {box->flags, box->mask, NULL};
    const float from[3] = {box->pos[0] + aside, box->pos[1] + PRV_NEAR, box->pos[2] + ahead};

    return dtr_scene_ray(box->scene, from, DOWN, 0.0f, far + PRV_NEAR, &through, hit);
}

static bool prv_is_slope(const dtr_scene_hit_t *hit)
{
    return fabsf(hit->normal[1]) < 0.999f;
}

/**
 * How high the ground is under the middle of a box that stands. One on a slope stands on its edge
 * or on a corner, over its middle. One that is half over a ledge has nothing under that either, and
 * stays as high as the ledge
 */
static float prv_foot(const prv_walker_t *box)
{
    const float     half = (box->size[0] * 0.5f) - (PRV_NEAR * 2.0f);
    dtr_scene_hit_t mid;
    dtr_scene_hit_t hit;
    bool            slope;

    // Right between two faces a line can miss both
    if (!prv_under(box, 0.0f, 0.0f, box->size[0], &mid) &&
        !prv_under(box, PRV_NEAR, PRV_NEAR, box->size[0], &mid)) {
        return box->pos[1];
    }
    if (mid.pos[1] > box->pos[1] - PRV_NEAR) {
        return box->pos[1];
    }
    slope = prv_is_slope(&mid);
    for (int32_t idx = 0; idx < 9 && !slope; ++idx) {
        const int32_t row   = idx / 3;
        const float   aside = half * (float)((idx % 3) - 1);
        const float   ahead = half * (float)(row - 1);

        slope = prv_under(box, aside, ahead, PRV_TOUCH, &hit) && prv_is_slope(&hit);
    }
    return slope ? mid.pos[1] : box->pos[1];
}

/**
 * Get a box out of the slope or the step it is in the edge of, as prv_foot leaves it. false, with
 * nothing changed, if it does not get out
 */
static bool prv_free(prv_walker_t *box)
{
    // prv_foot goes no lower than this
    return prv_fits(box, box->pos) ||
           prv_lift(box, fmaxf(box->limit, box->size[0] + (PRV_NEAR * 2.0f)));
}

void dtr_scene_walk(const dtr_scene_t *scene, const dtr_scene_step_t *step, dtr_scene_stop_t *stop)
{
    const float  wid     = fmaxf(step->wid, PRV_LEAST);
    const float  stride  = fminf(fminf(wid * 0.5f, PRV_STRIDE), fmaxf(step->climb, PRV_LEAST));
    const float  far     = fmaxf(fabsf(step->way[0]), fabsf(step->way[2]));
    const float  strides = SDL_clamp(ceilf(far / stride), 1.0f, PRV_FAR / stride);
    const float  part    = fminf(1.0f / strides, stride / fmaxf(far, stride));
    prv_walker_t box     = {scene, step->flags, step->mask, {0}, 0.0f, {0}};
    bool         stands;

    SDL_zerop(stop);
    box.size[0] = wid;
    box.size[1] = fmaxf(step->hgt, PRV_LEAST);
    box.size[2] = wid;
    box.limit   = fmaxf(step->climb, stride) + PRV_NEAR;
    SDL_memcpy(box.pos, step->pos, sizeof(box.pos));

    // Out of the slope or the step it was put down on
    if (!prv_free(&box)) {
        SDL_memcpy(stop->pos, step->pos, sizeof(stop->pos));
        stop->wall = true;
        return;
    }
    stands = prv_held(&box);
    for (int32_t idx = 0; idx < (int32_t)strides && far > 0.0f; ++idx) {
        const float was[3] = {box.pos[0], box.pos[1], box.pos[2]};
        const bool  wall_x = prv_aside(&box, 0, step->way[0] * part, stands);
        const bool  wall_z = prv_aside(&box, 2, step->way[2] * part, stands);

        stop->wall = stop->wall || wall_x || wall_z;
        if (stands && !prv_held(&box)) {
            // Down a slope or a step, but not over a ledge
            const float high = box.pos[1];

            stands = step->way[1] <= 0.0f && prv_rise(&box, -box.limit);
            if (!stands) {
                box.pos[1] = high;
            }
        }
        if (box.pos[0] == was[0] && box.pos[2] == was[2]) {
            break;
        }
    }
    if (step->way[1] > 0.0f) {
        stop->roof = prv_rise(&box, step->way[1]);
    } else {
        stop->ground = prv_held(&box) || prv_rise(&box, step->way[1]);
    }
    SDL_memcpy(stop->pos, box.pos, sizeof(stop->pos));
    if (stop->ground) {
        const float foot = prv_foot(&box);

        // Not where the next walk would not get on from, as with something close over its head
        box.pos[1]   = foot;
        stop->pos[1] = prv_free(&box) ? foot : stop->pos[1];
    }
}
