/**
 * \file            host.c
 * \brief           Host — the window a console is shown in
 */

#include "host.h"

#include "cart.h"
#include "event.h"
#include "graphics.h"

// ------------------------------------------------------------------
// Presentation
// ------------------------------------------------------------------

/**
 * \brief           Apply the cart scale mode to the renderer's logical presentation.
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

    con = host->con;
    if (host->renderer == NULL || con == NULL) {
        return;
    }

    switch (con->cart->display.scale_mode) {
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
}

/**
 * \brief           (Re)create the screen texture at the console's screen size
 */
static bool prv_create_screen_texture(dtr_host_t *host)
{
    if (host->screen_tex != NULL) {
        SDL_DestroyTexture(host->screen_tex);
    }
    // Streaming, nearest-neighbour for pixel-perfect scaling
    host->screen_tex = SDL_CreateTexture(host->renderer,
                                         SDL_PIXELFORMAT_ARGB8888,
                                         SDL_TEXTUREACCESS_STREAMING,
                                         host->con->fb_width,
                                         host->con->fb_height);
    if (host->screen_tex == NULL) {
        SDL_Log("SDL_CreateTexture failed: %s", SDL_GetError());
        return false;
    }
    SDL_SetTextureScaleMode(host->screen_tex, SDL_SCALEMODE_NEAREST);
    // The framebuffer is always opaque; skip per-pixel alpha blending
    SDL_SetTextureBlendMode(host->screen_tex, SDL_BLENDMODE_NONE);
    return true;
}

/**
 * \brief           Convert the console's framebuffer to the screen texture and present it
 */
static void prv_present(dtr_host_t *host)
{
    dtr_console_t *con;
    void          *locked;
    int            pitch;
    int32_t        row_bytes;
    size_t         count;
    uint32_t      *dst;

    con       = host->con;
    row_bytes = con->fb_width * (int32_t)sizeof(uint32_t);
    count     = (size_t)con->fb_width * (size_t)con->fb_height;
    if (SDL_LockTexture(host->screen_tex, NULL, &locked, &pitch)) {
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
        SDL_UnlockTexture(host->screen_tex);
    }

    SDL_RenderClear(host->renderer);
    SDL_RenderTexture(host->renderer, host->screen_tex, NULL, NULL);
    SDL_RenderPresent(host->renderer);
}

// ------------------------------------------------------------------
// Create / destroy
// ------------------------------------------------------------------

dtr_host_t *dtr_host_create(const char *cart_path, const dtr_console_options_t *options)
{
    dtr_host_t    *host;
    dtr_console_t *con;

    host = DTR_CALLOC(1, sizeof(dtr_host_t));
    if (host == NULL) {
        return NULL;
    }
    SDL_strlcpy(host->cart_path, cart_path, sizeof(host->cart_path));
    if (options != NULL) {
        host->options = *options;
    }

    // Load the cart first: its cart.json sizes and titles the window
    con = dtr_console_open(cart_path, options);
    if (con == NULL) {
        DTR_FREE(host);
        return NULL;
    }
    host->con        = con;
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

    prv_apply_presentation(host);
    if (!prv_create_screen_texture(host)) {
        dtr_host_destroy(host);
        return NULL;
    }

    // The window exists before the cart's code first runs, as it may use it
    con->host = host;
    dtr_console_boot(con);
    return host;
}

void dtr_host_destroy(dtr_host_t *host)
{
    if (host == NULL) {
        return;
    }
    dtr_console_destroy(host->con);
    if (host->screen_tex != NULL) {
        SDL_DestroyTexture(host->screen_tex);
    }
    if (host->renderer != NULL) {
        SDL_DestroyRenderer(host->renderer);
    }
    if (host->window != NULL) {
        SDL_DestroyWindow(host->window);
    }
    DTR_FREE(host);
}

/**
 * \brief           Replace the console with a fresh one for the same cart (sys.restart)
 *
 * The window stays. The screen texture follows the new screen size, in case
 * cart.json changed.
 */
