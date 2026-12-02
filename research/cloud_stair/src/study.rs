use chrono::{Datelike, NaiveDate as Date};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};

#[derive(Clone, Debug, Serialize, Deserialize)]
pub struct Event {
    pub code: String,
    pub date: Date,
    pub peak: Date,
    pub close: f64,
    pub peak_high: f64,
    pub pct: Option<f64>,
    pub wave: f64,
    pub rsi: Option<f64>,
    pub oversold: bool,
    pub net: Option<f64>,
    pub benchmark: Option<f64>,
    pub known: Option<Date>,
    pub status: String,
    #[serde(default, skip_serializing_if = "Option::is_none")]
    pub shape: Option<[f64; 4]>,
}

/// Choose the first observable signal before looking at any execution outcome.
pub fn episodes(mut rows: Vec<Event>) -> Vec<Event> {
    rows.sort_by(|a, b| (a.date, &a.code).cmp(&(b.date, &b.code)));
    let mut seen = BTreeSet::new();
    rows.retain(|e| seen.insert((e.code.clone(), e.peak)));
    rows
}

#[derive(Clone, Copy, PartialEq, Eq, Debug, Serialize, Deserialize)]
#[serde(rename_all = "snake_case")]
pub enum Rule {
    All,
    Down,
    BelowPeak,
    ModerateWave,
    CoolRsi,
    DownBelowPeak,
    RisingBreakout,
    Oversold,
}

pub const RULES: [Rule; 8] = [
    Rule::All,
    Rule::Down,
    Rule::BelowPeak,
    Rule::ModerateWave,
    Rule::CoolRsi,
    Rule::DownBelowPeak,
    Rule::RisingBreakout,
    Rule::Oversold,
];

impl Rule {
    pub fn name(self) -> &'static str {
        match self {
            Self::All => "全部云阶",
            Self::Down => "当天收平或下跌",
            Self::BelowPeak => "收盘仍在前峰或以下",
            Self::ModerateWave => "第一波涨幅不超过45%",
            Self::CoolRsi => "六日相对强弱指标不超过60",
            Self::DownBelowPeak => "当天收平或下跌且仍在前峰或以下",
            Self::RisingBreakout => "当天上涨且收盘站上前峰",
            Self::Oversold => "同时命中超卖反弹组合",
        }
    }

    pub fn accepts(self, e: &Event) -> bool {
        let below = e.close <= e.peak_high;
        let down = e.pct.is_some_and(|x| x <= 0.0);
        match self {
            Self::All => true,
            Self::Down => down,
            Self::BelowPeak => below,
            Self::ModerateWave => e.wave <= 45.0,
            Self::CoolRsi => e.rsi.is_some_and(|x| x <= 60.0),
            Self::DownBelowPeak => down && below,
            Self::RisingBreakout => e.pct.is_some_and(|x| x > 0.0) && !below,
            Self::Oversold => e.oversold,
        }
    }
}

pub(crate) type MonthTotals = BTreeMap<(i32, u32), (usize, f64)>;

fn add_month(groups: &mut MonthTotals, date: Date, value: f64) {
    let group = groups.entry((date.year(), date.month())).or_default();
    group.0 += 1;
    group.1 += value;
}

/// Ratio of sums, with a delete-one-calendar-month jackknife. Unit is percentage points.
pub(crate) fn interval(groups: &MonthTotals) -> Option<[f64; 2]> {
    if groups.len() < 24 {
        return None;
    }
    let n: usize = groups.values().map(|g| g.0).sum();
    let sum: f64 = groups.values().map(|g| g.1).sum();
    let leave_out: Vec<_> = groups
        .values()
        .map(|(k, s)| (sum - s) / (n - k) as f64)
        .collect();
    let m = leave_out.len() as f64;
    let center = leave_out.iter().sum::<f64>() / m;
    let se = ((m - 1.0) / m * leave_out.iter().map(|x| (x - center).powi(2)).sum::<f64>()).sqrt();
    let estimate = sum / n as f64;
    Some([estimate - 1.96 * se, estimate + 1.96 * se])
}

fn avg(sum: f64, n: usize) -> Option<f64> {
    (n > 0).then(|| sum / n as f64)
}

pub fn quantile(sorted: &[f64], fraction: f64) -> Option<f64> {
    if sorted.is_empty() {
        return None;
    }
    let idx = fraction * (sorted.len() - 1) as f64;
    let lo = idx.floor() as usize;
    Some(sorted[lo] + idx.fract() * (sorted[idx.ceil() as usize] - sorted[lo]))
}

#[derive(Serialize)]
pub struct Metrics {
    pub rule: Rule,
    pub name: &'static str,
    pub episodes: usize,
    pub completed: usize,
    pub wins: usize,
    pub days: usize,
    pub months: usize,
    pub rate: Option<f64>,
    pub interval: Option<[f64; 2]>,
    pub mean_net: Option<f64>,
    pub median_net: Option<f64>,
    pub p10_net: Option<f64>,
    pub benchmark_pairs: usize,
    pub benchmark_positive_rate: Option<f64>,
    pub mean_net_excess: Option<f64>,
    pub unavailable: BTreeMap<String, usize>,
}

