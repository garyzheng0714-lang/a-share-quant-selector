import { useRef, useState } from "react";
import useSWR from "swr";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Tooltip } from "@/components/ui/tooltip";
import { ChevronRight, Close, Refresh } from "@/components/icons";
import { api } from "@/lib/api";
import { fontWeights } from "@/lib/font-weight";
import { typeClass } from "@/lib/size-context";
import { useManualMarket } from "@/lib/store";
import { market, observation, parseChange, type TrendDay } from "@/lib/trend";
import { cn } from "@/lib/utils";

const pct = (n?: number | null) => (n == null ? "—" : `${(n * 100).toFixed(1)}%`);
const pctFull = (n?: number | null) => (n == null ? "—" : `${(n * 100).toFixed(2)}%`);
const numeric = (n: number) => n.toLocaleString("zh-CN", { maximumFractionDigits: 2 });
const semibold = { fontVariationSettings: fontWeights.semibold };
const captionClass = cn("text-muted-foreground", typeClass("caption"));
const positions = ["待核对", "高于均线", "未高于均线", "连续两天未高于均线"];

function StatusBadge({ ok, label }: { ok: boolean | null; label: string }) {
  return (
    <Badge variant="dot" color={ok == null ? "gray" : ok ? "green" : "amber"} style={semibold}>
      {label}
    </Badge>
  );
}

