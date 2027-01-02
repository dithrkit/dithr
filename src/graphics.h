/**
 * \file            graphics.h
 * \brief           Framebuffer, palette, sprites, and all drawing operations
 */

#ifndef DTR_GRAPHICS_H
#define DTR_GRAPHICS_H

#include "console_defs.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

// ------------------------------------------------------------------------
// Sprite sheet
// ------------------------------------------------------------------------

/**
 * \brief           Sprites in a flags file when no sprite past them has a flag
 *
 * It is all the sprites there were up to dithr 0.15, so a cart that needs no
 * more keeps the file those versions read.
 */
#define DTR_FLAGS_SHORT 1024

/**
 * \brief           Sprite sheet stored as palette-indexed pixels
 */
typedef struct dtr_sprite_sheet {
    uint8_t *pixels;                     /**< Palette-indexed pixel data */
    int32_t  width;                      /**< Sheet width in pixels */
    int32_t  height;                     /**< Sheet height in pixels */
    int32_t  tile_w;                     /**< Single tile width */
    int32_t  tile_h;                     /**< Single tile height */
    int32_t  cols;                       /**< Tiles per row */
    int32_t  rows;                       /**< Tile rows */
    int32_t  count;                      /**< Total tile count */
    uint16_t flags[CONSOLE_MAX_SPRITES]; /**< Per-sprite flag bitmask */
} dtr_sprite_sheet_t;

// ------------------------------------------------------------------------
// Custom font
// ------------------------------------------------------------------------

/**
 * \\brief           Custom monospaced font loaded from the sprite sheet
 */
typedef struct dtr_custom_font {
    bool    active; /**< True when a custom font is in use */
    int32_t sx;     /**< Source X in sprite sheet pixels */
    int32_t sy;     /**< Source Y in sprite sheet pixels */
    int32_t char_w; /**< Character width in pixels */
    int32_t char_h; /**< Character height in pixels */
    int32_t cols;   /**< Characters per row in the font grid */
    int32_t first;  /**< Code point of the first character in the grid */
    int32_t count;  /**< Total number of characters */
} dtr_custom_font_t;

/**
 * \brief           The sizes of the built-in font
 */
typedef enum dtr_font_size {
    DTR_FONT_SIZE_XS, /**< 4x6 glyphs; the default */
    DTR_FONT_SIZE_SM, /**< 6x9 cells */
    DTR_FONT_SIZE_MD, /**< 8x13 cells */
    DTR_FONT_SIZE_LG, /**< 9x15 cells */
    DTR_FONT_SIZE_XL, /**< 10x20 cells */
    DTR_FONT_SIZE_COUNT,
} dtr_font_size_t;

/**
 * \brief           The families of the built-in font
 *
 * mavee has every size but xs.
 */
typedef enum dtr_font_family {
    DTR_FONT_FAMILY_MAVEE_MONO, /**< Every glyph has the same width; the default */
    DTR_FONT_FAMILY_MAVEE,      /**< Each glyph has its own width, and the digits one */
    DTR_FONT_FAMILY_COUNT,
} dtr_font_family_t;

/**
 * \brief           The styles of the built-in font from sm up; they combine
 */
#define DTR_FONT_STYLE_BOLD   1 /**< Strokes about twice as wide */
#define DTR_FONT_STYLE_ITALIC 2 /**< Letters slanted to the right */

// The characters a cart's font has: ASCII ' ' to '~'
#define DTR_CART_FONT_FIRST 32
#define DTR_CART_FONT_COUNT 95
// The room for a cart font's name, with its terminator
#define DTR_CART_FONT_NAME 32
// The room for the path of its file
#define DTR_CART_FONT_FILE 512

/**
 * \brief           The letters of a cart's font past ASCII, by code point
 *
 * They are never changed once they are read, so copies of a font share them
 * (dtr_gfx_font_share). It is one block of memory: the tables come after the struct.
 */
typedef struct dtr_wide_letters {
    int32_t   refs;    /**< How many fonts have them */
    int32_t   count;   /**< How many characters */
    int32_t   weights; /**< 1, or 2 with bold: each table has regular and bold side by side */
    int32_t   height;  /**< Rows of each letter */
    uint32_t *codes;   /**< Their code points, the lowest first */
    uint32_t *rows;    /**< Rows of each letter in each weight; bit 31 is leftmost */
    uint8_t  *advance; /**< How far each moves the text, in each weight */
} dtr_wide_letters_t;

/**
 * \brief           One of the cart's own fonts (font_json.h reads them)
 *
 * Every character has a letter. The first of each pair of tables is regular,
 * and the second bold. An advance has the gap after the letter in it. The last
 * letter is the box for characters that the font does not cover.
 */
typedef struct dtr_cart_font {
    char     name[DTR_CART_FONT_NAME]; /**< What gfx.font calls it */
    char     file[DTR_CART_FONT_FILE]; /**< The file it was read from, or empty */
    bool     has_bold;                 /**< Whether the second tables are drawn */
    bool     has_italic;               /**< Whether it can be slanted */
    int32_t  height;                   /**< Rows of each letter, and the line height */
    int32_t  gap;                      /**< Pixels after each letter */
    int32_t  upright;                  /**< In italic, rows above this are a pixel to the right */
    int32_t  back;                     /**< In italic, rows from this on are a pixel to the left */
    uint8_t  advance[2][DTR_CART_FONT_COUNT + 1]; /**< How far each character moves the text */
    uint32_t rows[2][DTR_CART_FONT_COUNT + 1][CONSOLE_MAX_FONT_SIZE]; /**< Bit 31 is leftmost */
    dtr_wide_letters_t *wide; /**< The letters past ASCII, or NULL */
} dtr_cart_font_t;

// ------------------------------------------------------------------------
// Draw list (sprite batch)
// ------------------------------------------------------------------------

/**
 * \brief           Draw command types
 */
typedef enum dtr_draw_cmd_type {
    DTR_DRAW_SPR        = 0,
    DTR_DRAW_SSPR       = 1,
    DTR_DRAW_SPR_ROT    = 2,
    DTR_DRAW_SPR_AFFINE = 3,
    DTR_DRAW_NINE_SLICE = 4,
} dtr_draw_cmd_type_t;

/**
 * \brief           A single queued draw command
 */
typedef struct dtr_draw_cmd {
    dtr_draw_cmd_type_t type;
    int32_t             layer; /**< Sort key — lower layers drawn first */
    int32_t             order; /**< Insertion order for stable sort */
    union {
        struct {
            int32_t idx, x, y, w, h;
            bool    fx, fy;
        } spr;
        struct {
            int32_t sx, sy, sw, sh, dx, dy, dw, dh;
            bool    fx, fy;
        } sspr;
        struct {
            int32_t sx, sy, sw, sh, dx, dy, dw, dh, border;
        } nine_slice;
        struct {
            int32_t idx, x, y, cx, cy;
            float   angle;
        } spr_rot;
        struct {
            int32_t idx, x, y;
            float   ox, oy, rx, ry;
        } spr_affine;
    } u;
} dtr_draw_cmd_t;

/**
 * \brief           Draw list state
 */
