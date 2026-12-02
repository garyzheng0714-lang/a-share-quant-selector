mod analog;
mod continuous;
mod features;
mod forward;
mod market;
mod models;
mod online_models;
mod standalone;
mod study;

use chrono::NaiveDate as Date;
use std::error::Error;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::Path;
use study::Event;

type Result<T> = std::result::Result<T, Box<dyn Error>>;

fn read_events(path: &str) -> Result<Vec<Event>> {
    #[derive(serde::Deserialize)]
    struct Wire {
        #[serde(flatten)]
        event: Event,
        window: Option<features::PathWindow>,
    }
    let mut rows = Vec::new();
    for line in BufReader::new(File::open(path)?).lines() {
        let mut row: Wire = serde_json::from_str(&line?)?;
        if let Some(window) = row.window {
            row.event.shape = features::shape(&window.closes, &window.volumes);
        }
        rows.push(row.event);
    }
    Ok(rows)
}

fn main() -> Result<()> {
    let args: Vec<_> = std::env::args().skip(1).collect();
    match args
        .iter()
        .map(String::as_str)
        .collect::<Vec<_>>()
        .as_slice()
    {
        ["history", file, cutoff, out] => {
            let study = study::historical(read_events(file)?, cutoff.parse::<Date>()?)?;
            fs::write(out, serde_json::to_vec_pretty(&study)?)?;
        }
        ["models", file, cutoff, out] => {
            let (fit, latest, study) = models::study(read_events(file)?, cutoff.parse()?)?;
            let dir = Path::new(out);
            fs::create_dir_all(dir)?;
            fs::write(dir.join("fitted.json"), serde_json::to_vec(&fit)?)?;
            fs::write(dir.join("asof-fitted.json"), serde_json::to_vec(&latest)?)?;
            fs::write(
                dir.join("evaluation.json"),
                serde_json::to_vec_pretty(&study)?,
            )?;
        }
        ["model-check", fit, source, format, site, start, end, out] => {
            let fit: models::Fitted = market::read_json(Path::new(fit))?;
            let market = market::Market::open(Path::new(site))?;
            let start: Date = start.parse()?;
            let end: Date = end.parse()?;
            if end > market.as_of {
                return Err("区间超过行情截止日".into());
            }
            let mut rows = match *format {
                "replay" => study::episodes(read_events(source)?),
                "published" => {
                    let (rows, coverage) = forward::saved_events(Path::new(source))?;
                    market::contrast::require_coverage(&market.calendar, &coverage, start, end)?;
                    rows
                }
                _ => return Err("不认识的数据来源".into()),
            };
            for e in rows.iter_mut().filter(|e| e.date >= start && e.date <= end) {
                if *format == "replay" {
                    market.settle_event(e);
                }
                market.attach_shape(e);
            }
            let report = models::evaluate(&fit, &rows, start, end)?;
            fs::write(out, serde_json::to_vec_pretty(&report)?)?;
        }
        ["forward", site, previous, out] => {
            forward::update(
                Path::new(site),
                (*previous != "-").then(|| Path::new(previous)),
                Path::new(out),
            )?;
        }
        ["peers", site, out] => {
            let market = market::Market::open(Path::new(site))?;
            fs::write(
                out,
                serde_json::to_vec_pretty(&market::peers(&market, Path::new(site))?)?,
            )?;
        }
        ["broad-archive", dir, start, end, out] => {
            let comp = market::contrast::archive(Path::new(dir), start.parse()?, end.parse()?)?;
            fs::write(out, serde_json::to_vec_pretty(&comp)?)?;
        }
        [mode @ ("broad-site" | "broad-replay"), site, source, start, end, out] => {
            let dir = Path::new(site);
            let (events, coverage) = if *mode == "broad-site" {
                forward::saved_events(Path::new(source))?
            } else {
                #[derive(serde::Deserialize)]
                struct ReplayAudit {
                    coverage: std::collections::BTreeMap<Date, usize>,
                }
                let audit: ReplayAudit =
                    market::read_json(&Path::new(source).with_extension("audit.json"))?;
                (
                    study::episodes(read_events(source)?),
                    audit
                        .coverage
                        .into_iter()
                        .filter(|(_, n)| *n > 0)
                        .map(|(d, _)| d)
                        .collect(),
                )
            };
            let comp = market::contrast::published(
                dir,
                &market::Market::open(dir)?,
                events,
                &coverage,
                start.parse()?,
                end.parse()?,
            )?;
            fs::write(out, serde_json::to_vec_pretty(&comp)?)?;
        }
        ["replay", file, site, start, end, out] => {
            let market = market::Market::open(Path::new(site))?;
            let start: Date = start.parse()?;
            let end: Date = end.parse()?;
            if end > market.as_of || start > end {
                return Err("回放日期超出行情范围".into());
            }
            let mut signals = study::episodes(read_events(file)?);
            for e in signals
                .iter_mut()
                .filter(|e| e.date >= start && e.date <= end)
            {
                market.settle_event(e);
            }
            let result = study::compare(&signals, start, end, forward::policy().archive_candidate);
            fs::write(out, serde_json::to_vec_pretty(&result)?)?;
        }
        _ => return Err("请使用 history、replay、peers 或 forward，参数见研究说明".into()),
    }
    Ok(())
}
