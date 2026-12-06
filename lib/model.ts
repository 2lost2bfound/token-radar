// The token radar's model: one snapshot of the protocol universe in, one ranked board out.
//
// A protocol is pre-token only when its snapshot record carries no token evidence at all. Every protocol
// with both a token and TVL becomes a calibration observation: market cap / TVL. The median of those
// observations, grouped by category, is the base multiple the market already pays that category. Thin
// categories fall back to the all-token median. Every multiple is clamped to a deliberately wide but
// finite band so one noisy market cap cannot dominate the board.

/** The snapshot's protocol entry: exactly the ten fields the sealed input carries. */
export interface SnapshotProtocol {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
}

/** The whole snapshot document. */
export interface Snapshot {
  as_of: string;
  source: string;
  floor_usd: number;
  protocols: SnapshotProtocol[];
  watchlist: string[];
}

/** The factors applied after the category's calibrated base multiple. */
export interface ModelConstants {
  growth_floor: number;
  growth_cap: number;
  growth_min_multiplier: number;
  growth_max_multiplier: number;
  maturity_floor: number;
  maturity_range: number;
  maturity_days: number;
  unknown_age_days: number;
  multiple_floor: number;
  multiple_cap: number;
  minimum_category_sample: number;
}

export const MODEL: ModelConstants = {
  growth_floor: -30,
  growth_cap: 30,
  growth_min_multiplier: 0.85,
  growth_max_multiplier: 1.15,
  maturity_floor: 0.70,
  maturity_range: 0.38,
  maturity_days: 1095,
  unknown_age_days: 365,
  multiple_floor: 0.05,
  multiple_cap: 1.2,
  minimum_category_sample: 3,
};

export const MODEL_VERSION = 'radar-2-calibrated';

/** How many pre-token protocols below the watchlist floor the early radar carries, by TVL. */
export const EARLY_ROWS = 160;

/** How many live-token protocols the Live market view carries, by market cap. */
export const LIVE_ROWS = 24;

/** One category's observed market-cap multiple and how it was chosen. */
export interface CategoryMultiple {
  category: string;
  multiple: number;
  sample_size: number;
  source: 'category' | 'all-token';
}

/** The snapshot's own calibration: all-token fallback plus the category ledger. */
export interface Calibration {
  all_token_median: number;
  sample_size: number;
  multiple_floor: number;
  multiple_cap: number;
  minimum_category_sample: number;
  categories: CategoryMultiple[];
}

/** A farm step: the action, what it costs, and how long it takes. */
export interface FarmStep {
  text: string;
  cost: string;
  time: string;
}

/** One ranked row of board.json. */
export interface BoardRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token';
  age_days: number | null;
  implied_value_usd: number;
  model: {
    base_multiple: number;
    category_sample_size: number;
    multiple_source: 'category' | 'all-token';
    growth_pct: number;
    growth_multiplier: number;
    maturity_multiplier: number;
    age_days: number | null;
  };
  farm_steps: string[];
}

/** The dashboard's row: the same model, with the plan kept structured for its detail view. */
export interface RadarRow {
  rank: number;
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  change_7d: number | null;
  mcap_usd: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'pre-token' | 'already-trading';
  age_days: number | null;
  implied_value_usd: number;
  base_multiple: number;
  category_sample_size: number;
  multiple_source: 'category' | 'all-token';
  growth_pct: number;
  growth_multiplier: number;
  maturity_multiplier: number;
  farm_steps: FarmStep[];
}

/** A live-token protocol: it already trades, so its market cap is a fact, not a model. */
export interface LiveRow {
  slug: string;
  name: string;
  category: string | null;
  chains: string[];
  tvl_usd: number;
  mcap_usd: number | null;
  change_7d: number | null;
  listed_at: string | null;
  gecko_id: string | null;
  symbol: string | null;
  token_status: 'already-trading';
}

