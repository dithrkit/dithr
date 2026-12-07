/**
 * \file            test_ui_flex.c
 * \brief           Unit tests for the flexbox-style layout solver
 */

#include "test_harness.h"
#include "ui_flex.h"

#include <math.h>
#include <string.h>

#define MAX_TEST_NODES 300

static dtr_ui_flex_node_t nodes[MAX_TEST_NODES];
static int32_t            node_count;

// ------------------------------------------------------------------
// Helpers
// ------------------------------------------------------------------

static void prv_reset(void)
{
    node_count = 0;
}

// Append a node and return its index
static int32_t prv_add(int32_t parent)
{
    dtr_ui_flex_node_init(&nodes[node_count], parent);
    return node_count++;
}

// Leaves a size unset in prv_add_sized
#define SIZE_AUTO (-1)

// Append a node with an explicit pixel size (SIZE_AUTO to leave one unset)
static int32_t prv_add_sized(int32_t parent, int32_t width, int32_t height)
{
    int32_t idx;

    idx = prv_add(parent);
    if (width != SIZE_AUTO) {
        nodes[idx].width = dtr_ui_flex_px(width);
    }
    if (height != SIZE_AUTO) {
        nodes[idx].height = dtr_ui_flex_px(height);
    }
    return idx;
}

static int32_t prv_add_absolute(int32_t parent, int32_t width, int32_t height)
{
    int32_t idx;

    idx                 = prv_add_sized(parent, width, height);
    nodes[idx].position = DTR_UI_FLEX_POSITION_ABSOLUTE;
    return idx;
}

static void prv_pad_all(int32_t idx, int32_t pad)
{
    nodes[idx].pad_top    = pad;
    nodes[idx].pad_right  = pad;
    nodes[idx].pad_bottom = pad;
    nodes[idx].pad_left   = pad;
}

static bool prv_solve(int32_t pos_x, int32_t pos_y, int32_t width, int32_t height)
{
    return dtr_ui_flex_solve(nodes, node_count, dtr_ui_rect(pos_x, pos_y, width, height));
}

#define ASSERT_RECT(idx, exp_x, exp_y, exp_w, exp_h)                                               \
    do {                                                                                           \
        DTR_ASSERT_EQ_INT(nodes[(idx)].rect.pos_x, (exp_x));                                       \
        DTR_ASSERT_EQ_INT(nodes[(idx)].rect.pos_y, (exp_y));                                       \
        DTR_ASSERT_EQ_INT(nodes[(idx)].rect.width, (exp_w));                                       \
        DTR_ASSERT_EQ_INT(nodes[(idx)].rect.height, (exp_h));                                      \
    } while (0)

// ------------------------------------------------------------------
// Root and defaults
// ------------------------------------------------------------------

static void test_root_fills_rect(void)
{
    int32_t root;

    prv_reset();
    root = prv_add_sized(DTR_UI_FLEX_NONE, 5, 5);
    DTR_ASSERT(prv_solve(10, 20, 100, 50));
    ASSERT_RECT(root, 10, 20, 100, 50);
    DTR_PASS();
}

static void test_node_init_defaults(void)
{
    dtr_ui_flex_node_t node;

    dtr_ui_flex_node_init(&node, 7);
    DTR_ASSERT_EQ_INT(node.parent, 7);
    DTR_ASSERT_EQ_INT(node.dir, DTR_UI_FLEX_ROW);
    DTR_ASSERT_EQ_INT(node.justify, DTR_UI_FLEX_JUSTIFY_START);
    DTR_ASSERT_EQ_INT(node.align, DTR_UI_FLEX_ALIGN_STRETCH);
    DTR_ASSERT_EQ_INT(node.align_self, DTR_UI_FLEX_ALIGN_AUTO);
    DTR_ASSERT_EQ_INT(node.position, DTR_UI_FLEX_POSITION_RELATIVE);
    DTR_ASSERT(!node.hidden);
    DTR_ASSERT_EQ_INT(node.width.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.height.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.basis.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.min_w.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.max_w.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.min_h.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.max_h.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.left.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.top.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.right.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_EQ_INT(node.bottom.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_ASSERT_NEAR(node.grow, 0.0, 0.0001);
    DTR_ASSERT_NEAR(node.shrink, 1.0, 0.0001);
    DTR_ASSERT_EQ_INT(node.align_content, DTR_UI_FLEX_CONTENT_STRETCH);
    DTR_ASSERT(!node.wrap);
    DTR_ASSERT(!node.measure);
    DTR_ASSERT(!node.scroll);
    DTR_ASSERT_NEAR(node.aspect, 0.0, 0.0001);
    DTR_ASSERT_EQ_INT(node.snap_w, 0);
    DTR_ASSERT_EQ_INT(node.snap_h, 0);
    DTR_ASSERT_EQ_INT(node.gap, 0);
    DTR_ASSERT_EQ_INT(node.line_gap, 0);
    DTR_PASS();
}

static void test_length_constructors(void)
{
    dtr_ui_flex_len_t len;

    len = dtr_ui_flex_px(-12);
    DTR_ASSERT_EQ_INT(len.unit, DTR_UI_FLEX_UNIT_PX);
    DTR_ASSERT_NEAR(len.value, -12.0, 0.0001);

    len = dtr_ui_flex_auto();
    DTR_ASSERT_EQ_INT(len.unit, DTR_UI_FLEX_UNIT_AUTO);

    len = dtr_ui_flex_percent(37.5f);
    DTR_ASSERT_EQ_INT(len.unit, DTR_UI_FLEX_UNIT_PERCENT);
    DTR_ASSERT_NEAR(len.value, 37.5, 0.0001);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Fixed sizes and grow
// ------------------------------------------------------------------

static void test_row_fixed_children(void)
{
    int32_t root;
    int32_t left;
    int32_t right;

    prv_reset();
    root  = prv_add(DTR_UI_FLEX_NONE);
    left  = prv_add_sized(root, 30, SIZE_AUTO);
    right = prv_add_sized(root, 50, SIZE_AUTO);
    DTR_ASSERT(prv_solve(0, 0, 200, 40));
    // Auto height stretches to the row
    ASSERT_RECT(left, 0, 0, 30, 40);
    ASSERT_RECT(right, 30, 0, 50, 40);
    DTR_PASS();
}

static void test_col_fixed_children(void)
{
    int32_t root;
    int32_t top;
    int32_t bottom;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    top             = prv_add_sized(root, SIZE_AUTO, 10);
    bottom          = prv_add_sized(root, SIZE_AUTO, 20);
    DTR_ASSERT(prv_solve(5, 5, 60, 100));
    ASSERT_RECT(top, 5, 5, 60, 10);
    ASSERT_RECT(bottom, 5, 15, 60, 20);
    DTR_PASS();
}

static void test_grow_takes_free_space(void)
{
    int32_t root;
    int32_t side;
    int32_t body;

    prv_reset();
    root             = prv_add(DTR_UI_FLEX_NONE);
    side             = prv_add_sized(root, 40, SIZE_AUTO);
    body             = prv_add(root);
    nodes[body].grow = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(side, 0, 0, 40, 10);
    ASSERT_RECT(body, 40, 0, 60, 10);
    DTR_PASS();
}

static void test_grow_weights(void)
{
    int32_t root;
    int32_t one;
    int32_t three;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    one               = prv_add(root);
    three             = prv_add(root);
    nodes[one].grow   = 1.0f;
    nodes[three].grow = 3.0f;
    DTR_ASSERT(prv_solve(0, 0, 80, 10));
    ASSERT_RECT(one, 0, 0, 20, 10);
    ASSERT_RECT(three, 20, 0, 60, 10);
    DTR_PASS();
}

static void test_grow_rounding_sums_exactly(void)
{
    int32_t root;
    int32_t kids[3];
    int32_t idx;
    int32_t total;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    for (idx = 0; idx < 3; ++idx) {
        kids[idx]             = prv_add(root);
        nodes[kids[idx]].grow = 1.0f;
    }
    // 100 / 3 does not divide evenly
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    total = 0;
    for (idx = 0; idx < 3; ++idx) {
        DTR_ASSERT(nodes[kids[idx]].rect.width == 33 || nodes[kids[idx]].rect.width == 34);
        DTR_ASSERT_EQ_INT(nodes[kids[idx]].rect.pos_x, total);
        total += nodes[kids[idx]].rect.width;
    }
    DTR_ASSERT_EQ_INT(total, 100);
    DTR_PASS();
}

static void test_grow_respects_max(void)
{
    int32_t root;
    int32_t capped;
    int32_t free_kid;

    prv_reset();
    root                 = prv_add(DTR_UI_FLEX_NONE);
    capped               = prv_add(root);
    free_kid             = prv_add(root);
    nodes[capped].grow   = 1.0f;
    nodes[capped].max_w  = dtr_ui_flex_px(20);
    nodes[free_kid].grow = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    // The capped child stops at 20 and the other takes the rest
    ASSERT_RECT(capped, 0, 0, 20, 10);
    ASSERT_RECT(free_kid, 20, 0, 80, 10);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Shrink
// ------------------------------------------------------------------

static void test_shrink_on_overflow(void)
{
    int32_t root;
    int32_t narrow;
    int32_t wide;

    prv_reset();
    root   = prv_add(DTR_UI_FLEX_NONE);
    narrow = prv_add_sized(root, 50, SIZE_AUTO);
    wide   = prv_add_sized(root, 150, SIZE_AUTO);
    // 200 wide content in 100: each gives up space in proportion to its size
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(narrow, 0, 0, 25, 10);
    ASSERT_RECT(wide, 25, 0, 75, 10);
    DTR_PASS();
}

static void test_shrink_zero_keeps_size(void)
{
    int32_t root;
    int32_t fixed;
    int32_t soft;

    prv_reset();
    root                = prv_add(DTR_UI_FLEX_NONE);
    fixed               = prv_add_sized(root, 60, SIZE_AUTO);
    soft                = prv_add_sized(root, 60, SIZE_AUTO);
    nodes[fixed].shrink = 0.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(fixed, 0, 0, 60, 10);
    ASSERT_RECT(soft, 60, 0, 40, 10);
    DTR_PASS();
}

static void test_shrink_respects_min(void)
{
    int32_t root;
    int32_t floor_kid;
    int32_t other;

    prv_reset();
    root                   = prv_add(DTR_UI_FLEX_NONE);
    floor_kid              = prv_add_sized(root, 100, SIZE_AUTO);
    other                  = prv_add_sized(root, 100, SIZE_AUTO);
    nodes[floor_kid].min_w = dtr_ui_flex_px(80);
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    // The first child stops at its minimum; the second absorbs the rest
    ASSERT_RECT(floor_kid, 0, 0, 80, 10);
    ASSERT_RECT(other, 80, 0, 20, 10);
    DTR_PASS();
}

static void test_overflow_when_nothing_shrinks(void)
{
    int32_t root;
    int32_t first;
    int32_t second;

    prv_reset();
    root                 = prv_add(DTR_UI_FLEX_NONE);
    first                = prv_add_sized(root, 80, SIZE_AUTO);
    second               = prv_add_sized(root, 80, SIZE_AUTO);
    nodes[first].shrink  = 0.0f;
    nodes[second].shrink = 0.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(first, 0, 0, 80, 10);
    ASSERT_RECT(second, 80, 0, 80, 10);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Padding and gap
// ------------------------------------------------------------------

static void test_padding_and_gap(void)
{
    int32_t root;
    int32_t left;
    int32_t right;

    prv_reset();
    root                   = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].pad_top    = 1;
    nodes[root].pad_right  = 2;
    nodes[root].pad_bottom = 3;
    nodes[root].pad_left   = 4;
    nodes[root].gap        = 6;
    left                   = prv_add(root);
    right                  = prv_add(root);
    nodes[left].grow       = 1.0f;
    nodes[right].grow      = 1.0f;
    DTR_ASSERT(prv_solve(10, 10, 100, 50));
    // Inner box: x 14..108 (94 wide), y 11..57 (46 tall); 94 - 6 gap = 88
    ASSERT_RECT(left, 14, 11, 44, 46);
    ASSERT_RECT(right, 64, 11, 44, 46);
    DTR_PASS();
}

static void test_padding_larger_than_rect(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root                  = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].pad_left  = 30;
    nodes[root].pad_right = 30;
    kid                   = prv_add(root);
    nodes[kid].grow       = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 40, 10));
    DTR_ASSERT_EQ_INT(nodes[kid].rect.width, 0);
    DTR_ASSERT_EQ_INT(nodes[kid].rect.pos_x, 30);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Justify
// ------------------------------------------------------------------

// Two 10 px children in a 100 px row: returns their x positions
static void prv_justify_case(uint8_t justify, int32_t *first_x, int32_t *second_x)
{
    int32_t root;
    int32_t first;
    int32_t second;

    prv_reset();
    root                = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].justify = justify;
    first               = prv_add_sized(root, 10, SIZE_AUTO);
    second              = prv_add_sized(root, 10, SIZE_AUTO);
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    *first_x  = nodes[first].rect.pos_x;
    *second_x = nodes[second].rect.pos_x;
}

static void test_justify_modes(void)
{
    int32_t first_x;
    int32_t second_x;

    prv_justify_case(DTR_UI_FLEX_JUSTIFY_START, &first_x, &second_x);
    DTR_ASSERT_EQ_INT(first_x, 0);
    DTR_ASSERT_EQ_INT(second_x, 10);

    prv_justify_case(DTR_UI_FLEX_JUSTIFY_CENTER, &first_x, &second_x);
    DTR_ASSERT_EQ_INT(first_x, 40);
    DTR_ASSERT_EQ_INT(second_x, 50);

    prv_justify_case(DTR_UI_FLEX_JUSTIFY_END, &first_x, &second_x);
    DTR_ASSERT_EQ_INT(first_x, 80);
    DTR_ASSERT_EQ_INT(second_x, 90);

    prv_justify_case(DTR_UI_FLEX_JUSTIFY_BETWEEN, &first_x, &second_x);
    DTR_ASSERT_EQ_INT(first_x, 0);
    DTR_ASSERT_EQ_INT(second_x, 90);

    // 80 free: 20 at each edge, 40 in the middle
    prv_justify_case(DTR_UI_FLEX_JUSTIFY_AROUND, &first_x, &second_x);
    DTR_ASSERT_EQ_INT(first_x, 20);
    DTR_ASSERT_EQ_INT(second_x, 70);

    // 80 free in three equal spaces of 26.67
    prv_justify_case(DTR_UI_FLEX_JUSTIFY_EVENLY, &first_x, &second_x);
    DTR_ASSERT_EQ_INT(first_x, 26);
    DTR_ASSERT_EQ_INT(second_x, 63);
    DTR_PASS();
}

static void test_justify_between_single_child(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root                = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].justify = DTR_UI_FLEX_JUSTIFY_BETWEEN;
    kid                 = prv_add_sized(root, 10, SIZE_AUTO);
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    DTR_ASSERT_EQ_INT(nodes[kid].rect.pos_x, 0);
    DTR_PASS();
}

