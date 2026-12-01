import { createFileRoute } from "@tanstack/react-router";
import { RouteGate } from "@/components/RouteGate";
import { AppShell } from "@/components/AppShell";
import { useTrades } from "@/hooks/use-trades";
import { fmtMoney, fmtPct, generateInsights, equityCurve, type Trade } from "@/lib/trade-utils";
import { useMemo, useState } from "react";
import {
  ResponsiveContainer,
  BarChart,
  Bar,
  AreaChart,
  Area,
  XAxis,
  YAxis,
  Tooltip,
  CartesianGrid,
  Cell,
} from "recharts";
import { Sparkles } from "lucide-react";
import { DrawdownChart } from "@/components/coach/DrawdownChart";
import { HorizontalPnlBars } from "@/components/analytics/HorizontalPnlBars";
import { SessionBoxes } from "@/components/analytics/SessionBoxes";
import { DayOfWeekHeatmap } from "@/components/analytics/DayOfWeekHeatmap";
import { BehaviorImpact } from "@/components/analytics/BehaviorImpact";
import { RuleViolationsCard } from "@/components/rules/RuleViolationsCard";
import { Link } from "@tanstack/react-router";
import { useDemoMode } from "@/lib/demo-mode";
import { summarizeTradeQuality } from "@/lib/trade-quality";

