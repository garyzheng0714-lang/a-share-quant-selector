"""K 线接口数据：日线（KDJ、知行白线/黄线、生命线 MA13）与周线（MA5/10/20/60）。"""

from __future__ import annotations

import math

import pandas as pd

from strategy.factor_lib import FactorContext


def _num(value, digits: int = 2):
    try:
        v = float(value)
    except (TypeError, ValueError):
        return None
    return None if math.isnan(v) else round(v, digits)


def _round_series(series: pd.Series, digits: int = 2) -> list[float | None]:
    arr = pd.to_numeric(series, errors="coerce").to_numpy(dtype=float, copy=False)
    return [None if math.isnan(v) else round(float(v), digits) for v in arr]


def _volumes(series: pd.Series) -> list[int]:
    return [0 if pd.isna(v) or not v else int(v) for v in series.to_numpy(copy=False)]


def build_kline(frame: pd.DataFrame, period: str) -> dict:
    """frame 为存储顺序（最新在前）；返回 {as_of, week_end, current_week_partial, data}."""
    df = frame.iloc[::-1].reset_index(drop=True)
    if not pd.api.types.is_datetime64_any_dtype(df["date"]):
        df["date"] = pd.to_datetime(df["date"], errors="coerce")
    if df["date"].isna().any():
        df = df.dropna(subset=["date"])
    as_of = df["date"].max()
    if period == "weekly":
        weekly = (
            df.resample("W-FRI", on="date")
            .agg(
                open=("open", "first"),
                high=("high", "max"),
                low=("low", "min"),
                close=("close", "last"),
                volume=("volume", "sum"),
            )
            .dropna(subset=["open"])
        )
        close = weekly["close"].astype(float)
        extras = [close.rolling(n).mean() for n in (5, 10, 20, 60)]
        extras.append(close.ewm(span=10, adjust=False).mean().ewm(span=10, adjust=False).mean())
        extras.append(sum(close.rolling(n).mean() for n in (14, 28, 57, 114)) / 4)
        week_end = weekly.index[-1] if not weekly.empty else None
        dates = weekly.index.strftime("%Y-%m-%d").tolist()
        cols = [
            dates,
            _round_series(weekly["open"]),
            _round_series(weekly["close"]),
            _round_series(weekly["low"]),
            _round_series(weekly["high"]),
            _volumes(weekly["volume"]),
            *(_round_series(series) for series in extras),
        ]
        data = [list(row) for row in zip(*cols)]
        return {
            "as_of": as_of.strftime("%Y-%m-%d"),
            "week_end": week_end.strftime("%Y-%m-%d") if week_end is not None else None,
            "current_week_partial": bool(
                week_end is not None and as_of.normalize() < week_end.normalize()
            ),
            "data": data,
        }

    ctx = FactorContext(df)
    k, d, j = ctx.kdj()
    white, yellow, lifeline = ctx.white_line(), ctx.yellow_line(), ctx.ma(13)
    dates = df["date"].dt.strftime("%Y-%m-%d").tolist()
    cols = [
        dates,
        _round_series(df["open"]),
        _round_series(df["close"]),
        _round_series(df["low"]),
        _round_series(df["high"]),
        _volumes(df["volume"]),
        _round_series(k),
        _round_series(d),
        _round_series(j),
        _round_series(white),
        _round_series(yellow),
        _round_series(lifeline),
    ]
    data = [list(row) for row in zip(*cols)]
    return {
        "as_of": as_of.strftime("%Y-%m-%d"),
        "week_end": None,
        "current_week_partial": False,
        "data": data,
    }
