/**
 * \file            test_ui_pointer.c
 * \brief           Unit tests for pointer presses and scroll areas on UI rects
 */

#include "test_harness.h"
#include "ui_pointer.h"

#include <math.h>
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
    input.wheel_x    = 0.0f;
    input.wheel_y    = 0.0f;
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

// ------------------------------------------------------------------
// Position and drag distance
// ------------------------------------------------------------------

static void test_position_is_counted_from_the_rect(void)
{
    dtr_ui_press_t res;
    dtr_ui_rect_t  far_rect;

    prv_reset();
    prv_frame(15, 17, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT_EQ_INT(res.pos_x, 5);
    DTR_ASSERT_EQ_INT(res.pos_y, 7);
    DTR_ASSERT_EQ_INT(res.drag_x, 0);
    DTR_ASSERT_EQ_INT(res.drag_y, 0);

    // Reported outside the rect too
    prv_frame(3, 40, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(!res.hover);
    DTR_ASSERT_EQ_INT(res.pos_x, -7);
    DTR_ASSERT_EQ_INT(res.pos_y, 30);

    // Distances that do not fit stop at the ends of the int32 range
    far_rect.pos_x  = INT32_MIN;
    far_rect.pos_y  = INT32_MAX;
    far_rect.width  = 4;
    far_rect.height = 4;
    prv_frame(INT32_MAX, INT32_MIN, false);
    res = prv_ask(ID_A, far_rect);
    DTR_ASSERT_EQ_INT(res.pos_x, INT32_MAX);
    DTR_ASSERT_EQ_INT(res.pos_y, INT32_MIN);
    DTR_PASS();
}

static void test_drag_distance(void)
{
    dtr_ui_press_t res;
    dtr_ui_rect_t  moved;

    prv_reset();
    prv_frame(15, 15, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.pressed);
    DTR_ASSERT_EQ_INT(res.drag_x, 0);
    DTR_ASSERT_EQ_INT(res.drag_y, 0);

    prv_frame(40, 5, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.held);
    DTR_ASSERT_EQ_INT(res.drag_x, 25);
    DTR_ASSERT_EQ_INT(res.drag_y, -10);
    DTR_ASSERT_EQ_INT(res.pos_x, 30);
    DTR_ASSERT_EQ_INT(res.pos_y, -5);
    // Only the rect that holds the button has a drag
    res = prv_ask(ID_B, RECT_B);
    DTR_ASSERT_EQ_INT(res.drag_x, 0);
    DTR_ASSERT_EQ_INT(res.drag_y, 0);

    // The distance is the pointer's, wherever the rect is now
    moved       = RECT_A;
    moved.pos_x = 100;
    prv_frame(41, 5, true);
    res = prv_ask(ID_A, moved);
    DTR_ASSERT_EQ_INT(res.drag_x, 26);
    DTR_ASSERT_EQ_INT(res.pos_x, -59);

    // Still there on the frame the button comes up, gone after it
    prv_frame(42, 6, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.released);
    DTR_ASSERT_EQ_INT(res.drag_x, 27);
    DTR_ASSERT_EQ_INT(res.drag_y, -9);
    prv_frame(50, 50, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT_EQ_INT(res.drag_x, 0);
    DTR_ASSERT_EQ_INT(res.drag_y, 0);

    // A new press starts from where it went down
    prv_frame(12, 12, true);
    (void)prv_ask(ID_A, RECT_A);
    prv_frame(13, 14, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT_EQ_INT(res.drag_x, 1);
    DTR_ASSERT_EQ_INT(res.drag_y, 2);
    DTR_PASS();
}

static void test_drag_distance_per_button(void)
{
    dtr_ui_press_t res;

    prv_reset();
    prv_frame(15, 15, true);
    (void)prv_ask(ID_A, RECT_A);

    // The right button goes down later, somewhere else on the same rect
    prv_frame(20, 18, true);
    input.pressed[2] = true;
    input.down[2]    = true;
    (void)prv_ask(ID_A, RECT_A);
    res = dtr_ui_press(&state, &input, ID_A, RECT_A, 2);
    DTR_ASSERT(res.pressed);
    DTR_ASSERT_EQ_INT(res.drag_x, 0);

    prv_frame(30, 25, true);
    input.pressed[2] = false;
    res              = prv_ask(ID_A, RECT_A);
    DTR_ASSERT_EQ_INT(res.drag_x, 15);
    DTR_ASSERT_EQ_INT(res.drag_y, 10);
    res = dtr_ui_press(&state, &input, ID_A, RECT_A, 2);
    DTR_ASSERT_EQ_INT(res.drag_x, 10);
    DTR_ASSERT_EQ_INT(res.drag_y, 7);
    DTR_PASS();
}

static void test_no_drag_without_a_hold(void)
{
    dtr_ui_press_t res;

    // Down and up within one frame
    prv_reset();
    input.frame++;
    input.pos_x      = 15;
    input.pos_y      = 15;
    input.pressed[0] = true;
    input.down[0]    = false;
    res              = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.pressed && res.clicked);
    DTR_ASSERT_EQ_INT(res.drag_x, 0);
    DTR_ASSERT_EQ_INT(res.drag_y, 0);

    // A press that began outside the rect
    prv_reset();
    prv_frame(0, 0, true);
    (void)prv_ask(ID_A, RECT_A);
    prv_frame(15, 15, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(!res.held);
    DTR_ASSERT_EQ_INT(res.drag_x, 0);
    DTR_ASSERT_EQ_INT(res.pos_x, 5);

    // Bad arguments report nothing at all
    res = dtr_ui_press(NULL, &input, ID_A, RECT_A, 0);
    DTR_ASSERT_EQ_INT(res.pos_x, 0);
    DTR_ASSERT_EQ_INT(res.pos_y, 0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Click count
// ------------------------------------------------------------------

/*
 * Press and release button 0 at (x, y), two frames. `count` is what the system
 * says about the press: 1 for a first press, 2 for a double click, and so on.
 * Returns what the rect reports on the press frame.
 */
static dtr_ui_press_t prv_press_release(uint64_t ident, dtr_ui_rect_t rect, int32_t count)
{
    dtr_ui_press_t res;

    input.clicks[0] = count;
    prv_frame(rect.pos_x + 1, rect.pos_y + 1, true);
    res = prv_ask(ident, rect);
    prv_frame(rect.pos_x + 1, rect.pos_y + 1, false);
    (void)prv_ask(ident, rect);
    return res;
}

static void test_click_count_follows_the_system(void)
{
    dtr_ui_press_t res;

    // Nothing pressed: no count
    prv_reset();
    prv_frame(15, 15, false);
    DTR_ASSERT_EQ_INT(prv_ask(ID_A, RECT_A).clicks, 0);

    // A first press is 1, on the press frame, while held and on the release frame
    input.clicks[0] = 1;
    prv_frame(15, 15, true);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.pressed);
    DTR_ASSERT_EQ_INT(res.clicks, 1);
    prv_frame(16, 15, true);
    DTR_ASSERT_EQ_INT(prv_ask(ID_A, RECT_A).clicks, 1);
    prv_frame(16, 15, false);
    res = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.released);
    DTR_ASSERT_EQ_INT(res.clicks, 1);
    // and gone once the button is up
    prv_frame(16, 15, false);
    DTR_ASSERT_EQ_INT(prv_ask(ID_A, RECT_A).clicks, 0);

    // The system counts the next presses as a double and a triple click
    prv_frame(15, 15, true);
    input.clicks[0] = 2;
    res             = prv_ask(ID_A, RECT_A);
    DTR_ASSERT_EQ_INT(res.clicks, 2);
    prv_frame(15, 15, true);
    DTR_ASSERT_EQ_INT(prv_ask(ID_A, RECT_A).clicks, 2);
    prv_frame(15, 15, false);
    DTR_ASSERT_EQ_INT(prv_ask(ID_A, RECT_A).clicks, 2);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 3).clicks, 3);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 4).clicks, 4);

    // Too slow or too far for the system: back to 1
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 1).clicks, 1);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 2).clicks, 2);
    DTR_PASS();
}

