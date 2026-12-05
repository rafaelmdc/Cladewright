# Cladewright documentation

[Play the game](https://cladewright.duarte-correia.pt) · [Project README](../README.md)

## Start here

- [Development](development.md) gets the sample playing on your machine and
  covers the full local stack.
- [Architecture](architecture.md) explains how the dataset becomes a playable
  tree and where the browser and server split the work.

## Work on the games

| Topic | Guide |
| --- | --- |
| Tree growth, name matching, hints | [Time Attack](marathon-design.md) |
| The relative-picking game and its multiplayer flow | [Clade Clash](clade-clash-design.md) |
| The lobby, modifiers and naming settings | [Game configuration](lobby-and-config.md) |
| The daily, ranking and player records | [Games and scores](games-model.md) |
| Changes to the tree or guess loop | [Performance](performance.md) |

## Work with game data

| Task | Guide |
| --- | --- |
| Understand how a pack is built | [Data pipeline](data-pipeline.md) |
| Change what the pipeline, API and browser exchange | [Asset format](game-asset-format.md) |
| Work on large packs and incremental lookups | [Large scopes](huge-scope-hybrid.md) |
| Rebuild a published pack | [Pipeline jobs](pipeline-jobs.md) |

## Run the service

- [Admin](admin.md) covers game settings, published packs and moderation.
- [Deployment](deployment.md) covers delivery, releases and recovery.

Read [the repository guide](../AGENTS.md) before contributing. Update the
owning document when you change behavior. Use
[GitHub issues](https://github.com/rafaelmdc/Cladewright/issues) to track future
work. The [early wireframes](examples/) and
[large-scope implementation notes](implementation/huge-scope-and-fame.md)
record past design work.
