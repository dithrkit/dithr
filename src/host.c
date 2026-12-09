/**
 * \file            host.c
 * \brief           Host — the window programs are shown in
 */

#include "host.h"

#include "cart.h"
#include "event.h"
#include "gamepad.h"
#include "graphics.h"
#include "input.h"
#include "runtime.h"

#include <stdarg.h>

// ------------------------------------------------------------------
// Layout and pacing (pure)
// ------------------------------------------------------------------

void dtr_host_layout_view(dtr_host_view_t *view,
                          int32_t          width,
                          int32_t          height,
                          float            px_x,
                          float            px_y)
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

        px_w         = (float)scale * (float)width;
        px_h         = (float)scale * (float)height;
        view->rect.w = px_w / px_x;
        view->rect.h = px_h / px_y;
        view->rect.x = view->panel.x + SDL_floorf((panel_px_w - px_w) * 0.5f) / px_x;
        view->rect.y = view->panel.y + SDL_floorf((panel_px_h - px_h) * 0.5f) / px_y;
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
 */
static void prv_pixel_scale(const dtr_host_t *host, float *px_x, float *px_y)
{
    const dtr_console_t *con;
    SDL_FRect            dst;

    *px_x = 1.0f;
    *px_y = 1.0f;
    con   = dtr_host_main(host);
    if (con == NULL || host->renderer == NULL ||
        !SDL_GetRenderLogicalPresentationRect(host->renderer, &dst) || dst.w <= 0.0f ||
        dst.h <= 0.0f) {
        return;
    }
    *px_x = dst.w / (float)con->fb_width;
    *px_y = dst.h / (float)con->fb_height;
}

/**
 * \brief           Place every program other than the main one in its panel
 */
static void prv_layout_views(dtr_host_t *host)
{
    float px_x;
    float px_y;

    prv_pixel_scale(host, &px_x, &px_y);
    for (int32_t idx = 1; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        dtr_host_program_t *prog = &host->programs[idx];

        if (prog->con != NULL) {
            dtr_host_layout_view(
                &prog->view, prog->con->fb_width, prog->con->fb_height, px_x, px_y);
        }
    }
}

static SDL_Texture *prv_new_texture(SDL_Renderer *renderer, int32_t width, int32_t height);

#if DEV_BUILD
int32_t dtr_host_auto_ui_scale(float usable_w, float usable_h)
{
    float   fit;
    int32_t scale;

    fit = SDL_min(usable_w / (float)DTR_HOST_EDITOR_MIN_W, usable_h / (float)DTR_HOST_EDITOR_MIN_H);
    scale = fit >= (float)DTR_HOST_MAX_UI_SCALE ? DTR_HOST_MAX_UI_SCALE : (int32_t)fit;
    return SDL_max(scale, 1);
}

int32_t dtr_host_fit_editor(int32_t  out_w,
                            int32_t  out_h,
                            int32_t  scale,
                            int32_t  max_size,
                            int32_t *width,
                            int32_t *height)
{
    int32_t fit;

    // The largest scale at which the smallest screen fits the window
    fit   = SDL_max(1, SDL_min(out_w / DTR_HOST_EDITOR_MIN_W, out_h / DTR_HOST_EDITOR_MIN_H));
    scale = SDL_max(1, SDL_min(scale, fit));
    for (;;) {
        *width  = SDL_max(DTR_HOST_EDITOR_MIN_W, out_w / scale);
        *height = SDL_max(DTR_HOST_EDITOR_MIN_H, out_h / scale);
        // Larger editor pixels until the screen fits in one texture
        if (max_size <= 0 || (*width <= max_size && *height <= max_size) ||
            scale >= DTR_HOST_MAX_UI_SCALE) {
            return scale;
        }
        ++scale;
    }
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
    SDL_Texture        *texture;
    int                 out_w;
    int                 out_h;
    int32_t             width;
    int32_t             height;
    int32_t             scale;
    int32_t             max_size;

    if (con == NULL || !con->is_editor || host->window == NULL ||
        !SDL_GetWindowSizeInPixels(host->window, &out_w, &out_h)) {
        return;
    }
    scale    = host->ui_scale > 0 ? host->ui_scale : host->ui_scale_auto;
    max_size = 0;
    if (host->renderer != NULL) {
        max_size = (int32_t)SDL_GetNumberProperty(SDL_GetRendererProperties(host->renderer),
                                                  SDL_PROP_RENDERER_MAX_TEXTURE_SIZE_NUMBER,
                                                  0);
    }
    scale = dtr_host_fit_editor(out_w, out_h, scale, max_size, &width, &height);
    if (width == con->fb_width && height == con->fb_height) {
        host->ui_scale_now = scale;
        return;
    }

    // The new texture first: on any failure the editor keeps its old size.
    // A host still being made has no texture yet and creates it itself.
    texture = NULL;
    if (prog->texture != NULL) {
        texture = prv_new_texture(host->renderer, width, height);
        if (texture == NULL) {
            return;
        }
    }
    if (!dtr_console_resize(con, width, height)) {
        SDL_Log("Could not resize the editor's screen to %dx%d", (int)width, (int)height);
        if (texture != NULL) {
            SDL_DestroyTexture(texture);
        }
        return;
    }
    if (texture != NULL) {
        SDL_DestroyTexture(prog->texture);
        prog->texture = texture;
    }
    host->ui_scale_now = scale;
    dtr_event_emit(con->events, "sys:resize", JS_UNDEFINED);
}