static bool prv_restart(dtr_host_t *host)
{
    dtr_console_t *con;

    dtr_console_destroy(host->con);
    host->con = NULL;
    if (host->window != NULL) {
        SDL_StopTextInput(host->window);
    }

    con = dtr_console_open(host->cart_path, &host->options);
    if (con == NULL) {
        return false;
    }
    host->con = con;
    prv_apply_presentation(host);
    if (!prv_create_screen_texture(host)) {
        return false;
    }
    con->host = host;
    dtr_console_boot(con);
    return true;
}

// ------------------------------------------------------------------
// Events
// ------------------------------------------------------------------

void dtr_host_event(dtr_host_t *host, SDL_Event *event)
{
    dtr_console_t *con;

    con = host->con;
    if (con == NULL) {
        return;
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
            if (con->mac_cmd_close_frames > 0) {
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
                con->mac_cmd_close_frames = 2;
            }
#endif
            return;

        case SDL_EVENT_KEY_DOWN:
#ifndef __EMSCRIPTEN__
            // Fullscreen toggle: F11
            if (event->key.scancode == SDL_SCANCODE_F11) {
                if (dtr_host_set_fullscreen(host, !host->fullscreen)) {
                    dtr_event_emit(con->events, "sys:fullscreen", JS_UNDEFINED);
                } else {
                    SDL_Log("Failed to change fullscreen mode: %s", SDL_GetError());
                }
                return;
            }
#endif
            break;

        case SDL_EVENT_WINDOW_RESIZED: {
            int win_w;
            int win_h;

            if (SDL_GetWindowSize(host->window, &win_w, &win_h)) {
                host->win_width  = win_w;
                host->win_height = win_h;
            }
            prv_apply_presentation(host);
            break;
        }

        case SDL_EVENT_WINDOW_PIXEL_SIZE_CHANGED:
            prv_apply_presentation(host);
            return;

        default:
            break;
    }

    // Pointer and touch positions in the console's screen pixels (letterbox, etc.)
    SDL_ConvertEventToRenderCoordinates(host->renderer, event);
    dtr_console_event(con, event);
}

// ------------------------------------------------------------------
// Frame
// ------------------------------------------------------------------

bool dtr_host_iterate(dtr_host_t *host)
{
    dtr_console_t *con;

    con = host->con;
    if (con == NULL) {
        return false;
    }

    con->frame_ready = false;
    dtr_console_iterate(con);
    if (con->frame_ready) {
        prv_present(host);
    }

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
        if (!prv_restart(host)) {
            SDL_Log("Failed to recreate console on restart");
            return false;
        }
        con = host->con;
    }

    return con->running;
}

// ------------------------------------------------------------------
// Window requests from the cart
// ------------------------------------------------------------------

bool dtr_host_set_fullscreen(dtr_host_t *host, bool fullscreen)
{
    if (host == NULL || host->window == NULL) {
        return false;
    }
    if (!SDL_SetWindowFullscreen(host->window, fullscreen)) {
        return false;
    }
    host->fullscreen = fullscreen;
    return true;
}

bool dtr_host_set_window_size(dtr_host_t *host, int32_t width, int32_t height)
{
#ifdef __EMSCRIPTEN__
    (void)host;
    (void)width;
    (void)height;
    return false;
#else
    if (host == NULL || host->window == NULL || host->con == NULL || width < 1 || height < 1 ||
        width > CONSOLE_MAX_WINDOW_SIZE || height > CONSOLE_MAX_WINDOW_SIZE) {
        return false;
    }

    if (!SDL_SetWindowSize(host->window, width, height)) {
        return false;
    }
    // Window resizes are asynchronous on some platforms; wait so the presentation sees it
    SDL_SyncWindow(host->window);

    host->con->cart->display.window_width  = width;
    host->con->cart->display.window_height = height;
    host->win_width                        = width;
    host->win_height                       = height;
    prv_apply_presentation(host);
    return true;
#endif
}

void dtr_host_text_input(dtr_host_t *host, bool enable)
{
    if (host == NULL || host->window == NULL) {
        return;
    }
    if (enable) {
        SDL_StartTextInput(host->window);
    } else {
        SDL_StopTextInput(host->window);
    }
}
