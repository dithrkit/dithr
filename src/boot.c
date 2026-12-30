/**
 * \file            boot.c
 * \brief           Boot screen — the logo and chime a cart opens with in the player
 */

#include "boot.h"

#include "boot_data.h"
#include "synth.h"

// A wide window is this many of the picture's pixels tall, and an upright one this many wide
#define PRV_TALL 120
#define PRV_WIDE 137

// Seconds the night takes to rise from the foot of the sky
#define PRV_RISE 0.6f

// Seconds the shooting star takes from one end of its way to the other
#define PRV_FLIGHT 0.42f
// How far left of the logo it starts, and how much longer than the logo its way is
#define PRV_LEAD 14
#define PRV_WAY  (PRV_LOGO_W + 30)

// The chime's volume when nothing turns it down, and how long a skip takes to fade it out
#define PRV_CHIME_GAIN 0.7f
#define PRV_HUSH_NS    (300 * SDL_NS_PER_MS)

#define PRV_BACK  0xFF14151Du
#define PRV_NIGHT 0xFF1D2B53u
#define PRV_FAINT 0xFF3A4A78u
#define PRV_STAR  0xFF9FB4E0u
#define PRV_CREAM 0xFFF4EFE3u
#define PRV_PEACH 0xFFFFD6A5u
#define PRV_WHITE 0xFFFFFFFFu

// The picture being drawn, and where the logo is in it
typedef struct prv_picture {
    uint32_t *pixels;
    int32_t   width;
    int32_t   height;
    int32_t   logo_x;
    int32_t   logo_y;
} prv_picture_t;

// ------------------------------------------------------------------
// Picture (pure)
// ------------------------------------------------------------------

int32_t dtr_boot_fit(int32_t out_w, int32_t out_h, int32_t *width, int32_t *height)
{
    int32_t scale;

    out_w = SDL_max(out_w, 1);
    out_h = SDL_max(out_h, 1);
    // To the nearest whole number, so that the logo is about as large in every window
    scale = SDL_min((out_h + PRV_TALL / 2) / PRV_TALL, (out_w + PRV_WIDE / 2) / PRV_WIDE);
    scale = SDL_max(scale, 1);
    // A strip of a window
    scale = SDL_max(scale, (SDL_max(out_w, out_h) + DTR_BOOT_MAX_SIDE - 1) / DTR_BOOT_MAX_SIDE);

    *width  = (out_w + scale - 1) / scale;
    *height = (out_h + scale - 1) / scale;
    return scale;
}

/**
 * \brief           When a pixel of a 4x4 block turns, in dithering from one thing to another
 * \return          0 to 15/16
 */
static float prv_dither(int32_t x, int32_t y)
{
    static const uint8_t order[16] = {0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5};

    return (float)order[(((uint32_t)y & 3u) * 4u) + ((uint32_t)x & 3u)] / 16.0f;
}

/**
 * \brief           A number from 0 to 1 that is always the same for the same two
 */
static float prv_scatter(int32_t one, int32_t two)
{
    uint32_t hash;

    hash = (uint32_t)one * 374761393u + (uint32_t)two * 668265263u;
    hash = (hash ^ (hash >> 13)) * 1274126177u;
    hash ^= hash >> 16;
    return (float)(hash >> 8) / 16777216.0f;
}

static void prv_plot(const prv_picture_t *pic, int32_t x, int32_t y, uint32_t color)
{
    if (x >= 0 && y >= 0 && x < pic->width && y < pic->height) {
        pic->pixels[((size_t)y * (size_t)pic->width) + (size_t)x] = color;
    }
}

/**
 * \brief           The sky, darker at the top, and the stars that are out at \p time_s
 */
