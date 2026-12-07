/**
 * \file            ui_flex.c
 * \brief           Flexbox-style layout solver (no SDL or graphics dependency)
 */

#include "ui_flex.h"

#include <math.h>
#include <string.h>

// ---- Input clamping ----------------------------------------------------

static int32_t prv_clamp_size(int32_t val)
{
    if (val < 0) {
        return 0;
    }
    if (val > DTR_UI_FLEX_MAX_SIZE) {
        return DTR_UI_FLEX_MAX_SIZE;
    }
    return val;
}

static int32_t prv_clamp_pos(int32_t val)
{
    if (val < -DTR_UI_FLEX_MAX_POS) {
        return -DTR_UI_FLEX_MAX_POS;
    }
    if (val > DTR_UI_FLEX_MAX_POS) {
        return DTR_UI_FLEX_MAX_POS;
    }
    return val;
}

// NaN and negative factors become 0
static float prv_clamp_factor(float val)
{
    if (!(val > 0.0f)) {
        return 0.0f;
    }
    if (val > DTR_UI_FLEX_MAX_FACTOR) {
        return DTR_UI_FLEX_MAX_FACTOR;
    }
    return val;
}

// Unknown units become auto; NaN becomes 0; the rest is clamped
static dtr_ui_flex_len_t prv_clean_len(dtr_ui_flex_len_t len, bool allow_negative)
{
    float limit;
    float lowest;

    if (len.unit != DTR_UI_FLEX_UNIT_PX && len.unit != DTR_UI_FLEX_UNIT_PERCENT) {
        len.unit  = DTR_UI_FLEX_UNIT_AUTO;
        len.value = 0.0f;
        return len;
    }
    limit = len.unit == DTR_UI_FLEX_UNIT_PX ? (float)DTR_UI_FLEX_MAX_SIZE : DTR_UI_FLEX_MAX_PERCENT;
    lowest = allow_negative ? -limit : 0.0f;
    if (isnan(len.value)) {
        len.value = 0.0f;
    } else if (len.value < lowest) {
        len.value = lowest;
    } else if (len.value > limit) {
        len.value = limit;
    }
    return len;
}

static void prv_normalise(dtr_ui_flex_node_t *node)
{
    if (node->dir >= DTR_UI_FLEX_DIR_COUNT) {
        node->dir = DTR_UI_FLEX_ROW;
    }
    if (node->position != DTR_UI_FLEX_POSITION_ABSOLUTE) {
        node->position = DTR_UI_FLEX_POSITION_RELATIVE;
    }
    if (node->justify >= DTR_UI_FLEX_JUSTIFY_COUNT) {
        node->justify = DTR_UI_FLEX_JUSTIFY_START;
    }
    if (node->align == DTR_UI_FLEX_ALIGN_AUTO || node->align >= DTR_UI_FLEX_ALIGN_COUNT) {
        node->align = DTR_UI_FLEX_ALIGN_STRETCH;
    }
    if (node->align_self >= DTR_UI_FLEX_ALIGN_COUNT) {
        node->align_self = DTR_UI_FLEX_ALIGN_AUTO;
    }

    node->width  = prv_clean_len(node->width, false);
    node->height = prv_clean_len(node->height, false);
    node->basis  = prv_clean_len(node->basis, false);
    node->min_w  = prv_clean_len(node->min_w, false);
    node->max_w  = prv_clean_len(node->max_w, false);
    node->min_h  = prv_clean_len(node->min_h, false);
    node->max_h  = prv_clean_len(node->max_h, false);
    node->left   = prv_clean_len(node->left, true);
    node->top    = prv_clean_len(node->top, true);
    node->right  = prv_clean_len(node->right, true);
    node->bottom = prv_clean_len(node->bottom, true);

    node->content_w  = prv_clamp_size(node->content_w);
    node->content_h  = prv_clamp_size(node->content_h);
    node->pad_top    = prv_clamp_size(node->pad_top);
    node->pad_right  = prv_clamp_size(node->pad_right);
    node->pad_bottom = prv_clamp_size(node->pad_bottom);
    node->pad_left   = prv_clamp_size(node->pad_left);
    node->gap        = prv_clamp_size(node->gap);

    node->grow   = prv_clamp_factor(node->grow);
    node->shrink = prv_clamp_factor(node->shrink);

    node->first_child  = DTR_UI_FLEX_NONE;
    node->first_abs    = DTR_UI_FLEX_NONE;
    node->next_sibling = DTR_UI_FLEX_NONE;
    node->child_count  = 0;
}

