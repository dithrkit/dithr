/**
 * \file            host.h
 * \brief           Host — the window programs are shown in
 *
 * A program is one running cart: a console, which runs into its own screen
 * buffer and knows nothing about windows. The host owns what there is one of
 * per process: the window, its renderer, the presentation, frame pacing, and
 * the routing of window events and input.
 *
 * Program 0, the main program, fills the window using its cart's display
 * settings. It is the cart in the player and the editor in the dev runtime.
 * Other programs, such as the game the editor plays, are views drawn over it
 * in a panel the main program reserves, at a fit or fixed scale. The game can
 * instead have a window of its own (dtr_host_pop_out), with its own renderer,
 * where it fills the window at the same scale choices.
 */
#ifndef DTR_HOST_H
#define DTR_HOST_H

#include "boot.h"
#include "console.h"
#include "dev_msg.h"
#include "dev_watch.h"
#include "mouse.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** \brief          Most programs one host runs at once (the editor, the game, spare) */
#define DTR_HOST_MAX_PROGRAMS 4

/** \brief          Most touch points the host remembers the program of */
#define DTR_HOST_MAX_FINGERS 16

/** \brief          The main program's index */
#define DTR_HOST_MAIN 0

/**
 * \brief          Assets the game always has from the main program: whenever it
 *                 loads its assets from disk (starting, restarting, reloading),
 *                 the main program's are pushed over them
 */
#define DTR_HOST_GAME_ASSETS                                                                       \
    (DTR_ASSET_PALETTE | DTR_ASSET_SHEET | DTR_ASSET_FLAGS | DTR_ASSET_MAP | DTR_ASSET_SFX |       \
     DTR_ASSET_MUSIC | DTR_ASSET_FONT | DTR_ASSET_SCENE)

/**
 * \brief           Where and how a program other than the main one is shown
 *
 * Rectangles are in the main program's screen pixels, or in the physical
 * pixels of the program's own window when it has one.
 */
typedef struct dtr_host_view {
    SDL_FRect panel;  /**< Room for the program: its panel, or its own window */
    SDL_FRect docked; /**< The panel the main program reserved, kept while in its own window */
    SDL_FRect rect;   /**< Where the program's screen is drawn (may exceed the panel) */
    int32_t   scale;  /**< 0 = fit; n > 0 = exactly n physical pixels per program pixel */
    bool      shrunk; /**< Fit scale below 1x: drawn smaller, with smooth filtering */
    float     zoom;   /**< Physical pixels per program pixel across (0 when not shown) */
} dtr_host_view_t;

/**
 * \brief           One program the host runs
 */
typedef struct dtr_host_program {
    dtr_console_t        *con;         /**< NULL for a free slot */
    SDL_Texture          *texture;     /**< ARGB, the program's screen size */
    dtr_console_options_t options;     /**< Kept to recreate the program on restart */
    dtr_host_view_t       view;        /**< Unused for the main program, which fills the window */
    SDL_Window           *window;      /**< Its own window (dtr_host_pop_out), or NULL */
    SDL_Renderer         *renderer;    /**< ...and that window's renderer */
    uint64_t              next_due_ns; /**< When its next frame is due (SDL_GetTicksNS) */
    bool                  wants_text;  /**< It asked for text input (sys.textInput) */
} dtr_host_program_t;

/**
 * \brief           Host state
 */
