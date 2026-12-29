# ADB Touch Overlay

[English](README.md) | [简体中文](README.zh-CN.md) | **日本語** | [ภาษาไทย](README.th.md)

**外部依存ゼロの OBS Studio 用ワイヤレス ADB マルチタッチオーバーレイ** — USB-C / HDMI キャプチャーボードを使って Android 音ゲーを配信・録画するプレイヤー向けに作られました。タブレット本体の画面は一切汚さず、**OBS の画面上にだけ**見やすくカスタマイズ可能なタッチエフェクトを表示できます。

![Node.js 18+](https://img.shields.io/badge/Node.js-18%2B-339933?logo=node.js&logoColor=white)
![Zero Dependencies](https://img.shields.io/badge/dependencies-none-brightgreen)
![OBS Browser Source](https://img.shields.io/badge/OBS-Browser%20Source-302E31?logo=obsstudio&logoColor=white)
![License: MIT](https://img.shields.io/badge/License-MIT-blue)

---

## デモ

実際の動作イメージ — OBS の映像上ではくっきりしたマルチタッチリングやスライド軌跡が表示される一方、右下の手元カメラに映るタブレット本体の画面にはタッチ表示が一切出ず、クリーンなままプレイできます：

<p>
  <a href="https://youtu.be/jxGFTaH_ilY">
    <img src="./docs/demo.gif" alt="ADB Touch Overlay ライブデモ" width="720" />
  </a>
</p>

*[音声付きの 60 FPS フル録画を YouTube で視聴する](https://youtu.be/jxGFTaH_ilY)*

---

## 開発のきっかけ・インスピレーション

このプロジェクトは、*「ADB でタブレットのタッチ入力と指の位置をリアルタイムに取得できるのでは？」*という素朴な疑問から始まりました。

さらに大きなきっかけとなったのが、『パラダイム：リブート』（*Paradigm: Reboot*）の開発元 **TunerGames** が主催・配信する公式大会 **Champions of Paradigm（COP）** です。[公式大会のライブ配信](https://www.youtube.com/live/qV0_x0YFxs0)を見ていた際、選手の手元にある iPad 画面にはタッチ表示が一切ないのに、USB-C 経由でキャプチャーされた配信画面上では指の位置や動きを追うきれいな円が表示されていることに気づき、Android タブレット＋OBS 環境でも同じ仕組みを再現したいと考えたのが誕生のきっかけです。

---

## なぜこれを作ったのか

ハードウェアのキャプチャーボードを使ってスマホ・タブレット向け音ゲー（Arcaea、Phigros、プロジェクトセカイ カラフルステージ！ feat. 初音ミク、Cytus、Rotaeno、『パラダイム：リブート』など）を録画・配信する場合、次のような悩みがあります：

- Android 標準の**タップを表示**はタブレット本体の画面にも直接描画されるためプレイ中の視認性を邪魔しやすく、しかも半透明の小さな白い丸なので明るいノーツやエフェクトに埋もれて見づらくなります。
- タブレットの USB-C ポートはキャプチャーボードへの HDMI / DP 映像出力で埋まっているため、有線 USB での ADB 接続を同時に使えません。

**ADB Touch Overlay** は、Linux のマルチタッチ入力イベントを**ワイヤレスデバッグ（ADB）**経由で PC に送信し、キャプチャーボードの遅延に合わせる**ミリ秒単位の同期バッファ**を通して **透過 OBS ブラウザソース**に描画することで、両方の課題を解決します：

```text
映像:   Android タブレット ──(USB-C / HDMI)──▶ キャプチャーボード ───────▶ OBS 映像キャプチャ
                                                                                 │
タッチ: Android タブレット ──(ワイヤレス ADB)──▶ Node.js ブリッジ ──(SSE)──▶ OBS ブラウザソース
                                                   (遅延同期バッファ)           (透過レイヤー)
```

---

## 主な機能

- **タブレット画面は 100% クリーン：** タッチ表示は PC 上の OBS のみに描画され、タブレット本体には何も表示されません。
- **10 本指マルチタッチ完全対応：** `adb exec-out getevent` を通じて Linux マルチタッチプロトコル Type B（`ABS_MT_SLOT` / `ABS_MT_TRACKING_ID` / `ABS_MT_POSITION_X/Y`）を解析します。
- **タッチパネル自動検出：** タブレットの `/dev/input/eventX` ノードと正確な座標範囲を自動検出するため、デバイスパスや解像度の手動設定は不要です。
- **キャプチャーボード遅延同期（`0–250 ms`）：** フレーム遅延バッファと `±1 ms` / `±10 ms` の微調整ボタンを搭載し、ノーツが判定ラインに重なる正確なフレームにタッチ表示を合わせられます。
- **音ゲー向け高視認性ビジュアル：**
  - 明るいエフェクトでも暗い背景でも埋もれない**高コントラスト黒縁取り（アウトライン）**付きリング。
  - **タップ波紋（リップル）**、**滑らかにフェードするスライド／フリック軌跡**、**ネオングロー**、**指ごとのレインボー配色**、オプションの**指番号表示**に対応。
  - プリセット 4 種（*Neon Cyan* / *Arcade Pink* / *Rainbow Multi-Finger* / *Crisp White*）＋ライブカスタマイズ機能。
- **OBS 位置合わせガイド：** コントロールパネルから四隅のガイド枠（`TL / TR / BL / BR`）と中央クロスヘアをワンクリック表示でき、OBS 上でキャプチャー映像に数秒でぴったり重ねられます。
- **安全な ADB ライフサイクル管理 & 手動／自動接続切替：** デフォルトは**手動モード（Manual）**（`ADB_MDNS=0`）で動作するため、Wi-Fi 上で ADB が勝手に自動再接続するのを防ぎます。必要に応じてコントロールパネルから**自動接続（Auto-Connect）**へ切替可能です。サーバー終了時または **Disconnect ADB** クリック時に `adb disconnect` と `adb kill-server` を自動実行し、バックグラウンドに ADB デーモンを残しません。
- **画面回転・複数端末対応：** `0° / 90° / 180° / 270°` 回転切替＋向き自動検出、`Flip X/Y` 反転、複数 ADB デバイス切替、ワイヤレス `IP:Port` 接続フォーム、ワンクリックの **Disconnect ADB** ボタンを搭載。
- **外部依存パッケージゼロ：** Node.js 標準モジュール（`http`、`child_process`、`fs`、`path`）のみで動作。`npm install` もビルドも不要です。

---

## 動作要件

- **開発者向けオプション → ワイヤレスデバッグ**を有効にできる **Android スマホ／タブレット**（多くの端末で root 不要。詳細は[動作確認・互換性チェック](#動作確認互換性チェック)を参照）。
- PC に **Node.js v18+** と **Android Platform Tools（`adb`）** がインストールされていること。
- **OBS Studio**（ブラウザソース）。
- タブレットと PC が**同じ Wi-Fi ネットワーク**に接続されていること（遅延の揺れを抑えるため、5 GHz Wi-Fi または PC の有線 LAN 接続を推奨）。

> **iPad / iOS に関する注意：** iPadOS はワイヤレスデバッグ経由でのシステム全体のタッチイベント取得を公開していないため、本ツールは Android 専用です。

---

## チートツールではありません

本ツールはタッチイベントを読み取り、PC 側の OBS 上に描画するだけのツールです。
入力の送信・自動化、ゲームファイルの改変、ゲームメモリの読み取りは一切行いません。
チート行為を支援する目的のものではありません。

一部のゲームでは「開発者向けオプション」や ADB の有効化が制限される場合があります。各ゲームの利用規約を確認のうえ、自己責任でご利用ください。

> 「私はチート行為に断固反対です。ゲームは自動でプレイさせたり不当な有利を得たりするツールではなく、自身の技術と知識で楽しむべきものです。」 — TXTLE_Arln

---

## クイックスタート

### 1. 必要なツールのインストール

**Windows（PowerShell）：**
```powershell
winget install OpenJS.NodeJS.LTS
winget install Google.PlatformTools
```
*（インストール後、`node` と `adb` の PATH を反映させるため PowerShell を開き直してください。）*

**macOS（Homebrew）：**
```bash
brew install node android-platform-tools
```

**Linux（Debian / Ubuntu）：**
```bash
sudo apt install nodejs android-tools-adb
```

### 2. リポジトリを取得

```bash
git clone https://github.com/txtlearln/adb-touch-overlay.git
cd adb-touch-overlay
```

`npm install` は不要です！

### 3. ワイヤレスデバッグでタブレットをペア設定・接続

1. Android タブレットで **設定 → 開発者向けオプション → ワイヤレスデバッグ** を **ON** にします。
2. **ワイヤレスデバッグ** をタップ → **ペアリングコードによるデバイスのペア設定** を選択します *（PC ごとに初回のみ）*：
   ```bash
   adb pair <IP>:<ペア設定ポート>
   ```
   プロンプトが表示されたら 6 桁のペアリングコードを入力します。
3. **ワイヤレスデバッグ**のメイン画面に戻り、上部に表示されている **IP アドレスとポート** *（ペア設定時のポートとは異なります）* を確認して接続します：
   ```bash
   adb connect <IP>:<接続ポート>
   ```

### 4. サーバーを起動

- **Windows：** `start.bat` をダブルクリック（または `node server.js` を実行）。
- **macOS / Linux：** `./start.sh`（または `node server.js`）を実行。

ブラウザでコントロールパネル `http://127.0.0.1:8765/` が自動的に開きます。

### 5. OBS Studio にオーバーレイを追加

1. OBS で **ソース → `+` → ブラウザ** を追加します。
2. **URL** に以下を入力します：
   ```text
   http://127.0.0.1:8765/overlay
   ```
3. **幅**と**高さ**をタブレットのアスペクト比に合わせます（例：Xiaomi Pad 6 など 16:10 端末なら `1920 × 1200`、16:9 端末なら `1920 × 1080`）。
4. ブラウザソースを**キャプチャーボードのソースより上**に配置します。
5. コントロールパネルで **Show Alignment Grid in OBS**（OBS に位置合わせグリッドを表示）にチェックを入れ、OBS 上でシアンの四隅ガイドをゲーム映像の端に合わせたらチェックを外します。

---

## キャプチャーボードの同期遅延を合わせる（約 30 秒）

ワイヤレス ADB のタッチデータは通常 ~5–20 ms で PC に届きますが、USB-C キャプチャーボードは ~30–100 ms の映像遅延が発生します：

1. 音ゲーを開き、ノーツを数個叩きながら OBS で 5 秒ほどテスト録画します。
2. 録画ファイルをコマ送り再生します（VLC なら `E` キー）。
3. ノーツが判定ラインに到達するより何フレーム早くタッチリングが表示されるか数えます（60 FPS なら 1 フレーム ≒ `16.7 ms`、3 フレーム早いなら約 `50 ms`）。
4. コントロールパネルの **Capture-Card Sync Delay** にその値を入力します（設定は自動で `config.json` に保存されます）。

---

## 録画・配信後の安全な切断手順

1. コントロールパネルの **Disconnect ADB** をクリックするか、サーバーを終了（コンソールで `Ctrl+C`）します。どちらも自動で `adb disconnect` と `adb kill-server` を実行するため、バックグラウンドの `adb` デーモンが完全に停止し、後から勝手に自動接続されることはありません。
2. タブレット側の **ワイヤレスデバッグ** を **OFF** にします。

> **注意：** `adb kill-server` は PC 全体で共有されている ADB デーモンを停止するため、Android Studio や `scrcpy` など他の ADB ツールを同時に使っている場合はそちらも切断されます。PC とのペア設定自体は保持されるため、次回はワイヤレスデバッグを ON にしてサーバーを起動し、新しい `IP:Port` をコントロールパネルの **Connect** 欄に貼るだけで再接続できます（または **Auto-Connect** モードに切り替え可能です）。

---

## 動作確認・互換性チェック

トラブルシューティングの前に、端末が root なしで `/dev/input/*` を ADB に公開しているか確認できます：

```bash
adb shell getevent -pl
```

- タッチパネルの項目に `ABS_MT_POSITION_X` と `ABS_MT_POSITION_Y` が表示されれば、root なしでそのまま動作します。
- 一部のメーカー独自 ROM やセキュリティ強化された Android 14/15 端末では、root 権限がないと `/dev/input/*` で `Permission denied` が返る場合があります。

**root なしで動作確認済みの端末：**
- Xiaomi Pad 6（`NVTCapacitiveTouchScreen`、10 本指マルチタッチ、1800×2880）

*（他のタブレットやスマホで動作を確認できた場合は、ぜひ PR や Issue で共有してください！）*

---

## ポート番号の変更

ポート `8765` がすでに使用中の場合は、別のポートを指定できます：

```powershell
# Windows PowerShell
$env:PORT = "8766"; node server.js
```
```bash
# macOS / Linux
PORT=8766 node server.js
```

---

## オプション：2PC 配信構成（セキュリティ上の理由により非推奨）

> [!WARNING]
> **セキュリティ上の注意：** デフォルトではサーバーは `127.0.0.1`（ローカルホストのみ）にバインドされており、同じ PC 上のアプリからしかアクセスできません。コントロールパネルには**認証機能がなく**、`adb connect` や `adb disconnect` を実行するエンドポイントが公開されています。`0.0.0.0` にバインドすると、同一ネットワーク内のすべての端末からオーバーレイとコントロールパネルにアクセス可能になります。**信頼できる自宅のプライベート LAN 環境でのみ使用し、公衆・共有・大学 Wi-Fi では絶対に実行しないでください。何を行っているか完全に理解したうえで自己責任にて進めてください。これが最終警告です。**

同じプライベートネットワーク上で、1 台目の PC（**ホスト PC**）で `adb-touch-overlay` を動かし、2 台目の PC（**配信用 PC**）で OBS Studio を動かす場合：

1. **ホスト PC** で全ネットワークインターフェースにバインドしてサーバーを起動します：
   ```powershell
   # Windows PowerShell
   $env:HOST = "0.0.0.0"; node server.js
   ```
   ```bash
   # macOS / Linux
   HOST=0.0.0.0 node server.js
   ```
2. **ホスト PC のローカル IP アドレス**を確認します（例：`192.168.1.10`。Windows は `ipconfig`、macOS/Linux は `ip a` または `ifconfig`）。ファイアウォールの確認が出た場合は**プライベートネットワーク**のみ許可してください。
3. **配信用 PC** の OBS でブラウザソースを追加し、URL に以下を指定します：
   ```text
   http://<ホスト_PC_のIP>:8765/overlay
   ```

---

## ライセンス

[MIT](LICENSE)
