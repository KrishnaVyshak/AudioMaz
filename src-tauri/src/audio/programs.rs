use std::collections::{HashMap, HashSet};
use std::sync::atomic::{AtomicBool, Ordering};
use std::sync::{mpsc, Arc, Mutex};
use std::thread::JoinHandle;
use std::time::Duration;

use serde::Serialize;
use windows::core::{implement, Interface, Ref, HRESULT, HSTRING, PWSTR};
use windows::Win32::Foundation::{CloseHandle, HANDLE, WAIT_OBJECT_0};
use windows::Win32::Media::Audio::*;
use windows::Win32::Media::Multimedia::WAVE_FORMAT_IEEE_FLOAT;
use windows::Win32::Storage::FileSystem::{GetFileVersionInfoSizeW, GetFileVersionInfoW, VerQueryValueW};
use windows::Win32::System::Com::StructuredStorage::PROPVARIANT;
use windows::Win32::System::Com::{
    CoCreateInstance, CoInitializeEx, IAgileObject, IAgileObject_Impl, BLOB, CLSCTX_ALL, COINIT_MULTITHREADED,
};
use windows::Win32::System::Diagnostics::ToolHelp::{
    CreateToolhelp32Snapshot, Process32FirstW, Process32NextW, PROCESSENTRY32W, TH32CS_SNAPPROCESS,
};
use windows::Win32::System::Threading::{
    CreateEventW, OpenProcess, QueryFullProcessImageNameW, WaitForSingleObject, PROCESS_NAME_WIN32,
    PROCESS_QUERY_LIMITED_INFORMATION,
};
use windows::Win32::System::Variant::VT_BLOB;

pub const PREFIX: &str = "app:";
pub const RATE: u32 = 48_000;
pub const CHANNELS: u16 = 2;

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct ProgramInfo {
    pub id: String,
    pub name: String,
    pub exe: String,
    pub playing: bool,
}

fn com_init() {
    unsafe {
        let _ = CoInitializeEx(None, COINIT_MULTITHREADED);
    }
}

struct Proc {
    pid: u32,
    parent: u32,
    exe: String,
}

fn processes() -> Vec<Proc> {
    let mut out = Vec::new();
    unsafe {
        let Ok(snap) = CreateToolhelp32Snapshot(TH32CS_SNAPPROCESS, 0) else { return out };
        let mut e = PROCESSENTRY32W { dwSize: size_of::<PROCESSENTRY32W>() as u32, ..Default::default() };
        if Process32FirstW(snap, &mut e).is_ok() {
            loop {
                let len = e.szExeFile.iter().position(|&c| c == 0).unwrap_or(e.szExeFile.len());
                out.push(Proc {
                    pid: e.th32ProcessID,
                    parent: e.th32ParentProcessID,
                    exe: String::from_utf16_lossy(&e.szExeFile[..len]),
                });
                if Process32NextW(snap, &mut e).is_err() {
                    break;
                }
            }
        }
        let _ = CloseHandle(snap);
    }
    out
}

fn exe_path(pid: u32) -> Option<String> {
    unsafe {
        let h = OpenProcess(PROCESS_QUERY_LIMITED_INFORMATION, false, pid).ok()?;
        let mut buf = [0u16; 1024];
        let mut len = buf.len() as u32;
        let ok = QueryFullProcessImageNameW(h, PROCESS_NAME_WIN32, PWSTR(buf.as_mut_ptr()), &mut len);
        let _ = CloseHandle(h);
        ok.ok()?;
        Some(String::from_utf16_lossy(&buf[..len as usize]))
    }
}

