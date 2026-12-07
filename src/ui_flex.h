/**
 * \file            ui_flex.h
 * \brief           Flexbox-style layout solver (no SDL or graphics dependency)
 *
 * The caller owns a flat array of nodes describing a tree. Every node names
 * its parent by index and must come after it in the array, so node 0 is the
 * root. Children are laid out in array order. The solver allocates nothing.
 */

#ifndef DTR_UI_FLEX_H
#define DTR_UI_FLEX_H

#include "ui.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** Maximum number of nodes in one layout tree. */
#define DTR_UI_FLEX_MAX_NODES 256
/** Maximum nesting depth of a layout tree (the root is depth 1). */
#define DTR_UI_FLEX_MAX_DEPTH 16
/** Largest size, padding or gap in pixels; larger inputs are clamped. */
#define DTR_UI_FLEX_MAX_SIZE 65536
/** Root positions are clamped to plus or minus this value. */
#define DTR_UI_FLEX_MAX_POS (1 << 24)
/** Largest grow or shrink factor; larger inputs are clamped. */
#define DTR_UI_FLEX_MAX_FACTOR 10000.0f

/** Width or height taken from the node's content. */
#define DTR_UI_FLEX_AUTO (-1)
/** No parent (root node), or no maximum size. */
#define DTR_UI_FLEX_NONE (-1)

/** Main axis runs left to right. */
#define DTR_UI_FLEX_ROW 0
/** Main axis runs top to bottom. */
#define DTR_UI_FLEX_COL 1

/** Pack children at the start of the main axis. */
#define DTR_UI_FLEX_JUSTIFY_START 0
/** Centre children on the main axis. */
#define DTR_UI_FLEX_JUSTIFY_CENTER 1
/** Pack children at the end of the main axis. */
#define DTR_UI_FLEX_JUSTIFY_END 2
/** Spread free space between children. */
#define DTR_UI_FLEX_JUSTIFY_BETWEEN 3
/** Spread free space around children (half-size space at the edges). */
#define DTR_UI_FLEX_JUSTIFY_AROUND 4
/** Spread free space evenly between children and the edges. */
#define DTR_UI_FLEX_JUSTIFY_EVENLY 5
/** Number of justify modes. */
#define DTR_UI_FLEX_JUSTIFY_COUNT 6

/** Use the parent's \c align (only valid for \c align_self). */
#define DTR_UI_FLEX_ALIGN_AUTO 0
/** Place at the start of the cross axis. */
#define DTR_UI_FLEX_ALIGN_START 1
/** Centre on the cross axis. */
#define DTR_UI_FLEX_ALIGN_CENTER 2
/** Place at the end of the cross axis. */
#define DTR_UI_FLEX_ALIGN_END 3
/** Fill the cross axis unless the child has an explicit size. */
#define DTR_UI_FLEX_ALIGN_STRETCH 4
/** Number of align modes. */
#define DTR_UI_FLEX_ALIGN_COUNT 5

/**
 * \brief           One node of a layout tree
 *
 * Explicit sizes include padding. Auto sizes are the content size plus
 * padding, where the content of a container is its children and the content
 * of a leaf is \c content_w by \c content_h.
 */
typedef struct dtr_ui_flex_node {
    int32_t parent;     /**< Parent index, or DTR_UI_FLEX_NONE for the root */
    uint8_t dir;        /**< DTR_UI_FLEX_ROW or DTR_UI_FLEX_COL */
    uint8_t justify;    /**< DTR_UI_FLEX_JUSTIFY_* for the children */
    uint8_t align;      /**< DTR_UI_FLEX_ALIGN_* for the children */
    uint8_t align_self; /**< DTR_UI_FLEX_ALIGN_*, AUTO inherits the parent's */
    int32_t width;      /**< Pixels, or DTR_UI_FLEX_AUTO */
    int32_t height;     /**< Pixels, or DTR_UI_FLEX_AUTO */
    int32_t min_w;      /**< Minimum width in pixels */
    int32_t max_w;      /**< Maximum width, or DTR_UI_FLEX_NONE */
    int32_t min_h;      /**< Minimum height in pixels */
    int32_t max_h;      /**< Maximum height, or DTR_UI_FLEX_NONE */
    int32_t content_w;  /**< Leaf content width (e.g. measured text) */
    int32_t content_h;  /**< Leaf content height */
    int32_t pad_top;    /**< Padding inside the top edge */
    int32_t pad_right;  /**< Padding inside the right edge */
    int32_t pad_bottom; /**< Padding inside the bottom edge */
    int32_t pad_left;   /**< Padding inside the left edge */
    int32_t gap;        /**< Space between adjacent children */
    float   grow;       /**< Share of free main-axis space to take */
    float   shrink;     /**< Share of main-axis overflow to give up */

    dtr_ui_rect_t rect; /**< Result: set by dtr_ui_flex_solve */

    // Solver scratch state; callers need not set or read these.
    int32_t first_child;
    int32_t next_sibling;
    int32_t child_count;
    int32_t depth;
    int32_t hyp_w;
    int32_t hyp_h;
    int32_t main_base;
    int32_t main_size;
    int32_t violation;
    double  factor;
    bool    frozen;
} dtr_ui_flex_node_t;

/**
 * \brief           Reset a node to the defaults: auto size, no limits, row
 *                  direction, grow 0, shrink 1, justify start, align stretch
 * \param[out]      node: Node to initialise
 * \param[in]       parent: Parent index, or DTR_UI_FLEX_NONE for the root
 */
void dtr_ui_flex_node_init(dtr_ui_flex_node_t *node, int32_t parent);

/**
 * \brief           Lay out a tree of nodes inside a rectangle
 *
 * The root node fills \p root. Every size is a whole number of pixels, and
 * grown or shrunk children plus gaps add up exactly to the space they share.
 * Out-of-range inputs are clamped in place. With no free space, the between,
 * around and evenly justify modes behave like start.
 *
 * \param[in,out]   nodes: Node array; \c rect of each node receives the result
 * \param[in]       count: Number of nodes (1 to DTR_UI_FLEX_MAX_NODES)
 * \param[in]       root: Rectangle the root node fills
 * \return          false if the tree is malformed: a bad count, a root with a
 *                  parent, a parent index that is not smaller than the node's
 *                  own index, or nesting deeper than DTR_UI_FLEX_MAX_DEPTH
 */
bool dtr_ui_flex_solve(dtr_ui_flex_node_t *nodes, int32_t count, dtr_ui_rect_t root);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_UI_FLEX_H
