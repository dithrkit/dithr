// What a text needs to know of the creature or the thing it is about, to name it. Each language
// makes its own words of these: its articles, its genders and its cases.

export type SpeciesId =
    | 'rat'
    | 'jackal'
    | 'kobold'
    | 'goblin'
    | 'archer'
    | 'ooze'
    | 'cultist'
    | 'blade'
    | 'monkey'
    | 'ogre'
    | 'warden';

/** A creature: "the goblin", or "your goblin" for an ally. */
export interface Being {
    id: SpeciesId;
    ally: boolean;
}

/** What a creature is doing, as the player sees it. */
export type Doing = 'ally' | 'captive' | 'doused' | 'sleep' | 'wander' | 'flee' | 'hunt';

/** What killed the player. */
export type Killer = SpeciesId | 'explosion' | 'fire' | 'gas';

/** How a creature died. A blow on one that did not notice is told apart by whether it slept. */
export type Death = 'hit' | 'asleep' | 'unaware' | 'other' | 'fire' | 'poison' | 'blast';

export type PotionId =
    | 'healing'
    | 'life'
    | 'telepathy'
    | 'haste'
    | 'descent'
    | 'darkness'
    | 'hallucination'
    | 'incineration'
    | 'caustic';

export type ScrollId =
    | 'enchanting'
    | 'identify'
    | 'teleportation'
    | 'mapping'
    | 'recharging'
    | 'aggravate'
    | 'summoning';

export type WeaponId = 'dagger' | 'sword' | 'spear' | 'axe';
export type ArmourId = 'leather' | 'scale' | 'banded';
export type GearId = WeaponId | ArmourId;
export type StaffId = 'firebolt' | 'lightning' | 'slowness';
export type ItemId = PotionId | ScrollId | GearId | StaffId | 'key' | 'ember';

/** The colour of a potion that the player has not found out. */
export type ColourId =
    | 'pink'
    | 'crimson'
    | 'turquoise'
    | 'amber'
    | 'violet'
    | 'murky'
    | 'emerald'
    | 'azure'
    | 'golden';

/** A thing, and what the player knows of it. */
export type Thing =
    /** `colour` is null once the kind is known. */
    | { sort: 'potion'; id: PotionId; count: number; colour: ColourId | null }
    /** `title` is null once the kind is known. */
    | { sort: 'scroll'; id: ScrollId; count: number; title: string | null }
    /** `bonus` is '+1', or '' while it is not known. */
    | { sort: 'gear'; id: GearId; bonus: string }
    | { sort: 'staff'; id: StaffId; charges: string }
    | { sort: 'key'; floor: number }
    | { sort: 'ember' };

export type Effect = 'haste' | 'telepathy' | 'darkness' | 'hallucination';

/** What the walls and the floor are, for whoever points at them. */
export type Ground =
    | 'floor'
    | 'wall'
    | 'door'
    | 'down'
    | 'up'
    | 'exit'
    | 'grass'
    | 'rubble'
    | 'bones'
    | 'ash'
    | 'shallow'
    | 'deep'
    | 'vent'
    | 'vaultFloor'
    | 'vaultDoor'
    | 'altar'
    | 'cage'
    | 'hearth'
    | 'embers';

/** The first letter of a sentence. */
export function capital(text: string): string {
    return text[0].toUpperCase() + text.slice(1);
}

/** More than one of a thing, which only potions and scrolls can be. */
export function isMany(t: Thing): boolean {
    return (t.sort === 'potion' || t.sort === 'scroll') && t.count > 1;
}
