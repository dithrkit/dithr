const js = require("@eslint/js");
const tseslint = require("typescript-eslint");
const prettierConfig = require("eslint-config-prettier");

module.exports = [
    js.configs.recommended,
    ...tseslint.configs.recommended,
    prettierConfig,
    {
        files: ["src/**/*.ts"],
        languageOptions: {
            ecmaVersion: 2020,
            sourceType: "module",
            globals: {
                cam: "readonly",
                cart: "readonly",
                col: "readonly",
                evt: "readonly",
                gfx: "readonly",
                input: "readonly",
                key: "readonly",
                map: "readonly",
                math: "readonly",
                mouse: "readonly",
                mus: "readonly",
                pad: "readonly",
                particles: "readonly",
                postfx: "readonly",
                sfx: "readonly",
                synth: "readonly",
                sys: "readonly",
                touch: "readonly",
                tween: "readonly",
                ui: "readonly",
            },
        },
        rules: {
            "no-var": "error",
            "prefer-const": "error",
            "prefer-template": "warn",
            camelcase: ["error", { properties: "never" }],
            eqeqeq: ["error", "always"],
            "no-underscore-dangle": "off",
            "no-plusplus": "off",
            "no-bitwise": "off",
            "@typescript-eslint/no-explicit-any": "off",
            "@typescript-eslint/no-unused-vars": [
                "error",
                { varsIgnorePattern: "^_", argsIgnorePattern: "^_" },
            ],
        },
    },
];
