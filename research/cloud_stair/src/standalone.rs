//! 超跌收回。输入为单只股票按时间升序排列的可比价量，每根日线在收盘后判断。

const LOOKBACK: usize = 20;

use crate::market::valid_bar;

fn recovered(history: &[[f64; 5]], today: &[f64; 5]) -> bool {
    let [open, close, _, _, volume] = *today;
    let [_, last_close, last_low, last_high, _] = history[LOOKBACK - 1];
    if close <= last_close || close <= open || close < last_low + (last_high - last_low) / 2.0 {
        return false;
    }

    let mean_close = history.iter().map(|bar| bar[1]).sum::<f64>() / LOOKBACK as f64;
    if last_close > mean_close * 0.97 {
        return false;
    }

    let mut volumes: [f64; LOOKBACK] = std::array::from_fn(|i| history[i][4]);
    volumes.sort_unstable_by(f64::total_cmp);
    let lower = volumes[LOOKBACK / 2 - 1];
    let upper = volumes[LOOKBACK / 2];
    volume >= lower + (upper - lower) / 2.0
}

/// 行为 [开盘、收盘、最低、最高、成交量]。无效日线会重新开始累计 20 日历史。
/// 连续满足条件只记录首日。停牌等没有传入的日期无法从价量判断。
pub fn signals(bars: &[[f64; 5]]) -> Vec<bool> {
    let mut result = vec![false; bars.len()];
    let mut valid_run = 0;
    let mut matched_yesterday = false;
    for (i, today) in bars.iter().enumerate() {
        if !valid_bar(today) {
            valid_run = 0;
            matched_yesterday = false;
            continue;
        }
        valid_run += 1;
        if valid_run > LOOKBACK {
            let matched = recovered(&bars[i - LOOKBACK..i], today);
            result[i] = matched && !matched_yesterday;
            matched_yesterday = matched;
        }
    }
    result
}

#[cfg(test)]
mod tests {
    use super::*;

    fn price_history() -> Vec<[f64; 5]> {
        let mut bars = vec![[100.0, 100.0, 99.0, 101.0, 100.0]; 19];
        bars.extend([
            [95.0, 93.0, 92.0, 96.0, 100.0],
            [93.0, 94.0, 92.5, 95.0, 100.0],
            [94.0, 95.0, 93.0, 96.0, 130.0],
            [94.0, 90.0, 89.0, 95.0, 100.0],
            [90.0, 93.0, 89.5, 94.0, 100.0],
        ]);
        bars
    }

    #[test]
    fn first_recovery_triggers_with_volume_confirmation_and_can_rearm() {
        let mut bars = price_history();
        let fired: Vec<_> = signals(&bars)
            .into_iter()
            .enumerate()
            .filter_map(|(i, hit)| hit.then_some(i))
            .collect();
        assert_eq!(fired, [20, 23]);
        bars[20][4] = 99.0;
        assert!(!signals(&bars)[20]);
        bars[18][4] = 0.0;
        assert!(signals(&bars).iter().all(|hit| !hit));
    }

    #[test]
    fn every_prefix_matches_the_full_series() {
        let bars = price_history();
        let full = signals(&bars);
        for end in 0..=bars.len() {
            assert_eq!(signals(&bars[..end]), full[..end]);
        }
    }
}