typedef struct dtr_draw_list {
    dtr_draw_cmd_t cmds[CONSOLE_MAX_DRAW_CMDS];
    int32_t        count;   /**< Number of queued commands */
    int32_t        dropped; /**< Commands that did not fit, since dl_begin */
    bool           active;  /**< True between dl_begin and dl_end */
    bool           warned;  /**< gfx.dlEnd has warned of dropped commands this run */
} dtr_draw_list_t;

/**
 * \brief           Tiles remapped through the draw palette for sprite batches
 *
 * Each slot holds one tile (optionally pre-flipped horizontally) after
 * draw-palette remap, plus a mask that is 0xFF where the source pixel is
 * transparent.  Entries are keyed by (tile index, flip_x) and are valid
 * only while \c stamp matches \c gen, which advances on every batch call
 * so palette, transparency, and sheet edits are always picked up.
 */
typedef struct dtr_tile_cache {
    uint8_t  *pixels;  /**< Remapped tile pixels, \c area bytes per slot */
    uint8_t  *masks;   /**< 0xFF = keep destination, \c area bytes per slot */
    uint32_t *stamp;   /**< Per entry: generation that filled it */
    int32_t  *slot;    /**< Per entry: slot index into pixels/masks */
    int32_t   entries; /**< Entry count (sheet tile count × 2) */
    int32_t   area;    /**< Pixels per slot (tile_w × tile_h) */
    int32_t   used;    /**< Slots filled in the current generation */
    int32_t   cap;     /**< Slots allocated */
    uint32_t  gen;     /**< Current generation */
} dtr_tile_cache_t;

/**
 * \brief           The editor palette: colours of the overlay layer
 *
 * The engine's own screens (error, reload toast, FPS widget) and the
 * editor's interface are drawn in these 16 colours rather than the cart's
 * palette, so they look the same in every cart. Overlay pixels left at
 * DTR_OVERLAY_NONE show the frame beneath.
 */
typedef enum {
    DTR_OVERLAY_NONE = 0,
    DTR_OVERLAY_BLACK,
    DTR_OVERLAY_PANEL,  /**< #111111 */
    DTR_OVERLAY_SHADE,  /**< #222222 */
    DTR_OVERLAY_RAISED, /**< #333333 */
    DTR_OVERLAY_DARK_BLUE,
    DTR_OVERLAY_DARK_PURPLE,
    DTR_OVERLAY_DARK_GREEN,
    DTR_OVERLAY_DARK_GREY,
    DTR_OVERLAY_LIGHT_GREY,
    DTR_OVERLAY_WHITE,
    DTR_OVERLAY_RED,
    DTR_OVERLAY_ORANGE,
    DTR_OVERLAY_YELLOW,
    DTR_OVERLAY_GREEN,
    DTR_OVERLAY_BLUE,
    DTR_OVERLAY_PINK,
    DTR_OVERLAY_COLOR_COUNT
} dtr_overlay_color_t;

/** The most colours dtr_gfx_overlay_colors adds: the numbers the editor palette leaves */
#define DTR_OVERLAY_EXTRA_MAX (CONSOLE_PALETTE_SIZE - DTR_OVERLAY_COLOR_COUNT)

// ------------------------------------------------------------------------
// Graphics state
// ------------------------------------------------------------------------

/**
 * \brief           Complete graphics subsystem state
 */
/** What lines of texture are drawn from: a part of the sprite sheet, or a layer of a map */
typedef struct dtr_tex {
    bool    whole; /**< All of the sheet; the four below are not used */
    int32_t x;
    int32_t y;
    int32_t w;
    int32_t h;
    // The maps are not the graphics' own: whoever draws looks this one up for each line, and gives
    // it to dtr_gfx_tline_map
    bool    map;         /**< A layer of a map, and nothing of the above */
    bool    map_current; /**< ...of the map that is current when the line is drawn */
    int32_t map_layer;
    int32_t map_slot;
} dtr_tex_t;

/** The cells of a map layer for dtr_gfx_tline_map, as dtr_gfx_map_draw takes them */
typedef struct dtr_map_cells {
    const int32_t *tiles; /**< One more than the sprite in each cell; 0 is an empty one */
    int32_t        map_w; /**< In cells */
    int32_t        map_h;
    int32_t        cell_w; /**< In pixels */
    int32_t        cell_h;
} dtr_map_cells_t;

/** Most levels of light in a table, tints in it, and points along a side of a light map */
#define DTR_MAX_LIGHT_LEVELS 64
#define DTR_MAX_LIGHT_TINTS  8
#define DTR_MAX_LIGHT_MAP    512

/** The brightest light, and the last tint: 255, in steps of 1/256 */
#define DTR_LIGHT_FULL 65280u

/** The colour each colour becomes in a light, as dtr_gfx_shades sets it */
typedef struct dtr_shades {
    uint8_t *table;  /**< [(tint * levels + level) * 256 + colour], or NULL: no light */
    int32_t  levels; /**< The first is the darkest */
    int32_t  tints;
    bool     dither; /**< A light between two levels is a pattern of both */
} dtr_shades_t;

/** Light at points of a scene. Each plane has one more column and row, a copy of the last */
typedef struct dtr_light_map {
    int32_t  width;
    int32_t  height;
    uint8_t *levels; /**< Owned, with the tints after it. NULL: there is no map */
    uint8_t *tints;  /**< NULL: the first tint everywhere */
} dtr_light_map_t;

/** Where the light on a line comes from. It owns nothing, so a reload can keep it */
typedef struct dtr_light {
    bool     from_map; /**< From the map, at u * step + x, v * step + y */
    uint16_t level;    /**< Without a map: the light of the whole line, up to DTR_LIGHT_FULL */
    uint16_t tint;
    double   x;
    double   y;
    double   step;
} dtr_light_t;

/** Most lamps, and rings of light round them, in a call of dtr_gfx_relight */
#define DTR_MAX_LAMPS      256
#define DTR_MAX_LAMP_RINGS 16

/** Something that gives light: its middle, and how far it reaches to the side and up and down */
typedef struct dtr_lamp {
    double x;
    double y;
    double reach_x;
    double reach_y;
} dtr_lamp_t;

struct dtr_graphics {
    // Palette-indexed framebuffer (dynamically allocated: width * height)
    uint8_t *framebuffer;

    // RGBA pixel buffer for uploading to texture (dynamically allocated)
    uint32_t *pixels;

    // Draw palette — maps source index → draw index
    uint8_t draw_pal[CONSOLE_PALETTE_SIZE];

    // Screen palette — maps draw index → display index
    uint8_t screen_pal[CONSOLE_PALETTE_SIZE];

    // RGBA colours for each palette slot
    uint32_t colors[CONSOLE_PALETTE_SIZE];

    // Slots 0..palette_count-1 hold the palette; PNG sheets quantise to these
    int32_t palette_count;
    int32_t set_count; /**< Just past the last colour of dtr_gfx_pal_set since; 0: none */

    // Transparency flags (one per palette slot)
    bool transparent[CONSOLE_PALETTE_SIZE];

