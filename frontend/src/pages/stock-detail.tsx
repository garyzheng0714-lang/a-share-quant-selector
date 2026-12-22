import { useCallback, useEffect, useLayoutEffect, useMemo, useRef, useState } from "react";
import { Button } from "@/components/ui/button";
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog";
import { Input } from "@/components/ui/input";
import { Tabs, TabsItem } from "@/components/ui/tabs";
import { Tooltip } from "@/components/ui/tooltip";
import { FluidHoverHighlight } from "@/components/fluid-hover-highlight";
import { Check, ChevronDown, ChevronLeft, ChevronRight, Close, Search } from "@/components/icons";
import { StockView } from "@/components/charts/stock-view";
import { useFluidHover, useRegisterFluidHoverItem } from "@/hooks/use-fluid-hover";
import { Link, useLocation, useNavigate, useParams } from "@/lib/spa-router";
import type { ComposeHit } from "@/lib/api";
import { fontWeights } from "@/lib/font-weight";
import { useCandidates, useFactors } from "@/lib/hooks";
import { useShape } from "@/lib/shape-context";
import { typeClass } from "@/lib/size-context";
import { cn } from "@/lib/utils";

function formatPct(value: number | null) {
  return value === null ? "—" : `${value > 0 ? "+" : ""}${value.toFixed(2)}%`;
}

function pctClass(value: number | null) {
  if (value === null || value === 0) return "text-muted-foreground";
  return value > 0 ? "text-bull" : "text-bear";
}

interface PickerRowProps {
  hit: ComposeHit;
  rank: number;
  index: number;
  selected: boolean;
  onPick: () => void;
  registerItem: (index: number, element: HTMLElement | null) => void;
}

function PickerRow({ hit, rank, index, selected, onPick, registerItem }: PickerRowProps) {
  const ref = useRef<HTMLButtonElement>(null);
  const shape = useShape();
  useRegisterFluidHoverItem(registerItem, index, ref);

  return (
    <button
      ref={ref}
      type="button"
      role="option"
      aria-selected={selected}
      onClick={onPick}
      className={cn(
        "relative z-10 flex w-full cursor-pointer items-center justify-between gap-3 px-2.5 py-2 text-left outline-none transition-colors duration-80 focus-visible:outline-2 focus-visible:-outline-offset-2 focus-visible:outline-fluid-accent",
        shape.bg,
        selected &&
          "selected-stock-row bg-[color:color-mix(in_srgb,var(--fluid-accent)_23%,var(--background))] text-[color:color-mix(in_srgb,var(--fluid-accent)_64%,black)] dark:bg-[color:color-mix(in_srgb,var(--fluid-accent)_42%,var(--surface-5))] dark:text-[color:color-mix(in_srgb,var(--fluid-accent)_24%,white)]",
      )}
    >
      <span className="flex min-w-0 items-center gap-2.5">
        <span
          className={cn(
            "w-8 shrink-0 text-right tabular-nums",
            typeClass("caption"),
            selected ? "text-current" : "text-muted-foreground",
          )}
          style={selected ? { fontVariationSettings: fontWeights.semibold } : undefined}
        >
          {rank}
        </span>
        <span className="flex min-w-0 flex-col">
          <span
            className={cn("truncate", typeClass("body"), selected ? "text-current" : "text-foreground")}
            style={{ fontVariationSettings: selected ? fontWeights.semibold : fontWeights.normal }}
          >
            {hit.name}
          </span>
          <span
            className={cn(
              "tabular-nums",
              typeClass("caption"),
              selected ? "text-foreground/80" : "text-muted-foreground",
            )}
          >
            {hit.code}
          </span>
        </span>
      </span>

      <span className="flex shrink-0 items-center gap-2.5 tabular-nums">
        <span className="flex items-baseline gap-2">
          <span
            className={cn("text-foreground", typeClass("body"))}
            style={{ fontVariationSettings: selected ? fontWeights.semibold : fontWeights.normal }}
          >
            {hit.close.toFixed(2)}
          </span>
          <span className={cn("w-14 text-right", typeClass("caption"), pctClass(hit.pct_change))}>
            {formatPct(hit.pct_change)}
          </span>
        </span>
        <span className="flex w-4 shrink-0 items-center justify-center" aria-hidden="true">
          {selected && <Check size={14} strokeWidth={2} className="text-current" />}
        </span>
      </span>
    </button>
  );
}

