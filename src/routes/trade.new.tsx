import { ScreenshotEditor, loadTradeScreenshots, saveTradeScreenshots, type ScreenshotSlot } from "@/components/TradeScreenshots";
import { createFileRoute, useNavigate } from "@tanstack/react-router";
import { RouteGate } from "@/components/RouteGate";
import { AppShell } from "@/components/AppShell";
import { useState, useEffect, useMemo, type FormEvent, type ReactNode } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { supabase } from "@/integrations/supabase/client";
import { useAuth } from "@/lib/auth";
import {
  SESSIONS,
  EMOTIONS_BEFORE,
  EMOTIONS_AFTER,
  MISTAKES,
  calcPnl,
  calcRR,
  calcResult,
  fmtMoney,
  absPips,
  pipDistance,
  pipSize,
  pipValuePerLot,
} from "@/lib/trade-utils";
import { toast } from "sonner";
import { WINS_WELL, EMOTION_COLORS } from "@/lib/trade-utils";
import { Loader2, Upload, ArrowLeft, AlertTriangle, BarChart3, Target, ChevronDown, Beaker, ArrowUp, ArrowDown, Check, ChevronUp, TrendingUp, Brain, X } from "lucide-react";
import { cn } from "@/lib/utils";
import { TRADE_QUALITY_GRADES, isTradeQualityGrade, type TradeQualityGrade } from "@/lib/trade-quality";
import { z } from "zod";
import { useRiskPresets, useTradingAccounts, riskProfileLabel, suggestLotSize } from "@/hooks/use-risk";
import { useTrades } from "@/hooks/use-trades";
import { computeOverallEdge } from "@/lib/edge-context";
import { detectBehaviorFlags, buildBehaviorFeedback } from "@/lib/behavior-tracking";
import {
  computePreTradeWarnings,
  trailingLossStreak,
  getDailyLimit,
  setDailyLimit,
  setCooldownMinutes,
  type Warning,
} from "@/lib/intervention";
import { BehaviorWarningModal } from "@/components/behavioral/BehaviorWarningModal";
import { CooldownBanner } from "@/components/behavioral/CooldownBanner";
import {
  Popover, PopoverTrigger, PopoverContent,
} from "@/components/ui/popover";
import { Link } from "@tanstack/react-router";
import { PairSelector, pushRecentPair } from "@/components/PairSelector";
import { VoiceTradeInput } from "@/components/VoiceTradeInput";

