# Clade Clash — game design

Choose which of two animals is more closely related to the centre
specimen. After the guess, a cladogram shows the groups the organisms share.
The lobby lets you play against a bot or enter a realtime match. Both use
the same board and pack picker.

## The loop

> One specimen sits in the middle; a candidate neighbour sits on each side, face
> down. Pick the closer relative. In versus, each player locks in — your card
> animates but reads "?" to your opponent — and both flanks flip to reveal when
> **both** lock in *or* the round timer expires.

- **One judgement per round: "is Y or Z the closer relative of X?"** That makes a
  round instant to render and instant to grade — the property everything else leans on.
- **Reveal teaches — so it has to last long enough to read.** The flip shows the answer
  *and the shared clade* — "*Leopard* shares family *Felidae*; *wolf* only shares order
  *Carnivora*" — so a round leaves you knowing something, not just scored. This is *drawn*,
  not described: `RevealClado` sketches the round's topology — always `((specimen, near),
  far)` — with the shared rank named on each join. It was a 10px monospace pill, which is a
  poor showing for the one line that explains the answer.

  It also used to linger **2.2 seconds** (2.5 in versus), which is not enough to read a
  cladogram, two verdicts and the damage before the board changes — the game's one teaching
  moment arrived and left while you were still looking at it (#144). Now **6 seconds**, with
  the wait shown as a draining ring (`RevealCountdown`) and a "next →" skip for anyone
  faster. Solo's timer and the server's `REVEAL_SECONDS` are two clocks for one wait: change
  one and change the other.
- **Every card is a picture with a name under it — so a species that has neither is not
  drawable.** This is the constraint the round generator now enforces, and it fixes two bugs
  that looked unrelated (#145, #146):
  - **Names.** `tip.common` falls back to the binomial, so the "Common" lens silently served
    Latin for the two thirds of a Fish pack with no vernacular — plus Japanese labels and
    synonym binomials the harvest mistook for vernaculars. A real boolean now answers this
    (`has_common`, see [`game-asset-format.md`](../data/game-asset-format.md)), and any lens that
    promises a common name draws only from species that have one.
  - **Pictures.** Nothing ever filtered on art. The doc used to claim fame carried it
    ("famous species are also the ones with photographs") — a proxy, and a leaky one: plenty
    of mid-fame fish have an article, a common name and no photo, which is a card with a
    hatched blank where the animal should be. Builds now bake `has_image`; the client screens
    candidate rounds against Wikipedia in **batches of 50 titles, cached permanently**
    (`lib/wikiImages.ts`), so packs built before the flag are fixed too. A round is drawn as
    one of a batch and the first fully-showable one wins; if none is, an unscreened round
    still plays — a pack with little art should look worse, not stop.

  Coverage is the reason both flags need a *measured* answer rather than a proxy: in the Fish
  pack **29% of species have a picture** and **29% have a real common name**. The versus pool
  applies both server-side (it cannot call Wikipedia mid-draw, so it depends entirely on the
  baked flags), and gives up on them entirely if they'd leave a pack under 8 drawable tips —
  a small badly-covered pack must still deal a round.
- **The draw favours species people know** (`fameBias`, admin-tunable — see
  [`admin.md`](../operations/admin.md)). A uniform draw over a 6,000-species pack mostly produced rounds
  like "Puntilla tuco-tuco vs Furtive tuco-tuco": unanswerable, so a coin flip rather than a
  question. The skew decays across the generator's attempts, so a strong bias can never make
  a pack unplayable — it only changes which end we look at first. **Both ends implement it**:
  solo had it from the start and versus did not, so a duel on a 37,000-species pack drew
  uniformly — the same coin-flip problem, in the ranked mode. `FAME_SKEW` in `cladeClash.ts`
  and `_FAME_SKEW` in `distance.py` must agree, or a duel is a different game from the solo
  practice that taught it to you. The bias is resolved from `GameDefaults` when a match is
  created and then **frozen on the match**: retuning the dial mid-duel would change the game
  under the players, and a match must stay replayable from `(seed, round_num)`.
- **The player chooses which names they see** (`nameLens`: common · both · scientific).
  "Scientific" means scientific *only* — withholding the common name is the whole point of
  it being the harder lens (and the only lens that draws from the whole pack, since it is the
  only one not promising a vernacular). It is a **gameplay** setting, not a visual one:
  lobby-owned, frozen for the run, and carried in the shared config code.
- **You can look closer, but not read your way to the answer.** Hovering a card opens the
  uncropped picture at a readable size (#143) — the card art is ~200px and cropped to 4:3,
  which is enough to say "a brown fish" and not enough to do the recognising the game asks
  for. The Wikipedia lead comes with it, **but only after the reveal**: a species' first
  paragraph is almost always "…is a species of X in the family Y", which is the answer
  verbatim, and showing it mid-round would turn a recognition game into a reading game. The
  panel says so rather than looking broken.
- **Health, not points (GeoGuessr-Duels-style).** Both sides start at `HP_MAX` (100).
  Each round is a **difference model**: only the side whose outcome *differs* from the
  other takes damage — if you pick the closer relative and your opponent doesn't, they
  bleed; if you both get it right (or both wrong) nobody does. First to 0 HP is
  eliminated. Damage **scales with how obvious the round was** — a wide-gap round (genus
  vs class) hits harder than a subtle one — so missing a gimme costs more than missing a
  close call. The exact `damage(gap)` curve is owned by the distance engine (below).
- **Scopes and lobby are Time Attack's — no new scope concept.** A match runs on the
  same packs and the same admin-built pack sets / pre-chosen mixes as
  [`marathon-design.md`](marathon-design.md), picked in the lobby exactly like Marathon
  (reuse asset loading, the scope picker, and the mix/merge pipeline verbatim; lobby =
  Marathon's config panel plus player invites, see
  [`lobby-and-config.md`](lobby-and-config.md)). The round generator simply samples its
  centre + two candidates **from within the chosen scope**.

  **A mix is a first-class scope, in versus too** (#147). Solo always merged packs
  client-side; versus was capped at one pack because the matchmaking queue keys on the scope
  string and nothing merged pools server-side. Both are fixed: a mix is written as its member
  keys **sorted and `+`-joined** (`aves+fish+mammalia`), which is simultaneously the cache
  key, the queue key and what `MatchResult.scope` records. `ClashPool.from_blobs` unions the
  blobs — no remapping needed, because ids come from taxon *names*, so `fam:Felidae` is the
  same id in every pack that holds it, and the shared backbone (`phy:Chordata`) coincides,
  which is exactly what lets a round put a bird against a fish. Loading is **all or nothing**:
  a mix with one member missing its current blob refuses, rather than quietly pairing two
  players on pools that only look alike. Two players still pair only on the *same* mix — the
  right behaviour, and the reason the key must be canonical.
- **A bot opponent** is a first-class feature, not just a demo stub: it powers solo
  practice and lets the full three-card versus flow work before any socket exists.

## One game, one board, several drivers

Clade Clash is ONE game with several ways to play — and it was nevertheless *built* as two,
a client-side page for solo/bot and a websocket page for versus, each carrying its own HUD,
timer, cards, reveal and game-over card. The rules are identical (same health model, same
damage curve, same reveal), so every change had to be made twice, and the two drifted: versus
never got the reveal figure at all, and the fixes in #143–#146 each had to be applied on both
sides. Adding a way to play must not mean adding a board.

So the *difference* is named instead of duplicated:

- **`ClashBoard`** (`components/clash/ClashBoard.tsx`) renders a match. It knows nothing about
  where the match came from — no branch anywhere in it says "if solo".
- **A driver** owns the three things that genuinely differ — who deals the round, who grades
  it, and who the opponent is — and presents one **`MatchView`** (`lib/clash/match.ts`):
  - `useBotMatch(asset, …)` deals + grades locally against the bot (**unranked**),
  - `useClashMatch(pairing)` takes both off the server over a websocket (**ranked**).
- Anything that varies is a **field on the view**, not a branch in the board: `lens` (a solo
  choice; a duel always shows both names, since one player quietly on an easier lens is not a
  fair ranked match), `skipReveal` (absent where the server owns the clock — one player
  skipping would only desync them), `playAgain` (absent where "again" means re-queueing).

The `MatchView.round` is deliberately the **answer-free** projection the server already
produces (`public_round()`): the board is handed the same shape either way and therefore
*cannot* leak what it was never given. The bot driver keeps the answer in a ref that never
reaches React state.

A third way to play — a daily challenge, a replay viewer, a spectator — is a third driver.

**The engine registry is the same idea one level down.** What "closer" means is already
pluggable (below), and both halves now resolve an engine by **id** through a registry:
`ENGINES` in `lib/game/cladeClash.ts` and in `apps/clash/distance.py`. A duel is created with
an `engine_id` and both ends look up the same metric; solo takes `?engine=` as a dev handle
until it graduates into a lobby dial. **Shipping a new metric is one entry in each registry
and nothing else** — but it must be *both*, or you get a metric that works in solo and not in
versus.

## The distance signal

### What the asset gives us

Topology only. Each tip carries its `lineage` (ordered root→parent ancestor node
ids); each node carries a taxonomic `rank` and a `depth`
([`game-asset-format.md`](../data/game-asset-format.md)). There are **no branch lengths and
no sequences** — so anything genetic is *new data*, not a query.

### The metric: a pluggable distance engine

What "closer relative" *means* is deliberately swappable. Phase 0 ships a
`DistanceEngine` seam (`frontend/src/lib/game/cladeClash.ts`) so the metric can change
— shared-clade depth today, nodal edges or genetic divergence later — without touching
the game loop. An engine is four things over the shared `relatedness()` primitive
(`frontend/src/lib/game/distance.ts`):

- `relate(asset, a, b)` — the `Relatedness` of two tips (MRCA index + rank, shared
  ancestor depth, and nodal edge distance), used for grading and the reveal copy.
- `closeness(r)` — a scalar where **bigger = more closely related**, in whatever units
  the engine likes. The generator ranks and gaps candidates on this.
- `minGap` — the minimum closeness gap for a round to count as fair (below).
- `damage(gap)` — health lost for missing a round of that gap, in the engine's own units.

Because `closeness`, `minGap` and `damage` all speak the same units, an engine is
self-consistent and interchangeable. Two ship:

- **`rankDepthEngine` (default).** `closeness = sharedDepth` — rank by how *deep* the
  shared clade is (genus beats family beats order). Topology-only, no branch lengths.
- **`nodalEngine`.** `closeness = −nodal` — fewer edges between the tips = closer. Same
  reveal and game, a different notion of "closer", here to prove the seam is real.

Raw edge-count on a unit-length cladogram is coarse and tie-heavy (the "kind of bad"
about node distance). **The fix is the round generator, not a fancier metric:**

- **Generate for a clear gap.** The near candidate is drawn at maximum `closeness` to
  the centre; the far one must be at least `minGap` less close. The answer is then
  unambiguous by construction, and `gap = closeness(near) − closeness(far)` sizes both
  difficulty and damage.
- **Never ask a coin-flip in ranked play.** If no candidate clears `minGap`, discard the
  centre and redraw (`ATTEMPTS` tries, then the caller falls back).

### Invariants

- **`relatedness()` is a shared primitive.** Nodal distance + MRCA rank, mirrored client
  and server, is exactly the signal the deferred modifiers **#126** (distance-decay)
  and **#127** (vicinity) also need. Built once as standalone infra
  (`frontend/src/lib/game/distance.ts`); all three — and every `DistanceEngine` — consume it.
- **The server is authoritative for the answer.** It computes the correct side from
  `lineage`; the client is never *told* which side is correct (it can *derive* it —
  see Security). This mirrors the run re-score posture in `apps/scores/scoring.py`.

## Realtime architecture (versus)

The app serves HTTP and WebSocket traffic through one ASGI stack. See
[Deployment](../operations/deployment.md) for ingress and service layout.

- **One ASGI stack** — gunicorn with a uvicorn worker (`-k uvicorn.workers.UvicornWorker`,
  see `backend/Dockerfile`) serves HTTP *and* websockets from one image. Django 6 runs the
  sync surface (DRF, admin, allauth) in a threadpool. Chosen over a WSGI/ASGI split for
  maintainability; still *splittable by route later* (same image, two deployments) if
  sockets ever contend with the API.
- **Django Channels + channels-redis.** Websocket consumers live on `/ws/clash/…`
  (`apps/clash/consumers.py`, routed in `apps/clash/routing.py`). A **Redis channel layer**
  (isolated from Celery by a distinct DB index + key prefix) fans out match-room messages, so
  no sticky sessions are needed.
- **Ephemeral match state in Redis** (`apps/clash/store.py`: one JSON blob per match — centre,
  candidates, deadline, lock-ins, round, each side's HP) with a **TTL**, so an abandoned match
  self-expires. **Durable outcome in Postgres** — a `MatchResult` row (`apps/clash/models.py`)
  written at settle, the way finished runs persist.
- **Concurrency.** A live match is a read-modify-write on its Redis state, serialized per
  match by a **combined lock** (`apps/clash/runtime.py`): a process-local `asyncio` lock *and*
  a **Redis distributed lock** (`SET NX`), so two players on *different* pods/workers can't
  interleave a resolve either. One code path is correct from a single pod up to a
  horizontally-scaled ws tier. (The homelab still runs `replicas: 1` + `WEB_CONCURRENCY=1`
  because ~50 players fit one async process easily — but that's now a sizing choice, not a
  correctness constraint. The Redis half auto-disables where the client can't lock, e.g. the
  in-memory test fakes.)

### Invariants

- **The server is the referee.** The ws consumer validates lock-ins, owns the
  countdown, and decides the reveal moment (both-locked *or* deadline). Clients render
  a local timer for feel only.
- **No peer-to-peer.** Players never connect to each other — all traffic is
  server-mediated. Every cross-player effect passes through the referee, where it is
  gradeable and blockable. (This is what makes user isolation achievable; see Security.)

### Match lifecycle

1. **Queue** — a player asks to duel; dropped on a Redis matchmaking queue (or invited
   directly via a room code).
2. **Pair & seed** — two players pop → a match id is minted, first round's state written
   to Redis, both sockets joined to the room group.
3. **Play a round** — lock-ins arrive as ws messages; the consumer records each to Redis
   and echoes only an opaque "opponent locked" (never the pick) to the room.
4. **Reveal** — on both-locked or deadline, the consumer grades against the server-side
   distance, broadcasts the flip + result, and advances the round.
5. **Settle** — after the last round, write `MatchResult` to Postgres; let the Redis
   state expire.

### Scale

Websockets are cheap and payloads tiny. 50 concurrent players ≈ 25 matches ≈ ≤50
sockets → one ASGI pod covers it; k8s replicas + the Redis channel layer give headroom
to hundreds. k8s delta: the existing web Deployment swaps its command to uvicorn workers
and gains Channels; the existing Redis is reused as the channel layer. No new datastore.

## Security model

**Integrity here is not secrecy of the answer — it's plausibility.** The asset ships
every tip's `lineage`, so a modified client can compute the distance itself; the correct
side *cannot* be hidden. Design so that buys nothing ranked: **the server grades, and
only humanly-plausible play ranks.** Extend the existing anti-cheat spine
(`apps/scores/sessions.py` signed tokens, `apps/scores/scoring.py` re-score, the
"humanly-plausible pace" gate on `Run`) — don't invent a new one.

The load-bearing requirements (full audit in #36):

- **Result integrity.** The server is the sole grader: winner = recorded lock-ins ×
  *server-side* distance, anchored to a signed session (reuse the `runs/start` token).
  Never trust a client-reported winner or score.
- **Reaction-time plausibility** is the real anti-cheat: a correct pick faster than human
  reaction (~200–300 ms floor) is the tell. Extend the pace gate to per-round lock-in
  latency. Same class as #114.
- **Bot & solo stay unranked** — a strong bot must not let solo-vs-bot wins feed the human
  ladder. Tag bot/solo matches server-side; keep them off the competitive board.
- **WebSocket surface (Phase 1):** validate the `Origin` header (Channels
  `AllowedHostsOriginValidator`) to stop cross-site socket hijacking; authenticate at
  connect; verify the sender participates in *that* match on **every** frame (per-message
  authz / IDOR) with **random, unguessable match ids**; validate every frame and rate-limit
  messages / cap payload size + sockets per user. (No DRF throttling exists today — add it
  for the matchmaking REST too.)
- **Redis:** TTL on every match key (abandoned matches must not grow Redis unbounded);
  namespace keys (shared with Celery); the pre-reveal answer never rides a channel a client
  receives.
- **ASGI:** no per-request state in module/global scope — a reference leaked across `await`
  can serve one user's data to another; scope consumers strictly to their connection.
- **Data minimization:** reveal payloads carry only what's needed — never the opponent's
  pick before reveal, the correct side before reveal, or PII beyond the public display name.

When code exists, run `/security-review` on the diff — this section is its design-time
counterpart.

## What it reuses

- **Scopes / asset loading / scope picker / mix pipeline** — from Time Attack, unchanged.
- **Lobby + `GameConfig`** — Marathon's config panel plus invites
  ([`lobby-and-config.md`](lobby-and-config.md)).
- **Signed sessions + server re-score + pace gate** — the anti-cheat spine in
  `apps/scores/` (`sessions.py`, `scoring.py`).
- **Mode/leaderboard model** — a game is `(mode × difficulty)`; a new mode is data, not a
  special case ([`games-model.md`](games-model.md)).