fn file_description(path: &str) -> Option<String> {
    unsafe {
        let wpath = HSTRING::from(path);
        let size = GetFileVersionInfoSizeW(&wpath, None);
        if size == 0 {
            return None;
        }
        let mut data = vec![0u8; size as usize];
        GetFileVersionInfoW(&wpath, None, size, data.as_mut_ptr().cast()).ok()?;

        let mut ptr = std::ptr::null_mut();
        let mut len = 0u32;
        let key = if VerQueryValueW(data.as_ptr().cast(), &HSTRING::from("\\VarFileInfo\\Translation"), &mut ptr, &mut len)
            .as_bool()
            && len >= 4
        {
            let pair = ptr as *const u16;
            format!("\\StringFileInfo\\{:04x}{:04x}\\FileDescription", *pair, *pair.add(1))
        } else {
            "\\StringFileInfo\\040904b0\\FileDescription".to_string()
        };
        if !VerQueryValueW(data.as_ptr().cast(), &HSTRING::from(key), &mut ptr, &mut len).as_bool() || len == 0 {
            return None;
        }
        let text = std::slice::from_raw_parts(ptr as *const u16, len as usize);
        let end = text.iter().position(|&c| c == 0).unwrap_or(text.len());
        let s = String::from_utf16_lossy(&text[..end]).trim().to_string();
        (!s.is_empty()).then_some(s)
    }
}

fn sessions() -> windows::core::Result<Vec<(u32, bool)>> {
    com_init();
    let mut out = Vec::new();
    unsafe {
        let enumerator: IMMDeviceEnumerator = CoCreateInstance(&MMDeviceEnumerator, None, CLSCTX_ALL)?;
        let devices = enumerator.EnumAudioEndpoints(eRender, DEVICE_STATE_ACTIVE)?;
        for i in 0..devices.GetCount()? {
            let Ok(device) = devices.Item(i) else { continue };
            let Ok(manager) = device.Activate::<IAudioSessionManager2>(CLSCTX_ALL, None) else { continue };
            let Ok(list) = manager.GetSessionEnumerator() else { continue };
            for j in 0..list.GetCount().unwrap_or(0) {
                let Ok(control) = list.GetSession(j) else { continue };
                let Ok(control2) = control.cast::<IAudioSessionControl2>() else { continue };
                if control2.IsSystemSoundsSession() == HRESULT(0) {
                    continue;
                }
                let Ok(pid) = control2.GetProcessId() else { continue };
                let active = control.GetState().map(|s| s == AudioSessionStateActive).unwrap_or(false);
                out.push((pid, active));
            }
        }
    }
    Ok(out)
}

pub fn list() -> Result<Vec<ProgramInfo>, String> {
    let sessions = sessions().map_err(|e| e.message())?;
    let procs = processes();
    let by_pid: HashMap<u32, &Proc> = procs.iter().map(|p| (p.pid, p)).collect();
    let own_pid = std::process::id();

    let mut programs: HashMap<String, ProgramInfo> = HashMap::new();
    let mut named = HashSet::new();
    for (pid, active) in sessions {
        if pid == 0 || pid == own_pid {
            continue;
        }
        let Some(p) = by_pid.get(&pid) else { continue };
        let key = p.exe.to_lowercase();
        let entry = programs.entry(key.clone()).or_insert_with(|| ProgramInfo {
            id: format!("{PREFIX}{key}"),
            name: p.exe.trim_end_matches(".exe").trim_end_matches(".EXE").to_string(),
            exe: p.exe.clone(),
            playing: false,
        });
        entry.playing |= active;
        if named.insert(key) {
            if let Some(desc) = exe_path(pid).as_deref().and_then(file_description) {
                entry.name = desc;
            }
        }
    }

    let mut list: Vec<_> = programs.into_values().collect();
    list.sort_by(|a, b| (!a.playing, a.name.to_lowercase()).cmp(&(!b.playing, b.name.to_lowercase())));
    Ok(list)
}

