/**
 * \file            boot.h
 * \brief           Boot screen — the logo and chime a cart opens with in the player
 *
 * Stars come out, a shooting star writes dithr's logo, and the screen gives way to the
 * game in a dither. It has pixels of its own size, whatever the cart's screen, and is
 * drawn over whatever the renderer holds. The host runs it (dtr_host_create) and holds
 * the cart meanwhile. On the web the page draws it instead: the player is itself part
 * of what is loading there.
 */
#ifndef DTR_BOOT_H
#define DTR_BOOT_H

#include "console_defs.h"

#include <SDL3/SDL.h>
#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** \brief          When the shooting star starts to write the logo: note 16 of the chime */
#define DTR_BOOT_LOGO_MS 998

/** \brief          When the boot screen starts to give way to the game, as its chime fades out */
#define DTR_BOOT_SHOW_MS 3200

/** \brief          How long it takes to: it is gone as the chime ends */
#define DTR_BOOT_LEAVE_MS 800

/** \brief          ...and when it is skipped, which is to be quick */
#define DTR_BOOT_SKIP_MS 320

/** \brief          Most pixels on a side of its picture */
#define DTR_BOOT_MAX_SIDE 1024

/**
 * \brief           What the boot screen is doing
 */
typedef enum dtr_boot_phase {
    DTR_BOOT_SHOWING, /**< It covers the window: the game waits */
    DTR_BOOT_LEAVING, /**< It gives way to the game, which runs under it */
    DTR_BOOT_OVER,    /**< Nothing of it is left */
} dtr_boot_phase_t;

/**
 * \brief           A boot screen being shown
 */
typedef struct dtr_boot {
    SDL_Renderer    *renderer;
    SDL_Texture     *texture; /**< Its picture; made again when the window changes size */
    int32_t          width;   /**< ...and that picture's size, in its own pixels */
    int32_t          height;
    uint32_t        *pixels;   /**< The picture as it is drawn */
    SDL_AudioStream *chime;    /**< The chime as it plays, or NULL */
    float            volume;   /**< Its volume, before a skip fades it out */
    uint64_t         start_ns; /**< When it began: its first dtr_boot_advance; 0 = not yet */
    uint64_t         leave_ns; /**< When it starts to give way, or did */
    uint64_t         now_ns;   /**< The time it shows (dtr_boot_advance) */
    bool             skipped;  /**< Asked to give way (dtr_boot_skip), not yet done */
    bool             hushed;   /**< Skipped: its chime fades out as it gives way */
} dtr_boot_t;

/**
 * \brief           The size of the boot screen's pixels and picture for a window. Pure
 *
 * The logo takes about a quarter of the width of a wide screen. The picture may be up
 * to one of its pixels larger than the window each way.
 *
 * \param[in]       out_w: The window's width, in physical pixels
 * \param[in]       out_h: The window's height
 * \param[out]      width: The picture's width, in its own pixels
 * \param[out]      height: The picture's height
 * \return          How many physical pixels one of its pixels takes, across and down
 */
int32_t dtr_boot_fit(int32_t out_w, int32_t out_h, int32_t *width, int32_t *height);

/**
 * \brief           Draw the picture at a time. Pure
 * \param[out]      pixels: width x height pixels in rows, 0xAARRGGBB
 * \param[in]       time_s: Seconds since it began
 * \param[in]       gone: How much of it has given way, 0 to 1: that share of its
 *                  pixels is clear
 */
void dtr_boot_draw(uint32_t *pixels, int32_t width, int32_t height, float time_s, float gone);

/**
 * \brief           Render the chime with the synth
 * \param[out]      out_len: Its length in samples, mono, at DTR_SYNTH_SAMPLE_RATE
 * \return          The samples, for DTR_FREE, or NULL when out of memory
 */
int16_t *dtr_boot_chime(size_t *out_len);

/**
 * \brief           Make a boot screen, which begins with its first dtr_boot_advance
 * \param[in]       renderer: What it is drawn with; it must outlive the boot screen
 * \param[in]       volume: Volume of the chime, 0 to 1; 0 is a silent boot screen. One
 *                  whose sound can't be played is silent too
 * \return          The boot screen, or NULL when out of memory
 */
dtr_boot_t *dtr_boot_create(SDL_Renderer *renderer, float volume);
void        dtr_boot_destroy(dtr_boot_t *boot);

/**
 * \brief           Move the boot screen on to a time
 * \param[in]       now_ns: SDL_GetTicksNS
 */
dtr_boot_phase_t dtr_boot_advance(dtr_boot_t *boot, uint64_t now_ns);

/**
 * \brief           Have it give way from its next dtr_boot_advance on, and fade its chime out
 */
void dtr_boot_skip(dtr_boot_t *boot);

/**
 * \brief           Draw it over what the renderer holds
 */
void dtr_boot_render(dtr_boot_t *boot);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_BOOT_H
