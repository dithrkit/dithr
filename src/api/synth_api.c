/**
 * \file            synth_api.c
 * \brief           JS synth namespace — procedural SFX creation and preview
 */

#include "../audio.h"
#include "../cart.h"
#include "../cart_fs.h"
#include "../host.h"
#include "../synth.h"
#include "api_common.h"

#include <SDL3/SDL_audio.h>

#define CON(ctx) dtr_api_get_console(ctx)
#define AUD(ctx) (CON(ctx)->audio)

// Default prev_key pitch: C-4 (261.6 Hz)
#define DEFAULT_PREV_KEY 49

// ------------------------------------------------------------------
// Real-time synthesis playback state
// ------------------------------------------------------------------

/**
 * State for real-time sample generation in the audio callback.
 * Instead of pre-rendering the entire SFX to a buffer, we generate
 * samples on-the-fly from the live definition.  When a note changes,
 * the next sample naturally uses the new parameters — zero clicks.
 */
typedef struct dtr_synth_voice {
    SDL_AudioStream         *stream;    // bound to the synth device while it exists
    const dtr_synth_sfx_t   *def;       // live pointer into store->defs[]
    const dtr_synth_waves_t *waves;     // the store's own waves
    float                    phase;     // oscillator phase accumulator 0..1
    int32_t                  note_idx;  // current note index in pattern
    int32_t                  note_pos;  // sample position within current note
    int32_t                  total_pos; // total sample position since start
    bool                     playing;
    bool                     fade_out;
    bool                     ended; // past the last note, which holds its end while it fades out
    int32_t                  fade_rem;
    dtr_synth_noise_t        noise; // where its noise is
    // Parameter crossfade — smooths edits during playback
    uint8_t latch_pitch; // latched pitch for current note
    uint8_t latch_wave;  // latched waveform for current note
    uint8_t latch_fx;    // latched effect for current note
    uint8_t prev_key;    // previous note pitch (for slide)
    float   smooth_vol;  // smoothed volume (0..1), ramped
    // Envelope: an edit while a note plays goes over to the new level, without a step
    uint32_t latch_env;  // the envelope's four numbers, as last played
    int32_t  latch_spn;  // samples per note, as last played
    float    env_last;   // level of the last sample
    float    env_off;    // what is left of the step from the old level to the new one
    float    prev_vol;   // previous note volume (for slide)
    float    last_out;   // previous output sample (S16 scale)
    float    xfade_base; // output at start of crossfade
    int32_t  xfade_rem;  // remaining crossfade samples
    int32_t  xfade_len;  // initial crossfade length
    // Muted music channel (mus.mute): it plays on silently, to stay in time
    bool  muted;
    float mute_gain; // 1 = heard, 0 = silent; ramps to the muted state
    // How loud the sounds or the music are (sfx.volume, mus.volume)
    const float *volumes;  // the store's own two
    bool         is_music; // what it plays is the music's, also while that fades out
    float        gain;     // ramps to the volume of what it plays
    /*
     * Music clock, counted on the audio thread so the next pattern starts on the sample the
     * last one ends, in every channel alike. The main thread readies the next pattern
     * (mus_next_*) under the stream lock; the voice moves on to it itself
     */
    bool                   mus_on;         // counting a music pattern
    bool                   mus_cur;        // the playing pattern has an SFX on this channel
    bool                   mus_next_set;   // the next pattern is ready
    bool                   mus_next_muted; // the channel is muted in it
    const dtr_synth_sfx_t *mus_next_def;   // its SFX on this channel; NULL = none
    int32_t                mus_left;       // samples until the playing pattern ends; < 0: overdue
    int32_t                mus_len;        // samples the playing pattern lasts
    int32_t                mus_next_len;   // samples the next pattern lasts; 0 = the music stops
    uint32_t               mus_gen;        // patterns moved on since the music started
} dtr_synth_voice_t;

/**
 * State for the single note of synth.playNote on a channel (uses a pre-rendered
 * buffer: nothing edits a note while it plays).
 */
typedef struct dtr_synth_note_voice {
    SDL_AudioStream *stream; // bound to the synth device while it exists
    int16_t         *buf;
    size_t           buf_len;
    size_t           pos;
    bool             playing;
    bool             fade_out;
    int32_t          fade_rem;
    // Crossfade from previous note to avoid pop on rapid entry
    float   last_out;   // last output sample (S16 scale)
    float   xfade_base; // output at start of crossfade
    int32_t xfade_rem;  // remaining crossfade samples
    // How loud it is: one of the sounds (sfx.volume)
    const float *volumes; // the store's own two
    float        gain;    // ramps to the sounds' volume
} dtr_synth_note_voice_t;

// ------------------------------------------------------------------
// Synth storage: one per console, so each program has its own sounds
// ------------------------------------------------------------------

struct dtr_synth_store {
    dtr_synth_sfx_t        defs[DTR_SYNTH_MAX_SFX];
    dtr_synth_waves_t      waves;
    dtr_synth_voice_t      play[4];                   // 4 pattern playback voices
    dtr_synth_note_voice_t notes[DTR_SYNTH_CHANNELS]; // each channel's synth.playNote
    int32_t                count;

    // Music player: patterns drive the 4 pattern voices
    dtr_synth_pattern_t patterns[DTR_SYNTH_MAX_PATTERNS];
    int32_t             mus_pattern;                  // playing pattern, -1 = stopped
    dtr_synth_pattern_t mus_started;                  // the playing pattern as it started
    double              mus_elapsed;                  // seconds into it (no device: frame time)
    bool                mus_mute[DTR_SYNTH_CHANNELS]; // music channels muted (mus.mute)
    bool                mus_round;                    // the playing pattern comes after itself
    bool                mus_clock;                    // the voices keep the time (a device)
    int32_t             mus_next;                     // the pattern readied next, -1 = stop
    dtr_synth_pattern_t mus_next_pat;                 // it, as readied
    uint32_t            mus_gen;                      // voices' mus_gen as last seen

    // How loud the sounds and the music are; changed under all the streams' locks
    float volumes[2];

    // What sfx.play and mus.play can call them
    dtr_synth_name_t sfx_names[DTR_SYNTH_MAX_SFX];
    dtr_synth_name_t mus_names[DTR_SYNTH_MAX_PATTERNS];
};

dtr_synth_store_t *dtr_synth_store_create(void)
{
    dtr_synth_store_t *store;

    store = DTR_CALLOC(1, sizeof(dtr_synth_store_t));
    if (store == NULL) {
        return NULL;
    }
    for (int32_t idx = 0; idx < DTR_SYNTH_MAX_PATTERNS; ++idx) {
        SDL_memset(store->patterns[idx].sfx, -1, sizeof(store->patterns[idx].sfx));
    }
    for (int32_t idx = 0; idx < (int32_t)countof(store->play); ++idx) {
        store->play[idx].waves    = &store->waves;
        store->play[idx].volumes  = store->volumes;
        store->notes[idx].volumes = store->volumes;
    }
    store->volumes[0]  = 1.0f;
    store->volumes[1]  = 1.0f;
    store->mus_pattern = -1;
    return store;
}

/** The store of the console that owns \p ctx */
static dtr_synth_store_t *prv_store(JSContext *ctx)
{
    return dtr_api_get_console(ctx)->synth;
}

// ------------------------------------------------------------------
// Real-time synthesis callback
// ------------------------------------------------------------------

#define FADE_SAMPLES     128
#define PARAM_XFADE      128    // crossfade length for mid-note edits
#define NOTE_XFADE       96     // crossfade for rapid note preview
#define FADE_IN_SAMPLES  64     // fade-in at playback start
#define VOL_SMOOTH_COEFF 0.005f // exponential smoothing (~4.5ms tau)

/** The envelope's level for the voice's next sample. */
static float prv_voice_envelope(dtr_synth_voice_t *v, int32_t spn)
{
    const dtr_synth_sfx_t *sfx;
    uint32_t               env;
    float                  level;

    sfx   = v->def;
    env   = ((uint32_t)sfx->env_attack << 24) | ((uint32_t)sfx->env_decay << 16) |
            ((uint32_t)sfx->env_sustain << 8) | (uint32_t)sfx->env_release;
    level = dtr_synth_envelope(sfx, v->note_pos, spn);
    if (v->note_pos == 0) {
        v->env_off = 0.0f;
    } else if (env != v->latch_env || spn != v->latch_spn) {
        v->env_off = v->env_last - level;
    }
    v->latch_env = env;
    v->latch_spn = spn;
    level += v->env_off;
    v->env_off -= v->env_off * VOL_SMOOTH_COEFF;
    v->env_last = level;
    return level;
}

/**
 * Generate one sample from the voice's current state, then advance.
 */
