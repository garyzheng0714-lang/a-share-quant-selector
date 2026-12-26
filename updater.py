"""盘后更新：抓日线 → 刷新股票池/市值/行业 → 全因子扫描。

    python updater.py              # 立即跑一轮
    python updater.py --init       # 首次入库（按 --years 抓历史，默认 3 年）
    python updater.py --scan-only  # 不抓行情，只用本地数据扫描
    python updater.py --repair-cache  # 发布时校正未核对的历史，再重新扫描
    python updater.py --loop       # 常驻：工作日 15:35（Asia/Shanghai）跑一轮；启动时若落后也补一轮

只有一个进程在写数据；Web 服务只读。行情源失败就保留旧数据并如实记录，不造数。
"""

from __future__ import annotations

import argparse
import logging
import os
import time
from concurrent.futures import ThreadPoolExecutor
from datetime import datetime

from utils import fetch, scan
from utils.store import TZ, Store, closed_through

logger = logging.getLogger("updater")
VERIFIED = "verified_qfq.json"


def refresh_universe(store: Store, *, save_caps: bool = True) -> int:
    names, caps = fetch.fetch_universe()
    if len(names) < 3000:
        logger.warning("股票池抓取只得到 %d 只，保留旧数据", len(names))
        return 0
    store.save_json("stock_names.json", names)
    if save_caps and caps:
        store.save_json("stock_market_cap.json", caps)
    logger.info("股票池 %d 只，市值 %d 只", len(names), len(caps))
    return len(names)


def refresh_industries(store: Store, max_age_days: float = 7) -> None:
    old = store.industries()
    # 覆盖不到九成股票时不等 7 天，下一轮接着补
    if store.json_age_days("stock_industry.json") < max_age_days and len(old) >= 0.9 * len(
        store.names()
    ):
        return
    mapping = fetch.fetch_industries()
    if len(mapping) < 1000:
        logger.warning("行业映射只得到 %d 条，保留旧数据", len(mapping))
        return
    merged = {**old, **mapping}  # 这次没抓到的票沿用上次的行业
    store.save_json("stock_industry.json", merged)
    logger.info("行业映射 %d 条（本次抓到 %d 条）", len(merged), len(mapping))


def update_bars(
    store: Store,
    codes: list[str],
    *,
    init: bool,
    years: int,
    workers: int,
    repair_only: bool = False,
) -> dict:
    """旧缓存逐股核对一次。日更若发现历史价格改写，回溯至已有的第一天。"""
    stats = {"updated": 0, "failed": 0, "skipped": 0}
    verified = store.load_json(VERIFIED)
    checked = dict(verified)

    def one(code: str) -> tuple[str, str, str]:
        raw = store._read_stock(code)
        end = store.through
        if raw.empty or raw["date"].iloc[0].date() <= end:
            prior = raw
        else:
            prior = raw.loc[raw["date"].dt.date <= end].reset_index(drop=True)
        latest = "" if prior.empty else prior.date.max().date().isoformat()
        known = bool(latest) and verified.get(code) == latest
        if repair_only and known:
            return code, "skipped", latest
        df = fetch.fetch_closed_bars(
            code,
            prior,
            through=store.through,
            years=years,
            full=init or not known,
        )
        if df.empty:
            return code, "failed", ""
        store.update_stock(code, df, existing=raw)
        return code, "updated", df.date.max().date().isoformat()

    with ThreadPoolExecutor(max_workers=workers) as pool:
        for i, (code, result, latest) in enumerate(pool.map(one, codes), 1):
            if result == "updated":
                checked[code] = latest
            elif result == "failed":
                checked.pop(code, None)
            stats[result] += 1
            if i % 500 == 0:
                logger.info("日线进度 %d/%d %s", i, len(codes), stats)
    store.save_json(VERIFIED, checked)
    logger.info("截至 %s 日线更新完成 %s", store.through, stats)
    return stats


def run_once(
    store: Store,
    *,
    init: bool = False,
    years: int = 3,
    scan_only: bool = False,
    repair_cache: bool = False,
) -> dict:
    started = time.time()
    if not scan_only:
        if not repair_cache:
            refresh_universe(store, save_caps=store.through == datetime.now(TZ).date())
            refresh_industries(store)
        codes = (
            store.list_stocks() if repair_cache else sorted(store.names()) or store.list_stocks()
        )
        workers = int(os.environ.get("QUANT_FETCH_WORKERS", "4"))
        update_bars(store, codes, init=init, years=years, workers=workers, repair_only=repair_cache)
    result = scan.scan(store)
    logger.info(
        "本轮完成，耗时 %.0fs：%s",
        time.time() - started,
        result.get("trade_date") or result.get("reason"),
    )
    return result


def loop(store: Store, run_at: str) -> None:
    hour, minute = (int(x) for x in run_at.split(":"))
    done_for = ""
    latest_scan = (scan.cache_dates(store) or [""])[0]
    while True:
        now = datetime.now(TZ)
        store.through = closed_through(now)
        today = now.strftime("%Y-%m-%d")
        due = now.weekday() < 5 and (now.hour, now.minute) >= (hour, minute)
        stale_at_start = not latest_scan or latest_scan < store.latest_date()
        if (due and done_for != today) or stale_at_start:
            try:
                result = run_once(store)
                latest_scan = result.get("trade_date") or latest_scan
            except Exception as exc:  # 单轮失败不退出常驻进程
                logger.exception("本轮更新失败: %s", exc)
            done_for = today
        time.sleep(60)


def main() -> None:
    parser = argparse.ArgumentParser(
        description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter
    )
    parser.add_argument("--init", action="store_true", help="首次全量抓历史")
    parser.add_argument("--years", type=int, default=3)
    mode = parser.add_mutually_exclusive_group()
    mode.add_argument("--scan-only", action="store_true")
    mode.add_argument("--repair-cache", action="store_true", help="核对旧行情缓存后扫描")
    parser.add_argument("--loop", action="store_true")
    parser.add_argument("--run-at", default=os.environ.get("QUANT_RUN_AT", "15:35"))
    args = parser.parse_args()
    logging.basicConfig(
        level=logging.INFO, format="%(asctime)s %(levelname)s %(name)s: %(message)s"
    )
    store = Store()
    if args.loop:
        loop(store, args.run_at)
    else:
        run_once(
            store,
            init=args.init,
            years=args.years,
            scan_only=args.scan_only,
            repair_cache=args.repair_cache,
        )


if __name__ == "__main__":
    main()
