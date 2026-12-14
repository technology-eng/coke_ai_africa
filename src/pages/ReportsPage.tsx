import { useEffect, useMemo, useState } from "react";
import { keepPreviousData, useQuery, useQueryClient } from "@tanstack/react-query";
import { useSearchParams } from "react-router-dom";
import { Download, Loader2 } from "lucide-react";
import type { AxiosError } from "axios";

import { TopNav } from "@/components/TopNav";
import { FilterSidebar } from "@/components/dashboard/FilterSidebar";
import { PanelError, PanelSpinner } from "@/components/dashboard/States";
import { Button } from "@/components/ui/button";
import { useDashboardFilters } from "@/hooks/useDashboardFilters";
import { hasFilters } from "@/lib/region";
import { cn } from "@/lib/utils";
import { exportReport, getMeta, getReport, getReportTitles, type ApiParams } from "@/services/api";
import type { ReportChart, ReportMode, ReportSection } from "@/types/maxdiff";

const SIDEBAR_KEY = "coke-africa:sidebar-collapsed";
const EXPORT_NAME = "Africa Benefit Platforms Report.pptx";
const FALLBACK_COLORS = ["#E41E2B", "#1F77B4", "#2CA02C", "#FF7F0E", "#9467BD", "#8C564B", "#17BECF", "#7F7F7F"];

function tint(hex: string, alpha = 0.25): string {
  const h = hex.replace("#", "");
  const full = h.length === 3 ? h.split("").map((c) => c + c).join("") : h;
  const n = parseInt(full.slice(0, 6), 16);
  if (Number.isNaN(n)) return "transparent";
  return `rgba(${(n >> 16) & 255}, ${(n >> 8) & 255}, ${n & 255}, ${alpha})`;
}

async function blobErrorMessage(error: unknown): Promise<string> {
  const err = error as AxiosError<unknown>;
  const body = err?.response?.data;
  if (body instanceof Blob) {
    try {
      const parsed = JSON.parse(await body.text());
      if (parsed?.message) return parsed.message;
    } catch {
      return err.message;
    }
  }
  return err?.message || "Export failed.";
}

