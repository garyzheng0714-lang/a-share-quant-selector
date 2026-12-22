import { useId, useLayoutEffect, useMemo, useRef, useState, useSyncExternalStore } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Banner, BannerAction, BannerActions, BannerDescription, BannerTitle } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from "@/components/ui/table";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { FluidHoverHighlight } from "@/components/fluid-hover-highlight";
import { Close, Filter, Layers, Search } from "@/components/icons";
import { StockView } from "@/components/charts/stock-view";
import { useFluidHover, useRegisterFluidHoverItem } from "@/hooks/use-fluid-hover";
import { Link, useSearchParams } from "@/lib/spa-router";
import { type ComposeHit, type ComposeJoin } from "@/lib/api";
import { composeCodes } from "@/lib/compose";
import { fontWeights } from "@/lib/font-weight";
import { useCandidates, useFactors } from "@/lib/hooks";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/size-context";
import { spring } from "@/lib/springs";
import {
  needleKey,
  needlePreset,
  position,
  preset,
  pullback,
  zones,
  type Lines,
  type ScoreHistory,
} from "@/lib/trend";
import { cn } from "@/lib/utils";
import { HistoryNote, HistoryRate, NetReturn } from "./score";

const PAGE_SIZE = 300;
const ALL_INDUSTRY = "__all__";
const narrow = typeof window !== "undefined" ? window.matchMedia("(max-width:960px)") : null;

function listen(callback: () => void) {
  if (!narrow) return () => {};
  narrow.addEventListener("change", callback);
  return () => narrow.removeEventListener("change", callback);
}

function pctClass(value: number | null) {
  if (value === null || value === 0) return "text-muted-foreground";
  return value > 0 ? "text-bull" : "text-bear";
}

function formatNumber(value: number | null | undefined, digits = 2) {
  return value === null || value === undefined || Number.isNaN(value) ? "—" : value.toFixed(digits);
}

