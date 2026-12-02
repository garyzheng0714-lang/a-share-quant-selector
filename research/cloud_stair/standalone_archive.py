"""从冻结研究档案生成交易日、逐股原始日线和证据缺口统计（只读，不读取收益）。

用法：python research/cloud_stair/standalone_archive.py ARCHIVE OUTPUT
ARCHIVE 为含 universe、canonical 和 analyses 的 2026-08-14 目录。
从 2021 年 10 月开始输出，以便从 2022 年起检验；缺失交易日不填充。
"""

import argparse
import hashlib
import json
from bisect import bisect_left, bisect_right
from collections import Counter
from math import isfinite
from pathlib import Path
from tempfile import TemporaryDirectory

import pandas as pd
import pyarrow as pa
import pyarrow.compute as pc
import pyarrow.parquet as pq

START, CUTOFF = "2021-10-01", "2026-08-14"
BAR_FIELDS = ["date", "open", "close", "low", "high", "volume"]


def sha256(path):
    with path.open("rb") as fp:
        return hashlib.file_digest(fp, "sha256").hexdigest()


def checked(path, expected):
    if not expected or sha256(path) != expected:
        raise ValueError(f"文件与档案登记的校验值不同 {path}")
    return path


def compact(value):
    return json.dumps(value, ensure_ascii=False, separators=(",", ":"), allow_nan=False)


def risk_name(name):
    text = name.upper().replace(" ", "")
    return text.startswith(("ST", "*ST", "SST", "S*ST", "退市")) or text.endswith("退")


def action_dates(path, calendar, counters):
    factors = pq.read_table(path, columns=["date", "qfq_factor"]).to_pydict()
    days, values = factors["date"], factors["qfq_factor"]
    if (
        not days
        or days[0] > START
        or days != sorted(set(days))
        or not all(isfinite(v) and v > 0 for v in values)
    ):
        raise ValueError(f"公司行动缺少可验证的起点、日期或因子 {path}")
    actions = set()
    for prev, current, day in zip(values, values[1:], days[1:]):
        if prev == current or not START <= day <= CUTOFF:
            continue
        i = bisect_left(calendar, day)
        if i < len(calendar):
            actions.add(calendar[i])
            if day != calendar[i]:
                counters["factor_changes_shifted_to_next_market_session"] += 1
    return sorted(actions)


def extract_bars(path, symbol, report, days, all_sessions, delist_start, counters):
    """按档案逐日重建双源区间；用全历史日期摘要核对后才切研究时间窗。"""
    table = pq.read_table(
        path, columns=BAR_FIELDS + ["supporting_sources", "supporting_source_count"]
    )
    sources = pc.binary_join(table["supporting_sources"], "|")
    required = ["bse_official", "sina"] if symbol.exchange == "BSE" else ["sina", "tencent"]
    mask = pc.and_(
        pc.match_substring(sources, required[0]), pc.match_substring(sources, required[1])
    )
    mask = pc.and_(mask, pc.greater_equal(table["supporting_source_count"], 2))
    mask = pc.and_(mask, pc.is_in(table["date"], value_set=all_sessions))
    within = pc.and_(pc.greater_equal(table["date"], START), pc.less_equal(table["date"], CUTOFF))
    counters["in_window_canonical_quotes"] += pc.sum(within).as_py() or 0
    counters["in_window_rejected_anchor_or_calendar"] += (
        pc.sum(pc.and_(within, pc.invert(mask))).as_py() or 0
    )
    verified = table.filter(mask)
    dates = verified["date"].to_pylist()
    evidence = report["input_data_quality_evidence"]["segmented_raw"]
    digest = hashlib.sha256(compact(dates).encode()).hexdigest()
    if len(dates) != evidence["rows"] or digest != evidence["dates_sha256"]:
        raise ValueError(f"{symbol.code} 无法重建档案核对过的逐日区间")

    first = max(START, symbol.list_date)
    end = min(symbol.delist_date or "9999-12-31", delist_start or "9999-12-31")
    is_risk_at_cutoff = risk_name(symbol.name) and symbol.as_of == CUTOFF
    counters["cutoff_risk_named_eligible_stocks"] += int(is_risk_at_cutoff)
    allowed_days = days[bisect_left(days, first) : bisect_left(days, end)]
    if is_risk_at_cutoff and allowed_days and allowed_days[-1] == CUTOFF:
        allowed_days = allowed_days[:-1]

    begin = bisect_left(dates, START)
    window = verified.slice(begin, bisect_right(dates, CUTOFF) - begin)
    rows = []
    for row in zip(*(window[field].to_pylist() for field in BAR_FIELDS)):
        day, opening, close, low, high, volume = row
        if day < first or (symbol.delist_date and day >= symbol.delist_date):
            counters["rejected_outside_listing"] += 1
        elif day >= end or (day == CUTOFF and is_risk_at_cutoff):
            counters["rejected_known_risk_or_delisting_period"] += 1
        elif not (
            all(isfinite(v) for v in row[1:])
            and volume > 0
            and 0 < low <= min(opening, close)
            and max(opening, close) <= high
        ):
            counters["rejected_price_or_volume"] += 1
        else:
            rows.append(row)
    counters["eligible_listed_sessions_without_usable_quote"] += len(allowed_days) - len(rows)
    return rows, allowed_days


