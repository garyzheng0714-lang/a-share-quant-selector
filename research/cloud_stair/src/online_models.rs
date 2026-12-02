use crate::models::{fit, NAMES};
use crate::study::Event;
use chrono::{DateTime, Datelike, FixedOffset, NaiveDate, Timelike};
use serde::{Deserialize, Serialize};
use std::collections::{BTreeMap, BTreeSet};
use std::fmt::Write;

#[derive(Default, Serialize, Deserialize)]
pub struct OnlineState {
    days: BTreeMap<NaiveDate, Issue>,
}

impl OnlineState {
    pub fn selections(&self, day: NaiveDate) -> impl Iterator<Item = (&str, [bool; 2])> {
        self.days
            .get(&day)
            .into_iter()
            .flat_map(|issue| &issue.forecasts)
            .filter(|f| f.selected.contains(&true))
            .map(|f| (f.code.as_str(), f.selected))
    }
}

#[derive(Serialize, Deserialize)]
struct Issue {
    issued_at: DateTime<FixedOffset>,
    training_rows: usize,
    training_days: usize,
    thresholds: Option<[f64; 2]>,
    forecasts: Vec<Forecast>,
}

#[derive(Serialize, Deserialize)]
struct Forecast {
    code: String,
    peak: NaiveDate,
    scores: [f64; 2],
    selected: [bool; 2],
    settled: Option<Outcome>,
}

#[derive(Serialize, Deserialize)]
struct Outcome {
    known: NaiveDate,
    #[serde(flatten)]
    result: Resolution,
}

// 已结算记录沿用原来的 known、net_pct 格式。无法成交的记录保存行情明确给出的原因。
#[derive(Serialize, Deserialize)]
#[serde(untagged)]
enum Resolution {
    Priced { net_pct: f64 },
    Unavailable { reason: String },
}

impl Outcome {
    fn observed(event: &Event, through: NaiveDate) -> Option<Self> {
        let known = event
            .known
            .filter(|day| *day > event.date && *day <= through)?;
        let result = match event.status.as_str() {
            "ok" => Resolution::Priced {
                net_pct: event.net.filter(|r| r.is_finite())?,
            },
            "entry_blocked" | "entry_unpriced" | "exit_unconfirmed" | "lot_unaffordable" => {
                Resolution::Unavailable {
                    reason: event.status.clone(),
                }
            }
            _ => return None,
        };
        Some(Self { known, result })
    }
}

#[derive(Serialize)]
pub struct OnlineReport {
    as_of: NaiveDate,
    issued_at: Option<DateTime<FixedOffset>>,
    training_rows: usize,
    training_days: usize,
    scored_today: usize,
    models: [Totals; 2],
}

#[derive(Default, Serialize)]
struct Totals {
    name: &'static str,
    selected_today: usize,
    selected_total: usize,
    pending: usize,
    unavailable: usize,
    settled: usize,
    wins: usize,
    win_rate_pct: Option<f64>,
    mean_net_pct: Option<f64>,
}

