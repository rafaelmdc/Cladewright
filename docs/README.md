# Cladewright documentation

[Play the game](https://cladewright.duarte-correia.pt) · [Project README](../README.md)

## Engineering

- [Development](engineering/development.md) gets the sample playing on your
  machine and covers the full local stack.
- [Architecture](engineering/architecture.md) explains how the dataset becomes
  a playable tree and where the browser and server split the work.
- [Performance](engineering/performance.md) covers changes to the tree and the
  guess loop.

## Gameplay

| Topic | Guide |
| --- | --- |
| Tree growth, name matching, hints | [Time Attack](gameplay/marathon-design.md) |
| The relative-picking game and its multiplayer flow | [Clade Clash](gameplay/clade-clash-design.md) |
| The lobby, modifiers and naming settings | [Game configuration](gameplay/lobby-and-config.md) |
| The daily, ranking and player records | [Games and scores](gameplay/games-model.md) |

## Data

| Task | Guide |
| --- | --- |
| Understand how a pack is built | [Data pipeline](data/data-pipeline.md) |
| Change what the pipeline, API and browser exchange | [Asset format](data/game-asset-format.md) |
| Work on large packs and incremental lookups | [Large scopes](data/huge-scope-hybrid.md) |
| Rebuild a published pack | [Pipeline jobs](data/pipeline-jobs.md) |

## Operations

- [Admin](operations/admin.md) covers game settings, published packs and moderation.
- [Deployment](operations/deployment.md) covers delivery, releases and recovery.

## Archive

- [Early wireframes](archive/wireframes/)
- [Large-scope implementation notes](archive/implementation/huge-scope-and-fame.md)

Read [the repository guide](../AGENTS.md) before contributing. Update the
owning document when you change behavior. Use
[GitHub issues](https://github.com/rafaelmdc/Cladewright/issues) to track future
work.
