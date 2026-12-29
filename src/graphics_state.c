/**
 * \file            graphics_state.c
 * \brief           Palette / camera / clip / fill-pattern / colour / cursor
 *                  state mutators.  Pure POD writes, no rasterisation.
 */

#include "graphics.h"

#include <math.h>

void dtr_gfx_pal(dtr_graphics_t *gfx, uint8_t src, uint8_t dst, bool screen)
{
    if (screen) {
        gfx->screen_pal[src] = dst;
    } else {
        gfx->pal_remapped += (int32_t)(dst != src) - (int32_t)(gfx->draw_pal[src] != src);
        gfx->draw_pal[src] = dst;
    }
}

void dtr_gfx_pal_reset(dtr_graphics_t *gfx)
{
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        gfx->draw_pal[idx]   = (uint8_t)idx;
        gfx->screen_pal[idx] = (uint8_t)idx;
    }
    gfx->pal_remapped = 0;
}

void dtr_gfx_palt(dtr_graphics_t *gfx, uint8_t col, bool trans)
{
    gfx->transp_count += (int32_t)trans - (int32_t)gfx->transparent[col];
    gfx->transparent[col] = trans;
}

void dtr_gfx_palt_reset(dtr_graphics_t *gfx)
{
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        gfx->transparent[idx] = (idx == 0);
    }
    gfx->transp_count = 1;
}

void dtr_gfx_pal_sync(dtr_graphics_t *gfx)
{
    int32_t remapped;
    int32_t transp;

    remapped = 0;
    transp   = 0;
    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        remapped += (int32_t)(gfx->draw_pal[idx] != (uint8_t)idx);
        transp += (int32_t)gfx->transparent[idx];
    }
    gfx->pal_remapped = remapped;
    gfx->transp_count = transp;
}

void dtr_gfx_camera(dtr_graphics_t *gfx, int32_t x, int32_t y)
{
    gfx->camera_x = x;
    gfx->camera_y = y;
}

void dtr_gfx_camera_set(dtr_graphics_t *gfx, int32_t x, int32_t y)
{
    dtr_gfx_camera(gfx, x, y);
    // Put back at the pixel it was on, as with what cam.get gave, it keeps its place between
    // the pixels: without it a slow follow never gets off that pixel
    if (dtr_gfx_pixel(gfx->follow_x) != x) {
        gfx->follow_x = (double)x;
    }
    if (dtr_gfx_pixel(gfx->follow_y) != y) {
        gfx->follow_y = (double)y;
    }
}

/**
 * \brief           One axis of dtr_gfx_camera_follow
 * \param[in,out]   exact: Where the axis is between the pixels
 * \return          The pixel to put the camera at
 */
static int32_t prv_follow(double *exact, double target, double speed)
{
    double pos;

    pos = *exact + (target - *exact) * speed;
    if (!isfinite(pos)) {
        return dtr_gfx_pixel(*exact);
    }
    // The way left gets shorter for ever: the last half pixel is taken at once
    if (speed > 0.0 && fabs(target - pos) < 0.5) {
        pos = target;
    }
    pos    = fmin(fmax(pos, (double)INT32_MIN), (double)INT32_MAX);
    *exact = pos;
    return dtr_gfx_pixel(pos);
}

void dtr_gfx_camera_follow(dtr_graphics_t *gfx, double tx, double ty, double speed)
{
    gfx->camera_x = prv_follow(&gfx->follow_x, tx, speed);
    gfx->camera_y = prv_follow(&gfx->follow_y, ty, speed);
}

void dtr_gfx_clip(dtr_graphics_t *gfx, int32_t x, int32_t y, int32_t w, int32_t h)
{
    int64_t x0;
    int64_t y0;
    int64_t x1;
    int64_t y1;

    // Intersect with the framebuffer in 64 bits, so extreme arguments cannot overflow
    x0 = x;
    y0 = y;
    x1 = (int64_t)x + (int64_t)w;
    y1 = (int64_t)y + (int64_t)h;
    if (x0 < 0) {
        x0 = 0;
    }
    if (y0 < 0) {
        y0 = 0;
    }
    if (x1 > gfx->width) {
        x1 = gfx->width;
    }
    if (y1 > gfx->height) {
        y1 = gfx->height;
    }
    if (x0 > gfx->width) {
        x0 = gfx->width;
    }
    if (y0 > gfx->height) {
        y0 = gfx->height;
    }
    if (x1 < x0) {
        x1 = x0;
    }
    if (y1 < y0) {
        y1 = y0;
    }
    gfx->clip_x = (int32_t)x0;
    gfx->clip_y = (int32_t)y0;
    gfx->clip_w = (int32_t)(x1 - x0);
    gfx->clip_h = (int32_t)(y1 - y0);
}

void dtr_gfx_clip_reset(dtr_graphics_t *gfx)
{
    gfx->clip_x = 0;
    gfx->clip_y = 0;
    gfx->clip_w = gfx->width;
    gfx->clip_h = gfx->height;
}

void dtr_gfx_fillp(dtr_graphics_t *gfx, uint16_t pattern)
{
    gfx->fill_pattern = pattern;
}

void dtr_gfx_color(dtr_graphics_t *gfx, uint8_t col)
{
    gfx->color = col;
}

void dtr_gfx_cursor(dtr_graphics_t *gfx, int32_t x, int32_t y)
{
    gfx->cursor_x = x;
    gfx->cursor_y = y;
}

void dtr_gfx_tex(dtr_graphics_t *gfx, int32_t x, int32_t y, int32_t w, int32_t h)
{
    gfx->tex.map   = false;
    gfx->tex.whole = false;
    gfx->tex.x     = x;
    gfx->tex.y     = y;
    gfx->tex.w     = w;
    gfx->tex.h     = h;
}

void dtr_gfx_tex_reset(dtr_graphics_t *gfx)
{
    gfx->tex.map   = false;
    gfx->tex.whole = true;
}

void dtr_gfx_tex_map(dtr_graphics_t *gfx, int32_t layer, int32_t slot, bool current)
{
    gfx->tex.map         = true;
    gfx->tex.map_current = current;
    gfx->tex.map_layer   = layer;
    gfx->tex.map_slot    = slot;
}
