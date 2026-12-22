import { useEffect, useId, useLayoutEffect, useMemo, useRef, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Banner, BannerAction, BannerActions, BannerDescription, BannerTitle } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { FluidHoverHighlight } from "@/components/fluid-hover-highlight";
import { Calendar, Close, Filter, Layers, Search } from "@/components/icons";
import { useFluidHover, useRegisterFluidHoverItem } from "@/hooks/use-fluid-hover";
import { Link, useSearchParams } from "@/lib/spa-router";
import { type ComposeHit, type ComposeJoin } from "@/lib/api";
import { fontWeights } from "@/lib/font-weight";
import { useCandidates, useFactors } from "@/lib/hooks";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/size-context";
import { spring } from "@/lib/springs";
import {
  needleKey,
  needlePreset,
  preset,
  pullback,
  zones,
  type ScoreHistory,
} from "@/lib/trend";
import { cn } from "@/lib/utils";
import { MarketCheck } from "./market-check";
import { HistoryRate } from "./score";

const PAGE_SIZE = 100;
const ALL_INDUSTRY = "__all__";
const ROW_GRID =
  "grid grid-cols-[minmax(0,1.2fr)_62px_minmax(66px,0.85fr)_minmax(64px,0.85fr)] items-center gap-2";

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

function Sparkline({ values }: { values: number[] }) {
  const id = useId();
  if (values.length < 2) {
    return <span className={cn("text-muted-foreground", typeClass("caption"))}>—</span>;
  }
  const w = 62;
  const h = 26;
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
      <p className={cn("max-w-[32ch] text-muted-foreground [text-wrap:pretty]", typeClass("body"))}>
        {description}
      </p>
      {action && <div className="mt-2">{action}</div>}
    </div>
  );
}

interface StockRowProps {
  hit: ComposeHit;
  index: number;
  highlighted: boolean;
  to: string;
  scored: boolean;
  pinOnly: boolean;
  history?: ScoreHistory;
  registerItem: (index: number, element: HTMLElement | null) => void;
}

