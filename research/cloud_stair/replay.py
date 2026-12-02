"""Rebuild a gap from a website release using the selector's own registered factors.

This is a sensitivity check on that release's surviving stock pool. It is never merged
into the point-in-time publication record or into model training.
"""

import argparse
import json
from collections import Counter, defaultdict
from pathlib import Path

import pandas as pd

from strategy.factor_lib import FactorContext
from strategy.factors import FACTOR_REGISTRY
from utils.selection_pool import tradable


def rebuild(site, start, end, output):
    factor = FACTOR_REGISTRY["cloud_stair"]
    p = factor["params"]
    published = json.loads((site / "hits.json").read_text())["hits"]
    rebuilt = defaultdict(set)
    coverage = Counter()
    count = 0
    with output.open("w", encoding="utf8") as fp:
        for path in sorted((site / "stock").glob("*.json")):
            stock = json.loads(path.read_bytes())
            if not tradable(stock["profile"]["name"]):
                continue
            code = stock["profile"]["code"]
            bars = [row[:6] for row in stock["daily"]["data"]]
            df = pd.DataFrame(bars, columns=["date", "open", "close", "low", "high", "volume"])
            if len(df) < factor["min_bars"]:
                continue
            end_mask = df.date.between(start, end) & df.index.to_series().ge(factor["min_bars"] - 1)
            coverage.update(df.date[end_mask & df.volume.gt(0)])
            # Necessary conditions of the registered pattern. The registry makes the final decision.
            w = p["surge_lookback_days"]
            recent_ratio = df.high.rolling(w).max() / df.low.rolling(w).min()
            high = df.high.rolling(p["long_high_lookback_days"]).max()
            near_peak = p["min_breakout_close_to_peak_ratio"] * p["min_peak_to_long_high_ratio"]
            possible = (recent_ratio >= 1 + p["min_wave_gain_pct"] - 1e-10) & (
                df.close >= high * near_peak - 1e-10
            )
            for i in df.index[possible & end_mask]:
                ctx = FactorContext(df.iloc[: i + 1])
                cloud = factor["fn"](ctx)
                if cloud is None:
                    continue
                oversold = any(
                    len(ctx.df) >= FACTOR_REGISTRY[k]["min_bars"]
                    and FACTOR_REGISTRY[k]["fn"](ctx) is not None
                    for k in ("oversold_b1", "kdj_cross")
                )
                date = df.at[i, "date"]
                row = {
                    "code": code,
                    "date": date,
                    "peak": cloud["peak_date"][:10],
                    "close": cloud["close"],
                    "peak_high": cloud["peak_high"],
                    "pct": cloud["pct_change"],
                    "wave": cloud["wave_gain_pct"],
                    "rsi": cloud["RSI"],
                    "oversold": oversold,
                    "net": None,
                    "known": None,
                    "benchmark": None,
                    "status": "pending",
                }
                print(json.dumps(row, allow_nan=False, separators=(",", ":")), file=fp)
                rebuilt[date].add(code)
                count += 1
    overlap = {
        d: {
            "published": len(h["cloud_stair"]),
            "rebuilt": len(rebuilt[d]),
            "both": len(rebuilt[d].intersection(h["cloud_stair"])),
        }
        for d, h in sorted(published.items())
        if start <= d <= end
    }
    audit = {
        "start": start,
        "end": end,
        "coverage": dict(sorted(coverage.items())),
        "hits": count,
        "overlap": overlap,
    }
    output.with_suffix(".audit.json").write_text(json.dumps(audit, ensure_ascii=False, indent=2))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("site", type=Path)
    parser.add_argument("start")
    parser.add_argument("end")
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    rebuild(args.site, args.start, args.end, args.output)
