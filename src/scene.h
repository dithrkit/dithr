/**
 * \file            scene.h
 * \brief           3D scenes: blocks and flat tiles in a box of cells, their light, and the camera
 *
 * A cell is a cube with sides of 1. x goes right, y up and z towards the viewer of a camera that
 * is not turned. A tile is numbered as in a map: one more than its sprite, and 0 is none.
 *
 * What the file says is in the parts and the objects. dtr_scene_build works the faces that can
 * show out from that, with the light on them, and dtr_scene_draw draws those.
 *
 * A game can move and hide parts and change cells. The faces change at once, and their light in
 * dtr_scene_refresh.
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

/** What the light of an object may be at most, and its place */
#define DTR_SCENE_MAX_LIGHT 4096.0f
#define DTR_SCENE_MAX_DIST  1024.0f

/** Points of light along each side of a face */
#define DTR_SCENE_POINTS 5

/** Most lamps that light one face: the strongest there */
#define DTR_SCENE_FACE_LAMPS 16

/** How many times over dtr_scene_draw fills the screen at most: a bound on the time it takes */
#define DTR_SCENE_MAX_FILL 256

/** Changes whose light dtr_scene_refresh works out one by one. With more, some are taken together
 */
#define DTR_SCENE_MAX_CHANGES 16

/** With faces left out: how many others have to go before all are made again with those */
#define DTR_SCENE_MISSED_ROOM 1024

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

/** A loose face in a file: its tile, 1 or 2 for the sides it shows from, and its corners */
#define DTR_SCENE_QUAD_NUMBERS 22

/** Where a part stands: its lowest corner once turned, in cells, and quarter turns to the left */
typedef struct dtr_scene_place {
    int16_t pos[3];
    uint8_t turn;
} dtr_scene_place_t;

/** How something is moved: turned about an upright line, and then shifted */
typedef struct dtr_scene_pose {
    bool  still;  /**< It is not moved */
    float cosine; /**< Of how far it is turned to the left */
    float sine;
    float mid[2]; /**< Where the line is, x and z */
    float move[3];
} dtr_scene_pose_t;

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
    float              pivot[2];     /**< What it turns about, x and z, in cells from its corner */
    bool               pivot_own[2]; /**< The file says so: it is not the middle by default */

    // What the game says: see dtr_scene_move and dtr_scene_show
    bool  hidden;
    float move[3];
    float turn;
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

    // Where the light around it was worked out with it, and how far that reached. 0: it gave none
    float shone[3];
    float shone_reach;
    bool  stale; /**< It has changed since */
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
    int16_t  cell[3]; /**< The cell of the part it belongs to. Of a loose face: its number, 0, 0 */
    uint8_t  side;    /**< ...and the side of that. DTR_SIDE_COUNT: it is a loose face */
    uint8_t  count;   /**< Of corners */
    bool     both;
    bool     stale;                                       /**< Its light is to be worked out */
    bool     even;                                        /**< The light is the same all over it */
    uint8_t  lit[DTR_SCENE_POINTS * DTR_SCENE_POINTS][2]; /**< The light and its tint, over the
                                                               part of the tile that is used */
} dtr_scene_face_t;

/** A part at one of its places. Its faces are where the file puts them; the pose moves them */
typedef struct dtr_scene_stand {
    int32_t           part;
    dtr_scene_place_t place;
    dtr_scene_pose_t  pose;
    dtr_scene_pose_t  snap;   /**< The nearest one that puts cells on cells: for light and shadow */
    float             low[3]; /**< What it takes up before it is moved, with its loose faces */
    float             high[3];
    dtr_scene_face_t *faces; /**< Those of blocks by cell, in the order of the cells; then loose */
    int32_t           face_count;
    int32_t           block_faces; /**< How many are of blocks */
    int32_t           room;
    bool              stale; /**< The light on all of it is to be worked out */
} dtr_scene_stand_t;

/** A box of cells in the scene's grid */
typedef struct dtr_scene_box {
    int32_t low[3];
    int32_t high[3]; /**< Just past it */
} dtr_scene_box_t;

struct dtr_scene {
    char                name[64];
    dtr_scene_sky_t     sky;
    dtr_scene_block_t  *blocks; /**< The first is not used: 0 in a cell is an empty one */
    int32_t             block_count;
    int32_t             file_blocks; /**< How many of them the file has: a game may know those */
    dtr_scene_part_t   *parts;
    int32_t             part_count;
    dtr_scene_object_t *objects;
    int32_t             object_count;

