use crate::study::{interval, MonthTotals};
use chrono::{Datelike, NaiveDate};
use serde::Serialize;

#[derive(Default)]
struct Settled {
    count: usize,
    wins: usize,
    sum: f64,
}

#[derive(Default)]
pub(super) struct Day {
    pub eligible: usize,
    pub signals: usize,
    picks: Settled,
    others: Settled,
}

impl Day {
    pub fn new(eligible: usize) -> Self {
        Self {
            eligible,
            ..Self::default()
        }
    }

    pub fn outcome(&mut self, control: bool, net: f64) {
        let group = if control {
            &mut self.others
        } else {
            &mut self.picks
        };
        group.count += 1;
        group.wins += usize::from(net > 0.0);
        group.sum += net;
    }
}

pub(super) fn widespread(eligible: usize, signals: usize) -> bool {
    eligible > 0 && signals >= eligible.div_ceil(10)
}

#[derive(Default, Serialize)]
pub struct Band {
    pub observed_days: usize,
    pub settled_days: usize,
    pub signals: usize,
    pub completed: usize,
    pub wins: usize,
    pub rate_pct: Option<f64>,
    pub equal_day_rate_pct: Option<f64>,
    pub mean_net_pct: Option<f64>,
    pub paired_completed: usize,
    pub paired_win_pct: Option<f64>,
    pub same_date_pool_pct: Option<f64>,
    pub paired_days: usize,
    pub equal_day_pair_lift_pp: Option<f64>,
    pub months_with_settlements: usize,
    pub rate_interval_pct: Option<[f64; 2]>,
    pub same_date_lift_interval_pp: Option<[f64; 2]>,
}

#[derive(Serialize)]
pub struct Report {
    pub below_tenth: Band,
    pub at_least_tenth: Band,
}

pub(super) fn summarize<'a>(days: impl Iterator<Item = (&'a NaiveDate, &'a Day)>) -> Report {
    let mut bands = [Band::default(), Band::default()];
    let mut sum = [0.0; 2];
    let mut paired_wins = [0; 2];
    let mut control_wins = [0.0; 2];
    let mut day_rates = [0.0; 2];
    let mut day_lifts = [0.0; 2];
    let mut rates_by_month = [MonthTotals::new(), MonthTotals::new()];
    let mut lifts_by_month = [MonthTotals::new(), MonthTotals::new()];
    for (date, d) in days.filter(|(_, d)| d.eligible > 0) {
        // Membership always uses counts frozen at the close, including picks that could not trade.
        let i = usize::from(widespread(d.eligible, d.signals));
        let b = &mut bands[i];
        b.observed_days += 1;
        b.settled_days += usize::from(d.picks.count > 0);
        b.signals += d.signals;
        b.completed += d.picks.count;
        b.wins += d.picks.wins;
        sum[i] += d.picks.sum;
        if d.picks.count == 0 {
            continue;
        }
        let day_rate = 100.0 * d.picks.wins as f64 / d.picks.count as f64;
        day_rates[i] += day_rate;
        let month = (date.year(), date.month());
        let rate = rates_by_month[i].entry(month).or_default();
        rate.0 += d.picks.count;
        rate.1 += 100.0 * d.picks.wins as f64;
        if d.others.count > 0 {
            b.paired_days += 1;
            day_lifts[i] += day_rate - 100.0 * d.others.wins as f64 / d.others.count as f64;
            b.paired_completed += d.picks.count;
            paired_wins[i] += d.picks.wins;
            let weighted = d.picks.count as f64 * d.others.wins as f64 / d.others.count as f64;
            control_wins[i] += weighted;
            let lift = lifts_by_month[i].entry(month).or_default();
            lift.0 += d.picks.count;
            lift.1 += 100.0 * (d.picks.wins as f64 - weighted);
        }
    }
    for (i, b) in bands.iter_mut().enumerate() {
        if b.completed > 0 {
            b.rate_pct = Some(100.0 * b.wins as f64 / b.completed as f64);
            b.equal_day_rate_pct = Some(day_rates[i] / b.settled_days as f64);
            b.mean_net_pct = Some(sum[i] / b.completed as f64);
            b.months_with_settlements = rates_by_month[i].len();
            b.rate_interval_pct =
                interval(&rates_by_month[i]).map(|[lo, hi]| [lo.max(0.0), hi.min(100.0)]);
            b.same_date_lift_interval_pp = interval(&lifts_by_month[i]);
        }
        if b.paired_completed > 0 {
            b.paired_win_pct = Some(100.0 * paired_wins[i] as f64 / b.paired_completed as f64);
            b.same_date_pool_pct = Some(100.0 * control_wins[i] / b.paired_completed as f64);
            b.equal_day_pair_lift_pp = Some(day_lifts[i] / b.paired_days as f64);
        }
    }
    let [below_tenth, at_least_tenth] = bands;
    Report {
        below_tenth,
        at_least_tenth,
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn threshold_uses_all_signals_at_close_even_when_some_never_fill() {
        let mut broad = Day {
            eligible: 20,
            signals: 2,
            ..Day::default()
        };
        let mut narrow = Day {
            eligible: 21,
            signals: 2,
            ..Day::default()
        };
        broad.outcome(false, 4.0);
        broad.outcome(true, -1.0);
        narrow.outcome(false, -2.0);
        let dates = ["2025-06-09".parse().unwrap(), "2025-06-10".parse().unwrap()];
        let report = summarize(dates.iter().zip([&broad, &narrow]));
        assert_eq!(report.at_least_tenth.signals, 2);
        assert_eq!(report.at_least_tenth.completed, 1);
        assert_eq!(report.at_least_tenth.rate_pct, Some(100.0));
        assert_eq!(report.at_least_tenth.same_date_pool_pct, Some(0.0));
        assert_eq!(report.below_tenth.rate_pct, Some(0.0));
        assert_eq!(report.below_tenth.same_date_pool_pct, None);
    }

    #[test]
    fn one_position_per_signal_day_gives_quiet_and_busy_dates_the_same_weight() {
        let mut busy = Day::new(30);
        busy.signals = 3;
        for _ in 0..3 {
            busy.outcome(false, 1.0);
        }
        busy.outcome(true, 1.0);
        let mut quiet = Day::new(10);
        quiet.signals = 1;
        quiet.outcome(false, -1.0);
        quiet.outcome(true, 1.0);
        let dates = ["2025-06-09".parse().unwrap(), "2025-06-10".parse().unwrap()];
        let band = summarize(dates.iter().zip([&busy, &quiet])).at_least_tenth;
        assert_eq!(band.rate_pct, Some(75.0));
        assert_eq!(band.equal_day_rate_pct, Some(50.0));
        assert_eq!(band.equal_day_pair_lift_pp, Some(-50.0));
    }
}
