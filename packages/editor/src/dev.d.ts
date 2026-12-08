// The dev runtime's `dev` namespace. Only the editor program has it, so it is
// declared here rather than in the SDK's dithr.d.ts.

type DevLayer = 'ui' | 'content';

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
};
