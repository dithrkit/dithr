/**
 * \file            console.h
 * \brief           DTR Console — core state, compile-time defaults, memory macros
 */

#ifndef DTR_CONSOLE_H
#define DTR_CONSOLE_H

#include "console_defs.h"
#include "particles.h"
#include "touch.h"
#include "tween.h"
#include "ui.h"
#include "ui_pointer.h"
#include "ui_text.h"
#include "usage.h"

#include <SDL3/SDL.h>

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

// Override the stdlib-based memory macros with SDL equivalents so that all
// allocations go through SDL's allocator (custom allocator support, etc.).
#undef DTR_MALLOC
#undef DTR_CALLOC
#undef DTR_REALLOC
#undef DTR_FREE
#define DTR_MALLOC(size)        SDL_malloc(size)
#define DTR_CALLOC(nmemb, size) SDL_calloc((nmemb), (size))
#define DTR_REALLOC(ptr, size)  SDL_realloc((ptr), (size))
#define DTR_FREE(ptr)           SDL_free(ptr)

// ------------------------------------------------------------------------
// Console — top-level state
// ------------------------------------------------------------------------

#if DEV_BUILD
typedef enum {
    DTR_RELOAD_PENDING_NONE  = 0,
    DTR_RELOAD_PENDING_CODE  = 1,
    DTR_RELOAD_PENDING_ASSET = 2,
} dtr_reload_pending_kind_t;

/**
 * \brief          Files written by the cart itself that the change watch keeps track of;
 *                 the one written longest ago is forgotten for a new one
 */
#define DTR_CONSOLE_OWN_WRITES 256

/**
 * \brief          How many of its last frames a console keeps the times of (dtr_console_frame)
 */
#define DTR_CONSOLE_FRAME_LOG 64

/**
 * \brief           The times of one frame a console ran, as the editor's PERFORMANCE page reads
 * them
 */
typedef struct dtr_frame_times {
    uint64_t frame;           /**< Its number: frame_count once it had run; 0 for none */
    float    delta;           /**< The seconds it lasted for the program */
    float    fps;             /**< fps_run as it ended: 0 in the console's first second */
    float    fixed_update_ms; /**< The time its fixed steps took */
    float    update_ms;       /**< The time _update took */
    float    draw_ms;         /**< The time _draw took */
    int32_t  marker_count;    /**< The markers that were ended in it (sys.perfEnd) */
    struct {
        char  label[CONSOLE_PERF_LABEL_LEN];
        float elapsed_ms;
    } markers[CONSOLE_MAX_PERF_MARKERS];
} dtr_frame_times_t;
#endif

/**
 * \brief           Top-level console state that owns every subsystem
 */