    /*
     * How far draw_pal and transparent are from their defaults, which decides
     * how sprites are copied. dtr_gfx_pal, dtr_gfx_palt and their resets keep
     * these; after writing either table directly, call dtr_gfx_pal_sync.
     */
    int32_t pal_remapped; /**< Entries of draw_pal that are not their own index */
    int32_t transp_count; /**< Entries of transparent that are set */

    // Current drawing colour index
    uint8_t color;

    // Text cursor position
    int32_t cursor_x;
    int32_t cursor_y;

    // Fill pattern (4x4 bitmask, 16 bits)
    uint16_t fill_pattern;

    // Camera offset
    int32_t camera_x;
    int32_t camera_y;
    // Where dtr_gfx_camera_set or dtr_gfx_camera_follow last put it, between the pixels
    double follow_x;
    double follow_y;

    // Clip rectangle
    int32_t clip_x;
    int32_t clip_y;
    int32_t clip_w;
    int32_t clip_h;

    // Sprite sheet
    dtr_sprite_sheet_t sheet;

    // The light on the lines of dtr_gfx_tline, and the part of the sheet it draws from
    dtr_shades_t    shades;
    dtr_light_map_t light_map;
    dtr_light_t     light;
    dtr_tex_t       tex;

    // What each colour is in a shadow, and the palette that was worked out for
    uint8_t  dark[CONSOLE_PALETTE_SIZE];
    uint32_t dark_from[CONSOLE_PALETTE_SIZE];
    int32_t  dark_count; /**< 0: it is not worked out yet */

    // Custom font (loaded from sprite sheet region); while active, it is used
    // in place of the built-in font
    dtr_custom_font_t custom_font;
    dtr_font_family_t font_family; /**< Family of the built-in font; it has font_size */
    dtr_font_size_t   font_size;   /**< Size of the built-in font */
    uint8_t           font_style;  /**< DTR_FONT_STYLE_* of the font; 0 is plain */
    bool              stand_in; /**< The editor's: its text shows letters past ASCII, not the box */

    // The cart's fonts (owned). The one that is set is used in place of the
    // built-in font; the overlay's is one of those of the screen it belongs to
    dtr_cart_font_t       *fonts;
    int32_t                font_count;
    const dtr_cart_font_t *cart_font;

    // Draw list (sprite batch)
    dtr_draw_list_t draw_list;

    // Cached 15-bit colour-cube LUT for palette quantisation (32*32*32)
    uint8_t *pal_lut;

    // Pre-remapped tiles for dtr_gfx_spr_batch (rebuilt every call)
    dtr_tile_cache_t tile_cache;

    // Framebuffer dimensions (may be overridden by cart)
    int32_t width;
    int32_t height;

    // Layer for the engine's own screens, drawn over the frame at the flip
    // (created on first use; see dtr_gfx_overlay)
    dtr_graphics_t *overlay;
    bool            overlay_used;
};

// ------------------------------------------------------------------------
// Lifecycle
// ------------------------------------------------------------------------

dtr_graphics_t *dtr_gfx_create(int32_t width, int32_t height);
void            dtr_gfx_destroy(dtr_graphics_t *gfx);
void            dtr_gfx_reset(dtr_graphics_t *gfx);

/**
 * \brief           Give the screen a new size
 *
 * The framebuffer, its RGBA buffer and the overlay are made again at the new
 * size and cleared to colour 0. The clip rectangle becomes the whole screen;
 * the rest of the drawing state, the palette and the sprite sheet stay.
 *
 * \param[in]       gfx: Graphics state
 * \param[in]       width: New width, 1 or more
 * \param[in]       height: New height, 1 or more
 * \return          false, leaving the screen as it was, for a size under 1 or
 *                  no memory
 */
bool dtr_gfx_resize(dtr_graphics_t *gfx, int32_t width, int32_t height);

// ------------------------------------------------------------------------
// Core drawing
// ------------------------------------------------------------------------

void    dtr_gfx_cls(dtr_graphics_t *gfx, uint8_t col);
void    dtr_gfx_pset(dtr_graphics_t *gfx, int32_t x, int32_t y, uint8_t col);
uint8_t dtr_gfx_pget(dtr_graphics_t *gfx, int32_t x, int32_t y);

// ------------------------------------------------------------------------
// Primitives
// ------------------------------------------------------------------------

void dtr_gfx_line(dtr_graphics_t *gfx, int32_t x0, int32_t y0, int32_t x1, int32_t y1, uint8_t col);
void dtr_gfx_rect(dtr_graphics_t *gfx, int32_t x0, int32_t y0, int32_t x1, int32_t y1, uint8_t col);
void dtr_gfx_rectfill(dtr_graphics_t *gfx,
                      int32_t         x0,
                      int32_t         y0,
                      int32_t         x1,
                      int32_t         y1,
                      uint8_t         col);
void dtr_gfx_tilemap(dtr_graphics_t *gfx,
                     const uint8_t  *tiles,
                     int32_t         map_w,
                     int32_t         map_h,
                     int32_t         tile_w,
                     int32_t         tile_h,
                     const uint8_t  *colors,
                     int32_t         num_colors);
void dtr_gfx_circ(dtr_graphics_t *gfx, int32_t x, int32_t y, int32_t r, uint8_t col);
void dtr_gfx_circfill(dtr_graphics_t *gfx, int32_t x, int32_t y, int32_t r, uint8_t col);
void dtr_gfx_tri(dtr_graphics_t *gfx,
                 int32_t         x0,
                 int32_t         y0,
                 int32_t         x1,
                 int32_t         y1,
                 int32_t         x2,
                 int32_t         y2,
                 uint8_t         col);
void dtr_gfx_trifill(dtr_graphics_t *gfx,
                     int32_t         x0,
                     int32_t         y0,
                     int32_t         x1,
                     int32_t         y1,
                     int32_t         x2,
                     int32_t         y2,
                     uint8_t         col);

/**
 * \\brief           Draw a polygon outline from an array of (x,y) pairs
 * \\param[in]       pts: Flat array [x0,y0, x1,y1, ...] of vertex coordinates
 * \\param[in]       count: Number of vertices (pts has count*2 elements)
 * \\param[in]       col: Palette colour
 */
void dtr_gfx_poly(dtr_graphics_t *gfx, const int32_t *pts, int32_t count, uint8_t col);

/**
 * \\brief           Fill a convex polygon using fan-of-triangles
 * \\param[in]       pts: Flat array [x0,y0, x1,y1, ...] of vertex coordinates
 * \\param[in]       count: Number of vertices (pts has count*2 elements)
 * \\param[in]       col: Palette colour
 */
void dtr_gfx_polyfill(dtr_graphics_t *gfx, const int32_t *pts, int32_t count, uint8_t col);

// ------------------------------------------------------------------------
// Text
// ------------------------------------------------------------------------

/** \brief          Largest scale dtr_gfx_print_scaled draws text at */
#define DTR_GFX_MAX_TEXT_SCALE 16

/**
 * \brief           Print a string and return the x advance in pixels
 */
int32_t dtr_gfx_print(dtr_graphics_t *gfx, const char *str, int32_t x, int32_t y, uint8_t col);

