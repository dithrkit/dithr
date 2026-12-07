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

// NaN, zero and negative ratios switch the aspect ratio off
static float prv_clamp_aspect(float val)
{
    if (!(val > 0.0f)) {
        return 0.0f;
    }
    if (val > DTR_UI_FLEX_MAX_ASPECT) {
        return DTR_UI_FLEX_MAX_ASPECT;
    }
    if (val < 1.0f / DTR_UI_FLEX_MAX_ASPECT) {
        return 1.0f / DTR_UI_FLEX_MAX_ASPECT;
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
    if (node->align_content >= DTR_UI_FLEX_CONTENT_COUNT) {
        node->align_content = DTR_UI_FLEX_CONTENT_STRETCH;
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
    node->line_gap   = prv_clamp_size(node->line_gap);
    node->snap_w     = prv_clamp_size(node->snap_w);
    node->snap_h     = prv_clamp_size(node->snap_h);

    node->grow   = prv_clamp_factor(node->grow);
    node->shrink = prv_clamp_factor(node->shrink);
    node->aspect = prv_clamp_aspect(node->aspect);

    node->first_child  = DTR_UI_FLEX_NONE;
    node->first_abs    = DTR_UI_FLEX_NONE;
    node->next_sibling = DTR_UI_FLEX_NONE;
    node->child_count  = 0;

    // No pass has found the size of wrapped content yet
    node->flow_cross = -1;
    node->flow_width = -1;
    node->flow_used  = 0;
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

/*
 * Does the node's content wrap along the given axis? A measured leaf wraps
 * horizontally; a wrapping node wraps along its main axis.
 */
static bool prv_wraps_along(const dtr_ui_flex_node_t *node, bool horizontal)
{
    if (node->child_count == 0) {
        return node->measure && horizontal;
    }
    return node->wrap && prv_is_row(node) == horizontal;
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

/*
 * Limit a width (`row`) or height to the node's minimum and maximum, then
 * round its content box down to a whole number of snap cells. The minimum
 * wins over both.
 */
static int32_t prv_bound_main(const dtr_ui_flex_node_t *node, bool row, int32_t val)
{
    int32_t min_val;
    int32_t max_val;
    int32_t pad;
    int32_t cell;
    int32_t inner;

    if (row) {
        min_val = node->lim_min_w;
        max_val = node->lim_max_w;
        pad     = node->pad_left + node->pad_right;
        cell    = node->snap_w;
    } else {
        min_val = node->lim_min_h;
        max_val = node->lim_max_h;
        pad     = node->pad_top + node->pad_bottom;
        cell    = node->snap_h;
    }

    val   = prv_bound(val, min_val, max_val);
    inner = val - pad;
    if (cell > 0 && inner > 0) {
        val -= inner % cell;
        if (val < min_val) {
            val = prv_clamp_size(min_val);
        }
    }
    return val;
}

static int32_t prv_bound_cross(const dtr_ui_flex_node_t *node, bool row, int32_t val)
{
    return prv_bound_main(node, !row, val);
}

// The width (`to_width`) or height that goes with the other at the node's ratio
static int32_t prv_ratio(const dtr_ui_flex_node_t *node, bool to_width, int32_t val)
{
    double out;

    if (to_width) {
        out = (double)val * (double)node->aspect;
    } else {
        out = (double)val / (double)node->aspect;
    }
    out = floor(out + 0.5);
    if (out > (double)DTR_UI_FLEX_MAX_SIZE) {
        return DTR_UI_FLEX_MAX_SIZE;
    }
    return (int32_t)out;
}

// Does the node have an aspect ratio and neither size to apply it to?
static bool prv_ratio_free(const dtr_ui_flex_node_t *node)
{
    return node->aspect > 0.0f && node->size_w < 0 && node->size_h < 0;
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

    // One explicit size and an aspect ratio give the other
    if (node->aspect > 0.0f && node->size_w >= 0 && node->size_h < 0) {
        node->size_h = prv_ratio(node, false, prv_bound_main(node, true, node->size_w));
    } else if (node->aspect > 0.0f && node->size_h >= 0 && node->size_w < 0) {
        node->size_w = prv_ratio(node, true, prv_bound_main(node, false, node->size_h));
    }

    node->hyp_w = prv_bound_main(node, true, node->size_w >= 0 ? node->size_w : node->auto_w);
    node->hyp_h = prv_bound_main(node, false, node->size_h >= 0 ? node->size_h : node->auto_h);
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

    /*
     * Wrapped content counts as one line (or as the height given by the
     * caller) until a pass has laid it out and found the size it needs.
     */
    if (node->child_count > 0) {
        sum_main += node->gap * (node->child_count - 1);
        if (node->wrap && node->flow_cross >= 0) {
            max_cross = node->flow_cross;
        }
        inner_w         = row ? sum_main : max_cross;
        inner_h         = row ? max_cross : sum_main;
        node->flow_used = max_cross;
    } else {
        inner_w = node->content_w;
        inner_h = node->content_h;
        if (node->measure && node->flow_cross >= 0) {
            inner_h = node->flow_cross;
        }
        node->flow_used = inner_h;
    }

    node->auto_w = prv_clamp_size(inner_w) + node->pad_left + node->pad_right;
    node->auto_h = prv_clamp_size(inner_h) + node->pad_top + node->pad_bottom;

    // The parent's size is not known yet, so percentages count as auto here
    prv_resolve(node, 0, 0, false);

    /*
     * An aspect ratio with neither size set: for the parent's content size,
     * the size across the parent's direction follows the one along it.
     */
    if (prv_ratio_free(node) && node->parent >= 0 &&
        node->position != DTR_UI_FLEX_POSITION_ABSOLUTE) {
        if (prv_is_row(&nodes[node->parent])) {
            node->hyp_h = prv_bound_main(
                node, false, prv_ratio(node, false, prv_main_base(node, true, 0, false)));
        } else {
            node->hyp_w = prv_bound_main(
                node, true, prv_ratio(node, true, prv_main_base(node, false, 0, false)));
        }
    }
}

// ---- Pass 2: main-axis sizes -------------------------------------------

/*
 * Share `remaining` pixels among the unfrozen children of a line in proportion
 * to their factors. Running totals are rounded, so the shares add up to
 * exactly `remaining`. Each child's size is then limited by its min/max, and
 * the signed difference is recorded as its violation.
 * Returns the sum of the violations.
 */
static int32_t prv_distribute(dtr_ui_flex_node_t *nodes,
                              int32_t             first,
                              int32_t             count,
                              bool                row,
                              int32_t             remaining,
                              double              sum_factor,
                              int32_t             unfrozen)
{
    dtr_ui_flex_node_t *child;
    int32_t             kid;
    int32_t             seen;
    int32_t             target;
    int32_t             rounded;
    int32_t             prev;
    int32_t             total;
    double              acc;

    acc   = 0.0;
    prev  = 0;
    total = 0;
    kid   = first;

    for (seen = 0; seen < count; ++seen) {
        child = &nodes[kid];
        kid   = child->next_sibling;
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
 * Grow or shrink one line, the `count` children starting at `first`, to fit
 * `avail` pixels on the main axis. Their `main_base` is already set. With
 * `shrinks` false, children that do not fit keep their size.
 */
static void prv_resolve_main(dtr_ui_flex_node_t *nodes,
                             int32_t             first,
                             int32_t             count,
                             bool                row,
                             int32_t             avail,
                             bool                shrinks)
{
    dtr_ui_flex_node_t *child;
    int32_t             kid;
    int32_t             seen;
    int32_t             pass;
    int32_t             remaining;
    int32_t             unfrozen;
    int32_t             total;
    double              sum_factor;
    bool                growing;

    remaining = avail;
    kid       = first;
    for (seen = 0; seen < count; ++seen) {
        child            = &nodes[kid];
        kid              = child->next_sibling;
        child->main_size = child->main_base;
        remaining -= child->main_base;
    }
    if (remaining == 0 || (remaining < 0 && !shrinks)) {
        return;
    }

    growing = remaining > 0;
    kid     = first;
    for (seen = 0; seen < count; ++seen) {
        child = &nodes[kid];
        kid   = child->next_sibling;
        if (growing) {
            child->factor = (double)child->grow;
        } else {
            child->factor = (double)child->shrink * (double)child->main_base;
        }
        child->frozen = !(child->factor > 0.0);
    }

    // Each pass freezes at least one child, so `count` passes suffice
    for (pass = 0; pass < count; ++pass) {
        remaining  = avail;
        unfrozen   = 0;
        sum_factor = 0.0;
        kid        = first;
        for (seen = 0; seen < count; ++seen) {
            child = &nodes[kid];
            kid   = child->next_sibling;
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

        total = prv_distribute(nodes, first, count, row, remaining, sum_factor, unfrozen);
        if (total == 0) {
            return;
        }

        // Freeze the children that hit a minimum (total > 0) or a maximum
        kid = first;
        for (seen = 0; seen < count; ++seen) {
            child = &nodes[kid];
            kid   = child->next_sibling;
            if (child->frozen) {
                continue;
            }
            if ((total > 0 && child->violation > 0) || (total < 0 && child->violation < 0)) {
                child->frozen = true;
            }
        }
    }
}

// ---- Pass 2: lines -----------------------------------------------------

/*
 * Cross-axis size of a resolved child before stretching. Content that wraps
 * along this axis gives way to the space the parent has for it.
 */
static int32_t prv_cross_base(const dtr_ui_flex_node_t *child, bool row, int32_t inner_cross)
{
    int32_t size;
    bool    sized;

    size  = row ? child->hyp_h : child->hyp_w;
    sized = (row ? child->size_h : child->size_w) >= 0;
    if (!sized && size > inner_cross && prv_wraps_along(child, !row)) {
        size = prv_bound_cross(child, row, inner_cross);
    }
    return size;
}

// Number of children, starting at `first`, that go on one line of `node`
static int32_t prv_line_length(const dtr_ui_flex_node_t *nodes,
                               const dtr_ui_flex_node_t *node,
                               int32_t                   first,
                               int32_t                   inner_main)
{
    int32_t kid;
    int32_t count;
    int32_t used;

    count = 0;
    used  = 0;
    for (kid = first; kid >= 0; kid = nodes[kid].next_sibling) {
        if (count > 0) {
            used += node->gap;
            if (node->wrap && used + nodes[kid].main_base > inner_main) {
                break;
            }
        }
        used += nodes[kid].main_base;
        ++count;
    }
    return count;
}

/*
 * Size the children of one line along the main axis, and record in its first
 * child the line's length, its cross size (that of its largest child), the
 * cross size its content asks for, the main-axis space left over and the
 * first child of the next line.
 */
static void prv_size_line(dtr_ui_flex_node_t       *nodes,
                          const dtr_ui_flex_node_t *node,
                          int32_t                   first,
                          int32_t                   inner_main)
{
    dtr_ui_flex_node_t *child;
    bool                row;
    int32_t             kid;
    int32_t             seen;
    int32_t             count;
    int32_t             avail;
    int32_t             cross;
    int32_t             flow;

    row   = prv_is_row(node);
    count = prv_line_length(nodes, node, first, inner_main);
    avail = inner_main - node->gap * (count - 1);
    prv_resolve_main(nodes, first, count, row, avail, !node->scroll);

    cross = 0;
    flow  = 0;
    kid   = first;
    for (seen = 0; seen < count; ++seen) {
        child = &nodes[kid];
        kid   = child->next_sibling;
        avail -= child->main_size;

        if (child->ratio_main) {
            // The cross size follows the main size, and is no longer auto
            child->cross_size =
                prv_bound_cross(child, row, prv_ratio(child, !row, child->main_size));
            if (row) {
                child->size_h = child->cross_size;
            } else {
                child->size_w = child->cross_size;
            }
        }
        if (child->cross_size > cross) {
            cross = child->cross_size;
        }
        if (child->flow_size > flow) {
            flow = child->flow_size;
        }
    }

    nodes[first].line_count = count;
    nodes[first].line_next  = kid;
    nodes[first].line_cross = cross;
    nodes[first].line_flow  = flow;
    nodes[first].line_free  = avail;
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

// Free cross-axis space placed before line `pos` of `count`
static int32_t prv_content_offset(uint8_t mode, int32_t leftover, int32_t pos, int32_t count)
{
    switch (mode) {
        case DTR_UI_FLEX_CONTENT_CENTER:
            return prv_justify_offset(DTR_UI_FLEX_JUSTIFY_CENTER, leftover, pos, count);
        case DTR_UI_FLEX_CONTENT_END:
            return prv_justify_offset(DTR_UI_FLEX_JUSTIFY_END, leftover, pos, count);
        case DTR_UI_FLEX_CONTENT_BETWEEN:
            return prv_justify_offset(DTR_UI_FLEX_JUSTIFY_BETWEEN, leftover, pos, count);
        case DTR_UI_FLEX_CONTENT_AROUND:
            return prv_justify_offset(DTR_UI_FLEX_JUSTIFY_AROUND, leftover, pos, count);
        case DTR_UI_FLEX_CONTENT_EVENLY:
            return prv_justify_offset(DTR_UI_FLEX_JUSTIFY_EVENLY, leftover, pos, count);
        default:
            return 0;
    }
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
    int32_t           limit;
    bool              pinned;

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
    pinned   = lead.unit != DTR_UI_FLEX_UNIT_AUTO || trail.unit != DTR_UI_FLEX_UNIT_AUTO;

    if (size < 0) {
        if (lead.unit != DTR_UI_FLEX_UNIT_AUTO && trail.unit != DTR_UI_FLEX_UNIT_AUTO) {
            size = box - lead_px - trail_px;
        } else {
            size = horizontal ? child->auto_w : child->auto_h;
            // Content that wraps along this axis stays inside the parent
            limit = pinned ? box - lead_px - trail_px : inner;
            if (size > limit && prv_wraps_along(child, horizontal)) {
                size = limit;
            }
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

/*
 * An absolute child with an aspect ratio and no size of its own takes one
 * size from a pair of opposite insets, or else from its content width, and
 * the other from the ratio.
 */
static void prv_absolute_ratio(const dtr_ui_flex_node_t *node, dtr_ui_flex_node_t *child)
{
    int32_t span;

    if (!prv_ratio_free(child)) {
        return;
    }
    if (child->left.unit != DTR_UI_FLEX_UNIT_AUTO && child->right.unit != DTR_UI_FLEX_UNIT_AUTO) {
        span          = node->rect.width - prv_len_px(child->left, node->rect.width, true, 0) -
                        prv_len_px(child->right, node->rect.width, true, 0);
        child->size_h = prv_ratio(child, false, prv_bound_main(child, true, span));
    } else if (child->top.unit != DTR_UI_FLEX_UNIT_AUTO &&
               child->bottom.unit != DTR_UI_FLEX_UNIT_AUTO) {
        span          = node->rect.height - prv_len_px(child->top, node->rect.height, true, 0) -
                        prv_len_px(child->bottom, node->rect.height, true, 0);
        child->size_w = prv_ratio(child, true, prv_bound_main(child, false, span));
    } else {
        child->size_h = prv_ratio(child, false, prv_bound_main(child, true, child->auto_w));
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
        prv_absolute_ratio(node, child);
        prv_absolute_axis(node, child, true);
        prv_absolute_axis(node, child, false);
    }
}

/*
 * Set the rects of one line of children. `line_pos` and `line_cross` are the
 * line's offset and size on the cross axis of the parent's content box.
 * Returns the cross size of the largest child.
 */
static int32_t prv_place_line(dtr_ui_flex_node_t       *nodes,
                              const dtr_ui_flex_node_t *node,
                              int32_t                   first,
                              int32_t                   line_pos,
                              int32_t                   line_cross)
{
    dtr_ui_flex_node_t *child;
    bool                row;
    int32_t             kid;
    int32_t             pos;
    int32_t             count;
    int32_t             leftover;
    int32_t             inner_w;
    int32_t             inner_h;
    int32_t             cursor;
    int32_t             main_pos;
    int32_t             cross_pos;
    int32_t             cross_size;
    int32_t             span;
    int32_t             largest;
    uint8_t             align;

    row      = prv_is_row(node);
    count    = nodes[first].line_count;
    leftover = nodes[first].line_free;
    inner_w  = prv_clamp_size(node->rect.width - node->pad_left - node->pad_right);
    inner_h  = prv_clamp_size(node->rect.height - node->pad_top - node->pad_bottom);
    span     = row ? inner_w : inner_h;
    cursor   = 0;
    largest  = 0;
    kid      = first;

    // A scroll area keeps its overflow after the start, where scrolling reaches it
    if (node->scroll && leftover < 0) {
        span -= leftover;
        leftover = 0;
    }

    for (pos = 0; pos < count; ++pos) {
        child = &nodes[kid];
        kid   = child->next_sibling;

        main_pos = cursor + prv_justify_offset(node->justify, leftover, pos, count);
        cursor += child->main_size + node->gap;
        if (prv_is_reverse(node)) {
            main_pos = span - main_pos - child->main_size;
        }

        align = prv_align_of(node, child);
        if ((row ? child->size_h : child->size_w) < 0 && align == DTR_UI_FLEX_ALIGN_STRETCH) {
            cross_size = prv_bound_cross(child, row, line_cross);
        } else {
            cross_size = child->cross_size;
        }
        cross_pos = line_pos;
        if (!node->scroll || cross_size <= line_cross) {
            cross_pos += prv_align_offset(align, line_cross, cross_size);
        }
        if (cross_size > largest) {
            largest = cross_size;
        }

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
    return largest;
}

/*
 * Place the lines of a wrapping node on its cross axis, `total` being the
 * space they and the gaps between them need.
 */
static void prv_place_lines(dtr_ui_flex_node_t       *nodes,
                            const dtr_ui_flex_node_t *node,
                            int32_t                   lines,
                            int32_t                   total,
                            int32_t                   inner_cross)
{
    int32_t kid;
    int32_t pos;
    int32_t leftover;
    int32_t cursor;
    int32_t offset;
    int32_t line_cross;
    bool    stretch;

    leftover = inner_cross - total;
    if (node->scroll && leftover < 0) {
        leftover = 0;
    }
    stretch = node->align_content == DTR_UI_FLEX_CONTENT_STRETCH && leftover > 0;
    cursor  = 0;
    pos     = 0;

    for (kid = node->first_child; kid >= 0; kid = nodes[kid].line_next) {
        line_cross = nodes[kid].line_cross;
        offset     = 0;
        if (stretch) {
            // Whole pixels that add up to exactly the free space
            line_cross += leftover * (pos + 1) / lines - leftover * pos / lines;
        } else {
            offset = prv_content_offset(node->align_content, leftover, pos, lines);
        }
        (void)prv_place_line(nodes, node, kid, cursor + offset, line_cross);
        cursor += line_cross + node->line_gap;
        ++pos;
    }
}

/*
 * A child with an aspect ratio and no size of its own. If it has a basis or
 * grows, if the parent wraps or if it is not stretched, its cross size will
 * follow its main size once that is settled. Otherwise its main size follows
 * the cross size it is stretched to, which is known now.
 */
static void
prv_apply_ratio(const dtr_ui_flex_node_t *node, dtr_ui_flex_node_t *child, int32_t inner_cross)
{
    bool row;

    child->ratio_main = false;
    if (!prv_ratio_free(child)) {
        return;
    }
    if (child->basis.unit != DTR_UI_FLEX_UNIT_AUTO || child->grow > 0.0f || node->wrap ||
        prv_align_of(node, child) != DTR_UI_FLEX_ALIGN_STRETCH) {
        child->ratio_main = true;
        return;
    }
    row               = prv_is_row(node);
    child->cross_size = prv_bound_cross(child, row, inner_cross);
    child->main_base  = prv_bound_main(child, row, prv_ratio(child, row, child->cross_size));
}

// Record the size a node's content needs, which is at least the node's own
static void prv_set_extent(dtr_ui_flex_node_t *node, int32_t content_w, int32_t content_h)
{
    node->extent_w = prv_clamp_size(content_w + node->pad_left + node->pad_right);
    node->extent_h = prv_clamp_size(content_h + node->pad_top + node->pad_bottom);
    if (node->extent_w < node->rect.width) {
        node->extent_w = node->rect.width;
    }
    if (node->extent_h < node->rect.height) {
        node->extent_h = node->rect.height;
    }
}

/*
 * Set the rect of every child of `idx`, whose own rect is already final.
 * Returns true if the node wraps and its lines turned out to need a different
 * size from the one its content size was based on.
 *
 * That size is added up from the children's content sizes, as in pass 1, not
 * from their rects: a child sized as a percentage of this node must not feed
 * back into the size of the node.
 */
static bool prv_arrange(dtr_ui_flex_node_t *nodes, int32_t idx)
{
    dtr_ui_flex_node_t *node;
    dtr_ui_flex_node_t *child;
    bool                row;
    int32_t             kid;
    int32_t             lines;
    int32_t             total;
    int32_t             flow;
    int32_t             used;
    int32_t             across;
    int32_t             inner_w;
    int32_t             inner_h;
    int32_t             inner_main;
    int32_t             inner_cross;

    node = &nodes[idx];
    prv_arrange_absolute(nodes, node);
    if (node->child_count == 0) {
        // A measured leaf's content is as high as the last measurement says
        across = node->measure && node->flow_cross >= 0 ? node->flow_cross : node->content_h;
        prv_set_extent(node, node->content_w, across);
        return false;
    }

    row         = prv_is_row(node);
    inner_w     = prv_clamp_size(node->rect.width - node->pad_left - node->pad_right);
    inner_h     = prv_clamp_size(node->rect.height - node->pad_top - node->pad_bottom);
    inner_main  = row ? inner_w : inner_h;
    inner_cross = row ? inner_h : inner_w;

    for (kid = node->first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        child = &nodes[kid];
        // Still the size from pass 1, where percentages count as auto
        child->flow_size = row ? child->hyp_h : child->hyp_w;
        prv_resolve(child, inner_w, inner_h, true);
        child->main_base  = prv_main_base(child, row, inner_main, true);
        child->cross_size = prv_cross_base(child, row, inner_cross);
        prv_apply_ratio(node, child, inner_cross);
    }

    lines = 0;
    total = 0;
    flow  = 0;
    used  = 0;
    for (kid = node->first_child; kid >= 0; kid = nodes[kid].line_next) {
        prv_size_line(nodes, node, kid, inner_main);
        total += nodes[kid].line_cross;
        flow += nodes[kid].line_flow;
        if (inner_main - nodes[kid].line_free > used) {
            used = inner_main - nodes[kid].line_free;
        }
        ++lines;
    }

    if (!node->wrap) {
        // Everything is on one line, which fills the node
        across = prv_place_line(nodes, node, node->first_child, 0, inner_cross);
        prv_set_extent(node, row ? used : across, row ? across : used);
        return false;
    }

    total += node->line_gap * (lines - 1);
    prv_place_lines(nodes, node, lines, total, inner_cross);
    prv_set_extent(node, row ? used : total, row ? total : used);

    node->flow_cross = prv_clamp_size(flow + node->line_gap * (lines - 1));
    return node->flow_cross != node->flow_used;
}

/*
 * Ask for the content height of a measured leaf at the width it now has.
 * Returns true if that differs from the height its size was based on.
 */
static bool
prv_remeasure(dtr_ui_flex_node_t *nodes, int32_t idx, dtr_ui_flex_measure_fn measure, void *user)
{
    dtr_ui_flex_node_t *node;
    int32_t             width;

    node = &nodes[idx];
    if (!node->measure || node->child_count > 0) {
        return false;
    }
    width = prv_clamp_size(node->rect.width - node->pad_left - node->pad_right);
    if (width != node->flow_width) {
        node->flow_width = width;
        node->flow_cross = prv_clamp_size(measure(user, idx, width));
    }
    return node->flow_cross != node->flow_used;
}

/*
 * One layout pass over the linked tree: content sizes from the leaves up,
 * then rects from the root down.
 * Returns true if wrapped content turned out to need a different size, so
 * another pass is due.
 */
static bool prv_layout_pass(dtr_ui_flex_node_t    *nodes,
                            int32_t                count,
                            dtr_ui_flex_measure_fn measure,
                            void                  *user)
{
    int32_t idx;
    bool    changed;

    for (idx = count - 1; idx >= 0; --idx) {
        if (!nodes[idx].skipped) {
            prv_measure(nodes, idx);
        }
    }

    changed = false;
    for (idx = 0; idx < count; ++idx) {
        if (!nodes[idx].skipped) {
            if (prv_arrange(nodes, idx)) {
                changed = true;
            }
            if (measure != NULL && prv_remeasure(nodes, idx, measure, user)) {
                changed = true;
            }
            continue;
        }
        // Parents come first, so the rect this collapses onto is already final
        if (idx > 0) {
            nodes[idx].rect.pos_x = nodes[nodes[idx].parent].rect.pos_x;
            nodes[idx].rect.pos_y = nodes[nodes[idx].parent].rect.pos_y;
        }
        nodes[idx].rect.width  = 0;
        nodes[idx].rect.height = 0;
        nodes[idx].extent_w    = 0;
        nodes[idx].extent_h    = 0;
    }
    return changed;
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
    return dtr_ui_flex_solve_measured(nodes, count, root, NULL, NULL);
}

bool dtr_ui_flex_solve_measured(dtr_ui_flex_node_t    *nodes,
                                int32_t                count,
                                dtr_ui_rect_t          root,
                                dtr_ui_flex_measure_fn measure,
                                void                  *user)
{
    int32_t idx;
    int32_t parent;
    int32_t pass;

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

    nodes[0].rect.pos_x  = prv_clamp_pos(root.pos_x);
    nodes[0].rect.pos_y  = prv_clamp_pos(root.pos_y);
    nodes[0].rect.width  = prv_clamp_size(root.width);
    nodes[0].rect.height = prv_clamp_size(root.height);

    /*
     * The size of wrapped content is only known after it has been laid out,
     * and a parent can only take it into account in the pass after that. Each
     * pass settles one more level of nesting.
     */
    for (pass = 0; pass < DTR_UI_FLEX_MAX_PASSES; ++pass) {
        if (!prv_layout_pass(nodes, count, measure, user)) {
            break;
        }
    }
    return true;
}
