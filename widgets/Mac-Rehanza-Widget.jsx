// REHANZA Live Dashboard — Mac Uebersicht widget
// Data: wahi CRM API jo iPhone Scriptable widgets use karte hain —
//   GET https://rehanza-hub.vercel.app/api/widgets/orders
//   GET https://rehanza-hub.vercel.app/api/widgets/notifications
// Setup: neeche TOKEN me apna CRM widget token paste karo (wahi jo
// iPhone Scriptable me dala tha). Token sirf is file me rahega, Mac par.
// File ko ~/Library/Application Support/Übersicht/widgets/ me rakho.

const TOKEN = "PASTE_TOKEN_HERE";

const API_BASE = "https://rehanza-hub.vercel.app";

const PLATFORMS = [
  { key: "amazon", name: "Amazon", accent: "#FF9900", logo: API_BASE + "/images/platforms/amazon.svg" },
  { key: "flipkart", name: "Flipkart", accent: "#74AAFF", logo: API_BASE + "/images/platforms/flipkart.svg" },
  { key: "meesho", name: "Meesho", accent: "#F38BC9", logo: API_BASE + "/images/platforms/meesho.svg" },
  { key: "myntra", name: "Myntra", accent: "#FF648B", logo: API_BASE + "/images/platforms/myntra.svg" },
  { key: "website", name: "Website", accent: "#6CCE9E", logo: API_BASE + "/icon-512.png" },
];

const SEVERITY_COLORS = {
  success: "#6CCE9E",
  info: "#74AAFF",
  warning: "#E4BD72",
  danger: "#FF648B",
  error: "#FF648B",
};

// Dono API ek saath curl se. Ek fail ho to {} aayega, widget crash nahi hoga.
const curlFor = (path) =>
  `curl -s -m 15 -H "Authorization: Bearer ${TOKEN}" -H "Accept: application/json" "${API_BASE}${path}" || echo '{}'`;

export const command =
  TOKEN === "PASTE_TOKEN_HERE"
    ? `echo '{"setup":true}'`
    : `printf '{"orders":%s,"notifications":%s}' "$(${curlFor("/api/widgets/orders")})" "$(${curlFor("/api/widgets/notifications")})"`;

// Har 15 minute refresh.
export const refreshFrequency = 900000;

export const initialState = {
  setup: TOKEN === "PASTE_TOKEN_HERE",
  orders: null,
  notifications: null,
  stale: false,
  tokenInvalid: false,
  fetchedAt: null,
};

export const updateState = (event, previousState) => {
  if (event.error) {
    // Network/command fail — purana data dikhate raho, Offline mark karo.
    return { ...previousState, stale: true };
  }
  let parsed = null;
  try {
    parsed = JSON.parse(event.output);
  } catch (e) {
    return { ...previousState, stale: true };
  }
  if (!parsed || parsed.setup) {
    return { ...previousState, setup: true };
  }
  const orders = parsed.orders && parsed.orders.success === true ? parsed.orders : null;
  const notifications =
    parsed.notifications && parsed.notifications.success === true ? parsed.notifications : null;

  if (!orders && !notifications) {
    // Dono fail — token galat ho sakta hai ya CRM band hai.
    // Purana data hai to wahi dikhao (stale), nahi to Token invalid/Offline.
    if (previousState.orders || previousState.notifications) {
      return { ...previousState, stale: true };
    }
    return { ...previousState, stale: true, tokenInvalid: true };
  }
  return {
    setup: false,
    orders: orders || previousState.orders,
    notifications: notifications || previousState.notifications,
    stale: !orders || !notifications,
    tokenInvalid: false,
    fetchedAt: Date.now(),
  };
};

const formatINR = (amount) => {
  if (amount === null || amount === undefined) return "–";
  return "₹" + Math.round(Number(amount)).toLocaleString("en-IN");
};

const timeLabel = (ts) => {
  if (!ts) return "";
  return new Date(ts).toLocaleTimeString("en-IN", {
    hour: "numeric",
    minute: "2-digit",
    hour12: true,
    timeZone: "Asia/Kolkata",
  }).toUpperCase() + " IST";
};

const relativeTime = (iso) => {
  if (!iso) return "";
  const diff = Date.now() - new Date(iso).getTime();
  if (isNaN(diff)) return "";
  const mins = Math.floor(diff / 60000);
  if (mins < 1) return "now";
  if (mins < 60) return mins + "m ago";
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return hrs + "h ago";
  return Math.floor(hrs / 24) + "d ago";
};

