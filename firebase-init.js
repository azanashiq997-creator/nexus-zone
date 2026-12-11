import { initializeApp } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-app.js";
import { getAnalytics } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-analytics.js";
import { getAuth } from "https://www.gstatic.com/firebasejs/13.5.0/firebase-auth.js";
import {
  getFirestore,
  collection,
  doc,
  setDoc,
  deleteDoc,
  onSnapshot
} from "https://www.gstatic.com/firebasejs/13.5.0/firebase-firestore.js";

const firebaseConfig = {
  apiKey: "AIzaSyBdeBHKw4HM_cJer3CkriwOLqkxcsiJxTo",
  authDomain: "nexus-vault-f305b.firebaseapp.com",
  projectId: "nexus-vault-f305b",
  storageBucket: "nexus-vault-f305b.firebasestorage.app",
  messagingSenderId: "776393291991",
  appId: "1:776393291991:web:5883ff18a0f75866af5892",
  measurementId: "G-LEKYWKBE4R"
};

export const app = initializeApp(firebaseConfig);
export const db = getFirestore(app);
export const auth = getAuth(app);

let analytics = null;
try {
  analytics = getAnalytics(app);
} catch (e) {
  console.warn("Analytics skipped in non-browser/local context:", e);
}

export function startFirestoreListeners({ onListings, onDeals, onProfit }) {
  try {
    onSnapshot(
      collection(db, "listings"),
      (snap) => {
        const items = snap.docs.map(d => ({ id: d.id, ...d.data() }));
        onListings(items);
      },
      (err) => {
        console.warn("Listings listener warning:", err.code || err.message);
      }
    );

    onSnapshot(
      collection(db, "escrow_deals"),
      (snap) => {
        const deals = snap.docs.map(d => ({ dealId: d.id, ...d.data() }));
        onDeals(deals);
      },
      (err) => {
        console.warn("Escrow deals listener warning:", err.code || err.message);
      }
    );

    onSnapshot(
      doc(db, "platform_stats", "main"),
      (snap) => {
        if (snap.exists()) {
          onProfit(snap.data().profitUSD || 0);
        }
      },
      (err) => {
        console.warn("Profit stats listener warning:", err.code || err.message);
      }
    );
  } catch (err) {
    console.warn("Firestore listener warning:", err);
  }
}

export async function saveListingCloud(item) {
  await setDoc(doc(db, "listings", String(item.id)), item);
}

export async function deleteListingCloud(id) {
  await deleteDoc(doc(db, "listings", String(id)));
}

export async function saveDealCloud(deal) {
  await setDoc(doc(db, "escrow_deals", String(deal.dealId)), deal);
}

export async function saveProfitCloud(profitUSD) {
  await setDoc(
    doc(db, "platform_stats", "main"),
    { profitUSD: +Number(profitUSD || 0).toFixed(2) },
    { merge: true }
  );
}
