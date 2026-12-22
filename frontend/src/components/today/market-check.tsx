import { useState } from "react";
import useSWR from "swr";
import { AnimatePresence, motion } from "motion/react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { ChevronDown, ChevronUp, Refresh } from "@/components/icons";
import { api } from "@/lib/api";
import { fontWeights } from "@/lib/font-weight";
import { typeClass } from "@/lib/size-context";
import { spring } from "@/lib/springs";
import { useManualMarket } from "@/lib/store";
import { market, observation, parseChange, type TrendDay } from "@/lib/trend";
import { cn } from "@/lib/utils";

const pct = (n?: number | null) => n == null ? "—" : `${(n * 100).toFixed(2)}%`;
const numeric = (n: number) => n.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
const weight = { fontVariationSettings: fontWeights.semibold };
const caption = cn("text-muted-foreground", typeClass("caption"));
const positions = ["待核对", "高于均线", "未高于均线", "连续两天未高于均线"];

function Status({ ok, label }: { ok: boolean | null; label: string }) {
  return (
    <Badge variant="dot" color={ok == null ? "gray" : ok ? "green" : "amber"} style={weight}>
      {label}
    </Badge>
  );
}

export function MarketCheck({ day }: { day?: TrendDay }) {
  const [expanded, setExpanded] = useState(false);
  const manualData = useManualMarket();
  const { changes } = manualData;
  const { data, error, isLoading, mutate } = useSWR("active-value", api.activeValues, {
    shouldRetryOnError: false,
  });
  const m = market(day, data?.map);
  const date = day?.sessions.at(-1) ?? "";
  const manual = manualData.positions[date] ?? "0";
  const active = m.active ?? (manual === "0" ? null : manual === "1");
  const position = m.active == null ? Number(manual) : m.active ? 1 : m.weak ? 3 : 2;
  const rates = m.days.map((d) => d.rate ?? parseChange(changes[d.date] ?? ""));
  const windowState = observation(rates);
  const checks = [m.width, active, windowState.ok];
  const ok = checks.includes(false) ? false : checks.includes(null) ? null : true;
  const editable = m.days.some((d) => d.rate == null) || m.active == null;
  const hasEntry = manual !== "0" || m.days.some((d) => changes[d.date]);
  const clear = () => manualData.clear(date, m.days.map((d) => d.date));
  const flow = m.active == null && manual !== "0" ? positions[position] + "（手填）"
    : m.close != null ? numeric(m.close) : isLoading ? "读取中" : "手动核对";

  return (
    <section aria-label="顺势回调市场条件" className="border-b border-border/80 bg-background">
      <div className="mx-auto w-full max-w-[1400px] px-4 py-2.5 tabular-nums sm:px-6">
        <div className={cn("flex flex-wrap items-center gap-x-5 gap-y-2", typeClass("body"))}>
          <span aria-live="polite">
            <Status ok={ok} label={ok == null ? "市场条件待核对" : ok ? "市场条件已满足" : "市场条件未满足"} />
          </span>
          <div className="flex flex-wrap items-center gap-x-5 gap-y-1 max-md:order-last max-md:w-full">
            <span className="inline-flex items-center gap-1.5">
              市场宽度 <span style={weight}>{pct(day?.breadth)}</span>
              <span className={cn(caption, "max-lg:hidden")}>5 日前 {pct(day?.previous)}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              活跃市值
              <span style={weight}>{flow}</span>
            </span>
            <span className="inline-flex items-center gap-1.5">
              观察期 <span style={weight}>{windowState.label === "观察期外" ? "已结束" : windowState.label}</span>
            </span>
          </div>
          <Button type="button" className="ml-auto" variant="secondary" size="compact"
            aria-expanded={expanded} aria-controls="pullback-check"
            onClick={() => setExpanded(!expanded)} trailingIcon={expanded ? ChevronUp : ChevronDown}>
            {expanded ? "收起方案" : "顺势回调方案"}
          </Button>
        </div>

        <AnimatePresence initial={false}>
          {expanded && (
            <motion.div id="pullback-check" initial={{ height: 0, opacity: 0 }}
              animate={{ height: "auto", opacity: 1, transition: spring.moderate }}
              exit={{ height: 0, opacity: 0, transition: spring.moderate.exit }} className="overflow-hidden">
              <div className={cn("mt-3 space-y-3 rounded-xl border border-border p-4", typeClass("body"))}>
                <div className="grid gap-5 md:grid-cols-[1fr_1fr_1.6fr]">
                  <div className="space-y-2">
                    <div className="flex items-center gap-2">
                      <h3 style={weight}>市场宽度</h3>
                      <Status ok={m.width} label={m.width == null ? "待核对" : m.width ? "已达标" : "未达标"} />
                    </div>
                    <p>当日 {pct(day?.breadth)}，5 个交易日前 {pct(day?.previous)}</p>
                    <p className={caption}>合格股中站上 60 日均线的比例须超过 40%，且高于 5 个交易日前。</p>
                  </div>

                  <div className="min-w-0 space-y-2">
                    <div className="flex items-center gap-2">
                      <h3 style={weight}>活跃市值</h3>
                      {m.active != null && <Status ok={active} label={positions[position]} />}
                    </div>
                    {m.active == null && date ? (
                      <Select value={manual} size="compact"
                        onValueChange={(v) => manualData.position(date, v)}>
                        <SelectTrigger aria-label="活跃市值与20日均线" className="w-full" placeholder="待核对" />
                        <SelectContent>
                          {positions.map((label, i) => (
                            <SelectItem key={label} value={String(i)} index={i}>{label}</SelectItem>
                          ))}
                        </SelectContent>
                      </Select>
                    ) : <p>20 日均线 {m.ma != null ? numeric(m.ma) : "—"}</p>}
                    <p className={caption}>
                      指南针活跃市值收盘须高于 20 日均线。
                      {m.close == null && data?.latest && data.latest < date && (
                        <span className="whitespace-nowrap">数据截至 <time>{data.latest}</time>。</span>
                      )}
                    </p>
                    {error && (
                      <Button type="button" variant="secondary" size="compact" leadingIcon={Refresh}
                        onClick={() => void mutate()}>读取失败，重试</Button>
                    )}
                  </div>

                  <div className="min-w-0 space-y-2">
                    <div className="flex flex-wrap items-center gap-2">
                      <h3 style={weight}>近四日涨跌幅（%）</h3>
                      <Status ok={windowState.ok} label={windowState.label} />
                    </div>
                    <div className="grid grid-cols-2 gap-2 min-[410px]:grid-cols-4 md:grid-cols-2 lg:grid-cols-4">
                      {m.days.map(({ date: d, rate }, i) => {
                        const value = changes[d] ?? "";
                        const invalid = !!value.trim() && rates[i] == null;
                        return (
                          <label key={d} className="flex min-w-0 flex-col gap-1">
                            <time dateTime={d} className={caption}>{d.slice(5)}</time>
                            {rate != null ? (
                              <span className={cn(rate > 0 && "text-bull", rate < 0 && "text-bear")} style={weight}>
                                {rate > 0 ? "+" : ""}{rate.toFixed(2)}%
                              </span>
                            ) : (
                              <Input size="compact" aria-label={d + " 活跃市值涨跌幅百分数"}
                                placeholder="待填" value={value} autoComplete="off" aria-invalid={invalid}
                                onChange={(e) => manualData.change(d, e.target.value)} />
                            )}
                            {invalid && <span className={typeClass("caption")}>请输入有效涨跌幅</span>}
                          </label>
                        );
                      })}
                    </div>
                    <p className={caption}>单日涨幅达到 4% 后观察当天及随后 3 个交易日，再次达标重新计时。连续两天各跌至少 2.3% 则暂停。</p>
                    {hasEntry && windowState.ok == null && (
                      <p className={caption}>请补齐缺少的涨跌幅，以核对达标日和连续下跌情况。</p>
                    )}
                  </div>
                </div>
                <div className="space-y-2 border-t border-border pt-3">
                  <div className="flex flex-wrap items-center gap-2">
                    <span style={weight}>全部匹配</span>
                    <span>近 5 日回落，20 日均线高于 60 日均线。按形态分排序，市场条件不影响名单。</span>
                  </div>
                  <p className={caption}>历史模拟按次日开盘计，单只预算上限 15%，合计上限 75%。浮盈达到 6%、浮亏达到 20%、活跃市值连续两天不高于均线或持有满 60 个交易日时触发退出。观察期结束仅暂停新增。</p>
                  {editable && date && (
                    <div className="flex flex-wrap items-center gap-2">
                      <span className={caption}>可选填指南针数据，仅本页核对，刷新后清空。</span>
                      {hasEntry && <Button type="button" variant="secondary" size="compact" onClick={clear}>清除手填</Button>}
                    </div>
                  )}
                </div>
              </div>
            </motion.div>
          )}
        </AnimatePresence>
      </div>
    </section>
  );
}
