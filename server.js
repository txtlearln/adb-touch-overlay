'use strict';

const http = require('http');
const fs = require('fs');
const path = require('path');
const { spawn, execFile, execFileSync } = require('child_process');

const APP_VERSION = require('./package.json').version;
const PORT = Number(process.env.PORT) || 8765;
const HOST = process.env.HOST || '127.0.0.1';
const ALLOW_PUBLIC_ADB = process.env.ALLOW_PUBLIC_ADB === '1';
const CONFIG_PATH = path.join(__dirname, 'config.json');
const PRESETS_PATH = path.join(__dirname, 'presets.json');
const PUBLIC_DIR = path.join(__dirname, 'public');

const MAX_BODY_BYTES = 2 * 1024 * 1024; // 2 MB cap (allows compact custom touch image / preset JSON)
const MAX_IMAGE_DATA_URL_LEN = 1_500_000;
const PRESET_SLOT_COUNT = 3;

// Linux evdev event types & codes
const EV_SYN = 0x00;
const EV_KEY = 0x01;
const EV_ABS = 0x03;

const SYN_REPORT = 0x00;
const BTN_TOUCH = 0x014a;

const ABS_MT_SLOT = 0x002f;
const ABS_MT_TOUCH_MAJOR = 0x0030;
const ABS_MT_POSITION_X = 0x0035;
const ABS_MT_POSITION_Y = 0x0036;
const ABS_MT_TRACKING_ID = 0x0039;
const ABS_MT_PRESSURE = 0x003a;

const DEFAULT_RAINBOW_COLORS = [
  '#00f5ff', // Finger 1 - Cyan
  '#ff2e93', // Finger 2 - Hot Pink
  '#ffe600', // Finger 3 - Yellow
  '#39ff14', // Finger 4 - Neon Green
  '#ff7b00', // Finger 5 - Orange
  '#b967ff', // Finger 6 - Violet
  '#00ffa2', // Finger 7 - Mint
  '#ff3b3b', // Finger 8 - Red
  '#4da6ff', // Finger 9 - Sky Blue
  '#ff66d9'  // Finger 10 - Magenta
];

const DEFAULT_CONFIG = {
  autoConnect: false,    // false = Manual (default, disables ADB mDNS auto-connect), true = Auto-Connect
  rotation: 90,          // 0, 90, 180, 270 (90/270 for landscape tablets)
  flipX: false,
  flipY: false,
  delayMs: 50,           // Capture-card sync offset in ms (0-500)
  preset: 'neon-cyan',   // neon-cyan | arcade-pink | rainbow | crisp-white | custom
  shape: 'circle',       // circle | square | triangle | star5 | star4-plus | star4-x | image
  customImage: '',       // Validated data:image/(png|jpeg|webp);base64,... or ''
  color: '#00f5ff',
  fillAlpha: 0.22,
  radius: 34,            // px on 1920-wide canvas (auto-scales with canvas width)
  strokeWidth: 5,
  opacity: 0.95,
  darkOutline: true,
  glow: true,
  tapRipple: true,
  rippleScale: 2.1,
  rippleDurationMs: 260,
  trailDurationMs: 160,  // 0 disables trails
  trailWidth: 16,
  showCenterDot: true,   // Toggle center pinpoint dot inside shape
  showSlotNumber: false,
  showAlignment: false,  // Temporary OBS positioning helper
  rainbowPerFinger: false,
  rainbowColors: DEFAULT_RAINBOW_COLORS.slice()
};

// Visual-only keys stored in custom preset slots (hardware/sync settings stay untouched when loading presets)
const PRESET_VISUAL_KEYS = [
  'preset',
  'shape',
  'customImage',
  'color',
  'fillAlpha',
  'radius',
  'strokeWidth',
  'opacity',
  'darkOutline',
  'glow',
  'tapRipple',
  'rippleScale',
  'rippleDurationMs',
  'trailDurationMs',
  'trailWidth',
  'showCenterDot',
  'showSlotNumber',
  'rainbowPerFinger',
  'rainbowColors'
];

const VALID_ROTATIONS = new Set([0, 90, 180, 270]);
const VALID_PRESETS = new Set(['neon-cyan', 'arcade-pink', 'rainbow', 'crisp-white', 'custom']);
const VALID_SHAPES = new Set(['circle', 'square', 'triangle', 'star5', 'star4-plus', 'star4-x', 'image']);
const HEX_COLOR_RE = /^#[0-9a-fA-F]{6}$/;
const IMAGE_DATA_URL_RE = /^data:image\/(png|jpeg|webp);base64,([A-Za-z0-9+/=]+)$/;

const CONFIG_SCHEMA = {
  autoConnect: { type: 'boolean' },
  rotation: { type: 'enum', values: VALID_ROTATIONS },
  flipX: { type: 'boolean' },
  flipY: { type: 'boolean' },
  delayMs: { type: 'number', min: 0, max: 500, integer: true },
  preset: { type: 'enum', values: VALID_PRESETS },
  shape: { type: 'enum', values: VALID_SHAPES },
  customImage: { type: 'imageDataUrl' },
  color: { type: 'color' },
  fillAlpha: { type: 'number', min: 0, max: 0.8 },
  radius: { type: 'number', min: 8, max: 120 },
  strokeWidth: { type: 'number', min: 1, max: 30 },
  opacity: { type: 'number', min: 0.05, max: 1 },
  darkOutline: { type: 'boolean' },
  glow: { type: 'boolean' },
  tapRipple: { type: 'boolean' },
  rippleScale: { type: 'number', min: 1.1, max: 4 },
  rippleDurationMs: { type: 'number', min: 50, max: 1000, integer: true },
  trailDurationMs: { type: 'number', min: 0, max: 1000, integer: true },
  trailWidth: { type: 'number', min: 2, max: 60 },
  showCenterDot: { type: 'boolean' },
  showSlotNumber: { type: 'boolean' },
  showAlignment: { type: 'boolean' },
  rainbowPerFinger: { type: 'boolean' },
  rainbowColors: { type: 'colorArray', length: 10 }
};