/**
 * \brief           Take in the editor window's display: its automatic UI scale
 *
 * The window cannot be made smaller than DTR_HOST_EDITOR_MIN_W by
 * DTR_HOST_EDITOR_MIN_H physical pixels. Called again when the window moves
 * to another display or the display's scale changes.
 *
 * \return          The window's pixel density
 */
static float prv_editor_display(dtr_host_t *host)
{
    SDL_DisplayID display;
    SDL_Rect      usable;
    float         density;

    density = SDL_GetWindowPixelDensity(host->window);
    if (density <= 0.0f) {
        density = 1.0f;
    }
    display             = SDL_GetDisplayForWindow(host->window);
    host->ui_scale_auto = 1;
    if (display != 0 && SDL_GetDisplayUsableBounds(display, &usable)) {
        host->ui_scale_auto =
            dtr_host_auto_ui_scale((float)usable.w * density, (float)usable.h * density);
    }
    (void)SDL_SetWindowMinimumSize(host->window,
                                   (int)SDL_ceilf((float)DTR_HOST_EDITOR_MIN_W / density),
                                   (int)SDL_ceilf((float)DTR_HOST_EDITOR_MIN_H / density));
    return density;
}

/**
 * \brief           Open the editor's window at its default size for the display
 *
 * DTR_HOST_EDITOR_MIN_W by DTR_HOST_EDITOR_MIN_H editor pixels at the
 * automatic UI scale.
 */
static void prv_size_editor_window(dtr_host_t *host)
{
    float   density;
    int32_t scale;

    density            = prv_editor_display(host);
    scale              = host->ui_scale_auto;
    host->ui_scale_now = scale;
    if (!host->fullscreen) {
        host->win_width  = (int32_t)SDL_ceilf((float)(DTR_HOST_EDITOR_MIN_W * scale) / density);
        host->win_height = (int32_t)SDL_ceilf((float)(DTR_HOST_EDITOR_MIN_H * scale) / density);
        (void)SDL_SetWindowSize(host->window, host->win_width, host->win_height);
        (void)SDL_SyncWindow(host->window);
    }
}

bool dtr_host_set_ui_scale(dtr_host_t *host, int32_t scale)
{
    if (host == NULL || scale < 0 || scale > DTR_HOST_MAX_UI_SCALE) {
        return false;
    }
    host->ui_scale = scale;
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
 * when the device pixel ratio makes the backing buffer a non-integer multiple.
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
        // The editor's screen fills the window at its whole-number UI scale
        prv_fit_editor(host);
        mode = 0;
    }