/**
 * \brief           Print a string at a whole-number scale and return the x advance in pixels
 *
 * Each font pixel is drawn as \p scale by \p scale pixels, and the advance
 * and line height grow with it, so the text is dtr_gfx_text_width and
 * dtr_gfx_text_height times \p scale in size.
 *
 * \param[in]       scale: 1 to DTR_GFX_MAX_TEXT_SCALE; clamped to that range
 */
int32_t dtr_gfx_print_scaled(dtr_graphics_t *gfx,
                             const char     *str,
                             int32_t         x,
                             int32_t         y,
                             uint8_t         col,
                             int32_t         scale);

/**
 * \brief           Measure the pixel width of a string (widest line)
 */
int32_t dtr_gfx_text_width(dtr_graphics_t *gfx, const char *str);

/**
 * \brief           Measure the pixel height of a string (all lines)
 */
int32_t dtr_gfx_text_height(dtr_graphics_t *gfx, const char *str);

/**
 * \brief           Print a string wrapped to max_w pixels, returning the total
 *                  pixel height consumed.  Wraps at whitespace boundaries; falls
 *                  back to character-break for tokens longer than max_w.
 *                  Embedded '\\n' characters are honoured as hard line-breaks.
 * \param[in]       max_w: Maximum pixel width per line (>0; clamped to 1)
 * \return          Total pixel height of the printed block
 */
int32_t dtr_gfx_print_wrapped(dtr_graphics_t *gfx,
                              const char     *str,
                              int32_t         x,
                              int32_t         y,
                              int32_t         max_w,
                              uint8_t         col);

/**
 * \brief           Measure the pixel height that print_wrapped would consume
 *                  without drawing anything.
 * \param[in]       max_w: Maximum pixel width per line (>0; clamped to 1)
 * \return          Total pixel height of the wrapped block
 */
int32_t dtr_gfx_text_wrap_height(dtr_graphics_t *gfx, const char *str, int32_t max_w);

/**
 * \\brief           Set a custom font from a sprite sheet region
 * \\param[in]       sx: Source X of the font grid on the sheet
 * \\param[in]       sy: Source Y of the font grid on the sheet
 * \\param[in]       char_w: Width of each character cell
 * \\param[in]       char_h: Height of each character cell
 * \\param[in]       first: Code point of the first character in the grid (e.g. ' ')
 * \\param[in]       count: Number of characters in the grid
 */
void dtr_gfx_font(dtr_graphics_t *gfx,
                  int32_t         sx,
                  int32_t         sy,
                  int32_t         char_w,
                  int32_t         char_h,
                  int32_t         first,
                  int32_t         count);

/**
 * \brief           Reset to the built-in font at its xs size
 */
void dtr_gfx_font_reset(dtr_graphics_t *gfx);

/**
 * \brief           Use mavee mono at a size, plain, in place of any custom font
 * \param[in]       size: The size; one outside the enum is xs
 */
void dtr_gfx_font_size(dtr_graphics_t *gfx, dtr_font_size_t size);

/**
 * \brief           Use a family of the built-in font at the size set, until a size is set
 * \param[in]       family: The family
 * \return          false if the family does not have the size: nothing changes then
 */
bool dtr_gfx_font_family(dtr_graphics_t *gfx, dtr_font_family_t family);

/**
 * \brief           Whether a family of the built-in font is drawn at a size
 * \param[in]       family: The family
 * \param[in]       size: The size
 */
bool dtr_gfx_font_family_has(dtr_font_family_t family, dtr_font_size_t size);

/**
 * \brief           The family named "mavee mono" or "mavee"
 * \param[in]       name: The name
 * \param[out]      family: The family, when the name is one
 * \return          true if the name is a family
 */
bool dtr_gfx_font_family_from_name(const char *name, dtr_font_family_t *family);

/**
 * \brief           The size named "xs", "sm", "md", "lg" or "xl"
 * \param[in]       name: The name
 * \param[out]      size: The size, when the name is one
 * \return          true if the name is a size
 */
bool dtr_gfx_font_size_from_name(const char *name, dtr_font_size_t *size);

/**
 * \brief           Whether a size of the built-in font has styles: all but xs, which has no room
 * \param[in]       size: The size
 */
bool dtr_gfx_font_has_styles(dtr_font_size_t size);

/**
 * \brief           Draw the built-in font in a style, until a size is set
 *
 * A letter of mavee mono takes the same room in every style. One of mavee does in italic,
 * and has an advance of its own in bold, though a digit does not.
 * A size with no styles stays plain.
 * \param[in]       style: DTR_FONT_STYLE_* flags; 0 is plain
 */
void dtr_gfx_font_style(dtr_graphics_t *gfx, uint8_t style);

/**
 * \brief           The style named "regular", "bold", "italic" or "bold italic"
 * \param[in]       name: The name
 * \param[out]      style: The DTR_FONT_STYLE_* flags, when the name is one
 * \return          true if the name is a style
 */
bool dtr_gfx_font_style_from_name(const char *name, uint8_t *style);

/**
 * \brief           Make a cart font that draws as a size of the built-in font does
 *
 * It has the 95 characters of a cart font, so not the corgi. It has no name and no file.
 * \param[in]       family: The family
 * \param[in]       size: The size
 * \param[out]      font: The copy; one of mavee mono has the same advance for every letter
 * \return          false if the family does not have the size: font is unchanged then
 */
bool dtr_gfx_font_copy(dtr_font_family_t family, dtr_font_size_t size, dtr_cart_font_t *font);

/**
 * \brief           Whether a name is a size or a family of the built-in font: no cart font's
 * \param[in]       name: The name
 */
bool dtr_gfx_font_name_taken(const char *name);

/**
 * \brief           Where a font has the letter of a character past ASCII
 * \return          Its index in \p wide, or -1 without one
 */
int32_t dtr_gfx_wide_letter(const dtr_wide_letters_t *wide, uint32_t code);

#if DEV_BUILD
/**
 * \brief           The shape the editor shows for a character that a font lacks
 */
typedef struct {
    const uint16_t *rows;   /**< Bit (width - 1) is the leftmost pixel */
    int32_t         width;  /**< In pixels */
    int32_t         height; /**< In rows */
    int32_t         ascent; /**< Rows above the baseline */
} dtr_stand_in_t;

/**
 * \brief           Find the shape for a character past ASCII
 * \param[in]       code: A Unicode code point
 * \param[out]      shape: Set when there is one
 * \return          `true` when there is one
 */
bool dtr_gfx_stand_in(uint32_t code, dtr_stand_in_t *shape);
#endif

/**
 * \brief           Copy a font, sharing its letters past ASCII
 * \param[in,out]   dst: A font, or zeroed memory: what it had is freed
 */
void dtr_gfx_font_share(dtr_cart_font_t *dst, const dtr_cart_font_t *src);

/**
 * \brief           Free what a font has beside its struct: its letters past ASCII
 */
void dtr_gfx_font_free(dtr_cart_font_t *font);

/**
 * \brief           Replace the cart's fonts with copies of others
 *
 * A cart font that is set, here or on the overlay, stays set by its name. If
 * there is none of that name any more, or it lost the style, text is in xs.
 * \param[in]       fonts: The fonts, or NULL when there are none
 * \param[in]       count: How many
 * \return          false, leaving the fonts as they were, when out of memory
 */
