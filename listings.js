import { saveListingCloud, deleteListingCloud } from "./firebase-init.js";
import { openEscrowWithAccount } from "./escrow.js";

export const defaultListings = [
  {
    id: "NV-101",
    platform: "PUBG",
    title: "PUBG Lv.76 | M416 Glacier Max + 54 Mythics + Conqueror Frame",
    priceUSD: 150,
    metric: "Lv.76 • 4.4 KD",
    login: "Twitter + Clean Gmail",
    seller: "ProGamer_X",
    ownerName: "ProGamer_X",
    trust: "99.8% Trust",
    status: "approved",
    desc: "OG season account, M416 Glacier Level 7 with kill feed & hit effect, 54 Mythics, X-Suit items, full security transfer."
  },
  {
    id: "NV-102",
    platform: "Free Fire",
    title: "Free Fire Lv.72 | Red Criminal + Cobra MP40 Max + Evo Bundle",
    priceUSD: 90,
    metric: "Lv.72 • Prime",
    login: "Facebook + Recovery Mail",
    seller: "FF_VaultPro",
    ownerName: "FF_VaultPro",
    trust: "98.5% Trust",
    status: "approved",
    desc: "Rare Red Criminal outfit, Cobra MP40 Max, high collection score, clean backup with escrow protection."
  },
  {
    id: "NV-103",
    platform: "TikTok",
    title: "TikTok 210K Organic Followers | Creator Rewards Active UK/US",
    priceUSD: 230,
    metric: "210K Followers",
    login: "Original Email + Clean Link",
    seller: "GlobalMediaLab",
    ownerName: "GlobalMediaLab",
    trust: "100% Verified",
    status: "approved",
    desc: "High-retention gaming & tech audience, Creator Rewards monetized, zero community strikes, live studio enabled."
  },
  {
    id: "NV-104",
    platform: "Instagram",
    title: "Instagram 115K Gaming & Edits Page | 1.8M Monthly Reach",
    priceUSD: 125,
    metric: "115K Followers",
    login: "OG Gmail Included",
    seller: "InstaVault_HQ",
    ownerName: "InstaVault_HQ",
    trust: "99.1% Trust",
    status: "approved",
    desc: "Active reel engagement, clean account status, ready for brand deals, esports promotions, or niche expansion."
  }
];

function escapeAttr(str = "") {
  return String(str)
    .replace(/&/g, "&amp;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&#39;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;");
}

