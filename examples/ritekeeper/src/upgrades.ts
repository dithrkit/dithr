// The upgrades: what each level of them gives, which the keeper has, and which are offered.
//
// The weapons read their own level here, and all of them what the charms add. What the cards say is in
// src/text.

import { heal } from './keeper';
import { text } from './lang';
import {
    ICON_BELL,
    ICON_BOOTS,
    ICON_EMBERS,
    ICON_FLINT,
    ICON_HEAL,
    ICON_HEARTWOOD,
    ICON_LANTERN,
    ICON_LENS,
    ICON_LODESTONE,
    ICON_OIL,
    ICON_THORNS,
    ICON_WICK,
    ICON_WISPS,
} from './sheet';

export type UpgradeId =
    | 'lantern'
    | 'embers'
    | 'wisps'
    | 'thorns'
    | 'bell'
    | 'oil'
    | 'flint'
    | 'wick'
    | 'lens'
    | 'boots'
    | 'heartwood'
    | 'lodestone';

interface Upgrade {
    icon: number;
    /** A weapon, or else a charm. */
    weapon: boolean;
}

/** How many levels a weapon has, without the golden one, and how many a charm. */
const WEAPON_LEVELS = 5;
const CHARM_LEVELS = 3;

/** What each level of a charm adds: a share, but for the heartwood, which adds health. */
const FLINT = 0.15;
const WICK = 0.1;
const LENS = 0.15;
const BOOTS = 0.08;
const LODESTONE = 0.4;
const HEARTWOOD = 20;
/** What each blessing adds to the damage, as a share, and how much it heals. */
const BLESSING = 0.1;
const BLESSING_HEALS = 40;

export const UPGRADES: Record<UpgradeId, Upgrade> = {
    lantern: { icon: ICON_LANTERN, weapon: true },
    embers: { icon: ICON_EMBERS, weapon: true },
    wisps: { icon: ICON_WISPS, weapon: true },
    thorns: { icon: ICON_THORNS, weapon: true },
    bell: { icon: ICON_BELL, weapon: true },
    oil: { icon: ICON_OIL, weapon: true },
    flint: { icon: ICON_FLINT, weapon: false },
    wick: { icon: ICON_WICK, weapon: false },
    lens: { icon: ICON_LENS, weapon: false },
    boots: { icon: ICON_BOOTS, weapon: false },
    heartwood: { icon: ICON_HEARTWOOD, weapon: false },
    lodestone: { icon: ICON_LODESTONE, weapon: false },
};
const ALL = Object.keys(UPGRADES) as UpgradeId[];

/** How many weapons the keeper can have, and how many charms. */
export const SLOTS = 4;
/** How many upgrades are offered at once. */
const OFFERS = 3;
/** How much more often one comes up that the keeper has already. */
const OWNED_WEIGHT = 2;
const HEALS = 20;

/** What the keeper has, in the order it was taken, and the level of each. */
export let owned: UpgradeId[] = [];
let levels: Partial<Record<UpgradeId, number>> = {};
let blessings = 0;

export function resetUpgrades(): void {
    owned = [];
    levels = {};
    blessings = 0;
    take('lantern');
}

/** The level of an upgrade, or 0 when the keeper doesn't have it. */
export function levelOf(id: UpgradeId): number {
    return levels[id] ?? 0;
}

/** The most levels of an upgrade. A golden weapon has one more. */
export function mostOf(id: UpgradeId): number {
    return UPGRADES[id].weapon ? WEAPON_LEVELS : CHARM_LEVELS;
}

/** Whether a weapon is golden. */
export function isGolden(id: UpgradeId): boolean {
    return levelOf(id) > mostOf(id);
}

/**
 * An upgrade on offer, or the healing that stands in when too few are left. When the keeper has all they
 * can, their weapons become golden, and then there is always one more blessing.
 */
export type Offer = UpgradeId | 'heal' | 'blessing';

export function take(offer: Offer): void {
    if (offer === 'heal') {
        heal(HEALS);
        return;
    }
    if (offer === 'blessing') {
        blessings++;
        heal(BLESSING_HEALS);
        return;
    }
    if (!owned.includes(offer)) owned.push(offer);
    levels[offer] = levelOf(offer) + 1;
    if (offer === 'heartwood') heal(HEARTWOOD);
}

/** Draw different upgrades that the keeper can take now. */
export function drawOffers(): Offer[] {
    const left = ALL.filter(canTake);
    if (left.length === 0) return drawGolden();
    const offers: Offer[] = [];
    while (offers.length < OFFERS && left.length > 0) {
        const weights = left.map((id) => (levelOf(id) > 0 ? OWNED_WEIGHT : 1));
        let at = math.rnd(weights.reduce((sum, weight) => sum + weight, 0));
        let i = 0;
        while (i < left.length - 1 && at >= weights[i]) {
            at -= weights[i];
            i++;
        }
        offers.push(...left.splice(i, 1));
    }
    if (offers.length < OFFERS) offers.push('heal');
    return offers;
}

/** Draw weapons to make golden. With too few left there is a blessing too. */
function drawGolden(): Offer[] {
    const left = owned.filter((id) => UPGRADES[id].weapon && !isGolden(id));
    const offers: Offer[] = [];
    while (offers.length < OFFERS && left.length > 0) {
        offers.push(...left.splice(math.rndInt(left.length), 1));
    }
    if (offers.length < OFFERS) offers.push('blessing');
    return offers;
}

function canTake(id: UpgradeId): boolean {
    const { weapon } = UPGRADES[id];
    if (levelOf(id) > 0) return levelOf(id) < mostOf(id);
    return owned.filter((mine) => UPGRADES[mine].weapon === weapon).length < SLOTS;
}

/** What a card of an offer says. */
export function describe(offer: Offer): {
    name: string;
    icon: number;
    level: number;
    most: number;
    gives: string;
    golden: boolean;
} {
    const none = { icon: ICON_HEAL, level: 0, most: 0 };
    if (offer === 'heal') {
        return { ...none, name: text.rest, gives: text.heals(HEALS), golden: false };
    }
    if (offer === 'blessing') {
        const gives = text.blesses(BLESSING_HEALS);
        return { ...none, name: text.blessing, gives, golden: true };
    }
    const card = text.cards[offer];
    const level = levelOf(offer) + 1;
    const most = mostOf(offer);
    const golden = level > most;
    // A charm gives the same at each level
    const gives = 'golden' in card ? (golden ? card.golden : card.gives[level - 1]) : card.gives;
    return { name: card.name, icon: UPGRADES[offer].icon, level, most, gives, golden };
}

/** How much more often weapons strike, and how much further they reach. */
export function rateTimes(): number {
    return 1 + WICK * levelOf('wick');
}
export function reachTimes(): number {
    return 1 + LENS * levelOf('lens');
}

/** How much faster the keeper walks, how much more health they have, and how much further they pull orbs in. */
export function speedTimes(): number {
    return 1 + BOOTS * levelOf('boots');
}
export function healthMore(): number {
    return HEARTWOOD * levelOf('heartwood');
}
export function pullTimes(): number {
    return 1 + LODESTONE * levelOf('lodestone');
}

/** The damage of a hit: up to a half more than a weapon's least, and what the charms add. */
export function hitFor(damage: number): number {
    return math.flr(
        (damage + math.rndInt(damage / 2)) * (1 + FLINT * levelOf('flint') + BLESSING * blessings) +
            0.5,
    );
}