typedef struct dtr_host {
    SDL_Window   *window;
    SDL_Renderer *renderer;

    dtr_host_program_t programs[DTR_HOST_MAX_PROGRAMS];
    SDL_Cursor  *cursors[DTR_CURSOR_COUNT]; /**< Made when first shown; NULL: not yet, or none */
    dtr_cursor_t cursor;        /**< The pointer the system shows (cursor_hidden: it shows none) */
    int32_t      focus;         /**< Program that gets the keyboard and text input */
    int32_t      mouse_capture; /**< Program a held mouse button went to, or -1 */
    int32_t      mouse_window;  /**< Program whose own window the mouse was last in, or -1 */
    uint32_t     mouse_buttons; /**< Mouse buttons held, one bit each */
    int32_t      mouse_lock;    /**< Program the mouse is locked for (mouse.setLocked), or -1 */
    SDL_Window  *lock_window;   /**< ...the window that has it */
    SDL_FPoint   lock_at;       /**< ...and where the pointer was in it */
    bool         mouse_seen;    /**< A mouse has moved or been pressed: there is one */
#ifdef __EMSCRIPTEN__
    uint64_t lock_due_ns;  /**< When to give up on the browser's answer */
    bool     lock_refused; /**< The browser turned the last request down */
    bool     lock_late;    /**< Given up on: what the browser gives after all goes back */
    float    lock_scale;   /**< Page pixels per window pixel */
#endif
    int64_t finger_ids[DTR_HOST_MAX_FINGERS];      /**< Touch points down */
    int32_t finger_programs[DTR_HOST_MAX_FINGERS]; /**< ...the program each went to */
    int32_t finger_count;

    int32_t  game;         /**< The game program the main one plays (dtr_host_play), or -1 */
    uint32_t pushes;       /**< dtr_asset_kind_t flags to copy into the game next frame */
    int32_t  game_request; /**< 1 = play, -1 = stop, after this frame (dtr_host_request_game) */
    bool     game_paused;  /**< The game is to stand still (dtr_host_pause_game) */
    bool     game_held;    /**< ...and does: its console is held (dtr_console_set_held) */
    bool     game_step;    /**< Run one frame of it, paused as it is (dtr_host_step_game) */
    uint32_t game_assets;  /**< The game's assets_loaded when it last got the main program's */
    bool     pop_out;      /**< The game is shown in a window of its own (dtr_host_pop_out) */
    SDL_Rect pop_rect; /**< Where that window was last, in desktop coordinates; w = 0: unknown */

    int32_t  rate;          /**< Host frames per second: the fastest program's target; 0 = vsync */
    uint64_t last_frame_ns; /**< When the last host frame ran */
    uint64_t frame_ns;      /**< Smoothed time between host frames */

    // One window at a time waits for the display: the game's, else the main one
    SDL_Renderer *vsync_renderer; /**< The renderer set to wait for the display, or NULL */
    uint64_t      vsync_retry_ns; /**< After the wait did not hold: when to try again */
    float         refresh_hz;     /**< Its display's refresh rate; 0 = unknown */
    int32_t       vsync_frames;   /**< Host frames since it began to wait */
    bool          vsync_on;       /**< It waits: host frames follow the display */
    bool          vsync_warned;   /**< Told the log once that a wait did not hold */

    bool fullscreen;
    bool cursor_hidden; /**< The program that has the pointer hides it */
    bool boot_hold;     /**< The main program waits for the boot screen, its console held */
    /** The key last pressed at the boot screen, while its repeats are kept from the game */
    SDL_Scancode boot_key;
    dtr_boot_t  *boot;      /**< The boot screen over the main program, or NULL */
    int32_t      win_width; /**< Current window size, in window coordinates */
    int32_t      win_height;

#if DEV_BUILD
    // Opens a link in the system's program for it: SDL_OpenURL, or a test's
    bool(SDLCALL *open_url)(const char *url);

    dtr_dev_log_t      messages; /**< For the editor's console panel (dev.messages) */
    dtr_dev_channel_t *channel;  /**< Lines from dithrkit dev (dtr_host_listen), or NULL */
    FILE              *requests; /**< Where the editor's requests go (dtr_host_ask_on), or NULL */
    char              *replies[DTR_DEV_REPLIES_MAX]; /**< Answers the editor has not taken */
    int32_t            reply_count;
    dtr_dev_watch_t    watch;    /**< The project's files, when the main program is the editor */
    bool               watching; /**< watch is set up */
    uint64_t           watch_due_ns; /**< When to poll the project's files next */
    char             **changed;      /**< Paths changed on disk the editor has not taken */
    int32_t            changed_count;
    int32_t            changed_cap;
    SDL_Rect edit_rect; /**< The editor window's ordinary place, in desktop coordinates; w = 0:
                             it opens at its default */
    SDL_Rect      edit_shown;     /**< ...and where the system put it as it opened */
    uint64_t      edit_due_ns;    /**< It moved: when to take in where to; 0 = it rests */
    uint64_t      edit_settle_ns; /**< It opened: when the system is done placing it; 0 = it is */
    SDL_DisplayID edit_on;        /**< The display it was last taken in on */
    bool          edit_max;       /**< It is, or opens, maximised */
    bool          edit_was_max;   /**< ...and was as it opened */
    bool          edit_moved;     /**< It has been somewhere else since it opened */
    bool          edit_opening; /**< Hidden until the editor has started (prv_open_editor_window) */
    float         ui_scale;     /**< The editor's chosen UI scale; 0 = automatic */
    float         ui_scale_auto; /**< The scale the window opens at, from the display */
    float         ui_scale_now;  /**< Window pixels per editor pixel now; panel pixels where
                                      panel_ratio is below 1 */
    float panel_ratio;           /**< Panel pixels per window pixel (dtr_panel_ratio); 0 = 1 */
    float panel_zoom;            /**< Window pixels per editor pixel where the editor is drawn in
                                      whole panel pixels; 0 = it is not */
    SDL_FPoint panel_at;         /**< ...and where its screen starts, in editor pixels */
    bool       refit;            /**< Fit the editor's screen again next frame */
#endif
    bool expand_due; /**< Size expanding screens before the next frame: a cart resized mid-frame */
} dtr_host_t;

