import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const read = (rel) => readFileSync(resolve(root, rel), "utf8");

function luminance(hex) {
  const [r, g, b] = [1, 3, 5].map((i) => {
    const v = parseInt(hex.slice(i, i + 2), 16) / 255;
    return v <= 0.03928 ? v / 12.92 : ((v + 0.055) / 1.055) ** 2.4;
  });
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
}

function contrastRatio(hexA, hexB) {
  const [l1, l2] = [luminance(hexA), luminance(hexB)];
  return (Math.max(l1, l2) + 0.05) / (Math.min(l1, l2) + 0.05);
}

test("深色弹窗错误红字在 surface-5 (#333333) 上对比度不低于 4.5:1", () => {
  const css = read("src/index.css");
  const darkBlock = css.slice(css.lastIndexOf(".dark {"));
  const match = darkBlock.match(/--destructive:\s*(#[0-9A-Fa-f]{6})/);
  assert.ok(match, "深色主题应显式声明十六进制 --destructive 颜色");
  const ratio = contrastRatio(match[1], "#333333");
  assert.ok(ratio >= 4.5, `深色错误红字 ${match[1]} 在 #333333 上对比度 ${ratio.toFixed(2)} 低于 4.5`);
});

test("选中高亮蓝底上的涨跌红绿字在浅深色下对比度均不低于 4.5:1", () => {
  const css = read("src/index.css");
  const lightBlock = css.match(/\.selected-stock-row\s*\{([^}]+)\}/)?.[1] ?? "";
  const darkBlock = css.match(/\.dark \.selected-stock-row\s*\{([^}]+)\}/)?.[1] ?? "";
  const lightBull = lightBlock.match(/--bull:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  const lightBear = lightBlock.match(/--bear:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  const darkBull = darkBlock.match(/--bull:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  const darkBear = darkBlock.match(/--bear:\s*(#[0-9A-Fa-f]{6})/)?.[1];
  assert.ok(lightBull && lightBear && darkBull && darkBear, "selected-stock-row 应定义浅深色 --bull 与 --bear");
  // 浅色弹窗选中蓝底约 #CCE2F8，深色弹窗选中蓝底约 #2C557C
  assert.ok(contrastRatio(lightBull, "#CCE2F8") >= 4.5, "浅色选中蓝底上涨红字对比度不足 4.5");
  assert.ok(contrastRatio(lightBear, "#CCE2F8") >= 4.5, "浅色选中蓝底下跌绿字对比度不足 4.5");
  assert.ok(contrastRatio(darkBull, "#2C557C") >= 4.5, "深色选中蓝底上涨红字对比度不足 4.5");
  assert.ok(contrastRatio(darkBear, "#2C557C") >= 4.5, "深色选中蓝底下跌绿字对比度不足 4.5");
});

test("页面代码不使用间隔号拼接信息，且保持手机优先简化结构", () => {
  const files = [
    "src/components/today/factor-workbench.tsx",
    "src/components/today/market-check.tsx",
    "src/components/today/score.tsx",
    "src/components/charts/stock-view.tsx",
    "src/pages/stock-detail.tsx",
  ];
  for (const file of files) {
    const src = read(file);
    assert.ok(!src.includes("·"), `${file} 不应包含间隔号 ·`);
  }
});

test("返回列表滚动恢复通过 DOM closest('main') 定位容器，避免子组件早于父 ref 挂载失效", () => {
  const src = read("src/components/today/factor-workbench.tsx");
  assert.ok(src.includes('closest("main")'), "StockList 应通过 closest('main') 获取滚动容器");
  assert.ok(src.includes("min-h-9"), "左上角 QSelect 标志链接高度应达到 36px 热区");
});

test("市场条件核对存在无效输入时拦截完成并聚焦修正", () => {
  const src = read("src/components/today/market-check.tsx");
  assert.ok(src.includes("if (hasInvalid)"), "点击完成时应校验是否存在无效输入");
  assert.ok(src.includes('input[aria-invalid="true"]'), "无效输入时应将焦点移至首个错误格");
});

test("个股历史表现标题写明顺势回调归属，且 K 线行情条不把成交量塞入裁切单行", () => {
  const scoreSrc = read("src/components/today/score.tsx");
  const stockSrc = read("src/components/charts/stock-view.tsx");
  const pickerSrc = read("src/pages/stock-detail.tsx");
  assert.ok(scoreSrc.includes("顺势回调历史表现"), "历史表现卡片标题应明确属于顺势回调");
  assert.ok(!stockSrc.includes("overflow-x-auto whitespace-nowrap"), "K 线顶行行情条不得单行静默裁切成交量");
  assert.ok(pickerSrc.includes('role="listbox"') && pickerSrc.includes('role="option"'), "切股弹窗名单应具备 listbox/option 语义与明确选中态");
});

test("KDJ 副图自带标题区并按 20/80 参考区间绘制，不再压成无标题的 -50 到 150 细条", () => {
  const chartSrc = read("src/components/charts/kline-chart.tsx");
  assert.ok(chartSrc.includes("subHeader"), "副图切换与读数应紧贴副图上方展示");
  assert.ok(chartSrc.includes('formatter: "20"') && chartSrc.includes('formatter: "80"'), "KDJ 副图应标出 20 与 80 参考线");
});
