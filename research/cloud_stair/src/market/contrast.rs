use super::{read_json, Bar, HitLists, Market, Outcome};
use crate::standalone::signals;
use crate::study::{paired_dates, Event, Paired};
use crate::Result;
use chrono::{DateTime, Datelike, FixedOffset, NaiveDate as Date, Timelike};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs::File;
use std::io::{BufRead, BufReader};
use std::path::Path;

mod breadth;

const NAMES: [&str; 3] = ["超跌收回", "云阶首次形态", "同日股票池抽样"];

fn signal_bar(bar: Option<&Bar>) -> [f64; 5] {
    bar.map_or([0.0; 5], |b| [b.open, b.close, b.low, b.high, b.volume])
}

// A deterministic uniform reference sample, independent of prices, labels and outcomes.
fn control(code: &str, day: Date) -> bool {
    let mut hash = 2_166_136_261u32;
    for b in code.bytes().chain(day.num_days_from_ce().to_le_bytes()) {
        hash = (hash ^ b as u32).wrapping_mul(16_777_619);
    }
    hash.is_multiple_of(32)
}

#[derive(Default)]
struct Sample {
    signals: usize,
    wins: usize,
    net: Vec<f64>,
    days: BTreeMap<Date, (usize, usize)>,
    missing: BTreeMap<String, usize>,
}

#[derive(Serialize)]
struct SampleStats {
    name: &'static str,
    signals: usize,
    completed: usize,
    wins: usize,
    rate: Option<f64>,
    mean_net: Option<f64>,
    median_net: Option<f64>,
    p10_net: Option<f64>,
    completed_days: usize,
    unavailable: BTreeMap<String, usize>,
}

impl Sample {
    fn add(&mut self, day: Date, out: &Outcome) {
        self.signals += 1;
        if let Some(net) = out.net {
            let win = usize::from(net > 0.0);
            self.wins += win;
            self.net.push(net);
            let g = self.days.entry(day).or_default();
            g.0 += 1;
            g.1 += win;
        } else {
            *self.missing.entry(out.status.into()).or_default() += 1;
        }
    }
    fn stats(&mut self, i: usize) -> SampleStats {
        self.net.sort_by(f64::total_cmp);
        let n = self.net.len();
        SampleStats {
            name: NAMES[i],
            signals: self.signals,
            completed: n,
            wins: self.wins,
            rate: (n > 0).then(|| 100.0 * self.wins as f64 / n as f64),
            mean_net: (n > 0).then(|| self.net.iter().sum::<f64>() / n as f64),
            median_net: crate::study::quantile(&self.net, 0.5),
            p10_net: crate::study::quantile(&self.net, 0.1),
            completed_days: self.days.len(),
            unavailable: self.missing.clone(),
        }
    }
}

#[derive(Default)]
struct Samples {
    pool_records: usize,
    overlap: usize,
    first: Option<Date>,
    last: Option<Date>,
    pooled: [Sample; 3],
    yearly: BTreeMap<i32, [Sample; 3]>,
    days: BTreeMap<Date, breadth::Day>,
}

#[derive(Serialize)]
pub struct Comparison {
    eligible_stock_days: usize,
    overlapping_signals: usize,
    first: Option<Date>,
    last: Option<Date>,
    groups: [SampleStats; 3],
    by_year: BTreeMap<i32, [SampleStats; 3]>,
    same_day_vs_cloud: Paired,
    same_day_vs_pool: Paired,
    market_timing: Timing,
    breadth: breadth::Report,
    breadth_by_year: BTreeMap<i32, breadth::Report>,
}

#[derive(Serialize)]
pub struct Timing {
    common_days: usize,
    strategy_completed: usize,
    strategy_rate: Option<f64>,
    pool_rate: Option<f64>,
    pub pool_with_strategy_date_weights: Option<f64>,
    date_mix_pp: Option<f64>,
    within_day_pp: Option<f64>,
}

