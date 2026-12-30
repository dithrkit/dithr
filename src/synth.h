/**
 * \file            synth.h
 * \brief           Chip-tune synthesizer — procedural SFX generation
 */

#ifndef DTR_SYNTH_H
#define DTR_SYNTH_H

#include "console_defs.h"

#include <SDL3/SDL.h>
#include <stdbool.h>
#include <stdint.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

// ------------------------------------------------------------------
// Constants
// ------------------------------------------------------------------

#define DTR_SYNTH_NOTES       32  /**< Notes per SFX pattern */
#define DTR_SYNTH_MAX_SFX     256 /**< Max synth SFX slots */
#define DTR_SYNTH_MAX_SPEED   32  /**< Slowest SFX speed (a larger one is clamped to it) */
#define DTR_SYNTH_SAMPLE_RATE 44100

/** Waveform types */
#define DTR_WAVE_TRIANGLE 0 /**< Triangle wave */
#define DTR_WAVE_TILTSAW  1 /**< Tilted / asymmetric saw */
#define DTR_WAVE_SAW      2 /**< Sawtooth */
#define DTR_WAVE_SQUARE   3 /**< Square 50% duty */
#define DTR_WAVE_PULSE    4 /**< Pulse ~31.6% duty */
#define DTR_WAVE_ORGAN    5 /**< Dual triangle / organ */
#define DTR_WAVE_NOISE    6 /**< Noise: a low note rumbles, a high one hisses */
#define DTR_WAVE_PHASER   7 /**< Detuned dual triangle */
#define DTR_WAVE_COUNT    8

/** A cart's own waves: numbers 8 to 15, each one turn of the wave in 64 steps */
#define DTR_WAVE_OWN       DTR_WAVE_COUNT /**< The number of the first */
#define DTR_WAVE_OWN_COUNT 8
#define DTR_WAVE_TOTAL     (DTR_WAVE_OWN + DTR_WAVE_OWN_COUNT)
#define DTR_WAVE_STEPS     64
#define DTR_WAVE_STEP_MAX  127 /**< A step goes from -127 to 127, the peak of a triangle */

/** Effect types */
#define DTR_FX_NONE     0
#define DTR_FX_SLIDE    1 /**< Pitch glides toward next note */
#define DTR_FX_VIBRATO  2 /**< Pitch oscillates (sine vibrato) */
#define DTR_FX_DROP     3 /**< Pitch fall */
#define DTR_FX_FADE_IN  4
#define DTR_FX_FADE_OUT 5
#define DTR_FX_ARPF     6 /**< Arpeggio fast (4-note groups) */
#define DTR_FX_ARPS     7 /**< Arpeggio slow (4-note groups) */
#define DTR_FX_COUNT    8

// ------------------------------------------------------------------
// Data structures
// ------------------------------------------------------------------

/**
 * \brief           Single note in a synth SFX pattern
 */
typedef struct dtr_synth_note {
    uint8_t pitch;    /**< 0 = rest, 1-96 = C-0..B-7 */
    uint8_t waveform; /**< DTR_WAVE_* (0-7), or one of the cart's own (8-15) */
    uint8_t volume;   /**< 0-7 */
    uint8_t effect;   /**< DTR_FX_* (0-7) */
} dtr_synth_note_t;

/**
 * \brief           A complete synth SFX definition (32 notes)
 */
typedef struct dtr_synth_sfx {
    dtr_synth_note_t notes[DTR_SYNTH_NOTES];
    uint8_t          speed;      /**< Ticks per note (1-255, higher = slower) */
    uint8_t          loop_start; /**< Loop start note index (0-31); those before play once */
    uint8_t          loop_end;   /**< Loop end note index (0-31, 0 = no loop) */

    /** Per-note ADSR envelope (all zero = no envelope, backward compatible).
     *  Timing fields map 1-255 to a fraction of each note's duration. A release too long to
     *  fit after the attack and the decay is cut short.
     *  Active when at least one timing field (attack/decay/release) is non-zero. */
    uint8_t env_attack;  /**< Attack time  (0=instant, 255=full note) */
    uint8_t env_decay;   /**< Decay time   (0=none,    255=full note) */
    uint8_t env_sustain; /**< Sustain level (0=silent,  255=full vol)  */
    uint8_t env_release; /**< Release time  (0=instant, 255=full note) */
} dtr_synth_sfx_t;