static void test_click_count_starts_again_on_another_rect(void)
{
    prv_reset();
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 1).clicks, 1);
    // A quick second press, but on the rect next door
    DTR_ASSERT_EQ_INT(prv_press_release(ID_B, RECT_B, 2).clicks, 1);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_B, RECT_B, 3).clicks, 2);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 4).clicks, 1);
    DTR_PASS();
}

static void test_click_count_starts_again_after_a_press_elsewhere(void)
{
    dtr_ui_scroll_spec_t spec;
    dtr_ui_press_t       res;

    // A quick press beside the rect, which nothing takes, ends the run
    prv_reset();
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 1).clicks, 1);
    input.clicks[0] = 2;
    prv_frame(33, 15, true);
    DTR_ASSERT(!prv_ask(ID_A, RECT_A).pressed);
    prv_frame(33, 15, false);
    (void)prv_ask(ID_A, RECT_A);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 3).clicks, 1);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 4).clicks, 2);

    // So does one that a scrollbar takes
    prv_reset();
    memset(&spec, 0, sizeof(spec));
    spec.view    = RECT_A;
    spec.bar     = RECT_B;
    spec.size    = 20;
    spec.content = 100;
    spec.step    = 1;
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 1).clicks, 1);
    input.clicks[0] = 2;
    prv_frame(45, 15, true);
    DTR_ASSERT(!prv_ask(ID_A, RECT_A).pressed);
    DTR_ASSERT(dtr_ui_scroll(&state, &input, ID_B, &spec).dragging);
    prv_frame(45, 15, false);
    (void)prv_ask(ID_A, RECT_A);
    (void)dtr_ui_scroll(&state, &input, ID_B, &spec);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 3).clicks, 1);

    // and one refused because another button is held on another rect
    prv_reset();
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 1).clicks, 1);
    input.frame++;
    input.pos_x      = 45;
    input.pos_y      = 15;
    input.pressed[2] = true;
    input.down[2]    = true;
    DTR_ASSERT(dtr_ui_press(&state, &input, ID_B, RECT_B, 2).pressed);
    input.frame++;
    input.pos_x      = 15;
    input.pressed[2] = false;
    input.pressed[0] = true;
    input.down[0]    = true;
    input.clicks[0]  = 2;
    DTR_ASSERT(dtr_ui_press(&state, &input, ID_B, RECT_B, 2).held);
    DTR_ASSERT(!prv_ask(ID_A, RECT_A).pressed);
    input.frame++;
    input.pressed[0] = false;
    input.down[0]    = false;
    input.down[2]    = false;
    DTR_ASSERT(dtr_ui_press(&state, &input, ID_B, RECT_B, 2).released);
    (void)prv_ask(ID_A, RECT_A);
    res = prv_press_release(ID_A, RECT_A, 3);
    DTR_ASSERT(res.pressed);
    DTR_ASSERT_EQ_INT(res.clicks, 1);
    DTR_PASS();
}

