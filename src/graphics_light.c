/**
 * \file            graphics_light.c
 * \brief           The light on lines of texture: the table of colours, the light map and where
 *                  the light comes from. dtr_gfx_tline in graphics.c draws with them.
 */

#include "graphics.h"

#include <math.h>
#include <string.h>

bool dtr_gfx_shades(dtr_graphics_t *gfx,
                    const uint8_t  *table,
                    int32_t         levels,
                    int32_t         tints,
                    bool            dither)
{
    dtr_shades_t *shades = &gfx->shades;
    size_t        size;

    if (levels < 1 || levels > DTR_MAX_LIGHT_LEVELS || tints < 1 || tints > DTR_MAX_LIGHT_TINTS) {
        return false;
    }
    size = (size_t)levels * (size_t)tints * CONSOLE_PALETTE_SIZE;
    // A table of the same size, as a game that changes it each frame gives, goes in the old memory
    if (shades->table == NULL || shades->levels * shades->tints != levels * tints) {
        uint8_t *memory = DTR_MALLOC(size);

        if (memory == NULL) {
            return false;
        }
        DTR_FREE(shades->table);
        shades->table = memory;
    }
    memcpy(shades->table, table, size);
    shades->levels = levels;
    shades->tints  = tints;
    shades->dither = dither;
    return true;
}

void dtr_gfx_shades_reset(dtr_graphics_t *gfx)
{
    DTR_FREE(gfx->shades.table);
    memset(&gfx->shades, 0, sizeof(gfx->shades));
}

/**
 * Copy one plane of a light map, with the last point of each row and the last row twice, so that
 * reading between a point and the next needs no test at the edge
 */
static void prv_copy_plane(uint8_t *dst, const uint8_t *src, int32_t width, int32_t height)
{
    size_t stride = (size_t)width + 1u;

    for (int32_t row = 0; row < height; ++row) {
        memcpy(dst, src, (size_t)width);
        dst[width] = dst[width - 1];
        dst += stride;
        src += width;
    }
    memcpy(dst, dst - stride, stride);
}

bool dtr_gfx_light_map(dtr_graphics_t *gfx,
                       int32_t         width,
                       int32_t         height,
                       const uint8_t  *levels,
                       const uint8_t  *tints)
{
    dtr_light_map_t *map = &gfx->light_map;
    size_t           plane;

    if (width < 1 || width > DTR_MAX_LIGHT_MAP || height < 1 || height > DTR_MAX_LIGHT_MAP) {
        return false;
    }
    plane = ((size_t)width + 1u) * ((size_t)height + 1u);
    if (map->levels == NULL || map->width != width || map->height != height) {
        uint8_t *memory = DTR_MALLOC(plane * 2u);

        if (memory == NULL) {
            return false;
        }
        DTR_FREE(map->levels);
        map->levels = memory;
        map->width  = width;
        map->height = height;
    }
    prv_copy_plane(map->levels, levels, width, height);
    map->tints = NULL;
    if (tints != NULL) {
        map->tints = map->levels + plane;
        prv_copy_plane(map->tints, tints, width, height);
    }
    return true;
}

void dtr_gfx_light_map_reset(dtr_graphics_t *gfx)
{
    DTR_FREE(gfx->light_map.levels);
    memset(&gfx->light_map, 0, sizeof(gfx->light_map));
}

/** 0 to 255 in steps of 1/256. What is not a number is 0 */
static uint16_t prv_light_value(double val)
{
    if (!(val > 0.0)) {
        return 0;
    }
    return (val < 255.0) ? (uint16_t)(val * 256.0) : (uint16_t)DTR_LIGHT_FULL;
}

void dtr_gfx_light(dtr_graphics_t *gfx, double level, double tint)
{
    gfx->light.from_map = false;
    gfx->light.level    = prv_light_value(level);
    gfx->light.tint     = prv_light_value(tint);
}

void dtr_gfx_light_from(dtr_graphics_t *gfx, double x, double y, double step)
{
    gfx->light.from_map = true;
    gfx->light.x        = x;
    gfx->light.y        = y;
    gfx->light.step     = step;
}
