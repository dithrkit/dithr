/**
 * \file            gamepad.h
 * \brief           Gamepad state — buttons, axes, hotplug, rumble
 */

#ifndef DTR_GAMEPAD_H
#define DTR_GAMEPAD_H

#include "console.h"
#include "input.h"

#ifdef __cplusplus
extern "C" {
#endif // __cplusplus

#define DTR_MAX_GAMEPADS 4

/**
 * \brief           State for a single gamepad
 */
typedef struct dtr_gamepad {
    SDL_Gamepad   *handle;
    SDL_JoystickID joy_id;
    bool           connected;
    char           name[128];

    bool  btn_current[DTR_PAD_BTN_COUNT];
    bool  btn_previous[DTR_PAD_BTN_COUNT];
    bool  btn_pressed[DTR_PAD_BTN_COUNT];
    bool  pending_pressed[DTR_PAD_BTN_COUNT]; /**< Press waiting for fixedUpdate */
    float axes[DTR_PAD_AXIS_COUNT]; /**< As SDL sent them: dtr_gamepad_axis has the dead zone */
    bool  trigger_down[2];          /**< L2 and R2 as last known, whoever got their events */

    float deadzone;
    bool  supports_rumble;
    bool  supports_trigger_rumble;
} dtr_gamepad_t;

/**
 * \brief           Gamepad subsystem managing up to DTR_MAX_GAMEPADS
 */
struct dtr_gamepad_state {
    dtr_gamepad_t pads[DTR_MAX_GAMEPADS];
    int32_t       count;
    bool          in_fixed_update; /**< True during fixedUpdate ticks */
};

dtr_gamepad_state_t *dtr_gamepad_create(void);
void                 dtr_gamepad_destroy(dtr_gamepad_state_t *gp);
void                 dtr_gamepad_update(dtr_gamepad_state_t *gp);

/**
 * \brief           Take from SDL which triggers are held, as presses of nobody's
 *
 * For a program that is about to get the events of pads which another had. A trigger sends
 * events as it is let go too: without this the first would be a new press.
 */
void dtr_gamepad_sync_triggers(dtr_gamepad_state_t *gp);

/**
 * \brief           Hold this frame's presses for the fixed steps, which may run on a later frame
 */
void dtr_gamepad_latch_presses(dtr_gamepad_state_t *gp);

/**
 * \brief           Drop the held presses: a fixed step has read them
 */
void dtr_gamepad_consume_presses(dtr_gamepad_state_t *gp);

// Hotplug
void dtr_gamepad_on_added(dtr_gamepad_state_t *gp, SDL_JoystickID id);
void dtr_gamepad_on_removed(dtr_gamepad_state_t *gp, SDL_JoystickID id);
void dtr_gamepad_on_button(dtr_gamepad_state_t *gp,
                           SDL_JoystickID       id,
                           SDL_GamepadButton    btn,
                           bool                 down);
void dtr_gamepad_on_axis(dtr_gamepad_state_t *gp,
                         SDL_JoystickID       id,
                         SDL_GamepadAxis      axis,
                         int16_t              value);

int32_t dtr_gamepad_free_slot(const dtr_gamepad_state_t *gp); /**< First free slot, or -1 */

// Queries
bool        dtr_gamepad_btn(dtr_gamepad_state_t *gp, dtr_pad_btn_t b, int32_t index);
bool        dtr_gamepad_btnp(dtr_gamepad_state_t *gp, dtr_pad_btn_t b, int32_t index);
float       dtr_gamepad_axis(dtr_gamepad_state_t *gp, dtr_pad_axis_t a, int32_t index);
bool        dtr_gamepad_connected(dtr_gamepad_state_t *gp, int32_t index);
int32_t     dtr_gamepad_count(dtr_gamepad_state_t *gp);
const char *dtr_gamepad_name(dtr_gamepad_state_t *gp, int32_t index);
void        dtr_gamepad_set_deadzone(dtr_gamepad_state_t *gp, float val, int32_t index);
float       dtr_gamepad_get_deadzone(dtr_gamepad_state_t *gp, int32_t index);

// Rumble
void dtr_gamepad_rumble(dtr_gamepad_state_t *gp,
                        int32_t              index,
                        uint16_t             low,
                        uint16_t             high,
                        uint32_t             duration_ms);
void dtr_gamepad_rumble_triggers(dtr_gamepad_state_t *gp,
                                 int32_t              index,
                                 uint16_t             left,
                                 uint16_t             right,
                                 uint32_t             duration_ms);

#ifdef __cplusplus
}
#endif // __cplusplus

#endif // DTR_GAMEPAD_H