static void test_justify_overflow_falls_back_to_start(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root                = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].justify = DTR_UI_FLEX_JUSTIFY_EVENLY;
    kid                 = prv_add_sized(root, 150, SIZE_AUTO);
    nodes[kid].shrink   = 0.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    DTR_ASSERT_EQ_INT(nodes[kid].rect.pos_x, 0);
    DTR_ASSERT_EQ_INT(nodes[kid].rect.width, 150);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Align
// ------------------------------------------------------------------

// A 10x10 child in a 100x50 row: returns its y and height
static void prv_align_case(uint8_t align, int32_t height, int32_t *out_y, int32_t *out_h)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align = align;
    kid               = prv_add_sized(root, 10, height);
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    *out_y = nodes[kid].rect.pos_y;
    *out_h = nodes[kid].rect.height;
}

static void test_align_modes(void)
{
    int32_t pos_y;
    int32_t height;

    prv_align_case(DTR_UI_FLEX_ALIGN_START, 10, &pos_y, &height);
    DTR_ASSERT_EQ_INT(pos_y, 0);
    DTR_ASSERT_EQ_INT(height, 10);

    prv_align_case(DTR_UI_FLEX_ALIGN_CENTER, 10, &pos_y, &height);
    DTR_ASSERT_EQ_INT(pos_y, 20);
    DTR_ASSERT_EQ_INT(height, 10);

    prv_align_case(DTR_UI_FLEX_ALIGN_END, 10, &pos_y, &height);
    DTR_ASSERT_EQ_INT(pos_y, 40);
    DTR_ASSERT_EQ_INT(height, 10);

    // Stretch fills an auto height but leaves an explicit one alone
    prv_align_case(DTR_UI_FLEX_ALIGN_STRETCH, SIZE_AUTO, &pos_y, &height);
    DTR_ASSERT_EQ_INT(pos_y, 0);
    DTR_ASSERT_EQ_INT(height, 50);

    prv_align_case(DTR_UI_FLEX_ALIGN_STRETCH, 10, &pos_y, &height);
    DTR_ASSERT_EQ_INT(pos_y, 0);
    DTR_ASSERT_EQ_INT(height, 10);
    DTR_PASS();
}

static void test_align_self_overrides_parent(void)
{
    int32_t root;
    int32_t plain;
    int32_t own;

    prv_reset();
    root                  = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align     = DTR_UI_FLEX_ALIGN_START;
    plain                 = prv_add_sized(root, 10, 10);
    own                   = prv_add_sized(root, 10, 10);
    nodes[own].align_self = DTR_UI_FLEX_ALIGN_END;
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    DTR_ASSERT_EQ_INT(nodes[plain].rect.pos_y, 0);
    DTR_ASSERT_EQ_INT(nodes[own].rect.pos_y, 40);
    DTR_PASS();
}

static void test_stretch_respects_max(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root             = prv_add(DTR_UI_FLEX_NONE);
    kid              = prv_add_sized(root, 10, SIZE_AUTO);
    nodes[kid].max_h = dtr_ui_flex_px(30);
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    DTR_ASSERT_EQ_INT(nodes[kid].rect.height, 30);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Content sizing and nesting
// ------------------------------------------------------------------

static void test_leaf_content_size(void)
{
    int32_t root;
    int32_t label;

    prv_reset();
    root                    = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align       = DTR_UI_FLEX_ALIGN_START;
    label                   = prv_add(root);
    nodes[label].content_w  = 24;
    nodes[label].content_h  = 6;
    nodes[label].pad_left   = 2;
    nodes[label].pad_right  = 2;
    nodes[label].pad_top    = 1;
    nodes[label].pad_bottom = 1;
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(label, 0, 0, 28, 8);
    DTR_PASS();
}

static void test_auto_container_wraps_children(void)
{
    int32_t root;
    int32_t group;
    int32_t first;
    int32_t second;
    int32_t rest;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align = DTR_UI_FLEX_ALIGN_START;
    // An auto-sized column holding a 30x10 and a 20x15 child, 2 px apart
    group            = prv_add(root);
    nodes[group].dir = DTR_UI_FLEX_COL;
    nodes[group].gap = 2;
    first            = prv_add_sized(group, 30, 10);
    second           = prv_add_sized(group, 20, 15);
    rest             = prv_add(root);
    nodes[rest].grow = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(group, 0, 0, 30, 27);
    ASSERT_RECT(first, 0, 0, 30, 10);
    ASSERT_RECT(second, 0, 12, 20, 15);
    DTR_ASSERT_EQ_INT(nodes[rest].rect.pos_x, 30);
    DTR_ASSERT_EQ_INT(nodes[rest].rect.width, 70);
    DTR_PASS();
}

static void test_editor_shell(void)
{
    int32_t root;
    int32_t tabs;
    int32_t body;
    int32_t sheet;
    int32_t divider;
    int32_t canvas;
    int32_t footer;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir    = DTR_UI_FLEX_COL;
    tabs               = prv_add_sized(root, SIZE_AUTO, 17);
    body               = prv_add(root);
    nodes[body].grow   = 1.0f;
    sheet              = prv_add_sized(body, 160, SIZE_AUTO);
    divider            = prv_add_sized(body, 2, SIZE_AUTO);
    canvas             = prv_add(body);
    nodes[canvas].grow = 1.0f;
    footer             = prv_add_sized(root, SIZE_AUTO, 12);
    DTR_ASSERT(prv_solve(0, 0, 640, 360));
    ASSERT_RECT(tabs, 0, 0, 640, 17);
    ASSERT_RECT(body, 0, 17, 640, 331);
    ASSERT_RECT(sheet, 0, 17, 160, 331);
    ASSERT_RECT(divider, 160, 17, 2, 331);
    ASSERT_RECT(canvas, 162, 17, 478, 331);
    ASSERT_RECT(footer, 0, 348, 640, 12);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Basis
// ------------------------------------------------------------------

static void test_basis_replaces_main_size(void)
{
    int32_t root;
    int32_t fixed;
    int32_t rest;
    int32_t tall;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    fixed              = prv_add_sized(root, 80, SIZE_AUTO);
    nodes[fixed].basis = dtr_ui_flex_px(20);
    rest               = prv_add(root);
    nodes[rest].grow   = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(fixed, 0, 0, 20, 10);
    ASSERT_RECT(rest, 20, 0, 80, 10);

    // In a column the basis is a height
    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir   = DTR_UI_FLEX_COL;
    tall              = prv_add_sized(root, SIZE_AUTO, 80);
    nodes[tall].basis = dtr_ui_flex_px(30);
    DTR_ASSERT(prv_solve(0, 0, 10, 100));
    ASSERT_RECT(tall, 0, 0, 10, 30);
    DTR_PASS();
}

static void test_basis_zero_gives_equal_shares(void)
{
    int32_t root;
    int32_t brief;
    int32_t wordy;

    prv_reset();
    root                   = prv_add(DTR_UI_FLEX_NONE);
    brief                  = prv_add(root);
    nodes[brief].content_w = 10;
    nodes[brief].grow      = 1.0f;
    wordy                  = prv_add(root);
    nodes[wordy].content_w = 50;
    nodes[wordy].grow      = 1.0f;

    // Without a basis the free space is shared, not the whole width
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(brief, 0, 0, 30, 10);
    ASSERT_RECT(wordy, 30, 0, 70, 10);

    nodes[brief].basis = dtr_ui_flex_px(0);
    nodes[wordy].basis = dtr_ui_flex_px(0);
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(brief, 0, 0, 50, 10);
    ASSERT_RECT(wordy, 50, 0, 50, 10);
    DTR_PASS();
}

static void test_basis_respects_limits(void)
{
    int32_t root;
    int32_t floored;
    int32_t capped;

    prv_reset();
    root                 = prv_add(DTR_UI_FLEX_NONE);
    floored              = prv_add(root);
    nodes[floored].basis = dtr_ui_flex_px(10);
    nodes[floored].min_w = dtr_ui_flex_px(30);
    capped               = prv_add(root);
    nodes[capped].basis  = dtr_ui_flex_px(90);
    nodes[capped].max_w  = dtr_ui_flex_px(40);
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(floored, 0, 0, 30, 10);
    ASSERT_RECT(capped, 30, 0, 40, 10);
    DTR_PASS();
}

static void test_basis_sizes_auto_parent(void)
{
    int32_t root;
    int32_t box;
    int32_t first;
    int32_t second;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align  = DTR_UI_FLEX_ALIGN_START;
    box                = prv_add(root);
    first              = prv_add_sized(box, 80, 6);
    nodes[first].basis = dtr_ui_flex_px(30);
    second             = prv_add_sized(box, 20, 4);
    DTR_ASSERT(prv_solve(0, 0, 200, 20));
    // The box is as wide as its children's bases, not their widths
    ASSERT_RECT(box, 0, 0, 50, 6);
    ASSERT_RECT(first, 0, 0, 30, 6);
    ASSERT_RECT(second, 30, 0, 20, 4);
    DTR_PASS();
}

static void test_basis_percent(void)
{
    int32_t root;
    int32_t quarter;
    int32_t half;

    prv_reset();
    root                  = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].pad_left  = 20;
    nodes[root].pad_right = 20;
    quarter               = prv_add(root);
    nodes[quarter].basis  = dtr_ui_flex_percent(25.0f);
    half                  = prv_add(root);
    nodes[half].basis     = dtr_ui_flex_percent(50.0f);
    // Percentages are of the 160 pixels inside the padding
    DTR_ASSERT(prv_solve(0, 0, 200, 10));
    ASSERT_RECT(quarter, 20, 0, 40, 10);
    ASSERT_RECT(half, 60, 0, 80, 10);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Percentages
// ------------------------------------------------------------------

static void test_percent_size(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    prv_pad_all(root, 10);
    // The root's own size is ignored, percentage or not
    nodes[root].width = dtr_ui_flex_percent(10.0f);
    kid               = prv_add(root);
    nodes[kid].width  = dtr_ui_flex_percent(50.0f);
    nodes[kid].height = dtr_ui_flex_percent(25.0f);
    DTR_ASSERT(prv_solve(0, 0, 200, 100));
    ASSERT_RECT(root, 0, 0, 200, 100);
    ASSERT_RECT(kid, 10, 10, 90, 20);
    DTR_PASS();
}

static void test_percent_limits(void)
{
    int32_t root;
    int32_t capped;
    int32_t floored;
    int32_t rest;

    prv_reset();
    root                  = prv_add(DTR_UI_FLEX_NONE);
    capped                = prv_add(root);
    nodes[capped].grow    = 1.0f;
    nodes[capped].max_w   = dtr_ui_flex_percent(25.0f);
    floored               = prv_add_sized(root, 10, SIZE_AUTO);
    nodes[floored].min_w  = dtr_ui_flex_percent(30.0f);
    nodes[floored].shrink = 0.0f;
    rest                  = prv_add(root);
    nodes[rest].grow      = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 200, 100));
    ASSERT_RECT(capped, 0, 0, 50, 100);
    ASSERT_RECT(floored, 50, 0, 60, 100);
    ASSERT_RECT(rest, 110, 0, 90, 100);
    DTR_PASS();
}