/// Hold each signal date's position count fixed and replace its stock choices with that day's reference pool.
fn attribution(strategy: &Sample, pool: &Sample) -> Timing {
    let (mut days, mut n, mut wins, mut p, mut pw, mut weighted) = (0, 0, 0, 0, 0, 0.0);
    for (day, &(stocks, win)) in &strategy.days {
        let Some(&(others, other_wins)) = pool.days.get(day) else {
            continue;
        };
        days += 1;
        n += stocks;
        wins += win;
        p += others;
        pw += other_wins;
        weighted += stocks as f64 * other_wins as f64 / others as f64;
    }
    let strategy_rate = (n > 0).then(|| 100.0 * wins as f64 / n as f64);
    let pool_rate = (p > 0).then(|| 100.0 * pw as f64 / p as f64);
    let same_weights = (n > 0).then(|| 100.0 * weighted / n as f64);
    Timing {
        common_days: days,
        strategy_completed: n,
        strategy_rate,
        pool_rate,
        pool_with_strategy_date_weights: same_weights,
        date_mix_pp: same_weights.zip(pool_rate).map(|(s, p)| s - p),
        within_day_pp: strategy_rate.zip(same_weights).map(|(s, p)| s - p),
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn weighs_control_by_signal_dates_before_attributing_stock_selection() {
        let d1 = "2025-01-02".parse().unwrap();
        let d2 = "2025-01-03".parse().unwrap();
        let strategy = Sample {
            days: BTreeMap::from([(d1, (100, 75)), (d2, (10, 2))]),
            ..Sample::default()
        };
        let pool = Sample {
            days: BTreeMap::from([(d1, (10, 8)), (d2, (100, 30))]),
            ..Sample::default()
        };
        let r = attribution(&strategy, &pool);
        assert!(r.strategy_rate > r.pool_rate);
        assert!(r.within_day_pp.unwrap() < 0.0 && r.date_mix_pp.unwrap() > 0.0);
        let difference = r.strategy_rate.unwrap() - r.pool_rate.unwrap();
        assert!((difference - r.within_day_pp.unwrap() - r.date_mix_pp.unwrap()).abs() < 1e-10);
    }

    #[test]
    fn absent_scan_cannot_be_interpreted_as_a_zero_signal_day() {
        let days: Vec<Date> = ["2025-02-05", "2025-02-06"]
            .iter()
            .map(|s| s.parse().unwrap())
            .collect();
        let only_first = BTreeSet::from([days[0]]);
        assert!(require_coverage(&days, &only_first, days[0], days[1]).is_err());
        assert!(require_coverage(&days, &only_first, days[0], days[0]).is_ok());
    }

    #[test]
    fn live_market_breadth_freezes_after_close_and_settles_only_after_five_sessions() {
        use chrono::TimeZone;
        let start: Date = "2026-01-05".parse().unwrap();
        let dates: Vec<_> = (0..50)
            .map(|i| start + chrono::Days::new(i))
            .filter(|d| d.weekday().number_from_monday() <= 5)
            .take(28)
            .collect();
        let mut bars = BTreeMap::new();
        for (i, &d) in dates.iter().enumerate() {
            let (open, close, low, high) = match i {
                19 => (95.0, 93.0, 92.0, 96.0),
                20 => (93.0, 94.0, 92.5, 95.0),
                _ => (100.0, 100.0, 99.0, 101.0),
            };
            bars.insert(
                d,
                Bar {
                    open,
                    close,
                    low,
                    high,
                    volume: 100.0,
                },
            );
        }
        let dir = std::env::temp_dir().join(format!("cloud-live-breadth-{}", std::process::id()));
        std::fs::create_dir_all(&dir).unwrap();
        std::fs::write(dir.join("selection-pool.json"), r#"["600001"]"#).unwrap();
        let mut market = Market {
            as_of: dates[20],
            calendar: dates[..=20].to_vec(),
            lists: HitLists {
                dates: vec![],
                hits: BTreeMap::new(),
            },
            quotes: BTreeMap::from([("600001".into(), bars)]),
        };
        let when = |day: Date, h| {
            FixedOffset::east_opt(8 * 3600)
                .unwrap()
                .from_local_datetime(&day.and_hms_opt(h, 0, 0).unwrap())
                .unwrap()
        };
        let mut state = Live::default();
        assert!(
            !state
                .update(&dir, &market, when(dates[20], 14), &[])
                .unwrap()
                .recorded_today
        );
        let first = state
            .update(&dir, &market, when(dates[20], 16), &[])
            .unwrap();
        assert_eq!(
            (first.eligible_today, first.picks_today, first.filled),
            (Some(1), Some(1), 0)
        );
        assert_eq!(state.selections(dates[20]).collect::<Vec<_>>(), ["600001"]);
        assert_eq!(first.widespread_today, Some(true));
        assert_eq!(
            state
                .update(&dir, &market, when(dates[20], 18), &[])
                .unwrap()
                .issued_at,
            first.issued_at
        );
        market.as_of = dates[26];
        market.calendar = dates[..=26].to_vec();
        let next = state
            .update(&dir, &market, when(dates[26], 16), &[])
            .unwrap();
        assert_eq!((next.picks, next.filled), (1, 1));
        std::fs::remove_dir_all(dir).unwrap();
    }
}

fn paired(chosen: &Sample, others: &Sample) -> Paired {
    let common = chosen
        .days
        .iter()
        .filter_map(|(day, &a)| others.days.get(day).map(|&b| (*day, [b, a])))
        .collect();
    paired_dates(common)
}

impl Samples {
    fn stock(
        &mut self,
        market: &Market,
        code: &str,
        cloud: &BTreeSet<Date>,
        actions: &BTreeSet<Date>,
        start: Date,
        end: Date,
    ) {
        let Some(bars) = market.quotes.get(code) else {
            return;
        };
        let start_pos = market
            .calendar
            .partition_point(|d| *d < start)
            .saturating_sub(22);
        let end_pos = market.calendar.partition_point(|d| *d <= end);
        let dates = &market.calendar[start_pos..end_pos];
        let inputs: Vec<_> = dates
            .iter()
            .map(|day| {
                if actions.contains(day) {
                    [0.0; 5]
                } else {
                    signal_bar(bars.get(day))
                }
            })
            .collect();
        let mask = signals(&inputs);
        let mut valid_run = 0;
        for (i, &day) in dates.iter().enumerate() {
            if actions.contains(&day) || !bars.get(&day).is_some_and(|b| b.valid()) {
                valid_run = 0;
                continue;
            }
            valid_run += 1;
            if day < start || valid_run < 21 {
                continue;
            }
            self.pool_records += 1;
            let breadth = self.days.entry(day).or_default();
            breadth.eligible += 1;
            breadth.signals += usize::from(mask[i]);
            self.first = Some(self.first.map_or(day, |d| d.min(day)));
            self.last = Some(self.last.map_or(day, |d| d.max(day)));
            let actual = cloud.contains(&day);
            let groups = [mask[i], actual, !mask[i] && !actual && control(code, day)];
            if !groups.iter().any(|x| *x) {
                continue;
            }
            self.overlap += usize::from(mask[i] && actual);
            let mut out = market.settle(code, day);
            if out.known.is_some_and(|d| d > end) {
                out = super::unavailable("pending", None);
            }
            if out.net.is_some()
                && out.known.is_some_and(|exit| {
                    actions
                        .range((
                            std::ops::Bound::Excluded(day),
                            std::ops::Bound::Included(exit),
                        ))
                        .next()
                        .is_some()
                })
            {
                out = super::unavailable("corporate_action", out.known);
            }
            let year = self.yearly.entry(day.year()).or_default();
            if let Some(net) = out.net {
                if groups[0] || groups[2] {
                    breadth.outcome(groups[2], net);
                }
            }
            for (j, _) in groups.into_iter().enumerate().filter(|(_, on)| *on) {
                self.pooled[j].add(day, &out);
                year[j].add(day, &out);
            }
        }
    }
    fn finish(mut self) -> Comparison {
        let market_timing = attribution(&self.pooled[0], &self.pooled[2]);
        let same_day_vs_cloud = paired(&self.pooled[0], &self.pooled[1]);
        let same_day_vs_pool = paired(&self.pooled[0], &self.pooled[2]);
        let breadth_by_year = self
            .yearly
            .keys()
            .map(|&year| {
                let dates = self.days.iter().filter(|(day, _)| day.year() == year);
                (year, breadth::summarize(dates))
            })
            .collect();
        Comparison {
            eligible_stock_days: self.pool_records,
            overlapping_signals: self.overlap,
            first: self.first,
            last: self.last,
            groups: std::array::from_fn(|i| self.pooled[i].stats(i)),
            by_year: self
                .yearly
                .into_iter()
                .map(|(y, mut v)| (y, std::array::from_fn(|i| v[i].stats(i))))
                .collect(),
            same_day_vs_cloud,
            same_day_vs_pool,
            market_timing,
            breadth: breadth::summarize(self.days.iter()),
            breadth_by_year,
        }
    }
}

#[derive(Deserialize)]
struct ArchiveStock {
    code: String,
    bars: Vec<(Date, f64, f64, f64, f64, f64)>,
    actions: BTreeSet<Date>,
    cloud: BTreeSet<Date>,
}

pub fn archive(dir: &Path, start: Date, end: Date) -> Result<Comparison> {
    let calendar: Vec<Date> = read_json(&dir.join("calendar.json"))?;
    if calendar.windows(2).any(|x| x[0] >= x[1])
        || calendar.last().is_none_or(|d| *d < end)
        || start > end
    {
        return Err("历史交易日历不完整".into());
    }
    let mut market = Market {
        as_of: end,
        calendar,
        lists: HitLists {
            dates: Vec::new(),
            hits: BTreeMap::new(),
        },
        quotes: BTreeMap::new(),
    };
    let mut result = Samples::default();
    let mut seen = BTreeSet::new();
    for line in BufReader::new(File::open(dir.join("stock_history.jsonl"))?).lines() {
        let s: ArchiveStock = serde_json::from_str(&line?)?;
        if !seen.insert(s.code.clone()) {
            return Err("历史股票重复".into());
        }
        let mut bars = BTreeMap::new();
        for (day, open, close, low, high, volume) in s.bars {
            if bars
                .insert(
                    day,
                    Bar {
                        open,
                        close,
                        low,
                        high,
                        volume,
                    },
                )
                .is_some()
            {
                return Err("历史日线重复".into());
            }
        }
        market.quotes.insert(s.code.clone(), bars);
        result.stock(&market, &s.code, &s.cloud, &s.actions, start, end);
        market.quotes.clear();
    }
    Ok(result.finish())
}

pub fn published(
    site: &Path,
    market: &Market,
    firsts: Vec<Event>,
    coverage: &BTreeSet<Date>,
    start: Date,
    end: Date,
) -> Result<Comparison> {
    if start > end || end > market.as_of {
        return Err("发布起止日期不符".into());
    }
    require_coverage(&market.calendar, coverage, start, end)?;
    let pool: BTreeSet<String> = read_json(&site.join("selection-pool.json"))?;
    let mut by_code: BTreeMap<String, BTreeSet<Date>> = BTreeMap::new();
    for e in firsts {
        by_code.entry(e.code).or_default().insert(e.date);
    }
    let mut result = Samples::default();
    let empty = BTreeSet::new();
    for code in pool {
        result.stock(
            market,
            &code,
            by_code.get(&code).unwrap_or(&empty),
            &empty,
            start,
            end,
        );
    }
    Ok(result.finish())
}

pub fn require_coverage(
    calendar: &[Date],
    coverage: &BTreeSet<Date>,
    start: Date,
    end: Date,
) -> Result<()> {
    if let Some(missing) = calendar
        .iter()
        .find(|d| **d >= start && **d <= end && !coverage.contains(d))
    {
        return Err(format!("{missing} 缺少同期扫描，无法比较").into());
    }
    Ok(())
}

#[derive(Serialize, Deserialize)]
struct Pick {
    code: String,
    #[serde(default)]
    control: bool,
    net: Option<f64>,
    known: Option<Date>,
    status: String,
}

#[derive(Default, Serialize, Deserialize)]
pub struct Live {
    dates: BTreeMap<Date, Vec<Pick>>,
    #[serde(default)]
    issued_at: BTreeMap<Date, DateTime<FixedOffset>>,
    #[serde(default)]
    eligible: BTreeMap<Date, usize>,
}

#[derive(Serialize)]
pub struct LiveReport {
    pub tracked_days: usize,
    pub picks: usize,
    pub filled: usize,
    pub wins: usize,
    pub win_pct: Option<f64>,
    pub mean_net: Option<f64>,
    pub recorded_today: bool,
    pub picks_today: Option<usize>,
    pub eligible_today: Option<usize>,
    pub market_timing: Timing,
    pub control_filled: usize,
    pub issued_at: Option<DateTime<FixedOffset>>,
    pub widespread_today: Option<bool>,
    pub breadth: breadth::Report,
    pub unavailable: BTreeMap<String, usize>,
}

impl Live {
    pub fn selections(&self, day: Date) -> impl Iterator<Item = &str> {
        self.dates
            .get(&day)
            .into_iter()
            .flatten()
            .filter(|p| !p.control)
            .map(|p| p.code.as_str())
    }

    pub fn update(
        &mut self,
        site: &Path,
        market: &Market,
        issued: DateTime<FixedOffset>,
        firsts: &[&Event],
    ) -> Result<LiveReport> {
        let day = market.as_of;
        let timely = issued.date_naive() == day
            && issued.hour() >= 15
            && day.weekday().number_from_monday() <= 5;
        let pool_path = site.join("selection-pool.json");
        if timely && !self.dates.contains_key(&day) {
            let pool: BTreeSet<String> = read_json(&pool_path)?;
            let window = &market.calendar[market.calendar.len().saturating_sub(22)..];
            let mut picks = Vec::new();
            let mut eligible = 0;
            let cloud: BTreeSet<_> = firsts
                .iter()
                .filter(|e| e.date == day)
                .map(|e| e.code.as_str())
                .collect();
            for code in pool {
                let stock = market.quotes.get(&code).ok_or("选股池成分缺日线文件")?;
                let bars: Vec<_> = window.iter().map(|d| signal_bar(stock.get(d))).collect();
                if bars.len() < 21 || !bars[bars.len() - 21..].iter().all(super::valid_bar) {
                    continue;
                }
                eligible += 1;
                let selected = signals(&bars).last() == Some(&true);
                if selected || (!cloud.contains(code.as_str()) && control(&code, day)) {
                    picks.push(Pick {
                        code,
                        control: !selected,
                        net: None,
                        known: None,
                        status: "pending".into(),
                    });
                }
            }
            self.dates.insert(day, picks);
            self.eligible.insert(day, eligible);
            self.issued_at.insert(day, issued);
        }
        let mut unavailable = BTreeMap::new();
        let mut chosen = Sample::default();
        let mut others = Sample::default();
        let mut control_filled = 0;
        let (mut picks, mut filled, mut wins, mut sum) = (0, 0, 0, 0.0);
        let mut breadth_days = BTreeMap::new();
        for (&date, items) in self.dates.range_mut(..=day) {
            let mut breadth = breadth::Day::new(self.eligible.get(&date).copied().unwrap_or(0));
            for p in items {
                breadth.signals += usize::from(!p.control);
                if p.known.is_none() {
                    let outcome = market.settle(&p.code, date);
                    p.net = outcome.net;
                    p.known = outcome.known;
                    p.status = outcome.status.into();
                }
                if let Some(net) = p.net.filter(|_| p.known.is_some_and(|d| d <= day)) {
                    breadth.outcome(p.control, net);
                    let sample = if p.control {
                        control_filled += 1;
                        &mut others
                    } else {
                        &mut chosen
                    };
                    let counts = sample.days.entry(date).or_default();
                    counts.0 += 1;
                    counts.1 += usize::from(net > 0.0);
                }
                if p.control {
                    continue;
                }
                picks += 1;
                if let Some(net) = p.net.filter(|_| p.known.is_some_and(|d| d <= day)) {
                    filled += 1;
                    wins += usize::from(net > 0.0);
                    sum += net;
                } else {
                    *unavailable.entry(p.status.clone()).or_default() += 1;
                }
            }
            breadth_days.insert(date, breadth);
        }
        let picks_today = self
            .dates
            .get(&day)
            .map(|items| items.iter().filter(|p| !p.control).count());
        let eligible_today = self.eligible.get(&day).copied();
        Ok(LiveReport {
            tracked_days: self.dates.len(),
            picks,
            filled,
            wins,
            win_pct: (filled > 0).then(|| 100.0 * wins as f64 / filled as f64),
            mean_net: (filled > 0).then(|| sum / filled as f64),
            recorded_today: self.dates.contains_key(&day),
            picks_today,
            eligible_today,
            widespread_today: eligible_today
                .filter(|n| *n > 0)
                .zip(picks_today)
                .map(|(n, k)| breadth::widespread(n, k)),
            breadth: breadth::summarize(breadth_days.iter()),
            control_filled,
            market_timing: attribution(&chosen, &others),
            issued_at: self.issued_at.get(&day).copied(),
            unavailable,
        })
    }
}
