"""复权修订要覆盖旧窗口，午间预览、接口异常不能污染正式名单。"""

import json
from datetime import date, datetime, timezone
from unittest.mock import patch

import pandas as pd
import pytest

import updater
from export_static import export
from utils import fetch, scan
from utils.store import Store

CODE = "000001"
DAY = date(2026, 12, 21)


def bars(count=280, end=DAY):
    return pd.DataFrame(
        {
            "date": pd.bdate_range(end=end, periods=count),
            "open": 10.0,
            "high": 11.0,
            "low": 9.0,
            "close": 10.0,
            "volume": 100000,
        }
    )


def source(monkeypatch, prices, *, fail_older=False, ignore_end=False):
    requests = []

    def get(query):
        symbol, _, _, end, size, adjustment = query.split(",")
        assert adjustment == "qfq"
        requests.append((end, int(size)))
        rows = (prices if ignore_end else prices[prices.date <= (end or "2099-01-01")]).tail(
            int(size)
        )
        if fail_older and len(requests) > 1:
            raise TimeoutError
        values = [
            [str(r.date.date()), r.open, r.close, r.high, r.low, r.volume]
            for r in rows.itertuples()
        ]
        return {"data": {symbol: {"qfqday": values}}}

    monkeypatch.setattr(fetch, "_kline_get", get)
    return requests


def update(store, through=DAY, **kwargs):
    store.through = through
    return updater.update_bars(store, [CODE], init=False, years=3, workers=1, **kwargs)


def test_legacy_cache_repairs_60_day_average_and_preserves_all_dates(tmp_path, monkeypatch):
    store = Store(tmp_path)
    fresh = bars(850)
    fresh.loc[fresh.index[-20:], "close"] = 10.05
    mixed = fresh.copy()
    mixed.loc[mixed.index[:-25], "close"] += 0.2
    store.write_stock(CODE, mixed)
    requests = source(monkeypatch, fresh)
    assert update(store)["updated"] == 1
    result = store.read_stock(CODE)
    assert len(result) == len(fresh)
    assert result.close.head(20).mean() > result.close.head(60).mean()
    assert result.close.tolist() == fresh.close.tolist()[::-1]
    requests.clear()
    assert update(store, repair_only=True)["skipped"] == 1
    assert not requests


def test_later_revision_refreshes_older_prices_or_keeps_entire_previous_file(tmp_path, monkeypatch):
    store = Store(tmp_path)
    old = bars(850)
    store.write_stock(CODE, old)
    source(monkeypatch, old)
    assert update(store, through=DAY)["updated"] == 1
    before = store.stock_path(CODE).read_bytes()
    revised = bars(851, "2026-12-22")
    revised.loc[revised.index[:-1], "close"] -= 0.12
    source(monkeypatch, revised, fail_older=True)
    assert update(store, through=date(2026, 12, 22))["failed"] == 1
    assert store.stock_path(CODE).read_bytes() == before
    source(monkeypatch, revised)
    assert update(store, through=date(2026, 12, 22))["updated"] == 1
    assert store.read_stock(CODE).close.tolist() == revised.close.tolist()[::-1]


def test_intraday_cutoff_applies_to_fetch_cached_scan_and_export(tmp_path, monkeypatch):
    store = Store(tmp_path / "quotes")
    fresh = bars(221, "2026-12-22")
    requests = source(monkeypatch, fresh, ignore_end=True)
    assert update(store, through=DAY)["updated"] == 1
    assert requests[0][0] == str(DAY)
    assert store.stock_date(CODE) == str(DAY)
    assert "2026-12-22" not in store.stock_path(CODE).read_text()
    # 旧任务曾在盘中留下日线和缓存。保留原文件，但网页和扫描只能看收盘数据。
    store.write_stock(CODE, fresh)
    cache = scan.cache_dir(store)
    cache.mkdir()
    (cache / "2026-12-22.json").write_text("{}")
    assert scan.scan(store, workers=1)["trade_date"] == str(DAY)
    site = tmp_path / "site"
    export(store, site)
    assert json.loads((site / "hits.json").read_text())["dates"] == [str(DAY)]
    assert json.loads((site / f"stock/{CODE}.json").read_text())["daily"]["as_of"] == str(DAY)
    assert (cache / "2026-12-22.json").exists()


@pytest.mark.parametrize("future", [False, True])
def test_update_keeps_intraday_rows_out_of_price_checks_and_in_the_file(tmp_path, monkeypatch, future):
    store = Store(tmp_path, through=DAY)
    fresh = bars(2)
    extra = bars(1)
    extra["date"] += pd.Timedelta(hours=10)
    if future:
        extra = pd.concat([extra, bars(1, "2026-12-22")])
    store.write_stock(CODE, pd.concat([fresh, extra]))
    fresh["close"] = 10.25
    source(monkeypatch, fresh)

    assert update(store)["updated"] == 1
    assert store.read_stock(CODE).close.tolist() == [10.25, 10.25]
    raw = pd.read_csv(store.stock_path(CODE), parse_dates=["date"])
    retained = raw.loc[raw.date > pd.Timestamp(DAY)]
    assert retained.date.tolist() == sorted(extra.date, reverse=True)
    assert retained.close.eq(10).all()


def test_update_reads_existing_csv_once(tmp_path, monkeypatch):
    store = Store(tmp_path, through=DAY)
    store.write_stock(CODE, bars(2))
    source(monkeypatch, bars(2))
    with patch.object(pd, "read_csv", wraps=pd.read_csv) as read:
        assert update(store)["updated"] == 1
    assert read.call_count == 1


def test_missing_session_preserves_prior_until_repaired(tmp_path, monkeypatch):
    store = Store(tmp_path, through=DAY)
    old = bars()
    store.write_stock(CODE, old)
    before = store.stock_path(CODE).read_bytes()
    source(monkeypatch, old.drop(index=170))
    assert update(store, repair_only=True)["failed"] == 1
    assert store.stock_path(CODE).read_bytes() == before
    source(monkeypatch, old)
    assert update(store, repair_only=True)["updated"] == 1
    requests = source(monkeypatch, bars(281, "2026-12-22"))
    assert update(store, through=date(2026, 12, 22))["updated"] == 1
    assert len(requests) == 1 and requests[0][1] < len(old)
    assert len(store.read_stock(CODE)) == 281


def test_empty_adjusted_series_does_not_import_raw_quotes(tmp_path, monkeypatch):
    store = Store(tmp_path, through=DAY)
    payload = {"qfqday": [], "day": [["2026-12-21", 125, 150, 150, 125, 1000]]}
    monkeypatch.setattr(fetch, "_kline_get", lambda _: {"data": {"sz000001": payload}})
    assert update(store)["failed"] == 1
    assert not store.stock_path(CODE).exists()


def test_shanghai_close_uses_local_day_and_includes_post_close_buffer():
    from utils.store import closed_through

    assert closed_through(datetime(2026, 12, 22, 3, 0, tzinfo=timezone.utc)) == DAY
    assert closed_through(datetime(2026, 12, 22, 7, 0, tzinfo=timezone.utc)) == DAY
    assert closed_through(datetime(2026, 12, 22, 7, 35, tzinfo=timezone.utc)) == date(2026, 12, 22)
