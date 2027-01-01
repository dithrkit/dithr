/**
 * \file            scene.h
 * \brief           3D scenes: blocks and flat tiles in a box of cells, their light, and the camera
 *
 * A cell is a cube with sides of 1. x goes right, y up and z towards the viewer of a camera that
 * is not turned. A tile is numbered as in a map: one more than its sprite, and 0 is none.
 *
 * What the file says is in the parts and the objects. dtr_scene_build works the faces that can
 * show out from that, with the light on them, and dtr_scene_draw draws those.
 */

#ifndef DTR_SCENE_H
#define DTR_SCENE_H

#include "console_defs.h"
#include "graphics.h"
#include "quickjs_compat.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

/** Most different blocks in a scene, parts, and places the parts stand at */
#define DTR_SCENE_MAX_BLOCKS 16384
#define DTR_SCENE_MAX_PARTS  256
#define DTR_SCENE_MAX_PLACES 1024

/** Most cells the parts have, and the places they stand at have together */
#define DTR_SCENE_MAX_PART_CELLS  (1 << 18)
#define DTR_SCENE_MAX_PLACE_CELLS (1 << 20)

/** Loose faces: steps of their corners to a cell, and how far from the scene's corner they go */
#define DTR_SCENE_STEPS 16
#define DTR_SCENE_REACH 2048

/** Points of light along each side of a face */
#define DTR_SCENE_POINTS 5

/** Most lamps that light one face: the strongest there */
#define DTR_SCENE_FACE_LAMPS 16

/** How many times over dtr_scene_draw fills the screen at most: a bound on the time it takes */
#define DTR_SCENE_MAX_FILL 256

/** In a part's cells: the number of a cell of eight half-size cubes, not of a block */
#define DTR_SCENE_HALVES 0x8000u

/** The sides of a block, in the order its tiles are in */
enum {
    DTR_SIDE_RIGHT, /**< +x */
    DTR_SIDE_LEFT,
    DTR_SIDE_TOP, /**< +y */
    DTR_SIDE_BOTTOM,
    DTR_SIDE_FRONT, /**< +z */
    DTR_SIDE_BACK,
    DTR_SIDE_COUNT
};

/** The shapes of a block. A slope is high on the side it is named for */
enum {
    DTR_SHAPE_CUBE,
    DTR_SHAPE_SLOPE_RIGHT,
    DTR_SHAPE_SLOPE_LEFT,
    DTR_SHAPE_SLOPE_FRONT,
    DTR_SHAPE_SLOPE_BACK,
    DTR_SHAPE_CUT_RIGHT_FRONT, /**< A diagonal wall: this corner is cut away, seen from above */
    DTR_SHAPE_CUT_LEFT_FRONT,
    DTR_SHAPE_CUT_RIGHT_BACK,
    DTR_SHAPE_CUT_LEFT_BACK,
    DTR_SHAPE_COUNT
};

/** A kind of block: cells have its number, from 1 on */
typedef struct dtr_scene_block {
    uint8_t  shape;
    uint16_t tiles[DTR_SIDE_COUNT];
} dtr_scene_block_t;

/** A flat tile with four corners of its own, clockwise as seen from its front */
typedef struct dtr_scene_quad {
    uint16_t tile;
    bool     both;      /**< It shows from behind too */
    int16_t  pos[4][3]; /**< In steps from the part's corner */
    int16_t  tex[4][2]; /**< In pixels of the sheet, from the tile's corner */
} dtr_scene_quad_t;

/** Where a part stands: its lowest corner once turned, in cells, and quarter turns to the left */
typedef struct dtr_scene_place {
    int16_t pos[3];
    uint8_t turn;
} dtr_scene_place_t;

/** Cells and loose faces with a name */
typedef struct dtr_scene_part {
    char      name[64];
    int32_t   size[3];     /**< In cells: x, y, z */
    uint16_t *cells;       /**< [(y * size z + z) * size x + x]: a block, or DTR_SCENE_HALVES */
    uint16_t (*halves)[8]; /**< The blocks of its half-size cubes, in the same order */
    int32_t            half_count;
    dtr_scene_quad_t  *quads;
    int32_t            quad_count;
    dtr_scene_place_t *places;
    int32_t            place_count;
} dtr_scene_part_t;

/** A point with a name and properties. It may have a picture, and give light */
typedef struct dtr_scene_object {
    char    name[64];
    char    type[64];
    float   pos[3];
    int32_t tile;    /**< Of a picture that stands here and turns to the camera; 0: none */
    int32_t wid;     /**< Of the picture, in tiles */
    int32_t hgt;     /**< ...and up */
    float   light;   /**< 0 to 255 as in dtr_gfx_light, or more; 0: it gives none */
    float   tint;    /**< Of that light */
    float   reach;   /**< How far it shines, in cells */
    float   light_y; /**< How far above its point the light is */
    uint8_t lit[2];  /**< The light on its picture */
    JSValue props;   /**< A JS object, or undefined */
} dtr_scene_object_t;

/** The light that is everywhere, and the sun or the moon */
typedef struct dtr_scene_sky {
    float light; /**< 0 to 255 */
    float tint;  /**< 0 to 255, where that is the last tint. More takes over sooner from others */
    float sun;   /**< The light of the sun on what faces it */
    float sun_tint; /**< ...and its tint */
    float yaw;      /**< Where the sun is, as a camera looking at it would be turned */
    float pitch;
} dtr_scene_sky_t;