function verifyImageMagicBytes(mimeSubtype, base64Str) {
  try {
    // Only need the first 16 bytes (24 base64 chars) to verify magic header
    const head = Buffer.from(base64Str.slice(0, 24), 'base64');
    if (mimeSubtype === 'png') {
      return head.length >= 8 &&
        head[0] === 0x89 && head[1] === 0x50 && head[2] === 0x4e && head[3] === 0x47 &&
        head[4] === 0x0d && head[5] === 0x0a && head[6] === 0x1a && head[7] === 0x0a;
    }
    if (mimeSubtype === 'jpeg') {
      return head.length >= 3 && head[0] === 0xff && head[1] === 0xd8 && head[2] === 0xff;
    }
    if (mimeSubtype === 'webp') {
      return head.length >= 12 &&
        head.subarray(0, 4).toString('ascii') === 'RIFF' &&
        head.subarray(8, 12).toString('ascii') === 'WEBP';
    }
    return false;
  } catch {
    return false;
  }
}

function validateConfigValue(key, val) {
  const rule = CONFIG_SCHEMA[key];
  if (!rule) return { ok: false, error: `Unknown config key: ${key}` };

  if (rule.type === 'boolean') {
    if (typeof val !== 'boolean') {
      return { ok: false, error: `${key} must be a boolean` };
    }
    return { ok: true, value: val };
  }

  if (rule.type === 'enum') {
    if (!rule.values.has(val)) {
      return { ok: false, error: `${key} must be one of: ${Array.from(rule.values).join(', ')}` };
    }
    return { ok: true, value: val };
  }

  if (rule.type === 'color') {
    if (typeof val !== 'string' || !HEX_COLOR_RE.test(val)) {
      return { ok: false, error: `${key} must be a 6-digit hex color (e.g. #00f5ff)` };
    }
    return { ok: true, value: val.toLowerCase() };
  }

  if (rule.type === 'colorArray') {
    if (!Array.isArray(val) || val.length !== rule.length) {
      return { ok: false, error: `${key} must be an array of ${rule.length} hex colors` };
    }
    const clean = [];
    for (let i = 0; i < val.length; i++) {
      if (typeof val[i] !== 'string' || !HEX_COLOR_RE.test(val[i])) {
        return { ok: false, error: `${key}[${i}] must be a 6-digit hex color` };
      }
      clean.push(val[i].toLowerCase());
    }
    return { ok: true, value: clean };
  }

  if (rule.type === 'imageDataUrl') {
    if (typeof val !== 'string') {
      return { ok: false, error: `${key} must be a string` };
    }
    if (val === '') return { ok: true, value: '' };
    if (val.length > MAX_IMAGE_DATA_URL_LEN) {
      return { ok: false, error: 'Custom image is too large (max ~1 MB after optimization)' };
    }
    const match = val.match(IMAGE_DATA_URL_RE);
    if (!match) {
      return { ok: false, error: 'Custom image must be a valid PNG, JPEG, or WebP data URL' };
    }
    if (!verifyImageMagicBytes(match[1], match[2])) {
      return { ok: false, error: 'Custom image file signature does not match its declared PNG/JPEG/WebP type' };
    }
    return { ok: true, value: val };
  }

  if (rule.type === 'number') {
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return { ok: false, error: `${key} must be a finite number` };
    }
    if (val < rule.min || val > rule.max) {
      return { ok: false, error: `${key} must be between ${rule.min} and ${rule.max}` };
    }
    return { ok: true, value: rule.integer ? Math.round(val) : val };
  }

  return { ok: false, error: `Unsupported schema for ${key}` };
}

function sanitizeVisualSettings(rawObj) {
  const out = {};
  if (!rawObj || typeof rawObj !== 'object' || Array.isArray(rawObj)) {
    return { ok: false, error: 'Preset settings must be an object' };
  }
  for (const key of PRESET_VISUAL_KEYS) {
    if (!Object.prototype.hasOwnProperty.call(rawObj, key)) continue;
    const check = validateConfigValue(key, rawObj[key]);
    if (!check.ok) {
      return { ok: false, error: check.error };
    }
    out[key] = check.value;
  }
  return { ok: true, settings: out };
}

function extractVisualSettingsFromConfig(cfg) {
  const out = {};
  for (const key of PRESET_VISUAL_KEYS) {
    const val = cfg[key];
    out[key] = Array.isArray(val) ? val.slice() : val;
  }
  return out;
}

function createEmptyPresetSlots() {
  return Array.from({ length: PRESET_SLOT_COUNT }, () => null);
}

function loadPresetSlots() {
  const slots = createEmptyPresetSlots();
  try {
    if (fs.existsSync(PRESETS_PATH)) {
      const raw = JSON.parse(fs.readFileSync(PRESETS_PATH, 'utf8'));
      if (Array.isArray(raw)) {
        for (let i = 0; i < PRESET_SLOT_COUNT; i++) {
          const item = raw[i];
          if (!item || typeof item !== 'object') continue;
          const check = sanitizeVisualSettings(item.settings);
          if (check.ok) {
            const safeName = typeof item.name === 'string' && item.name.trim()
              ? item.name.trim().slice(0, 40)
              : `Slot ${i + 1}`;
            slots[i] = {
              name: safeName,
              savedAt: typeof item.savedAt === 'string' ? item.savedAt : new Date().toISOString(),
              settings: check.settings
            };
          }
        }
      }
    }
  } catch (err) {
    console.warn('[presets] Failed to load presets.json, starting empty:', err.message);
  }
  return slots;
}

function savePresetSlots(slots) {
  try {
    fs.writeFileSync(PRESETS_PATH, JSON.stringify(slots, null, 2), 'utf8');
  } catch (err) {
    console.error('[presets] Failed to save presets.json:', err.message);
  }
}

function parseStrictIPv4(ip) {
  if (typeof ip !== 'string') return null;
  const parts = ip.split('.');
  if (parts.length !== 4) return null;
  const nums = [];
  for (const part of parts) {
    if (!/^(?:0|[1-9]\d{0,2})$/.test(part)) return null;
    const n = Number(part);
    if (n < 0 || n > 255) return null;
    nums.push(n);
  }
  return nums;
}

function isPrivateOrLocalIPv4(ip) {
  const o = parseStrictIPv4(ip);
  if (!o) return false;
  if (o[0] === 10) return true;
  if (o[0] === 172 && o[1] >= 16 && o[1] <= 31) return true;
  if (o[0] === 192 && o[1] === 168) return true;
  if (o[0] === 127) return true;
  if (o[0] === 169 && o[1] === 254) return true;
  if (o[0] === 100 && o[1] >= 64 && o[1] <= 127) return true;
  return false;
}

