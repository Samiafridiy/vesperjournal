import { createFileRoute, Link } from "@tanstack/react-router";
import { RouteGate } from "@/components/RouteGate";
import { AppShell } from "@/components/AppShell";
import { useTrades } from "@/hooks/use-trades";
import { fmtMoney, PAIRS, SESSIONS, type Trade } from "@/lib/trade-utils";
import { useEffect, useMemo, useState } from "react";
import { Input } from "@/components/ui/input";
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select";
import { Button } from "@/components/ui/button";
import { Badge } from "@/components/ui/badge";
import { Checkbox } from "@/components/ui/checkbox";
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from "@/components/ui/alert-dialog";
import { PlusCircle, Search, Trash2, Pencil } from "lucide-react";
import { supabase } from "@/integrations/supabase/client";
import { toast } from "sonner";
import { cn } from "@/lib/utils";
import { useNavigate } from "@tanstack/react-router";
import { autoTagsFor, type AutoTag } from "@/lib/auto-tags";
import { z } from "zod";
import { ScreenshotGallery, useTradeScreenshots } from "@/components/TradeScreenshots";
import { TradeAiReview } from "@/components/TradeAiReview";
import { isTradeQualityGrade, TRADE_QUALITY_GRADES } from "@/lib/trade-quality";

export const Route = createFileRoute("/trades")({
  validateSearch: z.object({
    date: z.string().optional(),
  }),
  head: () => ({
    meta: [
      { title: "Trade history — Vesper Journal" },
      { name: "description", content: "All your logged trades, filterable and searchable." },
      { property: "og:title", content: "Trade history — Vesper Journal" },
      { property: "og:description", content: "All your logged trades, filterable and searchable." },
      { property: "og:type", content: "website" },
      { name: "twitter:card", content: "summary" },
    ],
  }),
  component: () => (
    <RouteGate>
      <AppShell>
        <TradesList />
      </AppShell>
    </RouteGate>
  ),
});

const ALL = "__all";
const UNGRADED = "__ungraded";

