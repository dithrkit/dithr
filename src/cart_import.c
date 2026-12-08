/**
 * \file            cart_import.c
 * \brief           Sprite sheet image loading (PNG / BMP)
 */

#include "cart_import.h"

#include "cart.h"

// Maximum pixel dimension for imported images (4096x4096 RGBA = 64 MB).
#define IMPORT_MAX_IMAGE_DIM 4096

// ------------------------------------------------------------------
// PNG / BMP image loading via SDL
// ------------------------------------------------------------------

uint8_t *dtr_import_png(const char *path, int32_t *out_w, int32_t *out_h)
{
    SDL_Surface *surface;
    SDL_Surface *rgba;
    uint8_t     *pixels;
    size_t       size;

    surface = SDL_LoadSurface(path);
    if (surface == NULL) {
        SDL_Log("dtr_import_png: failed to load '%s': %s", path, SDL_GetError());
        *out_w = 0;
        *out_h = 0;
        return NULL;
    }

    // Convert to RGBA32
    rgba = SDL_ConvertSurface(surface, SDL_PIXELFORMAT_RGBA32);
    SDL_DestroySurface(surface);

    if (rgba == NULL) {
        SDL_Log("dtr_import_png: RGBA conversion failed");
        *out_w = 0;
        *out_h = 0;
        return NULL;
    }

    *out_w = rgba->w;
    *out_h = rgba->h;

    if (rgba->w > IMPORT_MAX_IMAGE_DIM || rgba->h > IMPORT_MAX_IMAGE_DIM) {
        SDL_Log("dtr_import_png: image too large (%dx%d, max %d)",
                rgba->w,
                rgba->h,
                IMPORT_MAX_IMAGE_DIM);
        SDL_DestroySurface(rgba);
        *out_w = 0;
        *out_h = 0;
        return NULL;
    }

    size   = (size_t)rgba->w * (size_t)rgba->h * 4;
    pixels = DTR_MALLOC(size);
    if (pixels == NULL) {
        SDL_DestroySurface(rgba);
        return NULL;
    }

    SDL_memcpy(pixels, rgba->pixels, size);
    SDL_DestroySurface(rgba);

    return pixels;
}
