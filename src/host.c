/**
 * \file            host.c
 * \brief           Host — the window programs are shown in
 */

#include "host.h"

#include "audio.h"
#include "boot.h"
#include "cart.h"
#include "event.h"
#include "gamepad.h"
#include "graphics.h"
#include "input.h"
#include "mouse.h"
#include "panel.h"
#include "runtime.h"

#include <stdarg.h>

#ifdef __EMSCRIPTEN__
#include <emscripten/html5.h>
#endif

// Host frames before checking that vsync waits, and how long to use a timer if it does not
#define PRV_VSYNC_PROBE_FRAMES 30
#define PRV_VSYNC_RETRY_NS     (5 * SDL_NS_PER_SECOND)

// ------------------------------------------------------------------
// Layout and pacing (pure)
// ------------------------------------------------------------------

void dtr_host_layout_view(dtr_host_view_t *view,
                          int32_t          width,
                          int32_t          height,
                          float            px_x,
                          float            px_y,
                          float            off_x,
                          float            off_y)
{
    float   panel_px_w;
    float   panel_px_h;
    int32_t scale;

    view->shrunk = false;
    view->zoom   = 0.0f;
    if (view->panel.w <= 0.0f || view->panel.h <= 0.0f || width < 1 || height < 1) {
        view->rect = (SDL_FRect){view->panel.x, view->panel.y, 0.0f, 0.0f};
        return;
    }
    if (px_x <= 0.0f) {
        px_x = 1.0f;
    }
    if (px_y <= 0.0f) {
        px_y = 1.0f;
    }

    // Work in physical pixels so whole-number scales land on whole pixels
    panel_px_w = view->panel.w * px_x;
    panel_px_h = view->panel.h * px_y;
    scale      = view->scale;
    if (scale <= 0) {
        int32_t fit_x;
        int32_t fit_y;

        fit_x = (int32_t)SDL_floorf(panel_px_w / (float)width);
        fit_y = (int32_t)SDL_floorf(panel_px_h / (float)height);
        scale = (fit_x < fit_y) ? fit_x : fit_y;
    }

    if (scale >= 1) {
        float px_w;
        float px_h;
        float left;
        float top;

        /*
         * The corner is a whole physical pixel as well, counted from the
         * window's corner: the main program's pixels may be a fraction of a
         * physical pixel wide, and its screen may start part-way into one.
         */
        px_w         = (float)scale * (float)width;
        px_h         = (float)scale * (float)height;
        left         = SDL_floorf(off_x + view->panel.x * px_x + (panel_px_w - px_w) * 0.5f);
        top          = SDL_floorf(off_y + view->panel.y * px_y + (panel_px_h - px_h) * 0.5f);
        view->rect.w = px_w / px_x;
        view->rect.h = px_h / px_y;
        view->rect.x = (left - off_x) / px_x;
        view->rect.y = (top - off_y) / px_y;
        view->zoom   = (float)scale;
        return;
    }

    // Even 1x does not fit: shrink to fit, keeping the aspect ratio
    {
        float fit;

        fit = view->panel.w / (float)width;
        if (view->panel.h / (float)height < fit) {
            fit = view->panel.h / (float)height;
        }
        view->rect.w = (float)width * fit;
        view->rect.h = (float)height * fit;
        view->rect.x = view->panel.x + (view->panel.w - view->rect.w) * 0.5f;
        view->rect.y = view->panel.y + (view->panel.h - view->rect.h) * 0.5f;
        view->shrunk = true;
        view->zoom   = fit * px_x;
    }
}

bool dtr_host_frame_due(uint64_t now_ns, uint64_t *next_due_ns, int32_t fps, uint64_t frame_ns)
{
    uint64_t period;

    if (fps < 1) {
        fps = 1;
    }
    period = SDL_NS_PER_SECOND / (uint64_t)fps;

    if (*next_due_ns != 0 && now_ns + frame_ns / 2 < *next_due_ns) {
        return false;
    }
    if (*next_due_ns == 0 || now_ns >= *next_due_ns + period) {
        // First frame, or a whole frame behind: carry on from now rather than catch up
        *next_due_ns = now_ns + period;
    } else {
        *next_due_ns += period;
    }
    return true;
}

bool dtr_host_vsync_held(uint64_t frame_ns, float refresh_hz)
{
    uint64_t period;

    if (refresh_hz < 1.0f) {
        refresh_hz = 240.0f;
    }
    period = (uint64_t)((double)SDL_NS_PER_SECOND / (double)refresh_hz);
    return frame_ns * 2u >= period;
}

int32_t dtr_host_fit_expand(int32_t  out_w,
                            int32_t  out_h,
                            int32_t  base_w,
                            int32_t  base_h,
                            int32_t  scale,
                            int32_t  max_size,
                            int32_t *width,
                            int32_t *height)
{
    int32_t need_w;
    int32_t need_h;
    int32_t long_side;
    int32_t short_side;
    int32_t grown; // the scale the screen is sized at

    // At a scale chosen it is the game's own screen, whatever the shape of the room around it
    if (scale > 0) {
        *width  = base_w;
        *height = base_h;
        return scale;
    }
    long_side  = SDL_max(SDL_max(base_w, base_h), 1);
    short_side = SDL_max(SDL_min(base_w, base_h), 1);
    // The cart's longer side along the window's: a portrait phone gets a portrait screen
    need_w = (out_w >= out_h) ? long_side : short_side;
    need_h = (out_w >= out_h) ? short_side : long_side;
    scale  = SDL_min(SDL_max(out_w, 0) / need_w, SDL_max(out_h, 0) / need_h);
    if (scale < 1) {
        *width  = need_w;
        *height = need_h;
        return 0;
    }
    for (grown = scale;; ++grown) {
        *width  = SDL_max(need_w, SDL_min(out_w / grown, need_w * DTR_HOST_EXPAND_MAX));
        *height = SDL_max(need_h, SDL_min(out_h / grown, need_h * DTR_HOST_EXPAND_MAX));
        // Larger game pixels until the screen fits in one texture
        if (max_size <= 0 || (*width <= max_size && *height <= max_size) ||
            (*width == need_w && *height == need_h)) {
            return grown;
        }
    }
}

bool dtr_host_fit_window(int32_t  avail_w,
                         int32_t  avail_h,
                         int32_t  base_w,
                         int32_t  base_h,
                         int32_t *width,
                         int32_t *height)
{
    int32_t scale;

    if (avail_w < 1 || avail_h < 1 || base_w < 1 || base_h < 1 ||
        (*width <= avail_w && *height <= avail_h)) {
        return false;
    }
    avail_w = SDL_max(SDL_min(avail_w, *width), 1);
    avail_h = SDL_max(SDL_min(avail_h, *height), 1);
    scale   = SDL_min(avail_w / base_w, avail_h / base_h);
    if (scale >= 1) {
        *width  = base_w * scale;
        *height = base_h * scale;
    } else if ((int64_t)avail_w * base_h <= (int64_t)avail_h * base_w) {
        *width  = avail_w;
        *height = SDL_max((int32_t)(((int64_t)avail_w * base_h) / base_w), 1);
    } else {
        *width  = SDL_max((int32_t)(((int64_t)avail_h * base_w) / base_h), 1);
        *height = avail_h;
    }
    return true;
}

#ifndef __EMSCRIPTEN__
/**
 * \brief           Make a new window no larger than its display, and centre it if it was
 *
 * Called while the window is hidden, so that it doesn't show at the larger size first.
 *
 * \param[in]       window: The window, with the size its cart asks for
 * \param[in]       display: The display it opens on
 * \param[in]       cart: Its cart
 * \param[in,out]   width: The window's width, in window coordinates
 * \param[in,out]   height: The window's height, in window coordinates
 */
static void prv_fit_window(SDL_Window       *window,
                           SDL_DisplayID     display,
                           const dtr_cart_t *cart,
                           int32_t          *width,
                           int32_t          *height)
{
    SDL_Rect usable;
    float    density;
    int32_t  px_w;
    int32_t  px_h;
    int      top;
    int      pos;

    if (display == 0 || !SDL_GetDisplayUsableBounds(display, &usable)) {
        return;
    }
    if (!SDL_GetWindowBordersSize(window, &top, NULL, NULL, NULL) || top <= 0) {
        top = DTR_HOST_TITLE_BAR;
    }
    density = SDL_GetWindowPixelDensity(window);
    if (density <= 0.0f) {
        density = 1.0f;
    }
    // In physical pixels, as the game's pixels are whole numbers of those
    px_w = (int32_t)SDL_roundf((float)*width * density);
    px_h = (int32_t)SDL_roundf((float)*height * density);
    if (!dtr_host_fit_window((int32_t)((float)usable.w * density),
                             (int32_t)((float)(usable.h - top) * density),
                             cart->display.width,
                             cart->display.height,
                             &px_w,
                             &px_h)) {
        return;
    }
    *width  = (int32_t)SDL_ceilf((float)px_w / density);
    *height = (int32_t)SDL_ceilf((float)px_h / density);
    pos     = (int)SDL_WINDOWPOS_CENTERED_DISPLAY(display);
    (void)SDL_SetWindowSize(window, *width, *height);
    (void)SDL_SetWindowPosition(window, pos, pos);
}
#endif

// ------------------------------------------------------------------
// Programs
// ------------------------------------------------------------------

dtr_console_t *dtr_host_main(const dtr_host_t *host)
{
    return host->programs[DTR_HOST_MAIN].con;
}

dtr_console_t *dtr_host_program(const dtr_host_t *host, int32_t index)
{
    if (host == NULL || index < 0 || index >= DTR_HOST_MAX_PROGRAMS) {
        return NULL;
    }
    return host->programs[index].con;
}

int32_t dtr_host_program_index(const dtr_host_t *host, const dtr_console_t *con)
{
    if (host == NULL || con == NULL) {
        return -1;
    }
    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        if (host->programs[idx].con == con) {
            return idx;
        }
    }
    return -1;
}

// ------------------------------------------------------------------
// Presentation
// ------------------------------------------------------------------

/**
 * \brief           Physical pixels per main-program pixel, across and down
 *
 * Panel pixels where the editor is drawn in whole ones, so that a game's are whole too.
 */
static void prv_pixel_scale(const dtr_host_t *host, float *px_x, float *px_y)
{
    const dtr_console_t *con;
    SDL_FRect            dst;

    *px_x = 1.0f;
    *px_y = 1.0f;
#if DEV_BUILD
    if (host->panel_zoom > 0.0f) {
        *px_x = host->ui_scale_now;
        *px_y = host->ui_scale_now;
        return;
    }
#endif
    con = dtr_host_main(host);
    if (con == NULL || host->renderer == NULL ||
        !SDL_GetRenderLogicalPresentationRect(host->renderer, &dst) || dst.w <= 0.0f ||
        dst.h <= 0.0f) {
        return;
    }
    *px_x = dst.w / (float)con->fb_width;
    *px_y = dst.h / (float)con->fb_height;
}

static SDL_Texture *prv_new_texture(SDL_Renderer *renderer, int32_t width, int32_t height);
static void         prv_upload(dtr_host_program_t *prog);

/**
 * \brief           Whether a program's screen grows to its window (display.scaleMode "expand")
 */
static bool prv_expands(const dtr_console_t *con)
{
    return con != NULL && !con->is_editor && con->cart->display.scale_mode == DTR_SCALE_EXPAND;
}

/**
 * \brief           Give a program a screen of another size, telling it (sys:resize)
 *
 * The new texture comes first: on any failure the program keeps its old size.
 * A program still being started has no texture yet and gets one made for it.
 */
static bool
prv_resize_program(dtr_host_t *host, dtr_host_program_t *prog, int32_t width, int32_t height)
{
    SDL_Texture *texture;

    if (width == prog->con->fb_width && height == prog->con->fb_height) {
        return true;
    }
    texture = NULL;
    if (prog->texture != NULL) {
        texture = prv_new_texture(
            prog->renderer != NULL ? prog->renderer : host->renderer, width, height);
        if (texture == NULL) {
            return false;
        }
    }
    if (!dtr_console_resize(prog->con, width, height)) {
        SDL_Log("Could not resize a screen to %dx%d", (int)width, (int)height);
        if (texture != NULL) {
            SDL_DestroyTexture(texture);
        }
        return false;
    }
    if (texture != NULL) {
        SDL_DestroyTexture(prog->texture);
        prog->texture = texture;
        // A new streaming texture holds nothing defined until it is written: the program
        // may not run (and upload) before another program's frame presents the window
        prv_upload(prog);
    }
    dtr_event_emit(prog->con->events, "sys:resize", JS_UNDEFINED);
    return true;
}

/**
 * \brief           Size an expanding program's screen to \p out_w by \p out_h physical pixels
 * \return          The scale it shows at, or 0 when it is shrunk (dtr_host_fit_expand)
 */
static int32_t prv_fit_expand(dtr_host_t         *host,
                              dtr_host_program_t *prog,
                              int32_t             out_w,
                              int32_t             out_h,
                              int32_t             scale)
{
    SDL_Renderer *renderer;
    int32_t       max_size;
    int32_t       width;
    int32_t       height;

    renderer = prog->renderer != NULL ? prog->renderer : host->renderer;
    max_size = 0;
    if (renderer != NULL) {
        max_size = (int32_t)SDL_GetNumberProperty(
            SDL_GetRendererProperties(renderer), SDL_PROP_RENDERER_MAX_TEXTURE_SIZE_NUMBER, 0);
    }
    scale = dtr_host_fit_expand(out_w,
                                out_h,
                                prog->con->cart->display.width,
                                prog->con->cart->display.height,
                                scale,
                                max_size,
                                &width,
                                &height);
    // Kept at its old size, it may not fit at a whole-number scale: shown shrunk instead
    return prv_resize_program(host, prog, width, height) ? scale : 0;
}

/**
 * \brief           Place a program other than the main one: in its panel, at
 *                  \p px_x by \p px_y physical pixels per main-program pixel,
 *                  or filling its own window. With \p fit, an expanding
 *                  program's screen grows to the panel first.
 */
static void
prv_layout_program(dtr_host_t *host, dtr_host_program_t *prog, float px_x, float px_y, bool fit)
{
    SDL_FRect shown;
    float     off_x;
    float     off_y;

    // Where the main program's screen starts in its window. One drawn in panel pixels starts
    // on a whole one, and SDL gives the whole window for it, from 0, 0
    off_x = 0.0f;
    off_y = 0.0f;
    if (prog->window == NULL && host->renderer != NULL &&
        SDL_GetRenderLogicalPresentationRect(host->renderer, &shown)) {
        off_x = shown.x;
        off_y = shown.y;
    }
    if (prog->window != NULL) {
        int out_w;
        int out_h;

        // Its own window: the panel is the whole window, in physical pixels
        if (!SDL_GetRenderOutputSize(prog->renderer, &out_w, &out_h)) {
            out_w = 0;
            out_h = 0;
        }
        prog->view.panel = (SDL_FRect){0.0f, 0.0f, (float)out_w, (float)out_h};
        px_x             = 1.0f;
        px_y             = 1.0f;
    }
    // A panel with no room is a program not shown: its screen stays the size it was. So does
    // a held game's, as a new size loses the picture
    if (fit && !(host->game_held && prog == &host->programs[host->game]) &&
        prv_expands(prog->con) && prog->view.panel.w > 0.0f && prog->view.panel.h > 0.0f) {
        (void)prv_fit_expand(host,
                             prog,
                             (int32_t)(prog->view.panel.w * px_x),
                             (int32_t)(prog->view.panel.h * px_y),
                             prog->view.scale);
    }
    dtr_host_layout_view(
        &prog->view, prog->con->fb_width, prog->con->fb_height, px_x, px_y, off_x, off_y);
}

/**
 * \brief           Place every program other than the main one in its panel or window
 *
 * An expanding program in its own window is sized to it. One in a panel waits
 * for the main program to place the panel (dtr_host_set_view): until then the
 * panel is in the main program's old pixels.
 */
static void prv_layout_views(dtr_host_t *host)
{
    float px_x;
    float px_y;

    prv_pixel_scale(host, &px_x, &px_y);
    for (int32_t idx = 1; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        dtr_host_program_t *prog = &host->programs[idx];

        if (prog->con != NULL) {
            prv_layout_program(host, prog, px_x, px_y, prog->window != NULL);
        }
    }
}

#if DEV_BUILD
/**
 * \brief           Whether a UI scale is a whole number
 */
static bool prv_whole_scale(float scale)
{
    return SDL_fabsf(scale - SDL_roundf(scale)) < 0.0001f;
}

float dtr_host_auto_ui_scale(float usable_w, float usable_h)
{
    float fit;

    fit =
        SDL_min(usable_w / (float)DTR_HOST_EDITOR_OPEN_W, usable_h / (float)DTR_HOST_EDITOR_OPEN_H);
    if (fit >= 2.0f) {
        return SDL_min(SDL_floorf(fit), (float)DTR_HOST_MAX_UI_SCALE);
    }
    // Below 2: the quarter step that fits
    return SDL_max(SDL_floorf(fit * 4.0f) / 4.0f, 1.0f);
}

float dtr_host_panel_align(float win_px, float offset, float ratio)
{
    return SDL_roundf((win_px + offset) * ratio) / ratio - win_px;
}

