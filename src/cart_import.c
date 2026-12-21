/**
 * \file            cart_import.c
 * \brief           Sprite sheet image loading (PNG)
 */

#include "cart_import.h"

#include "cart.h"
#include "graphics.h"

// Maximum pixel dimension for imported images: a sprite sheet's (1024x1024 RGBA = 4 MiB)
#define IMPORT_MAX_IMAGE_DIM DTR_SHEET_MAX_DIM

// ------------------------------------------------------------------
// PNG image loading via SDL
// ------------------------------------------------------------------

/**
 * \brief           Check that data starts with a PNG header whose size is within the cap
 */
static bool prv_png_header_ok(const uint8_t *data, size_t len)
{
    static const uint8_t sig[8] = {0x89, 'P', 'N', 'G', 0x0D, 0x0A, 0x1A, 0x0A};
    uint32_t             wid;
    uint32_t             hgt;

    if (len < 25 || SDL_memcmp(data, sig, sizeof(sig)) != 0) {
        return false;
    }
    // The first chunk must be IHDR, with big-endian width and height after it
    if (SDL_memcmp(data + 12, "IHDR", 4) != 0) {
        return false;
    }
    wid = ((uint32_t)data[16] << 24) | ((uint32_t)data[17] << 16) | ((uint32_t)data[18] << 8) |
          (uint32_t)data[19];
    hgt = ((uint32_t)data[20] << 24) | ((uint32_t)data[21] << 16) | ((uint32_t)data[22] << 8) |
          (uint32_t)data[23];
    // 16 bits a channel doubles the memory the decoder needs, for colours a palette drops
    if (data[24] > 8) {
        return false;
    }
    return wid > 0 && hgt > 0 && wid <= IMPORT_MAX_IMAGE_DIM && hgt <= IMPORT_MAX_IMAGE_DIM;
}

/**
 * \brief           RGBA pixels from a decoded image, which this frees
 */
static uint8_t *prv_import_surface(SDL_Surface *surface, int32_t *out_w, int32_t *out_h)
{
    SDL_Surface *rgba;
    uint8_t     *pixels;
    size_t       size;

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

uint8_t *dtr_import_png(const char *path, int32_t *out_w, int32_t *out_h)
{
    SDL_Surface  *surface;
    SDL_IOStream *io;
    uint8_t       head[25];
    size_t        got;

    // Read the header first so an oversized or non-PNG file is refused before decoding
    io = SDL_IOFromFile(path, "rb");
    if (io == NULL) {
        SDL_Log("dtr_import_png: failed to open '%s': %s", path, SDL_GetError());
        *out_w = 0;
        *out_h = 0;
        return NULL;
    }
    got = SDL_ReadIO(io, head, sizeof(head));
    SDL_CloseIO(io);
    if (!prv_png_header_ok(head, got)) {
        SDL_Log("dtr_import_png: '%s' is not a PNG within %d pixels", path, IMPORT_MAX_IMAGE_DIM);
        *out_w = 0;
        *out_h = 0;
        return NULL;
    }

    surface = SDL_LoadSurface(path);
    if (surface == NULL) {
        SDL_Log("dtr_import_png: failed to load '%s': %s", path, SDL_GetError());
        *out_w = 0;
        *out_h = 0;
        return NULL;
    }
    return prv_import_surface(surface, out_w, out_h);
}

uint8_t *dtr_import_png_mem(const void *data, size_t len, int32_t *out_w, int32_t *out_h)
{
    SDL_IOStream *io;
    SDL_Surface  *surface;

    *out_w = 0;
    *out_h = 0;
    if (data == NULL || !prv_png_header_ok(data, len)) {
        SDL_Log("dtr_import_png: not a PNG within %d pixels", IMPORT_MAX_IMAGE_DIM);
        return NULL;
    }
    io = SDL_IOFromConstMem(data, len);
    if (io == NULL) {
        return NULL;
    }
    surface = SDL_LoadSurface_IO(io, true);
    if (surface == NULL) {
        SDL_Log("dtr_import_png: failed to decode the image: %s", SDL_GetError());
        return NULL;
    }
    return prv_import_surface(surface, out_w, out_h);
}