static int16_t prv_voice_sample(dtr_synth_voice_t *v)
{
    const dtr_synth_sfx_t  *sfx;
    const dtr_synth_note_t *note;
    int32_t                 spn;
    int32_t                 nti;
    float                   base_freq;
    float                   vol;
    float                   frac;
    float                   cur_freq;
    float                   sample_vol;
    float                   env;
    float                   sample;
    float                   output;

    sfx = v->def;
    if (sfx == NULL) {
        return 0;
    }

    spn = dtr_synth_samples_per_note(sfx->speed);

    // Determine which note we're on
    nti  = v->note_idx;
    note = &sfx->notes[nti];

    /*
     * Latch parameters at the start of each note.
     * When transitioning into a rest, crossfade from the previous
     * output level to silence so the waveform doesn't cut abruptly.
     * Also crossfade when the waveform changes between consecutive
     * active notes — different wave shapes at the same phase produce
     * a discontinuity click.
     */
    if (v->note_pos == 0) {
        // NOLINTBEGIN(bugprone-branch-clone) — same duration, different trigger
        if (note->pitch == 0 && (v->last_out > 1.0f || v->last_out < -1.0f)) {
            v->xfade_base = v->last_out;
            v->xfade_len  = PARAM_XFADE;
            v->xfade_rem  = PARAM_XFADE;
        } else if (v->total_pos > 0 && note->pitch > 0 && note->waveform != v->latch_wave &&
                   (v->last_out > 1.0f || v->last_out < -1.0f)) {
            v->xfade_base = v->last_out;
            v->xfade_len  = NOTE_XFADE;
            v->xfade_rem  = NOTE_XFADE;
        } else if (v->total_pos > 0 && note->pitch > 0 &&
                   (dtr_synth_has_envelope(sfx) || note->effect == DTR_FX_FADE_IN ||
                    note->effect == DTR_FX_FADE_OUT || v->latch_fx == DTR_FX_FADE_IN ||
                    v->latch_fx == DTR_FX_FADE_OUT)) {
            /*
             * Always crossfade at fade-effect boundaries, and
             * between the notes of an SFX with an envelope.
             * Fade curves create volume discontinuities at note
             * edges (e.g. fade-out ends at ~0 then next note
             * jumps to full volume).
             */
            v->xfade_base = v->last_out;
            v->xfade_len  = PARAM_XFADE;
            v->xfade_rem  = PARAM_XFADE;
        }
        // NOLINTEND(bugprone-branch-clone)
        v->latch_pitch = note->pitch;
        v->latch_wave  = note->waveform;
        v->latch_fx    = note->effect;
        /*
         * Volume is NOT hard-set here — the exponential smoothing
         * below handles note-to-note volume transitions smoothly,
         * avoiding pops from abrupt amplitude changes.
         */
    }

    /*
     * Detect mid-note waveform/pitch/effect change from a synth.set()
     * edit.  Start a crossfade from the previous output level to avoid
     * a waveform discontinuity.  Volume is handled separately via
     * smooth_vol ramp below (output-level crossfade causes DC-offset
     * artifacts for pure amplitude changes).
     */
    if (v->note_pos > 0 && (note->pitch != v->latch_pitch || note->waveform != v->latch_wave ||
                            note->effect != v->latch_fx)) {
        v->xfade_base  = v->last_out;
        v->xfade_len   = PARAM_XFADE;
        v->xfade_rem   = PARAM_XFADE;
        v->latch_pitch = note->pitch;
        v->latch_wave  = note->waveform;
        v->latch_fx    = note->effect;
    }

    /*
     * Smoothly ramp volume toward target — exponential smoothing
     * avoids both the pop from a step change and the subtle click
     * from slope discontinuities in a linear ramp.
     */
    {
        float target_vol;
        float diff;

        target_vol = (float)note->volume / 7.0f;
        diff       = target_vol - v->smooth_vol;
        if (diff > 0.0001f || diff < -0.0001f) {
            v->smooth_vol += diff * VOL_SMOOTH_COEFF;
        } else {
            v->smooth_vol = target_vol;
        }
    }

    base_freq = dtr_synth_pitch_freq(note->pitch);
    vol       = v->smooth_vol;
    frac      = (float)v->note_pos / (float)spn;
    env       = prv_voice_envelope(v, spn);

    if (note->pitch == 0 || vol <= 0.0f) {
        sample   = 0.0f;
        v->phase = 0.0f;
    } else {
        cur_freq   = base_freq;
        sample_vol = vol;

        // Effects
        switch (note->effect) {
            case DTR_FX_SLIDE: {
                // Slide from previous note's pitch/vol to current
                float prev_freq;

                prev_freq  = v->prev_key > 0 ? dtr_synth_pitch_freq(v->prev_key) : base_freq;
                cur_freq   = prev_freq + (base_freq - prev_freq) * frac;
                sample_vol = v->prev_vol + (vol - v->prev_vol) * frac;
                break;
            }
            case DTR_FX_VIBRATO: {
                // Triangle-wave LFO at 7.5 Hz, ±quarter semitone
                float time_s;
                float ttt;

                time_s   = (float)v->total_pos / (float)DTR_SYNTH_SAMPLE_RATE;
                ttt      = SDL_fabsf(SDL_fmodf(7.5f * time_s, 1.0f) - 0.5f) - 0.25f;
                cur_freq = base_freq * (1.0f + 0.059463094359f * ttt);
                break;
            }
            case DTR_FX_DROP:
                cur_freq = base_freq * (1.0f - frac);
                if (cur_freq < 1.0f) {
                    cur_freq = 1.0f;
                }
                break;
            case DTR_FX_FADE_IN:
                sample_vol    = ((float)note->volume / 7.0f) * frac;
                v->smooth_vol = sample_vol;
                break;
            case DTR_FX_FADE_OUT:
                sample_vol    = ((float)note->volume / 7.0f) * (1.0f - frac);
                v->smooth_vol = sample_vol;
                break;
            case DTR_FX_ARPF:
            case DTR_FX_ARPS: {
                /*
                 * 4-note group arpeggio.
                 * Cycles through notes (nti & ~3) .. (nti & ~3)+3.
                 */
                float   time_s;
                int32_t mrate;
                int32_t ncyc;
                int32_t arp_note;

                time_s   = (float)v->total_pos / (float)DTR_SYNTH_SAMPLE_RATE;
                mrate    = (sfx->speed <= 8 ? 32 : 16) / (note->effect == DTR_FX_ARPF ? 4 : 8);
                ncyc     = (int32_t)((float)mrate * 7.5f * time_s);
                arp_note = (nti & ~3) | (ncyc & 3);
                if (arp_note < DTR_SYNTH_NOTES && sfx->notes[arp_note].pitch > 0) {
                    cur_freq = dtr_synth_pitch_freq(sfx->notes[arp_note].pitch);
                }
                break;
            }
            default:
                break;
        }

        sample_vol *= env;

        // Advance phase
        v->phase += cur_freq / (float)DTR_SYNTH_SAMPLE_RATE;
        v->phase -= SDL_floorf(v->phase);

        // Generate waveform (band-limited to reduce aliasing)
        if (note->waveform == DTR_WAVE_NOISE) {
            sample = dtr_synth_noise(&v->noise, cur_freq);
        } else if (note->waveform >= DTR_WAVE_OWN) {
            sample = dtr_synth_own_wave(
                v->waves, note->waveform, v->phase, cur_freq / (float)DTR_SYNTH_SAMPLE_RATE);
        } else {
            sample = dtr_synth_waveform_bl(
                note->waveform, v->phase, cur_freq / (float)DTR_SYNTH_SAMPLE_RATE);
        }

        sample *= sample_vol;
        if (sample > 1.0f) {
            sample = 1.0f;
        }
        if (sample < -1.0f) {
            sample = -1.0f;
        }
    }

    // Advance position
    v->total_pos++;
    if (v->ended) {
        v->note_pos = spn - 1; // the sound may have another speed now
    } else if (++v->note_pos >= spn) {
        // Update previous-note tracking for slide effect
        if (v->prev_key != note->pitch) {
            v->prev_vol = v->prev_key > 0 ? (float)note->volume / 7.0f : 0.0f;
        }
        v->prev_key = note->pitch;

        v->note_pos = 0;
        v->note_idx = dtr_synth_next_note(sfx, v->note_idx);
        if (v->note_idx >= DTR_SYNTH_NOTES) {
            /*
             * Trigger fade-out ramp instead of hard stop to prevent
             * an audible click when the pattern ends naturally. The
             * last note stays at its end: from its start its envelope
             * or its effect would be heard again.
             */
            v->ended    = true;
            v->note_pos = spn - 1;
            v->note_idx = DTR_SYNTH_NOTES - 1;
            v->fade_out = true;
            v->fade_rem = FADE_SAMPLES;
        }
    }

    output = sample * 32767.0f;

    // Crossfade from previous output level to smooth mid-note edits
    if (v->xfade_rem > 0) {
        float ttt;

        ttt    = (float)v->xfade_rem / (float)v->xfade_len;
        output = v->xfade_base * ttt + output * (1.0f - ttt);
        v->xfade_rem--;
    }

    // Fade-in at playback start to avoid silent→loud pop
    if (v->total_pos <= FADE_IN_SAMPLES) {
        float fin;

        fin = (float)v->total_pos / (float)FADE_IN_SAMPLES;
        output *= fin;
    }

    v->last_out = output;

    if (output > 32767.0f) {
        output = 32767.0f;
    }
    if (output < -32767.0f) {
        output = -32767.0f;
    }
    return (int16_t)output;
}

/** How loud what a voice plays is set to be: the music, or a sound */
static float prv_voice_volume(const dtr_synth_voice_t *v)
{
    return v->volumes[v->is_music ? 1 : 0];
}

/**
 * The gain of the next sample, on its way to \p volume, without a click. What fades out gets no
 * louder: a volume that is turned up as silent music stops is for what plays next
 */
static float prv_ramp_gain(float gain, float volume, bool fade_out)
{
    const float step = 1.0f / (float)FADE_SAMPLES;

    if (gain > volume) {
        return SDL_max(gain - step, volume);
    }
    return fade_out ? gain : SDL_min(gain + step, volume);
}

/** The voice's next sample, after its volume and its mute and fade-out ramps */
static int16_t prv_voice_out(dtr_synth_voice_t *v)
{
    int16_t s;

    s = prv_voice_sample(v);

    // A muted music channel ramps to silence and back, without a click
    if (v->muted && v->mute_gain > 0.0f) {
        v->mute_gain -= 1.0f / (float)FADE_SAMPLES;
        if (v->mute_gain < 0.0f) {
            v->mute_gain = 0.0f;
        }
    } else if (!v->muted && v->mute_gain < 1.0f) {
        v->mute_gain += 1.0f / (float)FADE_SAMPLES;
        if (v->mute_gain > 1.0f) {
            v->mute_gain = 1.0f;
        }
    }

    v->gain = prv_ramp_gain(v->gain, prv_voice_volume(v), v->fade_out);
    s       = (int16_t)((float)s * v->mute_gain * v->gain);

    // Apply fade-out if requested
    if (v->fade_out && v->fade_rem > 0) {
        float t;

        t = (float)v->fade_rem / (float)FADE_SAMPLES;
        s = (int16_t)((float)s * t);
        v->fade_rem--;
        if (v->fade_rem <= 0) {
            v->playing  = false;
            v->fade_out = false;
            s           = 0;
        }
    }

    return s;
}

static void prv_voice_music_tick(dtr_synth_voice_t *v);

/**
 * AudioStream get-callback for pattern playback (real-time synthesis).
 */
static void SDLCALL prv_voice_get(void            *userdata,
                                  SDL_AudioStream *stream,
                                  int              additional,
                                  int              total)
{
    dtr_synth_voice_t *v;
    int                need;
    int16_t            tmp[512];

    (void)total;
    v    = (dtr_synth_voice_t *)userdata;
    need = additional / (int)sizeof(int16_t);

    while (need > 0) {
        int chunk;
        int ci;

        chunk = need > 512 ? 512 : need;

        if (!v->playing && !v->mus_on) {
            SDL_memset(tmp, 0, (size_t)chunk * sizeof(int16_t));
            SDL_PutAudioStreamData(stream, tmp, chunk * (int)sizeof(int16_t));
            need -= chunk;
            continue;
        }

        for (ci = 0; ci < chunk; ++ci) {
            // A pattern readied late starts at once; one readied in time already has
            prv_voice_music_tick(v);
            tmp[ci] = 0;
            if (v->playing) {
                tmp[ci] = prv_voice_out(v);
            }
            if (v->mus_on) {
                // Below zero, the next pattern is overdue: the count lines the channels up again
                if (v->mus_left > INT32_MIN / 2) {
                    --v->mus_left;
                }
                prv_voice_music_tick(v); // the next sample is the next pattern's first
            }
        }

        SDL_PutAudioStreamData(stream, tmp, chunk * (int)sizeof(int16_t));
        need -= chunk;
    }
}

/** The note's next sample, after its volume */
static int16_t prv_note_out(dtr_synth_note_voice_t *nv, int16_t sample)
{
    nv->gain = prv_ramp_gain(nv->gain, nv->volumes[0], nv->fade_out);
    return (int16_t)((float)sample * nv->gain);
}

/** Give the stream some of the note, at its volume */
static void
prv_note_put(dtr_synth_note_voice_t *nv, SDL_AudioStream *stream, const int16_t *pcm, int count)
{
    int16_t tmp[512];

    while (count > 0) {
        int chunk;

        chunk = SDL_min(count, 512);
        for (int ci = 0; ci < chunk; ++ci) {
            tmp[ci] = prv_note_out(nv, pcm[ci]);
        }
        SDL_PutAudioStreamData(stream, tmp, chunk * (int)sizeof(int16_t));
        pcm += chunk;
        count -= chunk;
    }
}

