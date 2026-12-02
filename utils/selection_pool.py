"""扫描、发布和研究共同使用的股票池。"""

from __future__ import annotations

import argparse
import json
from collections.abc import Iterable, Mapping
from pathlib import Path


def tradable(name: str) -> bool:
    return not (name.startswith(("ST", "*ST")) or "退" in name)


def selection_pool(codes: Iterable[str], names: Mapping[str, str]) -> list[str]:
    return [code for code in codes if tradable(names.get(code, ""))]


def prepare_published_pool(site: Path) -> None:
    """早期发布包从当次公开的全部个股简介还原，只写入已解包的本地副本。"""
    target = site / "selection-pool.json"
    if target.exists():
        return
    count = json.loads((site / "stats.json").read_bytes())["stock_count"]
    names = {}
    for path in (site / "stock").glob("*.json"):
        profile = json.loads(path.read_bytes())["profile"]
        code, name = profile["code"], profile["name"]
        if code != path.stem or not isinstance(name, str):
            raise ValueError(f"发布的个股简介不一致 {path.name}")
        names[code] = name
    if not names or len(names) != count:
        raise ValueError(f"缺少已发布的个股简介，预期 {count} 只，读到 {len(names)} 只")
    temporary = target.with_suffix(".tmp")
    temporary.write_text(json.dumps(selection_pool(sorted(names), names)), encoding="utf-8")
    temporary.replace(target)


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=prepare_published_pool.__doc__)
    parser.add_argument("site", type=Path)
    prepare_published_pool(parser.parse_args().site)