interface StockPickerListProps {
  items: { item: ComposeHit; rank: number }[];
  currentCode: string;
  onPick: (rank: number) => void;
}

function StockPickerList({ items, currentCode, onPick }: StockPickerListProps) {
  const listRef = useRef<HTMLDivElement>(null);
  const shape = useShape();
  const hover = useFluidHover(listRef, { followScroll: true });

  useLayoutEffect(() => {
    const list = listRef.current;
    const active = list?.querySelector<HTMLElement>('[aria-selected="true"]');
    if (!list || !active) return;
    const offset = active.getBoundingClientRect().top - list.getBoundingClientRect().top;
    if (offset < 0 || offset + active.offsetHeight > list.clientHeight) {
      list.scrollTop += offset - (list.clientHeight - active.offsetHeight) / 2;
    }
  }, [currentCode]);

  return (
    <div
      ref={listRef}
      role="listbox"
      aria-label="候选股票名单"
      {...hover.handlers}
      className="relative flex flex-1 min-h-0 flex-col gap-1 overflow-y-auto overscroll-y-contain px-3 py-2"
    >
      <FluidHoverHighlight hover={hover} className={shape.bg} />
      {items.length ? (
        items.map(({ item, rank }, i) => (
          <PickerRow
            key={item.code}
            hit={item}
            rank={rank}
            index={i}
            selected={item.code === currentCode}
            registerItem={hover.registerItem}
            onPick={() => onPick(rank)}
          />
        ))
      ) : (
        <p className={cn("py-8 text-center text-muted-foreground", typeClass("body"))}>
          未找到匹配的股票
        </p>
      )}
    </div>
  );
}