def convert(archive, output):
    archive, output = archive.resolve(), output.resolve()
    if output == archive or archive in output.parents:
        raise ValueError("输出请使用档案以外的目录")
    study = archive / "analyses/cloud-stair-history-research-v10"
    meta = json.loads((study / "manifest.json").read_text())
    main = json.loads(
        checked(archive / "manifest.json", meta["archive_manifest_sha256"]).read_text()
    )
    if (
        meta["test_mode"]
        or main["cutoff"] != CUTOFF
        or meta["cutoff"] != CUTOFF
        or main["archive_id"] != meta["archive_id"]
    ):
        raise ValueError("需要指定日期正式冻结且归属一致的档案")
    files = {f["path"]: f for f in main["primary_dataset_inventory"]["files"]}

    def primary(relative):
        return checked(archive / relative, files[relative]["sha256"])

    universe_path = primary("universe/instruments.parquet")
    if files["universe/instruments.parquet"]["sha256"] != meta["universe_sha256"]:
        raise ValueError("研究与档案使用不同股票名单")
    universe = pd.read_parquet(universe_path).astype(object).where(lambda x: x.notna(), None)
    if len(universe) != meta["universe_rows"] or universe.code.duplicated().any():
        raise ValueError("股票名单行数或唯一性异常")
    sessions = pq.read_table(primary("calendar/trading_sessions.parquet"), columns=["trade_date"])[
        "trade_date"
    ].to_pylist()
    if sessions != sorted(set(sessions)) or CUTOFF not in sessions:
        raise ValueError("交易日历不完整或乱序")
    days = [d for d in sessions if START <= d <= CUTOFF]
    all_sessions = pa.array(sessions, type=pa.large_string())
    bse = pd.read_parquet(primary("universe/bse_delisted_facts.parquet"))
    delist_period = bse.set_index("code").delist_name_effective_date.to_dict()

    signal_entry = meta["files"]["signals"]
    signals = pd.read_parquet(
        checked(study / signal_entry["path"], signal_entry["sha256"]),
        columns=["code", "signal_date", "peak_date"],
    )
    if (
        len(signals) != meta["signal_count"]
        or signals.isna().any().any()
        or signals.duplicated(["code", "signal_date"]).any()
    ):
        raise ValueError("云阶信号不能逐条核对")
    first = signals.groupby(["code", "peak_date"]).signal_date.min().reset_index()
    first = first[first.signal_date.between(START, CUTOFF)]
    cloud = first.groupby("code").signal_date.apply(lambda s: sorted(s)).to_dict()

    counts = Counter()
    excluded = Counter()
    retained = Counter()
    date_coverage = Counter()
    output.mkdir(parents=True, exist_ok=True)
    with TemporaryDirectory(dir=output) as tmp:
        folder = Path(tmp)
        (folder / "calendar.json").write_text(compact(days))
        with (folder / "stock_history.jsonl").open("w") as out:
            for symbol in universe.sort_values("code").itertuples():
                code = symbol.code
                q = json.loads((study / f"quality/symbols/{code}.json").read_text())
                if q["code"] != code or q["archive_id"] != main["archive_id"] or not q["completed"]:
                    raise ValueError(f"{code} 研究质量记录不属于此档案")
                if not q["eligible"]:
                    excluded[q["research_admissibility"]["reason"]] += 1
                    continue
                f = q["input_data_quality_evidence"].get("factor", {})
                if (
                    not q["input_data_quality_complete"]
                    or not f.get("identity_verified")
                    or f["rejected_rows"]
                    or f["duplicate_rows"]
                    or f["as_of"] != CUTOFF
                ):
                    excluded["incomplete_adjustment_evidence"] += 1
                    continue
                if not symbol.list_date or (symbol.status == "delisted" and not symbol.delist_date):
                    excluded["unverified_listing_boundary"] += 1
                    continue
                prices_key = f"canonical/daily-v6/{symbol.exchange}/{code}.parquet"
                factors_key = f"sources/sina_qfq_factors/{symbol.exchange}/{code}.parquet"
                if (
                    q["canonical_sha256"] != files[prices_key]["sha256"]
                    or f["actual_sha256"] != files[factors_key]["sha256"]
                ):
                    raise ValueError(f"{code} 行情或公司行动版本不一致")
                bars, allowed_days = extract_bars(
                    primary(prices_key),
                    symbol,
                    q,
                    days,
                    all_sessions,
                    delist_period.get(code),
                    counts,
                )
                if not bars:
                    excluded["no_usable_quote_in_window"] += 1
                    continue
                actions = action_dates(primary(factors_key), days, counts)
                permitted = set(allowed_days)
                signals_here = [d for d in cloud.get(code, ()) if d in permitted]
                counts["cloud_dates_missing_quote"] += len(
                    set(signals_here).difference(row[0] for row in bars)
                )
                print(
                    compact(dict(code=code, bars=bars, actions=actions, cloud=signals_here)),
                    file=out,
                )
                date_coverage.update(row[0] for row in bars)
                counts.update(
                    {
                        "bars_written": len(bars),
                        "action_dates_written": len(actions),
                        "cloud_dates_written": len(signals_here),
                    }
                )
                retained[symbol.status] += 1
        audit = {
            "archive_id": main["archive_id"],
            "signals_sha256": signal_entry["sha256"],
            "cutoff": CUTOFF,
            "window_start": START,
            "comparison_start": "2022-01-01",
            "calendar_days": len(days),
            "first_bar": min(date_coverage),
            "last_bar": max(date_coverage),
            "days_with_quotes": len(date_coverage),
            "codes_per_session": dict(sorted(date_coverage.items())),
            "universe": len(universe),
            "universe_by_status": dict(Counter(universe.status)),
            "missing_listing_date": int(universe.list_date.isna().sum()),
            "delisted_missing_delisting_date": int(
                (universe.status.eq("delisted") & universe.delist_date.isna()).sum()
            ),
            "stocks_written": sum(retained.values()),
            "retained_by_status": dict(retained),
            "excluded_stocks_by_reason": dict(excluded),
            "counts": dict(counts),
            "cloud_first_episodes_in_window_before_filters": len(first),
            "historical_security_state_complete": meta["point_in_time_security_state_complete"],
            "authority_certified": meta["authority_certified"],
            "limits": [
                "股票名单为截点回溯快照。通过研究资格的股票存在存续偏差。",
                "档案没有全市场逐日风险警示和退市整理记录。仅有日期证据时剔除，截点简称仅用于截点当天。",
                "原始日线须与研究已核验的逐日区间一致。公开行情与公司行动非交易所认证。",
                "公司行动采用提供商登记的因子实际变动日，遇休市顺延到下一个市场交易日。",
            ],
        }
        (folder / "audit.json").write_text(
            json.dumps(audit, ensure_ascii=False, allow_nan=False, indent=2)
        )
        for name in ["calendar.json", "stock_history.jsonl", "audit.json"]:
            (folder / name).replace(output / name)
    return audit


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    audit = convert(args.archive, args.output)
    print(f"已整理 {audit['stocks_written']} 只股票、{audit['counts']['bars_written']} 根日线。")
