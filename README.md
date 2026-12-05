<div align="center">

<img src="src-tauri/icons/128x128.png" alt="AudioMaz icon" width="96" />

# AudioMaz

Play one audio source on several devices at the same time.

[![Latest release](https://img.shields.io/github/v/release/KrishnaVyshak/audiomaz?label=release&style=flat-square)](https://github.com/KrishnaVyshak/audiomaz/releases/latest)
[![Downloads](https://img.shields.io/github/downloads/KrishnaVyshak/audiomaz/total?style=flat-square)](https://github.com/KrishnaVyshak/audiomaz/releases)
[![Stars](https://img.shields.io/github/stars/KrishnaVyshak/audiomaz?style=flat-square)](https://github.com/KrishnaVyshak/audiomaz/stargazers)
[![Open issues](https://img.shields.io/github/issues/KrishnaVyshak/audiomaz?style=flat-square)](https://github.com/KrishnaVyshak/audiomaz/issues)
[![Last commit](https://img.shields.io/github/last-commit/KrishnaVyshak/audiomaz?style=flat-square)](https://github.com/KrishnaVyshak/audiomaz/commits)

![Platform](https://img.shields.io/badge/platform-Windows-0078D4?style=flat-square)
![Tauri](https://img.shields.io/badge/Tauri-2-24C8DB?style=flat-square&logo=tauri&logoColor=white)
![Rust](https://img.shields.io/badge/Rust-2024-000000?style=flat-square&logo=rust&logoColor=white)
![React](https://img.shields.io/badge/React-19-61DAFB?style=flat-square&logo=react&logoColor=black)

</div>

---

## What AudioMaz does

Windows usually sends sound to one output device. AudioMaz copies the sound from one source and plays it on two or more output devices together. For example, you can play music on your speakers and on your headphones at the same time.

In this document, three words have one meaning each:

- A **source** is the audio that AudioMaz captures. A source can be an audio device or one program.
- An **output** is a device that plays the captured audio.
- A **split** is one source that AudioMaz sends to one or more outputs.

## Features

- **Device capture.** Capture the sound from a playback device or from a microphone.
- **Program capture.** Capture the sound from one program only, for example a browser or a music player.
- **Many outputs.** Send one source to as many outputs as you need.
- **Controls for each output.** Set the volume, mute, and delay for each output.
- **Sync delay.** Add a delay to an output to align it with a slower device, such as Bluetooth headphones.
- **Level meters.** See the live signal level of the source and of each output.
- **Buffer settings.** Select a buffer size from 20 ms to 150 ms. A small buffer gives tighter sync. A large buffer helps on slow computers.
- **Tray mode.** Keep AudioMaz in the system tray when you close the window.
- **Start at sign-in.** Start AudioMaz automatically when you sign in to Windows.
- **Resume splits.** Start your last splits again when AudioMaz opens.
- **Themes.** Use a light theme or a dark theme.

## Requirements

- Windows 10 or Windows 11, 64-bit.
- Two or more output devices.
- Program capture needs Windows 11 or Windows 10 build 20348 or later.

AudioMaz installs the Microsoft Edge WebView2 runtime if your computer does not have it.

## Installation

1. Go to the [latest release page](https://github.com/KrishnaVyshak/audiomaz/releases/latest).
2. Find the **Assets** section at the bottom of the release.
3. Download the file that ends with `-setup.exe`.
4. Open the downloaded file.
5. If Windows SmartScreen shows a warning, click **More info**, then click **Run anyway**.
6. Follow the steps in the installer.
7. Open AudioMaz from the Start menu.

If you manage computers for an organization, download the `.msi` file instead. The `.msi` file supports silent installation with standard Windows tools.

## How to use AudioMaz

1. Open AudioMaz.
2. Create a new split.
3. Select a source. The source can be a device or a program.
4. Add an output for each device that must play the audio.
5. Set the volume of each output.
6. If one output plays later than the others, add a delay to the faster outputs.
7. Start the split.

To stop the audio on all outputs, stop the split. To close AudioMaz fully, right-click the tray icon and select **Quit**.

## Tips for good sound

- Bluetooth devices usually play later than wired devices. Add a delay of 100 ms to 250 ms to the wired outputs.
- If you hear clicks or gaps, increase the buffer size in **Settings**.
- Do not select a device as a source and as an output in the same split. This causes an echo.

## Build from source

You need these tools:

- [Node.js](https://nodejs.org/) 20 or later
- [Rust](https://www.rust-lang.org/tools/install), stable version
- The [Tauri prerequisites for Windows](https://tauri.app/start/prerequisites/)

Do these steps to run AudioMaz in development mode:

1. Clone this repository.
2. Open a terminal in the project folder.
3. Run `npm install`.
4. Run `npm run tauri dev`.

Do this step to make the installers:

1. Run `npm run installer`.

The build script puts the `.exe` and `.msi` installers in the `release` folder.

## Project structure

| Folder | Contents |
| --- | --- |
| `src/` | The user interface. It uses React, TypeScript, and Tailwind CSS. |
| `src-tauri/src/audio/` | The audio engine. It captures the source and plays the outputs. |
| `src-tauri/src/lib.rs` | The tray icon, the window, and the commands for the user interface. |
| `scripts/` | The script that builds the installers. |

## Contribute

Contributions are welcome. Use these steps:

1. Open an issue to describe the bug or the feature.
2. Fork the repository.
3. Make your change on a new branch.
4. Test your change with `npm run tauri dev`.
5. Open a pull request that refers to the issue.

## Report a problem

Open an issue on the [issues page](https://github.com/KrishnaVyshak/audiomaz/issues). Give this information:

- Your Windows version
- The source and the outputs that you use
- The steps that cause the problem
- A screenshot, if possible

---

<div align="center">

![AI assisted](https://img.shields.io/badge/AI-assisted-8A2BE2?style=flat-square)

AI tools helped to make parts of this project.

</div>