static void test_percent_rounds_to_pixels(void)
{
    int32_t root;
    int32_t first;
    int32_t second;
    int32_t third;

    // Two halves of an odd width round up, then shrink back to fit
    prv_reset();
    root                = prv_add(DTR_UI_FLEX_NONE);
    first               = prv_add(root);
    nodes[first].width  = dtr_ui_flex_percent(50.0f);
    second              = prv_add(root);
    nodes[second].width = dtr_ui_flex_percent(50.0f);
    DTR_ASSERT(prv_solve(0, 0, 101, 10));
    ASSERT_RECT(first, 0, 0, 51, 10);
    ASSERT_RECT(second, 51, 0, 50, 10);

    // Fractional percentages
    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    third              = prv_add(root);
    nodes[third].width = dtr_ui_flex_percent(33.3333f);
    DTR_ASSERT(prv_solve(0, 0, 300, 10));
    ASSERT_RECT(third, 0, 0, 100, 10);
    DTR_PASS();
}

static void test_percent_in_auto_parent(void)
{
    int32_t root;
    int32_t box;
    int32_t half;
    int32_t fixed;

    prv_reset();
    root                  = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align     = DTR_UI_FLEX_ALIGN_START;
    box                   = prv_add(root);
    half                  = prv_add(box);
    nodes[half].width     = dtr_ui_flex_percent(50.0f);
    nodes[half].content_w = 40;
    nodes[half].content_h = 10;
    fixed                 = prv_add_sized(box, 30, 5);
    DTR_ASSERT(prv_solve(0, 0, 200, 50));
    // The box is sized as if `half` were auto, then `half` takes 50% of it
    ASSERT_RECT(box, 0, 0, 70, 10);
    ASSERT_RECT(half, 0, 0, 35, 10);
    ASSERT_RECT(fixed, 35, 0, 30, 5);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Absolute position
// ------------------------------------------------------------------

static void test_absolute_leaves_the_flow(void)
{
    int32_t root;
    int32_t left;
    int32_t badge;
    int32_t right;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].gap   = 10;
    left              = prv_add_sized(root, 20, SIZE_AUTO);
    badge             = prv_add_absolute(root, 10, 10);
    nodes[badge].left = dtr_ui_flex_px(5);
    nodes[badge].top  = dtr_ui_flex_px(6);
    right             = prv_add_sized(root, 30, SIZE_AUTO);
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    // One gap, not two: the badge is not between its siblings
    ASSERT_RECT(left, 0, 0, 20, 50);
    ASSERT_RECT(right, 30, 0, 30, 50);
    ASSERT_RECT(badge, 5, 6, 10, 10);
    DTR_PASS();
}

static void test_absolute_insets(void)
{
    int32_t root;
    int32_t top_left;
    int32_t bottom_right;
    int32_t fill;
    int32_t outside;
    int32_t both;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    prv_pad_all(root, 8);

    top_left             = prv_add_absolute(root, 10, 10);
    nodes[top_left].left = dtr_ui_flex_px(2);
    nodes[top_left].top  = dtr_ui_flex_px(3);

    bottom_right               = prv_add_absolute(root, 10, 10);
    nodes[bottom_right].right  = dtr_ui_flex_px(2);
    nodes[bottom_right].bottom = dtr_ui_flex_px(3);

    fill               = prv_add_absolute(root, SIZE_AUTO, SIZE_AUTO);
    nodes[fill].left   = dtr_ui_flex_px(5);
    nodes[fill].right  = dtr_ui_flex_px(15);
    nodes[fill].top    = dtr_ui_flex_px(4);
    nodes[fill].bottom = dtr_ui_flex_px(6);

    outside             = prv_add_absolute(root, 8, 8);
    nodes[outside].left = dtr_ui_flex_px(-4);
    nodes[outside].top  = dtr_ui_flex_px(-6);

    both               = prv_add_absolute(root, 20, 10);
    nodes[both].left   = dtr_ui_flex_px(5);
    nodes[both].right  = dtr_ui_flex_px(5);
    nodes[both].top    = dtr_ui_flex_px(1);
    nodes[both].bottom = dtr_ui_flex_px(1);

    DTR_ASSERT(prv_solve(10, 20, 100, 50));
    // Insets are measured from the rect, not from the padding
    ASSERT_RECT(top_left, 12, 23, 10, 10);
    ASSERT_RECT(bottom_right, 98, 57, 10, 10);
    // Opposite insets give the size when none is set
    ASSERT_RECT(fill, 15, 24, 80, 40);
    ASSERT_RECT(outside, 6, 14, 8, 8);
    // With a size set, left and top win over right and bottom
    ASSERT_RECT(both, 15, 21, 20, 10);
    DTR_PASS();
}

static void test_absolute_percent(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    prv_pad_all(root, 10);
    kid                 = prv_add(root);
    nodes[kid].position = DTR_UI_FLEX_POSITION_ABSOLUTE;
    nodes[kid].left     = dtr_ui_flex_percent(50.0f);
    nodes[kid].top      = dtr_ui_flex_percent(25.0f);
    nodes[kid].width    = dtr_ui_flex_percent(25.0f);
    nodes[kid].height   = dtr_ui_flex_percent(50.0f);
    // Percentages of the whole 200 by 100 rect, padding included
    DTR_ASSERT(prv_solve(0, 0, 200, 100));
    ASSERT_RECT(kid, 100, 25, 50, 50);
    DTR_PASS();
}

static void test_absolute_without_insets(void)
{
    int32_t root;
    int32_t kid;
    int32_t label;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    prv_pad_all(root, 10);
    kid                    = prv_add_absolute(root, 20, 10);
    label                  = prv_add(root);
    nodes[label].position  = DTR_UI_FLEX_POSITION_ABSOLUTE;
    nodes[label].content_w = 12;
    nodes[label].content_h = 7;

    // Start, and stretch does not apply: the label keeps its content size
    DTR_ASSERT(prv_solve(0, 0, 100, 60));
    ASSERT_RECT(kid, 10, 10, 20, 10);
    ASSERT_RECT(label, 10, 10, 12, 7);

    // Placed like a lone child inside the padding
    nodes[root].justify     = DTR_UI_FLEX_JUSTIFY_CENTER;
    nodes[root].align       = DTR_UI_FLEX_ALIGN_END;
    nodes[label].align_self = DTR_UI_FLEX_ALIGN_CENTER;
    DTR_ASSERT(prv_solve(0, 0, 100, 60));
    ASSERT_RECT(kid, 40, 40, 20, 10);
    ASSERT_RECT(label, 44, 26, 12, 7);

    // One inset leaves the other axis to justify or align
    nodes[kid].top = dtr_ui_flex_px(0);
    DTR_ASSERT(prv_solve(0, 0, 100, 60));
    ASSERT_RECT(kid, 40, 0, 20, 10);

    // In a column, justify runs down and align runs across
    nodes[root].dir = DTR_UI_FLEX_COL;
    nodes[kid].top  = dtr_ui_flex_auto();
    DTR_ASSERT(prv_solve(0, 0, 100, 60));
    ASSERT_RECT(kid, 70, 25, 20, 10);
    DTR_PASS();
}

static void test_absolute_ignored_by_auto_parent(void)
{
    int32_t root;
    int32_t box;
    int32_t flow;
    int32_t huge;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align = DTR_UI_FLEX_ALIGN_START;
    box               = prv_add(root);
    flow              = prv_add_sized(box, 30, 20);
    huge              = prv_add_absolute(box, 500, 400);
    DTR_ASSERT(prv_solve(0, 0, 200, 100));
    ASSERT_RECT(box, 0, 0, 30, 20);
    ASSERT_RECT(flow, 0, 0, 30, 20);
    ASSERT_RECT(huge, 0, 0, 500, 400);
    DTR_PASS();
}

static void test_absolute_lays_out_children(void)
{
    int32_t root;
    int32_t panel;
    int32_t fixed;
    int32_t rest;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    panel             = prv_add_absolute(root, 50, 20);
    nodes[panel].left = dtr_ui_flex_px(10);
    nodes[panel].top  = dtr_ui_flex_px(10);
    fixed             = prv_add_sized(panel, 15, SIZE_AUTO);
    rest              = prv_add(panel);
    nodes[rest].grow  = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(fixed, 10, 10, 15, 20);
    ASSERT_RECT(rest, 25, 10, 35, 20);
    DTR_PASS();
}