function validateAdbAddress(raw) {
  const target = String(raw || '').trim();
  if (!target || target.startsWith('-')) {
    return { ok: false, error: 'Enter a valid IPv4:PORT address (e.g. 192.168.1.50:38181)' };
  }
  const idx = target.lastIndexOf(':');
  if (idx <= 0 || idx === target.length - 1) {
    return { ok: false, error: 'Enter address as IPv4:PORT (e.g. 192.168.1.50:38181)' };
  }
  const ip = target.slice(0, idx);
  const portStr = target.slice(idx + 1);
  if (!parseStrictIPv4(ip)) {
    return { ok: false, error: 'Host must be a valid IPv4 address (e.g. 192.168.1.50)' };
  }
  if (!/^[1-9]\d{0,4}$/.test(portStr)) {
    return { ok: false, error: 'Port must be a number between 1 and 65535' };
  }
  const port = Number(portStr);
  if (port < 1 || port > 65535) {
    return { ok: false, error: 'Port must be between 1 and 65535' };
  }
  if (!ALLOW_PUBLIC_ADB && !isPrivateOrLocalIPv4(ip)) {
    return { ok: false, error: 'Only private LAN / local IPv4 addresses are allowed for ADB connect' };
  }
  return { ok: true, target: `${ip}:${port}` };
}

function isAllowedHostHeader(hostHeader) {
  if (typeof hostHeader !== 'string' || !hostHeader.trim()) return false;
  const raw = hostHeader.trim().toLowerCase();

  let hostname = '';
  let portStr = '';
  if (raw.startsWith('[')) {
    const endBracket = raw.indexOf(']');
    if (endBracket === -1) return false;
    hostname = raw.slice(0, endBracket + 1);
    const rest = raw.slice(endBracket + 1);
    if (rest) {
      if (!rest.startsWith(':')) return false;
      portStr = rest.slice(1);
    }
  } else {
    const parts = raw.split(':');
    if (parts.length > 2) return false;
    hostname = parts[0];
    portStr = parts[1] || '';
  }

  if (portStr && portStr !== String(PORT)) return false;

  const isLoopbackBind = HOST === '127.0.0.1' || HOST === 'localhost' || HOST === '::1';
  if (hostname === '127.0.0.1' || hostname === 'localhost' || hostname === '[::1]') {
    return true;
  }
  if (isLoopbackBind) {
    return false;
  }
  if (hostname === HOST.toLowerCase()) {
    return true;
  }
  return isPrivateOrLocalIPv4(hostname);
}

function validatePostCsrf(req) {
  const ct = String(req.headers['content-type'] || '').toLowerCase().split(';')[0].trim();
  if (ct !== 'application/json') {
    return { ok: false, status: 415, error: 'Content-Type must be application/json' };
  }

  const secFetchSite = String(req.headers['sec-fetch-site'] || '').toLowerCase();
  if (secFetchSite && secFetchSite !== 'same-origin' && secFetchSite !== 'none') {
    return { ok: false, status: 403, error: 'Cross-site POST requests are blocked' };
  }

  const expectedHost = String(req.headers.host || '').trim().toLowerCase();
  const origin = req.headers.origin;
  if (origin) {
    try {
      const parsed = new URL(origin);
      if (parsed.protocol !== 'http:' || parsed.host.toLowerCase() !== expectedHost) {
        return { ok: false, status: 403, error: 'Cross-origin POST requests are blocked' };
      }
    } catch {
      return { ok: false, status: 403, error: 'Invalid Origin header' };
    }
  } else if (req.headers.referer) {
    try {
      const parsedRef = new URL(req.headers.referer);
      if (parsedRef.host.toLowerCase() !== expectedHost) {
        return { ok: false, status: 403, error: 'Cross-origin Referer is blocked' };
      }
    } catch {
      return { ok: false, status: 403, error: 'Invalid Referer header' };
    }
  }

  return { ok: true };
}

function loadConfig() {
  const cfg = { ...DEFAULT_CONFIG, rainbowColors: DEFAULT_RAINBOW_COLORS.slice() };
  try {
    if (fs.existsSync(CONFIG_PATH)) {
      const raw = JSON.parse(fs.readFileSync(CONFIG_PATH, 'utf8'));
      if (raw && typeof raw === 'object' && !Array.isArray(raw)) {
        for (const [key, val] of Object.entries(raw)) {
          if (!Object.prototype.hasOwnProperty.call(CONFIG_SCHEMA, key)) continue;
          const check = validateConfigValue(key, val);
          if (check.ok) {
            cfg[key] = check.value;
          } else {
            console.warn(`[config] Ignoring invalid saved value for ${key}: ${check.error}`);
          }
        }
      }
    }
  } catch (err) {
    console.warn('[config] Failed to load config.json, using defaults:', err.message);
  }
  return cfg;
}

function saveConfig(cfg) {
  try {
    fs.writeFileSync(CONFIG_PATH, JSON.stringify(cfg, null, 2), 'utf8');
  } catch (err) {
    console.error('[config] Failed to save config.json:', err.message);
  }
}

let config = loadConfig();
let presetSlots = loadPresetSlots();

// Connected SSE clients
const sseClients = new Set();

function sendSse(res, eventName, dataObj) {
  try {
    res.write(`event: ${eventName}\ndata: ${JSON.stringify(dataObj)}\n\n`);
  } catch {
    sseClients.delete(res);
  }
}

function broadcast(eventName, dataObj) {
  if (sseClients.size === 0) return;
  const payload = `event: ${eventName}\ndata: ${JSON.stringify(dataObj)}\n\n`;
  for (const res of sseClients) {
    try {
      res.write(payload);
    } catch {
      sseClients.delete(res);
    }
  }
}

// Runtime ADB / touchscreen state
const state = {
  version: APP_VERSION,
  adbRunning: false,
  connected: false,
  paused: false,
  statusText: 'Starting...',
  deviceSerial: null,
  preferredSerial: null,
  devices: [],
  touchPath: null,
  touchName: null,
  // Digitizer bounds are auto-detected dynamically from `getevent -p` on connect
  minX: 0,
  maxX: 0,
  minY: 0,
  maxY: 0,
  maxPressure: 0,
  maxSlots: 10,
  activeCount: 0,
  eventsPerSec: 0,
  lastError: null
};

let adbProc = null;
let reconnectTimer = null;
let eventCounter = 0;
let isShuttingDown = false;
let adbActionInFlight = false;