static void prv_draw_sky(const prv_picture_t *pic, float time_s)
{
    int32_t count;
    float   risen;

    // It rises as the first stars come out
    risen = SDL_min(time_s / PRV_RISE, 1.0f);
    for (int32_t y = 0; y < pic->height; ++y) {
        float blue = ((float)y / (float)pic->height - 0.55f) * 1.5f * risen;

        for (int32_t x = 0; x < pic->width; ++x) {
            prv_plot(pic, x, y, blue > prv_dither(x, y) ? PRV_NIGHT : PRV_BACK);
        }
    }

    // As many for a large sky as for a small one, by its area
    count = pic->width * pic->height / 260;
    for (int32_t idx = 0; idx < count; ++idx) {
        float    age  = time_s - (float)idx / (float)count * (float)DTR_BOOT_LOGO_MS / 1000.0f;
        float    glow = SDL_sinf(time_s * 3.0f + (float)idx * 2.4f);
        int32_t  x    = (int32_t)(prv_scatter(idx, 3) * (float)pic->width);
        int32_t  y    = (int32_t)(prv_scatter(idx, 11) * (float)pic->height);
        uint32_t color;

        // The sky is clear where the logo goes
        if (age < 0.0f || (x > pic->logo_x - 4 && x < pic->logo_x + PRV_LOGO_W + 4 &&
                           y > pic->logo_y - 4 && y < pic->logo_y + PRV_LOGO_H + 14)) {
            continue;
        }
        if (age < 0.12f) {
            color = PRV_WHITE;
        } else if (glow > 0.3f) {
            color = PRV_CREAM;
        } else {
            color = glow > -0.6f ? PRV_STAR : PRV_FAINT;
        }
        prv_plot(pic, x, y, color);
        if (idx % 6 == 0 && (age < 0.16f || glow > 0.75f)) {
            prv_plot(pic, x - 1, y, PRV_STAR);
            prv_plot(pic, x + 1, y, PRV_STAR);
            prv_plot(pic, x, y - 1, PRV_STAR);
            prv_plot(pic, x, y + 1, PRV_STAR);
        }
    }
}

/**
 * \brief           How high the shooting star is at a place along its way
 */
static float prv_flight_y(const prv_picture_t *pic, float x)
{
    float along = x - (float)pic->logo_x;

    return (float)pic->logo_y + 12.0f - along * 0.18f -
           SDL_sinf(along / (float)PRV_LOGO_W * SDL_PI_F) * 5.0f;
}

/**
 * \brief           The shooting star, its dust, and as much of the logo as it has written
 * \param[in]       time_s: Seconds since it set out
 */
static void prv_draw_logo(const prv_picture_t *pic, float time_s)
{
    float front = (float)(pic->logo_x - PRV_LEAD) + time_s / PRV_FLIGHT * (float)PRV_WAY;

    for (int32_t row = 0; row < PRV_LOGO_H; ++row) {
        for (int32_t col = 0; col < PRV_LOGO_W; ++col) {
            int32_t  x      = pic->logo_x + col;
            int32_t  y      = pic->logo_y + row;
            float    behind = front - (float)x - prv_dither(col, row) * 5.0f;
            uint32_t color;

            if (prv_logo[row][col] != '#' || behind <= 0.0f) {
                continue;
            }
            // White where the star is, and cooling to cream behind it
            if (behind < 7.0f) {
                color = PRV_WHITE;
            } else {
                color = behind < 24.0f + prv_dither(col, row) * 9.0f ? PRV_PEACH : PRV_CREAM;
            }
            prv_plot(pic, x, y, color);
        }
    }

    // The star and its tail
    for (int32_t idx = 0; idx < 26; ++idx) {
        int32_t x = (int32_t)SDL_lroundf(front - (float)idx);
        int32_t y = (int32_t)SDL_lroundf(prv_flight_y(pic, (float)x));

        if (x < -1 || x > pic->width || prv_dither(x, y) <= (float)idx / 26.0f - 0.1f) {
            continue;
        }
        prv_plot(pic, x, y, idx < 5 ? PRV_WHITE : PRV_PEACH);
        if (idx < 5) {
            prv_plot(pic, x, y + 1, PRV_WHITE);
        }
    }

    // Its dust, which falls
    for (int32_t idx = 0; idx < 34; ++idx) {
        float from = (float)(pic->logo_x - 6) + prv_scatter(idx, 5) * (float)(PRV_LOGO_W + 14);
        float age = time_s - (from - (float)(pic->logo_x - PRV_LEAD)) / (float)PRV_WAY * PRV_FLIGHT;
        float y;

        if (age < 0.0f || age > 0.55f || (age >= 0.3f && prv_dither(idx, 3) <= 0.5f)) {
            continue;
        }
        y = prv_flight_y(pic, from) + age * age * 50.0f + prv_scatter(idx, 9) * 3.0f;
        prv_plot(pic,
                 (int32_t)SDL_lroundf(from - age * 6.0f),
                 (int32_t)SDL_lroundf(y),
                 idx % 2 != 0 ? PRV_PEACH : PRV_STAR);
    }
}

