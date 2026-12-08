// The dev runtime's `dev` namespace. Only the editor program has it, so it is
// declared here rather than in the SDK's dithr.d.ts.

type DevLayer = 'ui' | 'content';

/** An asset dev.push copies from the editor into the game. */
type DevAsset = 'sheet' | 'flags' | 'map' | 'sfx' | 'music' | 'palette';

/** Where the host draws the game, in editor pixels, and its scale. */
interface DevGameView {
    x: number;
    y: number;
    w: number;
    h: number;
    /** Physical pixels per game pixel. */
    zoom: number;
}

declare const dev: {
    /**
     * The layer shapes and text are drawn into: 'ui', the interface layer in
     * the editor palette (colour 0 shows the content below), or 'content',
     * the screen in the project's palette. Sprites and tiles always draw into
     * the content layer. Returns the layer now in use.
     */
    layer(name?: DevLayer): DevLayer;
    /** Colours in the project's palette. */
    paletteSize(): number;
    /** Play the project from its files once this frame ends; a game playing restarts. */
    play(): void;
    /** Stop the game once this frame ends, discarding everything it changed. */
    stop(): void;
    /** Whether a game is playing. */
    playing(): boolean;
    /** Whether the game has the keyboard. */
    gameFocused(): boolean;
    /**
     * Reserve the game's panel, in editor pixels. scale 0 fits the panel; n
     * shows exactly n physical pixels per game pixel, cropped to the panel.
     * Returns where the game is drawn, or null when no game is playing.
     */
    gameView(x: number, y: number, w: number, h: number, scale?: number): DevGameView | null;
    /** Copy an edited asset into the game before its next frame. */
    push(kind: DevAsset): void;
};
