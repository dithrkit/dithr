/**
 * \file            cart_summary.h
 * \brief           What a console loaded from a cart, as text to compare
 *
 * The cart format tests load the fixed projects in tests/carts and compare
 * this with the summary.txt kept beside each one: a later version that reads
 * an old cart differently fails them. It covers what the engine keeps of a
 * cart: cart.json's settings, the palette, the sheet and its flags, the
 * sounds, the waves and the music, the maps, the fonts and the scenes.
 */

#ifndef DTR_CART_SUMMARY_H
#define DTR_CART_SUMMARY_H

#include "api/api_common.h"
#include "cart.h"
#include "console.h"
#include "graphics.h"
#include "scene.h"
#include "synth.h"

#include <SDL3/SDL.h>
#include <stdarg.h>
#include <stdio.h>

// The most text a summary can have
#define CART_SUMMARY_SIZE 65536

typedef struct prv_summary {
    char   text[CART_SUMMARY_SIZE];
    size_t len;
} prv_summary_t;

static void prv_summary_add(prv_summary_t *sum, const char *fmt, ...)
{
    va_list args;
    int     wrote;

    va_start(args, fmt);
    wrote = vsnprintf(sum->text + sum->len, sizeof(sum->text) - sum->len, fmt, args);
    va_end(args);
    if (wrote > 0) {
        sum->len += (size_t)wrote;
        if (sum->len >= sizeof(sum->text)) {
            sum->len = sizeof(sum->text) - 1;
        }
    }
}

// FNV-1a of some bytes, going on from \p hash (start at 2166136261)
static uint32_t prv_summary_hash(uint32_t hash, const void *data, size_t len)
{
    const uint8_t *bytes = (const uint8_t *)data;

    for (size_t idx = 0; idx < len; ++idx) {
        hash = (hash ^ bytes[idx]) * 16777619U;
    }
    return hash;
}

static void prv_summary_cart(prv_summary_t *sum, const dtr_cart_t *cart)
{
    prv_summary_add(sum,
                    "cart \"%s\" by \"%s\" version \"%s\" id \"%s\"\n",
                    cart->meta.title,
                    cart->meta.author,
                    cart->meta.version,
                    cart->meta.id);
    prv_summary_add(sum, "format %d\n", (int)cart->cart_format);
    prv_summary_add(sum,
                    "display %dx%d window %dx%d scale %d fullscreen %d vsync %d\n",
                    (int)cart->display.width,
                    (int)cart->display.height,
                    (int)cart->display.window_width,
                    (int)cart->display.window_height,
                    (int)cart->display.scale_mode,
                    (int)cart->display.fullscreen,
                    (int)cart->display.vsync);
    prv_summary_add(sum, "timing fps %d ups %d\n", (int)cart->timing.fps, (int)cart->timing.ups);
    prv_summary_add(sum, "tiles %dx%d\n", (int)cart->sprites.tile_w, (int)cart->sprites.tile_h);
    prv_summary_add(sum, "audio %d\n", (int)cart->audio.enabled);
    prv_summary_add(sum,
                    "runtime %u %u\n",
                    (unsigned)cart->runtime.mem_limit,
                    (unsigned)cart->runtime.stack_limit);
    for (int32_t idx = 0; idx < cart->input.mapping_count; ++idx) {
        const dtr_cart_input_mapping_t *map = &cart->input.mappings[idx];

        prv_summary_add(sum, "button %s", map->action);
        for (int32_t bind = 0; bind < map->bind_count; ++bind) {
            prv_summary_add(sum, " %s", map->bindings[bind]);
        }
        prv_summary_add(sum, "\n");
    }
}

static void prv_summary_sheet(prv_summary_t *sum, const dtr_graphics_t *gfx)
{
    const dtr_sprite_sheet_t *sheet = &gfx->sheet;

    prv_summary_add(sum, "palette %d", (int)gfx->palette_count);
    for (int32_t idx = 0; idx < gfx->palette_count; ++idx) {
        prv_summary_add(sum, " %08x", (unsigned)gfx->colors[idx]);
    }
    prv_summary_add(sum, "\n");
    prv_summary_add(sum,
                    "sheet %dx%d %08x\n",
                    (int)sheet->width,
                    (int)sheet->height,
                    sheet->pixels == NULL ?
                        0U :
                        (unsigned)prv_summary_hash(2166136261U,
                                                   sheet->pixels,
                                                   (size_t)sheet->width * (size_t)sheet->height));
    for (int32_t idx = 0; idx < CONSOLE_MAX_SPRITES; ++idx) {
        if (sheet->flags[idx] != 0) {
            prv_summary_add(sum, "flags %d %04x\n", (int)idx, (unsigned)sheet->flags[idx]);
        }
    }
}

