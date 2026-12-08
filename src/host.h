/**
 * \file            host.h
 * \brief           Host — the window a console is shown in
 *
 * A console runs one cart into its own screen buffer and knows nothing about
 * windows. The host owns what there is one of per process: the window, its
 * renderer and screen texture, the presentation, and the routing of window
 * events. It creates the console, forwards events to it, presents each frame
 * it renders, and handles its requests to reload or restart.
 */
#ifndef DTR_HOST_H
#define DTR_HOST_H

#include "console.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Host state
 */
typedef struct dtr_host {
    SDL_Window    *window;
    SDL_Renderer  *renderer;
    SDL_Texture   *screen_tex; /**< ARGB, the console's screen size */
    dtr_console_t *con;        /**< The console shown in the window */

    char                  cart_path[512];
    dtr_console_options_t options; /**< Kept to recreate the console on restart */

    bool    fullscreen;
    int32_t win_width; /**< Current window size, in window coordinates */
    int32_t win_height;
} dtr_host_t;

/**
 * \brief           Create a console for a cart and a window to show it in
 * \param[in]       cart_path: Path to cart.json
 * \param[in]       options: Command-line overrides, or NULL
 * \return          Host, or NULL on failure
 */
dtr_host_t *dtr_host_create(const char *cart_path, const dtr_console_options_t *options);

/**
 * \brief           Destroy the console, then the window
 */
void dtr_host_destroy(dtr_host_t *host);

/**
 * \brief           Handle one SDL event: window events here, the rest passed
 *                  to the console in its screen coordinates
 */
void dtr_host_event(dtr_host_t *host, SDL_Event *event);

/**
 * \brief           Run one frame of the console and present it, then carry
 *                  out its requests to reload or restart
 * \return          false once the console has stopped or could not restart
 */
bool dtr_host_iterate(dtr_host_t *host);

/**
 * \brief           Enter or leave fullscreen
 * \return          true on success
 */
bool dtr_host_set_fullscreen(dtr_host_t *host, bool fullscreen);

/**
 * \brief           Resize the window, keeping the console's presentation
 * \return          false for a size out of range or a failed resize
 */
bool dtr_host_set_window_size(dtr_host_t *host, int32_t width, int32_t height);

/**
 * \brief           Start or stop text input events for the window
 */
void dtr_host_text_input(dtr_host_t *host, bool enable);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_HOST_H