float dtr_host_fit_editor(int32_t  out_w,
                          int32_t  out_h,
                          float    scale,
                          int32_t  max_size,
                          int32_t *width,
                          int32_t *height)
{
    float full;
    float least;

    // The largest scales at which the screen the window opens with fits, and the smallest one
    full  = SDL_min((float)out_w / (float)DTR_HOST_EDITOR_OPEN_W,
                    (float)out_h / (float)DTR_HOST_EDITOR_OPEN_H);
    least = SDL_min((float)out_w / (float)DTR_HOST_EDITOR_MIN_W,
                    (float)out_h / (float)DTR_HOST_EDITOR_MIN_H);
    if (!(scale >= 1.0f && scale <= least)) {
        /*
         * The window chooses. With room for 2 or more: whole editor pixels,
         * and the space left over goes to the editor. Below that the screen
         * gets smaller to stay at 2, and only once that has no room do its
         * pixels shrink, to the fraction that fills the window. That one
         * keeps the height a window opens at, so that a window which opens
         * at 1 shows 1 and not a little more.
         */
        if (full >= 2.0f) {
            scale = SDL_min(SDL_floorf(full), (float)DTR_HOST_MAX_UI_SCALE);
        } else if (least >= 2.0f) {
            scale = 2.0f;
        } else {
            scale = SDL_min((float)out_w / (float)DTR_HOST_EDITOR_MIN_W,
                            (float)out_h / (float)DTR_HOST_EDITOR_OPEN_H);
            scale = SDL_max(scale, 1.0f);
        }
    }
    for (;;) {
        *width  = SDL_max(DTR_HOST_EDITOR_MIN_W, (int32_t)((float)out_w / scale));
        *height = SDL_max(DTR_HOST_EDITOR_MIN_H, (int32_t)((float)out_h / scale));
        // Larger editor pixels until the screen fits in one texture
        if (max_size <= 0 || (*width <= max_size && *height <= max_size) ||
            scale >= (float)DTR_HOST_MAX_UI_SCALE) {
            return scale;
        }
        scale = SDL_floorf(scale) + 1.0f;
    }
}

/**
 * \brief           Place the editor's screen on the display's panel, where the
 *                  system shrinks the window to it
 *
 * Each editor pixel is drawn as large as ui_scale_now panel pixels, from a
 * corner on a whole one. The system's shrinking then finds the edges of editor
 * pixels where the panel's are, not part-way into them.
 */
static void prv_place_on_panel(dtr_host_t *host, const dtr_console_t *con, int out_w, int out_h)
{
    SDL_Rect bounds;
    float    density;
    float    zoom;
    float    left;
    float    top;
    int      win_x;
    int      win_y;

    host->panel_zoom = 0.0f;
    if (!(host->panel_ratio > 0.0f && host->panel_ratio < 1.0f)) {
        return;
    }
    if (!SDL_GetWindowPosition(host->window, &win_x, &win_y) ||
        !SDL_GetDisplayBounds(SDL_GetDisplayForWindow(host->window), &bounds)) {
        win_x    = 0;
        win_y    = 0;
        bounds.x = 0;
        bounds.y = 0;
    }
    density = SDL_GetWindowPixelDensity(host->window);
    zoom    = host->ui_scale_now / host->panel_ratio;
    left    = ((float)out_w - (float)con->fb_width * zoom) * 0.5f;
    top     = ((float)out_h - (float)con->fb_height * zoom) * 0.5f;
    left    = dtr_host_panel_align((float)(win_x - bounds.x) * density, left, host->panel_ratio);
    top     = dtr_host_panel_align((float)(win_y - bounds.y) * density, top, host->panel_ratio);
    host->panel_at   = (SDL_FPoint){left / zoom, top / zoom};
    host->panel_zoom = zoom;
}

/**
 * \brief           Size the editor's screen to the window at its UI scale
 *
 * The editor is told (sys:resize) when its screen changes size.
 */
static void prv_fit_editor(dtr_host_t *host)
{
    dtr_host_program_t *prog = &host->programs[DTR_HOST_MAIN];
    dtr_console_t      *con  = prog->con;
    int                 out_w;
    int                 out_h;
    int32_t             fit_w;
    int32_t             fit_h;
    int32_t             width;
    int32_t             height;
    float               scale;
    int32_t             max_size;

    if (con == NULL || !con->is_editor || host->window == NULL ||
        !SDL_GetWindowSizeInPixels(host->window, &out_w, &out_h)) {
        return;
    }
    max_size = 0;
    if (host->renderer != NULL) {
        max_size = (int32_t)SDL_GetNumberProperty(SDL_GetRendererProperties(host->renderer),
                                                  SDL_PROP_RENDERER_MAX_TEXTURE_SIZE_NUMBER,
                                                  0);
    }
    // In panel pixels where the system shrinks the window to them
    fit_w = (int32_t)out_w;
    fit_h = (int32_t)out_h;
    if (host->panel_ratio > 0.0f && host->panel_ratio < 1.0f) {
        fit_w = (int32_t)SDL_roundf((float)out_w * host->panel_ratio);
        fit_h = (int32_t)SDL_roundf((float)out_h * host->panel_ratio);
    }
    scale = dtr_host_fit_editor(fit_w, fit_h, host->ui_scale, max_size, &width, &height);
    if (!prv_resize_program(host, prog, width, height)) {
        // It keeps the screen it had: the scale is what fits that in the window
        scale = SDL_min((float)fit_w / (float)con->fb_width, (float)fit_h / (float)con->fb_height);
    }
    host->ui_scale_now = scale;
    prv_place_on_panel(host, con, out_w, out_h);
}

/**
 * \brief           Take in the editor window's display: the UI scale a window opens at
 *
 * The scale leaves room for the window's title bar, where the system says
 * how tall it is. The window cannot be made smaller than
 * DTR_HOST_EDITOR_MIN_W by DTR_HOST_EDITOR_MIN_H physical pixels. Called
 * again when the window moves to another display or the display's scale or
 * size changes.
 *
 * \return          Physical pixels per window coordinate: the window's pixel
 *                  density, less where the system shrinks it to the panel
 */
static float prv_editor_display(dtr_host_t *host)
{
    SDL_DisplayID display;
    SDL_Rect      usable;
    float         density;
    int           top;

    density = SDL_GetWindowPixelDensity(host->window);
    if (density <= 0.0f) {
        density = 1.0f;
    }
    host->panel_ratio = dtr_panel_ratio(host->window);
    density *= host->panel_ratio;
    display             = SDL_GetDisplayForWindow(host->window);
    host->ui_scale_auto = 1.0f;
    if (display != 0 && SDL_GetDisplayUsableBounds(display, &usable)) {
        // The title bar only: the other borders are a pixel or two, and on
        // Windows the sizes given count a wide border that is not drawn
        if (SDL_GetWindowBordersSize(host->window, &top, NULL, NULL, NULL)) {
            // X11 does not know it until the window is shown
            if (top <= 0 && (SDL_GetWindowFlags(host->window) & SDL_WINDOW_HIDDEN) != 0) {
                top = DTR_HOST_TITLE_BAR;
            }
            usable.h -= SDL_max(top, 0);
        }
        host->ui_scale_auto =
            dtr_host_auto_ui_scale((float)usable.w * density, (float)usable.h * density);
    }
    (void)SDL_SetWindowMinimumSize(host->window,
                                   (int)SDL_ceilf((float)DTR_HOST_EDITOR_MIN_W / density),
                                   (int)SDL_ceilf((float)DTR_HOST_EDITOR_MIN_H / density));
    return density;
}

/**
 * \brief           Open the editor's window at its default size, in the middle of the display
 *
 * DTR_HOST_EDITOR_OPEN_W by DTR_HOST_EDITOR_OPEN_H editor pixels at the scale
 * the display gives (dtr_host_auto_ui_scale). It stays as it is if it has that size.
 */
static void prv_size_editor_window(dtr_host_t *host)
{
    float density;
    float scale;
    int   pos;
    int   win_w;
    int   win_h;

    density            = prv_editor_display(host);
    scale              = host->ui_scale_auto;
    host->ui_scale_now = scale;
    if (!host->fullscreen) {
        host->win_width  = (int32_t)SDL_ceilf((float)DTR_HOST_EDITOR_OPEN_W * scale / density);
        host->win_height = (int32_t)SDL_ceilf((float)DTR_HOST_EDITOR_OPEN_H * scale / density);
        if (SDL_GetWindowSize(host->window, &win_w, &win_h) && win_w == host->win_width &&
            win_h == host->win_height) {
            return;
        }
        // It was made in the middle for the size its cart asks for
        pos = (int)SDL_WINDOWPOS_CENTERED_DISPLAY(SDL_GetDisplayForWindow(host->window));
        (void)SDL_SetWindowSize(host->window, host->win_width, host->win_height);
        (void)SDL_SetWindowPosition(host->window, pos, pos);
        (void)SDL_SyncWindow(host->window);
    }
}

/**
 * \brief           How much of a length lies within another
 */
static int prv_overlap(int from, int size, int within, int room)
{
    return SDL_min(from + size, within + room) - SDL_max(from, within);
}

bool dtr_host_place_window(const SDL_Rect *displays, int32_t count, int32_t title, SDL_Rect *rect)
{
    const SDL_Rect *display;
    int             best;
    int             room_h;
    int             hold;
    bool            kept;

    if (count < 1) {
        return false;
    }
    display = &displays[0];
    best    = 0;
    // Its foot only: the title bar may be shorter on the display it is on
    hold = SDL_min(title, DTR_HOST_LEAST_TITLE);
    for (int32_t idx = 0; idx < count; ++idx) {
        int wide = prv_overlap(rect->x, rect->w, displays[idx].x, displays[idx].w);
        int tall = prv_overlap(rect->y - hold, hold, displays[idx].y, displays[idx].h);

        // Half its height, as the height may be a guess
        if (tall * 2 >= hold && wide > best) {
            best    = wide;
            display = &displays[idx];
        }
    }
    kept = best >= SDL_min(DTR_HOST_REACH, rect->w);
    if (!kept) {
        display = &displays[0];
    }
    room_h = display->h - title;
    if (rect->w > display->w) {
        rect->w = display->w;
        rect->x = display->x;
    }
    if (rect->h > room_h) {
        rect->h = room_h;
        rect->y = display->y + title;
    }
    if (!kept) {
        rect->x = display->x + (display->w - rect->w) / 2;
        rect->y = display->y + title + (room_h - rect->h) / 2;
    }
    return kept;
}

bool dtr_host_set_editor_rect(dtr_host_t *host, SDL_Rect rect, bool maximized)
{
    if (host == NULL || !host->edit_opening || rect.w < 1 || rect.h < 1 ||
        rect.w > CONSOLE_MAX_WINDOW_SIZE || rect.h > CONSOLE_MAX_WINDOW_SIZE) {
        return false;
    }
    host->edit_rect = rect;
    host->edit_max  = maximized;
    return true;
}

void dtr_host_editor_at(dtr_host_t *host, SDL_Rect rect, bool maximized, SDL_DisplayID display)
{
    SDL_Rect *kept = &host->edit_rect;

    if (!host->edit_moved && maximized == host->edit_was_max &&
        (maximized ? display == host->edit_on : SDL_RectsEqual(&rect, &host->edit_shown))) {
        return;
    }
    if (!maximized) {
        *kept = rect;
    } else {
        if (!host->edit_moved && !host->edit_was_max) {
            *kept = host->edit_shown;
        }
        if (display != host->edit_on) {
            kept->w = SDL_min(kept->w, rect.w);
            kept->h = SDL_min(kept->h, rect.h);
            kept->x = rect.x + (rect.w - kept->w) / 2;
            kept->y = rect.y + (rect.h - kept->h) / 2;
        }
    }
    host->edit_moved = true;
    host->edit_max   = maximized;
    host->edit_on    = display;
}

/**
 * \brief           Where the editor's window is, and whether it is maximised
 *
 * \return          false while it is fullscreen, minimised or hidden
 */
static bool prv_editor_place(const dtr_host_t *host, SDL_Rect *rect, bool *maximized)
{
    SDL_WindowFlags flags = SDL_GetWindowFlags(host->window);

    *maximized = (flags & SDL_WINDOW_MAXIMIZED) != 0;
    return (flags & (SDL_WINDOW_FULLSCREEN | SDL_WINDOW_MINIMIZED | SDL_WINDOW_HIDDEN)) == 0 &&
           SDL_GetWindowPosition(host->window, &rect->x, &rect->y) &&
           SDL_GetWindowSize(host->window, &rect->w, &rect->h);
}

/**
 * \brief           Take in where the system put the editor's window as it opened
 */
static void prv_take_editor_shown(dtr_host_t *host)
{
    SDL_Rect rect;
    bool     maximized;

    if (prv_editor_place(host, &rect, &maximized)) {
        host->edit_shown   = rect;
        host->edit_was_max = maximized;
        host->edit_on      = SDL_GetDisplayForWindow(host->window);
    }
}

/**
 * \brief           Take in where the editor's window came to rest
 *
 * Not from the events themselves: a window that is maximised hears of its new size before
 * it hears that it is maximised, on some systems.
 */
static void prv_take_editor_place(dtr_host_t *host)
{
    SDL_Rect rect;
    bool     maximized;

    host->edit_due_ns = 0;
    if (prv_editor_place(host, &rect, &maximized)) {
        dtr_host_editor_at(host, rect, maximized, SDL_GetDisplayForWindow(host->window));
    }
}

/**
 * \brief           Whether the system keeps where windows are to itself
 *
 * Wayland does: SDL gives the corner of the display a window is on for its place.
 */
static bool prv_places_unknown(void)
{
    const char *driver = SDL_GetCurrentVideoDriver();

    return driver != NULL && SDL_strcmp(driver, "wayland") == 0;
}

/**
 * \brief           Where the editor's window opens: where it was last, if that is within reach
 */
static SDL_Rect prv_editor_opens_at(const dtr_host_t *host)
{
    SDL_DisplayID *displays;
    SDL_Rect       usable[DTR_HOST_MAX_DISPLAYS];
    SDL_Rect       rect;
    int32_t        found;
    int            count;
    int            top;

    rect     = host->edit_rect;
    found    = 0;
    displays = SDL_GetDisplays(&count);
    for (int idx = 0; displays != NULL && idx < count && found < DTR_HOST_MAX_DISPLAYS; ++idx) {
        if (SDL_GetDisplayUsableBounds(displays[idx], &usable[found])) {
            ++found;
        }
    }
    SDL_free(displays);
    if (prv_places_unknown()) {
        top = 0;
    } else if (!SDL_GetWindowBordersSize(host->window, &top, NULL, NULL, NULL) || top <= 0) {
        top = DTR_HOST_LEAST_TITLE;
    }
    (void)dtr_host_place_window(usable, found, top, &rect);
    return rect;
}

/**
 * \brief           Put the editor's window, still hidden, where it was last
 *
 * \return          Its ordinary place
 */
static SDL_Rect prv_place_editor_window(dtr_host_t *host)
{
    SDL_Rect rect;

    // Twice: on Windows the title bar, which the place is worked out with, has the height it
    // has on the display the window is on, and that is only the right one after the first
    for (int pass = 0; pass < 2; ++pass) {
        rect = prv_editor_opens_at(host);
        (void)SDL_SetWindowPosition(host->window, rect.x, rect.y);
        (void)SDL_SyncWindow(host->window);
    }
    // On its display by now, whose scale the size is limited by
    (void)prv_editor_display(host);
    (void)SDL_SetWindowSize(host->window, rect.w, rect.h);
    if (host->edit_max) {
        // Once it is shown, so that this stays the size it goes back to
        (void)SDL_MaximizeWindow(host->window);
    }
    return rect;
}

/**
 * \brief           Put the editor's window, now shown, back where it was to open
 *
 * Windows may change its place and size for its display's scale as it is shown.
 */
static void prv_hold_editor_window(dtr_host_t *host, SDL_Rect want)
{
    SDL_Rect rect;
    bool     maximized;

    if (prv_places_unknown() || !prv_editor_place(host, &rect, &maximized) || maximized ||
        host->edit_max || SDL_RectsEqual(&rect, &want)) {
        return;
    }
    (void)SDL_SetWindowPosition(host->window, want.x, want.y);
    (void)SDL_SetWindowSize(host->window, want.w, want.h);
    (void)SDL_SyncWindow(host->window);
}

bool dtr_host_valid_ui_scale(float scale)
{
    // Automatic, a whole number, or a quarter step below 2. A NaN is none of them
    return scale == 0.0f ||
           (scale >= 1.0f && scale <= (float)DTR_HOST_MAX_UI_SCALE &&
            (prv_whole_scale(scale) || (scale < 2.0f && prv_whole_scale(scale * 4.0f))));
}

bool dtr_host_set_ui_scale(dtr_host_t *host, float scale)
{
    if (host == NULL || !dtr_host_valid_ui_scale(scale)) {
        return false;
    }
    // Exactly the step, for a value a hair off it
    host->ui_scale = SDL_roundf(scale * 4.0f) / 4.0f;
    host->refit    = true;
    return true;
}
#endif

/**
 * \brief           Apply the main cart's scale mode to the renderer's logical presentation.
 *
 * Integer scaling cannot fit an output smaller than the framebuffer (SDL clamps it to 1x and
 * crops), so integer mode falls back to letterbox below 1x. On the web the page already sizes
 * the canvas to the chosen scale, so integer mode letterboxes to fill the canvas exactly even
 * when the device pixel ratio makes the backing buffer a non-integer multiple. An expanding
 * screen is first sized to the window, then shown at a whole-number scale everywhere.
 */
