"""股票池代码段保序去重、闭区间边界与单批失败重试离线回归测试。"""

from __future__ import annotations

from urllib.parse import urlparse

import pytest
import requests

from utils import fetch

LEGACY_CODE_RANGES = (
    (600000, 609999),
    (601000, 601999),
    (603000, 603999),
    (605000, 605999),
    (688000, 689999),
    (0, 9999),
    (1000, 1999),
    (2000, 2999),
    (3000, 3999),
    (300000, 309999),
)

SAMPLE_STOCKS = {
    "600000": ("浦发银行", 2100.0, 2300.0),
    "601000": ("唐山港", 240.0, 250.0),
    "601001": ("晋控煤业", 220.0, 220.0),
    "603000": ("人民网", 260.0, 260.0),
    "605000": ("威奥股份", 30.0, 30.0),
    "688000": ("科创样本", 120.0, 150.0),
    "000001": ("平安银行", 1900.0, 1900.0),
    "001000": ("深市样本A", 80.0, 90.0),
    "002000": ("深市样本B", 95.0, 100.0),
    "003000": ("华文食品", 60.0, 65.0),
    "300001": ("特锐德", 200.0, 210.0),
    "600001": ("中债ETF", 50.0, 50.0),
}


def _make_response(
    text: str, status_code: int = 200, url: str = "https://qt.gtimg.cn/q="
) -> requests.Response:
    resp = requests.Response()
    resp.status_code = status_code
    resp.url = url
    resp._content = text.encode("utf-8")
    resp.encoding = "utf-8"
    return resp


def _quote_line(symbol: str, name: str, circ_yi: float, total_yi: float) -> str:
    fields = [""] * 47
    fields[1] = name
    fields[44] = f"{circ_yi}"
    fields[45] = f"{total_yi}"
    return f'v_{symbol}="' + "~".join(fields) + '";'


def _batch_payload(symbols: list[str], catalog: dict[str, tuple[str, float, float]]) -> str:
    lines = []
    for symbol in symbols:
        code = symbol[2:]
        if code in catalog:
            name, circ_yi, total_yi = catalog[code]
            lines.append(_quote_line(symbol, name, circ_yi, total_yi))
    return "".join(lines)


def _install_mock_quotes(
    monkeypatch: pytest.MonkeyPatch,
    catalog: dict[str, tuple[str, float, float]],
    *,
    failures_by_first_symbol: dict[str, list[Exception | int]] | None = None,
) -> tuple[list[list[str]], list[float]]:
    requested_batches: list[list[str]] = []
    sleeps: list[float] = []
    plan = {k: list(v) for k, v in (failures_by_first_symbol or {}).items()}

    def fake_get(url: str, *, headers: dict, timeout: int):
        parsed = urlparse(url)
        assert parsed.netloc == "qt.gtimg.cn"
        assert parsed.path.startswith("/q=")
        assert timeout == 30
        raw_q = parsed.path[len("/q=") :]
        symbols = [s for s in raw_q.split(",") if s]
        requested_batches.append(symbols)
        first = symbols[0] if symbols else ""
        if first in plan and plan[first]:
            outcome = plan[first].pop(0)
            if isinstance(outcome, Exception):
                raise outcome
            return _make_response("", status_code=outcome, url=url)
        return _make_response(_batch_payload(symbols, catalog), url=url)

    monkeypatch.setattr(fetch.requests, "get", fake_get)
    monkeypatch.setattr(fetch.time, "sleep", sleeps.append)
    return requested_batches, sleeps


def test_code_ranges_have_no_duplicates_and_preserve_legacy_first_seen_order():
    raw_codes = [str(n).zfill(6) for lo, hi in fetch._CODE_RANGES for n in range(lo, hi + 1)]
    legacy_deduped = list(
        dict.fromkeys(str(n).zfill(6) for lo, hi in LEGACY_CODE_RANGES for n in range(lo, hi + 1))
    )

    assert len(raw_codes) == 32000
    assert len(set(raw_codes)) == len(raw_codes)
    assert raw_codes == legacy_deduped
    # 保持沪先深后，绝不被排序合并翻成深先沪后
    assert raw_codes[0] == "600000"
    assert raw_codes[-1] == "309999"


