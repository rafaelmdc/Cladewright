# Games and scores

The hub shows one card per enabled free-play game and a separate daily
challenge. A game card opens a lobby to choose the pack and settings. Time
Attack and Clade Clash share the pack picker. See
[Game configuration](lobby-and-config.md) for lobby behavior.

| Game | Stored mode | How to play |
| --- | --- | --- |
| Time Attack | `marathon_free` | Name species before time runs out |
| Time Attack daily | `marathon_daily` | Play the shared daily challenge |
| Clade Clash | `clash_solo` | Choose the closer relative in a bot or realtime match |

Clade Clash versus uses its own match and result records. It opens from the
Clade Clash lobby. See [Clade Clash](clade-clash-design.md).

## Time Attack ranking

The Time Attack leaderboard groups results by `(mode, scope, difficulty)`.
A scope can be one pack or a sorted `+`-joined combination such as
`aves+mammalia`. The server validates a ranked run from the guesses and
timing submitted at the end of the run. The server applies a score multiplier
for gameplay settings and modifiers. Read [Game configuration](lobby-and-config.md#score-multipliers)
for the calculation.

## Daily challenge

The server supplies the daily configuration. It checks the date's pin first,
then cycles through the configured rotation. If the rotation is empty, it
uses the served scopes. Players get one daily result per day. Daily play
feeds the global day streak. Free-play runs have their own results and stats.
See [Admin](../operations/admin.md#how-the-daily-resolves) for the controls.