static void prv_apply_presentation(dtr_host_t *host)
{
    SDL_RendererLogicalPresentation lp;
    dtr_console_t                  *con;
    int32_t                         mode;

    con = dtr_host_main(host);
    if (host->renderer == NULL || con == NULL) {
        return;
    }

    mode = con->cart->display.scale_mode;
#if DEV_BUILD
    if (con->is_editor) {
        // The editor's screen fills the window at its UI scale: whole editor
        // pixels at a whole scale, and scaled to fit at a fraction
        prv_fit_editor(host);
        if (host->panel_zoom > 0.0f) {
            // SDL's presentations only centre a screen: this one is placed (prv_present)
            SDL_SetRenderLogicalPresentation(
                host->renderer, 0, 0, SDL_LOGICAL_PRESENTATION_DISABLED);
            SDL_SetRenderScale(host->renderer, host->panel_zoom, host->panel_zoom);
            prv_layout_views(host);
            return;
        }
        SDL_SetRenderScale(host->renderer, 1.0f, 1.0f);
        mode = prv_whole_scale(host->ui_scale_now) ? DTR_SCALE_INTEGER : DTR_SCALE_LETTERBOX;
    }
#endif
    switch (mode) {
        case DTR_SCALE_LETTERBOX:
            lp = SDL_LOGICAL_PRESENTATION_LETTERBOX;
            break;
        case DTR_SCALE_STRETCH:
            lp = SDL_LOGICAL_PRESENTATION_STRETCH;
            break;
        case DTR_SCALE_OVERSCAN:
            lp = SDL_LOGICAL_PRESENTATION_OVERSCAN;
            break;
        case DTR_SCALE_EXPAND: {
            int     out_w;
            int     out_h;
            int32_t scale;

            scale = 0;
            if (host->window != NULL && SDL_GetWindowSizeInPixels(host->window, &out_w, &out_h)) {
                scale = prv_fit_expand(
                    host, &host->programs[DTR_HOST_MAIN], (int32_t)out_w, (int32_t)out_h, 0);
            }
            // Below 1x the screen is shrunk to fit, as integer mode does
            lp = (scale > 0) ? SDL_LOGICAL_PRESENTATION_INTEGER_SCALE :
                               SDL_LOGICAL_PRESENTATION_LETTERBOX;
            break;
        }
        default:
#ifdef __EMSCRIPTEN__
            lp = SDL_LOGICAL_PRESENTATION_LETTERBOX;
#else
        {
            int out_w;
            int out_h;

            lp = SDL_LOGICAL_PRESENTATION_INTEGER_SCALE;
            if (host->window != NULL && SDL_GetWindowSizeInPixels(host->window, &out_w, &out_h) &&
                (out_w < con->fb_width || out_h < con->fb_height)) {
                lp = SDL_LOGICAL_PRESENTATION_LETTERBOX;
            }
        }
#endif
            break;
    }
    SDL_SetRenderLogicalPresentation(host->renderer, con->fb_width, con->fb_height, lp);
    prv_layout_views(host);
}

/**
 * \brief           A texture for a screen of \p width by \p height, or NULL
 */
static SDL_Texture *prv_new_texture(SDL_Renderer *renderer, int32_t width, int32_t height)
{
    SDL_Texture *texture;

    // Streaming, nearest-neighbour for pixel-perfect scaling
    texture = SDL_CreateTexture(
        renderer, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_STREAMING, width, height);
    if (texture == NULL) {
        SDL_Log("SDL_CreateTexture failed: %s", SDL_GetError());
        return NULL;
    }
    SDL_SetTextureScaleMode(texture, SDL_SCALEMODE_NEAREST);
    // The framebuffer is always opaque; skip per-pixel alpha blending
    SDL_SetTextureBlendMode(texture, SDL_BLENDMODE_NONE);
    return texture;
}

/**
 * \brief           (Re)create a program's texture at its screen size, for the
 *                  renderer it is drawn with: its own window's, or the main one
 */
static bool prv_create_texture(dtr_host_t *host, dtr_host_program_t *prog)
{
    SDL_Renderer *renderer;

    if (prog->texture != NULL) {
        SDL_DestroyTexture(prog->texture);
    }
    renderer      = prog->renderer != NULL ? prog->renderer : host->renderer;
    prog->texture = prv_new_texture(renderer, prog->con->fb_width, prog->con->fb_height);
    return prog->texture != NULL;
}

/**
 * \brief           Convert a program's framebuffer into its texture
 */
static void prv_upload(dtr_host_program_t *prog)
{
    dtr_console_t *con;
    void          *locked;
    int            pitch;
    int32_t        row_bytes;
    uint32_t      *dst;

    con       = prog->con;
    row_bytes = con->fb_width * (int32_t)sizeof(uint32_t);
    if (prog->texture == NULL || !SDL_LockTexture(prog->texture, NULL, &locked, &pitch)) {
        return;
    }
    // Render straight into the texture when its rows are contiguous
    dst = (pitch == row_bytes) ? (uint32_t *)locked : con->graphics->pixels;

    dtr_gfx_flip_argb_to(con->graphics, dst);

    if (dst != (uint32_t *)locked) {
        for (int32_t y = 0; y < con->fb_height; ++y) {
            SDL_memcpy((uint8_t *)locked + (ptrdiff_t)y * pitch,
                       dst + (ptrdiff_t)y * con->fb_width,
                       (size_t)row_bytes);
        }
    }
    SDL_UnlockTexture(prog->texture);
}

/**
 * \brief           The part of a view inside its panel, and the matching source rectangle
 * \return          false when nothing of it shows
 */
static bool prv_visible_part(const dtr_host_program_t *prog, SDL_FRect *src, SDL_FRect *dst)
{
    const dtr_host_view_t *view = &prog->view;

    if (view->rect.w <= 0.0f || view->rect.h <= 0.0f ||
        !SDL_GetRectIntersectionFloat(&view->rect, &view->panel, dst)) {
        return false;
    }
    src->x = (dst->x - view->rect.x) * (float)prog->con->fb_width / view->rect.w;
    src->y = (dst->y - view->rect.y) * (float)prog->con->fb_height / view->rect.h;
    src->w = dst->w * (float)prog->con->fb_width / view->rect.w;
    src->h = dst->h * (float)prog->con->fb_height / view->rect.h;
    return true;
}

/**
 * \brief           Where the main program's screen starts, in its pixels, for what SDL's
 *                  logical presentation does not place
 */
static SDL_FPoint prv_main_at(const dtr_host_t *host)
{
#if DEV_BUILD
    if (host->panel_zoom > 0.0f) {
        return host->panel_at;
    }
#else
    (void)host;
#endif
    return (SDL_FPoint){0.0f, 0.0f};
}

/**
 * \brief           Draw a program other than the main one in its panel or window
 * \param[in]       origin: Added to its place (prv_main_at)
 * \param[in]       smooth: Its pixels are not whole window pixels: smooth their edges
 */
static void prv_draw_view(SDL_Renderer             *renderer,
                          const dtr_host_program_t *prog,
                          SDL_FPoint                origin,
                          bool                      smooth)
{
    SDL_FRect src;
    SDL_FRect dst;

    if (prog->con == NULL || prog->texture == NULL || !prv_visible_part(prog, &src, &dst)) {
        return;
    }
    dst.x += origin.x;
    dst.y += origin.y;
    SDL_SetTextureScaleMode(prog->texture,
                            prog->view.shrunk ? SDL_SCALEMODE_LINEAR :
                            smooth            ? SDL_SCALEMODE_PIXELART :
                                                SDL_SCALEMODE_NEAREST);
    SDL_RenderTexture(renderer, prog->texture, &src, &dst);
}

/**
 * \brief           Draw the main program, then each other program in its panel, and present
 */
static void prv_present(dtr_host_t *host)
{
    SDL_Texture *texture = host->programs[DTR_HOST_MAIN].texture;
    SDL_FPoint   origin  = prv_main_at(host);
    bool         smooth  = false;

#if DEV_BUILD
    if (texture != NULL && dtr_host_main(host) != NULL && dtr_host_main(host)->is_editor) {
        // At a fraction of a scale, and where a panel pixel is a fraction of a window's,
        // pixel edges are smoothed so strokes stay even
        smooth = host->panel_zoom > 0.0f;
        SDL_SetTextureScaleMode(texture,
                                prv_whole_scale(host->ui_scale_now) && !smooth ?
                                    SDL_SCALEMODE_NEAREST :
                                    SDL_SCALEMODE_PIXELART);
    }
#endif
    SDL_RenderClear(host->renderer);
    if (smooth) {
        const dtr_console_t *con = dtr_host_main(host);
        SDL_FRect            dst;

        dst = (SDL_FRect){origin.x, origin.y, (float)con->fb_width, (float)con->fb_height};
        SDL_RenderTexture(host->renderer, texture, NULL, &dst);
    } else {
        SDL_RenderTexture(host->renderer, texture, NULL, NULL);
    }
    for (int32_t idx = 1; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        // Those in their own windows are presented there (prv_present_own)
        if (host->programs[idx].window == NULL) {
            prv_draw_view(host->renderer, &host->programs[idx], origin, smooth);
        }
    }
    if (host->boot != NULL) {
        dtr_boot_render(host->boot);
    }
    SDL_RenderPresent(host->renderer);
}

/**
 * \brief           Draw and present a program in its own window
 */
static void prv_present_own(const dtr_host_program_t *prog)
{
    SDL_RenderClear(prog->renderer);
    prv_draw_view(prog->renderer, prog, (SDL_FPoint){0.0f, 0.0f}, false);
    SDL_RenderPresent(prog->renderer);
}

// ------------------------------------------------------------------
// Starting and stopping programs
// ------------------------------------------------------------------

/**
 * \brief           Hand a new program the gamepads connected before it started
 */
static void prv_add_connected_gamepads(dtr_console_t *con)
{
    SDL_JoystickID *ids;
    int             count;

    ids = SDL_GetGamepads(&count);
    if (ids == NULL) {
        return;
    }
    for (int idx = 0; idx < count; ++idx) {
        dtr_gamepad_on_added(con->gamepads, ids[idx]);
    }
    SDL_free(ids);
}

/**
 * \brief           Let go of every gamepad button and stick in a program
 *
 * Used when gamepad input moves to another program, so the releases this one
 * will no longer receive do not leave buttons held.
 */
static void prv_release_gamepads(dtr_console_t *con)
{
    for (int32_t idx = 0; idx < DTR_MAX_GAMEPADS; ++idx) {
        SDL_memset(
            con->gamepads->pads[idx].btn_current, 0, sizeof(con->gamepads->pads[idx].btn_current));
        SDL_memset(con->gamepads->pads[idx].axes, 0, sizeof(con->gamepads->pads[idx].axes));
    }
}

/**
 * \brief           Start or stop a window's text input
 */
static void prv_window_text_input(SDL_Window *window, bool want)
{
    if (window == NULL) {
        return;
    }
    if (want && !SDL_TextInputActive(window)) {
        SDL_StartTextInput(window);
    } else if (!want && SDL_TextInputActive(window)) {
        SDL_StopTextInput(window);
    }
}

/**
 * \brief           Make text input follow the focused program's wish, in the
 *                  window it is shown in
 */
static void prv_sync_text_input(dtr_host_t *host)
{
    const dtr_host_program_t *focused = &host->programs[host->focus];
    SDL_Window               *target;

#if DEV_BUILD
    // Asked for as the editor starts: turned on once its window is shown
    if (host->edit_opening) {
        return;
    }
#endif
    target = NULL;
    if (focused->con != NULL && focused->wants_text) {
        target = focused->window != NULL ? focused->window : host->window;
    }
    prv_window_text_input(host->window, target != NULL && target == host->window);
    for (int32_t idx = 1; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        SDL_Window *window = host->programs[idx].window;

        prv_window_text_input(window, target != NULL && target == window);
    }
}

// ------------------------------------------------------------------
// The game's own window
// ------------------------------------------------------------------

/**
 * \brief           Remember where a program's own window is, unless it is
 *                  fullscreen or minimised
 */
static void prv_remember_window(dtr_host_t *host, const dtr_host_program_t *prog)
{
    SDL_Rect rect;

    if (prog->window == NULL ||
        (SDL_GetWindowFlags(prog->window) & (SDL_WINDOW_FULLSCREEN | SDL_WINDOW_MINIMIZED)) != 0 ||
        !SDL_GetWindowPosition(prog->window, &rect.x, &rect.y) ||
        !SDL_GetWindowSize(prog->window, &rect.w, &rect.h)) {
        return;
    }
    host->pop_rect = rect;
}

/**
 * \brief           Whether a rectangle in desktop coordinates lies at least partly on a display
 */
static bool prv_on_display(const SDL_Rect *rect)
{
    SDL_DisplayID *displays;
    SDL_Rect       bounds;
    int            count;
    bool           found;

    /*
     * Each display's bounds, not SDL_GetDisplayForRect: that squares the
     * distance to the closest display in an int, which overflows for a
     * rectangle far off every display (as one saved before a monitor went).
     */
    displays = SDL_GetDisplays(&count);
    if (displays == NULL) {
        return false;
    }
    found = false;
    for (int idx = 0; idx < count && !found; ++idx) {
        found =
            SDL_GetDisplayBounds(displays[idx], &bounds) && SDL_HasRectIntersection(rect, &bounds);
    }
    SDL_free(displays);
    return found;
}

/**
 * \brief           Whether a key is Ctrl, Shift, Alt or Cmd, which may be the start of a
 *                  shortcut of the system's
 */
static bool prv_is_modifier(SDL_Scancode scancode)
{
    return scancode >= SDL_SCANCODE_LCTRL && scancode <= SDL_SCANCODE_RGUI;
}

// ------------------------------------------------------------------
// Mouse lock
// ------------------------------------------------------------------

/**
 * \brief           Whether a program can have the mouse lock now: it runs, and it has the
 *                  keyboard, in a window that has it as well
 */
static bool prv_may_lock(const dtr_host_t *host, int32_t index)
{
    const dtr_host_program_t *prog = &host->programs[index];

    if (prog->con == NULL || host->focus != index || !host->mouse_seen ||
        prog->con->runtime->error_active) {
        return false;
    }
    if ((index == DTR_HOST_MAIN && host->boot_hold) || (index == host->game && host->game_paused)) {
        return false;
    }
    return SDL_GetKeyboardFocus() == (prog->window != NULL ? prog->window : host->window);
}

/**
 * \brief           Whether the system, or the browser, gives the lock that was asked for
 */
static bool prv_lock_given(const dtr_host_t *host)
{
#ifdef __EMSCRIPTEN__
    EmscriptenPointerlockChangeEvent status;

    (void)host;
    return emscripten_get_pointerlock_status(&status) == EMSCRIPTEN_RESULT_SUCCESS &&
           status.isActive;
#else
    return SDL_GetWindowRelativeMouseMode(host->lock_window);
#endif
}

/**
 * \brief           End the mouse lock, if there is one
 * \param[in]       taken: The program did not let go of it itself: it has to ask
 *                  again, and gets it only once the player has pressed something. So a
 *                  game that asks in every frame does not keep the pointer
 */
static void prv_end_lock(dtr_host_t *host, bool taken)
{
    dtr_mouse_state_t *mouse;
    SDL_Window        *window;

    if (host->mouse_lock < 0) {
        return;
    }
    mouse             = host->programs[host->mouse_lock].con->mouse;
    window            = host->lock_window;
    host->mouse_lock  = -1;
    host->lock_window = NULL;
    (void)SDL_SetWindowRelativeMouseMode(window, false);
#ifdef __EMSCRIPTEN__
    // The browser puts the pointer back itself. This tells SDL, which has moved its own idea of
    // it: the next movement would be the way back
    SDL_WarpMouseInWindow(window, host->lock_at.x, host->lock_at.y);
    host->lock_late = !mouse->locked;
#else
    if (SDL_GetKeyboardFocus() == window) {
        SDL_WarpMouseInWindow(window, host->lock_at.x, host->lock_at.y);
    }
#endif
    // These were not pixels of the game
    mouse->dx     = 0.0f;
    mouse->dy     = 0.0f;
    mouse->locked = false;
    if (taken) {
        mouse->lock_wanted = false;
        mouse->lock_waits  = true;
    }
}

/**
 * \brief           Ask the system for the mouse lock, for the program that has the keyboard
 */
static void prv_start_lock(dtr_host_t *host)
{
    dtr_host_program_t *prog = &host->programs[host->focus];
    SDL_Window         *window;
    int                 win_w;
    int                 win_h;

    window = prog->window != NULL ? prog->window : host->window;
    if (SDL_GetMouseFocus() == window) {
        (void)SDL_GetMouseState(&host->lock_at.x, &host->lock_at.y);
    } else if (SDL_GetWindowSize(window, &win_w, &win_h)) {
        // The pointer is over another window: it comes back in the middle of this one
        host->lock_at = (SDL_FPoint){(float)win_w * 0.5f, (float)win_h * 0.5f};
    }
#ifdef __EMSCRIPTEN__
    host->lock_refused = false;
#endif
    if (!SDL_SetWindowRelativeMouseMode(window, true)) {
        // Not here, or not now: at the next press again
        prog->con->mouse->lock_waits = true;
        return;
    }
    host->mouse_lock  = host->focus;
    host->lock_window = window;
#ifdef __EMSCRIPTEN__
    host->lock_due_ns = SDL_GetTicksNS() + SDL_NS_PER_SECOND;
    host->lock_late   = false;
#endif
}

#ifdef __EMSCRIPTEN__
/**
 * \brief           The browser turned a request for the lock down, as Chrome does for a
 *                  second after the player's Esc
 */
static EM_BOOL prv_web_lock_refused(int type, const void *reserved, void *userdata)
{
    dtr_host_t *host = userdata;

    (void)type;
    (void)reserved;
    host->lock_refused = true;
    return EM_FALSE;
}

