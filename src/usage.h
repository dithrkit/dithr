/**
 * \file            usage.h
 * \brief           How much of each of the engine's limits a game uses while it runs
 *
 * Each count has what is used now and the most since the game started. A
 * refusal (a tween not started, a particle not made, a value not saved, draw
 * commands dropped) counts what was asked for, so `most` goes past the limit.
 * sys.usage gives the counts by the names sys.limit uses, and dev.gameUsage
 * gives them to the editor's LIMITS page. SDL-free.
 */

#ifndef DTR_USAGE_H
#define DTR_USAGE_H

#include "console_defs.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** \brief What a count is of */
typedef enum dtr_usage_key {
    DTR_USAGE_DRAW_CMDS,  /**< Commands in the last draw list, dropped ones too */
    DTR_USAGE_TWEENS,     /**< Tweens running */
    DTR_USAGE_PARTICLES,  /**< Particles alive */
    DTR_USAGE_SAVE_KEYS,  /**< Names cart.save keeps */
    DTR_USAGE_SAVE_VALUE, /**< Bytes of the longest value cart.save keeps */
    DTR_USAGE_HEAP,       /**< MiB of memory the game's code holds, when it is measured */
    DTR_USAGE_KEY_COUNT,
} dtr_usage_key_t;

/** \brief One count: now, and the most since the game started */
typedef struct dtr_usage_count {
    double now;
    double most;
} dtr_usage_count_t;

/** \brief Every count of a game */
typedef struct dtr_usage {
    dtr_usage_count_t counts[DTR_USAGE_KEY_COUNT];
} dtr_usage_t;

/** \brief Nothing used: a game that starts */
void dtr_usage_reset(dtr_usage_t *usage);

/** \brief Start the most again from now: new code is measured anew */
void dtr_usage_restart(dtr_usage_t *usage);

/** \brief What is used now; the most follows it up */
void dtr_usage_set(dtr_usage_t *usage, dtr_usage_key_t key, double now);

/** \brief What was asked for and refused: the most follows it up, now stays */
void dtr_usage_asked(dtr_usage_t *usage, dtr_usage_key_t key, double asked);

/** \brief The key of a name sys.limit uses ("max_tweens"), or -1 */
int32_t dtr_usage_find(const char *name);

/** \brief The name of a key, as sys.limit has it */
const char *dtr_usage_name(dtr_usage_key_t key);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_USAGE_H