/** Everything the dashboard needs: the board, its calibration, the live market and the headline stats. */
export interface RadarData {
  as_of: string;
  source: string;
  floor_usd: number;
  model: ModelConstants;
  model_version: string;
  scanned_size: number;
  pre_token_size: number;
  watchlist_size: number;
  watchlist_covered: number;
  board_size: number;
  early_size: number;
  live_size: number;
  total_implied_value_usd: number;
  calibration: Calibration;
  rows: RadarRow[];
  live: LiveRow[];
}

/** Why the snapshot is not one this model can score. */
export class SnapshotError extends Error {
  constructor(message: string) {
    super(message);
    this.name = 'SnapshotError';
  }
}

const DAY_MS = 86_400_000;

function finite(value: unknown, fallback: number): number {
  return typeof value === 'number' && Number.isFinite(value) ? value : fallback;
}

function median(values: number[]): number | null {
  if (values.length === 0) return null;
  const sorted = values.slice().sort((a, b) => a - b);
  const middle = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[middle - 1]! + sorted[middle]!) / 2 : sorted[middle]!;
}

function categoryName(value: string | null): string {
  return value === null || value === '' ? 'Other' : value;
}

/** A whole day count from `from` to `to`, clamped at zero; null when either date is absent or bad. */
export function ageDays(asOf: string, listedAt: string | null): number | null {
  if (listedAt === null) return null;
  const a = Date.parse(`${asOf}T00:00:00Z`);
  const b = Date.parse(`${listedAt}T00:00:00Z`);
  if (!Number.isFinite(a) || !Number.isFinite(b)) return null;
  return Math.max(0, Math.floor((a - b) / DAY_MS));
}

/** The category medians the snapshot itself supports, with a fallback for thin categories. */
export function calibrate(snapshot: Snapshot, model: ModelConstants = MODEL): Calibration {
  const all: number[] = [];
  const groups = new Map<string, number[]>();
  const categories = new Set<string>();
  for (const p of snapshot.protocols) {
    categories.add(categoryName(p.category));
    if (p.mcap_usd !== null && p.mcap_usd >= 0 && p.tvl_usd > 0) {
      const ratio = p.mcap_usd / p.tvl_usd;
      all.push(ratio);
      const key = categoryName(p.category);
      const list = groups.get(key) ?? [];
      list.push(ratio);
      groups.set(key, list);
    }
  }
  const fallback = Math.min(model.multiple_cap, Math.max(model.multiple_floor, median(all) ?? 0.1));
  const ledger = [...categories].sort((a, b) => a.localeCompare(b)).map((category): CategoryMultiple => {
    const values = groups.get(category) ?? [];
    const observed = values.length >= model.minimum_category_sample ? median(values) : null;
    return {
      category,
      multiple: observed === null ? fallback : Math.min(model.multiple_cap, Math.max(model.multiple_floor, observed)),
      sample_size: values.length,
      source: observed === null ? 'all-token' : 'category',
    };
  });
  return {
    all_token_median: round4(fallback),
    sample_size: all.length,
    multiple_floor: model.multiple_floor,
    multiple_cap: model.multiple_cap,
    minimum_category_sample: model.minimum_category_sample,
    categories: ledger,
  };
}

/** The one category entry a protocol's model uses. */
export function multipleFor(protocol: SnapshotProtocol, calibration: Calibration): CategoryMultiple {
  const key = categoryName(protocol.category);
  const found = calibration.categories.find((c) => c.category === key);
  return found ?? { category: key, multiple: calibration.all_token_median, sample_size: 0, source: 'all-token' };
}