void dtr_boot_draw(uint32_t *pixels, int32_t width, int32_t height, float time_s, float gone)
{
    prv_picture_t pic;
    float         logo_s = time_s - (float)DTR_BOOT_LOGO_MS / 1000.0f;

    pic.pixels = pixels;
    pic.width  = width;
    pic.height = height;
    pic.logo_x = (width - PRV_LOGO_W) / 2;
    pic.logo_y = (height - PRV_LOGO_H) / 2;

    prv_draw_sky(&pic, time_s);
    if (logo_s >= 0.0f) {
        prv_draw_logo(&pic, logo_s);
    }
    if (gone <= 0.0f) {
        return;
    }
    for (int32_t y = 0; y < height; ++y) {
        for (int32_t x = 0; x < width; ++x) {
            if (prv_dither(x, y) < gone) {
                prv_plot(&pic, x, y, 0);
            }
        }
    }
}

// ------------------------------------------------------------------
// Chime
// ------------------------------------------------------------------

/**
 * \brief           Add a voice of the chime to the mix
 *
 * As dtr_synth_render plays notes, but a sound effect is too short for it.
 */
static void prv_add_voice(float *mix, const uint8_t notes[PRV_CHIME_NOTES][3])
{
    int32_t  per_note = dtr_synth_samples_per_note(PRV_CHIME_SPEED);
    uint32_t noise    = DTR_SYNTH_NOISE_SEED;
    float    volume   = 0.0f;
    float    phase    = 0.0f;

    for (int32_t idx = 0; idx < PRV_CHIME_NOTES; ++idx) {
        const uint8_t wave = notes[idx][1];
        const float   want = (float)notes[idx][2] / 7.0f;
        const float   step = dtr_synth_pitch_freq(notes[idx][0]) / (float)DTR_SYNTH_SAMPLE_RATE;

        if (notes[idx][2] == 0) {
            phase = 0.0f;
            continue;
        }
        for (int32_t sid = 0; sid < per_note; ++sid) {
            float value;

            volume += (want - volume) * 0.005f;
            phase += step;
            phase -= SDL_floorf(phase);
            value = wave == DTR_WAVE_NOISE ? dtr_synth_random(&noise) * 0.5f :
                                             dtr_synth_waveform(wave, phase);
            mix[(idx * per_note) + sid] += value * volume;
        }
    }
}

int16_t *dtr_boot_chime(size_t *out_len)
{
    float   *mix;
    int16_t *out;
    size_t   total;
    size_t   per_note;

    *out_len = 0;
    per_note = (size_t)dtr_synth_samples_per_note(PRV_CHIME_SPEED);
    total    = PRV_CHIME_NOTES * per_note;
    mix      = DTR_CALLOC(total, sizeof(float));
    out      = DTR_CALLOC(total, sizeof(int16_t));
    if (mix == NULL || out == NULL) {
        DTR_FREE(mix);
        DTR_FREE(out);
        return NULL;
    }
    for (int32_t voice = 0; voice < PRV_CHIME_VOICES; ++voice) {
        prv_add_voice(mix, prv_chime[voice]);
    }
    for (size_t idx = 0; idx < total; ++idx) {
        float from_start = (float)idx / (float)(PRV_CHIME_FADE_IN * per_note);
        float from_end   = (float)(total - 1 - idx) / (float)(PRV_CHIME_FADE_OUT * per_note);
        float level      = SDL_min(from_start, 1.0f) * SDL_min(from_end, 1.0f);

        // Squared, a fade sounds even
        out[idx] = (int16_t)(SDL_clamp(mix[idx] * level * level, -1.0f, 1.0f) * 32767.0f);
    }
    DTR_FREE(mix);
    *out_len = total;
    return out;
}

