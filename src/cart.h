/**
 * \file            cart.h
 * \brief           Cart configuration, data structures, loading, and save/load
 */

#ifndef DTR_CART_H
#define DTR_CART_H

#include "console.h"
#include "quickjs_compat.h"
#include "scene.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

#define DTR_CART_MAX_MAPS      CONSOLE_MAX_MAPS
#define DTR_CART_PERSIST_SLOTS 64
#define DTR_CART_MAX_DSLOTS    DTR_CART_PERSIST_SLOTS
#define DTR_CART_MAX_KV        64
#define DTR_CART_KEY_LEN       64
#define DTR_CART_VAL_LEN       4096 // A value is at most 4095 bytes; a longer one is refused
#define DTR_CART_TITLE_LEN     64

// ------------------------------------------------------------------------
// Map object
// ------------------------------------------------------------------------

typedef struct dtr_map_object {
    char    name[64];
    char    type[64];
    float   x;
    float   y;
    float   w;
    float   h;
    int32_t gid;
    // Properties stored as a JS object (ref-counted)
    JSValue props;
} dtr_map_object_t;

// ------------------------------------------------------------------------
// Map layer
// ------------------------------------------------------------------------

typedef struct dtr_map_layer {
    char              name[32];
    bool              is_tile_layer;
    int32_t           width;
    int32_t           height;
    int32_t          *tiles; /**< Tile indices, width*height (tile layers) */
    dtr_map_object_t *objects;
    int32_t           object_count;
    int32_t           object_capacity;
} dtr_map_layer_t;

// ------------------------------------------------------------------------
// Map level
// ------------------------------------------------------------------------

typedef struct dtr_map_level {
    char             name[64];
    int32_t          width;  /**< Map width in tiles */
    int32_t          height; /**< Map height in tiles */
    int32_t          room_w; /**< Size of a room in tiles; 0 when the map has no rooms */
    int32_t          room_h;
    dtr_map_layer_t *layers;
    int32_t          layer_count;
} dtr_map_level_t;

/**
 * \brief           Give a map a room size: both sides from 1 to CONSOLE_MAX_MAP_SIZE, or 0 for
 *                  a map with no rooms
 * \return          false, with no change, for any other size
 */
bool dtr_map_level_set_rooms(dtr_map_level_t *level, int32_t room_w, int32_t room_h);

/**
 * \brief           A tile layer of a map
 * \param[in]       level: The map, or NULL
 * \return          NULL when there is no layer \p idx, or it is one of objects
 */
const dtr_map_layer_t *dtr_map_level_tile_layer(const dtr_map_level_t *level, int32_t idx);

// ------------------------------------------------------------------------
// Cart display config
// ------------------------------------------------------------------------

/**
 * \brief           How the framebuffer is shown in a window (display.scaleMode)
 */
typedef enum dtr_scale_mode {
    DTR_SCALE_INTEGER = 0, /**< Whole-number scales; the default */
    DTR_SCALE_LETTERBOX,   /**< Largest aspect-correct size at any scale */
    DTR_SCALE_STRETCH,     /**< Fills the window, distorting the image */
    DTR_SCALE_OVERSCAN,    /**< Fills the window keeping the aspect, cropping the edges */
    DTR_SCALE_EXPAND,      /**< The framebuffer grows to the window's shape (dtr_host_fit_expand) */
} dtr_scale_mode_t;

typedef struct dtr_cart_display {
    int32_t width;
    int32_t height;
    int32_t palette_size;
    int32_t window_width;  // 0 = derive from framebuffer (see dtr_cart_validate)
    int32_t window_height; // 0 = derive from framebuffer (see dtr_cart_validate)
    int32_t scale_mode;    // A dtr_scale_mode_t
    bool    fullscreen;
    bool    vsync;       // present on the display's refresh (desktop; the web always does)
    bool    boot_screen; // open with dithr's boot screen, where there is one (boot.h)
    bool    is_editor;   // The editor's own screen, which may be larger than a game's
    char    window_title[128];
} dtr_cart_display_t;

