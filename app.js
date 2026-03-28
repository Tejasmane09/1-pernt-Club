/* ═══════════════════════════════════════════════════════════════
   THE 1% CLUB — app.js  (Firebase Edition)
   ═══════════════════════════════════════════════════════════════ */

import {
  auth, db, provider,
  signInWithPopup, signOut, onAuthStateChanged,
  doc, getDoc, setDoc, updateDoc, increment,
  collection, query, orderBy, limit, getDocs,
  serverTimestamp
} from '/firebase.js';

import {
  getAuth,
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile
} from "https://www.gstatic.com/firebasejs/11.6.0/firebase-auth.js";

/* ── STATE ───────────────────────────────────────────────────── */
let currentUser   = null;
let userProfile   = null;   // Firestore /users/{uid}
let todayQuestion = null;   // Firestore /questions/{date}

/* ── BADGES CONFIG ───────────────────────────────────────────── */
const BADGES = [
  { id:'first_blood', icon:'🎯', name:'First Answer',  desc:'Answered first question',   cond: p => p.totalPlayed >= 1 },
  { id:'contrarian',  icon:'🦄', name:'Contrarian',    desc:'Landed in 1% once',          cond: p => p.totalRare >= 1 },
  { id:'rare_mind',   icon:'💎', name:'Rare Mind',     desc:'1% on 3 questions',          cond: p => p.totalRare >= 3 },
  { id:'outcast',     icon:'👾', name:'Outcast',       desc:'1% on 10 questions',         cond: p => p.totalRare >= 10 },
  { id:'streak_3',    icon:'🔥', name:'On Fire',       desc:'3-day streak',               cond: p => p.streak >= 3 },
  { id:'streak_7',    icon:'🌋', name:'Unstoppable',   desc:'7-day streak',               cond: p => p.streak >= 7 },
  { id:'streak_30',   icon:'⚡', name:'Lightning',     desc:'30-day streak',              cond: p => p.streak >= 30 },
  { id:'philosopher', icon:'🧠', name:'Philosopher',   desc:'Played 7 days',              cond: p => p.totalPlayed >= 7 },
  { id:'veteran',     icon:'🏆', name:'Veteran',       desc:'Played 30 days',             cond: p => p.totalPlayed >= 30 },
];

/* ── HELPERS ─────────────────────────────────────────────────── */
function getToday() { return new Date().toISOString().split('T')[0]; }
function $(id)      { return document.getElementById(id); }

function showToast(msg, dur = 2800) {
  const t = $('toast');
  t.textContent = msg;
  t.classList.add('show');
  setTimeout(() => t.classList.remove('show'), dur);
}

/* ── AUTH UI HELPERS ─────────────────────────────────────────── */
function showAuthScreen() {
  $('screen-auth').style.display = 'flex';
  $('screen-app').style.display  = 'none';
  $('auth-loading').classList.add('hidden');
  $('auth-forms').classList.remove('hidden');
}

function showApp() {
  $('screen-auth').style.display = 'none';
  const app = $('screen-app');
  app.style.display        = 'flex';
  app.style.flexDirection  = 'column';
}

function switchAuthTab(tab) {
  $('tab-login').classList.toggle('active',  tab === 'login');
  $('tab-signup').classList.toggle('active', tab === 'signup');
  $('auth-login').classList.toggle('hidden', tab !== 'login');
  $('auth-signup').classList.toggle('hidden',tab !== 'signup');
  $('login-error').classList.add('hidden');
  $('signup-error').classList.add('hidden');
}
window.switchAuthTab = switchAuthTab;

function showAuthError(formId, msg) {
  const el = $(formId + '-error');
  el.textContent = msg;
  el.classList.remove('hidden');
}

/* ── FIREBASE AUTH ───────────────────────────────────────────── */

// Google Sign-In
$('btn-google-signin').addEventListener('click', async () => {
  try {
    $('auth-loading').classList.remove('hidden');
    $('auth-forms').classList.add('hidden');
    await signInWithPopup(auth, provider);
    // onAuthStateChanged handles the rest
  } catch (e) {
    $('auth-loading').classList.add('hidden');
    $('auth-forms').classList.remove('hidden');
    showToast('Google sign-in failed. Try again.');
  }
});