    // What the editor says: see dtr_scene_cut
    bool    cuts;
    int32_t cut; /**< Cells from this height on are left out */

    // What dtr_scene_build makes
    bool               built;
    int32_t            tile_w; /**< The tiles it was built for, in pixels */
    int32_t            tile_h;
    dtr_scene_stand_t *stands;
    int32_t            stand_count;
    int32_t            face_count; /**< Of all stands */
    bool               missed;     /**< Some are left out, as there are too many */
    uint16_t          *solid;      /**< What stops light in each cell: see scene_light.c */
    int32_t            size[3];    /**< Of solid, in cells */

    // What dtr_scene_refresh has to do
    bool            stale;
    dtr_scene_box_t changes[DTR_SCENE_MAX_CHANGES]; /**< Where solid may not be right */
    int32_t         change_count;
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
    float   mid[2]; /**< The pixel that it looks at */
    float   tall;   /**< What is as high as the screen, in pixels: see zoom */
};

/** Free what a part has, but not the part */
void dtr_scene_part_free(dtr_scene_part_t *part);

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

/** \brief Work out the light where something has changed since the last time: near it, not all */
void dtr_scene_refresh(dtr_scene_t *scene);

/** \brief Work out the light on faces that are stale, or near one of these changes to solid */
void dtr_scene_light(dtr_scene_t *scene, const dtr_scene_box_t *changes, int32_t count);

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

/** Turn a direction as a pose does */
static inline void
dtr_scene_pose_turn(const dtr_scene_pose_t *pose, const float way[3], float out[3])
{
    const float x = way[0];
    const float z = way[2];

    out[0] = (x * pose->cosine) + (z * pose->sine);
    out[1] = way[1];
    out[2] = (z * pose->cosine) - (x * pose->sine);
}

/** Turn it back */
static inline void
dtr_scene_pose_unturn(const dtr_scene_pose_t *pose, const float way[3], float out[3])
{
    const float x = way[0];
    const float z = way[2];

    out[0] = (x * pose->cosine) - (z * pose->sine);
    out[1] = way[1];
    out[2] = (z * pose->cosine) + (x * pose->sine);
}

/** Where a pose moves a point to */
static inline void dtr_scene_pose_to(const dtr_scene_pose_t *pose, const float pos[3], float out[3])
{
    const float from[3] = {pos[0] - pose->mid[0], pos[1], pos[2] - pose->mid[1]};

    dtr_scene_pose_turn(pose, from, out);
    out[0] += pose->mid[0] + pose->move[0];
    out[1] += pose->move[1];
    out[2] += pose->mid[1] + pose->move[2];
}

/** Where it was before the pose moved it */
static inline void
dtr_scene_pose_from(const dtr_scene_pose_t *pose, const float pos[3], float out[3])
{
    const float from[3] = {pos[0] - pose->mid[0] - pose->move[0],
                           pos[1] - pose->move[1],
                           pos[2] - pose->mid[1] - pose->move[2]};

    dtr_scene_pose_unturn(pose, from, out);
    out[0] += pose->mid[0];
    out[2] += pose->mid[1];
}

// ------------------------------------------------------------------
// Parts and cells
// ------------------------------------------------------------------

/** The size of a part along an axis once it is turned by some quarter turns */
static inline int32_t dtr_scene_part_side(const dtr_scene_part_t *part, uint32_t turn, int32_t axis)
{
    return part->size[((turn & 1u) != 0u && axis != 1) ? 2 - axis : axis];
}

/** Where a point of a part is in the scene when it stands at a place, and is not moved */
void dtr_scene_place_to(const dtr_scene_part_t  *part,
                        const dtr_scene_place_t *place,
                        const float              pos[3],
                        float                    out[3]);

/** The other way: from the scene to the part */
void dtr_scene_place_from(const dtr_scene_part_t  *part,
                          const dtr_scene_place_t *place,
                          const float              pos[3],
                          float                    out[3]);

