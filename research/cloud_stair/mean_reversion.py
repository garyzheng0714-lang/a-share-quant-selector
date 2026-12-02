"""Test whether the exit price actually moved closer to the signal day's fixed 20-bar mean."""

import argparse
import json
from pathlib import Path

import numpy as np
import pandas as pd

from .archive import verify_file


def diagnose(folder, output):
    manifest = json.loads((folder / "manifest.json").read_text())
    signals = (
        pd.read_parquet(
            verify_file(folder, manifest["files"]["signals"]),
            columns=[
                "signal_id",
                "exchange",
                "code",
                "peak_date",
                "signal_date",
                "raw_signal_close",
                "close_shape",
            ],
        )
        .sort_values("signal_date")
        .drop_duplicates(["code", "peak_date"])
    )
    outcomes = pd.read_parquet(
        verify_file(folder, manifest["files"]["outcomes"]),
        columns=[
            "signal_id",
            "horizon_sessions",
            "execution_status",
            "return_label_mature",
            "exit_date",
            "exit_price",
            "net_return_pct",
            "corporate_action_events_crossed_count",
            "outcome_known_at",
        ],
    )
    valid = outcomes.loc[
        outcomes.horizon_sessions.eq(5)
        & outcomes.execution_status.eq("filled_round_trip")
        & outcomes.return_label_mature.eq(True)
        & outcomes.corporate_action_events_crossed_count.eq(0)
        & outcomes.outcome_known_at.le(manifest["cutoff"])
    ]
    samples = signals.loc[signals.signal_date.ge("2022-01-01")].merge(
        valid, on="signal_id", validate="one_to_one"
    )
    observations = []
    for (exchange, code), group in samples.groupby(["exchange", "code"]):
        path = folder.parents[1] / "canonical/daily-v6" / exchange / f"{code}.parquet"
        frame = (
            pd.read_parquet(path, columns=["date", "open", "close"])
            .sort_values("date")
            .set_index("date")
        )
        if not frame.index.is_unique:
            raise ValueError(f"价格日期重复 {code}")
        for row in group.itertuples():
            if row.signal_date not in frame.index or row.exit_date not in frame.index:
                continue
            i = frame.index.get_loc(row.signal_date)
            if i < 19:
                continue
            close = frame.close.iloc[i - 19 : i + 1].to_numpy()
            shape = np.asarray(row.close_shape[-20:])
            # The archived fingerprint is standardized log price. Check the entire path
            # before using its raw arithmetic mean as the fixed price target.
            if (
                len(shape) != 20
                or not np.isfinite(close).all()
                or min(close) <= 0
                or shape.std() == 0
            ):
                continue
            log_price = np.log(close)
            if log_price.std() == 0 or not np.allclose(
                (log_price - log_price.mean()) / log_price.std(),
                (shape - shape.mean()) / shape.std(),
                atol=1e-5,
            ):
                continue
            if not (
                np.isclose(close[-1], row.raw_signal_close, atol=0.005)
                and np.isclose(frame.at[row.exit_date, "open"], row.exit_price, atol=0.005)
            ):
                continue
            mean = close.mean()
            offset = (close[-1] / mean - 1) * 100
            exit_offset = (row.exit_price / mean - 1) * 100
            observations.append((offset, abs(exit_offset) < abs(offset) - 1e-8, row.net_return_pct))
    df = pd.DataFrame(observations, columns=["signal_offset", "closer", "net"])
    if df.empty:
        raise ValueError("没有可交叉核对的形态")
    groups = {
        "全部": df,
        "信号价高于均价": df[df.signal_offset > 0],
        "信号价低于或等于均价": df[df.signal_offset <= 0],
        "退出时更靠近原均价": df[df.closer],
        "退出时未更靠近原均价": df[~df.closer],
    }
    report = {"eligible": len(samples), "verified": len(df), "groups": {}}
    for name, group in groups.items():
        report["groups"][name] = {
            "count": len(group),
            "wins": int(group.net.gt(0).sum()),
            "closer": int(group.closer.sum()),
            "median_signal_offset_pct": group.signal_offset.median() if len(group) else None,
            "mean_net_pct": group.net.mean() if len(group) else None,
        }
    output.write_text(json.dumps(report, ensure_ascii=False, indent=2, allow_nan=False))


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("archive", type=Path)
    parser.add_argument("output", type=Path)
    args = parser.parse_args()
    diagnose(args.archive, args.output)