fn resolve(id: &str) -> Result<u32, String> {
    let exe = id.strip_prefix(PREFIX).unwrap_or(id).to_lowercase();
    let procs = processes();
    let by_pid: HashMap<u32, &Proc> = procs.iter().map(|p| (p.pid, p)).collect();
    let matches = |p: &Proc| p.exe.to_lowercase() == exe;

    let with_session = sessions()
        .unwrap_or_default()
        .into_iter()
        .map(|(pid, _)| pid)
        .find(|pid| by_pid.get(pid).is_some_and(|p| matches(p)));
    let mut pid = with_session
        .or_else(|| procs.iter().find(|p| matches(p)).map(|p| p.pid))
        .ok_or_else(|| format!("{exe} isn't running."))?;

    let mut guard = 0;
    while let Some(parent) = by_pid.get(&pid).and_then(|p| by_pid.get(&p.parent)) {
        if !matches(parent) || parent.pid == pid || guard > 64 {
            break;
        }
        pid = parent.pid;
        guard += 1;
    }
    Ok(pid)
}

#[implement(IActivateAudioInterfaceCompletionHandler, IAgileObject)]
struct Activated(Mutex<Option<mpsc::Sender<()>>>);

impl IActivateAudioInterfaceCompletionHandler_Impl for Activated_Impl {
    fn ActivateCompleted(&self, _op: Ref<IActivateAudioInterfaceAsyncOperation>) -> windows::core::Result<()> {
        if let Some(tx) = self.0.lock().unwrap().take() {
            let _ = tx.send(());
        }
        Ok(())
    }
}

impl IAgileObject_Impl for Activated_Impl {}

pub struct ProcessCapture {
    stop: Arc<AtomicBool>,
    thread: Option<JoinHandle<()>>,
}

impl Drop for ProcessCapture {
    fn drop(&mut self) {
        self.stop.store(true, Ordering::Relaxed);
        if let Some(t) = self.thread.take() {
            let _ = t.join();
        }
    }
}

pub fn capture(
    id: &str,
    mut on_data: impl FnMut(&[f32]) + Send + 'static,
    mut on_error: impl FnMut(String) + Send + 'static,
) -> Result<ProcessCapture, String> {
    let pid = resolve(id)?;
    let stop = Arc::new(AtomicBool::new(false));
    let stop_flag = stop.clone();
    let (ready_tx, ready_rx) = mpsc::channel::<Result<(), String>>();

    let thread = std::thread::Builder::new()
        .name(format!("capture-{pid}"))
        .spawn(move || {
            com_init();
            let session = match open(pid) {
                Ok(s) => {
                    let _ = ready_tx.send(Ok(()));
                    s
                }
                Err(e) => {
                    let _ = ready_tx.send(Err(e));
                    return;
                }
            };
            if let Err(e) = run(&session, &stop_flag, &mut on_data) {
                on_error(e.message());
            }
            unsafe {
                let _ = session.client.Stop();
                let _ = CloseHandle(session.event);
            }
        })
        .map_err(|e| e.to_string())?;

    match ready_rx.recv_timeout(Duration::from_secs(5)) {
        Ok(Ok(())) => Ok(ProcessCapture { stop, thread: Some(thread) }),
        Ok(Err(e)) => Err(e),
        Err(_) => {
            stop.store(true, Ordering::Relaxed);
            Err("Windows took too long to start capturing the program.".into())
        }
    }
}

struct Session {
    client: IAudioClient,
    capture: IAudioCaptureClient,
    event: HANDLE,
}

