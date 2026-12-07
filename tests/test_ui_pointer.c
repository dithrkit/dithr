/**
 * \file            test_ui_pointer.c
 * \brief           Unit tests for pointer presses on UI rects
 */

#include "test_harness.h"
#include "ui_pointer.h"

#include <stdint.h>
#include <string.h>

static dtr_ui_pointer_t       state;
static dtr_ui_pointer_input_t input;

static const dtr_ui_rect_t RECT_A = {10, 10, 20, 20};
static const dtr_ui_rect_t RECT_B = {40, 10, 20, 20};

#define ID_A UINT64_C(11)
#define ID_B UINT64_C(22)

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

static void prv_reset(void)
{
    memset(&state, 0, sizeof(state));
    memset(&input, 0, sizeof(input));
}

// Start the next frame with the pointer at (x, y) and button 0 up or down
static void prv_frame(int32_t x, int32_t y, bool down)
{
    input.frame++;
    input.pos_x      = x;
    input.pos_y      = y;
    input.pressed[0] = down && !input.down[0];
    input.down[0]    = down;
}

static dtr_ui_press_t prv_ask(uint64_t ident, dtr_ui_rect_t rect)
{
    return dtr_ui_press(&state, &input, ident, rect, 0);
}

// ------------------------------------------------------------------
// Ids
// ------------------------------------------------------------------

static void test_id_hash(void)
{
    DTR_ASSERT(dtr_ui_pointer_id("save", 4) == dtr_ui_pointer_id("save", 4));
    DTR_ASSERT(dtr_ui_pointer_id("save", 4) != dtr_ui_pointer_id("load", 4));
    DTR_ASSERT(dtr_ui_pointer_id("row1", 4) != dtr_ui_pointer_id("row2", 4));
    // Only len bytes count
    DTR_ASSERT(dtr_ui_pointer_id("saveX", 4) == dtr_ui_pointer_id("save", 4));
    // Never 0, which means "no rect"
    DTR_ASSERT(dtr_ui_pointer_id("", 0) != 0);
    DTR_ASSERT(dtr_ui_pointer_id(NULL, 0) != 0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Hover
// ------------------------------------------------------------------

static void test_hover_edges(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(10, 10, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.hover);
    DTR_ASSERT(!res.held && !res.pressed && !res.released && !res.clicked);

    // The last pixel is inside, the one after it is not
    prv_frame(29, 29, false);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).hover);
    prv_frame(30, 29, false);
    DTR_ASSERT(!prv_ask(ID_A, RECT_A).hover);
    prv_frame(29, 30, false);
    DTR_ASSERT(!prv_ask(ID_A, RECT_A).hover);
    prv_frame(9, 10, false);
    DTR_ASSERT(!prv_ask(ID_A, RECT_A).hover);
    DTR_PASS();
}

static void test_empty_rect_is_never_hit(void)
{
    dtr_ui_rect_t  empty   = {10, 10, 0, 20};
    dtr_ui_rect_t  inverse = {10, 10, -5, -5};
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(10, 10, true);
    res = prv_ask(ID_A, empty);
    DTR_ASSERT(!res.hover && !res.pressed && !res.held);
    res = prv_ask(ID_B, inverse);
    DTR_ASSERT(!res.hover && !res.pressed && !res.held);
    DTR_PASS();
}

static void test_extreme_rects_do_not_overflow(void)
{
    dtr_ui_rect_t far_left  = {INT32_MIN, INT32_MIN, INT32_MAX, INT32_MAX};
    dtr_ui_rect_t far_right = {INT32_MAX - 4, INT32_MAX - 4, INT32_MAX, INT32_MAX};

    prv_reset();
    prv_frame(100, 100, false);
    // Covers INT32_MIN .. -2, so (100, 100) is outside
    DTR_ASSERT(!prv_ask(ID_A, far_left).hover);
    DTR_ASSERT(!prv_ask(ID_B, far_right).hover);
    prv_frame(-2, -2, false);
    DTR_ASSERT(prv_ask(ID_A, far_left).hover);
    prv_frame(INT32_MAX, INT32_MAX, false);
    DTR_ASSERT(prv_ask(ID_B, far_right).hover);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Press, hold, release
// ------------------------------------------------------------------

static void test_click(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.hover && res.pressed && res.held);
    DTR_ASSERT(!res.released && !res.clicked);

    prv_frame(16, 15, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.hover && res.held);
    DTR_ASSERT(!res.pressed && !res.released && !res.clicked);

    prv_frame(16, 15, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.hover && res.released && res.clicked);
    DTR_ASSERT(!res.held && !res.pressed);

    prv_frame(16, 15, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.hover);
    DTR_ASSERT(!res.held && !res.pressed && !res.released && !res.clicked);
    DTR_PASS();
}