// Email Login
$('btn-email-login').addEventListener('click', async () => {
  const email = $('login-email').value.trim();
  const pass  = $('login-password').value;
  if (!email || !pass) return showAuthError('login', 'Please fill in all fields.');
  try {
    $('btn-email-login').textContent = 'Signing in…';
    await signInWithEmailAndPassword(auth, email, pass);
  } catch (e) {
    $('btn-email-login').textContent = 'Log In →';
    const msg = e.code === 'auth/wrong-password' || e.code === 'auth/user-not-found'
      ? 'Incorrect email or password.' : 'Login failed. Try again.';
    showAuthError('login', msg);
  }
});

// Email Signup
$('btn-email-signup').addEventListener('click', async () => {
  const name    = $('signup-name').value.trim();
  const email   = $('signup-email').value.trim();
  const pass    = $('signup-password').value;
  const confirm = $('signup-confirm').value;

  if (!name || !email || !pass || !confirm) return showAuthError('signup', 'Please fill in all fields.');
  if (pass.length < 6)   return showAuthError('signup', 'Password must be at least 6 characters.');
  if (pass !== confirm)  return showAuthError('signup', 'Passwords do not match.');

  try {
    $('btn-email-signup').textContent = 'Creating account…';
    const cred = await createUserWithEmailAndPassword(auth, email, pass);
    await updateProfile(cred.user, { displayName: name });
  } catch (e) {
    $('btn-email-signup').textContent = 'Create Account →';
    const msg = e.code === 'auth/email-already-in-use'
      ? 'An account with this email already exists.' : 'Signup failed. Try again.';
    showAuthError('signup', msg);
  }
});

// Sign Out
$('btn-signout').addEventListener('click', async () => {
  await signOut(auth);
  currentUser  = null;
  userProfile  = null;
  todayQuestion = null;
  showAuthScreen();
});

/* ── AUTH STATE LISTENER ─────────────────────────────────────── */
onAuthStateChanged(auth, async (user) => {
  if (user) {
    currentUser = user;
    await loadOrCreateUserProfile(user);
    showApp();
    initApp();
  } else {
    showAuthScreen();
  }
});

/* ── USER PROFILE (FIRESTORE) ────────────────────────────────── */
async function loadOrCreateUserProfile(user) {
  const ref  = doc(db, 'users', user.uid);
  const snap = await getDoc(ref);

  if (snap.exists()) {
    userProfile = snap.data();
  } else {
    // New user — create profile
    userProfile = {
      uid:          user.uid,
      name:         user.displayName || 'Anonymous',
      email:        user.email || '',
      photoURL:     user.photoURL || '',
      streak:       0,
      lastPlayed:   '',
      totalPlayed:  0,
      totalRare:    0,
      earnedBadges: [],
      history:      [],
      createdAt:    serverTimestamp(),
    };
    await setDoc(ref, userProfile);
  }
}

async function saveUserProfile() {
  if (!currentUser) return;
  const ref = doc(db, 'users', currentUser.uid);
  await setDoc(ref, userProfile, { merge: true });
}

/* ── APP INIT ────────────────────────────────────────────────── */
function initApp() {
  checkStreak();
  updateStreakDisplay();
  updateProfileUI();
  loadBadges();
  loadLeaderboard('rarest');
  loadTodayQuestion();
}

function checkStreak() {
  const today     = getToday();
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  if (userProfile.lastPlayed !== today && userProfile.lastPlayed !== yesterday) {
    userProfile.streak = 0;
  }
}

function updateStreakDisplay() {
  $('streak-count').textContent = userProfile.streak || 0;
}

/* ── LOAD TODAY'S QUESTION FROM FIRESTORE ────────────────────── */
async function loadTodayQuestion() {
  const today = getToday();
  $('question-area').innerHTML = `
    <div class="loading-state">
      <div class="spinner"></div>
      <div class="loading-text">Loading today's question…</div>
    </div>`;

  try {
    const qRef  = doc(db, 'questions', today);
    const qSnap = await getDoc(qRef);

    if (!qSnap.exists()) {
      showNoQuestionState();
      return;
    }

    todayQuestion = qSnap.data();

    // Check if user already answered today
    if (userProfile.lastPlayed === today) {
      showAnsweredState();
    } else {
      renderQuestion(todayQuestion);
    }
  } catch (e) {
    $('question-area').innerHTML = `
      <div class="result-card" style="text-align:center">
        <div class="result-emoji">⚠️</div>
        <div class="result-label" style="margin-top:8px">Couldn't load question.<br>Check your connection.</div>
        <div class="btn-gap" style="margin-top:16px">
          <button class="btn btn-primary" onclick="loadTodayQuestion()">Try Again</button>
        </div>
      </div>`;
  }
}