@pytest.mark.parametrize(
    ("ranges", "expected"),
    [
        # 相接正序 / 相接逆序（逆序不能被排序合并翻转）
        (((1, 3), (4, 6)), ["000001", "000002", "000003", "000004", "000005", "000006"]),
        (((4, 6), (1, 3)), ["000004", "000005", "000006", "000001", "000002", "000003"]),
        # 端点相碰（闭区间，000003 不能漏去重）
        (((1, 3), (3, 5)), ["000001", "000002", "000003", "000004", "000005"]),
        # 嵌套父在前 / 子在前（子在前必须保留首次出现次序）
        (((1, 6), (3, 4)), ["000001", "000002", "000003", "000004", "000005", "000006"]),
        (((3, 4), (1, 6)), ["000003", "000004", "000001", "000002", "000005", "000006"]),
        # 部分交叠正序 / 逆序
        (((1, 4), (3, 6)), ["000001", "000002", "000003", "000004", "000005", "000006"]),
        (((3, 6), (1, 4)), ["000003", "000004", "000005", "000006", "000001", "000002"]),
        # 不相交正序 / 逆序（中间空洞不可误合并）
        (((1, 3), (6, 8)), ["000001", "000002", "000003", "000006", "000007", "000008"]),
        (((6, 8), (1, 3)), ["000006", "000007", "000008", "000001", "000002", "000003"]),
        # 单点闭区间与空区间
        (((5, 5), (5, 3)), ["000005"]),
    ],
)
def test_expand_code_ranges_preserves_first_seen_order_across_closed_interval_topologies(
    ranges, expected
):
    assert fetch._expand_code_ranges(ranges) == expected


def test_fetch_universe_sends_320_unique_batches_with_identical_results_and_order(monkeypatch):
    requested_batches, sleeps = _install_mock_quotes(monkeypatch, SAMPLE_STOCKS)

    names, caps = fetch.fetch_universe(sleep=0)

    assert len(requested_batches) == 320
    assert len(sleeps) == 320
    all_symbols = [sym for batch in requested_batches for sym in batch]
    assert len(all_symbols) == 32000
    assert len(set(all_symbols)) == 32000
    assert all_symbols[0] == "sh600000"
    assert all_symbols[1000] == "sh601000"
    assert all_symbols[-1] == "sz309999"

    # 排除项（中债ETF）不入池；其余 11 只严格保持沪先深后首次出现次序
    expected_order = [
        "600000",
        "601000",
        "601001",
        "603000",
        "605000",
        "688000",
        "000001",
        "001000",
        "002000",
        "003000",
        "300001",
    ]
    assert list(names.keys()) == expected_order
    assert list(caps.keys()) == expected_order
    assert "600001" not in names
    assert caps["601000"] == {"circ_mv": 240e8, "total_mv": 250e8}


def test_fetch_universe_deduplicates_arbitrary_overlapping_ranges_in_first_seen_order(monkeypatch):
    monkeypatch.setattr(fetch, "_CODE_RANGES", ((3, 4), (1, 6), (5, 7)))
    mini_catalog = {
        "000001": ("甲股", 10.0, 10.0),
        "000003": ("丙股", 30.0, 30.0),
        "000005": ("戊股", 50.0, 50.0),
        "000007": ("庚股", 70.0, 70.0),
    }
    requested_batches, _ = _install_mock_quotes(monkeypatch, mini_catalog)

    names, _ = fetch.fetch_universe(sleep=0)

    assert requested_batches == [
        ["sz000003", "sz000004", "sz000001", "sz000002", "sz000005", "sz000006", "sz000007"]
    ]
    assert list(names.keys()) == ["000003", "000001", "000005", "000007"]


def test_fetch_universe_retries_transient_failures_in_place_without_dropping_or_reordering(
    monkeypatch,
):
    # 覆盖三类抖动：原重复区段 sh601000 连续失败两次（第 3 次成功）、
    # 原非重复区段 sh688000 一次网络异常、sz300000 一次 HTTP 502
    requested_batches, sleeps = _install_mock_quotes(
        monkeypatch,
        SAMPLE_STOCKS,
        failures_by_first_symbol={
            "sh601000": [
                requests.Timeout("timeout-1"),
                requests.ConnectionError("conn-2"),
            ],
            "sh688000": [requests.Timeout("timeout-1")],
            "sz300000": [502],
        },
    )

    names, caps = fetch.fetch_universe(sleep=0.05)

    # 320 个基础批次 + 4 次原位重试 = 324 次请求
    assert len(requested_batches) == 324
    # 退避等待：sh601000 两次重试（0.05, 0.10）、sh688000 一次（0.05）、sz300000 一次（0.05）
    assert len(sleeps) == 324
    assert sleeps.count(pytest.approx(0.10)) == 1
    expected_order = [
        "600000",
        "601000",
        "601001",
        "603000",
        "605000",
        "688000",
        "000001",
        "001000",
        "002000",
        "003000",
        "300001",
    ]
    assert list(names.keys()) == expected_order
    assert list(caps.keys()) == expected_order
    # 关键：原重复子区间反例中 601000 曾被挤到末尾，现在原位重试必须保持在第 1 位（索引 1）
    assert list(names.keys()).index("601000") == 1


