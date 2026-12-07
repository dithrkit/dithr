/**
 * \file            fuzz_ui_flex.c
 * \brief           Fuzz harness for the flexbox-style layout solver
 *
 * Builds a node array from arbitrary bytes, including hostile sizes, factors
 * and parent links, and checks that every accepted tree produces sane rects
 * and that the sizes of wrapped content settle.
 */

#include "console_defs.h"
#include "ui_flex.h"

#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>
#include <string.h>

// A few extra slots so over-long trees reach the solver's own count check
#define FUZZ_MAX_NODES (DTR_UI_FLEX_MAX_NODES + 4)

// Furthest a rect can sit from the origin: root offset plus every node's
// size, gap, padding and insets stacked along one axis
#define FUZZ_MAX_COORD ((int64_t)DTR_UI_FLEX_MAX_POS + (int64_t)8 * 256 * DTR_UI_FLEX_MAX_SIZE)

typedef struct fuzz_reader {
    const uint8_t *data;
    size_t         size;
    size_t         pos;
} fuzz_reader_t;

static dtr_ui_flex_node_t fuzz_nodes[FUZZ_MAX_NODES];
static bool               fuzz_gone[FUZZ_MAX_NODES];
static int32_t            fuzz_count;

static uint8_t prv_u8(fuzz_reader_t *reader)
{
    if (reader->pos >= reader->size) {
        return 0;
    }
    return reader->data[reader->pos++];
}

// Mostly small values, sometimes the "auto" sentinel or four raw bytes
static int32_t prv_i32(fuzz_reader_t *reader)
{
    uint8_t  mode;
    uint32_t raw;

    mode = prv_u8(reader);
    if (mode < 200) {
        return (int32_t)mode;
    }
    if (mode < 230) {
        return -1;
    }
    raw = (uint32_t)prv_u8(reader);
    raw |= (uint32_t)prv_u8(reader) << 8;
    raw |= (uint32_t)prv_u8(reader) << 16;
    raw |= (uint32_t)prv_u8(reader) << 24;
    return (int32_t)raw;
}

// Small factors, or raw bits (NaN, infinity, negatives, denormals)
static float prv_f32(fuzz_reader_t *reader)
{
    uint8_t  mode;
    uint32_t raw;
    float    val;

    mode = prv_u8(reader);
    if (mode < 220) {
        return (float)(mode % 8);
    }
    raw = (uint32_t)prv_i32(reader);
    memcpy(&val, &raw, sizeof(val));
    return val;
}

// Mostly whole pixels or percentages, sometimes a raw unit and value
static dtr_ui_flex_len_t prv_len(fuzz_reader_t *reader)
{
    dtr_ui_flex_len_t len;
    uint8_t           mode;

    mode = prv_u8(reader);
    if (mode < 90) {
        return dtr_ui_flex_auto();
    }
    if (mode < 170) {
        return dtr_ui_flex_px((int32_t)prv_u8(reader) - 32);
    }
    if (mode < 240) {
        return dtr_ui_flex_percent((float)prv_u8(reader) - 32.0f);
    }
    len.unit  = prv_u8(reader);
    len.value = prv_f32(reader);
    return len;
}

/*
 * Content height of a measured leaf: more lines the narrower it is. Depends
 * only on the node and the width, as a real text measurement would, and gives
 * some nodes an out-of-range answer.
 */
static int32_t prv_measure(void *user, int32_t index, int32_t width)
{
    const dtr_ui_flex_node_t *node;
    int64_t                   height;

    (void)user;
    if (index < 0 || index >= fuzz_count || width < 0 || width > DTR_UI_FLEX_MAX_SIZE) {
        abort();
    }
    node = &fuzz_nodes[index];
    if (!node->measure || node->child_count > 0) {
        abort();
    }
    if (node->content_h == 7) {
        return INT32_MIN;
    }
    if (node->content_h == 8) {
        return INT32_MAX;
    }
    height = ((int64_t)node->content_w / (width + 1) + 1) * (node->content_h % 32 + 1);
    return height > INT32_MAX ? INT32_MAX : (int32_t)height;
}

// Does the node hold wrapped content whose size the solver works out?
static bool prv_flows(const dtr_ui_flex_node_t *node)
{
    return node->child_count > 0 ? node->wrap : node->measure;
}

