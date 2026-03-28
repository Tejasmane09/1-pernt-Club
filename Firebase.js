/* ═══════════════════════════════════════════════════════════════
   THE 1% CLUB — firebase.js
   Firebase config + Auth + Firestore initialization
   ═══════════════════════════════════════════════════════════════ */

import { initializeApp }                        from "https://www.gstatic.com/firebasejs/11.6.0/firebase-app.js";
import { getAuth, GoogleAuthProvider,
         signInWithPopup, signOut,
         onAuthStateChanged }                   from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";
import { getFirestore, doc, getDoc, setDoc,
         updateDoc, increment, collection,
         query, orderBy, limit, getDocs,
         serverTimestamp }                      from "https://www.gstatic.com/firebasejs/11.6.0/firebase-firestore.js";

// ── YOUR FIREBASE CONFIG ──────────────────────────────────────
const firebaseConfig = {
  apiKey:            "AIzaSyDFTJY117WyQdlY6fKIwqOmPhzgqs2avQo",
  authDomain:        "persent-club.firebaseapp.com",
  projectId:         "persent-club",
  storageBucket:     "persent-club.firebasestorage.app",
  messagingSenderId: "948164032023",
  appId:             "1:948164032023:web:3ef739f2efb2a9a4684e52",
  measurementId:     "G-NCREDE3W0T"
};

// ── INIT ──────────────────────────────────────────────────────
const app      = initializeApp(firebaseConfig);
const auth     = getAuth(app);
const db       = getFirestore(app);
const provider = new GoogleAuthProvider();

export {
  auth, db, provider,
  GoogleAuthProvider, signInWithPopup, signOut, onAuthStateChanged,
  doc, getDoc, setDoc, updateDoc, increment,
  collection, query, orderBy, limit, getDocs,
  serverTimestamp
};