static void test_click_count_in_one_frame_and_unknown(void)
{
    dtr_ui_press_t res;

    // Down and up within one frame still reports its count
    prv_reset();
    (void)prv_press_release(ID_A, RECT_A, 1);
    input.frame++;
    input.pos_x      = 15;
    input.pos_y      = 15;
    input.pressed[0] = true;
    input.down[0]    = false;
    input.clicks[0]  = 2;
    res              = prv_ask(ID_A, RECT_A);
    DTR_ASSERT(res.pressed && res.released && res.clicked);
    DTR_ASSERT_EQ_INT(res.clicks, 2);

    // When the system gives no count, every press is a first press
    prv_reset();
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 0).clicks, 1);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 0).clicks, 1);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, -3).clicks, 1);
    DTR_PASS();
}

static void test_click_count_per_button(void)
{
    dtr_ui_press_t res;

    // A double click with the left button
    prv_reset();
    (void)prv_press_release(ID_A, RECT_A, 1);
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 2).clicks, 2);

    // The right button has its own count on the same rect
    input.frame++;
    input.pressed[2] = true;
    input.down[2]    = true;
    input.clicks[2]  = 2;
    res              = dtr_ui_press(&state, &input, ID_A, RECT_A, 2);
    DTR_ASSERT(res.pressed);
    DTR_ASSERT_EQ_INT(res.clicks, 1);
    DTR_ASSERT_EQ_INT(prv_ask(ID_A, RECT_A).clicks, 0);
    input.frame++;
    input.pressed[2] = false;
    input.down[2]    = false;
    res              = dtr_ui_press(&state, &input, ID_A, RECT_A, 2);
    DTR_ASSERT(res.released);
    DTR_ASSERT_EQ_INT(res.clicks, 1);

    // and the left button's run carries on
    DTR_ASSERT_EQ_INT(prv_press_release(ID_A, RECT_A, 3).clicks, 3);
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
// Scroll areas
// ------------------------------------------------------------------

#define ID_S UINT64_C(33)
#define ID_T UINT64_C(44)

// A 100 x 50 view at (0, 0) showing 50 of 200 units, 10 per notch, bar at its right
static dtr_ui_scroll_spec_t prv_spec(int32_t pos)
{
    dtr_ui_scroll_spec_t spec;

    memset(&spec, 0, sizeof(spec));
    spec.view.width  = 100;
    spec.view.height = 50;
    spec.bar.pos_x   = 100;
    spec.bar.pos_y   = 10;
    spec.bar.width   = 4;
    spec.bar.height  = 100;
    spec.pos         = pos;
    spec.size        = 50;
    spec.content     = 200;
    spec.step        = 10;
    spec.min_thumb   = 4;
    return spec;
}

