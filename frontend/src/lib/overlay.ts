export interface KlineOverlay {
  date: string;
  open: number;
  high: number;
  low: number;
  close: number;
  volume: number;
  change: number;
  kdjK?: number;
  kdjD?: number;
  kdjJ?: number;
  trendLine?: number;
  dkLine?: number;
  /** 生命线 MA13（仅日线） */
  lifeline?: number;
  ma5?: number;
  ma10?: number;
  ma20?: number;
  ma60?: number;
}

export function buildOverlay(
  raw: (string | number)[][],
  dataIndex: number,
  period: "daily" | "weekly",
): KlineOverlay | null {
  if (dataIndex < 0 || dataIndex >= raw.length) return null;

  const d = raw[dataIndex];
  const prevClose = dataIndex > 0 ? (raw[dataIndex - 1][2] as number) : (d[1] as number);
  const close = d[2] as number;
  const change = prevClose ? ((close - prevClose) / prevClose) * 100 : 0;

  const overlay: KlineOverlay = {
    date: d[0] as string,
    open: d[1] as number,
    high: d[4] as number,
    low: d[3] as number,
    close,
    volume: d[5] as number,
    change,
  };

  if (period === "daily") {
    if (d[6] != null) overlay.kdjK = d[6] as number;
    if (d[7] != null) overlay.kdjD = d[7] as number;
    if (d[8] != null) overlay.kdjJ = d[8] as number;
    if (d[9] != null) overlay.trendLine = d[9] as number;
    if (d[10] != null) overlay.dkLine = d[10] as number;
    if (d[11] != null) overlay.lifeline = d[11] as number;
  } else {
    if (d[6] != null) overlay.ma5 = d[6] as number;
    if (d[7] != null) overlay.ma10 = d[7] as number;
    if (d[8] != null) overlay.ma20 = d[8] as number;
    if (d[9] != null) overlay.ma60 = d[9] as number;
    if (d[10] != null) overlay.trendLine = d[10] as number;
    if (d[11] != null) overlay.dkLine = d[11] as number;
  }

  return overlay;
}
