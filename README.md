# token-radar-01

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/zhanliang9087-alt/token-radar-01/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/zhanliang9087-alt/token-radar-01/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar: every protocol DefiLlama tracks that records no token yet, ranked by what its launch would be worth, each with the steps to farm it. The implied value is a comparables model priced off the tokens that already trade: each category's multiple is the median market-cap-to-TVL ratio of its live-token protocols, adjusted by 7-day TVL growth, how long the protocol has run with no token, and how many chains it spans. The board covers all 40 watchlist protocols plus 158 early finds below the floor, and the dashboard shows a detail view per protocol with the model breakdown and farm plan.

## Run it

```sh
mkdir -p out && MAKEFUN_OUTPUT_DIR=out node main.ts --input <snapshot.json>
```

`main.ts` (Node 22, standard library only) reads the sealed snapshot, writes the ranked board to `out/board.json`, the dashboard's data to `out/data.js`, copies `dashboard/` and `screenshots/` to `out/`, and writes `out/dossier.json` with the vendored make.fun library. Open `out/dashboard/index.html` in a browser: it renders with no network.

---

<sub>Entered on [make.fun](https://make.fun/?ref=9kqx2kzd&utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