pub fn refresh(
    state: &mut OnlineState,
    rows: &[&Event],
    as_of: NaiveDate,
    issued_at: DateTime<FixedOffset>,
) -> OnlineReport {
    let china = FixedOffset::east_opt(8 * 3600).expect("UTC+8");
    let local = issued_at.with_timezone(&china);
    let local_day = local.date_naive();
    let through = if local.hour() < 15 {
        as_of.min(local_day.pred_opt().unwrap_or(local_day))
    } else {
        as_of.min(local_day)
    };
    let timely =
        as_of == local_day && local.hour() >= 15 && local.weekday().number_from_monday() <= 5;

    // 同一股票、同一前峰只取最早信号。先确定形态，再看成交与结算状态。
    let mut first: Vec<_> = rows.iter().copied().filter(|e| e.date <= through).collect();
    first.sort_by_key(|e| (e.date, &e.code, e.peak));
    let mut seen = BTreeSet::new();
    first.retain(|e| seen.insert((&e.code, e.peak)));

    let (training_rows, training_days) = if let Some(issue) = state.days.get(&as_of) {
        (issue.training_rows, issue.training_days)
    } else {
        let model = fit(&first, through);
        let (n, days) = model.as_ref().map_or((0, 0), |m| (m.n, m.days));
        if timely {
            let mut issue = Issue {
                issued_at: local,
                training_rows: n,
                training_days: days,
                thresholds: None,
                forecasts: Vec::new(),
            };
            if let Some(model) = model.filter(|m| m.n >= 30 && m.days >= 10) {
                let already_issued: BTreeSet<_> = state
                    .days
                    .values()
                    .flat_map(|past| past.forecasts.iter().map(|f| (f.code.as_str(), f.peak)))
                    .collect();
                issue.thresholds = Some(model.thresholds);
                for &event in first.iter().filter(|e| e.date == as_of) {
                    if already_issued.contains(&(event.code.as_str(), event.peak)) {
                        continue;
                    }
                    if let Some(scores) = model.scores(event) {
                        issue.forecasts.push(Forecast {
                            code: event.code.clone(),
                            peak: event.peak,
                            scores,
                            selected: std::array::from_fn(|i| scores[i] >= model.thresholds[i]),
                            settled: None,
                        });
                    }
                }
            }
            // 冷启动和没有信号的首发同样封存，重跑时不能补入当时没有的预测。
            state.days.insert(as_of, issue);
        }
        (n, days)
    };

    let observed: BTreeMap<_, _> = first
        .iter()
        .map(|e| ((e.date, e.code.as_str(), e.peak), *e))
        .collect();
    for (&day, issue) in state.days.range_mut(..=through) {
        for forecast in &mut issue.forecasts {
            if forecast.settled.is_none() {
                forecast.settled = observed
                    .get(&(day, forecast.code.as_str(), forecast.peak))
                    .and_then(|event| Outcome::observed(event, through));
            }
        }
    }
    let mut models = NAMES.map(|name| Totals {
        name,
        ..Totals::default()
    });
    let mut net_sum = [0.0; 2];
    for (&day, issue) in state.days.range(..=through) {
        for f in &issue.forecasts {
            for (i, totals) in models.iter_mut().enumerate() {
                if !f.selected[i] {
                    continue;
                }
                totals.selected_total += 1;
                totals.selected_today += usize::from(day == as_of);
                match f
                    .settled
                    .as_ref()
                    .filter(|o| o.known <= through)
                    .map(|o| &o.result)
                {
                    Some(Resolution::Priced { net_pct }) => {
                        totals.settled += 1;
                        totals.wins += usize::from(*net_pct > 0.0);
                        net_sum[i] += net_pct;
                    }
                    Some(Resolution::Unavailable { .. }) => totals.unavailable += 1,
                    None => totals.pending += 1,
                }
            }
        }
    }
    for (i, totals) in models.iter_mut().enumerate() {
        if totals.settled > 0 {
            totals.win_rate_pct = Some(100.0 * totals.wins as f64 / totals.settled as f64);
            totals.mean_net_pct = Some(net_sum[i] / totals.settled as f64);
        }
    }
    let today = state.days.get(&as_of).filter(|_| as_of <= through);
    OnlineReport {
        as_of,
        issued_at: today.map(|issue| issue.issued_at),
        training_rows,
        training_days,
        scored_today: today.map_or(0, |issue| issue.forecasts.len()),
        models,
    }
}

