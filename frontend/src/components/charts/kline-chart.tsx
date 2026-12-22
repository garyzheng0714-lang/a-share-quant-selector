import { useEffect, useRef } from "react";
import * as echarts from "echarts/core";
import {
  CandlestickChart,
  BarChart,
  LineChart,
  type LineSeriesOption,
  type BarSeriesOption,
  type CandlestickSeriesOption,
} from "echarts/charts";
import {
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkPointComponent,
  MarkAreaComponent,
} from "echarts/components";
import { CanvasRenderer } from "echarts/renderers";
import { chartColors as colors } from "@/lib/tokens";
import type { Bar, NeedleDay } from "@/lib/signal-history";

echarts.use([
  CandlestickChart,
  BarChart,
  LineChart,
  GridComponent,
  TooltipComponent,
  DataZoomComponent,
  MarkLineComponent,
  MarkPointComponent,
  MarkAreaComponent,
  CanvasRenderer,
]);

export interface ChartPlot {
  bars: Bar[];
  weekly: boolean;
  trend: boolean;
  needle?: NeedleDay[];
  hits: string[];
  focus: string;
  strategy: string;
}

interface MainChartProps extends ChartPlot {
  onSelect: (date: string) => void;
  onHover: (date: string | null) => void;
  subHeader?: React.ReactNode;
}

type Zoom = { start: number; end: number };

function chartTheme() {
  const root = document.documentElement;
  const dark = root.classList.contains("dark");
  const style = getComputedStyle(root);
  const color = (name: string) => style.getPropertyValue(name).trim();
  return {
    accent: color("--fluid-accent"),
    axis: color("--muted-foreground"),
    copper: color("--dk-gold"),
    purple: color("--kdj-j"),
    trend: color("--foreground"),
    grid: dark ? "rgba(255,255,255,0.08)" : "rgba(23,23,23,0.07)",
    pointer: dark ? "#737373" : "#9CA3AF",
    priceLine: dark ? "rgba(255,255,255,0.28)" : "#A3A3A3",
    focusMuted: "#737373",
    volBull: dark ? "rgba(248,113,113,0.72)" : "rgba(217,45,32,0.58)",
    volBear: dark ? "rgba(74,222,128,0.68)" : "rgba(21,128,61,0.55)",
    bull: color("--bull"),
    bear: color("--bear"),
    bandBlue: dark ? "rgba(35,131,226,0.16)" : "rgba(35,131,226,0.08)",
    bandAmber: dark ? "rgba(251,191,36,0.14)" : "rgba(245,158,11,0.09)",
    zoomBg: dark ? "rgba(255,255,255,0.05)" : "#F4F5F7",
    zoomFill: dark ? "rgba(35,131,226,0.28)" : "rgba(35,131,226,0.18)",
  };
}

function defaultRange(dates: string[], focus: string, weekly: boolean, small: boolean): Zoom {
  const selected = dates.indexOf(focus);
  const visible = Math.min(dates.length, weekly ? 48 : small ? 30 : 54);
  const end = Math.min(dates.length - 1, Math.max(visible - 1, selected + Math.floor(visible * 0.65)));
  return {
    start: (100 * (end - visible + 1)) / Math.max(1, dates.length - 1),
    end: (100 * end) / Math.max(1, dates.length - 1),
  };
}

