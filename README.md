# ADB Touch Overlay

**English** | [简体中文](README.zh-CN.md) | [日本語](README.ja.md) | [ภาษาไทย](README.th.md)

**Zero-dependency wireless ADB multi-touch overlay for OBS Studio** — built for Android mobile rhythm game streamers and recorders who use a USB-C / HDMI capture card and want bold, customizable touch visuals **in OBS only**, keeping the tablet screen completely clean while playing.

![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Zero Dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)
![OBS Browser Source](https://img.shields.io/badge/OBS-Browser%20Source-302E31?logo=obsstudio&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)

---

## Demo

Watch it in action — bold multi-touch rings & slide trails rendered in OBS while the physical tablet screen (bottom-right handcam) stays completely clean:

<p>
  <a href="https://youtu.be/jxGFTaH_ilY">
    <img src="./docs/demo.gif" alt="ADB Touch Overlay live demo" width="720" />
  </a>
</p>

*[Watch the full 60 FPS recording with audio on YouTube](https://youtu.be/jxGFTaH_ilY)*

---

## Origin & Inspiration

This project started with a simple question: *"Can ADB detect a tablet's touch input and finger positions in real time?"*

It was also inspired by **Champions of Paradigm**, the official tournament hosted and broadcast by **TunerGames** (the developers of *Paradigm: Reboot*). During the [tournament livestream](https://www.youtube.com/live/qV0_x0YFxs0), I noticed that while the players' iPad screens had no touch indicators at all, the live video feed captured over USB-C displayed clean circles tracking every finger's position and movement—which sparked the idea to recreate that experience for Android tablets in OBS.

---

## Why This Exists

When recording mobile rhythm games (Paradigm: Reboot, Arcaea, Phigros, Project Sekai, Cytus, Rotaeno, etc.) via a hardware capture card:

- Android's built-in **Show taps** draws directly on your tablet screen—distracting while playing—and the tiny translucent white dot easily blends into bright notes and flashes.
- Because the tablet's USB-C port is already occupied outputting HDMI/DP video to your capture card, you can't use USB ADB simultaneously.

**ADB Touch Overlay** solves both problems by streaming raw Linux multi-touch events over **Wireless Debugging (ADB)** into a **transparent OBS Browser Source** with a configurable **millisecond sync buffer** to match your capture card's latency:

```text
Video:  Android Tablet ──(USB-C / HDMI)──▶ Capture Card ─────────▶ OBS Video Capture
                                                                           │
Touch:  Android Tablet ──(Wireless ADB)──▶ Node.js Bridge ──(SSE)──▶ OBS Browser Source
                                            (Delay Sync)             (Transparent Layer)
```

---

## Features

- **100% Clean Tablet Screen:** Touch visuals render exclusively on your PC inside OBS—nothing is drawn on your tablet.
- **Full 10-Finger Multi-Touch:** Parses Linux Multi-Touch Protocol Type B (`ABS_MT_SLOT`, `ABS_MT_TRACKING_ID`, `ABS_MT_POSITION_X/Y`) via `adb exec-out getevent`.
- **Auto-Detection:** Automatically finds your tablet's touchscreen `/dev/input/eventX` node and exact digitizer coordinate bounds (no hardcoded device paths or pixel math).
- **Capture-Card Sync Delay (`0–500 ms`):** Built-in frame delay buffer with `±1 ms` and `±10 ms` fine-tuning so taps land on the exact frame notes hit the judgment line.
- **High-Contrast Rhythm Visuals & Custom Shapes:**
  - **7 Touch Styles:** Circle, Square, Triangle, 5-Star, 4-Star (`+`), 4-Star (`×`), and **Custom Image Upload** (JPG, JPEG, PNG with transparency, or WebP — 1:1 recommended, any ratio supported).
  - Bold outlines with optional **high-contrast dark outlines**, **toggleable center dot**, **shape-matched tap ripple bursts**, **smooth tapered slide/flick trails**, **neon glow**, **10-finger customizable rainbow colors**, and optional **finger slot numbers**.
  - **Built-in Quick Presets + 3 Saved Preset Slots:** Save, load, import, and export up to 3 custom visual presets as `.json` files (including custom images & rainbow palettes) without overwriting your sync delay or rotation.
- **OBS Alignment Helper:** Toggleable corner brackets (`TL / TR / BL / BR`) and crosshair in OBS so you can align the overlay pixel-perfectly over your capture card in seconds.
- **Safe ADB Lifecycle & Manual/Auto-Connect Toggle:** Defaults to **Manual mode** (`ADB_MDNS=0`) so ADB never silently auto-connects over Wi-Fi, with an optional **Auto-Connect** toggle in the Control Panel. Closing the server or clicking **Disconnect ADB** automatically runs `adb disconnect` and `adb kill-server` so no background ADB daemon lingers after your session.
- **Rotation & Multi-Device Support:** `0° / 90° / 180° / 270°` rotation buttons + Auto-Detect Orientation, `Flip X/Y`, multi-device selector, wireless `IP:Port` connect box, and a one-click **Disconnect ADB** button.
- **Zero External Dependencies:** Pure Node.js standard library (`http`, `child_process`, `fs`, `path`). No `npm install`, no build step.

---

## Requirements

- **Android phone or tablet** with **Developer Options → Wireless Debugging** enabled (no root required on most devices; see [Compatibility Check](#compatibility-check)).
- **Node.js v18+** and **Android Platform Tools (`adb`)** on your PC.
- **OBS Studio** (Browser Source).
- Tablet and PC on the **same Wi-Fi network** (5 GHz Wi-Fi or PC on Ethernet recommended for minimal jitter).

> **Note for iPad / iOS:** iPadOS does not expose raw system-wide touch events over wireless debugging—this tool is Android-only.

---

## Recommended Hardware & Setup

### Essentials (Must-Have)
- **Android phone or tablet** supporting **USB-C DisplayPort Alt Mode** (wired video output)
- **Video capture card**
- **Stable Wi-Fi network** (5 GHz Wi-Fi or PC on Ethernet recommended)
- **USB-C charger**
- **Software:** OBS Studio + `adb-touch-overlay`

### By Playstyle
- **Standard Flat-Desk Rhythm Games** (*Arcaea, Phigros, Project Sekai, Milthm, Paradigm: Reboot, etc.*):
  - Either a **USB-C hub + video cable** or a **dedicated USB-C to HDMI/DP cable**, depending on your capture card's input port *(double-check your gear's ports before buying)*.
  - **Anti-slip mat** (keeps the tablet steady during fast taps/slides).
  - **USB-C charger** (especially helpful if using a PD-passthrough hub or cable).
- **Rotaeno (Handheld Rotation):**
  - A **dedicated USB-C to HDMI/DP cable** is strongly recommended over a USB-C hub—hubs are bulky when rotating frequently and are prone to losing the video signal mid-spin.

### Author's Setup (Reference)

<p>
  <img src="./docs/setup.jpg" alt="Author's hardware setup: Xiaomi Pad 6, UGREEN 55330 USB-C to HDMI cable, UGREEN 25854 capture card, and UGREEN 45W GaN charger with Genshin Impact Edition PD cable" width="720" />
</p>

| Gear | Approx. Price (USD) |
| :--- | :---: |
| **Xiaomi Pad 6** *(regional reference price)* | ~$349–$399 |
| **UGREEN 55330** USB-C to HDMI 4K Cable | ~$9.30 |
| **UGREEN 25854** HD USB Video Capture Card | ~$12.40 |
| **UGREEN 65050** 45W USB-C GaN Fast Charger + **UGREEN 45063GI** USB-C to USB-C PD Cable *(Genshin Impact Edition)* | ~$13.70 |

> *Notes:*
> - *Accessory prices are converted from what I originally paid in Thailand (including shipping and discounts), while the tablet price reflects typical regional retail pricing.*
> - *Warning: The **Xiaomi Pad 6 is getting old now**—if you're buying a tablet today, go for something newer like the **Pad 7 or Pad 8** instead unless you find an absolute steal of a deal.*
> - *Some items are purely optional—especially the Genshin Impact Edition charging cable; any standard USB-C PD cable works just as well, the author just wants to flex. Better alternatives also exist for gear like the capture card.*
> - *No, UGREEN did not sponsor this project—I just genuinely like their gear because it offers solid build quality at a very reasonable price.*

---

## Not a cheating tool

This tool only reads touch events and draws them in OBS on your PC.
It does not send or automate inputs, modify game files or read game memory.
It is not intended to support cheating.

Some games may restrict Developer Options or ADB. Check your game's rules
and use this at your own risk.

>"I'm fully against cheating. Games should be played with your own skill and knowledge, not with tools that play for you or give you an unfair advantage." - TXTLE_Arln

---

## Quick Start

### 1. Install Prerequisites

**Windows (PowerShell):**
```powershell
winget install OpenJS.NodeJS.LTS
winget install Google.PlatformTools
```
*(Reopen PowerShell after installing so `node` and `adb` are on your `PATH`.)*

**macOS (Homebrew):**
```bash
brew install node android-platform-tools
```

**Linux (Debian / Ubuntu):**
```bash
sudo apt install nodejs android-tools-adb
```

### 2. Clone or Download

```bash
git clone https://github.com/txtlearln/adb-touch-overlay.git
cd adb-touch-overlay
```

No `npm install` needed!

### 3. Pair & Connect Your Tablet via Wireless Debugging

1. On your Android tablet, open **Settings → Developer options → Wireless debugging** and turn it **On**.
2. Tap **Wireless debugging** → **Pair device with pairing code** *(one-time per PC)*:
   ```bash
   adb pair <IP>:<PAIRING_PORT>
   ```
   Enter the 6-digit pairing code when prompted.
3. Back on the main **Wireless debugging** screen, note the **IP:Port** at the top *(different from the pairing port)* and connect:
   ```bash
   adb connect <IP>:<CONNECT_PORT>
   ```

### 4. Launch the Server

- **Windows:** Double-click `start.bat` (or run `node server.js`).
- **macOS / Linux:** Run `./start.sh` (or `node server.js`).

Your browser will open the **Control Panel** at `http://127.0.0.1:8765/`.

### 5. Add the Overlay in OBS Studio

1. In OBS, go to **Sources → `+` → Browser**.
2. Set **URL** to:
   ```text
   http://127.0.0.1:8765/overlay
   ```
3. Set **Width** and **Height** to match your tablet's aspect ratio (for example `1920 × 1200` for 16:10 tablets like Xiaomi Pad 6, or `1920 × 1080` for 16:9).
4. Place the Browser Source **above** your Capture Card source.
5. In the Control Panel, check **Show Alignment Grid in OBS**, align the cyan corner brackets with your game video in OBS, then uncheck it.

---

## Tuning Capture-Card Sync Delay (30 Seconds)

Wireless ADB touch events typically reach your PC in ~5–20 ms, while USB-C capture cards usually add ~30–100 ms of video latency:

1. Open your rhythm game and record a 5-second clip in OBS while tapping a few notes.
2. Step through the recording frame-by-frame (e.g. `E` in VLC).
3. Count how many frames early the touch ring appears before the note hits the judgment line (at 60 FPS, each frame ≈ `16.7 ms`, so 3 frames ≈ `50 ms`).
4. Set **Capture-Card Sync Delay** in the Control Panel to that value—it saves automatically to `config.json`.

---

## Disconnecting Cleanly After a Session

1. Click **Disconnect ADB** in the Control Panel or close the server (`Ctrl+C` in the terminal) — both automatically run `adb disconnect` and `adb kill-server` so the background `adb` daemon is completely stopped and won't auto-reconnect later.
2. Toggle **Wireless debugging → Off** on your tablet.

> **Note:** Because `adb kill-server` stops the PC's shared ADB daemon, it will also disconnect other ADB tools (such as Android Studio or `scrcpy`) if you have them open simultaneously. Your tablet pairing stays saved, so next session you simply turn Wireless Debugging back on, start the server, and paste the new `IP:Port` into the Control Panel's **Connect** box (or switch to **Auto-Connect**).

---

## Compatibility Check

Before troubleshooting, verify your device exposes `/dev/input/*` to ADB without root:

```bash
adb shell getevent -pl
```

- If you see your touchscreen device listing `ABS_MT_POSITION_X` and `ABS_MT_POSITION_Y`, it works out of the box without root.
- Some OEM builds or hardened Android 14/15 ROMs return `Permission denied` for `/dev/input/*` unless rooted.

**Confirmed working out of the box (no root):**
- Xiaomi Pad 6 (`NVTCapacitiveTouchScreen`, 10-finger multi-touch, 1800×2880)

*(If you test it on another tablet or phone, feel free to open a PR or issue to add it to the list!)*

---

## Custom Port

If port `8765` is already in use:

```powershell
# Windows PowerShell
$env:PORT = "8766"; node server.js
```
```bash
# macOS / Linux
PORT=8766 node server.js
```

---

## Optional: Dual-PC Stream Setup (Not recommended due to security reason)

> [!WARNING]
> **Security notice:** By default, the server binds to `127.0.0.1` (localhost only) so only apps on the same PC can reach it. The Control Panel has **no authentication** and exposes endpoints that run `adb connect` / `adb disconnect`. Binding to `0.0.0.0` exposes both the overlay and Control Panel to every device on your network. **Only do this on a trusted private home LAN—never on public, shared, or university Wi-Fi. Make sure you know what you are doing before proceeding—consider this your final warning.**

If you run `adb-touch-overlay` on one PC (**Host PC**) and OBS Studio on a second PC (**Streaming PC**) on the same private network:

1. Start the server on the **Host PC** bound to all interfaces:
   ```powershell
   # Windows PowerShell
   $env:HOST = "0.0.0.0"; node server.js
   ```
   ```bash
   # macOS / Linux
   HOST=0.0.0.0 node server.js
   ```
2. Find the **Host PC's local IP address** (e.g., `192.168.1.10` via `ipconfig` on Windows or `ip a` / `ifconfig` on macOS/Linux) and allow Node.js through your firewall on **Private networks** if prompted.
3. On the **Streaming PC**, add an OBS Browser Source pointing to:
   ```text
   http://<HOST_PC_IP>:8765/overlay
   ```

---

## License

[MIT](LICENSE)