// ------------------------------------------------------------------------
// Cart timing config
// ------------------------------------------------------------------------

typedef struct dtr_cart_timing {
    int32_t fps;
    int32_t ups;
    bool    frozen;
} dtr_cart_timing_t;

// ------------------------------------------------------------------------
// Cart sprite config
// ------------------------------------------------------------------------

typedef struct dtr_cart_sprites {
    int32_t tile_w;
    int32_t tile_h;
    int32_t sheet_w;
    int32_t sheet_h;
    int32_t max_sprites;
} dtr_cart_sprites_t;

// ------------------------------------------------------------------------
// Cart runtime config
// ------------------------------------------------------------------------

typedef struct dtr_cart_runtime {
    uint32_t mem_limit;   /**< JS heap limit in bytes */
    uint32_t stack_limit; /**< JS stack limit in bytes */
} dtr_cart_runtime_t;

// ------------------------------------------------------------------------
// Cart audio config
// ------------------------------------------------------------------------

typedef struct dtr_cart_audio {
    bool enabled; // audio.enabled in cart.json, or audio.channels (0 is off) as it was
} dtr_cart_audio_t;

// ------------------------------------------------------------------------
// Cart input mapping config
// ------------------------------------------------------------------------

#define DTR_CART_MAX_INPUT_ACTIONS  32 // As many as the input system holds (DTR_INPUT_MAX_ACTIONS)
#define DTR_CART_MAX_INPUT_BINDINGS 8
#define DTR_CART_BIND_NAME_LEN      32

typedef struct dtr_cart_input_mapping {
    char    action[32];
    char    bindings[DTR_CART_MAX_INPUT_BINDINGS][DTR_CART_BIND_NAME_LEN];
    int32_t bind_count;
} dtr_cart_input_mapping_t;

typedef struct dtr_cart_input {
    dtr_cart_input_mapping_t mappings[DTR_CART_MAX_INPUT_ACTIONS];
    int32_t                  mapping_count;
} dtr_cart_input_t;

// ------------------------------------------------------------------------
// Cart meta (full configuration)
// ------------------------------------------------------------------------

typedef struct dtr_cart_meta {
    char title[DTR_CART_TITLE_LEN];
    char author[DTR_CART_TITLE_LEN];
    char version[32];
    char description[256];
    char id[128];
} dtr_cart_meta_t;

// ------------------------------------------------------------------------
// Cart — complete cart state
// ------------------------------------------------------------------------

struct dtr_cart {
    dtr_cart_meta_t meta;

    // Config sections (flat, not nested in meta)
    dtr_cart_display_t display;
    dtr_cart_timing_t  timing;
    dtr_cart_sprites_t sprites;
    dtr_cart_runtime_t runtime;
    dtr_cart_audio_t   audio;
    dtr_cart_input_t   input;

    // JS source code (owned)
    char  *code;
    size_t code_len;

    // Asset paths from cart.json
    char    sprite_sheet_path[512];
    char    sprite_flags_path[512];
    char    palette_path[512];     /**< display.palette: palette.hex */
    char    synth_sfx_path[512];   /**< audio.sfx: the editor's sfx.json */
    char    synth_music_path[512]; /**< audio.music: the editor's music.json */
    char    code_path[512];
    char    map_paths[DTR_CART_MAX_MAPS][512];
    char    font_paths[CONSOLE_MAX_FONTS][512]; /**< fonts: the files of the cart's fonts */
    int32_t font_count;                         /**< How many of them cart.json lists */
    char    scene_paths[CONSOLE_MAX_SCENES][512];

    // Map levels
    dtr_map_level_t *maps[DTR_CART_MAX_MAPS];
    int32_t          map_count;
    int32_t          current_map;

    // 3D scenes. Only the current one is built
    dtr_scene_t *scenes[CONSOLE_MAX_SCENES];
    int32_t      scene_count;
    int32_t      current_scene;