static void test_absolute_respects_limits(void)
{
    int32_t root;
    int32_t capped;
    int32_t floored;

    prv_reset();
    root                  = prv_add(DTR_UI_FLEX_NONE);
    capped                = prv_add_absolute(root, SIZE_AUTO, 5);
    nodes[capped].left    = dtr_ui_flex_px(0);
    nodes[capped].right   = dtr_ui_flex_px(0);
    nodes[capped].max_w   = dtr_ui_flex_px(40);
    floored               = prv_add_absolute(root, SIZE_AUTO, 5);
    nodes[floored].right  = dtr_ui_flex_px(0);
    nodes[floored].min_w  = dtr_ui_flex_percent(20.0f);
    nodes[floored].bottom = dtr_ui_flex_px(0);
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(capped, 0, 0, 40, 5);
    ASSERT_RECT(floored, 80, 45, 20, 5);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Relative insets
// ------------------------------------------------------------------

static void test_relative_insets_shift(void)
{
    int32_t root;
    int32_t nudged;
    int32_t inside;
    int32_t still;
    int32_t pulled;
    int32_t pushed;

    prv_reset();
    root                 = prv_add(DTR_UI_FLEX_NONE);
    nudged               = prv_add_sized(root, 20, SIZE_AUTO);
    nodes[nudged].left   = dtr_ui_flex_px(5);
    nodes[nudged].top    = dtr_ui_flex_px(3);
    nodes[nudged].right  = dtr_ui_flex_px(99);
    inside               = prv_add(nudged);
    nodes[inside].grow   = 1.0f;
    still                = prv_add_sized(root, 20, SIZE_AUTO);
    pulled               = prv_add_sized(root, 20, SIZE_AUTO);
    nodes[pulled].right  = dtr_ui_flex_px(4);
    nodes[pulled].bottom = dtr_ui_flex_px(2);
    pushed               = prv_add_sized(root, 10, SIZE_AUTO);
    nodes[pushed].left   = dtr_ui_flex_percent(50.0f);
    nodes[pushed].top    = dtr_ui_flex_percent(-10.0f);
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    // The node moves with its children; its siblings stay where they were
    ASSERT_RECT(nudged, 5, 3, 20, 50);
    ASSERT_RECT(inside, 5, 3, 20, 50);
    ASSERT_RECT(still, 20, 0, 20, 50);
    ASSERT_RECT(pulled, 36, -2, 20, 50);
    ASSERT_RECT(pushed, 110, -5, 10, 50);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Hidden
// ------------------------------------------------------------------

static void test_hidden_takes_no_space(void)
{
    int32_t root;
    int32_t first;
    int32_t gone;
    int32_t inside;
    int32_t overlay;
    int32_t rest;

    prv_reset();
    root                  = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].gap       = 10;
    first                 = prv_add_sized(root, 20, SIZE_AUTO);
    gone                  = prv_add_sized(root, 30, SIZE_AUTO);
    nodes[gone].hidden    = true;
    inside                = prv_add_sized(gone, 15, 15);
    overlay               = prv_add_absolute(root, 40, 40);
    nodes[overlay].left   = dtr_ui_flex_px(7);
    nodes[overlay].hidden = true;
    rest                  = prv_add(root);
    nodes[rest].grow      = 1.0f;
    DTR_ASSERT(prv_solve(5, 6, 100, 10));
    ASSERT_RECT(first, 5, 6, 20, 10);
    ASSERT_RECT(rest, 35, 6, 70, 10);
    // Hidden nodes and everything below them collapse onto the parent's corner
    ASSERT_RECT(gone, 5, 6, 0, 0);
    ASSERT_RECT(inside, 5, 6, 0, 0);
    ASSERT_RECT(overlay, 5, 6, 0, 0);

    // Showing it again restores the layout
    nodes[gone].hidden = false;
    DTR_ASSERT(prv_solve(5, 6, 100, 10));
    ASSERT_RECT(gone, 35, 6, 30, 10);
    ASSERT_RECT(inside, 35, 6, 15, 15);
    ASSERT_RECT(rest, 75, 6, 30, 10);
    DTR_PASS();
}

static void test_hidden_ignored_by_parent(void)
{
    int32_t root;
    int32_t box;
    int32_t shown;
    int32_t gone;
    int32_t last;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir    = DTR_UI_FLEX_COL;
    nodes[root].align  = DTR_UI_FLEX_ALIGN_START;
    box                = prv_add(root);
    nodes[box].justify = DTR_UI_FLEX_JUSTIFY_BETWEEN;
    nodes[box].min_w   = dtr_ui_flex_px(60);
    shown              = prv_add_sized(box, 10, 5);
    gone               = prv_add_sized(box, 50, 50);
    nodes[gone].hidden = true;
    last               = prv_add_sized(box, 10, 5);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    // Neither the box's height nor its spacing counts the hidden child
    ASSERT_RECT(box, 0, 0, 60, 5);
    ASSERT_RECT(shown, 0, 0, 10, 5);
    ASSERT_RECT(last, 50, 0, 10, 5);
    DTR_PASS();
}

static void test_hidden_root(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].hidden = true;
    kid                = prv_add_sized(root, 20, 20);
    DTR_ASSERT(prv_solve(3, 4, 100, 50));
    ASSERT_RECT(root, 3, 4, 0, 0);
    ASSERT_RECT(kid, 3, 4, 0, 0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Reverse directions
// ------------------------------------------------------------------

static void test_row_reverse(void)
{
    int32_t root;
    int32_t first;
    int32_t second;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_ROW_REVERSE;
    first           = prv_add_sized(root, 20, SIZE_AUTO);
    second          = prv_add_sized(root, 30, SIZE_AUTO);
    DTR_ASSERT(prv_solve(10, 0, 100, 10));
    ASSERT_RECT(first, 90, 0, 20, 10);
    ASSERT_RECT(second, 60, 0, 30, 10);
    DTR_PASS();
}

static void test_col_reverse(void)
{
    int32_t root;
    int32_t first;
    int32_t second;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL_REVERSE;
    first           = prv_add_sized(root, SIZE_AUTO, 20);
    second          = prv_add_sized(root, 8, 30);
    DTR_ASSERT(prv_solve(0, 0, 10, 100));
    ASSERT_RECT(first, 0, 80, 10, 20);
    ASSERT_RECT(second, 0, 50, 8, 30);
    DTR_PASS();
}

static void test_reverse_justify_padding_gap(void)
{
    int32_t root;
    int32_t first;
    int32_t second;

    prv_reset();
    root                  = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir       = DTR_UI_FLEX_ROW_REVERSE;
    nodes[root].pad_left  = 4;
    nodes[root].pad_right = 6;
    nodes[root].gap       = 2;
    first                 = prv_add_sized(root, 20, SIZE_AUTO);
    second                = prv_add_sized(root, 30, SIZE_AUTO);

    // Start is the right edge
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(first, 74, 0, 20, 10);
    ASSERT_RECT(second, 42, 0, 30, 10);

    nodes[root].justify = DTR_UI_FLEX_JUSTIFY_END;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(first, 36, 0, 20, 10);
    ASSERT_RECT(second, 4, 0, 30, 10);

    nodes[root].justify = DTR_UI_FLEX_JUSTIFY_BETWEEN;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(first, 74, 0, 20, 10);
    ASSERT_RECT(second, 4, 0, 30, 10);
    DTR_PASS();
}

static void test_reverse_grow_and_overflow(void)
{
    int32_t root;
    int32_t first;
    int32_t second;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir   = DTR_UI_FLEX_ROW_REVERSE;
    first             = prv_add(root);
    nodes[first].grow = 1.0f;
    second            = prv_add_sized(root, 30, SIZE_AUTO);
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(first, 30, 0, 70, 10);
    ASSERT_RECT(second, 0, 0, 30, 10);

    // Children that do not fit spill past the left edge
    prv_reset();
    root                 = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir      = DTR_UI_FLEX_ROW_REVERSE;
    first                = prv_add_sized(root, 40, SIZE_AUTO);
    nodes[first].shrink  = 0.0f;
    second               = prv_add_sized(root, 40, SIZE_AUTO);
    nodes[second].shrink = 0.0f;
    DTR_ASSERT(prv_solve(0, 0, 50, 10));
    ASSERT_RECT(first, 10, 0, 40, 10);
    ASSERT_RECT(second, -30, 0, 40, 10);
    DTR_PASS();
}

static void test_reverse_absolute_without_insets(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_ROW_REVERSE;
    kid             = prv_add_absolute(root, 20, 5);
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(kid, 80, 0, 20, 5);

    nodes[root].dir = DTR_UI_FLEX_COL_REVERSE;
    DTR_ASSERT(prv_solve(0, 0, 100, 10));
    ASSERT_RECT(kid, 0, 5, 20, 5);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Wrapping
// ------------------------------------------------------------------

// Append a wrapping row whose lines are packed at the top
static int32_t prv_add_wrap(int32_t parent)
{
    int32_t idx;

    idx                      = prv_add(parent);
    nodes[idx].wrap          = true;
    nodes[idx].align_content = DTR_UI_FLEX_CONTENT_START;
    return idx;
}

// Append `count` children of the same size; returns the first one's index
static int32_t prv_add_boxes(int32_t parent, int32_t count, int32_t width, int32_t height)
{
    int32_t first;
    int32_t idx;

    first = node_count;
    for (idx = 0; idx < count; ++idx) {
        prv_add_sized(parent, width, height);
    }
    return first;
}

static void test_wrap_breaks_lines(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root = prv_add_wrap(DTR_UI_FLEX_NONE);
    kid  = prv_add_boxes(root, 5, 40, 10);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 40, 10);
    ASSERT_RECT(kid + 1, 40, 0, 40, 10);
    ASSERT_RECT(kid + 2, 0, 10, 40, 10);
    ASSERT_RECT(kid + 3, 40, 10, 40, 10);
    ASSERT_RECT(kid + 4, 0, 20, 40, 10);

    // Without wrap the same children share one line and shrink
    nodes[root].wrap = false;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 20, 10);
    ASSERT_RECT(kid + 4, 80, 0, 20, 10);
    DTR_PASS();
}

static void test_wrap_counts_gaps(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root                 = prv_add_wrap(DTR_UI_FLEX_NONE);
    nodes[root].gap      = 10;
    nodes[root].line_gap = 5;
    kid                  = prv_add_boxes(root, 3, 45, 10);

    // 45 + 10 + 45 fits in 100 exactly
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 45, 10);
    ASSERT_RECT(kid + 1, 55, 0, 45, 10);
    ASSERT_RECT(kid + 2, 0, 15, 45, 10);

    // One pixel less and the second child no longer fits
    DTR_ASSERT(prv_solve(0, 0, 99, 100));
    ASSERT_RECT(kid, 0, 0, 45, 10);
    ASSERT_RECT(kid + 1, 0, 15, 45, 10);
    ASSERT_RECT(kid + 2, 0, 30, 45, 10);
    DTR_PASS();
}

static void test_line_gap_needs_wrap(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root                 = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].line_gap = 50;
    kid                  = prv_add_boxes(root, 2, 40, SIZE_AUTO);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 40, 100);
    ASSERT_RECT(kid + 1, 40, 0, 40, 100);
    DTR_PASS();
}

static void test_wrap_grows_each_line(void)
{
    int32_t root;
    int32_t kid;
    int32_t idx;

    prv_reset();
    root = prv_add_wrap(DTR_UI_FLEX_NONE);
    kid  = prv_add_boxes(root, 3, 40, 10);
    for (idx = 0; idx < 3; ++idx) {
        nodes[kid + idx].grow = 1.0f;
    }
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 50, 10);
    ASSERT_RECT(kid + 1, 50, 0, 50, 10);
    ASSERT_RECT(kid + 2, 0, 10, 100, 10);
    DTR_PASS();
}

static void test_wrap_oversized_child(void)
{
    int32_t root;
    int32_t wide;
    int32_t next;

    prv_reset();
    root = prv_add_wrap(DTR_UI_FLEX_NONE);
    wide = prv_add_sized(root, 150, 10);
    next = prv_add_sized(root, 30, 10);

    // Alone on its line, it shrinks to fit
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(wide, 0, 0, 100, 10);
    ASSERT_RECT(next, 0, 10, 30, 10);

    nodes[wide].shrink = 0.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(wide, 0, 0, 150, 10);
    ASSERT_RECT(next, 0, 10, 30, 10);
    DTR_PASS();
}

static void test_wrap_justifies_each_line(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root                = prv_add_wrap(DTR_UI_FLEX_NONE);
    nodes[root].justify = DTR_UI_FLEX_JUSTIFY_END;
    kid                 = prv_add_boxes(root, 3, 40, 10);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 20, 0, 40, 10);
    ASSERT_RECT(kid + 1, 60, 0, 40, 10);
    ASSERT_RECT(kid + 2, 60, 10, 40, 10);
    DTR_PASS();
}