/** A flat face of three or four corners, as it is drawn */
typedef struct dtr_scene_face {
    float    pos[4][3];
    float    tex[4][2]; /**< In pixels of the sheet, from the tile's corner */
    float    normal[3];
    uint16_t tile;
    uint8_t  count; /**< Of corners */
    bool     both;
    bool     even;                                        /**< The light is the same all over it */
    uint8_t  lit[DTR_SCENE_POINTS * DTR_SCENE_POINTS][2]; /**< The light and its tint, over the
                                                               part of the tile that is used */
} dtr_scene_face_t;

struct dtr_scene {
    char                name[64];
    dtr_scene_sky_t     sky;
    dtr_scene_block_t  *blocks; /**< The first is not used: 0 in a cell is an empty one */
    int32_t             block_count;
    dtr_scene_part_t   *parts;
    int32_t             part_count;
    dtr_scene_object_t *objects;
    int32_t             object_count;

    // What dtr_scene_build makes
    bool              built;
    int32_t           tile_w; /**< The tiles it was built for, in pixels */
    int32_t           tile_h;
    dtr_scene_face_t *faces;
    int32_t           face_count;
    uint16_t         *solid;   /**< What stops light in each cell: see scene_light.c */
    int32_t           size[3]; /**< Of solid, in cells */
};

/** The camera, and the depth of each pixel it has seen so far */
struct dtr_scene_view {
    float   eye[3];
    float   right[3];
    float   up[3];
    float   ahead[3];
    float   zoom;  /**< How far away something as high as the screen fills it */
    float  *depth; /**< 1 / distance for each pixel; 0 is nothing there */
    float  *edges; /**< Where the face that is drawn starts and ends in each row */
    size_t  pixels;
    size_t  rows;
    int32_t width;
    int32_t height;
};

/** Free a scene. \p ctx owns the objects' props */
void dtr_scene_destroy(dtr_scene_t *scene, JSContext *ctx);

/**
 * \brief           Work out the faces that can show, and the light on everything
 *
 * Faces over CONSOLE_MAX_SCENE_FACES are left out, with a log message.
 * \param[in]       tile_w: Size of the cart's tiles, in pixels
 * \param[in]       tile_h: The same from top to bottom
 * \return          false when out of memory: the scene has no faces then
 */
bool dtr_scene_build(dtr_scene_t *scene, int32_t tile_w, int32_t tile_h);

/** Free what dtr_scene_build made */
void dtr_scene_unbuild(dtr_scene_t *scene);

/** \brief Work out the light on the faces and the objects' pictures: part of dtr_scene_build */
void dtr_scene_light(dtr_scene_t *scene);

/** \brief The light at a point of a built scene, on something that faces all ways */
void dtr_scene_light_at(const dtr_scene_t *scene, const float pos[3], uint8_t lit[2]);

/** \brief The normal of the plane through three corners, clockwise from its front: not in length 1
 */
static inline void
dtr_scene_cross(const float pos[3], const float next[3], const float last[3], float out[3])
{
    float one[3];
    float two[3];

    for (int32_t idx = 0; idx < 3; ++idx) {
        one[idx] = last[idx] - pos[idx];
        two[idx] = next[idx] - pos[idx];
    }
    out[0] = (one[1] * two[2]) - (one[2] * two[1]);
    out[1] = (one[2] * two[0]) - (one[0] * two[2]);
    out[2] = (one[0] * two[1]) - (one[1] * two[0]);
}

/**
 * \brief           Place the camera, and forget the depth of what was drawn
 * \param[in,out]   view: The camera; NULL makes one
 * \param[in]       pos: Where it is
 * \param[in]       yaw: How far it is turned to the left, in radians. At 0 it looks along -z
 * \param[in]       pitch: How far it looks up
 * \param[in]       zoom: 1 shows a height of 1 at a distance of 1
 * \return          The camera, or NULL when out of memory. It is as it was if a number is not
 *                  finite
 */
dtr_scene_view_t *dtr_scene_look(dtr_scene_view_t     *view,
                                 const dtr_graphics_t *gfx,
                                 const double          pos[3],
                                 double                yaw,
                                 double                pitch,
                                 double                zoom);

/** Free a camera */
void dtr_scene_view_destroy(dtr_scene_view_t *view);

/**
 * \brief           Draw a built scene: its faces, and the pictures of its objects
 *
 * The clip, the draw palette and the transparent colours apply, and the light when \p gfx has a
 * table for it (dtr_gfx_shades). Nothing is drawn when the screen has another size than it had in
 * dtr_scene_look.
 */
void dtr_scene_draw(const dtr_scene_t *scene, const dtr_scene_view_t *view, dtr_graphics_t *gfx);

/** What dtr_scene_spr draws */
typedef struct dtr_scene_spr {
    int32_t sprite; /**< Its number in the sheet, from 0 on */
    float   pos[3]; /**< The middle of its foot */
    int32_t wid;    /**< In tiles, each as large as a cell */
    int32_t hgt;
    bool    flip_x;
    bool    flip_y;
    uint8_t lit[2];
} dtr_scene_spr_t;

/** Draw a sprite that stands upright and turns to the camera */
void dtr_scene_spr(const dtr_scene_spr_t *spr, const dtr_scene_view_t *view, dtr_graphics_t *gfx);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_SCENE_H
