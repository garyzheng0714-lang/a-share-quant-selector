"""把 data/ 导出成网页直接读的静态 JSON：网站放在 GitHub Pages，没有后端。

    python export_static.py --out frontend/dist/d      # 发布用（见 .github/workflows/site.yml）
    python export_static.py --out frontend/public/d    # 本地开发：npm run dev 直接读

产出（--out 目录下）：
    stats.json          最新行情日、最新扫描日、股票数
    factors.json        因子清单、常用组合（带最新扫描日命中数）、有扫描结果的交易日
    active.json         可选的本地活跃市值收盘，缺失时留空
    pullback.json       当日技术形态、市场宽度及黄白线，独立于原有因子缓存
    hits.json           每个扫描日每个因子命中的代码：网页据此算「且/或」组合和连命中天数
    scan/{date}.json    当日每个因子的命中明细（带行业、流通市值）+ 命中股近 20 日收盘
    stock/{code}.json   个股简介 + 日 K（近 200 根）+ 周 K + 近 60 个扫描日的因子命中

只读 data/，不抓行情、不扫描；data/ 只有 updater.py 写。
"""

from __future__ import annotations

import argparse
import csv
import json
import logging
import math
import os
import shutil
import time
from concurrent.futures import ProcessPoolExecutor
from datetime import date
from pathlib import Path

from research.cloud_stair.pullback_history import attach_history
from strategy.factors import FACTOR_REGISTRY, GROUP_ORDER, PLAIN_DESC, PRESETS
from strategy.factors.pullback_family import PullbackBook
from utils import scan
from utils.kline import build_kline
from utils.selection_pool import selection_pool
from utils.store import Store

logger = logging.getLogger("export")

DAILY_BARS = 200
WEEKLY_ROWS = 2000
SIGNAL_DATES = 60


def _write(path: Path, data) -> None:
    path.parent.mkdir(parents=True, exist_ok=True)
    with open(path, "w", encoding="utf-8") as f:
        json.dump(data, f, ensure_ascii=False, separators=(",", ":"))


def _cap_yi(caps: dict, code: str) -> float | None:
    item = caps.get(code)
    if isinstance(item, dict):
        cap = item.get("circ_mv") or item.get("total_mv")
        if isinstance(cap, (int, float)) and cap > 0:
            return round(cap / 1e8, 1)
    return None


def _decorate(hit: dict, industries: dict, caps: dict) -> dict:
    return {**hit, "industry": industries.get(hit["code"], ""), "cap_yi": _cap_yi(caps, hit["code"])}


def _export_stock_file(
    args: tuple[Path, date, Path, str, str, str, float | None, list, bool],
) -> tuple[str, list] | None:
    data_dir, through, stock_dir, code, name, industry, cap_yi, stock_signals, track_pullback = args
    store = Store(data_dir, through=through)
    frame = store.read_stock(code, nrows=WEEKLY_ROWS)
    if frame.empty:
        return None
    kline = {}
    for period, rows, label in (("daily", DAILY_BARS, "今日涨跌"), ("weekly", WEEKLY_ROWS, "本周涨跌")):
        kline[period] = {
            "success": True,
            "code": code,
            "name": name,
            "period": period,
            "change_label": label,
            "signals": stock_signals,
            **build_kline(frame.head(rows), period),
        }
    with open(stock_dir / f"{code}.json", "w", encoding="utf-8") as f:
        json.dump(
            {
                "profile": {
                    "code": code,
                    "name": name,
                    "industry": industry,
                    "cap_yi": cap_yi,
                    "latest_date": str(frame["date"].iloc[0])[:10],
                },
                **kline,
            },
            f,
            ensure_ascii=False,
            separators=(",", ":"),
        )
    return (code, kline["daily"]["data"]) if track_pullback else None


def _factors(caches: dict[str, dict], dates: list[str]) -> dict:
    trade_date = dates[0] if dates else ""
    cache = caches.get(trade_date, {})

    def codes(key):
        bucket = cache.get(key)
        return None if bucket is None else {h["code"] for h in bucket.get("hits", [])}

    factors = []
    for key, meta in FACTOR_REGISTRY.items():
        doc = (meta["fn"].__doc__ or "").strip().splitlines()
        desc = doc[0].split("：", 1)[-1].strip() if doc else ""
        hits = codes(key)
        factors.append(
            {
                "key": key,
                "name": meta["name"],
                "group": meta["group"],
                "desc": desc,
                "plain": PLAIN_DESC.get(key, desc),
                "today_hits": None if hits is None else len(hits),
            }
        )
    factors.sort(key=lambda f: GROUP_ORDER.index(f["group"]) if f["group"] in GROUP_ORDER else 99)

    presets = []
    for preset in PRESETS:
        if not all(k in FACTOR_REGISTRY for k in preset["keys"]):
            continue
        sets = [codes(k) for k in preset["keys"]]
        hits = None if any(s is None for s in sets) else len(scan.compose_codes(sets, preset["join"]))
        presets.append({**preset, "today_hits": hits})

    return {
        "factors": factors,
        "presets": presets,
        "groups": GROUP_ORDER,
        "trade_date": trade_date,
        "recent_dates": dates,
    }