#if DEV_BUILD
/** \brief          The editor's smallest screen, in editor pixels */
#define DTR_HOST_EDITOR_MIN_W 640
#define DTR_HOST_EDITOR_MIN_H 480

/** \brief          The size its window opens at, at scale 1; in a narrower one, side panes fold
 * away */
#define DTR_HOST_EDITOR_OPEN_W 960
#define DTR_HOST_EDITOR_OPEN_H 500

/** \brief          How long the editor's window rests before its place is taken in, and how
 *                   long the system has to place it as it opens */
#define DTR_HOST_REST_MS 500

/** \brief          How much of a title bar has to be on a display to take hold of, across */
#define DTR_HOST_REACH 96

/** \brief          The most displays that a window's place is looked for on */
#define DTR_HOST_MAX_DISPLAYS 16

/** \brief          The least a title bar is tall: where the system doesn't say how tall it is,
 *                   and what has to be within reach of a taller one */
#define DTR_HOST_LEAST_TITLE 28

/** \brief          The largest UI scale */
#define DTR_HOST_MAX_UI_SCALE 8
#endif

/**
 * \brief           Create a main program for a cart and a window to show it in
 * \param[in]       cart_path: Path to cart.json
 * \param[in]       options: Command-line overrides, or NULL
 * \return          Host, or NULL on failure
 */
dtr_host_t *dtr_host_create(const char *cart_path, const dtr_console_options_t *options);

/**
 * \brief           Let a main program go on that was created to wait (options.hold)
 *
 * It waits as behind the boot screen (boot.h): its code and _init have run, no frame of it
 * has, its sound is paused, and it does not see what is pressed. One that has stopped on an
 * error does not wait (boot_hold is false). Call it between frames, once their events are
 * handled: what was pressed until then is not the program's.
 */
void dtr_host_go(dtr_host_t *host);

/**
 * \brief           Destroy every program, then the window
 */
void dtr_host_destroy(dtr_host_t *host);

/**
 * \brief           The main program, which fills the window
 */
dtr_console_t *dtr_host_main(const dtr_host_t *host);

/**
 * \brief           Start another program, shown over the main one
 *
 * It has no panel until dtr_host_set_view gives it one, so it is not drawn
 * and gets no mouse input, but it runs and takes the gamepads.
 *
 * \param[in]       cart_path: Path to cart.json
 * \param[in]       options: Overrides, or NULL
 * \return          Its index, or -1 when there is no free slot or it fails to load
 */
int32_t
dtr_host_add_program(dtr_host_t *host, const char *cart_path, const dtr_console_options_t *options);

/**
 * \brief           Stop a program other than the main one and free its slot
 *
 * Focus returns to the main program if it was on this one.
 */
void dtr_host_remove_program(dtr_host_t *host, int32_t index);

/**
 * \brief           The program at an index, or NULL
 */
dtr_console_t *dtr_host_program(const dtr_host_t *host, int32_t index);

/**
 * \brief           Index of a program, or -1 if the host does not run it
 */
int32_t dtr_host_program_index(const dtr_host_t *host, const dtr_console_t *con);