static void test_wrap_line_is_as_tall_as_its_tallest(void)
{
    int32_t root;
    int32_t low;
    int32_t tall;
    int32_t mid;
    int32_t fill;

    prv_reset();
    root              = prv_add_wrap(DTR_UI_FLEX_NONE);
    nodes[root].align = DTR_UI_FLEX_ALIGN_CENTER;
    low               = prv_add_sized(root, 60, 10);
    tall              = prv_add_sized(root, 40, 30);
    mid               = prv_add_sized(root, 60, 20);
    fill              = prv_add_sized(root, 20, SIZE_AUTO);

    nodes[fill].content_h  = 5;
    nodes[fill].align_self = DTR_UI_FLEX_ALIGN_STRETCH;

    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    // Line 1 is 30 high: the low child is centred in it
    ASSERT_RECT(low, 0, 10, 60, 10);
    ASSERT_RECT(tall, 60, 0, 40, 30);
    // Line 2 is 20 high: the auto-height child stretches to it
    ASSERT_RECT(mid, 0, 30, 60, 20);
    ASSERT_RECT(fill, 60, 30, 20, 20);
    DTR_PASS();
}

static void test_wrap_skips_absolute_and_hidden(void)
{
    int32_t root;
    int32_t first;
    int32_t gone;
    int32_t second;
    int32_t third;

    prv_reset();
    root  = prv_add_wrap(DTR_UI_FLEX_NONE);
    first = prv_add_sized(root, 40, 10);
    prv_add_absolute(root, 40, 10);
    gone               = prv_add_sized(root, 40, 10);
    nodes[gone].hidden = true;
    second             = prv_add_sized(root, 40, 10);
    third              = prv_add_sized(root, 40, 10);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(first, 0, 0, 40, 10);
    ASSERT_RECT(second, 40, 0, 40, 10);
    ASSERT_RECT(third, 0, 10, 40, 10);
    DTR_PASS();
}

static void test_wrap_percent_basis(void)
{
    int32_t root;
    int32_t kid;
    int32_t idx;

    prv_reset();
    root = prv_add_wrap(DTR_UI_FLEX_NONE);
    kid  = prv_add_boxes(root, 3, SIZE_AUTO, 10);
    for (idx = 0; idx < 3; ++idx) {
        nodes[kid + idx].basis = dtr_ui_flex_percent(50.0f);
    }
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 50, 10);
    ASSERT_RECT(kid + 1, 50, 0, 50, 10);
    ASSERT_RECT(kid + 2, 0, 10, 50, 10);
    DTR_PASS();
}

static void test_wrap_reverse(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root            = prv_add_wrap(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_ROW_REVERSE;
    kid             = prv_add_boxes(root, 3, 40, 10);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 60, 0, 40, 10);
    ASSERT_RECT(kid + 1, 20, 0, 40, 10);
    ASSERT_RECT(kid + 2, 60, 10, 40, 10);
    DTR_PASS();
}

static void test_col_wrap(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root            = prv_add_wrap(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    kid             = prv_add_boxes(root, 5, 20, 20);
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(kid, 0, 0, 20, 20);
    ASSERT_RECT(kid + 1, 0, 20, 20, 20);
    ASSERT_RECT(kid + 2, 20, 0, 20, 20);
    ASSERT_RECT(kid + 3, 20, 20, 20, 20);
    ASSERT_RECT(kid + 4, 40, 0, 20, 20);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Content alignment
// ------------------------------------------------------------------

// Two lines of 10 pixels each; returns the first child's index
static int32_t prv_two_lines(uint8_t align_content)
{
    int32_t root;

    prv_reset();
    root                      = prv_add_wrap(DTR_UI_FLEX_NONE);
    nodes[root].align_content = align_content;
    return prv_add_boxes(root, 2, 60, 10);
}

static void test_align_content_modes(void)
{
    int32_t kid;

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_START);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 60, 10);
    ASSERT_RECT(kid + 1, 0, 10, 60, 10);

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_CENTER);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 40, 60, 10);
    ASSERT_RECT(kid + 1, 0, 50, 60, 10);

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_END);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 80, 60, 10);
    ASSERT_RECT(kid + 1, 0, 90, 60, 10);

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_BETWEEN);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 60, 10);
    ASSERT_RECT(kid + 1, 0, 90, 60, 10);

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_AROUND);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 20, 60, 10);
    ASSERT_RECT(kid + 1, 0, 70, 60, 10);

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_EVENLY);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 26, 60, 10);
    ASSERT_RECT(kid + 1, 0, 63, 60, 10);
    DTR_PASS();
}

static void test_align_content_stretch(void)
{
    int32_t root;
    int32_t kid;
    int32_t idx;

    // The default: three lines share 70 free pixels as 23, 23 and 24
    prv_reset();
    root             = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].wrap = true;
    kid              = prv_add_boxes(root, 5, 40, SIZE_AUTO);
    for (idx = 0; idx < 5; ++idx) {
        nodes[kid + idx].content_h = 10;
    }
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 40, 33);
    ASSERT_RECT(kid + 1, 40, 0, 40, 33);
    ASSERT_RECT(kid + 2, 0, 33, 40, 33);
    ASSERT_RECT(kid + 3, 40, 33, 40, 33);
    ASSERT_RECT(kid + 4, 0, 66, 40, 34);

    // A child with its own height keeps it and sits at the top of its line
    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_STRETCH);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 60, 10);
    ASSERT_RECT(kid + 1, 0, 50, 60, 10);
    DTR_PASS();
}

static void test_align_content_overflow(void)
{
    int32_t kid;

    // The lines need 20 pixels and there are 15
    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_STRETCH);
    DTR_ASSERT(prv_solve(0, 0, 100, 15));
    ASSERT_RECT(kid, 0, 0, 60, 10);
    ASSERT_RECT(kid + 1, 0, 10, 60, 10);

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_BETWEEN);
    DTR_ASSERT(prv_solve(0, 0, 100, 15));
    ASSERT_RECT(kid, 0, 0, 60, 10);
    ASSERT_RECT(kid + 1, 0, 10, 60, 10);

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_CENTER);
    DTR_ASSERT(prv_solve(0, 0, 100, 15));
    ASSERT_RECT(kid, 0, -2, 60, 10);
    ASSERT_RECT(kid + 1, 0, 8, 60, 10);

    kid = prv_two_lines(DTR_UI_FLEX_CONTENT_END);
    DTR_ASSERT(prv_solve(0, 0, 100, 15));
    ASSERT_RECT(kid, 0, -5, 60, 10);
    ASSERT_RECT(kid + 1, 0, 5, 60, 10);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Sizes that follow from wrapping
// ------------------------------------------------------------------

static void test_wrap_sizes_auto_parent(void)
{
    int32_t root;
    int32_t flow;
    int32_t kid;
    int32_t below;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    flow            = prv_add(root);
    kid             = prv_add_boxes(flow, 5, 40, 10);
    below           = prv_add_sized(root, SIZE_AUTO, 20);

    nodes[flow].wrap = true;
    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    // Three lines of 10: the node is 30 high and its sibling follows it
    ASSERT_RECT(flow, 0, 0, 100, 30);
    ASSERT_RECT(kid + 4, 0, 20, 40, 10);
    ASSERT_RECT(below, 0, 30, 100, 20);
    DTR_PASS();
}

static void test_wrap_nested_sizes_settle(void)
{
    int32_t root;
    int32_t outer;
    int32_t inner_a;
    int32_t inner_b;
    int32_t below;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    outer           = prv_add(root);
    inner_a         = prv_add_sized(outer, 60, SIZE_AUTO);
    prv_add_boxes(inner_a, 3, 30, 10);
    inner_b = prv_add_sized(outer, 60, SIZE_AUTO);
    prv_add_boxes(inner_b, 3, 30, 10);
    below = prv_add_sized(root, SIZE_AUTO, 20);

    nodes[outer].wrap   = true;
    nodes[inner_a].wrap = true;
    nodes[inner_b].wrap = true;
    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    // Each inner node has two lines; the outer node stacks the two of them
    ASSERT_RECT(inner_a, 0, 0, 60, 20);
    ASSERT_RECT(inner_b, 0, 20, 60, 20);
    ASSERT_RECT(outer, 0, 0, 100, 40);
    ASSERT_RECT(below, 0, 40, 100, 20);
    DTR_PASS();
}

static void test_col_wrap_sizes_auto_parent(void)
{
    int32_t root;
    int32_t flow;
    int32_t next;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    flow = prv_add(root);
    prv_add_boxes(flow, 5, 20, 20);
    next = prv_add_sized(root, 10, SIZE_AUTO);

    nodes[flow].dir  = DTR_UI_FLEX_COL;
    nodes[flow].wrap = true;
    DTR_ASSERT(prv_solve(0, 0, 200, 50));
    // Three columns of 20
    ASSERT_RECT(flow, 0, 0, 60, 50);
    ASSERT_RECT(next, 60, 0, 10, 50);
    DTR_PASS();
}

static void test_wrap_fits_parent_when_not_stretched(void)
{
    int32_t root;
    int32_t flow;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir   = DTR_UI_FLEX_COL;
    nodes[root].align = DTR_UI_FLEX_ALIGN_START;
    flow              = prv_add(root);
    prv_add_boxes(flow, 5, 40, 10);

    // On one line the children need 200 pixels, and they overflow
    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    ASSERT_RECT(flow, 0, 0, 200, 10);

    // A wrapping node takes the 100 on offer instead
    nodes[flow].wrap = true;
    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    ASSERT_RECT(flow, 0, 0, 100, 30);

    // With room to spare it stays as small as its content
    DTR_ASSERT(prv_solve(0, 0, 500, 200));
    ASSERT_RECT(flow, 0, 0, 200, 10);
    DTR_PASS();
}

static void test_wrap_percent_child_does_not_size_parent(void)
{
    int32_t root;
    int32_t flow;
    int32_t kid;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    flow            = prv_add(root);
    kid             = prv_add_sized(flow, 40, SIZE_AUTO);

    nodes[flow].wrap     = true;
    nodes[kid].content_h = 10;
    nodes[kid].height    = dtr_ui_flex_percent(200.0f);

    // The parent sizes to the child's content; the child then takes 200% of that
    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    ASSERT_RECT(flow, 0, 0, 100, 10);
    ASSERT_RECT(kid, 0, 0, 40, 20);
    DTR_PASS();
}

