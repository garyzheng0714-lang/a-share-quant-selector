import { useMemo, useState } from "react";
import { Banner, BannerAction, BannerActions, BannerTitle } from "@/components/ui/banner";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Skeleton } from "@/components/ui/skeleton";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { Check, Close, Refresh } from "@/components/icons";
import { useSearchParams } from "@/lib/spa-router";
import { useFactors, useHitIndex, useKline, useScanDay, useStockProfile } from "@/lib/hooks";
import { buildOverlay } from "@/lib/overlay";
import { chartColors as colors } from "@/lib/tokens";
import { needleSeries, signalHistory, type NeedleDay } from "@/lib/signal-history";
import { pullback, preset, needleKey, needleName, position } from "@/lib/trend";
import { CopyButton } from "@/components/ui";
import { ScoreBreakdown, ScoreMissing } from "@/components/today/score";
import { fontWeights } from "@/lib/font-weight";
import { typeClass } from "@/lib/size-context";
import { cn } from "@/lib/utils";
import { KlineChart } from "./kline-chart";

const num = (v?: number | null, n = 2) => (v == null ? "—" : v.toFixed(n));

function formatVolume(volume: number) {
  if (volume >= 1e8) return `${(volume / 1e8).toFixed(2)}亿手`;
  if (volume >= 1e4) return `${(volume / 1e4).toFixed(1)}万手`;
  return `${volume.toLocaleString("zh-CN")}手`;
}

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
    <span className={cn("inline-flex items-center gap-1 tabular-nums whitespace-nowrap", typeClass("caption"))}>
      <span className="h-[2px] w-2 shrink-0 rounded-full" style={{ backgroundColor: color }} aria-hidden="true" />
      <span className="text-muted-foreground">{label}</span>
      <span className="text-foreground" style={{ fontVariationSettings: fontWeights.semibold }}>
        {num(value, digits)}
      </span>
    </span>
  );
}

function NeedleCheck({ value }: { value: NeedleDay }) {
  const { short, long, highDays, crossed } = value;
  const checks = [
    { ok: short != null && short <= 30, text: "短线 ≤ 30" },
    { ok: !!crossed, text: crossed ? `${crossed.slice(5)} 下穿` : "近 3 日下穿" },
    { ok: long != null && long >= 85, text: "长线 ≥ 85" },
    { ok: highDays != null && highDays >= 4, text: `近 5 日 ${highDays ?? "—"}/4 天达标` },
  ];

  return (
    <div className="flex flex-wrap items-center gap-1.5">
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
  );
}

interface ViewProps {
  code: string;
  period: "daily" | "weekly";
}

