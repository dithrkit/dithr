/**
 * \file            ui_pointer.h
 * \brief           Pointer interaction for UI rects — presses with capture
 *                  and scroll areas
 */

#ifndef DTR_UI_POINTER_H
#define DTR_UI_POINTER_H

#include "ui.h"

#include <stddef.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** Number of pointer buttons tracked (left, middle, right). */
#define DTR_UI_POINTER_BUTTONS 3

/**
 * \brief           Pointer state for one frame, as the caller sampled it
 */
typedef struct dtr_ui_pointer_input {
    int32_t pos_x;
    int32_t pos_y;
    bool    down[DTR_UI_POINTER_BUTTONS];    /**< Button is down now */
    bool    pressed[DTR_UI_POINTER_BUTTONS]; /**< Button went down this frame */
    int32_t clicks[DTR_UI_POINTER_BUTTONS];  /**< Presses in a row at the latest press, as the
                                                  system counts them; 0 = not known */
    float    wheel_x;                        /**< Wheel notches this frame, right is positive */
    float    wheel_y;                        /**< Wheel notches this frame, up is positive */
    uint64_t frame;                          /**< Frame number; any value that changes per frame */
} dtr_ui_pointer_input_t;

/**
 * \brief           Which rect holds each button, kept between frames.
 *                  Zero-initialise before first use.
 */
typedef struct dtr_ui_pointer {
    uint64_t owner[DTR_UI_POINTER_BUTTONS];   /**< Id holding the button; 0 = none */
    bool     idle[DTR_UI_POINTER_BUTTONS];    /**< Button was up last frame while still held */
    bool     taken[DTR_UI_POINTER_BUTTONS];   /**< This frame's press already went to a rect */
    int32_t  start_x[DTR_UI_POINTER_BUTTONS]; /**< Where the pointer was when the hold began */
    int32_t  start_y[DTR_UI_POINTER_BUTTONS];
    uint64_t last[DTR_UI_POINTER_BUTTONS];   /**< Id that took the button's latest press; 0 = no
                                                  rect took it */
    uint64_t prior[DTR_UI_POINTER_BUTTONS];  /**< The same for the press before that one */
    int32_t  streak[DTR_UI_POINTER_BUTTONS]; /**< Presses in a row that id has taken */
    bool     wheel_taken[2];                 /**< This frame's sideways [0] and ordinary [1] wheel
                                                  already went to a scroll area */
    uint64_t wheel_owner[2];                 /**< Scroll area that last took each wheel */
    float    wheel_rem[2];                   /**< Part of a step it has not moved by yet */
    int32_t  grab;  /**< Pointer offset into the scrollbar thumb being dragged */
    uint64_t frame; /**< Frame of the last call */
} dtr_ui_pointer_t;

/**
 * \brief           What the pointer is doing to one rect this frame
 */
typedef struct dtr_ui_press {
    bool    hover;    /**< Pointer is over the rect and no other rect holds a button */
    bool    held;     /**< The button went down on the rect and is still down */
    bool    pressed;  /**< The button went down on the rect this frame */
    bool    released; /**< The button came up this frame after a press on the rect */
    bool    clicked;  /**< Released while the pointer was still over the rect */
    int32_t pos_x;    /**< Pointer position counted from the rect's top-left corner */
    int32_t pos_y;
    int32_t drag_x; /**< How far the pointer has moved since the press began; 0 without a press */
    int32_t drag_y;
    int32_t clicks; /**< Presses in a row on the rect, 2 for a double click; 0 without a press */
} dtr_ui_press_t;

/**
 * \brief           Turn an id string into the number used to track a rect
 * \param[in]       str: Id bytes (need not be NUL-terminated)
 * \param[in]       len: Number of bytes
 * \return          A non-zero hash; equal strings give equal ids
 */
uint64_t dtr_ui_pointer_id(const char *str, size_t len);

/**
 * \brief           Report what the pointer is doing to a rect and update which
 *                  rect holds the button.
 *
 * A press belongs to the rect it started on until the button comes up, even if
 * the pointer leaves the rect. While one rect holds a button, others report no
 * hover and take no presses. When rects overlap, the first one asked in a frame
 * takes the press. Ask about each id at most once per frame.
 *
 * The position is reported whether or not the pointer is over the rect. The
 * drag distance and the click count are reported while the rect holds the
 * button and on the frame the button comes up.
 *
 * The click count goes up when the system counts a press as one more in a row
 * (its double-click time and distance) and the press before it went to the
 * same rect. Any other press starts again at 1, and so does the press after
 * one that no rect took.
 *
 * \param[in,out]   ptr: State kept between frames
 * \param[in]       inp: This frame's pointer state
 * \param[in]       ident: Id from dtr_ui_pointer_id
 * \param[in]       rect: Hit area; an empty rect is never hit
 * \param[in]       button: Button index, 0..DTR_UI_POINTER_BUTTONS-1
 * \return          All false and 0 when an argument is out of range
 */