/**
 * \brief           Give a program other than the main one a panel and a scale
 * \param[in]       panel: Room for it, in the main program's pixels. With no
 *                  room the program is not shown: it is not drawn, one whose
 *                  screen expands keeps the size it has, and the keyboard goes
 *                  back to the main program if it had it
 * \param[in]       scale: 0 to fit the panel; n > 0 for exactly n physical
 *                  pixels per program pixel, cropped to the panel
 * \return          The rectangle the program covers, in the main program's
 *                  pixels; empty for a bad index. A program in its own window
 *                  keeps the panel for its return and takes only the scale:
 *                  the rectangle is then in that window's physical pixels.
 */
SDL_FRect dtr_host_set_view(dtr_host_t *host, int32_t index, SDL_FRect panel, int32_t scale);

/**
 * \brief           Give the keyboard and text input to a program
 */
void dtr_host_set_focus(dtr_host_t *host, int32_t index);

/**
 * \brief           Play the main program's cart as the game: a fresh program
 *                  from the same cart.json, shown in the game's view
 *
 * A game already playing is stopped first. The game gets the main program's
 * assets (DTR_HOST_GAME_ASSETS) before its code first runs, and again
 * whenever it reloads them from disk. The game takes the keyboard. While it
 * has the keyboard in its panel, Esc gives it back to the main program, and
 * the game never sees that key press. The editor keeps the keys that play,
 * stop, pause and step the game, and in the panel those of its tabs.
 *
 * \return          The game's index, or -1 if it could not start
 */
int32_t dtr_host_play(dtr_host_t *host);

/**
 * \brief           Stop the game, discarding everything it changed
 */
void dtr_host_stop_game(dtr_host_t *host);

/**
 * \brief           Play (true) or stop (false) the game once this frame's programs have run
 *
 * For calls from a program's own code, which must not start or stop programs
 * while it runs. The last request in a frame wins.
 */
void dtr_host_request_game(dtr_host_t *host, bool play);

/**
 * \brief           Make the game stand still from its next frame on, or go on
 *
 * A paused game runs none of its code and makes no sound; its last frame
 * stays on screen, at the size it has. It still takes the main program's
 * assets, and code saved meanwhile is loaded. The cart does not know of it.
 * Nothing happens when no game is playing, and a game played anew is not
 * paused; one that restarts itself stays so.
 */
void dtr_host_pause_game(dtr_host_t *host, bool paused);

/**
 * \brief           Whether a game is playing and is paused (dtr_host_pause_game)
 */
bool dtr_host_game_paused(const dtr_host_t *host);

/**
 * \brief           Run one frame of the paused game, in this host frame or the next
 *
 * The frame lasts one frame of the game's target rate. What was pressed since
 * the frame before is newly pressed in it; its sounds wait for the game to go on.
 * \return          false, doing nothing, when no paused game is there
 */
bool dtr_host_step_game(dtr_host_t *host);

/**
 * \brief           The picture the game shows, without the engine's screens laid over it
 *
 * An expanding game whose screen has grown draws once more at the size its cart
 * gives, for the picture alone (dtr_console_redraw). It does not run on, and the
 * screen then has its size, its picture and its colours back.
 *
 * \param[out]      width: Its width in pixels
 * \param[out]      height: Its height in pixels
 * \return          0xAARRGGBB pixels in rows, for DTR_FREE; NULL when no game is
 *                  playing, its code threw, or out of memory (SDL_GetError)
 */
uint32_t *dtr_host_game_picture(dtr_host_t *host, int32_t *width, int32_t *height);

/**
 * \brief           The game program, or NULL when none is playing
 */
dtr_console_t *dtr_host_game(const dtr_host_t *host);

/**
 * \brief           Show the game in a window of its own (true) or in its panel (false)
 *
 * The choice is kept: it applies at once to a game playing, and to every game
 * played after. The window opens where pop_rect says, if that is on a
 * display, else centred on the main window's display, at the game cart's
 * window size. Closing the window brings the game back to its panel.
 *
 * \return          false when the window could not be opened; the game stays
 *                  in its panel and the choice is \p out = false
 */
bool dtr_host_pop_out(dtr_host_t *host, bool out);