/** The growth, maturity and final implied value one protocol gets under `model` and `baseMultiple`. */
export function impliedValue(
  protocol: SnapshotProtocol,
  asOf: string,
  model: ModelConstants,
  baseMultiple: number = 0.1,
): { implied: number; growthPct: number; growthMult: number; maturityMult: number; age: number | null } {
  const age = ageDays(asOf, protocol.listed_at);
  const rawGrowth = finite(protocol.change_7d, 0);
  const growthPct = Math.min(model.growth_cap, Math.max(model.growth_floor, rawGrowth));
  const span = Math.max(1, model.growth_cap - model.growth_floor);
  const position = (growthPct - model.growth_floor) / span;
  const growthMult = model.growth_min_multiplier + position * (model.growth_max_multiplier - model.growth_min_multiplier);
  const ageForModel = age ?? model.unknown_age_days;
  const maturityMult = model.maturity_floor + (Math.min(Math.max(ageForModel, 0), model.maturity_days) / model.maturity_days) * model.maturity_range;
  const implied = Math.max(1, Math.round(protocol.tvl_usd * baseMultiple * growthMult * maturityMult));
  return { implied, growthPct, growthMult, maturityMult, age };
}

/** DefiLlama's version-marker rule: a name ending in a release is a pool of another protocol. */
const VERSIONED = /\s(V\d+(\.\d+)?|v\d+(\.\d+)?|\d+\.\d+)$/;

/** Whether a protocol's record carries no token evidence at all. */
export function isPreToken(p: SnapshotProtocol): boolean {
  return p.mcap_usd === null && p.gecko_id === null && p.symbol === null;
}

/** Whether a protocol is one the pre-token board may rank. */
export function isRankable(p: SnapshotProtocol): boolean {
  return isPreToken(p) && p.category !== 'CEX' && !VERSIONED.test(p.name);
}

function bySlug(protocols: SnapshotProtocol[]): Map<string, SnapshotProtocol> {
  return new Map(protocols.map((p) => [p.slug, p]));
}

/** The protocols the board ranks, strongest first, with ranks 1..n. */
export function buildBoard(snapshot: Snapshot, model: ModelConstants = MODEL, calibration: Calibration = calibrate(snapshot, model)): BoardRow[] {
  const index = bySlug(snapshot.protocols);
  const chosen = new Map<string, SnapshotProtocol>();
  for (const slug of snapshot.watchlist) {
    const p = index.get(slug);
    if (p !== undefined && isRankable(p)) chosen.set(slug, p);
  }
  const early = snapshot.protocols
    .filter((p) => !chosen.has(p.slug) && isRankable(p) && p.tvl_usd < snapshot.floor_usd)
    .sort((a, b) => b.tvl_usd - a.tvl_usd || (a.slug < b.slug ? -1 : a.slug > b.slug ? 1 : 0))
    .slice(0, EARLY_ROWS);
  for (const p of early) chosen.set(p.slug, p);

  const scored = [...chosen.values()].map((p) => {
    const category = multipleFor(p, calibration);
    const result = impliedValue(p, snapshot.as_of, model, category.multiple);
    return { p, category, ...result };
  });
  scored.sort((a, b) => b.implied - a.implied || (a.p.slug < b.p.slug ? -1 : a.p.slug > b.p.slug ? 1 : 0));
  return scored.map((s, i) => ({
    rank: i + 1,
    slug: s.p.slug,
    name: s.p.name,
    category: s.p.category,
    chains: s.p.chains,
    tvl_usd: s.p.tvl_usd,
    change_7d: s.p.change_7d,
    mcap_usd: s.p.mcap_usd,
    listed_at: s.p.listed_at,
    gecko_id: s.p.gecko_id,
    symbol: s.p.symbol,
    token_status: 'pre-token',
    age_days: s.age,
    implied_value_usd: s.implied,
    model: {
      base_multiple: round4(s.category.multiple),
      category_sample_size: s.category.sample_size,
      multiple_source: s.category.source,
      growth_pct: s.growthPct,
      growth_multiplier: round4(s.growthMult),
      maturity_multiplier: round4(s.maturityMult),
      age_days: s.age,
    },
    farm_steps: farmSteps(s.p, s.age).map(stepText),
  }));
}

const round4 = (n: number): number => Math.round(n * 1e4) / 1e4;

/** A step as one string within the board's 20..600 character contract. */
export function stepText(step: FarmStep): string {
  let s = `${step.text} Cost: ${step.cost}. Time: ${step.time}.`;
  if (s.length > 600) s = `${s.slice(0, 596)}...`;
  if (s.length < 20) s = `${s} Check the protocol's own page before signing.`;
  return s;
}

