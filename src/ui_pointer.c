/**
 * \file            ui_pointer.c
 * \brief           Pointer interaction for UI rects — presses with capture
 */

#include "ui_pointer.h"

#define PRV_FNV_OFFSET UINT64_C(0xcbf29ce484222325)
#define PRV_FNV_PRIME  UINT64_C(0x100000001b3)

uint64_t dtr_ui_pointer_id(const char *str, size_t len)
{
    uint64_t hash;
    size_t   idx;

    hash = PRV_FNV_OFFSET;
    if (str != NULL) {
        for (idx = 0; idx < len; ++idx) {
            hash ^= (uint64_t)(unsigned char)str[idx];
            hash *= PRV_FNV_PRIME;
        }
    }
    // 0 means "no rect"
    return hash != 0 ? hash : 1;
}

/*
 * Once per frame, drop holds that no longer mean anything: the rect was not
 * asked about during the whole frame its button was up, or the button has
 * gone down again since.
 */
static void prv_begin_frame(dtr_ui_pointer_t *ptr, const dtr_ui_pointer_input_t *inp)
{
    int32_t idx;

    if (ptr->frame == inp->frame) {
        return;
    }
    for (idx = 0; idx < DTR_UI_POINTER_BUTTONS; ++idx) {
        if (ptr->owner[idx] != 0 && (ptr->idle[idx] || inp->pressed[idx])) {
            ptr->owner[idx] = 0;
        }
        ptr->idle[idx]  = ptr->owner[idx] != 0 && !inp->down[idx];
        ptr->taken[idx] = false;
    }
    ptr->frame = inp->frame;
}

static bool prv_inside(const dtr_ui_pointer_input_t *inp, dtr_ui_rect_t rect)
{
    int64_t off_x;
    int64_t off_y;

    // 64-bit so that rects at the edges of the int32 range cannot overflow
    off_x = (int64_t)inp->pos_x - (int64_t)rect.pos_x;
    off_y = (int64_t)inp->pos_y - (int64_t)rect.pos_y;
    return off_x >= 0 && off_y >= 0 && off_x < (int64_t)rect.width && off_y < (int64_t)rect.height;
}

static bool prv_held_elsewhere(const dtr_ui_pointer_t *ptr, uint64_t ident)
{
    int32_t idx;

    for (idx = 0; idx < DTR_UI_POINTER_BUTTONS; ++idx) {
        if (ptr->owner[idx] != 0 && ptr->owner[idx] != ident) {
            return true;
        }
    }
    return false;
}

dtr_ui_press_t dtr_ui_press(dtr_ui_pointer_t             *ptr,
                            const dtr_ui_pointer_input_t *inp,
                            uint64_t                      ident,
                            dtr_ui_rect_t                 rect,
                            int32_t                       button)
{
    dtr_ui_press_t out;
    bool           inside;
    bool           blocked;

    out.hover    = false;
    out.held     = false;
    out.pressed  = false;
    out.released = false;
    out.clicked  = false;
    if (ptr == NULL || inp == NULL || ident == 0 || button < 0 ||
        button >= DTR_UI_POINTER_BUTTONS) {
        return out;
    }

    prv_begin_frame(ptr, inp);
    inside  = prv_inside(inp, rect);
    blocked = prv_held_elsewhere(ptr, ident);

    if (ptr->owner[button] == ident) {
        if (inp->down[button]) {
            out.held = true;
        } else {
            out.released       = true;
            out.clicked        = inside;
            ptr->owner[button] = 0;
            ptr->idle[button]  = false;
        }
    } else if (inp->pressed[button] && inside && !blocked && !ptr->taken[button]) {
        out.pressed        = true;
        ptr->taken[button] = true;
        if (inp->down[button]) {
            out.held           = true;
            ptr->owner[button] = ident;
        } else {
            // Down and up within one frame
            out.released = true;
            out.clicked  = true;
        }
    }

    out.hover = inside && !blocked;
    return out;
}
