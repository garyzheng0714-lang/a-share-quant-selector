import type { ReactNode } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Banner, BannerTitle } from "@/components/ui/banner";
import { AlertCircle, Info } from "@/components/icons";
import { fontWeights } from "@/lib/font-weight";
import { typeClass } from "@/lib/size-context";
import type { Score, ScoreHistory } from "@/lib/trend";
import { cn } from "@/lib/utils";

function winRate(history: ScoreHistory) {
  return `${((100 * history.wins) / history.count).toFixed(1)}%`;
}

function MetricBlock({ label, children }: { label: string; children: ReactNode }) {
  return (
    <div className="flex flex-col gap-0.5">
      <span className={cn("text-muted-foreground", typeClass("caption"))}>{label}</span>
      {children}
    </div>
  );
}

export function HistoryRate({ history }: { history?: ScoreHistory }) {
  if (!history) {
    return <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>—</span>;
  }
  if (!history.count) {
    return <span className={cn("text-muted-foreground", typeClass("caption"))}>无样本</span>;
  }
  const isFew = history.days < 30;
  return (
    <span className="inline-flex flex-col items-end tabular-nums">
      {isFew ? (
        <span
          className={cn("inline-flex items-center gap-1 text-warning-ink", typeClass("body"))}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          <AlertCircle size={13} strokeWidth={1.75} className="shrink-0" />
          <span>样本少</span>
        </span>
      ) : (
        <span
          className={cn("text-foreground", typeClass("subtitle"))}
          style={{ fontVariationSettings: fontWeights.semibold }}
        >
          {winRate(history)}
        </span>
      )}
      <span className={cn("text-muted-foreground", typeClass("caption"))}>{history.count} 笔</span>
    </span>
  );
}

export function NetReturn({
  value,
  role = "subtitle",
  semibold = false,
}: {
  value?: number | null;
  role?: "display" | "title" | "subtitle" | "body" | "caption";
  semibold?: boolean;
}) {
  if (value == null) {
    return <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>—</span>;
  }
  return (
    <span
      className={cn(
        "tabular-nums",
        typeClass(role),
        value > 0 ? "text-bull" : value < 0 ? "text-bear" : "text-foreground",
      )}
      style={{ fontVariationSettings: semibold ? fontWeights.semibold : fontWeights.normal }}
    >
      {value > 0 ? "+" : ""}
      {value.toFixed(2)}%
    </span>
  );
}

export function ScoreMissing({ name, date, hasScan }: { name: string; date: string; hasScan: boolean }) {
  return (
    <section
      aria-label="顺势回调历史表现"
      className="rounded-xl border border-border bg-background px-3.5 py-3"
    >
      <div className={cn("flex items-start gap-2 text-muted-foreground tabular-nums", typeClass("caption"))}>
        <span className="flex h-[1lh] shrink-0 items-center">
          <Info size={14} strokeWidth={1.5} />
        </span>
        <span>
          {hasScan ? (
            <>
              {name} 在 <time>{date}</time> 未命中顺势回调。
            </>
          ) : (
            <>
              <time>{date}</time> 缺少顺势回调记录。
            </>
          )}
        </span>
      </div>
    </section>
  );
}