static void prv_summary_sounds(prv_summary_t *sum, const dtr_synth_store_t *synth)
{
    const dtr_synth_waves_t *waves = dtr_synth_api_waves(synth);

    for (int32_t idx = 0; idx < DTR_SYNTH_MAX_SFX; ++idx) {
        const dtr_synth_sfx_t *sfx  = dtr_synth_api_sfx(synth, idx);
        const char            *name = dtr_synth_api_name(synth, idx, false);
        bool                   used = sfx->speed != 0 || name[0] != '\0';

        for (int32_t note = 0; note < DTR_SYNTH_NOTES && !used; ++note) {
            used = sfx->notes[note].pitch != 0 || sfx->notes[note].volume != 0;
        }
        if (!used) {
            continue;
        }
        prv_summary_add(sum,
                        "sfx %d \"%s\" speed %d loop %d-%d env %d %d %d %d notes",
                        (int)idx,
                        name,
                        (int)sfx->speed,
                        (int)sfx->loop_start,
                        (int)sfx->loop_end,
                        (int)sfx->env_attack,
                        (int)sfx->env_decay,
                        (int)sfx->env_sustain,
                        (int)sfx->env_release);
        for (int32_t note = 0; note < DTR_SYNTH_NOTES; ++note) {
            const dtr_synth_note_t *one = &sfx->notes[note];

            if (one->pitch != 0 || one->waveform != 0 || one->volume != 0 || one->effect != 0) {
                prv_summary_add(sum,
                                " %d:%d.%d.%d.%d",
                                (int)note,
                                (int)one->pitch,
                                (int)one->waveform,
                                (int)one->volume,
                                (int)one->effect);
            }
        }
        prv_summary_add(sum, "\n");
    }
    for (int32_t idx = 0; idx < DTR_WAVE_OWN_COUNT; ++idx) {
        bool used = false;

        for (int32_t step = 0; step < DTR_WAVE_STEPS; ++step) {
            used = used || waves->steps[idx][step] != 0;
        }
        if (!used) {
            continue;
        }
        prv_summary_add(sum, "wave %d", (int)(DTR_WAVE_OWN + idx));
        for (int32_t step = 0; step < DTR_WAVE_STEPS; ++step) {
            prv_summary_add(sum, step == 0 ? " %d" : ",%d", (int)waves->steps[idx][step]);
        }
        prv_summary_add(sum, "\n");
    }
    for (int32_t idx = 0; idx < DTR_SYNTH_MAX_PATTERNS; ++idx) {
        dtr_synth_pattern_t pat;
        const char         *name = dtr_synth_api_name(synth, idx, true);

        if (!dtr_synth_music_get(synth, idx, &pat)) {
            continue;
        }
        if (pat.sfx[0] < 0 && pat.sfx[1] < 0 && pat.sfx[2] < 0 && pat.sfx[3] < 0 &&
            pat.flags == 0 && name[0] == '\0') {
            continue;
        }
        prv_summary_add(sum,
                        "pattern %d \"%s\" %d %d %d %d flags %d\n",
                        (int)idx,
                        name,
                        (int)pat.sfx[0],
                        (int)pat.sfx[1],
                        (int)pat.sfx[2],
                        (int)pat.sfx[3],
                        (int)pat.flags);
    }
}

