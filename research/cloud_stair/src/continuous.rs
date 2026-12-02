//! 估计已触发云阶信号的股票五日扣费后正收益概率。输入均为信号日收盘已知量。
//! 假设均线距离可以有曲率，且前峰附近当天的相对放量可以有不同影响。
//! 除这两项外，各变量在对数胜算上只作线性加总，方向全部从训练样本估计。
//! 每条信号等权；同日多股和同股相邻信号可能相关，输出不含置信区间。
//! 概率依据训练期的样本分布，跨时期的校准程度需要在时间外样本另行检查。

const TERMS: usize = 11; // 截距、八项原始变量、两项非线性变量
const RIDGE: f64 = 0.025;
type Terms = [f64; TERMS];

#[derive(serde::Serialize, serde::Deserialize)]
pub struct Model {
    coefficients: Terms,
}

fn features(x: &[f64; 8]) -> Terms {
    let [change, peak, first_wave, strength, distance, spread, volume, recent_volume] =
        x.map(|value| value.clamp(-1.0, 1.0));
    [
        1.0,
        change,
        peak,
        first_wave,
        strength,
        distance,
        spread,
        volume,
        recent_volume,
        distance * distance,
        peak * (volume - recent_volume) / 2.0,
    ]
}

fn probability(coefficients: &Terms, row: &Terms) -> f64 {
    let log_odds: f64 = coefficients.iter().zip(row).map(|(a, b)| a * b).sum();
    1.0 / (1.0 + (-log_odds).exp())
}

impl Model {
    pub fn score(&self, x: &[f64; 8]) -> f64 {
        probability(&self.coefficients, &features(x))
    }
}

/// 最小化平均对数损失加 0.025/2 倍斜率平方和。均值包含一正一负两条中性
/// 伪样本，平滑截距；没有观测到类别对照时只估计基准率。
pub fn fit(x: &[[f64; 8]], y: &[bool]) -> Model {
    assert_eq!(x.len(), y.len(), "信号与标签数量不一致");
    let positives = y.iter().filter(|&&label| label).count();
    let negatives = y.len() - positives;
    let mut coefficients = [0.0; TERMS];
    coefficients[0] = ((positives as f64 + 1.0) / (negatives as f64 + 1.0)).ln();
    if positives == 0 || negatives == 0 {
        return Model { coefficients };
    }
    let rows: Vec<_> = x.iter().map(features).collect();
    let penalty = (rows.len() as f64 + 2.0) * RIDGE;
    for _ in 0..48 {
        let mut gradient = [0.0; TERMS];
        let mut curvature = [[0.0; TERMS]; TERMS];
        let baseline = 1.0 / (1.0 + (-coefficients[0]).exp());
        gradient[0] = 2.0 * baseline - 1.0;
        curvature[0][0] = 2.0 * baseline * (1.0 - baseline);
        for j in 1..TERMS {
            gradient[j] = penalty * coefficients[j];
            curvature[j][j] = penalty;
        }
        for (row, &label) in rows.iter().zip(y) {
            let p = probability(&coefficients, row);
            let error = p - f64::from(u8::from(label));
            let weight = p * (1.0 - p);
            for j in 0..TERMS {
                gradient[j] += row[j] * error;
                let weighted = row[j] * weight;
                for k in 0..=j {
                    curvature[j][k] += weighted * row[k];
                }
            }
        }
        let step = solve_positive_definite(curvature, gradient);
        // 每个特征绝对值至多为一，这一上界使单步对任一行的对数胜算改变量至多为一。
        let bound = step.iter().map(|v| v.abs()).sum::<f64>();
        if bound < 1e-8 {
            break;
        }
        for (coefficient, delta) in coefficients.iter_mut().zip(step) {
            *coefficient -= delta / bound.max(1.0);
        }
    }
    Model { coefficients }
}

/// Cholesky 分解后作前代与回代。只使用下三角；斜率惩罚和截距伪样本保证正定。
fn solve_positive_definite(mut lower: [Terms; TERMS], mut rhs: Terms) -> Terms {
    for j in 0..TERMS {
        for k in 0..=j {
            let mut value = lower[j][k];
            for t in 0..k {
                value -= lower[j][t] * lower[k][t];
            }
            lower[j][k] = if j == k {
                value.sqrt()
            } else {
                value / lower[k][k]
            };
        }
    }
    for j in 0..TERMS {
        for k in 0..j {
            rhs[j] -= lower[j][k] * rhs[k];
        }
        rhs[j] /= lower[j][j];
    }
    for j in (0..TERMS).rev() {
        for k in j + 1..TERMS {
            rhs[j] -= lower[k][j] * rhs[k];
        }
        rhs[j] /= lower[j][j];
    }
    rhs
}

#[cfg(test)]
mod tests {
    use super::*;

    #[test]
    fn missing_or_single_class_returns_smoothed_base_rate() {
        let neutral = [0.0; 8];
        assert_eq!(fit(&[], &[]).score(&neutral), 0.5);
        for (label, expected) in [(true, 0.8), (false, 0.2)] {
            let model = fit(&[[0.0; 8], [1.0; 8], [-1.0; 8]], &[label; 3]);
            assert!((model.score(&neutral) - expected).abs() < 1e-12);
            assert_eq!(model.score(&neutral), model.score(&[1.0; 8]));
        }
    }

    #[test]
    fn learns_volume_surprise_reversal_near_peak() {
        let mut x = Vec::new();
        let mut y = Vec::new();
        for peak in [-1.0, 1.0] {
            for volume in [-1.0, 1.0] {
                let mut row = [0.0; 8];
                row[1] = peak;
                row[6] = volume;
                row[7] = -volume;
                x.push(row);
                y.push(peak * volume > 0.0);
            }
        }
        let model = fit(&x, &y);
        for (row, label) in x.iter().zip(y) {
            let score = model.score(row);
            assert!(if label { score > 0.65 } else { score < 0.35 });
            assert_eq!(score, model.score(&row.map(|v| 3.0 * v)));
        }
    }
}
