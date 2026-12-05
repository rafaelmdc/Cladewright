# Large scopes

A complete pack ships its playable species and lineages as one versioned
asset. Large scopes such as Arthropoda can use hybrid delivery. The browser
downloads a smaller starting pack and fetches other lineages when needed.

## Starting pack

A hybrid build bundles species selected using English Wikipedia pageviews
and includes the complete backbone down to the configured frontier rank.
The build keeps the remaining species and aliases in the relational mirror.
The client can add a new lineage to the tree at the point where it meets the
bundled backbone. See [Asset format](game-asset-format.md) for the contract.

## Resolving guesses

1. The browser checks the bundled aliases.
2. On a miss, the browser checks each applicable pack's membership filter.
   A definite miss can stop locally. A possible match can proceed.
3. The browser calls the versioned `/resolve-name/` endpoint for the exact
   normalized name. If it finds a lineage, the browser adds it to the
   in-memory asset, then places and scores the guess.
4. The browser caches negative results to avoid repeating failed lookups.
   Suggestions use a separate debounced search path.

Mixed packs retain their own membership filters and versions. See
[Game configuration](../gameplay/lobby-and-config.md#name-collisions) for tie-breaking.

## Building a large pack

Use the notable-coverage, size and frontier options in
[Pipeline jobs](pipeline-jobs.md#2-huge-scopes-hybrid-delivery). That guide
also covers preparing the local Wikipedia pageview database.
