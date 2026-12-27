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


def _rows(bars: pd.DataFrame, dates, indicators) -> list[list]:
    # 逐列转换，保留 Python 的舍入规则。成交量缺失时让 int 报错，不能补零。
    columns = [
        dates,
        *(map(_num, bars[key].tolist()) for key in ("open", "close", "low", "high")),
        map(int, bars["volume"].tolist()),
        *(map(_num, series.tolist()) for series in indicators),
    ]
    return [list(row) for row in zip(*columns, strict=True)]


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
        data = _rows(weekly, weekly.index.strftime("%Y-%m-%d"), extras)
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
    data = _rows(df, df["date"].dt.strftime("%Y-%m-%d"), (k, d, j, white, yellow, lifeline))
    return {
        "as_of": as_of.strftime("%Y-%m-%d"),
        "week_end": None,
        "current_week_partial": False,
        "data": data,
    }
