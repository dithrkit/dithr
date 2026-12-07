/**
 * \file            ui_pointer.h
 * \brief           Pointer interaction for UI rects — presses with capture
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
    int32_t  pos_x;
    int32_t  pos_y;
    bool     down[DTR_UI_POINTER_BUTTONS];    /**< Button is down now */
    bool     pressed[DTR_UI_POINTER_BUTTONS]; /**< Button went down this frame */
    uint64_t frame;                           /**< Frame number; any value that changes per frame */
} dtr_ui_pointer_input_t;

/**
 * \brief           Which rect holds each button, kept between frames.
 *                  Zero-initialise before first use.
 */
typedef struct dtr_ui_pointer {
    uint64_t owner[DTR_UI_POINTER_BUTTONS]; /**< Id holding the button; 0 = none */
    bool     idle[DTR_UI_POINTER_BUTTONS];  /**< Button was up last frame while still held */
    bool     taken[DTR_UI_POINTER_BUTTONS]; /**< This frame's press already went to a rect */
    uint64_t frame;                         /**< Frame of the last call */
} dtr_ui_pointer_t;

/**
 * \brief           What the pointer is doing to one rect this frame
 */
typedef struct dtr_ui_press {
    bool hover;    /**< Pointer is over the rect and no other rect holds a button */
    bool held;     /**< The button went down on the rect and is still down */
    bool pressed;  /**< The button went down on the rect this frame */
    bool released; /**< The button came up this frame after a press on the rect */
    bool clicked;  /**< Released while the pointer was still over the rect */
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
 * \param[in,out]   ptr: State kept between frames
 * \param[in]       inp: This frame's pointer state
 * \param[in]       ident: Id from dtr_ui_pointer_id
 * \param[in]       rect: Hit area; an empty rect is never hit
 * \param[in]       button: Button index, 0..DTR_UI_POINTER_BUTTONS-1
 * \return          All false when an argument is out of range
 */
dtr_ui_press_t dtr_ui_press(dtr_ui_pointer_t             *ptr,
                            const dtr_ui_pointer_input_t *inp,
                            uint64_t                      ident,
                            dtr_ui_rect_t                 rect,
                            int32_t                       button);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_UI_POINTER_H