static dtr_ui_scroll_t prv_scroll(uint64_t ident, dtr_ui_scroll_spec_t spec)
{
    return dtr_ui_scroll(&state, &input, ident, &spec);
}

static void test_scroll_clamps_position(void)
{
    dtr_ui_scroll_spec_t spec;
    dtr_ui_scroll_t      res;

    prv_reset();
    prv_frame(500, 500, false);
    res = prv_scroll(ID_S, prv_spec(40));
    DTR_ASSERT_EQ_INT(res.pos, 40);
    DTR_ASSERT_EQ_INT(res.max, 150);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(999)).pos, 150);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(-5)).pos, 0);

    // Everything fits: nothing to scroll and no thumb
    spec         = prv_spec(40);
    spec.content = 50;
    res          = prv_scroll(ID_S, spec);
    DTR_ASSERT_EQ_INT(res.pos, 0);
    DTR_ASSERT_EQ_INT(res.max, 0);
    DTR_ASSERT(!res.has_thumb);

    // Negative sizes count as 0
    spec         = prv_spec(40);
    spec.size    = -10;
    spec.content = -10;
    res          = prv_scroll(ID_S, spec);
    DTR_ASSERT_EQ_INT(res.pos, 0);
    DTR_ASSERT_EQ_INT(res.max, 0);
    spec.content = 30;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).max, 30);
    DTR_PASS();
}

static void test_scroll_wheel(void)
{
    prv_reset();

    // Wheel down moves on, wheel up moves back
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 50);
    prv_frame(5, 5, false);
    input.wheel_y = 2.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 20);

    // Stops at both ends
    prv_frame(5, 5, false);
    input.wheel_y = 1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(5)).pos, 0);
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(145)).pos, 150);

    // Only over the view or the bar
    prv_frame(5, 60, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 40);
    prv_frame(101, 60, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 50);

    // A step of 0 or less moves one unit
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    {
        dtr_ui_scroll_spec_t spec = prv_spec(40);

        spec.step = 0;
        DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).pos, 41);
    }
    DTR_PASS();
}

static void test_scroll_wheel_horizontal(void)
{
    dtr_ui_scroll_spec_t spec;

    prv_reset();
    spec            = prv_spec(40);
    spec.horizontal = true;

    // Sideways wheel: right moves on
    prv_frame(5, 5, false);
    input.wheel_x = 1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).pos, 50);
    prv_frame(5, 5, false);
    input.wheel_x = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).pos, 30);

    // An ordinary wheel works too, and the sideways one wins when both move
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).pos, 50);
    prv_frame(5, 5, false);
    input.wheel_x = 1.0f;
    input.wheel_y = 3.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).pos, 50);

    // A vertical area ignores the sideways wheel
    prv_frame(5, 5, false);
    input.wheel_x = 1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 40);
    DTR_PASS();
}

static void test_scroll_wheel_fractions_carry_over(void)
{
    dtr_ui_scroll_spec_t spec;
    int32_t              pos;
    int32_t              idx;

    prv_reset();
    spec      = prv_spec(0);
    spec.step = 1;

    // 0.4 of a unit per frame: one unit every two or three frames, ten in 25
    pos = 0;
    for (idx = 0; idx < 25; ++idx) {
        prv_frame(5, 5, false);
        input.wheel_y = -0.4f;
        spec.pos      = pos;
        pos           = prv_scroll(ID_S, spec).pos;
        if (idx == 0 || idx == 1) {
            DTR_ASSERT_EQ_INT(pos, 0);
        }
        if (idx == 2) {
            DTR_ASSERT_EQ_INT(pos, 1);
        }
    }
    DTR_ASSERT_EQ_INT(pos, 10);

    // Another area starts from nothing
    prv_frame(5, 5, false);
    input.wheel_y = -0.9f;
    spec.pos      = 0;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).pos, 0);
    prv_frame(5, 5, false);
    input.wheel_y = -0.9f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_T, spec).pos, 0);

    // Values that are not numbers move nothing
    prv_frame(5, 5, false);
    input.wheel_y = (float)NAN;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 40);
    prv_frame(5, 5, false);
    input.wheel_y = -(float)INFINITY;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 150);
    prv_frame(5, 5, false);
    input.wheel_y = (float)INFINITY;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 0);
    DTR_PASS();
}

static void test_scroll_first_asked_takes_wheel(void)
{
    dtr_ui_scroll_spec_t full;

    prv_reset();
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 50);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_T, prv_spec(40)).pos, 40);

    // An area with nothing to scroll leaves the wheel for the one under it
    full         = prv_spec(0);
    full.content = 50;
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, full).pos, 0);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_T, prv_spec(40)).pos, 50);
    DTR_PASS();
}