/**
 * AudioStream get-callback for note preview (pre-rendered buffer).
 * Applies a crossfade at the start when a new buffer replaces an
 * in-progress note to avoid a pop from the amplitude discontinuity.
 */
static void SDLCALL prv_note_get(void *userdata, SDL_AudioStream *stream, int additional, int total)
{
    dtr_synth_note_voice_t *nv;
    int                     need;

    (void)total;
    nv   = (dtr_synth_note_voice_t *)userdata;
    need = additional / (int)sizeof(int16_t);

    if (!nv->playing || nv->buf == NULL || nv->buf_len == 0) {
        int16_t silence[256];

        SDL_memset(silence, 0, sizeof(silence));
        while (need > 0) {
            int chunk;

            chunk = need > 256 ? 256 : need;
            SDL_PutAudioStreamData(stream, silence, chunk * (int)sizeof(int16_t));
            need -= chunk;
        }
        nv->last_out = 0.0f;
        return;
    }

    while (need > 0) {
        int avail;

        avail = (int)(nv->buf_len - nv->pos);
        if (avail <= 0) {
            nv->playing = false;
            {
                int16_t silence[256];

                SDL_memset(silence, 0, sizeof(silence));
                while (need > 0) {
                    int chunk;

                    chunk = need > 256 ? 256 : need;
                    SDL_PutAudioStreamData(stream, silence, chunk * (int)sizeof(int16_t));
                    need -= chunk;
                }
            }
            nv->last_out = 0.0f;
            return;
        }

        {
            int chunk;

            chunk = need < avail ? need : avail;

            if (nv->fade_out && nv->fade_rem > 0) {
                int16_t tmp[512];
                int     seg;

                seg = chunk > 512 ? 512 : chunk;
                seg = seg > nv->fade_rem ? nv->fade_rem : seg;
                SDL_memcpy(tmp, nv->buf + nv->pos, (size_t)seg * sizeof(int16_t));
                for (int ri = 0; ri < seg; ++ri) {
                    float t;

                    t       = (float)(nv->fade_rem - ri) / (float)FADE_SAMPLES;
                    tmp[ri] = (int16_t)((float)tmp[ri] * t);
                }
                nv->last_out = (float)tmp[seg - 1];
                prv_note_put(nv, stream, tmp, seg);
                nv->pos += (size_t)seg;
                need -= seg;
                nv->fade_rem -= seg;
                if (nv->fade_rem <= 0) {
                    nv->playing  = false;
                    nv->fade_out = false;
                    nv->last_out = 0.0f;
                    {
                        int16_t silence[256];

                        SDL_memset(silence, 0, sizeof(silence));
                        while (need > 0) {
                            int c2;

                            c2 = need > 256 ? 256 : need;
                            SDL_PutAudioStreamData(stream, silence, c2 * (int)sizeof(int16_t));
                            need -= c2;
                        }
                    }
                    return;
                }
            } else if (nv->xfade_rem > 0) {
                // Crossfade from previous note's amplitude
                int16_t tmp[512];
                int     seg;

                seg = chunk > 512 ? 512 : chunk;
                if (seg > nv->xfade_rem) {
                    seg = nv->xfade_rem;
                }
                SDL_memcpy(tmp, nv->buf + nv->pos, (size_t)seg * sizeof(int16_t));
                for (int ri = 0; ri < seg; ++ri) {
                    float ttt;
                    float out;

                    ttt = (float)(nv->xfade_rem - ri) / (float)NOTE_XFADE;
                    out = nv->xfade_base * ttt + (float)tmp[ri] * (1.0f - ttt);
                    if (out > 32767.0f) {
                        out = 32767.0f;
                    }
                    if (out < -32767.0f) {
                        out = -32767.0f;
                    }
                    tmp[ri] = (int16_t)out;
                }
                nv->last_out = (float)tmp[seg - 1];
                prv_note_put(nv, stream, tmp, seg);
                nv->pos += (size_t)seg;
                need -= seg;
                nv->xfade_rem -= seg;
            } else {
                nv->last_out = (float)nv->buf[nv->pos + (size_t)chunk - 1];
                prv_note_put(nv, stream, nv->buf + nv->pos, chunk);
                nv->pos += (size_t)chunk;
                need -= chunk;
            }
        }
    }
}

// ------------------------------------------------------------------
// Voice stream setup
// ------------------------------------------------------------------

/*
 * Create a voice stream and bind it to the synth device, which pulls from
 * it (through \p get) for as long as it is bound. NULL if there is no device.
 */
static SDL_AudioStream *prv_open_stream(dtr_audio_t            *aud,
                                        const SDL_AudioSpec    *spec,
                                        SDL_AudioStreamCallback get,
                                        void                   *userdata)
{
    SDL_AudioStream *stream;

    if (aud->synth_device == 0) {
        return NULL;
    }
    stream = SDL_CreateAudioStream(spec, NULL);
    if (stream == NULL) {
        return NULL;
    }
    SDL_SetAudioStreamGetCallback(stream, get, userdata);
    if (!SDL_BindAudioStream(aud->synth_device, stream)) {
        SDL_Log("synth: could not bind a voice to the audio device: %s", SDL_GetError());
        SDL_DestroyAudioStream(stream);
        return NULL;
    }
    return stream;
}

/*
 * Lock every music voice's stream, in channel order: the audio thread then reads none of
 * them until all are unlocked, so changes made meanwhile land on the same sample in each
 */
static void prv_lock_voices(dtr_synth_store_t *store)
{
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        if (store->play[ci].stream != NULL) {
            SDL_LockAudioStream(store->play[ci].stream);
        }
    }
}

static void prv_unlock_voices(dtr_synth_store_t *store)
{
    for (int32_t ci = DTR_SYNTH_CHANNELS - 1; ci >= 0; --ci) {
        if (store->play[ci].stream != NULL) {
            SDL_UnlockAudioStream(store->play[ci].stream);
        }
    }
}

/*
 * Change the cart's own waves; the voices are locked. A note that plays one whose steps change
 * goes over to the new shape from the level it is at, so that it does not click
 */
static void prv_put_waves(dtr_synth_store_t *store, const dtr_synth_waves_t *waves)
{
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        dtr_synth_voice_t *voice;
        int32_t            own;

        voice = &store->play[ci];
        own   = voice->latch_wave - DTR_WAVE_OWN;
        if (voice->playing && own >= 0 && own < DTR_WAVE_OWN_COUNT &&
            SDL_memcmp(store->waves.steps[own], waves->steps[own], sizeof(waves->steps[own])) !=
                0) {
            voice->xfade_base = voice->last_out;
            voice->xfade_len  = PARAM_XFADE;
            voice->xfade_rem  = PARAM_XFADE;
        }
    }
    store->waves = *waves;
}

static void prv_ensure_voice(dtr_synth_voice_t *v, dtr_audio_t *aud)
{
    SDL_AudioSpec spec;

    if (v->stream != NULL || aud == NULL) {
        return;
    }

    spec.freq     = DTR_SYNTH_SAMPLE_RATE;
    spec.format   = SDL_AUDIO_S16;
    spec.channels = 1;

    v->stream = prv_open_stream(aud, &spec, prv_voice_get, v);
}

static void prv_release_stream(SDL_AudioStream **stream)
{
    // Destroying a stream also unbinds it from the device
    if (*stream != NULL) {
        SDL_DestroyAudioStream(*stream);
        *stream = NULL;
    }
}

void dtr_synth_store_destroy(dtr_synth_store_t *store)
{
    if (store == NULL) {
        return;
    }
    for (int32_t idx = 0; idx < (int32_t)countof(store->play); ++idx) {
        prv_release_stream(&store->play[idx].stream);
        prv_release_stream(&store->notes[idx].stream);
        DTR_FREE(store->notes[idx].buf);
    }
    DTR_FREE(store);
}

static void prv_ensure_note_voice(dtr_synth_note_voice_t *nv, dtr_audio_t *aud)
{
    SDL_AudioSpec spec;

    if (nv->stream != NULL || aud == NULL) {
        return;
    }

    spec.freq     = DTR_SYNTH_SAMPLE_RATE;
    spec.format   = SDL_AUDIO_S16;
    spec.channels = 1;

    nv->stream = prv_open_stream(aud, &spec, prv_note_get, nv);
}

/**
 * Set a voice to play \p def from its start, for the music (muted or not) or as a sound; the
 * caller holds the stream lock
 */
static void
prv_voice_reset(dtr_synth_voice_t *v, const dtr_synth_sfx_t *def, bool is_music, bool muted)
{
    v->def         = def;
    v->phase       = 0.0f;
    v->note_idx    = 0;
    v->note_pos    = 0;
    v->total_pos   = 0;
    v->playing     = true;
    v->fade_out    = false;
    v->ended       = false;
    v->fade_rem    = 0;
    v->latch_pitch = def->notes[0].pitch;
    v->latch_wave  = def->notes[0].waveform;
    v->latch_fx    = def->notes[0].effect;
    v->prev_key    = DEFAULT_PREV_KEY;
    v->prev_vol    = 0.0f;
    v->smooth_vol  = (float)def->notes[0].volume / 7.0f;
    v->last_out    = 0.0f;
    v->xfade_base  = 0.0f;
    v->xfade_rem   = 0;
    v->muted       = muted;
    v->mute_gain   = muted ? 0.0f : 1.0f;
    v->is_music    = is_music;
    v->gain        = prv_voice_volume(v);
    v->env_off     = 0.0f;
    dtr_synth_noise_reset(&v->noise);
}

/** Start \p def on a voice, as a sound */
static void prv_voice_start(dtr_synth_voice_t *v, const dtr_synth_sfx_t *def)
{
    SDL_LockAudioStream(v->stream);
    /*
     * Drop what is queued so the sound starts at once; not while the voice counts the music
     * clock, which would then run ahead of the other channels by what was dropped
     */
    if (!v->mus_on) {
        SDL_ClearAudioStream(v->stream);
    }
    prv_voice_reset(v, def, false, false);
    SDL_UnlockAudioStream(v->stream);
}

/** Fade a playing voice out; the caller holds the stream lock */
static void prv_voice_fade(dtr_synth_voice_t *v)
{
    if (v->playing) {
        v->fade_out = true;
        v->fade_rem = FADE_SAMPLES;
    }
}

/*
 * The playing pattern ends on this sample: move on to the readied one. Each channel does
 * this on the same sample count, so they stay together. Not readied (the main thread
 * stalled for a whole pattern): wait for it, a little late
 */
static void prv_voice_music_tick(dtr_synth_voice_t *v)
{
    if (!v->mus_on || v->mus_left > 0 || !v->mus_next_set) {
        return;
    }
    if (v->mus_next_len <= 0) {
        if (v->mus_cur) {
            prv_voice_fade(v);
        }
        v->mus_on  = false;
        v->mus_cur = false;
    } else if (v->mus_next_def != NULL) {
        prv_voice_reset(v, v->mus_next_def, true, v->mus_next_muted);
        v->mus_cur  = true;
        v->mus_left = v->mus_next_len;
        v->mus_len  = v->mus_next_len;
    } else {
        // Free the channel if the last pattern had it; leave a sound effect alone
        if (v->mus_cur) {
            prv_voice_fade(v);
        }
        v->mus_cur  = false;
        v->mus_left = v->mus_next_len;
        v->mus_len  = v->mus_next_len;
    }
    v->mus_next_set = false;
    ++v->mus_gen;
}

