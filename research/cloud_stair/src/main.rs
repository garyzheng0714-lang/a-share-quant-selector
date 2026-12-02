mod forward;
mod market;
mod study;

use chrono::NaiveDate as Date;
use std::error::Error;
use std::fs::{self, File};
use std::io::{BufRead, BufReader};
use std::path::Path;
use study::Event;

type Result<T> = std::result::Result<T, Box<dyn Error>>;

fn read_events(path: &str) -> Result<Vec<Event>> {
    let mut rows = Vec::new();
    for line in BufReader::new(File::open(path)?).lines() {
        rows.push(serde_json::from_str(&line?)?);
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