function chainsFor(p: SnapshotProtocol, limit = 4): string {
  const chains = p.chains.filter((c) => c.length > 0);
  if (chains.length === 0) return 'its main chain';
  const shown = chains.slice(0, limit).join(', ');
  return chains.length > limit ? `${shown} +${chains.length - limit} more` : shown;
}

function chainAt(p: SnapshotProtocol, index = 0): string {
  return p.chains[index] ?? p.chains[0] ?? 'its main chain';
}

function capitalFor(p: SnapshotProtocol): number {
  if (p.tvl_usd >= 5_000_000_000) return 250;
  if (p.tvl_usd >= 1_000_000_000) return 150;
  if (p.tvl_usd >= 100_000_000) return 100;
  return 50;
}

function holdDaysFor(age: number | null): number {
  if (age === null) return 30;
  if (age < 180) return 60;
  if (age < 365) return 45;
  return 30;
}

function assetFor(p: SnapshotProtocol): string {
  const text = `${p.name} ${p.category ?? ''}`.toLowerCase();
  if (text.includes('btc') || text.includes('bitcoin')) return 'BTC';
  if (text.includes('stable') || text.includes('usd')) return "the protocol's stable asset";
  return "the chain's staking asset";
}

function primaryAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `Lend on ${name}: supply $${capital} of USDC on ${chain} and borrow about $${Math.max(10, Math.round(capital * 0.25))} against it.`;
  if (c.includes('dex') || c === 'dexs') return `Provide liquidity on ${name}: add $${capital} to its deepest ${chain} pool, split between USDC and the paired asset.`;
  if (c.includes('restak') || c.includes('lrt')) return `Restake on ${name}: deposit $${capital} of ${assetFor(p)} on ${chain} and keep the liquid receipt token.`;
  if (c.includes('curator') || c.includes('allocator')) return `Curate through ${name}: deposit $${capital} into one of its ${chain} vaults and keep the vault shares in the same wallet.`;
  if (c.includes('perp') || c.includes('derivative') || c.includes('option') || c.includes('synthetic')) return `Trade on ${name}: fund $${capital} of USDC margin on ${chain} and open one small perp or hedge position.`;
  if (c.includes('bridge')) return `Bridge through ${name}: send $${capital} of USDC to ${chain} and use the bridged balance inside the app.`;
  if (c.includes('stak')) return `Stake through ${name}: stake $${capital} of ${assetFor(p)} on ${chain} and keep the staking receipt.`;
  if (c.includes('predict')) return `Trade on ${name}: fund $${capital} on ${chain} and take one small position in a liquid market.`;
  if (c.includes('insurance')) return `Buy cover from ${name}: pay for $${capital} of protection on ${chain} and store the policy.`;
  if (c.includes('rwa')) return `Mint or hold with ${name}: put $${capital} into its yield asset on ${chain} and keep the issuance record.`;
  if (c.includes('stable')) return `Mint through ${name}: deposit $${capital} of collateral on ${chain} and mint the stable asset.`;
  if (c.includes('yield') || c.includes('farm')) return `Farm with ${name}: deposit $${capital} into its main ${chain} vault or pool and keep the receipt token.`;
  if (c.includes('payment')) return `Route through ${name}: send $${capital} of a test payment over ${chain} and keep the receipt.`;
  if (c.includes('chain')) return `Use ${name}: bridge $${capital} onto ${chain} and make one transaction in its own app.`;
  return `Use ${name}: deposit $${capital} of USDC on ${chain} and keep an onchain position open.`;
}

