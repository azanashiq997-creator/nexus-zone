import { auth } from "./firebase-init.js";
import {
  onAuthStateChanged,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  RecaptchaVerifier,
  signInWithPhoneNumber,
  signOut
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";

let confirmationResultRef = null;
let recaptchaVerifierRef = null;

function ensureAuthControlsInModal(store) {
  const authModal = document.getElementById("authModal");
  if (!authModal || document.getElementById("nvFirebaseAuthBox")) return;

  const form = authModal.querySelector("form");
  const targetParent = (form && form.parentElement) || authModal.querySelector(".modal-body") || authModal;

  const box = document.createElement("div");
  box.id = "nvFirebaseAuthBox";
  box.style.cssText = "margin-top:14px;padding-top:12px;border-top:1px solid rgba(255,255,255,0.1);display:flex;flex-direction:column;gap:8px;";
  box.innerHTML = `
    <div style="font-size:12px;font-weight:800;color:#00f5ff;">Firebase Login (Email or Mobile OTP)</div>
    <div id="nvAuthStatusText" style="font-size:11px;color:#93a1bd;">Status: Guest / Local Profile</div>

    <input id="nvAuthEmail" type="email" placeholder="Email (e.g. trader@gmail.com)" style="background:#141b2c;border:1px solid #293552;color:#fff;padding:8px 10px;border-radius:8px;font-size:12px;outline:none;" />
    <input id="nvAuthPassword" type="password" placeholder="Password (min 6 chars)" style="background:#141b2c;border:1px solid #293552;color:#fff;padding:8px 10px;border-radius:8px;font-size:12px;outline:none;" />
    <div style="display:flex;gap:8px;">
      <button id="nvEmailLoginBtn" type="button" class="primary-btn" style="flex:1;padding:8px 10px;font-size:12px;">Email Login</button>
      <button id="nvEmailSignupBtn" type="button" class="icon-btn" style="width:auto;padding:8px 12px;font-size:12px;">Sign Up</button>
    </div>

    <input id="nvAuthPhone" type="tel" placeholder="Mobile with country code (e.g. +923001234567)" style="background:#141b2c;border:1px solid #293552;color:#fff;padding:8px 10px;border-radius:8px;font-size:12px;outline:none;" />
    <div style="display:flex;gap:8px;">
      <button id="nvSendOtpBtn" type="button" class="primary-btn" style="flex:1;padding:8px 10px;font-size:12px;">Send OTP</button>
      <input id="nvOtpCode" type="text" placeholder="OTP Code" style="width:95px;background:#141b2c;border:1px solid #293552;color:#fff;padding:8px 8px;border-radius:8px;font-size:12px;outline:none;" />
      <button id="nvVerifyOtpBtn" type="button" class="icon-btn" style="width:auto;padding:8px 10px;font-size:12px;">Verify</button>
    </div>

    <div id="recaptcha-container"></div>

    <button id="nvSignOutBtn" type="button" class="danger-btn" style="padding:7px 10px;font-size:12px;">Sign Out Firebase</button>
  `;

  targetParent.appendChild(box);

  document.getElementById("nvEmailLoginBtn").addEventListener("click", async () => {
    const email = (document.getElementById("nvAuthEmail").value || "").trim();
    const pass = document.getElementById("nvAuthPassword").value || "";
    if (!email || pass.length < 6) {
      window.showToast("Enter valid email & 6+ char password");
      return;
    }
    try {
      const cred = await signInWithEmailAndPassword(auth, email, pass);
      applyFirebaseUser(store, cred.user);
      window.showToast("Signed in with Email!");
    } catch (err) {
      console.warn("Email login error:", err.code || err.message);
      window.showToast(err.message || "Email login failed");
    }
  });

  document.getElementById("nvEmailSignupBtn").addEventListener("click", async () => {
    const email = (document.getElementById("nvAuthEmail").value || "").trim();
    const pass = document.getElementById("nvAuthPassword").value || "";
    if (!email || pass.length < 6) {
      window.showToast("Enter valid email & 6+ char password");
      return;
    }
    try {
      const cred = await createUserWithEmailAndPassword(auth, email, pass);
      applyFirebaseUser(store, cred.user);
      window.showToast("Account created & signed in!");
    } catch (err) {
      console.warn("Email signup error:", err.code || err.message);
      window.showToast(err.message || "Sign up failed");
    }
  });

  document.getElementById("nvSendOtpBtn").addEventListener("click", async () => {
    const phone = (document.getElementById("nvAuthPhone").value || "").trim();
    if (!phone.startsWith("+") || phone.length < 8) {
      window.showToast("Use international format e.g. +923001234567");
      return;
    }
    try {
      if (!recaptchaVerifierRef) {
        recaptchaVerifierRef = new RecaptchaVerifier(auth, "recaptcha-container", {
          size: "invisible"
        });
      }
      confirmationResultRef = await signInWithPhoneNumber(auth, phone, recaptchaVerifierRef);
      window.showToast("OTP sent to your mobile number!");
    } catch (err) {
      console.warn("Phone OTP error:", err.code || err.message);
      window.showToast(err.message || "Failed to send OTP");
    }
  });

  document.getElementById("nvVerifyOtpBtn").addEventListener("click", async () => {
    const code = (document.getElementById("nvOtpCode").value || "").trim();
    if (!confirmationResultRef || !code) {
      window.showToast("Send OTP first and enter code");
      return;
    }
    try {
      const res = await confirmationResultRef.confirm(code);
      applyFirebaseUser(store, res.user);
      window.showToast("Mobile number verified & logged in!");
    } catch (err) {
      console.warn("OTP verify error:", err.code || err.message);
      window.showToast(err.message || "Invalid OTP code");
    }
  });

  document.getElementById("nvSignOutBtn").addEventListener("click", async () => {
    try {
      await signOut(auth);
      store.userProfile.uid = "";
      store.saveLocal();
      updateAuthStatusUI(null);
      window.showToast("Signed out from Firebase Auth");
    } catch (err) {
      console.warn("Sign out error:", err);
    }
  });
}

function applyFirebaseUser(store, user) {
  if (!user) return;
  store.userProfile.uid = user.uid;
  if (!store.userProfile.name || store.userProfile.name === "Trader_01") {
    if (user.email) {
      store.userProfile.name = user.email.split("@")[0].slice(0, 20);
    } else if (user.phoneNumber) {
      store.userProfile.name = user.phoneNumber;
    }
  }
  store.saveLocal();
  if (typeof window.renderListings === "function") window.renderListings();
  if (typeof window.renderEscrowDeals === "function") window.renderEscrowDeals();
}

function updateAuthStatusUI(user) {
  const statusEl = document.getElementById("nvAuthStatusText");
  if (!statusEl) return;
  if (user) {
    const idLabel = user.email || user.phoneNumber || user.uid;
    statusEl.textContent = `Logged In: ${idLabel}`;
    statusEl.style.color = "#00e676";
  } else {
    statusEl.textContent = "Status: Local / Guest Profile";
    statusEl.style.color = "#93a1bd";
  }
}

export function initAuthModule(store) {
  ensureAuthControlsInModal(store);

  onAuthStateChanged(auth, (user) => {
    ensureAuthControlsInModal(store);
    if (user) {
      applyFirebaseUser(store, user);
    }
    updateAuthStatusUI(user);
  });
    }
        
