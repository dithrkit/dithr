/**
 * \file            graphics_light.c
 * \brief           Light: the table of colours, and for lines of texture the light map and where
 *                  the light comes from, which dtr_gfx_tline in graphics.c draws with. And the
 *                  light of lamps on what is drawn already.
 */

#include "graphics.h"
#include "graphics_internal.h"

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

// ------------------------------------------------------------------
// Colours as they are in a light
// ------------------------------------------------------------------

/** How many colours there are: those of the palette, and any past it that the game has set */
static int32_t prv_color_count(const dtr_graphics_t *gfx)
{
    return (gfx->set_count > gfx->palette_count) ? gfx->set_count : gfx->palette_count;
}

/** The colour of the palette that is nearest to one that is not in it */
static uint8_t prv_nearest(const dtr_graphics_t *gfx, const float want[3])
{
    const int32_t count = prv_color_count(gfx);
    float         least = INFINITY;
    int32_t       best  = 0;

    for (int32_t idx = 0; idx < count; ++idx) {
        const float red   = (float)((gfx->colors[idx] >> 24) & 0xFFu) - want[0];
        const float green = (float)((gfx->colors[idx] >> 16) & 0xFFu) - want[1];
        const float blue  = (float)((gfx->colors[idx] >> 8) & 0xFFu) - want[2];
        // A difference in green shows most, and one in blue least
        const float off = (red * red * 0.9f) + (green * green * 1.4f) + (blue * blue * 0.7f);

        if (off < least) {
            least = off;
            best  = idx;
        }
    }
    return (uint8_t)best;
}

/** What each colour is in a light that is white at 1, 1, 1. Those past the palette stay */
static void prv_light_colors(const dtr_graphics_t *gfx, const float light[3], uint8_t *out)
{
    const int32_t count = prv_color_count(gfx);

    for (int32_t idx = 0; idx < CONSOLE_PALETTE_SIZE; ++idx) {
        float want[3];

        for (int32_t part = 0; part < 3; ++part) {
            const uint32_t val = (gfx->colors[idx] >> (24 - (part * 8))) & 0xFFu;

            want[part] = fminf((float)val * light[part], 255.0f);
        }
        out[idx] = (idx < count) ? prv_nearest(gfx, want) : (uint8_t)idx;
    }
}

bool dtr_gfx_make_shades(dtr_graphics_t *gfx,
                         const uint32_t *tints,
                         int32_t         count,
                         int32_t         levels,
                         double          bright)
{
    uint8_t *table;
    bool     done;

    if (levels < 2 || levels > DTR_MAX_LIGHT_LEVELS || count < 1 || count > DTR_MAX_LIGHT_TINTS) {
        return false;
    }
    table = DTR_MALLOC((size_t)levels * (size_t)count * CONSOLE_PALETTE_SIZE);
    if (table == NULL) {
        return false;
    }
    for (int32_t idx = 0; idx < levels * count; ++idx) {
        const uint32_t tint  = tints[idx / levels];
        const float    power = (float)bright * (float)(idx % levels) / (float)(levels - 1) / 255.0f;
        const float    light[3] = {(float)((tint >> 16) & 0xFFu) * power,
                                   (float)((tint >> 8) & 0xFFu) * power,
                                   (float)(tint & 0xFFu) * power};

        prv_light_colors(gfx, light, table + ((size_t)idx * CONSOLE_PALETTE_SIZE));
    }
    done = dtr_gfx_shades(gfx, table, levels, count, true);
    DTR_FREE(table);
    return done;
}