static void prv_voice_stop(dtr_synth_voice_t *v)
{
    if (v->stream == NULL) {
        return;
    }
    SDL_LockAudioStream(v->stream);
    prv_voice_fade(v);
    SDL_UnlockAudioStream(v->stream);
}

static void prv_note_voice_stop(dtr_synth_note_voice_t *nv)
{
    if (nv->stream == NULL) {
        return;
    }
    SDL_LockAudioStream(nv->stream);
    if (nv->playing) {
        nv->fade_out = true;
        nv->fade_rem = FADE_SAMPLES;
    }
    SDL_UnlockAudioStream(nv->stream);
}

/** Read an envelope's four numbers, 0–255 each, from the optional arguments at \p first. */
static void
prv_read_envelope(JSContext *ctx, int argc, JSValueConst *argv, int first, dtr_synth_sfx_t *sfx)
{
    uint8_t *const out[4] = {
        &sfx->env_attack, &sfx->env_decay, &sfx->env_sustain, &sfx->env_release};

    for (int idx = 0; idx < 4; ++idx) {
        int32_t val;

        val       = dtr_api_opt_int(ctx, argc, argv, first + idx, 0);
        *out[idx] = (uint8_t)SDL_clamp(val, 0, 255);
    }
}

// ------------------------------------------------------------------
// synth.set(idx, notesArray, speed, loopStart, loopEnd, envAttack, envDecay, envSustain,
// envRelease)
//
// notesArray: [{pitch, waveform, volume, effect}, ...]  (32 entries)
// ------------------------------------------------------------------

static JSValue js_synth_set(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    dtr_synth_sfx_t    tmp; // build into local copy first
    int32_t            idx;
    JSValue            arr;
    int32_t            len;

    (void)this_val;
    if (argc < 2) {
        return JS_FALSE;
    }

    store = prv_store(ctx);
    idx   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    if (idx < 0 || idx >= DTR_SYNTH_MAX_SFX) {
        return JS_FALSE;
    }

    // null or a number has no "length": reading it would leave an exception pending
    if (!JS_IsObject(argv[1])) {
        return JS_FALSE;
    }

    SDL_memset(&tmp, 0, sizeof(dtr_synth_sfx_t));

    // Read notes array
    arr = argv[1];
    {
        JSValue len_val;

        len_val = JS_GetPropertyStr(ctx, arr, "length");
        JS_ToInt32(ctx, &len, len_val);
        JS_FreeValue(ctx, len_val);
    }
    if (len > DTR_SYNTH_NOTES) {
        len = DTR_SYNTH_NOTES;
    }

    for (int32_t nti = 0; nti < len; ++nti) {
        JSValue           elem;
        JSValue           val;
        dtr_synth_note_t *note;

        note = &tmp.notes[nti];
        elem = JS_GetPropertyUint32(ctx, arr, (uint32_t)nti);

        val = JS_GetPropertyStr(ctx, elem, "pitch");
        if (!JS_IsUndefined(val)) {
            int32_t v;

            JS_ToInt32(ctx, &v, val);
            if (v < 0)
                v = 0;
            if (v > 96)
                v = 96;
            note->pitch = (uint8_t)v;
        }
        JS_FreeValue(ctx, val);

        val = JS_GetPropertyStr(ctx, elem, "waveform");
        if (!JS_IsUndefined(val)) {
            int32_t v;

            JS_ToInt32(ctx, &v, val);
            if (v < 0)
                v = 0;
            if (v >= DTR_WAVE_TOTAL)
                v = DTR_WAVE_TOTAL - 1;
            note->waveform = (uint8_t)v;
        }
        JS_FreeValue(ctx, val);

        val = JS_GetPropertyStr(ctx, elem, "volume");
        if (!JS_IsUndefined(val)) {
            int32_t v;

            JS_ToInt32(ctx, &v, val);
            if (v < 0)
                v = 0;
            if (v > 7)
                v = 7;
            note->volume = (uint8_t)v;
        }
        JS_FreeValue(ctx, val);

        val = JS_GetPropertyStr(ctx, elem, "effect");
        if (!JS_IsUndefined(val)) {
            int32_t v;

            JS_ToInt32(ctx, &v, val);
            if (v < 0)
                v = 0;
            if (v > 7)
                v = 7;
            note->effect = (uint8_t)v;
        }
        JS_FreeValue(ctx, val);

        JS_FreeValue(ctx, elem);
    }

    {
        int32_t spd = dtr_api_opt_int(ctx, argc, argv, 2, 8);

        if (spd < 1)
            spd = 1;
        if (spd > DTR_SYNTH_MAX_SPEED)
            spd = DTR_SYNTH_MAX_SPEED;
        tmp.speed = (uint8_t)spd;
    }
    {
        int32_t ls = dtr_api_opt_int(ctx, argc, argv, 3, 0);
        int32_t le = dtr_api_opt_int(ctx, argc, argv, 4, 0);

        if (ls < 0)
            ls = 0;
        if (ls >= DTR_SYNTH_NOTES)
            ls = DTR_SYNTH_NOTES - 1;
        if (le < 0)
            le = 0;
        if (le >= DTR_SYNTH_NOTES)
            le = DTR_SYNTH_NOTES - 1;
        tmp.loop_start = (uint8_t)ls;
        tmp.loop_end   = (uint8_t)le;
    }

    prv_read_envelope(ctx, argc, argv, 5, &tmp);

    /*
     * Copy into the live def atomically under the audio stream lock.
     * Without this, the callback thread can read a half-written def
     * (e.g. after memset zeroed it but before notes were filled in).
     * Lock any voice that is currently playing this def.
     */
    // Every voice: one may take this def up at a pattern change while it is copied
    prv_lock_voices(store);
    SDL_memcpy(&store->defs[idx], &tmp, sizeof(dtr_synth_sfx_t));
    prv_unlock_voices(store);

    // Update count
    if (idx >= store->count) {
        store->count = idx + 1;
    }

    return JS_TRUE;
}

// ------------------------------------------------------------------
// synth.get(idx) → {notes, speed, loopStart, loopEnd}
// ------------------------------------------------------------------

static JSValue js_synth_get(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    dtr_synth_sfx_t   *def;
    int32_t            idx;
    JSValue            result;
    JSValue            notes_arr;

    (void)this_val;
    store = prv_store(ctx);
    idx   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    if (idx < 0 || idx >= DTR_SYNTH_MAX_SFX) {
        return JS_UNDEFINED;
    }

    def       = &store->defs[idx];
    result    = JS_NewObject(ctx);
    notes_arr = JS_NewArray(ctx);

    for (int32_t nti = 0; nti < DTR_SYNTH_NOTES; ++nti) {
        JSValue note_obj;

        note_obj = JS_NewObject(ctx);
        JS_SetPropertyStr(ctx, note_obj, "pitch", JS_NewInt32(ctx, def->notes[nti].pitch));
        JS_SetPropertyStr(ctx, note_obj, "waveform", JS_NewInt32(ctx, def->notes[nti].waveform));
        JS_SetPropertyStr(ctx, note_obj, "volume", JS_NewInt32(ctx, def->notes[nti].volume));
        JS_SetPropertyStr(ctx, note_obj, "effect", JS_NewInt32(ctx, def->notes[nti].effect));
        JS_SetPropertyUint32(ctx, notes_arr, (uint32_t)nti, note_obj);
    }

    JS_SetPropertyStr(ctx, result, "notes", notes_arr);
    JS_SetPropertyStr(ctx, result, "speed", JS_NewInt32(ctx, def->speed));
    JS_SetPropertyStr(ctx, result, "loopStart", JS_NewInt32(ctx, def->loop_start));
    JS_SetPropertyStr(ctx, result, "loopEnd", JS_NewInt32(ctx, def->loop_end));
    JS_SetPropertyStr(ctx, result, "envAttack", JS_NewInt32(ctx, def->env_attack));
    JS_SetPropertyStr(ctx, result, "envDecay", JS_NewInt32(ctx, def->env_decay));
    JS_SetPropertyStr(ctx, result, "envSustain", JS_NewInt32(ctx, def->env_sustain));
    JS_SetPropertyStr(ctx, result, "envRelease", JS_NewInt32(ctx, def->env_release));

    return result;
}

// ------------------------------------------------------------------
// synth.setWave(idx, steps) → bool
//
// One of the cart's own waves, 8 to 15: 64 steps from -127 to 127. They are
// rounded and kept in that range, and what is no number is 0.
// ------------------------------------------------------------------

static JSValue
js_synth_set_wave(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    dtr_synth_waves_t  waves;
    int8_t             steps[DTR_WAVE_STEPS];
    int32_t            idx;
    int64_t            len;

    (void)this_val;
    store = prv_store(ctx);
    idx   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    if (argc < 2 || idx < DTR_WAVE_OWN || idx >= DTR_WAVE_TOTAL) {
        return JS_FALSE;
    }
    if (!JS_IsObject(argv[1])) {
        return JS_FALSE;
    }
    if (JS_GetLength(ctx, argv[1], &len) < 0) {
        return JS_EXCEPTION;
    }
    if (len != DTR_WAVE_STEPS) {
        return JS_FALSE;
    }
    for (uint32_t si = 0; si < DTR_WAVE_STEPS; ++si) {
        JSValue val;
        double  step;
        int     err;

        val = JS_GetPropertyUint32(ctx, argv[1], si);
        err = JS_ToFloat64(ctx, &step, val);
        JS_FreeValue(ctx, val);
        if (err != 0) {
            return JS_EXCEPTION;
        }
        if (SDL_isnan(step)) {
            step = 0.0;
        }
        step      = SDL_clamp(step, (double)-DTR_WAVE_STEP_MAX, (double)DTR_WAVE_STEP_MAX);
        steps[si] = (int8_t)SDL_lround(step);
    }

    waves = store->waves;
    SDL_memcpy(waves.steps[idx - DTR_WAVE_OWN], steps, sizeof(steps));
    prv_lock_voices(store);
    prv_put_waves(store, &waves);
    prv_unlock_voices(store);
    return JS_TRUE;
}

// ------------------------------------------------------------------
// synth.getWave(idx) → its 64 steps, or undefined
// ------------------------------------------------------------------

static JSValue
js_synth_get_wave(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    const dtr_synth_store_t *store;
    int32_t                  idx;
    JSValue                  arr;

    (void)this_val;
    store = prv_store(ctx);
    idx   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    if (idx < DTR_WAVE_OWN || idx >= DTR_WAVE_TOTAL) {
        return JS_UNDEFINED;
    }
    arr = JS_NewArray(ctx);
    for (uint32_t si = 0; si < DTR_WAVE_STEPS; ++si) {
        JS_SetPropertyUint32(
            ctx, arr, si, JS_NewInt32(ctx, store->waves.steps[idx - DTR_WAVE_OWN][si]));
    }
    return arr;
}

