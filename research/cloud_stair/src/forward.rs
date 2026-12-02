use crate::market::{read_day, read_json, Market};
use crate::study::{metrics, paired, train, Event, Metrics, Rule};
use crate::Result;
use chrono::{DateTime, FixedOffset, NaiveDate as Date, Utc};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fs;
use std::path::Path;
use std::time::SystemTime;

#[derive(Deserialize, Serialize)]
pub struct Policy {
    pub archive_cutoff: Date,
    pub archive_candidate: Rule,
    pub archive_passed: bool,
}

pub fn policy() -> Policy {
    serde_json::from_str(include_str!("../policy.json")).expect("有效的冻结规则")
}

#[derive(Serialize, Deserialize, Clone)]
struct Forecast {
    issued_at: DateTime<FixedOffset>,
    rule: Rule,
    completed: usize,
    wins: usize,
    observed_win_pct: Option<f64>,
}

#[derive(Serialize, Deserialize)]
struct State {
    version: u32,
    raw_by_date: BTreeMap<Date, usize>,
    market_sessions: BTreeSet<Date>,
    events: BTreeMap<String, Event>,
    uncertain_starts: BTreeSet<String>,
    forecasts: BTreeMap<Date, Forecast>,
}

impl State {
    fn empty() -> Self {
        Self {
            version: 1,
            raw_by_date: BTreeMap::new(),
            market_sessions: BTreeSet::new(),
            events: BTreeMap::new(),
            uncertain_starts: BTreeSet::new(),
            forecasts: BTreeMap::new(),
        }
    }
}

#[derive(Serialize)]
struct Update<'a> {
    as_of: Date,
    first_scan: Date,
    scan_days: usize,
    missed_scan_days: Vec<Date>,
    raw_signals: usize,
    uncertain_firsts: usize,
    policy: Policy,
    baseline: Metrics,
    tracked: Metrics,
    next: Forecast,
    previously_forecast: Metrics,
    first_saved_forecast: Option<&'a Date>,
}

fn percent(x: Option<f64>) -> String {
    x.map_or_else(|| "尚无结果".to_string(), |v| format!("{v:.2}%"))
}

fn markdown(r: &Update) -> String {
    let mut report = format!(
        "# 云阶盘后研究\n\n截至 {}，从 {} 起保存了 {} 个交易日的选股记录。共 {} 次亮灯，{} 个形态的开头无法核实。\n\n",
        r.as_of, r.first_scan, r.scan_days, r.raw_signals, r.uncertain_firsts);
    report.push_str("| 条件 | 首次形态 | 已结算 | 赚钱次数 | 五日胜率 | 平均扣费收益 |\n|---|---:|---:|---:|---:|---:|\n");
    for m in [&r.baseline, &r.tracked] {
        report.push_str(&format!(
            "| {} | {} | {} | {} | {} | {} |\n",
            m.name,
            m.episodes,
            m.completed,
            m.wins,
            percent(m.rate),
            percent(m.mean_net)
        ));
    }
    report.push_str(&format!(
        "\n本次记录的后续观察条件为{}。该条件此前已结算 {} 次，其中 {} 次赚钱。真正提前记录条件后，目前已有 {} 个入选形态到期，胜率为{}。\n",
        r.next.rule.name(), r.next.completed, r.next.wins, r.previously_forecast.completed, percent(r.previously_forecast.rate)));
    report.push_str(&format!("\n记录期间缺少 {} 个交易日的扫描。五日从次日开盘算起，按公开前复权日线估算费用和成交。无法确认进出、开头不明和尚未到期的形态单列。\n\n研究工具，不构成投资建议。\n", r.missed_scan_days.len()));
    report
}

fn issued_now() -> DateTime<FixedOffset> {
    let now: DateTime<Utc> = SystemTime::now().into();
    now.with_timezone(&FixedOffset::east_opt(8 * 3600).unwrap())
}

