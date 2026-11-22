import assert from "node:assert/strict";
import { test } from "node:test";
import { summarizeTradeQuality, TRADE_QUALITY_GRADES } from "@/lib/trade-quality";

test("trade-quality summaries use the three grades and exclude breakeven from win rate", () => {
  assert.deepEqual(TRADE_QUALITY_GRADES, ["A+", "B+", "C+"]);

  const stats = summarizeTradeQuality([
    { trade_grade: "A+", result: "win", pnl: 120, rr: 2 },
    { trade_grade: "A+", result: "loss", pnl: -40, rr: 1 },
    { trade_grade: "A+", result: "breakeven", pnl: 0, rr: 0.5 },
    { trade_grade: "C+", result: "win", pnl: 25, rr: 1.5 },
    { trade_grade: null, result: "win", pnl: 999, rr: 9 },
  ]);

  const aPlus = stats.find((row) => row.grade === "A+");
  const bPlus = stats.find((row) => row.grade === "B+");
  const cPlus = stats.find((row) => row.grade === "C+");

  assert.equal(aPlus?.tradeCount, 3);
  assert.equal(aPlus?.winRate, 50);
  assert.equal(aPlus?.netPnl, 80);
  assert.ok(Math.abs((aPlus?.averageRr ?? 0) - 1.1667) < 0.00005);
  assert.equal(bPlus?.tradeCount, 0);
  assert.equal(bPlus?.winRate, null);
  assert.equal(cPlus?.tradeCount, 1);
  assert.equal(cPlus?.winRate, 100);
});