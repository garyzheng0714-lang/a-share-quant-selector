use crate::{study::Event, Result};
use chrono::NaiveDate as Date;
use serde::de::DeserializeOwned;
use serde::{Deserialize, Serialize};
use serde_json::Value;
use std::collections::{BTreeMap, BTreeSet};
use std::fs::{self, File};
use std::io::BufReader;
use std::path::Path;

pub mod contrast;

pub fn read_json<T: DeserializeOwned>(path: &Path) -> Result<T> {
    serde_json::from_reader(BufReader::new(File::open(path)?))
        .map_err(|err| format!("{}: {err}", path.display()).into())
}

#[derive(Clone, Copy, Default)]
struct Bar {
    open: f64,
    close: f64,
    low: f64,
    high: f64,
    volume: f64,
}

impl Bar {
    fn valid(self) -> bool {
        valid_bar(&[self.open, self.close, self.low, self.high, self.volume])
    }
}

pub(crate) fn valid_bar(bar: &[f64; 5]) -> bool {
    let [open, close, low, high, volume] = *bar;
    bar.iter().all(|v| v.is_finite())
        && volume > 0.0
        && low > 0.0
        && low <= open.min(close)
        && high >= open.max(close)
}

#[derive(Deserialize)]
struct Published {
    profile: Profile,
    daily: Bars,
}
#[derive(Deserialize)]
struct Profile {
    code: String,
}
#[derive(Deserialize)]
struct Bars {
    data: Vec<Vec<Value>>,
}
#[derive(Deserialize)]
struct Stats {
    scan_date: Date,
    latest_date: Date,
    stock_count: usize,
}

#[derive(Deserialize)]
pub struct HitLists {
    pub dates: Vec<Date>,
    pub hits: BTreeMap<Date, BTreeMap<String, Vec<String>>>,
}

pub struct Market {
    pub as_of: Date,
    pub calendar: Vec<Date>,
    pub lists: HitLists,
    quotes: BTreeMap<String, BTreeMap<Date, Bar>>,
}

#[derive(Clone, Default)]
pub struct Outcome {
    pub status: &'static str,
    pub net: Option<f64>,
    pub known: Option<Date>,
}

fn unavailable(status: &'static str, known: Option<Date>) -> Outcome {
    Outcome {
        status,
        net: None,
        known,
    }
}

fn price_band(code: &str) -> f64 {
    if code.starts_with("30") || code.starts_with("68") {
        0.20
    } else if code.starts_with('4') || code.starts_with('8') || code.starts_with("92") {
        0.30
    } else {
        0.10
    }
}

fn blocked_open(bar: Bar, previous: f64, band: f64, buy: bool) -> bool {
    let limit = (previous * (1.0 + if buy { band } else { -band }) * 100.0).round() / 100.0;
    if buy {
        bar.open >= limit - 0.005 || (bar.high == bar.low && bar.open > previous)
    } else {
        bar.open <= limit + 0.005 || (bar.high == bar.low && bar.open < previous)
    }
}

fn after_costs(open: f64, exit: f64) -> Option<f64> {
    let (buy, sell) = (open * 1.0005, exit * 0.9995);
    let shares = (100_000.0 / buy / 100.0).floor() * 100.0;
    if shares < 100.0 {
        return None;
    }
    let (buy_amount, sell_amount) = (buy * shares, sell * shares);
    let paid = buy_amount * 1.00001 + (buy_amount * 0.0003).max(5.0);
    let received = sell_amount * (1.0 - 0.00001 - 0.0005) - (sell_amount * 0.0003).max(5.0);
    Some(100.0 * (received / paid - 1.0))
}

