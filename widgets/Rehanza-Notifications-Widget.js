// REHANZA Notification Centre — iPhone Scriptable widget
// Large size recommended (medium also supported).
// Data: GET https://rehanza-hub.vercel.app/api/widgets/notifications
// Token: stored in Scriptable Keychain, never in this file.

const API_BASE = "https://rehanza-hub.vercel.app";
const TOKEN_KEY = "rehanza-widget-token";
const CACHE_FILE = "rehanza-notifications-cache.json";
const CRM_URL = "https://rehanza-hub.vercel.app/marketplace";

const COLORS = {
  bg: new Color("#101C2B"),
  card: new Color("#1E2C3D"),
  gold: new Color("#E4BD72"),
  text: new Color("#FFFFFF"),
  secondary: new Color("#94A3B8"),
  green: new Color("#6CCE9E"),
  red: new Color("#FF648B"),
  blue: new Color("#74AAFF"),
};

const SEVERITY_COLORS = {
  green: COLORS.green,
  gold: COLORS.gold,
  red: COLORS.red,
  blue: COLORS.blue,
};

const PLATFORM_ACCENTS = {
  Amazon: "#FF9900",
  Flipkart: "#74AAFF",
  Meesho: "#F38BC9",
  Myntra: "#FF648B",
  "Rehanza.in": "#6CCE9E",
  Website: "#6CCE9E",
};

const PLATFORM_LOGOS = {
  Amazon: API_BASE + "/images/platforms/amazon.svg",
  Flipkart: API_BASE + "/images/platforms/flipkart.svg",
  Meesho: API_BASE + "/images/platforms/meesho.svg",
  Myntra: API_BASE + "/images/platforms/myntra.svg",
  "Rehanza.in": API_BASE + "/icon-512.png",
  Website: API_BASE + "/icon-512.png",
};

// ---------- helpers ----------

function formatINR(amount) {
  if (amount === null || amount === undefined) return "";
  const rounded = Math.round(Number(amount));
  const sign = rounded < 0 ? "-" : "";
  let digits = String(Math.abs(rounded));
  let tail = digits.slice(-3);
  let head = digits.slice(0, -3);
  while (head.length > 2) {
    tail = head.slice(-2) + "," + tail;
    head = head.slice(0, -2);
  }
  if (head) tail = head + "," + tail;
  return sign + "₹" + tail;
}

function istTimeLabel(isoOrMs) {
  const d = new Date(isoOrMs);
  const ist = new Date(d.getTime() + 5.5 * 60 * 60 * 1000);
  let h = ist.getUTCHours();
  const m = String(ist.getUTCMinutes()).padStart(2, "0");
  const suffix = h >= 12 ? "PM" : "AM";
  h = h % 12 || 12;
  return h + ":" + m + " " + suffix + " IST";
}

function relativeTime(iso) {
  const diffMs = Date.now() - new Date(iso).getTime();
  const mins = Math.floor(diffMs / 60000);
  if (mins < 1) return "just now";
  if (mins < 60) return mins + "m ago";
  const hours = Math.floor(mins / 60);
  if (hours < 24) return hours + "h ago";
  const days = Math.floor(hours / 24);
  return days + "d ago";
}

async function getToken() {
  if (Keychain.contains(TOKEN_KEY)) {
    const saved = Keychain.get(TOKEN_KEY);
    if (saved) return saved;
  }
  if (!config.runsInApp) return null;
  const alert = new Alert();
  alert.title = "REHANZA Widget Setup";
  alert.message = "CRM widget token paste karo. Token sirf is iPhone ke Keychain me save hoga.";
  const field = alert.addTextField("Widget token", "");
  field.isSecure = true;
  alert.addAction("Save Token");
  alert.addCancelAction("Cancel");
  const choice = await alert.presentAlert();
  if (choice !== 0) return null;
  const token = alert.textFieldValue(0).trim();
  if (!token) return null;
  Keychain.set(TOKEN_KEY, token);
  return token;
}

function cachePath() {
  const fm = FileManager.local();
  return fm.joinPath(fm.documentsDirectory(), CACHE_FILE);
}

function readCache() {
  try {
    const fm = FileManager.local();
    const path = cachePath();
    if (!fm.fileExists(path)) return null;
    return JSON.parse(fm.readString(path));
  } catch (e) {
    return null;
  }
}

function writeCache(data) {
  try {
    const fm = FileManager.local();
    fm.writeString(cachePath(), JSON.stringify(data));
  } catch (e) {}
}

async function loadLogo(url, cacheName) {
  const fm = FileManager.local();
  const path = fm.joinPath(fm.documentsDirectory(), "rehanza-logo-" + cacheName + ".img");
  try {
    if (fm.fileExists(path)) return fm.readImage(path);
  } catch (e) {}
  try {
    const req = new Request(url);
    req.timeoutInterval = 8;
    const img = await req.loadImage();
    if (img) {
      try { fm.writeImage(path, img); } catch (e) {}
      return img;
    }
  } catch (e) {}
  return null;
}

async function fetchNotifications(token) {
  const req = new Request(API_BASE + "/api/widgets/notifications");
  req.method = "GET";
  req.headers = { Authorization: "Bearer " + token, Accept: "application/json" };
  req.timeoutInterval = 15;
  const data = await req.loadJSON();
  if (!data || data.success !== true) {
    throw new Error("API error " + (req.response ? req.response.statusCode : ""));
  }
  return data;
}

// ---------- widget building ----------

function addText(stack, text, font, color) {
  const t = stack.addText(String(text));
  t.font = font;
  t.textColor = color;
  t.lineLimit = 1;
  t.minimumScaleFactor = 0.7;
  return t;
}

