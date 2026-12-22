import type { FactorMeta, FactorPreset } from "./api";

export const pullback: FactorMeta = {
  key: "pullback",
  name: "顺势回调",
  group: "形态",
  plain: "近五日回落，20 日均线高于 60 日线，全部按形态分排序",
  desc: "只筛形态，市场条件单独核对",
  today_hits: null,
};
export const preset: FactorPreset = {
  key: pullback.key,
  name: pullback.name,
  keys: [pullback.key],
  join: "and",
  today_hits: null,
};
export type ScoreHistory = {
  as_of: string;
  count: number;
  days: number;
  wins: number;
  mean_pct: number | null;
  worst_pct: number | null;
};

export type Score = {
  history?: ScoreHistory;
  total: number;
  parts: number[];
  place: number;
  candidates: number;
  amount: number;
  momentum: number;
  pullback: number;
  volatility: number;
};
export const needleKey = "needle_down30";
export const needleName = "单针下30";
export const needlePreset: FactorPreset = {
  key: needleKey,
  name: needleName,
  keys: [needleKey],
  join: "and",
  today_hits: null,
};
export type Lines = [number, number];
export type TrendDay = {
  eligible: number;
  breadth: number | null;
  previous: number | null;
  sessions: string[];
  lines: Record<string, Lines>;
};
export type Trends = Record<string, TrendDay>;

export const zones = [
  { value: "all", label: "黄白线不限" },
  { value: "bull", label: "白线高于黄线" },
  { value: "above", label: "收盘＞白线＞黄线" },
  { value: "between", label: "白＞黄，收在中间" },
];

export function matches(zone: string, close: number, lines?: Lines) {
  if (zone === "all") return true;
  if (!lines || lines[0] <= lines[1]) return false;
  if (zone === "between") return close >= lines[1] && close <= lines[0];
  if (zone === "above") return close > lines[0];
  return zone === "bull";
}

export function position(close: number, [white, yellow]: Lines) {
  if (white === yellow) return "两线重合";
  if (white < yellow) return "白线低于黄线";
  if (close < yellow) return "收盘低于黄线";
  return close > white ? "收盘高于白线" : "收在两线间";
}

export function parseChange(value: string): number | null {
  const text = value.trim().replace(/[−－]/g, "-").replace(/[%％]$/, "").trim();
  if (!/^[+-]?(?:\d+(?:\.\d*)?|\.\d+)$/.test(text)) return null;
  const n = Number(text);
  return Number.isFinite(n) && n > -100 ? n : null;
}

// 只看截至所选日期的四个交易日。后一次达标覆盖此前的暂停或缺口。
export function observation(changes: (number | null)[]) {
  const recent = changes.slice(-4);
  let age: number | null = null;
  let paused = false;
  let unknown = recent.length < 4;
  let fell = false;
  for (const [i, rate] of recent.entries()) {
    if (rate == null) {
      unknown = true;
    } else if (rate >= 4) {
      age = recent.length - 1 - i;
      unknown = paused = false;
    } else if (fell && rate <= -2.3) {
      age = null;
      paused = true;
      unknown = false;
    }
    fell = rate != null && rate <= -2.3;
  }
  if (unknown) return { ok: null, label: "待核对" };
  if (paused) return { ok: false, label: "连跌暂停" };
  if (age == null) return { ok: false, label: "观察期外" };
  return { ok: true, label: age === 0 ? "达标当天" : `第 ${age} 天` };
}

export function market(day?: TrendDay, values?: Map<string, number>) {
  const { breadth, previous, sessions = [] } = day ?? {};
  const width =
    breadth == null ? null : breadth <= 0.4 ? false : previous == null ? null : breadth > previous;
  const closes = sessions.map((date) => {
    const value = values?.get(date);
    return value && value > 0 && Number.isFinite(value) ? value : null;
  });
  function positionAtClose(seq: (number | null)[]) {
    if (seq.length !== 20 || !seq.every((v): v is number => v != null)) return null;
    // 指南针原表最细到万分之一。按原始单位求和，显示用的均值不参与判定。
    const units = seq.map((v) => Math.round(v * 10_000));
    const total = units.reduce((sum, v) => sum + v, 0);
    return { ma: total / (20 * 10_000), above: units[19] * 20 > total };
  }
  const close = closes.at(-1);
  const today = positionAtClose(closes.slice(-20));
  const prior = positionAtClose(closes.slice(-21, -1));
  const ma = today?.ma ?? null;
  const active = today?.above ?? null;
  const weak = active === false && prior?.above === false;
  const days = sessions.map((date, i) => {
    const a = closes[i - 1], b = closes[i];
    // 仅消除浮点误差，不以显示用的两位小数判定阈值。
    const rate = a && b ? Number(((b / a - 1) * 100).toFixed(10)) : null;
    return { date, rate };
  }).slice(-4);
  return { width, active, close, ma, weak, days };
}