setInterval(() => {
  state.eventsPerSec = eventCounter;
  eventCounter = 0;
  broadcast('status', getPublicStatus());
}, 1000);

function getPublicStatus() {
  return {
    version: state.version,
    adbRunning: state.adbRunning,
    autoConnect: Boolean(config.autoConnect),
    connected: state.connected,
    paused: state.paused,
    statusText: state.statusText,
    deviceSerial: state.deviceSerial,
    preferredSerial: state.preferredSerial,
    devices: state.devices,
    touchPath: state.touchPath,
    touchName: state.touchName,
    rangeX: [state.minX, state.maxX],
    rangeY: [state.minY, state.maxY],
    maxSlots: state.maxSlots,
    activeCount: state.activeCount,
    eventsPerSec: state.eventsPerSec,
    lastError: state.lastError
  };
}

function getAdbEnv(autoConnectMode = config.autoConnect) {
  const env = { ...process.env };
  if (autoConnectMode) {
    delete env.ADB_MDNS;
    delete env.ADB_MDNS_AUTO_CONNECT;
  } else {
    env.ADB_MDNS = '0';
    env.ADB_MDNS_AUTO_CONNECT = '0';
  }
  return env;
}

function runAdb(args, timeoutMs = 8000, envOverride = null) {
  return new Promise((resolve, reject) => {
    execFile(
      'adb',
      args,
      {
        timeout: timeoutMs,
        windowsHide: true,
        maxBuffer: 4 * 1024 * 1024,
        env: envOverride || getAdbEnv()
      },
      (err, stdout, stderr) => {
        if (err) {
          const msg = (stderr || err.message || 'ADB command failed').trim();
          return reject(new Error(msg));
        }
        resolve(stdout);
      }
    );
  });
}

async function restartAdbDaemon(autoConnectMode = config.autoConnect) {
  const env = getAdbEnv(autoConnectMode);
  try {
    await runAdb(['disconnect'], 3000, env);
  } catch {
    // ignore
  }
  try {
    await runAdb(['kill-server'], 4000, env);
  } catch {
    // ignore
  }
  await runAdb(['start-server'], 8000, env);
  state.adbRunning = true;
}

async function ensureAdbDaemonRunning() {
  if (state.adbRunning) return;
  await runAdb(['start-server'], 8000, getAdbEnv(config.autoConnect));
  state.adbRunning = true;
}

async function stopAdbDaemonCompletely() {
  stopAdbStream();
  try {
    await runAdb(['disconnect'], 3000);
  } catch {
    // ignore
  }
  try {
    await runAdb(['kill-server'], 4000);
  } catch {
    // ignore
  }
  state.adbRunning = false;
  state.connected = false;
  state.deviceSerial = null;
  state.touchPath = null;
  state.touchName = null;
  state.devices = [];
  state.activeCount = 0;
  broadcast('touch', { t: Date.now(), touches: [], downs: [], ups: [] });
}

function killAdbDaemonSync() {
  stopAdbStream();
  try {
    execFileSync('adb', ['disconnect'], { timeout: 2500, windowsHide: true, stdio: 'ignore' });
  } catch {
    // ignore
  }
  try {
    execFileSync('adb', ['kill-server'], { timeout: 3000, windowsHide: true, stdio: 'ignore' });
  } catch {
    // ignore
  }
  state.adbRunning = false;
}

async function listAdbDevices() {
  await ensureAdbDaemonRunning();
  const out = await runAdb(['devices', '-l']);
  const devices = [];
  for (const line of out.split(/\r?\n/)) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('List of devices')) continue;
    const parts = trimmed.split(/\s+/);
    if (parts.length >= 2 && parts[1] === 'device') {
      const serial = parts[0];
      const modelMatch = trimmed.match(/model:([^\s]+)/);
      const model = modelMatch ? modelMatch[1].replace(/_/g, ' ') : '';
      devices.push({
        serial,
        model,
        wireless: serial.includes(':')
      });
    }
  }
  state.devices = devices;
  return devices;
}

function parseTouchDeviceFromGeteventP(output) {
  const blocks = output.split(/(?=add device \d+:)/);
  let best = null;

  for (const block of blocks) {
    const pathMatch = block.match(/add device \d+:\s*(\/dev\/input\/event\d+)/);
    if (!pathMatch) continue;
    const devPath = pathMatch[1];
    const nameMatch = block.match(/name:\s*"([^"]+)"/);
    const name = nameMatch ? nameMatch[1] : devPath;

    const xMatch = block.match(/(?:0035|ABS_MT_POSITION_X)\s*:\s*value\s+-?\d+,\s*min\s+(-?\d+),\s*max\s+(-?\d+)/);
    const yMatch = block.match(/(?:0036|ABS_MT_POSITION_Y)\s*:\s*value\s+-?\d+,\s*min\s+(-?\d+),\s*max\s+(-?\d+)/);
    if (!xMatch || !yMatch) continue;

    const slotMatch = block.match(/(?:002f|ABS_MT_SLOT)\s*:\s*value\s+-?\d+,\s*min\s+(-?\d+),\s*max\s+(-?\d+)/);
    const pressMatch = block.match(/(?:003a|ABS_MT_PRESSURE)\s*:\s*value\s+-?\d+,\s*min\s+(-?\d+),\s*max\s+(-?\d+)/);
    const isDirect = block.includes('INPUT_PROP_DIRECT');
    const isPen = /pen|stylus/i.test(name);

    const candidate = {
      path: devPath,
      name,
      minX: Number(xMatch[1]),
      maxX: Number(xMatch[2]),
      minY: Number(yMatch[1]),
      maxY: Number(yMatch[2]),
      maxSlots: slotMatch ? Number(slotMatch[2]) + 1 : 10,
      maxPressure: pressMatch ? Number(pressMatch[2]) : 1000,
      score: (isDirect ? 10 : 0) + (isPen ? -5 : 5) + (slotMatch ? 3 : 0)
    };

    if (!best || candidate.score > best.score) {
      best = candidate;
    }
  }
  return best;
}

