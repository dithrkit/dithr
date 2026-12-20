/**
 * \file            panel.h
 * \brief           The physical pixels of the display a window is on
 */

#ifndef DTR_PANEL_H
#define DTR_PANEL_H

#include "console.h"

/**
 * \brief           Panel pixels per window pixel, where the system scales the
 *                  whole picture down to the display's panel
 *
 * macOS does at any display size but the panel's own: at "More Space" a
 * MacBook Pro draws 3600 pixels across, and shrinks them to the 3024 its panel
 * has. No other system does, so elsewhere this is 1.
 *
 * \return          Below 1 where the picture is shrunk, or 1 where it is not or
 *                  that cannot be told
 */
float dtr_panel_ratio(SDL_Window *window);

/**
 * \brief           Panel pixels per drawn pixel for a picture shown as wide as the panel
 *
 * A picture of another shape than the panel's is shown with bars, or stretched:
 * where its pixels land is then not known. One a little less tall is the size
 * that leaves a MacBook's camera housing out, and is shown below it.
 *
 * \return          Below 1 for a picture larger than the panel and of its shape, or 1
 */
float dtr_panel_fit(int32_t drawn_w, int32_t drawn_h, int32_t panel_w, int32_t panel_h);

#endif /* DTR_PANEL_H */
