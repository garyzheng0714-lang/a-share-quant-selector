import { useMemo } from "react";
import { composeFactors } from "./compose";
import useSWR from "swr";
import { api, type ComposeJoin } from "./api";
import { matches, pullback, zones } from "./trend";

export function useTrends() {
  return useSWR("trends", api.trends, { refreshInterval: 600_000 });
}

export function useKline(code: string | null, period: string = "daily") {
  return useSWR(code ? `kline-${code}-${period}` : null, () => api.getKline(code!, period));
}

export function useStockProfile(code: string | null) {
  return useSWR(code ? `profile-${code}` : null, () => api.getStockProfile(code!));
}

export function useFactors() {
  return useSWR("factors", () => api.getFactors(), { refreshInterval: 600_000 });
}

export function useHitIndex() {
  return useSWR("hit-index", api.index, { revalidateOnFocus: false });
}

// 列表和个股详情共用当日明细，查看历史信号时再按日期加载。
export function useScanDay(date?: string) {
  return useSWR(date ? ["scan", date] as const : null, ([, day]) => api.scan(day), {
    revalidateOnFocus: false,
  });
}

export function useFactorCompose(keys: string[], join: ComposeJoin, date: string) {
  const index = useHitIndex();
  const valid = index.data?.dates.includes(date);
  const scan = useScanDay(valid && keys.length ? date : undefined);
  const codes = keys.join(",");
  const data = useMemo(
    () =>
      index.data && codes && (scan.data || !valid)
        ? composeFactors(codes.split(","), join, date, index.data, scan.data ?? null)
        : undefined,
    [codes, date, index.data, join, scan.data, valid],
  );
  return {
    data,
    index: index.data,
    error: index.error || scan.error,
    isLoading: index.isLoading || scan.isLoading,
    mutate: () => Promise.all([index.mutate(), scan.mutate()]),
  };
}


// 列表与详情使用同一份 URL 条件。刷新、分享链接和返回时都能恢复完整顺序。
export function useCandidates(params: URLSearchParams, date: string) {
  const trend = useTrends();
  const day = trend.data?.[date];
  const selected = [...new Set((params.get("strategies") ?? pullback.key).split(",").filter(Boolean))];
  const join: ComposeJoin = params.get("join") === "or" ? "or" : "and";
  const report = useFactorCompose(selected, join, date);
  const zone = zones.find((z) => z.value === params.get("lines"))?.value ?? "all";
  const search = params.get("q") ?? "";
  const scored = selected.includes(pullback.key);
  const preferred = params.get("sort");
  const sort =
    preferred === "pct" || preferred === "streak" ? preferred : scored ? "score" : "streak";
  const industry = params.get("industry") || "";
  const full = report.data?.hits ?? [];
  const missingLines = zone === "all" ? 0 : full.filter((h) => !day?.lines[h.code]).length;
  const filtered = zone === "all" ? full : full.filter((h) => matches(zone, h.close, day?.lines[h.code]));
  const industries = [...new Set(filtered.map((h) => h.industry).filter(Boolean))].sort();
  const hits = filtered.filter(
    (h) =>
      (!industry || industry === h.industry) &&
      (h.code + h.name + h.industry).toLowerCase().includes(search.trim().toLowerCase()),
  );
  if (sort === "pct") hits.sort((a, b) => (b.pct_change ?? -999) - (a.pct_change ?? -999));
  if (sort === "score") {
    hits.sort((a, b) => (a.pullback_score?.place ?? Infinity) - (b.pullback_score?.place ?? Infinity));
  }
  return { day, trend, selected, join, report, zone, search, scored, sort, industry,
    missingLines, industries, hits };
}