/**
 * \brief           Open the sound output with the chime ready to play, or leave it silent
 */
static void prv_load_chime(dtr_boot_t *boot)
{
    SDL_AudioSpec spec;
    int16_t      *pcm;
    size_t        len;
    bool          ready;

    if (!SDL_InitSubSystem(SDL_INIT_AUDIO)) {
        SDL_Log("Boot screen: no sound: %s", SDL_GetError());
        return;
    }
    spec.format   = SDL_AUDIO_S16;
    spec.channels = 1;
    spec.freq     = DTR_SYNTH_SAMPLE_RATE;
    boot->chime   = SDL_OpenAudioDeviceStream(SDL_AUDIO_DEVICE_DEFAULT_PLAYBACK, &spec, NULL, NULL);
    pcm           = boot->chime != NULL ? dtr_boot_chime(&len) : NULL;
    ready = pcm != NULL && SDL_PutAudioStreamData(boot->chime, pcm, (int)(len * sizeof(int16_t))) &&
            SDL_FlushAudioStream(boot->chime) && SDL_SetAudioStreamGain(boot->chime, boot->volume);
    DTR_FREE(pcm);
    if (!ready) {
        SDL_Log("Boot screen: no sound: %s", SDL_GetError());
        SDL_DestroyAudioStream(boot->chime);
        boot->chime = NULL;
        SDL_QuitSubSystem(SDL_INIT_AUDIO);
    }
}

// ------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------

dtr_boot_t *dtr_boot_create(SDL_Renderer *renderer, float volume)
{
    dtr_boot_t *boot;

    boot = DTR_CALLOC(1, sizeof(dtr_boot_t));
    if (boot == NULL) {
        return NULL;
    }
    boot->renderer = renderer;
    boot->volume   = SDL_clamp(volume, 0.0f, 1.0f) * PRV_CHIME_GAIN;
    if (boot->volume > 0.0f) {
        prv_load_chime(boot);
    }
    return boot;
}

void dtr_boot_destroy(dtr_boot_t *boot)
{
    if (boot == NULL) {
        return;
    }
    if (boot->chime != NULL) {
        // Its device closes with it
        SDL_DestroyAudioStream(boot->chime);
        SDL_QuitSubSystem(SDL_INIT_AUDIO);
    }
    if (boot->texture != NULL) {
        SDL_DestroyTexture(boot->texture);
    }
    DTR_FREE(boot->pixels);
    DTR_FREE(boot);
}

/**
 * \brief           How much of the picture has given way, 0 to 1
 */
static float prv_gone(const dtr_boot_t *boot)
{
    const uint64_t taking = boot->hushed ? DTR_BOOT_SKIP_MS : DTR_BOOT_LEAVE_MS;

    if (boot->now_ns <= boot->leave_ns) {
        return 0.0f;
    }
    return SDL_min((float)(boot->now_ns - boot->leave_ns) / (float)SDL_MS_TO_NS(taking), 1.0f);
}