// ---- Directions --------------------------------------------------------

static bool prv_is_row(const dtr_ui_flex_node_t *node)
{
    return node->dir == DTR_UI_FLEX_ROW || node->dir == DTR_UI_FLEX_ROW_REVERSE;
}

static bool prv_is_reverse(const dtr_ui_flex_node_t *node)
{
    return node->dir == DTR_UI_FLEX_ROW_REVERSE || node->dir == DTR_UI_FLEX_COL_REVERSE;
}

// ---- Lengths and size limits -------------------------------------------

/*
 * Whole pixels for a length. A percentage is taken of `ref`; when `known` is
 * false the parent's size is not settled yet and it counts as auto.
 * Returns `fallback` for auto.
 */
static int32_t prv_len_px(dtr_ui_flex_len_t len, int32_t ref, bool known, int32_t fallback)
{
    double pixels;

    if (len.unit == DTR_UI_FLEX_UNIT_PX) {
        pixels = (double)len.value;
    } else if (len.unit == DTR_UI_FLEX_UNIT_PERCENT && known) {
        pixels = (double)ref * (double)len.value / 100.0;
    } else {
        return fallback;
    }

    pixels = floor(pixels + 0.5);
    if (pixels > (double)DTR_UI_FLEX_MAX_SIZE) {
        return DTR_UI_FLEX_MAX_SIZE;
    }
    if (pixels < -(double)DTR_UI_FLEX_MAX_SIZE) {
        return -DTR_UI_FLEX_MAX_SIZE;
    }
    return (int32_t)pixels;
}

// Apply a maximum, then a minimum (the minimum wins when they conflict)
static int32_t prv_bound(int32_t val, int32_t min_val, int32_t max_val)
{
    if (max_val >= 0 && val > max_val) {
        val = max_val;
    }
    if (val < min_val) {
        val = min_val;
    }
    return prv_clamp_size(val);
}

static int32_t prv_bound_main(const dtr_ui_flex_node_t *node, bool row, int32_t val)
{
    if (row) {
        return prv_bound(val, node->lim_min_w, node->lim_max_w);
    }
    return prv_bound(val, node->lim_min_h, node->lim_max_h);
}

static int32_t prv_bound_cross(const dtr_ui_flex_node_t *node, bool row, int32_t val)
{
    return prv_bound_main(node, !row, val);
}

/*
 * Turn a node's sizes and limits into pixels against a reference box, and
 * work out the size it would have before any growing, shrinking or
 * stretching. Needs the node's content size from prv_measure.
 */
static void prv_resolve(dtr_ui_flex_node_t *node, int32_t ref_w, int32_t ref_h, bool known)
{
    node->size_w    = prv_len_px(node->width, ref_w, known, -1);
    node->size_h    = prv_len_px(node->height, ref_h, known, -1);
    node->lim_min_w = prv_len_px(node->min_w, ref_w, known, 0);
    node->lim_max_w = prv_len_px(node->max_w, ref_w, known, -1);
    node->lim_min_h = prv_len_px(node->min_h, ref_h, known, 0);
    node->lim_max_h = prv_len_px(node->max_h, ref_h, known, -1);

    node->hyp_w = prv_bound(
        node->size_w >= 0 ? node->size_w : node->auto_w, node->lim_min_w, node->lim_max_w);
    node->hyp_h = prv_bound(
        node->size_h >= 0 ? node->size_h : node->auto_h, node->lim_min_h, node->lim_max_h);
}

// Main-axis size of a resolved child before growing or shrinking
static int32_t
prv_main_base(const dtr_ui_flex_node_t *child, bool row, int32_t ref_main, bool known)
{
    int32_t basis;

    basis = prv_len_px(child->basis, ref_main, known, -1);
    if (basis < 0) {
        return row ? child->hyp_w : child->hyp_h;
    }
    return prv_bound_main(child, row, basis);
}

// ---- Pass 1: content sizes, children before parents --------------------