export function ScoreBreakdown({
  score,
  date,
  isPastDate = false,
}: {
  score: Score;
  date: string;
  isPastDate?: boolean;
}) {
  const h = score.history;
  const isFew = !!h?.count && h.days < 30;
  const items = [
    ["低成交额", `${score.amount.toLocaleString("zh-CN", { maximumFractionDigits: 0 })} 万`, 40],
    ["前期涨幅", `${score.momentum.toFixed(2)}%`, 20],
    ["回调幅度", `${score.pullback.toFixed(2)}%`, 20],
    ["低波动", `${score.volatility.toFixed(2)}%`, 20],
  ] as const;

  const methodology = [
    ["相似定义", "四项得分占比与本次相差均不超过 10 个百分点的历史顺势回调信号。"],
    ["市场门槛", "宽度超 40% 且高于 5 日前，活跃市值高于 20 日均线，仅计涨 4% 起 4 日内且未连跌暂停。"],
    ["模拟退出", "次日开盘模拟，盈 6%、亏 20%、活跃市值连两日低于均线或满 60 日退出，扣费后净赚为盈。"],
  ] as const;

  return (
    <section
      aria-label="顺势回调历史表现"
      id="signal-score"
      tabIndex={-1}
      className="rounded-xl border border-border bg-background p-3.5"
    >
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h2
            className={cn("text-foreground", typeClass("subtitle"))}
            style={{ fontVariationSettings: fontWeights.semibold }}
          >
            顺势回调历史表现
          </h2>
          <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
            形态分 {score.total.toFixed(2)}
          </span>
        </div>

        {h?.count ? (
          <>
            <div className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <MetricBlock label="历史胜率">
                <span
                  className={cn(
                    "tabular-nums",
                    typeClass("title"),
                    isFew ? "text-warning-ink" : "text-foreground",
                  )}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  {winRate(h)}
                </span>
              </MetricBlock>

              <MetricBlock label="平均净收益">
                <NetReturn value={h.mean_pct} role="subtitle" semibold />
              </MetricBlock>

              <MetricBlock label="最大单笔亏损">
                <NetReturn value={h.worst_pct} role="subtitle" semibold />
              </MetricBlock>

              <MetricBlock label="已平仓样本">
                <span
                  className={cn("text-foreground tabular-nums", typeClass("subtitle"))}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  {h.count} 笔
                </span>
              </MetricBlock>
            </div>

            {isFew && (
              <Banner status="warning" contrast="high" size="compact">
                <BannerTitle>仅 {h.days} 个信号日，历史胜率波动较大</BannerTitle>
              </Banner>
            )}

            <p className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
              截至 <time>{h.as_of}</time>，覆盖 {h.days} 个信号日，其中 {h.wins} 笔盈利。
            </p>
          </>
        ) : (
          <p className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
            {h ? (
              <>
                截至 <time>{h.as_of}</time> 暂无已平仓相似样本。
              </>
            ) : (
              "当日缺少历史回测数据。"
            )}
          </p>
        )}

        <div className="border-t border-border pt-1.5">
          <Accordion type="single" collapsible className="w-full">
            <AccordionItem value="score-details" className="border-none">
              <AccordionTrigger className="px-1.5">
                <span
                  className={cn("text-foreground", typeClass("body"))}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  查看形态分项与回测口径
                </span>
              </AccordionTrigger>
              <AccordionContent className="space-y-4 px-1.5 pt-2 pb-1">
                <p className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
                  {isPastDate ? <time>{date}</time> : "当日"}形态排名第 {score.place} 名（共 {score.candidates} 只候选）
                </p>
                <div className="space-y-2.5">
                  {items.map(([label, fact, max], i) => {
                    const val = score.parts[i] ?? 0;
                    const pctWidth = Math.max(0, Math.min(100, (val / max) * 100));
                    return (
                      <div key={label} className="space-y-1">
                        <div className={cn("flex items-baseline justify-between gap-2 tabular-nums", typeClass("caption"))}>
                          <span className="text-foreground">
                            {label}
                            <span className="ml-1.5 text-muted-foreground">{fact}</span>
                          </span>
                          <span
                            className="shrink-0 text-foreground"
                            style={{ fontVariationSettings: fontWeights.semibold }}
                          >
                            {val.toFixed(1)} / {max}
                          </span>
                        </div>
                        <div
                          className="h-1.5 w-full overflow-hidden rounded-full bg-muted"
                          role="progressbar"
                          aria-label={label}
                          aria-valuenow={Number(val.toFixed(1))}
                          aria-valuemin={0}
                          aria-valuemax={max}
                        >
                          <div
                            className="h-full rounded-full bg-[var(--fluid-accent)]"
                            style={{ width: `${pctWidth}%` }}
                          />
                        </div>
                      </div>
                    );
                  })}
                </div>

                <dl className={cn("space-y-2 border-t border-border pt-3", typeClass("caption"))}>
                  {methodology.map(([term, desc]) => (
                    <div key={term} className="flex items-start gap-2.5">
                      <dt className="w-14 shrink-0 text-muted-foreground">{term}</dt>
                      <dd className="min-w-0 flex-1 text-foreground [text-wrap:pretty]">{desc}</dd>
                    </div>
                  ))}
                </dl>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>
    </section>
  );
}