pub fn metrics(rows: &[&Event], rule: Rule, as_of: Date) -> Metrics {
    let mut months = MonthTotals::new();
    let mut days = BTreeSet::new();
    let mut returns = Vec::new();
    let mut unavailable = BTreeMap::new();
    let (mut episodes, mut wins, mut pairs, mut index_wins, mut excess) = (0, 0, 0, 0, 0.0);
    for e in rows
        .iter()
        .copied()
        .filter(|e| e.date <= as_of && rule.accepts(e))
    {
        episodes += 1;
        let Some(net) = e.net.filter(|_| e.known.is_some_and(|day| day <= as_of)) else {
            let reason = if e.known.is_some_and(|day| day > as_of) {
                "pending"
            } else {
                &e.status
            };
            *unavailable.entry(reason.to_owned()).or_default() += 1;
            continue;
        };
        returns.push(net);
        wins += usize::from(net > 0.0);
        add_month(&mut months, e.date, if net > 0.0 { 100.0 } else { 0.0 });
        days.insert(e.date);
        if let Some(b) = e.benchmark {
            pairs += 1;
            index_wins += usize::from(b > 0.0);
            excess += net - b;
        }
    }
    returns.sort_by(f64::total_cmp);
    let n = returns.len();
    Metrics {
        rule,
        name: rule.name(),
        episodes,
        completed: n,
        wins,
        days: days.len(),
        months: months.len(),
        rate: avg(100.0 * wins as f64, n),
        interval: interval(&months).map(|[lo, hi]| [lo.max(0.0), hi.min(100.0)]),
        mean_net: avg(returns.iter().sum(), n),
        median_net: quantile(&returns, 0.5),
        p10_net: quantile(&returns, 0.1),
        benchmark_pairs: pairs,
        benchmark_positive_rate: avg(100.0 * index_wins as f64, pairs),
        mean_net_excess: avg(excess, pairs),
        unavailable,
    }
}

#[derive(Serialize)]
pub struct Paired {
    pub days: usize,
    pub months: usize,
    pub lift_pp: Option<f64>,
    pub interval: Option<[f64; 2]>,
}

/// Accepted versus rejected cloud events on the same day, each shared date weighted equally.
pub fn paired(rows: &[&Event], rule: Rule, as_of: Date) -> Paired {
    paired_by(rows, as_of, |e| rule.accepts(e))
}

pub fn paired_by(rows: &[&Event], as_of: Date, accepted: impl Fn(&Event) -> bool) -> Paired {
    let mut daily: BTreeMap<Date, [(usize, usize); 2]> = BTreeMap::new();
    for e in rows {
        if e.date > as_of || !e.known.is_some_and(|d| d <= as_of) {
            continue;
        }
        if let Some(net) = e.net {
            let bucket = &mut daily.entry(e.date).or_default()[usize::from(accepted(e))];
            bucket.0 += 1;
            bucket.1 += usize::from(net > 0.0);
        }
    }
    paired_dates(daily)
}

pub fn paired_dates(daily: BTreeMap<Date, [(usize, usize); 2]>) -> Paired {
    let mut months = MonthTotals::new();
    for (day, [(n0, w0), (n1, w1)]) in daily {
        if n0 > 0 && n1 > 0 {
            add_month(
                &mut months,
                day,
                100.0 * (w1 as f64 / n1 as f64 - w0 as f64 / n0 as f64),
            );
        }
    }
    let days = months.values().map(|g| g.0).sum();
    Paired {
        days,
        months: months.len(),
        lift_pp: avg(months.values().map(|g| g.1).sum(), days),
        interval: interval(&months),
    }
}

pub fn sufficient(m: &Metrics, baseline: &Metrics) -> bool {
    m.completed >= 150 && m.days >= 60 && m.months >= 24 && m.completed * 20 >= baseline.completed
}

pub fn train(rows: &[&Event], as_of: Date) -> (Rule, Vec<Metrics>) {
    let table: Vec<_> = RULES.iter().map(|r| metrics(rows, *r, as_of)).collect();
    let mut chosen = Rule::All;
    let mut best = f64::NEG_INFINITY;
    for m in &table {
        if let Some([low, _]) = m.interval {
            if sufficient(m, &table[0]) && m.mean_net.is_some_and(|x| x > 0.0) && low > best {
                best = low;
                chosen = m.rule;
            }
        }
    }
    (chosen, table)
}

#[derive(Serialize)]
pub struct Comparison {
    pub start: Date,
    pub as_of: Date,
    pub baseline: Metrics,
    pub candidate: Metrics,
    pub same_day: Paired,
}

impl Comparison {
    fn passes(&self) -> bool {
        sufficient(&self.candidate, &self.baseline)
            && self.candidate.rate > self.baseline.rate
            && self.candidate.mean_net.is_some_and(|x| x > 0.0)
    }
}