function followupAction(p: SnapshotProtocol, capital: number, chain: string): string {
  const c = (p.category ?? '').toLowerCase();
  const name = p.name;
  if (c.includes('lend') || c.includes('cdp') || c.includes('collateral')) return `On ${name}, repay roughly a third of the borrow before the hold ends, then borrow again once so the wallet shows two clean cycles.`;
  if (c.includes('dex') || c === 'dexs') return `On ${name}, make one small swap through the same ${chain} pool, then add the reward token back to the position.`;
  if (c.includes('restak') || c.includes('lrt')) return `On ${name}, delegate the receipt to a listed operator and make one claim or restake transaction after the first reward epoch.`;
  if (c.includes('curator') || c.includes('allocator')) return `On ${name}, read the curator's latest allocation note, then add a second small deposit to the same ${chain} vault.`;
  if (c.includes('perp') || c.includes('derivative') || c.includes('option') || c.includes('synthetic')) return `On ${name}, close the hedge after a day and reopen a smaller one so both sides of the market are recorded.`;
  if (c.includes('bridge')) return `Bridge back a small amount through ${name} and keep both the outbound and return receipts for ${chain}.`;
  if (c.includes('stak')) return `On ${name}, claim once, restake the reward, and keep the transaction visible in the same wallet.`;
  if (c.includes('predict')) return `On ${name}, add a second position on the other side of the same market, then let both settle before withdrawing.`;
  if (c.includes('insurance')) return `On ${name}, extend the policy once and keep the renewal receipt from ${chain}.`;
  if (c.includes('rwa')) return `With ${name}, request one small redemption or transfer on ${chain} so the full mint-and-exit path is recorded.`;
  if (c.includes('stable')) return `On ${name}, return part of the minted stable asset, then mint again to leave a repeatable ${chain} position.`;
  if (c.includes('yield') || c.includes('farm')) return `On ${name}, harvest once and compound the reward into the same ${chain} position.`;
  return `Return to ${name} on ${chain} after a week and make one second qualifying transaction with a smaller amount.`;
}

/**
 * A protocol's farm plan: seven steps derived from its category, chains, TVL and age. Each step names a
 * concrete cost and duration; no protocol name is special-cased.
 */
export function farmSteps(p: SnapshotProtocol, age: number | null): FarmStep[] {
  const chain = chainAt(p, 0);
  const secondChain = p.chains.length > 1 ? chainAt(p, 1) : chain;
  const chains = chainsFor(p);
  const capital = capitalFor(p);
  const hold = holdDaysFor(age);
  const setupGas = capital >= 150 ? 8 : 4;
  return [
    {
      text: `Open a dedicated farming wallet for ${p.name}, fund it with $${capital} of USDC, and record that the protocol runs on ${chains}.`,
      cost: `under $2 of gas to create and fund the wallet`,
      time: '10 minutes',
    },
    {
      text: primaryAction(p, capital, chain),
      cost: `$${capital} principal plus about $${setupGas} of gas`,
      time: '15 minutes',
    },
    {
      text: followupAction(p, capital, chain),
      cost: `about $${Math.max(2, Math.round(setupGas / 2))} of gas for the second action`,
      time: '10 minutes',
    },
    {
      text: p.chains.length > 1
        ? `Repeat the smallest version on ${secondChain}, while leaving the main ${chain} position untouched.`
        : `Set a calendar check for ${p.name} on ${chain}; rotate the position only if the protocol announces a token or points program.`,
      cost: p.chains.length > 1 ? `$10 to $25 of extra capital plus about $3 of gas` : `no added capital and about $1 of gas`,
      time: p.chains.length > 1 ? '20 minutes' : '5 minutes',
    },
    {
      text: `Hold the ${p.name} position for at least ${hold} days so the activity spans more than one snapshot.`,
      cost: `$${capital} stays locked with market and smart-contract risk`,
      time: `${hold} days`,
    },
    {
      text: `Check ${p.name}'s official rewards page and claim only if the link is published by the protocol itself.`,
      cost: `no protocol fee; reserve $1 to $2 of gas for a claim`,
      time: '10 minutes',
    },
    {
      text: `Log the ${p.name} wallet, ${chain} transactions, costs and dates, then write the exit condition before adding more capital.`,
      cost: `nothing beyond the gas already spent`,
      time: '5 minutes',
    },
  ];
}

