use crate::features::vector;
use crate::study::{episodes, metrics, paired_by, Event, Metrics, Paired, Rule};
use crate::{analog, continuous, Result};
use chrono::NaiveDate as Date;
use serde::{Deserialize, Serialize};
use std::collections::BTreeSet;

pub const NAMES: [&str; 2] = ["连续概率模型", "相似形态模型"];

#[derive(Serialize, Deserialize)]
pub struct Fitted {
    continuous: continuous::Model,
    analog: analog::Model,
    pub n: usize,
    pub days: usize,
    pub thresholds: [f64; 2],
    base_rate: f64,
    trained_through: Date,
}

impl Fitted {
    pub fn scores(&self, e: &Event) -> Option<[f64; 2]> {
        let x = vector(e)?;
        Some([self.continuous.score(&x), self.analog.score(&x)])
    }
}

pub fn fit(rows: &[&Event], through: Date) -> Option<Fitted> {
    let mut days = BTreeSet::new();
    let mut x = Vec::new();
    let mut y = Vec::new();
    for e in rows {
        if e.date > through || !e.known.is_some_and(|d| d > e.date && d <= through) {
            continue;
        }
        if let (Some(values), Some(net)) = (vector(e), e.net) {
            x.push(values);
            y.push(net > 0.0);
            days.insert(e.date);
        }
    }
    if x.is_empty() {
        return None;
    }
    let continuous = continuous::fit(&x, &y);
    let analog = analog::fit(&x, &y);
    let top_fifth = |mut scores: Vec<f64>| {
        scores.sort_by(f64::total_cmp);
        scores[scores.len() * 4 / 5]
    };
    let thresholds = [
        top_fifth(x.iter().map(|v| continuous.score(v)).collect()),
        top_fifth(x.iter().map(|v| analog.score(v)).collect()),
    ];
    Some(Fitted {
        continuous,
        analog,
        n: x.len(),
        days: days.len(),
        thresholds,
        trained_through: through,
        base_rate: y.iter().filter(|v| **v).count() as f64 / y.len() as f64,
    })
}

#[derive(Serialize)]
pub struct ModelResult {
    pub name: &'static str,
    pub selected: Metrics,
    pub matched: Paired,
    pub adjusted_interval: Option<[f64; 2]>,
    pub mean_forecast_pct: Option<f64>,
    pub brier: Option<f64>,
    pub baseline_brier: Option<f64>,
}

#[derive(Serialize)]
pub struct Window {
    pub start: Date,
    pub end: Date,
    pub trained_through: Date,
    pub training_samples: usize,
    pub incomplete_features: usize,
    pub baseline: Metrics,
    pub original_filter: Metrics,
    pub models: [ModelResult; 2],
}

pub fn evaluate(model: &Fitted, events: &[Event], start: Date, end: Date) -> Result<Window> {
    if start <= model.trained_through || start > end {
        return Err("训练和评估时间重叠".into());
    }
    let all: Vec<_> = events
        .iter()
        .filter(|e| e.date >= start && e.date <= end)
        .collect();
    let valid: Vec<_> = all
        .iter()
        .copied()
        .filter(|e| vector(e).is_some())
        .collect();
    let baseline = metrics(&valid, Rule::All, end);
    let original_filter = metrics(&valid, crate::forward::policy().archive_candidate, end);
    let models = std::array::from_fn(|i| {
        let mut selected = Vec::new();
        let (mut brier, mut base_brier, mut forecast, mut selected_done) = (0.0, 0.0, 0.0, 0);
        for &e in &valid {
            let p = model.scores(e).unwrap()[i];
            let accepted = p >= model.thresholds[i];
            if accepted {
                selected.push(e);
            }
            if let Some(net) = e.net.filter(|_| e.known.is_some_and(|d| d <= end)) {
                let truth = if net > 0.0 { 1.0 } else { 0.0 };
                brier += (p - truth).powi(2);
                base_brier += (model.base_rate - truth).powi(2);
                if accepted {
                    forecast += p;
                    selected_done += 1;
                }
            }
        }
        let matched = paired_by(&valid, end, |e| {
            model.scores(e).unwrap()[i] >= model.thresholds[i]
        });
        // Bonferroni across the two prespecified model comparisons (two-sided 97.5% interval).
        let adjusted_interval = matched
            .interval
            .zip(matched.lift_pp)
            .map(|([lo, _], mean)| {
                let width = (mean - lo) * 2.241_403 / 1.96;
                [mean - width, mean + width]
            });
        ModelResult {
            name: NAMES[i],
            selected: metrics(&selected, Rule::All, end),
            matched,
            adjusted_interval,
            mean_forecast_pct: (selected_done > 0).then(|| 100.0 * forecast / selected_done as f64),
            brier: (baseline.completed > 0).then(|| brier / baseline.completed as f64),
            baseline_brier: (baseline.completed > 0)
                .then(|| base_brier / baseline.completed as f64),
        }
    });
    Ok(Window {
        start,
        end,
        trained_through: model.trained_through,
        training_samples: model.n,
        incomplete_features: all.len() - valid.len(),
        baseline,
        original_filter,
        models,
    })
}

#[derive(Serialize)]
pub struct Experiment {
    train_through: Date,
    samples: usize,
    signal_days: usize,
    thresholds: [f64; 2],
    pub checks: Vec<Window>,
    pub expanding_checks: Vec<Window>,
    pub passed: [bool; 2],
}

pub fn study(raw: Vec<Event>, cutoff: Date) -> Result<(Fitted, Fitted, Experiment)> {
    let rows = episodes(raw);
    if rows.iter().any(|e| e.date > cutoff) {
        return Err("档案含截止日以后的信号".into());
    }
    let d = |s: &str| s.parse::<Date>().unwrap();
    let cutoff_fit = d("2014-12-31");
    let refs: Vec<_> = rows.iter().collect();
    let fitted = fit(&refs, cutoff_fit).ok_or("没有可用训练样本")?;
    let checks = vec![
        evaluate(&fitted, &rows, d("2015-01-01"), d("2018-12-31"))?,
        evaluate(&fitted, &rows, d("2019-01-01"), d("2021-12-31"))?,
        evaluate(&fitted, &rows, d("2022-01-01"), cutoff)?,
    ];
    let passed = std::array::from_fn(|i| {
        checks.iter().all(|w| {
            let m = &w.models[i].selected;
            crate::study::sufficient(m, &w.baseline)
                && m.rate > w.baseline.rate
                && m.mean_net.is_some_and(|x| x > 0.0)
        }) && checks.last().unwrap().models[i]
            .adjusted_interval
            .is_some_and(|x| x[0] > 0.0)
    });
    let mut expanding_checks = Vec::new();
    for window in &checks[1..] {
        let through = window.start.pred_opt().ok_or("无效时间边界")?;
        let refit = fit(&refs, through).ok_or("没有可用扩展训练样本")?;
        expanding_checks.push(evaluate(&refit, &rows, window.start, window.end)?);
    }
    let updated = fit(&refs, cutoff).ok_or("没有可用训练样本")?;
    let result = Experiment {
        train_through: cutoff_fit,
        samples: fitted.n,
        signal_days: fitted.days,
        thresholds: fitted.thresholds,
        checks,
        expanding_checks,
        passed,
    };
    Ok((fitted, updated, result))
}
