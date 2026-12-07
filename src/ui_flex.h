/**
 * \file            ui_flex.h
 * \brief           Flexbox-style layout solver (no SDL or graphics dependency)
 *
 * The caller owns a flat array of nodes describing a tree. Every node names
 * its parent by index and must come after it in the array, so node 0 is the
 * root. Children are laid out in array order. The solver allocates nothing.
 *
 * Percentages of a size, limit or basis refer to the parent's content box (its
 * rect minus padding). A percentage does not count towards the content size of
 * an auto-sized parent; it is resolved once the parent's size is known.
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
/** Largest percentage; larger inputs are clamped. */
#define DTR_UI_FLEX_MAX_PERCENT 10000.0f

/** No parent (root node). */
#define DTR_UI_FLEX_NONE (-1)

/** Main axis runs left to right. */
#define DTR_UI_FLEX_ROW 0
/** Main axis runs top to bottom. */
#define DTR_UI_FLEX_COL 1
/** Main axis runs right to left: the first child sits at the right edge. */
#define DTR_UI_FLEX_ROW_REVERSE 2
/** Main axis runs bottom to top: the first child sits at the bottom edge. */
#define DTR_UI_FLEX_COL_REVERSE 3
/** Number of directions. */
#define DTR_UI_FLEX_DIR_COUNT 4

/** Length is not set: content size, no limit, or no inset. */
#define DTR_UI_FLEX_UNIT_AUTO 0
/** Length is in pixels. */
#define DTR_UI_FLEX_UNIT_PX 1
/** Length is a percentage of the parent. */
#define DTR_UI_FLEX_UNIT_PERCENT 2

/** Laid out with its siblings; insets shift it from that place. */
#define DTR_UI_FLEX_POSITION_RELATIVE 0
/** Taken out of the flow and placed against the parent's rect by its insets. */
#define DTR_UI_FLEX_POSITION_ABSOLUTE 1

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
 * \brief           A length in pixels or percent, or unset (auto)
 *
 * A zeroed value is auto. Build others with dtr_ui_flex_px() and
 * dtr_ui_flex_percent().
 */
typedef struct dtr_ui_flex_len {
    float   value; /**< Pixels or percent, depending on \c unit */
    uint8_t unit;  /**< DTR_UI_FLEX_UNIT_* */
} dtr_ui_flex_len_t;

/**
 * \brief           One node of a layout tree
 *
 * Explicit sizes include padding. Auto sizes are the content size plus
 * padding, where the content of a container is its in-flow children and the
 * content of a leaf is \c content_w by \c content_h.
 *
 * The root always fills the rect given to dtr_ui_flex_solve(): its size,
 * limits, basis, position and insets are ignored.
 */
typedef struct dtr_ui_flex_node {
    int32_t parent;     /**< Parent index, or DTR_UI_FLEX_NONE for the root */
    uint8_t dir;        /**< DTR_UI_FLEX_ROW, COL, ROW_REVERSE or COL_REVERSE */
    uint8_t justify;    /**< DTR_UI_FLEX_JUSTIFY_* for the children */
    uint8_t align;      /**< DTR_UI_FLEX_ALIGN_* for the children */
    uint8_t align_self; /**< DTR_UI_FLEX_ALIGN_*, AUTO inherits the parent's */
    uint8_t position;   /**< DTR_UI_FLEX_POSITION_* */
    bool    hidden;     /**< Takes no space; it and its subtree get empty rects */

    dtr_ui_flex_len_t width;  /**< Auto sizes to the content */
    dtr_ui_flex_len_t height; /**< Auto sizes to the content */
    dtr_ui_flex_len_t basis;  /**< Main-axis size before grow and shrink; auto uses
                                   \c width or \c height */
    dtr_ui_flex_len_t min_w;  /**< Minimum width; auto is 0 */
    dtr_ui_flex_len_t max_w;  /**< Maximum width; auto is no limit */
    dtr_ui_flex_len_t min_h;  /**< Minimum height; auto is 0 */
    dtr_ui_flex_len_t max_h;  /**< Maximum height; auto is no limit */
    dtr_ui_flex_len_t left;   /**< Inset from the left edge; may be negative */
    dtr_ui_flex_len_t top;    /**< Inset from the top edge; may be negative */
    dtr_ui_flex_len_t right;  /**< Inset from the right edge; \c left wins if both
                                   are set and the width is known */
    dtr_ui_flex_len_t bottom; /**< Inset from the bottom edge; \c top wins likewise */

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
    int32_t first_abs;
    int32_t next_sibling;
    int32_t child_count;
    int32_t depth;
    int32_t auto_w;
    int32_t auto_h;
    int32_t size_w;
    int32_t size_h;
    int32_t lim_min_w;
    int32_t lim_max_w;
    int32_t lim_min_h;
    int32_t lim_max_h;
    int32_t hyp_w;
    int32_t hyp_h;
    int32_t main_base;
    int32_t main_size;
    int32_t violation;
    double  factor;
    bool    frozen;
    bool    skipped;
} dtr_ui_flex_node_t;

/**
 * \brief           Make an unset length: content size, no limit, or no inset
 * \return          The length
 */
dtr_ui_flex_len_t dtr_ui_flex_auto(void);

/**
 * \brief           Make a length in pixels
 * \param[in]       pixels: Whole pixels
 * \return          The length
 */
dtr_ui_flex_len_t dtr_ui_flex_px(int32_t pixels);

/**
 * \brief           Make a length that is a percentage of the parent
 * \param[in]       percent: 50.0f is half of the parent
 * \return          The length
 */
dtr_ui_flex_len_t dtr_ui_flex_percent(float percent);

/**
 * \brief           Reset a node to the defaults: auto size and basis, no
 *                  limits or insets, row direction, grow 0, shrink 1, justify
 *                  start, align stretch, relative position, not hidden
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
 * An absolute node is sized and placed against its parent's whole rect,
 * padding included. On an axis with no inset it goes where the parent's
 * \c justify or \c align would put a lone child. A hidden node, and every
 * node below it, gets a zero-size rect at its parent's position.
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