function formatPct(value: number | null) {
  return value === null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

/** 20 日收盘迷你走势，颜色跟随首尾涨跌 */
function Sparkline({ values }: { values: number[] }) {
  const id = useId();
  if (values.length < 2) {
    return <span className={cn("text-muted-foreground", typeClass("caption"))}>—</span>;
  }
  const w = 74;
  const h = 30;
  const min = Math.min(...values);
  const max = Math.max(...values);
  const span = max - min || 1;
  const points = values
    .map(
      (v, i) =>
        `${((i / (values.length - 1)) * (w - 2) + 1).toFixed(1)},${(h - 1 - ((v - min) / span) * (h - 2)).toFixed(1)}`,
    )
    .join(" ");
  const up = values[values.length - 1] >= values[0];
  return (
    <svg
      width={w}
      height={h}
      viewBox={`0 0 ${w} ${h}`}
      aria-hidden="true"
      className={cn("max-w-full shrink-0", up ? "text-bull" : "text-bear")}
    >
      <defs>
        <linearGradient id={id} x1="0" y1="0" x2="0" y2="1">
          <stop offset="0%" stopColor="currentColor" stopOpacity=".16" />
          <stop offset="100%" stopColor="currentColor" stopOpacity="0" />
        </linearGradient>
      </defs>
      <polygon points={`1,${h} ${points} ${w - 1},${h}`} fill={`url(#${id})`} />
      <polyline
        points={points}
        fill="none"
        stroke="currentColor"
        strokeWidth="1.5"
        strokeLinejoin="round"
        strokeLinecap="round"
      />
    </svg>
  );
}

function LinesCell({ pair, close }: { pair?: Lines; close: number }) {
  if (!pair) {
    return <span className={cn("text-muted-foreground", typeClass("caption"))}>—</span>;
  }
  return (
    <span className="flex flex-col gap-0.5 whitespace-nowrap">
      <span className={cn("text-foreground", typeClass("body"))}>{position(close, pair)}</span>
      <span className={cn("inline-flex items-center gap-2 tabular-nums", typeClass("caption"))}>
        <span className="text-muted-foreground">白 {pair[0].toFixed(2)}</span>
        <span className="text-dk-gold">黄 {pair[1].toFixed(2)}</span>
      </span>
    </span>
  );
}

function EmptyNotice({
  title,
  description,
  action,
}: {
  title: string;
  description: string;
  action?: React.ReactNode;
}) {
  return (
    <div className="flex flex-col items-center justify-center gap-2 rounded-xl border border-border px-6 py-12 text-center">
      <p
        className={cn("text-foreground", typeClass("subtitle"))}
        style={{ fontVariationSettings: fontWeights.semibold }}
      >
        {title}
      </p>
      <p className={cn("max-w-[36ch] text-muted-foreground [text-wrap:pretty]", typeClass("body"))}>
        {description}
      </p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

const RAIL_GRID = "grid grid-cols-[minmax(70px,1.15fr)_minmax(54px,74px)_minmax(66px,0.9fr)_minmax(60px,0.85fr)] items-center gap-2 max-[360px]:gap-1";

interface DesktopRailRowProps {
  hit: ComposeHit;
  index: number;
  selected: boolean;
  to: string;
  scored: boolean;
  pinOnly: boolean;
  history?: ScoreHistory;
  registerItem: (index: number, element: HTMLElement | null) => void;
}

function DesktopRailRow({
  hit,
  index,
  selected,
  to,
  scored,
  pinOnly,
  history,
  registerItem,
}: DesktopRailRowProps) {
  const rowRef = useRef<HTMLAnchorElement>(null);
  const shape = useShape();
  useRegisterFluidHoverItem(registerItem, index, rowRef);

  return (
    <Link
      ref={rowRef}
      to={to}
      aria-current={selected ? "true" : undefined}
      aria-label={`查看 ${hit.name} 走势`}
      className={cn(
        RAIL_GRID,
        "relative z-10 px-2.5 py-2.5 text-foreground no-underline focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fluid-accent transition-colors duration-80",
        shape.bg,
        selected && "bg-active",
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span
          className={cn("truncate", typeClass("body"), selected ? "text-[var(--selected-name)]" : "text-foreground")}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {hit.name}
        </span>
        <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>{hit.code}</span>
      </span>

      <Sparkline values={hit.spark ?? []} />

      <span className="flex flex-col items-end tabular-nums">
        <span
          className={cn("text-foreground", typeClass("body"))}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {formatNumber(hit.close)}
        </span>
        <span className={cn(typeClass("caption"), pctClass(hit.pct_change))}>{formatPct(hit.pct_change)}</span>
      </span>

      <span className="flex justify-end tabular-nums">
        {scored ? (
          <HistoryRate history={history} />
        ) : pinOnly ? (
          <span className="flex flex-col items-end">
            <span
              className={cn("text-foreground", typeClass("body"))}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {formatNumber(hit.rsv_short as number, 1)}
            </span>
            <span className={cn("text-muted-foreground", typeClass("caption"))}>
              {formatNumber(hit.rsv_long as number, 1)}
            </span>
          </span>
        ) : (
          <span
            className={cn("text-foreground", typeClass("body"))}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            {hit.streak} 天
          </span>
        )}
      </span>
    </Link>
  );
}

interface DesktopStockRailProps {
  items: ComposeHit[];
  currentCode: string | undefined;
  params: URLSearchParams;
  scored: boolean;
  pinOnly: boolean;
  hasMore: boolean;
  onShowMore: () => void;
}

function DesktopStockRail({
  items,
  currentCode,
  params,
  scored,
  pinOnly,
  hasMore,
  onShowMore,
}: DesktopStockRailProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const shape = useShape();
  const hover = useFluidHover(listRef, { followScroll: true });

  useLayoutEffect(() => {
    const list = listRef.current;
    const item = list?.querySelector<HTMLElement>('a[aria-current="true"]');
    if (!list || !item) return;
    const offset = item.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (offset < 0 || offset + item.offsetHeight > list.clientHeight) {
      list.scrollTop += offset - (list.clientHeight - item.offsetHeight) / 2;
    }
  }, [currentCode]);

  return (
    <div className="stock-rail sticky top-4">
      <div
        className={cn(
          RAIL_GRID,
          "mr-4 border-b border-border px-2.5 pb-2 text-muted-foreground",
          typeClass("caption"),
        )}
      >
        <span>股票</span>
        <span>20 日走势</span>
        <span className="text-right">收盘 / 涨跌</span>
        <span className="text-right">{scored ? "历史胜率" : pinOnly ? "短 / 长线" : "连命中"}</span>
      </div>

      <div
        ref={listRef}
        onMouseMove={hover.handlers.onMouseMove}
        onMouseLeave={hover.handlers.onMouseLeave}
        className="relative mt-1.5 flex max-h-[max(12rem,calc(100dvh-288px))] flex-col gap-1.5 overflow-y-auto overscroll-y-none pr-4"
      >
        <FluidHoverHighlight hover={hover} className={shape.bg} />
        {items.map((h, i) => {
          const url = new URLSearchParams(params);
          url.set("stock", h.code);
          url.delete("mark");
          url.delete("indicator");
          return (
            <DesktopRailRow
              key={h.code}
              hit={h}
              index={i}
              selected={currentCode === h.code}
              to={`/select?${url}`}
              scored={scored}
              pinOnly={pinOnly}
              history={h.pullback_score?.history}
              registerItem={hover.registerItem}
            />
          );
        })}
      </div>

      {hasMore && (
        <div className="mt-3">
          <Button type="button" variant="secondary" size="compact" className="w-full" onClick={onShowMore}>
            显示更多股票
          </Button>
        </div>
      )}
    </div>
  );
}

export function FactorWorkbench() {
  const { data: meta, isLoading, error, mutate } = useFactors();
  const mobile = useSyncExternalStore(
    listen,
    () => narrow?.matches ?? false,
    () => false,
  );
  const [params, update] = useSearchParams();
  const [filters, setFilters] = useState(params.has("industry") || params.has("q"));
  const [library, setLibrary] = useState(false);
  const [query, setQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const date = params.get("date") || meta?.trade_date || "";
  const { day, trend, selected, join, report, zone, search, scored, sort, industry,
    missingLines, industries, hits } = useCandidates(params, date);
  const index = report.index;

  const factors = useMemo(
    () => [
      { ...pullback, today_hits: index?.hits[date]?.pullback?.length ?? null },
      ...(meta?.factors ?? []),
    ],
    [meta, index, date],
  );

  const pinOnly = selected.length === 1 && selected[0] === needleKey;
  const table = params.get("view") === "table";

  const patch = (changes: Record<string, string | null>) => {
    const next = new URLSearchParams(params);
    next.delete("mark");
    next.delete("indicator");
    for (const [k, v] of Object.entries(changes)) {
      if (v === null) next.delete(k);
      else next.set(k, v);
    }
    setLimit(PAGE_SIZE);
    update(next, { replace: true });
  };

  const choose = (keys: string[], mode: ComposeJoin) => {
    patch({
      strategies: keys.join(","),
      join: keys.length > 1 && mode === "or" ? "or" : null,
      industry: null,
      stock: null,
      sort: null,
      q: null,
    });
  };

  const toggle = (key: string) =>
    choose(selected.includes(key) ? selected.filter((k) => k !== key) : [...selected, key], join);

  if (isLoading) {
    return (
      <div className="space-y-4" role="status" aria-label="正在读行情">
        <Skeleton className="h-9 w-96 max-w-full" />
        <div className="grid grid-cols-1 gap-6 lg:grid-cols-[360px_1fr]">
          <Skeleton className="h-[460px] w-full rounded-xl" />
          <Skeleton className="h-[460px] w-full rounded-xl" />
        </div>
      </div>
    );
  }

  if (!meta || error) {
    return (
      <Banner status="error" contrast="high">
        <BannerTitle>因子清单读取失败</BannerTitle>
        <BannerActions>
          <BannerAction variant="primary" onClick={() => void mutate()}>
            重试
          </BannerAction>
        </BannerActions>
      </Banner>
    );
  }

  const name = (key: string) => factors.find((f) => f.key === key)?.name ?? key;
  const presets = [preset, needlePreset, ...meta.presets];
  const byFactor = report.index?.hits[date];
  const countFor = (keys: string[], op: ComposeJoin) => {
    if (!byFactor || !keys.every((k) => byFactor[k])) return null;
    return composeCodes(
      keys.map((k) => new Set(byFactor[k])),
      op,
    ).size;
  };

  const active = presets.find(
    (v) => v.keys.length === selected.length && v.join === join && v.keys.every((k) => selected.includes(k)),
  );
  const affected = selected.includes(pullback.key) || zone !== "all";
  const waiting = report.isLoading || (affected && trend.isLoading);
  const unavailable = (affected && !day && !waiting) || report.error || report.data?.available === false;
  const historyThrough = hits.find((h) => h.pullback_score?.history)?.pullback_score?.history?.as_of;
  const current = hits.find((h) => h.code === params.get("stock")) ?? hits[0];
  const stockLink = (hit: ComposeHit) => ({
    to: `/stock/${hit.code}?${new URLSearchParams({
      ...Object.fromEntries([...params].filter(([k]) => k !== "mark" && k !== "indicator")),
      strategies: selected.join(","),
      stock: hit.code,
    })}`,
    "aria-label": `查看 ${hit.name}`,
  });

  const visibleFactors = factors.filter((f) =>
    (f.name + f.group + f.plain).toLowerCase().includes(query.trim().toLowerCase()),
  );
  const currentPage = current ? Math.floor(hits.indexOf(current) / PAGE_SIZE) + 1 : 1;
  const shown = Math.max(limit, currentPage * PAGE_SIZE);
  const compact = hits.slice(0, shown);

  const switchPreset = (key: string) => {
    const v = presets.find((p) => p.key === key);
    if (v) {
      choose(v.keys, v.join);
      setLibrary(false);
    }
  };

  const mainPresets = mobile ? presets.slice(0, 2) : presets;
  const otherPresets = presets.slice(2);
  const otherActive = otherPresets.find((v) => v.key === active?.key);
  const activeMainIndex = mainPresets.findIndex((v) => v.key === active?.key);

  const activeFilterCount = (industry ? 1 : 0) + (search.trim() ? 1 : 0);

  return (
    <div data-testid="factor-workbench" className="space-y-5">
      {/* 策略切换与视图栏 */}
      <div className="flex flex-wrap items-center justify-between gap-3 border-b border-border pb-3.5">
        <div className="flex min-w-0 flex-wrap items-center gap-2 max-sm:w-full max-sm:justify-between">
          <Tabs
            size="compact"
            selectedIndex={activeMainIndex}
            onSelect={(idx) => {
              const target = mainPresets[idx];
              if (target) switchPreset(target.key);
            }}
            aria-label="常用组合"
            className="gap-1 tabular-nums"
          >
            {mainPresets.map((v, i) => {
              const n = countFor(v.keys, v.join);
              return <TabsItem key={v.key} index={i} label={n == null ? v.name : `${v.name} ${n}`} />;
            })}
          </Tabs>

          {mobile && otherPresets.length > 0 && (
            <Select value={otherActive?.key ?? ""} onValueChange={switchPreset} size="compact">
              <SelectTrigger aria-label="其他策略" placeholder="其他策略" className="min-w-0 w-[132px] max-[355px]:w-[100px]" />
              <SelectContent>
                {otherPresets.map((v, i) => {
                  const n = countFor(v.keys, v.join);
                  return (
                    <SelectItem key={v.key} value={v.key} index={i}>
                      {n == null ? v.name : `${v.name} ${n}`}
                    </SelectItem>
                  );
                })}
              </SelectContent>
            </Select>
          )}
        </div>

        <div className="flex shrink-0 items-center gap-2 max-sm:w-full max-sm:justify-between">
          <Button
            type="button"
            size="compact"
            variant={library ? "primary" : "secondary"}
            leadingIcon={Layers}
            aria-expanded={library}
            onClick={() => setLibrary((prev) => !prev)}
          >
            {library ? "收起因子" : "更多因子"}
          </Button>

          <Tabs
            size="compact"
            selectedIndex={table ? 1 : 0}
            onSelect={(idx) => patch({ view: idx === 1 ? "table" : null })}
            aria-label="显示方式"
            className="gap-1"
          >
            <TabsItem index={0} label={mobile ? "简表" : "看图"} />
            <TabsItem index={1} label={mobile ? "完整列表" : "列表"} />
          </Tabs>
        </div>
      </div>

      {/* 因子库（可折叠，点选立即生效） */}
      <AnimatePresence initial={false}>
        {library && (
          <motion.aside
            key="factor-library"
            aria-label="因子库"
            initial={{ height: 0, opacity: 0 }}
            animate={{ height: "auto", opacity: 1, transition: spring.moderate }}
            exit={{ height: 0, opacity: 0, transition: spring.moderate.exit }}
            className="overflow-hidden"
          >
            <div className="space-y-4 rounded-xl border border-border bg-background p-4">
              <div className="relative max-w-sm">
                <Search
                  size={14}
                  strokeWidth={1.5}
                  className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
                />
                <Input
                  size="compact"
                  type="search"
                  aria-label="搜索因子"
                  placeholder="搜索因子名称、分组或说明"
                  value={query}
                  onChange={(e) => setQuery(e.target.value)}
                  className="pl-8 pr-8"
                />
                {query && (
                  <button
                    type="button"
                    aria-label="清空搜索"
                    onClick={() => setQuery("")}
                    className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-hover hover:text-foreground"
                  >
                    <Close size={12} strokeWidth={1.75} />
                  </button>
                )}
              </div>

              {visibleFactors.length ? (
                <div className="grid grid-cols-1 gap-5 sm:grid-cols-2 lg:grid-cols-3">
                  {["形态", ...meta.groups].map((group) => {
                    const groupItems = visibleFactors.filter((f) => f.group === group);
                    if (!groupItems.length) return null;
                    return (
                      <section key={group} className="space-y-2">
                        <h3
                          className={cn("px-1.5 text-muted-foreground", typeClass("caption"))}
                          style={{ fontVariationSettings: fontWeights.semibold }}
                        >
                          {group}
                        </h3>
                        <div className="flex flex-col gap-1">
                          {groupItems.map((f) => {
                            const checked = selected.includes(f.key);
                            const hitCount = byFactor?.[f.key]?.length;
                            const row = (
                              <label
                                key={f.key}
                                className="flex cursor-pointer items-center justify-between gap-2 rounded-lg px-2 py-1.5 transition-colors duration-80 hover:bg-hover"
                              >
                                <span className="flex min-w-0 items-center gap-2">
                                  <Checkbox
                                    size="compact"
                                    checked={checked}
                                    onCheckedChange={() => toggle(f.key)}
                                  />
                                  <span
                                    className={cn("truncate text-foreground", typeClass("body"))}
                                    style={{
                                      fontVariationSettings: checked
                                        ? fontWeights.semibold
                                        : fontWeights.normal,
                                    }}
                                  >
                                    {f.name}
                                  </span>
                                </span>
                                {hitCount != null && (
                                  <span className={cn("shrink-0 text-muted-foreground tabular-nums", typeClass("caption"))}>
                                    {hitCount}
                                  </span>
                                )}
                              </label>
                            );
                            return f.plain || f.desc ? (
                              <Tooltip key={f.key} content={f.plain || f.desc} side="top">
                                {row}
                              </Tooltip>
                            ) : (
                              row
                            );
                          })}
                        </div>
                      </section>
                    );
                  })}
                </div>
              ) : (
                <EmptyNotice title="未找到匹配因子" description="试试搜索“白线”或“黄线”。" />
              )}
            </div>
          </motion.aside>
        )}
      </AnimatePresence>

      {/* 已选自定义条件与且/或切换 */}
      {(library || !active) && (
        <div className="flex flex-wrap items-center gap-2">
          {selected.map((k) => (
            <Button
              key={k}
              type="button"
              size="compact"
              variant="secondary"
              trailingIcon={Close}
              aria-label={`移除因子 ${name(k)}`}
              onClick={() => toggle(k)}
            >
              {name(k)}
            </Button>
          ))}

          {selected.length > 1 && (
            <Tabs
              size="compact"
              selectedIndex={join === "or" ? 1 : 0}
              onSelect={(idx) => choose(selected, idx === 1 ? "or" : "and")}
              aria-label="组合关系"
              className="gap-1"
            >
              <TabsItem index={0} label="全部满足" />
              <TabsItem index={1} label="任一满足" />
            </Tabs>
          )}

          {selected.length > 0 && (
            <Button type="button" size="compact" variant="secondary" onClick={() => choose([], "and")}>
              清空
            </Button>
          )}
        </div>
      )}

      {/* 选股结果区 */}
      <section aria-label="选股结果" className="space-y-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2.5">
            <h1
              aria-live="polite"
              className={cn("text-foreground", typeClass("title"))}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {scored && selected.length === 1 ? "回调形态" : "选股结果"}
            </h1>
            {!waiting && !unavailable && selected.length > 0 && (
              <span className={cn("text-muted-foreground tabular-nums", typeClass("body"))}>
                {hits.length} 只
              </span>
            )}
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Select
              size="compact"
              value={zone}
              onValueChange={(v) => patch({ lines: v === "all" ? null : v, industry: null })}
            >
              <SelectTrigger aria-label="知行线筛选" className="min-w-0 w-[164px] max-[410px]:w-[132px] max-[365px]:w-[106px]" />
              <SelectContent>
                {zones.map((z, i) => (
                  <SelectItem key={z.value} value={z.value} index={i}>
                    {z.label}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>

            <Button
              type="button"
              size="compact"
              variant={filters || activeFilterCount > 0 ? "primary" : "secondary"}
              leadingIcon={Filter}
              aria-expanded={filters}
              onClick={() => setFilters((prev) => !prev)}
            >
              {filters ? "收起筛选" : activeFilterCount > 0 ? `筛选 ${activeFilterCount}` : "筛选"}
            </Button>
          </div>
        </div>

        {/* 展开的附加筛选栏 */}
        <AnimatePresence initial={false}>
          {filters && (
            <motion.div
              key="extra-filters"
              initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1, transition: spring.fast }}
              exit={{ height: 0, opacity: 0, transition: spring.fast.exit }}
              className="overflow-hidden"
            >
              <div className="grid grid-cols-1 gap-2.5 sm:grid-cols-3">
                <div className="relative">
                  <Search
                    size={14}
                    strokeWidth={1.5}
                    className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
                  />
                  <Input
                    size="compact"
                    type="search"
                    aria-label="搜索结果"
                    placeholder="搜索股票代码、名称或行业"
                    value={search}
                    onChange={(e) => patch({ q: e.target.value || null })}
                    className="pl-8 pr-8"
                  />
                  {search && (
                    <button
                      type="button"
                      aria-label="清空股票搜索"
                      onClick={() => patch({ q: null })}
                      className="absolute top-1/2 right-1.5 flex size-5 -translate-y-1/2 cursor-pointer items-center justify-center rounded text-muted-foreground hover:bg-hover hover:text-foreground"
                    >
                      <Close size={12} strokeWidth={1.75} />
                    </button>
                  )}
                </div>

                <Select
                  size="compact"
                  value={industry || ALL_INDUSTRY}
                  onValueChange={(v) => patch({ industry: v === ALL_INDUSTRY ? null : v })}
                >
                  <SelectTrigger aria-label="行业筛选" className="w-full" />
                  <SelectContent>
                    <SelectItem value={ALL_INDUSTRY} index={0}>
                      全部行业
                    </SelectItem>
                    {industries.map((v, i) => (
                      <SelectItem key={v} value={v} index={i + 1}>
                        {v}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>

                <Select size="compact" value={sort} onValueChange={(v) => patch({ sort: v })}>
                  <SelectTrigger aria-label="结果排序" className="w-full" />
                  <SelectContent>
                    {scored && (
                      <SelectItem value="score" index={0}>
                        按形态排名
                      </SelectItem>
                    )}
                    <SelectItem value="streak" index={scored ? 1 : 0}>
                      按连命中天数
                    </SelectItem>
                    <SelectItem value="pct" index={scored ? 2 : 1}>
                      按涨跌幅
                    </SelectItem>
                  </SelectContent>
                </Select>
              </div>
            </motion.div>
          )}
        </AnimatePresence>

        {missingLines > 0 && (
          <p className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
            {missingLines} 只缺少完整黄白线，未参与筛选。
          </p>
        )}

        {!selected.length ? (
          <EmptyNotice title="还没有选择条件" description="请选择上方常用组合，或展开更多因子自行组合。" />
        ) : waiting ? (
          <div className="space-y-3" role="status" aria-label="正在读取形态">
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
            <Skeleton className="h-10 w-full" />
          </div>
        ) : unavailable ? (
          <Banner status="error" contrast="high">
            <BannerTitle>这一天的条件数据不全</BannerTitle>
            <BannerDescription>请切换其他交易日，或重新读取扫描数据。</BannerDescription>
            <BannerActions>
              <BannerAction
                variant="primary"
                onClick={() => {
                  void trend.mutate();
                  void report.mutate();
                }}
              >
                重试
              </BannerAction>
            </BannerActions>
          </Banner>
        ) : !hits.length ? (
          <EmptyNotice
            title="没有符合条件的股票"
            description={
              zone !== "all" || search || industry
                ? "可保留当前因子组合，清除附加筛选后查看全部结果。"
                : "试试切换其他交易日或策略组合。"
            }
            action={
              (zone !== "all" || search || industry) && (
                <Button
                  type="button"
                  size="compact"
                  variant="secondary"
                  onClick={() => patch({ lines: null, q: null, industry: null })}
                >
                  清除筛选
                </Button>
              )
            }
          />
        ) : (
          <div className="space-y-4">
            {scored && historyThrough && (mobile || table) && <HistoryNote asOf={historyThrough} />}

            {table ? (
              /* 完整数据表（官方 Fluid Table） */
              <div className="space-y-3">
                <div className="overflow-x-auto overflow-y-hidden [&>div]:w-max [&>div]:min-w-full [&>div]:overflow-clip">
                  <Table aria-label="股票列表">
                    <TableHeader>
                      <TableRow>
                        <TableHead className="min-w-[120px]">股票</TableHead>
                        {scored && <TableHead className="min-w-[100px] text-right">历史胜率</TableHead>}
                        {scored && mobile && (
                          <TableHead className="min-w-[128px] text-right">平均 / 最大亏损</TableHead>
                        )}
                        {scored && !mobile && (
                          <>
                            <TableHead className="min-w-[100px] text-right">平均净收益</TableHead>
                            <TableHead className="min-w-[116px] text-right">最大单笔亏损</TableHead>
                          </>
                        )}
                        {pinOnly && <TableHead className="min-w-[88px] text-right">短 / 长线</TableHead>}
                        <TableHead className="min-w-[92px]">20 日走势</TableHead>
                        <TableHead className="min-w-[100px] text-right">收盘 / 涨跌</TableHead>
                        <TableHead className="min-w-[164px]">知行黄白线</TableHead>
                        <TableHead className="min-w-[82px] text-right">J / RSI</TableHead>
                        <TableHead className="min-w-[96px]">行业</TableHead>
                        <TableHead className="min-w-[92px] text-right">流通市值</TableHead>
                        <TableHead className="min-w-[130px]">命中因子</TableHead>
                        <TableHead className="min-w-[76px] text-right">连命中</TableHead>
                      </TableRow>
                    </TableHeader>
                    <TableBody>
                      {compact.map((h, i) => {
                        const history = h.pullback_score?.history;
                        const matchedNames = h.matched.map(name).join("、");
                        return (
                          <TableRow key={h.code} index={i}>
                            <TableCell>
                              <Link
                                {...stockLink(h)}
                                className="inline-flex flex-col text-foreground no-underline hover:text-[var(--fluid-accent)]"
                              >
                                <span
                                  className={typeClass("body")}
                                  style={{ fontVariationSettings: fontWeights.semibold }}
                                >
                                  {h.name}
                                </span>
                                <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
                                  {h.code}
                                </span>
                              </Link>
                            </TableCell>

                            {scored && (
                              <TableCell className="text-right">
                                <HistoryRate history={history} />
                              </TableCell>
                            )}

                            {scored && mobile && (
                              <TableCell className="text-right">
                                {history?.count ? (
                                  <span className="inline-flex flex-col items-end">
                                    <NetReturn value={history.mean_pct} role="caption" semibold />
                                    <NetReturn value={history.worst_pct} role="caption" semibold />
                                  </span>
                                ) : (
                                  <span className={cn("text-muted-foreground", typeClass("caption"))}>—</span>
                                )}
                              </TableCell>
                            )}

                            {scored && !mobile && (
                              <>
                                <TableCell className="text-right">
                                  <NetReturn value={history?.mean_pct} semibold />
                                </TableCell>
                                <TableCell className="text-right">
                                  <NetReturn value={history?.worst_pct} semibold />
                                </TableCell>
                              </>
                            )}

                            {pinOnly && (
                              <TableCell className="text-right tabular-nums">
                                <span className="inline-flex flex-col items-end">
                                  <span style={{ fontVariationSettings: fontWeights.semibold }}>
                                    {formatNumber(h.rsv_short as number, 1)}
                                  </span>
                                  <span className={cn("text-muted-foreground", typeClass("caption"))}>
                                    {formatNumber(h.rsv_long as number, 1)}
                                  </span>
                                </span>
                              </TableCell>
                            )}

                            <TableCell>
                              <Sparkline values={h.spark ?? []} />
                            </TableCell>

                            <TableCell className="text-right tabular-nums">
                              <span className="inline-flex flex-col items-end">
                                <span style={{ fontVariationSettings: fontWeights.semibold }}>
                                  {formatNumber(h.close)}
                                </span>
                                <span className={cn(typeClass("caption"), pctClass(h.pct_change))}>
                                  {formatPct(h.pct_change)}
                                </span>
                              </span>
                            </TableCell>

                            <TableCell>
                              <LinesCell pair={day?.lines[h.code]} close={h.close} />
                            </TableCell>

                            <TableCell className="text-right tabular-nums">
                              <span className="inline-flex flex-col items-end">
                                <span>{formatNumber(h.J, 1)}</span>
                                <span className={cn("text-muted-foreground", typeClass("caption"))}>
                                  RSI {formatNumber(h.RSI, 0)}
                                </span>
                              </span>
                            </TableCell>

                            <TableCell className="whitespace-nowrap text-muted-foreground">
                              {h.industry || "—"}
                            </TableCell>

                            <TableCell className="text-right whitespace-nowrap tabular-nums text-muted-foreground">
                              {date !== meta.trade_date || h.cap_yi == null ? "—" : `${h.cap_yi} 亿`}
                            </TableCell>

                            <TableCell className="max-w-[200px]">
                              <span className="block truncate text-foreground" title={matchedNames}>
                                {matchedNames}
                              </span>
                            </TableCell>

                            <TableCell className="text-right whitespace-nowrap tabular-nums">
                              {h.streak} 天
                            </TableCell>
                          </TableRow>
                        );
                      })}
                    </TableBody>
                  </Table>
                </div>

                {hits.length > shown && (
                  <Button
                    type="button"
                    size="compact"
                    variant="secondary"
                    onClick={() => setLimit(shown + PAGE_SIZE)}
                  >
                    显示更多股票
                  </Button>
                )}
              </div>
            ) : mobile ? (
              /* 手机窄屏简表视图：每行直接进入详情页 */
              <div className="space-y-3">
                <div
                  className={cn(
                    RAIL_GRID,
                    "border-b border-border pb-2 text-muted-foreground",
                    typeClass("caption"),
                  )}
                >
                  <span>股票</span>
                  <span>20 日走势</span>
                  <span className="text-right">收盘 / 涨跌</span>
                  <span className="text-right">{scored ? "历史胜率" : pinOnly ? "短 / 长线" : "连命中"}</span>
                </div>

                <div className="divide-y divide-border">
                  {compact.map((h) => {
                    const history = h.pullback_score?.history;
                    return (
                      <Link
                        key={h.code}
                        {...stockLink(h)}
                        className="block py-3 text-foreground no-underline active:bg-hover"
                      >
                        <div className={RAIL_GRID}>
                          <span className="flex min-w-0 flex-col">
                            <span
                              className={cn("truncate text-foreground", typeClass("body"))}
                              style={{ fontVariationSettings: fontWeights.semibold }}
                            >
                              {h.name}
                            </span>
                            <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
                              {h.code}
                            </span>
                          </span>

                          <Sparkline values={h.spark ?? []} />

                          <span className="flex flex-col items-end tabular-nums">
                            <span
                              className={cn("text-foreground", typeClass("body"))}
                              style={{ fontVariationSettings: fontWeights.semibold }}
                            >
                              {formatNumber(h.close)}
                            </span>
                            <span className={cn(typeClass("caption"), pctClass(h.pct_change))}>
                              {formatPct(h.pct_change)}
                            </span>
                          </span>

                          <span className="flex justify-end tabular-nums">
                            {scored ? (
                              <HistoryRate history={history} />
                            ) : pinOnly ? (
                              <span className="flex flex-col items-end">
                                <span
                                  className={cn("text-foreground", typeClass("body"))}
                                  style={{ fontVariationSettings: fontWeights.semibold }}
                                >
                                  {formatNumber(h.rsv_short as number, 1)}
                                </span>
                                <span className={cn("text-muted-foreground", typeClass("caption"))}>
                                  {formatNumber(h.rsv_long as number, 1)}
                                </span>
                              </span>
                            ) : (
                              <span
                                className={cn("text-foreground", typeClass("body"))}
                                style={{ fontVariationSettings: fontWeights.semibold }}
                              >
                                {h.streak} 天
                              </span>
                            )}
                          </span>
                        </div>

                        {scored && !!history?.count && (
                          <div
                            className={cn(
                              "mt-2 flex flex-wrap items-center justify-between gap-2 text-muted-foreground",
                              typeClass("caption"),
                            )}
                          >
                            <span className="inline-flex items-baseline gap-1.5">
                              <span>平均净收益</span>
                              <NetReturn value={history.mean_pct} role="caption" semibold />
                            </span>
                            <span className="inline-flex items-baseline gap-1.5">
                              <span>最大单笔亏损</span>
                              <NetReturn value={history.worst_pct} role="caption" semibold />
                            </span>
                          </div>
                        )}
                      </Link>
                    );
                  })}
                </div>

                {hits.length > shown && (
                  <Button
                    type="button"
                    size="compact"
                    variant="secondary"
                    className="w-full"
                    onClick={() => setLimit(shown + PAGE_SIZE)}
                  >
                    显示更多股票
                  </Button>
                )}
              </div>
            ) : (
              /* 桌面分栏看图视图：左侧平滑选股列表，右侧 K 线与回测分析画布 */
              <div className="grid grid-cols-[360px_minmax(0,1fr)] items-start gap-8">
                <DesktopStockRail
                  key={date + selected.join() + zone + sort + industry + search}
                  items={compact}
                  currentCode={current?.code}
                  params={params}
                  scored={scored}
                  pinOnly={pinOnly}
                  hasMore={hits.length > shown}
                  onShowMore={() => setLimit(shown + PAGE_SIZE)}
                />

                {current && (
                  <div className="min-w-0">
                    <StockView
                      code={current.code}
                      embedded
                      key={current.code + date + selected.join() + join + zone}
                    />
                  </div>
                )}
              </div>
            )}
          </div>
        )}
      </section>
    </div>
  );
}
