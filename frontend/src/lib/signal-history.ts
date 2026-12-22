import type { ComposeJoin } from "./api";
import type { HitIndex } from "./compose";
import { matches } from "./trend";

export type Bar = (string | number)[];

export interface SignalDay {
  date: string;
  keys: string[];
  complete: boolean;
  matched: boolean;
}

// 命中日以盘后扫描为准。没有扫描记录的日期不推测命中。
export function signalHistory(
  code: string,
  bars: Bar[],
  index: HitIndex | undefined,
  keys: string[],
  join: ComposeJoin,
  zone: string,
): SignalDay[] {
  if (!index) return [];
  const quotes = new Map(bars.map((row) => [String(row[0]), row]));
  const days: SignalDay[] = [];
  for (const date of index.dates) {
    const bar = quotes.get(date);
    const row = index.hits[date];
    if (!bar || !row) continue;
    const hits = Object.keys(row).filter((k) => row[k].includes(code));
    const lines =
      bar[9] != null && bar[10] != null ? ([Number(bar[9]), Number(bar[10])] as [number, number]) : undefined;
    const complete = keys.every((k) => k in row) && (zone === "all" || !!lines);
    const selected =
      keys.length === 0
        ? hits.length > 0
        : join === "or"
          ? keys.some((k) => hits.includes(k))
          : keys.every((k) => hits.includes(k));
    days.push({
      date,
      keys: hits,
      complete,
      matched: complete && selected && matches(zone, Number(bar[2]), lines),
    });
  }
  return days;
}

function rsv(rows: Bar[], end: number, n: number) {
  if (end + 1 < n) return null;
  let low = Infinity,
    high = -Infinity;
  for (let j = end - n + 1; j <= end; j++) {
    if (rows[j][3] == null || rows[j][4] == null) return null;
    low = Math.min(low, Number(rows[j][3]));
    high = Math.max(high, Number(rows[j][4]));
  }
  return high > low && rows[end][2] != null ? ((Number(rows[end][2]) - low) / (high - low)) * 100 : null;
}

// 对应策略里的 RSV(3) 与 RSV(21)，没有区间振幅时留空，不能当作零。
export function needleSeries(rows: Bar[]) {
  const fast = rows.map((_, i) => rsv(rows, i, 3));
  const slow = rows.map((_, i) => rsv(rows, i, 21));
  const crossings = fast.map((short, i) => {
    const prev = fast[i - 1];
    return short != null && short <= 30 && prev != null && prev > 30;
  });
  return rows.map((row, i) => {
    const short = fast[i],
      long = slow[i];
    const cross = crossings[i];
    let crossed: string | undefined;
    for (let j = i; j >= Math.max(1, i - 2); j--) {
      if (crossings[j]) {
        crossed = String(rows[j][0]);
        break;
      }
    }
    const highDays = i >= 25 ? slow.slice(i - 4, i + 1).filter((v) => v != null && v >= 85).length : null;
    return { date: String(row[0]), short, long, cross, crossed, highDays };
  });
}
export type NeedleDay = ReturnType<typeof needleSeries>[number];
