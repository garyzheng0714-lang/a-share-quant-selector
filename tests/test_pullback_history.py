"""相似信号只使用同口径、评分日之前已经平仓的样本。"""

import json
from types import SimpleNamespace

import numpy as np
import pytest

from research.cloud_stair.pullback_history import _matched_trades, attach_history


def score_on(day, parts=(35, 17, 18, 16)):
    score = {"parts": list(parts)}
    return {day: {"picks": [{"pullback_score": score}]}}, score


def test_cutoff_component_edges_and_nonpositive_returns(tmp_path):
    archive = tmp_path / "history.json"
    rows = [
        [20230101, 20230102, 31000, 19000, 16000, 18000, 20000000],
        [20230101, 20230103, 35000, 17000, 18000, 16000, -30000000],
        [20230102, 20230104, 35000, 17000, 18000, 16000, 0],
        [20230101, 20230102, 30999, 17000, 18000, 16000, 80000000],
        [20230101, 20230102, 35000, 14999, 18000, 16000, 80000000],
        [20230102, 20230105, 35000, 17000, 18000, 16000, 80000000],
        [20230102, 20230106, 35000, 17000, 18000, 16000, 80000000],
    ]
    archive.write_text(json.dumps({"through": "2023-01-04", "rows": rows}))
    reports, score = score_on("2023-01-09")
    attach_history(reports, archive)
    assert score["history"] == {
        "count": 3,
        "days": 2,
        "wins": 1,
        "as_of": "2023-01-04",
        "mean_pct": pytest.approx(-1 / 3, abs=1e-6),
        "worst_pct": -3,
    }
    reports, score = score_on("2023-01-03")
    attach_history(reports, archive)
    assert score["history"] == {
        "count": 1,
        "days": 1,
        "wins": 1,
        "as_of": "2023-01-02",
        "mean_pct": 2,
        "worst_pct": 0,
    }
    reports, score = score_on("2023-01-02")
    attach_history(reports, archive)
    assert score["history"]["count"] == 0
    assert score["history"]["mean_pct"] is None
    assert score["history"]["worst_pct"] is None


def test_reference_matches_independent_ledger():
    reports, score = score_on("2026-12-18", (37.911, 18.044, 17.444, 18.967))
    attach_history(reports)
    h = score["history"]
    assert (h["count"], h["wins"], h["days"]) == (73, 46, 51)
    assert h["mean_pct"] == pytest.approx(2.6806)
    assert h["worst_pct"] == pytest.approx(-8.7335646)


def test_replay_excludes_only_verified_ties_and_keeps_trade_identity():
    symbols = ["AA", "BB", "CC"]
    indices = {s: i for i, s in enumerate(symbols)}
    prices = np.full((60, 3), 6.61)
    prices[0, [0, 2]] -= 0.01
    ranked = {0: {"total": 80}, 2: {"total": 70}}
    trades = [SimpleNamespace(股票代码=c, 评分=s) for c, s in zip(symbols, (80, 75, 70), strict=True)]

    def match(records):
        return list(_matched_trades(20261217, ranked, symbols, indices, prices, records))

    assert [trade.股票代码 for _, trade in match(trades)] == ["AA", "CC"]
    with pytest.raises(ValueError, match="缺失或排名"):
        match(trades[:2])
    with pytest.raises(ValueError, match="缺失或排名"):
        match(trades[::-1])
    prices[0, 1] += 0.01
    with pytest.raises(ValueError, match="无法核实"):
        match(trades)