/**
 * \brief           What SDL does not do about the browser's lock
 *
 * SDL does not tell when the browser ends the lock or turns it down, and while its mode is
 * on it asks for the lock again at every press.
 */
static void prv_sync_web_lock(dtr_host_t *host)
{
    double page_w;
    double page_h;
    int    win_w;
    int    win_h;

    if (host->mouse_lock < 0) {
        if (host->lock_late && prv_lock_given(host)) {
            host->lock_late = false;
            (void)emscripten_exit_pointerlock();
        }
        return;
    }
    if (!prv_lock_given(host)) {
        if (host->programs[host->mouse_lock].con->mouse->locked) {
            prv_end_lock(host, true);
        } else if (host->lock_refused || SDL_GetTicksNS() >= host->lock_due_ns) {
            // The program still wants it: at the next press again
            host->programs[host->mouse_lock].con->mouse->lock_waits = true;
            prv_end_lock(host, false);
        }
        return;
    }
    // SDL gives the movement in window pixels, however large the page shows them
    host->lock_scale = 1.0f;
    if (SDL_GetWindowSize(host->lock_window, &win_w, &win_h) && win_w > 0 &&
        emscripten_get_element_css_size("#canvas", &page_w, &page_h) == EMSCRIPTEN_RESULT_SUCCESS &&
        page_w > 0.0) {
        host->lock_scale = (float)(page_w / (double)win_w);
    }
}
#endif

/**
 * \brief           Give the mouse lock to the program that asks for it, or end it
 */
static void prv_sync_lock(dtr_host_t *host)
{
    dtr_mouse_state_t *mouse;

    if (host->mouse_lock >= 0) {
        if (!prv_may_lock(host, host->mouse_lock)) {
            prv_end_lock(host, true);
        } else if (!host->programs[host->mouse_lock].con->mouse->lock_wanted) {
            prv_end_lock(host, false);
        }
    }
#ifdef __EMSCRIPTEN__
    prv_sync_web_lock(host);
#endif
    // Not while another program has a button held, which is to hear of its release
    if (host->mouse_lock < 0 && prv_may_lock(host, host->focus) &&
        (host->mouse_capture < 0 || host->mouse_capture == host->focus)) {
        mouse = host->programs[host->focus].con->mouse;
        if (mouse->lock_wanted && !mouse->lock_waits) {
            prv_start_lock(host);
        }
    }
    if (host->mouse_lock < 0) {
        return;
    }
    mouse = host->programs[host->mouse_lock].con->mouse;
    if (!mouse->locked && prv_lock_given(host)) {
        mouse->locked = true;
        // What it moved until now was in pixels of the game
        mouse->dx = 0.0f;
        mouse->dy = 0.0f;
    }
}

/**
 * \brief           Whether a program has the mouse locked, with the system's leave
 */
static bool prv_is_locked(const dtr_host_t *host)
{
    return host->mouse_lock >= 0 && host->programs[host->mouse_lock].con->mouse->locked;
}

/**
 * \brief           Give a movement of a locked mouse to the program that has it, as the mouse
 *                  measures it: not scaled to the window, and the pointer stays where it is
 */
static bool prv_locked_motion(dtr_host_t *host, const SDL_Event *event)
{
    dtr_mouse_state_t *mouse;
    float              scale = 1.0f;

    if (!prv_is_locked(host)) {
        return false;
    }
#ifdef __EMSCRIPTEN__
    scale = host->lock_scale;
#endif
    mouse = host->programs[host->mouse_lock].con->mouse;
    mouse->dx += event->motion.xrel * scale;
    mouse->dy += event->motion.yrel * scale;
    return true;
}

/**
 * \brief           Take note that there is a mouse: a finger's or a pen's events that SDL
 *                  makes for a mouse are none
 */
static void prv_note_mouse(dtr_host_t *host, const SDL_Event *event)
{
    SDL_MouseID which;

    if (event->type == SDL_EVENT_MOUSE_MOTION) {
        which = event->motion.which;
    } else if (event->type == SDL_EVENT_MOUSE_BUTTON_DOWN) {
        which = event->button.which;
    } else {
        return;
    }
    if (which != SDL_TOUCH_MOUSEID && which != SDL_PEN_MOUSEID) {
        host->mouse_seen = true;
    }
}

/**
 * \brief           Let go of the touch points and mouse buttons a program holds
 *
 * For a program moving between windows: the releases would come from a window
 * it has left, or one that is gone.
 */
static void prv_let_go(dtr_host_t *host, int32_t index)
{
    dtr_console_t *con = host->programs[index].con;

    if (host->mouse_lock == index) {
        prv_end_lock(host, true);
    }
    // Backwards, as each removal moves the last touch point into its place
    for (int32_t idx = host->finger_count - 1; idx >= 0; --idx) {
        if (host->finger_programs[idx] != index) {
            continue;
        }
        if (con != NULL) {
            dtr_touch_on_up(con->touch, host->finger_ids[idx]);
        }
        --host->finger_count;
        host->finger_ids[idx]      = host->finger_ids[host->finger_count];
        host->finger_programs[idx] = host->finger_programs[host->finger_count];
    }
    if (host->mouse_capture == index) {
        host->mouse_capture = -1;
        host->mouse_buttons = 0;
        if (con != NULL) {
            SDL_memset(con->mouse->btn_current, 0, sizeof(con->mouse->btn_current));
        }
    }
}

/**
 * \brief           Give a program a window of its own, and move its view there
 */
static bool prv_open_window(dtr_host_t *host, int32_t index)
{
    dtr_host_program_t *prog = &host->programs[index];
    const dtr_cart_t   *cart = prog->con->cart;
    SDL_Window         *window;
    SDL_Renderer       *renderer;
    SDL_Texture        *texture;
    int32_t             width;
    int32_t             height;
    int                 pos_x;
    int                 pos_y;

    width  = cart->display.window_width;
    height = cart->display.window_height;
    if (host->pop_rect.w > 0 && host->pop_rect.h > 0) {
        width  = host->pop_rect.w;
        height = host->pop_rect.h;
    }
    window = SDL_CreateWindow(
        cart->display.window_title[0] != '\0' ? cart->display.window_title : cart->meta.title,
        width,
        height,
        SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY | SDL_WINDOW_HIDDEN);
    if (window == NULL) {
        SDL_Log("SDL_CreateWindow failed: %s", SDL_GetError());
        return false;
    }
#ifndef __EMSCRIPTEN__
    if (host->pop_rect.w <= 0 || host->pop_rect.h <= 0) {
        prv_fit_window(window, SDL_GetDisplayForWindow(host->window), cart, &width, &height);
    }
#endif
    renderer = SDL_CreateRenderer(window, NULL);
    texture  = NULL;
    if (renderer == NULL) {
        SDL_Log("SDL_CreateRenderer failed: %s", SDL_GetError());
    } else {
        texture = prv_new_texture(renderer, prog->con->fb_width, prog->con->fb_height);
    }
    if (texture == NULL) {
        if (renderer != NULL) {
            SDL_DestroyRenderer(renderer);
        }
        SDL_DestroyWindow(window);
        return false;
    }
    (void)SDL_SetRenderVSync(renderer, 0);
    (void)SDL_SetRenderDrawColor(renderer, 0, 0, 0, SDL_ALPHA_OPAQUE);

    // Where it was last, if that is still on a display; else on the main window's display
    if (host->pop_rect.w > 0 && host->pop_rect.h > 0 && prv_on_display(&host->pop_rect)) {
        pos_x = host->pop_rect.x;
        pos_y = host->pop_rect.y;
    } else {
        pos_x = (int)SDL_WINDOWPOS_CENTERED_DISPLAY(SDL_GetDisplayForWindow(host->window));
        pos_y = pos_x;
    }
    (void)SDL_SetWindowPosition(window, pos_x, pos_y);

    if (prog->texture != NULL) {
        SDL_DestroyTexture(prog->texture);
    }
    prog->texture     = texture;
    prog->window      = window;
    prog->renderer    = renderer;
    prog->view.docked = prog->view.panel;
    prv_layout_program(host, prog, 1.0f, 1.0f, true);
    prv_let_go(host, index);
    // Its last frame at once, rather than nothing until its next
    prv_upload(prog);
    prv_present_own(prog);
    (void)SDL_ShowWindow(window);
    prv_sync_text_input(host);
    return true;
}

/**
 * \brief           Close a program's own window, remembering where it was, and
 *                  its texture with it
 */
static void prv_destroy_window(dtr_host_t *host, dtr_host_program_t *prog)
{
    if (prog->window == NULL) {
        return;
    }
    prv_remember_window(host, prog);
    if (prog->texture != NULL) {
        SDL_DestroyTexture(prog->texture);
        prog->texture = NULL;
    }
    if (host->vsync_renderer == prog->renderer) {
        host->vsync_renderer = NULL;
        host->vsync_on       = false;
    }
    SDL_DestroyRenderer(prog->renderer);
    SDL_DestroyWindow(prog->window);
    prog->window   = NULL;
    prog->renderer = NULL;
}

/**
 * \brief           Close a program's own window and show it in its panel again
 *
 * The main program takes the keyboard back.
 */
static void prv_close_window(dtr_host_t *host, int32_t index)
{
    dtr_host_program_t *prog = &host->programs[index];
    float               px_x;
    float               px_y;

    if (prog->window == NULL) {
        return;
    }
    prv_let_go(host, index);
    prv_destroy_window(host, prog);
    prog->view.panel = prog->view.docked;
    prv_pixel_scale(host, &px_x, &px_y);
    prv_layout_program(host, prog, px_x, px_y, true);
    if (prv_create_texture(host, prog)) {
        // Its last frame, for the panel to show before its next
        prv_upload(prog);
    } else {
        SDL_Log("The game cannot be shown in its panel");
    }
    if (host->focus == index) {
        host->focus = DTR_HOST_MAIN;
    }
    prv_sync_text_input(host);
}

/**
 * \brief           Start a program in an empty slot (opens, makes its texture, boots)
 */
static bool prv_start(dtr_host_t *host, int32_t index, const char *cart_path)
{
    dtr_host_program_t *prog = &host->programs[index];
    dtr_console_t      *con;

    con = dtr_console_open(cart_path, &prog->options);
    if (con == NULL) {
        return false;
    }
    prog->con         = con;
    prog->next_due_ns = 0;
    prog->wants_text  = false;
    if (index == DTR_HOST_MAIN) {
        prv_apply_presentation(host);
    } else {
        float px_x;
        float px_y;

        prv_pixel_scale(host, &px_x, &px_y);
        prv_layout_program(host, prog, px_x, px_y, true);
    }
    if (!prv_create_texture(host, prog)) {
        return false;
    }
    // A window kept over a restart (prv_restart) has it already
    if (index == host->game && host->pop_out && prog->window == NULL &&
        !prv_open_window(host, index)) {
        host->pop_out = false;
#if DEV_BUILD
        dtr_host_note(host, DTR_DEV_WARNING, "The game's window could not open: see the log");
#endif
    }

    // The window exists before the cart's code first runs, as it may use it
    con->host = host;
    prv_add_connected_gamepads(con);
    // The game starts with the main program's assets, not only those on disk
    if (index == host->game) {
        dtr_console_push_assets(con, dtr_host_main(host), DTR_HOST_GAME_ASSETS);
        host->game_assets = con->assets_loaded;
#if DEV_BUILD
        // The editor reloads changed assets and pushes them: the game reloading
        // them as well would stop its sounds on every save
        con->watch_assets = !dtr_host_main(host)->is_editor;
        // Before its code runs, so the note comes before what _init logs
        dtr_host_note(host, DTR_DEV_INFO, "The game started");
#endif
    }
    // One that restarts behind the boot screen waits for it as well
    if (index == DTR_HOST_MAIN && host->boot_hold) {
        dtr_console_set_held(con, true);
    }
    dtr_console_boot(con);
    // A paused game that restarts is shown before its next frame, and a new
    // texture is undefined until written
    prv_upload(prog);
    return true;
}

/**
 * \brief           Stop the program in a slot and free its texture
 */
static void prv_stop(dtr_host_t *host, int32_t index)
{
    dtr_host_program_t *prog = &host->programs[index];

    if (host->mouse_lock == index) {
        prv_end_lock(host, true);
    }
    dtr_console_destroy(prog->con);
    prog->con        = NULL;
    prog->wants_text = false;
    prv_destroy_window(host, prog);
    if (prog->texture != NULL) {
        SDL_DestroyTexture(prog->texture);
        prog->texture = NULL;
    }
    if (host->mouse_capture == index) {
        host->mouse_capture = -1;
        host->mouse_buttons = 0;
    }
    for (int32_t idx = 0; idx < host->finger_count; ++idx) {
        if (host->finger_programs[idx] == index) {
            host->finger_programs[idx] = DTR_HOST_MAIN;
        }
    }
    if (host->focus == index) {
        host->focus = DTR_HOST_MAIN;
    }
    if (host->game == index) {
        host->game      = -1;
        host->pushes    = 0;
        host->game_held = false;
        host->game_step = false;
#if DEV_BUILD
        dtr_host_note(host, DTR_DEV_INFO, "The game stopped");
#endif
    }

    // Another program gets the gamepads now (see prv_gamepad_target)
    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        if (host->programs[idx].con != NULL) {
            dtr_gamepad_sync_triggers(host->programs[idx].con->gamepads);
        }
    }
    prv_sync_text_input(host);
}

/**
 * \brief           Replace a program with a fresh one for the same cart (sys.restart)
 *
 * The window stays, and so does a window of its own. The texture follows the
 * new screen size, in case cart.json changed.
 */
static bool prv_restart(dtr_host_t *host, int32_t index)
{
    dtr_host_program_t *prog = &host->programs[index];
    char                cart_path[sizeof(prog->con->cart_path)];
    SDL_Window         *window;
    SDL_Renderer       *renderer;
    bool                focused;
    bool                game;
    bool                lock_waits;

    // The player's Esc holds for the game that starts again too
    lock_waits = prog->con->mouse->lock_waits;
    SDL_strlcpy(cart_path, prog->con->cart_path, sizeof(cart_path));
    focused = (host->focus == index);
    game    = (host->game == index);
    // Its own window is set aside, so stopping it does not close it. What it
    // held there is let go of first: the touch points would otherwise be
    // handed to the main program, which is not in that window.
    if (prog->window != NULL) {
        prv_let_go(host, index);
    }
    window         = prog->window;
    renderer       = prog->renderer;
    prog->window   = NULL;
    prog->renderer = NULL;
    prv_stop(host, index);
    prog->window   = window;
    prog->renderer = renderer;
    // The game restarting is the game playing again from the start
    if (game) {
        host->game = index;
    }
    if (!prv_start(host, index, cart_path)) {
        prv_destroy_window(host, prog);
        // No game is left playing, nor anything to note as stopped again
        if (game) {
            host->game = -1;
#if DEV_BUILD
            dtr_host_note(host, DTR_DEV_ERROR, "The game could not restart");
#endif
        }
        return false;
    }
    prog->con->mouse->lock_waits = lock_waits;
    // Restarting is playing again: a game that had the keyboard keeps it
    if (focused) {
        dtr_host_set_focus(host, index);
    }
    return true;
}

#if DEV_BUILD
/**
 * \brief           Watch the project the editor edits for files changed on
 *                  disk, and make its .dithr folder for personal state
 */
static void prv_watch_project(dtr_host_t *host)
{
    const dtr_console_t *editor = dtr_host_main(host);
    char                 dir[1024];

    if (!editor->is_editor) {
        return;
    }
    // base_path ends in a separator
    (void)SDL_snprintf(dir, sizeof(dir), "%s.dithr", editor->cart->base_path);
    if (!SDL_CreateDirectory(dir)) {
        SDL_Log("Could not create %s: %s", dir, SDL_GetError());
    }
    host->watching     = dtr_dev_watch_init(&host->watch, editor->cart->base_path);
    host->watch_due_ns = SDL_GetTicksNS() + ((uint64_t)DTR_HOST_WATCH_MS * SDL_NS_PER_MS);
    if (host->watching && host->watch.full) {
        dtr_host_note(host,
                      DTR_DEV_WARNING,
                      "The project has over %d files: changes to the rest are not seen",
                      DTR_DEV_WATCH_MAX_FILES);
    }
}
#endif

#ifndef __EMSCRIPTEN__
/**
 * \brief           Make the main window fullscreen, as its cart or the command line asks
 */
static void prv_enter_fullscreen(dtr_host_t *host)
{
    if (SDL_SetWindowFullscreen(host->window, true)) {
        host->fullscreen = true;
    } else {
        SDL_Log("Failed to enter fullscreen: %s", SDL_GetError());
    }
}
#endif

#if DEV_BUILD
/**
 * \brief           Show the editor's window, which was hidden while the editor started
 *
 * The editor's code reads where it was last (dev.editorWindow), and has it drawn at that
 * size from its first frame. It is shown whether or not that code failed.
 */
static void prv_open_editor_window(dtr_host_t *host)
{
#ifndef __EMSCRIPTEN__
    const dtr_console_t *con = dtr_host_main(host);
#endif
    SDL_Rect rect  = {0, 0, 0, 0};
    bool     saved = host->edit_rect.w > 0;
    int      win_w;
    int      win_h;

    host->edit_opening = false;
    if (saved) {
        rect = prv_place_editor_window(host);
    }
    (void)SDL_ShowWindow(host->window);
    // Only now does every system know its display's scale and its title bar
    if (saved) {
        (void)prv_editor_display(host);
        (void)SDL_SyncWindow(host->window);
        prv_hold_editor_window(host, rect);
    } else {
        prv_size_editor_window(host);
    }
    // Again once it has settled: X11 and Wayland may tell of its place only later
    prv_take_editor_shown(host);
    host->edit_settle_ns = SDL_GetTicksNS() + ((uint64_t)DTR_HOST_REST_MS * SDL_NS_PER_MS);
#ifndef __EMSCRIPTEN__
    if (con->cart->display.fullscreen) {
        prv_enter_fullscreen(host);
    }
#endif
    if (SDL_GetWindowSize(host->window, &win_w, &win_h)) {
        host->win_width  = win_w;
        host->win_height = win_h;
    }
    prv_apply_presentation(host);
    prv_sync_text_input(host);
}
#endif