async function detectOrientation(serial) {
  await ensureAdbDaemonRunning();
  const args = serial ? ['-s', serial, 'shell', 'dumpsys', 'input'] : ['shell', 'dumpsys', 'input'];
  const out = await runAdb(args, 5000);
  const surfMatch = out.match(/SurfaceOrientation:\s*(\d)/);
  if (surfMatch) {
    return (Number(surfMatch[1]) * 90) % 360;
  }
  const vpMatch = out.match(/DisplayViewport\[id=0\][\s\S]{0,200}?Width=(\d+),\s*Height=(\d+)/);
  if (vpMatch) {
    const orientMatch = out.match(/DisplayViewport\[id=0\][\s\S]{0,200}?orientation=(\d)/);
    if (orientMatch) {
      return (Number(orientMatch[1]) * 90) % 360;
    }
    return Number(vpMatch[1]) > Number(vpMatch[2]) ? 90 : 0;
  }
  return null;
}

function stopAdbStream() {
  if (reconnectTimer) {
    clearTimeout(reconnectTimer);
    reconnectTimer = null;
  }
  if (adbProc) {
    const procToKill = adbProc;
    adbProc = null;
    try {
      procToKill.kill();
    } catch {
      // ignore
    }
  }
}

function scheduleReconnect(delayMs = 3000) {
  if (reconnectTimer || state.paused || !config.autoConnect || isShuttingDown) return;
  reconnectTimer = setTimeout(() => {
    reconnectTimer = null;
    if (!state.paused && config.autoConnect && !isShuttingDown) {
      startAdbTouchStream();
    }
  }, delayMs);
}

// Multi-touch protocol Type B state machine
function createTouchParser() {
  let currentSlot = 0;
  const slots = new Map();
  let pendingDown = [];
  let pendingUp = [];
  let frameDirty = false;

  function ensureSlot(slot) {
    let s = slots.get(slot);
    if (!s) {
      s = { slot, id: -1, rawX: 0, rawY: 0, pressure: 1, active: false };
      slots.set(slot, s);
    }
    return s;
  }

  function normX(raw) {
    const span = state.maxX - state.minX || 1;
    return Math.min(1, Math.max(0, (raw - state.minX) / span));
  }

  function normY(raw) {
    const span = state.maxY - state.minY || 1;
    return Math.min(1, Math.max(0, (raw - state.minY) / span));
  }

  function emitFrame() {
    const touches = [];
    for (const s of slots.values()) {
      if (s.active) {
        touches.push({
          slot: s.slot,
          id: s.id,
          x: Number(normX(s.rawX).toFixed(5)),
          y: Number(normY(s.rawY).toFixed(5)),
          p: Number(Math.min(1, Math.max(0, s.pressure / (state.maxPressure || 1000))).toFixed(3))
        });
      }
    }

    const downs = pendingDown.map((slotIdx) => {
      const s = slots.get(slotIdx);
      return s ? {
        slot: s.slot,
        id: s.id,
        x: Number(normX(s.rawX).toFixed(5)),
        y: Number(normY(s.rawY).toFixed(5))
      } : null;
    }).filter(Boolean);

    const ups = pendingUp.slice();
    pendingDown = [];
    pendingUp = [];
    frameDirty = false;

    state.activeCount = touches.length;
    eventCounter++;

    broadcast('touch', {
      t: Date.now(),
      touches,
      downs,
      ups
    });
  }

  function handleLine(line) {
    const trimmed = line.trim();
    if (!trimmed) return;

    const match = trimmed.match(/([0-9a-fA-F]{4})\s+([0-9a-fA-F]{4})\s+([0-9a-fA-F]{8})$/);
    if (!match) return;

    const type = parseInt(match[1], 16);
    const code = parseInt(match[2], 16);
    const valUnsigned = parseInt(match[3], 16);
    const valSigned = valUnsigned >= 0x80000000 ? valUnsigned - 0x100000000 : valUnsigned;

    if (type === EV_ABS) {
      if (code === ABS_MT_SLOT) {
        currentSlot = valSigned;
      } else if (code === ABS_MT_TRACKING_ID) {
        const s = ensureSlot(currentSlot);
        if (valSigned === -1) {
          if (s.active) {
            pendingUp.push({ slot: s.slot, id: s.id });
            s.active = false;
            s.id = -1;
            frameDirty = true;
          }
        } else {
          s.id = valSigned;
          if (!s.active) {
            s.active = true;
            pendingDown.push(s.slot);
          }
          frameDirty = true;
        }
      } else if (code === ABS_MT_POSITION_X) {
        const s = ensureSlot(currentSlot);
        s.rawX = valSigned;
        frameDirty = true;
      } else if (code === ABS_MT_POSITION_Y) {
        const s = ensureSlot(currentSlot);
        s.rawY = valSigned;
        frameDirty = true;
      } else if (code === ABS_MT_PRESSURE || code === ABS_MT_TOUCH_MAJOR) {
        const s = ensureSlot(currentSlot);
        s.pressure = valSigned;
      }
    } else if (type === EV_KEY && code === BTN_TOUCH && valSigned === 0) {
      for (const s of slots.values()) {
        if (s.active) {
          pendingUp.push({ slot: s.slot, id: s.id });
          s.active = false;
          s.id = -1;
          frameDirty = true;
        }
      }
    } else if (type === EV_SYN && code === SYN_REPORT) {
      if (frameDirty) {
        emitFrame();
      }
    }
  }

  function reset() {
    slots.clear();
    pendingDown = [];
    pendingUp = [];
    frameDirty = false;
    state.activeCount = 0;
    broadcast('touch', { t: Date.now(), touches: [], downs: [], ups: [] });
  }

  return { handleLine, reset };
}

