import { useMemo, useState } from "react";
import { AnimatePresence, motion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { Banner, BannerAction, BannerActions, BannerTitle } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Check, ChevronDown, ChevronUp, ExternalLink, Refresh } from "@/components/icons";
import { Link, useSearchParams } from "@/lib/spa-router";
import { useFactors, useHitIndex, useKline, useScanDay, useStockProfile } from "@/lib/hooks";
import { buildOverlay } from "@/lib/overlay";
import { chartColors as colors } from "@/lib/tokens";
import { needleSeries, signalHistory, type NeedleDay } from "@/lib/signal-history";
import { pullback, preset, needleKey, needleName, position } from "@/lib/trend";
import { CopyButton } from "@/components/ui";
import { ScoreBreakdown, ScoreMissing } from "@/components/today/score";
import { fontWeights } from "@/lib/font-weight";
import { typeClass } from "@/lib/size-context";
import { spring } from "@/lib/springs";
import { cn } from "@/lib/utils";
import { KlineChart } from "./kline-chart";

const num = (v?: number | null, n = 2) => (v == null ? "—" : v.toFixed(n));

function LegendValue({
  label,
  value,
  color,
  digits = 2,
}: {
  label: string;
  value: number | undefined | null;
  color: string;
  digits?: number;
}) {
  return (
    <span className={cn("inline-flex items-center gap-1.5 tabular-nums", typeClass("caption"))}>
      <span className="h-[2px] w-2.5 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground" style={{ fontVariationSettings: fontWeights.semibold }}>
        {num(value, digits)}
      </span>
    </span>
  );
}

function NeedleCheck({ value, hit }: { value: NeedleDay; hit?: boolean }) {
  const { short, long, highDays, crossed } = value;
  const checks = [
    { ok: short != null && short <= 30, text: "短线 ≤ 30" },
    { ok: !!crossed, text: crossed ? `${crossed.slice(5)} 下穿` : "近 3 日下穿" },
    { ok: long != null && long >= 85, text: "长线 ≥ 85" },
    { ok: highDays != null && highDays >= 4, text: `近 5 天有 ${highDays ?? "—"} 天达标，需至少 4 天` },
  ];
  const enough = short != null && long != null && highDays != null;
  const passed = checks.filter((c) => c.ok).length;

  return (
    <div className="space-y-2">
      <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
        <LegendValue label="短线" value={short} color="var(--fluid-accent)" digits={1} />
        <LegendValue label="长线" value={long} color="var(--dk-gold)" digits={1} />
        <span
          className={cn("text-foreground tabular-nums", typeClass("caption"))}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          <time>{value.date.slice(5)}</time>{" "}
          {hit === true ? (value.cross ? "下穿并命中" : "命中") : hit === false ? "未命中" : "无扫描记录"}
        </span>
        {enough && (
          <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
            {passed} / 4 项达标
          </span>
        )}
      </div>

      <div className="flex flex-wrap items-center gap-2">
        {checks.map((item) => (
          <span
            key={item.text}
            className={cn(
              "inline-flex items-center gap-1 rounded-md border px-2 py-0.5 tabular-nums",
              typeClass("caption"),
              item.ok
                ? "border-[color:color-mix(in_oklab,var(--fluid-accent)_35%,transparent)] bg-[color:color-mix(in_oklab,var(--fluid-accent)_8%,transparent)] text-foreground"
                : "border-border bg-background text-muted-foreground",
            )}
          >
            {item.ok && <Check size={12} strokeWidth={2} className="shrink-0 text-[var(--fluid-accent)]" />}
            <span>{item.text}</span>
          </span>
        ))}
      </div>
    </div>
  );
}

interface ViewProps {
  code: string;
  embedded?: boolean;
}