/**
 * \brief           Let the main program go on from the boot screen, which may still be seen
 */
static void prv_end_boot_hold(dtr_host_t *host)
{
    dtr_host_program_t *prog = &host->programs[DTR_HOST_MAIN];

    if (!host->boot_hold) {
        return;
    }
    host->boot_hold = false;
    dtr_console_set_held(prog->con, false);
    // A trigger pulled meanwhile is not a press, nor how far the mouse went a move
    dtr_gamepad_sync_triggers(prog->con->gamepads);
    prog->con->mouse->dx = 0.0f;
    prog->con->mouse->dy = 0.0f;
#ifdef __APPLE__
    // Nor is Cmd+W, which the console gives a game that runs as a W
    prog->con->mac_cmd_close_frames = 0;
#endif
    // Its first frame is there from the first of the boot screen that shows any of it
    prog->next_due_ns = 0;
}

/**
 * \brief           Take the boot screen away, and let the main program go on
 */
static void prv_close_boot(dtr_host_t *host)
{
    prv_end_boot_hold(host);
    dtr_boot_destroy(host->boot);
    host->boot = NULL;
}

/**
 * \brief           Open the boot screen over the main program, which has started and waits
 * \param[in]       own: false when the page has one of its own (dtr_host_go)
 */
static void prv_open_boot(dtr_host_t *host, bool own)
{
    const dtr_console_t *con = dtr_host_main(host);

    // An error is shown at once
    if (!con->runtime->error_active) {
        if (!own) {
            return;
        }
        // At the volume the game is at, which it may have set from its own settings. A game
        // without sound opens without
        host->boot = dtr_boot_create(host->renderer, dtr_audio_get_master_volume(con->audio));
    }
    if (host->boot == NULL) {
        prv_end_boot_hold(host);
    }
}

void dtr_host_go(dtr_host_t *host)
{
    prv_close_boot(host);
}

/**
 * \brief           Move the boot screen on, and start the game when it gives way
 */
static void prv_advance_boot(dtr_host_t *host, uint64_t now_ns)
{
    dtr_boot_phase_t phase = dtr_boot_advance(host->boot, now_ns);

    if (phase == DTR_BOOT_OVER) {
        prv_close_boot(host);
    } else if (phase == DTR_BOOT_LEAVING) {
        prv_end_boot_hold(host);
    }
}

static void prv_skip_boot(dtr_host_t *host)
{
    // A page that has one of its own skips that itself
    if (host->boot != NULL) {
        dtr_boot_skip(host->boot);
    }
}

/**
 * \brief           Take a key, button, press or tap for the boot screen: any skips it
 * \return          true for one the game is not to see
 */
static bool prv_boot_event(dtr_host_t *host, const SDL_Event *event)
{
    switch (event->type) {
        case SDL_EVENT_KEY_DOWN:
            // Fullscreen works as ever
            if (event->key.scancode == SDL_SCANCODE_F11) {
                return false;
            }
            if (!event->key.repeat && !prv_is_modifier(event->key.scancode)) {
                prv_skip_boot(host);
            }
            host->boot_key = event->key.scancode;
            return true;

        case SDL_EVENT_KEY_UP:
            if (event->key.scancode == host->boot_key) {
                host->boot_key = SDL_SCANCODE_UNKNOWN;
            }
            return false;

        case SDL_EVENT_MOUSE_BUTTON_DOWN:
        case SDL_EVENT_FINGER_DOWN:
        case SDL_EVENT_GAMEPAD_BUTTON_DOWN:
            prv_skip_boot(host);
            return true;

        case SDL_EVENT_GAMEPAD_AXIS_MOTION:
            // A trigger pulled half in is a button
            if ((event->gaxis.axis != SDL_GAMEPAD_AXIS_LEFT_TRIGGER &&
                 event->gaxis.axis != SDL_GAMEPAD_AXIS_RIGHT_TRIGGER) ||
                event->gaxis.value <= SDL_JOYSTICK_AXIS_MAX / 2) {
                return false;
            }
            prv_skip_boot(host);
            return true;

        case SDL_EVENT_TEXT_INPUT:
        case SDL_EVENT_MOUSE_WHEEL:
            return true;

        default:
            return false;
    }
}

/**
 * \brief           Whether an event is a repeat of the key the boot screen took, held on
 *
 * To the game it would be a press. Only the key pressed last repeats.
 */
static bool prv_boot_key_repeats(dtr_host_t *host, const SDL_Event *event)
{
    if (host->boot_key == SDL_SCANCODE_UNKNOWN) {
        return false;
    }
    if (event->type == SDL_EVENT_KEY_DOWN && !event->key.repeat) {
        host->boot_key = SDL_SCANCODE_UNKNOWN;
        return false;
    }
    if (event->type == SDL_EVENT_KEY_UP && event->key.scancode == host->boot_key) {
        host->boot_key = SDL_SCANCODE_UNKNOWN;
        return false;
    }
    return event->type == SDL_EVENT_KEY_DOWN || event->type == SDL_EVENT_TEXT_INPUT;
}

dtr_host_t *dtr_host_create(const char *cart_path, const dtr_console_options_t *options)
{
    dtr_host_t         *host;
    dtr_host_program_t *prog;
    dtr_console_t      *con;
    SDL_WindowFlags     flags;
    bool                shown = true;

    host = DTR_CALLOC(1, sizeof(dtr_host_t));
    if (host == NULL) {
        return NULL;
    }
    host->mouse_capture = -1;
    host->mouse_window  = -1;
    host->mouse_lock    = -1;
#ifdef __EMSCRIPTEN__
    (void)emscripten_set_pointerlockerror_callback(
        EMSCRIPTEN_EVENT_TARGET_DOCUMENT, host, false, prv_web_lock_refused);
#endif
    host->game     = -1;
    host->rate     = -1; // Not yet set: the first frame sets the hint
    host->frame_ns = SDL_NS_PER_SECOND / 60;
#if DEV_BUILD
    host->open_url = SDL_OpenURL;
#endif
    prog = &host->programs[DTR_HOST_MAIN];
    if (options != NULL) {
        prog->options = *options;
    }

    // Load the cart first: its cart.json sizes and titles the window
    con = dtr_console_open(cart_path, options);
    if (con == NULL) {
        DTR_FREE(host);
        return NULL;
    }
    prog->con        = con;
    host->win_width  = con->cart->display.window_width;
    host->win_height = con->cart->display.window_height;
    flags            = SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY;
#ifndef __EMSCRIPTEN__
    flags |= SDL_WINDOW_HIDDEN; // Until it has the size it opens at
#endif

    host->window = SDL_CreateWindow(con->cart->display.window_title[0] != '\0' ?
                                        con->cart->display.window_title :
                                        con->cart->meta.title,
                                    host->win_width,
                                    host->win_height,
                                    flags);
    if (host->window == NULL) {
        SDL_Log("SDL_CreateWindow failed: %s", SDL_GetError());
        dtr_host_destroy(host);
        return NULL;
    }
#ifndef __EMSCRIPTEN__
    // The editor sizes its own window, and a size given on the command line is kept
    if (!con->is_editor &&
        (options == NULL || options->window_width <= 0 || options->window_height <= 0)) {
        prv_fit_window(host->window,
                       SDL_GetDisplayForWindow(host->window),
                       con->cart,
                       &host->win_width,
                       &host->win_height);
    }
    if (!con->is_editor) {
        (void)SDL_ShowWindow(host->window);
    }
#endif

    host->renderer = SDL_CreateRenderer(host->window, NULL);
    if (host->renderer == NULL) {
        SDL_Log("SDL_CreateRenderer failed: %s", SDL_GetError());
        dtr_host_destroy(host);
        return NULL;
    }

#ifndef __EMSCRIPTEN__
    // The editor's window is not shown yet
    if (con->cart->display.fullscreen && !con->is_editor) {
        prv_enter_fullscreen(host);
    }
#endif

#ifdef __EMSCRIPTEN__
    /*
     * Pace frames with requestAnimationFrame. Vsync off would switch the
     * Emscripten main loop to setTimeout and render frames never shown.
     */
    SDL_SetRenderVSync(host->renderer, 1);
#else
    SDL_SetRenderVSync(host->renderer, 0);
#endif

#if DEV_BUILD
    if (con->is_editor) {
        host->edit_opening = true;
        prv_size_editor_window(host);
    }
#endif
    prv_apply_presentation(host);
    if (!prv_create_texture(host, prog)) {
        dtr_host_destroy(host);
        return NULL;
    }

    // The window exists before the cart's code first runs, as it may use it
    con->host = host;
    prv_add_connected_gamepads(con);
#if DEV_BUILD
    prv_watch_project(host);
#endif
    // Before the cart's code runs: what it plays as it starts waits for the boot screen
    if (options != NULL && !con->is_editor &&
        (options->hold || (options->boot_screen && con->cart->display.boot_screen))) {
        shown           = !options->hold;
        host->boot_hold = true;
        dtr_console_set_held(con, true);
    }
    dtr_console_boot(con);
    if (host->boot_hold) {
        prv_open_boot(host, shown);
    }
#if DEV_BUILD
    if (con->is_editor) {
        prv_open_editor_window(host);
    }
#endif
    return host;
}

void dtr_host_destroy(dtr_host_t *host)
{
    if (host == NULL) {
        return;
    }
#if DEV_BUILD
    // Moved just before it was closed: the editor saves its settings as it goes
    if (host->edit_due_ns != 0 && host->edit_settle_ns == 0) {
        prv_take_editor_place(host);
    }
#endif
    prv_end_lock(host, true);
#ifdef __EMSCRIPTEN__
    (void)emscripten_set_pointerlockerror_callback(
        EMSCRIPTEN_EVENT_TARGET_DOCUMENT, NULL, false, NULL);
#endif
    for (int32_t idx = DTR_HOST_MAX_PROGRAMS - 1; idx >= 0; --idx) {
        dtr_host_program_t *prog = &host->programs[idx];

        // Each slot is emptied as it goes: a program destroyed later may
        // still reach the host (its sys:quit handler)
        dtr_console_destroy(prog->con);
        prog->con = NULL;
        if (prog->texture != NULL) {
            SDL_DestroyTexture(prog->texture);
            prog->texture = NULL;
        }
        if (prog->window != NULL) {
            if (host->vsync_renderer == prog->renderer) {
                host->vsync_renderer = NULL;
                host->vsync_on       = false;
            }
            SDL_DestroyRenderer(prog->renderer);
            SDL_DestroyWindow(prog->window);
            prog->window   = NULL;
            prog->renderer = NULL;
        }
    }
    for (int32_t idx = 0; idx < DTR_CURSOR_COUNT; ++idx) {
        if (host->cursors[idx] != NULL) {
            SDL_DestroyCursor(host->cursors[idx]);
        }
    }
    if (host->cursor_hidden) {
        (void)SDL_ShowCursor();
    }
    dtr_boot_destroy(host->boot);
    if (host->renderer != NULL) {
        SDL_DestroyRenderer(host->renderer);
    }
    if (host->window != NULL) {
        SDL_DestroyWindow(host->window);
    }
#if DEV_BUILD
    dtr_dev_channel_close(host->channel);
    dtr_dev_log_free(&host->messages);
    for (int32_t idx = 0; idx < host->reply_count; ++idx) {
        DTR_FREE(host->replies[idx]);
    }
    dtr_dev_watch_free(&host->watch);
    for (int32_t idx = 0; idx < host->changed_count; ++idx) {
        DTR_FREE(host->changed[idx]);
    }
    DTR_FREE((void *)host->changed);
#endif
    DTR_FREE(host);
}

/**
 * \brief           Start a program in a free slot; as the game if \p game
 */
static int32_t prv_add_program(dtr_host_t                  *host,
                               const char                  *cart_path,
                               const dtr_console_options_t *options,
                               bool                         game)
{
    if (host == NULL || cart_path == NULL) {
        return -1;
    }
    for (int32_t idx = 1; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        dtr_host_program_t *prog = &host->programs[idx];

        if (prog->con != NULL) {
            continue;
        }
        // The new program takes the gamepads (see prv_gamepad_target)
        for (int32_t other = 0; other < DTR_HOST_MAX_PROGRAMS; ++other) {
            if (host->programs[other].con != NULL) {
                prv_release_gamepads(host->programs[other].con);
            }
        }
        SDL_zerop(prog);
        if (options != NULL) {
            prog->options = *options;
        }
        if (game) {
            host->game   = idx;
            host->pushes = 0;
        }
        if (!prv_start(host, idx, cart_path)) {
            // A game that never started has nothing to note as stopped
            if (game) {
                host->game = -1;
            }
            if (prog->con != NULL) {
                prv_stop(host, idx);
            }
            return -1;
        }
        return idx;
    }
    return -1;
}

int32_t
dtr_host_add_program(dtr_host_t *host, const char *cart_path, const dtr_console_options_t *options)
{
    return prv_add_program(host, cart_path, options, false);
}

void dtr_host_remove_program(dtr_host_t *host, int32_t index)
{
    if (index == DTR_HOST_MAIN || dtr_host_program(host, index) == NULL) {
        return;
    }
    prv_stop(host, index);
}

SDL_FRect dtr_host_set_view(dtr_host_t *host, int32_t index, SDL_FRect panel, int32_t scale)
{
    dtr_host_program_t *prog;
    float               px_x;
    float               px_y;

    if (index == DTR_HOST_MAIN || dtr_host_program(host, index) == NULL) {
        return (SDL_FRect){0.0f, 0.0f, 0.0f, 0.0f};
    }
    prog             = &host->programs[index];
    prog->view.scale = (scale > 0) ? scale : 0;
    // In its own window, the panel is kept for when it comes back
    if (prog->window != NULL) {
        prog->view.docked = panel;
    } else {
        prog->view.panel = panel;
        // A panel with no room is a program not shown: it does not keep the keyboard
        if ((panel.w <= 0.0f || panel.h <= 0.0f) && host->focus == index) {
            dtr_host_set_focus(host, DTR_HOST_MAIN);
        }
    }
    prv_pixel_scale(host, &px_x, &px_y);
    prv_layout_program(host, prog, px_x, px_y, true);
    return prog->view.rect;
}

int32_t dtr_host_play(dtr_host_t *host)
{
    dtr_console_options_t options;
    char                  cart_path[sizeof(((dtr_console_t *)NULL)->cart_path)];
    int32_t               index;

    if (dtr_host_main(host) == NULL) {
        return -1;
    }
    dtr_host_stop_game(host);
    host->game_paused = false;
    // The game runs the cart itself, with the sound muted if the main program's is
    SDL_zero(options);
    options.mute = host->programs[DTR_HOST_MAIN].options.mute;
    SDL_strlcpy(cart_path, dtr_host_main(host)->cart_path, sizeof(cart_path));
    index = prv_add_program(host, cart_path, &options, true);
    if (index < 0) {
        return -1;
    }
    dtr_host_set_focus(host, index);
    return index;
}

void dtr_host_stop_game(dtr_host_t *host)
{
    if (host != NULL && host->game > DTR_HOST_MAIN) {
        dtr_host_remove_program(host, host->game);
    }
}

void dtr_host_request_game(dtr_host_t *host, bool play)
{
    if (host != NULL) {
        host->game_request = play ? 1 : -1;
    }
}

void dtr_host_pause_game(dtr_host_t *host, bool paused)
{
    if (dtr_host_game(host) != NULL) {
        host->game_paused = paused;
        host->game_step   = host->game_step && paused;
    }
}

bool dtr_host_game_paused(const dtr_host_t *host)
{
    return dtr_host_game(host) != NULL && host->game_paused;
}

bool dtr_host_step_game(dtr_host_t *host)
{
    if (!dtr_host_game_paused(host)) {
        return false;
    }
    host->game_step = true;
    return true;
}

/**
 * \brief           What a program's screen holds, without what is laid over it
 */
static uint32_t *prv_flip_copy(const dtr_console_t *con)
{
    dtr_graphics_t *gfx = con->graphics;
    uint32_t       *pixels;
    bool            overlay;

    pixels = DTR_MALLOC((size_t)gfx->width * (size_t)gfx->height * sizeof(uint32_t));
    if (pixels != NULL) {
        overlay           = gfx->overlay_used;
        gfx->overlay_used = false;
        dtr_gfx_flip_argb_to(gfx, pixels);
        gfx->overlay_used = overlay;
    }
    return pixels;
}

