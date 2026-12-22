/**
 * \file            usage.c
 * \brief           How much of each of the engine's limits a game uses while it runs
 */

#include "usage.h"

#include <string.h>

/** The names, in the order of dtr_usage_key_t: those sys.limit gives the limits by */
static const char *const USAGE_NAMES[DTR_USAGE_KEY_COUNT] = {
    "max_draw_cmds",
    "max_tweens",
    "max_particles",
    "max_save_keys",
    "max_save_value",
    "js_heap_mb",
};

void dtr_usage_reset(dtr_usage_t *usage)
{
    memset(usage, 0, sizeof(*usage));
}

void dtr_usage_restart(dtr_usage_t *usage)
{
    for (int32_t idx = 0; idx < DTR_USAGE_KEY_COUNT; ++idx) {
        usage->counts[idx].most = usage->counts[idx].now;
    }
}

void dtr_usage_set(dtr_usage_t *usage, dtr_usage_key_t key, double now)
{
    dtr_usage_count_t *count;

    if ((int32_t)key < 0 || key >= DTR_USAGE_KEY_COUNT) {
        return;
    }
    count      = &usage->counts[key];
    count->now = now;
    if (now > count->most) {
        count->most = now;
    }
}

void dtr_usage_asked(dtr_usage_t *usage, dtr_usage_key_t key, double asked)
{
    if ((int32_t)key < 0 || key >= DTR_USAGE_KEY_COUNT) {
        return;
    }
    if (asked > usage->counts[key].most) {
        usage->counts[key].most = asked;
    }
}

int32_t dtr_usage_find(const char *name)
{
    if (name == NULL) {
        return -1;
    }
    for (int32_t idx = 0; idx < DTR_USAGE_KEY_COUNT; ++idx) {
        if (strcmp(name, USAGE_NAMES[idx]) == 0) {
            return idx;
        }
    }
    return -1;
}

const char *dtr_usage_name(dtr_usage_key_t key)
{
    if ((int32_t)key < 0 || key >= DTR_USAGE_KEY_COUNT) {
        return "";
    }
    return USAGE_NAMES[key];
}
