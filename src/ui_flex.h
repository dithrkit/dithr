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
 *
 * A node that wraps lays its children out in lines, and a leaf that is
 * measured (wrapping text) takes its height from its width. The size such
 * content needs is only known once it has been laid out, so the solver repeats
 * its passes until those sizes stop changing.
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
/** Largest aspect ratio; its inverse is the smallest. Others are clamped. */
#define DTR_UI_FLEX_MAX_ASPECT 1000.0f
/** Most layout passes one solve makes while wrapped sizes settle. */
#define DTR_UI_FLEX_MAX_PASSES (DTR_UI_FLEX_MAX_DEPTH + 1)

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

/** Lines share the free cross-axis space, each growing by the same amount. */
#define DTR_UI_FLEX_CONTENT_STRETCH 0
/** Pack lines at the start of the cross axis. */
#define DTR_UI_FLEX_CONTENT_START 1
/** Centre lines on the cross axis. */
#define DTR_UI_FLEX_CONTENT_CENTER 2
/** Pack lines at the end of the cross axis. */
#define DTR_UI_FLEX_CONTENT_END 3
/** Spread free space between lines. */
#define DTR_UI_FLEX_CONTENT_BETWEEN 4
/** Spread free space around lines (half-size space at the edges). */
#define DTR_UI_FLEX_CONTENT_AROUND 5
/** Spread free space evenly between lines and the edges. */
#define DTR_UI_FLEX_CONTENT_EVENLY 6
/** Number of content align modes. */
#define DTR_UI_FLEX_CONTENT_COUNT 7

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
 * With \c wrap set, children that do not fit on the main axis continue on a
 * new line. Each line is as large on the cross axis as its largest child, and
 * \c align places a child within its line. A node whose content wraps (a
 * wrapping node, or a measured leaf) and that has no explicit size does not
 * overflow its parent on the parent's cross axis; on the main axis it shrinks
 * like any other child. An absolute one stays inside its parent's rect.
 *
 * With \c aspect set, a node keeps its width equal to its height times the
 * ratio. One explicit size gives the other. With neither, a node that has a
 * basis or grows, that sits in a wrapping parent or that is not stretched
 * takes its cross size from its main size; any other takes its main size from
 * the cross size it is stretched to. An auto-sized parent measures such a
 * node by its content, as it does a percentage.
 *
 * \c snap_w and \c snap_h round the node's content box down to a whole
 * number of cells, whatever decided its size; a minimum still wins. Space
 * given up on the main axis goes to siblings that grow.
 *
 * With \c scroll set, children keep their size when they do not fit, and no
 * alignment moves them before the start of the content box, so everything
 * can be reached by scrolling from the start.
 *
 * The root always fills the rect given to dtr_ui_flex_solve(): its size,
 * limits, basis, position and insets are ignored.
 */
typedef struct dtr_ui_flex_node {
    int32_t parent;        /**< Parent index, or DTR_UI_FLEX_NONE for the root */
    uint8_t dir;           /**< DTR_UI_FLEX_ROW, COL, ROW_REVERSE or COL_REVERSE */
    uint8_t justify;       /**< DTR_UI_FLEX_JUSTIFY_* for the children */
    uint8_t align;         /**< DTR_UI_FLEX_ALIGN_* for the children */
    uint8_t align_self;    /**< DTR_UI_FLEX_ALIGN_*, AUTO inherits the parent's */
    uint8_t position;      /**< DTR_UI_FLEX_POSITION_* */
    uint8_t align_content; /**< DTR_UI_FLEX_CONTENT_* for the lines of a wrapping node */
    bool    hidden;        /**< Takes no space; it and its subtree get empty rects */
    bool    wrap;          /**< Children that do not fit continue on a new line */
    bool    measure;       /**< Leaf: \c content_h is replaced by the measure callback's
                                answer for the width the leaf ends up with */
    bool scroll;           /**< Children overflow instead of shrinking */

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
    int32_t gap;        /**< Space between adjacent children on the main axis */
    int32_t line_gap;   /**< Space between the lines of a wrapping node */
    int32_t snap_w;     /**< Cell width the content box is rounded down to; 0 is off */
    int32_t snap_h;     /**< Cell height the content box is rounded down to; 0 is off */
    float   grow;       /**< Share of free main-axis space to take */
    float   shrink;     /**< Share of main-axis overflow to give up */
    float   aspect;     /**< Width divided by height to keep; 0 is off */

    dtr_ui_rect_t rect;     /**< Result: set by dtr_ui_flex_solve */
    int32_t       extent_w; /**< Result: width the content needs, padding included;
                                 at least the node's own width */
    int32_t extent_h;       /**< Result: height the content needs, likewise */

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
    int32_t cross_size;
    int32_t line_count;
    int32_t line_next;
    int32_t line_cross;
    int32_t line_flow;
    int32_t line_free;
    int32_t flow_size;
    int32_t flow_cross;
    int32_t flow_used;
    int32_t flow_width;
    int32_t violation;
    double  factor;
    bool    frozen;
    bool    ratio_main;
    bool    skipped;
} dtr_ui_flex_node_t;

/**
 * \brief           Content height of a measured leaf at a given content width
 * \param[in]       user: Pointer given to dtr_ui_flex_solve_measured()
 * \param[in]       index: Index of the leaf in the node array
 * \param[in]       width: Width of the leaf's content box in pixels
 * \return          Height the content needs at that width, in pixels
 */
typedef int32_t (*dtr_ui_flex_measure_fn)(void *user, int32_t index, int32_t width);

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
 *                  start, align and content align stretch, relative position,
 *                  not hidden, not wrapping, not measured, not scrolling, no
 *                  aspect ratio and no snapping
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
 * around and evenly modes of \c justify and \c align_content behave like start.
 *
 * \c extent_w and \c extent_h of each node receive the size its content
 * needs: its in-flow children with their gaps, or a leaf's content, plus
 * padding. Where that is more than the node's own size, the content overflows
 * by the difference, which is how far a scroll area can scroll.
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

/**
 * \brief           Lay out a tree whose measured leaves change height with
 *                  their width, such as wrapping text
 *
 * Works like dtr_ui_flex_solve(). In addition, every leaf with \c measure set
 * is given to \p measure with the width of its content box once that width is
 * known, and the answer replaces its \c content_h in the next pass.
 *
 * \param[in,out]   nodes: Node array; \c rect of each node receives the result
 * \param[in]       count: Number of nodes (1 to DTR_UI_FLEX_MAX_NODES)
 * \param[in]       root: Rectangle the root node fills
 * \param[in]       measure: Callback for measured leaves, or NULL to keep
 *                  their \c content_h
 * \param[in]       user: Passed to \p measure unchanged
 * \return          false if the tree is malformed, as for dtr_ui_flex_solve()
 */
bool dtr_ui_flex_solve_measured(dtr_ui_flex_node_t    *nodes,
                                int32_t                count,
                                dtr_ui_rect_t          root,
                                dtr_ui_flex_measure_fn measure,
                                void                  *user);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_UI_FLEX_H