static void test_scroll_both_axes(void)
{
    dtr_ui_scroll_spec_t across;

    prv_reset();
    across            = prv_spec(40);
    across.horizontal = true;

    // A trackpad moving both ways scrolls a vertical and a horizontal area over one view
    prv_frame(5, 5, false);
    input.wheel_x = 1.0f;
    input.wheel_y = -2.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 60);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_T, across).pos, 50);

    // Each keeps its own fractions: half a unit per frame is a unit every other frame
    across.step = 1;
    prv_frame(5, 5, false);
    input.wheel_x = 0.5f;
    input.wheel_y = -0.05f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 40);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_T, across).pos, 40);
    prv_frame(5, 5, false);
    input.wheel_x = 0.5f;
    input.wheel_y = -0.05f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 41);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_T, across).pos, 41);
    across.step = 10;

    // An ordinary wheel goes to whichever is asked first, and only to that one
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 50);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_T, across).pos, 40);
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_T, across).pos, 50);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(40)).pos, 40);
    DTR_PASS();
}

static void test_scroll_thumb_geometry(void)
{
    dtr_ui_scroll_spec_t spec;
    dtr_ui_scroll_t      res;

    prv_reset();
    prv_frame(500, 500, false);

    // 50 of 200 shows, so the thumb is a quarter of the 100 px track
    res = prv_scroll(ID_S, prv_spec(0));
    DTR_ASSERT(res.has_thumb);
    DTR_ASSERT_EQ_INT(res.thumb.pos_x, 100);
    DTR_ASSERT_EQ_INT(res.thumb.pos_y, 10);
    DTR_ASSERT_EQ_INT(res.thumb.width, 4);
    DTR_ASSERT_EQ_INT(res.thumb.height, 25);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(150)).thumb.pos_y, 85);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(75)).thumb.pos_y, 47);

    // Never shorter than min_thumb, nor longer than the track
    spec         = prv_spec(0);
    spec.content = 100000;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).thumb.height, 4);
    spec.min_thumb = 0;
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, spec).thumb.height, 1);
    spec.min_thumb = 500;
    res            = prv_scroll(ID_S, spec);
    DTR_ASSERT_EQ_INT(res.thumb.height, 100);
    DTR_ASSERT_EQ_INT(res.thumb.pos_y, 10);

    // Sideways: the thumb runs along the bar's width
    spec            = prv_spec(150);
    spec.horizontal = true;
    spec.bar.width  = 100;
    spec.bar.height = 4;
    res             = prv_scroll(ID_S, spec);
    DTR_ASSERT_EQ_INT(res.thumb.pos_x, 175);
    DTR_ASSERT_EQ_INT(res.thumb.pos_y, 10);
    DTR_ASSERT_EQ_INT(res.thumb.width, 25);
    DTR_ASSERT_EQ_INT(res.thumb.height, 4);

    // No bar, no thumb
    spec            = prv_spec(0);
    spec.bar.height = 0;
    DTR_ASSERT(!prv_scroll(ID_S, spec).has_thumb);
    DTR_PASS();
}

static void test_scroll_thumb_drag(void)
{
    dtr_ui_scroll_t res;

    prv_reset();

    // Grab the thumb 5 px from its top; nothing moves yet
    prv_frame(101, 15, true);
    res = prv_scroll(ID_S, prv_spec(0));
    DTR_ASSERT(res.dragging);
    DTR_ASSERT_EQ_INT(res.pos, 0);
    DTR_ASSERT_EQ_INT(res.thumb.pos_y, 10);

    // 30 px down the 75 px of travel is 60 of 150
    prv_frame(101, 45, true);
    res = prv_scroll(ID_S, prv_spec(0));
    DTR_ASSERT(res.dragging);
    DTR_ASSERT_EQ_INT(res.pos, 60);
    DTR_ASSERT_EQ_INT(res.thumb.pos_y, 40);

    // The pointer may leave the bar, and the ends hold
    prv_frame(300, 900, true);
    res = prv_scroll(ID_S, prv_spec(60));
    DTR_ASSERT_EQ_INT(res.pos, 150);
    DTR_ASSERT_EQ_INT(res.thumb.pos_y, 85);
    prv_frame(300, -900, true);
    DTR_ASSERT_EQ_INT(prv_scroll(ID_S, prv_spec(150)).pos, 0);

    // Other rects see nothing meanwhile
    DTR_ASSERT(!prv_ask(ID_A, RECT_A).hover);

    prv_frame(101, 45, false);
    res = prv_scroll(ID_S, prv_spec(60));
    DTR_ASSERT(!res.dragging);
    DTR_ASSERT_EQ_INT(res.pos, 60);
    DTR_PASS();
}