pub fn update(site: &Path, previous: Option<&Path>, output: &Path) -> Result<()> {
    let market = Market::open(site)?;
    let mut state = match previous {
        Some(p) => read_json(p)?,
        None => State::empty(),
    };
    let last = state.raw_by_date.keys().next_back().copied();
    if state.version != 1 || last.is_some_and(|d| d > market.as_of) {
        return Err("研究版本或发布顺序不一致，保留已有结果".into());
    }
    for (&day, lists) in &market.lists.hits {
        if last.is_some_and(|date| day <= date) {
            continue;
        }
        let events = read_day(site, day, lists)?;
        state.raw_by_date.insert(day, events.len());
        for e in events {
            let key = format!("{}:{}", e.code, e.peak);
            if state.events.contains_key(&key) || state.uncertain_starts.contains(&key) {
                continue;
            }
            // A missing scan between peak and signal can hide the true first hit.
            let start = market.calendar.partition_point(|d| *d <= e.peak);
            let end = market.calendar.partition_point(|d| *d <= day);
            if market.calendar.first().is_none_or(|d| e.peak < *d)
                || market.calendar[start..end]
                    .iter()
                    .any(|d| !state.raw_by_date.contains_key(d))
            {
                state.uncertain_starts.insert(key);
            } else {
                state.events.insert(key, e);
            }
        }
    }
    for e in state.events.values_mut().filter(|e| e.known.is_none()) {
        market.settle_event(e);
    }
    let rows: Vec<_> = state.events.values().collect();
    let frozen = policy();
    let (challenger, _) = train(&rows, market.as_of);
    let convincing = challenger != Rule::All
        && paired(&rows, challenger, market.as_of)
            .interval
            .is_some_and(|[lo, _]| lo > 0.0);
    let candidate = if convincing {
        challenger
    } else {
        frozen.archive_candidate
    };
    let current = metrics(&rows, candidate, market.as_of);
    let forecast = state
        .forecasts
        .entry(market.as_of)
        .or_insert_with(|| Forecast {
            issued_at: issued_now(),
            rule: candidate,
            completed: current.completed,
            wins: current.wins,
            observed_win_pct: current.rate,
        })
        .clone();
    // The forecast must have actually existed by the signal day. A late replay cannot earn wins.
    let predeclared: Vec<_> = rows
        .iter()
        .copied()
        .filter(|e| {
            state
                .forecasts
                .range(..e.date)
                .rev()
                .find(|(_, f)| f.issued_at.date_naive() < e.date)
                .is_some_and(|(_, f)| f.rule.accepts(e))
        })
        .collect();
    let first_scan = *state.raw_by_date.keys().next().ok_or("缺少扫描日")?;
    state
        .market_sessions
        .extend(market.calendar.iter().copied().filter(|d| *d >= first_scan));
    let report = Update {
        as_of: market.as_of,
        first_scan,
        scan_days: state.raw_by_date.len(),
        missed_scan_days: state
            .market_sessions
            .iter()
            .copied()
            .filter(|d| *d >= first_scan && !state.raw_by_date.contains_key(d))
            .collect(),
        raw_signals: state.raw_by_date.values().sum(),
        uncertain_firsts: state.uncertain_starts.len(),
        baseline: metrics(&rows, Rule::All, market.as_of),
        tracked: metrics(&rows, frozen.archive_candidate, market.as_of),
        policy: frozen,
        next: forecast,
        previously_forecast: metrics(&predeclared, Rule::All, market.as_of),
        first_saved_forecast: state.forecasts.keys().next(),
    };
    fs::create_dir_all(output)?;
    fs::write(output.join("研究进展.md"), markdown(&report))?;
    fs::write(
        output.join("forward.json"),
        serde_json::to_vec_pretty(&report)?,
    )?;
    let tmp = output.join("state.tmp");
    fs::write(&tmp, serde_json::to_vec(&state)?)?;
    fs::rename(tmp, output.join("state.json"))?;
    Ok(())
}