typedef struct dtr_console {
    struct dtr_host *host; /**< The window it is shown in (host.h), or NULL */

    dtr_runtime_t        *runtime;
    dtr_graphics_t       *graphics;
    dtr_audio_t          *audio;
    dtr_synth_store_t    *synth; // sound effects, music and their voices
    dtr_key_state_t      *keys;
    dtr_mouse_state_t    *mouse;
    dtr_gamepad_state_t  *gamepads;
    dtr_touch_state_t    *touch;
    dtr_input_state_t    *input;
    dtr_event_bus_t      *events;
    dtr_cart_t           *cart;
    dtr_tween_t           tween;
    dtr_tween_promises_t *tween_promises; // Promise callbacks of the tweens (tween_api.c)
    dtr_particles_t      *particles;
    dtr_scene_view_t     *scene_view; // The camera of the 3D scenes; NULL until the cart looks
    dtr_usage_t           usage;      // How much of each limit the game uses (sys.usage)
    uint32_t              usage_kv;   // The cart's kv_edits the save counts were made from
    uint32_t              old_calls;  // Which old calls it was told of, a bit each
    dtr_ui_t             *ui;
    dtr_ui_pointer_t      ui_pointer;         /**< Which rect holds each mouse button (ui.press) */
    char   text_typed[DTR_UI_TEXT_TYPED_MAX]; /**< UTF-8 text typed this frame (ui.textField) */
    size_t text_typed_len;                    /**< Bytes in text_typed */
    char  *clipboard;                         /**< Text the cart last set (sys.clipboardSet) */

    // Math PRNG state (xorshift64, per-console instance)
    uint64_t rng_state;

    bool running;
    bool is_editor;   /**< Runs the editor on a project (--editor): no hot reload or save data */
    bool draw_ui;     /**< Editor: shapes and text go to the interface layer (dev.layer) */
    bool held;        /**< The host runs no frames of it (dtr_console_set_held) */
    bool frame_ready; /**< A frame was rendered into graphics for the host to present */
    bool restart;
    bool reload; /**< Hot-reload: re-eval JS without tearing down subsystems */

#ifdef __APPLE__
    int mac_cmd_close_frames; /**< >0 while suppressing Cmd+W menu-close key-up */
#endif
    bool reload_assets; /**< Deferred asset-only reload (set from WASM SSE handler) */
    uint32_t
         assets_loaded; /**< Counts reloads of the assets from disk (dtr_console_reload_assets) */
    bool new_frame;     /**< Set true at start of each iterate, cleared after resets */
    bool vsync;         /**< The program wants its window to wait for the display (sys.setVsync) */

    uint64_t frame_count;
    uint64_t time_prev;
    double   time;
    float    delta;
    float    delta_residue; /**< Time measured but not yet handed out (dtr_console_snap_delta) */
    float    step_delta;    /**< The next frame lasts this, not the clock's time (a step); else 0 */
    int32_t  target_fps;
    float    frame_hz; /**< The display rate its frames are shown at, when waiting; else 0 */

    // Fixed-update accumulator
    float fixed_acc; /**< Accumulated time for fixed-step loop */
    float fixed_dt;  /**< Fixed step size (1.0 / ups) */

    // Per-frame profiling (populated by iterate)
    float fixed_update_ms;
    float update_ms;
    float draw_ms;

    // Built-in FPS widget state (sys.drawFps)
    float   fps_smooth;
    float   frame_time_smooth; /**< Smoothed frame time; fps_smooth is its inverse */
    float   fps_label;         /**< Frames per second over the last whole window, as shown */
    float   fps_window_time;   /**< Time counted in the current window */
    int32_t fps_window_frames; /**< Frames counted in the current window */
    float   fps_history[50];
    int32_t fps_hist_idx;

    // Frames per second as the console itself counts them (dtr_console_count_frame)
    float   fps_run;        /**< Over the last whole second of its frames; 0 before the first */
    float   fps_run_time;   /**< Time counted towards the next */
    int32_t fps_run_frames; /**< Frames counted towards the next */
    int32_t perf_marker_count;

    // User perf markers (sys.perfBegin / sys.perfEnd)
    struct {
        char     label[CONSOLE_PERF_LABEL_LEN];
        uint64_t start;
        float    elapsed_ms;
        bool     active;
    } perf_markers[CONSOLE_MAX_PERF_MARKERS];

    // Framebuffer dimensions from cart or compiled default
    int32_t fb_width;
    int32_t fb_height;

    // Cart path for restart support
    char cart_path[512];

#if DEV_BUILD
    // Hot-reload: JS source file watching
    char    watch_dir[1024];   /**< Directory to scan for source changes */
    char    watch_path[1024];  /**< Resolved path to the JS source file */
    int64_t watch_mtime;       /**< Newest modify_time across watched code files */
    int64_t watch_asset_mtime; /**< Newest modify_time across watched asset files */
    bool    watch_assets;      /**< Reload assets that change on disk; off for the editor's game */
    bool    watch_own_change;  /**< The cart wrote a new file or deleted one since the last poll */
    /** Files the cart wrote itself (a hash of the path, 0 if unused) and the time each write left
     */
    struct {
        uint64_t hash;
        int64_t  mtime;
        bool     is_code; /**< A script, not an asset */
    } own_writes[DTR_CONSOLE_OWN_WRITES];
    int32_t                   own_write_next;      /**< Slot the next new file takes */
    uint64_t                  watch_last_poll;     /**< SDL_GetPerformanceCounter at last poll */
    float                     reload_toast;        /**< Countdown for "RELOADED" toast overlay */
    bool                      reload_toast_failed; /**< True when toast shows a failure message */
    int32_t                   reload_count;        /**< Running count of successful reloads */
    bool                      reload_pending; /**< A change was detected, debounce in progress */
    uint64_t                  reload_detect_time;  /**< Time the first change was detected */
    dtr_reload_pending_kind_t reload_pending_kind; /**< Pending debounce target: code or asset */

    /** The times of its last frames: frame n is at n modulo the length (dtr_console_frame) */
    dtr_frame_times_t frame_log[DTR_CONSOLE_FRAME_LOG];

    // Undo: previous code buffer for one-step revert
    char  *prev_code;     /**< Previous JS code before last reload */
    size_t prev_code_len; /**< Length of prev_code */
#endif
} dtr_console_t;

