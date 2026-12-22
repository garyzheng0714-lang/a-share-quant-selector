import { Link, useLocation, useSearchParams } from "@/lib/spa-router";
import { Button } from "@/components/ui/button";
import { Select, SelectContent, SelectItem, SelectTrigger } from "@/components/ui/select";
import { Calendar, ChevronLeft } from "@/components/icons";
import { useFactors, useTrends } from "@/lib/hooks";
import { MarketCheck } from "@/components/today/market-check";
import { pullback } from "@/lib/trend";
import { fontWeights } from "@/lib/font-weight";
import { typeClass } from "@/lib/size-context";
import { cn } from "@/lib/utils";

export function NavBar() {
  const { pathname } = useLocation();
  const [params, update] = useSearchParams();
  const { data } = useFactors();
  const { data: trends } = useTrends();
  const selecting = pathname === "/select";
  const date = params.get("date") || data?.trade_date || "";
  const showPlan = (params.get("strategies") ?? pullback.key).split(",").includes(pullback.key);

  const changeDay = (day: string) => {
    const next = new URLSearchParams(params);
    if (day === data?.trade_date) next.delete("date");
    else next.set("date", day);
    next.delete("mark");
    next.delete("industry");
    next.delete("stock");
    update(next, { replace: true });
  };

  const back = new URLSearchParams(params);
  if (!selecting) back.set("stock", pathname.split("/").at(-1) ?? "");

  return (
    <header className="bg-background">
      <div className="sticky top-0 z-[var(--z-sticky)] border-b border-border bg-background/95 backdrop-blur-sm">
        <nav
          aria-label="主导航"
          className="mx-auto flex h-13 w-full max-w-[1400px] items-center justify-between gap-4 px-4 sm:h-14 sm:px-6"
        >
          <div className="flex items-center gap-3 min-w-0">
            {selecting ? (
              <Link
                to="/select"
                className="inline-flex items-center gap-2.5 text-foreground no-underline outline-none"
              >
                <svg width="24" height="24" viewBox="0 0 32 32" aria-hidden="true" className="shrink-0">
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
                  className={cn("tracking-tight text-foreground", typeClass("title"))}
                  style={{ fontVariationSettings: fontWeights.semibold }}
                >
                  QSelect
                </span>
              </Link>
            ) : (
              <Button
                variant="secondary"
                size="compact"
                leadingIcon={ChevronLeft}
                render={<Link to={`/select?${back}`} />}
                nativeButton={false}
              >
                返回选股
              </Button>
            )}
          </div>

          <div className="flex items-center gap-2 shrink-0">
            {selecting && data?.recent_dates.length ? (
              <Select value={date} onValueChange={changeDay} size="compact">
                <SelectTrigger
                  aria-label="数据日期"
                  icon={Calendar}
                  className="w-[140px] tabular-nums"
                  placeholder="选择日期"
                />
                <SelectContent>
                  {data.recent_dates.map((d, i) => (
                    <SelectItem key={d} value={d} index={i}>
                      {d}
                    </SelectItem>
                  ))}
                </SelectContent>
              </Select>
            ) : date ? (
              <span className={cn("inline-flex items-center gap-1.5 text-muted-foreground tabular-nums", typeClass("body"))}>
                <Calendar size={14} strokeWidth={1.5} />
                <time>{date}</time>
              </span>
            ) : null}
          </div>
        </nav>
      </div>
      {showPlan && <MarketCheck day={trends?.[date]} />}
    </header>
  );
}