export const Route = createFileRoute("/trade/new")({
  validateSearch: z.object({
    id: z.string().optional(),
    date: z.string().optional(),
  }),
  head: () => ({
    meta: [
      { title: "New trade — Vesper Journal" },
      { name: "description", content: "Log a new trade with psychology tracking." },
      { property: "og:title", content: "New trade — Vesper Journal" },
      { property: "og:description", content: "Log a new trade with psychology tracking." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RouteGate>
      <AppShell>
        <NewTrade />
      </AppShell>
    </RouteGate>
  ),
});

function NewTrade() {
  const { user } = useAuth();
  const navigate = useNavigate();
  const { id: editId } = Route.useSearch();
  const { date: prefillDate } = Route.useSearch();
  const isEdit = Boolean(editId);
  const [submitting, setSubmitting] = useState(false);
  const [savedFlash, setSavedFlash] = useState(false);
  const [loadingTrade, setLoadingTrade] = useState(isEdit);
  const [existingScreenshot, setExistingScreenshot] = useState<string | null>(null);

  const [pair, setPair] = useState("EURUSD");
  const [direction, setDirection] = useState<"buy" | "sell">("buy");
  const [lot, setLot] = useState("0.10");
  const [entry, setEntry] = useState("");
  const [stop, setStop] = useState("");
  const [tp, setTp] = useState("");
  const [close, setClose] = useState("");
  const [date, setDate] = useState(() => {
    if (prefillDate && /^\d{4}-\d{2}-\d{2}$/.test(prefillDate)) {
      return `${prefillDate}T09:00`;
    }
    return new Date().toISOString().slice(0, 16);
  });
  const [session, setSession] = useState<string | undefined>("London");
  const [strategy, setStrategy] = useState("");
  const [notes, setNotes] = useState("");
  const [emotionBefore, setEmotionBefore] = useState<string | undefined>("Neutral");
  const [emotionAfter, setEmotionAfter] = useState<string | undefined>(undefined);
  const [mistakes, setMistakes] = useState<string[]>([]);
  const [winsWell, setWinsWell] = useState<string[]>([]);
  const [followedPlan, setFollowedPlan] = useState<boolean | null>(null);
  const [tradeGrade, setTradeGrade] = useState<TradeQualityGrade | null>(null);
  const [confidence, setConfidence] = useState<number>(5);
  const [shakeKey, setShakeKey] = useState<Record<string, number>>({});
  const [voiceFilled, setVoiceFilled] = useState(false);
  const [voiceMissing, setVoiceMissing] = useState<string[]>([]);
  const [edgeExpanded, setEdgeExpanded] = useState(false);
  const [shots, setShots] = useState<ScreenshotSlot[]>([]);

  // Pre-trade intervention state
  const [dailyLimit, setDailyLimitState] = useState<number>(3);
  useEffect(() => { setDailyLimitState(getDailyLimit()); }, []);
  const [pendingWarnings, setPendingWarnings] = useState<Warning[] | null>(null);

  // Risk preset + accounts integration
  const { presets, defaultPreset } = useRiskPresets();
  const { accounts, defaultAccount } = useTradingAccounts();
  const { trades: allTrades } = useTrades();
  const [presetId, setPresetId] = useState<string | null>(null);
  const [autoTpApplied, setAutoTpApplied] = useState(false);

  const selectedPreset = useMemo(
    () => presets.find((p) => p.id === presetId) ?? defaultPreset ?? null,
    [presets, presetId, defaultPreset],
  );
  const selectedAccount = useMemo(
    () =>
      accounts.find((a) => a.id === selectedPreset?.account_id)
        ?? defaultAccount
        ?? null,
    [accounts, selectedPreset, defaultAccount],
  );
  const accountBalance = Number(selectedAccount?.balance ?? 0);

  // Default the preset selector when the default preset loads (only if user hasn't picked one)
  useEffect(() => {
    if (presetId == null && defaultPreset) setPresetId(defaultPreset.id);
  }, [defaultPreset, presetId]);

  useEffect(() => {
    if (!isEdit || !editId || !user) return;
    let cancelled = false;
    (async () => {
      const { data, error } = await supabase
        .from("trades").select("*").eq("id", editId).maybeSingle();
      if (cancelled) return;
      if (error || !data) {
        toast.error("Trade not found.");
        navigate({ to: "/trades" });
        return;
      }
      setPair(data.pair);
      setDirection(data.direction as "buy" | "sell");
      setLot(String(data.lot_size));
      setEntry(String(data.entry_price));
      setStop(data.stop_loss != null ? String(data.stop_loss) : "");
      setTp(data.take_profit != null ? String(data.take_profit) : "");
      setClose(data.close_price != null ? String(data.close_price) : "");
      setDate(new Date(data.trade_date).toISOString().slice(0, 16));
      setSession(data.session ?? undefined);
      setStrategy(data.strategy ?? "");
      setNotes(data.notes ?? "");
      setEmotionBefore(data.emotion_before ?? undefined);
      setEmotionAfter(data.emotion_after ?? undefined);
      setMistakes(data.mistakes ?? []);
      setWinsWell(((data as unknown as { wins_well?: string[] }).wins_well) ?? []);
      setTradeGrade(isTradeQualityGrade(data.trade_grade) ? data.trade_grade : null);
      const ext = data as unknown as { followed_plan?: boolean | null; confidence?: number | null };
      setFollowedPlan(ext.followed_plan ?? null);
      if (ext.confidence != null) setConfidence(ext.confidence);
      setExistingScreenshot(data.screenshot_url ?? null);
      setShots(await loadTradeScreenshots(data.id, data.screenshot_url ?? null));
      if (data.risk_preset_id) setPresetId(data.risk_preset_id);
      setLoadingTrade(false);
    })();
    return () => { cancelled = true; };
  }, [isEdit, editId, user, navigate]);

  const entryN = parseFloat(entry);
  const closeN = close === "" ? null : parseFloat(close);
  const lotN = parseFloat(lot);
  const stopN = stop === "" ? null : parseFloat(stop);
  const tpN = tp === "" ? null : parseFloat(tp);
  const previewPnl = !isNaN(entryN) && !isNaN(lotN)
    ? calcPnl({ pair, direction, entry: entryN, close: closeN, lot: lotN })
    : null;
  const plannedRR = !isNaN(entryN)
    ? calcRR({ pair, direction, entry: entryN, stop: stopN, takeProfit: tpN })
    : null;
  const actualRR = !isNaN(entryN) && closeN != null
    ? calcRR({ pair, direction, entry: entryN, stop: stopN, close: closeN })
    : null;

  const riskPips = !isNaN(entryN) && stopN != null
    ? absPips(pair, entryN, stopN)
    : null;
  const rewardPips = !isNaN(entryN) && tpN != null
    ? absPips(pair, entryN, tpN)
    : null;
  const livePips = !isNaN(entryN) && closeN != null
    ? pipDistance({ pair, direction, from: entryN, to: closeN })
    : null;

  const { progress, nextStep } = useMemo(() => {
    const checks: Array<{ ok: boolean; hint: string }> = [
      { ok: !!pair, hint: "Enter a symbol" },
      { ok: !isNaN(entryN), hint: "Enter entry price" },
      { ok: !isNaN(lotN) && lotN > 0, hint: "Set lot size" },
      { ok: stopN != null && !isNaN(stopN), hint: "Add a stop loss" },
      { ok: tpN != null && !isNaN(tpN), hint: "Add a take profit" },
      { ok: !!strategy || !!notes, hint: "Add a strategy tag or note" },
    ];
    const done = checks.filter((c) => c.ok).length;
    const pct = Math.round((done / checks.length) * 100);
    const next = checks.find((c) => !c.ok)?.hint ?? "Ready to save";
    return { progress: pct, nextStep: next };
  }, [pair, entryN, lotN, stopN, tpN, strategy, notes]);

  const maxLoss = !isNaN(entryN) && !isNaN(lotN) && stopN != null
    ? calcPnl({ pair, direction, entry: entryN, close: stopN, lot: lotN })
    : null;
  const maxProfit = !isNaN(entryN) && !isNaN(lotN) && tpN != null
    ? calcPnl({ pair, direction, entry: entryN, close: tpN, lot: lotN })
    : null;

  // Preset-based risk computations
  const presetRiskPct = selectedPreset ? Number(selectedPreset.risk_pct) : null;
  const presetRR = selectedPreset?.rr_ratio ? Number(selectedPreset.rr_ratio) : null;
  const presetMaxLoss = presetRiskPct != null && accountBalance > 0
    ? -accountBalance * (presetRiskPct / 100)
    : null;
  const presetMaxProfit = presetMaxLoss != null && presetRR != null
    ? Math.abs(presetMaxLoss) * presetRR
    : null;
  const profileBadge = presetRiskPct != null ? riskProfileLabel(presetRiskPct) : null;

  // Suggested lot from preset
  const suggestedLot = useMemo(() => {
    if (!selectedPreset || !stopN || isNaN(entryN) || accountBalance <= 0) return null;
    const stopPips = absPips(pair, entryN, stopN);
    if (stopPips <= 0) return null;
    return suggestLotSize({
      balance: accountBalance,
      riskPct: Number(selectedPreset.risk_pct),
      stopPips,
      pipValuePerLot: pipValuePerLot(pair),
    });
  }, [selectedPreset, stopN, entryN, accountBalance, pair]);

  // Auto-fill TP from preset R:R when user sets entry+stop and TP is empty
  useEffect(() => {
    if (!presetRR || tp !== "" || isNaN(entryN) || stopN == null || autoTpApplied) return;
    const stopDist = Math.abs(entryN - stopN);
    if (stopDist <= 0) return;
    const targetPrice = direction === "buy"
      ? entryN + stopDist * presetRR
      : entryN - stopDist * presetRR;
    setTp(targetPrice.toFixed(pipSize(pair) >= 1 ? 2 : 5));
    setAutoTpApplied(true);
  }, [presetRR, entryN, stopN, direction, pair, tp, autoTpApplied]);

  // Overall trader edge (90d) — always returns useful info
  const overall = useMemo(
    () => computeOverallEdge(allTrades, pair, session ?? null),
    [allTrades, pair, session],
  );

  function toggleMistake(m: string) {
    setMistakes((prev) => {
      const has = prev.includes(m);
      if (!has) setShakeKey((s) => ({ ...s, [m]: Date.now() }));
      return has ? prev.filter((x) => x !== m) : [...prev, m];
    });
  }
  function toggleWin(w: string) {
    setWinsWell((prev) => (prev.includes(w) ? prev.filter((x) => x !== w) : [...prev, w]));
  }

  async function onSubmit(e: FormEvent) {
    e.preventDefault();
    if (!user) return;
    if (isNaN(entryN) || isNaN(lotN)) {
      toast.error("Entry and lot size are required.");
      return;
    }
    // Pre-trade intervention: check warnings; block save until user decides
    const tradeDateObjPre = new Date(date);
    const warnings = computePreTradeWarnings({
      tradeDate: tradeDateObjPre,
      stopLoss: stopN,
      emotionBefore: emotionBefore ?? null,
      existingTrades: allTrades,
      excludeTradeId: isEdit ? editId : undefined,
      dailyLimit,
    });
    if (warnings.length > 0) {
      setPendingWarnings(warnings);
      return;
    }
    await performSave();
  }

  async function performSave() {
    if (!user) return;
    setSubmitting(true);

    const pnl = calcPnl({ pair, direction, entry: entryN, close: closeN, lot: lotN });
    const rr = calcRR({ pair, direction, entry: entryN, stop: stopN, takeProfit: tpN, close: closeN });
    const result = calcResult(pnl);
    const tradeDateObj = new Date(date);
    const behaviorFlags = detectBehaviorFlags({
      tradeDate: tradeDateObj,
      stopLoss: stopN,
      emotionBefore: emotionBefore ?? null,
      existingTrades: allTrades,
      excludeTradeId: isEdit ? editId : undefined,
    });

    const screenshot_url: string | null = existingScreenshot;

    const payload = {
      pair,
      direction,
      lot_size: lotN,
      entry_price: entryN,
      stop_loss: stopN,
      take_profit: tpN,
      close_price: closeN,
      trade_date: new Date(date).toISOString(),
      session: session ?? null,
      strategy: strategy || null,
      notes: notes || null,
      screenshot_url,
      emotion_before: emotionBefore ?? null,
      emotion_after: emotionAfter ?? null,
      mistakes,
      wins_well: winsWell,
      pnl,
      rr,
      result,
      risk_preset_id: selectedPreset?.id ?? null,
      account_id: selectedAccount?.id ?? null,
      followed_plan: followedPlan,
      trade_grade: tradeGrade,
      confidence,
      behavior_flags: behaviorFlags,
    };

    const { data: savedRow, error } = isEdit && editId
      ? await supabase.from("trades").update(payload).eq("id", editId).select("id").single()
      : await supabase.from("trades").insert({ ...payload, user_id: user.id }).select("id").single();
    if (!error && savedRow) {
      try {
        const first = await saveTradeScreenshots(user.id, savedRow.id, shots);
        if (first !== existingScreenshot) {
          await supabase.from("trades").update({ screenshot_url: first }).eq("id", savedRow.id);
        }
      } catch (e) {
        toast.error(e instanceof Error ? e.message : "Screenshot upload failed.");
      }
    }

    setSubmitting(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    const feedback = buildBehaviorFeedback({ followedPlan, flags: behaviorFlags });
    if (feedback.tone === "warn") {
      toast.warning(feedback.message, { description: isEdit ? "Trade updated." : "Trade logged." });
    } else if (feedback.tone === "good") {
      toast.success(feedback.message);
    } else {
      toast.success(isEdit ? "Trade updated." : "Trade logged.");
    }
    // Post-trade intervention messaging + cooldown
    if (result === "loss") {
      const priorStreak = trailingLossStreak(allTrades.filter((t) => t.id !== editId));
      if (priorStreak + 1 >= 2) {
        setCooldownMinutes(15);
        toast("Vesper recommends a 15-minute break.", {
          description: "You've had consecutive losses. Step away before the next trade.",
        });
      } else {
        toast("Do not rush into the next trade.", {
          description: "Review your plan before re-entering.",
        });
      }
    } else if (result === "win") {
      toast("Stay disciplined.", { description: "Avoid overconfidence after a win." });
    }
    pushRecentPair(pair);
    setSavedFlash(true);
    setTimeout(() => navigate({ to: isEdit ? "/trades" : "/dashboard" }), 700);
  }

  if (loadingTrade) {
    return (
      <div className="px-5 md:px-10 py-20 flex items-center justify-center">
        <Loader2 className="size-6 animate-spin text-champagne" />
      </div>
    );
  }

  return (
    <div className="px-5 md:px-10 py-8 md:py-10 max-w-[1400px] mx-auto tl-bg relative">
      {savedFlash && (
        <div className="fixed inset-0 z-50 flex items-center justify-center pointer-events-none">
          <div className="tl-success-flash size-20 rounded-full bg-pos/20 border border-pos/60 flex items-center justify-center">
            <Check className="size-10 text-pos" strokeWidth={3} />
          </div>
        </div>
      )}
      <button
        onClick={() => navigate({ to: isEdit ? "/trades" : "/dashboard" })}
        className="flex items-center gap-2 text-sm text-soft hover:text-foreground transition-colors mb-6 tl-fade-up"
      >
        <ArrowLeft className="size-4" /> Back
      </button>

      <CooldownBanner />

      <header className="border-b border-border pb-6 mb-8 tl-fade-up" style={{ animationDelay: "0.05s" }}>
        <div className="text-[11px] uppercase tracking-[0.18em] text-soft mb-2">
          {isEdit ? "Edit entry" : "New entry"}
        </div>
        <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">
          {isEdit ? "Edit trade" : "Log a trade"}
        </h1>
        <p className="text-soft mt-2">P&L, R:R, and result are auto-calculated.</p>
      </header>

      {!isEdit && (
        <div className="mb-5 flex flex-col gap-3">
          <VoiceTradeInput
            onExtracted={(r) => {
              if (r.pair) setPair(r.pair);
              if (r.direction) setDirection(r.direction);
              setEntry(r.entry != null ? String(r.entry) : "");
              setStop(r.stop != null ? String(r.stop) : "");
              setTp(r.takeProfit != null ? String(r.takeProfit) : "");
              setClose(r.close != null ? String(r.close) : "");
              if (r.session) setSession(r.session);
              if (r.emotionBefore) setEmotionBefore(r.emotionBefore);
              if (r.emotionAfter) setEmotionAfter(r.emotionAfter);
              if (r.mistakes.length) setMistakes(r.mistakes);
              if (r.winsWell.length) setWinsWell(r.winsWell);
              if (r.followedPlan != null) setFollowedPlan(r.followedPlan);
              if (r.notes) setNotes((n) => (n ? `${n}\n${r.notes}` : r.notes!));
              const missing = [
                r.entry == null && "Entry",
                r.stop == null && "Stop loss",
                r.takeProfit == null && "Take profit",
                r.close == null && "Close",
              ].filter(Boolean) as string[];
              setVoiceMissing(missing);
              setVoiceFilled(true);
            }}
          />
          {voiceFilled && (
            <div className="rounded-md border border-champagne/40 bg-surface-2 p-3 text-sm">
              <div className="text-champagne font-medium">AI-filled from your voice note — please review.</div>
              {voiceMissing.length > 0 && (
                <div className="text-soft mt-1">
                  Not clearly heard, left blank — fill in manually: <span className="text-warn">{voiceMissing.join(", ")}</span>
                </div>
              )}
            </div>
          )}
        </div>
      )}

      <form onSubmit={onSubmit} className="grid grid-cols-1 lg:grid-cols-[1fr_340px] gap-5">
        <section className="surface-card p-6 md:p-8 flex flex-col gap-6 tl-fade-up" style={{ animationDelay: "0.1s" }}>
          <SectionTitle>Trade</SectionTitle>

          <div className="grid grid-cols-2 md:grid-cols-3 gap-4">
            <FormField label="Pair">
              <PairSelector value={pair} onChange={setPair} />
            </FormField>
            <FormField label="Direction">
              <div className="flex gap-2 h-11">
                <button type="button" onClick={() => setDirection("buy")}
                  className={cn("flex-1 rounded-md text-sm font-medium border transition-all duration-200",
                    direction === "buy" ? "bg-pos/15 border-pos/40 text-pos tl-pulse-pos" : "border-border text-soft hover:bg-accent")}>
                  Buy
                </button>
                <button type="button" onClick={() => setDirection("sell")}
                  className={cn("flex-1 rounded-md text-sm font-medium border transition-all duration-200",
                    direction === "sell" ? "bg-neg/15 border-neg/40 text-neg tl-pulse-neg" : "border-border text-soft hover:bg-accent")}>
                  Sell
                </button>
              </div>
            </FormField>
            <FormField label="Lot size">
              <Input type="number" step="0.01" value={lot} onChange={(e) => setLot(e.target.value)} className="bg-surface-2 border-border h-11 font-mono" />
            </FormField>

            <FormField label="Entry price">
              <Input type="number" step="any" value={entry} onChange={(e) => setEntry(e.target.value)} required className="bg-surface-2 border-border h-11 font-mono" />
            </FormField>
            <FormField label="Stop loss">
              <Input type="number" step="any" value={stop} onChange={(e) => setStop(e.target.value)} className="bg-surface-2 border-border h-11 font-mono" />
            </FormField>
            <FormField label="Take profit">
              <Input type="number" step="any" value={tp} onChange={(e) => setTp(e.target.value)} className="bg-surface-2 border-border h-11 font-mono" />
            </FormField>

            <FormField label="Close price">
              <div className="flex gap-2">
                <Input type="number" step="any" value={close} onChange={(e) => setClose(e.target.value)} placeholder="Leave blank if open" className="bg-surface-2 border-border h-11 font-mono flex-1 min-w-0" />
                <button
                  type="button"
                  onClick={() => entry && setClose(entry)}
                  disabled={!entry}
                  title="Fill close price with your entry price"
                  className="h-11 shrink-0 rounded-md border border-champagne/40 bg-champagne/10 px-3 text-xs font-medium text-champagne hover:bg-champagne/20 disabled:opacity-40 disabled:cursor-not-allowed transition-colors"
                >
                  Breakeven
                </button>
              </div>
            </FormField>
            <FormField label="Date & time">
              <Input
                type="datetime-local"
                value={date}
                onChange={(e) => setDate(e.target.value)}
                className="bg-surface-2 border-border h-11 w-full min-w-0 text-xs sm:text-sm font-mono px-2 sm:px-3"
              />
            </FormField>
            <FormField label="Session">
              <Select value={session} onValueChange={setSession}>
                <SelectTrigger className="bg-surface-2 border-border h-11"><SelectValue /></SelectTrigger>
                <SelectContent>
                  {SESSIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
                </SelectContent>
              </Select>
            </FormField>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Strategy tag">
              <Input value={strategy} onChange={(e) => setStrategy(e.target.value)} placeholder="e.g. Breakout, ICT, Liquidity sweep" className="bg-surface-2 border-border h-11" />
            </FormField>

          </div>

          <FormField label={`Screenshots (up to 4, with timeframe and notes)`}>
            <ScreenshotEditor slots={shots} onChange={setShots} />
          </FormField>

          <FormField label="Notes">
            <Textarea value={notes} onChange={(e) => setNotes(e.target.value)} rows={3} placeholder="What did you see? What was the setup?" className="bg-surface-2 border-border resize-none" />
          </FormField>

          <SectionTitle>Behavior</SectionTitle>
          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Was this trade part of your plan?">
              <div className="flex gap-2 h-11">
                <button
                  type="button"
                  onClick={() => setFollowedPlan(true)}
                  className={cn(
                    "flex-1 rounded-md text-sm font-medium border transition-all duration-200",
                    followedPlan === true
                      ? "bg-pos/15 border-pos/40 text-pos"
                      : "border-border text-soft hover:bg-accent",
                  )}
                >
                  Yes — followed plan
                </button>
                <button
                  type="button"
                  onClick={() => setFollowedPlan(false)}
                  className={cn(
                    "flex-1 rounded-md text-sm font-medium border transition-all duration-200",
                    followedPlan === false
                      ? "bg-neg/15 border-neg/40 text-neg"
                      : "border-border text-soft hover:bg-accent",
                  )}
                >
                  No — off plan
                </button>
              </div>
            </FormField>
            <FormField label={`Confidence (1–10) · ${confidence}`}>
              <input
                type="range"
                min={1}
                max={10}
                step={1}
                value={confidence}
                onChange={(e) => setConfidence(parseInt(e.target.value))}
                className="w-full h-11 accent-[var(--champagne)]"
              />
            </FormField>
          </div>

          <FormField label="Trade quality">
            <div className="flex flex-wrap items-center gap-2" role="group" aria-label="Trade quality grade">
              {TRADE_QUALITY_GRADES.map((grade) => {
                const selected = tradeGrade === grade;
                const gradeTone = grade === "A+"
                  ? "bg-pos/15 border-pos/40 text-pos"
                  : grade === "B+"
                    ? "bg-champagne/15 border-champagne/40 text-champagne"
                    : "bg-neg/15 border-neg/40 text-neg";
                return (
                  <Button
                    key={grade}
                    type="button"
                    variant="outline"
                    aria-pressed={selected}
                    onClick={() => setTradeGrade((current) => current === grade ? null : grade)}
                    className={cn(
                      "h-9 min-w-14 rounded-full px-4",
                      selected ? gradeTone : "border-border bg-surface-2 text-soft hover:bg-accent",
                    )}
                  >
                    {grade}
                  </Button>
                );
              })}
              {tradeGrade && (
                <Button
                  type="button"
                  variant="ghost"
                  size="sm"
                  aria-label="Clear trade quality grade"
                  onClick={() => setTradeGrade(null)}
                  className="text-soft"
                >
                  <X className="size-3" /> Clear
                </Button>
              )}
            </div>
            <p className="text-xs text-soft">Grade the setup, not the result. A+ = followed every rule, B+ = decent but imperfect, C+ = weak or rule-bending.</p>
          </FormField>

          <SectionTitle>Psychology</SectionTitle>

          <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
            <FormField label="Emotion before">
              <EmotionGrid options={EMOTIONS_BEFORE as readonly string[]} value={emotionBefore} onChange={setEmotionBefore} />
            </FormField>
            <FormField label="Emotion after">
              <EmotionGrid options={EMOTIONS_AFTER as readonly string[]} value={emotionAfter} onChange={setEmotionAfter} />
            </FormField>
          </div>

          <FormField label="Mistakes (multi-select)">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {MISTAKES.map((m, i) => {
                const selected = mistakes.includes(m);
                return (
                  <button
                    key={m + (shakeKey[m] ?? 0)}
                    type="button"
                    onClick={() => toggleMistake(m)}
                    style={{ animationDelay: `${0.15 + i * 0.04}s` }}
                    className={cn(
                      "px-3 py-1.5 rounded-md text-xs font-medium border transition-all duration-150 hover:scale-[1.03] tl-fade-up text-center",
                      selected
                        ? "bg-neg/15 border-neg/40 text-neg tl-shake"
                        : "border-border text-soft hover:bg-accent",
                    )}
                  >
                    {m}
                  </button>
                );
              })}
            </div>
          </FormField>

          <FormField label="What went well">
            <div className="grid grid-cols-2 md:grid-cols-3 gap-2">
              {WINS_WELL.map((w, i) => {
                const selected = winsWell.includes(w);
                return (
                  <button
                    key={w}
                    type="button"
                    onClick={() => toggleWin(w)}
                    style={{ animationDelay: `${0.15 + i * 0.04}s` }}
                    className={cn(
                      "px-3 py-1.5 rounded-md text-xs font-medium border transition-all duration-150 hover:scale-[1.03] tl-fade-up text-center inline-flex items-center justify-center gap-1.5",
                      selected
                        ? "bg-pos/15 border-pos/40 text-pos tl-pulse-green"
                        : "border-border text-soft hover:bg-accent",
                    )}
                  >
                    <span>{w}</span>
                    {selected && <Check className="size-3" />}
                  </button>
                );
              })}
            </div>
          </FormField>
        </section>

        <aside className="flex flex-col gap-5 h-fit lg:sticky lg:top-6 tl-slide-right" style={{ animationDelay: "0.15s" }}>
          <div className="surface-card p-5 flex flex-col gap-4">
            <div className="text-sm font-semibold">Trade Progress</div>
            <div>
              <div className="flex items-center justify-between text-xs text-soft mb-2">
                <span>Progress</span>
                <span className="font-mono text-champagne">{progress}%</span>
              </div>
              <div className="h-1.5 rounded-full bg-surface-2 overflow-hidden">
                <div
                  className="h-full bg-champagne transition-all duration-500"
                  style={{ width: `${progress}%` }}
                />
              </div>
            </div>
            <div className="rounded-lg border border-champagne/40 bg-champagne/5 p-3 flex items-start gap-2.5">
              <AlertTriangle className="size-4 text-champagne mt-0.5 shrink-0" />
              <div>
                <div className="text-xs font-semibold text-champagne">Next Step</div>
                <div className="text-xs text-soft mt-0.5">{nextStep}</div>
              </div>
            </div>
            <div className="flex items-center justify-between text-xs text-soft pt-1">
              <span>Daily trade limit</span>
              <input
                type="number"
                min={1}
                max={50}
                value={dailyLimit}
                onChange={(e) => {
                  const n = parseInt(e.target.value, 10);
                  if (Number.isFinite(n)) {
                    setDailyLimitState(n);
                    setDailyLimit(n);
                  }
                }}
                className="w-14 h-7 text-center bg-surface-2 border border-border rounded-md font-mono text-xs"
              />
            </div>
          </div>

          <div className="surface-card p-5 flex flex-col gap-3">
            <div className="text-sm font-semibold">Trade Summary</div>
            <SummaryRow label="Symbol" value={pair || "—"} />
            <SummaryRow label="Entry" value={isNaN(entryN) ? "—" : String(entryN)} mono />
            <SummaryRow label="Size" value={isNaN(lotN) ? "—" : `${lotN} lot`} mono />
            <SummaryRow
              label="Pips"
              value={
                livePips == null ? "—" : (
                  <span className="inline-flex items-center gap-1">
                    {livePips >= 0
                      ? <ArrowUp className="size-3" />
                      : <ArrowDown className="size-3" />}
                    {`${livePips >= 0 ? "+" : ""}${livePips.toFixed(1)} pips`}
                  </span>
                )
              }
              tone={livePips == null ? undefined : livePips >= 0 ? "pos" : "neg"}
              mono
            />
            <SummaryRow
              label="P&L"
              value={previewPnl == null ? "—" : fmtMoney(previewPnl, { sign: true })}
              tone={previewPnl == null ? undefined : previewPnl > 0 ? "pos" : previewPnl < 0 ? "neg" : "champagne"}
              mono
            />
            <div className="h-px bg-border my-1" />
            <SummaryRow
              label="Risk / Reward (pips)"
              value={
                riskPips != null && rewardPips != null
                  ? `${riskPips.toFixed(1)} / ${rewardPips.toFixed(1)}`
                  : "—"
              }
              mono
            />
            <SummaryRow
              label={<><Target className="size-3 inline mr-1" />Planned RR</>}
              value={
                plannedRR != null
                  ? `1 : ${plannedRR.toFixed(2)}`
                  : <span className="text-soft text-xs">Add entry, stop loss, and take profit to see planned R:R</span>
              }
              mono={plannedRR != null}
            />
            <SummaryRow
              label={<><Target className="size-3 inline mr-1" />Actual RR</>}
              value={
                actualRR != null
                  ? `1 : ${actualRR.toFixed(2)}`
                  : <span className="text-soft text-xs">
                      {stopN == null ? "Add a stop loss to calculate" : "Add a close price to calculate"}
                    </span>
              }
              mono={actualRR != null}
            />
            <div className="h-px bg-border my-1" />
            <SummaryRow
              label="Max Loss"
              value={
                presetMaxLoss != null
                  ? fmtMoney(presetMaxLoss, { sign: true })
                  : maxLoss == null
                  ? "—"
                  : fmtMoney(maxLoss, { sign: true })
              }
              tone={(presetMaxLoss ?? maxLoss) == null ? undefined : "neg"}
              mono
            />
            <SummaryRow
              label="Max Profit"
              value={
                presetMaxProfit != null
                  ? fmtMoney(presetMaxProfit, { sign: true })
                  : maxProfit == null
                  ? "—"
                  : fmtMoney(maxProfit, { sign: true })
              }
              tone={(presetMaxProfit ?? maxProfit) == null ? undefined : "pos"}
              mono
            />
            {suggestedLot != null && (
              <SummaryRow
                label="Suggested lot"
                value={
                  <span className="flex items-center gap-2">
                    <span>{suggestedLot.toFixed(2)}</span>
                    <button
                      type="button"
                      onClick={() => setLot(String(suggestedLot))}
                      className="text-[10px] uppercase tracking-wider text-champagne hover:underline"
                    >
                      Apply
                    </button>
                  </span>
                }
                mono
              />
            )}
            <div className="h-px bg-border my-1" />
            <div className="flex items-center justify-between text-sm">
              <span className="text-soft text-xs">Risk Preset</span>
              <Popover>
                <PopoverTrigger asChild>
                  <button
                    type="button"
                    className="flex items-center gap-1.5 text-xs font-medium hover:text-champagne transition-colors"
                  >
                    {profileBadge && (
                      <span className="size-2 rounded-full" style={{ background: profileBadge.color }} />
                    )}
                    <span>
                      {selectedPreset
                        ? `${selectedPreset.name} (${Number(selectedPreset.risk_pct).toFixed(1)}%)`
                        : "No preset"}
                    </span>
                    <ChevronDown className="size-3 text-faint" />
                  </button>
                </PopoverTrigger>
                <PopoverContent align="end" className="w-64 p-2">
                  <div className="text-[10px] uppercase tracking-wider text-faint px-2 py-1">Switch preset</div>
                  {presets.length === 0 && (
                    <Link to="/trading-lab" className="block px-2 py-2 text-xs text-champagne hover:underline">
                      <Beaker className="size-3 inline mr-1" /> Create your first preset
                    </Link>
                  )}
                  {presets.map((p) => {
                    const prof = riskProfileLabel(Number(p.risk_pct));
                    return (
                      <button
                        key={p.id}
                        type="button"
                        onClick={() => { setPresetId(p.id); setAutoTpApplied(false); }}
                        className={cn(
                          "w-full flex items-center gap-2 px-2 py-2 rounded-md text-left text-sm hover:bg-accent transition-colors",
                          presetId === p.id && "bg-accent",
                        )}
                      >
                        <span className="size-2 rounded-full" style={{ background: prof.color }} />
                        <span className="flex-1 truncate">{p.name}</span>
                        <span className="text-xs text-soft font-mono">{Number(p.risk_pct).toFixed(1)}%</span>
                      </button>
                    );
                  })}
                  <div className="border-t border-border mt-1 pt-1">
                    <Link to="/trading-lab" className="block px-2 py-1.5 text-xs text-soft hover:text-champagne">
                      <Beaker className="size-3 inline mr-1" /> Manage presets
                    </Link>
                  </div>
                </PopoverContent>
              </Popover>
            </div>
          </div>

          <div className="surface-card p-5 flex flex-col gap-3">
            <div className="flex items-center gap-2 text-sm font-semibold">
              <BarChart3 className="size-4 text-champagne" />
              Edge Context
            </div>
            <EdgeInsights overall={overall} expanded={edgeExpanded} onToggle={() => setEdgeExpanded((v) => !v)} />
          </div>

          <div className="flex gap-2">
            {isEdit && (
              <Button
                type="button"
                variant="outline"
                onClick={() => navigate({ to: "/trades" })}
                className="flex-1 h-11"
              >
                Cancel
              </Button>
            )}
            <Button
              type="submit"
              disabled={submitting}
              className={cn(
                "flex-1 bg-champagne text-primary-foreground hover:bg-champagne/90 h-11 transition-all",
                progress === 100 && !submitting && "tl-pulse-champagne"
              )}
            >
              {submitting && <Loader2 className="size-4 mr-2 animate-spin" />}
              {isEdit ? "Update Trade" : "Save trade"}
            </Button>
          </div>
        </aside>
      </form>

      <BehaviorWarningModal
        open={pendingWarnings != null}
        warnings={pendingWarnings ?? []}
        onCancel={() => setPendingWarnings(null)}
        onContinue={() => {
          setPendingWarnings(null);
          void performSave();
        }}
      />
    </div>
  );
}

function SectionTitle({ children }: { children: ReactNode }) {
  return (
    <div className="text-[11px] uppercase tracking-[0.18em] text-faint font-medium border-b border-border pb-2 tl-section-title">
      {children}
    </div>
  );
}

function FormField({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-1.5">
      <Label className="text-xs uppercase tracking-[0.1em] text-faint">{label}</Label>
      {children}
    </div>
  );
}

function SummaryRow({
  label,
  value,
  tone,
  mono,
}: {
  label: ReactNode;
  value: ReactNode;
  tone?: "pos" | "neg" | "champagne";
  mono?: boolean;
}) {
  return (
    <div className="flex items-center justify-between text-sm">
      <span className="text-soft text-xs">{label}</span>
      <span
        className={cn(
          "text-sm font-medium",
          mono && "font-mono tabular-nums",
          tone === "pos" && "text-pos",
          tone === "neg" && "text-neg",
          tone === "champagne" && "text-champagne",
          !tone && "text-foreground",
        )}
      >
        {value ?? "—"}
      </span>
    </div>
  );
}

function EmotionGrid({
  options,
  value,
  onChange,
}: {
  options: readonly string[];
  value: string | undefined;
  onChange: (v: string) => void;
}) {
  return (
    <div className="grid grid-cols-4 gap-2">
      {options.map((o, i) => {
        const color = EMOTION_COLORS[o] ?? "#6B7280";
        const selected = value === o;
        return (
          <button
            key={o}
            type="button"
            onClick={() => onChange(o)}
            style={{
              animationDelay: `${0.05 * i}s`,
              ...(selected
                ? {
                    background: `color-mix(in oklab, ${color} 18%, transparent)`,
                    borderColor: `color-mix(in oklab, ${color} 55%, transparent)`,
                    color,
                    boxShadow: `0 0 12px 0 color-mix(in oklab, ${color} 35%, transparent)`,
                  }
                : {}),
            }}
            className={cn(
              "px-2 py-2 rounded-md text-xs font-medium border transition-all duration-150 tl-fade-up text-center",
              selected
                ? "tl-emotion-pop"
                : "border-border text-soft hover:bg-accent hover:scale-[1.03]",
            )}
          >
            {o}
          </button>
        );
      })}
    </div>
  );
}

function EdgeInsights({
  overall,
  expanded,
  onToggle,
}: {
  overall: ReturnType<typeof computeOverallEdge>;
  expanded: boolean;
  onToggle: () => void;
}) {
  const rows: { tone: "good" | "warn" | "neutral"; title: string; detail?: string }[] = [];

  if (overall.bestPair) {
    rows.push({
      tone: "good",
      title: `Your best pair: ${overall.bestPair.pair} (${overall.bestPair.avgPnl >= 0 ? "+" : ""}$${overall.bestPair.avgPnl.toFixed(0)} avg)`,
      detail: `${overall.bestPair.winRate.toFixed(0)}% win rate · ${overall.bestPair.sample} trades`,
    });
  }
  if (overall.bestSession) {
    rows.push({
      tone: "good",
      title: `Your best session: ${overall.bestSession.session} (${overall.bestSession.winRate.toFixed(0)}% win rate)`,
      detail: `${overall.bestSession.avgPnl >= 0 ? "+" : ""}$${overall.bestSession.avgPnl.toFixed(0)} avg per trade`,
    });
  }
  if (overall.highRR) {
    rows.push({
      tone: "good",
      title: `Trades with R:R above 2 win ${overall.highRR.winRate.toFixed(0)}% of the time`,
      detail: `Across ${overall.highRR.sample} trades — lean on patient targets.`,
    });
  }
  // Current setup
  if (overall.current.winRate != null) {
    const wr = overall.current.winRate;
    rows.push({
      tone: wr < 50 ? "warn" : "good",
      title: `${overall.current.label}: ${wr.toFixed(0)}% win rate${wr < 50 ? " — trade carefully" : ""}`,
      detail: `${overall.current.sample} trades in last 90d`,
    });
  } else {
    rows.push({
      tone: "neutral",
      title: `Building edge data for ${overall.current.label}`,
      detail: `Need ${overall.current.needs} more trade${overall.current.needs === 1 ? "" : "s"} to compute.`,
    });
  }
  if (overall.emotion) {
    rows.push({
      tone: overall.emotion.bestWin - overall.emotion.worstWin >= 15 ? "warn" : "neutral",
      title: `When ${overall.emotion.bestName} you win ${overall.emotion.bestWin.toFixed(0)}% — when ${overall.emotion.worstName} only ${overall.emotion.worstWin.toFixed(0)}%`,
      detail: "Psychology drives your edge in real time.",
    });
  }

  if (rows.length === 0) {
    return (
      <div className="rounded-lg bg-surface-2 border border-border p-4 text-center">
        <div className="text-xs text-soft">Log a few more trades to unlock edge insights.</div>
      </div>
    );
  }

  const visible = expanded ? rows : rows.slice(0, 2);

  return (
    <div className="flex flex-col gap-2">
      {visible.map((r, i) => (
        <div
          key={i}
          className={cn(
            "rounded-lg border bg-surface-2 p-3 tl-fade-up",
            r.tone === "good" && "border-pos/30",
            r.tone === "warn" && "border-champagne/30",
            r.tone === "neutral" && "border-border",
          )}
          style={{ animationDelay: `${i * 0.05}s` }}
        >
          <div className="flex items-start gap-2">
            {r.tone === "good" && <TrendingUp className="size-3.5 text-pos mt-0.5 shrink-0" />}
            {r.tone === "warn" && <AlertTriangle className="size-3.5 text-champagne mt-0.5 shrink-0" />}
            {r.tone === "neutral" && <Brain className="size-3.5 text-soft mt-0.5 shrink-0" />}
            <div className="flex-1 min-w-0">
              <div className={cn(
                "text-xs font-medium leading-snug",
                r.tone === "good" && "text-pos",
                r.tone === "warn" && "text-champagne",
                r.tone === "neutral" && "text-foreground",
              )}>
                {r.title}
              </div>
              {r.detail && <div className="text-[11px] text-faint mt-0.5">{r.detail}</div>}
            </div>
          </div>
        </div>
      ))}
      {rows.length > 2 && (
        <button
          type="button"
          onClick={onToggle}
          className="text-[11px] text-soft hover:text-champagne transition-colors inline-flex items-center justify-center gap-1 pt-1"
        >
          {expanded ? <>Show less <ChevronUp className="size-3" /></> : <>Show {rows.length - 2} more insight{rows.length - 2 === 1 ? "" : "s"} <ChevronDown className="size-3" /></>}
        </button>
      )}
    </div>
  );
}