function StockRow({
  hit,
  index,
  highlighted,
  to,
  scored,
  pinOnly,
  history,
  registerItem,
}: StockRowProps) {
  const rowRef = useRef<HTMLAnchorElement>(null);
  const shape = useShape();
  useRegisterFluidHoverItem(registerItem, index, rowRef);

  return (
    <Link
      ref={rowRef}
      to={to}
      data-stock-code={hit.code}
      aria-current={highlighted ? "true" : undefined}
      aria-label={`查看 ${hit.name} 走势`}
      className={cn(
        ROW_GRID,
        "relative z-10 min-h-[58px] px-2 py-2.5 text-foreground no-underline transition-colors duration-80 active:bg-active focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fluid-accent",
        shape.bg,
        highlighted &&
          "selected-stock-row bg-[color:color-mix(in_srgb,var(--fluid-accent)_12%,var(--background))]",
      )}
    >
      <span className="flex min-w-0 flex-col">
        <span
          className={cn("truncate text-foreground", typeClass("subtitle"))}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {hit.name}
        </span>
        <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
          {hit.code}
        </span>
      </span>

      <Sparkline values={hit.spark ?? []} />

      <span className="flex flex-col items-end tabular-nums">
        <span
          className={cn("text-foreground", typeClass("subtitle"))}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {formatNumber(hit.close)}
        </span>
        <span className={cn(typeClass("caption"), pctClass(hit.pct_change))}>
          {formatPct(hit.pct_change)}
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

interface StockListProps {
  items: ComposeHit[];
  highlightedCode: string;
  scored: boolean;
  pinOnly: boolean;
  stockHref: (hit: ComposeHit) => string;
}

function StockList({
  items,
  highlightedCode,
  scored,
  pinOnly,
  stockHref,
}: StockListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const shape = useShape();
  const hover = useFluidHover(listRef, { followScroll: true });

  useLayoutEffect(() => {
    if (!highlightedCode) return;
    const list = listRef.current;
    const container = list?.closest("main") as HTMLElement | null;
    const target = list?.querySelector<HTMLElement>(
      `[data-stock-code="${CSS.escape(highlightedCode)}"]`,
    );
    if (!container || !target) return;
    const scrollIntoView = () => {
      const containerRect = container.getBoundingClientRect();
      const targetRect = target.getBoundingClientRect();
      const topOffset = targetRect.top - containerRect.top;
      if (topOffset < 56 || targetRect.bottom > containerRect.bottom - 16) {
        container.scrollTop += topOffset - container.clientHeight / 3;
      }
    };
    scrollIntoView();
    const raf = requestAnimationFrame(scrollIntoView);
    return () => cancelAnimationFrame(raf);
  }, [highlightedCode, items.length]);

  return (
    <div
      ref={listRef}
      {...hover.handlers}
      className="relative mt-1 flex flex-col gap-1"
    >
      <FluidHoverHighlight hover={hover} className={shape.bg} />
      {items.map((h, i) => (
        <StockRow
          key={h.code}
          hit={h}
          index={i}
          highlighted={highlightedCode === h.code}
          to={stockHref(h)}
          scored={scored}
          pinOnly={pinOnly}
          history={h.pullback_score?.history}
          registerItem={hover.registerItem}
        />
      ))}
    </div>
  );
}

export function FactorWorkbench() {
  const { data: meta, isLoading, error, mutate } = useFactors();
  const [params, update] = useSearchParams();
  const [searchOpen, setSearchOpen] = useState(params.has("q"));
  const [filterOpen, setFilterOpen] = useState(false);
  const [libraryOpen, setLibraryOpen] = useState(false);
  const [factorQuery, setFactorQuery] = useState("");
  const [limit, setLimit] = useState(PAGE_SIZE);

  const searchInputRef = useRef<HTMLInputElement>(null);

  const date = params.get("date") || meta?.trade_date || "";
  const {
    day,
    trend,
    selected,
    join,
    report,
    zone,
    search,
    scored,
    sort,
    industry,
    missingLines,
    industries,
    hits,
  } = useCandidates(params, date);

  const index = report.index;
  const highlightedCode = params.get("stock") || "";
  const defaultSort = scored ? "score" : "streak";

  const factors = useMemo(
    () => [
      { ...pullback, today_hits: index?.hits[date]?.pullback?.length ?? null },
      ...(meta?.factors ?? []),
    ],
    [meta, index, date],
  );

  const pinOnly = selected.length === 1 && selected[0] === needleKey;

  useEffect(() => {
    if (searchOpen) {
      requestAnimationFrame(() => searchInputRef.current?.focus());
    }
  }, [searchOpen]);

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

  const changeDay = (nextDay: string) => {
    const next = new URLSearchParams(params);
    if (nextDay === meta?.trade_date) next.delete("date");
    else next.set("date", nextDay);
    next.delete("mark");
    next.delete("industry");
    next.delete("stock");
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

  const currentIdx = highlightedCode ? hits.findIndex((h) => h.code === highlightedCode) : -1;
  const minShown = currentIdx >= 0 ? Math.ceil((currentIdx + 1) / PAGE_SIZE) * PAGE_SIZE : PAGE_SIZE;
  const shown = Math.max(limit, minShown);
  const compact = hits.slice(0, shown);

  const presets = useMemo(
    () => (meta ? [preset, needlePreset, ...meta.presets] : [preset, needlePreset]),
    [meta],
  );
  const activePreset = presets.find(
    (v) => v.keys.length === selected.length && v.join === join && v.keys.every((k) => selected.includes(k)),
  );
  const activePresetIdx = presets.findIndex((v) => v.key === activePreset?.key);
  const byFactor = report.index?.hits[date];
  const nameOf = (key: string) => factors.find((f) => f.key === key)?.name ?? key;

  const affected = selected.includes(pullback.key) || zone !== "all";
  const waiting = report.isLoading || (affected && trend.isLoading);
  const unavailable = (affected && !day && !waiting) || report.error || report.data?.available === false;
  const historyThrough = hits.find((h) => h.pullback_score?.history)?.pullback_score?.history?.as_of;
  const showPullbackMarket = selected.includes(pullback.key);

  const activeFilterCount =
    (zone !== "all" ? 1 : 0) + (industry ? 1 : 0) + (sort !== defaultSort ? 1 : 0);

  const visibleFactors = factors.filter((f) =>
    (f.name + f.group + f.plain).toLowerCase().includes(factorQuery.trim().toLowerCase()),
  );

  const stockHref = (hit: ComposeHit) => {
    const next = new URLSearchParams(params);
    next.delete("mark");
    next.delete("indicator");
    next.set("strategies", selected.join(","));
    next.set("stock", hit.code);
    return `/stock/${hit.code}?${next}`;
  };

  const zoneLabel = zones.find((z) => z.value === zone)?.label;
  const sortLabel = sort === "pct" ? "按涨跌幅" : sort === "streak" ? "按连命中" : "按形态排名";
  const hasChips = !activePreset || activeFilterCount > 0;

  return (
    <>
      <header className="shrink-0 border-b border-border bg-background">
        <nav
          aria-label="主导航"
          className="mx-auto flex h-12 w-full max-w-[640px] items-center justify-between gap-3 px-4"
        >
          <Link
            to="/select"
            className="inline-flex min-h-9 -ml-1.5 items-center gap-2 rounded-lg px-1.5 py-1.5 text-foreground no-underline outline-none focus-visible:ring-1 focus-visible:ring-[color:var(--focus-ring)]"
          >
            <svg width="22" height="22" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
              <circle cx="14" cy="14" r="11" fill="none" stroke="var(--fluid-accent)" strokeWidth="3.6" />
              <path
                d="M8.5 17l4.5-5.5 3.8 3.8 4.7-5.8M22.5 22.5l6 6"
                fill="none"
                stroke="var(--fluid-accent)"
                strokeWidth="3"
                strokeLinecap="round"
                strokeLinejoin="round"
              />
            </svg>
            <span
              className={cn("text-foreground", typeClass("title"))}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              QSelect
            </span>
          </Link>

          {meta?.recent_dates.length ? (
            <Select value={date} onValueChange={changeDay} size="compact">
              <SelectTrigger
                aria-label="数据日期"
                icon={Calendar}
                className="w-[136px] tabular-nums"
                placeholder="选择日期"
              />
              <SelectContent>
                {meta.recent_dates.map((d, i) => (
                  <SelectItem key={d} value={d} index={i}>
                    {d}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          ) : null}
        </nav>
      </header>

      <main className="relative flex-1 min-h-0 overflow-y-auto overscroll-y-none [scrollbar-gutter:stable_both-edges]">
        <div data-testid="factor-workbench" className="mx-auto w-full max-w-[640px] px-4 pt-3 pb-8">
          {isLoading ? (
            <div className="space-y-3" role="status" aria-label="正在读取行情">
              <Skeleton className="h-8 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
              <Skeleton className="h-14 w-full rounded-lg" />
            </div>
          ) : !meta || error ? (
            <Banner status="error" contrast="high">
              <BannerTitle>因子清单读取失败</BannerTitle>
              <BannerActions>
                <BannerAction variant="primary" onClick={() => void mutate()}>
                  重试
                </BannerAction>
              </BannerActions>
            </Banner>
          ) : (
            <div className="space-y-3">
              {/* 第一行：策略横向切换 + 自定义因子入口 */}
              <div className="flex items-center gap-2">
                <div className="min-w-0 flex-1">
                  <Tabs
                    size="compact"
                    selectedIndex={activePresetIdx}
                    onSelect={(idx) => {
                      const target = presets[idx];
                      if (target) choose(target.keys, target.join);
                    }}
                    aria-label="常用组合"
                    className="gap-1.5 overscroll-x-none scroll-fade-x"
                  >
                    {presets.map((v, i) => (
                      <TabsItem key={v.key} index={i} label={v.name} />
                    ))}
                  </Tabs>
                </div>

                <Button
                  type="button"
                  size="compact"
                  variant={!activePreset ? "primary" : "secondary"}
                  leadingIcon={Layers}
                  className="shrink-0"
                  onClick={() => setLibraryOpen(true)}
                >
                  因子
                </Button>
              </div>

              {/* 第二行：数量 + 市场条件精简入口 + 搜索/筛选 */}
              <div className="flex items-center justify-between gap-2">
                <div className="flex min-w-0 items-center gap-2">
                  {!waiting && !unavailable && selected.length > 0 && (
                    <span
                      aria-live="polite"
                      className={cn("shrink-0 text-foreground tabular-nums", typeClass("body"))}
                      style={{ fontVariationSettings: fontWeights.semibold }}
                    >
                      {hits.length} 只
                    </span>
                  )}
                  {showPullbackMarket && <MarketCheck day={day} />}
                </div>

                <div className="flex shrink-0 items-center gap-1.5">
                  <Tooltip content={searchOpen ? "收起搜索" : "搜索股票"} side="bottom">
                    <Button
                      type="button"
                      size="icon-compact"
                      variant={searchOpen || search ? "primary" : "secondary"}
                      aria-label={searchOpen ? "收起搜索" : "搜索股票"}
                      aria-expanded={searchOpen}
                      onClick={() => {
                        if (searchOpen && search) patch({ q: null });
                        setSearchOpen((prev) => !prev);
                      }}
                    >
                      <Search />
                    </Button>
                  </Tooltip>

                  <Button
                    type="button"
                    size="compact"
                    variant={activeFilterCount > 0 ? "primary" : "secondary"}
                    leadingIcon={Filter}
                    onClick={() => setFilterOpen(true)}
                  >
                    {activeFilterCount > 0 ? `筛选 ${activeFilterCount}` : "筛选"}
                  </Button>
                </div>
              </div>

              {/* 可展开的快捷搜索框 */}
              <AnimatePresence initial={false}>
                {searchOpen && (
                  <motion.div
                    key="stock-search"
                    initial={{ height: 0, opacity: 0 }}
                    animate={{ height: "auto", opacity: 1, transition: spring.fast }}
                    exit={{ height: 0, opacity: 0, transition: spring.fast.exit }}
                    className="overflow-hidden"
                  >
                    <div className="relative py-0.5">
                      <Search
                        size={14}
                        strokeWidth={1.5}
                        className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
                      />
                      <Input
                        ref={searchInputRef}
                        size="compact"
                        type="search"
                        aria-label="搜索股票"
                        placeholder="输入股票代码、名称或行业"
                        value={search}
                        onChange={(e) => patch({ q: e.target.value || null })}
                        className="pl-8 pr-8"
                      />
                      {search && (
                        <Tooltip content="清空搜索" side="top">
                          <Button
                            type="button"
                            variant="ghost"
                            size="icon-compact"
                            aria-label="清空搜索"
                            onClick={() => patch({ q: null })}
                            className="absolute top-1/2 right-0.5 -translate-y-1/2"
                          >
                            <Close />
                          </Button>
                        </Tooltip>
                      )}
                    </div>
                  </motion.div>
                )}
              </AnimatePresence>

              {/* 仅在自定义条件或附加筛选生效时显示条件标签 */}
              {hasChips && (
                <div className="flex flex-wrap items-center gap-1.5">
                  {!activePreset &&
                    selected.map((k) => (
                      <Button
                        key={k}
                        type="button"
                        size="compact"
                        variant="secondary"
                        trailingIcon={Close}
                        aria-label={`移除因子 ${nameOf(k)}`}
                        onClick={() => toggle(k)}
                      >
                        {nameOf(k)}
                      </Button>
                    ))}
                  {!activePreset && selected.length > 1 && (
                    <Button
                      type="button"
                      size="compact"
                      variant="secondary"
                      onClick={() => choose(selected, join === "or" ? "and" : "or")}
                    >
                      {join === "or" ? "任一满足" : "全部满足"}
                    </Button>
                  )}
                  {zone !== "all" && zoneLabel && (
                    <Button
                      type="button"
                      size="compact"
                      variant="secondary"
                      trailingIcon={Close}
                      aria-label="移除黄白线筛选"
                      onClick={() => patch({ lines: null })}
                    >
                      {zoneLabel}
                    </Button>
                  )}
                  {industry && (
                    <Button
                      type="button"
                      size="compact"
                      variant="secondary"
                      trailingIcon={Close}
                      aria-label="移除行业筛选"
                      onClick={() => patch({ industry: null })}
                    >
                      {industry}
                    </Button>
                  )}
                  {sort !== defaultSort && (
                    <Button
                      type="button"
                      size="compact"
                      variant="secondary"
                      trailingIcon={Close}
                      aria-label="恢复默认排序"
                      onClick={() => patch({ sort: null })}
                    >
                      {sortLabel}
                    </Button>
                  )}
                </div>
              )}

              {missingLines > 0 && (
                <p className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
                  {missingLines} 只缺少完整黄白线，未参与筛选。
                </p>
              )}

              {/* 选股列表主体 */}
              {!selected.length ? (
                <EmptyNotice
                  title="尚未选择条件"
                  description="点上方策略，或打开因子库自行组合。"
                  action={
                    <Button type="button" size="compact" variant="primary" onClick={() => setLibraryOpen(true)}>
                      选择因子
                    </Button>
                  }
                />
              ) : waiting ? (
                <div className="space-y-2 pt-2" role="status" aria-label="正在读取结果">
                  <Skeleton className="h-14 w-full rounded-lg" />
                  <Skeleton className="h-14 w-full rounded-lg" />
                  <Skeleton className="h-14 w-full rounded-lg" />
                  <Skeleton className="h-14 w-full rounded-lg" />
                </div>
              ) : unavailable ? (
                <Banner status="error" contrast="high">
                  <BannerTitle>当日扫描数据不全</BannerTitle>
                  <BannerDescription>请切换其他交易日，或重新读取。</BannerDescription>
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
                  title="暂无符合条件的股票"
                  description={
                    zone !== "all" || search || industry
                      ? "保留当前策略，清除筛选可查看全部结果。"
                      : "请切换其他交易日或策略。"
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
                <section aria-label="选股结果">
                  <div
                    className={cn(
                      ROW_GRID,
                      "border-b border-border px-2 pb-2 text-muted-foreground",
                      typeClass("caption"),
                    )}
                  >
                    <span>股票</span>
                    <span>近 20 日</span>
                    <span className="text-right">价格 / 涨跌</span>
                    <span className="text-right">
                      {scored ? "历史胜率" : pinOnly ? "短 / 长线" : "连命中"}
                    </span>
                  </div>

                  <StockList
                    key={date + selected.join() + zone + sort + industry + search}
                    items={compact}
                    highlightedCode={highlightedCode}
                    scored={scored}
                    pinOnly={pinOnly}
                    stockHref={stockHref}
                  />

                  {hits.length > shown && (
                    <div className="mt-4">
                      <Button
                        type="button"
                        size="default"
                        variant="secondary"
                        className="w-full tabular-nums"
                        onClick={() => setLimit(shown + PAGE_SIZE)}
                      >
                        显示更多（剩余 {hits.length - shown} 只）
                      </Button>
                    </div>
                  )}

                  <footer className={cn("mt-6 border-t border-border pt-4 text-muted-foreground tabular-nums", typeClass("caption"))}>
                    {scored && historyThrough ? (
                      <>
                        同类信号回测截至 <time>{historyThrough}</time>，研究工具，不构成投资建议
                      </>
                    ) : (
                      "研究工具，不构成投资建议"
                    )}
                  </footer>
                </section>
              )}
            </div>
          )}
        </div>
      </main>

      {/* 因子库弹窗 */}
      <Dialog open={libraryOpen} onOpenChange={setLibraryOpen}>
        <DialogContent
          size="lg"
          showCloseButton={false}
          className="flex max-h-[min(700px,calc(100dvh-2rem))] flex-col p-0 overflow-hidden"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5">
            <DialogHeader className="mb-0">
              <DialogTitle>因子组合</DialogTitle>
            </DialogHeader>
            <DialogClose
              render={
                <Tooltip content="关闭" side="bottom">
                  <Button type="button" variant="ghost" size="icon-compact" aria-label="关闭">
                    <Close />
                  </Button>
                </Tooltip>
              }
            />
          </div>

          <div className="shrink-0 space-y-2.5 border-b border-border px-4 py-3">
            <div className="relative">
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
                value={factorQuery}
                onChange={(e) => setFactorQuery(e.target.value)}
                className="pl-8 pr-8"
              />
              {factorQuery && (
                <Tooltip content="清空搜索" side="top">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-compact"
                    aria-label="清空因子搜索"
                    onClick={() => setFactorQuery("")}
                    className="absolute top-1/2 right-0.5 -translate-y-1/2"
                  >
                    <Close />
                  </Button>
                </Tooltip>
              )}
            </div>

            {selected.length > 1 && (
              <div className="flex items-center justify-between gap-2">
                <span className={cn("text-muted-foreground", typeClass("caption"))}>多因子关系</span>
                <Tabs
                  size="compact"
                  selectedIndex={join === "or" ? 1 : 0}
                  onSelect={(idx) => choose(selected, idx === 1 ? "or" : "and")}
                  aria-label="组合关系"
                  className="gap-1.5"
                >
                  <TabsItem index={0} label="全部满足" />
                  <TabsItem index={1} label="任一满足" />
                </Tabs>
              </div>
            )}
          </div>

          <div className="flex-1 min-h-0 space-y-5 overflow-y-auto overscroll-y-contain px-4 py-4">
            {visibleFactors.length ? (
              ["形态", ...(meta?.groups ?? [])].map((group) => {
                const groupItems = visibleFactors.filter((f) => f.group === group);
                if (!groupItems.length) return null;
                return (
                  <section key={group} className="space-y-1.5">
                    <h3
                      className={cn("px-2 text-muted-foreground", typeClass("caption"))}
                      style={{ fontVariationSettings: fontWeights.semibold }}
                    >
                      {group}
                    </h3>
                    <div className="flex flex-col gap-1">
                      {groupItems.map((f) => {
                        const checked = selected.includes(f.key);
                        const hitCount = byFactor?.[f.key]?.length;
                        return (
                            <label
                              key={f.key}
                              className={cn(
                                "flex cursor-pointer items-start justify-between gap-3 rounded-lg px-2 py-2 transition-colors duration-80",
                                checked && "bg-active",
                              )}
                            >
                            <span className="flex min-w-0 items-start gap-2.5">
                              <span className="flex h-[20px] shrink-0 items-center">
                                <Checkbox
                                  size="compact"
                                  checked={checked}
                                  onCheckedChange={() => toggle(f.key)}
                                />
                              </span>
                              <span className="flex min-w-0 flex-col gap-0.5">
                                <span
                                  className={cn("text-foreground", typeClass("body"))}
                                  style={{
                                    fontVariationSettings: checked ? fontWeights.semibold : fontWeights.normal,
                                  }}
                                >
                                  {f.name}
                                </span>
                                {(f.plain || f.desc) && (
                                  <span className={cn("text-muted-foreground [text-wrap:pretty]", typeClass("caption"))}>
                                    {f.plain || f.desc}
                                  </span>
                                )}
                              </span>
                            </span>
                            {hitCount != null && (
                              <span className={cn("shrink-0 pt-0.5 text-muted-foreground tabular-nums", typeClass("caption"))}>
                                {hitCount}
                              </span>
                            )}
                          </label>
                        );
                      })}
                    </div>
                  </section>
                );
              })
            ) : (
              <EmptyNotice title="未找到匹配因子" description="试试搜索“白线”或“黄线”。" />
            )}
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3">
            <Button
              type="button"
              variant="secondary"
              size="compact"
              disabled={!selected.length}
              onClick={() => choose([], "and")}
            >
              清空
            </Button>
            <Button
              type="button"
              variant="primary"
              size="compact"
              className="tabular-nums"
              onClick={() => setLibraryOpen(false)}
            >
              查看 {hits.length} 只结果
            </Button>
          </div>
        </DialogContent>
      </Dialog>

      {/* 筛选与排序弹窗 */}
      <Dialog open={filterOpen} onOpenChange={setFilterOpen}>
        <DialogContent
          size="sm"
          showCloseButton={false}
          className="flex max-h-[min(640px,calc(100dvh-2rem))] flex-col p-0 overflow-hidden"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5">
            <DialogHeader className="mb-0">
              <DialogTitle>筛选与排序</DialogTitle>
            </DialogHeader>
            <DialogClose
              render={
                <Tooltip content="关闭" side="bottom">
                  <Button type="button" variant="ghost" size="icon-compact" aria-label="关闭">
                    <Close />
                  </Button>
                </Tooltip>
              }
            />
          </div>

          <div className="flex-1 min-h-0 space-y-5 overflow-y-auto overscroll-y-contain px-4 py-4">
            <section className="space-y-2">
              <h3
                className={cn("text-foreground", typeClass("body"))}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                知行黄白线
              </h3>
              <div className="grid grid-cols-2 gap-2">
                {zones.map((z) => {
                  const selectedZone = zone === z.value;
                  return (
                    <Button
                      key={z.value}
                      type="button"
                      size="compact"
                      variant={selectedZone ? "primary" : "secondary"}
                      aria-pressed={selectedZone}
                      className="w-full"
                      onClick={() => patch({ lines: z.value === "all" ? null : z.value, industry: null })}
                    >
                      {z.label}
                    </Button>
                  );
                })}
              </div>
            </section>

            <section className="space-y-2">
              <h3
                className={cn("text-foreground", typeClass("body"))}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                行业
              </h3>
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
            </section>

            <section className="space-y-2">
              <h3
                className={cn("text-foreground", typeClass("body"))}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                排序方式
              </h3>
              <div className="flex flex-wrap gap-2">
                {scored && (
                  <Button
                    type="button"
                    size="compact"
                    variant={sort === "score" ? "primary" : "secondary"}
                    aria-pressed={sort === "score"}
                    onClick={() => patch({ sort: null })}
                  >
                    形态排名
                  </Button>
                )}
                <Button
                  type="button"
                  size="compact"
                  variant={sort === "streak" ? "primary" : "secondary"}
                  aria-pressed={sort === "streak"}
                  onClick={() => patch({ sort: scored ? "streak" : null })}
                >
                  连命中天数
                </Button>
                <Button
                  type="button"
                  size="compact"
                  variant={sort === "pct" ? "primary" : "secondary"}
                  aria-pressed={sort === "pct"}
                  onClick={() => patch({ sort: "pct" })}
                >
                  涨跌幅
                </Button>
              </div>
            </section>
          </div>

          <div className="flex shrink-0 items-center justify-between gap-2 border-t border-border px-4 py-3">
            <Button
              type="button"
              variant="secondary"
              size="compact"
              disabled={activeFilterCount === 0}
              onClick={() => patch({ lines: null, industry: null, sort: null })}
            >
              重置筛选
            </Button>
            <Button
              type="button"
              variant="primary"
              size="compact"
              className="tabular-nums"
              onClick={() => setFilterOpen(false)}
            >
              查看 {hits.length} 只结果
            </Button>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
