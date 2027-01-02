/**
 * \file            console_defs.h
 * \brief           Compile-time constants and memory macros (no SDL dependency)
 *
 * This header is intentionally free of SDL includes so that modules which
 * only need the CONSOLE_* constants and DTR_MALLOC/FREE macros (e.g.
 * graphics) can be compiled and tested without linking SDL.
 */

#ifndef DTR_CONSOLE_DEFS_H
#define DTR_CONSOLE_DEFS_H

#include <stdbool.h>
#include <stddef.h>
#include <stdint.h>
#include <stdlib.h>

// ------------------------------------------------------------------------
// Compile-time defaults — every value overridable via CMake cache
// ------------------------------------------------------------------------

// Display
#ifndef CONSOLE_FB_WIDTH
#define CONSOLE_FB_WIDTH 320
#endif
#ifndef CONSOLE_FB_HEIGHT
#define CONSOLE_FB_HEIGHT 180
#endif
// A game's screen, either way up: the same for every player, so not build options.
// packages/sdk/lib/cart-files.js and packages/editor/src/cart_files.ts check them too
#define CONSOLE_FB_MIN_SIDE  64
#define CONSOLE_FB_MAX_LONG  640
#define CONSOLE_FB_MAX_SHORT 480
// The editor's own screen
#define CONSOLE_EDITOR_FB_MAX_LONG  1920
#define CONSOLE_EDITOR_FB_MAX_SHORT 1080
#ifndef CONSOLE_PALETTE_SIZE
#define CONSOLE_PALETTE_SIZE 256
#endif
#ifndef CONSOLE_WINDOW_SCALE
#define CONSOLE_WINDOW_SCALE 3 // Default window size = framebuffer x this
#endif
#ifndef CONSOLE_MAX_WINDOW_SIZE
#define CONSOLE_MAX_WINDOW_SIZE 16384
#endif

// Cart files
#ifndef CONSOLE_MAX_CART_FILE_BYTES
#define CONSOLE_MAX_CART_FILE_BYTES (32u * 1024u * 1024u) // Largest file a cart may name or read
#endif
#ifndef CONSOLE_MAX_CART_BYTES
#define CONSOLE_MAX_CART_BYTES (64u * 1024u * 1024u) // All of a cart file's entries, unpacked
#endif
#ifndef CONSOLE_MAX_CART_PACKED_BYTES
#define CONSOLE_MAX_CART_PACKED_BYTES (4u * 1024u * 1024u) // A whole cart file, picture and all
#endif
#ifndef CONSOLE_MAX_CART_ENTRIES
#define CONSOLE_MAX_CART_ENTRIES 4096u // Entries in a cart file, folders included
#endif
#ifndef CONSOLE_CART_FORMAT
#define CONSOLE_CART_FORMAT 5 // Newest cartFormat this player runs
#endif

// Sprites
#ifndef CONSOLE_MAX_SPRITES
#define CONSOLE_MAX_SPRITES 4096
#endif
// Flags of a sprite: as many as a flags .hex file holds, so not a build option
#define CONSOLE_SPRITE_FLAGS 16

// Maps
#ifndef CONSOLE_MAX_MAPS
#define CONSOLE_MAX_MAPS 32
#endif
#ifndef CONSOLE_MAX_MAP_SIZE
#define CONSOLE_MAX_MAP_SIZE 1024 // Map width and height, in tiles
#endif
#ifndef CONSOLE_MAX_MAP_LAYERS
#define CONSOLE_MAX_MAP_LAYERS 6
#endif
#ifndef CONSOLE_MAX_MAP_OBJECTS
#define CONSOLE_MAX_MAP_OBJECTS 2048
#endif

// 3D scenes
#define CONSOLE_MAX_SCENES        32
#define CONSOLE_MAX_SCENE_SIDE    64    // Width and depth, in cells
#define CONSOLE_MAX_SCENE_HEIGHT  32    // In cells
#define CONSOLE_MAX_SCENE_FACES   16384 // That can show
#define CONSOLE_MAX_SCENE_OBJECTS 1024
#define CONSOLE_MAX_SCENE_LIGHTS  128 // Objects that give light