/** What is in a cell of a part: 0 outside it */
static inline uint16_t
dtr_scene_part_cell(const dtr_scene_part_t *part, int32_t x, int32_t y, int32_t z)
{
    if (x < 0 || y < 0 || z < 0 || x >= part->size[0] || y >= part->size[1] || z >= part->size[2]) {
        return 0;
    }
    return part->cells[(((y * part->size[2]) + z) * part->size[0]) + x];
}

/** The shape a shape is after some quarter turns to the left */
uint8_t dtr_scene_turn_shape(uint8_t shape, uint32_t turns);

/** ...and the side a side is */
uint8_t dtr_scene_turn_side(uint8_t side, uint32_t turns);

/** How many quarter turns to the left a stand is nearest to, from how the file has the part */
uint32_t dtr_scene_stand_turns(const dtr_scene_stand_t *stand);

/** Make the faces of a cell of a built scene, and of those next to it, again after a change */
void dtr_scene_cell_changed(dtr_scene_t *scene, int32_t part, const int32_t cell[3]);

/** The same for all the cells in a box of a part, which is not empty and inside it */
void dtr_scene_box_changed(dtr_scene_t *scene, int32_t part, const dtr_scene_box_t *box);

/** The same once \p count loose faces are in the place of \p less of them, from \p first on */
void dtr_scene_quads_changed(dtr_scene_t *scene,
                             int32_t      part,
                             int32_t      first,
                             int32_t      less,
                             int32_t      count);

/** The part with a name, or -1 */
int32_t dtr_scene_find_part(const dtr_scene_t *scene, const char *name);

/**
 * \brief           Move a part of a built scene away from where the file has it
 * \param[in]       move: How far, in cells
 * \param[in]       turn: How far to turn it to the left about its pivot, in radians
 */
void dtr_scene_move(dtr_scene_t *scene, int32_t part, const float move[3], float turn);

/** Hide a part of a built scene, or show it again */
void dtr_scene_show(dtr_scene_t *scene, int32_t part, bool shown);

/**
 * \brief           Leave out what is above a height, as when a scene is built: to see what is under
 * it
 *
 * Blocks there have no faces and stop no light, and those under them show their tops. They are
 * still in their cells. A loose face is left out by its lowest corner, and a picture by its foot.
 * \param[in]       cuts: false to have all of it again
 * \param[in]       height: In cells of the scene, for parts that are not moved
 */
void dtr_scene_cut(dtr_scene_t *scene, bool cuts, int32_t height);

/** A cell of a part that stands somewhere */
typedef struct dtr_scene_cell {
    const dtr_scene_stand_t *stand;  /**< NULL: there is none */
    int32_t                  pos[3]; /**< In the part */
    int32_t                  half;   /**< Which half-size cube of it, or -1 if it is not of those */
    int32_t                  corner; /**< Which of those the point would be in */
    uint16_t                 block;
} dtr_scene_cell_t;

/**
 * \brief           The cell at a point of a built scene
 * \param[in]       part: The part to look in, or -1 for all that are not hidden
 * \return          The first with a block there, or else the first that the point is in
 */
dtr_scene_cell_t dtr_scene_cell_at(const dtr_scene_t *scene, const float pos[3], int32_t part);

/** Put a block in a cell, or 0 for none, at each place its part stands at. false if it can't be */
bool dtr_scene_set_cell(dtr_scene_t *scene, const dtr_scene_cell_t *cell, int32_t block);

/** The tile on a side of a cell's block, as the sides are in the scene */
int32_t dtr_scene_cell_tile(const dtr_scene_t *scene, const dtr_scene_cell_t *cell, uint8_t side);

/** Change that tile, at each place its part stands at. false if there is no block, or no memory */
bool dtr_scene_set_cell_tile(dtr_scene_t            *scene,
                             const dtr_scene_cell_t *cell,
                             uint8_t                 side,
                             uint16_t                tile);

/** The number of a kind of block, which is added if there is none like it. 0 if it can't be */
uint16_t dtr_scene_block_like(dtr_scene_t *scene, const dtr_scene_block_t *block);

/** Blocks in a cell at most: of one of half-size cubes */
#define DTR_SCENE_CELL_BLOCKS 8

/**
 * \brief           All that is in a cell of a part
 * \param[out]      blocks: The number of its block, or of its half-size cubes in their order
 * \return          How many there are, 1 or 8, or 0 if the part has no such cell
 */