typedef struct dtr_console_options {
    int32_t window_width;  // 0 = use cart default; overrides only when both are set
    int32_t window_height; // 0 = use cart default; overrides only when both are set
    bool    fullscreen;
    bool    fullscreen_override;
    bool    mute;        // start with the master volume at 0
    bool    boot_screen; // a player's window opens with dithr's (boot.h), unless the cart has none
    bool    hold; // the cart starts and then waits for dtr_host_go: a web page's own boot screen
    /*
     * Dev runtime only: folder of the editor bundle. The console then runs the
     * editor on the cart: assets and palette from cart.json, code, screen and
     * timing from the bundle's cart.json. NULL runs the cart itself.
     */
    const char *editor_dir;
    /*
     * Dev runtime only: folder the editor keeps its personal settings in
     * (dev.settings). NULL is the operating system's user settings folder.
     */
    const char *settings_dir;
} dtr_console_options_t;

// ------------------------------------------------------------------------
// Console lifecycle
// ------------------------------------------------------------------------

/**
 * \brief           Create and initialise a console instance
 * \param[in]       cart_path: Path to cart.json
 * \return          Console pointer on success, NULL on failure
 */
dtr_console_t *dtr_console_create(const char *cart_path);

/**
 * \brief           Create a console with startup display overrides
 * \param[in]       cart_path: Path to cart.json
 * \param[in]       options: Optional startup display overrides
 * \return          Console pointer on success, NULL on failure
 */
dtr_console_t *dtr_console_create_ex(const char *cart_path, const dtr_console_options_t *options);

/**
 * \brief           Load a cart without running it: dtr_console_create_ex up
 *                  to, not including, its code
 *
 * Lets a host attach a window before the cart's code first runs.
 * \param[in]       cart_path: Path to cart.json
 * \param[in]       options: Optional startup overrides
 * \return          Console pointer on success, NULL on failure
 */
dtr_console_t *dtr_console_open(const char *cart_path, const dtr_console_options_t *options);

/**
 * \brief           Run an opened cart: evaluate its code, emit sys:cart_load
 *                  and call _init()
 * \param[in]       con: Console from dtr_console_open
 */
void dtr_console_boot(dtr_console_t *con);

/**
 * \brief           Process a single SDL event
 *
 * Pointer and touch coordinates must already be in the console's screen
 * pixels: the host converts them. Window events only notify the cart.
 * \param[in]       con: Console instance
 * \param[in]       event: SDL event to handle
 */
void dtr_console_event(dtr_console_t *con, SDL_Event *event);

/**
 * \brief           Run one frame (called each iteration by SDL)
 *
 * Renders into con->graphics and sets con->frame_ready; the host presents it.
 * \param[in]       con: Console instance
 */
void dtr_console_iterate(dtr_console_t *con);

/**
 * \brief           The limit of a usage count: commands, tweens, particles, names, bytes, or
 *                  MiB of memory (the cart's runtime.memoryLimitMB)
 */
double dtr_console_usage_limit(const dtr_console_t *con, dtr_usage_key_t key);

/**
 * \brief           Measure the memory the game's code holds into its usage count. It walks
 *                  everything the code holds, so it is done when asked, not every frame
 */
void dtr_console_measure_heap(dtr_console_t *con);

/**
 * \brief           Begin or end a hold: the console runs no frames, and time stops for the cart
 *
 * None of the cart's code runs, the last frame stays as it is, and its sound
 * stops where it is. The host holds the console by not calling
 * dtr_console_iterate, which it does again after the hold. Keys and buttons
 * pressed during it are then down, not newly pressed, and the time it took is
 * not handed to the cart. Text typed during it is dropped.
 */
void dtr_console_set_held(dtr_console_t *con, bool held);

/**
 * \brief           What a held console still does in place of a frame
 *
 * A development build looks for changed files, so that saved code is loaded,
 * and its errors are reported, at once.
 */
void dtr_console_held_frame(dtr_console_t *con);