export function MarketCheck({ day }: { day?: TrendDay }) {
  const [open, setOpen] = useState(false);
  const [invalidPrompt, setInvalidPrompt] = useState(false);
  const bodyRef = useRef<HTMLDivElement>(null);
  const manualData = useManualMarket();
  const { changes } = manualData;
  const { data, error, mutate } = useSWR("active-value", api.activeValues, {
    shouldRetryOnError: false,
  });

  const m = market(day, data?.map);
  const date = day?.sessions.at(-1) ?? "";
  const manual = manualData.positions[date] ?? "0";
  const active = m.active ?? (manual === "0" ? null : manual === "1");
  const posIdx = m.active == null ? Number(manual) : m.active ? 1 : m.weak ? 3 : 2;
  const rates = m.days.map((d) => d.rate ?? parseChange(changes[d.date] ?? ""));
  const hasInvalid = m.days.some((d, i) => !!(changes[d.date] ?? "").trim() && rates[i] == null);
  const windowState = observation(rates);
  const checks = [m.width, active, windowState.ok];
  const ok = checks.includes(false) ? false : checks.includes(null) ? null : true;
  const editable = m.days.some((d) => d.rate == null) || m.active == null;
  const hasEntry = manual !== "0" || m.days.some((d) => changes[d.date]);
  const clear = () => {
    setInvalidPrompt(false);
    manualData.clear(date, m.days.map((d) => d.date));
  };
  const handleDone = () => {
    if (hasInvalid) {
      setInvalidPrompt(true);
      const firstInvalid = bodyRef.current?.querySelector<HTMLInputElement>('input[aria-invalid="true"]');
      firstInvalid?.focus();
      firstInvalid?.select();
      return;
    }
    setInvalidPrompt(false);
    setOpen(false);
  };

  const dotColor =
    ok === true ? "bg-[var(--success)]" : ok === false ? "bg-[var(--warning)]" : "bg-muted-foreground";
  const triggerText =
    day?.breadth != null ? `宽度 ${pct(day.breadth)}` : ok === true ? "市场满足" : "市场条件";

  return (
    <>
      <Button
        type="button"
        variant="secondary"
        size="compact"
        trailingIcon={ChevronRight}
        aria-label="核对市场条件与顺势回调规则"
        onClick={() => setOpen(true)}
      >
        <span className="inline-flex items-center gap-1.5 tabular-nums">
          <span className={cn("size-1.5 shrink-0 rounded-full", dotColor)} aria-hidden="true" />
          <span>{triggerText}</span>
        </span>
      </Button>

      <Dialog
        open={open}
        onOpenChange={(next) => {
          setInvalidPrompt(false);
          setOpen(next);
        }}
      >
        <DialogContent
          size="lg"
          showCloseButton={false}
          className="flex max-h-[min(680px,calc(100dvh-2rem))] flex-col p-0 overflow-hidden"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5">
            <DialogHeader className="mb-0 flex-row items-center gap-2.5">
              <DialogTitle>市场条件核对</DialogTitle>
              <StatusBadge
                ok={ok}
                label={ok == null ? "待核对" : ok ? "已满足" : "未满足"}
              />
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

          <div
            ref={bodyRef}
            className={cn("flex-1 min-h-0 space-y-5 overflow-y-auto overscroll-y-contain px-4 py-4 tabular-nums", typeClass("body"))}
          >
            <section className="space-y-1.5">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-foreground" style={semibold}>市场宽度</h3>
                <StatusBadge ok={m.width} label={m.width == null ? "待核对" : m.width ? "已达标" : "未达标"} />
              </div>
              <p className="text-foreground">
                当日 {pctFull(day?.breadth)}，5 个交易日前 {pctFull(day?.previous)}
              </p>
              <p className={captionClass}>
                合格股中站上 60 日均线的比例须超过 40%，且高于 5 个交易日前。
              </p>
            </section>

            <section className="space-y-2 border-t border-border pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-foreground" style={semibold}>活跃市值</h3>
                {m.active != null && <StatusBadge ok={active} label={positions[posIdx]} />}
              </div>
              {m.active == null && date ? (
                <Select value={manual} size="compact" onValueChange={(v) => manualData.position(date, v)}>
                  <SelectTrigger aria-label="活跃市值与20日均线" className="w-full" placeholder="待核对" />
                  <SelectContent>
                    {positions.map((label, i) => (
                      <SelectItem key={label} value={String(i)} index={i}>
                        {label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              ) : (
                <p className="text-foreground">
                  收盘 {m.close != null ? numeric(m.close) : "—"}，20 日均线 {m.ma != null ? numeric(m.ma) : "—"}
                </p>
              )}
              <p className={captionClass}>
                指南针活跃市值收盘须高于 20 日均线。
                {m.close == null && data?.latest && data.latest < date && (
                  <span className="whitespace-nowrap">数据截至 <time>{data.latest}</time>。</span>
                )}
              </p>
              {error && (
                <Button
                  type="button"
                  variant="secondary"
                  size="compact"
                  leadingIcon={Refresh}
                  onClick={() => void mutate()}
                >
                  读取失败，重试
                </Button>
              )}
            </section>

            <section className="space-y-2 border-t border-border pt-4">
              <div className="flex items-center justify-between gap-2">
                <h3 className="text-foreground" style={semibold}>近四日涨跌幅（%）</h3>
                <StatusBadge ok={windowState.ok} label={windowState.label === "观察期外" ? "已结束" : windowState.label} />
              </div>
              <div className="grid grid-cols-2 gap-2.5 sm:grid-cols-4">
                {m.days.map(({ date: d, rate }, i) => {
                  const value = changes[d] ?? "";
                  const invalid = !!value.trim() && rates[i] == null;
                  return (
                    <label key={d} className="flex min-w-0 flex-col gap-1">
                      <time dateTime={d} className={captionClass}>{d.slice(5)}</time>
                      {rate != null ? (
                        <span className={cn(rate > 0 && "text-bull", rate < 0 && "text-bear")} style={semibold}>
                          {rate > 0 ? "+" : ""}{rate.toFixed(2)}%
                        </span>
                      ) : (
                        <Input
                          size="compact"
                          inputMode="decimal"
                          aria-label={`${d} 活跃市值涨跌幅百分数`}
                          placeholder="如 4.2"
                          value={value}
                          autoComplete="off"
                          aria-invalid={invalid}
                          onChange={(e) => {
                            setInvalidPrompt(false);
                            manualData.change(d, e.target.value);
                          }}
                        />
                      )}
                      {invalid && <span className={cn("text-destructive", typeClass("caption"))}>数值无效</span>}
                    </label>
                  );
                })}
              </div>
              <p className={captionClass}>
                单日涨幅达 4% 起观察当天及随后 3 个交易日，再次达标重新计时；连续两天各跌至少 2.3% 暂停。
              </p>
              {hasEntry && windowState.ok == null && (
                <p className={captionClass}>请补齐缺少的涨跌幅，以核对达标日和连续下跌情况。</p>
              )}
            </section>

            <section className="space-y-1.5 border-t border-border pt-4">
              <h3 className="text-foreground" style={semibold}>仓位与退出规则</h3>
              <p className={captionClass}>
                市场条件不影响系统出票。历史模拟单只上限 15%、总仓位上限 75%；浮盈达 6%、浮亏达 20%、活跃市值连续两天未站上 20 日均线或持有满 60 个交易日时退出。
              </p>
              {editable && date && (
                <p className={captionClass}>手填数据仅在本页核对，刷新后清空。</p>
              )}
            </section>
          </div>

          <div className="flex shrink-0 flex-wrap items-center justify-between gap-2 border-t border-border px-4 py-3">
            <span role="alert" className={cn("min-w-0 text-destructive", typeClass("caption"))}>
              {invalidPrompt && hasInvalid ? "请先修正或清空标红的涨跌幅" : ""}
            </span>
            <div className="flex shrink-0 items-center gap-2">
              {editable && date && hasEntry && (
                <Button type="button" variant="secondary" size="compact" onClick={clear}>
                  清除手填
                </Button>
              )}
              <Button type="button" variant="primary" size="compact" onClick={handleDone}>
                完成
              </Button>
            </div>
          </div>
        </DialogContent>
      </Dialog>
    </>
  );
}