static void test_scroll_press_beside_thumb(void)
{
    dtr_ui_scroll_t res;

    prv_reset();

    // Thumb is at 10..34; a press at 70 centres it there: 58..82
    prv_frame(101, 70, true);
    res = prv_scroll(ID_S, prv_spec(0));
    DTR_ASSERT(res.dragging);
    DTR_ASSERT_EQ_INT(res.thumb.pos_y, 58);
    DTR_ASSERT_EQ_INT(res.pos, 96);

    // And the drag carries on from there
    prv_frame(101, 71, true);
    res = prv_scroll(ID_S, prv_spec(96));
    DTR_ASSERT_EQ_INT(res.thumb.pos_y, 59);
    DTR_ASSERT_EQ_INT(res.pos, 98);
    prv_frame(101, 71, false);

    // Down and up within one frame still moves it
    input.frame++;
    input.pos_x      = 101;
    input.pos_y      = 108;
    input.pressed[0] = true;
    input.down[0]    = false;
    res              = prv_scroll(ID_S, prv_spec(0));
    DTR_ASSERT(!res.dragging);
    DTR_ASSERT_EQ_INT(res.pos, 150);
    DTR_PASS();
}

static void test_scroll_bad_arguments(void)
{
    dtr_ui_scroll_spec_t spec;
    dtr_ui_scroll_t      res;

    prv_reset();
    prv_frame(5, 5, false);
    input.wheel_y = -1.0f;
    spec          = prv_spec(999);

    // The position is still clamped, but the wheel and the bar are left alone
    res = dtr_ui_scroll(NULL, &input, ID_S, &spec);
    DTR_ASSERT_EQ_INT(res.pos, 150);
    DTR_ASSERT(!res.has_thumb);
    DTR_ASSERT_EQ_INT(dtr_ui_scroll(&state, NULL, ID_S, &spec).pos, 150);
    DTR_ASSERT_EQ_INT(dtr_ui_scroll(&state, &input, 0, &spec).pos, 150);
    res = dtr_ui_scroll(&state, &input, ID_S, NULL);
    DTR_ASSERT_EQ_INT(res.pos, 0);
    DTR_ASSERT_EQ_INT(res.max, 0);
    DTR_ASSERT(!state.wheel_taken[0] && !state.wheel_taken[1]);
    DTR_PASS();
}

static void test_scroll_extreme_values(void)
{
    dtr_ui_scroll_spec_t spec;
    dtr_ui_scroll_t      res;

    prv_reset();
    memset(&spec, 0, sizeof(spec));
    spec.view.width  = INT32_MAX;
    spec.view.height = INT32_MAX;
    spec.bar.pos_x   = INT32_MAX - 2;
    spec.bar.pos_y   = INT32_MIN;
    spec.bar.width   = INT32_MAX;
    spec.bar.height  = INT32_MAX;
    spec.pos         = INT32_MAX;
    spec.size        = 1;
    spec.content     = INT32_MAX;
    spec.step        = INT32_MAX;
    spec.min_thumb   = INT32_MAX;

    prv_frame(INT32_MAX, INT32_MAX, true);
    input.wheel_y = -3.0e30f;
    res           = prv_scroll(ID_S, spec);
    DTR_ASSERT_EQ_INT(res.max, INT32_MAX - 1);
    DTR_ASSERT_EQ_INT(res.pos, INT32_MAX - 1);
    DTR_ASSERT(res.has_thumb);

    spec.horizontal = true;
    spec.min_thumb  = 0;
    prv_frame(5, 5, true);
    input.wheel_x = -3.0e30f;
    res           = prv_scroll(ID_T, spec);
    DTR_ASSERT_EQ_INT(res.pos, 0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Main
// ------------------------------------------------------------------

// ------------------------------------------------------------------
// Grid cells
// ------------------------------------------------------------------

// A 40 x 24 grid of 8 x 6 cells at (10, 20): five columns, four rows
static dtr_ui_cell_spec_t prv_grid(void)
{
    dtr_ui_cell_spec_t spec;

    memset(&spec, 0, sizeof(spec));
    spec.rect.pos_x  = 10;
    spec.rect.pos_y  = 20;
    spec.rect.width  = 40;
    spec.rect.height = 24;
    spec.hit         = spec.rect;
    spec.cell_w      = 8;
    spec.cell_h      = 6;
    spec.count       = -1;
    return spec;
}

static void test_cell_basic(void)
{
    dtr_ui_cell_spec_t spec = prv_grid();
    dtr_ui_cell_t      res;

    res = dtr_ui_cell(&spec, 10, 20);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, 0);
    DTR_ASSERT_EQ_INT(res.row, 0);
    DTR_ASSERT_EQ_INT(res.index, 0);
    DTR_ASSERT_EQ_INT(res.rect.pos_x, 10);
    DTR_ASSERT_EQ_INT(res.rect.pos_y, 20);
    DTR_ASSERT_EQ_INT(res.rect.width, 8);
    DTR_ASSERT_EQ_INT(res.rect.height, 6);

    // Last pixel of a cell, first pixel of the next
    res = dtr_ui_cell(&spec, 17, 25);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.index, 0);
    res = dtr_ui_cell(&spec, 18, 26);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, 1);
    DTR_ASSERT_EQ_INT(res.row, 1);
    DTR_ASSERT_EQ_INT(res.index, 6);
    DTR_ASSERT_EQ_INT(res.rect.pos_x, 18);
    DTR_ASSERT_EQ_INT(res.rect.pos_y, 26);

    // Bottom-right cell
    res = dtr_ui_cell(&spec, 49, 43);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, 4);
    DTR_ASSERT_EQ_INT(res.row, 3);
    DTR_ASSERT_EQ_INT(res.index, 19);
    DTR_PASS();
}