function buildMainOption({ bars, weekly, trend, hits, focus }: ChartPlot, width: number, zoom?: Zoom) {
  const t = chartTheme();
  const small = width < 540;
  const dates = bars.map((r) => String(r[0]));
  const selected = dates.indexOf(focus);
  const price = Number(bars[bars.length - 1][2]);
  const left = small ? 40 : 48;
  const right = small ? 10 : 18;
  const range = zoom ?? defaultRange(dates, focus, weekly, small);
  const grids = weekly
    ? [
        { top: "5%", height: "64%", left, right },
        { top: "76%", height: "14%", left, right },
      ]
    : [
        { top: "8%", height: "66%", left, right },
        { top: "80%", height: "18%", left, right },
      ];

  const xAxis = grids.map((_, i) => ({
    gridIndex: i,
    type: "category",
    data: dates,
    axisTick: { show: false },
    axisLine: { show: false },
    axisLabel: {
      show: weekly && i === 1,
      color: t.axis,
      fontSize: 11,
      hideOverlap: true,
      margin: 8,
      formatter: (d: string) => d.slice(5),
      showMaxLabel: true,
    },
    axisPointer: { label: { show: false }, lineStyle: { type: "dashed", color: t.pointer } },
    splitLine: { show: false },
  }));

  const yAxis = grids.map((_, i) => ({
    gridIndex: i,
    type: "value",
    scale: true,
    splitNumber: i === 0 ? 4 : 1,
    min:
      i === 0
        ? (v: { min: number; max: number }) => v.min - (v.max - v.min) * 0.14
        : 0,
    max:
      i === 0
        ? (v: { min: number; max: number }) => v.max + (v.max - v.min) * 0.08
        : undefined,
    axisPointer: { show: false },
    axisLabel: {
      hideOverlap: true,
      fontSize: 11,
      color: t.axis,
      formatter: (n: number) =>
        i === 0 ? n.toFixed(2) : n >= 1e4 ? `${(n / 1e4).toFixed(0)}万` : String(Math.round(n)),
    },
    splitLine: { show: i === 0, lineStyle: { color: t.grid } },
  }));

  const pin = hits.includes(focus);
  const points = hits.flatMap((day) => {
    const i = dates.indexOf(day);
    if (i < 0) return [];
    const active = day === focus;
    const point = {
      name: day,
      coord: [day, Number(bars[i][3])],
      symbol: "triangle",
      symbolSize: active ? 10 : 7,
      symbolOffset: [0, 9],
      itemStyle: { color: t.accent },
      label: { show: false },
    };
    if (!active) return [point];
    const badge = {
      ...point,
      y: 10,
      symbolSize: 0.1,
      symbolOffset: [0, 0],
      label: {
        show: true,
        position: i >= dates.length - 10 ? "left" : "right",
        distance: 0,
        formatter: `${day.slice(5)} 命中`,
        color: "#FFFFFF",
        backgroundColor: t.accent,
        padding: [3, 6],
        borderRadius: 6,
        fontWeight: 600,
        fontSize: 11,
      },
    };
    return [point, badge];
  });

  const series: (CandlestickSeriesOption | BarSeriesOption | LineSeriesOption)[] = [
    {
      name: "K线",
      type: "candlestick",
      data: bars.map((r) => r.slice(1, 5) as number[]),
      barMaxWidth: 14,
      itemStyle: {
        color: t.bull,
        borderColor: t.bull,
        color0: t.bear,
        borderColor0: t.bear,
      },
      markLine: {
        symbol: "none",
        silent: true,
        label: { show: false },
        data: [
          { yAxis: price, lineStyle: { type: "dashed", color: t.priceLine } },
          ...(selected >= 0
            ? [{ xAxis: focus, lineStyle: { color: pin ? t.accent : t.focusMuted, width: 1.3 } }]
            : []),
        ],
      },
      markPoint: { data: points as import("echarts/components").MarkPointComponentOption["data"] },
    },
    {
      name: "成交量",
      type: "bar",
      xAxisIndex: 1,
      yAxisIndex: 1,
      barMaxWidth: 13,
      data: bars.map((r) => ({
        value: Number(r[5]),
        itemStyle: { color: r[2] >= r[1] ? t.volBull : t.volBear },
      })),
      ...(selected >= 0
        ? {
            markLine: {
              silent: true,
              symbol: "none",
              label: { show: false },
              data: [{ xAxis: focus, lineStyle: { color: pin ? t.accent : t.focusMuted } }],
            },
          }
        : {}),
    },
  ];

  const line = (name: string, data: (number | null)[], color: string): LineSeriesOption => ({
    name,
    type: "line",
    xAxisIndex: 0,
    yAxisIndex: 0,
    data,
    showSymbol: false,
    color,
    lineStyle: { width: 1.5 },
    emphasis: { disabled: true },
    z: 3,
  });

  const col = (idx: number) => bars.map((b) => (b[idx] == null ? null : Number(b[idx])));
  if (!weekly || trend) {
    series.push(
      line("白线", col(weekly ? 10 : 9), t.trend),
      line("黄线", col(weekly ? 11 : 10), t.copper),
    );
    if (!weekly) series.push(line("生命线", col(11), colors.lifeline));
  } else {
    series.push(
      line("MA5", col(6), colors.ma5),
      line("MA10", col(7), t.accent),
      line("MA20", col(8), colors.ma20),
      line("MA60", col(9), colors.ma60),
    );
  }

  const common = { xAxisIndex: [0, 1], ...range };
  const dataZoom: object[] = [
    {
      ...common,
      type: "inside",
      zoomOnMouseWheel: "ctrl",
      moveOnMouseMove: true,
      preventDefaultMouseMove: false,
    },
  ];
  if (weekly && !small) {
    dataZoom.push({
      ...common,
      type: "slider",
      height: 10,
      bottom: 0,
      showDetail: false,
      brushSelect: false,
      showDataShadow: false,
      backgroundColor: t.zoomBg,
      borderColor: "transparent",
      fillerColor: t.zoomFill,
      handleStyle: { color: t.accent },
      moveHandleSize: 0,
    });
  }

  return {
    animation: false,
    grid: grids,
    xAxis,
    yAxis,
    series,
    tooltip: { trigger: "axis", showContent: false, axisPointer: { type: "line" } },
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    dataZoom,
  };
}