bool dtr_gfx_set_fonts(dtr_graphics_t *gfx, const dtr_cart_font_t *fonts, int32_t count);

/**
 * \brief           The cart's font of a name
 * \return          The font, which lasts until the fonts are replaced, or NULL
 */
const dtr_cart_font_t *dtr_gfx_find_font(const dtr_graphics_t *gfx, const char *name);

/**
 * \brief           Draw text in one of the cart's fonts, until another font is set
 * \param[in]       font: A font of \p gfx, or of the screen that it is the overlay of
 * \param[in]       style: DTR_FONT_STYLE_* flags; 0 is plain
 * \return          false if the font does not have the style: nothing changes then
 */
bool dtr_gfx_cart_font(dtr_graphics_t *gfx, const dtr_cart_font_t *font, uint8_t style);

// ------------------------------------------------------------------------
// Sprites
// ------------------------------------------------------------------------

void dtr_gfx_spr(dtr_graphics_t *gfx,
                 int32_t         idx,
                 int32_t         x,
                 int32_t         y,
                 int32_t         w_tiles,
                 int32_t         h_tiles,
                 bool            flip_x,
                 bool            flip_y);

/**
 * \brief           Draw multiple single-tile sprites in one call
 *
 * Each sprite is described by 5 consecutive int32 values in \p data:
 *   [sprite_index, x, y, flip_x, flip_y]
 *
 * All sprites use w_tiles=1, h_tiles=1. The result is what dtr_gfx_spr gives
 * for each in turn, a fill pattern included (which takes the slower path).
 *
 * \param[in]       data: Flat array of int32 values (5 per sprite)
 * \param[in]       count: Number of sprites (data has count*5 elements)
 */
void dtr_gfx_spr_batch(dtr_graphics_t *gfx, const int32_t *data, int32_t count);

/**
 * \brief           Draw a part of the sheet, stretched to a size
 *
 * Pixels of the part that lie outside the sheet are not drawn.
 *
 * \param[in]       sx: Left edge of the part, in pixels of the sheet
 * \param[in]       sy: Top edge of the part
 * \param[in]       sw: Width of the part
 * \param[in]       sh: Height of the part
 * \param[in]       dx: Left edge of where it goes
 * \param[in]       dy: Top edge of where it goes
 * \param[in]       dw: Width there, at most 16384
 * \param[in]       dh: Height there, at most 16384
 * \param[in]       flip_x: Mirror it left to right, in the same place
 * \param[in]       flip_y: Mirror it upside down, in the same place
 */
void dtr_gfx_sspr(dtr_graphics_t *gfx,
                  int32_t         sx,
                  int32_t         sy,
                  int32_t         sw,
                  int32_t         sh,
                  int32_t         dx,
                  int32_t         dy,
                  int32_t         dw,
                  int32_t         dh,
                  bool            flip_x,
                  bool            flip_y);

/**
 * \brief           Set the part of the sheet that dtr_gfx_tline draws from
 *
 * Pixels of the part that lie outside the sheet are not drawn. Nothing is drawn from one with
 * no width or height.
 */
void dtr_gfx_tex(dtr_graphics_t *gfx, int32_t x, int32_t y, int32_t w, int32_t h);

/** \brief          Draw from the whole sheet again, whatever its size */
void dtr_gfx_tex_reset(dtr_graphics_t *gfx);

/**
 * \brief           Draw from a layer of a map, until one of the two above is called
 *
 * It is only noted here, in dtr_graphics_t.tex: lines are then drawn with dtr_gfx_tline_map.
 *
 * \param[in]       layer: Index of the layer
 * \param[in]       slot: Which map; not used with \p current
 * \param[in]       current: The map that is current when a line is drawn
 */
void dtr_gfx_tex_map(dtr_graphics_t *gfx, int32_t layer, int32_t slot, bool current);

/**
 * \brief           Draw a line of pixels from the texture dtr_gfx_tex set, which repeats
 *
 * It has the pixels of dtr_gfx_line. The camera, the clip, the fill pattern, the draw palette
 * and the transparent colours apply, and then the light. Nothing is drawn if \p u, \p v, \p du
 * or \p dv is not finite, or a number of dtr_gfx_light_from that applies.
 *
 * \param[in]       x0: Where the line starts
 * \param[in]       y0: Where the line starts
 * \param[in]       x1: Where it ends, which is drawn too
 * \param[in]       y1: Where it ends
 * \param[in]       u: Place in the texture of the first pixel, in pixels from its left edge
 * \param[in]       v: The same from its top edge
 * \param[in]       du: How far each pixel after it moves on to the right
 * \param[in]       dv: How far it moves on down
 */
void dtr_gfx_tline(dtr_graphics_t *gfx,
                   int32_t         x0,
                   int32_t         y0,
                   int32_t         x1,
                   int32_t         y1,
                   double          u,
                   double          v,
                   double          du,
                   double          dv);

/**
 * \brief           Draw a line of pixels as dtr_gfx_tline does, from the tiles of a map layer
 *
 * \p u, \p v, \p du and \p dv are in pixels from the map's corner, and the map does not repeat:
 * an empty cell, and what is outside the map, draws nothing. Neither does a line that goes further
 * than 2^30 pixels from the map's corner.
 *
 * \param[in]       map: The cells, which are read during the call only
 */
void dtr_gfx_tline_map(dtr_graphics_t        *gfx,
                       const dtr_map_cells_t *map,
                       int32_t                x0,
                       int32_t                y0,
                       int32_t                x1,
                       int32_t                y1,
                       double                 u,
                       double                 v,
                       double                 du,
                       double                 dv);

/**
 * \brief           Turn light on for lines of texture, with the colour each colour becomes in it
 *
 * \param[in]       table: levels * tints * 256 colours, which are copied: the one at
 *                      (tint * levels + level) * 256 + colour
 * \param[in]       levels: Levels of light, up to DTR_MAX_LIGHT_LEVELS. The first is the darkest
 * \param[in]       tints: Sets of levels, up to DTR_MAX_LIGHT_TINTS
 * \param[in]       dither: Draw a light between two levels as a pattern of both, and not as
 *                      the nearer one. The same for tints
 * \return          false, with nothing changed, for sizes out of range or without memory
 */
bool dtr_gfx_shades(dtr_graphics_t *gfx,
                    const uint8_t  *table,
                    int32_t         levels,
                    int32_t         tints,
                    bool            dither);

/**
 * \brief           Work out a table for dtr_gfx_shades from the palette, and turn light on with it
 *
 * Each colour becomes the one of the palette that is nearest to it in the light. Colours past the
 * palette stay as they are.
 * \param[in]       tints: The colour of each light as 0xRRGGBB, \p count of them
 * \param[in]       levels: Levels of light, 2 to DTR_MAX_LIGHT_LEVELS, from none to all of it
 * \param[in]       bright: How strong the last level is. At 1 a white light leaves the colours as
 *                      they are
 * \return          false, with nothing changed, for sizes out of range or without memory
 */
bool dtr_gfx_make_shades(dtr_graphics_t *gfx,
                         const uint32_t *tints,
                         int32_t         count,
                         int32_t         levels,
                         double          bright);

