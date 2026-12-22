/**
 * \file            test_usage.c
 * \brief           Unit tests for the counts sys.usage gives: now, and the most
 */

#include "test_harness.h"
#include "usage.h"

// ------------------------------------------------------------------
// The most follows now up, and stays when now goes down
// ------------------------------------------------------------------

static void test_set_keeps_the_most(void)
{
    dtr_usage_t usage;

    dtr_usage_reset(&usage);
    for (int32_t idx = 0; idx < DTR_USAGE_KEY_COUNT; ++idx) {
        DTR_ASSERT(usage.counts[idx].now == 0.0 && usage.counts[idx].most == 0.0);
    }
    dtr_usage_set(&usage, DTR_USAGE_TWEENS, 5.0);
    dtr_usage_set(&usage, DTR_USAGE_TWEENS, 3.0);
    DTR_ASSERT(usage.counts[DTR_USAGE_TWEENS].now == 3.0);
    DTR_ASSERT(usage.counts[DTR_USAGE_TWEENS].most == 5.0);
    // Other counts are their own
    DTR_ASSERT(usage.counts[DTR_USAGE_PARTICLES].most == 0.0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// What was asked for and refused raises the most, not now
// ------------------------------------------------------------------

static void test_asked_raises_only_the_most(void)
{
    dtr_usage_t usage;

    dtr_usage_reset(&usage);
    dtr_usage_set(&usage, DTR_USAGE_SAVE_KEYS, 64.0);
    dtr_usage_asked(&usage, DTR_USAGE_SAVE_KEYS, 65.0);
    DTR_ASSERT(usage.counts[DTR_USAGE_SAVE_KEYS].now == 64.0);
    DTR_ASSERT(usage.counts[DTR_USAGE_SAVE_KEYS].most == 65.0);
    // Asking for less than the most changes nothing
    dtr_usage_asked(&usage, DTR_USAGE_SAVE_KEYS, 10.0);
    DTR_ASSERT(usage.counts[DTR_USAGE_SAVE_KEYS].most == 65.0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Restarting brings the most down to now
// ------------------------------------------------------------------

static void test_restart_starts_from_now(void)
{
    dtr_usage_t usage;

    dtr_usage_reset(&usage);
    dtr_usage_set(&usage, DTR_USAGE_HEAP, 9.5);
    dtr_usage_set(&usage, DTR_USAGE_HEAP, 2.25);
    dtr_usage_restart(&usage);
    DTR_ASSERT(usage.counts[DTR_USAGE_HEAP].now == 2.25);
    DTR_ASSERT(usage.counts[DTR_USAGE_HEAP].most == 2.25);
    dtr_usage_reset(&usage);
    DTR_ASSERT(usage.counts[DTR_USAGE_HEAP].now == 0.0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Names are the ones sys.limit takes, both ways
// ------------------------------------------------------------------

static void test_names_round_trip(void)
{
    DTR_ASSERT_EQ_INT(dtr_usage_find("max_draw_cmds"), DTR_USAGE_DRAW_CMDS);
    DTR_ASSERT_EQ_INT(dtr_usage_find("js_heap_mb"), DTR_USAGE_HEAP);
    for (int32_t idx = 0; idx < DTR_USAGE_KEY_COUNT; ++idx) {
        DTR_ASSERT_EQ_INT(dtr_usage_find(dtr_usage_name((dtr_usage_key_t)idx)), idx);
    }
    DTR_ASSERT_EQ_INT(dtr_usage_find("max_sprites"), -1);
    DTR_ASSERT_EQ_INT(dtr_usage_find(""), -1);
    DTR_ASSERT_EQ_INT(dtr_usage_find(NULL), -1);
    DTR_PASS();
}

int main(void)
{
    DTR_TEST_BEGIN("usage");

    DTR_RUN_TEST(test_set_keeps_the_most);
    DTR_RUN_TEST(test_asked_raises_only_the_most);
    DTR_RUN_TEST(test_restart_starts_from_now);
    DTR_RUN_TEST(test_names_round_trip);

    DTR_TEST_END();
}