function showNoQuestionState() {
  $('question-area').innerHTML = `
    <div class="result-card" style="text-align:center">
      <div class="result-emoji">🕐</div>
      <div style="font-family:var(--font-display);font-size:22px;margin:12px 0 8px">No question yet today</div>
      <div class="result-label">Check back soon — today's question is coming!</div>
    </div>`;
}

/* ── RENDER QUESTION ─────────────────────────────────────────── */
function renderQuestion(q) {
  const today  = getToday();
  const dayNum = Math.floor(Date.now() / 86400000);

  $('question-area').innerHTML = `
    <div class="q-card" id="q-card">
      <div class="q-meta">
        <span class="q-day">Day #${dayNum}</span>
        <span class="q-category">${q.category}</span>
      </div>
      <p class="q-text">${q.question}</p>
      <div class="timer-bar-wrap" id="timer-wrap">
        <div class="timer-label">
          <span>Time to decide</span>
          <span id="timer-label">30s</span>
        </div>
        <div class="timer-bar">
          <div class="timer-fill" id="timer-fill" style="width:100%"></div>
        </div>
      </div>
      <div class="options" id="options">
        <button class="option-btn" id="opt-0">
          <div class="option-progress" id="prog-0" style="width:0%"></div>
          <div class="option-label">
            <span>${q.options[0]}</span>
            <span class="option-pct" id="pct-0"></span>
          </div>
        </button>
        <button class="option-btn" id="opt-1">
          <div class="option-progress" id="prog-1" style="width:0%"></div>
          <div class="option-label">
            <span>${q.options[1]}</span>
            <span class="option-pct" id="pct-1"></span>
          </div>
        </button>
      </div>
    </div>`;

  $('opt-0').addEventListener('click', () => selectOption(0));
  $('opt-1').addEventListener('click', () => selectOption(1));

  startTimer(30);
}

/* ── TIMER ───────────────────────────────────────────────────── */
let timerInterval      = null;
let _manuallyAnswered  = false;

function startTimer(sec) {
  clearInterval(timerInterval);
  _manuallyAnswered = false;
  let remaining = sec;
  const fill  = $('timer-fill');
  const label = $('timer-label');

  timerInterval = setInterval(() => {
    remaining--;
    const pct = (remaining / sec) * 100;
    if (fill)  { fill.style.width = pct + '%'; if (remaining <= 8) fill.classList.add('danger'); }
    if (label) label.textContent = remaining + 's';
    if (remaining <= 0) { clearInterval(timerInterval); if (!_manuallyAnswered) autoAnswer(); }
  }, 1000);
}

function autoAnswer() {
  const q   = todayQuestion;
  const idx = Math.random() < ((q.votes_a || 50) / ((q.votes_a || 50) + (q.votes_b || 50))) ? 0 : 1;
  selectOption(idx);
}

/* ── SELECT OPTION ───────────────────────────────────────────── */
async function selectOption(idx) {
  clearInterval(timerInterval);
  _manuallyAnswered = true;
  const q = todayQuestion;

  const timerWrap = $('timer-wrap');
  if (timerWrap) timerWrap.style.display = 'none';

  // Update vote in Firestore
  const qRef = doc(db, 'questions', getToday());
  const voteField = idx === 0 ? { votes_a: increment(1) } : { votes_b: increment(1) };
  await updateDoc(qRef, voteField);

  // Get fresh vote counts
  const freshSnap = await getDoc(qRef);
  const freshData = freshSnap.data();
  const votes_a   = freshData.votes_a || 1;
  const votes_b   = freshData.votes_b || 1;
  const total     = votes_a + votes_b;
  const pct_a     = Math.round((votes_a / total) * 100);
  const pct_b     = 100 - pct_a;
  const rarities  = [pct_a, pct_b];

  // Update todayQuestion with fresh votes
  todayQuestion = { ...todayQuestion, votes_a, votes_b };

  // Style buttons
  [0, 1].forEach(i => {
    const btn  = $('opt-' + i);
    const prog = $('prog-' + i);
    const pct  = $('pct-' + i);
    if (!btn) return;
    btn.disabled = true;
    if (i === idx) btn.classList.add('selected');
    else           btn.classList.add('reveal');
    setTimeout(() => {
      if (prog) prog.style.width = rarities[i] + '%';
      if (pct)  { pct.textContent = rarities[i] + '%'; pct.classList.add('show'); }
    }, 300);
  });

  setTimeout(() => showResult(idx, rarities[idx], q), 900);
}