static void test_press_outside_is_ignored(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(5, 5, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(!res.hover && !res.pressed && !res.held);

    // Dragging in with the button already down does not start a press
    prv_frame(15, 15, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.hover);
    DTR_ASSERT(!res.pressed && !res.held);

    prv_frame(15, 15, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(!res.released && !res.clicked);
    DTR_PASS();
}

static void test_drag_out_keeps_hold_and_cancels_click(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);

    prv_frame(100, 100, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.held);
    DTR_ASSERT(!res.hover);

    prv_frame(100, 100, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.released);
    DTR_ASSERT(!res.clicked && !res.held);
    DTR_PASS();
}

static void test_drag_out_and_back_clicks(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);
    prv_frame(100, 100, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).held);
    prv_frame(20, 20, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.released && res.clicked);
    DTR_PASS();
}

static void test_down_and_up_in_one_frame(void)
{
    dtr_ui_press_t res;

    prv_reset();
    input.frame++;
    input.pos_x      = 15;
    input.pos_y      = 15;
    input.pressed[0] = true;
    input.down[0]    = false;

    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.pressed && res.released && res.clicked);
    DTR_ASSERT(!res.held);
    DTR_ASSERT(state.owner[0] == 0);

    // A rect under the first one does not get the same click
    res = prv_ask(ID_B, RECT_A);
    DTR_ASSERT(!res.pressed && !res.clicked);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Capture between rects
// ------------------------------------------------------------------

static void test_held_rect_blocks_others(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);

    // Drag over the other rect: it sees nothing
    prv_frame(45, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).held);
    res = prv_ask(ID_B, RECT_B);
    DTR_ASSERT(!res.hover && !res.held && !res.pressed);

    // Release over the other rect: no click for either
    prv_frame(45, 15, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.released && !res.clicked);
    res = prv_ask(ID_B, RECT_B);
    DTR_ASSERT(res.hover);
    DTR_ASSERT(!res.released && !res.clicked);
    DTR_PASS();
}

static void test_first_asked_takes_overlapping_press(void)
{
    dtr_ui_press_t top;
    dtr_ui_press_t under;

    prv_reset();
    prv_frame(15, 15, true);
    top   = prv_ask(ID_B, RECT_A);
    under = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(top.pressed && top.held);
    DTR_ASSERT(!under.pressed && !under.held && !under.hover);

    prv_frame(15, 15, false);
    top   = prv_ask(ID_B, RECT_A);
    under = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(top.clicked);
    DTR_ASSERT(!under.clicked && !under.released);
    DTR_PASS();
}

static void test_release_seen_when_owner_is_asked_last(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);

    // Another rect is asked first on the release frame
    prv_frame(15, 15, false);
    res = prv_ask(ID_B, RECT_B);
    DTR_ASSERT(!res.hover && !res.released);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.released && res.clicked);
    DTR_PASS();
}

static void test_asking_twice_in_a_frame(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.held);
    DTR_ASSERT(!res.pressed);

    prv_frame(15, 15, false);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).clicked);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.hover);
    DTR_ASSERT(!res.released && !res.clicked);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Holds whose rect went away
// ------------------------------------------------------------------

static void test_hold_dropped_when_owner_stops_asking(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);

    // The button comes up, but only the other rect is asked from now on
    prv_frame(45, 15, false);
    res = prv_ask(ID_B, RECT_B);
    DTR_ASSERT(!res.hover);

    // A frame later the stale hold is gone
    prv_frame(45, 15, false);
    res = prv_ask(ID_B, RECT_B);
    DTR_ASSERT(res.hover);
    DTR_ASSERT(state.owner[0] == 0);

    prv_frame(45, 15, true);
    res = prv_ask(ID_B, RECT_B);
    DTR_ASSERT(res.pressed && res.held);
    DTR_PASS();
}