export function StockView({ code, period }: ViewProps) {
  const [params, update] = useSearchParams();
  const keyList = params.get("strategies") ?? "";
  const join = params.get("join") === "or" ? "or" : "and";
  const zone = params.get("lines") ?? "all";
  const keys = useMemo(() => keyList.split(",").filter(Boolean), [keyList]);
  const { data: meta } = useFactors();
  const { data: index, error: indexError, mutate: reloadIndex } = useHitIndex();
  const date = params.get("date") || meta?.trade_date;
  const [mode, setMode] = useState<"ma" | "trend">("ma");
  const pane =
    params.get("indicator") === "needle" || (!params.has("indicator") && keys.includes(needleKey))
      ? "needle"
      : "kdj";
  const focus = params.get("mark") || "";
  const [hover, setHover] = useState<string | null>(null);
  const [recordsOpen, setRecordsOpen] = useState(false);

  const { data, error, isLoading, mutate } = useKline(code, period);
  const { data: profile } = useStockProfile(code);
  const weekly = period === "weekly";

  const bars = useMemo(
    () => data?.data.filter((row) => !date || String(row[0]) <= date || (weekly && data.as_of <= date)) ?? [],
    [data, date, weekly],
  );

  const anchor = bars.some((r) => r[0] === focus) ? focus : String(bars.at(-1)?.[0] ?? "");
  const wantsScore = !weekly && (keys.includes(pullback.key) || !keys.length);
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
      <div className="space-y-3" role="status" aria-label="正在读取行情">
        <div className="flex items-center justify-between gap-4">
          <Skeleton className="h-7 w-40 rounded-lg" />
          <Skeleton className="h-7 w-28 rounded-lg" />
        </div>
        <Skeleton className="h-[340px] w-full rounded-xl" />
      </div>
    );
  }

  const last = buildOverlay(bars, bars.length - 1, weekly ? "weekly" : "daily");
  if (!last) {
    return (
      <div className="rounded-xl border border-border px-4 py-10 text-center text-muted-foreground">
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
  const candidates = scan.data?.factors.pullback?.hits;
  const score = candidates?.find((h) => h.code === code)?.pullback_score;
  const showScore = wantsScore && !scan.isLoading && !!index;
  const dailyValue = lines?.[barIdx];
  const weeklyDate = weekly && selected.date === data.week_end && data.current_week_partial;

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
    <article className="space-y-3">
      {/* 极简个股头部：名称、代码、现价涨跌与一行核心元信息 */}
      <div className="space-y-1">
        <div className="flex items-center justify-between gap-2">
          <div className="flex min-w-0 items-center gap-1.5">
            <h1
              className={cn("truncate text-foreground", typeClass("title"))}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {data.name}
            </h1>
            <span className={cn("shrink-0 text-muted-foreground tabular-nums", typeClass("body"))}>
              {code}
            </span>
            <CopyButton text={code} />
          </div>

          <div className="flex shrink-0 items-baseline gap-2 tabular-nums">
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

        <div
          className={cn(
            "flex flex-wrap items-center gap-x-3 gap-y-0.5 text-muted-foreground tabular-nums",
            typeClass("caption"),
          )}
        >
          {profile?.industry && <span>{profile.industry}</span>}
          {!params.has("date") && profile?.cap_yi != null && <span>流通 {profile.cap_yi} 亿</span>}
          {linePos && <span className="text-foreground">{linePos}</span>}
          {params.has("date") && date && (
            <span>
              截至 <time>{date}</time>
            </span>
          )}
        </div>
      </div>

      {/* 紧贴 K 线的精简行情条（不裁切成交量与单位） + K 线主图 */}
      <div className="space-y-1">
        <div
          className={cn(
            "flex items-center justify-between gap-2 tabular-nums",
            typeClass("caption"),
          )}
        >
          <span
            className="text-foreground"
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            {weeklyDate ? (
              <>
                <time>{data.as_of}</time> 未完
              </>
            ) : (
              <time>{selected.date}</time>
            )}
          </span>
          <span className="shrink-0 text-muted-foreground">
            量 <span className="text-foreground">{formatVolume(selected.volume)}</span>
          </span>
        </div>

        <div
          className={cn(
            "flex items-center justify-between gap-2 tabular-nums sm:justify-start sm:gap-4",
            typeClass("caption"),
          )}
        >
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
        </div>

        <div className="flex flex-wrap items-center gap-x-3 gap-y-0.5">
          {!weekly || mode === "trend" ? (
            <>
              <LegendValue label="白" value={selected.trendLine} color="var(--foreground)" />
              <LegendValue label="黄" value={selected.dkLine} color="var(--dk-gold)" />
              {!weekly && <LegendValue label="生命" value={selected.lifeline} color={colors.lifeline} />}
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
          subHeader={
            !weekly ? (
              <div className="flex flex-wrap items-center justify-between gap-2">
                <Tabs
                  size="compact"
                  selectedIndex={pane === "needle" ? 1 : 0}
                  onSelect={(idx) => choose("", idx === 1 ? "needle" : "kdj")}
                  aria-label="日线副图"
                  className="gap-1.5 shrink-0"
                >
                  <TabsItem index={0} label="KDJ" />
                  <TabsItem index={1} label={needleName} />
                </Tabs>

                <div className="flex items-center gap-3">
                  {dailyValue ? (
                    <>
                      <LegendValue label="短" value={dailyValue.short} color="var(--fluid-accent)" digits={1} />
                      <LegendValue label="长" value={dailyValue.long} color="var(--dk-gold)" digits={1} />
                    </>
                  ) : (
                    <>
                      <LegendValue label="K" value={selected.kdjK} color="var(--fluid-accent)" digits={1} />
                      <LegendValue label="D" value={selected.kdjD} color="var(--dk-gold)" digits={1} />
                      <LegendValue label="J" value={selected.kdjJ} color="var(--kdj-j)" digits={1} />
                    </>
                  )}
                </div>
              </div>
            ) : undefined
          }
        />
      </div>

      {/* 周线指标切换 / 日线单针条件与命中日 */}
      {weekly ? (
        <div className="flex items-center justify-between gap-2">
          <Tabs
            size="compact"
            selectedIndex={mode === "trend" ? 1 : 0}
            onSelect={(idx) => setMode(idx === 1 ? "trend" : "ma")}
            aria-label="周线指标"
            className="gap-1.5"
          >
            <TabsItem index={0} label="均线" />
            <TabsItem index={1} label="黄白线" />
          </Tabs>
        </div>
      ) : (
        <div className="space-y-3">
          {dailyValue && <NeedleCheck value={dailyValue} />}

          {/* 命中日快捷切换 + 全部记录弹窗 */}
          <div className="flex items-center gap-2 pt-0.5">
            <span
              className={cn("shrink-0 text-muted-foreground", typeClass("caption"))}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {needle && !followsNeedle ? `${needleName}命中` : "命中日"}
            </span>

            {indexError ? (
              <Button
                type="button"
                variant="secondary"
                size="compact"
                leadingIcon={Refresh}
                onClick={() => void reloadIndex()}
              >
                重试
              </Button>
            ) : !index ? (
              <span className={cn("text-muted-foreground", typeClass("caption"))}>读取中…</span>
            ) : hits.length ? (
              <ul className="flex min-w-0 flex-1 list-none items-center gap-1.5 overflow-x-auto overscroll-x-none scroll-fade-x scrollbar-hide py-0.5">
                {hits.map((d) => {
                  const isCurrent = anchor === d;
                  return (
                    <li key={d} className="shrink-0">
                      <Button
                        type="button"
                        size="compact"
                        variant={isCurrent ? "primary" : "secondary"}
                        aria-pressed={isCurrent}
                        className="tabular-nums"
                        onClick={() => choose(d)}
                      >
                        {d.slice(5)}
                      </Button>
                    </li>
                  );
                })}
              </ul>
            ) : (
              <span className={cn("min-w-0 flex-1 text-muted-foreground", typeClass("caption"))}>
                暂无命中
              </span>
            )}

            <Button
              type="button"
              size="compact"
              variant="secondary"
              className="shrink-0"
              onClick={() => setRecordsOpen(true)}
            >
              记录
            </Button>
          </div>

          {showScore &&
            (score ? (
              <ScoreBreakdown score={score} date={anchor} isPastDate={anchor !== last.date} />
            ) : keys.includes(pullback.key) ? (
              <ScoreMissing name={data.name} date={anchor} hasScan={!!candidates} />
            ) : null)}
        </div>
      )}

      <p className={cn("pt-2 text-muted-foreground", typeClass("caption"))}>
        研究工具，不构成投资建议
      </p>

      {/* 历史命中记录弹窗 */}
      <Dialog open={recordsOpen} onOpenChange={setRecordsOpen}>
        <DialogContent
          size="sm"
          showCloseButton={false}
          className="flex max-h-[min(600px,calc(100dvh-2rem))] flex-col p-0 overflow-hidden"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5">
            <DialogHeader className="mb-0">
              <DialogTitle>历史命中记录</DialogTitle>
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

          <div className="flex-1 min-h-0 space-y-2.5 overflow-y-auto overscroll-y-contain px-4 py-4">
            <p className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
              截至 <time>{last.date}</time> 共 {history.length} 个扫描日，点日期定位到 K 线。
            </p>
            {records.length ? (
              <div className="space-y-2">
                {records.map((h) => (
                  <div key={h.date} className="flex items-center gap-2.5">
                    <Button
                      type="button"
                      size="compact"
                      variant={h.date === anchor ? "primary" : "secondary"}
                      className="shrink-0 tabular-nums"
                      onClick={() => {
                        choose(h.date);
                        setRecordsOpen(false);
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
              <p className={cn("py-6 text-center text-muted-foreground", typeClass("body"))}>
                暂无已记录的命中
              </p>
            )}
          </div>
        </DialogContent>
      </Dialog>
    </article>
  );
}