/** \brief The colour of the palette each colour is in a shadow: CONSOLE_PALETTE_SIZE of them */
const uint8_t *dtr_gfx_dark_colors(dtr_graphics_t *gfx);

/** \brief          Turn light off, as it is at the start */
void dtr_gfx_shades_reset(dtr_graphics_t *gfx);

/**
 * \brief           Set the light at points of the scene, which dtr_gfx_light_from reads
 *
 * \param[in]       width: Points along a row, up to DTR_MAX_LIGHT_MAP
 * \param[in]       height: Rows, up to DTR_MAX_LIGHT_MAP
 * \param[in]       levels: width * height levels, from 0, the darkest, to 255. Copied
 * \param[in]       tints: The same for tints, from the first to the last, or NULL for the first
 * \return          false, with nothing changed, for sizes out of range or without memory
 */
bool dtr_gfx_light_map(dtr_graphics_t *gfx,
                       int32_t         width,
                       int32_t         height,
                       const uint8_t  *levels,
                       const uint8_t  *tints);

/** \brief          Drop the light map */
void dtr_gfx_light_map_reset(dtr_graphics_t *gfx);

/** \brief          Light the lines from here on evenly, from 0 to 255. At the start it is 255, 0 */
void dtr_gfx_light(dtr_graphics_t *gfx, double level, double tint);

/**
 * \brief           Light the lines from here on from the light map
 *
 * A pixel at \p u, \p v of its texture, before that repeats, has the light at u * step + x,
 * v * step + y, blended from the four points around it. Past the map's edge that edge counts.
 * Without a map the light is full.
 */
void dtr_gfx_light_from(dtr_graphics_t *gfx, double x, double y, double step);

/**
 * \brief           Light what is drawn already, inside the clip, with the table of dtr_gfx_shades
 *
 * A pixel that no lamp reaches gets the table's first level. Each ring goes over the one before,
 * and the light grows evenly from there to the last ring, which has the last level. The first
 * tint of the table is used. Without a table nothing changes.
 *
 * \param[in]       lamps: In pixels, with the camera taken off here. One with a number that is
 *                      not finite, or that reaches nowhere, gives no light
 * \param[in]       count: Lamps, up to DTR_MAX_LAMPS
 * \param[in]       rings: How far each ring reaches, as a share of a lamp's reach, from the
 *                      outer one in
 * \param[in]       ring_count: Rings, up to DTR_MAX_LAMP_RINGS
 * \param[in]       step: Size in pixels of the blocks at a ring's edge, at least 1
 * \return          false, with nothing changed, for counts out of range or without memory
 */
bool dtr_gfx_relight(dtr_graphics_t   *gfx,
                     const dtr_lamp_t *lamps,
                     int32_t           count,
                     const double     *rings,
                     int32_t           ring_count,
                     int32_t           step);

void dtr_gfx_nine_slice(dtr_graphics_t *gfx,
                        int32_t         sx,
                        int32_t         sy,
                        int32_t         sw,
                        int32_t         sh,
                        int32_t         dx,
                        int32_t         dy,
                        int32_t         dw,
                        int32_t         dh,
                        int32_t         border);

/** \brief           For a pivot of dtr_gfx_spr_rot: the middle of the sprite, along that axis */
#define DTR_GFX_PIVOT_CENTRE INT32_MIN

void dtr_gfx_spr_rot(dtr_graphics_t *gfx,
                     int32_t         idx,
                     int32_t         x,
                     int32_t         y,
                     float           angle,
                     int32_t         cx,
                     int32_t         cy);
void dtr_gfx_spr_affine(dtr_graphics_t *gfx,
                        int32_t         idx,
                        int32_t         x,
                        int32_t         y,
                        float           origin_x,
                        float           origin_y,
                        float           rot_x,
                        float           rot_y);
void dtr_gfx_map_draw(dtr_graphics_t *gfx,
                      const int32_t  *tiles,
                      int32_t         map_w,
                      int32_t         map_h,
                      int32_t         src_x,
                      int32_t         src_y,
                      int32_t         num_w,
                      int32_t         num_h,
                      int32_t         dst_x,
                      int32_t         dst_y,
                      int32_t         tile_pw,
                      int32_t         tile_ph);

/**
 * Draw a part of a tile layer with each tile shrunk to `cell_w` by `cell_h`
 * pixels, no larger than the sheet's tile, picking pixels as dtr_gfx_sspr
 * does. For the editor's view of a map at a zoom below 1: one call draws a
 * layer. Nothing is drawn for a cell size outside 1 to the tile's.
 */
void dtr_gfx_map_draw_small(dtr_graphics_t *gfx,
                            const int32_t  *tiles,
                            int32_t         map_w,
                            int32_t         map_h,
                            int32_t         src_x,
                            int32_t         src_y,
                            int32_t         num_w,
                            int32_t         num_h,
                            int32_t         dst_x,
                            int32_t         dst_y,
                            int32_t         cell_w,
                            int32_t         cell_h);

// ------------------------------------------------------------------------
// Sprite flags
// ------------------------------------------------------------------------

uint16_t dtr_gfx_fget(dtr_graphics_t *gfx, int32_t idx);
bool     dtr_gfx_fget_bit(dtr_graphics_t *gfx, int32_t idx, int32_t flag);
void     dtr_gfx_fset(dtr_graphics_t *gfx, int32_t idx, uint16_t mask);
void     dtr_gfx_fset_bit(dtr_graphics_t *gfx, int32_t idx, int32_t flag, bool val);

/**
 * \brief           Set every sprite's flags from the text of a flags .hex file
 *
 * Four hex digits a sprite, flag 0 the lowest bit, on one line or on lines of
 * one length, for every sprite or for the first DTR_FLAGS_SHORT, which leaves
 * the rest with no flag. Two digits for each of DTR_FLAGS_SHORT sprites, as
 * files had before there were 16 flags, are their first eight.
 * \return          false, with no flag changed, when the text is none of these
 */
bool dtr_gfx_load_flags_hex(dtr_graphics_t *gfx, const char *hex, size_t hex_len);

/**
 * \brief           How many sprites a flags file saved now lists
 * \return          DTR_FLAGS_SHORT, or all there are when one past those has a flag
 */
int32_t dtr_gfx_flags_count(const dtr_graphics_t *gfx);

// ------------------------------------------------------------------------
// Spritesheet pixel access
// ------------------------------------------------------------------------

uint8_t dtr_gfx_sget(dtr_graphics_t *gfx, int32_t x, int32_t y);
void    dtr_gfx_sset(dtr_graphics_t *gfx, int32_t x, int32_t y, uint8_t col);

// ------------------------------------------------------------------------
// Palette
// ------------------------------------------------------------------------

void dtr_gfx_pal(dtr_graphics_t *gfx, uint8_t src, uint8_t dst, bool screen);
void dtr_gfx_pal_reset(dtr_graphics_t *gfx);
void dtr_gfx_palt(dtr_graphics_t *gfx, uint8_t col, bool trans);
void dtr_gfx_palt_reset(dtr_graphics_t *gfx);

/**
 * \brief           Recount pal_remapped and transp_count from draw_pal and transparent,
 *                  after code that wrote the tables directly
 */
void dtr_gfx_pal_sync(dtr_graphics_t *gfx);