// ------------------------------------------------------------------
// synth.play(idx, channel?)
//
// Starts real-time synthesis playback of the given SFX definition.
// The audio callback reads directly from store->defs[idx], so edits
// are heard instantly with no buffer swap and no clicks.
// ------------------------------------------------------------------

static JSValue js_synth_play(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    dtr_audio_t       *aud;
    int32_t            idx;
    int32_t            channel;
    int32_t            sample_offset;

    (void)this_val;
    store         = prv_store(ctx);
    aud           = AUD(ctx);
    idx           = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    channel       = dtr_api_opt_int(ctx, argc, argv, 1, 0);
    sample_offset = dtr_api_opt_int(ctx, argc, argv, 2, 0);

    if (idx < 0 || idx >= DTR_SYNTH_MAX_SFX) {
        return JS_UNDEFINED;
    }
    if (aud == NULL || channel < 0 || channel >= 4) {
        return JS_UNDEFINED;
    }

    prv_ensure_voice(&store->play[channel], aud);
    if (store->play[channel].stream == NULL) {
        return JS_UNDEFINED; // no synth device: nothing would ever play it
    }

    /*
     * If already playing this def and sample_offset > 0, it's a mid-play
     * edit — the callback is already reading from the live definition,
     * so nothing to do.
     */
    if (sample_offset > 0) {
        bool same;

        SDL_LockAudioStream(store->play[channel].stream);
        same = store->play[channel].playing && store->play[channel].def == &store->defs[idx];
        SDL_UnlockAudioStream(store->play[channel].stream);
        if (same) {
            return JS_UNDEFINED;
        }
    }

    // Fresh start
    prv_voice_start(&store->play[channel], &store->defs[idx]);

    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// synth.playNote(pitch, waveform, volume, effect, speed, channel?, envAttack?, envDecay?,
//                envSustain?, envRelease?)
//
// Renders a single note and plays it on a channel, where it cuts off the note before it.
// ------------------------------------------------------------------

static JSValue
js_synth_play_note(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t      *store;
    dtr_audio_t            *aud;
    dtr_synth_sfx_t         tmp;
    dtr_synth_note_voice_t *note;
    int32_t                 channel;
    int16_t                *pcm;
    size_t                  pcm_len;

    (void)this_val;
    if (argc < 2) {
        return JS_UNDEFINED;
    }

    store   = prv_store(ctx);
    aud     = AUD(ctx);
    channel = dtr_api_opt_int(ctx, argc, argv, 5, 0);

    if (aud == NULL || channel < 0 || channel >= DTR_SYNTH_CHANNELS) {
        return JS_UNDEFINED;
    }

    // Build a 1-note SFX
    SDL_memset(&tmp, 0, sizeof(tmp));
    tmp.notes[0].pitch    = (uint8_t)dtr_api_opt_int(ctx, argc, argv, 0, 0);
    tmp.notes[0].waveform = (uint8_t)dtr_api_opt_int(ctx, argc, argv, 1, 0);
    tmp.notes[0].volume   = (uint8_t)dtr_api_opt_int(ctx, argc, argv, 2, 5);
    tmp.notes[0].effect   = (uint8_t)dtr_api_opt_int(ctx, argc, argv, 3, 0);
    tmp.speed             = (uint8_t)dtr_api_opt_int(ctx, argc, argv, 4, 8);
    tmp.loop_start        = 0;
    tmp.loop_end          = 0;
    prv_read_envelope(ctx, argc, argv, 6, &tmp);

    pcm = dtr_synth_render(&tmp, &store->waves, &pcm_len);
    if (pcm == NULL) {
        return JS_UNDEFINED;
    }

    // Truncate to 1 note and apply fade ramps to avoid clicks
    {
        int32_t spn;
        int32_t ramp;
        int32_t rl;

        spn = dtr_synth_samples_per_note(tmp.speed);
        if ((size_t)spn < pcm_len) {
            pcm_len = (size_t)spn;
        }

        ramp = 64;
        rl   = (int32_t)pcm_len;
        if (ramp > rl) {
            ramp = rl;
        }

        // Fade-in
        for (int32_t ri = 0; ri < ramp; ++ri) {
            float t;

            t       = (float)(ri + 1) / (float)ramp;
            pcm[ri] = (int16_t)((float)pcm[ri] * t);
        }

        // Fade-out
        for (int32_t ri = 0; ri < ramp; ++ri) {
            float t;

            t                   = (float)(ramp - ri) / (float)ramp;
            pcm[rl - ramp + ri] = (int16_t)((float)pcm[rl - ramp + ri] * t);
        }
    }

    // Free the channel's previous note safely under the stream lock
    note = &store->notes[channel];
    prv_ensure_note_voice(note, aud);
    if (note->stream == NULL) {
        DTR_FREE(pcm); // no synth device: nothing would ever play it
        return JS_UNDEFINED;
    }

    {
        int16_t *old_buf;

        SDL_LockAudioStream(note->stream);
        SDL_ClearAudioStream(note->stream); // flush stale data
        // Capture previous amplitude for crossfade
        note->xfade_base = note->last_out;
        note->xfade_rem  = note->playing ? NOTE_XFADE : 0;
        if (!note->playing) {
            note->gain = store->volumes[0];
        }
        old_buf        = note->buf;
        note->buf      = pcm;
        note->buf_len  = pcm_len;
        note->pos      = 0;
        note->playing  = true;
        note->fade_out = false;
        note->fade_rem = 0;
        SDL_UnlockAudioStream(note->stream);

        // Now safe to free — callback can no longer access old_buf
        if (old_buf != NULL && old_buf != pcm) {
            DTR_FREE(old_buf);
        }
    }

    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// synth.stop(channel?)
// ------------------------------------------------------------------

static JSValue js_synth_stop(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    int32_t            channel;

    (void)this_val;
    store   = prv_store(ctx);
    channel = dtr_api_opt_int(ctx, argc, argv, 0, -1);

    if (channel >= 0 && channel < 4) {
        prv_voice_stop(&store->play[channel]);
        prv_note_voice_stop(&store->notes[channel]);
    } else {
        for (int32_t vi = 0; vi < 4; ++vi) {
            prv_voice_stop(&store->play[vi]);
            prv_note_voice_stop(&store->notes[vi]);
        }
    }
    return JS_UNDEFINED;
}

// ------------------------------------------------------------------
// synth.playing() → bool
//
// Returns true if the pattern voice is currently playing.
// ------------------------------------------------------------------

static JSValue js_synth_playing(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    int32_t            channel;

    (void)this_val;
    store   = prv_store(ctx);
    channel = dtr_api_opt_int(ctx, argc, argv, 0, 0);

    if (channel >= 0 && channel < 4) {
        dtr_synth_voice_t *v = &store->play[channel];
        SDL_LockAudioStream(v->stream);
        bool p = v->playing;
        SDL_UnlockAudioStream(v->stream);
        return JS_NewBool(ctx, p);
    }
    return JS_NewBool(ctx, false);
}

// ------------------------------------------------------------------
// synth.noteIdx() → int
//
// Returns the current note index of the pattern voice, or -1.
// ------------------------------------------------------------------

static JSValue
js_synth_note_idx(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    int32_t            channel;

    (void)this_val;
    store   = prv_store(ctx);
    channel = dtr_api_opt_int(ctx, argc, argv, 0, 0);

    if (channel >= 0 && channel < 4) {
        dtr_synth_voice_t *v = &store->play[channel];
        SDL_LockAudioStream(v->stream);
        bool    p   = v->playing;
        int32_t idx = v->note_idx;
        SDL_UnlockAudioStream(v->stream);
        if (p) {
            return JS_NewInt32(ctx, idx);
        }
    }
    return JS_NewInt32(ctx, -1);
}

// ------------------------------------------------------------------
// synth.count()
// ------------------------------------------------------------------

static JSValue js_synth_count(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    (void)this_val;
    (void)argc;
    (void)argv;
    return JS_NewInt32(ctx, prv_store(ctx)->count);
}

// ------------------------------------------------------------------
// synth.noteName(pitch) → "C-4"
// ------------------------------------------------------------------

static JSValue
js_synth_note_name(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t pitch;

    (void)this_val;
    pitch = dtr_api_opt_int(ctx, argc, argv, 0, 0);
    return JS_NewString(ctx, dtr_synth_note_name((uint8_t)pitch));
}

// ------------------------------------------------------------------
// synth.waveNames() → ["triangle","tiltsaw","saw",...]
// ------------------------------------------------------------------

static const char *prv_wave_names[] = {
    "triangle",
    "tiltsaw",
    "saw",
    "square",
    "pulse",
    "organ",
    "noise",
    "phaser",
};

static JSValue
js_synth_wave_names(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    JSValue arr;

    (void)this_val;
    (void)argc;
    (void)argv;

    arr = JS_NewArray(ctx);
    for (int32_t idx = 0; idx < DTR_WAVE_COUNT; ++idx) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)idx, JS_NewString(ctx, prv_wave_names[idx]));
    }
    return arr;
}

// ------------------------------------------------------------------
// synth.fxNames() → ["none","slide up","slide down",...]
// ------------------------------------------------------------------

static const char *prv_fx_names[] = {
    "none",
    "slide",
    "vibrato",
    "drop",
    "fade in",
    "fade out",
    "arp fast",
    "arp slow",
};

static JSValue
js_synth_fx_names(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    JSValue arr;

    (void)this_val;
    (void)argc;
    (void)argv;

    arr = JS_NewArray(ctx);
    for (int32_t idx = 0; idx < DTR_FX_COUNT; ++idx) {
        JS_SetPropertyUint32(ctx, arr, (uint32_t)idx, JS_NewString(ctx, prv_fx_names[idx]));
    }
    return arr;
}

// ------------------------------------------------------------------
// synth.render(idx) → ArrayBuffer (PCM S16 mono 44100)
// ------------------------------------------------------------------

static JSValue js_synth_render(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    int32_t            idx;
    int16_t           *pcm;
    size_t             pcm_len;
    JSValue            result;

    (void)this_val;
    store = prv_store(ctx);
    idx   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    if (idx < 0 || idx >= DTR_SYNTH_MAX_SFX) {
        return JS_UNDEFINED;
    }

    pcm = dtr_synth_render(&store->defs[idx], &store->waves, &pcm_len);
    if (pcm == NULL) {
        return JS_UNDEFINED;
    }

    result = JS_NewArrayBufferCopy(ctx, (const uint8_t *)pcm, pcm_len * sizeof(int16_t));
    DTR_FREE(pcm);
    return result;
}

// ------------------------------------------------------------------
// synth.exportWav(idx, path) — render SFX and write WAV to disk
// ------------------------------------------------------------------

