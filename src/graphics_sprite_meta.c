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

bool dtr_gfx_load_flags_hex(dtr_graphics_t *gfx, const char *hex, size_t hex_len)
{
    const size_t        sprites = CONSOLE_MAX_SPRITES;
    dtr_gfx_hex_shape_t shape;
    uint8_t             bytes[CONSOLE_MAX_SPRITES * 2];

    // Checked whole first, so a file that is wrong anywhere changes nothing
    if (hex == NULL || !dtr_gfx_hex_measure(hex, hex_len, &shape) ||
        (shape.count != sprites * 2 && shape.count != sprites)) {
        return false;
    }
    dtr_gfx_hex_decode(hex, bytes, shape.count);
    for (size_t idx = 0; idx < sprites; ++idx) {
        if (shape.count == sprites) {
            // Two digits a sprite, from when there were 8 flags: they are the first 8
            gfx->sheet.flags[idx] = bytes[idx];
        } else {
            gfx->sheet.flags[idx] = (uint16_t)((bytes[idx * 2] << 8) | bytes[idx * 2 + 1]);
        }
    }
    return true;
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
