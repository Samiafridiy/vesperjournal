import type { Trade } from "@/lib/trade-utils";

export const TRADE_QUALITY_GRADES = ["A+", "B+", "C+"] as const;
export type TradeQualityGrade = (typeof TRADE_QUALITY_GRADES)[number];

type GradeMetricTrade = Pick<Trade, "trade_grade" | "result" | "pnl" | "rr">;

export function isTradeQualityGrade(value: string | null | undefined): value is TradeQualityGrade {
  return TRADE_QUALITY_GRADES.some((grade) => grade === value);
}

export function summarizeTradeQuality(trades: readonly GradeMetricTrade[]) {
  return TRADE_QUALITY_GRADES.map((grade) => {
    const gradedTrades = trades.filter((trade) => trade.trade_grade === grade);
    const wins = gradedTrades.filter((trade) => trade.result === "win").length;
    const losses = gradedTrades.filter((trade) => trade.result === "loss").length;
    const decidedTrades = wins + losses;
    const rrValues = gradedTrades.flatMap((trade) => trade.rr == null ? [] : [trade.rr]);

    return {
      grade,
      tradeCount: gradedTrades.length,
      winRate: decidedTrades > 0 ? (wins / decidedTrades) * 100 : null,
      netPnl: gradedTrades.reduce((total, trade) => total + (trade.pnl ?? 0), 0),
      averageRr: rrValues.length > 0
        ? rrValues.reduce((total, value) => total + value, 0) / rrValues.length
        : null,
    };
  });
}