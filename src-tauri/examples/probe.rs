use audiomaz_lib::audio::{devices, engine::{Engine, OutputConfig, SplitConfig}};

fn main() {
    let list = devices::list().expect("list devices");
    for d in &list {
        println!("{:<6} {} {:<50} {}ch {}Hz  {}", if d.kind == devices::DeviceKind::Output {"out"} else {"in"}, if d.is_default {"*"} else {" "}, d.name, d.channels, d.sample_rate, d.id);
    }
    let outs: Vec<_> = list.iter().filter(|d| d.kind == devices::DeviceKind::Output).collect();
    let Some(src) = outs.iter().find(|d| d.is_default) else { println!("no default output"); return };
    let targets: Vec<_> = outs.iter().filter(|d| d.id != src.id).take(2).collect();
    if targets.is_empty() { println!("only one output device; nothing to split to"); return }
    let engine = Engine::default();
    let cfg = SplitConfig {
        id: "probe".into(),
        source_id: src.id.clone(),
        outputs: targets.iter().enumerate().map(|(i, d)| OutputConfig { key: format!("o{i}"), device_id: d.id.clone(), volume: 0.0, muted: false, delay_ms: 0 }).collect(),
    };
    match engine.start(cfg) {
        Ok(_) => println!("\nsplit running: {} -> {}", src.name, targets.iter().map(|d| d.name.as_str()).collect::<Vec<_>>().join(", ")),
        Err(e) => { println!("start failed: {e}"); return }
    }
    for _ in 0..10 {
        std::thread::sleep(std::time::Duration::from_millis(300));
        for (_, l) in engine.levels() {
            println!("source peaks {:?}  error {:?}", l.source.iter().map(|v| format!("{v:.3}")).collect::<Vec<_>>(), l.error);
        }
    }
    engine.stop_all();
    println!("stopped cleanly");

    let programs = audiomaz_lib::audio::programs::list().expect("list programs");
    println!("
programs with audio sessions:");
    for p in &programs {
        println!("  {} {:<30} {:<24} {}", if p.playing {"▶"} else {" "}, p.name, p.exe, p.id);
    }
    let wanted = std::env::args().nth(1);
    let Some(prog) = programs.iter().find(|p| wanted.as_deref().is_none_or(|w| p.id == w)) else {
        println!("program not found among audio sessions");
        return;
    };
    let cfg = SplitConfig {
        id: "probe-app".into(),
        source_id: prog.id.clone(),
        outputs: targets.iter().enumerate().map(|(i, d)| OutputConfig { key: format!("o{i}"), device_id: d.id.clone(), volume: 0.0, muted: false, delay_ms: 0 }).collect(),
    };
    match engine.start(cfg) {
        Ok(_) => println!("
capturing program {} ({})", prog.name, prog.exe),
        Err(e) => { println!("program start failed: {e}"); return }
    }
    for _ in 0..10 {
        std::thread::sleep(std::time::Duration::from_millis(300));
        for (_, l) in engine.levels() {
            println!("program peaks {:?}  error {:?}", l.source.iter().map(|v| format!("{v:.3}")).collect::<Vec<_>>(), l.error);
        }
    }
    engine.stop_all();
    println!("program capture stopped cleanly");
}
