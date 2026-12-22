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

interface Plot {
  bars: Bar[];
  weekly: boolean;
  trend: boolean;
  needle?: NeedleDay[];
  hits: string[];
  focus: string;
  strategy: string;
}

interface ChartProps extends Plot {
  onSelect: (date: string) => void;
  onHover: (date: string | null) => void;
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
    bandBlue: dark ? "rgba(35,131,226,0.14)" : "rgba(35,131,226,0.08)",
    bandAmber: dark ? "rgba(251,191,36,0.12)" : "rgba(245,158,11,0.10)",
    zoomBg: dark ? "rgba(255,255,255,0.05)" : "#F4F5F7",
    zoomFill: dark ? "rgba(35,131,226,0.28)" : "rgba(35,131,226,0.18)",
  };
}

function buildOption({ bars, weekly, trend, needle, hits, focus }: Plot, width: number, zoom?: Zoom) {
  const t = chartTheme();
  const small = width < 540;
  const dates = bars.map((r) => String(r[0]));
  const selected = dates.indexOf(focus);
  const price = Number(bars[bars.length - 1][2]);
  const left = small ? 42 : 52;
  const right = small ? 18 : 28;
  const grid = (top: string, height: string) => ({ top, height, left, right });
  const grids = weekly
    ? [grid("4%", "65%"), grid("74%", "15%")]
    : [grid("8%", "41%"), grid("52%", "11%"), grid("67%", "22%")];

  const xAxis = grids.map((_, i) => ({
    gridIndex: i,
    type: "category",
    data: dates,
    axisTick: { show: false },
    axisLine: { show: false },
    axisLabel: {
      show: i === grids.length - 1,
      color: t.axis,
      fontSize: 11,
      hideOverlap: true,
      margin: 10,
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
    splitNumber: i === 0 ? 5 : i === 1 ? 2 : 3,
    min:
      i === 0
        ? (v: { min: number; max: number }) => v.min - (v.max - v.min) * 0.16
        : i === 1 || needle
          ? 0
          : undefined,
    max:
      i === 0
        ? (v: { min: number; max: number }) => v.max + (v.max - v.min) * 0.09
        : i === 2 && needle
          ? 100
          : undefined,
    axisPointer: { show: false },
    axisLabel: {
      show: !(needle && i === 2),
      hideOverlap: true,
      fontSize: 11,
      color: t.axis,
      formatter: (n: number) =>
        i === 0 ? n.toFixed(2) : i === 1 && n >= 1e4 ? `${(n / 1e4).toFixed(0)}万` : String(Math.round(n)),
    },
    splitLine: { show: i === 0 || (i === 2 && !needle), lineStyle: { color: t.grid } },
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
      symbolSize: active ? 11 : 7,
      symbolOffset: [0, 9],
      itemStyle: { color: t.accent },
      label: { show: false },
    };
    if (!active) return [point];
    // 日期固定在图顶，不遮挡相邻蜡烛与命中三角。
    const badge = {
      ...point,
      y: 12,
      symbolSize: 0.1,
      symbolOffset: [0, 0],
      label: {
        show: true,
        position: i >= dates.length - 10 ? "left" : "right",
        distance: 0,
        formatter: `${day.slice(5)} 命中`,
        color: "#FFFFFF",
        backgroundColor: t.accent,
        padding: [4, 7],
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
    },
  ];

  const line = (name: string, data: (number | null)[], color: string, idx = 0): LineSeriesOption => ({
    name,
    type: "line",
    xAxisIndex: idx,
    yAxisIndex: idx,
    data,
    showSymbol: false,
    color,
    lineStyle: { width: idx === 0 ? 1.6 : 1.75 },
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

  if (!weekly) {
    if (needle) {
      const shortLine = line(
        "短线",
        needle.map((x) => x.short),
        t.accent,
        2,
      );
      const longLine = line(
        "长线",
        needle.map((x) => x.long),
        t.copper,
        2,
      );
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
            formatter: String(n),
            color: n === 30 ? t.accent : t.copper,
            fontWeight: 600,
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
      series.push(shortLine, longLine);
    } else {
      series.push(line("K", col(6), t.accent, 2), line("D", col(7), t.copper, 2), line("J", col(8), t.purple, 2));
    }
  }

  if (selected >= 0) {
    for (const s of series.slice(1)) {
      if (s.type === "bar" || s.name === (needle ? "长线" : "J")) {
        s.markLine = {
          silent: true,
          symbol: "none",
          label: { show: false },
          data: [{ xAxis: focus, lineStyle: { color: pin ? t.accent : t.focusMuted } }],
        };
      }
    }
  }

  const visible = Math.min(dates.length, weekly ? 50 : small ? 28 : 62);
  const end = Math.min(dates.length - 1, Math.max(visible - 1, selected + Math.floor(visible * 0.65)));
  const range = zoom ?? {
    start: (100 * (end - visible + 1)) / Math.max(1, dates.length - 1),
    end: (100 * end) / Math.max(1, dates.length - 1),
  };
  const common = { xAxisIndex: grids.map((_, i) => i), ...range };

  return {
    animation: false,
    grid: grids,
    xAxis,
    yAxis,
    series,
    tooltip: { trigger: "axis", showContent: false, axisPointer: { type: "line" } },
    axisPointer: { link: [{ xAxisIndex: "all" }] },
    dataZoom: [
      {
        ...common,
        type: "inside",
        zoomOnMouseWheel: "ctrl",
        moveOnMouseMove: true,
        preventDefaultMouseMove: false,
      },
      {
        ...common,
        type: "slider",
        height: 12,
        bottom: 2,
        showDetail: false,
        brushSelect: false,
        showDataShadow: false,
        backgroundColor: t.zoomBg,
        borderColor: "transparent",
        fillerColor: t.zoomFill,
        handleStyle: { color: t.accent },
        moveHandleSize: 0,
      },
    ],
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
}: ChartProps) {
  const container = useRef<HTMLDivElement>(null);
  const chart = useRef<echarts.ECharts | null>(null);
  const plot = useRef<Plot>({ bars, weekly, trend, needle, hits, focus, strategy });
  const handlers = useRef({ onSelect, onHover });

  useEffect(() => {
    handlers.current = { onSelect, onHover };
  }, [onSelect, onHover]);

  useEffect(() => {
    const root = container.current;
    if (!root) return;
    const ch = echarts.init(root);
    chart.current = ch;

    function at(point: number[]) {
      for (let i = 0; i < (plot.current.weekly ? 2 : 3); i++) {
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

    const observer = new ResizeObserver(() => {
      if (ch.getWidth() === root.clientWidth && ch.getHeight() === root.clientHeight) return;
      const breakpoint = ch.getWidth() < 540 !== root.clientWidth < 540;
      ch.resize();
      const zoom = (ch.getOption().dataZoom as Zoom[] | undefined)?.[0];
      ch.setOption(
        buildOption(
          plot.current,
          root.clientWidth,
          !breakpoint && zoom ? { start: zoom.start, end: zoom.end } : undefined,
        ),
        true,
      );
    });
    observer.observe(root);

    const media = window.matchMedia("(prefers-color-scheme: dark)");
    const onThemeChange = () => {
      const zoom = (ch.getOption().dataZoom as Zoom[] | undefined)?.[0];
      ch.setOption(
        buildOption(plot.current, root.clientWidth, zoom ? { start: zoom.start, end: zoom.end } : undefined),
        true,
      );
    };
    media.addEventListener("change", onThemeChange);

    return () => {
      media.removeEventListener("change", onThemeChange);
      observer.disconnect();
      ch.dispose();
      chart.current = null;
    };
  }, []);

  useEffect(() => {
    plot.current = { bars, weekly, trend, needle, hits, focus, strategy };
    chart.current?.setOption(buildOption(plot.current, container.current?.clientWidth ?? 900), true);
  }, [bars, weekly, trend, needle, hits, focus, strategy]);

  return (
    <div
      ref={container}
      className="h-[400px] w-full sm:h-[440px]"
      role="img"
      aria-label={
        weekly
          ? "周K线图"
          : `日K线图，${strategy}命中日 ${hits.join("、") || "无"}，含成交量和${needle ? "单针下30短线与长线" : "KDJ"}`
      }
    />
  );
}
