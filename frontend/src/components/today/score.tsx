import type { ReactNode } from "react";
import { Accordion, AccordionContent, AccordionItem, AccordionTrigger } from "@/components/ui/accordion";
import { Badge } from "@/components/ui/badge";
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
    <div className="flex flex-col gap-1">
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
  role = "body",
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

export function HistoryNote({ asOf }: { asOf: string }) {
  return (
    <p className={cn("flex items-start gap-1.5 text-muted-foreground tabular-nums", typeClass("caption"))}>
      <span className="flex h-[1lh] shrink-0 items-center">
        <Info size={13} strokeWidth={1.5} />
      </span>
      <span>
        观察期内同类信号回测至 <time>{asOf}</time>，不预测个股涨跌
      </span>
    </p>
  );
}

export function ScoreMissing({ name, date, hasScan }: { name: string; date: string; hasScan: boolean }) {
  return (
    <section
      aria-label="顺势回调历史表现"
      className="rounded-xl border border-border bg-background px-4 py-3"
    >
      <div className={cn("flex items-start gap-2 text-muted-foreground tabular-nums", typeClass("body"))}>
        <span className="flex h-[1lh] shrink-0 items-center">
          <Info size={15} strokeWidth={1.5} />
        </span>
        <span>
          {hasScan ? (
            <>
              {name} 在 <time>{date}</time> 未命中顺势回调。
            </>
          ) : (
            <>
              <time>{date}</time> 缺少顺势回调记录，无法核对形态分和历史样本。
            </>
          )}
        </span>
      </div>
    </section>
  );
}

export function ScoreBreakdown({
  score,
  name,
  date,
}: {
  score: Score;
  name: string;
  date: string;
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
    [
      "相似定义",
      "从历年所有符合顺势回调的股票中匹配，四项在各自满分中的占比与本次相差均不超过 10 个百分点。",
    ],
    [
      "评分规则",
      "成交额越低、回调前涨幅越高、回调相对越深、波动越小，形态分越高，按未舍入分数排名。",
    ],
    ["市场门槛", "宽度超过 40% 且高于 5 个交易日前，活跃市值站上 20 日均线。仅统计涨幅达到 4% 当天及之后 3 个交易日，连续两天各跌至少 2.3% 后暂停。"],
    [
      "模拟交易",
      "每个信号用 1.5 万元独立模拟，次日开盘尝试成交。盈利达 6%、亏损达 20%、活跃市值连续两天不高于均线或持有满 60 个交易日时，按规则尝试退出。",
    ],
    [
      "统计口径",
      `${h?.count ? `样本来自 ${h.days} 个信号日（同日可有多只股票），` : ""}只统计选定日期前已卖出的交易，扣除费用和滑点后净赚才算盈利。覆盖不足 30 个信号日时提示样本少。最大单笔亏损按已平仓交易中亏得最多的一笔计算。`,
    ],
  ] as const;

  return (
    <section
      aria-label="顺势回调历史表现"
      id="signal-score"
      tabIndex={-1}
      className="scroll-mt-4 rounded-xl border border-border bg-background p-4 sm:p-5"
    >
      <div className="flex flex-col gap-4">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div className="flex flex-wrap items-center gap-2">
            <h3
              className={cn("text-foreground", typeClass("title"))}
              style={{ fontVariationSettings: fontWeights.semibold }}
            >
              {name}的同类信号
            </h3>
            {isFew && (
              <Badge variant="solid" color="amber" size="compact">
                样本少
              </Badge>
            )}
          </div>
          <span className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
            <time>{date.slice(5)}</time> 形态排名 {score.place} / {score.candidates}
          </span>
        </div>

        {h?.count ? (
          <>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-4 sm:gap-6">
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
                <NetReturn value={h.mean_pct} role="title" semibold />
              </MetricBlock>

              <MetricBlock label="最大单笔亏损">
                <NetReturn value={h.worst_pct} role="title" semibold />
              </MetricBlock>

              <MetricBlock label="已平仓样本数">
                <span
                  className={cn("text-foreground tabular-nums", typeClass("title"))}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  {h.count}
                  <span
                    className={cn("ml-1 text-muted-foreground", typeClass("caption"))}
                    style={{ fontVariationSettings: fontWeights.normal }}
                  >
                    笔
                  </span>
                </span>
              </MetricBlock>
            </div>

            {isFew && (
              <Banner status="warning" contrast="high" size="compact">
                <BannerTitle>仅 {h.days} 个信号日，历史胜率波动较大</BannerTitle>
              </Banner>
            )}

            <p className={cn("text-muted-foreground tabular-nums [text-wrap:pretty]", typeClass("caption"))}>
              截至 <time>{h.as_of}</time>，观察期内同类信号{!isFew && `覆盖 ${h.days} 个信号日，`}
              共 {h.wins} 笔盈利。历史胜率不代表这只股票下次上涨的概率。
            </p>
          </>
        ) : (
          <div className="rounded-lg border border-border/80 px-4 py-3.5">
            <div className="flex items-start gap-2.5">
              <span className="flex h-[1lh] shrink-0 items-center text-muted-foreground">
                <Info size={16} strokeWidth={1.5} />
              </span>
              <div className="space-y-0.5">
                <p
                  className={cn("text-foreground", typeClass("body"))}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  {h ? "暂无已平仓相似样本" : "当日缺少历史回测数据"}
                </p>
                <p className={cn("text-muted-foreground tabular-nums", typeClass("caption"))}>
                  {h ? (
                    <>
                      截至 <time>{h.as_of}</time> 没有满足市场门槛的已平仓相似样本。
                    </>
                  ) : (
                    "下方可展开查看当日形态分与分项明细。"
                  )}
                </p>
              </div>
            </div>
          </div>
        )}

        <div className="border-t border-border pt-2">
          <Accordion type="single" collapsible className="w-full">
            <AccordionItem value="score-details" className="border-none">
              <AccordionTrigger className="px-2">
                <span className="inline-flex flex-wrap items-baseline gap-2 tabular-nums">
                  <span
                    className={cn("text-foreground", typeClass("body"))}
                    style={{ fontVariationSettings: fontWeights.semibold }}
                  >
                    形态分 {score.total.toFixed(2)}
                  </span>
                  <span className={cn("text-muted-foreground", typeClass("caption"))}>
                    分项明细与回测口径
                  </span>
                </span>
              </AccordionTrigger>
              <AccordionContent className="px-2 pt-2 pb-1">
                <div className="grid grid-cols-1 gap-6 lg:grid-cols-2">
                  <div className="space-y-3.5">
                    {items.map(([label, fact, max], i) => {
                      const val = score.parts[i] ?? 0;
                      const pctWidth = Math.max(0, Math.min(100, (val / max) * 100));
                      return (
                        <div key={label} className="space-y-1.5">
                          <div className={cn("flex items-baseline justify-between gap-2 tabular-nums", typeClass("caption"))}>
                            <span className="text-foreground">
                              {label}
                              <span className="ml-1.5 text-muted-foreground">{fact}</span>
                            </span>
                            <span
                              className="text-foreground shrink-0"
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

                  <dl className={cn("space-y-2.5", typeClass("caption"))}>
                    {methodology.map(([term, desc]) => (
                      <div key={term} className="flex items-start gap-3">
                        <dt className="w-16 shrink-0 text-muted-foreground">{term}</dt>
                        <dd className="min-w-0 flex-1 text-foreground [text-wrap:pretty]">{desc}</dd>
                      </div>
                    ))}
                  </dl>
                </div>
              </AccordionContent>
            </AccordionItem>
          </Accordion>
        </div>
      </div>
    </section>
  );
}