/** The live-token protocols, by market cap, marked as already trading. */
export function liveRows(snapshot: Snapshot): LiveRow[] {
  return snapshot.protocols
    .filter((p) => !isPreToken(p) && p.category !== 'CEX')
    .sort((a, b) => (b.mcap_usd ?? 0) - (a.mcap_usd ?? 0) || b.tvl_usd - a.tvl_usd)
    .slice(0, LIVE_ROWS)
    .map((p) => ({
      slug: p.slug,
      name: p.name,
      category: p.category,
      chains: p.chains,
      tvl_usd: p.tvl_usd,
      mcap_usd: p.mcap_usd,
      change_7d: p.change_7d,
      listed_at: p.listed_at,
      gecko_id: p.gecko_id,
      symbol: p.symbol,
      token_status: 'already-trading',
    }));
}

export function radarRow(row: BoardRow): RadarRow {
  return {
    rank: row.rank,
    slug: row.slug,
    name: row.name,
    category: row.category,
    chains: row.chains,
    tvl_usd: row.tvl_usd,
    change_7d: row.change_7d,
    mcap_usd: row.mcap_usd,
    listed_at: row.listed_at,
    gecko_id: row.gecko_id,
    symbol: row.symbol,
    token_status: row.token_status,
    age_days: row.age_days,
    implied_value_usd: row.implied_value_usd,
    base_multiple: row.model.base_multiple,
    category_sample_size: row.model.category_sample_size,
    multiple_source: row.model.multiple_source,
    growth_pct: row.model.growth_pct,
    growth_multiplier: row.model.growth_multiplier,
    maturity_multiplier: row.model.maturity_multiplier,
    farm_steps: farmSteps(
      {
        slug: row.slug,
        name: row.name,
        category: row.category,
        chains: row.chains,
        tvl_usd: row.tvl_usd,
        change_7d: row.change_7d,
        mcap_usd: row.mcap_usd,
        listed_at: row.listed_at,
        gecko_id: row.gecko_id,
        symbol: row.symbol,
      },
      row.age_days,
    ),
  };
}

/** Everything the dashboard renders, from the snapshot. */
export function buildRadar(snapshot: Snapshot, model: ModelConstants = MODEL): { board: BoardRow[]; radar: RadarData } {
  const calibration = calibrate(snapshot, model);
  const board = buildBoard(snapshot, model, calibration);
  const live = liveRows(snapshot);
  const boardSlugs = new Set(board.map((r) => r.slug));
  const radar: RadarData = {
    as_of: snapshot.as_of,
    source: snapshot.source,
    floor_usd: snapshot.floor_usd,
    model,
    model_version: MODEL_VERSION,
    scanned_size: snapshot.protocols.length,
    pre_token_size: snapshot.protocols.filter(isPreToken).length,
    watchlist_size: snapshot.watchlist.length,
    watchlist_covered: snapshot.watchlist.filter((slug) => boardSlugs.has(slug)).length,
    board_size: board.length,
    early_size: board.filter((r) => !snapshot.watchlist.includes(r.slug)).length,
    live_size: live.length,
    total_implied_value_usd: board.reduce((sum, r) => sum + r.implied_value_usd, 0),
    calibration,
    rows: board.map(radarRow),
    live,
  };
  return { board, radar };
}