export const Route = createFileRoute("/analytics")({
  head: () => ({
    meta: [
      { title: "Analytics — Vesper Journal" },
      { name: "description", content: "Smart insights into your trading performance." },
      { property: "og:title", content: "Analytics — Vesper Journal" },
      { property: "og:description", content: "Smart insights into your trading performance." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RouteGate>
      <AppShell>
        <Analytics />
      </AppShell>
    </RouteGate>
  ),
});

function aggregate<K extends string>(trades: Trade[], key: (t: Trade) => K | null) {
  const map = new Map<K, { wins: number; losses: number; pnl: number; n: number }>();
  for (const t of trades) {
    const k = key(t);
    if (!k) continue;
    const e = map.get(k) ?? { wins: 0, losses: 0, pnl: 0, n: 0 };
    if (t.result === "win") e.wins++;
    else if (t.result === "loss") e.losses++;
    e.pnl += t.pnl ?? 0;
    e.n += 1;
    map.set(k, e);
  }
  return Array.from(map.entries()).map(([name, v]) => ({
    name,
    ...v,
    winRate: v.n > 0 ? (v.wins / v.n) * 100 : 0,
  }));
}

function Analytics() {
  const { trades: allTrades } = useTrades();
  const { setDemo } = useDemoMode();
  const [range, setRange] = useState<"7" | "30" | "90" | "all">("30");

  const trades = useMemo(() => {
    if (range === "all") return allTrades;
    const days = Number(range);
    const cutoff = Date.now() - days * 24 * 60 * 60 * 1000;
    return allTrades.filter((t) => new Date(t.trade_date).getTime() >= cutoff);
  }, [allTrades, range]);

  const closed = useMemo(() => trades.filter((t) => t.pnl != null), [trades]);
  const curve = useMemo(() => equityCurve(trades), [trades]);
  const qualityStats = useMemo(() => summarizeTradeQuality(trades), [trades]);
  const hasGradedTrades = qualityStats.some((row) => row.tradeCount > 0);

  const byPair = useMemo(() => aggregate(closed, (t) => t.pair).sort((a, b) => b.pnl - a.pnl), [closed]);
  const bySession = useMemo(() => aggregate(closed, (t) => t.session).sort((a, b) => b.pnl - a.pnl), [closed]);
  const byStrategy = useMemo(() => aggregate(closed, (t) => t.strategy).sort((a, b) => b.pnl - a.pnl), [closed]);
  const byEmotion = useMemo(() => aggregate(closed, (t) => t.emotion_before).sort((a, b) => b.pnl - a.pnl), [closed]);

  const mistakeAgg = useMemo(() => {
    const m = new Map<string, { count: number; pnl: number }>();
    for (const t of closed) {
      for (const tag of t.mistakes ?? []) {
        const e = m.get(tag) ?? { count: 0, pnl: 0 };
        e.count++;
        e.pnl += t.pnl ?? 0;
        m.set(tag, e);
      }
    }
    return Array.from(m.entries()).map(([name, v]) => ({ name, ...v })).sort((a, b) => b.count - a.count);
  }, [closed]);

  const insights = useMemo(() => generateInsights(trades), [trades]);

  return (
    <div className="px-5 md:px-10 py-8 md:py-10 max-w-[1400px] mx-auto">
      <header className="border-b border-border pb-6 mb-8">
        <div className="text-[11px] uppercase tracking-[0.18em] text-soft mb-2">Deep dive</div>
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">Analytics</h1>
        <p className="text-soft mt-2">What's actually working — and what isn't.</p>
      </header>

      {allTrades.length === 0 && (
        <section className="mb-8 surface-card-elevated top-accent p-6 md:p-8 text-center">
          <h2 className="text-lg font-semibold">Nothing to analyse yet</h2>
          <p className="text-soft text-sm mt-2 max-w-lg mx-auto leading-relaxed">
            Analytics turns your logged trades into plain answers: which pairs make you money, which
            trading session suits you, and how your mood changes your results. The charts below fill
            in automatically once you start journaling.
          </p>
          <div className="mt-5 flex flex-col sm:flex-row gap-3 justify-center">
            <Link
              to="/trade/new"
              className="inline-flex items-center justify-center rounded-md bg-champagne px-4 py-2 text-sm font-medium text-primary-foreground hover:opacity-90"
            >
              Log a trade
            </Link>
            <button
              onClick={() => setDemo(true)}
              className="inline-flex items-center justify-center rounded-md border border-champagne/30 bg-champagne/10 px-4 py-2 text-sm font-medium text-champagne hover:bg-champagne/20"
            >
              See a demo with sample data
            </button>
          </div>
        </section>
      )}

      {/* Date range filter */}
      <div className="mb-6 flex items-center gap-2 flex-wrap">
        <span className="text-[11px] uppercase tracking-[0.18em] text-faint mr-2">Range</span>
        {([
          { v: "7", label: "Last 7 days" },
          { v: "30", label: "30 days" },
          { v: "90", label: "90 days" },
          { v: "all", label: "All time" },
        ] as const).map((opt) => (
          <button
            key={opt.v}
            onClick={() => setRange(opt.v)}
            className={
              "px-3 py-1.5 rounded-md text-xs border transition-colors " +
              (range === opt.v
                ? "border-champagne/40 bg-champagne/10 text-champagne"
                : "border-border bg-surface text-soft hover:text-foreground")
            }
          >
            {opt.label}
          </button>
        ))}
      </div>

      {/* Insights */}
      <section className="mb-8 surface-card-elevated top-accent p-6 md:p-7">
        <div className="flex items-center gap-2 mb-5">
          <Sparkles className="size-4 text-champagne" />
          <span className="text-[11px] uppercase tracking-[0.18em] text-champagne font-medium">Smart insights</span>
        </div>
        <div className="grid grid-cols-1 md:grid-cols-2 gap-3">
          {insights.length === 0 && (
            <div className="rounded-lg p-4 border border-border bg-surface md:col-span-2">
              <div className="text-sm font-medium">Insights unlock with data</div>
              <div className="text-xs text-soft mt-1 leading-relaxed">
                Once you've logged a handful of trades, Vesper writes short plain-English notes here
                about your strongest setups and your most expensive habits.
              </div>
            </div>
          )}
          {insights.map((ins, i) => (
            <div key={i}
              className={
                "rounded-lg p-4 border " +
                (ins.tone === "warn"
                  ? "border-neg/20 bg-neg/10"
                  : ins.tone === "good"
                  ? "border-pos/20 bg-pos/10"
                  : "border-border bg-surface")
              }>
              <div className="text-sm font-medium">{ins.title}</div>
              <div className="text-xs text-soft mt-1 leading-relaxed">{ins.detail}</div>
            </div>
          ))}
        </div>
      </section>

      {/* Horizontal P&L bars: pair + emotion */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <HorizontalPnlBars
          title="P&L by Pair"
          subtitle="Per instrument over the selected range"
          data={byPair.map((p) => ({ name: p.name, pnl: p.pnl, n: p.n }))}
        />
        <HorizontalPnlBars
          title="P&L by Emotion"
          subtitle="What your state of mind costs (or pays)"
          data={byEmotion.map((p) => ({ name: p.name, pnl: p.pnl, n: p.n }))}
        />
      </section>

      {/* Session + Day of Week */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <SessionBoxes trades={trades} />
        <DayOfWeekHeatmap trades={trades} />
      </section>

      {/* Behavior Impact */}
      <section className="mb-5">
        <BehaviorImpact trades={trades} />
      </section>

      {/* Rule Violations */}
      <section className="mb-5">
        <RuleViolationsCard trades={trades} />
      </section>

      {/* Equity + Drawdown */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5 mb-5">
        <ChartCard title="Equity curve" subtitle="Cumulative P&L over time">
          {curve.length === 0 ? <Empty /> : (
            <ResponsiveContainer width="100%" height="100%">
              <AreaChart data={curve} margin={{ top: 10, right: 10, bottom: 0, left: 0 }}>
                <defs>
                  <linearGradient id="eq-an" x1="0" y1="0" x2="0" y2="1">
                    <stop offset="0%" stopColor="var(--champagne)" stopOpacity={0.35} />
                    <stop offset="100%" stopColor="var(--champagne)" stopOpacity={0} />
                  </linearGradient>
                </defs>
                <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
                <XAxis dataKey="i" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} />
                <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false}
                  tickFormatter={(v) => fmtMoney(v as number)} width={80} />
                <Tooltip
                  contentStyle={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
                  formatter={(v) => [fmtMoney(Number(v), { sign: true }), "Equity"]}
                  labelFormatter={(l) => `Trade #${l}`}
                />
                <Area type="monotone" dataKey="equity" stroke="var(--champagne)" strokeWidth={2} fill="url(#eq-an)" />
              </AreaChart>
            </ResponsiveContainer>
          )}
        </ChartCard>
        <DrawdownChart trades={trades} />
      </section>

      {/* Charts grid */}
      <section className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <ChartCard title="P&L by pair" subtitle="Best to worst">
          <PnlBars data={byPair} />
        </ChartCard>
        <ChartCard title="P&L by session" subtitle="Where your edge lives">
          <PnlBars data={bySession} />
        </ChartCard>
        <ChartCard title="Win rate by strategy" subtitle="Which setups deliver">
          <WinRateBars data={byStrategy} />
        </ChartCard>
        <ChartCard title="P&L by emotion (entry)" subtitle="Your mind vs your money">
          <PnlBars data={byEmotion} />
        </ChartCard>
      </section>

      <section className="mt-5 surface-card p-6">
        <h2 className="text-[11px] uppercase tracking-[0.18em] text-faint font-medium mb-4">Performance by trade quality</h2>
        {!hasGradedTrades ? (
          <p className="text-soft text-sm">Grade your trades to see how setup quality affects your results.</p>
        ) : (
          <div className="grid grid-cols-1 gap-5 md:grid-cols-3">
            {qualityStats.map((row) => (
              <article key={row.grade} className="border-t border-border pt-4 first:border-t-0 first:pt-0 md:border-t-0 md:pt-0 md:border-l md:pl-5 first:md:border-l-0 first:md:pl-0">
                <div className="flex items-center justify-between gap-3 mb-3">
                  <h3 className="text-sm font-semibold">{row.grade}</h3>
                  <span className="text-xs text-soft">{row.tradeCount} trade{row.tradeCount === 1 ? "" : "s"}</span>
                </div>
                <div className="grid grid-cols-2 gap-x-4 gap-y-3">
                  <QualityMetric label="Win rate" value={fmtPct(row.winRate, 0)} />
                  <QualityMetric
                    label="Net P&L"
                    value={fmtMoney(row.netPnl, { sign: true })}
                    valueClassName={row.netPnl > 0 ? "text-pos" : row.netPnl < 0 ? "text-neg" : "text-soft"}
                  />
                  <QualityMetric label="Average R:R" value={row.averageRr == null ? "—" : `1 : ${row.averageRr.toFixed(2)}`} />
                </div>
              </article>
            ))}
          </div>
        )}
      </section>

      {/* Mistakes table */}
      <section className="mt-5 surface-card p-6">
        <div className="text-[11px] uppercase tracking-[0.18em] text-faint font-medium mb-4">Mistake tags</div>
        {mistakeAgg.length === 0 ? (
          <p className="text-soft text-sm">No mistakes tagged yet. Keep journaling honestly — it's where the gains hide.</p>
        ) : (
          <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-3 gap-3">
            {mistakeAgg.map((m) => (
              <div key={m.name} className="bg-surface-2 border border-border rounded-lg p-4">
                <div className="font-medium">{m.name}</div>
                <div className="flex items-end justify-between mt-2">
                  <span className="text-xs text-soft">{m.count} trade{m.count === 1 ? "" : "s"}</span>
                  <span className={`font-mono text-sm tabular-nums ${m.pnl >= 0 ? "text-pos" : "text-neg"}`}>
                    {fmtMoney(m.pnl, { sign: true })}
                  </span>
                </div>
              </div>
            ))}
          </div>
        )}
      </section>
    </div>
  );
}

function ChartCard({ title, subtitle, children }: { title: string; subtitle: string; children: React.ReactNode }) {
  return (
    <div className="surface-card p-6 min-h-[320px] flex flex-col">
      <div className="mb-4">
        <div className="text-[11px] uppercase tracking-[0.18em] text-faint font-medium">{title}</div>
        <div className="text-xs text-soft mt-0.5">{subtitle}</div>
      </div>
      <div className="flex-1 -ml-2 min-h-[220px]">{children}</div>
    </div>
  );
}

function PnlBars({ data }: { data: { name: string; pnl: number }[] }) {
  if (!data.length) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} />
        <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false}
          tickFormatter={(v) => fmtMoney(v as number)} width={70} />
        <Tooltip
          contentStyle={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
          formatter={(v) => [fmtMoney(Number(v), { sign: true }), "P&L"]}
          cursor={{ fill: "var(--accent)" }}
        />
        <Bar dataKey="pnl" radius={[6, 6, 0, 0]}>
          {data.map((d, i) => (
            <Cell key={i} fill={d.pnl >= 0 ? "var(--pos)" : "var(--neg)"} />
          ))}
        </Bar>
      </BarChart>
    </ResponsiveContainer>
  );
}

function WinRateBars({ data }: { data: { name: string; winRate: number; n: number }[] }) {
  if (!data.length) return <Empty />;
  return (
    <ResponsiveContainer width="100%" height="100%">
      <BarChart data={data}>
        <CartesianGrid stroke="var(--border)" strokeDasharray="3 3" vertical={false} />
        <XAxis dataKey="name" stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false} />
        <YAxis stroke="var(--muted-foreground)" fontSize={11} tickLine={false} axisLine={false}
          tickFormatter={(v) => `${v}%`} width={50} domain={[0, 100]} />
        <Tooltip
          contentStyle={{ background: "var(--surface-2)", border: "1px solid var(--border)", borderRadius: 12, fontSize: 12 }}
          formatter={(v) => [fmtPct(Number(v)), "Win rate"]}
          cursor={{ fill: "var(--accent)" }}
        />
        <Bar dataKey="winRate" radius={[6, 6, 0, 0]} fill="var(--champagne)" />
      </BarChart>
    </ResponsiveContainer>
  );
}

function Empty() {
  return (
    <div className="h-full flex items-center justify-center text-sm text-faint">
      No data for this range yet — log a few trades and this chart fills in.
    </div>
  );
}

function QualityMetric({ label, value, valueClassName = "text-foreground" }: { label: string; value: string; valueClassName?: string }) {
  return (
    <div>
      <div className="text-[10px] uppercase tracking-wider text-faint">{label}</div>
      <div className={`mt-1 text-sm font-mono tabular-nums ${valueClassName}`}>{value}</div>
    </div>
  );
}