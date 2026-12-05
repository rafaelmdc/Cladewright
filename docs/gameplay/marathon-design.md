# Time Attack

Choose a pack in the lobby and name as many organisms as you can before the
clock runs out. Each accepted name goes on the tree along its lineage.
The clock starts with the first placement.

## Reward tiers

- **New lineage** earns a point and adds time. Opening a distant branch can
  earn a larger time bonus.
- **Refinement** earns a smaller reward when you name a more specific member
  of a group you already placed.
- **Duplicate or ancestor** earns no reward. Names that fail to resolve
  leave the tree unchanged.

The browser updates the score during play. The server validates the
transcript when you submit it. See [Games and scores](games-model.md).

## The "N remaining" mechanic

This is the heart of Marathon and the thing the whole design protects.

Every internal node knows `pool_count` — how many *playable-pool* species sit
beneath it (precomputed; see [`game-asset-format.md`](../data/game-asset-format.md)). As
you name tips, the client increments `found_count` along each tip's lineage. A
branch shows a **hidden label** — e.g. `2 hidden` — when:

```
remaining = pool_count - found_count
show label  ⇔  remaining <= HIDDEN_LABEL_MAX  AND  found_count >= 1
```

So: list a few bears and the *Ursidae* branch starts whispering `2 hidden` — a
carrot to go find them. The label is **count only, never a name**. (It is a mild,
intentional spoiler: it admits the hidden ones *exist*. That's the hint. The
threshold is therefore a difficulty knob as much as an anti-clutter knob.)

### Why this doesn't clutter

Three rules, layered, keep labels to the live frontier:

1. **Induced tree only.** The canvas draws just the minimal subtree connecting
   named tips through their MRCAs — never the full backbone. The 400-tip flood
   never happens.
2. **Threshold gating.** Near the root, `remaining` is huge → nothing shows. A
   label can only appear once a clade is *nearly complete* (`<= HIDDEN_LABEL_MAX`)
   **and** already entered (`found_count >= 1`). Labels live only where you're
   close to finishing something.
3. **Deepest-branch placement + roll-up.** Show the count on the **deepest single
   branch** that captures the remaining set; if several nested clades qualify, the
   parent rolls them up into one label. Zoom or hover to expand into the sub-clade
   breakdown. No stacking five labels on one fork.

See [Performance](../engineering/performance.md#n-remaining-without-a-tree-walk) for
counter updates and [Data pipeline](../data/data-pipeline.md) for how a pack
defines the pool.

## Name resolution

The client normalizes the guess and checks the alias index. Scientific
difficulty requires the canonical scientific name. In a mixed pack, local
matches from the smaller pack take precedence. Within a pack, the resolver
prefers canonical names, then the more specific taxon, then popularity.
A stable ID breaks remaining ties.

Large packs can look up an unresolved name through the API. See
[Large scopes](../data/huge-scope-hybrid.md) for that path and
[Game configuration](lobby-and-config.md#name-collisions) for mixed packs.

## Layout stability

The single biggest UX risk. A radial layout reflows **globally** when a node is
added; if branches teleport, the game feels broken. Non-negotiable mitigations,
designed in from the first TreeRenderer commit:

- **Animate every position change** (Framer Motion / d3 transitions). Nodes glide
  to new positions; they never jump.
- **Anchor the focus.** Keep the player's current/just-grown clade stable on
  screen and let distant branches absorb the reflow, so they don't lose their place
  mid-type.
- **Densify with zoom.** As a clade fills, let the player zoom in; the layout gains
  room locally instead of cramming. "Fit" button to recenter.

## Mobile

Radial tree + pan/zoom + a persistent text input is tight on a phone. Treat mobile
as a primary target, not an afterthought: HUD input pinned above the keyboard,
generous touch targets on nodes, pinch-zoom, and labels that stay legible at small
scale (lean on the silhouette style ② if "?" + count gets cramped).
