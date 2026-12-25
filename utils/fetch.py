"""行情抓取：只用腾讯与新浪的公开 HTTP 接口，不依赖 akshare。

- 股票池 + 名称 + 市值：腾讯 qt.gtimg.cn 批量行情（按代码段扫描）
- 日线（前复权）：腾讯 fqkline（web.ifzq / proxy.finance / ifzq 三个入口轮询，带节流）
- 行业：新浪「新浪行业」板块及其成分
任何接口失败都返回空结果，由调用方决定保留旧数据；绝不生成假行情。
"""

from __future__ import annotations

import logging
import os
import time
from collections.abc import Sequence
from datetime import date

import pandas as pd
import requests

logger = logging.getLogger(__name__)

_UA = {
    "User-Agent": "Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36",
    "Referer": "https://gu.qq.com/",
}
# 腾讯 K 线有多个入口，主域名对海外 IP 连发几百次后会被 WAF 拦成 501；逐个尝试
_KLINE_HOSTS = (
    "https://web.ifzq.gtimg.cn/appstock/app/fqkline/get",
    "https://proxy.finance.qq.com/ifzqgtimg/appstock/app/newfqkline/get",
    "https://ifzq.gtimg.cn/appstock/app/fqkline/get",
)
# 每次 K 线请求后的节流（秒）；单线程约 4 次/秒，避免触发封禁
_THROTTLE = float(os.environ.get("QUANT_FETCH_THROTTLE", "0.25"))
_EXCLUDE = ("债", "基", "ETF", "LOF", "理财", "信托", "B股", "指数", "退")

# 沪深 A 股代码段（闭区间，含科创、创业板；不含北交所；保持沪先深后）
_CODE_RANGES = (
    (600000, 609999),
    (688000, 689999),
    (0, 9999),
    (300000, 309999),
)


def _expand_code_ranges(ranges: Sequence[tuple[int, int]] = _CODE_RANGES) -> list[str]:
    """按首次出现顺序展开闭区间代码段并去重，不重排区间先后次序。"""
    return [
        str(n).zfill(6)
        for n in dict.fromkeys(n for lo, hi in ranges for n in range(lo, hi + 1))
    ]


def _market(code: str) -> str:
    return ("sh" if code.startswith(("6", "8")) else "sz") + code


def _parse_cap(raw: str) -> float:
    """腾讯市值字段单位为亿，转成元；解析失败返回 0."""
    try:
        return float(str(raw).strip().rstrip("亿")) * 1e8
    except ValueError:
        return 0.0


_RETRYABLE_HTTP_STATUSES = frozenset({408, 429})
_NON_RETRYABLE_REQUEST_ERRORS = (
    requests.exceptions.URLRequired,
    requests.exceptions.MissingSchema,
    requests.exceptions.InvalidSchema,
    requests.exceptions.InvalidURL,
    requests.exceptions.InvalidHeader,
    requests.exceptions.TooManyRedirects,
)


def _is_retryable_request_error(exc: requests.RequestException) -> bool:
    if isinstance(exc, _NON_RETRYABLE_REQUEST_ERRORS):
        return False
    if isinstance(exc, requests.HTTPError):
        resp = exc.response
        return resp is not None and (
            resp.status_code in _RETRYABLE_HTTP_STATUSES or resp.status_code >= 500
        )
    return True


def _fetch_universe_batch(batch: str, *, retries: int = 2, retry_delay: float = 0.05) -> str:
    """请求单批腾讯行情文本；仅对瞬态网络或可重试状态原位重试，永久错误与非网络异常直接抛出。"""
    attempts = max(1, retries + 1)
    for attempt in range(attempts):
        try:
            resp = requests.get(f"https://qt.gtimg.cn/q={batch}", headers=_UA, timeout=30)
            resp.raise_for_status()
            return resp.text
        except requests.RequestException as exc:
            if attempt == attempts - 1 or not _is_retryable_request_error(exc):
                raise
            if retry_delay > 0:
                time.sleep(retry_delay * (attempt + 1))
    raise RuntimeError("unreachable")


def fetch_universe(sleep: float = 0.05, *, retries: int = 2) -> tuple[dict, dict]:
    """扫描全部代码段，返回 ({code: name}, {code: {circ_mv, total_mv}})."""
    codes = _expand_code_ranges(_CODE_RANGES)
    names: dict[str, str] = {}
    caps: dict[str, dict] = {}
    for i in range(0, len(codes), 100):
        batch = ",".join(_market(c) for c in codes[i : i + 100])
        try:
            text = _fetch_universe_batch(batch, retries=retries, retry_delay=sleep)
        except Exception as exc:
            logger.warning("腾讯行情批次 %d 失败: %s", i, exc)
            continue
        for line in text.split(";"):
            if "v_" not in line or "~" not in line:
                continue
            parts = line.split("~")
            if len(parts) < 46:
                continue
            code = line.split("v_", 1)[1].split("=", 1)[0][2:]
            name = parts[1].strip()
            if not name or any(k in name for k in _EXCLUDE):
                continue
            names[code] = name
            circ, total = _parse_cap(parts[44]), _parse_cap(parts[45])
            if total > 0:
                caps[code] = {"circ_mv": circ or total, "total_mv": total}
        time.sleep(sleep)
    return names, caps


def _kline_get(param: str) -> object:
    """按入口顺序请求；返回 JSON，全部失败抛出最后一个异常."""
    last: Exception = RuntimeError("no_kline_host")
    for base in _KLINE_HOSTS:
        try:
            resp = requests.get(f"{base}?param={param}", headers=_UA, timeout=15)
            if resp.status_code != 200:
                raise RuntimeError(f"http_{resp.status_code}")
            return resp.json()
        except Exception as exc:
            last = exc
        finally:
            time.sleep(_THROTTLE)
    raise last