// ------------------------------------------------------------------------
// State
// ------------------------------------------------------------------------

/**
 * \brief           The pixel or cell a place between them is in: the place rounded down
 *
 * A cast goes toward 0 instead, which makes one pixel of all from -0.9 to 0.9: what moves over
 * 0 stands still there for twice as long. A place too far out for 32 bits is the furthest
 * there is, and one that is not a number is 0.
 */
static inline int32_t dtr_gfx_pixel(double place)
{
    if (place >= (double)INT32_MAX) {
        return INT32_MAX;
    }
    if (place > (double)INT32_MIN) {
        int32_t whole = (int32_t)place;

        return (double)whole > place ? whole - 1 : whole;
    }
    return place <= (double)INT32_MIN ? INT32_MIN : 0;
}

/** \brief           Move the view; dtr_gfx_camera_follow doesn't take it for a move of its own */
void dtr_gfx_camera(dtr_graphics_t *gfx, int32_t x, int32_t y);

/**
 * \brief           Move the view to a place dtr_gfx_camera_follow goes on from
 *
 * On an axis where that is the pixel the follow is at, the follow goes on as if not moved.
 */
void dtr_gfx_camera_set(dtr_graphics_t *gfx, int32_t x, int32_t y);

/**
 * \brief           Move the camera a part of the way to a place, from where the last call, or
 *                  dtr_gfx_camera_set, left it between the pixels: however slow, it gets there
 *
 * Where dtr_gfx_camera has the view meanwhile doesn't matter: a game puts it at 0, 0 in every
 * frame to draw what doesn't move with the world.
 * \param[in]       speed: The part of the way, 0 to 1
 */
void dtr_gfx_camera_follow(dtr_graphics_t *gfx, double tx, double ty, double speed);
void dtr_gfx_clip(dtr_graphics_t *gfx, int32_t x, int32_t y, int32_t w, int32_t h);
void dtr_gfx_clip_reset(dtr_graphics_t *gfx);
void dtr_gfx_fillp(dtr_graphics_t *gfx, uint16_t pattern);
void dtr_gfx_color(dtr_graphics_t *gfx, uint8_t col);
void dtr_gfx_cursor(dtr_graphics_t *gfx, int32_t x, int32_t y);

// ------------------------------------------------------------------------
// Flip — convert palette framebuffer to RGBA for SDL texture
// ------------------------------------------------------------------------

void dtr_gfx_flip_to(dtr_graphics_t *gfx, uint32_t *dst);
void dtr_gfx_flip(dtr_graphics_t *gfx);

/**
 * \brief           dtr_gfx_flip_to, writing 0xAARRGGBB (SDL_PIXELFORMAT_ARGB8888)
 *                  instead of 0xRRGGBBAA, so the host needs no second pass
 */
void dtr_gfx_flip_argb_to(dtr_graphics_t *gfx, uint32_t *dst);

/**
 * \brief           Get the overlay layer to draw an engine screen into
 *
 * The overlay is a graphics state of the same size with its own drawing
 * state and the built-in font. Draw into it with dtr_overlay_color_t colours.
 * The flip draws its pixels over the frame in fixed colours, whatever the
 * cart's palette, until dtr_gfx_overlay_clear. The first call after a clear
 * empties it.
 *
 * \param[in]       gfx: Graphics state
 * \return          The overlay, or NULL if it could not be allocated
 */
dtr_graphics_t *dtr_gfx_overlay(dtr_graphics_t *gfx);

/**
 * \brief           Give the overlay colours of the caller's own, after the editor palette
 *
 * They are numbered from DTR_OVERLAY_COLOR_COUNT, and replace those given before.
 * The editor's colour picker draws with them.
 *
 * \param[in]       gfx: Graphics state
 * \param[in]       rgb: 0xRRGGBB colours
 * \param[in]       count: How many: 0 to DTR_OVERLAY_EXTRA_MAX
 * \return          false, changing nothing, for another count or with no overlay
 */
bool dtr_gfx_overlay_colors(dtr_graphics_t *gfx, const uint32_t *rgb, int32_t count);

/**
 * \brief           Stop drawing the overlay, until dtr_gfx_overlay is called again
 *
 * \param[in]       gfx: Graphics state
 */
void dtr_gfx_overlay_clear(dtr_graphics_t *gfx);

/**
 * \brief           Convert pixels in place from 0xRRGGBBAA to 0xAARRGGBB
 *                  (SDL_PIXELFORMAT_ARGB8888, natively supported by every
 *                  SDL renderer, so SDL uploads it without conversion).
 */
void dtr_gfx_rgba_to_argb(uint32_t *pixels, size_t count);

// ------------------------------------------------------------------------
// Draw list (sprite batch)
// ------------------------------------------------------------------------

void dtr_gfx_dl_begin(dtr_graphics_t *gfx);
void dtr_gfx_dl_spr(dtr_graphics_t *gfx,
                    int32_t         layer,
                    int32_t         idx,
                    int32_t         x,
                    int32_t         y,
                    int32_t         w,
                    int32_t         h,
                    bool            flip_x,
                    bool            flip_y);
void dtr_gfx_dl_sspr(dtr_graphics_t *gfx,
                     int32_t         layer,
                     int32_t         sx,
                     int32_t         sy,
                     int32_t         sw,
                     int32_t         sh,
                     int32_t         dx,
                     int32_t         dy,
                     int32_t         dw,
                     int32_t         dh,
                     bool            flip_x,
                     bool            flip_y);
void dtr_gfx_dl_nine_slice(dtr_graphics_t *gfx,
                           int32_t         layer,
                           int32_t         sx,
                           int32_t         sy,
                           int32_t         sw,
                           int32_t         sh,
                           int32_t         dx,
                           int32_t         dy,
                           int32_t         dw,
                           int32_t         dh,
                           int32_t         border);
void dtr_gfx_dl_spr_rot(dtr_graphics_t *gfx,
                        int32_t         layer,
                        int32_t         idx,
                        int32_t         x,
                        int32_t         y,
                        float           angle,
                        int32_t         cx,
                        int32_t         cy);
void dtr_gfx_dl_spr_affine(dtr_graphics_t *gfx,
                           int32_t         layer,
                           int32_t         idx,
                           int32_t         x,
                           int32_t         y,
                           float           origin_x,
                           float           origin_y,
                           float           rot_x,
                           float           rot_y);
/**
 * \brief           Draw the queued commands, sorted by layer, and clear the list
 * \return          How many commands did not fit in the list since dtr_gfx_dl_begin
 */
int32_t dtr_gfx_dl_end(dtr_graphics_t *gfx);

// ------------------------------------------------------------------------
// Default palette initialisation
// ------------------------------------------------------------------------

/**
 * \brief           Set the palette a cart gets without a palette.hex
 *
 * Black in slot 0 and white in slot 1; every other slot is black.
 *
 * \param[in]       gfx: Graphics state
 */
void dtr_gfx_init_default_palette(dtr_graphics_t *gfx);

