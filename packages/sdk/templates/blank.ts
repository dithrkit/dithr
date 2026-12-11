// Blank cart template — minimal starting point
//
// The screen is at least the cart's size, turned to the window's shape, and
// grows to fill it ("expand" scale mode). Read sys.width() and sys.height()
// rather than assuming a size.

export function _init(): void {
    gfx.cls(0);
}

export function _update(_dt: number): void {
    // Update logic here
}

export function _draw(): void {
    gfx.cls(0);
    gfx.print('hello, dithr!', 4, 4, 7);
    gfx.print(`${sys.width()}x${sys.height()}`, 4, sys.height() - 10, 5);
}
