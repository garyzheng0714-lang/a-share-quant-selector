import { create } from "zustand";

// 仅在当前页面内按交易日核对，切换股票或因子不丢失，不写入 URL 或本地存储。
type ManualMarket = {
  changes: Record<string, string>;
  positions: Record<string, string>;
  change: (date: string, value: string) => void;
  position: (date: string, value: string) => void;
  clear: (date: string, days: string[]) => void;
};

export const useManualMarket = create<ManualMarket>((set) => ({
  changes: {},
  positions: {},
  change: (date, value) => set((s) => ({ changes: { ...s.changes, [date]: value } })),
  position: (date, value) => set((s) => ({ positions: { ...s.positions, [date]: value } })),
  clear: (date, days) => set((s) => ({
    changes: { ...s.changes, ...Object.fromEntries(days.map((d) => [d, ""])) },
    positions: { ...s.positions, [date]: "0" },
  })),
}));
