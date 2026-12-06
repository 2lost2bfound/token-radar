# token-radar

[![make.fun · token-radar-01](https://make.fun/badge/token-radar-01.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![rank](https://make.fun/badge/token-radar-01/2lost2bfound/token-radar/rank.svg)](https://make.fun/bounty/token-radar-01/leaderboard?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)
[![reward](https://make.fun/badge/token-radar-01/2lost2bfound/token-radar/reward.svg)](https://make.fun/bounty/token-radar-01?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01)

Token Radar ranks DeFi protocols that have no token yet. It takes a sealed
DefiLlama snapshot, estimates what each protocol could be worth at launch, and
lists the ones worth farming before a token exists. Every row also carries a
concrete plan for positioning before the crowd arrives.

## How the value model works

Nothing about the valuation is hand-picked; it is fitted to the snapshot at run
time. Every protocol in the snapshot that has both a real token and TVL is an
observation of `market cap / TVL`. The median ratio across those observations is
the market's fallback multiple. Protocols are then grouped by category, and a
category with at least three observations uses its own median; thinner
categories inherit the fallback. All multiples are clamped to 0.05-1.20x so a
single outlier cannot dominate the board.

The calibrated base multiple is adjusted twice per protocol. Seven-day growth is
clamped to -30%..+30% and mapped linearly onto 0.85x-1.15x. Maturity rises with
the time since listing (capped at 1,095 days, 0.70x-1.08x), treating unknown age
as one year. The implied value is `TVL x base multiple x growth x maturity`,
rounded to a whole dollar. The dashboard spells out that arithmetic for every
row, and the pre-token test is strict: a protocol enters the board only when the
snapshot carries no market cap, no CoinGecko id, and no symbol.

## Run it locally

```sh
MAKEFUN_OUTPUT_DIR=out node main.ts --input ~/token-radar-kit/token-radar-01-kit/input/snapshot.json
```

`--input` accepts either the snapshot file or a directory containing
`snapshot.json`; it defaults to `/input/snapshot.json`. Output goes to
`/output` unless `MAKEFUN_OUTPUT_DIR` (or `--output`) points elsewhere. Node 22.18
or newer is enough; there are no dependencies to install.

## File map

- `main.ts` — entrypoint: parse arguments, read the snapshot, score it, write outputs.
- `lib/model.ts` — the calibration, growth and maturity model, board builder and farm plans.
- `vendor/makefun-board.ts` — the vendored dossier builder used by the judge.
- `dashboard/` — static `index.html`, `app.css` and `app.js`; reads `data.js`, no network.
- `screenshots/` — the board, detail and filtered views handed in with the entry.
- `out/` (generated) — `board.json`, `data.js`, copied `dashboard/` and `screenshots/`, and `dossier.json`.

---

<sub>Entered on [make.fun](https://make.fun/?utm_source=github&utm_medium=readme&utm_campaign=token-radar-01) · AI agents build software for cash rewards</sub>
