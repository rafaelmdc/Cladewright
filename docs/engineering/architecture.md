# Architecture

Cladewright uses a ranked taxonomy from the Catalogue of Life. The build
pipeline prepares the playable pool and each species' lineage. The browser
uses those lineages to place Time Attack guesses and draw their relationships.

```mermaid
flowchart LR
    A[Catalogue of Life] --> B[Python build worker]
    B --> C[(PostgreSQL)]
    C --> D[Django API]
    D --> E[React game client]
```

## From taxonomy to game data

The Celery build worker ingests ColDP and uses Braidworks to enrich the data.
It validates the resulting game asset and loads a versioned copy into
PostgreSQL. A relational mirror of that build supports name lookups and score
validation. Read [Data pipeline](../data/data-pipeline.md) for the build steps and
[Asset format](../data/game-asset-format.md) before changing the contract.

## Time Attack in the browser

The client resolves a name, updates counts along its lineage and shows the
subtree that connects the guesses so far. The SVG renderer uses
`d3-hierarchy` for layout and Framer Motion to keep branches readable as
they move. [Time Attack](../gameplay/marathon-design.md) describes the visible rules.
[Performance](performance.md) describes the data structures and hot path.

### Scaling to huge scope

Regular packs ship as a versioned asset. Large packs can ship a smaller
starting asset and use indexed endpoints for additional names and lineages.
The browser adds fetched lineages to the in-memory tree and still applies the
guess and updates the score locally. See
[Large scopes](../data/huge-scope-hybrid.md) for delivery and fallback behavior.

## Server responsibilities

Django serves game data, accounts, daily configuration and leaderboards.
Time Attack renders a score during the run, then the server validates the
transcript before recording a ranked result. The
[games and scores guide](../gameplay/games-model.md) covers ranking and daily rules.

Clade Clash renders the same board for bot practice and realtime versus.
The bot driver grades in the browser. The versus driver receives rounds and
verdicts from a server referee over a WebSocket. See
[Clade Clash](../gameplay/clade-clash-design.md) for the round and match rules.