uint32_t *dtr_host_game_picture(dtr_host_t *host, int32_t *width, int32_t *height)
{
    dtr_console_t      *con = dtr_host_game(host);
    dtr_host_program_t *prog;
    uint32_t           *pixels;
    uint8_t            *shown;
    size_t              shown_len;
    uint8_t             screen_pal[CONSOLE_PALETTE_SIZE];
    uint32_t            colors[CONSOLE_PALETTE_SIZE];
    int32_t             own_w;
    int32_t             own_h;

    if (con == NULL) {
        SDL_SetError("No game is playing");
        return NULL;
    }
    if (con->runtime->error_active) {
        SDL_SetError("The game stopped on an error");
        return NULL;
    }
    prog    = &host->programs[host->game];
    own_w   = con->cart->display.width;
    own_h   = con->cart->display.height;
    *width  = con->fb_width;
    *height = con->fb_height;
    if (!prv_expands(con) || (own_w == con->fb_width && own_h == con->fb_height)) {
        return prv_flip_copy(con);
    }

    shown_len = (size_t)con->fb_width * (size_t)con->fb_height;
    shown     = DTR_MALLOC(shown_len);
    if (shown == NULL) {
        return NULL;
    }
    SDL_memcpy(shown, con->graphics->framebuffer, shown_len);
    SDL_memcpy(screen_pal, con->graphics->screen_pal, sizeof(screen_pal));
    SDL_memcpy(colors, con->graphics->colors, sizeof(colors));
    pixels = NULL;
    if (prv_resize_program(host, prog, own_w, own_h)) {
        if (dtr_console_redraw(con)) {
            pixels = prv_flip_copy(con);
        } else {
            SDL_SetError("The game stopped on an error");
        }
        // Back to the size it is shown at, with the picture that the new size cleared
        if (prv_resize_program(host, prog, *width, *height)) {
            SDL_memcpy(con->graphics->framebuffer, shown, shown_len);
            SDL_memcpy(con->graphics->screen_pal, screen_pal, sizeof(screen_pal));
            SDL_memcpy(con->graphics->colors, colors, sizeof(colors));
            prv_upload(prog);
        }
        *width  = own_w;
        *height = own_h;
    }
    DTR_FREE(shown);
    return pixels;
}

dtr_console_t *dtr_host_game(const dtr_host_t *host)
{
    if (host == NULL || host->game <= DTR_HOST_MAIN) {
        return NULL;
    }
    return dtr_host_program(host, host->game);
}

bool dtr_host_pop_out(dtr_host_t *host, bool out)
{
    dtr_host_program_t *prog;

    if (host == NULL) {
        return false;
    }
    host->pop_out = out;
    if (dtr_host_game(host) == NULL) {
        return true;
    }
    prog = &host->programs[host->game];
    if (!out) {
        prv_close_window(host, host->game);
    } else if (prog->window == NULL && !prv_open_window(host, host->game)) {
        host->pop_out = false;
        return false;
    }
    return true;
}

bool dtr_host_set_pop_rect(dtr_host_t *host, SDL_Rect rect)
{
    if (host == NULL || rect.w < 1 || rect.h < 1 || rect.w > CONSOLE_MAX_WINDOW_SIZE ||
        rect.h > CONSOLE_MAX_WINDOW_SIZE) {
        return false;
    }
    host->pop_rect = rect;
    return true;
}

void dtr_host_push(dtr_host_t *host, uint32_t kinds)
{
    if (dtr_host_game(host) != NULL) {
        host->pushes |= kinds & (uint32_t)DTR_ASSET_ALL;
    }
}

void dtr_host_set_focus(dtr_host_t *host, int32_t index)
{
    if (dtr_host_program(host, index) == NULL || host->focus == index) {
        return;
    }
    host->focus = index;
    prv_sync_text_input(host);
}

// ------------------------------------------------------------------
// Input routing
// ------------------------------------------------------------------

/**
 * \brief           The program whose view holds a point in main-program pixels
 *
 * Later programs are drawn on top, so they are tried first. Those in their
 * own windows are not in the main one.
 */
static int32_t prv_program_at(const dtr_host_t *host, float x, float y)
{
    SDL_FPoint point = {x, y};

    for (int32_t idx = DTR_HOST_MAX_PROGRAMS - 1; idx > DTR_HOST_MAIN; --idx) {
        const dtr_host_program_t *prog = &host->programs[idx];
        SDL_FRect                 src;
        SDL_FRect                 dst;

        if (prog->con != NULL && prog->window == NULL && prv_visible_part(prog, &src, &dst) &&
            SDL_PointInRectFloat(&point, &dst)) {
            return idx;
        }
    }
    return DTR_HOST_MAIN;
}

/**
 * \brief           Convert a position from main-program pixels to a program's pixels
 */
static void prv_to_program(const dtr_host_t *host, int32_t index, float *x, float *y)
{
    const dtr_host_program_t *prog = &host->programs[index];

    if (index == DTR_HOST_MAIN || prog->view.rect.w <= 0.0f || prog->view.rect.h <= 0.0f) {
        return;
    }
    *x = (*x - prog->view.rect.x) * (float)prog->con->fb_width / prog->view.rect.w;
    *y = (*y - prog->view.rect.y) * (float)prog->con->fb_height / prog->view.rect.h;
}

/**
 * \brief           Convert a distance from main-program pixels to a program's pixels
 */
static void prv_to_program_delta(const dtr_host_t *host, int32_t index, float *dx, float *dy)
{
    const dtr_host_program_t *prog = &host->programs[index];

    if (index == DTR_HOST_MAIN || prog->view.rect.w <= 0.0f || prog->view.rect.h <= 0.0f) {
        return;
    }
    *dx *= (float)prog->con->fb_width / prog->view.rect.w;
    *dy *= (float)prog->con->fb_height / prog->view.rect.h;
}

/**
 * \brief           Program a mouse event in the main window goes to: the one it is
 *                  locked for or that holds a button, else the one under it
 */
static int32_t prv_mouse_target(const dtr_host_t *host, const SDL_Event *event)
{
    if (prv_is_locked(host)) {
        return host->mouse_lock;
    }
    if (host->mouse_capture >= 0 && host->programs[host->mouse_capture].con != NULL &&
        host->programs[host->mouse_capture].window == NULL) {
        return host->mouse_capture;
    }
    if (event->type == SDL_EVENT_MOUSE_WHEEL) {
        return prv_program_at(host, event->wheel.mouse_x, event->wheel.mouse_y);
    }
    if (event->type == SDL_EVENT_MOUSE_MOTION) {
        return prv_program_at(host, event->motion.x, event->motion.y);
    }
    return prv_program_at(host, event->button.x, event->button.y);
}

/**
 * \brief           Program that the pointer belongs to: the one holding a button,
 *                  else the one it is over
 *
 * Asked each frame and not at each event: a view may come and go under a
 * pointer that rests.
 */
static int32_t prv_pointer_program(const dtr_host_t *host)
{
    const dtr_mouse_state_t *mouse;

    if (prv_is_locked(host)) {
        return host->mouse_lock;
    }
    if (host->mouse_capture >= 0 && host->programs[host->mouse_capture].con != NULL) {
        return host->mouse_capture;
    }
    if (host->mouse_window > DTR_HOST_MAIN && host->programs[host->mouse_window].window != NULL) {
        return host->mouse_window;
    }
    // The main program hears of the pointer over another's view too (prv_route_mouse)
    mouse = host->programs[DTR_HOST_MAIN].con->mouse;
    return prv_program_at(host, mouse->x, mouse->y);
}

/**
 * \brief           Show the pointer of the program that has it
 *
 * The system has one pointer for all of them, so a game that hides its own
 * hides it over the game alone.
 */
static void prv_sync_cursor(dtr_host_t *host)
{
    static const SDL_SystemCursor system_ids[DTR_CURSOR_COUNT] = {
        [DTR_CURSOR_ARROW]    = SDL_SYSTEM_CURSOR_DEFAULT,
        [DTR_CURSOR_TEXT]     = SDL_SYSTEM_CURSOR_TEXT,
        [DTR_CURSOR_RESIZE_X] = SDL_SYSTEM_CURSOR_EW_RESIZE,
        [DTR_CURSOR_RESIZE_Y] = SDL_SYSTEM_CURSOR_NS_RESIZE,
        [DTR_CURSOR_MOVE]     = SDL_SYSTEM_CURSOR_MOVE,
    };
    const dtr_mouse_state_t *mouse;
    dtr_cursor_t             want;

    if (host->programs[DTR_HOST_MAIN].con == NULL) {
        return;
    }
    mouse = host->programs[prv_pointer_program(host)].con->mouse;
    want  = mouse->cursor;
    if (want != host->cursor) {
        SDL_Cursor *cursor = NULL;

        if (want != DTR_CURSOR_ARROW) {
            if (host->cursors[want] == NULL) {
                host->cursors[want] = SDL_CreateSystemCursor(system_ids[want]);
            }
            cursor = host->cursors[want];
        }
        // The arrow, too, where the system has no such pointer
        (void)SDL_SetCursor(cursor != NULL ? cursor : SDL_GetDefaultCursor());
        host->cursor = want;
    }
    if (mouse->visible == host->cursor_hidden) {
        host->cursor_hidden = !mouse->visible;
        if (host->cursor_hidden) {
            (void)SDL_HideCursor();
        } else {
            (void)SDL_ShowCursor();
        }
    }
}

/**
 * \brief           Put a mouse or finger event in the main program's pixels
 */
static void prv_to_main_pixels(const dtr_host_t *host, SDL_Event *event)
{
    SDL_FPoint origin;

    SDL_ConvertEventToRenderCoordinates(host->renderer, event);
    origin = prv_main_at(host);
    switch (event->type) {
        case SDL_EVENT_MOUSE_MOTION:
            event->motion.x -= origin.x;
            event->motion.y -= origin.y;
            break;
        case SDL_EVENT_MOUSE_BUTTON_DOWN:
        case SDL_EVENT_MOUSE_BUTTON_UP:
            event->button.x -= origin.x;
            event->button.y -= origin.y;
            break;
        case SDL_EVENT_MOUSE_WHEEL:
            event->wheel.mouse_x -= origin.x;
            event->wheel.mouse_y -= origin.y;
            break;
        default:
            event->tfinger.x -= origin.x;
            event->tfinger.y -= origin.y;
            break;
    }
}

/**
 * \brief           Route a mouse event, already in the pixels of the window's renderer
 * \param[in]       own: The program whose own window it happened in, or -1
 *                  for the main window
 */
static void prv_route_mouse(dtr_host_t *host, SDL_Event *event, int32_t own)
{
    int32_t  target;
    uint32_t bit;

    target             = own >= 0 ? own : prv_mouse_target(host, event);
    host->mouse_window = own;
    switch (event->type) {
        case SDL_EVENT_MOUSE_MOTION:
            /* The main program hears of the pointer over another's view too:
             * otherwise it goes on acting as if the pointer were where it left */
            if (own < 0 && target != DTR_HOST_MAIN) {
                dtr_console_event(host->programs[DTR_HOST_MAIN].con, event);
            }
            prv_to_program(host, target, &event->motion.x, &event->motion.y);
            prv_to_program_delta(host, target, &event->motion.xrel, &event->motion.yrel);
            break;
        case SDL_EVENT_MOUSE_WHEEL:
            prv_to_program(host, target, &event->wheel.mouse_x, &event->wheel.mouse_y);
            break;
        case SDL_EVENT_MOUSE_BUTTON_DOWN:
            // Clicking in a program's view gives it focus; clicking elsewhere gives it back
            if (host->mouse_buttons == 0) {
                dtr_host_set_focus(host, target);
            }
            bit                 = (event->button.button < 32u) ? (1u << event->button.button) : 0u;
            host->mouse_capture = target;
            host->mouse_buttons |= bit;
            // The program may have the mouse lock (again)
            host->programs[target].con->mouse->lock_waits = false;
            prv_to_program(host, target, &event->button.x, &event->button.y);
            break;
        default: // SDL_EVENT_MOUSE_BUTTON_UP
            bit = (event->button.button < 32u) ? (1u << event->button.button) : 0u;
            host->mouse_buttons &= ~bit;
            if (host->mouse_buttons == 0) {
                host->mouse_capture = -1;
            }
            prv_to_program(host, target, &event->button.x, &event->button.y);
            break;
    }
    dtr_console_event(host->programs[target].con, event);
}

/**
 * \brief           Route a touch event, already in the pixels of the window's renderer
 *
 * A touch point stays with the program it went down in until it lifts.
 * \param[in]       own: As for prv_route_mouse
 */
static void prv_route_finger(dtr_host_t *host, SDL_Event *event, int32_t own)
{
    int64_t id;
    int32_t slot;
    int32_t target;

    id   = (int64_t)event->tfinger.fingerID;
    slot = -1;
    for (int32_t idx = 0; idx < host->finger_count; ++idx) {
        if (host->finger_ids[idx] == id) {
            slot = idx;
            break;
        }
    }

    if (slot >= 0) {
        target = host->finger_programs[slot];
    } else {
        target = own >= 0 ? own : prv_program_at(host, event->tfinger.x, event->tfinger.y);
        if (event->type == SDL_EVENT_FINGER_DOWN && host->finger_count < DTR_HOST_MAX_FINGERS) {
            slot                        = host->finger_count++;
            host->finger_ids[slot]      = id;
            host->finger_programs[slot] = target;
        }
    }
    if (host->programs[target].con == NULL) {
        target = DTR_HOST_MAIN;
    }

    if ((event->type == SDL_EVENT_FINGER_UP || event->type == SDL_EVENT_FINGER_CANCELED) &&
        slot >= 0) {
        --host->finger_count;
        host->finger_ids[slot]      = host->finger_ids[host->finger_count];
        host->finger_programs[slot] = host->finger_programs[host->finger_count];
    }

    prv_to_program(host, target, &event->tfinger.x, &event->tfinger.y);
    prv_to_program_delta(host, target, &event->tfinger.dx, &event->tfinger.dy);
    dtr_console_event(host->programs[target].con, event);
}

/**
 * \brief           Send an event to every program, or only to those shown in the main window
 */
static void prv_broadcast(dtr_host_t *host, SDL_Event *event, bool main_window_only)
{
    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        if (host->programs[idx].con != NULL &&
            (!main_window_only || host->programs[idx].window == NULL)) {
            dtr_console_event(host->programs[idx].con, event);
        }
    }
}

/**
 * \brief           Whether any program has a window of its own
 */
static bool prv_has_own_window(const dtr_host_t *host)
{
    for (int32_t idx = 1; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        if (host->programs[idx].window != NULL) {
            return true;
        }
    }
    return false;
}

/**
 * \brief           The program whose own window an event happened in, or -1
 */
static int32_t prv_own_window_of(const dtr_host_t *host, const SDL_Event *event)
{
    SDL_Window *window;

    window = SDL_GetWindowFromEvent(event);
    if (window == NULL || window == host->window) {
        return -1;
    }
    for (int32_t idx = 1; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        if (host->programs[idx].con != NULL && host->programs[idx].window == window) {
            return idx;
        }
    }
    return -1;
}

/**
 * \brief           Whether a pointer or touch event comes from a window the
 *                  host no longer has, such as the game's just closed
 *
 * Its position is in that window's coordinates, which mean nothing here.
 * Events without a window (0) are taken as the main window's.
 */
static bool prv_from_closed_window(const SDL_Event *event)
{
    SDL_WindowID id;

    switch (event->type) {
        case SDL_EVENT_MOUSE_MOTION:
            id = event->motion.windowID;
            break;
        case SDL_EVENT_MOUSE_BUTTON_DOWN:
        case SDL_EVENT_MOUSE_BUTTON_UP:
            id = event->button.windowID;
            break;
        case SDL_EVENT_MOUSE_WHEEL:
            id = event->wheel.windowID;
            break;
        case SDL_EVENT_FINGER_DOWN:
        case SDL_EVENT_FINGER_MOTION:
        case SDL_EVENT_FINGER_UP:
        case SDL_EVENT_FINGER_CANCELED:
            id = event->tfinger.windowID;
            break;
        default:
            return false;
    }
    return id != 0 && SDL_GetWindowFromID(id) == NULL;
}

/**
 * \brief           Handle an event in a program's own window
 *
 * Its window events and pointer input are its own. The keyboard follows
 * focus, which follows the window that has it.
 * \return          false for an event that is not the window's: keys, text, gamepads
 */
static bool prv_own_window_event(dtr_host_t *host, int32_t index, SDL_Event *event)
{
    dtr_host_program_t *prog = &host->programs[index];

    switch (event->type) {
        case SDL_EVENT_WINDOW_CLOSE_REQUESTED:
            // Closing the window brings the game back to its panel
            (void)dtr_host_pop_out(host, false);
            return true;

        case SDL_EVENT_WINDOW_FOCUS_GAINED:
            dtr_host_set_focus(host, index);
            dtr_console_event(prog->con, event);
            return true;

        case SDL_EVENT_WINDOW_FOCUS_LOST:
            if (host->mouse_lock == index) {
                prv_end_lock(host, true);
            }
            dtr_console_event(prog->con, event);
            return true;

        case SDL_EVENT_WINDOW_MOVED:
            prv_remember_window(host, prog);
            return true;

        case SDL_EVENT_WINDOW_RESIZED:
            prv_remember_window(host, prog);
            prv_layout_program(host, prog, 1.0f, 1.0f, true);
            // An expanding program hears of it when its screen changes size (prv_resize_program)
            if (!prv_expands(prog->con)) {
                dtr_console_event(prog->con, event);
            }
            return true;

        case SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED:
        case SDL_EVENT_WINDOW_DISPLAY_CHANGED:
        case SDL_EVENT_WINDOW_DISPLAY_SCALE_CHANGED:
            prv_layout_program(host, prog, 1.0f, 1.0f, true);
            return true;

        case SDL_EVENT_MOUSE_MOTION:
        case SDL_EVENT_MOUSE_BUTTON_DOWN:
        case SDL_EVENT_MOUSE_BUTTON_UP:
        case SDL_EVENT_MOUSE_WHEEL:
            if (event->type == SDL_EVENT_MOUSE_MOTION && prv_locked_motion(host, event)) {
                return true;
            }
            SDL_ConvertEventToRenderCoordinates(prog->renderer, event);
            prv_route_mouse(host, event, index);
            return true;

        case SDL_EVENT_FINGER_DOWN:
        case SDL_EVENT_FINGER_MOTION:
        case SDL_EVENT_FINGER_UP:
        case SDL_EVENT_FINGER_CANCELED:
            SDL_ConvertEventToRenderCoordinates(prog->renderer, event);
            prv_route_finger(host, event, index);
            return true;

        default:
            // Its other window events are nothing to the main program
            return event->type >= SDL_EVENT_WINDOW_FIRST && event->type <= SDL_EVENT_WINDOW_LAST;
    }
}

