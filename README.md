# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/2lost2bfound/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/2lost2bfound/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

A launch radar for protocols that record no token yet: it reads DefiLlama's sealed protocol snapshot, prices each protocol's hypothetical launch from the multiples its own category already earns, and shows how to farm it before the token exists.

The value model is calibrated from the snapshot, not hand-picked: every token-bearing protocol contributes its market-cap-to-TVL ratio, the median ratio of its category becomes the base multiple (thin categories fall back to the all-token median, every multiple clamped to 0.05-1.20x), and that is adjusted by seven-day growth and by how long the protocol has run without a token. The dashboard states the arithmetic for every row.

## Run it

```sh
node main.ts --input /input/snapshot.json
```

Reads `/input/snapshot.json`, writes `/output/board.json`, `/output/data.js`, the dashboard and the dossier; `MAKEFUN_OUTPUT_DIR` overrides `/output` for local runs. Node 22.18 or later, standard library only.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
