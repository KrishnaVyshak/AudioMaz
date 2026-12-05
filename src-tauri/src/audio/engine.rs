use std::collections::{HashMap, VecDeque};
use std::sync::atomic::{AtomicBool, AtomicU32, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

use cpal::traits::{DeviceTrait, StreamTrait};
use cpal::{FromSample, SampleFormat, SizedSample, StreamConfig};
use serde::{Deserialize, Serialize};

use super::devices;

const MAX_METER_CHANNELS: usize = 8;
const MAX_BUFFER_SECONDS: usize = 2;
const MAX_RATE_ADJUST: f64 = 0.005;

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct OutputConfig {
    pub key: String,
    pub device_id: String,
    pub volume: f32,
    pub muted: bool,
    pub delay_ms: u32,
}

#[derive(Deserialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SplitConfig {
    pub id: String,
    pub source_id: String,
    pub outputs: Vec<OutputConfig>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct StreamFormat {
    pub channels: u16,
    pub sample_rate: u32,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SplitStarted {
    pub source: StreamFormat,
    pub outputs: HashMap<String, StreamFormat>,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct SplitLevels {
    pub source: Vec<f32>,
    pub outputs: HashMap<String, Vec<f32>>,
    pub error: Option<String>,
}

struct Peaks([AtomicU32; MAX_METER_CHANNELS]);

impl Peaks {
    fn new() -> Self {
        Self(std::array::from_fn(|_| AtomicU32::new(0)))
    }
    fn record(&self, ch: usize, v: f32) {
        if let Some(slot) = self.0.get(ch) {
            let v = v.abs();
            if v > f32::from_bits(slot.load(Ordering::Relaxed)) {
                slot.store(v.to_bits(), Ordering::Relaxed);
            }
        }
    }
    fn take(&self, channels: usize) -> Vec<f32> {
        self.0
            .iter()
            .take(channels.min(MAX_METER_CHANNELS))
            .map(|s| f32::from_bits(s.swap(0, Ordering::Relaxed)).min(1.0))
            .collect()
    }
}

struct OutputShared {
    key: String,
    channels: AtomicU32,
    gain: AtomicU32,
    muted: AtomicBool,
    delay_ms: AtomicU32,
    buffer: Mutex<VecDeque<f32>>,
    peaks: Peaks,
}

fn volume_to_gain(volume: f32) -> f32 {
    let v = (volume / 100.0).clamp(0.0, 1.0);
    v * v
}

struct SplitShared {
    source_channels: usize,
    source_peaks: Peaks,
    outputs: Vec<Arc<OutputShared>>,
    error: Mutex<Option<String>>,
}

impl SplitShared {
    fn fail(&self, message: String) {
        let mut e = self.error.lock().unwrap();
        if e.is_none() {
            *e = Some(message);
        }
    }
}

struct RunningSplit {
    shared: Arc<SplitShared>,
    stop: mpsc::Sender<()>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for RunningSplit {
    fn drop(&mut self) {
        let _ = self.stop.send(());
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

pub struct Engine {
    splits: Mutex<HashMap<String, RunningSplit>>,
    ops: Mutex<()>,
    latency_ms: Arc<AtomicU32>,
}

impl Default for Engine {
    fn default() -> Self {
        Self { splits: Mutex::default(), ops: Mutex::default(), latency_ms: Arc::new(AtomicU32::new(40)) }
    }
}

impl Engine {
    pub fn set_latency(&self, ms: u32) {
        self.latency_ms.store(ms.clamp(10, 500), Ordering::Relaxed);
    }

    pub fn start(&self, config: SplitConfig) -> Result<SplitStarted, String> {
        let _op = self.ops.lock().unwrap();
        self.remove(&config.id);
        validate(&config)?;

        let (ready_tx, ready_rx) = mpsc::channel::<Result<(Arc<SplitShared>, SplitStarted), String>>();
        let (stop_tx, stop_rx) = mpsc::channel::<()>();
        let latency = self.latency_ms.clone();
        let id = config.id.clone();

        let thread = std::thread::Builder::new()
            .name(format!("split-{}", config.id))
            .spawn(move || match open_streams(&config, latency) {
                Ok((streams, shared, started)) => {
                    let _ = ready_tx.send(Ok((shared, started)));
                    let _ = stop_rx.recv();
                    drop(streams);
                }
                Err(e) => {
                    let _ = ready_tx.send(Err(e));
                }
            })
            .map_err(|e| e.to_string())?;

        let (shared, started) = ready_rx
            .recv_timeout(Duration::from_secs(10))
            .map_err(|_| "The audio devices took too long to open.".to_string())??;

        self.splits.lock().unwrap().insert(
            id,
            RunningSplit { shared, stop: stop_tx, thread: Some(thread) },
        );
        Ok(started)
    }

    pub fn stop(&self, id: &str) {
        let _op = self.ops.lock().unwrap();
        self.remove(id);
    }

    fn remove(&self, id: &str) {
        let removed = self.splits.lock().unwrap().remove(id);
        drop(removed);
    }

    pub fn stop_all(&self) {
        let _op = self.ops.lock().unwrap();
        let all: Vec<_> = self.splits.lock().unwrap().drain().collect();
        drop(all);
    }

    pub fn set_output(&self, split_id: &str, key: &str, volume: f32, muted: bool, delay_ms: u32) -> Result<(), String> {
        let splits = self.splits.lock().unwrap();
        let split = splits.get(split_id).ok_or("That split isn't running.")?;
        let out = split
            .shared
            .outputs
            .iter()
            .find(|o| o.key == key)
            .ok_or("That output isn't part of the running split.")?;
        out.gain.store(volume_to_gain(volume).to_bits(), Ordering::Relaxed);
        out.muted.store(muted, Ordering::Relaxed);
        out.delay_ms.store(delay_ms.min(2000), Ordering::Relaxed);
        Ok(())
    }

    pub fn levels(&self) -> HashMap<String, SplitLevels> {
        let splits = self.splits.lock().unwrap();
        splits
            .iter()
            .map(|(id, s)| {
                let sh = &s.shared;
                let outputs = sh
                    .outputs
                    .iter()
                    .map(|o| (o.key.clone(), o.peaks.take(o.channels.load(Ordering::Relaxed) as usize)))
                    .collect();
                let levels = SplitLevels {
                    source: sh.source_peaks.take(sh.source_channels),
                    outputs,
                    error: sh.error.lock().unwrap().clone(),
                };
                (id.clone(), levels)
            })
            .collect()
    }
}

fn validate(config: &SplitConfig) -> Result<(), String> {
    if config.outputs.is_empty() {
        return Err("Add at least one output.".into());
    }
    let mut seen = std::collections::HashSet::new();
    for o in &config.outputs {
        if o.device_id == config.source_id {
            return Err("An output can't be the same device as the source: it would feed back into itself.".into());
        }
        if !seen.insert(&o.device_id) {
            return Err("The same device is selected for two outputs.".into());
        }
    }
    Ok(())
}

struct Streams {
    #[cfg(windows)]
    _capture: Option<super::programs::ProcessCapture>,
    _streams: Vec<cpal::Stream>,
}

enum Source {
    Device { device: cpal::Device, name: String, config: cpal::SupportedStreamConfig },
    #[cfg(windows)]
    Program { id: String },
}

fn open_source(id: &str) -> Result<(Source, usize, u32), String> {
    #[cfg(windows)]
    if id.starts_with(super::programs::PREFIX) {
        use super::programs::{CHANNELS, RATE};
        return Ok((Source::Program { id: id.to_string() }, CHANNELS as usize, RATE));
    }
    let device = devices::find(id)?;
    let name = devices::display_name(&device);
    let config = if devices::is_output(&device) {
        device.default_output_config()
    } else {
        device.default_input_config()
    }
    .map_err(|e| format!("{name}: {e}"))?;
    let (channels, rate) = (config.channels() as usize, config.sample_rate());
    Ok((Source::Device { device, name, config }, channels, rate))
}

fn push_source(split: &SplitShared, samples: &[f32], cap: usize) {
    let channels = split.source_channels;
    for (i, &s) in samples.iter().enumerate() {
        split.source_peaks.record(i % channels, s);
    }
    for out in &split.outputs {
        let mut buf = out.buffer.lock().unwrap();
        buf.extend(samples.iter().copied());
        let len = buf.len();
        if len > cap {
            let excess = ((len - cap).div_ceil(channels) * channels).min(len);
            buf.drain(..excess);
        }
    }
}

fn open_streams(
    config: &SplitConfig,
    latency_ms: Arc<AtomicU32>,
) -> Result<(Streams, Arc<SplitShared>, SplitStarted), String> {
    let (source, src_channels, src_rate) = open_source(&config.source_id)?;

    let mut outputs = Vec::new();
    let mut output_plans = Vec::new();
    let mut started_outputs = HashMap::new();
    for o in &config.outputs {
        let device = devices::find(&o.device_id)?;
        let name = devices::display_name(&device);
        let cfg = device.default_output_config().map_err(|e| format!("{name}: {e}"))?;
        let shared = Arc::new(OutputShared {
            key: o.key.clone(),
            channels: AtomicU32::new(cfg.channels() as u32),
            gain: AtomicU32::new(volume_to_gain(o.volume).to_bits()),
            muted: AtomicBool::new(o.muted),
            delay_ms: AtomicU32::new(o.delay_ms.min(2000)),
            buffer: Mutex::new(VecDeque::with_capacity(src_rate as usize * src_channels)),
            peaks: Peaks::new(),
        });
        started_outputs.insert(
            o.key.clone(),
            StreamFormat { channels: cfg.channels(), sample_rate: cfg.sample_rate() },
        );
        outputs.push(shared.clone());
        output_plans.push((device, name, cfg, shared));
    }

    let split = Arc::new(SplitShared {
        source_channels: src_channels,
        source_peaks: Peaks::new(),
        outputs,
        error: Mutex::new(None),
    });

    let mut streams = Vec::new();
    for (device, name, cfg, shared) in output_plans {
        let reader = Reader::new(shared, src_channels, src_rate, cfg.channels() as usize, cfg.sample_rate(), latency_ms.clone());
        let on_error = error_handler(&split, name.clone());
        let stream_cfg: StreamConfig = cfg.config();
        let stream = match cfg.sample_format() {
            SampleFormat::F32 => build_output::<f32>(&device, stream_cfg, reader, on_error),
            SampleFormat::I16 => build_output::<i16>(&device, stream_cfg, reader, on_error),
            SampleFormat::I32 => build_output::<i32>(&device, stream_cfg, reader, on_error),
            other => return Err(format!("{name}: unsupported sample format {other}")),
        }
        .map_err(|e| format!("Couldn't open {name}: {e}"))?;
        streams.push(stream);
    }

    for s in &streams {
        s.play().map_err(|e| e.to_string())?;
    }

    #[cfg(windows)]
    let mut capture = None;
    match source {
        Source::Device { device, name, config: source_cfg } => {
            let on_error = error_handler(&split, name.clone());
            let stream_cfg: StreamConfig = source_cfg.config();
            let stream = match source_cfg.sample_format() {
                SampleFormat::F32 => build_input::<f32>(&device, stream_cfg, split.clone(), src_rate, on_error),
                SampleFormat::I16 => build_input::<i16>(&device, stream_cfg, split.clone(), src_rate, on_error),
                SampleFormat::I32 => build_input::<i32>(&device, stream_cfg, split.clone(), src_rate, on_error),
                other => return Err(format!("{name}: unsupported sample format {other}")),
            }
            .map_err(|e| format!("Couldn't capture {name}: {e}"))?;
            stream.play().map_err(|e| e.to_string())?;
            streams.push(stream);
        }
        #[cfg(windows)]
        Source::Program { id } => {
            let cap = src_rate as usize * src_channels * MAX_BUFFER_SECONDS;
            let data_split = split.clone();
            let error_split = split.clone();
            capture = Some(super::programs::capture(
                &id,
                move |samples| push_source(&data_split, samples, cap),
                move |e| error_split.fail(format!("Program capture stopped: {e}")),
            )?);
        }
    }

    let started = SplitStarted {
        source: StreamFormat { channels: src_channels as u16, sample_rate: src_rate },
        outputs: started_outputs,
    };
    let holder = Streams {
        #[cfg(windows)]
        _capture: capture,
        _streams: streams,
    };
    Ok((holder, split, started))
}

fn error_handler(split: &Arc<SplitShared>, device_name: String) -> impl FnMut(cpal::Error) + Send + 'static {
    let split = split.clone();
    move |e: cpal::Error| match e.kind() {
        cpal::ErrorKind::Xrun | cpal::ErrorKind::RealtimeDenied | cpal::ErrorKind::DeviceChanged => {}
        _ => split.fail(format!("{device_name}: {e}")),
    }
}

fn build_input<T>(
    device: &cpal::Device,
    config: StreamConfig,
    split: Arc<SplitShared>,
    src_rate: u32,
    on_error: impl FnMut(cpal::Error) + Send + 'static,
) -> Result<cpal::Stream, cpal::Error>
where
    T: SizedSample,
    f32: FromSample<T>,
{
    let cap = src_rate as usize * split.source_channels * MAX_BUFFER_SECONDS;
    let mut scratch: Vec<f32> = Vec::new();

    device.build_input_stream::<T, _, _>(
        config,
        move |data: &[T], _| {
            scratch.clear();
            scratch.extend(data.iter().map(|&s| f32::from_sample_(s)));
            push_source(&split, &scratch, cap);
        },
        on_error,
        None,
    )
}

fn build_output<T>(
    device: &cpal::Device,
    config: StreamConfig,
    mut reader: Reader,
    on_error: impl FnMut(cpal::Error) + Send + 'static,
) -> Result<cpal::Stream, cpal::Error>
where
    T: SizedSample + FromSample<f32>,
{
    let mut scratch: Vec<f32> = Vec::new();
    device.build_output_stream::<T, _, _>(
        config,
        move |data: &mut [T], _| {
            scratch.resize(data.len(), 0.0);
            reader.fill(&mut scratch);
            for (d, &s) in data.iter_mut().zip(scratch.iter()) {
                *d = T::from_sample_(s);
            }
        },
        on_error,
        None,
    )
}

#[derive(Clone, Copy)]
enum ChannelMap {
    From(usize),
    Average,
    Silent,
}

fn channel_map(src: usize, out: usize) -> Vec<ChannelMap> {
    (0..out)
        .map(|c| {
            if src == 1 {
                ChannelMap::From(0)
            } else if out == 1 {
                ChannelMap::Average
            } else if c < src {
                ChannelMap::From(c)
            } else {
                ChannelMap::Silent
            }
        })
        .collect()
}

struct Reader {
    shared: Arc<OutputShared>,
    src_channels: usize,
    src_rate: u32,
    out_channels: usize,
    base_ratio: f64,
    pos: f64,
    priming: bool,
    map: Vec<ChannelMap>,
    latency_ms: Arc<AtomicU32>,
}

impl Reader {
    fn new(
        shared: Arc<OutputShared>,
        src_channels: usize,
        src_rate: u32,
        out_channels: usize,
        out_rate: u32,
        latency_ms: Arc<AtomicU32>,
    ) -> Self {
        Self {
            shared,
            src_channels,
            src_rate,
            out_channels,
            base_ratio: src_rate as f64 / out_rate as f64,
            pos: 0.0,
            priming: true,
            map: channel_map(src_channels, out_channels),
            latency_ms,
        }
    }

    fn fill(&mut self, out: &mut [f32]) {
        out.fill(0.0);
        let sc = self.src_channels;
        let frames_out = out.len() / self.out_channels;

        let target_ms = self.latency_ms.load(Ordering::Relaxed) + self.shared.delay_ms.load(Ordering::Relaxed);
        let callback_frames = (frames_out as f64 * self.base_ratio) as usize;
        let target = (self.src_rate as usize * target_ms as usize / 1000).max(callback_frames * 2).max(1);

        let mut buf = self.shared.buffer.lock().unwrap();
        let available = buf.len() / sc;

        if self.priming {
            if available < target {
                return;
            }
            self.priming = false;
            self.pos = 0.0;
        }

        let slack = target + (self.src_rate as usize / 10).max(target);
        if available > slack {
            let drop_frames = available - target;
            buf.drain(..drop_frames * sc);
            self.pos = 0.0;
        }
        let available = buf.len() / sc;

        let error = (available as f64 - target as f64) / target as f64;
        let ratio = self.base_ratio * (1.0 + error.clamp(-1.0, 1.0) * MAX_RATE_ADJUST);

        let gain = if self.shared.muted.load(Ordering::Relaxed) {
            0.0
        } else {
            f32::from_bits(self.shared.gain.load(Ordering::Relaxed))
        };

        let q: &VecDeque<f32> = &buf;
        for f in 0..frames_out {
            let i = self.pos as usize;
            if i + 1 >= available {
                self.priming = true;
                break;
            }
            let frac = (self.pos - i as f64) as f32;
            let a = i * sc;
            let b = a + sc;
            for (c, m) in self.map.iter().enumerate() {
                let s = match *m {
                    ChannelMap::From(ch) => q[a + ch] + (q[b + ch] - q[a + ch]) * frac,
                    ChannelMap::Average => {
                        let mut sum = 0.0;
                        for ch in 0..sc {
                            sum += q[a + ch] + (q[b + ch] - q[a + ch]) * frac;
                        }
                        sum / sc as f32
                    }
                    ChannelMap::Silent => 0.0,
                };
                let s = s * gain;
                out[f * self.out_channels + c] = s;
                self.shared.peaks.record(c, s);
            }
            self.pos += ratio;
        }

        let consumed = (self.pos as usize).min(available);
        buf.drain(..consumed * sc);
        self.pos -= consumed as f64;
        if self.priming {
            self.pos = 0.0;
        }
    }
}
