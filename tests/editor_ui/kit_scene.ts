// Two screens of every uikit control in each of its states, for
// test_editor_ui to press and for pictures of the kit. The editor does not
// draw them: entry.ts shows one in place of the editor while `kitScene.on` is
// set, the second when `kitScene.page` is 2. Page 3 is a game's menu, which
// the keys and a gamepad move through.

import * as kit from "../../packages/sdk/uikit/index.js";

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

/** The triangle of a game that is playing, as a kit icon. */
const PLAYING: kit.Icon = [
    [3, 2, 2],
    [3, 3, 4],
    [3, 4, 6],
    [3, 5, 7],
    [3, 6, 7],
    [3, 7, 6],
    [3, 8, 4],
    [3, 9, 2],
];

/** The names of the second screen's sounds. */
const SOUNDS = ["step", "door", "lamp_on", "oil_low", "moth", "empty"];

/** The lines of its pane's menu. */
const MORE: kit.MenuItem[] = [
    { label: "Errors", tick: true },
    { label: "Warnings", tick: true },
    { label: "Info", tick: false },
    "line",
    { label: "Uses", key: "Shift+F12" },
    { label: "Delete", disabled: true },
];

/** What the scene's controls hold, and what was pressed. */
export const kitScene = {
    on: false,
    page: 1,
    // The second screen
    name: "lamp_on",
    path: "web/shel.html",
    find: "",
    sound: 19,
    opened: -1,
    moved: "",
    top: 1,
    page2: 0,
    file: 0,
    closed: -1,
    foldA: true,
    foldB: false,
    found: 1,
    picked: -1,
    paneButton: "",
    menuAt: -1,
    popup: false,
    flag: "solid",
    asking: false,
    answer: -1,
    logPos: 0,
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

/** The second screen: text field, list, tabs, pane, menu, scroll area, pop-up, question. */
function drawSecond(): void {
    const s = kitScene;
    const h = kit.size.ctrl;

    // A pane with its title, a button, its menu, and a form in it
    const sound = kit.pane("kit:pane", ui.rect(16, 12, 300, 122), "SOUND", {
        buttons: [{ id: "dup", label: "DUPLICATE", tip: "Copy this sound to the next free one" }],
        menu: MORE,
    });
    if (sound.pressed !== null) s.paneButton = sound.pressed;
    if (sound.picked !== null) s.picked = sound.picked;
    {
        const row = (at: number): DithrRect =>
            ui.rect(sound.body.x, sound.body.y + at * 18, sound.body.w, h);
        s.name = kit.textField("kit:name", kit.formRow(row(0), "Name"), s.name, {
            max: 16,
            tip: "The name code plays this sound by",
        }).text;
        s.path = kit.textField("kit:path", kit.formRow(row(1), "Shell"), s.path, {
            invalid: !s.path.startsWith("web/shell"),
        }).text;
        s.find = kit.textField("kit:find", kit.formRow(row(2), "Find"), s.find, {
            hint: "name",
        }).text;
        kit.textField("kit:builtin", kit.formRow(row(3), "Font"), "BUILT-IN", { disabled: true });
        kit.heading(row(4), "WEB");
    }

    // A list: sounds, which can be dragged to another place
    {
        const body = kit.pane("kit:listPane", ui.rect(16, 138, 300, 150), "LIST").body;
        const res = kit.list(
            "kit:sounds",
            body,
            64,
            s.sound,
            (row, rect, state) => {
                const num = String(row).padStart(3, "0");
                const mid = kit.textMid(rect.y, rect.h);
                kit.print(num, rect.x + 3, mid, state.chosen ? kit.theme.text : kit.theme.textDim);
                kit.print(SOUNDS[row % SOUNDS.length], rect.x + 27, mid, kit.theme.text);
            },
            { canMove: true },
        );
        s.sound = res.chosen;
        if (res.opened) s.opened = res.chosen;
        if (res.moved) s.moved = `${res.moved.from}>${res.moved.to}`;
    }

    // Fold rows in a list: headings that open and shut the rows under them
    {
        const body = kit.pane("kit:foldPane", ui.rect(16, 292, 300, 100), "FOLD ROW").body;
        const rows: [string, string, string][] = [["head", "A", ""]];
        if (s.foldA) rows.push(["row", "12,7", "room 1,0"], ["row", "27,7", "room 2,0"]);
        rows.push(["head", "B", ""]);
        if (s.foldB) rows.push(["row", "3,1", "room 0,0"]);
        s.found = kit.list("kit:found", body, rows.length, s.found, (row, rect) => {
            const [what, first, second] = rows[row];
            if (what === "row") {
                kit.label(ui.rect(rect.x + 12, rect.y, 40, rect.h), first, { kind: "link" });
                kit.print(second, rect.x + 60, kit.textMid(rect.y, rect.h), kit.theme.text);
            } else if (first === "A") {
                s.foldA = kit.foldRow("kit:foldA", rect, "world · ground", s.foldA, {
                    kind: "MAP",
                    count: 2,
                }).value;
            } else {
                s.foldB = kit.foldRow("kit:foldB", rect, "cavern · ground", s.foldB, {
                    kind: "MAP",
                    count: 1,
                }).value;
            }
        }).chosen;
    }

    // Tabs: the top bar, the pages of the panel with their counts, files that close
    {
        const body = kit.pane("kit:tabsPane", ui.rect(324, 12, 310, 122), "TABS").body;
        const top: kit.Tab[] = [
            { label: "1:CODE", dot: true, key: "Ctrl+1" },
            { label: "2:SPRITES", key: "Ctrl+2" },
            { label: "3:MAP", key: "Ctrl+3" },
            { label: "6:GAME", mark: PLAYING, key: "Ctrl+6" },
        ];
        const pages: kit.Tab[] = [
            { label: "PROBLEMS", counts: { errors: 2, warnings: 3 } },
            { label: "CONSOLE" },
            { label: "PERFORMANCE" },
        ];
        const files: kit.Tab[] = [
            { label: "main.ts", closes: true },
            { label: "darkness.ts", dot: true, closes: true },
        ];
        s.top = kit.tabs("kit:top", ui.rect(body.x, body.y, body.w, 20), top, s.top).value;
        s.page2 = kit.tabs(
            "kit:pages",
            ui.rect(body.x, body.y + 30, body.w, 18),
            pages,
            s.page2,
        ).value;
        const res = kit.tabs("kit:files", ui.rect(body.x, body.y + 58, body.w, 18), files, s.file);
        s.file = res.value;
        if (res.closed !== null) s.closed = res.closed;
    }

    // A scroll area: lines taller than their room
    {
        const body = kit.pane("kit:scrollPane", ui.rect(324, 138, 310, 100), "SCROLL AREA").body;
        s.logPos = kit.scrollArea("kit:log", body, 20 * kit.size.line, (inner) => {
            for (let line = 0; line < 20; line++) {
                kit.print(
                    `lamps left: ${20 - line}`,
                    inner.x + 3,
                    kit.textMid(inner.y + line * kit.size.line, kit.size.line),
                    kit.theme.text,
                );
            }
        }).pos;
    }

    // A menu by itself, and the buttons that open the pop-up and the question
    {
        const body = kit.pane(
            "kit:overPane",
            ui.rect(324, 242, 310, 150),
            "MENU, POP-UP, QUESTION",
        ).body;
        const res = kit.menuButton("kit:filter", ui.rect(body.x, body.y, 58, h), "FILTER", MORE, {
            tip: "Which messages show",
        });
        if (res.picked !== null) s.menuAt = res.picked;
        if (kit.button("kit:flags", ui.rect(body.x + 66, body.y, 82, h), "FLAG NAMES").pressed) {
            s.popup = true;
        }
        if (
            kit.button("kit:clearAsk", ui.rect(body.x + 156, body.y, 46, h), "CLEAR", {
                kind: "danger",
            }).pressed
        ) {
            s.asking = true;
            s.answer = -1;
        }
    }

    // Empty states: the line a pane shows when it has nothing to show
    {
        const one = kit.pane("kit:empty1", ui.rect(642, 12, 302, 122), "3:MAP").body;
        const two = kit.pane("kit:empty2", ui.rect(642, 138, 302, 126), "6:GAME").body;
        const three = kit.pane("kit:empty3", ui.rect(642, 268, 302, 124), "PANEL · PROBLEMS").body;
        if (
            kit.emptyState("kit:newMap", one, "This project has no map", { button: "+ NEW" })
                .pressed
        ) {
            s.presses.push("kit:newMap");
        }
        if (
            kit.emptyState("kit:problems", two, "Not started: 2 errors", {
                tone: "error",
                detail: "main.ts:214:19 TS2345 Argument of type 'string' is not assignable",
                button: "SHOW PROBLEMS",
            }).pressed
        ) {
            s.presses.push("kit:problems");
        }
        kit.emptyState("kit:none", three, "No problems", {
            tone: "good",
            detail: "errors and warnings from every tab show here",
        });
    }

    // The pop-up and the question are called last: they lie over the rest
    if (s.popup) {
        const res = kit.popup("kit:pop", "FLAG NAMES", 220, 76, (body) => {
            const row = ui.rect(body.x, body.y + 2, body.w, h);
            kit.label(ui.rect(row.x, row.y, 12, h), "0", { kind: "dim" });
            s.flag = kit.textField("kit:flag", ui.rect(row.x + 16, row.y, row.w - 16, h), s.flag, {
                max: 12,
            }).text;
            const okW = kit.buttonW("OK");
            const okX = body.x + body.w - okW;
            if (
                kit.button("kit:popOk", ui.rect(okX, body.y + body.h - h, okW, h), "OK", {
                    kind: "accent",
                }).pressed
            ) {
                s.popup = false;
            }
        });
        if (res.closed) s.popup = false;
    }
    if (s.asking) {
        const res = kit.ask("kit:ask", "Clear sound 019? Patterns 000 and 002 play it.", [
            "CANCEL",
            { label: "CLEAR", kind: "danger" },
        ]);
        if (res !== null) {
            s.answer = res;
            s.asking = false;
        }
    }
}

/** A menu as a game has it: begin({ nav: true }) moves the focus through it. */
function drawMenu(): void {
    const s = kitScene;
    const row = (at: number): DithrRect => ui.rect(20, 20 + at * 20, 120, kit.size.ctrl);

    kit.begin({ nav: true });
    if (kit.back()) s.presses.push("back");
    if (kit.button("nav:play", row(0), "PLAY").pressed) s.presses.push("nav:play");
    s.power = kit.slider("nav:sound", row(1), s.power, { min: 0, max: 6, look: "pips" }).value;
    s.name = kit.textField("nav:name", row(2), s.name).text;
    if (kit.button("nav:quit", row(3), "QUIT").pressed) s.asking = true;
    if (s.asking) {
        const answer = kit.ask("nav:ask", "Quit?", ["NO", "YES"]);
        if (answer !== null) {
            s.presses.push(`answer ${answer}`);
            s.asking = false;
        }
    }
    kit.end();
}

export function drawKitScene(): void {
    const s = kitScene;
    const h = kit.size.ctrl;
    let x = X;
    let y = 12;

    gfx.rectfill(0, 0, sys.width() - 1, sys.height() - 1, kit.theme.back);
    if (s.page === 3) {
        drawMenu();
        return;
    }
    if (s.page === 2) {
        kit.begin();
        drawSecond();
        kit.end();
        return;
    }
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
