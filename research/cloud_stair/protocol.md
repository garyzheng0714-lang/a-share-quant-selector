# 云阶研究口径

研究工具，不构成投资建议。

主检验沿用原报表的五日口径。收盘出现信号，下一交易日开盘计入，满五个交易日后按开盘价退出。完成且扣除费用后收益严格大于零算赢。另列未完成原因、平均收益、中位数、最差十分之一的分界和同期指数。胜率指已完成样本，占全部候选的比例单列。

同一只股票、同一个前峰只用第一次信号，先去重再看能否进出。原始频次单独核对。历史固定费率和滑点来自原档案，未还原几十年间每次费率变化。退市、风险警示、停牌和复权资料存在缺口。

## 锁定的比较

全部云阶作为对照。候选仅使用亮灯当天已经知道的条件。

- 当日收平或下跌。
- 收盘仍在前峰或以下。
- 第一波从低点到峰顶涨幅不超过 45%。
- 六日相对强弱指标不超过 60。
- 当日收平或下跌，同时收盘仍在前峰或以下。
- 当日上涨，同时收盘站上前峰。
- 同日也触发工具原有的超卖反弹组合。

1993 至 2014 年用来选一条规则。至少需要 150 个已完成形态、60 个不同信号日、24 个有结果的月份，覆盖至少 5% 的已完成云阶形态，且平均扣费收益为正。按信号月份分组，用逐月剔除法估算胜率的 95% 区间，选下界最高的一条，全部云阶也可入选。没有达标规则时保留全部云阶。

选定后冻结。2015 至 2018 年、2019 至 2021 年分别检验一次，2022 年起至档案截止日作为最后检验。每段只纳入段内已经知道的结果，跨界或暂缺的结果单列。同时只看同一天既有入选又有落选的日子，逐日等权比较两组胜率，再按月计算差值区间。

要进入下一阶段，固定规则须在上述三个时期都有足够覆盖、胜率超过全部云阶、平均扣费收益为正，且最后一段同日比较的差值区间下界高于零。未通过时，候选只作跟踪。其他持有期和分项对照都是补充观察，不用于反选规则。

## 新行情

### 新算法的独立比较

两名研究员在看不到行情和成绩的情况下各自冻结算法。连续概率模型用八项当日特征，另外加入均价距离的平方和前峰位置与量能变化的交互。相似形态模型对六组三项特征先粗分再细分，小格子向大格子的胜率收缩。两者只用截至 2014 年底已经结算的首次形态拟合，用各自训练分数的八十分位锁定入选线，平分全部保留。两个算法用相同的完整样本比较，保留入选率、扣费后胜率、平均收益、尾部损失、同期指数及概率预测的平方误差。与不分股票、一律预测训练胜率的方法比较概率误差。

分别在 2015 至 2018 年、2019 至 2021 年、2022 年至档案截止日运行冻结模型。沿用前文的覆盖和收益门槛，最后一段同时比较两种模型，将同日胜率差的区间各扩大到 97.5%。这些年份曾用于原版云阶的研究，新模型的研究员没有见过各模型在这些年份的结果。八月后的补算和实际发布记录继续验证方向，真正的前瞻成绩从规则上线后计数。私人历史拟合参数保留本机。线上另用网站真正发布的记录每日重估，至少有 30 个已结算形态和 10 个不同的信号日才开始探索性打分。

另由相似形态研究员在接触行情前设计了一条独立的超跌收回规则，扫描范围扩展到云阶以外的股票。昨日收盘较当时二十日均价至少低 3%，今日上涨且收阳、回到昨日高低价的中点或以上，成交量至少为此前二十日的中位数。连续满足只计第一次。使用相同的未来成交口径与原版云阶比较，并在两者同期有信号的日子等权对照。缺行情、除权无法核实和无法成交分别记录。该规则不参与上述两个模型的训练或择优。

观察到信号集中日期可能影响成绩后，再提前写定一个观察条件，按照当天有足够行情的股票中是否至少有一成首次超跌收回分组。分子包括后来无法成交或尚未到期的信号。每组列出交易日数、成交笔数、胜率、扣费收益，以及按相同日期和成交笔数加权的对照股胜率。此条件源自对旧行情的研究，历史分组属于探索性复算。上线后按同一门槛独立积累提前冻结的记录。

### 日常更新

持续学习另作补充验证。在 2019 年、2022 年两个检验段开始前，使用当时已经到期的全部历史重新拟合，两种模型保持同样的算法和分位门槛。原档案截止后再保存一份用到截止日的模型，专门检验其后补算和网站发布的信号。固定模型仍负责主比较，补充验证不参与择优换规则。

每次网页完成盘后发布，用该次发布的选股记录和日线结算。保留首次看到的信号和已结算结果；研究档案与网页前复权日线分别统计。每次发布保存当时可见的观察规则和样本数，未来行情只能更新后来的估计。按同一门槛比较持续累积的候选，只有同日差值下界也为正才允许更新研究候选。选股页继续按用户选定的因子匹配。

网页报价面向当次发布的股票池。交易日取发布包里有有效成交的日子的并集。查看前峰至信号之间每个交易日的扫描，缺一天就单列该形态。进场缺报价或开盘触及估算涨停价会被单列，出场缺报价或开盘触及估算跌停价最多顺延五个交易日。单一价格上涨或下跌的交易日也分别计入这些限制。前复权日线只能近似成交和限价。档案与新行情都按十万元名义本金、每手一百股估算，双边各计万分之五滑点、万分之三佣金且每边最低五元、十万分之一过户费，卖出另计万分之五印花税。