static void prv_fill_node(fuzz_reader_t *reader, dtr_ui_flex_node_t *node, int32_t idx)
{
    uint8_t link;

    // Usually a valid earlier node, sometimes anything at all
    link = prv_u8(reader);
    if (idx == 0) {
        node->parent = link == 255 ? prv_i32(reader) : DTR_UI_FLEX_NONE;
    } else if (link == 255) {
        node->parent = prv_i32(reader);
    } else {
        node->parent = (int32_t)(link % idx);
    }

    node->dir        = prv_u8(reader);
    node->justify    = prv_u8(reader);
    node->align      = prv_u8(reader);
    node->align_self = prv_u8(reader);
    node->position   = prv_u8(reader);
    node->hidden     = prv_u8(reader) > 230;

    node->align_content = prv_u8(reader);
    node->wrap          = prv_u8(reader) > 150;
    node->measure       = prv_u8(reader) > 150;
    node->line_gap      = prv_i32(reader);
    node->scroll        = prv_u8(reader) > 200;
    node->snap_w        = prv_i32(reader) % 40;
    node->snap_h        = prv_i32(reader);
    node->aspect        = prv_u8(reader) > 200 ? prv_f32(reader) / 2.0f : 0.0f;

    node->width      = prv_len(reader);
    node->height     = prv_len(reader);
    node->basis      = prv_len(reader);
    node->min_w      = prv_len(reader);
    node->max_w      = prv_len(reader);
    node->min_h      = prv_len(reader);
    node->max_h      = prv_len(reader);
    node->left       = prv_len(reader);
    node->top        = prv_len(reader);
    node->right      = prv_len(reader);
    node->bottom     = prv_len(reader);
    node->content_w  = prv_i32(reader);
    node->content_h  = prv_i32(reader);
    node->pad_top    = prv_i32(reader);
    node->pad_right  = prv_i32(reader);
    node->pad_bottom = prv_i32(reader);
    node->pad_left   = prv_i32(reader);
    node->gap        = prv_i32(reader);
    node->grow       = prv_f32(reader);
    node->shrink     = prv_f32(reader);
}

// libFuzzer entry point
int LLVMFuzzerTestOneInput(const uint8_t *data, size_t size)
{
    fuzz_reader_t reader;
    dtr_ui_rect_t root;
    int32_t       count;
    int32_t       idx;
    bool          settles;

    // Skip very large inputs
    if (size > 8192) {
        return 0;
    }

    reader.data = data;
    reader.size = size;
    reader.pos  = 0;

    count = (int32_t)prv_u8(&reader);
    count |= (int32_t)(prv_u8(&reader) & 1) << 8;
    if (count > FUZZ_MAX_NODES) {
        count = FUZZ_MAX_NODES;
    }

    root.pos_x  = prv_i32(&reader);
    root.pos_y  = prv_i32(&reader);
    root.width  = prv_i32(&reader);
    root.height = prv_i32(&reader);

    memset(fuzz_nodes, 0, sizeof(fuzz_nodes));
    for (idx = 0; idx < count; ++idx) {
        prv_fill_node(&reader, &fuzz_nodes[idx], idx);
    }

    fuzz_count = count;
    if (!dtr_ui_flex_solve_measured(fuzz_nodes, count, root, prv_measure, NULL)) {
        return 0;
    }

    /*
     * Wrapped sizes must settle within the pass limit unless a wrapping
     * column or an aspect ratio is involved: widths then depend on heights,
     * which can go round in circles.
     */
    settles = true;
    for (idx = 0; idx < count; ++idx) {
        const dtr_ui_flex_node_t *node = &fuzz_nodes[idx];

        // Hidden nodes and their subtrees are empty
        fuzz_gone[idx] = node->hidden || (idx > 0 && fuzz_gone[node->parent]);
        if (!fuzz_gone[idx] && node->wrap && node->child_count > 0 &&
            (node->dir == DTR_UI_FLEX_COL || node->dir == DTR_UI_FLEX_COL_REVERSE)) {
            settles = false;
        }
        if (!fuzz_gone[idx] && node->aspect > 0.0f) {
            settles = false;
        }
    }

    // Accepted trees must yield bounded, non-negative rects
    for (idx = 0; idx < count; ++idx) {
        const dtr_ui_flex_node_t *node = &fuzz_nodes[idx];
        const dtr_ui_rect_t      *rect = &node->rect;

        if (fuzz_gone[idx] &&
            (rect->width != 0 || rect->height != 0 || node->extent_w != 0 || node->extent_h != 0)) {
            abort();
        }
        // The content size is never less than the node, nor out of range
        if (node->extent_w < rect->width || node->extent_w > DTR_UI_FLEX_MAX_SIZE ||
            node->extent_h < rect->height || node->extent_h > DTR_UI_FLEX_MAX_SIZE) {
            abort();
        }
        if (settles && !fuzz_gone[idx] && prv_flows(node) && node->flow_cross != node->flow_used) {
            abort();
        }

        if (rect->width < 0 || rect->width > DTR_UI_FLEX_MAX_SIZE || rect->height < 0 ||
            rect->height > DTR_UI_FLEX_MAX_SIZE) {
            abort();
        }
        if (rect->pos_x < -FUZZ_MAX_COORD || rect->pos_x > FUZZ_MAX_COORD ||
            rect->pos_y < -FUZZ_MAX_COORD || rect->pos_y > FUZZ_MAX_COORD) {
            abort();
        }
    }
    return 0;
}