export const render = (state) => {
  if (state.setup) {
    return (
      <div className="panel">
        <div className="header">
          <img className="brand-logo" src={API_BASE + "/icon-512.png"} />
          <span className="brand">REHANZA</span>
        </div>
        <div className="setup-title">Token dalo</div>
        <div className="setup-text">
          Mac-Rehanza-Widget.jsx file kholo aur upar TOKEN = "PASTE_TOKEN_HERE"
          ki jagah apna CRM widget token paste karke save karo. Widget khud
          refresh ho jayega.
        </div>
      </div>
    );
  }

  const data = state.orders;
  const website = data && data.platforms ? data.platforms.website : null;
  const partial = !!data && (!website || website.available === false || website.orders == null);
  const status = state.tokenInvalid && !data
    ? { label: "Token invalid", color: "#FF648B" }
    : !data
      ? { label: "Offline", color: "#FF648B" }
      : state.stale
        ? { label: "Offline · stale", color: "#F5B544" }
        : partial
          ? { label: "Partial", color: "#F5B544" }
          : { label: "Live", color: "#6CCE9E" };

  const cells = PLATFORMS.map((p) => {
    const entry = (data && data.platforms && data.platforms[p.key]) || {};
    return {
      ...p,
      value: entry.orders === null || entry.orders === undefined ? "–" : String(entry.orders),
    };
  });
  cells.push({
    key: "pending",
    name: "Dispatch Today",
    accent: "#E4BD72",
    logo: null,
    value:
      !data || data.pendingDispatch === null || data.pendingDispatch === undefined
        ? "–"
        : String(data.pendingDispatch),
  });

  const items =
    state.notifications && Array.isArray(state.notifications.notifications)
      ? state.notifications.notifications.slice(0, 4)
      : [];

  return (
    <div className="panel">
      <div className="header">
        <img className="brand-logo" src={API_BASE + "/icon-512.png"} />
        <span className="brand">REHANZA</span>
        <span className="pill" style={{ borderColor: status.color, color: status.color }}>
          <span className="dot" style={{ background: status.color }} />
          {status.label}
        </span>
      </div>

      {!data ? (
        <div className="setup-text">
          {state.tokenInvalid
            ? "Token invalid — file me sahi CRM widget token dalo."
            : "Data nahi mila — internet ya CRM connection check karo. Widget dobara try karega."}
        </div>
      ) : (
        <div>
          <div className="summary">
            <div>
              <div className="label">TOTAL PENDING</div>
              <div className="big">{data.totalPending ?? data.totalOrders}</div>
            </div>
            <div className="divider" />
            <div>
              <div className="label">PENDING SALES</div>
              <div className="sales">{formatINR(data.pendingSales ?? data.totalSales)}</div>
            </div>
          </div>
          {partial && (
            <div className="partial">Website data unavailable — total me website shamil nahi</div>
          )}
          <div className="grid">
            {cells.map((cell) => (
              <div
                key={cell.key}
                className="card"
                style={{
                  borderColor: cell.accent,
                  borderWidth: cell.key === "pending" ? 2 : 1.5,
                }}
              >
                {cell.logo ? (
                  <img className="logo" src={cell.logo} />
                ) : (
                  <span className="pending-icon">▣</span>
                )}
                <span className="card-name">{cell.name}</span>
                <span
                  className="card-count"
                  style={{ color: cell.key === "pending" ? "#E4BD72" : "#FFFFFF" }}
                >
                  {cell.value}
                </span>
              </div>
            ))}
          </div>
        </div>
      )}

      {items.length > 0 && (
        <div className="notifs">
          <div className="notif-heading">Notifications</div>
          {items.map((item, i) => (
            <div key={i} className="notif">
              <span
                className="bar"
                style={{ background: SEVERITY_COLORS[item.severity] || "#74AAFF" }}
              />
              <div className="notif-body">
                <div className="notif-row">
                  <span className="notif-title">{item.title || "Notification"}</span>
                  {item.amount !== null && item.amount !== undefined && (
                    <span className="notif-amount">{formatINR(item.amount)}</span>
                  )}
                  <span className="notif-time">{relativeTime(item.createdAt)}</span>
                </div>
                {(item.platform || item.description) && (
                  <div className="notif-desc">
                    {[item.platform, item.description].filter(Boolean).join(" · ")}
                  </div>
                )}
              </div>
            </div>
          ))}
        </div>
      )}

      <div className="footer">
        <span style={{ color: state.stale ? "#F5B544" : "#94A3B8" }}>
          {(state.stale ? "Offline · stale · " : "Synced ") + timeLabel(state.fetchedAt)}
        </span>
        <span className="open-crm">Open CRM ›</span>
      </div>
    </div>
  );
};

