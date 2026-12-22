"""顺势回调使用当时已知的行情，不让不足的样本冒充有效信号。"""

import json

import numpy as np
import pandas as pd
import pytest

from export_static import active_values, export
from strategy.factors.pullback_family import PullbackBook, rank_pullbacks
from utils.store import Store


def quotes():
    t = np.arange(156)
    price = 10 + 0.04 * t + 0.11 * (-1.0) ** t
    price[-6:] -= np.linspace(0, 0.7, 6)
    close = np.tile(price[:, None], (1, 101))
    hands = np.tile(50000 + 1000 * np.arange(101), (156, 1))
    return close, hands


def test_rank_requires_contiguous_history_and_enough_tradable_stocks():
    close, hands = quotes()
    assert rank_pullbacks(close[:149], hands[:149]) == ({}, None, 0)
    scores, breadth, sample = rank_pullbacks(close, hands)
    assert (list(scores), breadth, sample) == (list(range(101)), 1.0, 101)
    assert scores[0]["parts"][0] == 40
    assert scores[0]["total"] > scores[1]["total"] > scores[2]["total"]
    assert sum(scores[0]["parts"]) == pytest.approx(scores[0]["total"], abs=0.01)
    hands[-100, 0] = 0
    scores, breadth, sample = rank_pullbacks(close, hands)
    assert (list(scores), breadth, sample) == (list(range(1, 101)), 1.0, 100)
    close[-50, 1] = np.nan
    assert rank_pullbacks(close, hands) == ({}, None, 99)


def test_equal_moving_averages_are_not_an_uptrend():
    # 20 日、60 日均价都恰好为 6.61 元。只动第 21 天一分钱，方向必须随之改变。
    cents = np.full((150, 102), 661)
    cents[-20::2] += 4
    cents[-19::2] -= 4
    cents[-21, 0] -= 1
    cents[-21, 1] += 1
    scores, _, count = rank_pullbacks(cents / 100, np.full_like(cents, 100_000))
    assert count == 102
    assert list(scores) == [0]
    assert scores[0]["candidates"] == 1


def test_close_equal_to_ma60_does_not_count_towards_breadth():
    # 收盘 7.77 元。均线与收盘的最小差值是 1/60 分，不能先把均线四舍五入。
    cents = np.full((150, 100), 777)
    cents[-20:-2:2] += 5
    cents[-19:-2:2] -= 5
    cents[-60, :40] -= 1
    cents[-60, 40] += 1
    _, breadth, count = rank_pullbacks(cents / 100, np.full_like(cents, 100_000))
    assert count == 100
    assert breadth == 0.40


def test_picks_and_spark_ignore_later_price_and_missing_lines():
    close, hands = quotes()
    dates = pd.bdate_range("2025-01-01", periods=157).strftime("%Y-%m-%d").tolist()
    book = PullbackBook()
    for k in range(101):
        rows = [
            [d, p, p, p - 0.1, p + 0.1, v, 0, 0, 0, 12, None if k == 4 else 10]
            for d, p, v in zip(dates[:-1], close[:, k], hands[:, k], strict=True)
        ]
        book.add(str(k), rows + [[dates[-1], 88, 88, 88, 88, 1, 0, 0, 0, 33, 11]])
    day = dates[-2]
    report = book.build([day], {}, dict, {day: {"4"}})[day]
    assert report["sessions"] == dates[-22:-1]
    assert report["previous"] == 1
    assert [p["code"] for p in report["picks"]] == [str(i) for i in range(101)]
    assert [p["pullback_score"]["place"] for p in report["picks"]] == list(range(1, 102))
    assert report["lines"] == {str(i): [12, 10] for i in range(101) if i != 4}
    assert book.spark("0", day) == close[-20:, 0].tolist()


@pytest.mark.parametrize("count", [0, 1, 2, 4, 301])
def test_no_quota_or_padding_even_with_tied_scores(count):
    close, hands = quotes()
    close = np.tile(close[:, :1], (1, 310))
    hands = np.tile(hands[:, :1], (1, 310))
    close[-1, count:] = close[-6, count:]
    matches, _, _ = rank_pullbacks(close, hands)
    assert list(matches) == list(range(count))
    assert all(row["candidates"] == count for row in matches.values())


def test_export_keeps_every_rank_without_active_values(tmp_path):
    store = Store(tmp_path / "data")
    close, hands = quotes()
    dates = pd.bdate_range("2025-01-01", periods=len(close))
    day = dates[-1].date().isoformat()
    codes = [f"{i + 1:06}" for i in range(close.shape[1])]
    for i, code in enumerate(codes):
        price = close[:, i]
        store.write_stock(code, pd.DataFrame({
            "date": dates, "open": price, "close": price, "low": price - 0.1,
            "high": price + 0.1, "volume": hands[:, i],
        }))
    cache = store.data_dir / "factor_cache"
    cache.mkdir()
    (cache / f"{day}.json").write_text(json.dumps({"a": {"hits": [], "total_scanned": len(codes)}}))
    target = tmp_path / "site"
    export(store, target)

    def read(name):
        return json.loads((target / name).read_text(encoding="utf-8"))

    assert read("active.json")["values"] == {}
    assert "picks" not in read("pullback.json")[day]
    assert read("hits.json")["hits"][day]["pullback"] == codes
    scan = read(f"scan/{day}.json")
    picks = scan["factors"]["pullback"]["hits"]
    assert [h["code"] for h in picks] == codes
    last = picks[-1]["pullback_score"]
    assert last["place"] == last["candidates"] == len(codes)
    assert last["history"]["as_of"] < day
    assert len(scan["spark"][codes[-1]]) == 20


def test_active_values_never_fill_gaps_or_accept_duplicate_dates(tmp_path):
    source = tmp_path / "active.csv"
    text = "date,close\n2026-11-25,10.01\n2026-11-27,12.56\n"
    source.write_text(text, encoding="utf-8-sig")
    sessions = {"2026-11-26", "2026-11-27", "2026-11-30"}
    assert active_values(source, sessions) == {
        "latest": "2026-11-27",
        "values": {"2026-11-27": 12.56},
    }
    assert active_values(None, sessions)["values"] == {}
    source.write_text(text + "2026-11-27,12.5\n")
    with pytest.raises(ValueError):
        active_values(source, sessions)