async function startAdbTouchStream() {
  stopAdbStream();
  state.paused = false;
  state.connected = false;
  state.lastError = null;
  state.statusText = 'Searching for ADB device...';
  broadcast('status', getPublicStatus());

  try {
    const devices = await listAdbDevices();
    if (devices.length === 0) {
      state.deviceSerial = null;
      state.touchPath = null;
      state.touchName = null;
      if (config.autoConnect) {
        state.statusText = 'Waiting for ADB device (Auto-Connect)...';
        state.lastError = 'No ADB device attached yet — waiting to auto-connect.';
        broadcast('status', getPublicStatus());
        scheduleReconnect(3000);
      } else {
        state.paused = true;
        state.statusText = 'Idle (Manual mode)';
        state.lastError = 'No ADB device connected. Enter IP:Port and click Connect.';
        broadcast('status', getPublicStatus());
      }
      return;
    }

    const selected =
      (state.preferredSerial && devices.find((d) => d.serial === state.preferredSerial)) ||
      devices.find((d) => d.wireless) ||
      devices[0];
    const serial = selected.serial;

    state.deviceSerial = serial;
    state.statusText = `Inspecting touchscreen on ${serial}...`;
    broadcast('status', getPublicStatus());

    const capsOut = await runAdb(['-s', serial, 'shell', 'getevent', '-p']);
    const touchDev = parseTouchDeviceFromGeteventP(capsOut);

    if (!touchDev) {
      state.statusText = 'Touchscreen not found';
      state.lastError = 'No multi-touch input device found (check getevent permissions).';
      broadcast('status', getPublicStatus());
      scheduleReconnect(4000);
      return;
    }

    state.touchPath = touchDev.path;
    state.touchName = touchDev.name;
    state.minX = touchDev.minX;
    state.maxX = touchDev.maxX;
    state.minY = touchDev.minY;
    state.maxY = touchDev.maxY;
    state.maxSlots = touchDev.maxSlots;
    state.maxPressure = touchDev.maxPressure;

    console.log(
      `[adb] Streaming ${touchDev.name} (${touchDev.path}) on ${serial} | X:${touchDev.minX}-${touchDev.maxX}, Y:${touchDev.minY}-${touchDev.maxY}, slots:${touchDev.maxSlots}`
    );

    const parser = createTouchParser();
    const proc = spawn('adb', ['-s', serial, 'exec-out', 'getevent', touchDev.path], {
      windowsHide: true,
      env: getAdbEnv()
    });
    adbProc = proc;

    state.connected = true;
    state.statusText = `Live: ${touchDev.name}`;
    state.lastError = null;
    broadcast('status', getPublicStatus());

    let leftover = '';
    proc.stdout.setEncoding('utf8');
    proc.stdout.on('data', (chunk) => {
      leftover += chunk;
      const lines = leftover.split(/\r?\n/);
      leftover = lines.pop();
      for (const line of lines) {
        parser.handleLine(line);
      }
    });

    let errBuf = '';
    proc.stderr.setEncoding('utf8');
    proc.stderr.on('data', (chunk) => {
      errBuf += chunk;
    });

    proc.on('close', (code) => {
      if (adbProc !== proc) return;
      adbProc = null;
      parser.reset();
      state.connected = false;
      if (state.paused || isShuttingDown) return;
      if (config.autoConnect) {
        state.statusText = 'Disconnected — retrying...';
        state.lastError = errBuf.trim() || `getevent exited (code ${code})`;
        console.warn('[adb] Stream closed:', state.lastError);
        broadcast('status', getPublicStatus());
        scheduleReconnect(2500);
      } else {
        state.paused = true;
        state.statusText = 'Disconnected (Manual mode)';
        state.lastError = errBuf.trim() || 'Device disconnected. Click Connect when ready.';
        console.warn('[adb] Stream closed (Manual mode):', state.lastError);
        broadcast('status', getPublicStatus());
      }
    });

    proc.on('error', (err) => {
      if (adbProc !== proc) return;
      adbProc = null;
      parser.reset();
      state.connected = false;
      if (state.paused || isShuttingDown) return;
      state.statusText = 'ADB error';
      state.lastError = err.message;
      broadcast('status', getPublicStatus());
      scheduleReconnect(3000);
    });
  } catch (err) {
    state.connected = false;
    state.statusText = config.autoConnect ? 'ADB error — retrying...' : 'ADB error (Manual mode)';
    state.lastError = err.message;
    console.error('[adb] Error:', err.message);
    broadcast('status', getPublicStatus());
    scheduleReconnect(3000);
  }
}

async function initAdbForMode(autoConnectMode) {
  stopAdbStream();
  state.connected = false;
  state.deviceSerial = null;
  state.touchPath = null;
  state.touchName = null;
  state.lastError = null;
  state.statusText = autoConnectMode
    ? 'Starting ADB (Auto-Connect mode)...'
    : 'Starting ADB (Manual mode)...';
  broadcast('status', getPublicStatus());

  try {
    await restartAdbDaemon(autoConnectMode);
    if (autoConnectMode) {
      await startAdbTouchStream();
    } else {
      state.paused = true;
      await listAdbDevices().catch(() => []);
      state.statusText = 'Idle (Manual mode)';
      state.lastError = null;
      broadcast('status', getPublicStatus());
      console.log('[adb] Ready in Manual mode (ADB_MDNS=0 — no auto-connect).');
    }
  } catch (err) {
    state.adbRunning = false;
    state.statusText = 'ADB unavailable';
    state.lastError = err.message;
    console.error('[adb] Failed to start ADB daemon:', err.message);
    broadcast('status', getPublicStatus());
  }
}

async function runLockedAdbAction(res, fn) {
  if (adbActionInFlight) {
    return sendJson(res, 429, { error: 'An ADB operation is already in progress. Please wait a moment.' });
  }
  adbActionInFlight = true;
  try {
    return await fn();
  } finally {
    adbActionInFlight = false;
  }
}

function runTestPattern() {
  const start = Date.now();
  const idA = 9001;
  const idB = 9002;
  const idC = 9003;

  broadcast('touch', {
    t: start,
    touches: [
      { slot: 0, id: idA, x: 0.25, y: 0.28, p: 0.8 },
      { slot: 1, id: idB, x: 0.72, y: 0.72, p: 0.8 },
      { slot: 2, id: idC, x: 0.20, y: 0.75, p: 0.8 }
    ],
    downs: [
      { slot: 0, id: idA, x: 0.25, y: 0.28 },
      { slot: 1, id: idB, x: 0.72, y: 0.72 },
      { slot: 2, id: idC, x: 0.20, y: 0.75 }
    ],
    ups: []
  });

  const steps = 22;
  for (let i = 1; i <= steps; i++) {
    setTimeout(() => {
      const k = i / steps;
      const sx = 0.20 + 0.60 * k;
      const sy = 0.75 - 0.45 * Math.sin(k * Math.PI);
      const touches = [{ slot: 2, id: idC, x: sx, y: sy, p: 0.8 }];
      const ups = [];
      if (i < 8) {
        touches.unshift({ slot: 0, id: idA, x: 0.25, y: 0.28, p: 0.8 });
        touches.unshift({ slot: 1, id: idB, x: 0.72, y: 0.72, p: 0.8 });
      } else if (i === 8) {
        ups.push({ slot: 0, id: idA }, { slot: 1, id: idB });
      }
      broadcast('touch', { t: Date.now(), touches, downs: [], ups });
    }, i * 16);
  }

  setTimeout(() => {
    broadcast('touch', {
      t: Date.now(),
      touches: [],
      downs: [],
      ups: [{ slot: 2, id: idC }]
    });
  }, (steps + 2) * 16);
}