// A cart's fonts. A letter's row is 32 bits, so neither is a build option
#define CONSOLE_MAX_FONTS        16
#define CONSOLE_MAX_FONT_SIZE    32   // Width and height of a letter, in pixels
#define CONSOLE_MAX_FONT_LETTERS 4096 // Past ASCII, in a font

// Draw list: room for a sprite for each of an object layer's objects, twice over
#ifndef CONSOLE_MAX_DRAW_CMDS
#define CONSOLE_MAX_DRAW_CMDS 4096
#endif

// Runtime
#ifndef CONSOLE_TARGET_FPS
#define CONSOLE_TARGET_FPS 60
#endif
#ifndef CONSOLE_JS_HEAP_MB
#define CONSOLE_JS_HEAP_MB 64
#endif
#ifndef CONSOLE_JS_STACK_KB
#define CONSOLE_JS_STACK_KB 512
#endif
#ifndef CONSOLE_VERSION
#define CONSOLE_VERSION "0.5.6"
#endif

// Convenience aliases used by subsystem code
#ifndef CONSOLE_FPS
#define CONSOLE_FPS CONSOLE_TARGET_FPS
#endif
#ifndef CONSOLE_TILE_W
#define CONSOLE_TILE_W 8
#endif
#ifndef CONSOLE_TILE_H
#define CONSOLE_TILE_H 8
#endif
#ifndef CONSOLE_MAP_SLOTS
#define CONSOLE_MAP_SLOTS CONSOLE_MAX_MAPS
#endif
#ifndef CONSOLE_JS_MEM_MB
#define CONSOLE_JS_MEM_MB CONSOLE_JS_HEAP_MB
#endif

// Profiler
#ifndef CONSOLE_MAX_PERF_MARKERS
#define CONSOLE_MAX_PERF_MARKERS 16
#endif
#define CONSOLE_PERF_LABEL_LEN 32

// Dev
#ifndef DEV_BUILD
#define DEV_BUILD 0
#endif

// Array element count helper
#ifndef countof
#define countof(x) (sizeof(x) / sizeof((x)[0]))
#endif

// ------------------------------------------------------------------------
// Memory macros — use stdlib so consumers aren't forced to link SDL
// ------------------------------------------------------------------------

#ifndef DTR_MALLOC
#define DTR_MALLOC(size) malloc(size)
#endif
#ifndef DTR_CALLOC
#define DTR_CALLOC(nmemb, size) calloc((nmemb), (size))
#endif
#ifndef DTR_REALLOC
#define DTR_REALLOC(ptr, size) realloc((ptr), (size))
#endif
#ifndef DTR_FREE
#define DTR_FREE(ptr) free(ptr)
#endif

// ------------------------------------------------------------------------
// Forward declarations (typedef once — subsystem headers define bodies)
// ------------------------------------------------------------------------

typedef struct dtr_graphics       dtr_graphics_t;
typedef struct dtr_audio          dtr_audio_t;
typedef struct dtr_key_state      dtr_key_state_t;
typedef struct dtr_mouse_state    dtr_mouse_state_t;
typedef struct dtr_gamepad_state  dtr_gamepad_state_t;
typedef struct dtr_input_state    dtr_input_state_t;
typedef struct dtr_event_bus      dtr_event_bus_t;
typedef struct dtr_cart           dtr_cart_t;
typedef struct dtr_runtime        dtr_runtime_t;
typedef struct dtr_tween          dtr_tween_t;
typedef struct dtr_synth_store    dtr_synth_store_t;
typedef struct dtr_tween_promises dtr_tween_promises_t;
typedef struct dtr_scene          dtr_scene_t;
typedef struct dtr_scene_view     dtr_scene_view_t;

#endif // DTR_CONSOLE_DEFS_H
