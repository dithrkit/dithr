// ─── The keys of cart.json that dithr knows ──────────────────────────────────
//
// Written by packages/sdk/scripts/build-cart-keys.js from the SDK's
// schema/cart.schema.json. Do not edit it: change the schema, and run the script.

/** The keys of each part of cart.json: `''` for the top, then each section. Old names and keys that do nothing now are among them. */
export const CART_KEYS: Record<string, string[]> = {
    '': [
        '$schema',
        'title',
        'author',
        'version',
        'description',
        'id',
        'label',
        'display',
        'timing',
        'sprites',
        'audio',
        'web',
        'editor',
        'input',
        'runtime',
        'code',
        'maps',
        'startMap',
        'fonts',
        'scenes',
        'cartFormat',
        'sealed',
        'buildCommand',
    ],
    display: [
        'width',
        'height',
        'windowWidth',
        'windowHeight',
        'scaleMode',
        'fullscreen',
        'vsync',
        'bootScreen',
        'palette',
        'scale',
        'pauseKey',
    ],
    timing: ['fps', 'ups'],
    sprites: ['sheet', 'flags', 'flagNames', 'tileW', 'tileH', 'sheetW', 'sheetH'],
    audio: ['enabled', 'sfx', 'music', 'channels', 'frequency', 'bufferSize'],
    web: ['shell', 'icon', 'toolbar'],
    editor: ['indent'],
    input: ['mappings', 'default_mappings'],
    runtime: ['memoryLimitMB', 'stackLimitKB'],
};

/** The keys that were renamed, by their old names: dithr still reads them. */
export const OLD_KEYS: string[] = ['audio.channels', 'input.default_mappings'];

/** The keys that dithr no longer reads. */
export const GONE_KEYS: string[] = [
    'display.scale',
    'display.pauseKey',
    'audio.frequency',
    'audio.bufferSize',
    'buildCommand',
];