function readJsonBody(req) {
  return new Promise((resolve, reject) => {
    let data = '';
    let byteLen = 0;
    req.on('data', (chunk) => {
      byteLen += Buffer.byteLength(chunk);
      if (byteLen > MAX_BODY_BYTES) {
        reject(new Error('Body too large (max 2 MB)'));
        req.destroy();
        return;
      }
      data += chunk;
    });
    req.on('end', () => {
      if (!data) return resolve({});
      try {
        const parsed = JSON.parse(data);
        if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
          return reject(new Error('JSON body must be an object'));
        }
        resolve(parsed);
      } catch {
        reject(new Error('Invalid JSON'));
      }
    });
    req.on('error', reject);
  });
}

const SECURITY_HEADERS = {
  'X-Content-Type-Options': 'nosniff',
  'Referrer-Policy': 'no-referrer'
};

function sendJson(res, statusCode, obj) {
  const body = JSON.stringify(obj);
  res.writeHead(statusCode, {
    ...SECURITY_HEADERS,
    'Content-Type': 'application/json; charset=utf-8',
    'Cache-Control': 'no-store'
  });
  res.end(body);
}

function serveFile(res, filePath, contentType) {
  fs.readFile(filePath, (err, content) => {
    if (err) {
      res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
      res.end('Not found');
      return;
    }
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': contentType,
      'Cache-Control': 'no-store'
    });
    res.end(content);
  });
}

function parseSlotIndex(rawSlot) {
  const idx = Number(rawSlot);
  if (!Number.isInteger(idx) || idx < 0 || idx >= PRESET_SLOT_COUNT) {
    return -1;
  }
  return idx;
}