dtr_ui_press_t dtr_ui_press(dtr_ui_pointer_t             *ptr,
                            const dtr_ui_pointer_input_t *inp,
                            uint64_t                      ident,
                            dtr_ui_rect_t                 rect,
                            int32_t                       button);

/**
 * \brief           A scroll area along one axis. `pos`, `size`, `content` and
 *                  `step` share one unit of the caller's choice (pixels, rows…).
 */
typedef struct dtr_ui_scroll_spec {
    dtr_ui_rect_t view;       /**< Where the content shows; the wheel works over it */
    dtr_ui_rect_t bar;        /**< Scrollbar track; empty for no scrollbar */
    bool          horizontal; /**< Scrolls sideways; the bar runs along its width */
    int32_t       pos;        /**< Current position */
    int32_t       size;       /**< How much of the content shows at once */
    int32_t       content;    /**< Total amount of content */
    int32_t       step;       /**< Distance per wheel notch */
    int32_t       min_thumb;  /**< Shortest thumb, in pixels */
} dtr_ui_scroll_spec_t;

/**
 * \brief           Result of dtr_ui_scroll
 */
typedef struct dtr_ui_scroll {
    int32_t       pos;       /**< New position, within 0..max */
    int32_t       max;       /**< Furthest position; 0 when everything shows */
    dtr_ui_rect_t thumb;     /**< Scrollbar thumb, valid when has_thumb */
    bool          has_thumb; /**< There is a bar and something to scroll */
    bool          dragging;  /**< The thumb is being dragged */
} dtr_ui_scroll_t;

/**
 * \brief           Move a scroll position with the wheel and its scrollbar, and
 *                  keep it within the content.
 *
 * The wheel applies when the pointer is over the view or the bar; when scroll
 * areas overlap, the first one asked in a frame that has something to scroll
 * takes it. A horizontal area takes the sideways wheel when that moved and the
 * ordinary wheel otherwise, so a view that scrolls both ways follows a trackpad
 * on both axes: ask about its vertical area first. Fractions of a step (a slow trackpad) are
 * carried over to the next frame, so the position only ever moves by whole units. A press on the
 * bar (button 0) drags the thumb; a press beside the thumb first centres the thumb on the pointer.
 * Negative sizes count as 0.
 *
 * \param[in,out]   ptr: State kept between frames
 * \param[in]       inp: This frame's pointer state
 * \param[in]       ident: Id from dtr_ui_pointer_id; the bar is tracked under it
 * \param[in]       spec: The scroll area
 * \return          The clamped position alone when an argument is NULL or
 *                  ident is 0
 */
dtr_ui_scroll_t dtr_ui_scroll(dtr_ui_pointer_t             *ptr,
                              const dtr_ui_pointer_input_t *inp,
                              uint64_t                      ident,
                              const dtr_ui_scroll_spec_t   *spec);

/**
 * \brief           A grid of equal cells laid over a rect
 */
typedef struct dtr_ui_cell_spec {
    dtr_ui_rect_t rect;   /**< Where the grid shows; cells count from its top-left corner */
    dtr_ui_rect_t hit;    /**< Part of rect that can be hit: rect itself, or less in a group */
    int32_t       cell_w; /**< Cell size in pixels */
    int32_t       cell_h;
    int32_t       first_col; /**< Column showing at the left edge of rect (scroll position) */
    int32_t       first_row; /**< Row showing at the top edge of rect */
    int32_t       cols;      /**< Columns in the grid; 0 or less = as many whole cells as fit */
    int32_t       count;     /**< Number of cells; negative = no limit */
} dtr_ui_cell_spec_t;

/**
 * \brief           Result of dtr_ui_cell
 */
typedef struct dtr_ui_cell {
    bool          hit;   /**< The point is on a cell; the other fields are 0 when it is not */
    int32_t       col;   /**< Column in the grid, first_col included */
    int32_t       row;   /**< Row in the grid, first_row included */
    int32_t       index; /**< row * columns + col */
    dtr_ui_rect_t rect;  /**< The cell on screen, not clipped */
} dtr_ui_cell_t;

/**
 * \brief           Find the grid cell under a point.
 *
 * There is no cell where the point is outside rect or hit, in a column at or
 * past the number of columns (which includes a column cut off by the right
 * edge when cols is not given), before column or row 0, or at an index of
 * count or more. A row cut off by the bottom edge still counts.
 *
 * \param[in]       spec: The grid
 * \param[in]       pos_x: Point to test, in the same space as the rects
 * \param[in]       pos_y: Point to test
 * \return          No hit when spec is NULL or a cell size is 0 or less
 */
dtr_ui_cell_t dtr_ui_cell(const dtr_ui_cell_spec_t *spec, int32_t pos_x, int32_t pos_y);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_UI_POINTER_H