def test_fetch_universe_skips_only_batch_that_exhausts_all_retries(monkeypatch):
    # sh601000 连续 3 次全部失败：不崩溃、不造假数据，只缺该批，其余批次正常返回
    requested_batches, _ = _install_mock_quotes(
        monkeypatch,
        SAMPLE_STOCKS,
        failures_by_first_symbol={
            "sh601000": [
                requests.Timeout("1"),
                requests.Timeout("2"),
                requests.Timeout("3"),
            ],
        },
    )

    names, caps = fetch.fetch_universe(sleep=0)

    assert len(requested_batches) == 322
    assert "601000" not in names
    assert "601001" not in names
    assert "600000" in names
    assert "688000" in names
    assert "300001" in names
    assert "601000" not in caps


@pytest.mark.parametrize("status_code", [400, 401, 403, 404])
def test_fetch_universe_batch_does_not_retry_permanent_http_4xx_errors(monkeypatch, status_code):
    attempts = 0
    sleeps: list[float] = []

    def fake_get(url: str, *, headers: dict, timeout: int) -> requests.Response:
        nonlocal attempts
        attempts += 1
        return _make_response("denied", status_code=status_code, url=url)

    monkeypatch.setattr(fetch.requests, "get", fake_get)
    monkeypatch.setattr(fetch.time, "sleep", sleeps.append)

    with pytest.raises(requests.HTTPError) as exc_info:
        fetch._fetch_universe_batch("sh600000", retries=2, retry_delay=0.05)

    assert exc_info.value.response is not None
    assert exc_info.value.response.status_code == status_code
    assert attempts == 1
    assert sleeps == []


@pytest.mark.parametrize("status_code", [408, 429, 500, 502, 503])
def test_fetch_universe_batch_retries_transient_http_statuses(monkeypatch, status_code):
    attempts = 0
    sleeps: list[float] = []

    def fake_get(url: str, *, headers: dict, timeout: int) -> requests.Response:
        nonlocal attempts
        attempts += 1
        if attempts == 1:
            return _make_response("busy", status_code=status_code, url=url)
        return _make_response("ok", status_code=200, url=url)

    monkeypatch.setattr(fetch.requests, "get", fake_get)
    monkeypatch.setattr(fetch.time, "sleep", sleeps.append)

    assert fetch._fetch_universe_batch("sh600000", retries=2, retry_delay=0.05) == "ok"
    assert attempts == 2
    assert sleeps == [pytest.approx(0.05)]


@pytest.mark.parametrize(
    "error",
    [
        ValueError("bad-value"),
        TypeError("bad-type"),
        RuntimeError("unexpected-bug"),
        KeyError("missing-key"),
        requests.exceptions.InvalidURL("bad-url"),
        requests.exceptions.MissingSchema("no-schema"),
    ],
)
def test_fetch_universe_batch_does_not_retry_non_network_or_config_exceptions(monkeypatch, error):
    attempts = 0
    sleeps: list[float] = []

    def fake_get(url: str, *, headers: dict, timeout: int) -> requests.Response:
        nonlocal attempts
        attempts += 1
        raise error

    monkeypatch.setattr(fetch.requests, "get", fake_get)
    monkeypatch.setattr(fetch.time, "sleep", sleeps.append)

    with pytest.raises(type(error)):
        fetch._fetch_universe_batch("sh600000", retries=2, retry_delay=0.05)

    assert attempts == 1
    assert sleeps == []


def test_fetch_universe_skips_permanent_4xx_and_non_network_batches_without_retrying(monkeypatch):
    requested_batches, sleeps = _install_mock_quotes(
        monkeypatch,
        SAMPLE_STOCKS,
        failures_by_first_symbol={
            "sh601000": [403, 200],
            "sh603000": [404, 200],
            "sh688000": [RuntimeError("unexpected-bug"), 200],
        },
    )

    names, _ = fetch.fetch_universe(sleep=0.05, retries=2)

    assert len(requested_batches) == 320
    assert len(sleeps) == 317
    assert "601000" not in names
    assert "603000" not in names
    assert "688000" not in names
    assert "600000" in names
    assert "300001" in names