static JSValue
js_synth_export_wav(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    dtr_synth_store_t *store;
    dtr_console_t     *con;
    int32_t            idx;
    const char        *rel;
    char               full[1024];
    int16_t           *pcm;
    size_t             pcm_len;
    size_t             data_bytes;
    size_t             file_size;
    uint8_t           *wav;
    uint8_t           *pos;

    (void)this_val;
    if (argc < 2) {
        return JS_FALSE;
    }

    store = prv_store(ctx);
    con   = CON(ctx);
    idx   = dtr_api_opt_int(ctx, argc, argv, 0, -1);
    if (idx < 0 || idx >= DTR_SYNTH_MAX_SFX) {
        return JS_FALSE;
    }

    rel = JS_ToCString(ctx, argv[1]);
    if (rel == NULL) {
        return JS_FALSE;
    }

    // Only inside the cart's folder: not outside it, and not into a cart file
    if (dtr_cart_fs_is_archive(con->cart) ||
        !dtr_cart_fs_resolve_for(
            con->cart, rel, DTR_CART_FS_WRITE, con->is_editor, full, sizeof(full))) {
        JS_FreeCString(ctx, rel);
        return JS_FALSE;
    }
    JS_FreeCString(ctx, rel);

    pcm = dtr_synth_render(&store->defs[idx], &store->waves, &pcm_len);
    if (pcm == NULL) {
        return JS_FALSE;
    }

    data_bytes = pcm_len * sizeof(int16_t);
    file_size  = 44 + data_bytes;

    wav = (uint8_t *)DTR_CALLOC(file_size, 1);
    if (wav == NULL) {
        DTR_FREE(pcm);
        return JS_FALSE;
    }

    // WAV header (44 bytes, PCM S16 mono 44100)
    pos = wav;

    // RIFF chunk
    SDL_memcpy(pos, "RIFF", 4);
    pos += 4;
    {
        uint32_t chunk_size;

        chunk_size = (uint32_t)(file_size - 8);
        pos[0]     = (uint8_t)(chunk_size);
        pos[1]     = (uint8_t)(chunk_size >> 8);
        pos[2]     = (uint8_t)(chunk_size >> 16);
        pos[3]     = (uint8_t)(chunk_size >> 24);
        pos += 4;
    }
    SDL_memcpy(pos, "WAVE", 4);
    pos += 4;

    // fmt sub-chunk
    SDL_memcpy(pos, "fmt ", 4);
    pos += 4;
    pos[0] = 16;
    pos[1] = 0;
    pos[2] = 0;
    pos[3] = 0;
    pos += 4; // sub-chunk size
    pos[0] = 1;
    pos[1] = 0;
    pos += 2; // PCM format
    pos[0] = 1;
    pos[1] = 0;
    pos += 2; // mono
    {
        uint32_t sr;

        sr     = DTR_SYNTH_SAMPLE_RATE;
        pos[0] = (uint8_t)(sr);
        pos[1] = (uint8_t)(sr >> 8);
        pos[2] = (uint8_t)(sr >> 16);
        pos[3] = (uint8_t)(sr >> 24);
        pos += 4; // sample rate
    }
    {
        uint32_t byte_rate;

        byte_rate = DTR_SYNTH_SAMPLE_RATE * 2; // mono * 16-bit
        pos[0]    = (uint8_t)(byte_rate);
        pos[1]    = (uint8_t)(byte_rate >> 8);
        pos[2]    = (uint8_t)(byte_rate >> 16);
        pos[3]    = (uint8_t)(byte_rate >> 24);
        pos += 4; // byte rate
    }
    pos[0] = 2;
    pos[1] = 0;
    pos += 2; // block align
    pos[0] = 16;
    pos[1] = 0;
    pos += 2; // bits per sample

    // data sub-chunk
    SDL_memcpy(pos, "data", 4);
    pos += 4;
    {
        uint32_t ds;

        ds     = (uint32_t)data_bytes;
        pos[0] = (uint8_t)(ds);
        pos[1] = (uint8_t)(ds >> 8);
        pos[2] = (uint8_t)(ds >> 16);
        pos[3] = (uint8_t)(ds >> 24);
        pos += 4;
    }

    SDL_memcpy(pos, pcm, data_bytes);
    DTR_FREE(pcm);

    if (!SDL_SaveFile(full, wav, file_size)) {
        DTR_FREE(wav);
        return JS_FALSE;
    }

    DTR_FREE(wav);
    return JS_TRUE;
}

// ------------------------------------------------------------------
// synth.pitchFreq(pitch) → float (Hz)
// ------------------------------------------------------------------

static JSValue
js_synth_pitch_freq(JSContext *ctx, JSValueConst this_val, int argc, JSValueConst *argv)
{
    int32_t pitch;

    (void)this_val;
    pitch = dtr_api_opt_int(ctx, argc, argv, 0, 0);
    if (pitch < 0 || pitch > 96) {
        return JS_NewFloat64(ctx, 0.0);
    }
    return JS_NewFloat64(ctx, (double)dtr_synth_pitch_freq((uint8_t)pitch));
}

// ------------------------------------------------------------------
// Loading sound banks
// ------------------------------------------------------------------

void dtr_synth_api_load_sfx(dtr_synth_store_t       *store,
                            const dtr_synth_sfx_t   *defs,
                            const dtr_synth_waves_t *waves,
                            const dtr_synth_name_t  *names)
{
    if (store == NULL || defs == NULL || waves == NULL) {
        return;
    }

    // Voices read their def from the audio thread: swap the bank under their locks
    for (int32_t vi = 0; vi < DTR_SYNTH_CHANNELS; ++vi) {
        if (store->play[vi].stream != NULL) {
            SDL_LockAudioStream(store->play[vi].stream);
        }
    }
    SDL_memcpy(store->defs, defs, sizeof(store->defs));
    prv_put_waves(store, waves);
    for (int32_t vi = 0; vi < DTR_SYNTH_CHANNELS; ++vi) {
        if (store->play[vi].stream != NULL) {
            SDL_UnlockAudioStream(store->play[vi].stream);
        }
    }

    // Slots a bank leaves out have speed 0; synth.set never stores that
    store->count = 0;
    for (int32_t idx = 0; idx < DTR_SYNTH_MAX_SFX; ++idx) {
        if (store->defs[idx].speed > 0) {
            store->count = idx + 1;
        }
    }
    dtr_synth_api_set_names(store, names, false);
}

static void prv_music_ready_next(dtr_synth_store_t *store);

void dtr_synth_api_load_music(dtr_synth_store_t         *store,
                              const dtr_synth_pattern_t *patterns,
                              const dtr_synth_name_t    *names)
{
    if (store != NULL && patterns != NULL) {
        SDL_memcpy(store->patterns, patterns, sizeof(store->patterns));
        // A channel with no SFX there is plays nothing, as one with -1 does: no pattern
        // reads past the bank, whatever it was given
        for (int32_t idx = 0; idx < DTR_SYNTH_MAX_PATTERNS; ++idx) {
            for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
                int16_t *sfx = &store->patterns[idx].sfx[ci];

                if (*sfx < -1 || *sfx >= DTR_SYNTH_MAX_SFX) {
                    *sfx = -1;
                }
            }
        }
        dtr_synth_api_set_names(store, names, true);
        prv_music_ready_next(store); // the next pattern comes from the new ones
    }
}

void dtr_synth_api_copy(dtr_synth_store_t *dst, const dtr_synth_store_t *src, bool sfx, bool music)
{
    if (dst == NULL || src == NULL || dst == src) {
        return;
    }
    if (sfx) {
        dtr_synth_api_load_sfx(dst, src->defs, &src->waves, src->sfx_names);
    }
    if (music) {
        dtr_synth_api_load_music(dst, src->patterns, src->mus_names);
    }
}

// ------------------------------------------------------------------
// Names
// ------------------------------------------------------------------

_Static_assert(DTR_SYNTH_MAX_SFX == DTR_SYNTH_MAX_PATTERNS, "the two lists of names are as long");

void dtr_synth_api_set_names(dtr_synth_store_t *store, const dtr_synth_name_t *names, bool music)
{
    dtr_synth_name_t *dst;

    if (store == NULL) {
        return;
    }
    dst = music ? store->mus_names : store->sfx_names;
    if (names == NULL) {
        SDL_memset(dst, 0, sizeof(store->sfx_names));
    } else {
        SDL_memcpy(dst, names, sizeof(store->sfx_names));
    }
}

int32_t dtr_synth_api_find(const dtr_synth_store_t *store, const char *name, bool music)
{
    const dtr_synth_name_t *names;

    // A slot with no name is not one called ""
    if (store == NULL || name == NULL || name[0] == '\0') {
        return -1;
    }
    names = music ? store->mus_names : store->sfx_names;
    for (int32_t idx = 0; idx < DTR_SYNTH_MAX_SFX; ++idx) {
        // As many bytes as a slot keeps, so that a longer name finds its own
        if (SDL_strncmp(names[idx].text, name, DTR_SYNTH_NAME_SIZE - 1) == 0) {
            return idx;
        }
    }
    return -1;
}

const dtr_synth_sfx_t *dtr_synth_api_sfx(const dtr_synth_store_t *store, int32_t idx)
{
    if (store == NULL || idx < 0 || idx >= DTR_SYNTH_MAX_SFX) {
        return NULL;
    }
    return &store->defs[idx];
}

const dtr_synth_waves_t *dtr_synth_api_waves(const dtr_synth_store_t *store)
{
    return store == NULL ? NULL : &store->waves;
}

const char *dtr_synth_api_name(const dtr_synth_store_t *store, int32_t idx, bool music)
{
    if (store == NULL || idx < 0 || idx >= DTR_SYNTH_MAX_SFX) {
        return NULL;
    }
    return music ? store->mus_names[idx].text : store->sfx_names[idx].text;
}

/** Say in the log, and in the editor's console, that nothing has a name */
static void prv_warn_no_name(dtr_console_t *con, const char *name, bool music)
{
    char text[160];

    SDL_snprintf(text,
                 sizeof(text),
                 music ? "mus.play: no pattern is named \"%s\"" :
                         "sfx.play: no sound is named \"%s\"",
                 name);
    SDL_LogWarn(SDL_LOG_CATEGORY_APPLICATION, "%s", text);
#if DEV_BUILD
    dtr_host_log(con->host, con, DTR_DEV_WARNING, text);
#else
    (void)con;
#endif
}

bool dtr_synth_api_slot_arg(JSContext *ctx, int argc, JSValueConst *argv, bool music, int32_t *out)
{
    dtr_console_t *con;
    const char    *name;

    if (argc < 1 || !JS_IsString(argv[0])) {
        *out = dtr_api_opt_int(ctx, argc, argv, 0, 0);
        return true;
    }
    name = JS_ToCString(ctx, argv[0]);
    if (name == NULL) {
        return false;
    }
    con  = dtr_api_get_console(ctx);
    *out = dtr_synth_api_find(con->synth, name, music);
    if (*out < 0) {
        prv_warn_no_name(con, name, music);
    }
    JS_FreeCString(ctx, name);
    return true;
}

// ------------------------------------------------------------------
// Music player
// ------------------------------------------------------------------

static bool prv_pattern_has_sfx(const dtr_synth_pattern_t *pat)
{
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        if (pat->sfx[ci] >= 0) {
            return true;
        }
    }
    return false;
}

/** Seconds a pattern lasts: speed / 4 of its slowest channel, as the editor times it. */
static double prv_pattern_seconds(const dtr_synth_store_t *store, const dtr_synth_pattern_t *pat)
{
    double longest;

    longest = 0.0;
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        uint8_t speed;
        double  secs;

        if (pat->sfx[ci] < 0) {
            continue;
        }
        speed = store->defs[pat->sfx[ci]].speed;
        if (speed == 0) {
            speed = 16; // an empty slot, which the editor times at its default
        }
        secs = (double)speed / 4.0;
        if (secs > longest) {
            longest = secs;
        }
    }
    return longest;
}