/**
 * \brief           Load a palette from palette.hex text (the Lospec format)
 *
 * One colour per line as six hex digits, `rrggbb`, with an optional leading
 * `#`. Blank lines and spaces around a colour are ignored. The colours fill
 * slots from 0, the remaining slots turn black, and PNG sprite sheets loaded
 * afterwards are quantised to the file's colours only. The drawing colour
 * becomes the lightest colour, the first if several tie.
 *
 * \param[in]       gfx: Graphics state
 * \param[in]       text: File contents (need not be NUL-terminated)
 * \param[in]       len: Length of text in bytes
 * \return          false, leaving the palette unchanged, if the text has no
 *                  colours, more than CONSOLE_PALETTE_SIZE, or any other line
 */
bool dtr_gfx_load_palette_hex(dtr_graphics_t *gfx, const char *text, size_t len);

/**
 * \brief           Set the colour of one palette slot
 *
 * Only the colour changes: PNG sheets still quantise to the first
 * palette_count slots.
 *
 * \param[in]       gfx: Graphics state
 * \param[in]       idx: Slot, 0 to CONSOLE_PALETTE_SIZE - 1; others are ignored
 * \param[in]       rgb: Colour as 0xRRGGBB; higher bits are ignored
 */
void dtr_gfx_pal_set(dtr_graphics_t *gfx, int32_t idx, uint32_t rgb);

/**
 * \brief           Replace the palette with \p count colours
 *
 * The colours fill slots from 0 and the remaining slots turn black, as when
 * palette.hex is loaded. The sprite sheet's pixels keep their numbers. A
 * drawing colour past the new end becomes the last colour.
 *
 * \param[in]       gfx: Graphics state
 * \param[in]       rgb: Colours as 0xRRGGBB; higher bits are ignored
 * \param[in]       count: 1 to CONSOLE_PALETTE_SIZE
 * \return          false, leaving the palette unchanged, for any other count
 */
bool dtr_gfx_set_palette(dtr_graphics_t *gfx, const uint32_t *rgb, int32_t count);

/**
 * \brief           Remove a colour from the palette, renumbering the sprite sheet
 *
 * The sheet's pixels of colour \p idx become \p replacement, and every colour
 * above \p idx moves down one number, in the palette and in the sheet. The
 * drawing colour is renumbered the same way.
 *
 * \param[in]       gfx: Graphics state
 * \param[in]       idx: The colour to remove, 1 to palette_count - 1; colour 0,
 *                  the transparent colour, cannot be removed
 * \param[in]       replacement: Another colour, 0 to palette_count - 1, by its
 *                  number before the removal
 * \return          false, changing nothing, if either number is out of range
 *                  or they are the same
 */
bool dtr_gfx_remove_color(dtr_graphics_t *gfx, int32_t idx, int32_t replacement);

// ------------------------------------------------------------------------
// Sprite sheet loading
// ------------------------------------------------------------------------

/**
 * \brief           Largest sprite sheet width or height, in pixels
 *
 * A sheet of this size holds the most sprites there can be (4096 in the
 * default build) when they are 16 by 16 pixels or less, 1024 of 32 by 32,
 * and 256 of the largest a cart may have, 64 by 64. A PNG of it takes 14 MiB to read at
 * most, and width * height stays well inside int32 (pixel indices).
 */
#define DTR_SHEET_MAX_DIM 1024

/**
 * \brief           Load sprite sheet from raw RGBA data and quantise to palette
 * \param[in]       gfx: Graphics state
 * \param[in]       rgba: RGBA pixel data
 * \param[in]       width: Image width
 * \param[in]       height: Image height
 * \param[in]       tile_w: Tile width
 * \param[in]       tile_h: Tile height
 */
bool dtr_gfx_load_sheet(dtr_graphics_t *gfx,
                        const uint8_t  *rgba,
                        int32_t         width,
                        int32_t         height,
                        int32_t         tile_w,
                        int32_t         tile_h);

/**
 * \brief           List an RGBA image's colours that are not in the palette
 *
 * Pixels with alpha under 128, which load as colour 0, are skipped. Each
 * colour is listed once, in the order its first pixel appears, row by row.
 *
 * \param[in]       gfx: Graphics state, for its palette_count colours
 * \param[in]       rgba: RGBA pixel data, as for dtr_gfx_load_sheet
 * \param[in]       width: Image width, 1 to DTR_SHEET_MAX_DIM
 * \param[in]       height: Image height, 1 to DTR_SHEET_MAX_DIM
 * \param[out]      out: The colours found, as 0xRRGGBB
 * \param[in]       max: Most colours to list; the search stops there
 * \return          The number of colours listed, or -1 for bad arguments or
 *                  no memory
 */
int32_t dtr_gfx_missing_colors(const dtr_graphics_t *gfx,
                               const uint8_t        *rgba,
                               int32_t               width,
                               int32_t               height,
                               uint32_t             *out,
                               int32_t               max);

/**
 * \brief           Load sprite sheet from hex-encoded palette-indexed data
 *
 * With a line for each row of pixels, as the editor saves it, the text gives the sheet's
 * size: a whole number of tiles high, or the height given here, so that a file with a row
 * missing is refused. All on one line, as it was saved before, it is of the size given here.
 * \param[in]       gfx: Graphics state
 * \param[in]       hex: Hex string (2 chars per pixel)
 * \param[in]       hex_len: Length of the hex string
 * \param[in]       width: Width in pixels of a sheet on one line
 * \param[in]       height: Height in pixels of a sheet on one line
 * \param[in]       tile_w: Tile width
 * \param[in]       tile_h: Tile height
 * \return          true on success, false on bad input or allocation failure
 */
bool dtr_gfx_load_sheet_hex(dtr_graphics_t *gfx,
                            const char     *hex,
                            size_t          hex_len,
                            int32_t         width,
                            int32_t         height,
                            int32_t         tile_w,
                            int32_t         tile_h);

/**
 * \brief           Create an empty (zeroed) sprite sheet at runtime
 * \param[in]       gfx: Graphics state
 * \param[in]       width: Sheet width in pixels
 * \param[in]       height: Sheet height in pixels
 * \param[in]       tile_w: Tile width
 * \param[in]       tile_h: Tile height
 * \return          true on success, false on allocation failure
 */
bool dtr_gfx_create_sheet(dtr_graphics_t *gfx,
                          int32_t         width,
                          int32_t         height,
                          int32_t         tile_w,
                          int32_t         tile_h);

// ------------------------------------------------------------------------
// Copying assets between programs (the editor's live edits)
// ------------------------------------------------------------------------

/**
 * \brief           Make dst's sprite sheet a copy of src's (pixels and tile
 *                  size; flags are copied by dtr_gfx_copy_flags)
 * \return          false, leaving dst unchanged, if memory runs out
 */
bool dtr_gfx_copy_sheet(dtr_graphics_t *dst, const dtr_graphics_t *src);

/**
 * \brief           Copy every sprite's flags from src to dst
 */
void dtr_gfx_copy_flags(dtr_graphics_t *dst, const dtr_graphics_t *src);

/**
 * \brief           Copy the palette's colours and size from src to dst
 *
 * Only the colours change: dst's draw and screen palettes, transparency and
 * drawing colour stay.
 */
void dtr_gfx_copy_palette(dtr_graphics_t *dst, const dtr_graphics_t *src);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_GRAPHICS_H