dtr_boot_phase_t dtr_boot_advance(dtr_boot_t *boot, uint64_t now_ns)
{
    if (boot->start_ns == 0) {
        boot->start_ns = now_ns;
        boot->leave_ns = now_ns + SDL_MS_TO_NS((uint64_t)DTR_BOOT_SHOW_MS);
        if (boot->chime != NULL) {
            (void)SDL_ResumeAudioStreamDevice(boot->chime);
        }
    }
    boot->now_ns = now_ns;
    if (boot->skipped) {
        // Once: from now on, unless it was already leaving
        boot->skipped  = false;
        boot->leave_ns = SDL_min(boot->leave_ns, now_ns);
        boot->hushed   = true;
    }
    if (now_ns < boot->leave_ns) {
        return DTR_BOOT_SHOWING;
    }
    if (boot->hushed && boot->chime != NULL) {
        float left = 1.0f - (float)(now_ns - boot->leave_ns) / (float)PRV_HUSH_NS;

        (void)SDL_SetAudioStreamGain(boot->chime, boot->volume * SDL_max(left, 0.0f));
    }
    return prv_gone(boot) < 1.0f ? DTR_BOOT_LEAVING : DTR_BOOT_OVER;
}

void dtr_boot_skip(dtr_boot_t *boot)
{
    boot->skipped = true;
}

// ------------------------------------------------------------------
// Drawing
// ------------------------------------------------------------------

/**
 * \brief           Make the pixels and texture of a picture of this size, unless they are there
 * \return          false when there are none: out of memory, or the renderer has no such texture
 */
static bool prv_fit_texture(dtr_boot_t *boot, int32_t width, int32_t height)
{
    if (boot->width == width && boot->height == height) {
        return boot->texture != NULL && boot->pixels != NULL;
    }
    if (boot->texture != NULL) {
        SDL_DestroyTexture(boot->texture);
    }
    DTR_FREE(boot->pixels);
    boot->pixels  = DTR_MALLOC((size_t)width * (size_t)height * sizeof(uint32_t));
    boot->width   = width;
    boot->height  = height;
    boot->texture = SDL_CreateTexture(
        boot->renderer, SDL_PIXELFORMAT_ARGB8888, SDL_TEXTUREACCESS_STREAMING, width, height);
    if (boot->texture == NULL || boot->pixels == NULL) {
        SDL_Log("Boot screen: no picture: %s", SDL_GetError());
        return false;
    }
    (void)SDL_SetTextureScaleMode(boot->texture, SDL_SCALEMODE_NEAREST);
    // What has given way is clear
    return SDL_SetTextureBlendMode(boot->texture, SDL_BLENDMODE_BLEND);
}

void dtr_boot_render(dtr_boot_t *boot)
{
    SDL_RendererLogicalPresentation mode;
    SDL_FRect                       dst;
    int                             logical_w;
    int                             logical_h;
    int                             out_w;
    int                             out_h;
    int32_t                         width;
    int32_t                         height;
    int32_t                         scale;

    if (!SDL_GetRenderOutputSize(boot->renderer, &out_w, &out_h)) {
        return;
    }
    scale = dtr_boot_fit((int32_t)out_w, (int32_t)out_h, &width, &height);
    if (!prv_fit_texture(boot, width, height)) {
        return;
    }
    dtr_boot_draw(boot->pixels,
                  width,
                  height,
                  (float)((double)(boot->now_ns - boot->start_ns) / (double)SDL_NS_PER_SECOND),
                  prv_gone(boot));
    (void)SDL_UpdateTexture(boot->texture, NULL, boot->pixels, width * (int32_t)sizeof(uint32_t));

    // It fills the window, in physical pixels, whatever the cart's screen does
    dst.w = (float)(width * scale);
    dst.h = (float)(height * scale);
    dst.x = SDL_floorf(((float)out_w - dst.w) / 2.0f);
    dst.y = SDL_floorf(((float)out_h - dst.h) / 2.0f);
    (void)SDL_GetRenderLogicalPresentation(boot->renderer, &logical_w, &logical_h, &mode);
    (void)SDL_SetRenderLogicalPresentation(boot->renderer, 0, 0, SDL_LOGICAL_PRESENTATION_DISABLED);
    (void)SDL_RenderTexture(boot->renderer, boot->texture, NULL, &dst);
    (void)SDL_SetRenderLogicalPresentation(boot->renderer, logical_w, logical_h, mode);
}
