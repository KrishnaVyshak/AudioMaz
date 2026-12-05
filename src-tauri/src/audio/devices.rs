use std::collections::HashSet;
use std::str::FromStr;

use cpal::traits::{DeviceTrait, HostTrait};
use serde::Serialize;

#[derive(Serialize, Clone, Copy, PartialEq, Eq)]
#[serde(rename_all = "lowercase")]
pub enum DeviceKind {
    Output,
    Input,
}

#[derive(Serialize, Clone)]
#[serde(rename_all = "camelCase")]
pub struct DeviceInfo {
    pub id: String,
    pub name: String,
    pub kind: DeviceKind,
    pub is_default: bool,
    pub channels: u16,
    pub sample_rate: u32,
}

pub fn host() -> cpal::Host {
    cpal::default_host()
}

fn id_of(device: &cpal::Device) -> Option<String> {
    device.id().ok().map(|id| id.to_string())
}

fn name_of(device: &cpal::Device) -> String {
    device
        .description()
        .map(|d| d.name().to_string())
        .unwrap_or_else(|_| device.to_string())
}

pub fn list() -> Result<Vec<DeviceInfo>, String> {
    let host = host();
    let default_out = host.default_output_device().as_ref().and_then(id_of);
    let default_in = host.default_input_device().as_ref().and_then(id_of);

    let mut seen = HashSet::new();
    let mut out = Vec::new();

    let outputs = host.output_devices().map_err(|e| e.to_string())?;
    for device in outputs {
        let (Some(id), Ok(cfg)) = (id_of(&device), device.default_output_config()) else {
            continue;
        };
        seen.insert(id.clone());
        out.push(DeviceInfo {
            is_default: default_out.as_deref() == Some(id.as_str()),
            name: name_of(&device),
            kind: DeviceKind::Output,
            channels: cfg.channels(),
            sample_rate: cfg.sample_rate(),
            id,
        });
    }

    let inputs = host.input_devices().map_err(|e| e.to_string())?;
    for device in inputs {
        let Some(id) = id_of(&device) else { continue };
        if seen.contains(&id) {
            continue;
        }
        let Ok(cfg) = device.default_input_config() else { continue };
        out.push(DeviceInfo {
            is_default: default_in.as_deref() == Some(id.as_str()),
            name: name_of(&device),
            kind: DeviceKind::Input,
            channels: cfg.channels(),
            sample_rate: cfg.sample_rate(),
            id,
        });
    }

    out.sort_by(|a, b| {
        (a.kind != DeviceKind::Output, !a.is_default, a.name.to_lowercase())
            .cmp(&(b.kind != DeviceKind::Output, !b.is_default, b.name.to_lowercase()))
    });
    Ok(out)
}

pub fn find(id: &str) -> Result<cpal::Device, String> {
    let parsed = cpal::DeviceId::from_str(id).map_err(|e| e.to_string())?;
    host()
        .device_by_id(&parsed)
        .ok_or_else(|| "The device is no longer connected.".to_string())
}

pub fn is_output(device: &cpal::Device) -> bool {
    device.default_output_config().is_ok()
}

pub fn display_name(device: &cpal::Device) -> String {
    name_of(device)
}
