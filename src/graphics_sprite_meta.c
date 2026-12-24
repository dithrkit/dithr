/**
 * \file            graphics_sprite_meta.c
 * \brief           Sprite-flag accessors and direct sprite-sheet pixel I/O.
 */

#include "graphics.h"
#include "graphics_internal.h"

// ------------------------------------------------------------------
// Sprite flags
// ------------------------------------------------------------------

uint16_t dtr_gfx_fget(dtr_graphics_t *gfx, int32_t idx)
{
    if (idx < 0 || idx >= CONSOLE_MAX_SPRITES) {
        return 0;
    }
    return gfx->sheet.flags[idx];
}

bool dtr_gfx_fget_bit(dtr_graphics_t *gfx, int32_t idx, int32_t flag)
{
    if (idx < 0 || idx >= CONSOLE_MAX_SPRITES || flag < 0 || flag >= CONSOLE_SPRITE_FLAGS) {
        return false;
    }
    return (gfx->sheet.flags[idx] & (1 << flag)) != 0;
}

void dtr_gfx_fset(dtr_graphics_t *gfx, int32_t idx, uint16_t mask)
{
    if (idx < 0 || idx >= CONSOLE_MAX_SPRITES) {
        return;
    }
    gfx->sheet.flags[idx] = mask;
}

void dtr_gfx_fset_bit(dtr_graphics_t *gfx, int32_t idx, int32_t flag, bool val)
{
    if (idx < 0 || idx >= CONSOLE_MAX_SPRITES || flag < 0 || flag >= CONSOLE_SPRITE_FLAGS) {
        return;
    }
    if (val) {
        gfx->sheet.flags[idx] |= (uint16_t)(1 << flag);
    } else {
        gfx->sheet.flags[idx] &= (uint16_t)~(1 << flag);
    }
}

/**
 * \brief           How many sprites a flags file of so many bytes is for
 *
 * Files list DTR_FLAGS_SHORT sprites or all there can be. Should there ever be
 * more than 4096, a file of 4096 must still load: format 3 has them.
 * \param[out]      wide: Whether a sprite has two bytes; one is from when there were 8 flags
 * \return          0 for a file that is not one
 */
static size_t prv_flags_sprites(size_t bytes, bool *wide)
{
    *wide = true;
    if (bytes == (size_t)CONSOLE_MAX_SPRITES * 2) {
        return CONSOLE_MAX_SPRITES;
    }
    if (bytes == (size_t)DTR_FLAGS_SHORT * 2) {
        return DTR_FLAGS_SHORT;
    }
    *wide = false;
    return (bytes == DTR_FLAGS_SHORT) ? DTR_FLAGS_SHORT : 0;
}

bool dtr_gfx_load_flags_hex(dtr_graphics_t *gfx, const char *hex, size_t hex_len)
{
    dtr_gfx_hex_shape_t shape;
    uint8_t             bytes[(CONSOLE_MAX_SPRITES + DTR_FLAGS_SHORT) * 2];
    size_t              sprites;
    bool                wide;

    // Checked whole first, so a file that is wrong anywhere changes nothing
    if (hex == NULL || !dtr_gfx_hex_measure(hex, hex_len, &shape)) {
        return false;
    }
    sprites = prv_flags_sprites(shape.count, &wide);
    if (sprites == 0) {
        return false;
    }
    dtr_gfx_hex_decode(hex, bytes, shape.count);
    for (size_t idx = 0; idx < CONSOLE_MAX_SPRITES; ++idx) {
        uint16_t flags = 0;

        // Those past the end of a short file have none
        if (idx < sprites) {
            flags = wide ? (uint16_t)((bytes[idx * 2] << 8) | bytes[idx * 2 + 1]) : bytes[idx];
        }
        gfx->sheet.flags[idx] = flags;
    }
    return true;
}

int32_t dtr_gfx_flags_count(const dtr_graphics_t *gfx)
{
    for (int32_t idx = DTR_FLAGS_SHORT; idx < CONSOLE_MAX_SPRITES; ++idx) {
        if (gfx->sheet.flags[idx] != 0) {
            return CONSOLE_MAX_SPRITES;
        }
    }
    return (CONSOLE_MAX_SPRITES < DTR_FLAGS_SHORT) ? CONSOLE_MAX_SPRITES : DTR_FLAGS_SHORT;
}

// ------------------------------------------------------------------
// Spritesheet pixel access
// ------------------------------------------------------------------

uint8_t dtr_gfx_sget(dtr_graphics_t *gfx, int32_t x, int32_t y)
{
    if (gfx->sheet.pixels == NULL) {
        return 0;
    }
    if (x < 0 || x >= gfx->sheet.width || y < 0 || y >= gfx->sheet.height) {
        return 0;
    }
    return gfx->sheet.pixels[y * gfx->sheet.width + x];
}

void dtr_gfx_sset(dtr_graphics_t *gfx, int32_t x, int32_t y, uint8_t col)
{
    if (gfx->sheet.pixels == NULL) {
        return;
    }
    if (x < 0 || x >= gfx->sheet.width || y < 0 || y >= gfx->sheet.height) {
        return;
    }
    gfx->sheet.pixels[y * gfx->sheet.width + x] = col;
}