static void prv_measure(dtr_ui_flex_node_t *nodes, int32_t idx)
{
    dtr_ui_flex_node_t       *node;
    const dtr_ui_flex_node_t *child;
    bool                      row;
    int32_t                   kid;
    int32_t                   sum_main;
    int32_t                   max_cross;
    int32_t                   cross;
    int32_t                   inner_w;
    int32_t                   inner_h;

    node      = &nodes[idx];
    row       = prv_is_row(node);
    sum_main  = 0;
    max_cross = 0;

    for (kid = node->first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        child = &nodes[kid];
        sum_main += prv_main_base(child, row, 0, false);
        cross = row ? child->hyp_h : child->hyp_w;
        if (cross > max_cross) {
            max_cross = cross;
        }
    }

    if (node->child_count > 0) {
        sum_main += node->gap * (node->child_count - 1);
        inner_w = row ? sum_main : max_cross;
        inner_h = row ? max_cross : sum_main;
    } else {
        inner_w = node->content_w;
        inner_h = node->content_h;
    }

    node->auto_w = prv_clamp_size(inner_w) + node->pad_left + node->pad_right;
    node->auto_h = prv_clamp_size(inner_h) + node->pad_top + node->pad_bottom;

    // The parent's size is not known yet, so percentages count as auto here
    prv_resolve(node, 0, 0, false);
}

// ---- Pass 2: main-axis sizes -------------------------------------------

/*
 * Share `remaining` pixels among the unfrozen children in proportion to their
 * factors. Running totals are rounded, so the shares add up to exactly
 * `remaining`. Each child's size is then limited by its min/max, and the
 * signed difference is recorded as its violation.
 * Returns the sum of the violations.
 */
static int32_t prv_distribute(dtr_ui_flex_node_t *nodes,
                              int32_t             parent,
                              bool                row,
                              int32_t             remaining,
                              double              sum_factor,
                              int32_t             unfrozen)
{
    dtr_ui_flex_node_t *child;
    int32_t             kid;
    int32_t             target;
    int32_t             rounded;
    int32_t             prev;
    int32_t             total;
    double              acc;

    acc   = 0.0;
    prev  = 0;
    total = 0;

    for (kid = nodes[parent].first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        child = &nodes[kid];
        if (child->frozen) {
            continue;
        }
        --unfrozen;
        acc += (double)remaining * child->factor / sum_factor;
        rounded = unfrozen == 0 ? remaining : (int32_t)floor(acc + 0.5);
        target  = child->main_base + (rounded - prev);
        prev    = rounded;

        child->main_size = prv_bound_main(child, row, target);
        child->violation = child->main_size - target;
        total += child->violation;
    }
    return total;
}

/*
 * Grow or shrink the children of `parent` to fit `avail` pixels on the main
 * axis. `inner_main` is the parent's content size, which a percentage basis
 * refers to.
 */
static void prv_resolve_main(dtr_ui_flex_node_t *nodes,
                             int32_t             parent,
                             bool                row,
                             int32_t             inner_main,
                             int32_t             avail)
{
    dtr_ui_flex_node_t *child;
    int32_t             kid;
    int32_t             pass;
    int32_t             remaining;
    int32_t             unfrozen;
    int32_t             total;
    double              sum_factor;
    bool                growing;

    remaining = avail;
    for (kid = nodes[parent].first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        child            = &nodes[kid];
        child->main_base = prv_main_base(child, row, inner_main, true);
        child->main_size = child->main_base;
        remaining -= child->main_base;
    }
    if (remaining == 0) {
        return;
    }

    growing = remaining > 0;
    for (kid = nodes[parent].first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        child = &nodes[kid];
        if (growing) {
            child->factor = (double)child->grow;
        } else {
            child->factor = (double)child->shrink * (double)child->main_base;
        }
        child->frozen = !(child->factor > 0.0);
    }

    // Each pass freezes at least one child, so child_count passes suffice
    for (pass = 0; pass < nodes[parent].child_count; ++pass) {
        remaining  = avail;
        unfrozen   = 0;
        sum_factor = 0.0;
        for (kid = nodes[parent].first_child; kid >= 0; kid = nodes[kid].next_sibling) {
            child = &nodes[kid];
            if (child->frozen) {
                remaining -= child->main_size;
            } else {
                remaining -= child->main_base;
                sum_factor += child->factor;
                ++unfrozen;
            }
        }
        if (unfrozen == 0 || !(sum_factor > 0.0)) {
            return;
        }

        total = prv_distribute(nodes, parent, row, remaining, sum_factor, unfrozen);
        if (total == 0) {
            return;
        }

        // Freeze the children that hit a minimum (total > 0) or a maximum
        for (kid = nodes[parent].first_child; kid >= 0; kid = nodes[kid].next_sibling) {
            child = &nodes[kid];
            if (child->frozen) {
                continue;
            }
            if ((total > 0 && child->violation > 0) || (total < 0 && child->violation < 0)) {
                child->frozen = true;
            }
        }
    }
}

