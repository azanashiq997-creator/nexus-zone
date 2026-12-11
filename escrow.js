import { saveDealCloud, saveProfitCloud } from "./firebase-init.js";

function escapeHtml(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;");
}

function normalizeDealPayload(store, deal) {
  const buyerName = String((deal && deal.buyer) || (store.userProfile && store.userProfile.name) || "Trader_01").trim() || "Trader_01";
  const sellerName = String((deal && deal.seller) || "Verified Seller").trim() || "Verified Seller";
  const platformName = String((deal && deal.platform) || "Account").trim() || "Account";
  const dealId = String((deal && deal.dealId) || ("NV-ESC-" + Math.floor(1000 + Math.random() * 9000))).trim();
  const titleText = String((deal && deal.title) || `${platformName} ${dealId}`).trim() || `${platformName} ${dealId}`;
  const priceUSD = Number(deal && deal.priceUSD) || 0;
  const commissionUSD = Number.isFinite(Number(deal && deal.commissionUSD))
    ? +Number(deal.commissionUSD).toFixed(2)
    : +(priceUSD * (Number(store.commissionRate) || 0.08)).toFixed(2);
  const stepVal = [1, 2, 3].includes(Number(deal && deal.step)) ? Number(deal.step) : 1;
  const messagesArr = Array.isArray(deal && deal.messages)
    ? deal.messages.map(m => ({
        sender: String((m && m.sender) || "Nexus Escrow"),
        role: String((m && m.role) || "System"),
        text: String((m && m.text) || "")
      }))
    : [];

  return {
    dealId,
    listingId: String((deal && deal.listingId) || "NV-ITEM"),
    title: titleText,
    platform: platformName,
    seller: sellerName,
    buyer: buyerName,
    paymentRef: String((deal && deal.paymentRef) || "Pending Reference"),
    priceUSD,
    commissionUSD,
    step: stepVal,
    disputed: Boolean(deal && deal.disputed),
    createdAt: Number(deal && deal.createdAt) || Date.now(),
    messages: messagesArr
  };
}

export async function openEscrowWithAccount(store, item, refNote = "") {
  if (!item || !item.id) return;

  const existingActiveDeal = (store.escrowDeals || []).find(
    d => d.listingId === item.id && Number(d.step) < 3
  );
  if (existingActiveDeal) {
    window.closeModal("detailsModal");
    window.showToast(`Active deal ${existingActiveDeal.dealId} already exists for this ID`);
    window.renderEscrowDeals();
    window.openModal("escrowListModal");
    return;
  }

  const dealId = "NV-ESC-" + Math.floor(1000 + Math.random() * 9000);
  const priceUSD = Number(item.priceUSD) || 0;
  const commissionUSD = +(priceUSD * (Number(store.commissionRate) || 0.08)).toFixed(2);
  const cleanRef = String(refNote || "").trim().slice(0, 120);
  const buyerName = String((store.userProfile && store.userProfile.name) || "Trader_01").trim() || "Trader_01";
  const sellerName = String(item.seller || item.ownerName || "Verified Seller").trim() || "Verified Seller";
  const safeTitle = String(item.title || `${item.platform || "Account"} ${item.id}`).trim();
  const safePlatform = String(item.platform || "Account").trim();

  const newDeal = normalizeDealPayload(store, {
    dealId,
    listingId: String(item.id),
    title: safeTitle,
    platform: safePlatform,
    seller: sellerName,
    buyer: buyerName,
    paymentRef: cleanRef || "Pending Reference",
    priceUSD,
    commissionUSD,
    step: 1,
    disputed: false,
    createdAt: Date.now(),
    messages: [
      {
        sender: "Nexus Escrow",
        role: "System",
        text: `${buyerName} locked ${store.formatPrice(priceUSD)} in Escrow for ${dealId}${cleanRef ? ` | ${cleanRef}` : ""}. Share account details for middleman verification.`
      }
    ]
  });

  store.escrowDeals.unshift(newDeal);
  store.saveLocal();
  try {
    await saveDealCloud(newDeal);
  } catch (err) {
    console.warn("Cloud deal save warning:", err);
  }

  window.closeModal("detailsModal");
  window.showToast(`Escrow Deal ${dealId} Locked!`);
  window.renderEscrowDeals();
  window.openModal("escrowListModal");
}