static void test_cell_outside(void)
{
    dtr_ui_cell_spec_t spec = prv_grid();
    dtr_ui_cell_t      res;

    DTR_ASSERT(!dtr_ui_cell(&spec, 9, 20).hit);
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 19).hit);
    DTR_ASSERT(!dtr_ui_cell(&spec, 50, 20).hit);
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 44).hit);

    // A miss reports nothing
    res = dtr_ui_cell(&spec, 50, 44);
    DTR_ASSERT_EQ_INT(res.col, 0);
    DTR_ASSERT_EQ_INT(res.index, 0);
    DTR_ASSERT_EQ_INT(res.rect.width, 0);

    // Only the part a group shows can be hit; cells still count from the rect
    spec.hit.pos_y  = 27;
    spec.hit.height = 10;
    DTR_ASSERT(!dtr_ui_cell(&spec, 12, 26).hit);
    res = dtr_ui_cell(&spec, 12, 27);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.row, 1);
    DTR_ASSERT_EQ_INT(res.rect.pos_y, 26);
    DTR_ASSERT(!dtr_ui_cell(&spec, 12, 37).hit);
    DTR_PASS();
}

static void test_cell_partial_edges(void)
{
    dtr_ui_cell_spec_t spec = prv_grid();
    dtr_ui_cell_t      res;

    // 45 wide: five whole columns and 5 spare pixels that belong to no cell
    spec.rect.width = 45;
    spec.hit        = spec.rect;
    DTR_ASSERT(dtr_ui_cell(&spec, 49, 20).hit);
    DTR_ASSERT(!dtr_ui_cell(&spec, 50, 20).hit);

    // Unless the grid is said to have that column
    spec.cols = 6;
    res       = dtr_ui_cell(&spec, 50, 26);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, 5);
    DTR_ASSERT_EQ_INT(res.index, 11);

    // A row cut off by the bottom edge counts
    spec             = prv_grid();
    spec.rect.height = 27;
    spec.hit         = spec.rect;
    res              = dtr_ui_cell(&spec, 10, 46);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.row, 4);

    // A rect narrower than one cell still has one column
    spec            = prv_grid();
    spec.rect.width = 5;
    spec.hit        = spec.rect;
    res             = dtr_ui_cell(&spec, 14, 32);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, 0);
    DTR_ASSERT_EQ_INT(res.index, 2);
    DTR_PASS();
}

static void test_cell_scrolled(void)
{
    dtr_ui_cell_spec_t spec = prv_grid();
    dtr_ui_cell_t      res;

    // Scrolled down three rows
    spec.first_row = 3;
    res            = dtr_ui_cell(&spec, 26, 27);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, 2);
    DTR_ASSERT_EQ_INT(res.row, 4);
    DTR_ASSERT_EQ_INT(res.index, 22);
    DTR_ASSERT_EQ_INT(res.rect.pos_x, 26);
    DTR_ASSERT_EQ_INT(res.rect.pos_y, 26);

    // Scrolled sideways through a grid 32 columns wide
    spec           = prv_grid();
    spec.cols      = 32;
    spec.first_col = 29;
    res            = dtr_ui_cell(&spec, 10, 26);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, 29);
    DTR_ASSERT_EQ_INT(res.index, 61);
    DTR_ASSERT_EQ_INT(res.rect.pos_x, 10);
    DTR_ASSERT(dtr_ui_cell(&spec, 33, 20).hit);
    // Past the last column
    DTR_ASSERT(!dtr_ui_cell(&spec, 34, 20).hit);

    // Before the first column or row
    spec.first_col = -2;
    DTR_ASSERT(!dtr_ui_cell(&spec, 25, 20).hit);
    res = dtr_ui_cell(&spec, 26, 20);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, 0);
    spec           = prv_grid();
    spec.first_row = -1;
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 25).hit);
    DTR_ASSERT(dtr_ui_cell(&spec, 10, 26).hit);
    DTR_PASS();
}