int32_t dtr_scene_read_cell(const dtr_scene_t *scene,
                            int32_t            part,
                            const int32_t      cell[3],
                            uint16_t           blocks[DTR_SCENE_CELL_BLOCKS]);

/** \brief Put back what dtr_scene_read_cell gave, or other blocks. false if they can't be there */
bool dtr_scene_write_cell(dtr_scene_t    *scene,
                          int32_t         part,
                          const int32_t   cell[3],
                          const uint16_t *blocks,
                          int32_t         count);

/** What is in a box of cells */
typedef struct dtr_scene_piece {
    uint16_t *cells;       /**< In the order of a part's: a block, or DTR_SCENE_HALVES */
    uint16_t (*halves)[8]; /**< The half-size cubes of those, or NULL */
    int32_t half_count;
} dtr_scene_piece_t;

/**
 * \brief           All that is in a box of a part
 * \param[out]      piece: To be freed with dtr_scene_piece_free, also after false
 * \return          false if the box is empty or not inside the part, or there is no memory
 */
bool dtr_scene_read_box(const dtr_scene_t     *scene,
                        int32_t                part,
                        const dtr_scene_box_t *box,
                        dtr_scene_piece_t     *piece);

/**
 * \brief           Put blocks in a box of a part, in place of all that is there
 *
 * Much faster than cell by cell: the faces of the part are made again only once.
 * \param[in]       piece: With a cell for each of the box
 * \return          false, with nothing changed, if they can't be there
 */
bool dtr_scene_write_box(dtr_scene_t             *scene,
                         int32_t                  part,
                         const dtr_scene_box_t   *box,
                         const dtr_scene_piece_t *piece);

void dtr_scene_piece_free(dtr_scene_piece_t *piece);

/** \brief Make a loose face of the numbers a file has for it. false if one is out of range */
bool dtr_scene_quad_read(const int32_t num[DTR_SCENE_QUAD_NUMBERS], dtr_scene_quad_t *quad);

/** The numbers a file has for a loose face */
void dtr_scene_quad_numbers(const dtr_scene_quad_t *quad, int32_t num[DTR_SCENE_QUAD_NUMBERS]);

/**
 * \brief           Put loose faces in a part in place of some it has
 *
 * Those after them are moved up or down. The other faces keep their light.
 * \param[in]       first: The number of the first that goes, or how many there are, to add some
 * \param[in]       less: How many go
 * \param[in]       quads: Those that come, \p count of them
 * \return          false, with nothing changed, if there are not so many, there would be more than
 *                  a file may have, or there is no memory
 */
bool dtr_scene_change_quads(dtr_scene_t            *scene,
                            int32_t                 part,
                            int32_t                 first,
                            int32_t                 less,
                            const dtr_scene_quad_t *quads,
                            int32_t                 count);

/**
 * How many cells of a part have something in them and are outside another size for it, or -1 if
 * it can't have that size
 */
int32_t dtr_scene_cells_beyond(const dtr_scene_t *scene, int32_t part, const int32_t size[3]);

/**
 * \brief           Give a part another size. Its lowest corner stays, and what is outside is gone
 * \return          false, with nothing changed, if it can't have that size where it stands
 */
bool dtr_scene_resize_part(dtr_scene_t *scene, int32_t part, const int32_t size[3]);

/** Take a part out of a scene. Those after it have a number less from then on */
void dtr_scene_remove_part(dtr_scene_t *scene, int32_t part);

/** Put a part in another place of the list, with those between moving up or down one */
void dtr_scene_order_part(dtr_scene_t *scene, int32_t part, int32_t dest);

/** Give a part another name. false if it is empty or too long, or another part has it */
bool dtr_scene_name_part(dtr_scene_t *scene, int32_t part, const char *name);

/**
 * \brief           Say where a part stands, in place of all the places it stands at
 * \return          false, with nothing changed, if the scene can't have it there
 */
bool dtr_scene_place_part(dtr_scene_t             *scene,
                          int32_t                  part,
                          const dtr_scene_place_t *places,
                          int32_t                  count);

/**
 * \brief           Say what a part turns about in dtr_scene_move
 * \param[in]       pivot: x and z in cells from its corner. NAN is its middle, also once it has
 *                      another size
 * \return          false, with nothing changed, if that is further than a file may say
 */