    // Sprite sheet raw RGBA (loaded, then passed to graphics)
    uint8_t *sprite_rgba;
    int32_t  sprite_w;
    int32_t  sprite_h;
    int32_t  sprite_rgba_w;
    int32_t  sprite_rgba_h;

    // dget/dset numeric persistence
    double dslots[DTR_CART_PERSIST_SLOTS];

    // Save data changed since the last write to disk (see dtr_cart_persist_flush)
    bool save_dirty;

    // The last write of the save file failed (see dtr_cart_persist_close)
    bool save_unwritten;

    // The save file on disk was there but could not be loaded: it is kept aside, not overwritten
    bool save_load_failed;

    // Where the cart came from, hashed (dtr_cart_set_origin): it keys the
    // cart's saves, so a cart can't choose to read another's
    uint64_t origin;

    // Named key/value persistence; save_warned once cart.save has warned of a refused value
    bool     save_warned;
    char     kv_keys[DTR_CART_MAX_KV][DTR_CART_KEY_LEN];
    char     kv_values[DTR_CART_MAX_KV][DTR_CART_VAL_LEN];
    int32_t  kv_count;
    uint32_t kv_edits; // Another number when a value may be another (dtr_cart_longest_value)

    // Folder of cart.json, ending in a separator ("./" for the working folder),
    // for resolving relative asset paths
    char base_path[512];

    // Folder the code path is relative to, when not base_path (the editor bundle)
    char code_dir[512];

    // The cart file the cart is read from, or NULL for a folder (cart_zip.h)
    struct dtr_cart_zip *archive;

    // cartFormat in cart.json: 0 when absent (a project folder), -1 when not a
    // whole number of 0 or more
    int32_t cart_format;

    // "sealed" in cart.json: an export without its source, which plays but
    // never opens in the editor
    bool sealed;

    // JS context ref (for object properties in map objects)
    JSContext *ctx;
};

// ------------------------------------------------------------------------
// Cart lifecycle
// ------------------------------------------------------------------------

dtr_cart_t *dtr_cart_create(void);
void        dtr_cart_destroy(dtr_cart_t *cart);
void        dtr_cart_free_map(dtr_cart_t *cart, int32_t idx);

/** \brief Free a scene of the cart. Its slot stays, with none in it */
void dtr_cart_free_scene(dtr_cart_t *cart, int32_t idx);

/**
 * \brief           The scene in use, built for the size of the sheet's tiles
 * \return          The scene, or NULL if the cart has none there
 */
dtr_scene_t *dtr_cart_scene(dtr_cart_t *cart, int32_t tile_w, int32_t tile_h);

/**
 * \brief           Use another scene, by its name, and build it
 * \return          false, changing nothing, if none has the name
 */
bool dtr_cart_use_scene(dtr_cart_t *cart, const char *name, int32_t tile_w, int32_t tile_h);

/**
 * \brief           Free a map level, its layers, tiles and objects
 * \param[in]       level: Level to free; NULL is ignored
 * \param[in]       ctx: JS context that owns the objects' props, or NULL
 */
void dtr_map_level_destroy(dtr_map_level_t *level, JSContext *ctx);

/*
 * Largest save file read, in bytes; a bigger one is left alone and not loaded.
 * It holds the largest file dtr_cart_persist_save writes: 64 keys and values
 * whose every byte is escaped to six, about 1.6 MiB.
 */
#define DTR_CART_SAVE_MAX_BYTES ((size_t)2 * 1024 * 1024)

/** Memory limit of the temporary runtime that parses a save file, in bytes */
#define DTR_CART_SAVE_MEM_BYTES ((size_t)16 * 1024 * 1024)

/** Most tile data, in bytes, that all of one console's maps may hold together */
#define DTR_MAP_TILE_BUDGET ((size_t)64 * 1024 * 1024)

/**
 * \brief           Bytes of tile data in the tile layers of a level
 * \param[in]       level: Level to measure; NULL counts as 0
 */