impl Market {
    pub fn open(dir: &Path) -> Result<Self> {
        let stats: Stats = read_json(&dir.join("stats.json"))?;
        let lists: HitLists = read_json(&dir.join("hits.json"))?;
        let dates: BTreeSet<_> = lists.dates.iter().copied().collect();
        if stats.scan_date > stats.latest_date
            || dates.last() != Some(&stats.scan_date)
            || dates != lists.hits.keys().copied().collect()
            || lists.dates.len() != dates.len()
        {
            return Err("行情日期与选股记录不一致".into());
        }
        let mut quotes = BTreeMap::new();
        let mut calendar = BTreeSet::new();
        for entry in fs::read_dir(dir.join("stock"))? {
            let path = entry?.path();
            if path.extension().and_then(|s| s.to_str()) != Some("json") {
                continue;
            }
            let stock: Published = read_json(&path)?;
            if path.file_stem().and_then(|s| s.to_str()) != Some(&stock.profile.code) {
                return Err(format!("股票与行情文件不匹配 {}", path.display()).into());
            }
            let mut bars = BTreeMap::new();
            for row in stock.daily.data {
                if row.len() < 6 {
                    return Err("日线缺列".into());
                }
                let day = row[0].as_str().ok_or("日线缺日期")?.parse::<Date>()?;
                if day > stats.scan_date {
                    continue;
                }
                let number = |i: usize| row[i].as_f64().unwrap_or(f64::NAN);
                let bar = Bar {
                    open: number(1),
                    close: number(2),
                    low: number(3),
                    high: number(4),
                    volume: number(5),
                };
                if bar.valid() {
                    calendar.insert(day);
                }
                if bars.insert(day, bar).is_some() {
                    return Err("日线日期重复".into());
                }
            }
            quotes.insert(stock.profile.code, bars);
        }
        if quotes.len() != stats.stock_count || !dates.is_subset(&calendar) {
            return Err("发布包缺少股票或交易日，保留上一次研究结果".into());
        }
        Ok(Self {
            as_of: stats.scan_date,
            lists,
            quotes,
            calendar: calendar.into_iter().collect(),
        })
    }

    /// Five *market* sessions after entry. Missing bars never shift the entry date forward.
    pub fn settle(&self, code: &str, date: Date) -> Outcome {
        let Ok(signal) = self.calendar.binary_search(&date) else {
            return unavailable("calendar_missing", None);
        };
        let Some(&entry_date) = self.calendar.get(signal + 1) else {
            return unavailable("pending", None);
        };
        let Some(bars) = self.quotes.get(code) else {
            return unavailable("quotes_missing", None);
        };
        let prior_close = |day| {
            bars.range(..day)
                .rev()
                .find_map(|(_, b)| b.valid().then_some(b.close))
        };
        let Some(entry) = bars.get(&entry_date).copied().filter(|b| b.valid()) else {
            return unavailable("entry_unpriced", Some(entry_date));
        };
        let Some(prev) = prior_close(entry_date) else {
            return unavailable("entry_unpriced", Some(entry_date));
        };
        let band = price_band(code);
        if blocked_open(entry, prev, band, true) {
            return unavailable("entry_blocked", Some(entry_date));
        }
        for delay in 0..=5 {
            let Some(&exit_date) = self.calendar.get(signal + 6 + delay) else {
                return unavailable("pending", None);
            };
            if let Some(exit) = bars.get(&exit_date).copied().filter(|b| b.valid()) {
                if prior_close(exit_date).is_some_and(|prev| !blocked_open(exit, prev, band, false))
                {
                    let net = after_costs(entry.open, exit.open);
                    return Outcome {
                        net,
                        known: Some(exit_date),
                        status: if net.is_some() {
                            "ok"
                        } else {
                            "lot_unaffordable"
                        },
                    };
                }
            }
            if delay == 5 {
                return unavailable("exit_unconfirmed", Some(exit_date));
            }
        }
        unreachable!()
    }

    pub fn settle_event(&self, event: &mut Event) {
        let result = self.settle(&event.code, event.date);
        event.net = result.net;
        event.known = result.known;
        event.status = result.status.into();
    }

