/**
 * \file            tween.c
 * \brief           Tween engine — easing functions and managed value tweens
 */

#include "tween.h"

#include <math.h>
#include <string.h>

int32_t dtr_tween_running(const dtr_tween_t *twn)
{
    int32_t running = 0;

    for (int32_t idx = 0; idx < twn->count; ++idx) {
        // A finished tween keeps its slot until it is needed: it runs no more
        if (twn->pool[idx].active && twn->pool[idx].done_stamp == 0) {
            ++running;
        }
    }
    return running;
}

// ---- Easing functions --------------------------------------------------

double dtr_ease_apply(dtr_ease_t ease, double time)
{
    double tmp;

    if (time <= 0.0) {
        return 0.0;
    }
    if (time >= 1.0) {
        return 1.0;
    }

    switch (ease) {
        case DTR_EASE_LINEAR:
            return time;

        case DTR_EASE_IN_QUAD:
            return time * time;

        case DTR_EASE_OUT_QUAD:
            return time * (2.0 - time);

        case DTR_EASE_IN_OUT_QUAD:
            if (time < 0.5) {
                return 2.0 * time * time;
            }
            return -1.0 + (4.0 - 2.0 * time) * time;

        case DTR_EASE_IN_CUBIC:
            return time * time * time;

        case DTR_EASE_OUT_CUBIC:
            tmp = time - 1.0;
            return tmp * tmp * tmp + 1.0;

        case DTR_EASE_IN_OUT_CUBIC:
            if (time < 0.5) {
                return 4.0 * time * time * time;
            }
            tmp = 2.0 * time - 2.0;
            return 0.5 * tmp * tmp * tmp + 1.0;

        case DTR_EASE_OUT_BACK:
            tmp = time - 1.0;
            return tmp * tmp * (2.70158 * tmp + 1.70158) + 1.0;

        case DTR_EASE_OUT_ELASTIC:
            return pow(2.0, -10.0 * time) * sin((time - 0.075) * (2.0 * 3.14159265358979) / 0.3) +
                   1.0;

        case DTR_EASE_OUT_BOUNCE:
            if (time < 1.0 / 2.75) {
                return 7.5625 * time * time;
            } else if (time < 2.0 / 2.75) {
                tmp = time - 1.5 / 2.75;
                return 7.5625 * tmp * tmp + 0.75;
            } else if (time < 2.5 / 2.75) {
                tmp = time - 2.25 / 2.75;
                return 7.5625 * tmp * tmp + 0.9375;
            }
            tmp = time - 2.625 / 2.75;
            return 7.5625 * tmp * tmp + 0.984375;

        default:
            return time;
    }
}

dtr_ease_t dtr_ease_from_name(const char *name)
{
    if (name == NULL) {
        return DTR_EASE_LINEAR;
    }
    if (strcmp(name, "linear") == 0) {
        return DTR_EASE_LINEAR;
    }
    if (strcmp(name, "easeIn") == 0) {
        return DTR_EASE_IN_QUAD;
    }
    if (strcmp(name, "easeOut") == 0) {
        return DTR_EASE_OUT_QUAD;
    }
    if (strcmp(name, "easeInOut") == 0) {
        return DTR_EASE_IN_OUT_QUAD;
    }
    if (strcmp(name, "easeInQuad") == 0) {
        return DTR_EASE_IN_QUAD;
    }
    if (strcmp(name, "easeOutQuad") == 0) {
        return DTR_EASE_OUT_QUAD;
    }
    if (strcmp(name, "easeInOutQuad") == 0) {
        return DTR_EASE_IN_OUT_QUAD;
    }
    if (strcmp(name, "easeInCubic") == 0) {
        return DTR_EASE_IN_CUBIC;
    }
    if (strcmp(name, "easeOutCubic") == 0) {
        return DTR_EASE_OUT_CUBIC;
    }
    if (strcmp(name, "easeInOutCubic") == 0) {
        return DTR_EASE_IN_OUT_CUBIC;
    }
    if (strcmp(name, "easeOutBack") == 0) {
        return DTR_EASE_OUT_BACK;
    }
    if (strcmp(name, "easeOutElastic") == 0) {
        return DTR_EASE_OUT_ELASTIC;
    }
    if (strcmp(name, "easeOutBounce") == 0) {
        return DTR_EASE_OUT_BOUNCE;
    }
    return DTR_EASE_LINEAR;
}

