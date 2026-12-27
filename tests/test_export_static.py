"""export_static：把扫描缓存和日线导出成网页直接读的静态 JSON."""

import json
from datetime import date
from unittest.mock import patch

import pandas as pd
import pytest

import export_static
import strategy.factors as factors
from export_static import export
from utils.store import Store


def _hit(code, j=50.0, date="2026-08-05"):
    return {"code": code, "name": f"N{code}", "date": date, "close": 10.0, "pct_change": 1.0, "J": j, "RSI": 55.0}


def _bars(dates):
    closes = [10.0 + i for i in range(len(dates))][::-1]
    return pd.DataFrame(
        {"date": pd.to_datetime(dates), "open": closes, "close": closes, "high": closes, "low": closes, "volume": 1}
    )


@pytest.fixture
def out(tmp_path, monkeypatch):
    store = Store(tmp_path / "data")
    cache = store.data_dir / "factor_cache"
    cache.mkdir()
    today = {
        "a": {"hits": [_hit("000001", 20), _hit("000002", 30)], "total_scanned": 100},
        "b": {"hits": [_hit("000002", 30)], "total_scanned": 100},
    }
    (cache / "2026-08-05.json").write_text(json.dumps(today), encoding="utf-8")
    prev = {"a": {"hits": [_hit("000002", date="2026-08-04")]}}
    (cache / "2026-08-04.json").write_text(json.dumps(prev), encoding="utf-8")
    store.save_json("stock_names.json", {"000002": "化工股"})
    store.save_json("stock_industry.json", {"000002": "化工"})
    store.save_json("stock_market_cap.json", {"000002": {"circ_mv": 5e9}})
    store.write_stock("000002", _bars(pd.bdate_range(end="2026-08-05", periods=30)))
    monkeypatch.setitem(factors.FACTOR_REGISTRY, "a", {"name": "因子A", "group": "B1", "fn": lambda c: None})
    monkeypatch.setitem(factors.FACTOR_REGISTRY, "b", {"name": "因子B", "group": "B1", "fn": lambda c: None})
    target = tmp_path / "site"
    export(store, target)
    return target


def _read(out, name):
    return json.loads((out / name).read_text(encoding="utf-8"))


def test_index_lists_codes_per_date_and_factor(out):
    index = _read(out, "hits.json")
    assert index["dates"] == ["2026-08-05", "2026-08-04"]
    assert index["hits"]["2026-08-05"] == {"a": ["000001", "000002"], "b": ["000002"]}
    assert index["hits"]["2026-08-04"] == {"a": ["000002"]}


def test_scan_day_decorates_hits_and_carries_spark(out):
    day = _read(out, "scan/2026-08-05.json")
    hit = day["factors"]["a"]["hits"][1]
    assert hit["industry"] == "化工" and hit["cap_yi"] == 50.0
    assert day["factors"]["a"]["total_scanned"] == 100
    assert len(day["spark"]["000002"]) == 20 and day["spark"]["000002"][-1] == 10.0
    assert "000001" not in day["spark"]  # 没有日线就不造走势


def test_factors_count_latest_scan_hits(out):
    meta = {f["key"]: f for f in _read(out, "factors.json")["factors"]}
    assert meta["a"]["today_hits"] == 2 and meta["b"]["today_hits"] == 1
    assert _read(out, "factors.json")["recent_dates"] == ["2026-08-05", "2026-08-04"]


def test_stock_file_has_profile_both_periods_and_signals(out):
    stock = _read(out, "stock/000002.json")
    assert stock["profile"] == {
        "code": "000002", "name": "化工股", "industry": "化工", "cap_yi": 50.0, "latest_date": "2026-08-05"
    }
    assert stock["daily"]["period"] == "daily" and len(stock["daily"]["data"]) == 30
    assert stock["weekly"]["change_label"] == "本周涨跌"
    assert {(s["date"], s["category"]) for s in stock["daily"]["signals"]} == {
        ("2026-08-05", "因子A"), ("2026-08-05", "因子B"), ("2026-08-04", "因子A")
    }
    assert not (out / "stock" / "000001.json").exists()


def test_stats(out):
    assert _read(out, "stats.json") == {"latest_date": "", "scan_date": "2026-08-05", "stock_count": 1}
    assert _read(out, "selection-pool.json") == ["000002"]


def test_history_ends_at_scan_day_and_missing_signals_stay_unavailable(out):
    assert _read(out, "scan/2026-08-04.json")["spark"]["000002"][-1] == 11.0
    assert _read(out, "pullback.json")["2026-08-05"]["breadth"] is None
    assert _read(out, "active.json")["values"] == {}


def test_missing_volume_aborts_instead_of_publishing_a_zero(tmp_path):
    store = Store(tmp_path / "data", through=date(2026, 8, 5))
    frame = _bars(["2026-08-04", "2026-08-05"])
    frame["volume"] = [0, float("nan")]
    store.write_stock("000001", frame)
    target = tmp_path / "site"
    with pytest.raises(ValueError):
        export(store, target)
    assert not (target / "stock/000001.json").exists()


def test_parallel_export_matches_serial_at_threshold(tmp_path, monkeypatch):
    store = Store(tmp_path / "data", through=date(2026, 8, 5))
    frame = _bars(["2026-08-04", "2026-08-05", "2026-08-06"])
    frame["volume"] = [0, 15, 999]
    for code in ("000001", "000002", "000064"):
        store.write_stock(code, frame)
    # 空文件也计入分派阈值，但不生成个股 JSON。
    for i in range(3, 64):
        store.stock_path(f"{i:06}").touch()
    store.save_json("stock_names.json", {"000002": "ST样本"})
    store.save_json("stock_market_cap.json", {"000001": {"circ_mv": 0, "total_mv": 2.5e9}})
    cache = store.data_dir / "factor_cache"
    cache.mkdir()
    hits = [_hit(code) for code in ("000001", "000002", "000064")]
    (cache / "2026-08-05.json").write_text(json.dumps({"a": {"hits": hits}}))

    serial, parallel = tmp_path / "serial", tmp_path / "parallel"
    executor = export_static.ProcessPoolExecutor
    with patch.object(export_static, "ProcessPoolExecutor", wraps=executor) as pool:
        monkeypatch.setenv("QUANT_EXPORT_WORKERS", "1")
        export(store, serial)
        monkeypatch.setenv("QUANT_EXPORT_WORKERS", "2")
        export(store, parallel)
    pool.assert_called_once_with(max_workers=2)

    def files(root):
        return {p.relative_to(root): p.read_bytes() for p in root.rglob("*.json")}

    assert files(parallel) == files(serial)
    assert not (parallel / "stock/000003.json").exists()
    stock = _read(parallel, "stock/000001.json")
    assert stock["profile"]["cap_yi"] == 25.0
    assert [row[5] for row in stock["daily"]["data"]] == [0, 15]
    assert stock["weekly"]["data"][0][5] == 15
    day = _read(parallel, "scan/2026-08-05.json")
    assert day["factors"]["a"]["hits"][0]["cap_yi"] == 25.0
    assert day["spark"] == {"000001": [11.0], "000064": [11.0]}
