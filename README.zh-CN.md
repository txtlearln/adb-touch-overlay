# ADB Touch Overlay

[English](README.md) | **简体中文** | [日本語](README.ja.md) | [ภาษาไทย](README.th.md)

**零依赖的 OBS Studio 无线 ADB 多点触控叠加层** — 专为使用 USB-C / HDMI 采集卡录屏或直播的安卓音游玩家打造。仅在 **OBS 画面中** 显示醒目且可自定义的触控特效，让你的平板屏幕在游玩过程中保持完全干净无干扰。

![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Zero Dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)
![OBS Browser Source](https://img.shields.io/badge/OBS-Browser%20Source-302E31?logo=obsstudio&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)

---

## 效果演示

实际录屏效果——OBS 画面中实时渲染醒目的多点触控圆环与划键拖尾，而右下角手元拍摄的实体平板屏幕则完全干净，没有任何触控圆点干扰：

<p>
  <a href="https://b23.tv/2AYtOKL">
    <img src="./docs/demo.gif" alt="ADB Touch Overlay 实际演示" width="720" />
  </a>
</p>

*[前往 Bilibili 观看完整 60 FPS 带音频录屏](https://b23.tv/2AYtOKL)*

---

## 项目起源与灵感

这个项目源于一个简单的问题：*“ADB 能否实时检测平板的触控输入以及手指当前位置？”*

同时也受到 **TunerGames**（《范式：起源》*Paradigm: Reboot* 开发团队）主办并直播的官方锦标赛 **Champions of Paradigm（COP）** 的启发。在观看[官方赛事直播](https://b23.tv/5ksDsdL)时，我注意到选手的 iPad 屏幕上没有任何触控提示，但通过 USB-C 采集出的直播画面上却能清晰看到追踪每根手指位置与移动轨迹的圆圈——正是这一点激发了我在安卓平板与 OBS 上复刻同类体验的想法。

---

## 为什么开发这个工具

使用硬件采集卡录制或直播移动端音游（如 Arcaea、Phigros、《世界计划 彩色舞台 feat. 初音未来》、Cytus、《旋转音律》Rotaeno、《范式：起源》等）时，通常会遇到两个痛点：

- 安卓系统自带的**显示点按操作反馈**会直接绘制在平板屏幕上，游玩时容易分心，且细小的半透明白点极易融进高亮音符与背景特效中难以看清。
- 由于平板的 USB-C 接口已经被占用用于向采集卡输出 HDMI/DP 视频信号，无法同时通过有线 USB 使用 ADB。

**ADB Touch Overlay** 通过将底层 Linux 多点触控事件经由**无线调试（ADB）**流式传输至**透明 OBS 浏览器源**，并内置可调节的**毫秒级延迟缓冲**以匹配采集卡延迟，一举解决上述两个问题：

```text
视频流:  安卓平板 ──(USB-C / HDMI)──▶ 采集卡 ──────────▶ OBS 视频采集设备
                                                                 │
触控流:  安卓平板 ──(无线调试 ADB)──▶ Node.js 桥接 ──(SSE)──▶ OBS 浏览器源
                                      (延迟同步缓冲)           (透明叠加层)
```

---

## 核心特性

- **100% 干净的平板画面：** 触控特效仅在电脑端的 OBS 中渲染，平板屏幕上不显示任何遮挡物。
- **完整 10 指多点触控：** 通过 `adb exec-out getevent` 解析 Linux 多点触控 B 型协议（`ABS_MT_SLOT`、`ABS_MT_TRACKING_ID`、`ABS_MT_POSITION_X/Y`）。
- **自动识别触控屏：** 自动查找平板的触控输入节点 `/dev/input/eventX` 及精确的触控采样坐标范围，无需手动修改设备路径或分辨率换算。
- **采集卡延迟同步（`0–500 ms`）：** 内置帧延迟缓冲，支持 `±1 ms` 与 `±10 ms` 微调，让触控图形精准对齐音符击中判定线的那一帧。
- **高对比度音游视觉特效与自定义形状：**
  - **7 种触控样式：** 圆形、方形、三角形、五角星、四角星（`+`）、四角星（`×`）以及**自定义图片上传**（支持 JPG、JPEG、透明/不透明 PNG 和 WebP，推荐 1:1 比例，任意比例均可使用）。
  - 支持**高对比度黑色描边**、**中心圆点独立开关**、**匹配形状的点击扩散波纹**、**平滑渐隐滑键/划键拖尾**、**霓虹发光**、**10 指独立自定义彩虹配色**以及可选的**手指编号显示**。
  - **内置快捷预设 + 3 个自定义预设槽位：** 支持将最多 3 套视觉风格（含自定义图片与彩虹配色）保存、加载、导出与导入为 `.json` 文件，切换预设不会覆盖同步延迟与屏幕旋转设置。
- **OBS 画面对齐辅助：** 可在控制面板一键开关 OBS 中的四角标线（`TL / TR / BL / BR`）与中心十字准星，几秒内即可与采集卡画面严丝合缝对齐。
- **安全的 ADB 生命周期与手动/自动连接切换：** 默认使用**手动模式（Manual）**并禁用 ADB Wi-Fi mDNS 自动重连（`ADB_MDNS=0`），也可在控制面板中一键切换至**自动连接（Auto-Connect）**。关闭服务端或点击 **Disconnect ADB** 时会自动执行 `adb disconnect` 和 `adb kill-server`，彻底结束后台 ADB 进程，避免残留自动重连风险。
- **屏幕旋转与多设备支持：** 支持 `0° / 90° / 180° / 270°` 旋转切换与自动检测方向、`Flip X/Y` 镜像、多 ADB 设备选择、无线 `IP:Port` 快速连接，以及一键**断开 ADB（Disconnect ADB）**按钮。
- **零第三方依赖：** 仅使用 Node.js 原生标准库（`http`、`child_process`、`fs`、`path`），无需 `npm install`，无需构建编译。

---

## 环境要求

- 开启**开发者选项 → 无线调试**的 **Android 手机或平板**（大多数设备无需 Root；详见[兼容性检查](#兼容性检查)）。
- 电脑已安装 **Node.js v18+** 与 **Android Platform Tools（`adb`）**。
- **OBS Studio**（浏览器源）。
- 平板与电脑处于**同一 Wi-Fi 局域网**（推荐平板连接 5 GHz Wi-Fi，电脑使用有线网口，以获得最低抖动）。

> **关于 iPad / iOS 的说明：** iPadOS 不允许通过无线调试读取系统级原始触控事件，因此本工具仅支持 Android 设备。

---

## 硬件配置推荐

### 基础必备
- 支持 **USB-C DP Alt Mode（有线视频输出）** 的 **Android 手机或平板**
- **视频采集卡**
- **稳定的 Wi-Fi 局域网**（推荐 5 GHz Wi-Fi 或电脑接有线网口）
- **USB-C 充电器**
- **软件：** OBS Studio + `adb-touch-overlay`

### 按游玩方式推荐
- **常规平放桌面音游**（*Arcaea、Phigros、《世界计划》、Milthm、《范式：起源》等*）：
  - **USB-C 拓展坞 + 视频线** 或 **直连 USB-C 转 HDMI/DP 线**（具体取决于采集卡的输入接口，购买前请先确认设备接口）。
  - **防滑垫**（防止高速敲击或划键时平板移位）。
  - **USB-C 充电器**（搭配支持 PD 供电的拓展坞或转接线可边充边玩）。
- **《旋转音律》（Rotaeno）等需要大幅旋转设备的音游：**
  - 强烈推荐 **直连 USB-C 转 HDMI/DP 线** 而非拓展坞——频繁旋转平板时拓展坞不仅累赘，还很容易因接口晃动导致画面断流黑屏。

### 作者自用设备参考

<p>
  <img src="./docs/setup.jpg" alt="作者自用设备：小米平板 6、绿联 55330 视频线、绿联 25854 采集卡、绿联 65050 45W 氮化镓充电器及原神联名款 PD 快充线" width="720" />
</p>

| 设备 | 参考价格（CNY） |
| :--- | :---: |
| **小米平板 6（Xiaomi Pad 6）** *（国行官方首发参考价）* | ¥1,999 – ¥2,399 |
| **绿联（UGREEN）55330** USB-C 转 HDMI 4K 视频线 | 约 ¥62 |
| **绿联（UGREEN）25854** 高清 USB 视频采集卡 | 约 ¥83 |
| **绿联（UGREEN）65050** 45W USB-C 氮化镓快充头 + **绿联 45063GI** USB-C 转 USB-C PD 快充线*（原神联名款）* | 约 ¥91 |

> *说明：*
> - *配件价格为作者当年在泰国实际入手价（含运费与优惠）按汇率折算；平板价格采用中国大陆官方参考价。*
> - *提醒：**小米平板 6 现在已经比较老了**——如果你打算新买平板，建议直接选择更新的**小米平板 7 或 8**，除非遇到价格香到离谱的捡漏好价。*
> - *部分配件并非必需，尤其是原神联名款快充线——普通 USB-C PD 线完全够用，纯粹是作者想秀一下。采集卡等设备也有性能更强的进阶替代品。*
> - *声明：绿联（UGREEN）并未赞助本项目，纯粹是个人喜欢他们家性价比高且做工扎实的配件。*

---

## 声明：非作弊工具

本工具仅读取触控事件并在电脑端的 OBS 中进行可视化绘制。
它不会发送或模拟任何自动输入、不会修改游戏文件，也不会读取游戏内存。
本工具绝不用于支持任何作弊行为。

部分游戏可能会限制“开发者选项”或 ADB 调试状态。使用前请先确认对应游戏的规则，并自行承担使用风险。

> “我坚决反对作弊。游戏应当依靠玩家自己的技术与理解来游玩，而不是借助替你打歌或提供不公平优势的工具。” — TXTLE_Arln

---

## 快速开始

### 1. 安装前置工具

**Windows（PowerShell）：**
```powershell
winget install OpenJS.NodeJS.LTS
winget install Google.PlatformTools
```
*（安装完成后请重新打开 PowerShell，使 `node` 和 `adb` 生效。）*

**macOS（Homebrew）：**
```bash
brew install node android-platform-tools
```

**Linux（Debian / Ubuntu）：**
```bash
sudo apt install nodejs android-tools-adb
```

### 2. 克隆或下载项目

```bash
git clone https://github.com/txtlearln/adb-touch-overlay.git
cd adb-touch-overlay
```

无需运行 `npm install`！

### 3. 通过无线调试配对并连接平板

1. 在安卓平板上打开 **设置 → 开发者选项 → 无线调试** 并开启。
2. 点击进入**无线调试** → 选择**使用配对码配对设备** *（每台电脑仅需配对一次）*：
   ```bash
   adb pair <IP>:<配对端口>
   ```
   按提示输入屏幕上显示的 6 位配对码。
3. 返回**无线调试**主界面，记下顶部显示的 **IP 地址和端口** *（注意：该端口与配对端口不同）* 并连接：
   ```bash
   adb connect <IP>:<连接端口>
   ```

### 4. 启动服务端

- **Windows：** 双击 `start.bat`（或在终端运行 `node server.js`）。
- **macOS / Linux：** 运行 `./start.sh`（或 `node server.js`）。

浏览器将自动打开控制面板：`http://127.0.0.1:8765/`。

### 5. 在 OBS Studio 中添加叠加层

1. 在 OBS 中点击 **来源 → `+` → 浏览器**。
2. 将 **URL** 设为：
   ```text
   http://127.0.0.1:8765/overlay
   ```
3. 将**宽度**和**高度**设为与你的平板屏幕比例一致（例如小米平板 6 等 16:10 设备填 `1920 × 1200`，16:9 设备填 `1920 × 1080`）。
4. 将该浏览器源拖拽至**采集卡源上方**。
5. 在控制面板勾选 **Show Alignment Grid in OBS**（在 OBS 中显示对齐网格），在 OBS 里拖动画面边框让青色四角标记对齐游戏画面边缘，对齐后取消勾选即可。

---

## 30 秒校准采集卡同步延迟

无线 ADB 触控信号通常仅需 ~5–20 ms 即可传到电脑，而 USB-C 采集卡往往存在 ~30–100 ms 的视频延迟：

1. 打开音游，在 OBS 中录制一段约 5 秒的测试视频，随意敲击几个音符。
2. 使用支持逐帧播放的播放器（如 VLC 按 `E` 键）逐帧查看录像。
3. 数一下触控圆环相对于音符落到判定线提前出现了几帧（60 FPS 下每帧约 `16.7 ms`，提前 3 帧即为约 `50 ms`）。
4. 在控制面板中将 **Capture-Card Sync Delay** 调整为该毫秒数，设置会自动保存至 `config.json`。

---

## 录屏结束后安全断开

1. 在控制面板点击 **Disconnect ADB**，或在命令行窗口按 `Ctrl+C` 停止服务端——两者都会自动执行 `adb disconnect` 与 `adb kill-server`，彻底关闭后台 `adb` 守护进程，防止后续开启无线调试时电脑在后台自动连入。
2. 在平板上关闭 **无线调试**。

> **提示：** 由于 `adb kill-server` 会停止电脑上共享的 ADB 服务，如果你同时开着 Android Studio 或 `scrcpy` 等其他 ADB 工具，它们也会一并断开。你的电脑配对信息仍会保留，下次录屏只需重新打开无线调试、启动本服务，并在控制面板的 **Connect** 栏粘贴新 `IP:Port` 即可（或切换为 **Auto-Connect** 模式）。

---

## 兼容性检查

在排查问题前，可先运行以下命令确认设备无需 Root 即可通过 ADB 读取 `/dev/input/*`：

```bash
adb shell getevent -pl
```

- 如果输出中能看到包含 `ABS_MT_POSITION_X` 和 `ABS_MT_POSITION_Y` 的触控屏设备，说明可直接免 Root 使用。
- 部分定制系统或较严格的 Android 14/15 固件可能会对 `/dev/input/*` 返回 `Permission denied`（此类设备通常需要 Root）。

**已实测免 Root 正常工作的设备：**
- 小米平板 6 / Xiaomi Pad 6（`NVTCapacitiveTouchScreen`，10 指多点触控，1800×2880）

*（欢迎在其他平板或手机上测试后提交 PR 或 Issue 补充此列表！）*

---

## 自定义端口

如果 `8765` 端口已被占用，可指定其他端口启动：

```powershell
# Windows PowerShell
$env:PORT = "8766"; node server.js
```
```bash
# macOS / Linux
PORT=8766 node server.js
```

---

## 可选：双机直播配置（出于安全原因不推荐）

> [!WARNING]
> **安全警告：** 默认情况下服务端仅绑定至 `127.0.0.1`（本机回环地址），只有同一台电脑上的程序可以访问。控制面板**没有任何身份验证**，且开放了会执行 `adb connect` / `adb disconnect` 的接口。将其绑定到 `0.0.0.0` 会把叠加层和控制面板暴露给局域网内的所有设备。**请仅在受信任的家庭私有局域网中使用——绝对不要在公共、共享或校园 Wi-Fi 下开启。操作前请确保你完全清楚自己在做什么，请将此视为最终警告。**

如果你在一台电脑（**主机 PC**）上运行 `adb-touch-overlay`，并在同一私有局域网的另一台电脑（**推流 PC**）上运行 OBS Studio：

1. 在**主机 PC** 上将服务端绑定到所有网卡接口启动：
   ```powershell
   # Windows PowerShell
   $env:HOST = "0.0.0.0"; node server.js
   ```
   ```bash
   # macOS / Linux
   HOST=0.0.0.0 node server.js
   ```
2. 查看**主机 PC 的局域网 IP 地址**（例如 `192.168.1.10`，Windows 可用 `ipconfig`，macOS/Linux 可用 `ip a` 或 `ifconfig`），若系统防火墙弹窗，请仅在**专用网络**中放行 Node.js。
3. 在**推流 PC** 的 OBS 中添加浏览器源，URL 填写：
   ```text
   http://<主机_PC_IP>:8765/overlay
   ```

---

## 开源协议

[MIT](LICENSE)
