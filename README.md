# QSelect · A 股因子选股

盘后抓全市场日线，用 29 个通达信口径的因子逐只匹配。网页上点因子就出股票，点股票看 K 线。全市场扫描峰值内存约 100 MB。

研究工具，不构成投资建议。

选股页默认显示顺势回调。收盘价低于 5 个交易日前、20 日均线高于 60 日均线且通过流动性等基础筛选的股票全部列出，按形态分排序，数量随当天行情变化。市场宽度和指南针活跃市值只供核对，不改变候选名单。形态分不代表盈利概率。

日线按分求和。近 20 日收盘价总和的 3 倍必须严格大于近 60 日总和，等于时排除。市场宽度只计收盘价的 60 倍严格大于近 60 日总和的股票。活跃市值按原表的四位小数核对，等于 20 日均线时也不算站上。页面显示的舍入值都不参与比较。

静态导出时可用 `--active-csv` 指定含 `date,close` 的活跃市值日线，日期按升序排列。缺失部分可在网页上手动核对，刷新即清空。历史对照只统计信号日前已平仓、满足市场条件和四日观察期的相似样本，不限制每日名次。

云阶另有独立的历史研究和盘后跟踪。两种概率模型用已结算的云阶信号学习，同时跟踪全股票池的超跌收回。每次盘后发布都保存当时的判断，后续行情结算五日胜率和扣费收益。[盘后研究进展](https://github.com/garyzheng0714-lang/a-share-quant-selector/actions/workflows/cloud-study.yml)　[研究口径与复算方法](research/cloud_stair/protocol.md)

线上：https://garyzheng0714-lang.github.io/a-share-quant-selector/ （GitHub Pages，没有服务器）。

## 组成

| 文件 | 作用 |
|---|---|
| `updater.py` | 盘后更新：腾讯接口抓日线（前复权）、股票池与市值，新浪的申万一级行业；然后全因子扫描写缓存 |
| `export_static.py` | 把 `data/` 导出成网页直接读的静态 JSON（因子清单、每日命中、个股 K 线） |
| `strategy/factors/` | 29 个因子（B1 系 / 知行系 / 动量系 / 三度系 / 生命线系）与常用组合 `PRESETS` |
| `strategy/factor_lib.py`, `strategy/tdx.py` | 单股指标缓存与通达信基础函数 |
| `utils/store.py` | CSV + JSON 存储；`utils/fetch.py` 抓取；`utils/scan.py` 扫描；`utils/kline.py` K 线 |
| `frontend/` | React 和 Fluid Functionalism。用 `/select` 筛选股票，在 `/stock/:code` 查看 K 线和策略命中日 |

数据目录 `data/`（环境变量 `QUANT_DATA_DIR`）：`{前两位}/{code}.csv` 日线、`stock_names.json`、`stock_industry.json`、`stock_market_cap.json`、`factor_cache/{date}.json`。

因子口径见各 `strategy/factors/*_family.py` 的 docstring；「神机信号」是从公众号截图反推的，来源与参数见 `docs/architecture.md`。

## 本地运行

```bash
pip install -r requirements.txt
python updater.py --init --years 3   # 首次入库，约 6000 只，十几分钟
python updater.py                    # 之后每次：增量更新 + 扫描
python export_static.py --out frontend/public/d
cd frontend && npm ci && npm run dev # http://localhost:3000
```

## 部署

`.github/workflows/site.yml`，全在 GitHub 上跑，公开仓库免费、不用任何密钥：

- 每个工作日北京时间 15:40：抓行情 → 扫描 → 导出 → 连同网页发布到 GitHub Pages（约 20 分钟）。
- 推 `main` 后通过 CI，发布任务会先核对旧缓存，已核对的股票直接用缓存重扫。首次修复和以后发现复权变化时，都追溯到已有的第一条日线。任一分页不一致或缺失原有日期，保留这只股票原来的完整记录，下次再试。
- 扫描和网页只使用已收盘的日线。按北京时间 15:35 划分，之前最多使用前一天的数据，休市日不补造日线。日常更新检查最近 200 根日线与旧记录的重叠部分。
- 行情数据存在 Actions 缓存（`quant-data-*`，只留最新一份）；缓存丢了会自动从头抓 3 年，约 40 分钟。
- 「且 / 或」组合和连命中天数在浏览器里算（`frontend/src/lib/compose.ts`），口径与扫描缓存一致。

## 验证

```bash
python -m pytest -q
node --experimental-strip-types --test frontend/tests/market.test.mjs
cd frontend && npm run lint && npm run build
```