static void test_wrap_settles_at_full_depth(void)
{
    int32_t root;
    int32_t node;
    int32_t level;
    int32_t below;

    // A chain of wrapping nodes as deep as a tree may be, each sizing to the
    // next, with two lines of boxes at the bottom
    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    node            = root;
    for (level = 2; level < DTR_UI_FLEX_MAX_DEPTH; ++level) {
        node             = prv_add(node);
        nodes[node].wrap = true;
    }
    prv_add_boxes(node, 2, 60, 10);
    below = prv_add_sized(root, SIZE_AUTO, 5);

    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    ASSERT_RECT(node, 0, 0, 100, 20);
    ASSERT_RECT(root + 1, 0, 0, 100, 20);
    ASSERT_RECT(below, 0, 20, 100, 5);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Measured leaves
// ------------------------------------------------------------------

#define TEXT_LINE_H 6

// Width of each measured leaf's text when it is all on one line
static int32_t text_px[MAX_TEST_NODES];
static int32_t measure_calls;

// Height of text_px[index] pixels of text broken into lines of `width`
static int32_t prv_measure_text(void *user, int32_t index, int32_t width)
{
    (void)user;
    ++measure_calls;
    if (width < 1) {
        width = 1;
    }
    return (text_px[index] + width - 1) / width * TEXT_LINE_H;
}

// Append a leaf holding `width` pixels of wrapping text
static int32_t prv_add_text(int32_t parent, int32_t width)
{
    int32_t idx;

    idx                  = prv_add(parent);
    nodes[idx].content_w = width;
    nodes[idx].content_h = TEXT_LINE_H;
    nodes[idx].measure   = true;
    text_px[idx]         = width;
    return idx;
}

static bool prv_solve_text(int32_t width, int32_t height)
{
    measure_calls = 0;
    return dtr_ui_flex_solve_measured(
        nodes, node_count, dtr_ui_rect(0, 0, width, height), prv_measure_text, NULL);
}

static void test_measure_height_follows_width(void)
{
    int32_t root;
    int32_t text;
    int32_t below;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    text            = prv_add_text(root, 250);
    below           = prv_add_sized(root, SIZE_AUTO, 20);

    // 250 pixels of text in a width of 100 take three lines
    DTR_ASSERT(prv_solve_text(100, 200));
    ASSERT_RECT(text, 0, 0, 100, 18);
    ASSERT_RECT(below, 0, 18, 100, 20);
    // The width did not change in the second pass, so it was measured once
    DTR_ASSERT_EQ_INT(measure_calls, 1);

    // Wide enough for one line
    DTR_ASSERT(prv_solve_text(300, 200));
    ASSERT_RECT(text, 0, 0, 300, 6);
    ASSERT_RECT(below, 0, 6, 300, 20);
    DTR_PASS();
}

static void test_measure_without_callback(void)
{
    int32_t root;
    int32_t text;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    text            = prv_add_text(root, 250);
    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    ASSERT_RECT(text, 0, 0, 100, 6);
    DTR_ASSERT(
        dtr_ui_flex_solve_measured(nodes, node_count, dtr_ui_rect(0, 0, 100, 200), NULL, NULL));
    ASSERT_RECT(text, 0, 0, 100, 6);
    DTR_PASS();
}

static void test_measure_in_row(void)
{
    int32_t root;
    int32_t icon;
    int32_t text;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align  = DTR_UI_FLEX_ALIGN_START;
    icon               = prv_add_sized(root, 20, 20);
    nodes[icon].shrink = 0.0f;
    text               = prv_add_text(root, 250);

    // The text shrinks to the 80 pixels left over: four lines
    DTR_ASSERT(prv_solve_text(100, 50));
    ASSERT_RECT(icon, 0, 0, 20, 20);
    ASSERT_RECT(text, 20, 0, 80, 24);
    DTR_PASS();
}

static void test_measure_sizes_auto_parent(void)
{
    int32_t root;
    int32_t box;
    int32_t text;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    box  = prv_add_absolute(root, SIZE_AUTO, SIZE_AUTO);
    text = prv_add_text(box, 250);
    prv_pad_all(box, 10);
    nodes[box].left  = dtr_ui_flex_px(5);
    nodes[box].top   = dtr_ui_flex_px(5);
    nodes[box].max_w = dtr_ui_flex_px(120);

    // A box of at most 120 pixels: the text gets 100 and needs three lines
    DTR_ASSERT(prv_solve_text(200, 200));
    ASSERT_RECT(box, 5, 5, 120, 38);
    ASSERT_RECT(text, 15, 15, 100, 18);
    DTR_PASS();
}

static void test_measure_fits_parent_when_not_stretched(void)
{
    int32_t root;
    int32_t long_text;
    int32_t short_text;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir   = DTR_UI_FLEX_COL;
    nodes[root].align = DTR_UI_FLEX_ALIGN_START;
    long_text         = prv_add_text(root, 250);
    short_text        = prv_add_text(root, 40);
    DTR_ASSERT(prv_solve_text(100, 200));
    ASSERT_RECT(long_text, 0, 0, 100, 18);
    ASSERT_RECT(short_text, 0, 18, 40, 6);
    DTR_PASS();
}

static void test_measure_absolute_stays_inside(void)
{
    int32_t root;
    int32_t text;

    prv_reset();
    root                 = prv_add(DTR_UI_FLEX_NONE);
    text                 = prv_add_text(root, 250);
    nodes[text].position = DTR_UI_FLEX_POSITION_ABSOLUTE;

    // With no inset the parent's width is the limit
    DTR_ASSERT(prv_solve_text(100, 100));
    ASSERT_RECT(text, 0, 0, 100, 18);

    // An inset leaves 70 pixels: four lines
    nodes[text].left = dtr_ui_flex_px(30);
    DTR_ASSERT(prv_solve_text(100, 100));
    ASSERT_RECT(text, 30, 0, 70, 24);
    DTR_PASS();
}

static void test_measure_padding_and_fixed_height(void)
{
    int32_t root;
    int32_t text;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    text            = prv_add_text(root, 250);
    prv_pad_all(text, 10);

    // The text is measured at the width inside the padding: 80, four lines
    DTR_ASSERT(prv_solve_text(100, 200));
    ASSERT_RECT(text, 0, 0, 100, 44);

    // An explicit height wins
    nodes[text].height = dtr_ui_flex_px(30);
    DTR_ASSERT(prv_solve_text(100, 200));
    ASSERT_RECT(text, 0, 0, 100, 30);
    DTR_PASS();
}

static void test_measure_in_wrapping_line(void)
{
    int32_t root;
    int32_t text;
    int32_t box;

    prv_reset();
    root = prv_add_wrap(DTR_UI_FLEX_NONE);
    text = prv_add_text(root, 250);
    box  = prv_add_sized(root, 30, 10);

    // The text has a line to itself, which grows to its three lines
    DTR_ASSERT(prv_solve_text(100, 100));
    ASSERT_RECT(text, 0, 0, 100, 18);
    ASSERT_RECT(box, 0, 18, 30, 10);
    DTR_PASS();
}

static void test_measure_ignored_on_containers(void)
{
    int32_t root;
    int32_t box;
    int32_t kid;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    box             = prv_add_text(root, 250);
    kid             = prv_add_sized(box, 10, 10);
    DTR_ASSERT(prv_solve_text(100, 200));
    ASSERT_RECT(box, 0, 0, 100, 10);
    ASSERT_RECT(kid, 0, 0, 10, 10);
    DTR_ASSERT_EQ_INT(measure_calls, 0);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Snapping
// ------------------------------------------------------------------

static void prv_snap_both(int32_t idx, int32_t cell)
{
    nodes[idx].snap_w = cell;
    nodes[idx].snap_h = cell;
}

static void test_snap_rounds_down(void)
{
    int32_t root;
    int32_t kid;

    // Grown to 100 and stretched to 100, then down to 12 cells of 8
    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    kid             = prv_add(root);
    nodes[kid].grow = 1.0f;
    prv_snap_both(kid, 8);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 96, 96);

    // One axis only
    nodes[kid].snap_h = 0;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 96, 100);

    // The cells are counted inside the padding
    prv_snap_both(kid, 8);
    prv_pad_all(kid, 3);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 94, 94);
    DTR_PASS();
}

static void test_snap_explicit_size_and_minimum(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align = DTR_UI_FLEX_ALIGN_START;
    kid               = prv_add_sized(root, 30, 30);
    prv_snap_both(kid, 8);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 24, 24);

    // A minimum wins over the cell size
    nodes[kid].min_w = dtr_ui_flex_px(28);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 28, 24);

    // Smaller than one cell: nothing is left
    nodes[kid].min_w  = dtr_ui_flex_auto();
    nodes[kid].width  = dtr_ui_flex_px(5);
    nodes[kid].height = dtr_ui_flex_px(5);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 0, 0);
    DTR_PASS();
}

static void test_snap_gives_remainder_to_siblings(void)
{
    int32_t root;
    int32_t grid;
    int32_t rest;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    grid               = prv_add(root);
    rest               = prv_add(root);
    nodes[grid].grow   = 1.0f;
    nodes[rest].grow   = 1.0f;
    nodes[grid].snap_w = 8;

    // 50 each; the grid drops to 48 and its sibling takes the 2 pixels
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(grid, 0, 0, 48, 100);
    ASSERT_RECT(rest, 48, 0, 52, 100);
    DTR_PASS();
}

static void test_snap_when_shrinking(void)
{
    int32_t root;
    int32_t grid;
    int32_t rest;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    grid               = prv_add_sized(root, 80, SIZE_AUTO);
    rest               = prv_add_sized(root, 80, SIZE_AUTO);
    nodes[grid].snap_w = 16;

    // Both would shrink to 50; the grid goes on down to 48
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(grid, 0, 0, 48, 100);
    ASSERT_RECT(rest, 48, 0, 52, 100);
    DTR_PASS();
}

static void test_snap_absolute_and_auto_parent(void)
{
    int32_t root;
    int32_t over;
    int32_t box;
    int32_t kid;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir   = DTR_UI_FLEX_COL;
    nodes[root].align = DTR_UI_FLEX_ALIGN_START;
    over              = prv_add_absolute(root, SIZE_AUTO, 10);
    box               = prv_add(root);
    kid               = prv_add_sized(box, 30, 30);

    nodes[over].left  = dtr_ui_flex_px(0);
    nodes[over].right = dtr_ui_flex_px(0);
    prv_snap_both(over, 8);
    prv_snap_both(kid, 8);
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(over, 0, 0, 96, 8);
    // The parent sizes to the snapped child
    ASSERT_RECT(box, 0, 0, 24, 24);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Aspect ratio
// ------------------------------------------------------------------

static void test_aspect_from_one_size(void)
{
    int32_t root;
    int32_t wide;
    int32_t tall;
    int32_t both;
    int32_t half;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    wide = prv_add_sized(root, 40, SIZE_AUTO);
    tall = prv_add_sized(root, SIZE_AUTO, 40);
    both = prv_add_sized(root, 40, 40);
    half = prv_add(root);

    nodes[wide].aspect = 2.0f;
    nodes[tall].aspect = 2.0f;
    nodes[both].aspect = 2.0f;
    nodes[half].aspect = 1.0f;
    nodes[half].width  = dtr_ui_flex_percent(25.0f);
    DTR_ASSERT(prv_solve(0, 0, 400, 200));
    // The derived size is not stretched
    ASSERT_RECT(wide, 0, 0, 40, 20);
    ASSERT_RECT(tall, 40, 0, 80, 40);
    // With both sizes set the ratio has nothing to decide
    ASSERT_RECT(both, 120, 0, 40, 40);
    ASSERT_RECT(half, 160, 0, 100, 100);
    DTR_PASS();
}

static void test_aspect_follows_main_size(void)
{
    int32_t root;
    int32_t kid;

    // Two growing children of 100 each stay square
    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    kid  = prv_add_boxes(root, 2, SIZE_AUTO, SIZE_AUTO);

    nodes[kid].grow       = 1.0f;
    nodes[kid].aspect     = 1.0f;
    nodes[kid + 1].grow   = 1.0f;
    nodes[kid + 1].aspect = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 200, 150));
    ASSERT_RECT(kid, 0, 0, 100, 100);
    ASSERT_RECT(kid + 1, 100, 0, 100, 100);

    // A basis decides the main size, with or without growing
    nodes[kid].grow       = 0.0f;
    nodes[kid].basis      = dtr_ui_flex_px(50);
    nodes[kid].aspect     = 2.0f;
    nodes[kid + 1].aspect = 0.0f;
    DTR_ASSERT(prv_solve(0, 0, 200, 150));
    ASSERT_RECT(kid, 0, 0, 50, 25);
    ASSERT_RECT(kid + 1, 50, 0, 150, 150);
    DTR_PASS();
}

static void test_aspect_shrinks_in_proportion(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    kid  = prv_add_boxes(root, 2, SIZE_AUTO, SIZE_AUTO);

    nodes[kid].basis      = dtr_ui_flex_px(80);
    nodes[kid].aspect     = 1.0f;
    nodes[kid + 1].basis  = dtr_ui_flex_px(80);
    nodes[kid + 1].aspect = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 50, 50);
    ASSERT_RECT(kid + 1, 50, 0, 50, 50);
    DTR_PASS();
}

static void test_aspect_follows_stretched_size(void)
{
    int32_t root;
    int32_t kid;
    int32_t next;

    // Stretched to the column's width, as high as the ratio says
    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir   = DTR_UI_FLEX_COL;
    kid               = prv_add(root);
    next              = prv_add_sized(root, SIZE_AUTO, 10);
    nodes[kid].aspect = 2.0f;
    DTR_ASSERT(prv_solve(0, 0, 80, 300));
    ASSERT_RECT(kid, 0, 0, 80, 40);
    ASSERT_RECT(next, 0, 40, 80, 10);

    // Stretched to the row's height
    nodes[root].dir    = DTR_UI_FLEX_ROW;
    nodes[next].width  = dtr_ui_flex_px(10);
    nodes[next].height = dtr_ui_flex_auto();
    DTR_ASSERT(prv_solve(0, 0, 300, 60));
    ASSERT_RECT(kid, 0, 0, 120, 60);
    ASSERT_RECT(next, 120, 0, 10, 60);
    DTR_PASS();
}