impl OnlineReport {
    pub fn markdown(&self) -> String {
        let mut out = format!(
            "### 新模型盘后跟踪\n\n截至 {}，训练样本 {} 条，来自 {} 个信号日。\n\n",
            self.as_of, self.training_rows, self.training_days
        );
        match self.issued_at {
            None => out.push_str("当日没有收盘后实际发布的预测记录。\n"),
            Some(time) if self.training_rows < 30 || self.training_days < 10 => {
                let _ = writeln!(
                    out,
                    "当日 {} 发布时，训练样本尚未达到 30 条和 10 个信号日。",
                    time.format("%H:%M:%S")
                );
            }
            Some(time) => {
                let _ = writeln!(
                    out,
                    "当日 {} 首次发布，共记录 {} 条可评分信号。",
                    time.format("%H:%M:%S"),
                    self.scored_today
                );
            }
        }
        out.push_str("\n| 模型 | 当日入选 | 累计提前入选 | 未到期或待确认 | 无法成交或报价 | 已成交结算 | 获利 | 胜率 | 平均扣费后收益 |\n|---|---:|---:|---:|---:|---:|---:|---:|---:|\n");
        for m in &self.models {
            let pct = |v: Option<f64>| v.map_or_else(|| "—".to_owned(), |n| format!("{n:.2}%"));
            let _ = writeln!(
                out,
                "| {} | {} | {} | {} | {} | {} | {} | {} | {} |",
                m.name,
                m.selected_today,
                m.selected_total,
                m.pending,
                m.unavailable,
                m.settled,
                m.wins,
                pct(m.win_rate_pct),
                pct(m.mean_net_pct)
            );
        }
        out
    }
}

#[cfg(test)]
mod tests {
    use super::*;
    use chrono::Days;

    fn date(day: u32) -> NaiveDate {
        NaiveDate::from_ymd_opt(2025, 3, day).unwrap()
    }

    fn time(day: u32, hour_utc: u32) -> DateTime<FixedOffset> {
        date(day)
            .and_hms_opt(hour_utc, 0, 0)
            .unwrap()
            .and_utc()
            .fixed_offset()
    }

    fn event(code: String, day: NaiveDate, known: NaiveDate, net: f64) -> Event {
        Event {
            code,
            date: day,
            peak: day - Days::new(10),
            close: 10.0,
            peak_high: 10.1,
            pct: Some(0.4),
            wave: 13.0,
            rsi: Some(45.0),
            oversold: false,
            net: Some(net),
            benchmark: Some(0.0),
            known: Some(known),
            status: "ok".into(),
            shape: Some([0.1; 4]),
        }
    }

    #[test]
    fn early_late_and_cold_start_runs_do_not_backfill() {
        let mut state = OnlineState::default();
        refresh(&mut state, &[], date(17), time(17, 6));
        refresh(&mut state, &[], date(17), time(18, 8));
        assert!(state.days.is_empty());
        let first = refresh(&mut state, &[], date(17), time(17, 7)).markdown();
        let repeated = refresh(&mut state, &[], date(17), time(18, 9)).markdown();
        assert_eq!(first, repeated);
        let issue = &state.days[&date(17)];
        assert_eq!(issue.issued_at.hour(), 15);
        assert!(issue.thresholds.is_none() && issue.forecasts.is_empty());
    }

