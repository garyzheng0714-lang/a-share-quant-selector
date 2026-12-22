"""历史对照只参与展示，不影响日常匹配、形态分与名单。

运行 python -m research.cloud_stair.pullback_history 云阶报表 还原日线生成的hands.npy
重建匿名样本。只保留信号日、平仓日、分项分数和净收益。
"""

from __future__ import annotations

import argparse
import json
from datetime import date, timedelta
from pathlib import Path

import numpy as np
import pandas as pd

ARCHIVE = Path(__file__).with_name("pullback_history.json")
# 分项得分按千分之一分存储。四个分项的满分依次是 40、20、20、20。
RADIUS = np.array([4000, 2000, 2000, 2000])


def _matched_trades(day, ranked, symbols, indices, price, trades):
    """独立模拟逐笔按代码对齐。只允许排除旧表中经核实两条均线相等的记录。"""
    from strategy.factors.pullback_family import ma60_differences

    current = {symbols[j]: score for j, score in ranked.items()}
    matched = []
    for trade in trades:
        code = trade.股票代码
        if code not in current:
            if code in indices:
                prices = price[-60:, indices[code]]
                if np.isfinite(prices).all() and ma60_differences(prices)[0] == 0:
                    continue
            raise ValueError(f"历史信号无法核实 {day} {code}")
        if current[code]["total"] != trade.评分:
            raise ValueError(f"历史评分不一致 {day} {code}")
        matched.append(trade)
    if [trade.股票代码 for trade in matched] != list(current):
        raise ValueError(f"历史候选缺失或排名不一致 {day}")
    return zip(current.values(), matched, strict=True)


def compile_history(folder: Path, volumes: Path) -> dict:
    """把已完成的全量独立回放与当时的形态分逐项对齐。历史研究依赖只在重建时使用。"""
    import io
    import zipfile

    from strategy.factors.pullback_family import rank_pullbacks

    with zipfile.ZipFile(folder / "2026-12-21顺势回调与活跃市值/账户复算包.zip") as z:
        symbols = json.loads(z.read("calc/universe.json"))
        with np.load(io.BytesIO(z.read("calc/marketlong.npz"))) as market:
            days = market["dates"]
            close = market["cl"].T.astype(float) / 100
            close[close == 0] = np.nan
            factors = np.ones(close.T.shape)
            factors.ravel()[market["idx"]] = market["ratio"]
            np.cumprod(factors, axis=1, out=factors)
    hands = np.load(volumes, mmap_mode="r")
    if hands.shape != close.shape:
        raise ValueError("成交量和历史价格维度不一致")

    flags = pd.read_csv(folder / "2026-12-22顺势回调最终方案/逐日条件.csv")
    valid = flags.纪律允许 & flags.站上20日均线 & flags.距最近达标交易日.between(0, 3)
    ledger = pd.read_csv(
        folder / "2026-12-21顺势回调评分与胜率/全部形态股逐笔.csv.gz",
        dtype={"股票代码": str},
    )
    # 该逐笔表已限定市场宽度回暖，期限为零代表使用策略退出条件。
    events = ledger[(ledger.期限 == 0) & (ledger.放行 == 1) & ledger.信号日.isin(flags.loc[valid, "日期"])]
    if events.empty or events.duplicated(["信号日", "股票代码"]).any():
        raise ValueError("全量历史信号缺失或重复")
    cutoff = int(flags.日期.max())
    indices = {code: i for i, code in enumerate(symbols)}
    grouped = {day: group.sort_values("名次") for day, group in events.groupby("信号日")}

    def snapshot(t):
        w = slice(t - 149, t + 1)
        price = close[w].copy()
        changed = factors[:, t - 149] != factors[:, t]
        col = price[:, changed] * factors[changed, w].T / factors[changed, t]
        price[:, changed] = np.fromiter((round(float(x), 2) for x in col.flat), float, col.size).reshape(col.shape)
        ranked, width, _ = rank_pullbacks(price, hands[w])
        return ranked, width, price

    # 由观察期交易日出发重算宽度，不能只遍历旧逐笔表，否则发现不了漏掉的整天。
    rows = []
    widths = {}
    for day in flags.loc[valid, "日期"]:
        t = int(days.searchsorted(day))
        if t < 154 or t >= len(days) or days[t] != day:
            raise ValueError(f"行情日期不完整 {day}")
        ranked, width, price = snapshot(t)
        widths[t] = width
        if width is None or width <= 0.4:
            continue
        if t - 5 not in widths:
            widths[t - 5] = snapshot(t - 5)[1]
        previous = widths[t - 5]
        if previous is None or width <= previous:
            continue
        trades = grouped[day].itertuples() if day in grouped else ()
        for score, trade in _matched_trades(day, ranked, symbols, indices, price, trades):
            if trade.状态 != "完成":
                continue
            if not (day < trade.买入日 < trade.卖出日 <= cutoff) or not np.isclose(
                trade.净收益, 100 * trade.净盈亏元 / trade.买入总成本元, atol=1e-6
            ):
                raise ValueError(f"历史成交无法核实 {day} {trade.股票代码}")
            parts = [round(x * 1000) for x in score["parts"]]
            rows.append([int(day), int(trade.卖出日), *parts, round(trade.净收益 * 1e7)])
    if not rows:
        raise ValueError("没有完整平仓样本")
    return {"through": pd.to_datetime(str(flags.日期.max())).date().isoformat(), "rows": rows}


def attach_history(reports: dict, archive: Path = ARCHIVE) -> None:
    """对每个评分日只查此前已经卖出的样本，当天或之后的结果一律不可见。"""
    if not reports:
        return
    source = json.loads(archive.read_text(encoding="utf-8"))
    through = date.fromisoformat(source["through"])
    rows = np.asarray(source["rows"], dtype=np.int64).reshape(-1, 7)
    # 先按成交额分缩小检索区间。全量候选共用索引，避免逐股扫描整份历史。
    rows = rows[np.argsort(rows[:, 2])]
    amount = rows[:, 2].copy()
    for day, report in reports.items():
        cutoff = min(through, date.fromisoformat(day) - timedelta(days=1))
        through_day = int(cutoff.strftime("%Y%m%d"))
        for hit in report["picks"]:
            score = hit["pullback_score"]
            center = np.rint(np.asarray(score["parts"]) * 1000).astype(np.int64)
            left, right = amount.searchsorted([center[0] - RADIUS[0], center[0] + RADIUS[0] + 1])
            pool = rows[left:right]
            similar = (np.abs(pool[:, 3:6] - center[1:]) <= RADIUS[1:]).all(axis=1)
            sample = pool[similar & (pool[:, 1] <= through_day)]
            returns = sample[:, 6] / 1e7
            score["history"] = {
                "as_of": cutoff.isoformat(),
                "count": len(sample),
                "days": int(np.unique(sample[:, 0]).size),
                "wins": int((returns > 0).sum()),
                "mean_pct": round(float(returns.mean()), 6) if len(sample) else None,
                "worst_pct": min(0.0, float(returns.min())) if len(sample) else None,
            }


if __name__ == "__main__":
    parser = argparse.ArgumentParser()
    parser.add_argument("reports", type=Path)
    parser.add_argument("volumes", type=Path)
    args = parser.parse_args()
    archive = compile_history(args.reports, args.volumes)
    ARCHIVE.write_text(json.dumps(archive, separators=(",", ":")), encoding="utf-8")
    print(archive["through"], len(archive["rows"]))