static void prv_summary_maps(prv_summary_t *sum, const dtr_cart_t *cart)
{
    for (int32_t idx = 0; idx < cart->map_count; ++idx) {
        const dtr_map_level_t *level = cart->maps[idx];

        if (level == NULL) {
            prv_summary_add(sum, "map %d none\n", (int)idx);
            continue;
        }
        prv_summary_add(sum,
                        "map %d \"%s\" %dx%d tiles %dx%d rooms %dx%d\n",
                        (int)idx,
                        level->name,
                        (int)level->width,
                        (int)level->height,
                        (int)cart->sprites.tile_w,
                        (int)cart->sprites.tile_h,
                        (int)level->room_w,
                        (int)level->room_h);
        for (int32_t at = 0; at < level->layer_count; ++at) {
            const dtr_map_layer_t *layer = &level->layers[at];

            if (layer->is_tile_layer) {
                size_t cells = (size_t)layer->width * (size_t)layer->height;

                prv_summary_add(sum,
                                "  layer \"%s\" %dx%d %08x\n",
                                layer->name,
                                (int)layer->width,
                                (int)layer->height,
                                (unsigned)prv_summary_hash(
                                    2166136261U, layer->tiles, cells * sizeof(layer->tiles[0])));
                continue;
            }
            prv_summary_add(sum, "  objects \"%s\" %d\n", layer->name, (int)layer->object_count);
            for (int32_t obj = 0; obj < layer->object_count; ++obj) {
                const dtr_map_object_t *one = &layer->objects[obj];
                JSValue json = JS_JSONStringify(cart->ctx, one->props, JS_UNDEFINED, JS_UNDEFINED);
                const char *props = JS_ToCString(cart->ctx, json);

                prv_summary_add(sum,
                                "    \"%s\" \"%s\" %g %g %g %g gid %d %s\n",
                                one->name,
                                one->type,
                                (double)one->x,
                                (double)one->y,
                                (double)one->w,
                                (double)one->h,
                                (int)one->gid,
                                props == NULL ? "-" : props);
                JS_FreeCString(cart->ctx, props);
                JS_FreeValue(cart->ctx, json);
            }
        }
    }
    prv_summary_add(sum, "current map %d\n", (int)cart->current_map);
}

static void prv_summary_fonts(prv_summary_t *sum, const dtr_graphics_t *gfx)
{
    for (int32_t idx = 0; idx < gfx->font_count; ++idx) {
        const dtr_cart_font_t *font = &gfx->fonts[idx];
        uint32_t               hash = 2166136261U;

        // The summaries are never edited, so this is the table of when the first were made: the
        // last advance was the space's, and there was no box after the letters
        for (int32_t weight = 0; weight < 2; ++weight) {
            hash = prv_summary_hash(hash, font->advance[weight], DTR_CART_FONT_COUNT);
            hash = prv_summary_hash(hash, &font->advance[weight][0], 1);
        }
        for (int32_t weight = 0; weight < 2; ++weight) {
            hash = prv_summary_hash(
                hash, font->rows[weight], DTR_CART_FONT_COUNT * sizeof(font->rows[weight][0]));
        }
        prv_summary_add(sum,
                        "font \"%s\" height %d gap %d bold %d italic %d %d-%d letters %08x\n",
                        font->name,
                        (int)font->height,
                        (int)font->gap,
                        (int)font->has_bold,
                        (int)font->has_italic,
                        (int)font->upright,
                        (int)font->back,
                        (unsigned)hash);
        // From format 4 on
        if (font->wide != NULL) {
            const dtr_wide_letters_t *wide    = font->wide;
            size_t                    letters = (size_t)wide->count * (size_t)wide->weights;

            hash = prv_summary_hash(
                2166136261U, wide->codes, (size_t)wide->count * sizeof(*wide->codes));
            hash = prv_summary_hash(hash, wide->advance, letters);
            hash = prv_summary_hash(
                hash, wide->rows, letters * (size_t)wide->height * sizeof(*wide->rows));
            prv_summary_add(
                sum, "  past ASCII %d letters %08x\n", (int)wide->count, (unsigned)hash);
        }
    }
}

static void prv_summary_part(prv_summary_t *sum, const dtr_scene_part_t *part)
{
    size_t cells = (size_t)part->size[0] * (size_t)part->size[1] * (size_t)part->size[2];

    prv_summary_add(
        sum,
        "  part \"%s\" %dx%dx%d %08x\n",
        part->name,
        (int)part->size[0],
        (int)part->size[1],
        (int)part->size[2],
        (unsigned)prv_summary_hash(2166136261U, part->cells, cells * sizeof(part->cells[0])));
    for (int32_t idx = 0; idx < part->half_count; ++idx) {
        prv_summary_add(sum, "    halves");
        for (int32_t at = 0; at < 8; ++at) {
            prv_summary_add(sum, " %d", (int)part->halves[idx][at]);
        }
        prv_summary_add(sum, "\n");
    }
    for (int32_t idx = 0; idx < part->quad_count; ++idx) {
        const dtr_scene_quad_t *quad = &part->quads[idx];

        prv_summary_add(sum, "    face tile %d both %d", (int)quad->tile, (int)quad->both);
        for (int32_t at = 0; at < 4; ++at) {
            prv_summary_add(sum,
                            " %d,%d,%d:%d,%d",
                            (int)quad->pos[at][0],
                            (int)quad->pos[at][1],
                            (int)quad->pos[at][2],
                            (int)quad->tex[at][0],
                            (int)quad->tex[at][1]);
        }
        prv_summary_add(sum, "\n");
    }
    for (int32_t idx = 0; idx < part->place_count; ++idx) {
        const dtr_scene_place_t *place = &part->places[idx];

        prv_summary_add(sum,
                        "    at %d %d %d turn %d\n",
                        (int)place->pos[0],
                        (int)place->pos[1],
                        (int)place->pos[2],
                        (int)place->turn);
    }
}