// A handle holds the slot index in its low byte
_Static_assert(CONSOLE_MAX_TWEENS <= 256, "tween handles keep the slot in 8 bits");
_Static_assert(CONSOLE_MAX_TWEEN_SEQS <= 256, "sequence handles keep the slot in 8 bits");

// Generations are kept to 22 bits so a handle (idx | gen << 8) stays a positive int32
#define PRV_GEN_MASK 0x3FFFFFu

// ---- Managed tween pool ------------------------------------------------

void dtr_tween_init(dtr_tween_t *twn)
{
    int32_t idx;

    for (idx = 0; idx < CONSOLE_MAX_TWEENS; ++idx) {
        twn->pool[idx].active     = false;
        twn->pool[idx].resolved   = false;
        twn->pool[idx].done_stamp = 0;
        twn->pool[idx].gen        = 0;
    }
    twn->count = 0;
    twn->stamp = 0;
    for (idx = 0; idx < CONSOLE_MAX_TWEEN_SEQS; ++idx) {
        twn->seqs[idx].active = false;
        twn->seqs[idx].gen    = 0;
    }
    twn->seq_count = 0;
    twn->warned    = false;
}

/** True when a still-running sequence or parallel group uses the tween slot. */
static bool prv_in_live_seq(const dtr_tween_t *twn, int32_t idx)
{
    for (int32_t si = 0; si < twn->seq_count; ++si) {
        bool live;

        if (!twn->seqs[si].active) {
            continue;
        }
        live = false;
        for (int32_t step = 0; step < twn->seqs[si].step_count; ++step) {
            const dtr_tween_entry_t *ent;

            ent = &twn->pool[twn->seqs[si].steps[step]];
            if (ent->active && ent->done_stamp == 0) {
                live = true;
            }
        }
        if (!live) {
            continue;
        }
        for (int32_t step = 0; step < twn->seqs[si].step_count; ++step) {
            if (twn->seqs[si].steps[step] == idx) {
                return true;
            }
        }
    }
    return false;
}

/** Pick the finished tween that finished longest ago, or -1 if none can be reused. */
static int32_t prv_reclaim_tween(dtr_tween_t *twn)
{
    int32_t best;

    best = -1;
    for (int32_t idx = 0; idx < CONSOLE_MAX_TWEENS; ++idx) {
        if (twn->pool[idx].active && twn->pool[idx].done_stamp != 0 &&
            (best < 0 || twn->pool[idx].done_stamp < twn->pool[best].done_stamp) &&
            !prv_in_live_seq(twn, idx)) {
            best = idx;
        }
    }
    if (best >= 0) {
        // A finished sequence that used the slot can no longer be read: retire it
        for (int32_t si = 0; si < twn->seq_count; ++si) {
            for (int32_t step = 0; step < twn->seqs[si].step_count; ++step) {
                if (twn->seqs[si].active && twn->seqs[si].steps[step] == best) {
                    twn->seqs[si].active = false;
                    break;
                }
            }
        }
        twn->pool[best].active = false;
    }
    return best;
}