def active_values(source: Path | None, sessions: set[str]) -> dict:
    """仅使用传入的 0AMV 原表。缺日不填，重复或倒序拒绝导入。"""
    latest = ""
    values = {}
    if source:
        with source.open(encoding="utf-8-sig", newline="") as f:
            for row in csv.DictReader(f):
                day = date.fromisoformat(row["date"]).isoformat()
                value = float(row["close"])
                if day <= latest or not math.isfinite(value) or value <= 0:
                    raise ValueError(f"活跃市值序列有误 {day}")
                latest = day
                if day in sessions:
                    values[day] = value
    return {"latest": latest, "values": values}


def export(store: Store, out: Path, active_csv: Path | None = None) -> dict:
    started = time.time()
    if out.exists():
        shutil.rmtree(out)
    dates = scan.cache_dates(store)
    caches = {d: scan.load_cache(store, d) for d in dates}
    names = store.names()
    industries = store.industries()
    caps = store.caps()
    codes = store.list_stocks()

    _write(
        out / "stats.json",
        {"latest_date": store.latest_date(), "scan_date": dates[0] if dates else None, "stock_count": len(codes)},
    )
    _write(out / "factors.json", _factors(caches, dates))
    pool = selection_pool(codes, names)
    _write(out / "selection-pool.json", pool)
    allowed = set(pool)
    book = PullbackBook()
    signals: dict[str, list] = {}
    for d in dates[:SIGNAL_DATES]:
        for key, bucket in caches[d].items():
            category = FACTOR_REGISTRY.get(key, {}).get("name", key)
            for h in bucket.get("hits", []):
                signals.setdefault(h["code"], []).append({"date": d, "category": category})

    stock_dir = out / "stock"
    stock_dir.mkdir(parents=True, exist_ok=True)
    scan_dir = out / "scan"
    scan_dir.mkdir(parents=True, exist_ok=True)

    tasks = [
        (
            store.data_dir,
            store.through,
            stock_dir,
            code,
            names.get(code, "未知"),
            industries.get(code, ""),
            _cap_yi(caps, code),
            signals.get(code, []),
            code in allowed,
        )
        for code in codes
    ]
    default_workers = min(4, os.cpu_count() or 1)
    workers = max(1, int(os.environ.get("QUANT_EXPORT_WORKERS", str(default_workers))))
    if workers > 1 and len(tasks) >= 64:
        chunksize = max(1, min(32, len(tasks) // (workers * 4) or 1))
        with ProcessPoolExecutor(max_workers=workers) as ex:
            for item in ex.map(_export_stock_file, tasks, chunksize=chunksize):
                if item is not None:
                    book.add(item[0], item[1])
    else:
        for task in tasks:
            item = _export_stock_file(task)
            if item is not None:
                book.add(item[0], item[1])

    day_hits = {
        d: {h["code"] for bucket in caches[d].values() for h in bucket.get("hits", [])}
        for d in dates
    }
    reports = book.build(dates, names, lambda h: _decorate(h, industries, caps), day_hits)
    attach_history(reports)
    index = {}
    for d in dates:
        factors = {
            key: {"hits": [_decorate(h, industries, caps) for h in b.get("hits", [])], "total_scanned": b.get("total_scanned", 0)}
            for key, b in caches[d].items()
        }
        report = reports.get(d)
        if report and report["breadth"] is not None:
            picks = report["picks"]
            factors["pullback"] = {"hits": picks, "total_scanned": report["eligible"]}
            day_hits[d].update(hit["code"] for hit in picks)
        index[d] = {key: [h["code"] for h in b["hits"]] for key, b in factors.items()}
        spark = {c: series for c in day_hits[d] if (series := book.spark(c, d))}
        _write(scan_dir / f"{d}.json", {"factors": factors, "spark": spark})

    _write(out / "hits.json", {"dates": dates, "hits": index})
    # 明细与评分只在对应日期的 scan 中发送，避免首屏下载所有历史候选。
    _write(out / "pullback.json", market_summaries(reports))
    _write(out / "active.json", active_values(active_csv, book.sessions))
    summary = {"stocks": len(codes), "scan_dates": len(dates), "seconds": round(time.time() - started)}
    logger.info("导出完成 %s → %s", summary, out)
    return summary


def market_summaries(reports: dict) -> dict:
    return {
        day: {key: value for key, value in report.items() if key != "picks"}
        for day, report in reports.items()
    }


def main() -> None:
    parser = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    parser.add_argument("--out", required=True, type=Path)
    parser.add_argument("--active-csv", type=Path, help="本机研究可传入指南针 0AMV 日线原表")
    args = parser.parse_args()
    logging.basicConfig(level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s")
    export(Store(), args.out, args.active_csv)


if __name__ == "__main__":
    main()