size_t dtr_map_level_tile_bytes(const dtr_map_level_t *level);

/**
 * \brief           Bytes of tile data in a cart's maps, leaving one slot out
 * \param[in]       skip_idx: Slot not to count (the one being replaced), or -1 for none
 */
size_t dtr_cart_map_tile_bytes(const dtr_cart_t *cart, int32_t skip_idx);

/**
 * \brief           Move the properties of the maps' and the scenes' objects to a new JS context
 *
 * Map object `props` are JS values owned by the runtime that imported the
 * map. Call before that runtime is destroyed (hot reload); copies each
 * value into \p new_ctx and sets `cart->ctx` to it.
 */
void dtr_cart_rebind_ctx(dtr_cart_t *cart, JSContext *new_ctx);

/** \brief Most values (array items and properties) one copy of object props may hold */
#define DTR_PROPS_MAX_NODES 65536

/** \brief Deepest nesting of arrays and objects in object props that is copied */
#define DTR_PROPS_MAX_DEPTH 32

/**
 * \brief           Copy a value's plain data from one context to another
 *
 * What JSON would keep, read without running any code of \p src: null,
 * booleans, numbers (one that is not finite becomes null), strings, arrays,
 * and of an object its own enumerable properties that hold a value. A getter
 * is not called and a toJSON is not asked: such a property, a function, a
 * symbol, a Proxy and a module's namespace are left out (null in an array).
 * So a caller may hold pointers into the cart's maps across the call, and may
 * call it for a runtime that is being replaced.
 *
 * \return          The copy in \p dst, or JS_UNDEFINED if \p val is no such value,
 *                  nests deeper than DTR_PROPS_MAX_DEPTH or holds more than
 *                  DTR_PROPS_MAX_NODES values (a cycle does)
 */
JSValue dtr_cart_copy_json_value(JSContext *src, JSContext *dst, JSValueConst val);

/**
 * \brief           Copy a map level, with its objects' props moved to another context
 * \param[in]       src_ctx: Context that owns src's props, or NULL (props dropped)
 * \param[in]       dst_ctx: Context the copy's props belong to, or NULL (props dropped)
 * \return          The copy, or NULL if memory runs out
 */
dtr_map_level_t *
dtr_map_level_clone(const dtr_map_level_t *src, JSContext *src_ctx, JSContext *dst_ctx);

/**
 * \brief           Put a layer at another place in a level's stack
 * \param[in]       to: The layer's index once it is moved
 * \return          false if there is no such layer or place
 */
bool dtr_map_level_move_layer(dtr_map_level_t *level, int32_t from, int32_t to);

/**
 * \brief           Replace every map of dst with a copy of src's
 *
 * The current map stays the one of its name, or its slot when src has no map
 * of that name; without either it becomes 0.
 *
 * \return          false if memory ran out; dst then has the maps copied so far
 */
bool dtr_cart_copy_maps(dtr_cart_t *dst, const dtr_cart_t *src);

/**
 * \brief           Replace every 3D scene of dst with a copy of src's
 *
 * The one in use stays the one of its name, as for maps, and its parts stay moved and hidden as
 * they were.
 *
 * \return          false if one could not be copied; its slot then has none
 */
bool dtr_cart_copy_scenes(dtr_cart_t *dst, const dtr_cart_t *src);

/**
 * \brief           Fill cart with compiled defaults
 */
void dtr_cart_defaults(dtr_cart_t *cart);

/**
 * \brief           Parse and validate a cart.json
 * \param[in]       cart: Cart state
 * \param[in]       ctx: JS context for JSON parsing
 * \param[in]       json: Raw JSON string
 * \param[in]       len: JSON string length
 * \return          true on success
 */
bool dtr_cart_parse(dtr_cart_t *cart, JSContext *ctx, const char *json, size_t len);

/**
 * \brief           Validate cart meta values against compiled ceilings
 * \return          true if all values are within bounds
 */
bool dtr_cart_validate(dtr_cart_t *cart);

