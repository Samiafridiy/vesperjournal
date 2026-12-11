import assert from "node:assert/strict";
import { test } from "node:test";
import {
  aggregateTradesByStrategy,
  findSavedStrategyTag,
  getTradeStrategyLabels,
  SUGGESTED_STRATEGY_TAGS,
  strategyCompatibilityValue,
  type StrategyTagReference,
} from "@/lib/strategy-tags";

const tags: StrategyTagReference[] = [
  { id: "demand-id", name: "Demand", is_active: true },
  { id: "sweep-id", name: "Liquidity sweep", is_active: false },
];

test("new users receive the requested editable strategy suggestions", () => {
  assert.deepEqual(SUGGESTED_STRATEGY_TAGS, [
    "Breakout",
    "Supply",
    "Demand",
    "Liquidity sweep",
    "Structure shift",
    "Order block",
    "Fair value gap",
  ]);
});

test("legacy strategy text resolves to a saved tag only when its name matches", () => {
  assert.equal(findSavedStrategyTag(" demand ", tags)?.id, "demand-id");
  assert.deepEqual(getTradeStrategyLabels({ strategy: "Demand", strategy_tag_ids: [] }, tags), ["Demand"]);
  assert.deepEqual(getTradeStrategyLabels({ strategy: "MT import", strategy_tag_ids: [] }, tags), ["MT import"]);
});

test("tag IDs stay visible after archiving and duplicate IDs count once", () => {
  assert.deepEqual(
    getTradeStrategyLabels({
      strategy: "MT import",
      strategy_tag_ids: ["sweep-id", "sweep-id", "demand-id"],
    }, tags),
    ["MT import", "Liquidity sweep", "Demand"],
  );
});

test("strategy analytics count one trade once under each of its labels", () => {
  const rows = aggregateTradesByStrategy([
    { strategy: "Demand · Liquidity sweep", strategy_tag_ids: ["demand-id", "sweep-id", "demand-id"], result: "win", pnl: 25 },
    { strategy: "Demand", strategy_tag_ids: [], result: "loss", pnl: -10 },
  ], tags);

  assert.deepEqual(rows.find((row) => row.name === "Demand"), {
    name: "Demand",
    wins: 1,
    losses: 1,
    pnl: 15,
    n: 2,
    winRate: 50,
  });
  assert.deepEqual(rows.find((row) => row.name === "Liquidity sweep"), {
    name: "Liquidity sweep",
    wins: 1,
    losses: 0,
    pnl: 25,
    n: 1,
    winRate: 100,
  });
});

test("compatibility text preserves unmatched old values and exposes new tags", () => {
  assert.equal(strategyCompatibilityValue(null, ["Demand", "Liquidity sweep"]), "Demand · Liquidity sweep");
  assert.equal(strategyCompatibilityValue("MT import", ["Demand"]), "MT import");
  assert.equal(strategyCompatibilityValue("Demand", ["Demand"]), "Demand");
});