function TradesList() {
  const { trades, loading } = useTrades();
  const navigate = useNavigate();
  const { date: dateF } = Route.useSearch();
  const [q, setQ] = useState("");
  const [pairF, setPairF] = useState<string>(ALL);
  const [sessionF, setSessionF] = useState<string>(ALL);
  const [resultF, setResultF] = useState<string>(ALL);
  const [gradeF, setGradeF] = useState<string>(ALL);
  const [selected, setSelected] = useState<Trade | null>(null);
  const [checkedIds, setCheckedIds] = useState<Set<string>>(new Set());
  const [confirmBulkDelete, setConfirmBulkDelete] = useState(false);
  const [bulkDeleting, setBulkDeleting] = useState(false);
  const [screenshotUrl, setScreenshotUrl] = useState<string | null>(null);
  const { slots: shotSlots } = useTradeScreenshots(selected?.id, selected?.screenshot_url);

  useEffect(() => {
    let cancelled = false;
    setScreenshotUrl(null);
    const raw = selected?.screenshot_url;
    if (!raw) return;
    // Backward compat: older rows stored a full URL. New rows store only the
    // object path — resolve to a short-lived signed URL on demand.
    if (/^https?:\/\//i.test(raw)) {
      setScreenshotUrl(raw);
      return;
    }
    (async () => {
      const { data } = await supabase.storage
        .from("screenshots")
        .createSignedUrl(raw, 60 * 15);
      if (!cancelled) setScreenshotUrl(data?.signedUrl ?? null);
    })();
    return () => {
      cancelled = true;
    };
  }, [selected?.screenshot_url]);

  const filtered = useMemo(() => {
    return trades.filter((t) => {
      if (pairF !== ALL && t.pair !== pairF) return false;
      if (sessionF !== ALL && t.session !== sessionF) return false;
      if (resultF !== ALL && t.result !== resultF) return false;
      if (gradeF === UNGRADED && t.trade_grade != null) return false;
      if (gradeF !== ALL && gradeF !== UNGRADED && t.trade_grade !== gradeF) return false;
      if (dateF) {
        const d = new Date(t.trade_date);
        const y = d.getFullYear();
        const m = String(d.getMonth() + 1).padStart(2, "0");
        const day = String(d.getDate()).padStart(2, "0");
        if (`${y}-${m}-${day}` !== dateF) return false;
      }
      if (q && !`${t.pair} ${t.strategy ?? ""} ${t.notes ?? ""}`.toLowerCase().includes(q.toLowerCase())) return false;
      return true;
    });
  }, [trades, q, pairF, sessionF, resultF, gradeF, dateF]);

  async function deleteTrade(id: string) {
    const { error } = await supabase.from("trades").delete().eq("id", id);
    if (error) toast.error(error.message);
    else toast.success("Trade deleted.");
    setSelected(null);
  }

  function toggleChecked(id: string, on: boolean) {
    setCheckedIds((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  const visibleChecked = filtered.filter((t) => checkedIds.has(t.id));
  const allVisibleChecked = filtered.length > 0 && visibleChecked.length === filtered.length;

  function toggleSelectAll(on: boolean) {
    setCheckedIds(on ? new Set(filtered.map((t) => t.id)) : new Set());
  }

  async function deleteSelected() {
    const ids = Array.from(checkedIds);
    if (ids.length === 0) return;
    setBulkDeleting(true);
    const { error } = await supabase.from("trades").delete().in("id", ids);
    setBulkDeleting(false);
    setConfirmBulkDelete(false);
    if (error) {
      toast.error(error.message);
      return;
    }
    toast.success(`${ids.length} trade${ids.length === 1 ? "" : "s"} deleted.`);
    setCheckedIds(new Set());
    if (selected && checkedIds.has(selected.id)) setSelected(null);
  }

  return (
    <div className="px-5 md:px-10 py-8 md:py-10 max-w-[1400px] mx-auto">
      <header className="flex flex-col md:flex-row md:items-end md:justify-between gap-4 border-b border-border pb-6 mb-8">
        <div>
          <div className="text-[11px] uppercase tracking-[0.18em] text-soft mb-2">Journal</div>
          <h1 className="text-3xl md:text-4xl font-semibold tracking-tight">Trade history</h1>
        </div>
        <Link to="/trade/new">
          <Button className="bg-champagne text-primary-foreground hover:bg-champagne/90 gap-2 h-11">
            <PlusCircle className="size-4" /> Log a trade
          </Button>
        </Link>
      </header>

      {/* Filters */}
      <div className="grid grid-cols-2 md:grid-cols-5 gap-3 mb-5">
        <div className="relative col-span-2 md:col-span-1">
          <Search className="size-4 absolute left-3 top-1/2 -translate-y-1/2 text-faint" />
          <Input
            value={q}
            onChange={(e) => setQ(e.target.value)}
            placeholder="Search pair, strategy, notes…"
            className="bg-surface border-border h-10 pl-9"
          />
        </div>
        <Select value={pairF} onValueChange={setPairF}>
          <SelectTrigger className="bg-surface border-border h-10"><SelectValue placeholder="Pair" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All pairs</SelectItem>
            {PAIRS.map((p) => <SelectItem key={p} value={p}>{p}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={sessionF} onValueChange={setSessionF}>
          <SelectTrigger className="bg-surface border-border h-10"><SelectValue placeholder="Session" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All sessions</SelectItem>
            {SESSIONS.map((s) => <SelectItem key={s} value={s}>{s}</SelectItem>)}
          </SelectContent>
        </Select>
        <Select value={resultF} onValueChange={setResultF}>
          <SelectTrigger className="bg-surface border-border h-10"><SelectValue placeholder="Result" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All results</SelectItem>
            <SelectItem value="win">Wins</SelectItem>
            <SelectItem value="loss">Losses</SelectItem>
            <SelectItem value="breakeven">Breakeven</SelectItem>
          </SelectContent>
        </Select>
        <Select value={gradeF} onValueChange={setGradeF}>
          <SelectTrigger className="bg-surface border-border h-10"><SelectValue placeholder="Grade" /></SelectTrigger>
          <SelectContent>
            <SelectItem value={ALL}>All grades</SelectItem>
            {TRADE_QUALITY_GRADES.map((grade) => <SelectItem key={grade} value={grade}>{grade}</SelectItem>)}
            <SelectItem value={UNGRADED}>Ungraded</SelectItem>
          </SelectContent>
        </Select>
      </div>

      {/* Bulk action bar */}
      {checkedIds.size > 0 && (
        <div className="sticky top-0 z-20 mb-3 flex items-center justify-between gap-3 rounded-lg border border-champagne/30 bg-surface px-4 py-2.5">
          <span className="text-sm font-medium">
            {checkedIds.size} trade{checkedIds.size === 1 ? "" : "s"} selected
          </span>
          <div className="flex items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => setCheckedIds(new Set())}
            >
              Clear selection
            </Button>
            <Button
              size="sm"
              className="bg-neg/90 text-primary-foreground hover:bg-neg gap-2"
              onClick={() => setConfirmBulkDelete(true)}
            >
              <Trash2 className="size-4" /> Delete selected
            </Button>
          </div>
        </div>
      )}

      {/* Table */}
      <div className="surface-card overflow-hidden">
        <div className="overflow-x-auto">
          <table className="w-full text-sm">
            <thead>
              <tr className="text-xs uppercase tracking-wider text-faint border-b border-border">
                <th className="w-10 px-3 py-3">
                  <Checkbox
                    checked={allVisibleChecked}
                    onCheckedChange={(v) => toggleSelectAll(v === true)}
                    aria-label="Select all visible trades"
                  />
                </th>
                <th className="text-left font-medium px-5 py-3">Date</th>
                <th className="text-left font-medium px-5 py-3">Pair</th>
                <th className="text-left font-medium px-5 py-3">Side</th>
                <th className="text-right font-medium px-5 py-3">Lot</th>
                <th className="text-right font-medium px-5 py-3">Entry</th>
                <th className="text-right font-medium px-5 py-3">Close</th>
                <th className="text-right font-medium px-5 py-3">R:R</th>
                <th className="text-right font-medium px-5 py-3">P&L</th>
              </tr>
            </thead>
            <tbody>
              {loading && (
                <tr><td colSpan={9} className="text-center py-10 text-soft">Loading…</td></tr>
              )}
              {!loading && filtered.length === 0 && (
                <tr><td colSpan={9} className="text-center py-12 text-soft">No trades match your filters.</td></tr>
              )}
              {filtered.map((t) => (
                <tr key={t.id} onClick={() => setSelected(t)}
                  className="border-b border-border last:border-0 hover:bg-surface-2 cursor-pointer transition-colors">
                  <td className="w-10 px-3 py-3" onClick={(e) => e.stopPropagation()}>
                    <Checkbox
                      checked={checkedIds.has(t.id)}
                      onCheckedChange={(v) => toggleChecked(t.id, v === true)}
                      aria-label={`Select trade ${t.pair}`}
                    />
                  </td>
                  <td className="px-5 py-3 text-soft font-mono text-xs">{new Date(t.trade_date).toLocaleDateString()}</td>
                  <td className="px-5 py-3 font-medium">
                    <div className="flex flex-col gap-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        <span>{t.pair}</span>
                        <TradeGradeBadge grade={t.trade_grade} />
                      </div>
                      <TagChips tags={autoTagsFor(t)} />
                    </div>
                  </td>
                  <td className="px-5 py-3 uppercase text-xs">
                    <span className={cn("px-2 py-0.5 rounded-md", t.direction === "buy" ? "bg-pos/10 text-pos" : "bg-neg/10 text-neg")}>
                      {t.direction}
                    </span>
                  </td>
                  <td className="px-5 py-3 text-right font-mono text-soft">{t.lot_size}</td>
                  <td className="px-5 py-3 text-right font-mono text-soft">{t.entry_price}</td>
                  <td className="px-5 py-3 text-right font-mono text-soft">{t.close_price ?? "—"}</td>
                  <td className="px-5 py-3 text-right font-mono text-soft">{t.rr?.toFixed(2) ?? "—"}</td>
                  <td className={cn("px-5 py-3 text-right font-mono font-medium",
                    t.pnl == null ? "text-soft" : (t.pnl ?? 0) > 0.0001 ? "text-pos" : (t.pnl ?? 0) < -0.0001 ? "text-neg" : "text-champagne")}>
                    {t.pnl != null && Math.abs(t.pnl) <= 0.0001 ? "BE · $0.00" : fmtMoney(t.pnl, { sign: true })}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </div>

      {/* Bulk delete confirmation */}
      <AlertDialog open={confirmBulkDelete} onOpenChange={setConfirmBulkDelete}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Delete {checkedIds.size} trade{checkedIds.size === 1 ? "" : "s"}?</AlertDialogTitle>
            <AlertDialogDescription>
              This cannot be undone. The selected trades will be permanently removed from your journal.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <AlertDialogFooter>
            <AlertDialogCancel disabled={bulkDeleting}>Cancel</AlertDialogCancel>
            <AlertDialogAction
              onClick={(e) => {
                e.preventDefault();
                deleteSelected();
              }}
              disabled={bulkDeleting}
              className="bg-neg/90 text-primary-foreground hover:bg-neg"
            >
              {bulkDeleting ? "Deleting…" : "Confirm"}
            </AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>

      {/* Detail drawer */}
      {selected && (
        <div className="fixed inset-0 z-50 bg-background/80 backdrop-blur-sm flex items-center justify-center p-4" onClick={() => setSelected(null)}>
          <div className="surface-card-elevated top-accent max-w-xl w-full p-6 md:p-8 max-h-[90vh] overflow-y-auto" onClick={(e) => e.stopPropagation()}>
            <div className="flex items-start justify-between mb-5">
              <div>
                <div className="text-xs uppercase tracking-wider text-soft">Trade detail</div>
                <h3 className="text-2xl font-semibold tracking-tight mt-1">
                  {selected.pair}
                  <span className="text-soft text-base uppercase">{selected.direction}</span>
                </h3>
                <div className="flex flex-wrap items-center gap-2 mt-1">
                  <div className="text-xs text-faint font-mono">{new Date(selected.trade_date).toLocaleString()}</div>
                  <TradeGradeBadge grade={selected.trade_grade} />
                </div>
              </div>
              <Button variant="ghost" size="sm" onClick={() => setSelected(null)}>✕</Button>
            </div>

            <div className="grid grid-cols-2 gap-3 mb-5">
              <Stat label="P&L" value={fmtMoney(selected.pnl, { sign: true })} tone={(selected.pnl ?? 0) >= 0 ? "pos" : "neg"} />
              <Stat label="R:R" value={selected.rr?.toFixed(2) ?? "—"} />
              <Stat label="Entry" value={String(selected.entry_price)} />
              <Stat label="Close" value={selected.close_price?.toString() ?? "—"} />
              <Stat label="Stop" value={selected.stop_loss?.toString() ?? "—"} />
              <Stat label="TP" value={selected.take_profit?.toString() ?? "—"} />
            </div>

            <div className="grid grid-cols-2 gap-3 text-sm mb-5">
              <Meta label="Session" value={selected.session ?? "—"} />
              <Meta label="Strategy" value={selected.strategy ?? "—"} />
              <Meta label="Emotion before" value={selected.emotion_before ?? "—"} />
              <Meta label="Emotion after" value={selected.emotion_after ?? "—"} />
            </div>

            {selected.mistakes && selected.mistakes.length > 0 && (
              <div className="mb-5">
                <div className="text-xs uppercase tracking-wider text-faint mb-2">Mistakes</div>
                <div className="flex flex-wrap gap-2">
                  {selected.mistakes.map((m) => (
                    <span key={m} className="px-2.5 py-1 rounded-full bg-neg/10 text-neg text-xs">{m}</span>
                  ))}
                </div>
              </div>
            )}

            {selected.notes && (
              <div className="mb-5">
                <div className="text-xs uppercase tracking-wider text-faint mb-2">Notes</div>
                <p className="text-sm text-soft leading-relaxed">{selected.notes}</p>
              </div>
            )}

            {shotSlots.length > 0 ? (
              <ScreenshotGallery slots={shotSlots} />
            ) : selected.screenshot_url && screenshotUrl ? (
              <a href={screenshotUrl} target="_blank" rel="noreferrer" className="block mb-5">
                <img src={screenshotUrl} alt="Trade screenshot" className="rounded-lg border border-border w-full" />
              </a>
            ) : null}

            <TradeAiReview tradeId={selected.id} hasScreenshots={shotSlots.length > 0 || !!selected.screenshot_url} />

            <div className="flex gap-2">
              <Button
                className="flex-1 bg-champagne text-primary-foreground hover:bg-champagne/90 gap-2"
                onClick={() => navigate({ to: "/trade/new", search: { id: selected.id } })}
              >
                <Pencil className="size-4" /> Edit trade
              </Button>
              <Button variant="ghost" className="text-neg hover:bg-neg/10 hover:text-neg gap-2"
                onClick={() => deleteTrade(selected.id)}>
                <Trash2 className="size-4" /> Delete
              </Button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
}

function Stat({ label, value, tone = "neutral" }: { label: string; value: string; tone?: "pos" | "neg" | "neutral" }) {
  return (
    <div className="bg-surface border border-border rounded-lg p-3">
      <div className="text-[10px] uppercase tracking-wider text-faint">{label}</div>
      <div className={cn("font-mono text-lg tabular-nums mt-1",
        tone === "pos" && "text-pos", tone === "neg" && "text-neg")}>{value}</div>
    </div>
  );
}
function Meta({ label, value }: { label: string; value: string }) {
  return (
    <div className="flex items-baseline justify-between border-b border-border pb-2">
      <span className="text-xs text-faint uppercase tracking-wider">{label}</span>
      <span className="text-foreground">{value}</span>
    </div>
  );
}

function TagChips({ tags }: { tags: AutoTag[] }) {
  if (tags.length === 0) return null;
  return (
    <div className="flex flex-wrap gap-1">
      {tags.map((tag, i) => (
        <span
          key={`${tag.label}-${i}`}
          className={cn(
            "px-1.5 py-0.5 rounded-md text-[10px] font-medium tracking-wide border",
            tag.tone === "pos" && "bg-pos/10 text-pos border-pos/20",
            tag.tone === "neg" && "bg-neg/10 text-neg border-neg/20",
            tag.tone === "champagne" &&
              "bg-champagne/10 text-champagne border-champagne/20",
            tag.tone === "neutral" &&
              "bg-surface-2 text-soft border-border",
          )}
        >
          {tag.label}
        </span>
      ))}
    </div>
  );
}

function TradeGradeBadge({ grade }: { grade: string | null }) {
  if (!isTradeQualityGrade(grade)) return null;
  const tone = grade === "A+"
    ? "border-pos/20 bg-pos/10 text-pos"
    : grade === "B+"
      ? "border-champagne/20 bg-champagne/10 text-champagne"
      : "border-neg/20 bg-neg/10 text-neg";
  return (
    <Badge aria-label={`Trade quality ${grade}`} className={cn("h-5 rounded-md px-1.5 py-0 text-[10px]", tone)}>
      {grade}
    </Badge>
  );
}