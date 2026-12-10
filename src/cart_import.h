/**
 * \file            cart_import.h
 * \brief           Sprite sheet image loading (PNG)
 */

#ifndef DTR_CART_IMPORT_H
#define DTR_CART_IMPORT_H

#include "cart.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/**
 * \brief           Load a raw PNG file and return RGBA data
 * \param[in]       path: File path
 * \param[out]      out_w: Image width
 * \param[out]      out_h: Image height
 * \return          RGBA pixel data (caller must DTR_FREE), or NULL
 */
uint8_t *dtr_import_png(const char *path, int32_t *out_w, int32_t *out_h);

/**
 * \brief           Decode a PNG image (8 bits a channel or less, up to 4096x4096) held in memory
 * and return RGBA data
 * \param[in]       data: The file's bytes
 * \param[in]       len: How many
 * \param[out]      out_w: Image width, 0 on failure
 * \param[out]      out_h: Image height, 0 on failure
 * \return          RGBA pixel data (caller must DTR_FREE), or NULL
 */
uint8_t *dtr_import_png_mem(const void *data, size_t len, int32_t *out_w, int32_t *out_h);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_CART_IMPORT_H
