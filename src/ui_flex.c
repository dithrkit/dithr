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

// Negative means "auto" or "none"; anything else is a clamped size
static int32_t prv_clamp_optional(int32_t val)
{
    if (val < 0) {
        return -1;
    }
    return prv_clamp_size(val);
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

static void prv_normalise(dtr_ui_flex_node_t *node)
{
    if (node->dir != DTR_UI_FLEX_COL) {
        node->dir = DTR_UI_FLEX_ROW;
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

    node->width  = prv_clamp_optional(node->width);
    node->height = prv_clamp_optional(node->height);
    node->min_w  = prv_clamp_size(node->min_w);
    node->min_h  = prv_clamp_size(node->min_h);
    node->max_w  = prv_clamp_optional(node->max_w);
    node->max_h  = prv_clamp_optional(node->max_h);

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
    node->next_sibling = DTR_UI_FLEX_NONE;
    node->child_count  = 0;
}

// ---- Size limits -------------------------------------------------------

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
        return prv_bound(val, node->min_w, node->max_w);
    }
    return prv_bound(val, node->min_h, node->max_h);
}

static int32_t prv_bound_cross(const dtr_ui_flex_node_t *node, bool row, int32_t val)
{
    return prv_bound_main(node, !row, val);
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
    int32_t                   auto_w;
    int32_t                   auto_h;

    node      = &nodes[idx];
    row       = node->dir == DTR_UI_FLEX_ROW;
    sum_main  = 0;
    max_cross = 0;

    for (kid = node->first_child; kid >= 0; kid = nodes[kid].next_sibling) {
        child = &nodes[kid];
        sum_main += row ? child->hyp_w : child->hyp_h;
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

    auto_w = prv_clamp_size(inner_w) + node->pad_left + node->pad_right;
    auto_h = prv_clamp_size(inner_h) + node->pad_top + node->pad_bottom;

    node->hyp_w = prv_bound(node->width >= 0 ? node->width : auto_w, node->min_w, node->max_w);
    node->hyp_h = prv_bound(node->height >= 0 ? node->height : auto_h, node->min_h, node->max_h);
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

// Grow or shrink the children of `parent` to fit `avail` pixels on the main axis
static void prv_resolve_main(dtr_ui_flex_node_t *nodes, int32_t parent, bool row, int32_t avail)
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
        child->main_base = row ? child->hyp_w : child->hyp_h;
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

// Set the rect of every child of `idx`, whose own rect is already final
static void prv_arrange(dtr_ui_flex_node_t *nodes, int32_t idx)
{
    const dtr_ui_flex_node_t *node;
    dtr_ui_flex_node_t       *child;
    bool                      row;
    int32_t                   kid;
    int32_t                   pos;
    int32_t                   inner_main;
    int32_t                   inner_cross;
    int32_t                   avail;
    int32_t                   leftover;
    int32_t                   cursor;
    int32_t                   main_pos;
    int32_t                   cross_pos;
    int32_t                   cross_size;
    int32_t                   explicit_cross;
    uint8_t                   align;

    node = &nodes[idx];
    if (node->child_count == 0) {
        return;
    }
    row = node->dir == DTR_UI_FLEX_ROW;

    inner_main  = node->rect.width - node->pad_left - node->pad_right;
    inner_cross = node->rect.height - node->pad_top - node->pad_bottom;
    if (!row) {
        cursor      = inner_main;
        inner_main  = inner_cross;
        inner_cross = cursor;
    }
    if (inner_main < 0) {
        inner_main = 0;
    }
    if (inner_cross < 0) {
        inner_cross = 0;
    }

    avail = inner_main - node->gap * (node->child_count - 1);
    prv_resolve_main(nodes, idx, row, avail);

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

        align = child->align_self != DTR_UI_FLEX_ALIGN_AUTO ? child->align_self : node->align;
        explicit_cross = row ? child->height : child->width;
        if (explicit_cross < 0 && align == DTR_UI_FLEX_ALIGN_STRETCH) {
            cross_size = prv_bound_cross(child, row, inner_cross);
        } else {
            cross_size = row ? child->hyp_h : child->hyp_w;
        }

        cross_pos = 0;
        if (align == DTR_UI_FLEX_ALIGN_CENTER) {
            cross_pos = (inner_cross - cross_size) / 2;
        } else if (align == DTR_UI_FLEX_ALIGN_END) {
            cross_pos = inner_cross - cross_size;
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
    }
}

// ---- Public API --------------------------------------------------------

void dtr_ui_flex_node_init(dtr_ui_flex_node_t *node, int32_t parent)
{
    memset(node, 0, sizeof(*node));
    node->parent       = parent;
    node->dir          = DTR_UI_FLEX_ROW;
    node->justify      = DTR_UI_FLEX_JUSTIFY_START;
    node->align        = DTR_UI_FLEX_ALIGN_STRETCH;
    node->align_self   = DTR_UI_FLEX_ALIGN_AUTO;
    node->width        = DTR_UI_FLEX_AUTO;
    node->height       = DTR_UI_FLEX_AUTO;
    node->max_w        = DTR_UI_FLEX_NONE;
    node->max_h        = DTR_UI_FLEX_NONE;
    node->shrink       = 1.0f;
    node->first_child  = DTR_UI_FLEX_NONE;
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

    for (idx = 0; idx < count; ++idx) {
        prv_normalise(&nodes[idx]);
    }

    // Link children; walking backwards keeps each list in array order
    for (idx = count - 1; idx > 0; --idx) {
        parent                    = nodes[idx].parent;
        nodes[idx].next_sibling   = nodes[parent].first_child;
        nodes[parent].first_child = idx;
        nodes[parent].child_count++;
    }

    for (idx = count - 1; idx >= 0; --idx) {
        prv_measure(nodes, idx);
    }

    nodes[0].rect.pos_x  = prv_clamp_pos(root.pos_x);
    nodes[0].rect.pos_y  = prv_clamp_pos(root.pos_y);
    nodes[0].rect.width  = prv_clamp_size(root.width);
    nodes[0].rect.height = prv_clamp_size(root.height);

    for (idx = 0; idx < count; ++idx) {
        prv_arrange(nodes, idx);
    }
    return true;
}