// ---- Pass 2: placement -------------------------------------------------

// Free space placed before child `pos` of `count`, on top of sizes and gaps
static int32_t prv_justify_offset(uint8_t justify, int32_t leftover, int32_t pos, int32_t count)
{
    if (justify == DTR_UI_FLEX_JUSTIFY_CENTER) {
        return leftover / 2;
    }
    if (justify == DTR_UI_FLEX_JUSTIFY_END) {
        return leftover;
    }
    if (leftover <= 0) {
        return 0;
    }
    if (justify == DTR_UI_FLEX_JUSTIFY_BETWEEN) {
        return count > 1 ? leftover * pos / (count - 1) : 0;
    }
    if (justify == DTR_UI_FLEX_JUSTIFY_AROUND) {
        return leftover * (2 * pos + 1) / (2 * count);
    }
    if (justify == DTR_UI_FLEX_JUSTIFY_EVENLY) {
        return leftover * (pos + 1) / (count + 1);
    }
    return 0;
}

static uint8_t prv_align_of(const dtr_ui_flex_node_t *node, const dtr_ui_flex_node_t *child)
{
    return child->align_self != DTR_UI_FLEX_ALIGN_AUTO ? child->align_self : node->align;
}

static int32_t prv_align_offset(uint8_t align, int32_t inner_cross, int32_t cross_size)
{
    if (align == DTR_UI_FLEX_ALIGN_CENTER) {
        return (inner_cross - cross_size) / 2;
    }
    if (align == DTR_UI_FLEX_ALIGN_END) {
        return inner_cross - cross_size;
    }
    return 0;
}

// How far a pair of insets moves a relative node along one axis
static int32_t prv_inset_shift(dtr_ui_flex_len_t lead, dtr_ui_flex_len_t trail, int32_t ref)
{
    if (lead.unit != DTR_UI_FLEX_UNIT_AUTO) {
        return prv_len_px(lead, ref, true, 0);
    }
    return -prv_len_px(trail, ref, true, 0);
}

/*
 * Size and place an absolute child along one axis of its parent's rect.
 * Insets and percentages refer to the whole rect. With no inset the child
 * goes where the parent's justify or align would put a lone child.
 */
static void
prv_absolute_axis(const dtr_ui_flex_node_t *node, dtr_ui_flex_node_t *child, bool horizontal)
{
    dtr_ui_flex_len_t lead;
    dtr_ui_flex_len_t trail;
    int32_t           box;
    int32_t           inner;
    int32_t           pad_lead;
    int32_t           lead_px;
    int32_t           trail_px;
    int32_t           size;
    int32_t           pos;

    if (horizontal) {
        lead     = child->left;
        trail    = child->right;
        box      = node->rect.width;
        pad_lead = node->pad_left;
        inner    = box - node->pad_left - node->pad_right;
        size     = child->size_w;
    } else {
        lead     = child->top;
        trail    = child->bottom;
        box      = node->rect.height;
        pad_lead = node->pad_top;
        inner    = box - node->pad_top - node->pad_bottom;
        size     = child->size_h;
    }
    if (inner < 0) {
        inner = 0;
    }
    lead_px  = prv_len_px(lead, box, true, 0);
    trail_px = prv_len_px(trail, box, true, 0);

    if (size < 0) {
        if (lead.unit != DTR_UI_FLEX_UNIT_AUTO && trail.unit != DTR_UI_FLEX_UNIT_AUTO) {
            size = box - lead_px - trail_px;
        } else {
            size = horizontal ? child->auto_w : child->auto_h;
        }
    }
    size = prv_bound_main(child, horizontal, size);

    if (lead.unit != DTR_UI_FLEX_UNIT_AUTO) {
        pos = lead_px;
    } else if (trail.unit != DTR_UI_FLEX_UNIT_AUTO) {
        pos = box - trail_px - size;
    } else if (horizontal == prv_is_row(node)) {
        pos = prv_justify_offset(node->justify, inner - size, 0, 1);
        if (prv_is_reverse(node)) {
            pos = inner - pos - size;
        }
        pos += pad_lead;
    } else {
        pos = pad_lead + prv_align_offset(prv_align_of(node, child), inner, size);
    }

    if (horizontal) {
        child->rect.pos_x = node->rect.pos_x + pos;
        child->rect.width = size;
    } else {
        child->rect.pos_y  = node->rect.pos_y + pos;
        child->rect.height = size;
    }
}

