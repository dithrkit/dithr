/**
 * \file            ui_pointer.c
 * \brief           Pointer interaction for UI rects — presses with capture
 *                  and scroll areas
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
static int64_t prv_clamp(int64_t val, int64_t low, int64_t high)
{
    if (val > high) {
        val = high;
    }
    if (val < low) {
        val = low;
    }
    return val;
}

static int32_t prv_to_i32(int64_t val)
{
    return (int32_t)prv_clamp(val, INT32_MIN, INT32_MAX);
}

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
        if (inp->pressed[idx]) {
            // A new press: nothing has taken it yet
            ptr->prior[idx] = ptr->last[idx];
            ptr->last[idx]  = 0;
        }
    }
    ptr->wheel_taken[0] = false;
    ptr->wheel_taken[1] = false;
    ptr->frame          = inp->frame;
}

static bool prv_point_inside(int32_t pos_x, int32_t pos_y, dtr_ui_rect_t rect)
{
    int64_t off_x;
    int64_t off_y;

    // 64-bit so that rects at the edges of the int32 range cannot overflow
    off_x = (int64_t)pos_x - (int64_t)rect.pos_x;
    off_y = (int64_t)pos_y - (int64_t)rect.pos_y;
    return off_x >= 0 && off_y >= 0 && off_x < (int64_t)rect.width && off_y < (int64_t)rect.height;
}

static bool prv_inside(const dtr_ui_pointer_input_t *inp, dtr_ui_rect_t rect)
{
    return prv_point_inside(inp->pos_x, inp->pos_y, rect);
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
    out.pos_x    = 0;
    out.pos_y    = 0;
    out.drag_x   = 0;
    out.drag_y   = 0;
    out.clicks   = 0;
    if (ptr == NULL || inp == NULL || ident == 0 || button < 0 ||
        button >= DTR_UI_POINTER_BUTTONS) {
        return out;
    }

    prv_begin_frame(ptr, inp);
    inside  = prv_inside(inp, rect);
    blocked = prv_held_elsewhere(ptr, ident);

    out.pos_x = prv_to_i32((int64_t)inp->pos_x - (int64_t)rect.pos_x);
    out.pos_y = prv_to_i32((int64_t)inp->pos_y - (int64_t)rect.pos_y);

    if (ptr->owner[button] == ident) {
        out.drag_x = prv_to_i32((int64_t)inp->pos_x - (int64_t)ptr->start_x[button]);
        out.drag_y = prv_to_i32((int64_t)inp->pos_y - (int64_t)ptr->start_y[button]);
        out.clicks = ptr->streak[button];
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
        // One more in a row only when the press before it was on this rect too
        if (inp->clicks[button] > 1 && ptr->prior[button] == ident &&
            ptr->streak[button] < INT32_MAX) {
            ++ptr->streak[button];
        } else {
            ptr->streak[button] = 1;
        }
        ptr->last[button] = ident;
        out.clicks        = ptr->streak[button];
        if (inp->down[button]) {
            out.held             = true;
            ptr->owner[button]   = ident;
            ptr->start_x[button] = inp->pos_x;
            ptr->start_y[button] = inp->pos_y;
        } else {
            // Down and up within one frame
            out.released = true;
            out.clicked  = true;
        }
    }

    out.hover = inside && !blocked;
    return out;
}

// ---- Scroll areas ------------------------------------------------------

// val * num / den rounded to nearest, for non-negative val and num and den > 0
static int64_t prv_scale(int64_t val, int64_t num, int64_t den)
{
    return (val * num + den / 2) / den;
}

/*
 * Whole units to move for this frame's wheel. What is left of a unit is kept
 * for the next frame, as long as the same scroll area keeps taking the wheel.
 */
static int64_t
prv_wheel_distance(dtr_ui_pointer_t *ptr, uint64_t ident, int32_t axis, float notches, int32_t step)
{
    double  total;
    int64_t whole;

    if (ptr->wheel_owner[axis] != ident) {
        ptr->wheel_owner[axis] = ident;
        ptr->wheel_rem[axis]   = 0.0f;
    }
    total = (double)ptr->wheel_rem[axis] + (double)notches * (double)step;
    // NaN fails both comparisons
    if (!(total > -(double)INT32_MAX && total < (double)INT32_MAX)) {
        ptr->wheel_rem[axis] = 0.0f;
        if (total >= (double)INT32_MAX) {
            return INT32_MAX;
        }
        return total <= -(double)INT32_MAX ? -(int64_t)INT32_MAX : 0;
    }
    whole                = (int64_t)total;
    ptr->wheel_rem[axis] = (float)(total - (double)whole);
    return whole;
}

