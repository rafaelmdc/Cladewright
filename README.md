# ![Cladewright](docs/media/cladewright-banner.svg)

Name animals and build their tree of life as you play. In Time Attack, each new
name adds a species or group where it belongs. Find enough members of a branch
and you'll get a hint showing how many are still hidden.

[Play Cladewright](https://cladewright.duarte-correia.pt) · [Run locally](docs/engineering/development.md) · [Read the docs](docs/README.md)

![Time Attack demo. The player adds Birds to the Mammals pack and opens the polar bear species card. The clip speeds up as the tree grows, then shows peregrine falcon land as the 24th animal.](docs/media/time-attack.gif)

<sub>Polar bear photo by Alan Wilson ([Wikimedia Commons](https://commons.wikimedia.org/wiki/File:Polar_Bear_-_Alaska_%28cropped%29.jpg), [CC BY-SA 3.0](https://creativecommons.org/licenses/by-sa/3.0/)). Species summary from [Wikipedia](https://en.wikipedia.org/wiki/Polar_bear) ([CC BY-SA 4.0](https://creativecommons.org/licenses/by-sa/4.0/)).</sub>

## Two ways to play

- **Time Attack** — name as many animals as you can before the clock runs out.
  Pick a group or mix several, play with common or scientific names, or try
  the shared daily challenge.
- **Clade Clash** — pick which of two animals is more closely related to a
  specimen. The reveal draws the relationship so you can see why. Play against
  a bot or another player.

## How the tree grows

The game draws the branches that connect the animals you've named. Add a polar
bear after a lion and a brown bear, and you can see the two bears meet at
*Ursus*. In the bundled sample, the cats branch shows `1 hidden` after you
name the lion. You can inspect a species or group from the tree as you play.
[View the static tree diagram](docs/media/guess-tree.svg).

Cladewright builds its game data from the Catalogue of Life and uses
[Braidworks](https://github.com/rafaelmdc/braidworks) to add common names.
The browser places guesses and updates the tree using precomputed lineages.
Smaller groups load as complete packs. For larger groups, the browser starts
with a smaller pack and fetches additional lineages as needed.
[Architecture](docs/engineering/architecture.md) · [Data pipeline](docs/data/data-pipeline.md)

## Try it locally

With Node.js 20 or newer, run these commands from the repository root.

```bash
cd frontend
npm ci
npm run dev
```

Open [localhost:5173](http://localhost:5173) and try Time Attack with the
bundled sample. The [development guide](docs/engineering/development.md) covers the
Django, PostgreSQL, and asset setup for the full app.