// Set the rects of the absolute children of `node`
static void prv_arrange_absolute(dtr_ui_flex_node_t *nodes, const dtr_ui_flex_node_t *node)
{
    dtr_ui_flex_node_t *child;
    int32_t             kid;

    for (kid = node->first_abs; kid >= 0; kid = nodes[kid].next_sibling) {
        child = &nodes[kid];
        prv_resolve(child, node->rect.width, node->rect.height, true);
        prv_absolute_axis(node, child, true);
        prv_absolute_axis(node, child, false);
    }
}

// Set the rect of every child of `idx`, whose own rect is already final
static void prv_arrange(dtr_ui_flex_node_t *nodes, int32_t idx)
{
    const dtr_ui_flex_node_t *node;
    dtr_ui_flex_node_t       *child;
    bool                      row;
    bool                      reverse;
    int32_t                   kid;
    int32_t                   pos;
    int32_t                   inner_w;
    int32_t                   inner_h;
    int32_t                   inner_main;
    int32_t                   inner_cross;
    int32_t                   avail;
    int32_t                   leftover;
    int32_t                   cursor;
    int32_t                   main_pos;
    int32_t                   cross_pos;
    int32_t                   cross_size;
    uint8_t                   align;

    node = &nodes[idx];
    prv_arrange_absolute(nodes, node);
    if (node->child_count == 0) {
        return;
    }
    row     = prv_is_row(node);
    reverse = prv_is_reverse(node);

    inner_w = node->rect.width - node->pad_left - node->pad_right;
    inner_h = node->rect.height - node->pad_top - node->pad_bottom;
    if (inner_w < 0) {
        inner_w = 0;
    }
    if (inner_h < 0) {
        inner_h = 0;
    }
    inner_main  = row ? inner_w : inner_h;
    inner_cross = row ? inner_h : inner_w;

    for (kid = node->first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        prv_resolve(&nodes[kid], inner_w, inner_h, true);
    }

    avail = inner_main - node->gap * (node->child_count - 1);
    prv_resolve_main(nodes, idx, row, inner_main, avail);

    leftover = avail;
    for (kid = node->first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        leftover -= nodes[kid].main_size;
    }

    cursor = 0;
    pos    = 0;
    for (kid = node->first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        child = &nodes[kid];

        main_pos = cursor + prv_justify_offset(node->justify, leftover, pos, node->child_count);
        cursor += child->main_size + node->gap;
        ++pos;
        if (reverse) {
            main_pos = inner_main - main_pos - child->main_size;
        }

        align = prv_align_of(node, child);
        if ((row ? child->size_h : child->size_w) < 0 && align == DTR_UI_FLEX_ALIGN_STRETCH) {
            cross_size = prv_bound_cross(child, row, inner_cross);
        } else {
            cross_size = row ? child->hyp_h : child->hyp_w;
        }
        cross_pos = prv_align_offset(align, inner_cross, cross_size);

        if (row) {
            child->rect.pos_x  = node->rect.pos_x + node->pad_left + main_pos;
            child->rect.pos_y  = node->rect.pos_y + node->pad_top + cross_pos;
            child->rect.width  = child->main_size;
            child->rect.height = cross_size;
        } else {
            child->rect.pos_x  = node->rect.pos_x + node->pad_left + cross_pos;
            child->rect.pos_y  = node->rect.pos_y + node->pad_top + main_pos;
            child->rect.width  = cross_size;
            child->rect.height = child->main_size;
        }
        child->rect.pos_x += prv_inset_shift(child->left, child->right, inner_w);
        child->rect.pos_y += prv_inset_shift(child->top, child->bottom, inner_h);
    }
}

// ---- Public API --------------------------------------------------------