static void test_aspect_from_content(void)
{
    int32_t root;
    int32_t box;
    int32_t kid;

    // Not stretched and no basis: the content width decides
    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir   = DTR_UI_FLEX_COL;
    nodes[root].align = DTR_UI_FLEX_ALIGN_START;
    box               = prv_add(root);
    kid               = prv_add(box);

    nodes[box].align     = DTR_UI_FLEX_ALIGN_START;
    nodes[kid].content_w = 30;
    nodes[kid].content_h = 4;
    nodes[kid].aspect    = 2.0f;
    DTR_ASSERT(prv_solve(0, 0, 200, 200));
    ASSERT_RECT(kid, 0, 0, 30, 15);
    // The parent sizes to it
    ASSERT_RECT(box, 0, 0, 30, 15);
    DTR_PASS();
}

static void test_aspect_in_wrapping_parent(void)
{
    int32_t root;
    int32_t kid;
    int32_t idx;

    prv_reset();
    root = prv_add_wrap(DTR_UI_FLEX_NONE);
    kid  = prv_add_boxes(root, 3, SIZE_AUTO, SIZE_AUTO);
    for (idx = 0; idx < 3; ++idx) {
        nodes[kid + idx].basis  = dtr_ui_flex_px(50);
        nodes[kid + idx].aspect = 1.0f;
    }
    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    ASSERT_RECT(kid, 0, 0, 50, 50);
    ASSERT_RECT(kid + 1, 50, 0, 50, 50);
    ASSERT_RECT(kid + 2, 0, 50, 50, 50);
    DTR_PASS();
}

static void test_aspect_respects_limits(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    kid               = prv_add_sized(root, 100, SIZE_AUTO);
    nodes[kid].aspect = 1.0f;
    nodes[kid].max_h  = dtr_ui_flex_px(60);
    DTR_ASSERT(prv_solve(0, 0, 200, 200));
    ASSERT_RECT(kid, 0, 0, 100, 60);
    DTR_PASS();
}

static void test_aspect_absolute(void)
{
    int32_t root;
    int32_t across;
    int32_t down;
    int32_t sized;

    prv_reset();
    root   = prv_add(DTR_UI_FLEX_NONE);
    across = prv_add_absolute(root, SIZE_AUTO, SIZE_AUTO);
    down   = prv_add_absolute(root, SIZE_AUTO, SIZE_AUTO);
    sized  = prv_add_absolute(root, 30, SIZE_AUTO);

    nodes[across].left   = dtr_ui_flex_px(10);
    nodes[across].right  = dtr_ui_flex_px(10);
    nodes[across].aspect = 2.0f;
    nodes[down].top      = dtr_ui_flex_px(0);
    nodes[down].bottom   = dtr_ui_flex_px(0);
    nodes[down].aspect   = 0.5f;
    nodes[sized].aspect  = 1.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(across, 10, 0, 80, 40);
    ASSERT_RECT(down, 0, 0, 50, 100);
    ASSERT_RECT(sized, 0, 0, 30, 30);
    DTR_PASS();
}

static void test_aspect_bad_values(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    kid  = prv_add_sized(root, 40, SIZE_AUTO);

    // Not a usable ratio: the node behaves as if it had none
    nodes[kid].aspect = (float)NAN;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 40, 100);
    nodes[kid].aspect = -2.0f;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 40, 100);

    // Extreme ratios are clamped
    nodes[kid].aspect = (float)INFINITY;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    DTR_ASSERT_NEAR(nodes[kid].aspect, DTR_UI_FLEX_MAX_ASPECT, 0.001);
    ASSERT_RECT(kid, 0, 0, 40, 0);
    nodes[kid].aspect = 1e-9f;
    DTR_ASSERT(prv_solve(0, 0, 100, 100));
    ASSERT_RECT(kid, 0, 0, 40, 40000);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Scroll areas and content size
// ------------------------------------------------------------------

#define ASSERT_EXTENT(idx, exp_w, exp_h)                                                           \
    do {                                                                                           \
        DTR_ASSERT_EQ_INT(nodes[(idx)].extent_w, (exp_w));                                         \
        DTR_ASSERT_EQ_INT(nodes[(idx)].extent_h, (exp_h));                                         \
    } while (0)

// A column 100 by 50 holding four rows of 20; returns the first row's index
static int32_t prv_list(bool scroll)
{
    int32_t root;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir    = DTR_UI_FLEX_COL;
    nodes[root].scroll = scroll;
    return prv_add_boxes(root, 4, SIZE_AUTO, 20);
}

static void test_scroll_keeps_child_sizes(void)
{
    int32_t kid;

    // Squeezed to fit
    kid = prv_list(false);
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(kid, 0, 0, 100, 13);
    ASSERT_RECT(kid + 3, 0, 38, 100, 12);
    ASSERT_EXTENT(0, 100, 50);

    // Left at 20 each, 30 pixels past the end
    kid = prv_list(true);
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(kid, 0, 0, 100, 20);
    ASSERT_RECT(kid + 1, 0, 20, 100, 20);
    ASSERT_RECT(kid + 3, 0, 60, 100, 20);
    ASSERT_EXTENT(0, 100, 80);
    DTR_PASS();
}

static void test_scroll_overflow_stays_after_start(void)
{
    int32_t kid;

    // Justify end would start 30 pixels above the top
    kid              = prv_list(true);
    nodes[0].justify = DTR_UI_FLEX_JUSTIFY_END;
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(kid, 0, 0, 100, 20);
    ASSERT_RECT(kid + 3, 0, 60, 100, 20);

    // With room to spare it works as usual
    DTR_ASSERT(prv_solve(0, 0, 100, 200));
    ASSERT_RECT(kid, 0, 120, 100, 20);

    // A reversed list keeps its order, last child at the top
    kid          = prv_list(true);
    nodes[0].dir = DTR_UI_FLEX_COL_REVERSE;
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(kid, 0, 60, 100, 20);
    ASSERT_RECT(kid + 3, 0, 0, 100, 20);
    ASSERT_EXTENT(0, 100, 80);
    DTR_PASS();
}

static void test_scroll_cross_overflow(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root              = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].align = DTR_UI_FLEX_ALIGN_CENTER;
    kid               = prv_add_sized(root, 30, 80);

    // Centred, the child sticks out 15 pixels at both ends
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(kid, 0, -15, 30, 80);
    ASSERT_EXTENT(root, 100, 80);

    nodes[root].scroll = true;
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_RECT(kid, 0, 0, 30, 80);
    ASSERT_EXTENT(root, 100, 80);
    DTR_PASS();
}

static void test_scroll_wrapped_lines(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root                      = prv_add_wrap(DTR_UI_FLEX_NONE);
    nodes[root].scroll        = true;
    nodes[root].align_content = DTR_UI_FLEX_CONTENT_END;
    nodes[root].line_gap      = 2;
    kid                       = prv_add_boxes(root, 4, 60, 10);
    DTR_ASSERT(prv_solve(0, 0, 100, 25));
    ASSERT_RECT(kid, 0, 0, 60, 10);
    ASSERT_RECT(kid + 3, 0, 36, 60, 10);
    ASSERT_EXTENT(root, 100, 46);
    DTR_PASS();
}

static void test_extent_counts_padding_and_gaps(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root               = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir    = DTR_UI_FLEX_COL;
    nodes[root].scroll = true;
    nodes[root].gap    = 2;
    prv_pad_all(root, 5);
    kid = prv_add_boxes(root, 2, SIZE_AUTO, 20);
    DTR_ASSERT(prv_solve(0, 0, 100, 30));
    // 5 + 20 + 2 + 20 + 5
    ASSERT_EXTENT(root, 100, 52);
    // Content that fits needs no more than the node has
    ASSERT_EXTENT(kid, 90, 20);
    DTR_PASS();
}

static void test_extent_of_row_overflow(void)
{
    int32_t root;
    int32_t kid;
    int32_t idx;

    // Reported for any node, not only scroll areas
    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);
    kid  = prv_add_boxes(root, 3, 60, SIZE_AUTO);
    for (idx = 0; idx < 3; ++idx) {
        nodes[kid + idx].shrink = 0.0f;
    }
    DTR_ASSERT(prv_solve(0, 0, 100, 50));
    ASSERT_EXTENT(root, 180, 50);
    DTR_PASS();
}

static void test_extent_of_leaves(void)
{
    int32_t root;
    int32_t label;
    int32_t text;
    int32_t gone;
    int32_t over;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir = DTR_UI_FLEX_COL;
    label           = prv_add_sized(root, 20, 10);
    text            = prv_add_text(root, 250);
    gone            = prv_add_sized(root, 20, 10);
    over            = prv_add_absolute(root, 300, 300);

    nodes[label].content_w = 50;
    nodes[label].content_h = 30;
    nodes[label].pad_left  = 2;
    nodes[text].height     = dtr_ui_flex_px(10);
    nodes[gone].hidden     = true;
    DTR_ASSERT(prv_solve_text(100, 100));
    // Content larger than the leaf it is in
    ASSERT_EXTENT(label, 52, 30);
    // Three lines of text in a node one line high
    ASSERT_RECT(text, 0, 10, 100, 10);
    ASSERT_EXTENT(text, 250, 18);
    ASSERT_EXTENT(gone, 0, 0);
    // Absolute children are not part of the content
    ASSERT_EXTENT(over, 300, 300);
    ASSERT_EXTENT(root, 100, 100);
    DTR_PASS();
}

// ------------------------------------------------------------------
// Robustness
// ------------------------------------------------------------------

static void test_zero_size_root(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root            = prv_add(DTR_UI_FLEX_NONE);
    kid             = prv_add(root);
    nodes[kid].grow = 1.0f;
    DTR_ASSERT(prv_solve(3, 4, 0, 0));
    ASSERT_RECT(kid, 3, 4, 0, 0);
    DTR_PASS();
}

static void test_out_of_range_inputs_are_clamped(void)
{
    int32_t root;
    int32_t kid;

    prv_reset();
    root                      = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir           = 200;
    nodes[root].justify       = 200;
    nodes[root].align         = 200;
    nodes[root].gap           = INT32_MAX;
    nodes[root].wrap          = true;
    nodes[root].line_gap      = INT32_MIN;
    nodes[root].snap_w        = INT32_MIN;
    nodes[root].snap_h        = INT32_MAX;
    nodes[root].align_content = 200;
    kid                       = prv_add_sized(root, INT32_MAX, INT32_MIN);
    nodes[kid].grow           = (float)NAN;
    nodes[kid].shrink         = (float)INFINITY;
    nodes[kid].min_w          = dtr_ui_flex_px(INT32_MIN);
    nodes[kid].pad_left       = INT32_MAX;
    prv_add_sized(root, INT32_MAX, INT32_MAX);
    DTR_ASSERT(prv_solve(INT32_MIN, INT32_MAX, INT32_MAX, INT32_MIN));
    DTR_ASSERT_EQ_INT(nodes[root].rect.pos_x, -DTR_UI_FLEX_MAX_POS);
    DTR_ASSERT_EQ_INT(nodes[root].rect.pos_y, DTR_UI_FLEX_MAX_POS);
    DTR_ASSERT_EQ_INT(nodes[root].rect.width, DTR_UI_FLEX_MAX_SIZE);
    DTR_ASSERT_EQ_INT(nodes[root].rect.height, 0);
    DTR_ASSERT(nodes[kid].rect.width >= 0);
    DTR_ASSERT(nodes[kid].rect.width <= DTR_UI_FLEX_MAX_SIZE);
    DTR_ASSERT_EQ_INT(nodes[root].line_gap, 0);
    DTR_ASSERT_EQ_INT(nodes[root].snap_w, 0);
    DTR_ASSERT_EQ_INT(nodes[root].snap_h, DTR_UI_FLEX_MAX_SIZE);
    DTR_ASSERT_EQ_INT(nodes[root].align_content, DTR_UI_FLEX_CONTENT_STRETCH);
    DTR_PASS();
}