bool dtr_scene_pivot_part(dtr_scene_t *scene, int32_t part, const float pivot[2]);

/** \brief Give a scene another name; false if it is empty or too long */
bool dtr_scene_rename(dtr_scene_t *scene, const char *name);

/**
 * \brief           Add an object in the scene's corner, with nothing but its place in the list
 * \return          false if there are as many as there can be
 */
bool dtr_scene_add_object(dtr_scene_t *scene, int32_t dest);

/** Take an object out of a scene, and its light with it. \p ctx owns its props */
void dtr_scene_remove_object(dtr_scene_t *scene, JSContext *ctx, int32_t idx);

/**
 * \brief           Whether a box touches a block or a loose face with a flag on one of its tiles
 *
 * What is only against a side of the box does not count.
 * \param[in]       mid: The middle of the box
 * \param[in]       size: Its width, height and depth
 * \param[in]       flags: Of the sprites, CONSOLE_MAX_SPRITES of them. NULL: every tile has it
 * \param[in]       mask: The bit of the flag
 */
bool dtr_scene_hits(const dtr_scene_t *scene,
                    const float        mid[3],
                    const float        size[3],
                    const uint16_t    *flags,
                    uint16_t           mask);

/** The first face on a line */
typedef struct dtr_scene_hit {
    float                    dist; /**< From the start, in lengths of the direction */
    float                    pos[3];
    float                    normal[3]; /**< To the side the line comes from */
    float                    cell[3];   /**< The middle of its block. Of a loose face: pos */
    uint8_t                  side;      /**< As the sides are in the scene, or DTR_SIDE_COUNT */
    const dtr_scene_face_t  *face;
    const dtr_scene_stand_t *stand;
} dtr_scene_hit_t;

/** What a line goes through */
typedef struct dtr_scene_through {
    const uint16_t       *flags; /**< As in dtr_scene_hits: all that has not the flag. NULL: none */
    uint16_t              mask;
    const dtr_graphics_t *gfx; /**< Pixels that are not drawn. NULL: a tile is whole */
} dtr_scene_through_t;

/**
 * \brief           The first face of a built scene that a line meets
 * \param[in]       near: Where the line starts, in lengths of \p way
 * \param[in]       far: Where it ends
 */
bool dtr_scene_ray(const dtr_scene_t         *scene,
                   const float                pos[3],
                   const float                way[3],
                   float                      near,
                   float                      far,
                   const dtr_scene_through_t *through,
                   dtr_scene_hit_t           *hit);

/** Which way a pixel of the screen looks. One length of it is 1 ahead of the camera */
void dtr_scene_way(const dtr_scene_view_t *view, int32_t x, int32_t y, float way[3]);

/** The face that is drawn at a pixel of the screen. false if there is none */
bool dtr_scene_pick(const dtr_scene_t      *scene,
                    const dtr_scene_view_t *view,
                    const dtr_graphics_t   *gfx,
                    int32_t                 x,
                    int32_t                 y,
                    dtr_scene_hit_t        *hit);

/**
 * \brief           Where a point is on the screen
 * \param[out]      out: x and y in pixels, and how many pixels 1 is there
 * \return          false if it is behind the camera, or too near to it
 */
bool dtr_scene_project(const dtr_scene_view_t *view, const float pos[3], float out[3]);

/** A box that is to move, and where to */
typedef struct dtr_scene_step {
    float           pos[3]; /**< The middle of its foot */
    float           wid;    /**< Its width and its depth */
    float           hgt;
    float           way[3];
    float           climb; /**< The highest step it takes. It goes up any slope */
    const uint16_t *flags; /**< As in dtr_scene_hits */
    uint16_t        mask;
} dtr_scene_step_t;

/** Where it came to */
typedef struct dtr_scene_stop {
    float pos[3];
    bool  ground; /**< It stands on something */
    bool  wall;   /**< Something was in its way along x or z */
    bool  roof;   /**< ...or above it */
} dtr_scene_stop_t;

/**
 * \brief           Move a box as far as nothing solid is in its way
 *
 * It slides along walls, and goes up and down steps and slopes while it stands. It ends where it
 * fits, but that on a slope its height is that of the slope under its middle. One that does not
 * fit where it starts, nor higher by a step or its width, stays there. It goes 64 cells at most.
 */