export function ReportsPage() {
  const queryClient = useQueryClient();
  const [searchParams, setSearchParams] = useSearchParams();
  const [sidebarCollapsed, setSidebarCollapsed] = useState(
    () => typeof window !== "undefined" && window.localStorage.getItem(SIDEBAR_KEY) === "1"
  );
  useEffect(() => {
    try {
      window.localStorage.setItem(SIDEBAR_KEY, sidebarCollapsed ? "1" : "0");
    } catch {
      return;
    }
  }, [sidebarCollapsed]);

  const {
    draft,
    isDirty,
    apply,
    discard,
    params: filterParams,
    activeCount,
    toggleDemo,
    toggleSubcategory,
    setDemo,
    setSegment,
    clearAll,
    clearLocks,
  } = useDashboardFilters();

  const mode: ReportMode = searchParams.get("mode") === "aggregated" ? "aggregated" : "separate";
  const setMode = (next: ReportMode) =>
    setSearchParams(
      (prev) => {
        const p = new URLSearchParams(prev);
        p.set("mode", next);
        return p;
      },
      { replace: true }
    );

  const baseParams = useMemo<ApiParams>(() => {
    const rest: ApiParams = { ...filterParams };
    delete rest.subcategory;
    return rest;
  }, [filterParams]);
  const reportParams = useMemo<ApiParams>(() => ({ ...baseParams, mode }), [baseParams, mode]);
  const metaKey = useMemo(() => JSON.stringify(baseParams), [baseParams]);
  const reportKey = useMemo(() => JSON.stringify(reportParams), [reportParams]);

  const meta = useQuery({
    queryKey: ["meta", metaKey],
    queryFn: () => getMeta(baseParams),
    placeholderData: keepPreviousData,
  });

  const report = useQuery({
    queryKey: ["report", reportKey],
    queryFn: () => getReport(reportParams),
  });

  const titles = useQuery({
    queryKey: ["report-titles", reportKey],
    queryFn: () => getReportTitles(reportParams),
    enabled: !!report.data,
    retry: false,
    staleTime: Infinity,
  });

  const sections = report.data?.sections ?? [];
  const displayTitles = useMemo(() => {
    const out: Record<string, string> = {};
    for (const s of sections) out[s.id] = titles.data?.titles?.[s.id] || s.default_title;
    return out;
  }, [sections, titles.data]);

  const [exporting, setExporting] = useState(false);
  const [exportError, setExportError] = useState<string | null>(null);
  const onExport = async () => {
    setExporting(true);
    setExportError(null);
    try {
      const blob = await exportReport(reportParams, displayTitles);
      const url = URL.createObjectURL(blob);
      const a = document.createElement("a");
      a.href = url;
      a.download = EXPORT_NAME;
      document.body.appendChild(a);
      a.click();
      a.remove();
      URL.revokeObjectURL(url);
    } catch (e) {
      setExportError(await blobErrorMessage(e));
    } finally {
      setExporting(false);
    }
  };

  const anyFetching = meta.isFetching || report.isFetching;
  const titlesPending = titles.isFetching && !titles.data;

  return (
    <div className="min-h-screen bg-background">
      <TopNav title="Reports" refreshing={anyFetching} onRefresh={() => queryClient.invalidateQueries()} />

      <div className="flex items-start">
        {hasFilters() && (
          <FilterSidebar
            meta={meta.data}
            draft={draft}
            activeCount={activeCount}
            filteredN={meta.data?.filtered_n}
            isDirty={isDirty}
            isFetching={anyFetching}
            collapsed={sidebarCollapsed}
            onCollapsedChange={setSidebarCollapsed}
            onToggle={toggleDemo}
            onToggleSubcategory={toggleSubcategory}
            onSetDemo={setDemo}
            onSegment={setSegment}
            showSegmentFilter={false}
            showSubcategoryFilter={false}
            onClear={clearAll}
            onApply={apply}
            onDiscard={discard}
            onClearLocks={clearLocks}
            lockedLabels={[]}
          />
        )}

        <main className="min-w-0 flex-1 px-7 pb-24 pt-7">
          <div className="mb-6 flex flex-wrap items-center gap-3">
            <div className="inline-flex rounded-md border bg-card p-0.5">
              {(["aggregated", "separate"] as ReportMode[]).map((m) => (
                <button
                  key={m}
                  onClick={() => setMode(m)}
                  className={cn(
                    "rounded px-3 py-1.5 text-sm transition",
                    mode === m ? "bg-primary font-semibold text-primary-foreground shadow-sm" : "text-muted-foreground hover:bg-muted"
                  )}
                >
                  {m === "aggregated" ? "Aggregated" : "Separate"}
                </button>
              ))}
            </div>
            <Button variant="outline" onClick={onExport} disabled={exporting || !report.data}>
              {exporting ? <Loader2 className="h-4 w-4 animate-spin" /> : <Download className="h-4 w-4" />}
              {exporting ? "Exporting…" : "Export PPTX"}
            </Button>
            {titlesPending && (
              <span className="flex items-center gap-1.5 text-xs text-muted-foreground">
                <Loader2 className="h-3 w-3 animate-spin" /> generating titles…
              </span>
            )}
            {exportError && <span className="text-xs text-destructive">{exportError}</span>}
          </div>

          {report.isPending ? (
            <PanelSpinner label="Building report…" />
          ) : report.error ? (
            <PanelError error={report.error} onRetry={() => report.refetch()} />
          ) : (
            <div className={cn("space-y-8", report.isFetching && "opacity-60 transition-opacity")}>
              {sections.map((s) => (
                <SlideCard
                  key={s.id}
                  section={s}
                  title={displayTitles[s.id]}
                  titlePending={titlesPending}
                  filtersNote={report.data?.filters_note ?? null}
                  platformColors={report.data?.platform_colors ?? {}}
                />
              ))}
            </div>
          )}
        </main>
      </div>
    </div>
  );
}

function SlideCard({
  section,
  title,
  titlePending,
  filtersNote,
  platformColors,
}: {
  section: ReportSection;
  title: string;
  titlePending: boolean;
  filtersNote: string | null;
  platformColors: Record<string, string>;
}) {
  return (
    <section className="mx-auto flex min-h-[540px] w-full max-w-[1120px] flex-col rounded-lg border bg-white p-8 shadow-sm">
      <header className="mb-5">
        <h2 className="text-xl font-semibold leading-snug text-foreground">{title}</h2>
        {titlePending && <div className="mt-0.5 text-[11px] italic text-muted-foreground">generating title…</div>}
        {section.subtitle && <p className="mt-1 text-sm text-muted-foreground">{section.subtitle}</p>}
      </header>

      <div className="flex-1">
        {!section.available ? (
          <div className="rounded-md border border-dashed p-6 text-center text-sm text-muted-foreground">
            {section.note || "Not available for this selection."}
          </div>
        ) : (
          <>
            {section.chart && <LineChart chart={section.chart} platformColors={platformColors} />}
            {section.rows.length > 0 && <SectionTable section={section} />}
            {section.legend && section.legend.length > 0 && (
              <div className="mt-3 flex flex-wrap gap-x-4 gap-y-1.5">
                {section.legend.map((l) => (
                  <span key={l.label} className="flex items-center gap-1.5 text-xs text-muted-foreground">
                    <span className="h-3 w-3 rounded-sm" style={{ backgroundColor: l.color }} />
                    {l.label}
                  </span>
                ))}
              </div>
            )}
          </>
        )}
      </div>

      {(filtersNote || section.footnote) && (
        <footer className="mt-6 space-y-0.5 border-t pt-3 text-[11px] text-muted-foreground">
          {section.footnote && <div>{section.footnote}</div>}
          {filtersNote && <div>Filters applied: {filtersNote}</div>}
        </footer>
      )}
    </section>
  );
}

