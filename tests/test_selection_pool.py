import json

import pytest

from utils.selection_pool import prepare_published_pool


def test_rebuild_old_publication_only_with_complete_profiles(tmp_path):
    stocks = tmp_path / "stock"
    stocks.mkdir()
    (tmp_path / "stats.json").write_text('{"stock_count": 4}')
    output = tmp_path / "selection-pool.json"
    for code, name in [("600001", "普通股"), ("600002", "ST样本"), ("600003", "*ST样本")]:
        (stocks / f"{code}.json").write_text(json.dumps({"profile": {"code": code, "name": name}}))
    with pytest.raises(ValueError, match="缺少已发布"):
        prepare_published_pool(tmp_path)
    assert not output.exists()
    (stocks / "600004.json").write_text('{"profile":{"code":"600004","name":"退市样本"}}')
    prepare_published_pool(tmp_path)
    assert json.loads(output.read_bytes()) == ["600001"]
    output.write_text('["600000"]')
    prepare_published_pool(tmp_path)
    assert json.loads(output.read_bytes()) == ["600000"]