/**
 * \brief           Set where the game's window opens: pop_rect, in desktop coordinates
 * \return          false, changing nothing, for a size below 1 or above
 *                  CONSOLE_MAX_WINDOW_SIZE
 */
bool dtr_host_set_pop_rect(dtr_host_t *host, SDL_Rect rect);

#if DEV_BUILD
/**
 * \brief           Set where the editor's window opens, in desktop coordinates
 *
 * For the editor's code as it starts: its window is hidden until then.
 *
 * \param[in]       rect: Its ordinary place, without the title bar
 * \param[in]       maximized: Whether it opens maximised
 * \return          false, changing nothing, once the window is shown, or for a size below 1
 *                  or above CONSOLE_MAX_WINDOW_SIZE
 */
bool dtr_host_set_editor_rect(dtr_host_t *host, SDL_Rect rect, bool maximized);

/**
 * \brief           Take in where the editor's window is now
 *
 * Not while it is as it was when it opened: the place kept is then still the one it was
 * given, even if that was out of reach and it opened somewhere else.
 *
 * Maximised, it keeps the ordinary place it goes back to, which moves along to the middle
 * when it is maximised on another display.
 *
 * \param[in]       rect: Its place now
 * \param[in]       maximized: Whether it is maximised
 * \param[in]       display: The display it is on
 */
void dtr_host_editor_at(dtr_host_t *host, SDL_Rect rect, bool maximized, SDL_DisplayID display);

/**
 * \brief           Make sure that a window about to open can be taken hold of
 *
 * It keeps its place if enough of its title bar is on a display (DTR_HOST_REACH), and is
 * centred on the first display otherwise. Either way it is made no larger than that display.
 * Pure.
 *
 * \param[in]       displays: What windows may use of each display, the main one first
 * \param[in]       count: How many there are
 * \param[in]       title: The title bar's height; 0 where a window's place says only which
 *                  display it is on (Wayland)
 * \param[in,out]   rect: The window's place, without its title bar
 * \return          `false` when it was centred
 */
bool dtr_host_place_window(const SDL_Rect *displays, int32_t count, int32_t title, SDL_Rect *rect);
#endif

/**
 * \brief           Copy assets from the main program into the game
 *
 * Requests add up and are carried out once, before the game's next frame.
 * Nothing happens when no game is playing.
 *
 * \param[in]       kinds: dtr_asset_kind_t flags
 */
void dtr_host_push(dtr_host_t *host, uint32_t kinds);

#if DEV_BUILD
/**
 * \brief           Add a message for the editor's console panel
 */
void dtr_host_message(dtr_host_t *host, const dtr_dev_msg_t *msg);

/**
 * \brief           Add a note on the game to the console panel (source "dev"),
 *                  and to the log
 */
void dtr_host_note(dtr_host_t                          *host,
                   dtr_dev_level_t                      level,
                   SDL_PRINTF_FORMAT_STRING const char *fmt,
                   ...) SDL_PRINTF_VARARG_FUNC(3);

/**
 * \brief           Pass on a line a program logged, or an error it did not
 *                  catch: the game's go to the console panel
 */
void dtr_host_log(dtr_host_t          *host,
                  const dtr_console_t *con,
                  dtr_dev_level_t      level,
                  const char          *text);

/**
 * \brief           Read console panel messages from dithrkit on \p input
 *
 * Each line is one message, as dev_msg.h describes, parsed in the main
 * program's JS context once per frame. Lines that are not valid messages are
 * logged and skipped.
 * \return          false if the reader could not start
 */
bool dtr_host_listen(dtr_host_t *host, FILE *input);

/**
 * \brief           Parse and add the lines the channel has read (dtr_host_iterate does this)
 *
 * A line that starts with DTR_DEV_REPLY_PREFIX is kept whole for the editor
 * (dtr_host_take_reply) and is no message.
 */
void dtr_host_read_channel(dtr_host_t *host);

/**
 * \brief           Send the editor's requests to dithrkit on \p output
 * \param[in]       output: Stream to write, such as stdout, or NULL for none; it is not closed
 */
void dtr_host_ask_on(dtr_host_t *host, FILE *output);

