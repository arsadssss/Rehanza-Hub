// REHANZA Live Orders Dashboard — iPhone Scriptable widget
// Large size recommended (medium also supported).
// Data: GET https://rehanza-hub.vercel.app/api/widgets/orders
// Token: stored in Scriptable Keychain, never in this file.

const API_BASE = "https://rehanza-hub.vercel.app";
const TOKEN_KEY = "rehanza-widget-token";
const CACHE_FILE = "rehanza-orders-cache.json";
const CRM_URL = "https://rehanza-hub.vercel.app";

const COLORS = {
  bg: new Color("#101C2B"),
  card: new Color("#1E2C3D"),
  gold: new Color("#E4BD72"),
  text: new Color("#FFFFFF"),
  secondary: new Color("#94A3B8"),
  green: new Color("#6CCE9E"),
  red: new Color("#FF648B"),
};

const PLATFORMS = [
  { key: "amazon", name: "Amazon", accent: "#FF9900", logo: API_BASE + "/images/platforms/amazon.svg" },
  { key: "flipkart", name: "Flipkart", accent: "#74AAFF", logo: API_BASE + "/images/platforms/flipkart.svg" },
  { key: "meesho", name: "Meesho", accent: "#F38BC9", logo: API_BASE + "/images/platforms/meesho.svg" },
  { key: "myntra", name: "Myntra", accent: "#FF648B", logo: API_BASE + "/images/platforms/myntra.svg" },
  { key: "website", name: "REHANZA Website", accent: "#6CCE9E", logo: API_BASE + "/icon-512.png" },
];

// ---------- helpers ----------

function formatINR(amount) {
  if (amount === null || amount === undefined) return "–";
  const rounded = Math.round(Number(amount));
  const sign = rounded < 0 ? "-" : "";
  let digits = String(Math.abs(rounded));
  // Indian grouping: last 3 digits, then pairs.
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

async function fetchOrders(token) {
  const req = new Request(API_BASE + "/api/widgets/orders");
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
  addText(titleStack, "Live Orders", Font.systemFont(10), COLORS.gold);
  header.addSpacer();
  const dot = header.addText("●");
  dot.font = Font.systemFont(9);
  dot.textColor = state.stale ? COLORS.red : COLORS.green;
  header.addSpacer(4);
  addText(header, state.stale ? "Offline" : "Live", Font.mediumSystemFont(10),
    state.stale ? COLORS.red : COLORS.green);

  widget.addSpacer(isMedium ? 8 : 12);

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

  // Summary
  const summary = widget.addStack();
  summary.centerAlignContent();
  const ordersStack = summary.addStack();
  ordersStack.layoutVertically();
  addText(ordersStack, String(data.totalOrders), Font.boldSystemFont(isMedium ? 26 : 34), COLORS.text);
  addText(ordersStack, "Today's Orders", Font.systemFont(10), COLORS.secondary);
  summary.addSpacer();
  const salesStack = summary.addStack();
  salesStack.layoutVertically();
  const salesText = addText(salesStack, formatINR(data.totalSales),
    Font.boldSystemFont(isMedium ? 20 : 26), COLORS.gold);
  salesText.rightAlignText();
  const salesLabel = addText(salesStack, "Today's Sales", Font.systemFont(10), COLORS.secondary);
  salesLabel.rightAlignText();

  widget.addSpacer(isMedium ? 8 : 12);

  // Platform grid 2 x 3
  const cells = PLATFORMS.map((p) => {
    const entry = (data.platforms && data.platforms[p.key]) || {};
    return {
      name: p.name,
      accent: p.accent,
      logo: p.logo,
      logoName: p.key,
      value: entry.orders === null || entry.orders === undefined ? "–" : String(entry.orders),
    };
  });
  cells.push({
    name: "Pending Dispatch",
    accent: "#E4BD72",
    logo: null,
    logoName: "pending",
    value: String(data.pendingDispatch ?? "–"),
    symbol: "shippingbox.fill",
  });

  for (let row = 0; row < 3; row++) {
    const rowStack = widget.addStack();
    for (let col = 0; col < 2; col++) {
      const cell = cells[row * 2 + col];
      const card = rowStack.addStack();
      card.layoutVertically();
      card.backgroundColor = COLORS.card;
      card.cornerRadius = 14;
      card.setPadding(8, 10, 8, 10);

      const top = card.addStack();
      top.centerAlignContent();
      let shown = false;
      if (cell.symbol) {
        const sym = SFSymbol.named(cell.symbol);
        if (sym) {
          sym.applyFont(Font.systemFont(13));
          const img = top.addImage(sym.image);
          img.imageSize = new Size(16, 16);
          img.tintColor = new Color(cell.accent);
          shown = true;
        }
      } else if (cell.logo) {
        const img = await loadLogo(cell.logo, cell.logoName);
        if (img) {
          const view = top.addImage(img);
          view.imageSize = new Size(16, 16);
          view.cornerRadius = 4;
          shown = true;
        }
      }
      if (shown) top.addSpacer(5);
      addText(top, cell.name, Font.mediumSystemFont(10), new Color(cell.accent));

      card.addSpacer(2);
      addText(card, cell.value, Font.boldSystemFont(isMedium ? 18 : 22), COLORS.text);

      if (col === 0) rowStack.addSpacer(8);
    }
    if (row < 2) widget.addSpacer(8);
  }

  if (!isMedium) {
    widget.addSpacer(10);
    const footer = widget.addStack();
    footer.centerAlignContent();
    addText(footer,
      (state.stale ? "Offline · stale · " : "Synced ") + istTimeLabel(state.fetchedAt),
      Font.systemFont(10), COLORS.secondary);
    footer.addSpacer();
    addText(footer, "Open CRM ›", Font.mediumSystemFont(10), COLORS.gold);
  }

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
      const data = await fetchOrders(token);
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