static void test_hold_dropped_by_a_new_press(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);

    // Nothing is asked while the button comes up (a frame passes unseen),
    // then it goes down again on the other rect
    input.frame += 2;
    input.pos_x      = 45;
    input.pos_y      = 15;
    input.pressed[0] = true;
    input.down[0]    = true;

    res = prv_ask(ID_B, RECT_B);
    DTR_ASSERT(res.pressed && res.held && res.hover);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(!res.held && !res.released);
    DTR_PASS();
}

static void test_hold_survives_frames_without_calls(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);

    // The button stays down through frames in which nothing is asked
    input.frame += 5;
    input.pressed[0] = false;
    res              = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.held);
    DTR_ASSERT(!res.pressed);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Buttons
// ------------------------------------------------------------------

static void test_buttons_are_tracked_separately(void)
{
    dtr_ui_press_t res;

    prv_reset();
    input.frame++;
    input.pos_x      = 15;
    input.pos_y      = 15;
    input.pressed[2] = true;
    input.down[2]    = true;

    res = dtr_ui_press(&state, &input, ID_A, RECT_A, 0);
    DTR_ASSERT(res.hover);
    DTR_ASSERT(!res.pressed && !res.held);
    res = dtr_ui_press(&state, &input, ID_A, RECT_A, 2);
    DTR_ASSERT(res.pressed && res.held);

    // The same rect can take the other button while it holds this one
    input.frame++;
    input.pressed[2] = false;
    input.pressed[0] = true;
    input.down[0]    = true;
    res              = dtr_ui_press(&state, &input, ID_A, RECT_A, 0);
    DTR_ASSERT(res.pressed && res.held);
    DTR_ASSERT(dtr_ui_press(&state, &input, ID_A, RECT_A, 2).held);
    DTR_PASS();
}

static void test_hold_on_one_button_blocks_other_rects(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);

    // Right button goes down over the other rect while the left is held
    input.frame++;
    input.pos_x      = 45;
    input.pressed[0] = false;
    input.pressed[2] = true;
    input.down[2]    = true;
    res              = dtr_ui_press(&state, &input, ID_B, RECT_B, 2);
    DTR_ASSERT(!res.pressed && !res.held && !res.hover);
    DTR_PASS();
}

static void test_bad_arguments(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    res = dtr_ui_press(&state, &input, ID_A, RECT_A, -1);
    DTR_ASSERT(!res.hover && !res.pressed);
    res = dtr_ui_press(&state, &input, ID_A, RECT_A, DTR_UI_POINTER_BUTTONS);
    DTR_ASSERT(!res.hover && !res.pressed);
    res = dtr_ui_press(&state, &input, 0, RECT_A, 0);
    DTR_ASSERT(!res.hover && !res.pressed);
    res = dtr_ui_press(NULL, &input, ID_A, RECT_A, 0);
    DTR_ASSERT(!res.hover && !res.pressed);
    res = dtr_ui_press(&state, NULL, ID_A, RECT_A, 0);
    DTR_ASSERT(!res.hover && !res.pressed);
    // None of them took the press
    DTR_ASSERT(prv_ask(ID_A, RECT_A).pressed);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("UI Pointer");

    DTR_RUN_TEST(test_id_hash);
    DTR_RUN_TEST(test_hover_edges);
    DTR_RUN_TEST(test_empty_rect_is_never_hit);
    DTR_RUN_TEST(test_extreme_rects_do_not_overflow);
    DTR_RUN_TEST(test_click);
    DTR_RUN_TEST(test_press_outside_is_ignored);
    DTR_RUN_TEST(test_drag_out_keeps_hold_and_cancels_click);
    DTR_RUN_TEST(test_drag_out_and_back_clicks);
    DTR_RUN_TEST(test_down_and_up_in_one_frame);
    DTR_RUN_TEST(test_held_rect_blocks_others);
    DTR_RUN_TEST(test_first_asked_takes_overlapping_press);
    DTR_RUN_TEST(test_release_seen_when_owner_is_asked_last);
    DTR_RUN_TEST(test_asking_twice_in_a_frame);
    DTR_RUN_TEST(test_hold_dropped_when_owner_stops_asking);
    DTR_RUN_TEST(test_hold_dropped_by_a_new_press);
    DTR_RUN_TEST(test_hold_survives_frames_without_calls);
    DTR_RUN_TEST(test_buttons_are_tracked_separately);
    DTR_RUN_TEST(test_hold_on_one_button_blocks_other_rects);
    DTR_RUN_TEST(test_bad_arguments);

    DTR_TEST_END();
}