// From format 5 on: nothing for a cart without scenes
static void prv_summary_scenes(prv_summary_t *sum, const dtr_cart_t *cart)
{
    for (int32_t idx = 0; idx < cart->scene_count; ++idx) {
        const dtr_scene_t *scene = cart->scenes[idx];

        if (scene == NULL) {
            prv_summary_add(sum, "scene %d none\n", (int)idx);
            continue;
        }
        prv_summary_add(sum,
                        "scene %d \"%s\" sky %g %g sun %g %g from %g %g\n",
                        (int)idx,
                        scene->name,
                        (double)scene->sky.light,
                        (double)scene->sky.tint,
                        (double)scene->sky.sun,
                        (double)scene->sky.sun_tint,
                        (double)scene->sky.yaw,
                        (double)scene->sky.pitch);
        // The first block is not used
        for (int32_t at = 1; at < scene->block_count; ++at) {
            const dtr_scene_block_t *block = &scene->blocks[at];

            prv_summary_add(sum,
                            "  block %d shape %d tiles %d %d %d %d %d %d\n",
                            (int)at,
                            (int)block->shape,
                            (int)block->tiles[DTR_SIDE_RIGHT],
                            (int)block->tiles[DTR_SIDE_LEFT],
                            (int)block->tiles[DTR_SIDE_TOP],
                            (int)block->tiles[DTR_SIDE_BOTTOM],
                            (int)block->tiles[DTR_SIDE_FRONT],
                            (int)block->tiles[DTR_SIDE_BACK]);
        }
        for (int32_t at = 0; at < scene->part_count; ++at) {
            prv_summary_part(sum, &scene->parts[at]);
        }
        for (int32_t at = 0; at < scene->object_count; ++at) {
            const dtr_scene_object_t *one = &scene->objects[at];
            JSValue     json  = JS_JSONStringify(cart->ctx, one->props, JS_UNDEFINED, JS_UNDEFINED);
            const char *props = JS_ToCString(cart->ctx, json);

            prv_summary_add(sum,
                            "  object \"%s\" \"%s\" %g %g %g tile %d %dx%d light %g %g %g %g %s\n",
                            one->name,
                            one->type,
                            (double)one->pos[0],
                            (double)one->pos[1],
                            (double)one->pos[2],
                            (int)one->tile,
                            (int)one->wid,
                            (int)one->hgt,
                            (double)one->light,
                            (double)one->tint,
                            (double)one->reach,
                            (double)one->light_y,
                            props == NULL ? "-" : props);
            JS_FreeCString(cart->ctx, props);
            JS_FreeValue(cart->ctx, json);
        }
    }
}

/**
 * \brief           A summary kept in a file, with the line ends git may have changed on Windows
 * \return          The text, to SDL_free, or NULL when the file can't be read
 */
static char *prv_summary_file(const char *path)
{
    char *text = (char *)SDL_LoadFile(path, NULL);
    char *to   = text;

    if (text == NULL) {
        return NULL;
    }
    for (const char *from = text;; ++from) {
        if (*from != '\r') {
            *to++ = *from;
        }
        if (*from == '\0') {
            break;
        }
    }
    return text;
}

/**
 * \brief           What \p con loaded from its cart, a line for each thing
 * \return          The text, in a buffer that the next call writes over
 */
static const char *prv_cart_summary(const dtr_console_t *con)
{
    static prv_summary_t sum;

    sum.len     = 0;
    sum.text[0] = '\0';
    prv_summary_cart(&sum, con->cart);
    prv_summary_sheet(&sum, con->graphics);
    prv_summary_sounds(&sum, con->synth);
    prv_summary_maps(&sum, con->cart);
    prv_summary_fonts(&sum, con->graphics);
    prv_summary_scenes(&sum, con->cart);
    return sum.text;
}

#endif // DTR_CART_SUMMARY_H