const uint8_t *dtr_gfx_dark_colors(dtr_graphics_t *gfx)
{
    static const float LIGHT[3] = {0.5f, 0.5f, 0.55f};

    if (gfx->dark_count != prv_color_count(gfx) ||
        memcmp(gfx->dark_from, gfx->colors, sizeof(gfx->dark_from)) != 0) {
        memcpy(gfx->dark_from, gfx->colors, sizeof(gfx->dark_from));
        gfx->dark_count = prv_color_count(gfx);
        prv_light_colors(gfx, LIGHT, gfx->dark);
    }
    return gfx->dark;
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

/** \p val within \p low and \p high as a whole number. \p low if it is not a number */
static int32_t prv_column(double val, int32_t low, int32_t high)
{
    if (!(val > (double)low)) {
        return low;
    }
    return (val < (double)high) ? (int32_t)val : high;
}

/**
 * Write \p level over the part of a row that is within \p ring of a lamp's reach. The edge goes
 * in steps from the lamp's middle, so that it moves with the lamp and not over the screen.
 * \p levels begins with the column \p left, and ends before \p right.
 */
static void prv_light_row(uint8_t          *levels,
                          int32_t           left,
                          int32_t           right,
                          int32_t           row,
                          const dtr_lamp_t *lamp,
                          double            ring,
                          int32_t           step,
                          uint8_t           level)
{
    double  size   = (double)step;
    double  radius = lamp->reach_x * ring;
    double  away   = (floor(((double)row - lamp->y) / size) * size) + (size / 2.0);
    double  across;
    double  half;
    int32_t from;
    int32_t end;

    // As if it were a circle: what is flat is stretched
    away *= lamp->reach_x / lamp->reach_y;
    // The difference of their squares, which may each be too large for a double
    across = (radius - away) * (radius + away);
    if (!(ring > 0.0) || !(across > 0.0)) {
        return;
    }
    // A block whose middle is in the ring is lit, along the row as down the rows
    half = floor((sqrt(across) / size) + 0.5) * size;
    from = prv_column(lamp->x - half, left, right);
    end  = prv_column(lamp->x + half, left, right);
    if (from < end) {
        memset(levels + (from - left), level, (size_t)(end - from));
    }
}

bool dtr_gfx_relight(dtr_graphics_t   *gfx,
                     const dtr_lamp_t *lamps,
                     int32_t           count,
                     const double     *rings,
                     int32_t           ring_count,
                     int32_t           step)
{
    const dtr_shades_t *shades = &gfx->shades;
    int32_t             left   = gfx->clip_x;
    int32_t             right  = gfx->clip_x + gfx->clip_w;
    int32_t             near_count;
    dtr_lamp_t         *near_lamps;
    uint8_t            *levels;

    if (count < 0 || count > DTR_MAX_LAMPS || ring_count < 0 || ring_count > DTR_MAX_LAMP_RINGS) {
        return false;
    }
    if (shades->table == NULL || gfx->clip_w <= 0 || gfx->clip_h <= 0) {
        return true;
    }
    // The lamps that give light, as they are on the screen, and then the ring at each column
    near_lamps = DTR_MALLOC(((size_t)count * sizeof(*near_lamps)) + (size_t)gfx->clip_w);
    if (near_lamps == NULL) {
        return false;
    }
    near_count = 0;
    for (int32_t idx = 0; idx < count; ++idx) {
        dtr_lamp_t lamp = lamps[idx];

        if (isfinite(lamp.x) && isfinite(lamp.y) && isfinite(lamp.reach_x) &&
            isfinite(lamp.reach_y) && lamp.reach_x > 0.0 && lamp.reach_y > 0.0) {
            lamp.x                 = floor(lamp.x) - gfx->camera_x;
            lamp.y                 = floor(lamp.y) - gfx->camera_y;
            near_lamps[near_count] = lamp;
            ++near_count;
        }
    }
    levels = (uint8_t *)(near_lamps + count);
    step   = (step < 1) ? 1 : step;

    for (int32_t row = gfx->clip_y; row < gfx->clip_y + gfx->clip_h; ++row) {
        const uint8_t *tables[DTR_MAX_LAMP_RINGS + 1][4];
        uint8_t       *pixels = gfx->framebuffer + ((ptrdiff_t)row * gfx->width);

        // What each ring does to a colour in this row, for the four columns of the pattern
        for (int32_t ring = 0; ring <= ring_count; ++ring) {
            uint32_t most  = (uint32_t)(shades->levels - 1) * 16u;
            uint32_t light = 0;

            if (ring_count > 0) {
                light =
                    (((uint32_t)ring * most) + ((uint32_t)ring_count / 2u)) / (uint32_t)ring_count;
            }
            for (int32_t col = 0; col < 4; ++col) {
                uint32_t level = (light + dtr_light_order(shades->dither, col, row)) >> 4;

                tables[ring][col] = shades->table + ((size_t)level * CONSOLE_PALETTE_SIZE);
            }
        }
        memset(levels, 0, (size_t)gfx->clip_w);
        for (int32_t ring = 0; ring < ring_count; ++ring) {
            for (int32_t idx = 0; idx < near_count; ++idx) {
                prv_light_row(levels,
                              left,
                              right,
                              row,
                              &near_lamps[idx],
                              rings[ring],
                              step,
                              (uint8_t)(ring + 1));
            }
        }
        for (int32_t col = left; col < right; ++col) {
            pixels[col] = tables[levels[col - left]][col & 3][pixels[col]];
        }
    }
    DTR_FREE(near_lamps);
    return true;
}