export function Component() {
  const { code = "" } = useParams<{ code: string }>();
  const { search } = useLocation();
  const params = useMemo(() => new URLSearchParams(search), [search]);
  const { data: meta } = useFactors();
  const { hits: list } = useCandidates(params, params.get("date") || meta?.trade_date || "");
  const idx = list.findIndex((s) => s.code === code);
  const go = useNavigate();

  const [period, setPeriod] = useState<"daily" | "weekly">("daily");
  const [pickerOpen, setPickerOpen] = useState(false);
  const [pickerQuery, setPickerQuery] = useState("");
  const scrollRef = useRef<HTMLElement>(null);

  useEffect(() => {
    if (scrollRef.current) scrollRef.current.scrollTop = 0;
  }, [code]);

  const jump = useCallback(
    (to: number) => {
      if (!list[to]) return;
      const next = new URLSearchParams(search);
      next.delete("mark");
      next.set("stock", list[to].code);
      go(`/stock/${list[to].code}?${next}`, { replace: true });
    },
    [go, list, search],
  );

  useEffect(() => {
    if (pickerOpen || idx < 0 || list.length <= 1) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.metaKey || event.ctrlKey || event.altKey || event.shiftKey) return;
      const target = event.target as HTMLElement | null;
      if (target && (target.tagName === "INPUT" || target.tagName === "TEXTAREA" || target.isContentEditable)) {
        return;
      }
      if (event.key === "ArrowLeft" && idx > 0) {
        event.preventDefault();
        jump(idx - 1);
      } else if (event.key === "ArrowRight" && idx < list.length - 1) {
        event.preventDefault();
        jump(idx + 1);
      }
    };
    window.addEventListener("keydown", onKeyDown);
    return () => window.removeEventListener("keydown", onKeyDown);
  }, [idx, jump, list.length, pickerOpen]);

  const backParams = new URLSearchParams(params);
  backParams.delete("mark");
  backParams.set("stock", code);

  const filteredList = useMemo(() => {
    const q = pickerQuery.trim().toLowerCase();
    const mapped = list.map((item, i) => ({ item, rank: i + 1 }));
    if (!q) return mapped;
    return mapped.filter(({ item }) => (item.name + item.code + item.industry).toLowerCase().includes(q));
  }, [list, pickerQuery]);

  const changePeriod = (nextPeriod: "daily" | "weekly") => {
    setPeriod(nextPeriod);
    if (params.has("mark")) {
      const next = new URLSearchParams(search);
      next.delete("mark");
      go(`/stock/${code}?${next}`, { replace: true });
    }
  };

  return (
    <>
      <header className="shrink-0 border-b border-border bg-background">
        <nav
          aria-label="个股导航"
          className="mx-auto flex h-12 w-full max-w-[640px] items-center justify-between gap-3 px-4"
        >
          <Button
            variant="secondary"
            size="compact"
            leadingIcon={ChevronLeft}
            render={<Link to={`/select?${backParams}`} />}
            nativeButton={false}
          >
            返回
          </Button>

          <Tabs
            size="compact"
            selectedIndex={period === "weekly" ? 1 : 0}
            onSelect={(i) => changePeriod(i === 1 ? "weekly" : "daily")}
            aria-label="K线周期"
            className="gap-1.5"
          >
            <TabsItem index={0} label="日 K" />
            <TabsItem index={1} label="周 K" />
          </Tabs>
        </nav>
      </header>

      <main
        ref={scrollRef}
        className="relative flex-1 min-h-0 overflow-y-auto overscroll-y-none [scrollbar-gutter:stable_both-edges]"
      >
        <div className="mx-auto w-full max-w-[640px] px-4 pt-3 pb-6">
          <StockView key={code} code={code} period={period} />
        </div>
      </main>

      {idx >= 0 && list.length > 1 && (
        <footer className="shrink-0 border-t border-border bg-background/95 backdrop-blur-sm pb-[env(safe-area-inset-bottom)]">
          <div className="mx-auto flex h-13 w-full max-w-[640px] items-center justify-between gap-2 px-4">
            <Button
              type="button"
              variant="secondary"
              size="default"
              leadingIcon={ChevronLeft}
              disabled={idx === 0}
              onClick={() => jump(idx - 1)}
            >
              上一只
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="default"
              trailingIcon={ChevronDown}
              className="tabular-nums"
              aria-label="切换名单中的股票"
              onClick={() => {
                setPickerQuery("");
                setPickerOpen(true);
              }}
            >
              {idx + 1} / {list.length}
            </Button>

            <Button
              type="button"
              variant="secondary"
              size="default"
              trailingIcon={ChevronRight}
              disabled={idx === list.length - 1}
              onClick={() => jump(idx + 1)}
            >
              下一只
            </Button>
          </div>
        </footer>
      )}

      <Dialog open={pickerOpen} onOpenChange={setPickerOpen}>
        <DialogContent
          size="sm"
          showCloseButton={false}
          className="flex max-h-[min(640px,calc(100dvh-2rem))] flex-col p-0 overflow-hidden"
        >
          <div className="flex shrink-0 items-center justify-between gap-3 border-b border-border px-4 py-3.5">
            <DialogHeader className="mb-0">
              <DialogTitle>切换股票</DialogTitle>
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

          <div className="shrink-0 border-b border-border px-4 py-3">
            <div className="relative">
              <Search
                size={14}
                strokeWidth={1.5}
                className="pointer-events-none absolute top-1/2 left-2.5 -translate-y-1/2 text-muted-foreground"
              />
              <Input
                size="compact"
                type="search"
                aria-label="搜索名单中的股票"
                placeholder="输入名称、代码或行业"
                value={pickerQuery}
                onChange={(e) => setPickerQuery(e.target.value)}
                className="pl-8 pr-8"
              />
              {pickerQuery && (
                <Tooltip content="清空搜索" side="top">
                  <Button
                    type="button"
                    variant="ghost"
                    size="icon-compact"
                    aria-label="清空股票搜索"
                    onClick={() => setPickerQuery("")}
                    className="absolute top-1/2 right-0.5 -translate-y-1/2"
                  >
                    <Close />
                  </Button>
                </Tooltip>
              )}
            </div>
          </div>

          <StockPickerList
            items={filteredList}
            currentCode={code}
            onPick={(rank) => {
              jump(rank - 1);
              setPickerOpen(false);
            }}
          />
        </DialogContent>
      </Dialog>
    </>
  );
}