const server = http.createServer(async (req, res) => {
  if (!isAllowedHostHeader(req.headers.host)) {
    return sendJson(res, 403, { error: 'Forbidden: invalid Host header' });
  }

  const url = new URL(req.url, `http://${HOST}:${PORT}`);
  const pathname = url.pathname;

  if (req.method === 'POST' && pathname.startsWith('/api/')) {
    const csrf = validatePostCsrf(req);
    if (!csrf.ok) {
      return sendJson(res, csrf.status, { error: csrf.error });
    }
  }

  if (req.method === 'GET' && (pathname === '/' || pathname === '/control')) {
    return serveFile(res, path.join(PUBLIC_DIR, 'control.html'), 'text/html; charset=utf-8');
  }

  if (req.method === 'GET' && pathname === '/overlay') {
    return serveFile(res, path.join(PUBLIC_DIR, 'overlay.html'), 'text/html; charset=utf-8');
  }

  if (req.method === 'GET' && pathname === '/renderer.js') {
    return serveFile(res, path.join(PUBLIC_DIR, 'renderer.js'), 'application/javascript; charset=utf-8');
  }

  if (req.method === 'GET' && pathname === '/events') {
    if (req.socket) req.socket.setNoDelay(true);
    res.writeHead(200, {
      ...SECURITY_HEADERS,
      'Content-Type': 'text/event-stream; charset=utf-8',
      'Cache-Control': 'no-cache, no-transform',
      'Connection': 'keep-alive',
      'X-Accel-Buffering': 'no'
    });
    res.write(': connected\n\n');
    sseClients.add(res);

    sendSse(res, 'config', config);
    sendSse(res, 'presets', presetSlots);
    sendSse(res, 'status', getPublicStatus());

    req.on('close', () => {
      sseClients.delete(res);
    });
    return;
  }

  if (req.method === 'GET' && pathname === '/api/status') {
    return sendJson(res, 200, getPublicStatus());
  }

  if (req.method === 'GET' && pathname === '/api/presets') {
    return sendJson(res, 200, { slots: presetSlots });
  }

  if (req.method === 'POST' && pathname === '/api/presets/save') {
    try {
      const body = await readJsonBody(req);
      const idx = parseSlotIndex(body.slot);
      if (idx === -1) return sendJson(res, 400, { error: 'slot must be 0, 1, or 2' });
      const rawName = typeof body.name === 'string' ? body.name.trim().slice(0, 40) : '';
      const slotEntry = {
        name: rawName || `Slot ${idx + 1}`,
        savedAt: new Date().toISOString(),
        settings: extractVisualSettingsFromConfig(config)
      };
      presetSlots[idx] = slotEntry;
      savePresetSlots(presetSlots);
      broadcast('presets', presetSlots);
      return sendJson(res, 200, { ok: true, slot: idx, entry: slotEntry, slots: presetSlots });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/presets/load') {
    try {
      const body = await readJsonBody(req);
      const idx = parseSlotIndex(body.slot);
      if (idx === -1) return sendJson(res, 400, { error: 'slot must be 0, 1, or 2' });
      const entry = presetSlots[idx];
      if (!entry) return sendJson(res, 404, { error: `Slot ${idx + 1} is empty` });
      const check = sanitizeVisualSettings(entry.settings);
      if (!check.ok) return sendJson(res, 400, { error: check.error });
      config = { ...config, ...check.settings };
      saveConfig(config);
      broadcast('config', config);
      return sendJson(res, 200, { ok: true, config });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/presets/delete') {
    try {
      const body = await readJsonBody(req);
      const idx = parseSlotIndex(body.slot);
      if (idx === -1) return sendJson(res, 400, { error: 'slot must be 0, 1, or 2' });
      presetSlots[idx] = null;
      savePresetSlots(presetSlots);
      broadcast('presets', presetSlots);
      return sendJson(res, 200, { ok: true, slots: presetSlots });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/presets/import') {
    try {
      const body = await readJsonBody(req);
      const idx = parseSlotIndex(body.slot);
      if (idx === -1) return sendJson(res, 400, { error: 'slot must be 0, 1, or 2' });
      const data = body.data;
      if (!data || typeof data !== 'object' || Array.isArray(data)) {
        return sendJson(res, 400, { error: 'Preset file must be a JSON object' });
      }
      // Accept either { name, settings: {...} } or a flat visual settings object
      const rawSettings = data.settings && typeof data.settings === 'object' ? data.settings : data;
      const check = sanitizeVisualSettings(rawSettings);
      if (!check.ok) return sendJson(res, 400, { error: check.error });
      if (Object.keys(check.settings).length === 0) {
        return sendJson(res, 400, { error: 'Preset JSON contained no valid visual settings' });
      }
      const safeName = typeof data.name === 'string' && data.name.trim()
        ? data.name.trim().slice(0, 40)
        : `Imported Slot ${idx + 1}`;
      presetSlots[idx] = {
        name: safeName,
        savedAt: new Date().toISOString(),
        settings: { ...extractVisualSettingsFromConfig(DEFAULT_CONFIG), ...check.settings }
      };
      savePresetSlots(presetSlots);
      broadcast('presets', presetSlots);

      if (body.apply !== false) {
        config = { ...config, ...presetSlots[idx].settings };
        saveConfig(config);
        broadcast('config', config);
      }
      return sendJson(res, 200, { ok: true, slot: idx, entry: presetSlots[idx], slots: presetSlots, config });
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'GET' && pathname === '/api/devices') {
    try {
      const devices = await listAdbDevices();
      broadcast('status', getPublicStatus());
      return sendJson(res, 200, { devices, activeSerial: state.deviceSerial });
    } catch (err) {
      return sendJson(res, 500, { error: err.message, devices: [] });
    }
  }

  if (req.method === 'POST' && pathname === '/api/select-device') {
    return runLockedAdbAction(res, async () => {
      try {
        const { serial } = await readJsonBody(req);
        const targetSerial = String(serial || '').trim();
        if (!targetSerial || targetSerial.startsWith('-') || !/^[a-zA-Z0-9._:-]{1,128}$/.test(targetSerial)) {
          return sendJson(res, 400, { error: 'Invalid ADB device serial' });
        }
        const devices = await listAdbDevices();
        if (!devices.some((d) => d.serial === targetSerial)) {
          return sendJson(res, 404, { error: 'Requested device is not currently attached' });
        }
        state.preferredSerial = targetSerial;
        await startAdbTouchStream();
        return sendJson(res, 200, { ok: true, preferredSerial: state.preferredSerial });
      } catch (err) {
        return sendJson(res, 400, { error: err.message });
      }
    });
  }

  if (req.method === 'GET' && pathname === '/api/config') {
    return sendJson(res, 200, config);
  }

  if (req.method === 'POST' && pathname === '/api/config') {
    try {
      const patch = await readJsonBody(req);
      const prevAutoConnect = Boolean(config.autoConnect);
      const next = { ...config };

      for (const [key, val] of Object.entries(patch)) {
        const check = validateConfigValue(key, val);
        if (!check.ok) {
          return sendJson(res, 400, { error: check.error });
        }
        next[key] = check.value;
      }

      const modeChanged = Boolean(next.autoConnect) !== prevAutoConnect;
      if (modeChanged && adbActionInFlight) {
        return sendJson(res, 429, { error: 'An ADB operation is already in progress. Please wait a moment.' });
      }

      config = next;
      saveConfig(config);
      broadcast('config', config);

      if (modeChanged) {
        adbActionInFlight = true;
        initAdbForMode(Boolean(config.autoConnect)).finally(() => {
          adbActionInFlight = false;
        });
      }
      return sendJson(res, 200, config);
    } catch (err) {
      return sendJson(res, 400, { error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/reconnect') {
    return runLockedAdbAction(res, async () => {
      await ensureAdbDaemonRunning().catch(() => {});
      await startAdbTouchStream();
      return sendJson(res, 200, { ok: true });
    });
  }

  if (req.method === 'POST' && pathname === '/api/disconnect') {
    return runLockedAdbAction(res, async () => {
      try {
        state.paused = true;
        await stopAdbDaemonCompletely();
        state.statusText = 'ADB stopped (disconnected)';
        state.lastError = null;
        broadcast('status', getPublicStatus());
        return sendJson(res, 200, { ok: true, output: 'Disconnected and stopped ADB server' });
      } catch (err) {
        return sendJson(res, 500, { error: err.message });
      }
    });
  }

  if (req.method === 'POST' && pathname === '/api/connect') {
    return runLockedAdbAction(res, async () => {
      try {
        const { address } = await readJsonBody(req);
        const check = validateAdbAddress(address);
        if (!check.ok) {
          return sendJson(res, 400, { error: check.error });
        }
        await ensureAdbDaemonRunning();
        const out = await runAdb(['connect', check.target], 8000);
        state.preferredSerial = check.target;
        await startAdbTouchStream();
        return sendJson(res, 200, { ok: true, output: out.trim() });
      } catch (err) {
        return sendJson(res, 500, { error: err.message });
      }
    });
  }

  if (req.method === 'POST' && pathname === '/api/detect-orientation') {
    try {
      const deg = await detectOrientation(state.deviceSerial);
      if (deg === null) {
        return sendJson(res, 404, { error: 'Could not read screen orientation from device' });
      }
      config = { ...config, rotation: deg };
      saveConfig(config);
      broadcast('config', config);
      return sendJson(res, 200, { rotation: deg, config });
    } catch (err) {
      return sendJson(res, 500, { error: err.message });
    }
  }

  if (req.method === 'POST' && pathname === '/api/test-tap') {
    runTestPattern();
    return sendJson(res, 200, { ok: true });
  }

  res.writeHead(404, { ...SECURITY_HEADERS, 'Content-Type': 'text/plain; charset=utf-8' });
  res.end('Not found');
});

server.listen(PORT, HOST, () => {
  console.log('====================================================');
  console.log(`  ADB Touch Overlay Server v${APP_VERSION}`);
  console.log(`  Connection    : ${config.autoConnect ? 'Auto-Connect' : 'Manual (default)'}`);
  console.log(`  Control Panel : http://${HOST}:${PORT}/`);
  console.log(`  OBS Browser   : http://${HOST}:${PORT}/overlay`);
  console.log('====================================================');
  initAdbForMode(Boolean(config.autoConnect));
});

function shutdown(signal) {
  if (isShuttingDown) return;
  isShuttingDown = true;
  console.log(`\n[shutdown] Received ${signal} — disconnecting and stopping ADB server...`);
  killAdbDaemonSync();
  for (const res of sseClients) {
    try { res.end(); } catch {}
  }
  server.close(() => process.exit(0));
  setTimeout(() => process.exit(0), 1000).unref();
}

process.on('SIGINT', () => shutdown('SIGINT'));
process.on('SIGTERM', () => shutdown('SIGTERM'));
process.on('SIGHUP', () => shutdown('SIGHUP'));
process.on('SIGBREAK', () => shutdown('SIGBREAK'));