dtr_ui_scroll_t dtr_ui_scroll(dtr_ui_pointer_t             *ptr,
                              const dtr_ui_pointer_input_t *inp,
                              uint64_t                      ident,
                              const dtr_ui_scroll_spec_t   *spec)
{
    dtr_ui_scroll_t out;
    dtr_ui_press_t  press;
    int64_t         size;
    int64_t         content;
    int64_t         pos;
    int64_t         track;
    int64_t         thumb;
    int64_t         travel;
    int64_t         start;
    int64_t         track_start;
    int64_t         pointer;
    int32_t         step;
    int32_t         axis;
    float           notches;

    out.pos          = 0;
    out.max          = 0;
    out.thumb.pos_x  = 0;
    out.thumb.pos_y  = 0;
    out.thumb.width  = 0;
    out.thumb.height = 0;
    out.has_thumb    = false;
    out.dragging     = false;
    if (spec == NULL) {
        return out;
    }

    size    = spec->size > 0 ? spec->size : 0;
    content = spec->content > 0 ? spec->content : 0;
    out.max = content > size ? (int32_t)(content - size) : 0;
    pos     = prv_clamp(spec->pos, 0, out.max);
    out.pos = prv_to_i32(pos);
    if (ptr == NULL || inp == NULL || ident == 0) {
        return out;
    }
    prv_begin_frame(ptr, inp);

    // Wheel: sideways for a horizontal area when that moved, the ordinary one otherwise
    axis    = spec->horizontal && inp->wheel_x != 0.0f ? 0 : 1;
    notches = axis == 0 ? inp->wheel_x : -inp->wheel_y;
    if (out.max > 0 && notches != 0.0f && !ptr->wheel_taken[axis] &&
        (prv_inside(inp, spec->view) || prv_inside(inp, spec->bar))) {
        ptr->wheel_taken[axis] = true;
        step                   = spec->step > 0 ? spec->step : 1;
        pos = prv_clamp(pos + prv_wheel_distance(ptr, ident, axis, notches, step), 0, out.max);
    }

    // Scrollbar
    track = spec->horizontal ? spec->bar.width : spec->bar.height;
    if (out.max > 0 && spec->bar.width > 0 && spec->bar.height > 0) {
        track_start = spec->horizontal ? spec->bar.pos_x : spec->bar.pos_y;
        pointer     = spec->horizontal ? inp->pos_x : inp->pos_y;
        thumb       = track * size / content;
        if (thumb < spec->min_thumb) {
            thumb = spec->min_thumb;
        }
        if (thumb < 1) {
            thumb = 1;
        }
        if (thumb > track) {
            thumb = track;
        }
        travel = track - thumb;
        start  = track_start + travel * pos / out.max;

        press = dtr_ui_press(ptr, inp, ident, spec->bar, 0);
        if (press.pressed) {
            // Beside the thumb: centre the thumb on the pointer first
            ptr->grab = pointer >= start && pointer < start + thumb ? (int32_t)(pointer - start) :
                                                                      (int32_t)(thumb / 2);
        }
        if (press.held || press.pressed) {
            out.dragging = press.held;
            start        = prv_clamp(pointer - ptr->grab, track_start, track_start + travel);
            if (travel > 0) {
                pos = prv_scale(start - track_start, out.max, travel);
            }
        }

        out.has_thumb = true;
        if (spec->horizontal) {
            out.thumb.pos_x  = prv_to_i32(start);
            out.thumb.pos_y  = spec->bar.pos_y;
            out.thumb.width  = prv_to_i32(thumb);
            out.thumb.height = spec->bar.height;
        } else {
            out.thumb.pos_x  = spec->bar.pos_x;
            out.thumb.pos_y  = prv_to_i32(start);
            out.thumb.width  = spec->bar.width;
            out.thumb.height = prv_to_i32(thumb);
        }
    }

    out.pos = prv_to_i32(pos);
    return out;
}

// ---- Grid cells --------------------------------------------------------

dtr_ui_cell_t dtr_ui_cell(const dtr_ui_cell_spec_t *spec, int32_t pos_x, int32_t pos_y)
{
    dtr_ui_cell_t out;
    int64_t       vis_col;
    int64_t       vis_row;
    int64_t       col;
    int64_t       row;
    int64_t       cols;
    int64_t       index;

    out.hit         = false;
    out.col         = 0;
    out.row         = 0;
    out.index       = 0;
    out.rect.pos_x  = 0;
    out.rect.pos_y  = 0;
    out.rect.width  = 0;
    out.rect.height = 0;
    if (spec == NULL || spec->cell_w <= 0 || spec->cell_h <= 0) {
        return out;
    }
    if (!prv_point_inside(pos_x, pos_y, spec->rect) || !prv_point_inside(pos_x, pos_y, spec->hit)) {
        return out;
    }

    // Columns and rows counted from the corner of the rect
    vis_col = ((int64_t)pos_x - (int64_t)spec->rect.pos_x) / (int64_t)spec->cell_w;
    vis_row = ((int64_t)pos_y - (int64_t)spec->rect.pos_y) / (int64_t)spec->cell_h;
    cols    = spec->cols > 0 ? (int64_t)spec->cols : (int64_t)(spec->rect.width / spec->cell_w);
    if (cols < 1) {
        cols = 1;
    }
    col = (int64_t)spec->first_col + vis_col;
    row = (int64_t)spec->first_row + vis_row;
    if (col < 0 || col >= cols || row < 0 || row > (int64_t)INT32_MAX) {
        return out;
    }
    index = row * cols + col;
    if (index > (int64_t)INT32_MAX || (spec->count >= 0 && index >= (int64_t)spec->count)) {
        return out;
    }

    out.hit         = true;
    out.col         = (int32_t)col;
    out.row         = (int32_t)row;
    out.index       = (int32_t)index;
    out.rect.pos_x  = prv_to_i32((int64_t)spec->rect.pos_x + vis_col * (int64_t)spec->cell_w);
    out.rect.pos_y  = prv_to_i32((int64_t)spec->rect.pos_y + vis_row * (int64_t)spec->cell_h);
    out.rect.width  = spec->cell_w;
    out.rect.height = spec->cell_h;
    return out;
}
