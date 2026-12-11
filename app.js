import { startFirestoreListeners } from "./firebase-init.js";
import { defaultListings, initListingsModule } from "./listings.js";
import { initEscrowModule } from "./escrow.js";
import { initAuthModule } from "./auth.js";

const ADMIN_PASSCODE = "2026";

const RATES = {
  USD: { symbol: "$", rate: 1 },
  PKR: { symbol: "Rs ", rate: 278 },
  EUR: { symbol: "€", rate: 0.92 }
};

const store = {
  commissionRate: 0.08,
  activeCategory: "ALL",
  listings: JSON.parse(localStorage.getItem("nv_listings")) || [...defaultListings],
  escrowDeals: JSON.parse(localStorage.getItem("nv_deals")) || [],
  savedIds: JSON.parse(localStorage.getItem("nv_saved")) || [],
  adminProfit: parseFloat(localStorage.getItem("nv_profit")) || 0,
  userProfile: JSON.parse(localStorage.getItem("nv_user")) || {
    name: "Trader_01",
    role: "Buyer",
    uid: ""
  },
  formatPrice(usd) {
    const curr = (document.getElementById("currencySelect") && document.getElementById("currencySelect").value) || "USD";
    const cfg = RATES[curr] || RATES.USD;
    const val = (parseFloat(usd) || 0) * cfg.rate;
    return curr === "PKR" ? cfg.symbol + Math.round(val).toLocaleString() : cfg.symbol + val.toFixed(0);
  },
  updateHeaderStats() {
    const profitEl = document.getElementById("adminProfitDisplay");
    const dealsEl = document.getElementById("dealCountBadge");
    const savedEl = document.getElementById("savedCountBadge");
    const userEl = document.getElementById("activeUserLabel");

    if (profitEl) profitEl.textContent = this.formatPrice(this.adminProfit);
    if (dealsEl) dealsEl.textContent = String((this.escrowDeals || []).length);
    if (savedEl) savedEl.textContent = String((this.savedIds || []).length);
    if (userEl) {
      userEl.textContent = `${this.userProfile.name} (${this.userProfile.role}) • Firestore Live`;
    }
  },
  saveLocal() {
    localStorage.setItem("nv_listings", JSON.stringify(this.listings));
    localStorage.setItem("nv_deals", JSON.stringify(this.escrowDeals));
    localStorage.setItem("nv_saved", JSON.stringify(this.savedIds));
    localStorage.setItem("nv_profit", String(this.adminProfit));
    localStorage.setItem("nv_user", JSON.stringify(this.userProfile));
    this.updateHeaderStats();
  }
};

window.saveUserProfile = function (e) {
  e.preventDefault();
  const rawName = (document.getElementById("profileNameInput").value || "").trim().slice(0, 28);
  const roleVal = document.getElementById("profileRoleSelect").value || "Buyer";

  if (!rawName) {
    window.showToast("Please enter a valid trader name");
    return;
  }

  if (roleVal.toLowerCase().includes("admin") && store.userProfile.role !== "Middleman Admin") {
    const enteredPin = window.prompt("Enter Middleman Admin PIN:");
    if (enteredPin !== ADMIN_PASSCODE) {
      window.showToast("Invalid Admin PIN! Role kept as " + store.userProfile.role);
      return;
    }
  }

  store.userProfile.name = rawName;
  store.userProfile.role = roleVal;
  store.saveLocal();
  window.closeModal("authModal");
  window.showToast(`Active: ${store.userProfile.name} [${store.userProfile.role}]`);
  if (document.getElementById("escrowListModal").classList.contains("show")) {
    window.renderEscrowDeals();
  }
  if (typeof window.renderListings === "function") {
    window.renderListings();
  }
};

window.resetLocalData = function () {
  localStorage.removeItem("nv_listings");
  localStorage.removeItem("nv_deals");
  localStorage.removeItem("nv_saved");
  localStorage.removeItem("nv_profit");
  localStorage.removeItem("nv_user");
  store.listings = [...defaultListings];
  store.escrowDeals = [];
  store.savedIds = [];
  store.adminProfit = 0;
  store.userProfile = { name: "Trader_01", role: "Buyer", uid: "" };
  store.saveLocal();
  window.renderListings();
  window.closeModal("adminModal");
  window.showToast("Local vault data reset!");
};

window.openModal = function (id) {
  if (id === "authModal") {
    document.getElementById("profileNameInput").value = store.userProfile.name;
    document.getElementById("profileRoleSelect").value = store.userProfile.role;
  }
  if (id === "escrowListModal") window.renderEscrowDeals();
  if (id === "adminModal") window.renderAdminStats();
  const modal = document.getElementById(id);
  if (modal) modal.classList.add("show");
};

window.closeModal = function (id) {
  const modal = document.getElementById(id);
  if (modal) modal.classList.remove("show");
};

window.scrollToTop = function () {
  window.scrollTo({ top: 0, behavior: "smooth" });
};

window.showToast = function (msg) {
  const t = document.getElementById("toast");
  if (!t) return;
  t.textContent = msg;
  t.style.display = "block";
  clearTimeout(window.__toastTimer);
  window.__toastTimer = setTimeout(() => { t.style.display = "none"; }, 2700);
};

// Initialize Modules
initListingsModule(store);
initEscrowModule(store);
initAuthModule(store);
window.renderListings();

// Start Live Firestore Listeners
startFirestoreListeners({
  onListings: (cloudItems) => {
    if (Array.isArray(cloudItems)) {
      store.listings = cloudItems.length > 0 ? cloudItems : [...defaultListings];
      store.saveLocal();
      window.renderListings();
    }
  },
  onDeals: (cloudDeals) => {
    if (Array.isArray(cloudDeals)) {
      store.escrowDeals = cloudDeals;
      store.saveLocal();
      if (document.getElementById("escrowListModal").classList.contains("show")) {
        window.renderEscrowDeals();
      }
    }
  },
  onProfit: (cloudProfit) => {
    store.adminProfit = Number(cloudProfit) || 0;
    store.saveLocal();
  }
});

