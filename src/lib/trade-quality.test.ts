import { expect, test } from "bun:test";
import { summarizeTradeQuality, TRADE_QUALITY_GRADES } from "@/lib/trade-quality";

test("trade-quality summaries use the three grades and exclude breakeven from win rate", () => {
  expect(TRADE_QUALITY_GRADES).toEqual(["A+", "B+", "C+"]);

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

  expect(aPlus?.tradeCount).toBe(3);
  expect(aPlus?.winRate).toBe(50);
  expect(aPlus?.netPnl).toBe(80);
  expect(aPlus?.averageRr).toBeCloseTo(1.1667, 4);
  expect(bPlus?.tradeCount).toBe(0);
  expect(bPlus?.winRate).toBeNull();
  expect(cPlus?.tradeCount).toBe(1);
  expect(cPlus?.winRate).toBe(100);
});