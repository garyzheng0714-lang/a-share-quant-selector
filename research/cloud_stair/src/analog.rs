//! 用训练期分位数定义相似形态。每组三个指标先分两档，再细分为四档。
//! 每个格子的胜率借用上一层相当于 32 条观察的胜率，最后对六组等权平均。

use serde::{Deserialize, Serialize};

const GROUPS: [[usize; 3]; 6] = [
    [1, 2, 3], // 前峰、第一波、相对强弱
    [0, 1, 4], // 当日涨跌、前峰、均价距离
    [3, 4, 5], // 相对强弱、均价距离、均线差
    [0, 6, 7], // 当日涨跌、当日量、近三日量
    [1, 5, 7], // 前峰、均线差、近三日量
    [2, 3, 6], // 第一波、相对强弱、当日量
];
const PRIOR_COUNT: f64 = 32.0;

#[derive(Clone, Copy, Default, Serialize, Deserialize)]
struct Counts {
    wins: u64,
    total: u64,
}

impl Counts {
    fn observe(&mut self, win: bool) {
        self.wins += u64::from(win);
        self.total += 1;
    }

    fn rate(self, prior: f64, weight: f64) -> f64 {
        (self.wins as f64 + prior * weight) / (self.total as f64 + weight)
    }
}

#[derive(Default, Serialize, Deserialize)]
struct Grid {
    coarse: [[[Counts; 2]; 2]; 2],
    fine: [[[Counts; 4]; 4]; 4],
}

#[derive(Serialize, Deserialize)]
pub struct Model {
    cuts: [[f64; 3]; 8],
    overall: Counts,
    grids: [Grid; GROUPS.len()],
}

fn quartiles(x: &[[f64; 8]], column: usize) -> [f64; 3] {
    if x.is_empty() {
        return [0.0; 3];
    }
    let mut values: Vec<_> = x.iter().map(|row| row[column]).collect();
    values.sort_unstable_by(f64::total_cmp);
    std::array::from_fn(|i| {
        let position = (values.len() - 1) as f64 * (i + 1) as f64 / 4.0;
        let low = values[position.floor() as usize];
        let high = values[position.ceil() as usize];
        low + (high - low) * position.fract()
    })
}

pub fn fit(x: &[[f64; 8]], y: &[bool]) -> Model {
    assert_eq!(x.len(), y.len(), "each training row needs one outcome");
    let mut model = Model {
        cuts: std::array::from_fn(|column| quartiles(x, column)),
        overall: Counts::default(),
        grids: Default::default(),
    };
    for (row, &win) in x.iter().zip(y) {
        let bins = model.bins(row);
        model.overall.observe(win);
        for (grid, group) in model.grids.iter_mut().zip(GROUPS) {
            let [a, b, c] = group.map(|column| bins[column]);
            grid.coarse[a / 2][b / 2][c / 2].observe(win);
            grid.fine[a][b][c].observe(win);
        }
    }
    model
}

impl Model {
    fn bins(&self, x: &[f64; 8]) -> [usize; 8] {
        std::array::from_fn(|i| self.cuts[i].partition_point(|&cut| x[i] > cut))
    }

    pub fn score(&self, x: &[f64; 8]) -> f64 {
        let bins = self.bins(x);
        let base = self.overall.rate(0.5, 1.0);
        let sum: f64 = self
            .grids
            .iter()
            .zip(GROUPS)
            .map(|(grid, group)| {
                let [a, b, c] = group.map(|column| bins[column]);
                let coarse = grid.coarse[a / 2][b / 2][c / 2].rate(base, PRIOR_COUNT);
                grid.fine[a][b][c].rate(coarse, PRIOR_COUNT)
            })
            .sum();
        sum / GROUPS.len() as f64
    }
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn empty_single_class_and_unseen_shapes() {
        assert_eq!(fit(&[], &[]).score(&[0.0; 8]), 0.5);
        for win in [true, false] {
            let model = fit(&[[0.0; 8]], &[win]);
            let global = if win { 0.75 } else { 0.25 };
            assert_eq!(model.score(&[1.0; 8]), global);
            let seen = model.score(&[0.0; 8]);
            assert!(seen > 0.0 && seen < 1.0);
            assert_eq!(seen > global, win);
        }
    }

    #[test]
    fn scores_common_local_shapes_and_preserves_them_on_reload() {
        let mut rows = vec![[-1.0; 8]; 64];
        rows.extend([[1.0; 8]; 64]);
        let labels: Vec<_> = (0..128).map(|i| i >= 64).collect();
        let model = fit(&rows, &labels);
        let saved = serde_json::to_vec(&model).unwrap();
        let restored: Model = serde_json::from_slice(&saved).unwrap();
        for (point, expected_high) in [([-1.0; 8], false), ([1.0; 8], true)] {
            let score = restored.score(&point);
            assert_eq!(score, model.score(&point));
            assert_eq!(score > 0.5, expected_high);
        }
    }
}