/**
 * \brief           A cart's own waves; one that is all 0 is empty, and silent
 */
typedef struct dtr_synth_waves {
    int8_t steps[DTR_WAVE_OWN_COUNT][DTR_WAVE_STEPS];
} dtr_synth_waves_t;

// ------------------------------------------------------------------
// Music patterns
// ------------------------------------------------------------------

#define DTR_SYNTH_CHANNELS     4   /**< Voices a music pattern drives */
#define DTR_SYNTH_MAX_PATTERNS 256 /**< Music pattern slots */
#define DTR_SYNTH_NAME_SIZE    64  /**< Bytes kept of a name, with its NUL */

/** What the music player does after a pattern ends */
#define DTR_MUS_FLAG_NONE       0 /**< Go on to the next pattern */
#define DTR_MUS_FLAG_LOOP_START 1 /**< Next pattern; also a target for LOOP_BACK */
#define DTR_MUS_FLAG_LOOP_BACK  2 /**< Jump to the nearest LOOP_START above, or 0 */
#define DTR_MUS_FLAG_STOP       3 /**< Stop the music */
#define DTR_MUS_FLAG_COUNT      4

/**
 * \brief           One music pattern: an SFX per channel, played together
 */
typedef struct dtr_synth_pattern {
    int16_t sfx[DTR_SYNTH_CHANNELS]; /**< SFX index per channel, -1 = silent */
    uint8_t flags;                   /**< DTR_MUS_FLAG_* */
} dtr_synth_pattern_t;

_Static_assert(DTR_SYNTH_MAX_SFX - 1 <= INT16_MAX, "a pattern's int16_t holds every SFX");

/**
 * \brief           The name of an SFX or a music pattern, empty for none. A longer
 *                  name is cut to the size
 */
typedef struct dtr_synth_name {
    char text[DTR_SYNTH_NAME_SIZE];
} dtr_synth_name_t;

// ------------------------------------------------------------------
// PCM rendering
// ------------------------------------------------------------------

/**
 * \brief           The note an SFX plays after note \p note: it plays from note 0, and one with
 *                  a loop goes from the loop's end back to its start
 * \return          The next note, or DTR_SYNTH_NOTES when the SFX is over
 */
int32_t dtr_synth_next_note(const dtr_synth_sfx_t *sfx, int32_t note);

/**
 * \brief           How loud the envelope lets a note be at a place in it, on top of its volume
 * \param[in]       sfx: Synth SFX definition
 * \param[in]       pos: Samples since the note began; past the note's end is its last
 * \param[in]       spn: Samples the note lasts
 * \return          0.0 .. 1.0; always 1.0 for an SFX with no envelope
 */
float dtr_synth_envelope(const dtr_synth_sfx_t *sfx, int32_t pos, int32_t spn);

/**
 * \brief           Render a synth SFX to 16-bit signed PCM audio: all its notes, or for one
 *                  with a loop what is before it and then as many rounds as fit in 60 seconds
 * \param[in]       sfx: Synth SFX definition
 * \param[in]       waves: The cart's own waves, or NULL: notes that use them are then silent
 * \param[out]      out_len: Number of samples written (mono)
 * \return          Heap-allocated int16_t buffer (caller must DTR_FREE),
 *                  or NULL on failure
 */
int16_t *
dtr_synth_render(const dtr_synth_sfx_t *sfx, const dtr_synth_waves_t *waves, size_t *out_len);

/**
 * \brief           Get note name string for a pitch value
 * \param[in]       pitch: 0-96 (0 = rest)
 * \return          Static string like "C-0", "A#4", or "---"
 */
const char *dtr_synth_note_name(uint8_t pitch);

/**
 * \brief           Get frequency in Hz for a pitch value
 * \param[in]       pitch: 1-96
 * \return          Frequency in Hz (0.0 for rest/invalid)
 */
float dtr_synth_pitch_freq(uint8_t pitch);

/**
 * \brief           Generate a waveform sample at a given phase
 * \param[in]       wave: DTR_WAVE_* (0-7)
 * \param[in]       phase: 0.0 .. 1.0
 * \return          Sample value (amplitude varies per waveform)
 */
float dtr_synth_waveform(uint8_t wave, float phase);

/**
 * \brief           Generate a band-limited waveform sample (PolyBLEP)
 * \param[in]       wave: DTR_WAVE_* (0-7)
 * \param[in]       phase: 0.0 .. 1.0
 * \param[in]       dtp: Phase increment per sample (freq / sample_rate)
 * \return          Sample value (amplitude varies per waveform)
 */
