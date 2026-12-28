/**
 * \file            mouse.h
 * \brief           Mouse state — position, buttons, wheel, visibility
 */

#ifndef DTR_MOUSE_H
#define DTR_MOUSE_H

#include "console.h"
#include "input.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           The system pointers a program may show
 */
typedef enum dtr_cursor {
    DTR_CURSOR_ARROW = 0,
    DTR_CURSOR_TEXT,     /**< The beam over text */
    DTR_CURSOR_RESIZE_X, /**< Left and right arrows */
    DTR_CURSOR_RESIZE_Y, /**< Up and down arrows */
    DTR_CURSOR_MOVE,     /**< Arrows in all four directions */
    DTR_CURSOR_COUNT
} dtr_cursor_t;

/**
 * \brief           Mouse state (positions are in framebuffer coordinates)
 */
struct dtr_mouse_state {
    float x;
    float y;
    float dx;
    float dy;
    float wheel_x;
    float wheel;

    bool btn_current[DTR_MOUSE_BTN_COUNT];
    bool btn_previous[DTR_MOUSE_BTN_COUNT];
    bool btn_pressed[DTR_MOUSE_BTN_COUNT];
    bool pending_pressed[DTR_MOUSE_BTN_COUNT]; /**< Press waiting for fixedUpdate */
    bool in_fixed_update;                      /**< True during fixedUpdate ticks */

    // Presses in a row at the latest press of each button, as the system counts them
    uint8_t btn_clicks[DTR_MOUSE_BTN_COUNT];

    // What the pointer is while this program has it: the host shows it (dtr_host_iterate)
    bool         visible;
    dtr_cursor_t cursor;

    // Window → framebuffer mapping
    float scale_x;
    float scale_y;
    float offset_x;
    float offset_y;
};

dtr_mouse_state_t *dtr_mouse_create(void);
void               dtr_mouse_destroy(dtr_mouse_state_t *mouse);
void               dtr_mouse_update(dtr_mouse_state_t *mouse);
void               dtr_mouse_set_mapping(dtr_mouse_state_t *mouse,
                                         float              scale_x,
                                         float              scale_y,
                                         float              offset_x,
                                         float              offset_y);
bool               dtr_mouse_btn(dtr_mouse_state_t *mouse, dtr_mouse_btn_t b);
bool               dtr_mouse_btnp(dtr_mouse_state_t *mouse, dtr_mouse_btn_t b);

/**
 * \brief           Hold this frame's presses for the fixed steps, which may run on a later frame
 */
void dtr_mouse_latch_presses(dtr_mouse_state_t *mouse);

/**
 * \brief           Drop the held presses: a fixed step has read them
 */
void dtr_mouse_consume_presses(dtr_mouse_state_t *mouse);

void dtr_mouse_show(dtr_mouse_state_t *mouse);
void dtr_mouse_hide(dtr_mouse_state_t *mouse);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_MOUSE_H
