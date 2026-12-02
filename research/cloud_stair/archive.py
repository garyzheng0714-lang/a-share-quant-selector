"""Project the existing private Parquet archive into the research model's event format."""

import argparse
import hashlib
import json
from pathlib import Path

import pandas as pd


def verify_file(folder, entry):
    path = folder / entry["path"]
    with path.open("rb") as fp:
        digest = hashlib.file_digest(fp, "sha256").hexdigest()
    if digest != entry["sha256"]:
        raise ValueError(f"档案校验失败 {path.name}")
    return path


def convert(folder, output):
    manifest = json.loads((folder / "manifest.json").read_text())
    policy = manifest["execution_policy"]
    if (
        manifest["test_mode"]
        or policy["version"] != "a-share-eod-open-open-v7"
        or policy["holding_sessions"] != 5
    ):
        raise ValueError("需要原始五日成交口径的正式研究档案")
    signals = pd.read_parquet(
        verify_file(folder, manifest["files"]["signals"]),
        columns=[
            "signal_id",
            "episode_id",
            "code",
            "signal_date",
            "peak_date",
            "factor_hits_json",
            "factor_evaluation_complete",
            "close_shape",
            "volume_shape",
        ],
    )
    outcomes = pd.read_parquet(
        verify_file(folder, manifest["files"]["outcomes"]),
        columns=[
            "signal_id",
            "horizon_sessions",
            "available",
            "reason",
            "net_return_pct",
            "benchmark_return_pct",
            "return_label_mature",
            "outcome_known_at",
            "censor_known_at",
        ],
    )
    if (
        len(signals) != manifest["signal_count"]
        or len(outcomes) != manifest["outcome_count"]
        or not signals.factor_evaluation_complete.all()
        or signals.duplicated(["code", "signal_date"]).any()
        or signals.groupby(["code", "peak_date"]).ngroups != signals.episode_id.nunique()
        or signals.groupby(["code", "peak_date"]).episode_id.nunique().max() != 1
    ):
        raise ValueError("信号数、形态或因子数据不完整")
    valid = outcomes.available.eq(True) & outcomes.return_label_mature.eq(True)
    completed = outcomes.loc[valid]
    if completed[["outcome_known_at", "net_return_pct"]].isna().any().any():
        raise ValueError("已结算记录缺少日期或收益")
    selected = outcomes.loc[outcomes.horizon_sessions.eq(5)].assign(filled=valid)
    merged = signals.merge(
        selected, on="signal_id", how="outer", validate="one_to_one", indicator=True
    )
    if not merged["_merge"].eq("both").all():
        raise ValueError("五日结果与信号无法逐条对应")
    output.mkdir(parents=True, exist_ok=True)
    with (output / "archive.jsonl").open("w", encoding="utf8") as fp:
        for row in merged.itertuples():
            factors = json.loads(row.factor_hits_json)
            cloud = factors["cloud_stair"]
            filled = row.filled
            known = row.outcome_known_at if filled else row.censor_known_at
            event = {
                "window": {
                    "closes": row.close_shape[-21:].tolist(),
                    "volumes": row.volume_shape[-21:].tolist(),
                },
                "code": row.code,
                "date": row.signal_date,
                "peak": row.peak_date,
                "close": cloud["close"],
                "peak_high": cloud["peak_high"],
                "pct": cloud["pct_change"],
                "wave": cloud["wave_gain_pct"],
                "rsi": cloud["RSI"],
                "oversold": bool({"oversold_b1", "kdj_cross"}.intersection(factors)),
                "status": row.reason,
                "net": row.net_return_pct if filled else None,
                "benchmark": row.benchmark_return_pct
                if filled and pd.notna(row.benchmark_return_pct)
                else None,
                "known": known if pd.notna(known) else None,
            }
            print(json.dumps(event, allow_nan=False, separators=(",", ":")), file=fp)
    horizons = []
    for horizon, group in outcomes.groupby("horizon_sessions"):
        values = completed.loc[completed.horizon_sessions.eq(horizon), "net_return_pct"]
        horizons.append(
            {
                "sessions": int(horizon),
                "signals": len(group),
                "completed": len(values),
                "wins": int(values.gt(0).sum()),
                "mean_net": values.mean(),
                "median_net": values.median(),
                "reasons": group.reason.value_counts().to_dict(),
            }
        )
    audit = {
        "cutoff": manifest["cutoff"],
        "universe": manifest["universe_rows"],
        "stocks": signals.code.nunique(),
        "signal_days": signals.signal_date.nunique(),
        "file_hashes": {k: manifest["files"][k]["sha256"] for k in ("signals", "outcomes")},
        "limits": manifest["release_blockers"],
        "execution": policy,
        "horizons": horizons,
    }
    (output / "archive-audit.json").write_text(
        json.dumps(audit, ensure_ascii=False, indent=2, allow_nan=False)
    )


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    convert(args.archive, args.output)