export const className = `
  top: 24px;
  left: 24px;
  width: 380px;
  font-family: -apple-system, "SF Pro Display", Helvetica, Arial, sans-serif;
  color: #FFFFFF;
  -webkit-font-smoothing: antialiased;

  .panel {
    background: linear-gradient(135deg, #16283F 0%, #101C2B 55%, #0B1420 100%);
    border: 1px solid rgba(228, 189, 114, 0.25);
    border-radius: 24px;
    padding: 18px;
    box-shadow: 0 18px 44px rgba(0, 0, 0, 0.45);
  }
  .header { display: flex; align-items: center; }
  .brand-logo { width: 28px; height: 28px; border-radius: 8px; }
  .brand { font-size: 19px; font-weight: 700; letter-spacing: 0.6px; margin-left: 9px; flex: 1; }
  .pill {
    display: flex; align-items: center; gap: 5px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid; border-radius: 99px;
    padding: 3px 10px; font-size: 11px; font-weight: 600;
  }
  .dot { width: 7px; height: 7px; border-radius: 99px; display: inline-block; }

  .setup-title { font-size: 20px; font-weight: 700; margin-top: 16px; color: #E4BD72; }
  .setup-text { font-size: 13px; line-height: 1.55; color: #CBD5E1; margin-top: 8px; }

  .summary { display: flex; align-items: flex-end; margin-top: 14px; }
  .label { font-size: 11px; font-weight: 600; letter-spacing: 0.8px; color: #94A3B8; }
  .big { font-size: 52px; font-weight: 800; line-height: 1.05; }
  .divider { width: 1px; height: 62px; background: #2A3D55; margin: 0 16px; }
  .sales { font-size: 40px; font-weight: 800; line-height: 1.15; color: #E4BD72; }
  .partial { font-size: 11px; color: #F5B544; margin-top: 4px; }

  .grid {
    display: grid; grid-template-columns: 1fr 1fr; gap: 10px; margin-top: 14px;
  }
  .card {
    display: flex; align-items: center; gap: 9px;
    background: rgba(255, 255, 255, 0.06);
    border-style: solid; border-radius: 18px;
    padding: 12px 14px; min-height: 52px; box-sizing: border-box;
  }
  .logo { width: 24px; height: 24px; border-radius: 6px; }
  .pending-icon { font-size: 22px; color: #E4BD72; line-height: 1; }
  .card-name { font-size: 13px; font-weight: 600; flex: 1; }
  .card-count { font-size: 34px; font-weight: 800; line-height: 1; }

  .notifs { margin-top: 16px; }
  .notif-heading {
    font-size: 12px; font-weight: 700; letter-spacing: 0.8px;
    color: #94A3B8; text-transform: uppercase; margin-bottom: 8px;
  }
  .notif {
    display: flex; gap: 10px;
    background: rgba(255, 255, 255, 0.06);
    border: 1px solid rgba(255, 255, 255, 0.10);
    border-radius: 14px; padding: 10px 12px; margin-bottom: 8px;
  }
  .bar { width: 4px; border-radius: 99px; flex-shrink: 0; }
  .notif-body { flex: 1; min-width: 0; }
  .notif-row { display: flex; align-items: baseline; gap: 8px; }
  .notif-title {
    font-size: 14px; font-weight: 700; flex: 1;
    white-space: nowrap; overflow: hidden; text-overflow: ellipsis;
  }
  .notif-amount { font-size: 14px; font-weight: 700; color: #E4BD72; }
  .notif-time { font-size: 11px; color: #94A3B8; }
  .notif-desc {
    font-size: 12px; color: #CBD5E1; margin-top: 2px; line-height: 1.4;
    display: -webkit-box; -webkit-line-clamp: 2; -webkit-box-orient: vertical; overflow: hidden;
  }

  .footer {
    display: flex; justify-content: space-between;
    font-size: 11px; margin-top: 12px;
  }
  .open-crm { color: #E4BD72; font-weight: 600; }
`;
