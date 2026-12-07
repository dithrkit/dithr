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

// Append a node with an explicit size (DTR_UI_FLEX_AUTO to leave one unset)
static int32_t prv_add_sized(int32_t parent, int32_t width, int32_t height)
{
    int32_t idx;

    idx               = prv_add(parent);
    nodes[idx].width  = width;
    nodes[idx].height = height;
    return idx;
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
    DTR_ASSERT_EQ_INT(node.width, DTR_UI_FLEX_AUTO);
    DTR_ASSERT_EQ_INT(node.height, DTR_UI_FLEX_AUTO);
    DTR_ASSERT_EQ_INT(node.max_w, DTR_UI_FLEX_NONE);
    DTR_ASSERT_EQ_INT(node.max_h, DTR_UI_FLEX_NONE);
    DTR_ASSERT_NEAR(node.grow, 0.0, 0.0001);
    DTR_ASSERT_NEAR(node.shrink, 1.0, 0.0001);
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
    left  = prv_add_sized(root, 30, DTR_UI_FLEX_AUTO);
    right = prv_add_sized(root, 50, DTR_UI_FLEX_AUTO);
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
    top             = prv_add_sized(root, DTR_UI_FLEX_AUTO, 10);
    bottom          = prv_add_sized(root, DTR_UI_FLEX_AUTO, 20);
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
    side             = prv_add_sized(root, 40, DTR_UI_FLEX_AUTO);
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
    nodes[capped].max_w  = 20;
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
    narrow = prv_add_sized(root, 50, DTR_UI_FLEX_AUTO);
    wide   = prv_add_sized(root, 150, DTR_UI_FLEX_AUTO);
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
    fixed               = prv_add_sized(root, 60, DTR_UI_FLEX_AUTO);
    soft                = prv_add_sized(root, 60, DTR_UI_FLEX_AUTO);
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
    floor_kid              = prv_add_sized(root, 100, DTR_UI_FLEX_AUTO);
    other                  = prv_add_sized(root, 100, DTR_UI_FLEX_AUTO);
    nodes[floor_kid].min_w = 80;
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
    first                = prv_add_sized(root, 80, DTR_UI_FLEX_AUTO);
    second               = prv_add_sized(root, 80, DTR_UI_FLEX_AUTO);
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
    first               = prv_add_sized(root, 10, DTR_UI_FLEX_AUTO);
    second              = prv_add_sized(root, 10, DTR_UI_FLEX_AUTO);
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
    kid                 = prv_add_sized(root, 10, DTR_UI_FLEX_AUTO);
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
    kid                 = prv_add_sized(root, 150, DTR_UI_FLEX_AUTO);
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
    prv_align_case(DTR_UI_FLEX_ALIGN_STRETCH, DTR_UI_FLEX_AUTO, &pos_y, &height);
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
    kid              = prv_add_sized(root, 10, DTR_UI_FLEX_AUTO);
    nodes[kid].max_h = 30;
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
    tabs               = prv_add_sized(root, DTR_UI_FLEX_AUTO, 17);
    body               = prv_add(root);
    nodes[body].grow   = 1.0f;
    sheet              = prv_add_sized(body, 160, DTR_UI_FLEX_AUTO);
    divider            = prv_add_sized(body, 2, DTR_UI_FLEX_AUTO);
    canvas             = prv_add(body);
    nodes[canvas].grow = 1.0f;
    footer             = prv_add_sized(root, DTR_UI_FLEX_AUTO, 12);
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
    root                = prv_add(DTR_UI_FLEX_NONE);
    nodes[root].dir     = 200;
    nodes[root].justify = 200;
    nodes[root].align   = 200;
    nodes[root].gap     = INT32_MAX;
    kid                 = prv_add_sized(root, INT32_MAX, INT32_MIN);
    nodes[kid].grow     = (float)NAN;
    nodes[kid].shrink   = (float)INFINITY;
    nodes[kid].min_w    = INT32_MIN;
    nodes[kid].pad_left = INT32_MAX;
    prv_add_sized(root, INT32_MAX, INT32_MAX);
    DTR_ASSERT(prv_solve(INT32_MIN, INT32_MAX, INT32_MAX, INT32_MIN));
    DTR_ASSERT_EQ_INT(nodes[root].rect.pos_x, -DTR_UI_FLEX_MAX_POS);
    DTR_ASSERT_EQ_INT(nodes[root].rect.pos_y, DTR_UI_FLEX_MAX_POS);
    DTR_ASSERT_EQ_INT(nodes[root].rect.width, DTR_UI_FLEX_MAX_SIZE);
    DTR_ASSERT_EQ_INT(nodes[root].rect.height, 0);
    DTR_ASSERT(nodes[kid].rect.width >= 0);
    DTR_ASSERT(nodes[kid].rect.width <= DTR_UI_FLEX_MAX_SIZE);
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

    // Robustness
    DTR_RUN_TEST(test_zero_size_root);
    DTR_RUN_TEST(test_out_of_range_inputs_are_clamped);
    DTR_RUN_TEST(test_malformed_trees_rejected);
    DTR_RUN_TEST(test_depth_limit);
    DTR_RUN_TEST(test_max_nodes_accepted);

    DTR_TEST_END();
}