/**
 * True if the playing music pattern has an SFX on \p channel. It goes by the
 * pattern as it started, so a mus.set on it changes nothing until it next
 * starts. With the clock the voice knows best, as it moves on before this
 * thread hears of it: hold its stream lock, and act on the answer under it.
 */
static bool prv_music_used(const dtr_synth_store_t *store, int32_t channel, bool clock)
{
    const dtr_synth_voice_t *voice;

    voice = &store->play[channel];
    if (clock && voice->stream != NULL) {
        return voice->mus_on && voice->mus_cur;
    }
    return store->mus_pattern >= 0 && store->mus_started.sfx[channel] >= 0;
}

static bool prv_music_uses(const dtr_synth_store_t *store, int32_t channel)
{
    return prv_music_used(store, channel, store->mus_clock);
}

/** The pattern after the playing one \p cur, following its flag; -1 to stop. */
static int32_t prv_next_pattern(const dtr_synth_store_t *store, int32_t cur)
{
    uint8_t flags;

    if (store->mus_round) {
        return cur;
    }
    flags = store->mus_started.flags;
    if (flags == DTR_MUS_FLAG_STOP) {
        return -1;
    }
    if (flags == DTR_MUS_FLAG_LOOP_BACK) {
        for (int32_t idx = cur - 1; idx >= 0; --idx) {
            if (store->patterns[idx].flags == DTR_MUS_FLAG_LOOP_START) {
                return idx;
            }
        }
        return 0;
    }
    return (cur + 1 < DTR_SYNTH_MAX_PATTERNS) ? cur + 1 : -1;
}

/** Samples a pattern lasts at the synth's rate */
static int32_t prv_pattern_samples(const dtr_synth_store_t *store, const dtr_synth_pattern_t *pat)
{
    return (int32_t)((prv_pattern_seconds(store, pat) * (double)DTR_SYNTH_SAMPLE_RATE) + 0.5);
}

/** True if every voice has moved on as far as this thread has seen; the caller holds the locks */
static bool prv_voices_settled(const dtr_synth_store_t *store)
{
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        if (store->play[ci].mus_gen != store->mus_gen) {
            return false;
        }
    }
    return true;
}

/*
 * A voice overdue for the next pattern counts below zero, and the device may have pulled
 * some voices further than others. Shift every count by the most overdue so all reach zero,
 * and start the next pattern, on the same sample. The caller holds the locks.
 */
static void prv_voices_realign(dtr_synth_store_t *store)
{
    int32_t least;

    least = 0;
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        if (store->play[ci].mus_on && store->play[ci].mus_left < least) {
            least = store->play[ci].mus_left;
        }
    }
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS && least < 0; ++ci) {
        if (store->play[ci].mus_on) {
            store->play[ci].mus_left -= least;
        }
    }
}

/*
 * The playing pattern lasts as long as its SFX speeds say now (synth.set, an asset push):
 * move its end by the change, as the frame-timed player did
 */
static void prv_music_retime(dtr_synth_store_t *store)
{
    int32_t len;

    if (!store->mus_clock || store->mus_pattern < 0) {
        return;
    }
    len = prv_pattern_samples(store, &store->mus_started);
    prv_lock_voices(store);
    if (prv_voices_settled(store)) {
        for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
            dtr_synth_voice_t *voice;

            voice = &store->play[ci];
            if (voice->mus_on && voice->mus_len != len) {
                voice->mus_left += len - voice->mus_len;
                voice->mus_len = len;
            }
        }
        prv_voices_realign(store);
    }
    prv_unlock_voices(store);
}

/*
 * Ready the pattern after the playing one in every voice, for them to move on to on the
 * sample it ends. Not once any voice has moved on: the next update readies the one after.
 */
static void prv_music_ready_next(dtr_synth_store_t *store)
{
    dtr_synth_pattern_t pat;
    int32_t             next;
    int32_t             len;

    if (!store->mus_clock || store->mus_pattern < 0) {
        return;
    }
    next = prv_next_pattern(store, store->mus_pattern);
    if (next >= 0 && !prv_pattern_has_sfx(&store->patterns[next])) {
        next = -1;
    }
    len = 0;
    SDL_memset(&pat, 0, sizeof(pat));
    if (next >= 0) {
        pat = store->patterns[next];
        len = prv_pattern_samples(store, &pat);
    }

    prv_lock_voices(store);
    if (!prv_voices_settled(store)) {
        prv_unlock_voices(store);
        return;
    }
    store->mus_next     = next;
    store->mus_next_pat = pat;
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        dtr_synth_voice_t *voice;
        int16_t            sfx;

        voice = &store->play[ci];
        sfx   = -1;
        if (next >= 0) {
            sfx = pat.sfx[ci];
        }
        voice->mus_next_def   = sfx >= 0 ? &store->defs[sfx] : NULL;
        voice->mus_next_muted = store->mus_mute[ci];
        voice->mus_next_len   = len;
        voice->mus_next_set   = true;
    }
    prv_voices_realign(store); // a late one starts on the same sample in every channel
    prv_unlock_voices(store);
}

static void prv_pattern_start(dtr_synth_store_t *store, dtr_audio_t *aud, int32_t pattern)
{
    const dtr_synth_pattern_t *pat;
    int32_t                    len;
    bool                       was_clock;

    pat = &store->patterns[pattern];
    len = prv_pattern_samples(store, pat);

    // What the last pattern used is told the way it was kept, clock or not
    was_clock = store->mus_clock;

    // The clock needs every channel, also those this pattern leaves silent
    store->mus_clock = true;
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        prv_ensure_voice(&store->play[ci], aud);
        store->mus_clock = store->mus_clock && store->play[ci].stream != NULL;
    }

    // All channels start on the same sample
    prv_lock_voices(store);
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        dtr_synth_voice_t *voice;

        voice = &store->play[ci];
        if (voice->stream == NULL) {
            continue;
        }
        // Flush stale data: a channel that starts plays at once, and every channel counts from here
        if (pat->sfx[ci] >= 0 || store->mus_clock) {
            SDL_ClearAudioStream(voice->stream);
        }
        if (pat->sfx[ci] >= 0) {
            prv_voice_reset(voice, &store->defs[pat->sfx[ci]], true, store->mus_mute[ci]);
        } else if (prv_music_used(store, ci, was_clock)) {
            // Free the channel if the last pattern had it; leave a sound effect alone
            prv_voice_fade(voice);
        }
        voice->mus_on       = store->mus_clock;
        voice->mus_cur      = pat->sfx[ci] >= 0;
        voice->mus_left     = len;
        voice->mus_len      = len;
        voice->mus_next_set = false;
        voice->mus_gen      = 0;
    }
    prv_unlock_voices(store);

    store->mus_gen     = 0;
    store->mus_next    = -1;
    store->mus_started = *pat;
    store->mus_pattern = pattern;
    store->mus_elapsed = 0.0;
    prv_music_ready_next(store);
}

static bool prv_music_play(dtr_synth_store_t *store, dtr_audio_t *aud, int32_t pattern, bool round)
{
    if (store == NULL) {
        return false;
    }
    dtr_synth_music_stop(store);
    if (aud == NULL || pattern < 0 || pattern >= DTR_SYNTH_MAX_PATTERNS ||
        !prv_pattern_has_sfx(&store->patterns[pattern])) {
        return false;
    }
    store->mus_round = round;
    prv_pattern_start(store, aud, pattern);
    return true;
}

bool dtr_synth_music_play(dtr_synth_store_t *store, dtr_audio_t *aud, int32_t pattern)
{
    return prv_music_play(store, aud, pattern, false);
}

bool dtr_synth_music_play_round(dtr_synth_store_t *store, dtr_audio_t *aud, int32_t pattern)
{
    return prv_music_play(store, aud, pattern, true);
}

void dtr_synth_music_stop(dtr_synth_store_t *store)
{
    if (store == NULL || store->mus_pattern < 0) {
        return;
    }
    prv_lock_voices(store);
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        dtr_synth_voice_t *voice;

        voice = &store->play[ci];
        if (prv_music_uses(store, ci) && voice->stream != NULL) {
            prv_voice_fade(voice);
        }
        voice->mus_on       = false;
        voice->mus_cur      = false;
        voice->mus_next_set = false;
    }
    prv_unlock_voices(store);
    store->mus_pattern = -1;
    store->mus_elapsed = 0.0;
}

int32_t dtr_synth_music_current(const dtr_synth_store_t *store)
{
    return store != NULL ? store->mus_pattern : -1;
}

bool dtr_synth_music_set(dtr_synth_store_t *store, int32_t idx, const dtr_synth_pattern_t *pat)
{
    if (store == NULL || pat == NULL || idx < 0 || idx >= DTR_SYNTH_MAX_PATTERNS ||
        pat->flags >= DTR_MUS_FLAG_COUNT) {
        return false;
    }
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        // A pattern's SFX index reads the bank: one past it would read past its end
        if (pat->sfx[ci] < -1 || pat->sfx[ci] >= DTR_SYNTH_MAX_SFX) {
            return false;
        }
    }
    // The music player reads patterns on this thread only. A playing pattern
    // goes on as it started (mus_started): the change is heard when it next starts
    store->patterns[idx] = *pat;
    // The voices hold the next pattern as readied: ready it again from the patterns as they are
    prv_music_ready_next(store);
    return true;
}

bool dtr_synth_music_get(const dtr_synth_store_t *store, int32_t idx, dtr_synth_pattern_t *out)
{
    if (store == NULL || out == NULL || idx < 0 || idx >= DTR_SYNTH_MAX_PATTERNS) {
        return false;
    }
    *out = store->patterns[idx];
    return true;
}

void dtr_synth_music_mute(dtr_synth_store_t *store, int32_t channel, bool muted)
{
    dtr_synth_voice_t *voice;

    if (store == NULL || channel < 0 || channel >= DTR_SYNTH_CHANNELS) {
        return;
    }
    store->mus_mute[channel] = muted;
    voice                    = &store->play[channel];
    if (voice->stream == NULL) {
        return;
    }
    SDL_LockAudioStream(voice->stream);
    // A sound effect on a channel the music is not using is not the music's to mute
    if (prv_music_uses(store, channel)) {
        voice->muted = muted;
    }
    voice->mus_next_muted = muted; // the next pattern's too, if the voice has it readied
    SDL_UnlockAudioStream(voice->stream);
}

void dtr_synth_set_volume(dtr_synth_store_t *store, bool music, float vol)
{
    if (store == NULL) {
        return;
    }
    if (!(vol >= 0.0f)) {
        vol = 0.0f; // also catches NaN
    }
    if (vol > 1.0f) {
        vol = 1.0f;
    }
    prv_lock_voices(store);
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        if (store->notes[ci].stream != NULL) {
            SDL_LockAudioStream(store->notes[ci].stream);
        }
    }
    store->volumes[music ? 1 : 0] = vol;
    for (int32_t ci = DTR_SYNTH_CHANNELS - 1; ci >= 0; --ci) {
        if (store->notes[ci].stream != NULL) {
            SDL_UnlockAudioStream(store->notes[ci].stream);
        }
    }
    prv_unlock_voices(store);
}

