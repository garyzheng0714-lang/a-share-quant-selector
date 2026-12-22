"""顺势回调的横截面形态。只对当日合格股票排名，市场条件另行展示。"""

from bisect import bisect_right

import numpy as np
import pandas as pd

from strategy.factor_lib import FactorContext, hit_payload


class PullbackBook:
    """复用网页日 K 的收盘、成交量和知行线，不给缺失交易日补价。"""

    def __init__(self):
        self.histories = {}
        self.sessions = set()

    def add(self, code, daily):
        # 日期为 ISO 字符串，其余列按日 K 文件的位置取值。
        rows = [b for b in daily if (b[5] or 0) > 0 and (b[2] or 0) > 0]
        if not rows:
            return
        days = [r[0] for r in rows]
        self.sessions.update(days)
        values = np.asarray([[r[i] for i in (1, 2, 3, 4, 5, 9, 10)] for r in rows], dtype=float)
        self.histories[code] = days, values

    def spark(self, code, day, count=20):
        """只截取截至扫描日的收盘，避免把之后的走势带回历史页。"""
        if code not in self.histories:
            return []
        days, bars = self.histories[code]
        end = bisect_right(days, day)
        if not end or days[end - 1] != day:
            return []
        return bars[max(0, end - count) : end, 1].tolist()

    def build(self, dates, names, decorate, day_hits):
        sessions = sorted(self.sessions)
        codes = sorted(self.histories)
        positions = {day: i for i, day in enumerate(sessions)}
        closing = np.full((len(sessions), len(codes)), np.nan)
        volume = np.zeros_like(closing)
        for k, code in enumerate(codes):
            days, bars = self.histories[code]
            indices = [positions[d] for d in days]
            closing[indices, k] = bars[:, 1]
            volume[indices, k] = bars[:, 4]
        snapshots = {}
        wanted = {positions[d] for d in dates if d in positions}
        ranks = {
            i: rank_pullbacks(closing[: i + 1], volume[: i + 1])
            for i in wanted | {j - 5 for j in wanted if j >= 5}
        }
        for i in sorted(wanted):
            day = sessions[i]
            ranked, breadth, eligible = ranks[i]
            before = ranks[i - 5][1] if i >= 5 else None
            picks = []
            lines = {}
            for code in day_hits.get(day, set()) | {codes[k] for k in ranked}:
                if code not in self.histories:
                    continue
                days, bars = self.histories[code]
                if day not in days:
                    continue
                white, yellow = bars[days.index(day), -2:]
                if np.isfinite([white, yellow]).all():
                    lines[code] = [white, yellow]
            for place, (k, score) in enumerate(ranked.items(), 1):
                code = codes[k]
                days, bars = self.histories[code]
                data = bars[: days.index(day) + 1, :5]
                frame = pd.DataFrame(data, columns=["open", "close", "low", "high", "volume"])
                hit = hit_payload(
                    FactorContext(frame),
                    {
                        "code": code,
                        "date": day,
                        "name": names.get(code, "未知"),
                        "pullback_score": {**score, "place": place},
                    },
                )
                picks.append(decorate(hit))
            snapshots[day] = {
                "eligible": eligible,
                "breadth": breadth,
                "previous": before,
                "sessions": sessions[max(0, i - 20) : i + 1],
                "picks": picks,
                "lines": lines,
            }
        return snapshots


def ma60_differences(close):
    """返回 20 日均价、收盘价相对 60 日均价的差值，单位为 1/60 分。"""
    # 日线精确到分。交叉相乘，不对均线本身取整，也不让浮点尾差把相等判成高于。
    cents = np.rint(close[-60:] * 100).astype(np.int64)
    sum60 = cents.sum(axis=0)
    return cents[-20:].sum(axis=0) * 3 - sum60, cents[-1] * 60 - sum60


def rank_pullbacks(close, hands):
    """过去 5 天回调、20 日线高于 60 日线，沿用回测的成交额、动量和波动排名。"""
    if len(close) < 150:
        return {}, None, 0
    with np.errstate(invalid="ignore", divide="ignore"):
        returns = close[-20:] / close[-21:-1] - 1
        sigma = returns.std(axis=0, ddof=1)
        amount = (close[-20:] * hands[-20:] * 100).mean(axis=0)
        change = close[-1] / close[-6] - 1
        momentum = close[-6] / close[-66] - 1
    ok = (
        np.isfinite(close[-150:]).all(0)
        & (hands[-150:] > 0).all(0)
        & (amount >= 3e7)
        & (close[-1] >= 3)
        & (close[-1] <= 75)
        & (sigma > 0.004)
        & (sigma < 0.055)
        & (abs(returns[-1]) < 0.088)
    )
    ix = np.flatnonzero(ok)
    if len(ix) < 100:
        return {}, None, len(ix)
    trend, distance = ma60_differences(close[-60:, ix])
    breadth = float((distance > 0).mean())
    cols = np.column_stack((-amount[ix], momentum[ix], -change[ix] / sigma[ix], -sigma[ix]))
    rank = pd.DataFrame(cols).rank(method="average", pct=True).to_numpy()
    score = 2 * rank[:, 0] + rank[:, 1] + rank[:, 2] + rank[:, 3]
    chosen = np.flatnonzero((change[ix] < 0) & (trend > 0))
    ranked = chosen[np.argsort(-score[chosen], kind="stable")]
    # 只换算显示单位，入选与排序始终使用舍入前的原始分数。
    details = {}
    for j in ranked:
        k = int(ix[j])
        details[k] = {
            "total": round(float(score[j] * 20), 2),
            "parts": [round(float(x), 3) for x in rank[j] * [40, 20, 20, 20]],
            "amount": round(float(amount[k] / 10000), 1),
            "momentum": round(float(momentum[k] * 100), 2),
            "pullback": round(float(change[k] * 100), 2),
            "volatility": round(float(sigma[k] * 100), 2),
            "candidates": len(chosen),
        }
    return details, breadth, len(ix)
