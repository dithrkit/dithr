// A screen of every uikit control in each of its states, for test_editor_ui to
// press and for a picture of the kit. The editor does not draw it: entry.ts
// shows it in place of the editor while `kitScene.on` is set.

import * as kit from "../../packages/editor/src/uikit/index.js";

/** The pen of the editor's tool rail, as a kit icon. */
const PEN: kit.Icon = [
    [8, 1, 2],
    [7, 2, 4],
    [6, 3, 4],
    [5, 4, 4],
    [4, 5, 4],
    [3, 6, 4],
    [2, 7, 4],
    [2, 8, 3],
    [1, 9, 3],
    [1, 10, 2],
];

/** What the scene's controls hold, and what was pressed. */
export const kitScene = {
    on: false,
    presses: [] as string[],
    hear: false,
    scale: 0,
    solid: true,
    all: "mixed" as boolean | "mixed",
    door: false,
    sprite: 64,
    tile: 8,
    low: 1,
    hue: 40,
    power: 3,
};

const X = 16;
const COL2 = 500;

/** A heading over a group, and the rect of a row under it. */
function head(text: string, x: number, y: number): void {
    kit.label(ui.rect(x, y, 300, kit.size.line), text, { kind: "heading" });
}

/** A button as wide as it needs, at `x`; the x after it. */
function btn(id: string, x: number, y: number, label: string, opts: kit.ButtonOpts = {}): number {
    const w = kit.buttonW(label, opts);
    if (kit.button(id, ui.rect(x, y, w, kit.size.ctrl), label, opts).pressed) {
        kitScene.presses.push(id);
    }
    return x + w + kit.size.gap;
}

export function drawKitScene(): void {
    const s = kitScene;
    const h = kit.size.ctrl;
    let x = X;
    let y = 12;

    gfx.rectfill(0, 0, sys.width() - 1, sys.height() - 1, kit.theme.back);
    gfx.rectfill(8, 6, sys.width() - 9, sys.height() - 7, kit.theme.panel);
    kit.begin();

    head("Button", X, y);
    y += 16;
    x = btn("kit:save", x, y, "SAVE ALL", { key: "Ctrl+Shift+S", tip: "Save every file changed" });
    x = btn("kit:follow", x, y, "FOLLOW", { on: true });
    x = btn("kit:off", x, y, "SAVE", { disabled: true, tip: "Nothing to save" });
    x = btn("kit:play", x + 6, y, "PLAY", { kind: "accent", key: "F5", showKey: true });
    x = btn("kit:stop", x, y, "STOP", { kind: "danger" });
    x = btn("kit:clear", x, y, "CLEAR", { icon: PEN });

    y += 26;
    head("Icon button", X, y);
    y += 16;
    x = X;
    for (const [id, opts] of [
        ["kit:pen", {}],
        ["kit:penOn", { on: true }],
        ["kit:penOff", { disabled: true }],
    ] as [string, kit.ButtonOpts][]) {
        const tip = "Left draws L, right draws R";
        const all = { ...opts, icon: PEN, name: "Pen", key: "B", tip };
        if (kit.button(id, ui.rect(x, y, 18, 18), "", all).pressed) s.presses.push(id);
        x += 22;
    }

    y += 30;
    head("Toggle", X, y);
    y += 16;
    s.hear = kit.toggle(
        "kit:hear",
        ui.rect(X, y, kit.buttonW("HEAR NOTES"), h),
        "HEAR NOTES",
        s.hear,
        {
            tip: "Play each note as it is entered",
        },
    ).value;
    kit.toggle("kit:solo", ui.rect(X + 90, y, kit.buttonW("SOLO"), h), "SOLO", false, {
        disabled: true,
    });

    y += 26;
    head("Choice", X, y);
    y += 16;
    {
        const options = ["FIT", "1x", "2x", "3x", "4x"];
        const rect = ui.rect(X, y, kit.choiceW(options), h);
        s.scale = kit.choice("kit:scale", rect, options, s.scale, { name: "Game scale" }).value;
        kit.choice(
            "kit:used",
            ui.rect(X + 160, y, 200, h),
            ["ALL MY PROJECTS", "THIS PROJECT"],
            0,
            {
                disabled: true,
            },
        );
    }

    y += 26;
    head("Check", X, y);
    y += 16;
    s.door = kit.check("kit:door", ui.rect(X, y, kit.checkW("3 door"), h), "3 door", s.door).value;
    s.solid = kit.check(
        "kit:solid",
        ui.rect(X + 70, y, kit.checkW("0 solid"), h),
        "0 solid",
        s.solid,
    ).value;
    {
        const res = kit.check(
            "kit:all",
            ui.rect(X + 150, y, kit.checkW("ALL FLAGS"), h),
            "ALL FLAGS",
            s.all,
        );
        if (res.changed) s.all = res.value;
    }
    kit.check("kit:twelve", ui.rect(X + 250, y, kit.checkW("12"), h), "12", false, {
        disabled: true,
    });

    // The second column
    y = 12;
    head("Stepper", COL2, y);
    y += 16;
    s.sprite = kit.stepper("kit:sprite", ui.rect(COL2, y, kit.stepperW(3), h), s.sprite, {
        min: 0,
        max: 255,
        name: "Sprite",
        tip: "The sprite drawn on",
    }).value;
    s.low = kit.stepper("kit:low", ui.rect(COL2 + 80, y, kit.stepperW(3), h), s.low, {
        min: 1,
        max: 9,
    }).value;
    s.tile = kit.stepper("kit:tile", ui.rect(COL2 + 160, y, kit.stepperW(2, "px"), h), s.tile, {
        min: 4,
        max: 32,
        step: 4,
        unit: "px",
    }).value;
    kit.stepper("kit:stepOff", ui.rect(COL2 + 250, y, kit.stepperW(2), h), 5, {
        min: 0,
        max: 9,
        disabled: true,
    });

    y += 26;
    head("Slider", COL2, y);
    y += 16;
    s.hue = kit.slider("kit:hue", ui.rect(COL2, y, 130, h), s.hue, { min: 0, max: 100 }).value;
    kit.slider("kit:hueOff", ui.rect(COL2 + 150, y, 130, h), 70, {
        min: 0,
        max: 100,
        disabled: true,
    });
    {
        const opts: kit.SliderOpts = { min: 0, max: 6, look: "pips", name: "Power" };
        s.power = kit.slider(
            "kit:power",
            ui.rect(COL2 + 300, y, kit.pipsW(opts), h),
            s.power,
            opts,
        ).value;
    }

    y += 26;
    head("Label", COL2, y);
    y += 16;
    kit.label(ui.rect(COL2, y, 90, h), "lamps left: 3");
    kit.label(ui.rect(COL2 + 96, y, 42, h), "Number", { kind: "dim" });
    kit.label(ui.rect(COL2 + 150, y, 110, h), "Cannot find name", { kind: "error" });
    kit.label(ui.rect(COL2 + 270, y, 140, h), "no sound has this name", { kind: "warning" });
    y += 18;
    kit.label(ui.rect(COL2, y, 90, h), "main.ts:214:19", { kind: "link" });
    kit.label(ui.rect(COL2 + 96, y, 96, h), "2 oil refill station");
    kit.label(ui.rect(COL2 + 210, y, 100, h), "at the right", { align: "right", kind: "dim" });

    kit.end();
}