/**
 * \brief           Write one request of the editor's, as dev_msg.h describes
 * \param[in]       text: One line of at most DTR_DEV_REQUEST_MAX bytes, not empty
 * \return          false with nowhere to send it, a text that is no such line (nothing is
 *                  written), or a write that failed, as to a pipe nobody reads any more: the
 *                  program must ignore SIGPIPE for that to be an answer and not its end
 */
bool dtr_host_request(dtr_host_t *host, const char *text);

/**
 * \brief           Take the oldest answer dithrkit sent
 * \return          The line without its newline, to free with DTR_FREE, or NULL when there is none
 */
char *dtr_host_take_reply(dtr_host_t *host);

/** \brief          How often the host looks for files changed in the project, in ms */
#define DTR_HOST_WATCH_MS 250

/** \brief          Most changed paths kept for the editor; more are dropped */
#define DTR_HOST_MAX_CHANGED 1024

/**
 * \brief           Look for project files changed on disk since the last look
 *
 * dtr_host_iterate does this every DTR_HOST_WATCH_MS. The paths, relative to
 * the project folder, are kept until the editor takes them
 * (dtr_host_take_changes, dev.fileChanges).
 * \return          The number of files changed
 */
int32_t dtr_host_watch_files(dtr_host_t *host);

/**
 * \brief           Take the changed paths kept for the editor, oldest first
 * \return          A JS array of strings in \p ctx
 */
JSValue dtr_host_take_changes(dtr_host_t *host, JSContext *ctx);

/**
 * \brief           Record a project file \p con wrote or deleted, so it is not
 *                  reported as changed on disk. Only the editor's writes are recorded.
 * \param[in]       path: Relative to the project folder
 */
void dtr_host_wrote(dtr_host_t *host, const dtr_console_t *con, const char *path);

/**
 * \brief           Record a project folder \p con moved, as dtr_host_wrote does a file
 * \param[in]       from: Where it was, relative to the project folder
 * \param[in]       dest: Where it is now
 */
void dtr_host_moved(dtr_host_t *host, const dtr_console_t *con, const char *from, const char *dest);

/**
 * \brief           The UI scale the editor's window opens at on a display
 *
 * The largest at which DTR_HOST_EDITOR_OPEN_W by DTR_HOST_EDITOR_OPEN_H editor
 * pixels fit the display's usable area: a whole number from 2 to
 * DTR_HOST_MAX_UI_SCALE, or below 2 a quarter step (1, 1.25, 1.5 or 1.75).
 * Pure.
 *
 * \param[in]       usable_w: The display's usable width, in physical pixels
 * \param[in]       usable_h: The display's usable height, in physical pixels
 */
float dtr_host_auto_ui_scale(float usable_w, float usable_h);

/**
 * \brief           The place nearest \p offset that is a whole number of panel
 *                  pixels from the display's edge
 * \param[in]       win_px: Where the window starts on its display, in window pixels
 * \param[in]       offset: A place in the window, in window pixels
 * \param[in]       ratio: Panel pixels per window pixel (dtr_panel_ratio)
 * \return          The place in the window, in window pixels
 */
float dtr_host_panel_align(float win_px, float offset, float ratio);

/**
 * \brief           The editor's screen size for a window, and the scale it shows at
 *
 * The scale is \p scale when the smallest screen fits the window at it.
 * Otherwise, and when \p scale is 0, the window chooses: the largest whole
 * scale at which DTR_HOST_EDITOR_OPEN_W by DTR_HOST_EDITOR_OPEN_H fits when
 * that is 2 or more. In a smaller window it is 2 as long as the smallest
 * screen fits at that, and then the fraction at which a screen
 * DTR_HOST_EDITOR_MIN_W by DTR_HOST_EDITOR_OPEN_H fills the window, never
 * less than 1. The scale is more when the screen
 * would be larger than the renderer's largest texture. The
 * screen fills the window at that scale and is never smaller than
 * DTR_HOST_EDITOR_MIN_W by DTR_HOST_EDITOR_MIN_H. Pure.
 *
 * \param[in]       out_w: The window's width, in physical pixels
 * \param[in]       out_h: The window's height, in physical pixels
 * \param[in]       scale: The UI scale wanted, 1 or more; 0 for automatic
 * \param[in]       max_size: The largest texture side; 0 for no limit
 * \param[out]      width: The editor's screen width, in editor pixels
 * \param[out]      height: The editor's screen height, in editor pixels
 * \return          The scale it shows at
 */