fn open(pid: u32) -> Result<Session, String> {
    let fail = |what: &str, e: windows::core::Error| format!("{what}: {}", e.message());
    unsafe {
        let params = AUDIOCLIENT_ACTIVATION_PARAMS {
            ActivationType: AUDIOCLIENT_ACTIVATION_TYPE_PROCESS_LOOPBACK,
            Anonymous: AUDIOCLIENT_ACTIVATION_PARAMS_0 {
                ProcessLoopbackParams: AUDIOCLIENT_PROCESS_LOOPBACK_PARAMS {
                    TargetProcessId: pid,
                    ProcessLoopbackMode: PROCESS_LOOPBACK_MODE_INCLUDE_TARGET_PROCESS_TREE,
                },
            },
        };
        let mut prop = std::mem::ManuallyDrop::new(PROPVARIANT::default());
        {
            let inner = &mut *prop.Anonymous.Anonymous;
            inner.vt = VT_BLOB;
            inner.Anonymous.blob = BLOB {
                cbSize: size_of::<AUDIOCLIENT_ACTIVATION_PARAMS>() as u32,
                pBlobData: &params as *const _ as *mut u8,
            };
        }

        let (tx, rx) = mpsc::channel();
        let handler: IActivateAudioInterfaceCompletionHandler = Activated(Mutex::new(Some(tx))).into();
        let op = ActivateAudioInterfaceAsync(
            VIRTUAL_AUDIO_DEVICE_PROCESS_LOOPBACK,
            &IAudioClient::IID,
            Some(&*prop),
            &handler,
        )
        .map_err(|e| {
            format!("Per-program capture needs Windows 10 version 2004 or later ({})", e.message())
        })?;
        rx.recv_timeout(Duration::from_secs(5))
            .map_err(|_| "Windows didn't respond to the capture request.".to_string())?;

        let mut hr = HRESULT(0);
        let mut unknown = None;
        op.GetActivateResult(&mut hr, &mut unknown).map_err(|e| fail("Capture request failed", e))?;
        hr.ok().map_err(|e| fail("Couldn't capture the program", e))?;
        let client: IAudioClient = unknown
            .ok_or("Windows returned no audio client.")?
            .cast()
            .map_err(|e| fail("Unexpected audio client", e))?;

        let format = WAVEFORMATEX {
            wFormatTag: WAVE_FORMAT_IEEE_FLOAT as u16,
            nChannels: CHANNELS,
            nSamplesPerSec: RATE,
            wBitsPerSample: 32,
            nBlockAlign: CHANNELS * 4,
            nAvgBytesPerSec: RATE * CHANNELS as u32 * 4,
            cbSize: 0,
        };
        client
            .Initialize(
                AUDCLNT_SHAREMODE_SHARED,
                AUDCLNT_STREAMFLAGS_LOOPBACK
                    | AUDCLNT_STREAMFLAGS_EVENTCALLBACK
                    | AUDCLNT_STREAMFLAGS_AUTOCONVERTPCM
                    | AUDCLNT_STREAMFLAGS_SRC_DEFAULT_QUALITY,
                200_000,
                0,
                &format,
                None,
            )
            .map_err(|e| fail("Couldn't set up capture", e))?;

        let capture: IAudioCaptureClient = client.GetService().map_err(|e| fail("Capture service", e))?;
        let event = CreateEventW(None, false, false, None).map_err(|e| fail("Event", e))?;
        client.SetEventHandle(event).map_err(|e| fail("Event", e))?;
        client.Start().map_err(|e| fail("Couldn't start capture", e))?;
        Ok(Session { client, capture, event })
    }
}

fn run(s: &Session, stop: &AtomicBool, on_data: &mut impl FnMut(&[f32])) -> windows::core::Result<()> {
    let channels = CHANNELS as usize;
    let mut scratch: Vec<f32> = Vec::new();
    while !stop.load(Ordering::Relaxed) {
        if unsafe { WaitForSingleObject(s.event, 100) } != WAIT_OBJECT_0 {
            continue;
        }
        loop {
            let packet = unsafe { s.capture.GetNextPacketSize()? };
            if packet == 0 {
                break;
            }
            let mut data = std::ptr::null_mut();
            let mut frames = 0u32;
            let mut flags = 0u32;
            unsafe { s.capture.GetBuffer(&mut data, &mut frames, &mut flags, None, None)? };
            let samples = frames as usize * channels;
            scratch.clear();
            if flags & AUDCLNT_BUFFERFLAGS_SILENT.0 as u32 != 0 || data.is_null() {
                scratch.resize(samples, 0.0);
            } else {
                scratch.extend_from_slice(unsafe { std::slice::from_raw_parts(data as *const f32, samples) });
            }
            unsafe { s.capture.ReleaseBuffer(frames)? };
            on_data(&scratch);
        }
    }
    Ok(())
}