    pub fn attach_shape(&self, event: &mut Event) {
        if event.shape.is_some() {
            return;
        }
        let Some(bars) = self.quotes.get(&event.code) else {
            return;
        };
        let mut window: Vec<_> = bars.range(..=event.date).rev().take(21).collect();
        if window.len() != 21
            || *window[0].0 != event.date
            || window.iter().any(|(_, b)| !b.valid())
        {
            return;
        }
        window.reverse();
        let prices: Vec<_> = window.iter().map(|(_, b)| b.close.ln()).collect();
        let volumes: Vec<_> = window.iter().map(|(_, b)| b.volume).collect();
        event.shape = crate::features::shape(&prices, &volumes);
    }
}

#[derive(Deserialize)]
struct DayFile {
    factors: CloudBucket,
}
#[derive(Deserialize)]
struct CloudBucket {
    cloud_stair: Hits,
}
#[derive(Deserialize)]
struct Hits {
    hits: Vec<Hit>,
}
#[derive(Deserialize)]
struct Hit {
    date: Date,
    code: String,
    peak_date: String,
    close: f64,
    peak_high: f64,
    pct_change: Option<f64>,
    wave_gain_pct: f64,
    #[serde(rename = "RSI")]
    rsi: Option<f64>,
}

pub fn read_day(
    dir: &Path,
    day: Date,
    lists: &BTreeMap<String, Vec<String>>,
) -> Result<Vec<Event>> {
    let detail: DayFile = read_json(&dir.join("scan").join(format!("{day}.json")))?;
    let expected = lists.get("cloud_stair").ok_or("缺少云阶结果")?;
    let oversold: BTreeSet<_> = ["oversold_b1", "kdj_cross"]
        .into_iter()
        .map(|k| lists.get(k).ok_or("缺少超卖反弹的计算结果"))
        .collect::<std::result::Result<Vec<_>, _>>()?
        .into_iter()
        .flatten()
        .collect();
    let mut events = Vec::new();
    for hit in detail.factors.cloud_stair.hits {
        let peak = hit
            .peak_date
            .get(..10)
            .ok_or("缺少前峰日期")?
            .parse::<Date>()?;
        if hit.date != day || peak >= day || hit.peak_high <= 0.0 || hit.close <= 0.0 {
            return Err("云阶日期或价格无效".into());
        }
        events.push(Event {
            date: day,
            peak,
            oversold: oversold.contains(&hit.code),
            code: hit.code,
            close: hit.close,
            peak_high: hit.peak_high,
            pct: hit.pct_change,
            wave: hit.wave_gain_pct,
            rsi: hit.rsi,
            net: None,
            benchmark: None,
            known: None,
            status: "pending".into(),
            shape: None,
        });
    }
    let codes: BTreeSet<_> = events.iter().map(|e| &e.code).collect();
    if codes.len() != events.len()
        || codes.len() != expected.len()
        || codes != expected.iter().collect()
    {
        return Err("云阶明细与发布清单不一致".into());
    }
    Ok(events)
}

#[derive(Deserialize)]
struct Factor {
    key: String,
    name: String,
}
#[derive(Deserialize)]
struct Preset {
    key: String,
    name: String,
    keys: Vec<String>,
    join: String,
}
#[derive(Deserialize)]
struct Catalog {
    factors: Vec<Factor>,
    presets: Vec<Preset>,
}

#[derive(Default, Serialize)]
pub struct Peer {
    days: usize,
    signals: usize,
    completed: usize,
    wins: usize,
    rate: Option<f64>,
    mean_net: Option<f64>,
    #[serde(skip)]
    sum: f64,
}