/* ── SHOW RESULT ─────────────────────────────────────────────── */
async function showResult(idx, pct, q) {
  const isRare    = pct <= 15;
  const today     = getToday();
  const yesterday = new Date(Date.now() - 86400000).toISOString().split('T')[0];
  const wasNewDay = userProfile.lastPlayed !== today;

  // Update userProfile
  if (isRare) userProfile.totalRare = (userProfile.totalRare || 0) + 1;
  userProfile.totalPlayed  = (userProfile.totalPlayed || 0) + 1;
  userProfile.lastPlayed   = today;
  if (wasNewDay) userProfile.streak = (userProfile.streak || 0) + 1;

  const entry = { date: today, question: q.question, choice: q.options[idx], side: idx, pct, isRare };
  userProfile.history = [entry, ...(userProfile.history || []).slice(0, 49)];

  checkBadges();
  await saveUserProfile();
  updateStreakDisplay();

  const emoji     = isRare ? '🦄' : (pct < 30 ? '💎' : '🌊');
  const rareBadge = isRare ? `<div class="badge-earned">✦ You are in the ${pct}%</div>` : '';

  $('question-area').innerHTML = `
    <div style="display:flex;flex-direction:column;align-items:center;gap:12px;width:100%;max-width:440px">
      <div class="result-card" id="result-card">
        <div class="result-emoji">${emoji}</div>
        <div class="result-pct ${isRare ? 'rare' : ''}">${pct}%</div>
        <div class="result-label">of people chose "${q.options[idx]}"</div>
        ${rareBadge}
        <div class="result-insight" id="result-insight">
          <strong>What this reveals:</strong> ${q.insight || ''}
        </div>
        <div class="share-preview">
          <div class="share-title">The 1% Club</div>
          <div class="share-big">${pct}%</div>
          <div class="share-q">"${q.question.length > 65 ? q.question.substring(0,65)+'…' : q.question}"</div>
          <div class="share-brand">1percentclub.app</div>
        </div>
        <div class="btn-gap">
          <button class="btn btn-share" onclick="shareResult(${pct}, '${q.options[idx].replace(/'/g,"\\'")}')">Share my result ↗</button>
          <button class="btn btn-secondary" onclick="showAnsweredState()">Come back tomorrow</button>
        </div>
      </div>
      <div class="debate-section" id="debate-section">
        <div class="debate-header">
          <span class="debate-title">Debate it 🗣️</span>
          <span class="debate-count" id="debate-count">0 comments</span>
        </div>
        <div class="debate-compose">
          <textarea class="debate-input" id="debate-input" placeholder="Drop your take…" rows="1"></textarea>
          <button class="debate-submit" onclick="postComment()">Post</button>
        </div>
        <div class="debate-list" id="debate-list">
          <div class="debate-empty">Be the first to weigh in…</div>
        </div>
      </div>
    </div>`;

  loadDebate();
}

/* ── SHOW ALREADY ANSWERED STATE ─────────────────────────────── */
function showAnsweredState() {
  const last = userProfile.history && userProfile.history[0];
  if (!last) return loadTodayQuestion();

  $('question-area').innerHTML = `
    <div class="result-card">
      <div class="result-emoji">${last.isRare ? '🦄' : '🌊'}</div>
      <div class="result-pct ${last.isRare ? 'rare' : ''}">${last.pct}%</div>
      <div class="result-label">You already answered today</div>
      <div class="result-insight">
        <strong>Your answer:</strong> "${last.choice}"
      </div>
      <div class="btn-gap" style="margin-top:12px">
        <button class="btn btn-share" onclick="shareResult(${last.pct}, '${last.choice.replace(/'/g,"\\'")}')">Share my result ↗</button>
      </div>
    </div>`;
}

/* ── SHARE ───────────────────────────────────────────────────── */
window.shareResult = function(pct, choice) {
  const text = `I answered "${choice}" and only ${pct}% of people agree with me. Are you in the 1% Club? 🦄\n\nhttps://persent-club.web.app`;
  if (navigator.share) {
    navigator.share({ title: 'The 1% Club', text, url: 'https://persent-club.web.app' });
  } else {
    navigator.clipboard.writeText(text).then(() => showToast('Copied! Paste it anywhere 👌'));
  }
};