dtr_ui_flex_len_t dtr_ui_flex_auto(void)
{
    dtr_ui_flex_len_t len;

    len.value = 0.0f;
    len.unit  = DTR_UI_FLEX_UNIT_AUTO;
    return len;
}

dtr_ui_flex_len_t dtr_ui_flex_px(int32_t pixels)
{
    dtr_ui_flex_len_t len;

    len.value = (float)pixels;
    len.unit  = DTR_UI_FLEX_UNIT_PX;
    return len;
}

dtr_ui_flex_len_t dtr_ui_flex_percent(float percent)
{
    dtr_ui_flex_len_t len;

    len.value = percent;
    len.unit  = DTR_UI_FLEX_UNIT_PERCENT;
    return len;
}

void dtr_ui_flex_node_init(dtr_ui_flex_node_t *node, int32_t parent)
{
    // Zeroed lengths are auto: content size, no limit, no inset
    memset(node, 0, sizeof(*node));
    node->parent       = parent;
    node->dir          = DTR_UI_FLEX_ROW;
    node->justify      = DTR_UI_FLEX_JUSTIFY_START;
    node->align        = DTR_UI_FLEX_ALIGN_STRETCH;
    node->align_self   = DTR_UI_FLEX_ALIGN_AUTO;
    node->position     = DTR_UI_FLEX_POSITION_RELATIVE;
    node->shrink       = 1.0f;
    node->first_child  = DTR_UI_FLEX_NONE;
    node->first_abs    = DTR_UI_FLEX_NONE;
    node->next_sibling = DTR_UI_FLEX_NONE;
}

bool dtr_ui_flex_solve(dtr_ui_flex_node_t *nodes, int32_t count, dtr_ui_rect_t root)
{
    int32_t idx;
    int32_t parent;

    if (nodes == NULL || count < 1 || count > DTR_UI_FLEX_MAX_NODES) {
        return false;
    }
    if (nodes[0].parent != DTR_UI_FLEX_NONE) {
        return false;
    }

    // Validate the tree shape before touching anything else
    nodes[0].depth = 1;
    for (idx = 1; idx < count; ++idx) {
        parent = nodes[idx].parent;
        if (parent < 0 || parent >= idx) {
            return false;
        }
        nodes[idx].depth = nodes[parent].depth + 1;
        if (nodes[idx].depth > DTR_UI_FLEX_MAX_DEPTH) {
            return false;
        }
    }

    // A hidden node takes its whole subtree with it
    prv_normalise(&nodes[0]);
    nodes[0].skipped = nodes[0].hidden;
    for (idx = 1; idx < count; ++idx) {
        prv_normalise(&nodes[idx]);
        nodes[idx].skipped = nodes[idx].hidden || nodes[nodes[idx].parent].skipped;
    }

    /*
     * Link each visible node into its parent's in-flow or absolute list.
     * Walking backwards keeps both lists in array order.
     */
    for (idx = count - 1; idx > 0; --idx) {
        parent = nodes[idx].parent;
        if (nodes[idx].skipped) {
            continue;
        }
        if (nodes[idx].position == DTR_UI_FLEX_POSITION_ABSOLUTE) {
            nodes[idx].next_sibling = nodes[parent].first_abs;
            nodes[parent].first_abs = idx;
        } else {
            nodes[idx].next_sibling   = nodes[parent].first_child;
            nodes[parent].first_child = idx;
            nodes[parent].child_count++;
        }
    }

    for (idx = count - 1; idx >= 0; --idx) {
        if (!nodes[idx].skipped) {
            prv_measure(nodes, idx);
        }
    }

    nodes[0].rect.pos_x  = prv_clamp_pos(root.pos_x);
    nodes[0].rect.pos_y  = prv_clamp_pos(root.pos_y);
    nodes[0].rect.width  = prv_clamp_size(root.width);
    nodes[0].rect.height = prv_clamp_size(root.height);

    for (idx = 0; idx < count; ++idx) {
        if (!nodes[idx].skipped) {
            prv_arrange(nodes, idx);
            continue;
        }
        // Parents come first, so the rect this collapses onto is already final
        if (idx > 0) {
            nodes[idx].rect.pos_x = nodes[nodes[idx].parent].rect.pos_x;
            nodes[idx].rect.pos_y = nodes[nodes[idx].parent].rect.pos_y;
        }
        nodes[idx].rect.width  = 0;
        nodes[idx].rect.height = 0;
    }
    return true;
}