int32_t dtr_tween_add(dtr_tween_t *twn,
                      double       from,
                      double       too,
                      double       duration,
                      dtr_ease_t   ease,
                      double       delay)
{
    int32_t idx;
    bool    retry;

    retry = false;
    for (;;) {
        for (idx = 0; idx < CONSOLE_MAX_TWEENS; ++idx) {
            if (!twn->pool[idx].active) {
                twn->pool[idx].from       = from;
                twn->pool[idx].too        = too;
                twn->pool[idx].duration   = (duration > 0.0) ? duration : 0.001;
                twn->pool[idx].elapsed    = 0.0;
                twn->pool[idx].delay      = delay;
                twn->pool[idx].ease       = ease;
                twn->pool[idx].active     = true;
                twn->pool[idx].resolved   = false;
                twn->pool[idx].done_stamp = 0;
                twn->pool[idx].gen        = (twn->pool[idx].gen + 1u) & PRV_GEN_MASK;

                if (idx >= twn->count) {
                    twn->count = idx + 1;
                }
                return idx;
            }
        }
        // Pool full: give up the slot that finished longest ago
        if (retry || prv_reclaim_tween(twn) < 0) {
            return -1;
        }
        retry = true;
    }
}

void dtr_tween_tick(dtr_tween_t *twn, double delta)
{
    int32_t idx;

    for (idx = 0; idx < twn->count; ++idx) {
        dtr_tween_entry_t *ent;

        ent = &twn->pool[idx];
        if (!ent->active) {
            continue;
        }

        // Handle delay
        if (ent->delay > 0.0) {
            ent->delay -= delta;
            if (ent->delay > 0.0) {
                continue;
            }
            // Carry over leftover time
            ent->elapsed = -ent->delay;
            ent->delay   = 0.0;
        } else {
            ent->elapsed += delta;
        }

        // Clamp to duration
        if (ent->elapsed > ent->duration) {
            ent->elapsed = ent->duration;
        }
        if (ent->elapsed >= ent->duration && ent->done_stamp == 0) {
            ent->done_stamp = ++twn->stamp;
        }
    }
}

double dtr_tween_val(dtr_tween_t *twn, int32_t idx)
{
    dtr_tween_entry_t *ent;
    double             time;

    if (idx < 0 || idx >= CONSOLE_MAX_TWEENS || !twn->pool[idx].active) {
        return 0.0;
    }
    ent = &twn->pool[idx];

    if (ent->delay > 0.0) {
        return ent->from;
    }
    time = ent->elapsed / ent->duration;
    return ent->from + (ent->too - ent->from) * dtr_ease_apply(ent->ease, time);
}

bool dtr_tween_done(dtr_tween_t *twn, int32_t idx)
{
    if (idx < 0 || idx >= CONSOLE_MAX_TWEENS || !twn->pool[idx].active) {
        return true;
    }
    return twn->pool[idx].elapsed >= twn->pool[idx].duration;
}

void dtr_tween_cancel(dtr_tween_t *twn, int32_t idx)
{
    if (idx >= 0 && idx < CONSOLE_MAX_TWEENS) {
        twn->pool[idx].active = false;
    }
}

void dtr_tween_cancel_all(dtr_tween_t *twn)
{
    int32_t idx;

    for (idx = 0; idx < twn->count; ++idx) {
        twn->pool[idx].active = false;
    }
    twn->count = 0;
    for (idx = 0; idx < twn->seq_count; ++idx) {
        twn->seqs[idx].active = false;
    }
    twn->seq_count = 0;
}

void dtr_tween_drop_since(dtr_tween_t *twn, const dtr_tween_t *before)
{
    for (int32_t idx = 0; idx < CONSOLE_MAX_TWEENS; ++idx) {
        if (twn->pool[idx].gen != before->pool[idx].gen) {
            // A tween that ran here then was cancelled, or given up, for the slot to go
            twn->pool[idx]        = before->pool[idx];
            twn->pool[idx].active = false;
        }
    }
    for (int32_t idx = 0; idx < CONSOLE_MAX_TWEEN_SEQS; ++idx) {
        if (twn->seqs[idx].gen != before->seqs[idx].gen) {
            twn->seqs[idx]        = before->seqs[idx];
            twn->seqs[idx].active = false;
        }
    }
    // The scan ranges cover what either held
    if (twn->count < before->count) {
        twn->count = before->count;
    }
    if (twn->seq_count < before->seq_count) {
        twn->seq_count = before->seq_count;
    }
}

// ---- Sequences & parallels ---------------------------------------------