/**
 * \brief           Draw the cart once more without running it: for a picture of it at another size
 *
 * Its event handlers hear of what was emitted (sys:resize) and _draw is called. No
 * time passes: _update, _fixedUpdate, input, music and the frame count are left alone.
 * \return          false when the cart's code threw, now or before
 */
bool dtr_console_redraw(dtr_console_t *con);

/**
 * \brief           Make the next dtr_console_iterate last exactly one frame of the target
 *                  rate, however long ago the last was: a step of a held console
 *
 * Keys and buttons pressed since the last frame are newly pressed in it.
 */
void dtr_console_step(dtr_console_t *con);

/**
 * \brief           How many fixed steps a frame runs
 *
 * Adds \p delta to *acc and takes off the nearest whole number of steps, so
 * *acc stays within half a step of zero. Rounding, not flooring, keeps a frame
 * that lasts about one step at exactly one: 60 fps on a 144 Hz display has
 * frames of 2 and 3 refreshes, which flooring turns into 0, 2, 0, 2 steps.
 * The total still follows the frame times handed out.
 * \param[in,out]   acc: Time not yet run as steps, start it at 0
 * \param[in]       delta: This frame's time in seconds
 * \param[in]       step: Seconds per fixed step; not above 0 runs none
 * \param[in]       max_steps: Most steps one frame runs; the rest is dropped
 * \return          Steps to run this frame
 */
int32_t dtr_console_fixed_steps(float *acc, float delta, float step, int32_t max_steps);

/**
 * \brief           Round a measured frame time to whole frames of the target rate
 *
 * Sleep and present jitter make a 60 fps frame measure 16.2 ms, then 17.1 ms.
 * A time within a small tolerance of a whole number of frames is handed out
 * as exactly that, and the difference is carried in *residue to the next
 * frame, so the total time handed out still follows the clock. A time that
 * is not close (a slow frame, a long gap) is handed out whole, with the
 * residue, and the residue starts again from zero.
 * \param[in]       raw: Measured frame time in seconds
 * \param[in]       rate: Frames per second to round to; below 1 hands out raw
 * \param[in,out]   residue: Time carried between calls, start it at 0
 * \return          The frame time to hand to the program
 */
float dtr_console_snap_delta(float raw, float rate, float *residue);

/**
 * \brief           Count a frame of con->delta seconds towards con->fps_run
 *
 * fps_run is the frames counted over the last whole second of them, so it
 * holds still between seconds. It is counted for every frame the console
 * steps, whatever the cart draws; the editor shows the game's.
 * \param[in,out]   con: The console, with the frame's delta set
 */
void dtr_console_count_frame(dtr_console_t *con);

/**
 * \brief           Tear down and free all resources
 * \param[in]       con: Console instance
 */
void dtr_console_destroy(dtr_console_t *con);

/**
 * \brief           Hot-reload JS code without tearing down subsystems.
 *
 * Destroys only the JS runtime and event bus, re-reads the JS source from
 * disk, creates a fresh runtime/context, re-registers APIs, and re-evals
 * the code.  Optionally calls _save() before teardown and _restore(state)
 * after re-eval so the cart can preserve game state across reloads.
 *
 * \param[in]       con: Console instance
 * \return          true on success, false on failure (console left in error state)
 */
bool dtr_console_reload(dtr_console_t *con);

/**
 * \brief           Re-read all assets (sprites, maps, SFX, music) from disk.
 *                  Useful when iterating on art/maps without a full restart.
 * \param[in]       con: Console instance
 * \return          true on success
 */
bool dtr_console_reload_assets(dtr_console_t *con);

/**
 * \brief           Re-read only the sprite sheet cart.json names, from PNG or hex
 * \param[in]       path: The name cart.json has for it now, or NULL for the one it was loaded by
 * \return          false if there is none or it could not be read
 */
bool dtr_console_reload_sheet(dtr_console_t *con, const char *path);

/**
 * \brief           Read the fonts again from the files that the cart's font_paths name
 *
 * A file that is there but cannot be loaded leaves the font that it gave before.
 * \param[out]      loaded: Whether each of the files was loaded, all false at first; or NULL
 */
void dtr_console_reload_fonts(dtr_console_t *con, bool *loaded);

