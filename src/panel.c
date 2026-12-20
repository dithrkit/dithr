/**
 * \file            panel.c
 * \brief           The physical pixels of the display a window is on
 */

#include "panel.h"

// How much less tall than the panel a picture may be: a camera housing is 4% of it
#define PRV_LEAST_HEIGHT 0.95f

float dtr_panel_fit(int32_t drawn_w, int32_t drawn_h, int32_t panel_w, int32_t panel_h)
{
    float ratio;
    float shown_h;

    if (drawn_w < 1 || drawn_h < 1 || panel_w < 1 || panel_h < 1 || drawn_w <= panel_w) {
        return 1.0f;
    }
    ratio   = (float)panel_w / (float)drawn_w;
    shown_h = (float)drawn_h * ratio;
    // A pixel over is the system's rounding
    if (shown_h > (float)panel_h + 1.0f || shown_h < (float)panel_h * PRV_LEAST_HEIGHT) {
        return 1.0f;
    }
    return ratio;
}

#if defined(SDL_PLATFORM_MACOS)
#include <CoreGraphics/CoreGraphics.h>
#include <IOKit/graphics/IOGraphicsTypes.h>

/**
 * \brief           The panel's size in pixels: that of its largest native mode, or 0 by 0
 */
static void prv_panel_size(CGDirectDisplayID display, int32_t *width, int32_t *height)
{
    const void     *keys[1]   = {kCGDisplayShowDuplicateLowResolutionModes};
    const void     *values[1] = {kCFBooleanTrue};
    CFDictionaryRef options;
    CFArrayRef      modes;

    *width  = 0;
    *height = 0;
    // The modes of a panel's full size are left out unless asked for
    options = CFDictionaryCreate(
        NULL, keys, values, 1, &kCFTypeDictionaryKeyCallBacks, &kCFTypeDictionaryValueCallBacks);
    modes = CGDisplayCopyAllDisplayModes(display, options);
    if (options != NULL) {
        CFRelease(options);
    }
    if (modes == NULL) {
        return;
    }
    for (CFIndex idx = 0; idx < CFArrayGetCount(modes); ++idx) {
        CGDisplayModeRef mode   = (CGDisplayModeRef)CFArrayGetValueAtIndex(modes, idx);
        int32_t          mode_w = (int32_t)CGDisplayModeGetPixelWidth(mode);
        int32_t          mode_h = (int32_t)CGDisplayModeGetPixelHeight(mode);

        if ((CGDisplayModeGetIOFlags(mode) & (uint32_t)kDisplayModeNativeFlag) != 0 &&
            (mode_w > *width || (mode_w == *width && mode_h > *height))) {
            *width  = mode_w;
            *height = mode_h;
        }
    }
    CFRelease(modes);
}

float dtr_panel_ratio(SDL_Window *window)
{
    CGDirectDisplayID display;
    CGDisplayModeRef  mode;
    SDL_Rect          bounds;
    const char       *driver;
    uint32_t          count;
    int32_t           drawn_w;
    int32_t           drawn_h;
    int32_t           panel_w;
    int32_t           panel_h;

    // Another video driver, as in the tests, has displays of its own
    driver = SDL_GetCurrentVideoDriver();
    if (driver == NULL || SDL_strcmp(driver, "cocoa") != 0 ||
        !SDL_GetDisplayBounds(SDL_GetDisplayForWindow(window), &bounds)) {
        return 1.0f;
    }
    // SDL does not give the system's number for a display, but its place is the same in both
    count = 0;
    if (CGGetDisplaysWithPoint(CGPointMake((double)bounds.x + (double)bounds.w * 0.5,
                                           (double)bounds.y + (double)bounds.h * 0.5),
                               1,
                               &display,
                               &count) != kCGErrorSuccess ||
        count == 0) {
        return 1.0f;
    }
    mode = CGDisplayCopyDisplayMode(display);
    if (mode == NULL) {
        return 1.0f;
    }
    drawn_w = (int32_t)CGDisplayModeGetPixelWidth(mode);
    drawn_h = (int32_t)CGDisplayModeGetPixelHeight(mode);
    CGDisplayModeRelease(mode);
    prv_panel_size(display, &panel_w, &panel_h);
    return dtr_panel_fit(drawn_w, drawn_h, panel_w, panel_h);
}

#else

float dtr_panel_ratio(SDL_Window *window)
{
    (void)window;
    return 1.0f;
}

#endif