export function initListingsModule(store) {
  let editingListingId = null;

  // Remove any previously injected proof link input if present
  const oldProofEl = document.getElementById("sellProofUrl");
  if (oldProofEl && oldProofEl.parentElement) {
    oldProofEl.parentElement.remove();
  }

  function isAdminRole() {
    const role = (store.userProfile && store.userProfile.role) || "";
    return role.toLowerCase().includes("admin");
  }

  function isOwnedByUser(item) {
    const currentName = ((store.userProfile && store.userProfile.name) || "").trim().toLowerCase();
    const sellerClean = String(item.seller || "")
      .replace(/\(verified\)/i, "")
      .trim()
      .toLowerCase();
    const ownerClean = String(item.ownerName || "").trim().toLowerCase();
    return Boolean(currentName) && (currentName === sellerClean || currentName === ownerClean);
  }

  function getListingStatus(item) {
    return item.status || "approved";
  }

  window.selectCategory = function (cat, btn) {
    store.activeCategory = cat;
    document.querySelectorAll(".cat-btn").forEach(b => b.classList.remove("active"));
    if (btn) btn.classList.add("active");

    const titleMap = {
      ALL: "Featured Verified Accounts",
      SAVED: "Saved Watchlist Accounts",
      MY_IDS: "My Listed Accounts & Pending Queue",
      PUBG: "PUBG Mobile Accounts",
      "Free Fire": "Free Fire Accounts",
      TikTok: "TikTok Creator Accounts",
      Instagram: "Instagram Pages & Accounts"
    };

    const headingEl = document.getElementById("sectionTitle");
    if (headingEl) {
      headingEl.textContent = titleMap[cat] || `${cat} Accounts`;
    }
    window.renderListings();
  };

  window.toggleSaveListing = function (id) {
    if (!Array.isArray(store.savedIds)) store.savedIds = [];

    if (store.savedIds.includes(id)) {
      store.savedIds = store.savedIds.filter(x => x !== id);
      window.showToast("Removed from Saved Vault");
    } else {
      store.savedIds.push(id);
      window.showToast("Saved to Watchlist");
    }
    store.saveLocal();
    window.renderListings();
  };

  window.approveListing = async function (id) {
    if (!isAdminRole()) {
      window.showToast("Only Middleman Admin can approve listings");
      return;
    }

    const item = store.listings.find(l => l.id === id);
    if (!item) return;

    item.status = "approved";
    item.trust = item.trust === "Pending Check" ? "Admin Verified" : (item.trust || "Admin Verified");
    store.saveLocal();
    try {
      await saveListingCloud(item);
    } catch (err) {
      console.warn("Cloud approval sync warning:", err);
    }
    window.renderListings();
    window.showToast(`Listing ${id} Approved & Live!`);
  };

  window.deleteListingItem = async function (id) {
    const item = store.listings.find(l => l.id === id);
    if (!item) return;

    if (!isOwnedByUser(item) && !isAdminRole()) {
      window.showToast("You can only remove your own listings");
      return;
    }

    store.listings = store.listings.filter(l => l.id !== id);
    store.savedIds = (store.savedIds || []).filter(savedId => savedId !== id);
    store.saveLocal();

    try {
      await deleteListingCloud(id);
    } catch (err) {
      console.warn("Cloud delete warning:", err);
    }

    if (editingListingId === id) {
      editingListingId = null;
    }

    window.renderListings();
    window.showToast(`Listing ${id} Removed`);
  };

  window.openEditListing = function (id) {
    const item = store.listings.find(l => l.id === id);
    if (!item) return;

    if (!isOwnedByUser(item) && !isAdminRole()) {
      window.showToast("You can only edit your own listings");
      return;
    }

    editingListingId = item.id;

    const platformSelect = document.getElementById("sellPlatform");
    const titleInput = document.getElementById("sellTitle");
    const priceInput = document.getElementById("sellPrice");
    const metricInput = document.getElementById("sellMetric");
    const loginInput = document.getElementById("sellLogin");
    const descInput = document.getElementById("sellDesc");
    const feePreview = document.getElementById("sellFeePreview");
    const submitBtn = document.querySelector("#sellForm button[type='submit']");
    const modalTitle = document.querySelector("#sellModal .modal-header h3");

    if (platformSelect) platformSelect.value = item.platform || "PUBG";
    if (titleInput) titleInput.value = item.title || "";
    if (priceInput) priceInput.value = item.priceUSD || "";
    if (metricInput) metricInput.value = item.metric || "";
    if (loginInput) loginInput.value = item.login || "";
    if (descInput) descInput.value = item.desc || "";

    const priceVal = parseFloat(item.priceUSD) || 0;
    const fee = priceVal * store.commissionRate;
    const net = priceVal - fee;
    if (feePreview) {
      feePreview.innerHTML =
        `Escrow Commission (8%): <strong>$${fee.toFixed(2)}</strong> | Seller Payout: <strong>$${net.toFixed(2)}</strong>`;
    }

    if (modalTitle) {
      modalTitle.innerHTML = `<i class="fa-solid fa-pen-to-square"></i> Edit Listing (${escapeAttr(item.id)})`;
    }
    if (submitBtn) {
      submitBtn.innerHTML = `<i class="fa-solid fa-floppy-disk"></i> Save Changes`;
    }

    window.openModal("sellModal");
  };

  function resetSellFormMode() {
    editingListingId = null;
    const form = document.getElementById("sellForm");
    if (form) form.reset();

    const feePreview = document.getElementById("sellFeePreview");
    if (feePreview) {
      feePreview.innerHTML =
        `Escrow Commission (8%): <strong>$0.00</strong> | Seller Payout: <strong>$0.00</strong>`;
    }

    const modalTitle = document.querySelector("#sellModal .modal-header h3");
    if (modalTitle) {
      modalTitle.innerHTML = `<i class="fa-solid fa-tag"></i> List High-Value ID`;
    }

    const submitBtn = document.querySelector("#sellForm button[type='submit']");
    if (submitBtn) {
      submitBtn.innerHTML = `<i class="fa-solid fa-shield-halved"></i> Publish to Nexus Vault`;
    }
  }

  const originalCloseModal = window.closeModal;
  window.closeModal = function (id) {
    if (typeof originalCloseModal === "function") {
      originalCloseModal(id);
    } else {
      const el = document.getElementById(id);
      if (el) el.classList.remove("show");
    }
    if (id === "sellModal") {
      resetSellFormMode();
    }
  };

  window.renderListings = function () {
    const searchEl = document.getElementById("searchInput");
    const query = ((searchEl && searchEl.value) || "").toLowerCase().trim();
    const grid = document.getElementById("listingsGrid");
    const countEl = document.getElementById("resultCount");

    if (!grid) return;

    const adminActive = isAdminRole();
    const savedList = Array.isArray(store.savedIds) ? store.savedIds : [];

    const filtered = (store.listings || []).filter(item => {
      const status = getListingStatus(item);
      const owned = isOwnedByUser(item);

      const canSeeStatus =
        status === "approved" ||
        adminActive ||
        owned ||
        store.activeCategory === "MY_IDS";

      if (!canSeeStatus) return false;

      let matchCat = false;
      if (store.activeCategory === "ALL") {
        matchCat = true;
      } else if (store.activeCategory === "SAVED") {
        matchCat = savedList.includes(item.id) && status === "approved";
      } else if (store.activeCategory === "MY_IDS") {
        matchCat = adminActive ? true : owned;
      } else {
        matchCat = item.platform === store.activeCategory && (status === "approved" || adminActive || owned);
      }

      const matchSearch =
        !query ||
        String(item.title || "").toLowerCase().includes(query) ||
        String(item.platform || "").toLowerCase().includes(query) ||
        String(item.desc || "").toLowerCase().includes(query) ||
        String(item.seller || "").toLowerCase().includes(query) ||
        String(item.id || "").toLowerCase().includes(query);

      return matchCat && matchSearch;
    });

    if (countEl) {
      countEl.textContent = `${filtered.length} IDs`;
    }

    if (filtered.length === 0) {
      const emptyMsg =
        store.activeCategory === "MY_IDS"
          ? "You have not listed any IDs yet. Tap '+' to list an account."
          : "No accounts match this filter yet.";
      grid.innerHTML = `<div class="account-card" style="text-align:center;color:#93a1bd;">${emptyMsg}</div>`;
      store.updateHeaderStats();
      return;
    }

    grid.innerHTML = filtered.map(item => {
      const isSaved = savedList.includes(item.id);
      const status = getListingStatus(item);
      const isPending = status === "pending";
      const owned = isOwnedByUser(item);

      const statusBadge = isPending
        ? `<span class="verified-tag" style="color:#ffab00;"><i class="fa-solid fa-clock"></i> Pending Approval</span>`
        : `<span class="verified-tag"><i class="fa-solid fa-circle-check"></i> ${escapeAttr(item.trust || "Escrow Verified")}</span>`;

      const actionButtons = isPending
        ? `
          <div style="display:flex;gap:6px;align-items:center;">
            ${adminActive
              ? `<button class="primary-btn" onclick="approveListing('${escapeAttr(item.id)}')">
                   <i class="fa-solid fa-check"></i> Approve
                 </button>`
              : `<span style="font-size:11px;color:#ffab00;font-weight:700;">Awaiting Review</span>`
            }
            ${(owned || adminActive)
              ? `<button class="danger-btn" onclick="deleteListingItem('${escapeAttr(item.id)}')" title="Remove Listing">
                   <i class="fa-solid fa-trash"></i>
                 </button>`
              : ""
            }
          </div>
        `
        : `
          <div style="display:flex;gap:6px;align-items:center;">
            ${(owned || adminActive)
              ? `<button class="icon-btn" style="width:34px;height:34px;" onclick="openEditListing('${escapeAttr(item.id)}')" title="Edit Listing">
                   <i class="fa-solid fa-pen"></i>
                 </button>
                 <button class="danger-btn" onclick="deleteListingItem('${escapeAttr(item.id)}')" title="Delete Listing">
                   <i class="fa-solid fa-trash"></i>
                 </button>`
              : ""
            }
            <button class="primary-btn" onclick="openAccountDetails('${escapeAttr(item.id)}')">
              Inspect & Buy <i class="fa-solid fa-arrow-right"></i>
            </button>
          </div>
        `;

      return `
        <div class="account-card">
          <div class="card-top">
            <span class="platform-pill">${escapeAttr(item.platform)}</span>
            <div class="card-top-right">
              ${statusBadge}
              <button class="bookmark-btn ${isSaved ? "saved" : ""}" onclick="toggleSaveListing('${escapeAttr(item.id)}')" title="Save ID">
                <i class="fa-${isSaved ? "solid" : "regular"} fa-bookmark"></i>
              </button>
            </div>
          </div>
          <h4>${escapeAttr(item.title)}</h4>
          <div class="card-meta">
            <span><i class="fa-solid fa-gauge-high"></i> ${escapeAttr(item.metric)}</span>
            <span><i class="fa-solid fa-key"></i> ${escapeAttr(item.login)}</span>
            <span><i class="fa-solid fa-user-check"></i> ${escapeAttr(item.seller)}</span>
          </div>
          <div class="card-footer">
            <div class="price-box">
              <small>${isPending ? "Pending Vault Listing" : "Escrow Protected"}</small>
              <strong>${store.formatPrice(item.priceUSD)}</strong>
            </div>
            ${actionButtons}
          </div>
        </div>
      `;
    }).join("");

    store.updateHeaderStats();
  };

  window.openAccountDetails = function (id) {
    const item = store.listings.find(l => l.id === id);
    if (!item) return;

    if (getListingStatus(item) !== "approved" && !isAdminRole() && !isOwnedByUser(item)) {
      window.showToast("This listing is pending middleman approval");
      return;
    }

    const fee = (parseFloat(item.priceUSD) || 0) * store.commissionRate;
    const detailPlatform = document.getElementById("detailPlatform");
    const detailBody = document.getElementById("detailBody");

    if (detailPlatform) {
      detailPlatform.textContent = `${item.platform} • ${item.id}`;
    }

    if (detailBody) {
      detailBody.innerHTML = `
        <h3 style="margin-bottom:8px;font-size:17px;">${escapeAttr(item.title)}</h3>
        <p style="font-size:13px;color:#93a1bd;line-height:1.5;margin-bottom:12px;">${escapeAttr(item.desc)}</p>
        <div class="card-meta" style="margin-bottom:12px;">
          <span>Stats: ${escapeAttr(item.metric)}</span>
          <span>Security: ${escapeAttr(item.login)}</span>
          <span>Seller: ${escapeAttr(item.seller)}</span>
        </div>
        <div class="fee-preview" style="margin-bottom:12px;">
          <div><strong>Asset Price:</strong> ${store.formatPrice(item.priceUSD)}</div>
          <div><strong>Escrow Protection Fee (8%):</strong> ${store.formatPrice(fee)}</div>
          <div style="color:#00e676;margin-top:4px;"><i class="fa-solid fa-shield-halved"></i> Funds remain held in Escrow until middleman check & buyer handover confirmation.</div>
        </div>
        <div class="app-form" style="margin-bottom:12px;">
          <label>Payment / Escrow Reference Note (Optional)</label>
          <input type="text" id="escrowRefInput" placeholder="e.g., TXN-8842 / Escrow Lock Ready" />
        </div>
        <button class="primary-btn full-width" onclick="startEscrowDeal('${escapeAttr(item.id)}')">
          <i class="fa-solid fa-lock"></i> Lock Payment in Escrow (${store.formatPrice(item.priceUSD)})
        </button>
      `;
    }

    window.openModal("detailsModal");
  };

  const priceInput = document.getElementById("sellPrice");
  if (priceInput) {
    priceInput.addEventListener("input", function () {
      const val = parseFloat(this.value) || 0;
      const fee = val * store.commissionRate;
      const net = val - fee;
      const previewEl = document.getElementById("sellFeePreview");
      if (previewEl) {
        previewEl.innerHTML =
          `Escrow Commission (8%): <strong>$${fee.toFixed(2)}</strong> | Seller Payout: <strong>$${net.toFixed(2)}</strong>`;
      }
    });
  }

  window.handleSellSubmit = async function (e) {
    e.preventDefault();

    const platformVal = String((document.getElementById("sellPlatform") && document.getElementById("sellPlatform").value) || "PUBG").trim();
    const titleVal = String((document.getElementById("sellTitle") && document.getElementById("sellTitle").value) || "").trim();
    const priceVal = parseFloat(document.getElementById("sellPrice") && document.getElementById("sellPrice").value);
    const metricVal = String((document.getElementById("sellMetric") && document.getElementById("sellMetric").value) || "").trim();
    const loginVal = String((document.getElementById("sellLogin") && document.getElementById("sellLogin").value) || "").trim();
    const descVal = String((document.getElementById("sellDesc") && document.getElementById("sellDesc").value) || "").trim();

    if (titleVal.length < 5) {
      window.showToast("Please write a clearer account title (at least 5 chars)");
      return;
    }
    if (isNaN(priceVal) || priceVal < 5 || priceVal > 100000) {
      window.showToast("Price must be between $5 and $100,000");
      return;
    }
    if (!metricVal || !loginVal || descVal.length < 10) {
      window.showToast("Please complete stats, login details & description");
      return;
    }

    const traderName = String(((store.userProfile && store.userProfile.name) || "Trader_01")).trim() || "Trader_01";

    if (editingListingId) {
      const existing = store.listings.find(l => l.id === editingListingId);
      if (existing) {
        existing.platform = platformVal;
        existing.title = titleVal;
        existing.priceUSD = priceVal;
        existing.metric = metricVal;
        existing.login = loginVal;
        delete existing.proofUrl;
        existing.desc = descVal;
        existing.updatedAt = Date.now();

        store.saveLocal();
        try {
          await saveListingCloud(existing);
        } catch (err) {
          console.warn("Cloud update warning:", err);
        }

        window.closeModal("sellModal");
        window.renderListings();
        window.showToast(`Listing ${existing.id} Updated!`);
        return;
      }
    }

    const requiresApproval = !isAdminRole();
    const newAccount = {
      id: "NV-" + Math.floor(200 + Math.random() * 800),
      platform: platformVal,
      title: titleVal,
      priceUSD: priceVal,
      metric: metricVal,
      login: loginVal,
      seller: `${traderName} (Verified)`,
      ownerName: traderName,
      trust: requiresApproval ? "Pending Check" : "Admin Verified",
      status: requiresApproval ? "pending" : "approved",
      desc: descVal,
      createdAt: Date.now()
    };

    store.listings.unshift(newAccount);
    store.saveLocal();
    try {
      await saveListingCloud(newAccount);
    } catch (err) {
      console.warn("Cloud listing sync warning:", err);
    }

    window.closeModal("sellModal");
    window.renderListings();
    window.showToast(
      requiresApproval
        ? "Submitted! Pending Middleman Admin Approval."
        : "Published Live to Nexus Vault!"
    );
  };

  window.startEscrowDeal = async function (id) {
    const item = store.listings.find(l => l.id === id);
    if (!item) return;

    const refEl = document.getElementById("escrowRefInput");
    const refNote = refEl && refEl.value.trim() ? ` | Ref: ${refEl.value.trim()}` : "";
    await openEscrowWithAccount(store, item, refNote);
  };
    }
    
