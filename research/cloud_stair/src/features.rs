use crate::study::Event;
use serde::Deserialize;

#[derive(Deserialize)]
pub struct PathWindow {
    pub closes: Vec<f64>,
    pub volumes: Vec<f64>,
}

fn midrank(reference: &[f64], value: f64) -> f64 {
    let lower = reference.iter().filter(|x| **x < value).count() as f64;
    let equal = reference.iter().filter(|x| **x == value).count() as f64;
    2.0 * (lower + 0.5 * equal) / reference.len() as f64 - 1.0
}

/// Prices may be log closes or their archived positive affine standardization.
/// Volume ranks are likewise invariant to an increasing transformation.
pub fn shape(close: &[f64], volume: &[f64]) -> Option<[f64; 4]> {
    let c = close.get(close.len().checked_sub(20)?..)?;
    let v = volume.get(volume.len().checked_sub(21)?..)?;
    if c.iter().chain(v).any(|x| !x.is_finite()) {
        return None;
    }
    let mean = c.iter().sum::<f64>() / 20.0;
    let sd = (c.iter().map(|x| (x - mean).powi(2)).sum::<f64>() / 20.0).sqrt();
    if sd < 1e-10 {
        return None;
    }
    let mut recent = [v[18], v[19], v[20]];
    recent.sort_by(f64::total_cmp);
    Some([
        ((c[19] - mean) / (3.0 * sd)).clamp(-1.0, 1.0),
        ((c[15..].iter().sum::<f64>() / 5.0 - mean) / (2.0 * sd)).clamp(-1.0, 1.0),
        midrank(&v[..20], v[20]),
        midrank(&v[..18], recent[1]),
    ])
}

pub fn vector(e: &Event) -> Option<[f64; 8]> {
    let s = e.shape?;
    if e.close <= 0.0 || e.peak_high <= 0.0 {
        return None;
    }
    let values = [
        e.pct? / 10.0,
        10.0 * (e.close / e.peak_high).ln(),
        (e.wave - 45.0) / 30.0,
        (e.rsi? - 60.0) / 30.0,
        s[0],
        s[1],
        s[2],
        s[3],
    ];
    values
        .iter()
        .all(|x| x.is_finite())
        .then(|| values.map(|x| x.clamp(-1.0, 1.0)))
}

#[cfg(test)]
mod tests {
    use super::*;
    #[test]
    fn archived_and_public_price_scales_produce_the_same_features() {
        let log: Vec<_> = (1..=21).map(|i| (i as f64).ln()).collect();
        let scaled: Vec<_> = log.iter().map(|x| 2.3 * x - 7.0).collect();
        let ranks: Vec<_> = (1..=21).map(|x| (x % 7) as f64).collect();
        let levels: Vec<_> = ranks.iter().map(|x| x.exp()).collect();
        let a = shape(&log, &ranks).unwrap();
        let b = shape(&scaled, &levels).unwrap();
        assert!(a.iter().zip(b).all(|(x, y)| (x - y).abs() < 1e-10));
        assert!(shape(&log[..10], &levels).is_none());
    }
    #[test]
    fn stored_returns_survive_reload_bit_for_bit() {
        for value in [
            14.172467617191241_f64,
            14.508422280296607,
            -10.257408250328037,
        ] {
            let raw = serde_json::to_string(&value).unwrap();
            assert_eq!(
                serde_json::from_str::<f64>(&raw).unwrap().to_bits(),
                value.to_bits()
            );
        }
    }
}
