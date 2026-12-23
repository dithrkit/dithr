/**
 * \file            test_tween.c
 * \brief           Unit tests for tween engine — easing + managed pool
 */

#include "test_harness.h"
#include "tween.h"

#define EPS 0.001

// ------------------------------------------------------------------
// Easing: boundary values
// ------------------------------------------------------------------

static void test_ease_linear(void)
{
    DTR_ASSERT_NEAR(dtr_ease_apply(DTR_EASE_LINEAR, 0.0), 0.0, EPS);
    DTR_ASSERT_NEAR(dtr_ease_apply(DTR_EASE_LINEAR, 0.5), 0.5, EPS);
    DTR_ASSERT_NEAR(dtr_ease_apply(DTR_EASE_LINEAR, 1.0), 1.0, EPS);
    DTR_PASS();
}

static void test_ease_clamp(void)
{
    // Values outside 0..1 should clamp
    DTR_ASSERT_NEAR(dtr_ease_apply(DTR_EASE_IN_QUAD, -0.5), 0.0, EPS);
    DTR_ASSERT_NEAR(dtr_ease_apply(DTR_EASE_IN_QUAD, 1.5), 1.0, EPS);
    DTR_PASS();
}

static void test_ease_boundaries(void)
{
    int32_t idx;

    // Every easing should return 0 at t=0 and 1 at t=1
    for (idx = 0; idx < DTR_EASE_COUNT; ++idx) {
        DTR_ASSERT_NEAR(dtr_ease_apply((dtr_ease_t)idx, 0.0), 0.0, EPS);
        DTR_ASSERT_NEAR(dtr_ease_apply((dtr_ease_t)idx, 1.0), 1.0, EPS);
    }
    DTR_PASS();
}

static void test_ease_out_quad(void)
{
    double val;

    val = dtr_ease_apply(DTR_EASE_OUT_QUAD, 0.5);
    DTR_ASSERT(val > 0.5); // Out-ease should be ahead at midpoint
    DTR_PASS();
}

static void test_ease_in_quad(void)
{
    double val;

    val = dtr_ease_apply(DTR_EASE_IN_QUAD, 0.5);
    DTR_ASSERT(val < 0.5); // In-ease should be behind at midpoint
    DTR_PASS();
}

// ------------------------------------------------------------------
// Easing: name lookup
// ------------------------------------------------------------------