/** The snapshot out of a file's text, refused unless it is the shape the model scores. */
export function parseSnapshot(text: string): Snapshot {
  let raw: unknown;
  try {
    raw = JSON.parse(text);
  } catch {
    throw new SnapshotError('snapshot.json is not JSON');
  }
  if (typeof raw !== 'object' || raw === null || Array.isArray(raw)) throw new SnapshotError('snapshot.json is not a JSON object');
  const o = raw as Record<string, unknown>;
  if (typeof o.as_of !== 'string' || !/^\d{4}-\d{2}-\d{2}$/.test(o.as_of)) throw new SnapshotError('snapshot.json has no as_of date');
  if (typeof o.source !== 'string') throw new SnapshotError('snapshot.json has no source');
  if (typeof o.floor_usd !== 'number' || !Number.isSafeInteger(o.floor_usd) || o.floor_usd <= 0) throw new SnapshotError('snapshot.json has no floor_usd');
  if (!Array.isArray(o.protocols)) throw new SnapshotError('snapshot.json has no protocols array');
  if (!Array.isArray(o.watchlist) || o.watchlist.some((s) => typeof s !== 'string')) throw new SnapshotError('snapshot.json has no watchlist of slugs');
  const protocols = o.protocols.map((v, i) => {
    if (typeof v !== 'object' || v === null || Array.isArray(v)) throw new SnapshotError(`snapshot.json's protocol ${i} is not an object`);
    const p = v as Record<string, unknown>;
    if (typeof p.slug !== 'string' || typeof p.name !== 'string' || typeof p.tvl_usd !== 'number' || !Number.isFinite(p.tvl_usd)) {
      throw new SnapshotError(`snapshot.json's protocol ${i} lacks a slug, a name or a TVL`);
    }
    return {
      slug: p.slug,
      name: p.name,
      category: typeof p.category === 'string' ? p.category : null,
      chains: Array.isArray(p.chains) ? p.chains.filter((c): c is string => typeof c === 'string') : [],
      tvl_usd: p.tvl_usd,
      change_7d: typeof p.change_7d === 'number' && Number.isFinite(p.change_7d) ? p.change_7d : null,
      mcap_usd: typeof p.mcap_usd === 'number' && Number.isFinite(p.mcap_usd) ? p.mcap_usd : null,
      listed_at: typeof p.listed_at === 'string' ? p.listed_at : null,
      gecko_id: typeof p.gecko_id === 'string' ? p.gecko_id : null,
      symbol: typeof p.symbol === 'string' ? p.symbol : null,
    };
  });
  return {
    as_of: o.as_of,
    source: o.source,
    floor_usd: o.floor_usd,
    protocols,
    watchlist: o.watchlist as string[],
  };
}

/** Why a board is not one the gate will take, or null. */
export function boardIssue(board: BoardRow[], snapshot: Snapshot): string | null {
  const slugs = new Set<string>();
  for (const r of board) {
    if (slugs.has(r.slug)) return `the board repeats slug ${r.slug}`;
    slugs.add(r.slug);
  }
  const missing = snapshot.watchlist.filter((s) => !slugs.has(s));
  if (missing.length > 0) return `the board misses ${missing.length} watchlist slug${missing.length === 1 ? '' : 's'}: ${missing.slice(0, 5).join(', ')}`;
  const ranks = board.map((r) => r.rank).sort((a, b) => a - b);
  for (let i = 0; i < ranks.length; i++) if (ranks[i] !== i + 1) return `rank ${i + 1} is ${ranks[i]}`;
  for (let i = 1; i < board.length; i++) if (board[i]!.implied_value_usd > board[i - 1]!.implied_value_usd) return `row ${i + 1} outranks row ${i} on implied value`;
  if (board.length >= 2 && board[0]!.implied_value_usd === board[board.length - 1]!.implied_value_usd) {
    return `all ${board.length} rows share the same implied value $${board[0]!.implied_value_usd}: a board that ranks nothing by value is not a ranking`;
  }
  for (const r of board) {
    if (r.token_status !== 'pre-token') return `${r.slug} is in the pre-token board while marked ${r.token_status}`;
    const steps = r.farm_steps;
    if (steps.length < 4 || steps.length > 8) return `${r.slug} has ${steps.length} farm steps`;
    for (const s of steps) if (s.length < 20 || s.length > 600) return `${r.slug} has a farm step of ${s.length} characters`;
    if (!Number.isSafeInteger(r.implied_value_usd) || r.implied_value_usd <= 0) return `${r.slug} has implied value ${r.implied_value_usd}`;
  }
  return null;
}

/** A compact data.js: the dashboard's whole dataset as one script, no fetch and no network. */
export function dataScript(radar: RadarData): string {
  return `window.RADAR=${JSON.stringify(radar)};\n`;
}