float dtr_synth_waveform_bl(uint8_t wave, float phase, float dtp);

/**
 * \brief           Give a sample of one of the cart's own waves, in a line from step to step
 *
 * When a sample passes more than one step, as in a high note, it is the
 * average of those it passes, which keeps most of the harmonics too high for
 * the sample rate out.
 *
 * \param[in]       waves: The cart's own waves, or NULL
 * \param[in]       wave: 8-15; another number is silent
 * \param[in]       phase: 0.0 .. 1.0
 * \param[in]       dtp: Phase increment per sample (freq / sample_rate)
 * \return          -0.5 .. 0.5
 */
float dtr_synth_own_wave(const dtr_synth_waves_t *waves, uint8_t wave, float phase, float dtp);

// ------------------------------------------------------------------
// Inline helpers (shared by synth.c and synth_api.c)
// ------------------------------------------------------------------

/**
 * \brief           Xorshift PRNG for noise waveform (returns -1 .. 1)
 */
static inline float dtr_synth_random(uint32_t *state)
{
    *state ^= *state << 13;
    *state ^= *state >> 17;
    *state ^= *state << 5;
    return (float)(int32_t)*state / (float)INT32_MAX;
}

#define DTR_SYNTH_NOISE_SEED  0x12345678U
#define DTR_SYNTH_NOISE_STEPS 32.0f  /**< Random levels a noise note takes in a turn */
#define DTR_SYNTH_NOISE_LEAST 500.0f /**< The fewest a second: fewer would be a thump */
#define DTR_SYNTH_NOISE_GAIN  1.22f  /**< Makes up for what the lines between them take */

/**
 * \brief           What a noise note is at: on its way from one random level to the next
 */
typedef struct dtr_synth_noise {
    uint32_t state; /**< PRNG */
    float    at;    /**< How far it is, 0 to 1 */
    float    from;
    float    to;
} dtr_synth_noise_t;

/**
 * \brief           Set noise to its start, silent, from which it always goes the same way
 */
static inline void dtr_synth_noise_reset(dtr_synth_noise_t *noise)
{
    noise->state = DTR_SYNTH_NOISE_SEED;
    noise->at    = 0.0f;
    noise->from  = 0.0f;
    noise->to    = 0.0f;
}

/**
 * \brief           The next sample of noise at a pitch: random levels with lines between them, more
 *                  of them the higher it is, up to one a sample, which is white noise
 * \param[in,out]   noise: Where the noise is
 * \param[in]       freq: The note's frequency in Hz
 * \return          -DTR_SYNTH_NOISE_GAIN .. DTR_SYNTH_NOISE_GAIN
 */
static inline float dtr_synth_noise(dtr_synth_noise_t *noise, float freq)
{
    float rate;

    rate = SDL_max(freq * DTR_SYNTH_NOISE_STEPS, DTR_SYNTH_NOISE_LEAST);
    noise->at += rate / (float)DTR_SYNTH_SAMPLE_RATE;
    if (noise->at >= 1.0f) {
        noise->at -= SDL_floorf(noise->at);
        noise->from = noise->to;
        noise->to   = dtr_synth_random(&noise->state);
        if (rate >= (float)DTR_SYNTH_SAMPLE_RATE) {
            return noise->to;
        }
    }
    return (noise->from + (noise->to - noise->from) * noise->at) * DTR_SYNTH_NOISE_GAIN;
}

/**
 * \brief           Whether an SFX has an envelope: a sustain level alone is none
 */
static inline bool dtr_synth_has_envelope(const dtr_synth_sfx_t *sfx)
{
    return (sfx->env_attack | sfx->env_decay | sfx->env_release) != 0;
}

/**
 * \brief           Compute samples-per-note from a speed value (1–DTR_SYNTH_MAX_SPEED)
 */
static inline int32_t dtr_synth_samples_per_note(uint8_t speed)
{
    int32_t spd;

    spd = speed;
    if (spd < 1) {
        spd = 1;
    }
    if (spd > DTR_SYNTH_MAX_SPEED) {
        spd = DTR_SYNTH_MAX_SPEED;
    }
    return spd * (DTR_SYNTH_SAMPLE_RATE / 128);
}

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_SYNTH_H