/// The same signal days and same execution method for all published factors and presets.
pub fn peers(market: &Market, dir: &Path) -> Result<BTreeMap<String, Peer>> {
    let catalog: Catalog = read_json(&dir.join("factors.json"))?;
    let mut table = BTreeMap::new();
    for (day, buckets) in &market.lists.hits {
        let pos = market
            .calendar
            .binary_search(day)
            .map_err(|_| "信号日缺行情")?;
        if buckets.get("cloud_stair").ok_or("云阶数据缺失")?.is_empty()
            || pos + 6 >= market.calendar.len()
        {
            continue;
        }
        let mut cache = BTreeMap::new();
        let mut count = |name: &str, codes: BTreeSet<&String>| {
            let group: &mut Peer = table.entry(name.to_owned()).or_default();
            group.days += usize::from(!codes.is_empty());
            for code in codes {
                group.signals += 1;
                let net = cache
                    .entry(code.clone())
                    .or_insert_with(|| market.settle(code, *day).net);
                if let Some(x) = *net {
                    group.completed += 1;
                    group.wins += usize::from(x > 0.0);
                    group.sum += x;
                }
            }
        };
        for factor in &catalog.factors {
            count(
                &factor.name,
                buckets
                    .get(&factor.key)
                    .ok_or("因子记录缺失")?
                    .iter()
                    .collect(),
            );
        }
        for preset in &catalog.presets {
            let mut sets = preset
                .keys
                .iter()
                .map(|k| buckets.get(k).map(|v| v.iter().collect::<BTreeSet<_>>()));
            let mut combined = sets.next().flatten().ok_or("组合因子缺失")?;
            for set in sets {
                let set = set.ok_or("组合因子缺失")?;
                match preset.join.as_str() {
                    "and" => combined.retain(|k| set.contains(k)),
                    "or" => combined.extend(set),
                    _ => return Err("组合方式无法识别".into()),
                }
            }
            count(&format!("组合/{} ({})", preset.name, preset.key), combined);
        }
    }
    for group in table.values_mut().filter(|g| g.completed > 0) {
        group.rate = Some(100.0 * group.wins as f64 / group.completed as f64);
        group.mean_net = Some(group.sum / group.completed as f64);
    }
    Ok(table)
}

#[cfg(test)]
mod tests {
    use super::*;
    fn sample() -> Market {
        let days: Vec<Date> = [2, 3, 4, 5, 6, 9, 10, 11, 12, 13, 16, 17]
            .iter()
            .map(|&d| Date::from_ymd_opt(2026, 11, d).unwrap())
            .collect();
        let mut bars = BTreeMap::new();
        for &day in &days {
            bars.insert(
                day,
                Bar {
                    open: 10.0,
                    close: 10.0,
                    low: 9.8,
                    high: 10.2,
                    volume: 1000.0,
                },
            );
        }
        Market {
            as_of: *days.last().unwrap(),
            calendar: days,
            lists: HitLists {
                dates: vec![],
                hits: BTreeMap::new(),
            },
            quotes: BTreeMap::from([("600001".into(), bars)]),
        }
    }

    #[test]
    fn charges_apply_and_exit_is_six_market_sessions_after_the_signal() {
        let m = sample();
        let out = m.settle("600001", m.calendar[0]);
        assert_eq!(out.known, Some(m.calendar[6]));
        assert_eq!(out.status, "ok");
        assert!(out.net.unwrap() < -0.20 && out.net.unwrap() > -0.23);
    }

    #[test]
    fn missing_entry_is_not_shifted_and_unconfirmed_exit_is_delayed() {
        let mut m = sample();
        let days = m.calendar.clone();
        m.quotes.get_mut("600001").unwrap().remove(&days[6]);
        assert_eq!(m.settle("600001", days[0]).known, Some(days[7]));
        m.quotes.get_mut("600001").unwrap().remove(&days[1]);
        assert_eq!(m.settle("600001", days[0]).status, "entry_unpriced");
    }

    #[test]
    fn entry_at_upper_band_is_unfilled_and_future_exit_is_pending() {
        let mut m = sample();
        let days = m.calendar.clone();
        let entry = m
            .quotes
            .get_mut("600001")
            .unwrap()
            .get_mut(&days[1])
            .unwrap();
        entry.open = 11.0;
        entry.high = 11.0;
        assert_eq!(m.settle("600001", days[0]).status, "entry_blocked");
        assert_eq!(m.settle("600001", days[8]).status, "pending");
        assert!(m.settle("600001", days[8]).net.is_none());
    }
}