float dtr_host_fit_editor(int32_t  out_w,
                          int32_t  out_h,
                          float    scale,
                          int32_t  max_size,
                          int32_t *width,
                          int32_t *height);

/**
 * \brief           Whether a UI scale can be chosen (pure)
 * \param[in]       scale: A whole number from 1 to DTR_HOST_MAX_UI_SCALE, or
 *                  1.25, 1.5 or 1.75, or 0 for automatic
 */
bool dtr_host_valid_ui_scale(float scale);

/**
 * \brief           Choose the editor's UI scale; it applies from the next frame
 * \param[in]       scale: One that dtr_host_valid_ui_scale accepts
 * \return          false for any other value
 */
bool dtr_host_set_ui_scale(dtr_host_t *host, float scale);
#endif

/**
 * \brief           Handle one SDL event: window events here, input passed
 *                  to the program it belongs to in that program's pixels
 */
void dtr_host_event(dtr_host_t *host, SDL_Event *event);

/**
 * \brief           Run the frame of each program that is due, present the
 *                  window, then carry out the programs' requests to reload,
 *                  restart or quit
 * \return          false once the main program has stopped or could not restart
 */
bool dtr_host_iterate(dtr_host_t *host);

/**
 * \brief           Enter or leave fullscreen, at a program's request
 *
 * The main program changes the main window; a program in its own window
 * changes that window. Other programs are refused.
 * \return          true on success; false on failure or a refused program
 */
bool dtr_host_set_fullscreen(dtr_host_t *host, const dtr_console_t *con, bool fullscreen);

/**
 * \brief           Whether the window a program is shown in is fullscreen
 */
bool dtr_host_fullscreen(const dtr_host_t *host, const dtr_console_t *con);

/**
 * \brief           Ask for a program's window to wait for the display, or not
 *
 * Stored on the program (con->vsync) and applied at once. Only one window
 * waits: the game's when one is playing, else the main one.
 */
void dtr_host_set_vsync(dtr_host_t *host, dtr_console_t *con, bool vsync);

/**
 * \brief           Whether the window a program is shown in waits for the display
 *
 * Always true on the web, where frames follow requestAnimationFrame.
 */
bool dtr_host_vsync(const dtr_host_t *host, const dtr_console_t *con);

/**
 * \brief           The size of the window a program is shown in, in window coordinates
 */
void dtr_host_window_size(const dtr_host_t    *host,
                          const dtr_console_t *con,
                          int32_t             *width,
                          int32_t             *height);

/**
 * \brief           Resize the window, at a program's request
 *
 * As with dtr_host_set_fullscreen, the main window or the program's own one.
 * \return          false for a size out of range, a failed resize, or a
 *                  refused program
 */
bool dtr_host_set_window_size(dtr_host_t          *host,
                              const dtr_console_t *con,
                              int32_t              width,
                              int32_t              height);

/**
 * \brief           Record whether a program wants text input. The window gets
 *                  text input events while the focused program wants them.
 */
void dtr_host_text_input(dtr_host_t *host, const dtr_console_t *con, bool enable);

/** \brief          The most an expanding screen grows: this many times the cart's size, per side */
#define DTR_HOST_EXPAND_MAX 2

/**
 * \brief           An expanding cart's screen size for a window, and the scale it shows at
 *
 * The cart's screen is turned to the window's shape, its longer side along the window's
 * longer side, so that a game pixel is the same size whichever way a phone is held. The
 * scale is the largest whole number at which that screen fits; the screen then grows to fill
 * the window at that scale, up to DTR_HOST_EXPAND_MAX times the cart's size on each side, and
 * never smaller than the turned cart's size. A larger scale is taken while the screen would
 * exceed the renderer's largest texture. With a fixed \p scale the screen does not grow: it is
 * the cart's own size. Pure.
 *
 * \param[in]       out_w: The window's width, in physical pixels
 * \param[in]       out_h: The window's height, in physical pixels
 * \param[in]       base_w: The cart's screen width (display.width)
 * \param[in]       base_h: The cart's screen height (display.height)
 * \param[in]       scale: A fixed scale, or 0 for the largest that fits
 * \param[in]       max_size: The largest texture side; 0 for no limit
 * \param[out]      width: The screen width, in game pixels
 * \param[out]      height: The screen height, in game pixels
 * \return          The scale it shows at; 0 when even 1x does not fit, and it is shrunk
 */