export function initEscrowModule(store) {
  function isAdminRole() {
    const role = (store.userProfile && store.userProfile.role) || "";
    return role.toLowerCase().includes("admin");
  }

  window.advanceEscrowStep = async function (dealId) {
    const idx = store.escrowDeals.findIndex(d => d.dealId === dealId);
    if (idx === -1) return;
    const deal = normalizeDealPayload(store, store.escrowDeals[idx]);
    if (deal.step >= 3) return;

    if (deal.disputed) {
      window.showToast("Unlock dispute before advancing deal");
      return;
    }

    if (deal.step === 1 && !isAdminRole()) {
      window.showToast("Only Middleman Admin can mark Step 2 verified");
      return;
    }

    deal.step += 1;
    if (deal.step === 2) {
      deal.messages.push({
        sender: String((store.userProfile && store.userProfile.name) || "Admin"),
        role: "Middleman Admin",
        text: "Account credentials & stats verified clean. Buyer may inspect access and update security details."
      });
      window.showToast("Step 2: Credentials Verified!");
    } else if (deal.step === 3) {
      deal.messages.push({
        sender: String((store.userProfile && store.userProfile.name) || "Admin"),
        role: String((store.userProfile && store.userProfile.role) || "Middleman Admin"),
        text: `Handover confirmed! Escrow released payout to ${deal.seller}. Platform commission ${store.formatPrice(deal.commissionUSD)} recorded.`
      });
      const updatedProfit = +(Number(store.adminProfit || 0) + Number(deal.commissionUSD || 0)).toFixed(2);
      store.adminProfit = updatedProfit;
      store.saveLocal();
      try {
        await saveProfitCloud(updatedProfit);
      } catch (err) {
        console.warn("Cloud profit sync warning:", err);
      }
      window.showToast(`Deal Completed! +${store.formatPrice(deal.commissionUSD)} Profit`);
    }

    store.escrowDeals[idx] = deal;
    store.saveLocal();
    try {
      await saveDealCloud(deal);
    } catch (err) {
      console.warn("Cloud deal update warning:", err);
    }
    window.renderEscrowDeals();
  };

  window.toggleDispute = async function (dealId) {
    const idx = store.escrowDeals.findIndex(d => d.dealId === dealId);
    if (idx === -1) return;
    const deal = normalizeDealPayload(store, store.escrowDeals[idx]);
    if (deal.step === 3) return;

    if (deal.disputed && !isAdminRole()) {
      window.showToast("Only Middleman Admin can unlock a disputed deal");
      return;
    }

    deal.disputed = !deal.disputed;
    deal.messages.push({
      sender: String((store.userProfile && store.userProfile.name) || "User"),
      role: String((store.userProfile && store.userProfile.role) || "Buyer"),
      text: deal.disputed
        ? "DISPUTE LOCK ACTIVATED: Funds frozen pending middleman proof review."
        : "Dispute resolved & unlocked by Middleman Admin. Deal can continue."
    });

    store.escrowDeals[idx] = deal;
    store.saveLocal();
    try {
      await saveDealCloud(deal);
    } catch (err) {
      console.warn("Cloud dispute sync warning:", err);
    }
    window.showToast(deal.disputed ? "Deal Locked in Dispute!" : "Dispute Cleared");
    window.renderEscrowDeals();
  };

  window.sendDealMessage = async function (e, dealId) {
    e.preventDefault();
    const input = document.getElementById(`chatInput-${dealId}`);
    const text = ((input && input.value) || "").trim();
    if (!text) return;

    const idx = store.escrowDeals.findIndex(d => d.dealId === dealId);
    if (idx === -1) return;
    const deal = normalizeDealPayload(store, store.escrowDeals[idx]);

    deal.messages.push({
      sender: String((store.userProfile && store.userProfile.name) || "Trader_01"),
      role: String((store.userProfile && store.userProfile.role) || "Buyer"),
      text: text.slice(0, 500)
    });

    store.escrowDeals[idx] = deal;
    input.value = "";
    store.saveLocal();
    try {
      await saveDealCloud(deal);
    } catch (err) {
      console.warn("Cloud chat sync warning:", err);
    }
    window.renderEscrowDeals();
  };

  window.renderEscrowDeals = function () {
    const container = document.getElementById("escrowDealsContainer");
    if (!container) return;

    if (!store.escrowDeals.length) {
      container.innerHTML = `<p style="text-align:center;color:#93a1bd;padding:20px 0;">No active escrow deals. Select any account and lock payment in escrow to test.</p>`;
      return;
    }

    container.innerHTML = store.escrowDeals.map(rawDeal => {
      const d = normalizeDealPayload(store, rawDeal);
      const stepLabel = d.step === 1 ? "Verify Credentials →" : "Release Funds →";
      return `
        <div class="deal-card ${d.disputed ? "disputed" : ""}">
          <div style="display:flex;justify-content:space-between;font-size:12px;margin-bottom:4px;">
            <strong style="color:#00f5ff;">${escapeHtml(d.dealId)} (${escapeHtml(d.platform)})</strong>
            <span>Total: ${store.formatPrice(d.priceUSD)} | Fee: <strong style="color:#00e676;">${store.formatPrice(d.commissionUSD)}</strong></span>
          </div>
          <div style="font-size:13px;font-weight:700;margin-bottom:4px;">${escapeHtml(d.title)}</div>
          <div style="font-size:11px;color:#93a1bd;">
            Buyer: <strong>${escapeHtml(d.buyer)}</strong> • Seller: <strong>${escapeHtml(d.seller)}</strong>
            ${d.paymentRef ? ` • Ref: <strong>${escapeHtml(d.paymentRef)}</strong>` : ""}
            ${d.disputed ? ' • <strong style="color:#ff4d6d;">DISPUTE LOCKED</strong>' : ""}
          </div>

          <div class="stepper">
            <div class="step ${d.step >= 1 ? "done" : ""}">1. Locked</div>
            <div class="step ${d.step >= 2 ? "done" : ""}">2. Verified</div>
            <div class="step ${d.step >= 3 ? "done" : ""}">3. Released</div>
          </div>

          ${d.step < 3
            ? `<div style="display:flex;gap:8px;margin-bottom:10px;">
                <button class="primary-btn" style="flex:1;" ${d.disputed ? "disabled" : ""} onclick="advanceEscrowStep('${escapeHtml(d.dealId)}')">
                  ${stepLabel}
                </button>
                <button class="danger-btn" onclick="toggleDispute('${escapeHtml(d.dealId)}')">
                  ${d.disputed ? "Unlock" : "Dispute"}
                </button>
               </div>`
            : `<div style="text-align:center;color:#00e676;font-size:12px;font-weight:800;margin-bottom:10px;">
                <i class="fa-solid fa-circle-check"></i> Completed & Payout Released
               </div>`
          }

          <div style="background:#0a0d14;border:1px solid #222c44;border-radius:11px;padding:8px;">
            <div style="font-size:11px;color:#00f5ff;font-weight:700;margin-bottom:6px;">
              <i class="fa-solid fa-comments"></i> Live Deal Room (${escapeHtml(store.userProfile.name)} • ${escapeHtml(store.userProfile.role)})
            </div>
            <div style="max-height:115px;overflow-y:auto;display:flex;flex-direction:column;gap:6px;margin-bottom:8px;">
              ${(d.messages || []).map(m => `
                <div style="background:#141b2c;padding:6px 8px;border-radius:8px;font-size:11.5px;">
                  <strong style="color:#00e676;">${escapeHtml(m.sender)}</strong> <span style="color:#93a1bd;font-size:10px;">[${escapeHtml(m.role)}]</span>:
                  <div style="color:#eef2ff;margin-top:2px;">${escapeHtml(m.text)}</div>
                </div>
              `).join("")}
            </div>
            <form onsubmit="sendDealMessage(event, '${escapeHtml(d.dealId)}')" style="display:flex;gap:6px;">
              <input id="chatInput-${escapeHtml(d.dealId)}" type="text" placeholder="Message buyer, seller, or middleman..." style="flex:1;background:#141b2c;border:1px solid #293552;color:#fff;padding:7px 10px;border-radius:8px;font-size:12px;outline:none;" />
              <button type="submit" class="primary-btn" style="padding:7px 12px;"><i class="fa-solid fa-paper-plane"></i></button>
            </form>
          </div>
        </div>
      `;
    }).join("");
  };

  window.buyTopup = async function (packName, priceUSD) {
    const margin = +(Number(priceUSD || 0) * 0.12).toFixed(2);
    store.adminProfit = +(Number(store.adminProfit || 0) + margin).toFixed(2);
    store.saveLocal();
    try {
      await saveProfitCloud(store.adminProfit);
    } catch (err) {
      console.warn("Cloud topup sync warning:", err);
    }
    window.closeModal("topupModal");
    window.showToast(`${packName} Ordered! +${store.formatPrice(margin)} Profit`);
  };

  window.renderAdminStats = function () {
    const body = document.getElementById("adminStatsBody");
    if (!body) return;
    const completed = store.escrowDeals.filter(d => Number(d.step) === 3).length;
    const active = store.escrowDeals.filter(d => Number(d.step) < 3).length;
    body.innerHTML = `
      <div class="hero-stats" style="margin-bottom:14px;">
        <div><strong>${store.formatPrice(store.adminProfit)}</strong><span>Net Profit</span></div>
        <div><strong>${completed}</strong><span>Completed</span></div>
        <div><strong>${active}</strong><span>In Escrow</span></div>
      </div>
      <p style="font-size:12.5px;color:#93a1bd;line-height:1.5;margin-bottom:14px;">
        Project: <strong>nexus-vault-f305b</strong> (Firestore Connected).<br>
        Earn <strong>8% Escrow Commission</strong> per account sale plus <strong>12% margin</strong> on instant top-ups.
      </p>
      <button class="danger-btn full-width" onclick="resetLocalData()">
        Reset Local Vault Data
      </button>
    `;
  };
      }
                          