/**
 * \brief           Replace one of the fonts with the text of its file, which is not read
 *
 * For a font that is being edited. One with an error in it, or with the name of
 * another font, changes nothing.
 * \param[in]       path: The file, as the cart's font_paths have it
 * \param[in]       json: The text, with a terminator at \p len
 * \return          Whether the font was replaced
 */
bool dtr_console_set_font(dtr_console_t *con, const char *path, const char *json, size_t len);

/**
 * \brief           Replace the map in a slot with one read from \p path, in the
 *                  editor's map.json format; the map stays if it cannot be read
 * \param[in]       path: Relative to the cart's folder
 * \param[in]       slot: The map slot, 0 being the first; the cart gets the slots up to it
 * \return          true if the map was replaced
 */
bool dtr_console_reload_map(dtr_console_t *con, const char *path, int32_t slot);

/**
 * \brief           Take a map out of the cart; the ones after it move down a slot
 * \param[in]       slot: The map slot, 0 being the first
 * \return          false if there is no such slot or it is the cart's only map
 */
bool dtr_console_remove_map(dtr_console_t *con, int32_t slot);

/** \brief The same as dtr_console_reload_map for a 3D scene */
bool dtr_console_reload_scene(dtr_console_t *con, const char *path, int32_t slot);

/** \brief Take a 3D scene out of the cart; the ones after it move down a slot. The last can go */
bool dtr_console_remove_scene(dtr_console_t *con, int32_t slot);

#if DEV_BUILD
/**
 * \brief           Note that the cart wrote or deleted a file itself
 *
 * The change watch then does not take the file for an asset that changed on
 * disk: a game that saves to its folder would reload its assets with every
 * save. A change made to the file by another program afterwards still counts.
 *
 * \param[in]       full: The file's whole path, as it was written
 */
void dtr_console_wrote(dtr_console_t *con, const char *full);

/**
 * \brief           The times of one of the last frames a console ran
 *
 * A console keeps those of its last DTR_CONSOLE_FRAME_LOG frames. A frame in
 * which it ran no code, held or stopped on an error, is not a frame here: it
 * has no number.
 *
 * \param[in]       con: The console
 * \param[in]       frame: The frame's number, from 1 to con->frame_count
 * \return          Its times, or NULL when they are no longer kept or it has not run
 */
const dtr_frame_times_t *dtr_console_frame(const dtr_console_t *con, uint64_t frame);
#endif

/**
 * \brief           Assets one program can push into another (bit flags)
 */
typedef enum dtr_asset_kind {
    DTR_ASSET_SHEET   = 1 << 0, /**< Sprite sheet pixels */
    DTR_ASSET_FLAGS   = 1 << 1, /**< Sprite flags */
    DTR_ASSET_MAP     = 1 << 2, /**< Every map level */
    DTR_ASSET_SFX     = 1 << 3, /**< Synth SFX bank */
    DTR_ASSET_MUSIC   = 1 << 4, /**< Music patterns */
    DTR_ASSET_PALETTE = 1 << 5, /**< Palette colours */
    DTR_ASSET_FONT    = 1 << 6, /**< Every font of the cart */
    DTR_ASSET_SCENE   = 1 << 7, /**< Every 3D scene */
    DTR_ASSET_ALL     = (1 << 8) - 1
} dtr_asset_kind_t;

/**
 * \brief           Replace assets of one console with copies of another's
 *
 * The editor's live edits: each kind in \p kinds is copied from \p src into
 * \p dst, replacing whatever dst had, including changes its own code made.
 *
 * \param[in]       kinds: dtr_asset_kind_t flags
 */
void dtr_console_push_assets(dtr_console_t *dst, const dtr_console_t *src, uint32_t kinds);

/**
 * \brief           Give the console's screen a new size, as the editor's does with its window
 *
 * The screen is cleared; sys.width() and sys.height() return the new size,
 * and touch positions follow it. Call between frames. The caller tells the
 * program (sys:resize).
 *
 * \param[in]       width: New width, 1 or more
 * \param[in]       height: New height, 1 or more
 * \return          false, leaving the size as it was, for a size under 1 or no memory
 */
bool dtr_console_resize(dtr_console_t *con, int32_t width, int32_t height);

/**
 * \brief           Return sizeof(dtr_console_t) as seen by the library
 * \return          Struct size in bytes
 */
size_t dtr_console_sizeof(void);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_CONSOLE_H