static int32_t prv_seq_alloc(dtr_tween_t *twn)
{
    int32_t  idx;
    int32_t  best;
    uint64_t best_stamp;

    for (idx = 0; idx < CONSOLE_MAX_TWEEN_SEQS; ++idx) {
        if (!twn->seqs[idx].active) {
            if (idx >= twn->seq_count) {
                twn->seq_count = idx + 1;
            }
            twn->seqs[idx].gen = (twn->seqs[idx].gen + 1u) & PRV_GEN_MASK;
            return idx;
        }
    }

    // Full: reuse the finished sequence that finished longest ago
    best       = -1;
    best_stamp = 0;
    for (idx = 0; idx < CONSOLE_MAX_TWEEN_SEQS; ++idx) {
        uint64_t last;
        bool     all_done;

        last     = 0;
        all_done = true;
        for (int32_t step = 0; step < twn->seqs[idx].step_count; ++step) {
            const dtr_tween_entry_t *ent;

            ent = &twn->pool[twn->seqs[idx].steps[step]];
            if (ent->active && ent->done_stamp == 0) {
                all_done = false;
            } else if (ent->done_stamp > last) {
                last = ent->done_stamp;
            }
        }
        if (all_done && (best < 0 || last < best_stamp)) {
            best       = idx;
            best_stamp = last;
        }
    }
    if (best >= 0) {
        twn->seqs[best].active = false;
        twn->seqs[best].gen    = (twn->seqs[best].gen + 1u) & PRV_GEN_MASK;
    }
    return best;
}

int32_t dtr_tween_seq_add(dtr_tween_t      *twn,
                          const double     *from,
                          const double     *too,
                          const double     *dur,
                          const dtr_ease_t *ease,
                          int32_t           count)
{
    int32_t si;
    int32_t step;
    double  cumulative_delay;

    if (count <= 0 || count > CONSOLE_MAX_SEQ_STEPS) {
        return -1;
    }

    si = prv_seq_alloc(twn);
    if (si < 0) {
        return -1;
    }

    cumulative_delay = 0.0;
    for (step = 0; step < count; ++step) {
        int32_t ti;

        ti = dtr_tween_add(twn, from[step], too[step], dur[step], ease[step], cumulative_delay);
        if (ti < 0) {
            // Roll back already-added tweens
            for (int32_t r = 0; r < step; ++r) {
                dtr_tween_cancel(twn, twn->seqs[si].steps[r]);
            }
            return -1;
        }
        twn->seqs[si].steps[step] = ti;
        cumulative_delay += dur[step];
    }
    twn->seqs[si].step_count = count;
    twn->seqs[si].active     = true;
    twn->seqs[si].parallel   = false;
    return si;
}

int32_t dtr_tween_par_add(dtr_tween_t      *twn,
                          const double     *from,
                          const double     *too,
                          const double     *dur,
                          const dtr_ease_t *ease,
                          int32_t           count)
{
    int32_t si;
    int32_t step;

    if (count <= 0 || count > CONSOLE_MAX_SEQ_STEPS) {
        return -1;
    }

    si = prv_seq_alloc(twn);
    if (si < 0) {
        return -1;
    }

    for (step = 0; step < count; ++step) {
        int32_t ti;

        ti = dtr_tween_add(twn, from[step], too[step], dur[step], ease[step], 0.0);
        if (ti < 0) {
            for (int32_t r = 0; r < step; ++r) {
                dtr_tween_cancel(twn, twn->seqs[si].steps[r]);
            }
            return -1;
        }
        twn->seqs[si].steps[step] = ti;
    }
    twn->seqs[si].step_count = count;
    twn->seqs[si].active     = true;
    twn->seqs[si].parallel   = true;
    return si;
}