void dtr_scene_walk(const dtr_scene_t *scene, const dtr_scene_step_t *step, dtr_scene_stop_t *stop);

/**
 * \brief           Change an object of a built scene, all but its props
 * \param[in]       now: What it is from now on. Its props are not looked at
 * \return          false, with nothing changed, if a number is not one a file may have, or too many
 *                  objects would give light
 */
bool dtr_scene_set_object(dtr_scene_t *scene, int32_t idx, const dtr_scene_object_t *now);

/**
 * \brief           Change the sky and the sun of a scene
 *
 * The next dtr_scene_refresh works out the light on all of it.
 * \return          false, with nothing changed, if a number is not one a file may have
 */
bool dtr_scene_set_sky(dtr_scene_t *scene, const dtr_scene_sky_t *now);

/** Nearer than this to the camera nothing is drawn */
#define DTR_SCENE_NEAR 0.08f

/**
 * A loose face counts as nearer by this part of its distance. So one that lies flat on a block, as
 * a banner on a wall, is in front of it, and not only where rounding happens to have it so
 */
#define DTR_SCENE_LOOSE_NEARER (1.0f / 2048.0f)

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

/**
 * \brief           Have the camera look at the middle of a part of the screen, as if that were all
 *                  of it
 *
 * Until dtr_scene_look places the camera again. What is drawn outside is left to the clip.
 */
void dtr_scene_view_within(dtr_scene_view_t *view, int32_t x, int32_t y, int32_t wid, int32_t hgt);

/** Free a camera */
void dtr_scene_view_destroy(dtr_scene_view_t *view);

/**
 * \brief           Draw a built scene: the faces of what is not hidden, and the objects' pictures
 *
 * The clip, the draw palette and the transparent colours apply, and the light when \p gfx has a
 * table for it (dtr_gfx_shades). Nothing is drawn when the screen has another size than it had in
 * dtr_scene_look.
 */
void dtr_scene_draw(const dtr_scene_t *scene, const dtr_scene_view_t *view, dtr_graphics_t *gfx);

/** The block that a face is a side of, or the one in place of a half-size cube. 0: a loose face */
int32_t dtr_scene_face_block(const dtr_scene_t       *scene,
                             const dtr_scene_stand_t *stand,
                             const dtr_scene_face_t  *face);

/** How what has a flag is marked */
typedef struct dtr_scene_marks {
    const dtr_sprite_sheet_t *sheet;    /**< The one the scene is drawn with, for its flags */
    uint16_t                  shown;    /**< The flags that are marked, a bit each */
    uint8_t                   inks[16]; /**< The colour of each flag */
} dtr_scene_marks_t;

/**
 * \brief           Mark the blocks and loose faces of a scene that is drawn that have a flag
 *
 * A block has the flags of all its tiles, as for dtr_scene_hits, and each side of it is marked. A
 * line one pixel of the screen wide goes round it in the colour of the flag, with dots in it for
 * flags 0 to 7. A side with several flags is divided among them. Once for each time that the scene
 * is drawn: what is marked is a little nearer from then on. \p gfx may be another layer than the
 * scene is on, of the same size.
 */
void dtr_scene_mark(const dtr_scene_t       *scene,
                    const dtr_scene_view_t  *view,
                    dtr_graphics_t          *gfx,
                    const dtr_scene_marks_t *marks);

/**
 * \brief           Draw a line between two points of the scene, where nothing that is drawn hides
 * it
 *
 * One that lies on a face shows. It is a pixel wide and has the clip and the draw palette.
 */
void dtr_scene_line(const dtr_scene_view_t *view,
                    dtr_graphics_t         *gfx,
                    const float             from[3],
                    const float             end[3],
                    uint8_t                 col);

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

/** Something's shadow reaches this far down, and is weaker the lower it falls */
#define DTR_SCENE_SHADOW_FALL 4.0f

/**
 * \brief           Darken the ground that is drawn already under a point, in a round patch
 *
 * Walls stay as they are: only what is level or a slope gets it.
 * \param[in]       pos: What throws the shadow stands here, or is above the ground
 * \param[in]       reach: How far from the middle it goes, in cells
 */
void dtr_scene_shadow(const dtr_scene_view_t *view,
                      dtr_graphics_t         *gfx,
                      const float             pos[3],
                      float                   reach);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_SCENE_H