/* ── DEBATE (stored in Firestore /questions/{date}/comments) ─── */
let debateComments = [];

async function loadDebate() {
  const today = getToday();
  try {
    const colRef  = collection(db, 'questions', today, 'comments');
    const q       = query(colRef, orderBy('createdAt', 'desc'), limit(30));
    const snap    = await getDocs(q);
    debateComments = snap.docs.map(d => ({ id: d.id, ...d.data() }));
    renderDebate();
  } catch(e) {
    renderDebate();
  }
}

function renderDebate() {
  const list    = $('debate-list');
  const countEl = $('debate-count');
  if (!list) return;

  if (!debateComments.length) {
    list.innerHTML = '<div class="debate-empty">Be the first to weigh in…</div>';
    if (countEl) countEl.textContent = '0 comments';
    return;
  }

  if (countEl) countEl.textContent = debateComments.length + ' comment' + (debateComments.length !== 1 ? 's' : '');
  const q = todayQuestion;

  list.innerHTML = debateComments.map(c => {
    const sideLabel = q ? q.options[c.side] : (c.side === 0 ? 'A' : 'B');
    const sideClass = c.side === 0 ? 'side-a' : 'side-b';
    const isYou     = c.uid === currentUser?.uid;
    return `
      <div class="comment-item">
        <div class="comment-avatar ${isYou ? 'you-avatar' : ''}">${c.initials || '?'}</div>
        <div class="comment-bubble ${isYou ? 'you-bubble' : ''}">
          <div class="comment-meta">
            <span class="comment-name">${c.name}</span>
            <span class="comment-side ${sideClass}">${sideLabel}</span>
          </div>
          <div class="comment-text">${c.text}</div>
        </div>
      </div>`;
  }).join('');
}

window.postComment = async function() {
  const input = $('debate-input');
  if (!input) return;
  const text = input.value.trim();
  if (!text || !currentUser) return;

  const today = getToday();
  const last  = userProfile.history && userProfile.history[0];
  const side  = last ? last.side : 0;

  const comment = {
    uid:      currentUser.uid,
    name:     userProfile.name || currentUser.displayName || 'Anonymous',
    initials: (userProfile.name || currentUser.displayName || 'AN').split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase(),
    side,
    text,
    createdAt: serverTimestamp(),
  };

  try {
    const colRef = collection(db, 'questions', today, 'comments');
    const newRef = doc(colRef);
    await setDoc(newRef, comment);
    debateComments.unshift({ id: newRef.id, ...comment, createdAt: new Date() });
    input.value = '';
    input.style.height = 'auto';
    renderDebate();
    showToast('Comment posted 🔥');
  } catch(e) {
    showToast('Could not post comment.');
  }
};

document.addEventListener('input', e => {
  if (e.target && e.target.id === 'debate-input') {
    e.target.style.height = 'auto';
    e.target.style.height = Math.min(e.target.scrollHeight, 100) + 'px';
  }
});

/* ── PAGE NAVIGATION ─────────────────────────────────────────── */
window.switchPage = function(page) {
  ['home','leaderboard','badges','profile'].forEach(p => {
    const pageEl = $('page-' + p);
    const tabEl  = $('tab-'  + p);
    if (pageEl) pageEl.classList.toggle('hidden', p !== page);
    if (tabEl)  tabEl.classList.toggle('active',  p === page);
  });
  if (page === 'profile')     updateProfileUI();
  if (page === 'badges')      loadBadges();
  if (page === 'leaderboard') loadLeaderboard('rarest');
};

/* ── LEADERBOARD ─────────────────────────────────────────────── */
window.switchLbTab = function(type) {
  document.querySelectorAll('.lb-tab').forEach((t, i) => {
    t.classList.toggle('active', ['rarest','streak','badges'][i] === type);
  });
  loadLeaderboard(type);
};