function buildSubOption({ bars, needle, hits, focus }: ChartPlot, width: number, zoom?: Zoom) {
  const t = chartTheme();
  const small = width < 540;
  const dates = bars.map((r) => String(r[0]));
  const selected = dates.indexOf(focus);
  const pin = hits.includes(focus);
  const left = small ? 40 : 48;
  const right = small ? 10 : 18;
  const range = zoom ?? defaultRange(dates, focus, false, small);

  // 按当前可视区间计算 KDJ 上下界，避免出现 -50 到 150 的大面积空白压扁曲线。
  const startIdx = Math.max(0, Math.floor((range.start / 100) * (dates.length - 1)));
  const endIdx = Math.min(dates.length - 1, Math.ceil((range.end / 100) * (dates.length - 1)));
  let kdjMin = 0;
  let kdjMax = 100;
  if (!needle) {
    let lo = 0;
    let hi = 100;
    for (let i = startIdx; i <= endIdx; i++) {
      for (const colIdx of [6, 7, 8]) {
        const v = bars[i]?.[colIdx];
        if (v != null && Number.isFinite(Number(v))) {
          const n = Number(v);
          if (n < lo) lo = n;
          if (n > hi) hi = n;
        }
      }
    }
    kdjMin = Math.floor(lo / 10) * 10 - (lo < 0 ? 4 : 0);
    kdjMax = Math.ceil(hi / 10) * 10 + (hi > 100 ? 4 : 0);
  }

  const line = (name: string, data: (number | null)[], color: string): LineSeriesOption => ({
    name,
    type: "line",
    data,
    showSymbol: false,
    color,
    lineStyle: { width: 1.7 },
    emphasis: { disabled: true },
    z: 3,
  });

  const col = (idx: number) => bars.map((b) => (b[idx] == null ? null : Number(b[idx])));
  const series: LineSeriesOption[] = [];

  if (needle) {
    const shortLine = line("短线", needle.map((x) => x.short), t.accent);
    const longLine = line("长线", needle.map((x) => x.long), t.copper);
    shortLine.markArea = {
      silent: true,
      data: [
        [{ yAxis: 0, itemStyle: { color: t.bandBlue } }, { yAxis: 30 }],
        [{ yAxis: 85, itemStyle: { color: t.bandAmber } }, { yAxis: 100 }],
      ],
    };
    shortLine.markLine = {
      silent: true,
      symbol: "none",
      data: [30, 85].map((n) => ({
        yAxis: n,
        label: {
          show: true,
          position: "start",
          distance: 6,
          formatter: String(n),
          color: n === 30 ? t.accent : t.copper,
          fontWeight: 600,
          fontSize: 11,
        },
        lineStyle: { color: n === 30 ? t.accent : t.copper, type: "dashed", opacity: 0.7 },
      })),
    };
    shortLine.markPoint = {
      silent: true,
      symbol: "circle",
      symbolSize: 8,
      label: { show: false },
      data: needle.flatMap((r) =>
        r.cross && r.short != null
          ? [
              {
                name: r.date,
                coord: [r.date, r.short],
                itemStyle: { color: t.accent, borderWidth: 1.5, borderColor: "#FFFFFF" },
              },
            ]
          : [],
      ),
    };
    if (selected >= 0) {
      longLine.markLine = {
        silent: true,
        symbol: "none",
        label: { show: false },
        data: [{ xAxis: focus, lineStyle: { color: pin ? t.accent : t.focusMuted } }],
      };
    }
    series.push(shortLine, longLine);
  } else {
    const kLine = line("K", col(6), t.accent);
    const dLine = line("D", col(7), t.copper);
    const jLine = line("J", col(8), t.purple);
    // 用 20 低位区与 80 高位区替代杂乱的 -50/0/50/100/150 五档刻度，一眼看懂强弱与超卖。
    kLine.markArea = {
      silent: true,
      data: [
        [{ yAxis: kdjMin, itemStyle: { color: t.bandBlue } }, { yAxis: 20 }],
        [{ yAxis: 80, itemStyle: { color: t.bandAmber } }, { yAxis: kdjMax }],
      ],
    };
    const refs: object[] = [
      {
        yAxis: 20,
        label: {
          show: true,
          position: "start",
          distance: 6,
          formatter: "20",
          color: t.accent,
          fontWeight: 600,
          fontSize: 11,
        },
        lineStyle: { color: t.accent, type: "dashed", opacity: 0.65 },
      },
      {
        yAxis: 80,
        label: {
          show: true,
          position: "start",
          distance: 6,
          formatter: "80",
          color: t.copper,
          fontWeight: 600,
          fontSize: 11,
        },
        lineStyle: { color: t.copper, type: "dashed", opacity: 0.65 },
      },
    ];
    if (kdjMin < 0) {
      refs.push({
        yAxis: 0,
        label: {
          show: true,
          position: "start",
          distance: 6,
          formatter: "0",
          color: t.axis,
          fontSize: 10,
        },
        lineStyle: { color: t.grid, type: "solid" },
      });
    }
    kLine.markLine = { silent: true, symbol: "none", data: refs as never };
    if (selected >= 0) {
      jLine.markLine = {
        silent: true,
        symbol: "none",
        label: { show: false },
        data: [{ xAxis: focus, lineStyle: { color: pin ? t.accent : t.focusMuted } }],
      };
    }
    series.push(kLine, dLine, jLine);
  }

  const dataZoom: object[] = [
    {
      xAxisIndex: [0],
      ...range,
      type: "inside",
      zoomOnMouseWheel: "ctrl",
      moveOnMouseMove: true,
      preventDefaultMouseMove: false,
    },
  ];
  if (!small) {
    dataZoom.push({
      xAxisIndex: [0],
      ...range,
      type: "slider",
      height: 10,
      bottom: 0,
      showDetail: false,
      brushSelect: false,
      showDataShadow: false,
      backgroundColor: t.zoomBg,
      borderColor: "transparent",
      fillerColor: t.zoomFill,
      handleStyle: { color: t.accent },
      moveHandleSize: 0,
    });
  }

  return {
    animation: false,
    grid: { top: "8%", bottom: small ? 22 : 34, left, right },
    xAxis: {
      type: "category",
      data: dates,
      axisTick: { show: false },
      axisLine: { show: false },
      axisLabel: {
        show: true,
        color: t.axis,
        fontSize: 11,
        hideOverlap: true,
        margin: 8,
        formatter: (d: string) => d.slice(5),
        showMaxLabel: true,
      },
      axisPointer: { label: { show: false }, lineStyle: { type: "dashed", color: t.pointer } },
      splitLine: { show: false },
    },
    yAxis: {
      type: "value",
      min: needle ? 0 : kdjMin,
      max: needle ? 100 : kdjMax,
      axisPointer: { show: false },
      axisLabel: { show: false },
      splitLine: { show: false },
    },
    series,
    tooltip: { trigger: "axis", showContent: false, axisPointer: { type: "line" } },
    dataZoom,
  };
}