static void test_bad_lengths_are_cleaned(void)
{
    int32_t root;
    int32_t kid;
    int32_t far_off;

    prv_reset();
    root = prv_add(DTR_UI_FLEX_NONE);

    // NaN is 0, an unknown unit is auto, negative sizes are 0
    kid                     = prv_add(root);
    nodes[kid].position     = 77;
    nodes[kid].width.unit   = DTR_UI_FLEX_UNIT_PX;
    nodes[kid].width.value  = (float)NAN;
    nodes[kid].height.unit  = 99;
    nodes[kid].height.value = 12345.0f;
    nodes[kid].basis        = dtr_ui_flex_percent(-50.0f);
    nodes[kid].max_h        = dtr_ui_flex_percent((float)INFINITY);
    nodes[kid].shrink       = 0.0f;

    // Insets are limited in both directions
    far_off             = prv_add_absolute(root, 10, 10);
    nodes[far_off].left = dtr_ui_flex_px(INT32_MIN);
    nodes[far_off].top  = dtr_ui_flex_percent(1.0e30f);

    DTR_ASSERT(prv_solve(0, 0, 100, 40));
    ASSERT_RECT(kid, 0, 0, 0, 40);
    // 10000 percent of the 40 pixel height
    ASSERT_RECT(far_off, -DTR_UI_FLEX_MAX_SIZE, 4000, 10, 10);
    DTR_ASSERT_EQ_INT(nodes[kid].position, DTR_UI_FLEX_POSITION_RELATIVE);
    DTR_ASSERT_EQ_INT(nodes[kid].height.unit, DTR_UI_FLEX_UNIT_AUTO);
    DTR_PASS();
}

static void test_malformed_trees_rejected(void)
{
    int32_t idx;

    DTR_ASSERT(!dtr_ui_flex_solve(NULL, 1, dtr_ui_rect(0, 0, 10, 10)));

    prv_reset();
    prv_add(DTR_UI_FLEX_NONE);
    DTR_ASSERT(!dtr_ui_flex_solve(nodes, 0, dtr_ui_rect(0, 0, 10, 10)));
    DTR_ASSERT(!dtr_ui_flex_solve(nodes, -1, dtr_ui_rect(0, 0, 10, 10)));

    // Root must not have a parent
    nodes[0].parent = 0;
    DTR_ASSERT(!prv_solve(0, 0, 10, 10));

    // A parent must come before its child
    prv_reset();
    prv_add(DTR_UI_FLEX_NONE);
    prv_add(1);
    DTR_ASSERT(!prv_solve(0, 0, 10, 10));
    nodes[1].parent = 2;
    DTR_ASSERT(!prv_solve(0, 0, 10, 10));
    nodes[1].parent = -5;
    DTR_ASSERT(!prv_solve(0, 0, 10, 10));

    // Too many nodes
    prv_reset();
    prv_add(DTR_UI_FLEX_NONE);
    for (idx = 0; idx < DTR_UI_FLEX_MAX_NODES; ++idx) {
        prv_add(0);
    }
    DTR_ASSERT(!prv_solve(0, 0, 10, 10));
    DTR_PASS();
}

static void test_depth_limit(void)
{
    int32_t idx;

    // A chain exactly at the limit is accepted
    prv_reset();
    prv_add(DTR_UI_FLEX_NONE);
    for (idx = 1; idx < DTR_UI_FLEX_MAX_DEPTH; ++idx) {
        prv_add(idx - 1);
    }
    DTR_ASSERT(prv_solve(0, 0, 10, 10));

    // One level deeper is rejected
    prv_add(node_count - 1);
    DTR_ASSERT(!prv_solve(0, 0, 10, 10));
    DTR_PASS();
}

static void test_max_nodes_accepted(void)
{
    int32_t idx;
    int32_t total;

    prv_reset();
    prv_add(DTR_UI_FLEX_NONE);
    for (idx = 1; idx < DTR_UI_FLEX_MAX_NODES; ++idx) {
        nodes[prv_add(0)].grow = 1.0f;
    }
    DTR_ASSERT(prv_solve(0, 0, 1000, 10));
    total = 0;
    for (idx = 1; idx < DTR_UI_FLEX_MAX_NODES; ++idx) {
        total += nodes[idx].rect.width;
    }
    DTR_ASSERT_EQ_INT(total, 1000);
    DTR_PASS();
}

// ------------------------------------------------------------------

int main(void)
{
    DTR_TEST_BEGIN("test_ui_flex");

    // Root and defaults
    DTR_RUN_TEST(test_root_fills_rect);
    DTR_RUN_TEST(test_node_init_defaults);
    DTR_RUN_TEST(test_length_constructors);

    // Fixed sizes and grow
    DTR_RUN_TEST(test_row_fixed_children);
    DTR_RUN_TEST(test_col_fixed_children);
    DTR_RUN_TEST(test_grow_takes_free_space);
    DTR_RUN_TEST(test_grow_weights);
    DTR_RUN_TEST(test_grow_rounding_sums_exactly);
    DTR_RUN_TEST(test_grow_respects_max);

    // Shrink
    DTR_RUN_TEST(test_shrink_on_overflow);
    DTR_RUN_TEST(test_shrink_zero_keeps_size);
    DTR_RUN_TEST(test_shrink_respects_min);
    DTR_RUN_TEST(test_overflow_when_nothing_shrinks);

    // Padding and gap
    DTR_RUN_TEST(test_padding_and_gap);
    DTR_RUN_TEST(test_padding_larger_than_rect);

    // Justify
    DTR_RUN_TEST(test_justify_modes);
    DTR_RUN_TEST(test_justify_between_single_child);
    DTR_RUN_TEST(test_justify_overflow_falls_back_to_start);

    // Align
    DTR_RUN_TEST(test_align_modes);
    DTR_RUN_TEST(test_align_self_overrides_parent);
    DTR_RUN_TEST(test_stretch_respects_max);

    // Content sizing and nesting
    DTR_RUN_TEST(test_leaf_content_size);
    DTR_RUN_TEST(test_auto_container_wraps_children);
    DTR_RUN_TEST(test_editor_shell);

    // Basis
    DTR_RUN_TEST(test_basis_replaces_main_size);
    DTR_RUN_TEST(test_basis_zero_gives_equal_shares);
    DTR_RUN_TEST(test_basis_respects_limits);
    DTR_RUN_TEST(test_basis_sizes_auto_parent);
    DTR_RUN_TEST(test_basis_percent);

    // Percentages
    DTR_RUN_TEST(test_percent_size);
    DTR_RUN_TEST(test_percent_limits);
    DTR_RUN_TEST(test_percent_rounds_to_pixels);
    DTR_RUN_TEST(test_percent_in_auto_parent);

    // Absolute position
    DTR_RUN_TEST(test_absolute_leaves_the_flow);
    DTR_RUN_TEST(test_absolute_insets);
    DTR_RUN_TEST(test_absolute_percent);
    DTR_RUN_TEST(test_absolute_without_insets);
    DTR_RUN_TEST(test_absolute_ignored_by_auto_parent);
    DTR_RUN_TEST(test_absolute_lays_out_children);
    DTR_RUN_TEST(test_absolute_respects_limits);

    // Relative insets
    DTR_RUN_TEST(test_relative_insets_shift);

    // Hidden
    DTR_RUN_TEST(test_hidden_takes_no_space);
    DTR_RUN_TEST(test_hidden_ignored_by_parent);
    DTR_RUN_TEST(test_hidden_root);

    // Reverse directions
    DTR_RUN_TEST(test_row_reverse);
    DTR_RUN_TEST(test_col_reverse);
    DTR_RUN_TEST(test_reverse_justify_padding_gap);
    DTR_RUN_TEST(test_reverse_grow_and_overflow);
    DTR_RUN_TEST(test_reverse_absolute_without_insets);

    // Wrapping
    DTR_RUN_TEST(test_wrap_breaks_lines);
    DTR_RUN_TEST(test_wrap_counts_gaps);
    DTR_RUN_TEST(test_line_gap_needs_wrap);
    DTR_RUN_TEST(test_wrap_grows_each_line);
    DTR_RUN_TEST(test_wrap_oversized_child);
    DTR_RUN_TEST(test_wrap_justifies_each_line);
    DTR_RUN_TEST(test_wrap_line_is_as_tall_as_its_tallest);
    DTR_RUN_TEST(test_wrap_skips_absolute_and_hidden);
    DTR_RUN_TEST(test_wrap_percent_basis);
    DTR_RUN_TEST(test_wrap_reverse);
    DTR_RUN_TEST(test_col_wrap);

    // Content alignment
    DTR_RUN_TEST(test_align_content_modes);
    DTR_RUN_TEST(test_align_content_stretch);
    DTR_RUN_TEST(test_align_content_overflow);

    // Sizes that follow from wrapping
    DTR_RUN_TEST(test_wrap_sizes_auto_parent);
    DTR_RUN_TEST(test_wrap_nested_sizes_settle);
    DTR_RUN_TEST(test_col_wrap_sizes_auto_parent);
    DTR_RUN_TEST(test_wrap_fits_parent_when_not_stretched);
    DTR_RUN_TEST(test_wrap_percent_child_does_not_size_parent);
    DTR_RUN_TEST(test_wrap_settles_at_full_depth);

    // Measured leaves
    DTR_RUN_TEST(test_measure_height_follows_width);
    DTR_RUN_TEST(test_measure_without_callback);
    DTR_RUN_TEST(test_measure_in_row);
    DTR_RUN_TEST(test_measure_sizes_auto_parent);
    DTR_RUN_TEST(test_measure_fits_parent_when_not_stretched);
    DTR_RUN_TEST(test_measure_absolute_stays_inside);
    DTR_RUN_TEST(test_measure_padding_and_fixed_height);
    DTR_RUN_TEST(test_measure_in_wrapping_line);
    DTR_RUN_TEST(test_measure_ignored_on_containers);

    // Snapping
    DTR_RUN_TEST(test_snap_rounds_down);
    DTR_RUN_TEST(test_snap_explicit_size_and_minimum);
    DTR_RUN_TEST(test_snap_gives_remainder_to_siblings);
    DTR_RUN_TEST(test_snap_when_shrinking);
    DTR_RUN_TEST(test_snap_absolute_and_auto_parent);

    // Aspect ratio
    DTR_RUN_TEST(test_aspect_from_one_size);
    DTR_RUN_TEST(test_aspect_follows_main_size);
    DTR_RUN_TEST(test_aspect_shrinks_in_proportion);
    DTR_RUN_TEST(test_aspect_follows_stretched_size);
    DTR_RUN_TEST(test_aspect_from_content);
    DTR_RUN_TEST(test_aspect_in_wrapping_parent);
    DTR_RUN_TEST(test_aspect_respects_limits);
    DTR_RUN_TEST(test_aspect_absolute);
    DTR_RUN_TEST(test_aspect_bad_values);

    // Scroll areas and content size
    DTR_RUN_TEST(test_scroll_keeps_child_sizes);
    DTR_RUN_TEST(test_scroll_overflow_stays_after_start);
    DTR_RUN_TEST(test_scroll_cross_overflow);
    DTR_RUN_TEST(test_scroll_wrapped_lines);
    DTR_RUN_TEST(test_extent_counts_padding_and_gaps);
    DTR_RUN_TEST(test_extent_of_row_overflow);
    DTR_RUN_TEST(test_extent_of_leaves);

    // Robustness
    DTR_RUN_TEST(test_zero_size_root);
    DTR_RUN_TEST(test_out_of_range_inputs_are_clamped);
    DTR_RUN_TEST(test_bad_lengths_are_cleaned);
    DTR_RUN_TEST(test_malformed_trees_rejected);
    DTR_RUN_TEST(test_depth_limit);
    DTR_RUN_TEST(test_max_nodes_accepted);

    DTR_TEST_END();
}