def _parse_klines(payload: object, market_code: str) -> list:
    data = payload.get("data", {}) if isinstance(payload, dict) else {}
    if isinstance(data, dict):
        stock = data.get(market_code, {})
        if isinstance(stock, dict):
            # 没有除权记录的股票可能只返回 day。明确返回了空复权序列时不可改用原价。
            return stock.get("qfqday", stock.get("day")) or []
    return []


def _records(klines: list) -> pd.DataFrame:
    rows = [
        {
            "date": str(k[0]),
            "open": float(k[1]),
            "close": float(k[2]),
            "high": float(k[3]),
            "low": float(k[4]),
            "volume": int(float(k[5])),
        }
        for k in klines
        if isinstance(k, list) and len(k) >= 6
    ]
    df = pd.DataFrame(rows)
    if not df.empty:
        df["date"] = pd.to_datetime(df["date"])
    return df


def _closed_page(code: str, end: date, size: int) -> pd.DataFrame:
    symbol = _market(code)
    payload = _kline_get(f"{symbol},day,,{end},{size},qfq")
    page = _records(_parse_klines(payload, symbol))
    if page.empty:
        return page
    page = page.loc[page.date <= pd.Timestamp(end)].sort_values("date")
    if page.date.duplicated().any() or page.isna().any().any():
        raise ValueError("日线有重复或空值")
    return page


def _changed(prior: pd.DataFrame, recent: pd.DataFrame) -> bool:
    """除权会改写重叠区间的旧价格。不能仅凭最新一根 K 线判断。"""
    prices = ["open", "high", "low", "close"]
    shared = prior.merge(recent, on="date", suffixes=("_old", ""))
    return shared.empty or any((shared[c + "_old"] != shared[c]).any() for c in prices)


def fetch_closed_bars(
    code: str, prior: pd.DataFrame, *, through: date, years: int, full: bool
) -> pd.DataFrame:
    """先在内存核对前复权口径和日期覆盖，再交给更新器一次合并。"""
    try:
        start = (
            pd.Timestamp(through) - pd.DateOffset(years=years) if prior.empty else prior.date.min()
        )
        full = full or prior.empty
        page = _closed_page(code, through, 800 if full else 200)
        if page.empty:
            return page
        if not full:
            full = _changed(prior, page)
        pages = [page]
        # 分页上限由接口决定。两页保留一个共同交易日，防止不同复权口径拼接。
        while full and page.date.min() > start:
            if prior.empty and len(page) < 640:
                break  # 首次入库，上市时间短
            edge = page.iloc[0]
            older = _closed_page(code, edge.date.date(), 800)
            if older.empty or older.date.min() >= edge.date:
                if prior.empty:
                    break
                raise ValueError("无法回溯至旧日线起点")
            if older.date.max() != edge.date or _changed(page.iloc[:1], older):
                raise ValueError("前复权分页衔接不一致")
            pages.append(older.iloc[:-1])
            page = older
        result = pd.concat(pages, ignore_index=True)
        result = result.loc[result.date >= start]
        if not prior.empty:
            required = prior if full else prior.loc[prior.date >= result.date.min()]
            if result.empty or not required.date.isin(result.date).all():
                raise ValueError("返回的历史日线缺少已知交易日")
        return result
    except Exception as exc:
        logger.warning("前复权日线 %s 截至 %s 核对失败，保留旧记录: %s", code, through, exc)
        return pd.DataFrame()


_SINA_HQ = "http://vip.stock.finance.sina.com.cn/quotes_service/api/json_v2.php/Market_Center."


def _sina_get(method: str, headers: dict, **params) -> object:
    """新浪行情中心接口；海外机器偶尔被限流，重试两次，仍失败抛出。"""
    for attempt in range(3):
        try:
            return requests.get(
                _SINA_HQ + method, params=params, headers=headers, timeout=20
            ).json()
        except Exception:
            if attempt == 2:
                raise
            time.sleep(1 + attempt * 2)


def _sw1_nodes(tree: object) -> dict[str, str]:
    """从新浪节点树里找出申万一级行业：{sw1_xxxxxx: 行业名}。"""
    found: dict[str, str] = {}
    if isinstance(tree, list):
        if len(tree) >= 3 and isinstance(tree[0], str) and str(tree[2]).startswith("sw1_"):
            found[tree[2]] = tree[0]
        for child in tree:
            found.update(_sw1_nodes(child))
    return found


def fetch_industries(sleep: float = 0.05) -> dict:
    """申万一级行业 → {code: 行业}（含科创板、创业板、北交所），约 75 次请求。失败返回空 dict."""
    headers = {**_UA, "Referer": "https://finance.sina.com.cn/"}
    try:
        nodes = _sw1_nodes(_sina_get("getHQNodes", headers))
    except Exception as exc:
        logger.warning("新浪行业列表失败: %s", exc)
        return {}
    mapping: dict[str, str] = {}
    for node, industry in nodes.items():
        for page in range(1, 50):
            try:
                rows = (
                    _sina_get(
                        "getHQNodeData",
                        headers,
                        page=page,
                        num=100,
                        sort="symbol",
                        asc=1,
                        node=node,
                    )
                    or []
                )
            except Exception as exc:
                logger.warning("申万行业 %s 第 %d 页失败: %s", industry, page, exc)
                break
            for row in rows:
                code = str(row.get("code", "")).zfill(6)
                if code.isdigit():
                    mapping[code] = industry
            if len(rows) < 100:
                break
            time.sleep(sleep)
    return mapping