export function KlineChart({
  bars,
  weekly,
  trend,
  needle,
  hits,
  focus,
  strategy,
  onSelect,
  onHover,
  subHeader,
}: MainChartProps) {
  const mainEl = useRef<HTMLDivElement>(null);
  const subEl = useRef<HTMLDivElement>(null);
  const mainChart = useRef<echarts.ECharts | null>(null);
  const subChart = useRef<echarts.ECharts | null>(null);
  const plot = useRef<ChartPlot>({ bars, weekly, trend, needle, hits, focus, strategy });
  const handlers = useRef({ onSelect, onHover });
  const syncingZoom = useRef(false);

  useEffect(() => {
    handlers.current = { onSelect, onHover };
  }, [onSelect, onHover]);

  // 主图（K 线 + 成交量）与副图（KDJ / 单针下30）通过统一缩放和十字线联动
  useEffect(() => {
    const mainRoot = mainEl.current;
    if (!mainRoot) return;
    const mCh = echarts.init(mainRoot);
    mainChart.current = mCh;

    const sRoot = subEl.current;
    const sCh = !weekly && sRoot ? echarts.init(sRoot) : null;
    subChart.current = sCh;

    if (sCh) {
      echarts.connect([mCh, sCh]);
    }

    function bindInteractions(ch: echarts.ECharts, gridCount: number, peer: echarts.ECharts | null, isMain: boolean) {
      function at(point: number[]) {
        for (let i = 0; i < gridCount; i++) {
          if (!ch.containPixel({ gridIndex: i }, point)) continue;
          const coords = ch.convertFromPixel({ gridIndex: i }, point) as number[];
          return String(plot.current.bars[Math.round(coords[0])]?.[0] ?? "");
        }
      }

      const zr = ch.getZr();
      zr.on("mousemove", (e) => handlers.current.onHover(at([e.offsetX, e.offsetY]) || null));
      zr.on("globalout", () => handlers.current.onHover(null));

      let markerClick = false;
      ch.on("click", (e) => {
        if (e.componentType === "markPoint" && e.name) {
          markerClick = true;
          handlers.current.onSelect(e.name);
          queueMicrotask(() => {
            markerClick = false;
          });
        }
      });
      zr.on("click", (e) => {
        if (markerClick) return;
        const day = at([e.offsetX, e.offsetY]);
        if (day) handlers.current.onSelect(day);
      });

      ch.on("datazoom", () => {
        if (syncingZoom.current || !peer) return;
        const z = (ch.getOption().dataZoom as Zoom[] | undefined)?.[0];
        if (!z) return;
        syncingZoom.current = true;
        try {
          if (isMain) {
            // 主图缩放后同步重算副图可视区间的 Y 轴范围
            const sw = subEl.current?.clientWidth ?? mainEl.current?.clientWidth ?? 600;
            peer.setOption(buildSubOption(plot.current, sw, { start: z.start, end: z.end }), true);
          } else {
            peer.dispatchAction({ type: "dataZoom", start: z.start, end: z.end });
          }
        } finally {
          syncingZoom.current = false;
        }
      });
    }

    bindInteractions(mCh, 2, sCh, true);
    if (sCh) bindInteractions(sCh, 1, mCh, false);

    const redraw = (keepZoom: boolean) => {
      const w = mainRoot.clientWidth;
      const z = keepZoom ? (mCh.getOption().dataZoom as Zoom[] | undefined)?.[0] : undefined;
      const range = z ? { start: z.start, end: z.end } : undefined;
      mCh.resize();
      mCh.setOption(buildMainOption(plot.current, w, range), true);
      if (sCh && subEl.current) {
        sCh.resize();
        sCh.setOption(buildSubOption(plot.current, subEl.current.clientWidth, range), true);
      }
    };

    const observer = new ResizeObserver(() => {
      if (mCh.getWidth() === mainRoot.clientWidth && mCh.getHeight() === mainRoot.clientHeight) return;
      const breakpoint = mCh.getWidth() < 540 !== mainRoot.clientWidth < 540;
      redraw(!breakpoint);
    });
    observer.observe(mainRoot);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onThemeChange = () => redraw(true);
    media.addEventListener("change", onThemeChange);

    return () => {
      media.removeEventListener("change", onThemeChange);
      observer.disconnect();
      if (sCh) {
        sCh.dispose();
        subChart.current = null;
      }
      mCh.dispose();
      mainChart.current = null;
    };
  }, [weekly]);

  useEffect(() => {
    plot.current = { bars, weekly, trend, needle, hits, focus, strategy };
    const w = mainEl.current?.clientWidth ?? 600;
    mainChart.current?.setOption(buildMainOption(plot.current, w), true);
    if (!weekly && subChart.current) {
      subChart.current.setOption(buildSubOption(plot.current, subEl.current?.clientWidth ?? w), true);
    }
  }, [bars, weekly, trend, needle, hits, focus, strategy]);

  return (
    <div className="space-y-2">
      <div
        ref={mainEl}
        className={weekly ? "h-[300px] w-full sm:h-[340px]" : "h-[248px] w-full sm:h-[280px]"}
        role="img"
        aria-label={weekly ? "周K线图" : `日K线图与成交量，${strategy}命中日 ${hits.join("、") || "无"}`}
      />

      {!weekly && (
        <div className="space-y-1 border-t border-border/70 pt-2">
          {subHeader}
          <div
            ref={subEl}
            className="h-[116px] w-full sm:h-[132px]"
            role="img"
            aria-label={needle ? "单针下30短线与长线副图" : "KDJ 副图，含 20 低位参考线与 80 高位参考线"}
          />
        </div>
      )}
    </div>
  );
}