int32_t dtr_host_fit_expand(int32_t  out_w,
                            int32_t  out_h,
                            int32_t  base_w,
                            int32_t  base_h,
                            int32_t  scale,
                            int32_t  max_size,
                            int32_t *width,
                            int32_t *height);

/** \brief          Room left for a title bar where the system doesn't say how tall it is */
#define DTR_HOST_TITLE_BAR 40

/**
 * \brief           Make a window's size fit the display it opens on
 *
 * A size that fits is left as it is. Otherwise it becomes the largest whole multiple of the
 * cart's screen that fits the display and is no larger than the size asked for, or, where even
 * the screen itself is too large, the largest size of the screen's shape. Pure; all sizes are
 * in physical pixels.
 *
 * \param[in]       avail_w: The room the display has for the window, across
 * \param[in]       avail_h: The room it has, down
 * \param[in]       base_w: The cart's screen width (display.width)
 * \param[in]       base_h: The cart's screen height (display.height)
 * \param[in,out]   width: The window's width
 * \param[in,out]   height: The window's height
 * \return          `true` when the size was changed
 */
bool dtr_host_fit_window(int32_t  avail_w,
                         int32_t  avail_h,
                         int32_t  base_w,
                         int32_t  base_h,
                         int32_t *width,
                         int32_t *height);

/**
 * \brief           Place a program's screen in a panel (pure; used by dtr_host_set_view)
 *
 * Fit uses the largest whole number of physical pixels per program pixel
 * that fits, centred; below 1x it shrinks to fit and sets out->shrunk. A
 * fixed scale is centred and may exceed the panel, which crops it.
 *
 * \param[in]       view: panel and scale; rect, shrunk and zoom are written
 * \param[in]       width: Program screen width, in its pixels
 * \param[in]       height: Program screen height
 * \param[in]       px_x: Physical pixels per main-program pixel, across
 * \param[in]       px_y: Physical pixels per main-program pixel, down
 * \param[in]       off_x: Where the main program's screen starts, in physical pixels, across
 * \param[in]       off_y: Where the main program's screen starts, in physical pixels, down
 */
void dtr_host_layout_view(dtr_host_view_t *view,
                          int32_t          width,
                          int32_t          height,
                          float            px_x,
                          float            px_y,
                          float            off_x,
                          float            off_y);

/**
 * \brief           Whether a program's frame is due (pure; used by dtr_host_iterate)
 *
 * A frame is due within half a host frame of its time, so a program at the
 * host's rate steps every host frame despite jitter. When due, next_due_ns
 * advances by one frame, or restarts from now if the program fell behind.
 *
 * \param[in]       now_ns: Current time
 * \param[in,out]   next_due_ns: When the frame is due; 0 = now
 * \param[in]       fps: The program's target FPS
 * \param[in]       frame_ns: Time between host frames
 */
bool dtr_host_frame_due(uint64_t now_ns, uint64_t *next_due_ns, int32_t fps, uint64_t frame_ns);

/**
 * \brief           Whether host frames that should wait for the display do (pure)
 *
 * A driver can accept vsync and not wait, or stop waiting while the window is
 * hidden. Host frames much shorter than a refresh mean it does not.
 *
 * \param[in]       frame_ns: Smoothed time between host frames
 * \param[in]       refresh_hz: The display's refresh rate; 0 = unknown (taken as 240)
 */
bool dtr_host_vsync_held(uint64_t frame_ns, float refresh_hz);

/**
 * \brief           Choose the window that waits for the display, and check that it does
 *
 * Called each host frame (dtr_host_iterate). The game's window waits when one
 * is playing, else the main one, if its program asks to (con->vsync) and it
 * is shown. Waits that do not hold (dtr_host_vsync_held) fall back to the
 * timer for a few seconds. Does nothing on the web.
 */
void dtr_host_update_vsync(dtr_host_t *host, uint64_t now_ns);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_HOST_H
