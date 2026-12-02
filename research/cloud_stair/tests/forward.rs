use serde_json::{json, Value};
use std::fs;
use std::path::Path;
use std::process::Command;
use std::time::{SystemTime, UNIX_EPOCH};

const DAYS: [&str; 12] = [
    "2026-11-02",
    "2026-11-03",
    "2026-11-04",
    "2026-11-05",
    "2026-11-06",
    "2026-11-09",
    "2026-11-10",
    "2026-11-11",
    "2026-11-12",
    "2026-11-13",
    "2026-11-16",
    "2026-11-17",
];

fn save(path: &Path, value: Value) {
    fs::write(path, serde_json::to_vec(&value).unwrap()).unwrap();
}

fn publish(dir: &Path, end: usize) {
    fs::create_dir_all(dir.join("stock")).unwrap();
    fs::create_dir_all(dir.join("scan")).unwrap();
    let mut hits = serde_json::Map::new();
    let mut bars = Vec::new();
    for (i, &day) in DAYS[..=end].iter().enumerate() {
        bars.push(json!([day, 10.0, 10.0, 9.8, 10.2, 1000]));
        let mut detail = Vec::new();
        let mut codes = Vec::new();
        if i == 4 || i == 5 {
            codes.push("600001");
            detail.push(
                json!({"code":"600001","date":day,"peak_date":DAYS[0],"close":10.0,
                "peak_high":10.2,"pct_change":-1.0,"wave_gain_pct":35.0,"RSI":58.0}),
            );
        }
        hits.insert(
            day.into(),
            json!({"cloud_stair":codes,"kdj_cross":[],"oversold_b1":[]}),
        );
        save(
            &dir.join(format!("scan/{day}.json")),
            json!({"factors":{"cloud_stair":{"hits":detail}}}),
        );
    }
    save(
        &dir.join("stock/600001.json"),
        json!({"profile":{"code":"600001"},"daily":{"data":bars}}),
    );
    save(
        &dir.join("stats.json"),
        json!({"latest_date":DAYS[end],"scan_date":DAYS[end],"stock_count":1}),
    );
    save(
        &dir.join("hits.json"),
        json!({"dates":DAYS[..=end].to_vec(),"hits":hits}),
    );
    save(&dir.join("selection-pool.json"), json!(["600001"]));
}

fn run(site: &Path, previous: &Path, out: &Path) -> bool {
    Command::new(env!("CARGO_BIN_EXE_cloud-stair-study"))
        .arg("forward")
        .args([site, previous, out])
        .status()
        .unwrap()
        .success()
}

fn read(path: &Path) -> Value {
    serde_json::from_slice(&fs::read(path).unwrap()).unwrap()
}

#[test]
fn two_releases_mature_one_episode_and_retries_preserve_the_original_forecast() {
    let unique = SystemTime::now()
        .duration_since(UNIX_EPOCH)
        .unwrap()
        .as_nanos();
    let dir = std::env::temp_dir().join(format!("cloud-forward-{}-{unique}", std::process::id()));
    let site = dir.join("published");
    let output = dir.join("study");
    let state = output.join("state.json");
    publish(&site, 5);
    assert!(run(&site, Path::new("-"), &output));
    let first = read(&state);
    assert_eq!(
        read(&output.join("forward.json"))["baseline"]["completed"],
        0
    );
    publish(&site, 11);
    assert!(run(&site, &state, &output));
    let result = read(&output.join("forward.json"));
    assert_eq!(result["raw_signals"], 2);
    assert_eq!(result["baseline"]["episodes"], 1);
    assert_eq!(result["tracked"]["completed"], 1);
    assert_eq!(result["tracked"]["wins"], 0);
    let watchlist = fs::read_to_string(output.join("当日观察名单.md")).unwrap();
    assert!(watchlist.contains(DAYS[11]));
    assert!(!watchlist.contains("600001"));
    let second = read(&state);
    assert_eq!(second["forecasts"][DAYS[5]], first["forecasts"][DAYS[5]]);
    assert!(run(&site, &state, &output));
    assert_eq!(read(&state), second);
    publish(&site, 4);
    assert!(!run(&site, &state, &output));
    assert_eq!(read(&state), second);
    fs::remove_dir_all(dir).unwrap();
}