static void test_cell_count(void)
{
    dtr_ui_cell_spec_t spec = prv_grid();

    // 12 cells: two full rows and two cells of the third
    spec.count = 12;
    DTR_ASSERT(dtr_ui_cell(&spec, 18, 32).hit);
    DTR_ASSERT(!dtr_ui_cell(&spec, 26, 32).hit);
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 38).hit);
    spec.count = 0;
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 20).hit);
    DTR_PASS();
}

static void test_cell_bad_arguments_and_limits(void)
{
    dtr_ui_cell_spec_t spec = prv_grid();
    dtr_ui_cell_t      res;

    DTR_ASSERT(!dtr_ui_cell(NULL, 10, 20).hit);
    spec.cell_w = 0;
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 20).hit);
    spec        = prv_grid();
    spec.cell_h = -6;
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 20).hit);

    // A rect and a point at the ends of the int32 range
    spec             = prv_grid();
    spec.rect.pos_x  = INT32_MIN;
    spec.rect.pos_y  = INT32_MIN;
    spec.rect.width  = INT32_MAX;
    spec.rect.height = INT32_MAX;
    spec.hit         = spec.rect;
    spec.cell_w      = 1;
    spec.cell_h      = INT32_MAX;
    res              = dtr_ui_cell(&spec, -3, INT32_MIN);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.col, INT32_MAX - 2);
    DTR_ASSERT_EQ_INT(res.rect.pos_x, -3);

    // Rows and indexes that do not fit an int32 are not cells
    spec           = prv_grid();
    spec.first_row = INT32_MAX;
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 26).hit);
    spec.first_row = INT32_MAX / 5 + 1;
    DTR_ASSERT(!dtr_ui_cell(&spec, 10, 20).hit);
    spec.first_row = INT32_MAX / 5;
    res            = dtr_ui_cell(&spec, 18, 20);
    DTR_ASSERT(res.hit);
    DTR_ASSERT_EQ_INT(res.index, INT32_MAX / 5 * 5 + 1);
    DTR_PASS();
}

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
    DTR_RUN_TEST(test_position_is_counted_from_the_rect);
    DTR_RUN_TEST(test_drag_distance);
    DTR_RUN_TEST(test_drag_distance_per_button);
    DTR_RUN_TEST(test_no_drag_without_a_hold);
    DTR_RUN_TEST(test_click_count_follows_the_system);
    DTR_RUN_TEST(test_click_count_starts_again_on_another_rect);
    DTR_RUN_TEST(test_click_count_starts_again_after_a_press_elsewhere);
    DTR_RUN_TEST(test_click_count_in_one_frame_and_unknown);
    DTR_RUN_TEST(test_click_count_per_button);
    DTR_RUN_TEST(test_bad_arguments);

    DTR_RUN_TEST(test_scroll_clamps_position);
    DTR_RUN_TEST(test_scroll_wheel);
    DTR_RUN_TEST(test_scroll_wheel_horizontal);
    DTR_RUN_TEST(test_scroll_wheel_fractions_carry_over);
    DTR_RUN_TEST(test_scroll_first_asked_takes_wheel);
    DTR_RUN_TEST(test_scroll_both_axes);
    DTR_RUN_TEST(test_scroll_thumb_geometry);
    DTR_RUN_TEST(test_scroll_thumb_drag);
    DTR_RUN_TEST(test_scroll_press_beside_thumb);
    DTR_RUN_TEST(test_scroll_bad_arguments);
    DTR_RUN_TEST(test_scroll_extreme_values);

    DTR_RUN_TEST(test_cell_basic);
    DTR_RUN_TEST(test_cell_outside);
    DTR_RUN_TEST(test_cell_partial_edges);
    DTR_RUN_TEST(test_cell_scrolled);
    DTR_RUN_TEST(test_cell_count);
    DTR_RUN_TEST(test_cell_bad_arguments_and_limits);

    DTR_TEST_END();
}