function SectionTable({ section }: { section: ReportSection }) {
  return (
    <div className="overflow-x-auto">
      <table className="w-full border-collapse text-sm">
        <thead>
          <tr className="border-b">
            {section.header.map((h, i) => (
              <th
                key={i}
                className={cn(
                  "px-2.5 py-2 text-xs font-semibold text-muted-foreground",
                  i === 0 ? "text-left" : "text-center"
                )}
              >
                {h}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {section.rows.map((r, ri) => (
            <tr key={ri} className="border-b last:border-b-0">
              <td className="px-2.5 py-1.5 align-top">
                <div className="flex items-start gap-2">
                  {r.color && <span className="mt-1 h-3 w-3 shrink-0 rounded-sm" style={{ backgroundColor: r.color }} />}
                  <div>
                    <div className="leading-snug">{r.label}</div>
                    {r.sublabel && <div className="text-[11px] leading-snug text-muted-foreground">{r.sublabel}</div>}
                  </div>
                </div>
              </td>
              {r.cells.map((c, ci) => (
                <td
                  key={ci}
                  className={cn("px-2.5 py-1.5 text-center tabular-nums", c.bold && "font-bold underline")}
                  style={c.color ? { backgroundColor: tint(c.color) } : undefined}
                >
                  {c.text}
                  {c.flag === "up" && <span className="text-green-600"> ▲</span>}
                  {c.flag === "down" && <span className="text-red-600"> ▼</span>}
                </td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function LineChart({ chart, platformColors }: { chart: ReportChart; platformColors: Record<string, string> }) {
  const W = 900;
  const H = 280;
  const pad = { l: 44, r: 16, t: 12, b: 36 };
  const iw = W - pad.l - pad.r;
  const ih = H - pad.t - pad.b;
  const n = chart.categories.length;
  const x = (i: number) => pad.l + (n <= 1 ? iw / 2 : (i * iw) / (n - 1));
  const y = (v: number) => pad.t + ih - (Math.max(0, Math.min(100, v)) / 100) * ih;
  const colorOf = (name: string, i: number) => platformColors[name] || FALLBACK_COLORS[i % FALLBACK_COLORS.length];

  return (
    <div className="mb-5">
      <svg viewBox={`0 0 ${W} ${H}`} className="h-auto w-full" role="img">
        {[0, 25, 50, 75, 100].map((t) => (
          <g key={t}>
            <line x1={pad.l} x2={W - pad.r} y1={y(t)} y2={y(t)} stroke="#e5e7eb" strokeWidth={1} />
            <text x={pad.l - 8} y={y(t) + 4} textAnchor="end" fontSize={11} fill="#6b7280">
              {t}
              {chart.y_suffix}
            </text>
          </g>
        ))}
        {chart.categories.map((c, i) => (
          <text key={i} x={x(i)} y={H - pad.b + 18} textAnchor="middle" fontSize={11} fill="#6b7280">
            {c}
          </text>
        ))}
        {chart.series.map((s, si) => {
          const color = colorOf(s.name, si);
          const segments: string[] = [];
          let current: string[] = [];
          s.values.forEach((v, i) => {
            if (v === null) {
              if (current.length) segments.push(current.join(" "));
              current = [];
            } else {
              current.push(`${current.length ? "L" : "M"}${x(i)},${y(v)}`);
            }
          });
          if (current.length) segments.push(current.join(" "));
          return (
            <g key={s.name}>
              {segments.map((d, di) => (
                <path key={di} d={d} fill="none" stroke={color} strokeWidth={2} />
              ))}
              {s.values.map((v, i) =>
                v === null ? null : (
                  <circle key={i} cx={x(i)} cy={y(v)} r={3.5} fill="white" stroke={color} strokeWidth={2}>
                    <title>{`${s.name} · ${chart.categories[i]}: ${v}${chart.y_suffix}`}</title>
                  </circle>
                )
              )}
            </g>
          );
        })}
      </svg>
      <div className="mt-1 flex flex-wrap justify-center gap-x-4 gap-y-1.5">
        {chart.series.map((s, si) => (
          <span key={s.name} className="flex items-center gap-1.5 text-xs text-muted-foreground">
            <span className="h-0.5 w-4" style={{ backgroundColor: colorOf(s.name, si) }} />
            {s.name}
          </span>
        ))}
      </div>
    </div>
  );
}