async function loadLeaderboard(type) {
  $('lb-list').innerHTML = `<div class="loading-state" style="padding:20px 0"><div class="spinner"></div></div>`;
  try {
    const field  = { rarest:'totalRare', streak:'streak', badges:'earnedBadges' }[type];
    const colRef = collection(db, 'users');
    const q      = query(colRef, orderBy(field === 'earnedBadges' ? 'totalPlayed' : field, 'desc'), limit(10));
    const snap   = await getDocs(q);
    const users  = snap.docs.map(d => d.data());

    // Make sure current user is in list
    const meInList = users.find(u => u.uid === currentUser?.uid);
    if (!meInList && userProfile) users.push(userProfile);

    const key   = { rarest:'totalRare', streak:'streak', badges:'earnedBadges' }[type];
    const label = { rarest:'rare answers', streak:'day streak', badges:'badges' }[type];

    users.sort((a, b) => {
      const av = Array.isArray(a[key]) ? a[key].length : (a[key] || 0);
      const bv = Array.isArray(b[key]) ? b[key].length : (b[key] || 0);
      return bv - av;
    });

    $('lb-list').innerHTML = users.map((u, i) => {
      const isYou  = u.uid === currentUser?.uid;
      const val    = Array.isArray(u[key]) ? u[key].length : (u[key] || 0);
      const init   = (u.name || 'AN').split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase();
      return `
        <div class="lb-item ${isYou ? 'you' : ''}">
          <div class="lb-rank ${i === 0 ? 'gold' : ''}">${i === 0 ? '✦' : i+1}</div>
          <div class="lb-avatar">${init}</div>
          <div class="lb-info">
            <div class="lb-name">${u.name || 'Anonymous'}${isYou ? ' (you)' : ''}</div>
            <div class="lb-detail">${val} ${label}</div>
          </div>
          <div class="lb-score">${val}</div>
        </div>`;
    }).join('');
  } catch(e) {
    $('lb-list').innerHTML = '<p style="color:var(--gray-400);padding:16px;text-align:center">Could not load leaderboard.</p>';
  }
}

/* ── BADGES ──────────────────────────────────────────────────── */
function loadBadges() {
  const earned = userProfile.earnedBadges || [];
  $('badges-grid').innerHTML = BADGES.map(b => {
    const isEarned = earned.includes(b.id);
    return `
      <div class="badge-card ${isEarned ? 'earned' : 'locked'}">
        <div class="badge-icon">${b.icon}</div>
        <div class="badge-name">${b.name}</div>
        <div class="badge-desc">${b.desc}</div>
      </div>`;
  }).join('');
}

function checkBadges() {
  const earned = userProfile.earnedBadges || [];
  BADGES.forEach(b => {
    if (!earned.includes(b.id) && b.cond(userProfile)) {
      earned.push(b.id);
      setTimeout(() => showToast(`Badge unlocked: ${b.icon} ${b.name}!`), 1200);
    }
  });
  userProfile.earnedBadges = earned;
}

/* ── PROFILE ─────────────────────────────────────────────────── */
function updateProfileUI() {
  if (!userProfile) return;
  const name     = userProfile.name || currentUser?.displayName || 'Anonymous';
  const initials = name.split(' ').map(w=>w[0]).join('').substring(0,2).toUpperCase();

  // Show Google photo if available
  const photoEl  = $('profile-photo');
  const avatarEl = $('profile-avatar');
  const photoURL = userProfile.photoURL || currentUser?.photoURL;
  if (photoURL && photoEl) {
    photoEl.src           = photoURL;
    photoEl.style.display = 'block';
    if (avatarEl) avatarEl.style.display = 'none';
  } else {
    if (avatarEl) { avatarEl.textContent = initials; avatarEl.style.display = 'flex'; }
    if (photoEl)  photoEl.style.display = 'none';
  }

  const nameEl   = $('profile-name');
  const handleEl = $('profile-handle');
  if (nameEl)   nameEl.textContent   = name;
  if (handleEl) handleEl.textContent = '@' + name.toLowerCase().replace(/\s+/g,'_');

  $('stat-played').textContent       = userProfile.totalPlayed || 0;
  $('stat-rare').textContent         = userProfile.totalRare   || 0;
  $('stat-badges-count').textContent = (userProfile.earnedBadges || []).length;

  const hist = (userProfile.history || []).slice(0, 15);
  $('history-list').innerHTML = hist.length
    ? hist.map(h => `
        <div class="history-item">
          <div class="history-pct ${h.isRare ? 'rare' : ''}">${h.pct}%</div>
          <div>
            <div class="history-q">"${h.question.length > 72 ? h.question.substring(0,72)+'…' : h.question}"</div>
            <div class="history-choice">${h.choice}</div>
            <div class="history-date">${h.date}</div>
          </div>
        </div>`).join('')
    : '<p class="history-empty">No answers yet — play today\'s question!</p>';
}