/**
 * \brief           Load cart file from disk path
 */
bool dtr_cart_load(dtr_cart_t *cart, JSContext *ctx, const char *path);

/**
 * \brief           Folder the code path is relative to
 *
 * The cart's own folder, except for the editor, whose code comes from its
 * bundle while its assets come from the project.
 */
const char *dtr_cart_code_dir(const dtr_cart_t *cart);

/** What dtr_cart_save did with a value */
typedef enum dtr_cart_save_result {
    DTR_CART_SAVE_SAME,     /**< The value was kept already: nothing changed */
    DTR_CART_SAVE_CHANGED,  /**< The value is kept, and the save file must be written */
    DTR_CART_SAVE_TOO_LONG, /**< Refused: the value is DTR_CART_VAL_LEN bytes or more */
    DTR_CART_SAVE_FULL,     /**< Refused: a new key, with all DTR_CART_MAX_KV of them in use */
} dtr_cart_save_result_t;

/*
 * Persistence (key-value). dtr_cart_delete_key and the numeric slots' dtr_cart_dset
 * return whether the stored data changed, which is when the save file has to be
 * written.
 */
dtr_cart_save_result_t dtr_cart_save(dtr_cart_t *cart, const char *key, const char *value);
const char            *dtr_cart_load_key(dtr_cart_t *cart, const char *key);
bool                   dtr_cart_delete_key(dtr_cart_t *cart, const char *key);
/** \brief           The bytes of the longest value kept, for sys.usage */
size_t dtr_cart_longest_value(const dtr_cart_t *cart);
bool   dtr_cart_has_key(dtr_cart_t *cart, const char *key);

// Persistence (numeric slots)
bool   dtr_cart_dset(dtr_cart_t *cart, int32_t index, double value);
double dtr_cart_dget(dtr_cart_t *cart, int32_t index);

/**
 * \brief           Set where the cart came from, which keys its saves
 *
 * Natively the cart's absolute path; on the web its URL. Parsing cart.json
 * clears it, so set it after.
 */
void dtr_cart_set_origin(dtr_cart_t *cart, const char *origin);

/**
 * \brief           The name of the cart's save folder: its title, made safe as a
 *                  folder name, then its origin's hash, as "<title>-<16 hex digits>"
 */
void dtr_cart_save_folder(const dtr_cart_t *cart, char *out, size_t out_sz);

/**
 * \brief           The path of the save folder of that name
 *
 * "<user settings>/dithr/<folder>/", or "<DITHR_SAVE_DIR>/<folder>/" when that
 * environment variable is set. Reading passes false for \p make, so that a cart
 * which never saves leaves no folder behind.
 *
 * \param[in]       folder: The folder's name, from dtr_cart_save_folder
 * \param[in]       make: Make the folder when it is missing
 * \return          The path with a trailing separator (free with SDL_free), or NULL
 */
char *dtr_cart_save_root(const char *folder, bool make);

// Disk persistence — flush/load dslots + kv to/from a JSON file
bool dtr_cart_persist_save(dtr_cart_t *cart);

/**
 * \brief           Write the save file if save data changed since the last write
 * \return          true if nothing was pending or the write succeeded
 */
bool dtr_cart_persist_flush(dtr_cart_t *cart);

/**
 * \brief           Write the save file as the cart closes: what changed since the last
 *                  write, and what a write that failed left unwritten
 * \return          true if nothing was pending or the write succeeded
 */
bool dtr_cart_persist_close(dtr_cart_t *cart);
bool dtr_cart_persist_load(dtr_cart_t *cart);

/**
 * \brief           Read a save's text into the cart's slots and keys, as
 *                  dtr_cart_persist_load does with the save file's
 *
 * Like JS_ParseJSON, it needs a zero byte after the text, as SDL_LoadFile gives.
 *
 * \return          false if the text isn't JSON
 */
bool dtr_cart_persist_parse(dtr_cart_t *cart, const char *json, size_t len);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_CART_H