pub fn compare(rows: &[Event], start: Date, end: Date, rule: Rule) -> Comparison {
    let window: Vec<_> = rows
        .iter()
        .filter(|e| e.date >= start && e.date <= end)
        .collect();
    Comparison {
        start,
        as_of: end,
        baseline: metrics(&window, Rule::All, end),
        candidate: metrics(&window, rule, end),
        same_day: paired(&window, rule, end),
    }
}

#[derive(Serialize)]
pub struct Study {
    pub signal_count: usize,
    pub episodes: usize,
    pub first: Date,
    pub last: Date,
    pub selected: Rule,
    pub screening_passed: bool,
    pub training: Vec<Metrics>,
    pub checks: Vec<Comparison>,
}

pub fn historical(rows: Vec<Event>, cutoff: Date) -> Result<Study, String> {
    if cutoff.year() < 2022 || rows.iter().any(|e| e.date > cutoff) {
        return Err("档案日期与检验期不符".into());
    }
    let signal_count = rows.len();
    let firsts = episodes(rows);
    let first = firsts.first().ok_or("档案没有信号")?.date;
    let last = firsts.last().unwrap().date;
    let date = |y, m, d| Date::from_ymd_opt(y, m, d).unwrap();
    let refs: Vec<_> = firsts.iter().collect();
    let (selected, training) = train(&refs, date(2014, 12, 31));
    let checks = vec![
        compare(&firsts, date(2015, 1, 1), date(2018, 12, 31), selected),
        compare(&firsts, date(2019, 1, 1), date(2021, 12, 31), selected),
        compare(&firsts, date(2022, 1, 1), cutoff, selected),
    ];
    let screening_passed = selected != Rule::All
        && checks.iter().all(Comparison::passes)
        && checks
            .last()
            .unwrap()
            .same_day
            .interval
            .is_some_and(|x| x[0] > 0.0);
    Ok(Study {
        signal_count,
        episodes: firsts.len(),
        first,
        last,
        selected,
        screening_passed,
        training,
        checks,
    })
}

#[cfg(test)]
mod tests {
    use super::*;

    fn event(date: &str, peak: &str, known: &str, net: f64) -> Event {
        Event {
            code: "600001".into(),
            date: date.parse().unwrap(),
            peak: peak.parse().unwrap(),
            close: 9.9,
            peak_high: 10.0,
            pct: Some(-1.0),
            wave: 32.0,
            rsi: Some(55.0),
            oversold: false,
            net: Some(net),
            benchmark: None,
            known: Some(known.parse().unwrap()),
            status: "ok".into(),
            shape: None,
        }
    }

    #[test]
    fn first_unfilled_event_cannot_be_replaced_by_later_winner() {
        let mut first = event("2014-12-22", "2014-12-11", "2014-12-23", 0.0);
        first.net = None;
        first.status = "entry_blocked".into();
        let later = event("2014-12-23", "2014-12-11", "2014-12-31", 15.0);
        let unfinished = event("2014-12-29", "2014-12-19", "2015-01-07", 50.0);
        let rows = episodes(vec![later, unfinished, first]);
        let cutoff = "2014-12-31".parse().unwrap();
        let x = metrics(&rows.iter().collect::<Vec<_>>(), Rule::All, cutoff);
        assert_eq!((x.episodes, x.completed, x.wins), (2, 0, 0));
        assert_eq!(x.unavailable["pending"], 1);
        assert_eq!(x.unavailable["entry_blocked"], 1);
        assert!(x.rate.is_none());
    }

    #[test]
    fn matched_dates_use_rejected_peers_and_give_each_date_one_vote() {
        let cutoff = "2022-02-12".parse().unwrap();
        let first = event("2022-01-03", "2021-12-15", "2022-01-12", 1.0);
        let mut rejected = first.clone();
        rejected.pct = Some(1.0);
        rejected.net = Some(-1.0);
        let mut second = first.clone();
        second.date = "2022-02-01".parse().unwrap();
        second.known = Some(cutoff);
        second.net = Some(-1.0);
        let mut other = second.clone();
        other.pct = Some(2.0);
        other.net = Some(2.0);
        let x = paired(
            &[&first, &rejected, &second, &second, &second, &other],
            Rule::Down,
            cutoff,
        );
        assert_eq!(x.days, 2);
        assert_eq!(x.lift_pp, Some(0.0));
        assert!(x.interval.is_none());
    }

    #[test]
    fn sparse_groups_and_returns_not_known_at_fit_time_cannot_win_selection() {
        let cutoff = "2014-12-31".parse().unwrap();
        let all = event("2014-12-22", "2014-12-15", "2015-01-08", 200.0);
        let refs = vec![&all; 300];
        let (rule, train) = train(&refs, cutoff);
        assert_eq!(rule, Rule::All);
        assert!(train
            .iter()
            .all(|m| m.completed == 0 && m.interval.is_none()));
    }
}