float dtr_synth_volume(const dtr_synth_store_t *store, bool music)
{
    return store != NULL ? store->volumes[music ? 1 : 0] : 0.0f;
}

double dtr_synth_music_time(dtr_synth_store_t *store)
{
    dtr_synth_voice_t *voice;
    double             into;

    if (store == NULL || store->mus_pattern < 0) {
        return -1.0;
    }
    if (!store->mus_clock) {
        return store->mus_elapsed;
    }
    // Every voice counts the same
    voice = &store->play[0];
    SDL_LockAudioStream(voice->stream);
    into = (double)(voice->mus_len - voice->mus_left) / (double)DTR_SYNTH_SAMPLE_RATE;
    SDL_UnlockAudioStream(voice->stream);
    return into;
}

bool dtr_synth_music_muted(const dtr_synth_store_t *store, int32_t channel)
{
    return store != NULL && channel >= 0 && channel < DTR_SYNTH_CHANNELS &&
           store->mus_mute[channel];
}

/*
 * The voices count the time on the audio thread: once all of them have moved on to the
 * readied pattern, it is the playing one, and the one after it is readied
 */
static void prv_music_follow_voices(dtr_synth_store_t *store)
{
    bool moved;

    moved = true;
    prv_lock_voices(store);
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        moved = moved && store->play[ci].mus_gen == store->mus_gen + 1U;
    }
    prv_unlock_voices(store);
    if (!moved) {
        // Still playing, or moving on part-way through the device's pull: keep up with edits
        prv_music_retime(store);
        prv_music_ready_next(store);
        return;
    }
    ++store->mus_gen;
    if (store->mus_next < 0) {
        store->mus_pattern = -1; // the voices stopped themselves
        store->mus_elapsed = 0.0;
        return;
    }
    store->mus_started = store->mus_next_pat;
    store->mus_pattern = store->mus_next;
    store->mus_elapsed = 0.0;
    prv_music_ready_next(store);
}

int32_t dtr_synth_music_left(dtr_synth_store_t *store, int32_t channel)
{
    int32_t left;

    if (store == NULL || channel < 0 || channel >= DTR_SYNTH_CHANNELS ||
        store->play[channel].stream == NULL) {
        return 0;
    }
    SDL_LockAudioStream(store->play[channel].stream);
    left = store->play[channel].mus_left;
    SDL_UnlockAudioStream(store->play[channel].stream);
    return left;
}

void dtr_synth_music_pump(dtr_synth_store_t *store, int32_t channel, int32_t samples)
{
    if (store == NULL || samples <= 0) {
        return;
    }
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        dtr_synth_voice_t *voice;

        voice = &store->play[ci];
        if (voice->stream != NULL && (channel < 0 || channel == ci)) {
            int bytes = samples * (int)sizeof(int16_t);

            SDL_LockAudioStream(voice->stream);
            prv_voice_get(voice, voice->stream, bytes, bytes);
            SDL_ClearAudioStream(voice->stream);
            SDL_UnlockAudioStream(voice->stream);
        }
    }
}

void dtr_synth_voice_read(dtr_synth_store_t *store, int32_t channel, int16_t *out, int32_t samples)
{
    SDL_AudioStream        *stream;
    dtr_synth_note_voice_t *note;

    if (store == NULL || channel < 0 || channel >= 2 * DTR_SYNTH_CHANNELS) {
        return;
    }
    note   = channel < DTR_SYNTH_CHANNELS ? NULL : &store->notes[channel - DTR_SYNTH_CHANNELS];
    stream = note != NULL ? note->stream : store->play[channel].stream;
    SDL_LockAudioStream(stream);
    for (int32_t idx = 0; idx < samples; ++idx) {
        out[idx] = 0;
        if (note == NULL) {
            if (store->play[channel].playing) {
                out[idx] = prv_voice_out(&store->play[channel]);
            }
        } else if (note->playing && note->pos < note->buf_len) {
            out[idx] = prv_note_out(note, note->buf[note->pos++]);
        }
    }
    SDL_UnlockAudioStream(stream);
}

void dtr_synth_music_update(dtr_synth_store_t *store, dtr_audio_t *aud, double dt)
{
    int32_t next;

    if (store == NULL || store->mus_pattern < 0 || aud == NULL) {
        return;
    }
    if (store->mus_clock) {
        prv_music_follow_voices(store);
        return;
    }
    if (!(dt > 0.0)) {
        return;
    }

    // No device to count samples: go by frame time
    store->mus_elapsed += dt;
    if (store->mus_elapsed < prv_pattern_seconds(store, &store->mus_started)) {
        return;
    }

    /*
     * Like the editor, move on at most one pattern per frame and start it
     * fresh: carrying the overshoot would shorten the next pattern and could
     * cut its voices off before their last note ends
     */
    next = prv_next_pattern(store, store->mus_pattern);
    if (next < 0 || !prv_pattern_has_sfx(&store->patterns[next])) {
        dtr_synth_music_stop(store);
        return;
    }
    prv_pattern_start(store, aud, next);
}

// ------------------------------------------------------------------
// Sound effects (the sfx namespace)
// ------------------------------------------------------------------

static bool prv_voice_playing(dtr_synth_voice_t *voice)
{
    bool playing;

    if (voice->stream == NULL) {
        return false;
    }
    SDL_LockAudioStream(voice->stream);
    playing = voice->playing;
    SDL_UnlockAudioStream(voice->stream);
    return playing;
}

bool dtr_synth_sfx_play_from(dtr_synth_store_t *store,
                             dtr_audio_t       *aud,
                             int32_t            idx,
                             int32_t            channel,
                             int32_t            note)
{
    dtr_synth_voice_t     *v;
    const dtr_synth_sfx_t *def;

    if (store == NULL || aud == NULL || idx < 0 || idx >= DTR_SYNTH_MAX_SFX || channel < 0 ||
        channel >= DTR_SYNTH_CHANNELS || note < 0 || note >= DTR_SYNTH_NOTES) {
        return false;
    }
    v   = &store->play[channel];
    def = &store->defs[idx];
    prv_ensure_voice(v, aud);
    if (v->stream == NULL) {
        return false;
    }

    // The lock nests: nothing is played between the start and the move to the note
    SDL_LockAudioStream(v->stream);
    prv_voice_start(v, def);
    v->note_idx    = note;
    v->latch_pitch = def->notes[note].pitch;
    v->latch_wave  = def->notes[note].waveform;
    v->latch_fx    = def->notes[note].effect;
    v->smooth_vol  = (float)def->notes[note].volume / 7.0f;
    SDL_UnlockAudioStream(v->stream);
    return true;
}

int32_t dtr_synth_sfx_play(dtr_synth_store_t *store, dtr_audio_t *aud, int32_t idx, int32_t channel)
{
    if (store == NULL || aud == NULL || idx < 0 || idx >= DTR_SYNTH_MAX_SFX ||
        channel >= DTR_SYNTH_CHANNELS) {
        return -1;
    }

    if (channel >= 0) {
        prv_ensure_voice(&store->play[channel], aud);
        if (store->play[channel].stream == NULL) {
            return -1;
        }
        prv_voice_start(&store->play[channel], &store->defs[idx]);
        return channel;
    }

    // Open the voices first: binding one takes the device's lock, not to be taken under theirs
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
        prv_ensure_voice(&store->play[ci], aud);
    }

    /*
     * Any channel: a silent one the music is not using, else any the music is
     * not using. A music channel can fall silent before its pattern ends, but
     * the next pattern would cut the sound effect off. Under the voices' locks,
     * so the music can't take the channel between the choice and the start
     */
    prv_lock_voices(store);
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS && channel < 0; ++ci) {
        if (store->play[ci].stream != NULL && !prv_music_uses(store, ci) &&
            !store->play[ci].playing) {
            channel = ci;
        }
    }
    for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS && channel < 0; ++ci) {
        if (store->play[ci].stream != NULL && !prv_music_uses(store, ci)) {
            channel = ci;
        }
    }
    if (channel >= 0) {
        prv_voice_start(&store->play[channel], &store->defs[idx]);
    }
    prv_unlock_voices(store);
    return channel;
}

void dtr_synth_sfx_stop(dtr_synth_store_t *store, int32_t channel)
{
    if (store == NULL) {
        return;
    }
    if (channel >= 0 && channel < DTR_SYNTH_CHANNELS) {
        prv_voice_stop(&store->play[channel]);
        return;
    }
    if (channel < 0) {
        for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
            dtr_synth_voice_t *voice = &store->play[ci];

            if (voice->stream == NULL) {
                continue;
            }
            SDL_LockAudioStream(voice->stream);
            if (!prv_music_uses(store, ci)) {
                prv_voice_fade(voice);
            }
            SDL_UnlockAudioStream(voice->stream);
        }
    }
}

bool dtr_synth_sfx_playing(dtr_synth_store_t *store, int32_t channel)
{
    if (store == NULL) {
        return false;
    }
    if (channel >= 0 && channel < DTR_SYNTH_CHANNELS) {
        return prv_voice_playing(&store->play[channel]);
    }
    if (channel < 0) {
        for (int32_t ci = 0; ci < DTR_SYNTH_CHANNELS; ++ci) {
            dtr_synth_voice_t *voice = &store->play[ci];
            bool               found;

            if (voice->stream == NULL) {
                continue;
            }
            SDL_LockAudioStream(voice->stream);
            found = !prv_music_uses(store, ci) && voice->playing;
            SDL_UnlockAudioStream(voice->stream);
            if (found) {
                return true;
            }
        }
    }
    return false;
}

// ------------------------------------------------------------------
// Registration
// ------------------------------------------------------------------

static const JSCFunctionListEntry js_synth_funcs[] = {
    JS_CFUNC_DEF("set", 9, js_synth_set),
    JS_CFUNC_DEF("get", 1, js_synth_get),
    JS_CFUNC_DEF("setWave", 2, js_synth_set_wave),
    JS_CFUNC_DEF("getWave", 1, js_synth_get_wave),
    JS_CFUNC_DEF("play", 3, js_synth_play),
    JS_CFUNC_DEF("playNote", 6, js_synth_play_note),
    JS_CFUNC_DEF("stop", 1, js_synth_stop),
    JS_CFUNC_DEF("playing", 1, js_synth_playing),
    JS_CFUNC_DEF("noteIdx", 1, js_synth_note_idx),
    JS_CFUNC_DEF("count", 0, js_synth_count),
    JS_CFUNC_DEF("noteName", 1, js_synth_note_name),
    JS_CFUNC_DEF("waveNames", 0, js_synth_wave_names),
    JS_CFUNC_DEF("fxNames", 0, js_synth_fx_names),
    JS_CFUNC_DEF("render", 1, js_synth_render),
    JS_CFUNC_DEF("exportWav", 2, js_synth_export_wav),
    JS_CFUNC_DEF("pitchFreq", 1, js_synth_pitch_freq),
};

void dtr_synth_api_register(JSContext *ctx, JSValue global)
{
    JSValue nsp;

    nsp = JS_NewObject(ctx);
    dtr_api_set_functions(ctx, nsp, js_synth_funcs, (int32_t)countof(js_synth_funcs));
    JS_SetPropertyStr(ctx, global, "synth", nsp);
}