/**
 * \brief           Program that gets gamepad input: the newest, which is the game while it runs
 */
static int32_t prv_gamepad_target(const dtr_host_t *host)
{
    for (int32_t idx = DTR_HOST_MAX_PROGRAMS - 1; idx > DTR_HOST_MAIN; --idx) {
        if (host->programs[idx].con != NULL) {
            return idx;
        }
    }
    return DTR_HOST_MAIN;
}

/**
 * \brief           Whether the editor gets a key while the game has the keyboard
 *
 * F5, with Shift or without, and F6 play, stop and pause the game, and F7 steps it while it is
 * paused. With the game on its tab, Ctrl (or Cmd) with 1 to 7 goes to a tab.
 */
static bool prv_editor_key(const dtr_host_t *host, SDL_Scancode scancode)
{
    const dtr_console_t *editor = dtr_host_main(host);
    const bool          *down   = editor->keys->current;

    if (!editor->is_editor || host->game <= DTR_HOST_MAIN || host->focus != host->game) {
        return false;
    }
    if (scancode == SDL_SCANCODE_F5 || scancode == SDL_SCANCODE_F6) {
        return true;
    }
    if (scancode == SDL_SCANCODE_F7) {
        return host->game_paused;
    }
    // With Alt, Ctrl is AltGr, which types
    return scancode >= SDL_SCANCODE_1 && scancode <= SDL_SCANCODE_7 &&
           host->programs[host->game].window == NULL &&
           (down[DTR_KEY_LCTRL] || down[DTR_KEY_RCTRL] || down[DTR_KEY_LGUI] ||
            down[DTR_KEY_RGUI]) &&
           !down[DTR_KEY_LALT] && !down[DTR_KEY_RALT];
}

void dtr_host_event(dtr_host_t *host, SDL_Event *event)
{
    dtr_console_t *con;
    dtr_console_t *focused;
    int32_t        own;

    con = dtr_host_main(host);
    if (con == NULL) {
        return;
    }
    focused = host->programs[host->focus].con;
    if (focused == NULL) {
        focused = con;
    }
    prv_note_mouse(host, event);
    own = prv_own_window_of(host, event);
    if ((own > DTR_HOST_MAIN && prv_own_window_event(host, own, event)) ||
        prv_from_closed_window(event)) {
        return;
    }
    if ((host->boot_hold && prv_boot_event(host, event)) ||
        (!host->boot_hold && prv_boot_key_repeats(host, event))) {
        return;
    }
#if DEV_BUILD
    if (con->is_editor &&
        (event->type == SDL_EVENT_WINDOW_MOVED || event->type == SDL_EVENT_WINDOW_RESIZED ||
         event->type == SDL_EVENT_WINDOW_MAXIMIZED || event->type == SDL_EVENT_WINDOW_RESTORED)) {
        host->edit_due_ns = SDL_GetTicksNS() + ((uint64_t)DTR_HOST_REST_MS * SDL_NS_PER_MS);
    }
#endif

    switch (event->type) {
        case SDL_EVENT_WINDOW_HIDDEN:
        case SDL_EVENT_WILL_ENTER_BACKGROUND:
        case SDL_EVENT_TERMINATING:
            /*
             * A hidden tab or a backgrounded app may never run another frame: save now.
             * Under SDL main callbacks only TERMINATING and the background events are
             * dispatched at once; WINDOW_HIDDEN is queued and arrives with the next event
             * pass, so the end-of-frame flush is what covers a tab hidden right after a save.
             * A write that failed earlier is tried again here, as it is when the cart closes.
             */
            for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
                dtr_console_t *prog_con = host->programs[idx].con;

                if (prog_con != NULL && !prog_con->is_editor) {
                    dtr_cart_persist_close(prog_con->cart);
                }
            }
            break;

        case SDL_EVENT_QUIT:
#ifdef __APPLE__
            /*
             * Suppress the QUIT only when it was generated by the
             * macOS Cmd+W menu shortcut (WINDOW_CLOSE_REQUESTED
             * already set the flag).  Cmd+Q and the close-button
             * path leave the flag at 0, so they still quit.
             */
            if (focused->mac_cmd_close_frames > 0) {
                return;
            }
#endif
            con->running = false;
            return;

        case SDL_EVENT_WINDOW_CLOSE_REQUESTED:
#ifdef __APPLE__
            /*
             * On macOS, Cmd+W fires the menu-bar Close action which
             * sends WINDOW_CLOSE_REQUESTED.  The W key-down was
             * already delivered by SDL but a key-up arriving in the
             * same frame clears it before JS sees the press.  Set a
             * flag so the console re-injects the press before JS _update.
             */
            if (SDL_GetModState() & SDL_KMOD_GUI) {
                focused->mac_cmd_close_frames = 2;
                return;
            }
#endif
            // SDL quits only when the last window closes: not while the game has its own
            if (prv_has_own_window(host)) {
                con->running = false;
            }
            return;

        case SDL_EVENT_KEY_DOWN:
#ifndef __EMSCRIPTEN__
            // Fullscreen toggle: F11, for the window the focused program is in
            if (event->key.scancode == SDL_SCANCODE_F11) {
                dtr_console_t *target = host->programs[host->focus].window != NULL ? focused : con;

                if (dtr_host_set_fullscreen(host, target, !dtr_host_fullscreen(host, target))) {
                    dtr_event_emit(target->events, "sys:fullscreen", JS_UNDEFINED);
                } else {
                    SDL_Log("Failed to change fullscreen mode: %s", SDL_GetError());
                }
                return;
            }
#endif
            // Esc ends the mouse lock of any program. Another press lets one have it (again)
            if (event->key.scancode == SDL_SCANCODE_ESCAPE && host->mouse_lock >= 0) {
                prv_end_lock(host, true);
            } else if (!event->key.repeat && !prv_is_modifier(event->key.scancode)) {
                focused->mouse->lock_waits = false;
            }
            // Esc takes the keyboard from a game in its panel, which never sees it and goes on.
            // In a window of its own the game has every Esc: the way out is another window
            if (event->key.scancode == SDL_SCANCODE_ESCAPE && host->game > DTR_HOST_MAIN &&
                host->focus == host->game && host->programs[host->game].window == NULL) {
                dtr_host_set_focus(host, DTR_HOST_MAIN);
                return;
            }
            if (focused != con && con->is_editor) {
                // The editor knows which of these are down, for the keys it keeps
                if (prv_is_modifier(event->key.scancode)) {
                    dtr_key_set(con->keys, dtr_key_from_scancode(event->key.scancode), true);
                }
                if (prv_editor_key(host, event->key.scancode)) {
                    focused = con;
                }
            }
            // A key held down before focus moved repeats into a program that never saw it pressed
            if (event->key.repeat) {
                dtr_key_t key = dtr_key_from_scancode(event->key.scancode);

                if (key != DTR_KEY_NONE && !focused->keys->current[key]) {
                    return;
                }
            }
            dtr_console_event(focused, event);
            return;

        case SDL_EVENT_TEXT_INPUT:
            dtr_console_event(focused, event);
            return;

        case SDL_EVENT_KEY_UP:
            // Every program, so a key held while focus moved is not left down
        case SDL_EVENT_GAMEPAD_ADDED:
        case SDL_EVENT_GAMEPAD_REMOVED:
            prv_broadcast(host, event, false);
            return;

        case SDL_EVENT_WINDOW_FOCUS_GAINED:
            // The keyboard comes back from a program in its own window
            if (host->programs[host->focus].window != NULL) {
                dtr_host_set_focus(host, DTR_HOST_MAIN);
            }
            prv_broadcast(host, event, true);
            return;

        case SDL_EVENT_WINDOW_FOCUS_LOST:
            if (host->lock_window == host->window) {
                prv_end_lock(host, true);
            }
            prv_broadcast(host, event, true);
            return;

        case SDL_EVENT_GAMEPAD_BUTTON_DOWN:
            host->programs[prv_gamepad_target(host)].con->mouse->lock_waits = false;
            dtr_console_event(host->programs[prv_gamepad_target(host)].con, event);
            return;

        case SDL_EVENT_GAMEPAD_BUTTON_UP:
        case SDL_EVENT_GAMEPAD_AXIS_MOTION:
            dtr_console_event(host->programs[prv_gamepad_target(host)].con, event);
            return;

        case SDL_EVENT_WINDOW_RESIZED: {
            int win_w;
            int win_h;

            if (SDL_GetWindowSize(host->window, &win_w, &win_h)) {
                host->win_width  = win_w;
                host->win_height = win_h;
            }
            prv_apply_presentation(host);
            // The editor and an expanding game hear of it when their screen changes size
            // (prv_resize_program)
            if (con->is_editor || prv_expands(con)) {
                return;
            }
            dtr_console_event(con, event);
            return;
        }

        case SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED:
            prv_apply_presentation(host);
            return;

#if DEV_BUILD
        case SDL_EVENT_WINDOW_MOVED:
            // The screen stays on whole panel pixels
            host->refit = host->refit || host->panel_zoom > 0.0f;
            dtr_console_event(con, event);
            return;

        case SDL_EVENT_DISPLAY_DESKTOP_MODE_CHANGED:
        case SDL_EVENT_DISPLAY_CURRENT_MODE_CHANGED:
        case SDL_EVENT_WINDOW_DISPLAY_CHANGED:
        case SDL_EVENT_WINDOW_DISPLAY_SCALE_CHANGED:
            // Another display, or another scale or size of it: the window's smallest size
            // and the scale a window opens at, then fit the screen again
            if (con->is_editor) {
                (void)prv_editor_display(host);
                host->refit = true;
                return;
            }
            dtr_console_event(con, event);
            return;
#endif

        case SDL_EVENT_MOUSE_MOTION:
        case SDL_EVENT_MOUSE_BUTTON_DOWN:
        case SDL_EVENT_MOUSE_BUTTON_UP:
        case SDL_EVENT_MOUSE_WHEEL:
            if (event->type == SDL_EVENT_MOUSE_MOTION && prv_locked_motion(host, event)) {
                return;
            }
            // Pointer positions in the main program's pixels (letterbox, etc.)
            prv_to_main_pixels(host, event);
            prv_route_mouse(host, event, -1);
            return;

        case SDL_EVENT_FINGER_DOWN:
        case SDL_EVENT_FINGER_MOTION:
        case SDL_EVENT_FINGER_UP:
        case SDL_EVENT_FINGER_CANCELED:
            prv_to_main_pixels(host, event);
            prv_route_finger(host, event, -1);
            return;

        default:
            dtr_console_event(con, event);
            return;
    }
}

// ------------------------------------------------------------------
// Frame
// ------------------------------------------------------------------

/**
 * \brief           Run at the fastest program's target FPS, or at the display's
 *
 * On the desktop SDL's main loop waits between frames at the rate given, or
 * not at all while a window waits for the display (dtr_host_update_vsync). On
 * the web frames follow the display (requestAnimationFrame), since a set rate
 * would switch the browser's loop to timers, so programs step when due.
 */
static void prv_update_rate(dtr_host_t *host)
{
    int32_t rate = 1;

    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        const dtr_console_t *con = host->programs[idx].con;

        if (con != NULL && con->target_fps > rate) {
            rate = con->target_fps;
        }
    }
    // Waiting for the display paces the host: no timer on top
    if (host->vsync_on) {
        rate = 0;
    }
    if (rate == host->rate) {
        return;
    }
    host->rate = rate;
#ifndef __EMSCRIPTEN__
    {
        char value[16];

        SDL_snprintf(value, sizeof(value), "%d", (int)rate);
        SDL_SetHint(SDL_HINT_MAIN_CALLBACK_RATE, value);
    }
#endif
}

#ifndef __EMSCRIPTEN__
/**
 * \brief           The program whose window waits for the display: the game, else the main one
 */
static int32_t prv_vsync_index(const dtr_host_t *host)
{
    return dtr_host_game(host) != NULL ? host->game : DTR_HOST_MAIN;
}

/**
 * \brief           The renderer a program is drawn with: its own window's, else the main one
 */
static SDL_Renderer *prv_renderer_of(const dtr_host_t *host, int32_t index)
{
    const dtr_host_program_t *prog = &host->programs[index];

    return prog->window != NULL ? prog->renderer : host->renderer;
}
#endif

void dtr_host_update_vsync(dtr_host_t *host, uint64_t now_ns)
{
#ifdef __EMSCRIPTEN__
    (void)host;
    (void)now_ns;
#else
    const SDL_DisplayMode *mode;
    const dtr_console_t   *con;
    SDL_Window            *window;
    SDL_Renderer          *renderer;
    int32_t                index;
    bool                   want;

    index    = prv_vsync_index(host);
    con      = host->programs[index].con;
    window   = host->programs[index].window != NULL ? host->programs[index].window : host->window;
    renderer = prv_renderer_of(host, index);
    if (con == NULL || window == NULL || renderer == NULL) {
        return;
    }

    // A hidden window may not wait, or may wait a long time: the timer paces it
    want = con->vsync && now_ns >= host->vsync_retry_ns &&
           (SDL_GetWindowFlags(window) &
            (SDL_WINDOW_HIDDEN | SDL_WINDOW_MINIMIZED | SDL_WINDOW_OCCLUDED)) == 0;

    // A driver that takes vsync and does not wait: frames far faster than the display
    if (want && host->vsync_on && renderer == host->vsync_renderer) {
        if (host->vsync_frames <= PRV_VSYNC_PROBE_FRAMES) {
            ++host->vsync_frames;
        } else if (!dtr_host_vsync_held(host->frame_ns, host->refresh_hz)) {
            if (!host->vsync_warned) {
                SDL_Log("The display does not pace frames; using a timer");
                host->vsync_warned = true;
            }
            host->vsync_retry_ns = now_ns + PRV_VSYNC_RETRY_NS;
            want                 = false;
        }
    }

    if (renderer != host->vsync_renderer || want != host->vsync_on) {
        if (host->vsync_renderer != NULL && host->vsync_on) {
            (void)SDL_SetRenderVSync(host->vsync_renderer, 0);
        }
        host->vsync_on       = want && SDL_SetRenderVSync(renderer, 1);
        host->vsync_renderer = renderer;
        host->vsync_frames   = 0;
        if (want && !host->vsync_on) {
            host->vsync_retry_ns = now_ns + PRV_VSYNC_RETRY_NS;
        }
    }

    host->refresh_hz = 0.0f;
    if (host->vsync_on) {
        mode = SDL_GetCurrentDisplayMode(SDL_GetDisplayForWindow(window));
        if (mode != NULL) {
            host->refresh_hz = mode->refresh_rate;
        }
    }
    // Host frames follow the refresh, so every program steps on whole refreshes
    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        dtr_console_t *prog_con = host->programs[idx].con;

        if (prog_con != NULL) {
            prog_con->frame_hz = host->refresh_hz;
        }
    }
#endif
}

/**
 * \brief           Track the time between host frames, smoothed and kept in range
 */
static void prv_measure_frame(dtr_host_t *host, uint64_t now_ns)
{
    uint64_t gap;

    if (host->last_frame_ns != 0 && now_ns > host->last_frame_ns) {
        gap = now_ns - host->last_frame_ns;
        if (gap < SDL_NS_PER_SECOND / 1000) {
            gap = SDL_NS_PER_SECOND / 1000;
        } else if (gap > SDL_NS_PER_SECOND / 10) {
            gap = SDL_NS_PER_SECOND / 10;
        }
        host->frame_ns = (host->frame_ns * 7 + gap) / 8;
    }
    host->last_frame_ns = now_ns;
}

/**
 * \brief           Carry out a program's requests to reload or restart
 * \return          false if it had to restart and could not
 */
static bool prv_handle_requests(dtr_host_t *host, int32_t index)
{
    dtr_console_t *con = host->programs[index].con;

    // Hot reload (JS only, keeps engine state)
    if (con->reload) {
        con->reload = false;
        dtr_console_reload(con);
    }

    // Deferred asset-only reload
    if (con->reload_assets) {
        con->reload_assets = false;
        dtr_console_reload_assets(con);
    }

    // sys.restart()
    if (con->restart) {
        if (!prv_restart(host, index)) {
            SDL_Log("Failed to recreate program %d on restart", (int)index);
            return false;
        }
        // Behind the boot screen, which an error does not wait for
        if (index == DTR_HOST_MAIN && host->boot_hold &&
            dtr_host_main(host)->runtime->error_active) {
            prv_close_boot(host);
        }
    }
    return true;
}

/**
 * \brief           Hold the game while it is paused, and let it go on after
 * \return          true when it runs no frame now; false when it runs as it would, or a step
 */
static bool prv_hold_game(dtr_host_t *host)
{
    dtr_host_program_t *prog = &host->programs[host->game];

    if (host->game_paused != host->game_held) {
        host->game_held = host->game_paused;
        dtr_console_set_held(prog->con, host->game_held);
        // An expanding screen in a window resized meanwhile
        host->expand_due = host->expand_due || !host->game_held;
    }
    if (!host->game_held) {
        return false;
    }
    if (host->game_step) {
        host->game_step   = false;
        prog->next_due_ns = 0;
        dtr_console_step(prog->con);
        return false;
    }
    return true;
}