static void test_ease_from_name(void)
{
    DTR_ASSERT_EQ_INT(dtr_ease_from_name("linear"), DTR_EASE_LINEAR);
    DTR_ASSERT_EQ_INT(dtr_ease_from_name("easeInQuad"), DTR_EASE_IN_QUAD);
    DTR_ASSERT_EQ_INT(dtr_ease_from_name("easeOutBounce"), DTR_EASE_OUT_BOUNCE);
    DTR_ASSERT_EQ_INT(dtr_ease_from_name("easeIn"), DTR_EASE_IN_QUAD);
    DTR_ASSERT_EQ_INT(dtr_ease_from_name("easeOut"), DTR_EASE_OUT_QUAD);
    DTR_ASSERT_EQ_INT(dtr_ease_from_name("easeInOut"), DTR_EASE_IN_OUT_QUAD);
    DTR_ASSERT_EQ_INT(dtr_ease_from_name("unknown"), DTR_EASE_LINEAR);
    DTR_ASSERT_EQ_INT(dtr_ease_from_name(NULL), DTR_EASE_LINEAR);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Managed tweens: add + val + done
// ------------------------------------------------------------------

static void test_tween_add_val(void)
{
    dtr_tween_t twn;
    int32_t     idx;
    double      val;

    dtr_tween_init(&twn);
    idx = dtr_tween_add(&twn, 0.0, 100.0, 1.0, DTR_EASE_LINEAR, 0.0);
    DTR_ASSERT(idx >= 0);

    // At t=0 should be at start
    val = dtr_tween_val(&twn, idx);
    DTR_ASSERT_NEAR(val, 0.0, EPS);

    // Tick half-way
    dtr_tween_tick(&twn, 0.5);
    val = dtr_tween_val(&twn, idx);
    DTR_ASSERT_NEAR(val, 50.0, EPS);

    // Tick to completion
    dtr_tween_tick(&twn, 0.5);
    val = dtr_tween_val(&twn, idx);
    DTR_ASSERT_NEAR(val, 100.0, EPS);
    DTR_ASSERT(dtr_tween_done(&twn, idx));
    DTR_PASS();
}

static void test_tween_delay(void)
{
    dtr_tween_t twn;
    int32_t     idx;
    double      val;

    dtr_tween_init(&twn);
    idx = dtr_tween_add(&twn, 0.0, 100.0, 1.0, DTR_EASE_LINEAR, 0.5);

    // During delay, value should be at start
    dtr_tween_tick(&twn, 0.3);
    val = dtr_tween_val(&twn, idx);
    DTR_ASSERT_NEAR(val, 0.0, EPS);

    // Tick past delay — leftover carries over
    dtr_tween_tick(&twn, 0.4); // 0.2 into delay left, 0.2 into tween
    val = dtr_tween_val(&twn, idx);
    DTR_ASSERT(val > 0.0);
    DTR_ASSERT(!dtr_tween_done(&twn, idx));
    DTR_PASS();
}

static void test_tween_cancel(void)
{
    dtr_tween_t twn;
    int32_t     idx;

    dtr_tween_init(&twn);
    idx = dtr_tween_add(&twn, 0.0, 100.0, 1.0, DTR_EASE_LINEAR, 0.0);
    dtr_tween_tick(&twn, 0.5);
    dtr_tween_cancel(&twn, idx);

    // After cancel, done should return true (inactive)
    DTR_ASSERT(dtr_tween_done(&twn, idx));
    DTR_PASS();
}

static void test_tween_cancel_all(void)
{
    dtr_tween_t twn;
    int32_t     idx0;
    int32_t     idx1;

    dtr_tween_init(&twn);
    idx0 = dtr_tween_add(&twn, 0.0, 10.0, 1.0, DTR_EASE_LINEAR, 0.0);
    idx1 = dtr_tween_add(&twn, 0.0, 20.0, 2.0, DTR_EASE_LINEAR, 0.0);
    dtr_tween_cancel_all(&twn);

    DTR_ASSERT(dtr_tween_done(&twn, idx0));
    DTR_ASSERT(dtr_tween_done(&twn, idx1));
    DTR_PASS();
}

static void test_tween_pool_full(void)
{
    dtr_tween_t twn;
    int32_t     idx;
    int32_t     cnt;

    dtr_tween_init(&twn);
    for (cnt = 0; cnt < CONSOLE_MAX_TWEENS; ++cnt) {
        idx = dtr_tween_add(&twn, 0.0, 1.0, 1.0, DTR_EASE_LINEAR, 0.0);
        DTR_ASSERT(idx >= 0);
    }
    // Pool should be full
    idx = dtr_tween_add(&twn, 0.0, 1.0, 1.0, DTR_EASE_LINEAR, 0.0);
    DTR_ASSERT_EQ_INT(idx, -1);
    DTR_PASS();
}

static void test_tween_reuse_slot(void)
{
    dtr_tween_t twn;
    int32_t     idx0;
    int32_t     idx1;

    dtr_tween_init(&twn);
    idx0 = dtr_tween_add(&twn, 0.0, 1.0, 1.0, DTR_EASE_LINEAR, 0.0);
    dtr_tween_cancel(&twn, idx0);

    // Cancelled slot should be reusable
    idx1 = dtr_tween_add(&twn, 0.0, 1.0, 1.0, DTR_EASE_LINEAR, 0.0);
    DTR_ASSERT_EQ_INT(idx1, idx0);
    DTR_PASS();
}

static void test_tween_eased(void)
{
    dtr_tween_t twn;
    int32_t     idx;
    double      val;

    dtr_tween_init(&twn);
    idx = dtr_tween_add(&twn, 0.0, 100.0, 1.0, DTR_EASE_IN_QUAD, 0.0);
    dtr_tween_tick(&twn, 0.5);
    val = dtr_tween_val(&twn, idx);

    // easeInQuad at t=0.5 → 0.25, so val ≈ 25
    DTR_ASSERT_NEAR(val, 25.0, 1.0);
    DTR_PASS();
}

static void test_tween_val_invalid(void)
{
    dtr_tween_t twn;
    double      val;

    dtr_tween_init(&twn);
    val = dtr_tween_val(&twn, -1);
    DTR_ASSERT_NEAR(val, 0.0, EPS);
    val = dtr_tween_val(&twn, 999);
    DTR_ASSERT_NEAR(val, 0.0, EPS);
    DTR_PASS();
}

static void test_tween_done_invalid(void)
{
    dtr_tween_t twn;

    dtr_tween_init(&twn);
    DTR_ASSERT(dtr_tween_done(&twn, -1));
    DTR_ASSERT(dtr_tween_done(&twn, 999));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sequence / Parallel
// ------------------------------------------------------------------

static void test_seq_basic(void)
{
    dtr_tween_t twn;
    double      from[] = {0.0, 100.0};
    double      too[]  = {100.0, 200.0};
    double      dur[]  = {1.0, 1.0};
    dtr_ease_t  ease[] = {DTR_EASE_LINEAR, DTR_EASE_LINEAR};
    int32_t     si;
    double      val;

    dtr_tween_init(&twn);
    si = dtr_tween_seq_add(&twn, from, too, dur, ease, 2);
    DTR_ASSERT(si >= 0);

    // At t=0, first step is active, val=0
    val = dtr_tween_seq_val(&twn, si);
    DTR_ASSERT_NEAR(val, 0.0, EPS);
    DTR_ASSERT(!dtr_tween_seq_done(&twn, si));

    // At t=0.5, first step at 50% → val=50
    dtr_tween_tick(&twn, 0.5);
    val = dtr_tween_seq_val(&twn, si);
    DTR_ASSERT_NEAR(val, 50.0, 1.0);

    // At t=1.0, first step done, second starts at 100
    dtr_tween_tick(&twn, 0.5);
    DTR_ASSERT(!dtr_tween_seq_done(&twn, si));

    // At t=1.5, second step at 50% → val=150
    dtr_tween_tick(&twn, 0.5);
    val = dtr_tween_seq_val(&twn, si);
    DTR_ASSERT_NEAR(val, 150.0, 1.0);

    // At t=2.0, all done
    dtr_tween_tick(&twn, 0.5);
    DTR_ASSERT(dtr_tween_seq_done(&twn, si));
    val = dtr_tween_seq_val(&twn, si);
    DTR_ASSERT_NEAR(val, 200.0, EPS);

    DTR_PASS();
}

static void test_par_basic(void)
{
    dtr_tween_t twn;
    double      from[] = {0.0, 0.0};
    double      too[]  = {100.0, 50.0};
    double      dur[]  = {1.0, 0.5};
    dtr_ease_t  ease[] = {DTR_EASE_LINEAR, DTR_EASE_LINEAR};
    int32_t     si;

    dtr_tween_init(&twn);
    si = dtr_tween_par_add(&twn, from, too, dur, ease, 2);
    DTR_ASSERT(si >= 0);

    // Both start simultaneously
    DTR_ASSERT(!dtr_tween_seq_done(&twn, si));

    // At t=0.5, shorter is done but longer isn't
    dtr_tween_tick(&twn, 0.5);
    DTR_ASSERT(!dtr_tween_seq_done(&twn, si));

    // At t=1.0, both done
    dtr_tween_tick(&twn, 0.5);
    DTR_ASSERT(dtr_tween_seq_done(&twn, si));

    DTR_PASS();
}

static void test_seq_cancel(void)
{
    dtr_tween_t twn;
    double      from[] = {0.0, 10.0, 20.0};
    double      too[]  = {10.0, 20.0, 30.0};
    double      dur[]  = {1.0, 1.0, 1.0};
    dtr_ease_t  ease[] = {DTR_EASE_LINEAR, DTR_EASE_LINEAR, DTR_EASE_LINEAR};
    int32_t     si;

    dtr_tween_init(&twn);
    si = dtr_tween_seq_add(&twn, from, too, dur, ease, 3);
    DTR_ASSERT(si >= 0);

    dtr_tween_seq_cancel(&twn, si);
    DTR_ASSERT(dtr_tween_seq_done(&twn, si));

    DTR_PASS();
}

static void test_seq_invalid(void)
{
    dtr_tween_t twn;

    dtr_tween_init(&twn);

    // Invalid seq index returns safe defaults
    DTR_ASSERT(dtr_tween_seq_done(&twn, -1));
    DTR_ASSERT(dtr_tween_seq_done(&twn, 999));
    DTR_ASSERT_NEAR(dtr_tween_seq_val(&twn, -1), 0.0, EPS);

    // Malformed active sequences cannot index outside the step array.
    twn.seqs[0].active     = true;
    twn.seqs[0].step_count = CONSOLE_MAX_SEQ_STEPS + 1;
    DTR_ASSERT_NEAR(dtr_tween_seq_val(&twn, 0), 0.0, EPS);

    // Zero count fails
    DTR_ASSERT_EQ_INT(dtr_tween_seq_add(&twn, NULL, NULL, NULL, NULL, 0), -1);

    DTR_PASS();
}

static void test_seq_pool_limit(void)
{
    dtr_tween_t twn;
    double      from[] = {0.0};
    double      too[]  = {1.0};
    double      dur[]  = {1.0};
    dtr_ease_t  ease[] = {DTR_EASE_LINEAR};
    int32_t     si;
    int32_t     cnt;

    dtr_tween_init(&twn);
    for (cnt = 0; cnt < CONSOLE_MAX_TWEEN_SEQS; ++cnt) {
        si = dtr_tween_seq_add(&twn, from, too, dur, ease, 1);
        DTR_ASSERT(si >= 0);
    }
    // Pool should be full
    si = dtr_tween_seq_add(&twn, from, too, dur, ease, 1);
    DTR_ASSERT_EQ_INT(si, -1);

    DTR_PASS();
}

static void test_tween_finished_slot_reclaimed(void)
{
    dtr_tween_t twn;

    dtr_tween_init(&twn);
    // Slot 0 finishes first, slot 1 next, the rest are still running
    DTR_ASSERT_EQ_INT(dtr_tween_add(&twn, 0.0, 10.0, 1.0, DTR_EASE_LINEAR, 0.0), 0);
    DTR_ASSERT_EQ_INT(dtr_tween_add(&twn, 0.0, 20.0, 2.0, DTR_EASE_LINEAR, 0.0), 1);
    for (int32_t cnt = 2; cnt < CONSOLE_MAX_TWEENS; ++cnt) {
        DTR_ASSERT(dtr_tween_add(&twn, 0.0, 1.0, 100.0, DTR_EASE_LINEAR, 0.0) >= 0);
    }
    dtr_tween_tick(&twn, 1.0);
    dtr_tween_tick(&twn, 1.0);

    // A finished tween keeps its value while the pool has room
    DTR_ASSERT_NEAR(dtr_tween_val(&twn, 0), 10.0, 0.001);
    DTR_ASSERT_NEAR(dtr_tween_val(&twn, 1), 20.0, 0.001);

    // Pool full: the one that finished longest ago (slot 0) is given up first
    DTR_ASSERT_EQ_INT(dtr_tween_add(&twn, 0.0, 1.0, 1.0, DTR_EASE_LINEAR, 0.0), 0);
    DTR_ASSERT_NEAR(dtr_tween_val(&twn, 1), 20.0, 0.001);
    DTR_ASSERT_EQ_INT(dtr_tween_add(&twn, 0.0, 1.0, 1.0, DTR_EASE_LINEAR, 0.0), 1);

    // Everything left is running: nothing to reclaim
    DTR_ASSERT_EQ_INT(dtr_tween_add(&twn, 0.0, 1.0, 1.0, DTR_EASE_LINEAR, 0.0), -1);
    DTR_PASS();
}

static void test_tween_handles_go_stale(void)
{
    dtr_tween_t twn;
    int32_t     idx;
    int32_t     old_handle;
    int32_t     new_handle;
    double      from[] = {0.0};
    double      too[]  = {1.0};
    double      dur[]  = {0.1};
    dtr_ease_t  ease[] = {DTR_EASE_LINEAR};
    int32_t     si;
    int32_t     old_seq;

    dtr_tween_init(&twn);
    idx        = dtr_tween_add(&twn, 0.0, 1.0, 0.1, DTR_EASE_LINEAR, 0.0);
    old_handle = dtr_tween_handle(&twn, idx);
    DTR_ASSERT(old_handle >= 0);
    DTR_ASSERT_EQ_INT(dtr_tween_resolve(&twn, old_handle), idx);

    dtr_tween_cancel(&twn, idx);
    DTR_ASSERT_EQ_INT(dtr_tween_add(&twn, 0.0, 1.0, 5.0, DTR_EASE_LINEAR, 0.0), idx);
    new_handle = dtr_tween_handle(&twn, idx);
    DTR_ASSERT(new_handle != old_handle);
    DTR_ASSERT_EQ_INT(dtr_tween_resolve(&twn, old_handle), -1);
    DTR_ASSERT_EQ_INT(dtr_tween_resolve(&twn, new_handle), idx);
    DTR_ASSERT_EQ_INT(dtr_tween_resolve(&twn, -5), -1);
    // A slot no tween has had yet, with a generation it has never had
    DTR_ASSERT_EQ_INT(dtr_tween_resolve(&twn, (1 << 8) | (CONSOLE_MAX_TWEENS - 1)), -1);

    si      = dtr_tween_seq_add(&twn, from, too, dur, ease, 1);
    old_seq = dtr_tween_seq_handle(&twn, si);
    DTR_ASSERT(old_seq < 0);
    DTR_ASSERT_EQ_INT(dtr_tween_seq_resolve(&twn, old_seq), si);
    DTR_ASSERT_EQ_INT(dtr_tween_seq_resolve(&twn, 3), -1);
    dtr_tween_seq_cancel(&twn, si);
    DTR_ASSERT(dtr_tween_seq_add(&twn, from, too, dur, ease, 1) == si);
    DTR_ASSERT_EQ_INT(dtr_tween_seq_resolve(&twn, old_seq), -1);

    // Generations wrap but handles stay positive
    for (int32_t cnt = 0; cnt < 100000; ++cnt) {
        dtr_tween_cancel(&twn, idx);
        DTR_ASSERT_EQ_INT(dtr_tween_add(&twn, 0.0, 1.0, 5.0, DTR_EASE_LINEAR, 0.0), idx);
    }
    DTR_ASSERT(dtr_tween_handle(&twn, idx) >= 0);
    DTR_PASS();
}

static void test_tween_sequential_never_runs_out(void)
{
    dtr_tween_t twn;
    double      from[] = {0.0, 1.0};
    double      too[]  = {1.0, 2.0};
    double      dur[]  = {0.1, 0.1};
    dtr_ease_t  ease[] = {DTR_EASE_LINEAR, DTR_EASE_LINEAR};

    dtr_tween_init(&twn);
    for (int32_t cnt = 0; cnt < 200; ++cnt) {
        DTR_ASSERT(dtr_tween_add(&twn, 0.0, 1.0, 0.1, DTR_EASE_LINEAR, 0.0) >= 0);
        dtr_tween_tick(&twn, 0.2);
    }
    for (int32_t cnt = 0; cnt < 200; ++cnt) {
        int32_t si = dtr_tween_seq_add(&twn, from, too, dur, ease, 2);

        DTR_ASSERT(si >= 0);
        dtr_tween_tick(&twn, 0.5);
        DTR_ASSERT(dtr_tween_seq_done(&twn, si));
        si = dtr_tween_par_add(&twn, from, too, dur, ease, 2);
        DTR_ASSERT(si >= 0);
        dtr_tween_tick(&twn, 0.5);
    }
    DTR_PASS();
}

static void test_tween_live_sequence_keeps_its_slots(void)
{
    dtr_tween_t twn;
    double      from[] = {0.0, 1.0};
    double      too[]  = {1.0, 2.0};
    double      dur[]  = {1.0, 1.0};
    dtr_ease_t  ease[] = {DTR_EASE_LINEAR, DTR_EASE_LINEAR};
    int32_t     si;

    dtr_tween_init(&twn);
    si = dtr_tween_seq_add(&twn, from, too, dur, ease, 2);
    DTR_ASSERT(si >= 0);
    dtr_tween_tick(&twn, 1.0); // first step finished, second running
    for (int32_t cnt = 0; cnt < 300; ++cnt) {
        int32_t idx = dtr_tween_add(&twn, 0.0, 1.0, 0.0001, DTR_EASE_LINEAR, 0.0);

        DTR_ASSERT(idx >= 0);
        dtr_tween_tick(&twn, 0.0001);
    }
    DTR_ASSERT(!dtr_tween_seq_done(&twn, si));
    dtr_tween_tick(&twn, 1.0);
    DTR_ASSERT(dtr_tween_seq_done(&twn, si));
    DTR_PASS();
}

// ------------------------------------------------------------------
// Easing: the curves between their ends, and their names
// ------------------------------------------------------------------

static void test_ease_curves(void)
{
    static const struct {
        dtr_ease_t ease;
        double     quarter;
        double     three_quarters;
    } CURVES[] = {
        {DTR_EASE_LINEAR, 0.25, 0.75},
        {DTR_EASE_IN_QUAD, 0.0625, 0.5625},
        {DTR_EASE_OUT_QUAD, 0.4375, 0.9375},
        {DTR_EASE_IN_OUT_QUAD, 0.125, 0.875},
        {DTR_EASE_IN_CUBIC, 0.015625, 0.421875},
        {DTR_EASE_OUT_CUBIC, 0.578125, 0.984375},
        {DTR_EASE_IN_OUT_CUBIC, 0.0625, 0.9375},
        {DTR_EASE_OUT_BACK, 0.817410, 1.064137},
        {DTR_EASE_OUT_ELASTIC, 0.911612, 1.005524},
        {DTR_EASE_OUT_BOUNCE, 0.472656, 0.972656},
    };

    DTR_ASSERT_EQ_INT((int32_t)(sizeof(CURVES) / sizeof(CURVES[0])), DTR_EASE_COUNT);
    for (size_t idx = 0; idx < sizeof(CURVES) / sizeof(CURVES[0]); ++idx) {
        DTR_ASSERT_NEAR(dtr_ease_apply(CURVES[idx].ease, 0.25), CURVES[idx].quarter, 1e-5);
        DTR_ASSERT_NEAR(dtr_ease_apply(CURVES[idx].ease, 0.75), CURVES[idx].three_quarters, 1e-5);
    }

    // The second and the last bounce
    DTR_ASSERT_NEAR(dtr_ease_apply(DTR_EASE_OUT_BOUNCE, 0.5), 0.765625, 1e-5);
    DTR_ASSERT_NEAR(dtr_ease_apply(DTR_EASE_OUT_BOUNCE, 0.95), 0.984531, 1e-5);
    DTR_PASS();
}

static void test_ease_every_name(void)
{
    static const struct {
        const char *name;
        dtr_ease_t  ease;
    } NAMES[] = {
        {"linear", DTR_EASE_LINEAR},
        {"easeInQuad", DTR_EASE_IN_QUAD},
        {"easeOutQuad", DTR_EASE_OUT_QUAD},
        {"easeInOutQuad", DTR_EASE_IN_OUT_QUAD},
        {"easeInCubic", DTR_EASE_IN_CUBIC},
        {"easeOutCubic", DTR_EASE_OUT_CUBIC},
        {"easeInOutCubic", DTR_EASE_IN_OUT_CUBIC},
        {"easeOutBack", DTR_EASE_OUT_BACK},
        {"easeOutElastic", DTR_EASE_OUT_ELASTIC},
        {"easeOutBounce", DTR_EASE_OUT_BOUNCE},
    };

    for (size_t idx = 0; idx < sizeof(NAMES) / sizeof(NAMES[0]); ++idx) {
        DTR_ASSERT_EQ_INT(dtr_ease_from_name(NAMES[idx].name), NAMES[idx].ease);
    }
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("Tween Engine");

    DTR_RUN_TEST(test_ease_linear);
    DTR_RUN_TEST(test_ease_clamp);
    DTR_RUN_TEST(test_ease_boundaries);
    DTR_RUN_TEST(test_ease_out_quad);
    DTR_RUN_TEST(test_ease_in_quad);
    DTR_RUN_TEST(test_ease_from_name);
    DTR_RUN_TEST(test_tween_add_val);
    DTR_RUN_TEST(test_tween_delay);
    DTR_RUN_TEST(test_tween_cancel);
    DTR_RUN_TEST(test_tween_cancel_all);
    DTR_RUN_TEST(test_tween_pool_full);
    DTR_RUN_TEST(test_tween_reuse_slot);
    DTR_RUN_TEST(test_tween_eased);
    DTR_RUN_TEST(test_tween_val_invalid);
    DTR_RUN_TEST(test_tween_done_invalid);

    // Sequences / Parallels
    DTR_RUN_TEST(test_seq_basic);
    DTR_RUN_TEST(test_par_basic);
    DTR_RUN_TEST(test_seq_cancel);
    DTR_RUN_TEST(test_seq_invalid);
    DTR_RUN_TEST(test_seq_pool_limit);
    DTR_RUN_TEST(test_tween_finished_slot_reclaimed);
    DTR_RUN_TEST(test_tween_handles_go_stale);
    DTR_RUN_TEST(test_tween_sequential_never_runs_out);
    DTR_RUN_TEST(test_tween_live_sequence_keeps_its_slots);
    DTR_RUN_TEST(test_ease_curves);
    DTR_RUN_TEST(test_ease_every_name);

    DTR_TEST_END();
}
