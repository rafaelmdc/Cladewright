# Game configuration

Open a game from the hub to choose packs and settings. Time Attack offers
common and scientific difficulty. Clade Clash lets you pick an opponent.
The daily uses a server-supplied configuration and opens directly from the
hub.

## What the lobby saves

The lobby encodes a versioned `GameConfig` and passes it to the game in
the `c` query parameter. It carries the selected packs, difficulty,
gameplay settings, modifiers and any opponent choice. The per-game schema
in `frontend/src/lib/game/schema.ts` defines the available settings and
controls. Django's `GameDefaults` supplies the tunable defaults by game.

Visual preferences are separate from gameplay settings. A modifier can
hide settings it makes irrelevant and force values required by its
gameplay effect. The lobby previews those effects and the resulting score
multiplier.

## Score multipliers

Time Attack multiplies the base score by the factors from active modifiers
and gameplay settings. Visual preferences have no score factor. The server
recalculates the multiplier on submission and records the base score,
multiplier and configuration with the run. The browser mirrors the
calculation for the lobby preview.

Modifier definitions can include compatibility rules, hidden settings and
forced values. Implement the gameplay effect before enabling its modifier.
For example, the `no_tree` modifier uses a list of placed names in place
of the cladogram.

## Name collisions

Packs mix freely (blob pools merge; hybrid/remote packs add their tail — see
`lib/asset/load.ts#loadMixed`). A typed name can therefore mean different animals in different
packs. This is **rare**: measured against the live blob packs (amphibia, aves, fish, mammalia,
reptilia — 372,916 distinct names) only **39** vernacular names truly collide (~0.02%, ≈1 in
5,000) — all fish-vs-something homonyms like `wolf`, `robin`, `monkey`, `panda`, `hammerhead`,
`hedgehog`, `spoonbill`, `echidna`. Scientific names never collide (binomials/genera are unique).

**The rule: when a name resolves to candidates from more than one pack, the SMALLEST pack
(fewest tips) wins.** The smaller pack is the more specialised, intentional choice, so in a
`fish` (37k) + `mammalia` (6k) mix, `wolf` → the mammal, not the pike. Ties in size fall through
to the existing tie-break (primary-name match → most-specific → fame → id). The rule is applied
*before* those, so it is the dominant cross-pack discriminator.

Implemented identically in both delivery paths so behaviour never depends on how a pack ships:
- **Local (merged blobs / notable subsets)** — `lib/asset/load.ts` builds `InternedAsset.packSize`
  (target id → smallest containing pack's tip count); `lib/game/resolve.ts` step 0 keeps only the
  smallest-pack candidates, then settles within that pack.
- **Tail (hybrid/remote `/resolve`)** — `lib/game/resolveTarget.ts` sorts the tail components by
  size ascending and takes the first hit, so the smaller pack is consulted first.

Single-pack play has no overlap, so `packSize` is unset and the rule is a no-op there.

*Known bound:* if a small pack's meaning lives only in its streamed **tail** (not its notable
blob) while a big pack ships the name in its blob, the big-pack blob hit is returned before any
tail is consulted. This is a sub-sliver of the already-0.02% case and is accepted rather than
defeating the "resolve locally first" performance design.