    #[test]
    fn freezes_first_scores_and_settles_known_labels_exactly_once() {
        let mut events = Vec::new();
        for (i, day) in [3, 4, 5, 6, 7, 10, 11, 12, 13, 14].into_iter().enumerate() {
            for j in 0..3 {
                let signal = date(day) - Days::new(14);
                events.push(event(
                    format!("train{i}-{j}"),
                    signal,
                    date(day),
                    if j == 0 { -1.0 } else { 1.0 },
                ));
            }
        }
        events.push(event("sample".into(), date(17), date(25), 1.5));
        let mut state = OnlineState::default();
        let rows: Vec<_> = events.iter().collect();
        let today = refresh(&mut state, &rows, date(17), time(17, 8));
        assert_eq!(
            (today.training_rows, today.training_days, today.scored_today),
            (30, 10, 1)
        );
        for m in &today.models {
            assert_eq!((m.selected_today, m.selected_total, m.settled), (1, 1, 0));
        }
        events.push(event("late".into(), date(17), date(25), 100.0));
        let rows: Vec<_> = events.iter().collect();
        assert_eq!(
            refresh(&mut state, &rows, date(17), time(17, 10)).markdown(),
            today.markdown()
        );
        assert_eq!(
            refresh(&mut state, &rows, date(24), time(24, 8)).models[0].settled,
            0
        );
        let matured = refresh(&mut state, &rows, date(25), time(25, 8));
        for m in &matured.models {
            assert_eq!(
                (m.selected_today, m.selected_total, m.settled, m.wins),
                (0, 1, 1, 1)
            );
            assert_eq!((m.win_rate_pct, m.mean_net_pct), (Some(100.0), Some(1.5)));
        }
        assert_eq!(
            refresh(&mut state, &rows, date(25), time(25, 11)).markdown(),
            matured.markdown()
        );
        assert_eq!(
            refresh(&mut state, &rows, date(17), time(26, 8)).markdown(),
            today.markdown()
        );
    }

    #[test]
    fn counts_dated_execution_failures_once_and_preserves_legacy_settlements() {
        use serde_json::json;
        let statuses = [
            "entry_blocked",
            "entry_unpriced",
            "exit_unconfirmed",
            "lot_unaffordable",
            "quotes_missing",
        ];
        let mut events = Vec::new();
        let mut forecasts = vec![json!({
            "code": "old", "peak": date(7), "scores": [0.7, 0.8], "selected": [true, true],
            "settled": {"known": date(18), "net_pct": 1.5}
        })];
        for (i, status) in statuses.iter().enumerate() {
            let mut e = event(i.to_string(), date(17), date(19), 0.0);
            e.status = status.to_string();
            e.net = None;
            if *status == "quotes_missing" {
                e.known = None;
            }
            forecasts.push(json!({
                "code": e.code, "peak": e.peak, "scores": [0.7, 0.2],
                "selected": [true, false], "settled": null
            }));
            events.push(e);
        }
        let mut state: OnlineState = serde_json::from_value(json!({"days": {"2025-03-17": {
            "issued_at": time(17, 8), "training_rows": 30, "training_days": 10,
            "thresholds": [0.5, 0.5], "forecasts": forecasts
        }}}))
        .unwrap();
        let rows: Vec<_> = events.iter().collect();
        let prior = refresh(&mut state, &rows, date(18), time(18, 8));
        assert_eq!(
            (
                prior.models[0].pending,
                prior.models[0].unavailable,
                prior.models[0].settled
            ),
            (5, 0, 1)
        );
        let report = refresh(&mut state, &rows, date(19), time(19, 8));
        let a = &report.models[0];
        assert_eq!(
            (
                a.selected_total,
                a.pending,
                a.unavailable,
                a.settled,
                a.wins
            ),
            (6, 1, 4, 1, 1)
        );
        assert_eq!((a.win_rate_pct, a.mean_net_pct), (Some(100.0), Some(1.5)));
        let b = &report.models[1];
        assert_eq!(
            (b.selected_total, b.pending, b.unavailable, b.settled),
            (1, 0, 0, 1)
        );
        let record = serde_json::to_value(&state).unwrap();
        for (i, status) in statuses[..4].iter().enumerate() {
            let outcome = &record["days"]["2025-03-17"]["forecasts"][i + 1]["settled"];
            assert_eq!(outcome, &json!({"known": date(19), "reason": status}));
        }
        let mut restored: OnlineState = serde_json::from_value(record).unwrap();
        assert_eq!(
            refresh(&mut restored, &[], date(19), time(19, 10)).markdown(),
            report.markdown()
        );
        assert_eq!(
            refresh(&mut restored, &[], date(18), time(20, 8)).markdown(),
            prior.markdown()
        );
    }
}