async function addNotificationCard(widget, item) {
  const card = widget.addStack();
  card.backgroundColor = COLORS.card;
  card.cornerRadius = 14;
  card.setPadding(8, 10, 8, 10);
  card.centerAlignContent();

  // Severity bar
  const bar = card.addStack();
  bar.backgroundColor = SEVERITY_COLORS[item.severity] || COLORS.blue;
  bar.cornerRadius = 2;
  bar.size = new Size(4, 36);
  card.addSpacer(8);

  // Platform logo or name
  let shown = false;
  const logoUrl = item.platform ? PLATFORM_LOGOS[item.platform] : null;
  if (logoUrl) {
    const img = await loadLogo(logoUrl, item.platform.toLowerCase().replace(/[^a-z]/g, ""));
    if (img) {
      const view = card.addImage(img);
      view.imageSize = new Size(20, 20);
      view.cornerRadius = 5;
      shown = true;
    }
  }
  if (shown) card.addSpacer(8);

  const body = card.addStack();
  body.layoutVertically();

  const titleRow = body.addStack();
  titleRow.centerAlignContent();
  addText(titleRow, item.title || "Notification",
    Font.semiboldSystemFont(12), COLORS.text);
  titleRow.addSpacer();
  addText(titleRow, relativeTime(item.createdAt),
    Font.systemFont(10), COLORS.secondary);

  const parts = [];
  if (item.platform && !shown) parts.push(item.platform);
  if (item.description) parts.push(item.description);
  if (item.orderId) parts.push("#" + item.orderId);
  if (item.amount !== null && item.amount !== undefined) {
    parts.push(formatINR(item.amount));
  }
  if (parts.length) {
    const desc = addText(body, parts.join(" · "),
      Font.systemFont(11), COLORS.secondary);
    desc.lineLimit = 1;
  }
}

async function buildWidget(state) {
  const family = config.widgetFamily || "large";
  const isMedium = family === "medium";
  const widget = new ListWidget();
  widget.backgroundColor = COLORS.bg;
  widget.setPadding(14, 14, 12, 14);
  widget.url = CRM_URL;
  widget.refreshAfterDate = new Date(Date.now() + 15 * 60 * 1000);

  const data = state.data;

  // Header
  const header = widget.addStack();
  header.centerAlignContent();
  const logo = await loadLogo(API_BASE + "/icon-512.png", "rehanza");
  if (logo) {
    const img = header.addImage(logo);
    img.imageSize = new Size(22, 22);
    img.cornerRadius = 6;
    header.addSpacer(8);
  }
  const titleStack = header.addStack();
  titleStack.layoutVertically();
  addText(titleStack, "REHANZA", Font.boldSystemFont(15), COLORS.text);
  addText(titleStack, "Notification Centre", Font.systemFont(10), COLORS.gold);
  header.addSpacer();
  const bell = SFSymbol.named("bell.fill");
  if (bell) {
    bell.applyFont(Font.systemFont(15));
    const bellImg = header.addImage(bell.image);
    bellImg.imageSize = new Size(18, 18);
    bellImg.tintColor = COLORS.gold;
  }
  // No unread badge: CRM has no read/unread state.

  widget.addSpacer(12);

  if (!data) {
    addText(widget, state.needsSetup ? "Setup pending" : "Data nahi mila",
      Font.boldSystemFont(16), COLORS.text);
    widget.addSpacer(4);
    const msg = widget.addText(state.needsSetup
      ? "Scriptable app me ye script run karke widget token dalo."
      : "Internet ya CRM connection check karo. Widget dobara try karega.");
    msg.font = Font.systemFont(12);
    msg.textColor = COLORS.secondary;
    return widget;
  }

  const items = Array.isArray(data.notifications) ? data.notifications : [];
  const limit = isMedium ? 3 : 5;

  if (!items.length) {
    const empty = widget.addStack();
    empty.layoutVertically();
    empty.backgroundColor = COLORS.card;
    empty.cornerRadius = 14;
    empty.setPadding(16, 14, 16, 14);
    addText(empty, "No new notifications", Font.semiboldSystemFont(14), COLORS.text);
    empty.addSpacer(3);
    addText(empty, "Naya order ya alert aate hi yaha dikhega.",
      Font.systemFont(11), COLORS.secondary);
  } else {
    const visible = items.slice(0, limit);
    for (let i = 0; i < visible.length; i++) {
      await addNotificationCard(widget, visible[i]);
      if (i < visible.length - 1) widget.addSpacer(8);
    }
  }

  widget.addSpacer();
  const footer = widget.addStack();
  footer.centerAlignContent();
  addText(footer,
    (state.stale ? "Offline · stale · " : "Synced ") + istTimeLabel(state.fetchedAt),
    Font.systemFont(10), state.stale ? COLORS.red : COLORS.secondary);
  footer.addSpacer();
  addText(footer, "View All ›", Font.mediumSystemFont(10), COLORS.gold);

  return widget;
}

// ---------- main ----------

async function main() {
  const token = await getToken();
  let state;
  if (!token) {
    state = { data: null, stale: false, needsSetup: true, fetchedAt: Date.now() };
  } else {
    try {
      const data = await fetchNotifications(token);
      const fetchedAt = Date.now();
      writeCache({ data: data, fetchedAt: fetchedAt });
      state = { data: data, stale: false, fetchedAt: fetchedAt };
    } catch (e) {
      const cached = readCache();
      if (cached && cached.data) {
        state = { data: cached.data, stale: true, fetchedAt: cached.fetchedAt };
      } else {
        state = { data: null, stale: true, fetchedAt: Date.now() };
      }
    }
  }

  const widget = await buildWidget(state);
  if (config.runsInWidget) {
    Script.setWidget(widget);
  } else {
    await widget.presentLarge();
  }
  Script.complete();
}

await main();
