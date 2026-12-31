# Jarvis for Claude

A companion that floats on your Windows or Mac screen and reacts to Claude's voice during Claude Code voice calls (`/voice call`).

[Versão em português](https://github.com/GabriellCabrall/jarvis-claude/blob/329fe605d186b8dc0072ee6b57a9beb92f071f23/README.md)

| Jarvis sphere | Claude face |
|---|---|
| ![Blue holographic sphere with rings and particles](docs/esfera.png) | ![Small white and blue robot with big eyes](docs/rosto.png) |
| Rings and particles that pulse with the voice | Looks around, blinks and moves its mouth while speaking |

- The window is transparent, stays on top of the others and lets clicks pass through.
- It appears when there is sound and disappears after 12 seconds of silence.
- It can open by itself when a call starts, and closes when the call ends.

The app menus and some command names are in Portuguese. This guide shows the original label with its translation.

## Requirements

For Mac, see [On Mac](#on-mac).

- **Windows 11**
- **[Node.js](https://nodejs.org)** 22.12 or newer
- **[Git](https://git-scm.com/download/win)**, to download the project
- **Claude Code** with voice calls (`/voice call`)

You don't need to install a compiler: the project uses the C# one that ships with Windows.

## Install

Open PowerShell in the folder where you want to keep the project and run, one line at a time:

```powershell
git clone https://github.com/GabriellCabrall/jarvis-claude.git
cd jarvis-claude
npm install
npm run setup
```

- `npm install` downloads the libraries.
- `npm run setup` downloads Electron, which provides the app window, and builds the two programs in the `audio` folder.

To check that it worked, without needing a call:

```powershell
npm run demo
```

The sphere should appear in the bottom right corner and speak a sentence using the Windows voice. The demo then closes by itself.

## Open automatically on calls

The **watcher** (`vigia`) is a small windowless program that starts along with Claude Code. When you start a call, it opens Jarvis. To turn it on:

```powershell
npm run vigia:ligar
```

Then open a new Claude Code session and use `/voice call`.

- The command adds a `SessionStart` hook to Claude Code's `settings.json` and keeps a copy of the previous file in `settings.json.antes-do-jarvis`.
- The watcher uses about 22 MB of memory and exits one minute after the last Claude Code instance closes.
- If you move the project folder, run the command again.
- To turn it off: `npm run vigia:desligar`.

## On Mac

> **Experimental:** this version builds and detects a simulated call on a GitHub-hosted Mac, but it has not been tested on a real voice call yet.

You need:

- **macOS 14.2** or newer
- **[Node.js](https://nodejs.org)** 22.12 or newer
- **Apple's command line tools**, which include Git and the compiler: run `xcode-select --install` in Terminal and wait for it to finish. If it says they are already installed, you're all set
- **Claude Code** with voice calls (`/voice call`)

In Terminal, one line at a time:

```bash
cd ~
git clone https://github.com/GabriellCabrall/jarvis-claude.git
cd jarvis-claude
npm install
npm run setup
npm run demo
```

The first time, macOS asks whether **Electron** can record system audio. Allow it and run `npm run demo` again: the sphere should appear, speak a sentence and move with the voice. Jarvis only measures the volume, but macOS uses this same permission for everything.

To open it automatically on calls, run `npm run vigia:ligar` and open a new Claude Code session. To open it manually, use `npm start`.

What changes compared to Windows:

- The blue ring is in the **menu bar**, at the top of the screen. Click it to open the menu and, for example, switch from the sphere to "Rosto do Claude" (Claude face).
- To move it, hold **Command (⌘)** instead of Ctrl.
- Keep the project in your home folder, as above. In Documents or Desktop, macOS asks for another permission.

If the window appears but doesn't move with the voice, open System Settings > Privacy & Security > Screen & System Audio Recording and enable Electron.

To ask for help with a problem, send a screenshot, the `jarvis.log` file from the project folder and the output of `./audio/JarvisMac list`, run during a call.

## Usage

Without the watcher, double-click `Abrir Jarvis.cmd` to open it.

The controls are in the **blue ring in the system tray**, near the clock. If you don't see it, click the `^` arrow.

| To | Do this |
|---|---|
| Move it | Hold **Ctrl** with the mouse over it, drag and release. Or click the ring and drag |
| Change the look | Right-click, "Esfera do Jarvis" (Jarvis sphere) or "Rosto do Claude" (Claude face) |
| Change the color | Right-click, "Cor da esfera" (Sphere color) or "Cor do rosto" (Face color): azul (blue), verde (green), amarelo (yellow) or vermelho (red) |
| Return to the original spot | Right-click, "Voltar para o canto" (Back to the corner) |
| Keep it visible during silence | Right-click, "Manter visível durante a chamada" (Keep visible during the call) |
| See and hear a demo | Right-click, "Demonstração com voz" (Voice demo) |
| React to music and other sounds | Right-click, "Reagir a todo o som do PC" (React to all PC sound) |
| Close it | Right-click, "Fechar o Jarvis" (Close Jarvis) |

The chosen look, colors and position are saved.

## Troubleshooting

- **Nothing appears during the call:** the window only shows up when there is sound. Check that the ring is in the tray; if it isn't, open `Abrir Jarvis.cmd`.
- **Jarvis doesn't open by itself:** run `npm run vigia:ligar` and open a new Claude Code session.
- **"Falta o JarvisVigia.exe" or "falta audio/ClaudeAudio.exe"** (missing file): run `npm run setup`.
- **`setup` fails to replace a file:** close Jarvis and all Claude Code sessions, wait a minute and try again.

## Resource usage

Measured on a PC with an RTX 5060: about 210 MB of memory and 4% CPU with the sphere or the face on screen.

## Privacy

The audio reader only measures the volume and spectrum of the sound coming out of `claude.exe`, in memory. It doesn't record audio, doesn't use the microphone and doesn't send anything over the internet. The "Reagir a todo o som do PC" option measures the sound of the whole computer, in the same way.

For Ctrl-dragging to work, it also checks whether the Ctrl key and the main mouse button are pressed. No other key is read, and none of this is stored.

## Uninstall

Run `npm run vigia:desligar`, close Jarvis from the tray and delete the project folder.

## How it's built

| File | What it does |
|---|---|
| `main.js` | window, tray, position and audio reader startup (Electron) |
| `sphere.js` | sphere (Three.js), voice signal and look switching |
| `cores.js` | color schemes for the sphere and the face |
| `face.js` | robot, drawn with formulas on the GPU |
| `audio/ClaudeAudio.cs` | measures Claude's sound (WASAPI process loopback) |
| `audio/JarvisVigia.cs` | watcher: opens Jarvis when a call starts |
| `audio/mac/main.swift` | Mac audio reader and watcher (Core Audio taps) |
| `scripts/build-audio.mjs` | builds the programs in the `audio` folder |
| `scripts/abrir.mjs` | opens Jarvis on Windows and Mac |
| `scripts/vigia.mjs` | turns the watcher on and off in Claude Code |

The watcher detects a call through Claude Code's `--voice-call-helper` process. That is an internal detail and may change in future versions.