// ==========================================
// IN-APP DEBUG CONSOLE VIEWER (Testing Helper)
// ==========================================
(function initDebugConsoleViewer() {
  const logs = [];
  const MAX_LOGS = 80;

  function formatArg(arg) {
    if (arg instanceof Error) return `${arg.name}: ${arg.message}`;
    if (typeof arg === "object" && arg !== null) {
      try {
        return JSON.stringify(arg);
      } catch (_) {
        return String(arg);
      }
    }
    return String(arg);
  }

  function pushLog(type, args) {
    const time = new Date().toLocaleTimeString([], { hour12: false });
    const text = Array.from(args).map(formatArg).join(" ");
    logs.push({ time, type, text });
    if (logs.length > MAX_LOGS) logs.shift();
    renderLogs();
  }

  const origLog = console.log.bind(console);
  const origWarn = console.warn.bind(console);
  const origError = console.error.bind(console);

  console.log = (...args) => {
    origLog(...args);
    pushLog("log", args);
  };
  console.warn = (...args) => {
    origWarn(...args);
    pushLog("warn", args);
  };
  console.error = (...args) => {
    origError(...args);
    pushLog("error", args);
  };

  window.addEventListener("error", (ev) => {
    pushLog("error", [ev.message || "Runtime Error", ev.filename ? `@ ${ev.filename}:${ev.lineno}` : ""]);
  });

  window.addEventListener("unhandledrejection", (ev) => {
    pushLog("error", ["Unhandled Promise:", ev.reason || "Promise rejected"]);
  });

  const btn = document.createElement("button");
  btn.id = "debugConsoleBtn";
  btn.type = "button";
  btn.textContent = "Console";
  btn.style.cssText = [
    "position:fixed",
    "right:12px",
    "bottom:82px",
    "z-index:180",
    "background:#171e30",
    "color:#00f5ff",
    "border:1px solid rgba(0,245,255,0.45)",
    "border-radius:999px",
    "padding:6px 12px",
    "font-size:11px",
    "font-weight:800",
    "cursor:pointer",
    "box-shadow:0 4px 14px rgba(0,0,0,0.45)"
  ].join(";");

  const panel = document.createElement("div");
  panel.id = "debugConsolePanel";
  panel.style.cssText = [
    "position:fixed",
    "left:50%",
    "transform:translateX(-50%)",
    "bottom:124px",
    "width:92%",
    "max-width:516px",
    "max-height:240px",
    "background:#090c14",
    "border:1px solid rgba(0,245,255,0.45)",
    "border-radius:14px",
    "z-index:185",
    "display:none",
    "flex-direction:column",
    "overflow:hidden",
    "box-shadow:0 12px 30px rgba(0,0,0,0.75)"
  ].join(";");

  panel.innerHTML = `
    <div style="display:flex;justify-content:space-between;align-items:center;padding:8px 12px;background:#101522;border-bottom:1px solid rgba(255,255,255,0.08);font-size:12px;font-weight:800;">
      <span style="color:#00f5ff;">Live App Console</span>
      <div style="display:flex;gap:8px;">
        <button id="clearDebugLogsBtn" type="button" style="background:#171e30;color:#ffab00;border:1px solid rgba(255,171,0,0.4);border-radius:7px;padding:3px 9px;font-size:11px;font-weight:700;cursor:pointer;">Clear</button>
        <button id="closeDebugLogsBtn" type="button" style="background:#171e30;color:#ff4d6d;border:1px solid rgba(255,77,109,0.4);border-radius:7px;padding:3px 9px;font-size:11px;font-weight:700;cursor:pointer;">Close</button>
      </div>
    </div>
    <div id="debugConsoleBody" style="padding:8px 10px;overflow-y:auto;font-family:monospace;font-size:11px;line-height:1.45;display:flex;flex-direction:column;gap:5px;"></div>
  `;

  function renderLogs() {
    const body = document.getElementById("debugConsoleBody");
    if (!body) return;
    if (!logs.length) {
      body.innerHTML = `<div style="color:#93a1bd;">No console logs yet.</div>`;
      return;
    }
    const colorMap = {
      log: "#f4f7ff",
      warn: "#ffab00",
      error: "#ff4d6d"
    };
    body.innerHTML = logs
      .map((entry) => {
        const safeText = entry.text
          .replace(/&/g, "&amp;")
          .replace(/</g, "&lt;")
          .replace(/>/g, "&gt;");
        return `<div style="color:${colorMap[entry.type] || "#f4f7ff"};border-bottom:1px dashed rgba(255,255,255,0.06);padding-bottom:3px;word-break:break-word;">
          <span style="color:#93a1bd;">[${entry.time}]</span> <strong>${entry.type.toUpperCase()}:</strong> ${safeText}
        </div>`;
      })
      .join("");
    body.scrollTop = body.scrollHeight;
  }

  btn.addEventListener("click", () => {
    const isOpen = panel.style.display === "flex";
    panel.style.display = isOpen ? "none" : "flex";
    if (!isOpen) renderLogs();
  });

  document.addEventListener("click", (e) => {
    if (e.target && e.target.id === "clearDebugLogsBtn") {
      logs.length = 0;
      renderLogs();
    }
    if (e.target && e.target.id === "closeDebugLogsBtn") {
      panel.style.display = "none";
    }
  });

  document.body.appendChild(btn);
  document.body.appendChild(panel);
  renderLogs();
})();
  
