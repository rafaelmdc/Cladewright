// Declarative, per-game settings schema — the single description the lobby (and the in-game
// gear, for the visual subset) render from, instead of hardcoding controls. A new game ships
// its schema here; no bespoke UI. Score-easing settings resolve to a multiplier server-side
// (apps/scores/multipliers.py, mirrored in lib/game/multipliers.ts for the lobby preview).
// See docs/gameplay/lobby-and-config.md.

import type { GameSettings } from "./settings";

export type SettingKind = "toggle" | "slider" | "segmented";

export interface SettingField {
  key: keyof GameSettings;
  kind: SettingKind;
  label: string;
  hint?: string;
  group: string; // section header in the panel / lobby
  /** Visual-only — stays reachable in the in-game gear and never affects score/rank. */
  visual?: boolean;
  // slider
  min?: number;
  max?: number;
  step?: number;
  unit?: string;
  // segmented
  options?: { value: string; label: string }[];
  /** Greyed out when true — e.g. time dials under infinite time. */
  disabledWhen?: (s: GameSettings) => boolean;
}

const underInfiniteTime = (s: GameSettings) => s.infiniteTime;

/** Time Attack (marathon) player controls, grouped as they appear in the panel / lobby. */
const MARATHON_FIELDS: SettingField[] = [
  { key: "treeLayout", kind: "segmented", label: "Tree layout", group: "Visual", visual: true,
    options: [{ value: "radial", label: "Radial" }, { value: "rectangular", label: "Phylogram" }] },
  { key: "showScientific", kind: "toggle", label: "Scientific names", group: "Visual", visual: true,
    hint: "Show the binomial under each species' common name." },
  { key: "fallingLeaves", kind: "toggle", label: "Falling leaves", group: "Visual", visual: true,
    hint: "Ambient leaves behind the board, flung about by combo explosions." },
  { key: "flashFadeSeconds", kind: "slider", label: "Notification fade", group: "Visual", visual: true,
    unit: "s", min: 0.5, max: 5, step: 0.5,
    hint: "How long a '+seconds' / 'no match' card lingers before fading." },

  { key: "extantOnly", kind: "toggle", label: "Living species only", group: "Pool",
    hint: "Exclude extinct species. Few are flagged extinct in the source data, so limited effect for now." },

  { key: "infiniteTime", kind: "toggle", label: "Infinite time", group: "Time",
    hint: "Free play — the clock never runs out." },
  { key: "startSeconds", kind: "slider", label: "Start time", group: "Time",
    unit: "s", min: 10, max: 300, step: 5, disabledWhen: underInfiniteTime },

  { key: "timePerNew", kind: "slider", label: "New placement (base)", group: "Time per organism",
    unit: "s", min: 0, max: 30, step: 1, disabledWhen: underInfiniteTime },
  { key: "noveltyBonus", kind: "slider", label: "Novelty bonus (max)", group: "Time per organism",
    unit: "s", min: 0, max: 30, step: 1, disabledWhen: underInfiniteTime,
    hint: "Extra time for opening a brand-new branch." },
  { key: "timePerRefinement", kind: "slider", label: "Refinement", group: "Time per organism",
    unit: "s", min: 0, max: 15, step: 1, disabledWhen: underInfiniteTime,
    hint: "Naming a species under a clade you already have." },

  { key: "comboWindowSeconds", kind: "slider", label: "Combo window", group: "Combos",
    unit: "s", min: 2, max: 12, step: 0.5, disabledWhen: underInfiniteTime,
    hint: "Max gap between placements to keep a streak alive." },
  { key: "comboTimeMultiplier", kind: "slider", label: "Combo time bonus", group: "Combos",
    unit: "×", min: 0, max: 4, step: 0.5, disabledWhen: underInfiniteTime,
    hint: "Bonus seconds per combo step (× the combo level)." },
];

/** Per game-mode. A new game adds its entry; the lobby renders whatever's here. */
export const SETTINGS_SCHEMA: Record<string, SettingField[]> = {
  marathon_free: MARATHON_FIELDS,
  marathon_daily: MARATHON_FIELDS,
  // Clade Clash (#36). Round count/timer are fixed for now (see CladeClash.tsx); the one dial
  // is which name(s) a specimen shows. It is deliberately NOT `visual: true` — "Scientific
  // only" is a harder game, not a display preference, so the lobby owns it and it's frozen
  // for the run. (Round cap / timer could graduate into fields here later.)
  clash_solo: [
    { key: "nameLens", kind: "segmented", label: "Names", group: "Play",
      hint: "Scientific only is the hard mode — no common name to fall back on.",
      options: [
        { value: "common", label: "Common" },
        { value: "both", label: "Both" },
        { value: "scientific", label: "Scientific" },
      ] },
  ],
};

export function schemaFor(mode: string): SettingField[] {
  return SETTINGS_SCHEMA[mode] ?? SETTINGS_SCHEMA.marathon_free;
}

/** Games where the lobby asks WHO you're playing against, and where Start sends you.
 *
 *  Clade Clash is ONE game with several ways to play (see docs/gameplay/clade-clash-design.md) — the
 *  opponent is a lobby choice, NOT a second game mode. Adding a mode row per way to play is
 *  what put two Clade Clash cards on the Hub; scores migration 0029 undid that.
 *
 *  `route` is where Start navigates for that choice; the encoded config rides along, so the
 *  target inherits the packs picked in the lobby.
 *
 *  Versus used to be restricted to ONE pack, because the matchmaking queue keys on the scope
 *  string and nothing merged pools server-side. Both are fixed (#147): a mix is a sorted,
 *  '+'-joined key that the server canonicalises and loads as one merged pool, so a duel can
 *  run on "All Vertebrates" exactly as a Time Attack run can. Two players still only pair on
 *  the SAME mix — which is the point, not a limitation. */
export interface OpponentChoice {
  value: "bot" | "player";
  label: string;
  hint: string;
  route: string;
}

export const OPPONENTS: Record<string, OpponentChoice[]> = {
  clash_solo: [
    { value: "bot", label: "🤖 Bot", hint: "instant · unranked", route: "/clash" },
    { value: "player", label: "⚔ Player", hint: "ranked · needs an account", route: "/clash/versus" },
  ],
};

export function opponentsFor(mode: string): OpponentChoice[] {
  return OPPONENTS[mode] ?? [];
}

/** Visual-only fields (the in-game gear keeps these) vs gameplay fields (the lobby owns).
 *  `hidden` (the active modifiers' hidden set, see lib/game/multipliers.ts#modifierEffects)
 *  drops dials a modifier has made irrelevant. */
export function visualFields(mode: string, hidden?: Set<keyof GameSettings>): SettingField[] {
  return schemaFor(mode).filter((f) => f.visual && !hidden?.has(f.key));
}
export function gameplayFields(mode: string, hidden?: Set<keyof GameSettings>): SettingField[] {
  return schemaFor(mode).filter((f) => !f.visual && !hidden?.has(f.key));
}