double dtr_tween_seq_val(dtr_tween_t *twn, int32_t seq_idx)
{
    int32_t step;

    if (seq_idx < 0 || seq_idx >= CONSOLE_MAX_TWEEN_SEQS || !twn->seqs[seq_idx].active) {
        return 0.0;
    }
    if (twn->seqs[seq_idx].step_count <= 0 ||
        twn->seqs[seq_idx].step_count > CONSOLE_MAX_SEQ_STEPS) {
        return 0.0;
    }

    // Return value of the first non-done step, or last step if all done
    for (step = 0; step < twn->seqs[seq_idx].step_count; ++step) {
        int32_t ti;

        ti = twn->seqs[seq_idx].steps[step];
        if (!dtr_tween_done(twn, ti)) {
            return dtr_tween_val(twn, ti);
        }
    }
    step = twn->seqs[seq_idx].step_count - 1;
    return dtr_tween_val(twn, twn->seqs[seq_idx].steps[step]);
}

int32_t dtr_tween_seq_vals(dtr_tween_t *twn, int32_t seq_idx, double *vals)
{
    if (seq_idx < 0 || seq_idx >= CONSOLE_MAX_TWEEN_SEQS || !twn->seqs[seq_idx].active) {
        return 0;
    }
    for (int32_t step = 0; step < twn->seqs[seq_idx].step_count; ++step) {
        vals[step] = dtr_tween_val(twn, twn->seqs[seq_idx].steps[step]);
    }
    return twn->seqs[seq_idx].step_count;
}

bool dtr_tween_seq_done(dtr_tween_t *twn, int32_t seq_idx)
{
    int32_t step;

    if (seq_idx < 0 || seq_idx >= CONSOLE_MAX_TWEEN_SEQS || !twn->seqs[seq_idx].active) {
        return true;
    }

    for (step = 0; step < twn->seqs[seq_idx].step_count; ++step) {
        if (!dtr_tween_done(twn, twn->seqs[seq_idx].steps[step])) {
            return false;
        }
    }
    return true;
}

bool dtr_tween_seqs_full(const dtr_tween_t *twn)
{
    for (int32_t idx = 0; idx < CONSOLE_MAX_TWEEN_SEQS; ++idx) {
        if (!twn->seqs[idx].active) {
            return false;
        }
    }
    return true;
}

void dtr_tween_seq_cancel(dtr_tween_t *twn, int32_t seq_idx)
{
    int32_t step;

    if (seq_idx < 0 || seq_idx >= CONSOLE_MAX_TWEEN_SEQS || !twn->seqs[seq_idx].active) {
        return;
    }

    for (step = 0; step < twn->seqs[seq_idx].step_count; ++step) {
        dtr_tween_cancel(twn, twn->seqs[seq_idx].steps[step]);
    }
    twn->seqs[seq_idx].active = false;
}

// ---- Handles -------------------------------------------------------------

int32_t dtr_tween_handle(const dtr_tween_t *twn, int32_t idx)
{
    if (idx < 0 || idx >= CONSOLE_MAX_TWEENS) {
        return -1;
    }
    return (int32_t)((twn->pool[idx].gen << 8) | (uint32_t)idx);
}

int32_t dtr_tween_resolve(const dtr_tween_t *twn, int32_t handle)
{
    int32_t idx;

    if (handle < 0) {
        return -1;
    }
    idx = handle & 0xFF;
    if (idx >= CONSOLE_MAX_TWEENS || twn->pool[idx].gen != ((uint32_t)handle >> 8)) {
        return -1;
    }
    return idx;
}

int32_t dtr_tween_seq_handle(const dtr_tween_t *twn, int32_t seq_idx)
{
    if (seq_idx < 0 || seq_idx >= CONSOLE_MAX_TWEEN_SEQS) {
        return -1;
    }
    return -(int32_t)((twn->seqs[seq_idx].gen << 8) | (uint32_t)seq_idx) - 1;
}

int32_t dtr_tween_seq_resolve(const dtr_tween_t *twn, int32_t handle)
{
    uint32_t val;
    int32_t  idx;

    if (handle >= 0) {
        return -1;
    }
    val = (uint32_t)(-(handle + 1));
    idx = (int32_t)(val & 0xFFu);
    if (idx >= CONSOLE_MAX_TWEEN_SEQS || twn->seqs[idx].gen != (val >> 8)) {
        return -1;
    }
    return idx;
}
