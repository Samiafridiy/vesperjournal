import type { Database } from "@/integrations/supabase/types";
import type { Trade } from "@/lib/trade-utils";

export const SUGGESTED_STRATEGY_TAGS = [
  "Breakout",
  "Supply",
  "Demand",
  "Liquidity sweep",
  "Structure shift",
  "Order block",
  "Fair value gap",
] as const;

export type SavedStrategyTag = Database["public"]["Tables"]["user_strategy_tags"]["Row"];
export type StrategyTagReference = Pick<SavedStrategyTag, "id" | "name" | "is_active">;
export type StrategyTaggedTrade = Pick<Trade, "strategy" | "strategy_tag_ids"> &
  Partial<Pick<Trade, "result" | "pnl">>;

function normalizedName(value: string) {
  return value.trim().toLocaleLowerCase();
}

function uniqueNames(values: readonly string[]) {
  const seen = new Set<string>();
  return values.flatMap((value) => {
    const trimmed = value.trim();
    const key = normalizedName(trimmed);
    if (!key || seen.has(key)) return [];
    seen.add(key);
    return [trimmed];
  });
}

export function findSavedStrategyTag(
  name: string | null | undefined,
  tags: readonly StrategyTagReference[],
) {
  const target = name?.trim();
  if (!target) return undefined;
  return tags.find((tag) => normalizedName(tag.name) === normalizedName(target));
}

export function strategyTagNamesForIds(
  ids: readonly string[],
  tags: readonly StrategyTagReference[],
) {
  const byId = new Map(tags.map((tag) => [tag.id, tag.name]));
  return uniqueNames(ids.flatMap((id) => {
    const name = byId.get(id);
    return name ? [name] : [];
  }));
}

export function getTradeStrategyLabels(
  trade: StrategyTaggedTrade,
  tags: readonly StrategyTagReference[],
) {
  const tagNames = strategyTagNamesForIds(trade.strategy_tag_ids ?? [], tags);
  const legacyStrategy = trade.strategy?.trim();

  if (tagNames.length === 0) {
    const matchedTag = findSavedStrategyTag(legacyStrategy, tags);
    return legacyStrategy ? [matchedTag?.name ?? legacyStrategy] : [];
  }

  if (
    !legacyStrategy ||
    normalizedName(legacyStrategy) === normalizedName(tagNames.join(" · ")) ||
    tagNames.some((name) => normalizedName(name) === normalizedName(legacyStrategy))
  ) {
    return tagNames;
  }

  return uniqueNames([legacyStrategy, ...tagNames]);
}

/** Keep the old text field useful to consumers that have not adopted tag IDs. */
export function strategyCompatibilityValue(
  currentStrategy: string | null | undefined,
  selectedNames: readonly string[],
) {
  const names = uniqueNames(selectedNames);
  const legacy = currentStrategy?.trim();
  if (names.length === 0) return legacy || null;

  const summary = names.join(" · ");
  if (
    !legacy ||
    normalizedName(legacy) === normalizedName(summary) ||
    names.some((name) => normalizedName(name) === normalizedName(legacy))
  ) {
    return summary;
  }

  // An unmatched old value is retained; new tag IDs carry the additional labels.
  return legacy;
}

export function aggregateTradesByStrategy(
  trades: readonly StrategyTaggedTrade[],
  tags: readonly StrategyTagReference[],
) {
  const totals = new Map<string, { wins: number; losses: number; pnl: number; n: number }>();

  for (const trade of trades) {
    for (const name of getTradeStrategyLabels(trade, tags)) {
      const current = totals.get(name) ?? { wins: 0, losses: 0, pnl: 0, n: 0 };
      if (trade.result === "win") current.wins += 1;
      else if (trade.result === "loss") current.losses += 1;
      current.pnl += trade.pnl ?? 0;
      current.n += 1;
      totals.set(name, current);
    }
  }

  return Array.from(totals.entries()).map(([name, value]) => ({
    name,
    ...value,
    winRate: value.n > 0 ? (value.wins / value.n) * 100 : 0,
  }));
}