bool dtr_host_iterate(dtr_host_t *host)
{
    uint64_t now_ns;
    uint32_t own_shown;
    bool     presented;

    if (dtr_host_main(host) == NULL) {
        return false;
    }
    prv_sync_lock(host);
    if (host->expand_due) {
        host->expand_due = false;
        prv_apply_presentation(host);
    }
#if DEV_BUILD
    if (host->refit) {
        host->refit = false;
        prv_apply_presentation(host);
    }
    dtr_host_read_channel(host);
    if (host->watching && SDL_GetTicksNS() >= host->watch_due_ns) {
        (void)dtr_host_watch_files(host);
    }
    if (host->edit_settle_ns != 0 && SDL_GetTicksNS() >= host->edit_settle_ns) {
        host->edit_settle_ns = 0;
        prv_take_editor_shown(host);
    }
    if (host->edit_due_ns != 0 && host->edit_settle_ns == 0 &&
        SDL_GetTicksNS() >= host->edit_due_ns) {
        prv_take_editor_place(host);
    }
#endif

    now_ns = SDL_GetTicksNS();
    prv_measure_frame(host, now_ns);
    dtr_host_update_vsync(host, now_ns);
    prv_update_rate(host);
    if (host->boot != NULL) {
        prv_advance_boot(host, now_ns);
    }

    // The main program's edits since the game's last frame, and all of its
    // assets again if the game reloaded its own from disk (its file watcher, cart.reloadAssets)
    if (dtr_host_game(host) != NULL) {
        dtr_console_t *game = dtr_host_game(host);

        if (game->assets_loaded != host->game_assets) {
            host->pushes |= DTR_HOST_GAME_ASSETS;
            host->game_assets = game->assets_loaded;
        }
        if (host->pushes != 0u) {
            dtr_console_push_assets(game, dtr_host_main(host), host->pushes);
            host->pushes = 0;
        }
    }

    presented = host->boot != NULL;
    own_shown = 0;
    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        dtr_host_program_t *prog = &host->programs[idx];
        bool                held;

        if (prog->con == NULL) {
            continue;
        }
        held = idx == DTR_HOST_MAIN ? host->boot_hold : idx == host->game && prv_hold_game(host);
        if (!dtr_host_frame_due(
                now_ns, &prog->next_due_ns, prog->con->target_fps, host->frame_ns)) {
            continue;
        }
        if (held) {
            dtr_console_held_frame(prog->con);
            // Its own window may have been covered or resized
            if (prog->window != NULL) {
                prv_present_own(prog);
                own_shown |= 1u << (uint32_t)idx;
            }
            continue;
        }
        prog->con->frame_ready = false;
        dtr_console_iterate(prog->con);
        if (prog->con->frame_ready) {
            prv_upload(prog);
            if (prog->window != NULL) {
                prv_present_own(prog);
                own_shown |= 1u << (uint32_t)idx;
            } else {
                presented = true;
            }
        }
    }
#ifndef __EMSCRIPTEN__
    // The waiting window is presented every host frame: its wait paces the host
    if (host->vsync_on) {
        int32_t             vidx  = prv_vsync_index(host);
        dtr_host_program_t *vprog = &host->programs[vidx];

        if (vprog->window == NULL) {
            presented = true;
        } else if ((own_shown & (1u << (uint32_t)vidx)) == 0u && vprog->con != NULL) {
            prv_present_own(vprog);
        }
    }
#else
    (void)own_shown;
#endif
    if (presented) {
        prv_present(host);
    }

    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        if (host->programs[idx].con == NULL) {
            continue;
        }
        if (!prv_handle_requests(host, idx)) {
            if (host->programs[idx].con != NULL) {
                prv_stop(host, idx);
            }
            if (idx == DTR_HOST_MAIN) {
                return false;
            }
            continue;
        }
        // A program other than the main one that quits is stopped
        if (idx != DTR_HOST_MAIN && !host->programs[idx].con->running) {
            prv_stop(host, idx);
        }
    }

    // Play and Stop asked for by a program's code
    if (host->game_request != 0 && dtr_host_main(host) != NULL) {
        int32_t request = host->game_request;

        host->game_request = 0;
        if (request > 0) {
            if (dtr_host_play(host) < 0) {
#if DEV_BUILD
                dtr_host_note(host, DTR_DEV_ERROR, "The game could not start");
#else
                SDL_Log("The game could not start");
#endif
            }
        } else {
            dtr_host_stop_game(host);
        }
    }

    if (dtr_host_main(host) != NULL) {
        prv_sync_lock(host);
    }
    prv_sync_cursor(host);
    return dtr_host_main(host) != NULL && dtr_host_main(host)->running;
}

// ------------------------------------------------------------------
// Window requests from programs
// ------------------------------------------------------------------

/**
 * \brief           Note a window call from a program that does not own the window
 */
static void prv_note_ignored(dtr_host_t *host, const dtr_console_t *con, const char *call)
{
    if (host != NULL && con != NULL && con != dtr_host_main(host)) {
#if DEV_BUILD
        dtr_host_note(
            host, DTR_DEV_INFO, "%s ignored: the game is shown in the editor's panel", call);
#else
        SDL_Log("%s ignored: the game is shown in the editor's panel", call);
#endif
    }
}

/**
 * \brief           The own window of the program \p con, or NULL
 */
static SDL_Window *prv_own_window(const dtr_host_t *host, const dtr_console_t *con)
{
    int32_t index;

    index = dtr_host_program_index(host, con);
    return index > DTR_HOST_MAIN ? host->programs[index].window : NULL;
}

bool dtr_host_fullscreen(const dtr_host_t *host, const dtr_console_t *con)
{
    SDL_Window *own = prv_own_window(host, con);

    if (own != NULL) {
        return (SDL_GetWindowFlags(own) & SDL_WINDOW_FULLSCREEN) != 0;
    }
    return host != NULL && host->fullscreen;
}

void dtr_host_window_size(const dtr_host_t    *host,
                          const dtr_console_t *con,
                          int32_t             *width,
                          int32_t             *height)
{
    SDL_Window *own = prv_own_window(host, con);
    int         win_w;
    int         win_h;

    *width  = 0;
    *height = 0;
    if (own != NULL) {
        if (SDL_GetWindowSize(own, &win_w, &win_h)) {
            *width  = win_w;
            *height = win_h;
        }
        return;
    }
    if (host != NULL) {
        *width  = host->win_width;
        *height = host->win_height;
    }
}

bool dtr_host_set_fullscreen(dtr_host_t *host, const dtr_console_t *con, bool fullscreen)
{
    SDL_Window *own = prv_own_window(host, con);

    if (own != NULL) {
        return SDL_SetWindowFullscreen(own, fullscreen);
    }
    if (host == NULL || host->window == NULL || con == NULL || con != dtr_host_main(host)) {
        prv_note_ignored(host, con, "A fullscreen change");
        return false;
    }
    if (!SDL_SetWindowFullscreen(host->window, fullscreen)) {
        return false;
    }
    host->fullscreen = fullscreen;
    return true;
}

void dtr_host_set_vsync(dtr_host_t *host, dtr_console_t *con, bool vsync)
{
    bool changed;

    if (con == NULL) {
        return;
    }
    changed    = vsync && !con->vsync;
    con->vsync = vsync;
#ifdef __EMSCRIPTEN__
    (void)host;
    (void)changed;
#else
    if (host != NULL && dtr_host_program_index(host, con) >= 0) {
        // Turned on again: try at once. Asked again each frame: keep waiting out a failed wait
        if (changed) {
            host->vsync_retry_ns = 0;
        }
        dtr_host_update_vsync(host, SDL_GetTicksNS());
        prv_update_rate(host);
    }
#endif
}

bool dtr_host_vsync(const dtr_host_t *host, const dtr_console_t *con)
{
#ifdef __EMSCRIPTEN__
    (void)host;
    (void)con;
    return true;
#else
    int32_t index = dtr_host_program_index(host, con);

    if (index < 0 || !host->vsync_on) {
        return false;
    }
    return prv_renderer_of(host, index) == host->vsync_renderer;
#endif
}

bool dtr_host_set_window_size(dtr_host_t          *host,
                              const dtr_console_t *con,
                              int32_t              width,
                              int32_t              height)
{
#ifdef __EMSCRIPTEN__
    (void)host;
    (void)con;
    (void)width;
    (void)height;
    return false;
#else
    dtr_console_t *main_con;
    int32_t        index;

    index = dtr_host_program_index(host, con);
    if (index > DTR_HOST_MAIN && host->programs[index].window != NULL) {
        dtr_host_program_t *prog = &host->programs[index];

        if (width < 1 || height < 1 || width > CONSOLE_MAX_WINDOW_SIZE ||
            height > CONSOLE_MAX_WINDOW_SIZE || !SDL_SetWindowSize(prog->window, width, height)) {
            return false;
        }
        (void)SDL_SyncWindow(prog->window);
        prv_remember_window(host, prog);
        // The cart is mid-frame: an expanding screen changes size before its next one
        if (prv_expands(prog->con)) {
            host->expand_due = true;
        } else {
            prv_layout_program(host, prog, 1.0f, 1.0f, true);
        }
        return true;
    }
    if (host == NULL || host->window == NULL || con == NULL || con != dtr_host_main(host) ||
        width < 1 || height < 1 || width > CONSOLE_MAX_WINDOW_SIZE ||
        height > CONSOLE_MAX_WINDOW_SIZE) {
        prv_note_ignored(host, con, "A window resize");
        return false;
    }
    main_con = dtr_host_main(host);

    if (!SDL_SetWindowSize(host->window, width, height)) {
        return false;
    }
    // Window resizes are asynchronous on some platforms; wait so the presentation sees it
    SDL_SyncWindow(host->window);

    main_con->cart->display.window_width  = width;
    main_con->cart->display.window_height = height;
    host->win_width                       = width;
    host->win_height                      = height;
    // The cart is mid-frame: an expanding screen changes size before its next one
    if (prv_expands(main_con)) {
        host->expand_due = true;
    } else {
        prv_apply_presentation(host);
    }
    return true;
#endif
}

void dtr_host_text_input(dtr_host_t *host, const dtr_console_t *con, bool enable)
{
    int32_t index;

    index = dtr_host_program_index(host, con);
    if (index < 0) {
        return;
    }
    host->programs[index].wants_text = enable;
    prv_sync_text_input(host);
}

// ------------------------------------------------------------------
// Console panel messages (dev runtime)
// ------------------------------------------------------------------

#if DEV_BUILD

void dtr_host_message(dtr_host_t *host, const dtr_dev_msg_t *msg)
{
    // Only the editor shows them; a cart run alone has no console panel
    if (host == NULL || msg == NULL || dtr_host_main(host) == NULL ||
        !dtr_host_main(host)->is_editor) {
        return;
    }
    dtr_dev_log_add(&host->messages, msg);
}

void dtr_host_note(dtr_host_t *host, dtr_dev_level_t level, const char *fmt, ...)
{
    dtr_dev_msg_t msg;
    char          text[DTR_DEV_MSG_TEXT_LEN];
    va_list       args;

    va_start(args, fmt);
    (void)SDL_vsnprintf(text, sizeof(text), fmt, args);
    va_end(args);
    SDL_Log("%s", text);
    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_DEV, level, text);
    dtr_host_message(host, &msg);
}

void dtr_host_log(dtr_host_t          *host,
                  const dtr_console_t *con,
                  dtr_dev_level_t      level,
                  const char          *text)
{
    dtr_dev_msg_t msg;

    if (con == NULL || con != dtr_host_game(host)) {
        return;
    }
    dtr_dev_msg_set(&msg, DTR_DEV_SOURCE_GAME, level, text);
    dtr_host_message(host, &msg);
}

bool dtr_host_listen(dtr_host_t *host, FILE *input)
{
    if (host == NULL || host->channel != NULL) {
        return false;
    }
    host->channel = dtr_dev_channel_open(input);
    return host->channel != NULL;
}

/** Keep an answer of dithrkit's for the editor; with no room, the oldest goes */
static void prv_add_reply(dtr_host_t *host, const char *line, size_t len)
{
    char *copy;

    copy = DTR_MALLOC(len + 1);
    if (copy == NULL) {
        return;
    }
    SDL_memcpy(copy, line, len);
    copy[len] = '\0';
    if (host->reply_count >= DTR_DEV_REPLIES_MAX) {
        DTR_FREE(host->replies[0]);
        SDL_memmove((void *)host->replies,
                    (void *)(host->replies + 1),
                    sizeof(host->replies[0]) * (size_t)(DTR_DEV_REPLIES_MAX - 1));
        host->reply_count = DTR_DEV_REPLIES_MAX - 1;
    }
    host->replies[host->reply_count++] = copy;
}

char *dtr_host_take_reply(dtr_host_t *host)
{
    char *line;

    if (host == NULL || host->reply_count == 0) {
        return NULL;
    }
    line = host->replies[0];
    --host->reply_count;
    SDL_memmove((void *)host->replies,
                (void *)(host->replies + 1),
                sizeof(host->replies[0]) * (size_t)host->reply_count);
    return line;
}

void dtr_host_ask_on(dtr_host_t *host, FILE *output)
{
    if (host != NULL) {
        host->requests = output;
    }
}

bool dtr_host_request(dtr_host_t *host, const char *text)
{
    size_t len;

    if (host == NULL || host->requests == NULL || text == NULL) {
        return false;
    }
    len = SDL_strlen(text);
    if (len == 0 || len > DTR_DEV_REQUEST_MAX || SDL_strpbrk(text, "\r\n") != NULL) {
        return false;
    }
    // One write and a flush: a pipe is not a terminal, and would keep the line back
    if (fprintf(host->requests, "%s%s\n", DTR_DEV_REQUEST_PREFIX, text) < 0) {
        return false;
    }
    return fflush(host->requests) == 0;
}

void dtr_host_read_channel(dtr_host_t *host)
{
    const size_t   reply_len = sizeof(DTR_DEV_REPLY_PREFIX) - 1;
    dtr_console_t *main_con;
    dtr_dev_msg_t  msg;
    char          *lines;
    size_t         len;
    size_t         start;

    if (host == NULL || host->channel == NULL) {
        return;
    }
    lines = dtr_dev_channel_take(host->channel, &len);
    if (lines == NULL) {
        return;
    }
    main_con = dtr_host_main(host);
    start    = 0;
    for (size_t idx = 0; idx < len; ++idx) {
        if (lines[idx] != '\n') {
            continue;
        }
        if (idx - start >= reply_len &&
            SDL_memcmp(lines + start, DTR_DEV_REPLY_PREFIX, reply_len) == 0) {
            prv_add_reply(host, lines + start, idx - start);
        } else if (main_con != NULL && main_con->runtime != NULL &&
                   dtr_dev_msg_parse(main_con->runtime->ctx, lines + start, idx - start, &msg)) {
            dtr_host_message(host, &msg);
        } else {
            SDL_Log("dev channel: skipped a line that is not a message");
        }
        start = idx + 1;
    }
    DTR_FREE(lines);
}

// ------------------------------------------------------------------
// Files changed on disk (dev runtime)
// ------------------------------------------------------------------

/** Keep a changed path for the editor, once */
static void prv_add_changed(void *userdata, const char *path)
{
    dtr_host_t *host = (dtr_host_t *)userdata;
    char       *copy;

    for (int32_t idx = 0; idx < host->changed_count; ++idx) {
        if (SDL_strcmp(host->changed[idx], path) == 0) {
            return;
        }
    }
    if (host->changed_count >= DTR_HOST_MAX_CHANGED) {
        return;
    }
    if (host->changed_count == host->changed_cap) {
        int32_t cap;
        char  **grown;

        cap   = host->changed_cap > 0 ? host->changed_cap * 2 : 16;
        grown = DTR_REALLOC((void *)host->changed, (size_t)cap * sizeof(*grown));
        if (grown == NULL) {
            return;
        }
        host->changed     = grown;
        host->changed_cap = cap;
    }
    copy = SDL_strdup(path);
    if (copy != NULL) {
        host->changed[host->changed_count++] = copy;
    }
}

int32_t dtr_host_watch_files(dtr_host_t *host)
{
    if (host == NULL || !host->watching) {
        return 0;
    }
    host->watch_due_ns = SDL_GetTicksNS() + ((uint64_t)DTR_HOST_WATCH_MS * SDL_NS_PER_MS);
    return dtr_dev_watch_poll(&host->watch, prv_add_changed, host);
}

JSValue dtr_host_take_changes(dtr_host_t *host, JSContext *ctx)
{
    JSValue paths;

    paths = JS_NewArray(ctx);
    if (host == NULL) {
        return paths;
    }
    for (int32_t idx = 0; idx < host->changed_count; ++idx) {
        (void)JS_SetPropertyUint32(
            ctx, paths, (uint32_t)idx, JS_NewString(ctx, host->changed[idx]));
        DTR_FREE(host->changed[idx]);
    }
    host->changed_count = 0;
    return paths;
}

void dtr_host_wrote(dtr_host_t *host, const dtr_console_t *con, const char *path)
{
    if (host != NULL && host->watching && con == dtr_host_main(host)) {
        dtr_dev_watch_wrote(&host->watch, path);
    }
}

void dtr_host_moved(dtr_host_t *host, const dtr_console_t *con, const char *from, const char *dest)
{
    if (host != NULL && host->watching && con == dtr_host_main(host)) {
        dtr_dev_watch_moved(&host->watch, from, dest);
    }
}

#endif // DEV_BUILD