每次成功运行保存滚动研究记录，下一次发布承接上一份。相同交易日重跑保留当时的判断。只有在信号日前已经实际生成的规则才能参与提前预测成绩，首次导入的旧信号只进入观察统计。

## 复算

在仓库根目录运行。已有私人历史档案的环境需要 Python 3.11 或更高版本、pandas、NumPy 和 PyArrow。盘后任务只用 Rust 和网页发布包。下方的 `ARCHIVE` 指向含有 `signals.parquet`、`outcomes.parquet` 和清单的原档案目录，`SITE_EXPORT` 指向一次完整发布中含有 `stats.json` 的目录。输出目录应在仓库之外或忽略目录中。

```bash
python -m research.cloud_stair.archive "$ARCHIVE" "$STUDY_OUT"
cargo build --locked --release --manifest-path research/cloud_stair/Cargo.toml
STUDY_BIN=research/cloud_stair/target/release/cloud-stair-study
"$STUDY_BIN" history "$STUDY_OUT/archive.jsonl" 2026-08-14 "$STUDY_OUT/history.json"
"$STUDY_BIN" models "$STUDY_OUT/archive.jsonl" 2026-08-14 "$STUDY_OUT/models"
python -m research.cloud_stair.mean_reversion "$ARCHIVE" "$STUDY_OUT/mean.json"
python -m research.cloud_stair.replay "$SITE_EXPORT" 2026-07-20 2026-12-01 "$STUDY_OUT/rebuilt.jsonl"
"$STUDY_BIN" replay "$STUDY_OUT/rebuilt.jsonl" "$SITE_EXPORT" 2026-08-17 2026-10-29 "$STUDY_OUT/bridge.json"
"$STUDY_BIN" peers "$SITE_EXPORT" "$STUDY_OUT/peers.json"
"$STUDY_BIN" forward "$SITE_EXPORT" - "$STUDY_OUT/forward"
"$STUDY_BIN" model-check "$STUDY_OUT/models/fitted.json" "$STUDY_OUT/forward/state.json" published "$SITE_EXPORT" 2026-10-30 2026-12-01 "$STUDY_OUT/models/recent.json"
python -m research.cloud_stair.standalone_archive "$MARKET_ARCHIVE" "$STUDY_OUT/standalone"
"$STUDY_BIN" broad-archive "$STUDY_OUT/standalone" 2022-01-01 2026-08-14 "$STUDY_OUT/independent-history.json"
"$STUDY_BIN" broad-replay "$SITE_EXPORT" "$STUDY_OUT/rebuilt.jsonl" 2026-08-17 2026-10-29 "$STUDY_OUT/independent-bridge.json"
"$STUDY_BIN" broad-site "$SITE_EXPORT" "$STUDY_OUT/forward/state.json" 2026-10-30 2026-12-01 "$STUDY_OUT/independent-public.json"
cargo test --locked --manifest-path research/cloud_stair/Cargo.toml
```

下一次更新时在 `forward` 的第二个参数传入前一次生成的 `state.json`。历史工具先核对原档案指纹。均值诊断逐笔核对原始二十根收盘价的形状和退出开盘价，将均价固定在信号日。补缺回放复用项目原有因子和该次发布可见的股票池。跨因子对照在云阶有信号、且五日计划退出日已经到达的共同日期上比较每次亮灯。重复亮灯、信号密集日和短观察期都会影响这套对照的名次。

`models` 同时输出 2014 年底冻结的 `fitted.json` 和原档案截止日重新拟合的 `asof-fitted.json`。两份文件都可传给 `model-check`，验证日期必须晚于该份模型的训练截止日。

`MARKET_ARCHIVE` 是含有 `canonical`、`calendar`、`sources` 和 `analyses` 的历史行情根目录。独立策略逐只读取经过核对的日线。缺行情或公司行动日会重新累计暖机期，持有期间遇公司行动且无法准确计价单列。对照样本从当日两种研究条件均未选中的股票中，按股票和日期固定抽取约三十二分之一。对照同时计算逐日等权胜率差，以及给对照股票套上策略每日信号数后得到的胜率，后者能分开信号在哪些日子集中与同日挑哪些股票的影响。

新发布包带有扫描器实际使用的股票池 `selection-pool.json`。在本机核对早期发布包时，从已公开的个股简介读股票简称，调用同一个函数补出该发布时点的股票池。以该股票池回看更早日期会有存续偏差。日期覆盖不完整时，对照工具会报出第一个缺少扫描的交易日。

```python
from pathlib import Path
import json
import os
from utils.scan import selection_pool

site = Path(os.environ["SITE_EXPORT"])
profiles = (json.loads(p.read_bytes())["profile"] for p in (site / "stock").glob("*.json"))
names = {p["code"]: p["name"] for p in profiles}
(site / "selection-pool.json").write_text(json.dumps(selection_pool(sorted(names), names)))
```

次日开盘和成交限制的设置参考交易所交易规则。提前定下比较条件、保留后期行情，用来减少反复尝试条件造成的偏差。[上海证券交易所交易规则](https://www.sse.com.cn/lawandrules/sselawsrules2025/stocks/exchange/c/c_20260424_10816482.shtml) [Bailey 等关于历史回测过拟合的研究](https://scholarworks.wmich.edu/math_pubs/42/)