#endif
    switch (mode) {
        case 1:
            lp = SDL_LOGICAL_PRESENTATION_LETTERBOX;
            break;
        case 2:
            lp = SDL_LOGICAL_PRESENTATION_STRETCH;
            break;
        case 3:
            lp = SDL_LOGICAL_PRESENTATION_OVERSCAN;
            break;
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
 * \brief           (Re)create a program's texture at its screen size
 */
static bool prv_create_texture(dtr_host_t *host, dtr_host_program_t *prog)
{
    if (prog->texture != NULL) {
        SDL_DestroyTexture(prog->texture);
    }
    prog->texture = prv_new_texture(host->renderer, prog->con->fb_width, prog->con->fb_height);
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
    size_t         count;
    uint32_t      *dst;

    con       = prog->con;
    row_bytes = con->fb_width * (int32_t)sizeof(uint32_t);
    count     = (size_t)con->fb_width * (size_t)con->fb_height;
    if (prog->texture == NULL || !SDL_LockTexture(prog->texture, NULL, &locked, &pitch)) {
        return;
    }
    // Render straight into the texture when its rows are contiguous
    dst = (pitch == row_bytes) ? (uint32_t *)locked : con->graphics->pixels;

    dtr_gfx_flip_to(con->graphics, dst);
    dtr_gfx_rgba_to_argb(dst, count);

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
 * \brief           Draw the main program, then each other program in its panel, and present
 */
static void prv_present(dtr_host_t *host)
{
    SDL_RenderClear(host->renderer);
    SDL_RenderTexture(host->renderer, host->programs[DTR_HOST_MAIN].texture, NULL, NULL);
    for (int32_t idx = 1; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        dtr_host_program_t *prog = &host->programs[idx];
        SDL_FRect           src;
        SDL_FRect           dst;

        if (prog->con == NULL || prog->texture == NULL || !prv_visible_part(prog, &src, &dst)) {
            continue;
        }
        SDL_SetTextureScaleMode(prog->texture,
                                prog->view.shrunk ? SDL_SCALEMODE_LINEAR : SDL_SCALEMODE_NEAREST);
        SDL_RenderTexture(host->renderer, prog->texture, &src, &dst);
    }
    SDL_RenderPresent(host->renderer);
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
 * \brief           Make the window's text input follow the focused program's wish
 */
static void prv_sync_text_input(dtr_host_t *host)
{
    bool want;

    if (host->window == NULL) {
        return;
    }
    want = host->programs[host->focus].con != NULL && host->programs[host->focus].wants_text;
    if (want && !SDL_TextInputActive(host->window)) {
        SDL_StartTextInput(host->window);
    } else if (!want && SDL_TextInputActive(host->window)) {
        SDL_StopTextInput(host->window);
    }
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
        prv_layout_views(host);
    }
    if (!prv_create_texture(host, prog)) {
        return false;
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
    dtr_console_boot(con);
    return true;
}

/**
 * \brief           Stop the program in a slot and free its texture
 */
static void prv_stop(dtr_host_t *host, int32_t index)
{
    dtr_host_program_t *prog = &host->programs[index];

    dtr_console_destroy(prog->con);
    prog->con        = NULL;
    prog->wants_text = false;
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
        host->game   = -1;
        host->pushes = 0;
#if DEV_BUILD
        dtr_host_note(host, DTR_DEV_INFO, "The game stopped");
#endif
    }
    prv_sync_text_input(host);
}

/**
 * \brief           Replace a program with a fresh one for the same cart (sys.restart)
 *
 * The window stays. The texture follows the new screen size, in case
 * cart.json changed.
 */
static bool prv_restart(dtr_host_t *host, int32_t index)
{
    char cart_path[sizeof(host->programs[index].con->cart_path)];
    bool focused;
    bool game;

    SDL_strlcpy(cart_path, host->programs[index].con->cart_path, sizeof(cart_path));
    focused = (host->focus == index);
    game    = (host->game == index);
    prv_stop(host, index);
    // The game restarting is the game playing again from the start
    if (game) {
        host->game = index;
    }
    if (!prv_start(host, index, cart_path)) {
        // No game is left playing, nor anything to note as stopped again
        if (game) {
            host->game = -1;
#if DEV_BUILD
            dtr_host_note(host, DTR_DEV_ERROR, "The game could not restart");
#endif
        }
        return false;
    }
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

dtr_host_t *dtr_host_create(const char *cart_path, const dtr_console_options_t *options)
{
    dtr_host_t         *host;
    dtr_host_program_t *prog;
    dtr_console_t      *con;

    host = DTR_CALLOC(1, sizeof(dtr_host_t));
    if (host == NULL) {
        return NULL;
    }
    host->mouse_capture = -1;
    host->game          = -1;
    host->frame_ns      = SDL_NS_PER_SECOND / 60;
    prog                = &host->programs[DTR_HOST_MAIN];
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

    host->window = SDL_CreateWindow(con->cart->display.window_title[0] != '\0' ?
                                        con->cart->display.window_title :
                                        con->cart->meta.title,
                                    host->win_width,
                                    host->win_height,
                                    SDL_WINDOW_RESIZABLE | SDL_WINDOW_HIGH_PIXEL_DENSITY);
    if (host->window == NULL) {
        SDL_Log("SDL_CreateWindow failed: %s", SDL_GetError());
        dtr_host_destroy(host);
        return NULL;
    }

    host->renderer = SDL_CreateRenderer(host->window, NULL);
    if (host->renderer == NULL) {
        SDL_Log("SDL_CreateRenderer failed: %s", SDL_GetError());
        dtr_host_destroy(host);
        return NULL;
    }

#ifndef __EMSCRIPTEN__
    if (con->cart->display.fullscreen) {
        if (SDL_SetWindowFullscreen(host->window, true)) {
            host->fullscreen = true;
        } else {
            SDL_Log("Failed to enter fullscreen: %s", SDL_GetError());
        }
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
    dtr_console_boot(con);
    return host;
}

void dtr_host_destroy(dtr_host_t *host)
{
    if (host == NULL) {
        return;
    }
    for (int32_t idx = DTR_HOST_MAX_PROGRAMS - 1; idx >= 0; --idx) {
        dtr_host_program_t *prog = &host->programs[idx];

        dtr_console_destroy(prog->con);
        if (prog->texture != NULL) {
            SDL_DestroyTexture(prog->texture);
        }
    }
    if (host->renderer != NULL) {
        SDL_DestroyRenderer(host->renderer);
    }
    if (host->window != NULL) {
        SDL_DestroyWindow(host->window);
    }
#if DEV_BUILD
    dtr_dev_channel_close(host->channel);
    dtr_dev_log_free(&host->messages);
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
    prog->view.panel = panel;
    prog->view.scale = (scale > 0) ? scale : 0;
    prv_pixel_scale(host, &px_x, &px_y);
    dtr_host_layout_view(&prog->view, prog->con->fb_width, prog->con->fb_height, px_x, px_y);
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

dtr_console_t *dtr_host_game(const dtr_host_t *host)
{
    if (host == NULL || host->game <= DTR_HOST_MAIN) {
        return NULL;
    }
    return dtr_host_program(host, host->game);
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
 * Later programs are drawn on top, so they are tried first.
 */
static int32_t prv_program_at(const dtr_host_t *host, float x, float y)
{
    SDL_FPoint point = {x, y};

    for (int32_t idx = DTR_HOST_MAX_PROGRAMS - 1; idx > DTR_HOST_MAIN; --idx) {
        const dtr_host_program_t *prog = &host->programs[idx];
        SDL_FRect                 src;
        SDL_FRect                 dst;

        if (prog->con != NULL && prv_visible_part(prog, &src, &dst) &&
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
 * \brief           Program a mouse event goes to: the one holding a button, else the one under it
 */
static int32_t prv_mouse_target(const dtr_host_t *host, const SDL_Event *event)
{
    if (host->mouse_capture >= 0 && host->programs[host->mouse_capture].con != NULL) {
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
 * \brief           Route a mouse event (already in main-program pixels)
 */
static void prv_route_mouse(dtr_host_t *host, SDL_Event *event)
{
    int32_t  target;
    uint32_t bit;

    target = prv_mouse_target(host, event);
    switch (event->type) {
        case SDL_EVENT_MOUSE_MOTION:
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
 * \brief           Route a touch event (already in main-program pixels)
 *
 * A touch point stays with the program it went down in until it lifts.
 */
static void prv_route_finger(dtr_host_t *host, SDL_Event *event)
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
        target = prv_program_at(host, event->tfinger.x, event->tfinger.y);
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
 * \brief           Send an event to every program
 */
static void prv_broadcast(dtr_host_t *host, SDL_Event *event)
{
    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        if (host->programs[idx].con != NULL) {
            dtr_console_event(host->programs[idx].con, event);
        }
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

void dtr_host_event(dtr_host_t *host, SDL_Event *event)
{
    dtr_console_t *con;
    dtr_console_t *focused;

    con = dtr_host_main(host);
    if (con == NULL) {
        return;
    }
    focused = host->programs[host->focus].con;
    if (focused == NULL) {
        focused = con;
    }

    switch (event->type) {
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
            }
#endif
            return;

        case SDL_EVENT_KEY_DOWN:
#ifndef __EMSCRIPTEN__
            // Fullscreen toggle: F11
            if (event->key.scancode == SDL_SCANCODE_F11) {
                if (dtr_host_set_fullscreen(host, con, !host->fullscreen)) {
                    dtr_event_emit(con->events, "sys:fullscreen", JS_UNDEFINED);
                } else {
                    SDL_Log("Failed to change fullscreen mode: %s", SDL_GetError());
                }
                return;
            }
#endif
            // Esc stops the game when it has the keyboard; the game never sees it
            if (event->key.scancode == SDL_SCANCODE_ESCAPE && host->game > DTR_HOST_MAIN &&
                host->focus == host->game) {
                dtr_host_stop_game(host);
                return;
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
        case SDL_EVENT_WINDOW_FOCUS_LOST:
        case SDL_EVENT_WINDOW_FOCUS_GAINED:
        case SDL_EVENT_GAMEPAD_ADDED:
        case SDL_EVENT_GAMEPAD_REMOVED:
            prv_broadcast(host, event);
            return;

        case SDL_EVENT_GAMEPAD_BUTTON_DOWN:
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
#if DEV_BUILD
            // The editor hears of it only when its screen changes size (prv_fit_editor)
            if (con->is_editor) {
                return;
            }
#endif
            dtr_console_event(con, event);
            return;
        }

        case SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED:
            prv_apply_presentation(host);
            return;

#if DEV_BUILD
        case SDL_EVENT_WINDOW_DISPLAY_CHANGED:
        case SDL_EVENT_WINDOW_DISPLAY_SCALE_CHANGED:
            // Another display, or another scale: another automatic UI scale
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
            // Pointer positions in the main program's pixels (letterbox, etc.)
            SDL_ConvertEventToRenderCoordinates(host->renderer, event);
            prv_route_mouse(host, event);
            return;

        case SDL_EVENT_FINGER_DOWN:
        case SDL_EVENT_FINGER_MOTION:
        case SDL_EVENT_FINGER_UP:
        case SDL_EVENT_FINGER_CANCELED:
            SDL_ConvertEventToRenderCoordinates(host->renderer, event);
            prv_route_finger(host, event);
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
 * \brief           Run at the fastest program's target FPS
 *
 * On the desktop SDL's main loop waits between frames at the rate given. On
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
    if (con->restart && !prv_restart(host, index)) {
        SDL_Log("Failed to recreate program %d on restart", (int)index);
        return false;
    }
    return true;
}

bool dtr_host_iterate(dtr_host_t *host)
{
    uint64_t now_ns;
    bool     presented;

    if (dtr_host_main(host) == NULL) {
        return false;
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
#endif

    prv_update_rate(host);
    now_ns = SDL_GetTicksNS();
    prv_measure_frame(host, now_ns);

    // The main program's edits since the game's last frame, and all of its
    // assets again if the game reloaded its own from disk (its file watcher, F6)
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

    presented = false;
    for (int32_t idx = 0; idx < DTR_HOST_MAX_PROGRAMS; ++idx) {
        dtr_host_program_t *prog = &host->programs[idx];

        if (prog->con == NULL ||
            !dtr_host_frame_due(
                now_ns, &prog->next_due_ns, prog->con->target_fps, host->frame_ns)) {
            continue;
        }
        prog->con->frame_ready = false;
        dtr_console_iterate(prog->con);
        if (prog->con->frame_ready) {
            prv_upload(prog);
            presented = true;
        }
    }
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

bool dtr_host_set_fullscreen(dtr_host_t *host, const dtr_console_t *con, bool fullscreen)
{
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
    prv_apply_presentation(host);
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

void dtr_host_read_channel(dtr_host_t *host)
{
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
        if (main_con != NULL && main_con->runtime != NULL &&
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

#endif // DEV_BUILD