export function StockView({ code, embedded = false }: ViewProps) {
  const [params, update] = useSearchParams();
  const keyList = params.get("strategies") ?? (embedded ? pullback.key : "");
  const join = params.get("join") === "or" ? "or" : "and";
  const zone = params.get("lines") ?? "all";
  const keys = useMemo(() => keyList.split(",").filter(Boolean), [keyList]);
  const { data: meta } = useFactors();
  const { data: index, error: indexError, mutate: reloadIndex } = useHitIndex();
  const date = params.get("date") || meta?.trade_date;
  const [period, setPeriod] = useState<"daily" | "weekly">("daily");
  const [mode, setMode] = useState<"ma" | "trend">("ma");
  const pane = params.get("indicator") === "needle" || (!params.has("indicator") && keys.includes(needleKey))
    ? "needle"
    : "kdj";
  const focus = params.get("mark") || "";
  const [hover, setHover] = useState<string | null>(null);
  const [allDates, setAllDates] = useState(false);

  const { data, error, isLoading, mutate } = useKline(code, period);
  const { data: profile } = useStockProfile(code);
  const weekly = period === "weekly";

  const bars = useMemo(
    () => data?.data.filter((row) => !date || String(row[0]) <= date || (weekly && data.as_of <= date)) ?? [],
    [data, date, weekly],
  );

  const anchor = bars.some((r) => r[0] === focus) ? focus : String(bars.at(-1)?.[0] ?? "");
  const wantsScore = !weekly && (keys.includes(pullback.key) || (!embedded && !keys.length));
  const scan = useScanDay(wantsScore && index?.hits[anchor]?.pullback ? anchor : undefined);
  const history = useMemo(
    () => (weekly ? [] : signalHistory(code, bars, index, keys, join, zone)),
    [code, bars, index, keys, join, zone, weekly],
  );

  const followsNeedle = keys.includes(needleKey);
  const needle = pane === "needle" && !weekly;
  const hits = useMemo(
    () =>
      history
        .filter((h) => (needle && !followsNeedle ? h.keys.includes(needleKey) : h.matched))
        .map((h) => h.date),
    [history, needle, followsNeedle],
  );
  const lines = useMemo(() => (needle ? needleSeries(bars) : undefined), [bars, needle]);

  const names = useMemo(() => {
    const map = new Map(meta?.factors.map((f) => [f.key, f.name]));
    map.set(pullback.key, pullback.name);
    return map;
  }, [meta]);

  const presetName = [preset, ...(meta?.presets ?? [])].find(
    (s) => s.keys.length === keys.length && s.join === join && s.keys.every((k) => keys.includes(k)),
  )?.name;
  const strategy =
    needle && !followsNeedle
      ? needleName
      : presetName ||
        (keys.length === 1 ? names.get(keys[0]) : keys.length ? "所选组合" : "全部因子") ||
        "所选策略";

  if (error) {
    return (
      <Banner status="error" contrast="high">
        <BannerTitle>个股行情读取失败</BannerTitle>
        <BannerActions>
          <BannerAction variant="primary" onClick={() => void mutate()}>
            重试
          </BannerAction>
        </BannerActions>
      </Banner>
    );
  }

  if (isLoading || !data) {
    return (
      <div className="space-y-4" role="status" aria-label="正在读取行情">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-7 w-48" />
          <Skeleton className="h-7 w-28" />
        </div>
        <Skeleton className="h-[420px] w-full rounded-xl" />
      </div>
    );
  }

  const last = buildOverlay(bars, bars.length - 1, weekly ? "weekly" : "daily");
  if (!last) {
    return (
      <div className="rounded-xl border border-border px-4 py-8 text-center text-muted-foreground">
        <p className={typeClass("body")}>所选日期没有可用行情</p>
      </div>
    );
  }

  const pinned =
    buildOverlay(
      bars,
      bars.findIndex((row) => row[0] === anchor),
      weekly ? "weekly" : "daily",
    ) ?? last;
  const barIdx = bars.findIndex((b) => b[0] === (hover || anchor));
  const selected = buildOverlay(bars, barIdx, weekly ? "weekly" : "daily") ?? last;
  const inspected = history.find((h) => h.date === selected.date);
  const candidates = scan.data?.factors.pullback?.hits;
  const score = candidates?.find((h) => h.code === code)?.pullback_score;
  const showScore = wantsScore && !scan.isLoading && !!index;
  const dailyValue = lines?.[barIdx];
  const weeklyDate = weekly && selected.date === data.week_end && data.current_week_partial;

  const detailParams = new URLSearchParams(params);
  detailParams.set("stock", code);
  detailParams.set("indicator", pane);
  detailParams.set("strategies", keyList);

  const choose = (d: string, indicator?: string) => {
    setHover(null);
    const next = new URLSearchParams(params);
    if (d) {
      next.set("mark", d);
      next.set("stock", code);
    } else {
      next.delete("mark");
    }
    if (indicator) next.set("indicator", indicator);
    update(next, { replace: true });
  };

  const records = history.filter((h) => h.keys.length);
  const linePos =
    !weekly && pinned.trendLine != null && pinned.dkLine != null
      ? position(pinned.close, [pinned.trendLine, pinned.dkLine])
      : null;

  return (
    <article className="space-y-4">
      {/* 个股行情头部 */}
      <div className="space-y-2 border-b border-border pb-3.5">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-baseline gap-x-3 gap-y-1 min-w-0 max-sm:gap-x-1">
            <div className="inline-flex items-center gap-1.5">
              <h2
                className={cn("text-foreground", typeClass("title"))}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                {data.name}
              </h2>
              <span className={cn("text-muted-foreground tabular-nums", typeClass("body"))}>{code}</span>
              <CopyButton text={code} />
            </div>

            <div className="inline-flex items-baseline gap-2 tabular-nums">
              <span
                className={cn("text-foreground", typeClass("title"))}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                {num(pinned.close)}
              </span>
              <span
                className={cn(
                  typeClass("subtitle"),
                  pinned.change > 0 ? "text-bull" : pinned.change < 0 ? "text-bear" : "text-muted-foreground",
                )}
                style={{ fontVariationSettings: fontWeights.semibold }}
              >
                {pinned.change > 0 ? "+" : ""}
                {num(pinned.change)}%
              </span>
            </div>
          </div>

          <div className="flex items-center gap-2 shrink-0">
            <Tabs
              size="compact"
              selectedIndex={weekly ? 1 : 0}
              onSelect={(idx) => {
                choose("");
                setPeriod(idx === 1 ? "weekly" : "daily");
              }}
              aria-label="K线周期"
              className="gap-1"
            >
              <TabsItem index={0} label="日 K" />
              <TabsItem index={1} label="周 K" />
            </Tabs>

            {embedded && (
              <Button
                variant="secondary"
                size="compact"
                trailingIcon={ExternalLink}
                render={<Link to={`/stock/${code}?${detailParams}`} />}
                nativeButton={false}
                aria-label={`查看 ${data.name} 详情`}
              >
                详情
              </Button>
            )}
          </div>
        </div>

        <div className={cn("flex flex-wrap items-center gap-x-2 gap-y-1 text-muted-foreground tabular-nums sm:gap-x-4", typeClass("caption"))}>
          {anchor !== last.date && (
            <Badge variant="solid" color="accent" size="compact">
              <time>{anchor}</time>
            </Badge>
          )}
          {profile?.industry && <span>{profile.industry}</span>}
          {anchor === last.date && !params.has("date") && profile?.cap_yi != null && (
            <span>流通市值 {profile.cap_yi} 亿</span>
          )}
          {linePos && <span className="text-foreground">{linePos}</span>}
          {showScore && score && (
            <Button
              variant="secondary"
              size="compact"
              nativeButton={false}
              render={<a href="#signal-score" />}
              trailingIcon={ChevronDown}
              aria-label={`形态分 ${score.total.toFixed(2)}，查看回测`}
            >
              形态分 {score.total.toFixed(2)}
            </Button>
          )}
        </div>
      </div>

      {/* 命中日导航 / 周线指标切换 */}
      {weekly ? (
        <div className="flex flex-wrap items-center justify-between gap-2">
          <Tabs
            size="compact"
            selectedIndex={mode === "trend" ? 1 : 0}
            onSelect={(idx) => setMode(idx === 1 ? "trend" : "ma")}
            aria-label="周线指标"
            className="gap-1"
          >
            <TabsItem index={0} label="均线" />
            <TabsItem index={1} label="黄白线" />
          </Tabs>
          <span className={cn("text-muted-foreground", typeClass("caption"))}>
            切回日 K 查看命中日期与历史表现
          </span>
        </div>
      ) : (
        <div className="space-y-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <span
              className={cn("text-foreground shrink-0", typeClass("caption"))}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {strategy}命中日
            </span>

            {indexError ? (
              <Button
                type="button"
                variant="secondary"
                size="compact"
                leadingIcon={Refresh}
                onClick={() => void reloadIndex()}
              >
                重读扫描记录
              </Button>
            ) : !index ? (
              <span className={cn("text-muted-foreground", typeClass("caption"))}>读取中…</span>
            ) : hits.length ? (
              <div className="flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto overscroll-x-none max-sm:order-last max-sm:basis-full">
                {hits.map((d) => {
                  const isCurrent = anchor === d;
                  return (
                    <Button
                      key={d}
                      type="button"
                      size="compact"
                      variant={isCurrent ? "primary" : "secondary"}
                      aria-pressed={isCurrent}
                      className="shrink-0 tabular-nums"
                      onClick={() => choose(d)}
                    >
                      {d.slice(5)}
                    </Button>
                  );
                })}
              </div>
            ) : (
              <span className={cn("text-muted-foreground", typeClass("caption"))}>所选时段未查到命中</span>
            )}

            <Button
              type="button"
              size="compact"
              variant="secondary"
              aria-expanded={allDates}
              className="max-sm:ml-auto"
              trailingIcon={allDates ? ChevronUp : ChevronDown}
              onClick={() => setAllDates((prev) => !prev)}
            >
              {allDates ? "收起记录" : "全部记录"}
            </Button>
          </div>

          <AnimatePresence initial={false}>
            {allDates && (
              <motion.section
                key="history-log"
                aria-label="日期与策略"
                initial={{ height: 0, opacity: 0 }}
                animate={{ height: "auto", opacity: 1, transition: spring.moderate }}
                exit={{ height: 0, opacity: 0, transition: spring.moderate.exit }}
                className="overflow-hidden"
              >
                <div className="space-y-2.5 rounded-xl border border-border bg-background p-3.5">
                  <p className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
                    截至 <time>{last.date}</time> 共 {history.length} 个扫描日，点击日期定位到图上。
                  </p>
                  {records.length ? (
                    <div className="max-h-52 space-y-1.5 overflow-y-auto pr-1">
                      {records.map((h) => (
                        <div key={h.date} className="flex items-center gap-2.5">
                          <Button
                            type="button"
                            size="compact"
                            variant={h.date === anchor ? "primary" : "secondary"}
                            className="shrink-0 tabular-nums"
                            onClick={() => {
                              choose(h.date);
                              setAllDates(false);
                            }}
                          >
                            {h.date}
                          </Button>
                          <span className={cn("min-w-0 text-foreground", typeClass("caption"))}>
                            {h.keys.map((k) => names.get(k) ?? k).join("、")}
                          </span>
                        </div>
                      ))}
                    </div>
                  ) : (
                    index && <p className={cn("text-muted-foreground", typeClass("caption"))}>没有已记录的命中</p>
                  )}
                </div>
              </motion.section>
            )}
          </AnimatePresence>
        </div>
      )}

      {/* K 线数据条与主图 */}
      <div className="space-y-2">
        <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5">
          <div className={cn("flex flex-wrap items-center gap-x-3 gap-y-1 tabular-nums", typeClass("caption"))}>
            <span className="text-foreground" style={{ fontVariationSettings: fontWeights.semibold }}>
              {weeklyDate ? (
                <>
                  <time>{data.as_of}</time> 本周未完
                </>
              ) : (
                <time>{selected.date}</time>
              )}
            </span>
            <span className="text-muted-foreground">
              开 <span className="text-foreground">{num(selected.open)}</span>
            </span>
            <span className="text-muted-foreground">
              高 <span className="text-foreground">{num(selected.high)}</span>
            </span>
            <span className="text-muted-foreground">
              低 <span className="text-foreground">{num(selected.low)}</span>
            </span>
            <span className="text-muted-foreground">
              收 <span className="text-foreground">{num(selected.close)}</span>
            </span>
            <span className="text-muted-foreground">
              量 <span className="text-foreground">{selected.volume.toLocaleString("zh-CN")} 手</span>
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-x-3.5 gap-y-1">
            {!weekly || mode === "trend" ? (
              <>
                <LegendValue label="知行白线" value={selected.trendLine} color="var(--foreground)" />
                <LegendValue label="知行黄线" value={selected.dkLine} color="var(--dk-gold)" />
                {!weekly && <LegendValue label="生命线" value={selected.lifeline} color={colors.lifeline} />}
              </>
            ) : (
              <>
                <LegendValue label="MA5" value={selected.ma5} color={colors.ma5} />
                <LegendValue label="MA10" value={selected.ma10} color="var(--fluid-accent)" />
                <LegendValue label="MA20" value={selected.ma20} color={colors.ma20} />
                <LegendValue label="MA60" value={selected.ma60} color={colors.ma60} />
              </>
            )}
          </div>
        </div>

        <KlineChart
          bars={bars}
          weekly={weekly}
          trend={mode === "trend"}
          needle={lines}
          hits={hits}
          focus={anchor}
          strategy={strategy}
          onHover={setHover}
          onSelect={choose}
        />
      </div>

      {/* 日线副图指标与当日命中说明 */}
      {!weekly && (
        <div className="space-y-3">
          <div className="flex flex-wrap items-start justify-between gap-3 border-t border-border pt-3">
            <Tabs
              size="compact"
              selectedIndex={pane === "needle" ? 1 : 0}
              onSelect={(idx) => choose("", idx === 1 ? "needle" : "kdj")}
              aria-label="日线副图"
              className="gap-1 shrink-0"
            >
              <TabsItem index={0} label="KDJ" />
              <TabsItem index={1} label={needleName} />
            </Tabs>

            <div className={cn("min-w-0 flex-1 sm:flex sm:justify-end", dailyValue && "max-sm:basis-full")}>
              {dailyValue ? (
                <NeedleCheck
                  value={dailyValue}
                  hit={
                    inspected && index?.hits[selected.date]?.[needleKey]
                      ? inspected.keys.includes(needleKey)
                      : undefined
                  }
                />
              ) : (
                <div className="flex flex-wrap items-center gap-x-4 gap-y-1 pt-1">
                  <LegendValue label="K" value={selected.kdjK} color="var(--fluid-accent)" />
                  <LegendValue label="D" value={selected.kdjD} color="var(--dk-gold)" />
                  <LegendValue label="J" value={selected.kdjJ} color="var(--kdj-j)" />
                </div>
              )}
            </div>
          </div>

          <div className={cn("flex flex-wrap items-baseline gap-2 tabular-nums", typeClass("body"))}>
            <span className="text-foreground" style={{ fontVariationSettings: fontWeights.semibold }}>
              <time>{selected.date}</time>
            </span>
            <span className="text-muted-foreground">
              {inspected?.keys.length
                ? `命中 ${inspected.keys.map((k) => names.get(k) ?? k).join("、")}`
                : inspected
                  ? "没有命中记录"
                  : "没有当日扫描记录"}
            </span>
          </div>

          {needle && (
            <p className={cn("text-muted-foreground", typeClass("caption"))}>
              短线看 3 日，长线看 21 日。蓝点标出短线下穿 30 的日期，蓝色三角标出{strategy}命中日。
            </p>
          )}

          {showScore &&
            (score ? (
              <ScoreBreakdown score={score} name={data.name} date={anchor} />
            ) : keys.includes(pullback.key) ? (
              <ScoreMissing name={data.name} date={anchor} hasScan={!!candidates} />
            ) : null)}
        </div>
      )}
    </article>
  );
}
