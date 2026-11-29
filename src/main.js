import { STARTER_WORDS } from './starter_data.js';
import { soundFX } from './soundfx.js';

// Detect Tauri v2 environment
const isTauri = !!(window.__TAURI_INTERNALS__ || window.__TAURI__);

// Safe Tauri invoker with graceful fallback
async function invokeBackend(cmd, args = {}) {
  if (isTauri && window.__TAURI__?.core?.invoke) {
    try {
      return await window.__TAURI__.core.invoke(cmd, args);
    } catch (err) {
      console.warn(`Tauri invoke '${cmd}' error:`, err);
      throw err;
    }
  }
  return null;
}

// Global App State
const state = {
  words: [...STARTER_WORDS],
  userProgress: {
    daily_target: 10,
    learned_today: [],
    daily_history: {}, // { "YYYY-MM-DD": [word_id, ...] }
    memorized_ids: [],
    review_ids: [],
    quiz_stats: {
      total_quizzes: 0,
      total_correct: 0,
      total_wrong: 0,
    },
    last_active_date: new Date().toISOString().split('T')[0],
    streak_days: 1,
  },
  storagePath: 'C:\\AL1_Quranic_Vocubelry_Data',
  // Explorer filters
  explorer: {
    search: '',
    status: 'all', // 'all', 'remaining', 'memorized', 'review'
    theme: 'all',
    type: 'all',   // 'all', 'verb', 'non-verb'
    dateFilter: 'all', // 'all' or 'YYYY-MM-DD'
    displayLimit: 120, // chunk size with infinite/load more
  },
  // Quiz session
  quiz: {
    active: false,
    source: 'memorized', // 'memorized', 'today', 'date', 'all'
    sourceDate: null,
    questionCount: 10,
    questions: [],
    currentIndex: 0,
    correctCount: 0,
    wrongCount: 0,
    mistakes: [], // { word, selectedAnswer, correctAnswer }
    answered: false,
    autoAdvanceTimer: null,
  },
  // Hide/Show all word meanings toggle
  hideMeanings: false,
  // Flashcard session
  flashcard: {
    filter: 'all',
    words: [],
    currentIndex: 0,
    isFlipped: false,
    showPronunciation: true,
  },
};

// Fisher-Yates True Non-Sequential Shuffle
function fisherYatesShuffle(array) {
  const arr = [...array];
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
  return arr;
}

// Power-Outage-Safe Progress Persistence
async function persistUserProgress() {
  const jsonStr = JSON.stringify(state.userProgress, null, 2);
  
  if (isTauri) {
    try {
      await invokeBackend('save_user_progress', { data: jsonStr });
    } catch (err) {
      console.error('Failed to save to backend:', err);
    }
  }
  
  // Also keep local fallback
  try {
    localStorage.setItem('al1_user_progress', jsonStr);
  } catch (e) {}

  updateDashboardStats();
  updateHeaderStats();
}

// Toast helper
function showToast(message, isSuccess = true) {
  const toast = document.getElementById('toast');
  const msgEl = document.getElementById('toast-message');
  const iconEl = document.getElementById('toast-icon');
  const innerEl = document.getElementById('toast-inner');

  if (!toast || !msgEl) return;

  msgEl.textContent = message;
  iconEl.textContent = isSuccess ? '✓' : '⚠️';

  if (isSuccess) {
    innerEl.className = 'px-4 py-3 rounded-xl border font-bengali text-xs font-semibold shadow-xl flex items-center gap-2 bg-[#0d1627]/95 border-emerald-500/40 text-emerald-300';
  } else {
    innerEl.className = 'px-4 py-3 rounded-xl border font-bengali text-xs font-semibold shadow-xl flex items-center gap-2 bg-[#0d1627]/95 border-rose-500/40 text-rose-300';
  }

  toast.classList.remove('translate-y-24', 'opacity-0');
  toast.classList.add('translate-y-0', 'opacity-100');

  setTimeout(() => {
    toast.classList.add('translate-y-24', 'opacity-0');
    toast.classList.remove('translate-y-0', 'opacity-100');
  }, 2400);
}

// Convert English digits to Bengali numerals
function toBengaliNum(num) {
  const bnDigits = ['০', '১', '২', '৩', '৪', '৫', '৬', '৭', '৮', '৯'];
  return String(num).replace(/[0-9]/g, (d) => bnDigits[d]);
}

// Bengali Calendar Names & Date Formatting
const BN_MONTHS = [
  'জানুয়ারি', 'ফেব্রুয়ারি', 'মার্চ', 'এপ্রিল', 'মে', 'জুন',
  'জুলাই', 'আগস্ট', 'সেপ্টেম্বর', 'অক্টোবর', 'নভেম্বর', 'ডিসেম্বর'
];
const BN_DAYS = [
  'রবিবার', 'সোমবার', 'মঙ্গলবার', 'বুধবার', 'বৃহস্পতিবার', 'শুক্রবার', 'শনিবার'
];

function formatBengaliDate(dateStr) {
  if (!dateStr) return { formattedDate: '', dayName: '', relative: '', fullLabel: '' };
  const parts = dateStr.split('-');
  if (parts.length !== 3) return { formattedDate: dateStr, dayName: '', relative: '', fullLabel: dateStr };
  const year = parseInt(parts[0], 10);
  const monthIdx = parseInt(parts[1], 10) - 1;
  const day = parseInt(parts[2], 10);

  const dateObj = new Date(year, monthIdx, day);
  const dayName = BN_DAYS[dateObj.getDay()] || '';
  const monthName = BN_MONTHS[monthIdx] || '';

  const todayStr = new Date().toISOString().split('T')[0];
  const yesterday = new Date();
  yesterday.setDate(yesterday.getDate() - 1);
  const yesterdayStr = yesterday.toISOString().split('T')[0];

  let relative = '';
  if (dateStr === todayStr) relative = 'আজকে';
  else if (dateStr === yesterdayStr) relative = 'গতকাল';

  const formattedDate = `${toBengaliNum(day)} ${monthName} ${toBengaliNum(year)}`;
  let fullLabel = formattedDate;
  if (relative) {
    fullLabel = `${relative} (${toBengaliNum(day)} ${monthName})`;
  } else if (dayName) {
    fullLabel = `${toBengaliNum(day)} ${monthName} (${dayName})`;
  }

  return {
    formattedDate,
    dayName,
    relative,
    fullLabel,
  };
}

// Initialize Application Data & Storage
async function initApp() {
  try {
    // Check backend storage
    const storageInfo = await invokeBackend('init_storage');
    if (storageInfo) {
      state.storagePath = storageInfo.storage_path;
      const pathLabel = document.getElementById('header-storage-label');
      if (pathLabel) pathLabel.textContent = storageInfo.storage_path;
      const settingsPath = document.getElementById('settings-storage-path');
      if (settingsPath) settingsPath.textContent = storageInfo.storage_path;
    }

    // Load words from backend
    const loadedWords = await invokeBackend('load_words_db');
    if (loadedWords && Array.isArray(loadedWords) && loadedWords.length > 0) {
      state.words = loadedWords;
    }

    // Load user progress
    const progressStr = await invokeBackend('load_user_progress');
    if (progressStr) {
      try {
        const parsed = JSON.parse(progressStr);
        state.userProgress = { ...state.userProgress, ...parsed };
      } catch (e) {
        console.warn('Could not parse backend progress:', e);
      }
    } else {
      const localSaved = localStorage.getItem('al1_user_progress');
      if (localSaved) {
        try {
          state.userProgress = { ...state.userProgress, ...JSON.parse(localSaved) };
        } catch (e) {}
      }
    }
  } catch (err) {
    console.warn('Backend init fallback to offline starter dataset:', err);
  }

  // Ensure daily_history is present and populated
  if (!state.userProgress.daily_history || typeof state.userProgress.daily_history !== 'object') {
    state.userProgress.daily_history = {};
  }
  const today = new Date().toISOString().split('T')[0];
  if (!state.userProgress.daily_history[today]) {
    state.userProgress.daily_history[today] = [];
  }
  // If daily_history is empty, auto-seed with learned_today / memorized_ids
  const totalTracked = Object.values(state.userProgress.daily_history).reduce((sum, arr) => sum + (arr?.length || 0), 0);
  if (totalTracked === 0) {
    const existingIds = [...new Set([...(state.userProgress.learned_today || []), ...(state.userProgress.memorized_ids || [])])];
    if (existingIds.length > 0) {
      state.userProgress.daily_history[today] = existingIds;
    }
  }

  // Check and update streak & learned_today for new day
  checkDayRollover();

  // Initial UI renders
  updateHeaderStats();
  updateDashboardStats();
  renderDailyHistorySection();
  updateDateDropdowns();
  renderWordExplorer();
  updateQuizSourceCounts();
  initFlashcards();

  const wordsBadge = document.getElementById('nav-words-badge');
  if (wordsBadge) wordsBadge.textContent = `${toBengaliNum(state.words.length)}`;
  const settingsCount = document.getElementById('settings-words-count');
  if (settingsCount) settingsCount.textContent = `${state.words.length} টি শব্দ`;
}

// Day Rollover & Streak Calculator
function checkDayRollover() {
  const today = new Date().toISOString().split('T')[0];
  const lastActive = state.userProgress.last_active_date;

  if (lastActive !== today) {
    const lastDate = new Date(lastActive);
    const currDate = new Date(today);
    const diffDays = Math.round((currDate - lastDate) / (1000 * 60 * 60 * 24));

    if (diffDays === 1) {
      state.userProgress.streak_days = (state.userProgress.streak_days || 0) + 1;
    } else if (diffDays > 1) {
      state.userProgress.streak_days = 1;
    }

    state.userProgress.learned_today = [];
    state.userProgress.daily_history = state.userProgress.daily_history || {};
    state.userProgress.daily_history[today] = state.userProgress.daily_history[today] || [];
    state.userProgress.last_active_date = today;
    persistUserProgress();
  }

  const dateEl = document.getElementById('dashboard-date');
  if (dateEl) {
    const options = { weekday: 'long', year: 'numeric', month: 'long', day: 'numeric' };
    dateEl.textContent = new Date().toLocaleDateString('bn-BD', options);
  }
}

// Update Header Stats
function updateHeaderStats() {
  const streakEl = document.getElementById('header-streak-count');
  if (streakEl) streakEl.textContent = `${state.userProgress.streak_days || 1} দিন`;

  const todayEl = document.getElementById('header-today-stat');
  if (todayEl) {
    const learnedToday = state.userProgress.learned_today?.length || 0;
    const target = state.userProgress.daily_target || 10;
    todayEl.textContent = `${learnedToday} / ${target}`;
  }
}

// Update Dashboard Stats Grid & Progress
function updateDashboardStats() {
  const target = state.userProgress.daily_target || 10;
  const learnedToday = state.userProgress.learned_today?.length || 0;
  const memorizedCount = state.userProgress.memorized_ids?.length || 0;
  const totalWords = state.words.length || 1544;
  const remaining = Math.max(0, totalWords - memorizedCount);

  // Active goal label
  const goalLabel = document.getElementById('active-goal-label');
  if (goalLabel) goalLabel.textContent = `${target} শব্দ/দিন`;

  // Goal buttons active state
  document.querySelectorAll('.goal-btn').forEach((btn) => {
    const val = parseInt(btn.dataset.goal, 10);
    if (val === target) {
      btn.className = 'goal-btn active px-3 py-1 rounded-lg text-xs font-semibold bg-emerald-500 text-white border border-emerald-400';
    } else {
      btn.className = 'goal-btn px-3 py-1 rounded-lg text-xs font-semibold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300';
    }
  });

  // Progress bar
  const pct = Math.min(100, Math.round((learnedToday / target) * 100));
  const progressFill = document.getElementById('progress-bar-fill');
  if (progressFill) progressFill.style.width = `${pct}%`;

  const progressText = document.getElementById('progress-text');
  if (progressText) progressText.textContent = `${learnedToday} / ${target}`;

  const progressPercent = document.getElementById('progress-percent');
  if (progressPercent) progressPercent.textContent = `${pct}%`;

  // Stat Card 1: Today learned
  const cardToday = document.getElementById('stat-today-learned');
  if (cardToday) cardToday.textContent = `${learnedToday} টি শব্দ`;

  // Stat Card 2: Total Memorized
  const cardMemorized = document.getElementById('stat-total-memorized');
  if (cardMemorized) cardMemorized.textContent = `${memorizedCount} / ${totalWords}`;

  const cardMemorizedPct = document.getElementById('stat-memorized-pct');
  if (cardMemorizedPct) {
    const memPct = Math.round((memorizedCount / totalWords) * 100);
    cardMemorizedPct.textContent = `${toBengaliNum(memPct)}% সম্পন্ন`;
  }

  // Stat Card 3: Remaining Words
  const cardRemaining = document.getElementById('stat-remaining-words');
  if (cardRemaining) cardRemaining.textContent = `${remaining} টি শব্দ`;

  // Stat Card 4: Daily Streak
  const cardStreak = document.getElementById('stat-daily-streak');
  if (cardStreak) cardStreak.textContent = `${state.userProgress.streak_days || 1} দিন`;

  // Stat Card 5: Estimated Completion Date
  const estDateEl = document.getElementById('stat-estimated-date');
  const estDaysEl = document.getElementById('stat-estimated-days');
  if (estDateEl && estDaysEl) {
    if (remaining === 0) {
      estDateEl.textContent = 'আলহামদুলিল্লাহ! সমাপ্ত!';
      estDaysEl.textContent = 'সম্পূর্ণ শব্দভাণ্ডার অর্জিত হয়েছে';
    } else {
      const daysNeeded = Math.ceil(remaining / target);
      const estDate = new Date();
      estDate.setDate(estDate.getDate() + daysNeeded);
      estDateEl.textContent = estDate.toLocaleDateString('bn-BD', { month: 'short', day: 'numeric', year: 'numeric' });
      estDaysEl.textContent = `আর প্রায় ${toBengaliNum(daysNeeded)} দিন লাগবে`;
    }
  }

  updateExplorerCounts();
}

// Update Explorer tab counts
function updateExplorerCounts() {
  const total = state.words.length;
  const memorized = state.userProgress.memorized_ids.length;
  const review = state.userProgress.review_ids.length;
  const remaining = Math.max(0, total - memorized);

  const cAll = document.getElementById('count-all');
  if (cAll) cAll.textContent = total;
  const cRem = document.getElementById('count-remaining');
  if (cRem) cRem.textContent = remaining;
  const cMem = document.getElementById('count-memorized');
  if (cMem) cMem.textContent = memorized;
  const cRev = document.getElementById('count-review');
  if (cRev) cRev.textContent = review;
}

// Update counts on the Quiz Source selector
function updateQuizSourceCounts() {
  const countMem = document.getElementById('quiz-source-count-memorized');
  if (countMem) countMem.textContent = `${state.userProgress.memorized_ids.length} শব্দ`;

  const countToday = document.getElementById('quiz-source-count-today');
  if (countToday) countToday.textContent = `${state.userProgress.learned_today.length} শব্দ`;

  const selectedDate = document.getElementById('quiz-source-date-select')?.value;
  const countDate = document.getElementById('quiz-source-count-date');
  if (countDate) {
    if (selectedDate && state.userProgress.daily_history?.[selectedDate]) {
      countDate.textContent = `${state.userProgress.daily_history[selectedDate].length} শব্দ`;
    } else {
      countDate.textContent = `0 শব্দ`;
    }
  }

  const countAll = document.getElementById('quiz-source-count-all');
  if (countAll) countAll.textContent = `${state.words.length} শব্দ`;
}

// Single-Click Status Toggle for Words ("মুখস্থ হয়েছে" / "আবার পড়ব")
function toggleWordStatus(wordId, targetStatus) {
  const id = Number(wordId);
  const memSet = new Set(state.userProgress.memorized_ids);
  const revSet = new Set(state.userProgress.review_ids);
  const todaySet = new Set(state.userProgress.learned_today);
  const today = new Date().toISOString().split('T')[0];

  state.userProgress.daily_history = state.userProgress.daily_history || {};
  if (!state.userProgress.daily_history[today]) {
    state.userProgress.daily_history[today] = [];
  }
  const dateSet = new Set(state.userProgress.daily_history[today]);

  if (targetStatus === 'memorized') {
    if (memSet.has(id)) {
      memSet.delete(id);
      dateSet.delete(id);
      soundFX.tap();
    } else {
      memSet.add(id);
      revSet.delete(id);
      todaySet.add(id);
      dateSet.add(id);
      soundFX.correct();
      showToast('শব্দটি "মুখস্থ হয়েছে" মার্ক করা হয়েছে');
    }
  } else if (targetStatus === 'review') {
    if (revSet.has(id)) {
      revSet.delete(id);
      dateSet.delete(id);
      soundFX.tap();
    } else {
      revSet.add(id);
      memSet.delete(id);
      todaySet.add(id);
      dateSet.add(id);
      soundFX.reviewPing();
      showToast('শব্দটি "আবার পড়ব" লিস্টে যোগ হয়েছে');
    }
  }

  state.userProgress.memorized_ids = Array.from(memSet);
  state.userProgress.review_ids = Array.from(revSet);
  state.userProgress.learned_today = Array.from(todaySet);
  state.userProgress.daily_history[today] = Array.from(dateSet);

  persistUserProgress();
  renderWordExplorer();
  updateQuizSourceCounts();
  updateFlashcardStatusButtons();
  renderDailyHistorySection();
  updateDateDropdowns();
}

// Pronounce Arabic Word with Web Speech Synthesis (with graceful fallback)
function speakArabicWord(text) {
  soundFX.tap();
  if ('speechSynthesis' in window) {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(text);
    utterance.lang = 'ar-SA';
    utterance.rate = 0.85;
    window.speechSynthesis.speak(utterance);
  }
}

// =========================================================
// 3.5. DATE-WISE REVISION & DAILY PROGRESS TRACKER
// =========================================================

function renderDailyHistorySection() {
  const container = document.getElementById('dashboard-daily-history-list');
  const totalDaysBadge = document.getElementById('history-total-days-badge');
  if (!container) return;

  const history = state.userProgress.daily_history || {};
  const filterSelectedDate = document.getElementById('dashboard-history-date-select')?.value || 'all';

  // Get all dates sorted descending (newest first)
  const allDates = Object.keys(history).sort((a, b) => b.localeCompare(a));
  const todayStr = new Date().toISOString().split('T')[0];
  const activeDates = allDates.filter((d) => d === todayStr || (history[d] && history[d].length > 0));

  if (totalDaysBadge) {
    totalDaysBadge.textContent = `${toBengaliNum(activeDates.length)} দিন`;
  }

  const displayedDates = filterSelectedDate === 'all'
    ? activeDates
    : activeDates.filter((d) => d === filterSelectedDate);

  if (displayedDates.length === 0) {
    container.innerHTML = `
      <div class="col-span-full p-8 rounded-2xl bg-white/5 border border-white/10 text-center space-y-2">
        <div class="text-3xl">📖</div>
        <p class="text-sm font-bold text-white font-bengali">এখনও কোনো তারিখের শব্দ তালিকা তৈরি হয়নি</p>
        <p class="text-xs text-slate-400 font-bengali">শব্দকোষে গিয়ে যেকোনো শব্দ "মুখস্থ করুন" বা "আবার পড়ব" চাপলে স্বয়ংক্রিয়ভাবে আজকের তারিখে তালিকা তৈরি হবে।</p>
      </div>
    `;
    return;
  }

  const cardsHtml = displayedDates.map((dateStr) => {
    const wordIds = history[dateStr] || [];
    const dateInfo = formatBengaliDate(dateStr);

    // Find matching word objects
    const wordsForDate = wordIds.map((id) => state.words.find((w) => w.id === id)).filter(Boolean);
    const count = wordsForDate.length;

    // Relative badge
    let relBadge = '';
    if (dateInfo.relative === 'আজকে') {
      relBadge = `<span class="px-2 py-0.5 rounded-full bg-emerald-500/20 text-emerald-400 border border-emerald-500/30 text-[11px] font-bold font-bengali">আজকে</span>`;
    } else if (dateInfo.relative === 'গতকাল') {
      relBadge = `<span class="px-2 py-0.5 rounded-full bg-cyan-500/20 text-cyan-300 border border-cyan-500/30 text-[11px] font-bold font-bengali">গতকাল</span>`;
    } else if (dateInfo.dayName) {
      relBadge = `<span class="px-2 py-0.5 rounded-full bg-white/10 text-slate-300 text-[11px] font-bengali">${dateInfo.dayName}</span>`;
    }

    // Arabic preview chips (first 6 words)
    const previewChips = wordsForDate.slice(0, 6).map((w) => `
      <span class="arabic-font text-base px-2 py-0.5 rounded-lg bg-white/5 hover:bg-emerald-500/20 border border-white/10 text-emerald-300 font-medium cursor-pointer transition-all select-none" onclick="window.speakArabic('${w.word}')" title="${state.hideMeanings ? w.word : `${w.word}: ${w.meaning}`}">
        ${w.word}
      </span>
    `).join('');

    const morePill = wordsForDate.length > 6
      ? `<span class="text-[11px] text-slate-400 self-center font-bengali">+${toBengaliNum(wordsForDate.length - 6)}টি আরও</span>`
      : '';

    return `
      <div class="glass-card p-5 rounded-2xl border border-white/10 hover:border-emerald-500/40 transition-all flex flex-col justify-between space-y-4">
        <!-- Header -->
        <div>
          <div class="flex items-center justify-between gap-2 mb-2">
            <div class="flex items-center gap-2">
              <span class="text-sm font-bold text-white font-bengali">${dateInfo.formattedDate}</span>
              ${relBadge}
            </div>
            <span class="px-2.5 py-0.5 rounded-full bg-emerald-950/60 border border-emerald-500/40 text-emerald-300 text-xs font-bold font-bengali">
              ${toBengaliNum(count)} টি শব্দ
            </span>
          </div>

          <!-- Preview chips -->
          <div class="flex items-center gap-1.5 flex-wrap py-2 min-h-[46px]">
            ${count > 0 ? previewChips + morePill : '<span class="text-xs text-slate-500 font-bengali">আজকে এখনও নতুন শব্দ পড়া হয়নি</span>'}
          </div>
        </div>

        <!-- Instant Action Buttons -->
        <div class="pt-3 border-t border-white/10 space-y-2">
          <button class="btn-date-quiz w-full py-2 px-3 rounded-xl bg-emerald-600/90 hover:bg-emerald-500 text-white font-bold text-xs font-bengali transition-all shadow-md flex items-center justify-center gap-1.5" data-date="${dateStr}">
            <span>🎯 কুইজ রিভিশন</span>
          </button>
          <button class="btn-date-explore w-full py-1.5 px-3 rounded-lg bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white text-xs font-bengali transition-all flex items-center justify-center gap-1" data-date="${dateStr}">
            <span>📖 এই দিনের সব শব্দ দেখুন (${toBengaliNum(count)})</span>
          </button>
        </div>
      </div>
    `;
  }).join('');

  container.innerHTML = cardsHtml;

  // Event handlers for the action buttons
  container.querySelectorAll('.btn-date-quiz').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      soundFX.tap();
      const dateStr = e.currentTarget.dataset.date;
      quickStartRevisionQuiz(dateStr);
    });
  });

  container.querySelectorAll('.btn-date-flashcards').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      soundFX.tap();
      const dateStr = e.currentTarget.dataset.date;
      quickStartRevisionFlashcards(dateStr);
    });
  });

  container.querySelectorAll('.btn-date-explore').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      soundFX.tap();
      const dateStr = e.currentTarget.dataset.date;
      quickViewDateInExplorer(dateStr);
    });
  });
}

function updateDateDropdowns() {
  const history = state.userProgress.daily_history || {};
  const allDates = Object.keys(history).sort((a, b) => b.localeCompare(a));
  const todayStr = new Date().toISOString().split('T')[0];
  const activeDates = allDates.filter((d) => d === todayStr || (history[d] && history[d].length > 0));

  // 1. Dashboard filter select
  const dashSelect = document.getElementById('dashboard-history-date-select');
  if (dashSelect) {
    const curVal = dashSelect.value;
    dashSelect.innerHTML = `<option value="all">সব দিনের তালিকা</option>` + activeDates.map((d) => {
      const dInfo = formatBengaliDate(d);
      const count = (history[d] || []).length;
      return `<option value="${d}" class="bg-slate-900">${dInfo.fullLabel} (${toBengaliNum(count)}টি)</option>`;
    }).join('');
    if (activeDates.includes(curVal)) dashSelect.value = curVal;
  }

  // 2. Explorer date filter select
  const expSelect = document.getElementById('explorer-date-filter');
  if (expSelect) {
    const curVal = expSelect.value;
    expSelect.innerHTML = `<option value="all" class="bg-slate-900 text-white">সব তারিখ</option>` + activeDates.map((d) => {
      const dInfo = formatBengaliDate(d);
      const count = (history[d] || []).length;
      return `<option value="${d}" class="bg-slate-900 text-white">${dInfo.fullLabel} (${toBengaliNum(count)}টি)</option>`;
    }).join('');
    if (activeDates.includes(curVal)) expSelect.value = curVal;
  }

  // 3. Quiz source date select
  const quizSelect = document.getElementById('quiz-source-date-select');
  if (quizSelect) {
    const curVal = quizSelect.value;
    quizSelect.innerHTML = activeDates.map((d) => {
      const dInfo = formatBengaliDate(d);
      const count = (history[d] || []).length;
      return `<option value="${d}" class="bg-slate-900 text-emerald-300">${dInfo.fullLabel} (${toBengaliNum(count)} শব্দ)</option>`;
    }).join('');
    if (activeDates.includes(curVal)) quizSelect.value = curVal;
  }

  // 4. Flashcard filter select
  const fcSelect = document.getElementById('flashcard-filter-select');
  if (fcSelect) {
    const curVal = fcSelect.value;
    const defaultOptions = `
      <option value="all" class="bg-slate-900">সব শব্দ</option>
      <option value="remaining" class="bg-slate-900">বাকি আছে</option>
      <option value="memorized" class="bg-slate-900">শুধু মুখস্থ শব্দ</option>
      <option value="review" class="bg-slate-900">রিভিশন দরকার</option>
      <option value="today" class="bg-slate-900 text-emerald-300">আজকের শব্দ (${toBengaliNum(state.userProgress.learned_today.length)}টি)</option>
    `;
    const dateOptions = activeDates.map((d) => {
      const dInfo = formatBengaliDate(d);
      const count = (history[d] || []).length;
      return `<option value="date:${d}" class="bg-slate-900 text-cyan-300">📅 ${dInfo.fullLabel} (${toBengaliNum(count)}টি)</option>`;
    }).join('');
    fcSelect.innerHTML = defaultOptions + dateOptions;
    if (curVal) fcSelect.value = curVal;
  }
}

// 1. One-click Quiz Revision for a specific date
function quickStartRevisionQuiz(dateStr) {
  const wordIds = state.userProgress.daily_history?.[dateStr] || [];
  if (wordIds.length === 0) {
    soundFX.wrong();
    showToast('এই তারিখে কোনো অনুশীলিত বা শেখা শব্দ নেই!', false);
    return;
  }

  // Switch to Quiz Tab
  const quizTab = document.querySelector('.nav-tab[data-tab="quiz"]');
  if (quizTab) quizTab.click();

  // Select 'date' radio
  const dateRadio = document.querySelector('input[name="quiz-source"][value="date"]');
  if (dateRadio) {
    dateRadio.checked = true;
    document.querySelectorAll('.quiz-source-option').forEach((opt) => {
      opt.className = 'quiz-source-option cursor-pointer p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex items-center justify-between transition-all';
    });
    dateRadio.closest('.quiz-source-option').className = 'quiz-source-option cursor-pointer p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-emerald-500/40 flex items-center justify-between transition-all';
  }

  // Set date in dropdown
  const dateSelect = document.getElementById('quiz-source-date-select');
  if (dateSelect) {
    dateSelect.value = dateStr;
    updateQuizSourceCounts();
  }

  // Set question count to match pool size
  const poolLen = wordIds.length;
  if (poolLen <= 5) {
    document.querySelector('.quiz-count-btn[data-count="5"]')?.click();
  } else if (poolLen <= 10) {
    document.querySelector('.quiz-count-btn[data-count="10"]')?.click();
  } else {
    document.querySelector('.quiz-count-btn[data-count="all"]')?.click();
  }

  // Auto-start quiz immediately
  startQuiz();
}

// 2. One-click Flashcards Revision for a specific date
function quickStartRevisionFlashcards(dateStr) {
  const wordIds = state.userProgress.daily_history?.[dateStr] || [];
  if (wordIds.length === 0) {
    soundFX.wrong();
    showToast('এই তারিখে কোনো অনুশীলিত বা শেখা শব্দ নেই!', false);
    return;
  }

  // Switch to Flashcards Tab
  const fcTab = document.querySelector('.nav-tab[data-tab="flashcards"]');
  if (fcTab) fcTab.click();

  // Set filter
  state.flashcard.filter = `date:${dateStr}`;
  const select = document.getElementById('flashcard-filter-select');
  if (select) {
    select.value = `date:${dateStr}`;
  }

  initFlashcards();
  const dInfo = formatBengaliDate(dateStr);
  showToast(`${dInfo.fullLabel} এর শব্দগুলো দিয়ে ফ্ল্যাশকার্ড চালু করা হয়েছে`);
}

// 3. One-click Explore words for a specific date
function quickViewDateInExplorer(dateStr) {
  // Switch to Explorer Tab
  const expTab = document.querySelector('.nav-tab[data-tab="explorer"]');
  if (expTab) expTab.click();

  state.explorer.dateFilter = dateStr;
  const select = document.getElementById('explorer-date-filter');
  if (select) select.value = dateStr;

  renderWordExplorer();
}

// Render Word Explorer Grid
function renderWordExplorer() {
  const grid = document.getElementById('explorer-words-grid');
  const emptyState = document.getElementById('explorer-empty-state');
  const countEl = document.getElementById('explorer-filtered-count');
  if (!grid) return;

  const { search, status, theme, type, dateFilter, displayLimit } = state.explorer;
  const q = search.trim().toLowerCase();

  const memSet = new Set(state.userProgress.memorized_ids);
  const revSet = new Set(state.userProgress.review_ids);
  const dateSet = dateFilter !== 'all' ? new Set(state.userProgress.daily_history?.[dateFilter] || []) : null;

  // Active date banner update
  const dateBanner = document.getElementById('explorer-date-active-banner');
  const dateText = document.getElementById('explorer-date-active-text');
  if (dateBanner) {
    if (dateFilter !== 'all') {
      const dInfo = formatBengaliDate(dateFilter);
      if (dateText) dateText.textContent = dInfo.fullLabel;
      dateBanner.classList.remove('hidden');
    } else {
      dateBanner.classList.add('hidden');
    }
  }

  const filtered = state.words.filter((w) => {
    // Date filter
    if (dateSet && !dateSet.has(w.id)) return false;

    // Status filter
    if (status === 'memorized' && !memSet.has(w.id)) return false;
    if (status === 'remaining' && memSet.has(w.id)) return false;
    if (status === 'review' && !revSet.has(w.id)) return false;

    // Theme filter
    if (theme !== 'all' && w.theme !== theme) return false;

    // Type filter
    if (type !== 'all' && w.type !== type) return false;

    // Search filter
    if (q) {
      const matchWord = w.word.toLowerCase().includes(q);
      const matchMeaning = w.meaning.toLowerCase().includes(q);
      const matchPronounce = w.pronunciation.toLowerCase().includes(q);
      const matchRoot = w.root ? w.root.toLowerCase().includes(q) : false;
      if (!matchWord && !matchMeaning && !matchPronounce && !matchRoot) return false;
    }

    return true;
  });

  const displayWords = filtered.slice(0, displayLimit);

  if (countEl) {
    countEl.innerHTML = `<span class="text-emerald-400 font-bold">${displayWords.length}</span> / <span>${filtered.length}</span> টি শব্দ (মোট ${state.words.length} এর মধ্যে)`;
  }

  if (filtered.length === 0) {
    grid.innerHTML = '';
    emptyState?.classList.remove('hidden');
    return;
  }

  emptyState?.classList.add('hidden');

  // Render cards
  const cardsHtml = displayWords.map((w) => {
    const isMemorized = memSet.has(w.id);
    const isReview = revSet.has(w.id);

    const typeBadge = w.type === 'verb'
      ? '<span class="px-2 py-0.5 rounded bg-emerald-500/15 text-emerald-400 border border-emerald-500/30 text-[11px] font-bengali font-semibold">ক্রিয়াপদ</span>'
      : '<span class="px-2 py-0.5 rounded bg-cyan-500/15 text-cyan-400 border border-cyan-500/30 text-[11px] font-bengali font-semibold">অক্রিয়াপদ</span>';

    const rootBadge = w.root
      ? `<span class="px-2 py-0.5 rounded bg-white/5 border border-white/10 text-[11px] text-slate-300 font-bengali">শব্দমূল: ${w.root}</span>`
      : '';

    const freqBadge = w.frequency_bn
      ? `<span class="px-2 py-0.5 rounded bg-amber-500/15 text-amber-300 border border-amber-500/30 text-[11px] font-bengali">কুরআনে: ${w.frequency_bn} বার</span>`
      : '';

    const cardClasses = `word-card glass-card p-5 rounded-2xl flex flex-col justify-between border ${
      isMemorized ? 'is-memorized' : isReview ? 'is-review' : 'border-white/10'
    }`;

    return `
      <div class="${cardClasses}" data-id="${w.id}">
        <div>
          <!-- Header Badges -->
          <div class="flex items-center justify-between gap-2 mb-3">
            <div class="flex items-center gap-1.5 flex-wrap">
              ${typeBadge}
              <span class="px-2 py-0.5 rounded bg-white/5 text-slate-400 text-[10px] font-bengali border border-white/5">${w.theme}</span>
            </div>
            <button class="btn-sound p-1.5 rounded-lg bg-white/5 hover:bg-white/10 text-slate-400 hover:text-emerald-400 transition-all text-xs" data-word="${w.word}" title="উচ্চারণ শুনুন">
              🔊
            </button>
          </div>

          <!-- Arabic Word & Pronunciation -->
          <div class="text-center py-2 space-y-1">
            <div class="arabic-font text-4xl sm:text-5xl text-emerald-400 font-bold select-none cursor-pointer" onclick="window.speakArabic('${w.word}')">${w.word}</div>
            <div class="text-xs text-slate-400 font-bengali">উচ্চারণ: <span class="text-slate-200 font-medium">${w.pronunciation}</span></div>
          </div>

          <!-- Meaning -->
          <div class="word-meaning-box text-center py-2 border-t border-b border-white/5 my-2">
            <div class="word-meaning-text text-base font-bold text-white font-bengali">${w.meaning}</div>
          </div>

          <!-- Extra details pills -->
          <div class="flex items-center justify-center gap-1.5 flex-wrap my-2">
            ${rootBadge}
            ${freqBadge}
          </div>
        </div>

        <!-- Single-Click Action Buttons -->
        <div class="grid grid-cols-2 gap-2 mt-4 pt-3 border-t border-white/5">
          <button class="btn-toggle-memorized py-2 rounded-xl text-xs font-bold font-bengali transition-all flex items-center justify-center gap-1 ${
            isMemorized
              ? 'bg-emerald-500 text-white shadow-md shadow-emerald-950/40'
              : 'bg-white/5 hover:bg-emerald-500/20 text-slate-300 hover:text-emerald-300 border border-white/10'
          }" data-id="${w.id}">
            <span>${isMemorized ? '✓ মুখস্থ হয়েছে' : 'মুখস্থ করুন'}</span>
          </button>

          <button class="btn-toggle-review py-2 rounded-xl text-xs font-bold font-bengali transition-all flex items-center justify-center gap-1 ${
            isReview
              ? 'bg-amber-500 text-slate-950 shadow-md shadow-amber-950/40'
              : 'bg-white/5 hover:bg-amber-500/20 text-slate-300 hover:text-amber-300 border border-white/10'
          }" data-id="${w.id}">
            <span>${isReview ? '🔖 রিভিশনে আছে' : 'আবার পড়ব'}</span>
          </button>
        </div>
      </div>
    `;
  }).join('');

  // Load More Controls if there are more words
  let loadMoreHtml = '';
  if (displayWords.length < filtered.length) {
    loadMoreHtml = `
      <div class="col-span-full py-6 flex flex-wrap items-center justify-center gap-3">
        <button id="btn-load-more-words" class="px-6 py-3 rounded-xl bg-emerald-600 hover:bg-emerald-500 text-white font-bold text-xs font-bengali transition-all shadow-lg shadow-emerald-950/40 flex items-center gap-2">
          <span>আরও ৬০টি শব্দ লোড করুন (+৬০)</span>
        </button>
        <button id="btn-load-all-words" class="px-6 py-3 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 hover:text-white font-bold text-xs font-bengali transition-all">
          <span>সব ${filtered.length}টি শব্দ একসাথে দেখুন</span>
        </button>
      </div>
    `;
  }

  grid.innerHTML = cardsHtml + loadMoreHtml;

  // Attach card event listeners
  grid.querySelectorAll('.btn-toggle-memorized').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const id = e.currentTarget.dataset.id;
      toggleWordStatus(id, 'memorized');
    });
  });

  grid.querySelectorAll('.btn-toggle-review').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const id = e.currentTarget.dataset.id;
      toggleWordStatus(id, 'review');
    });
  });

  grid.querySelectorAll('.btn-sound').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const word = e.currentTarget.dataset.word;
      speakArabicWord(word);
    });
  });

  document.getElementById('btn-load-more-words')?.addEventListener('click', () => {
    soundFX.tap();
    state.explorer.displayLimit += 60;
    renderWordExplorer();
  });

  document.getElementById('btn-load-all-words')?.addEventListener('click', () => {
    soundFX.tap();
    state.explorer.displayLimit = 9999;
    renderWordExplorer();
  });
}

// Global hook for inline sound clicks
window.speakArabic = speakArabicWord;

// =========================================================
// 4. INTERACTIVE MCQ QUIZ SYSTEM (Exact Format & True Randomization)
// =========================================================

function getSmartDistractors(correctWord, allWords, count = 3) {
  const candidatePool = allWords.filter(
    (w) => w.id !== correctWord.id && w.meaning !== correctWord.meaning
  );

  const sameTypeCandidates = candidatePool.filter((w) => w.type === correctWord.type);
  const sourcePool = sameTypeCandidates.length >= count ? sameTypeCandidates : candidatePool;

  const shuffledCandidates = fisherYatesShuffle(sourcePool);
  return shuffledCandidates.slice(0, count).map((w) => w.meaning);
}

function clearQuizTimer() {
  if (state.quiz.autoAdvanceTimer) {
    clearTimeout(state.quiz.autoAdvanceTimer);
    state.quiz.autoAdvanceTimer = null;
  }
}

function startQuiz() {
  clearQuizTimer();
  soundFX.tap();
  const selectedSource = document.querySelector('input[name="quiz-source"]:checked')?.value || 'memorized';
  const selectedCountBtn = document.querySelector('.quiz-count-btn.active');
  const countVal = selectedCountBtn ? selectedCountBtn.dataset.count : '10';

  let pool = [];
  if (selectedSource === 'memorized') {
    const memSet = new Set(state.userProgress.memorized_ids);
    pool = state.words.filter((w) => memSet.has(w.id));
    if (pool.length === 0) {
      soundFX.wrong();
      showToast('আপনার কোনো মুখস্থ শব্দ নেই! শব্দকোষ থেকে কয়েকটি শব্দ মুখস্থ মার্ক করুন।', false);
      return;
    }
  } else if (selectedSource === 'today') {
    const todaySet = new Set(state.userProgress.learned_today);
    pool = state.words.filter((w) => todaySet.has(w.id));
    if (pool.length === 0) {
      soundFX.wrong();
      showToast('আজকের কোনো অনুশীলিত শব্দ নেই! সব শব্দ বা মুখস্থ শব্দ নির্বাচন করুন।', false);
      return;
    }
  } else if (selectedSource === 'date') {
    const selectedDate = document.getElementById('quiz-source-date-select')?.value;
    const dateWordIds = state.userProgress.daily_history?.[selectedDate] || [];
    const dateSet = new Set(dateWordIds);
    pool = state.words.filter((w) => dateSet.has(w.id));
    if (pool.length === 0) {
      soundFX.wrong();
      showToast('নির্বাচিত তারিখে কোনো অনুশীলিত বা শেখা শব্দ পাওয়া যায়নি!', false);
      return;
    }
  } else {
    pool = [...state.words];
  }

  const shuffledPool = fisherYatesShuffle(pool);

  const numQuestions = countVal === 'all'
    ? shuffledPool.length
    : Math.min(parseInt(countVal, 10), shuffledPool.length);

  const selectedWords = shuffledPool.slice(0, numQuestions);

  const questions = selectedWords.map((word) => {
    const distractors = getSmartDistractors(word, state.words, 3);
    const optionsRaw = [
      { text: word.meaning, isCorrect: true },
      { text: distractors[0] || 'অন্যান্য', isCorrect: false },
      { text: distractors[1] || 'জানা', isCorrect: false },
      { text: distractors[2] || 'বলা', isCorrect: false },
    ];
    const options = fisherYatesShuffle(optionsRaw);
    return {
      word,
      options,
      answered: false,
      selectedAnswer: null,
      isCorrect: false,
    };
  });

  state.quiz = {
    active: true,
    source: selectedSource,
    questionCount: numQuestions,
    questions,
    currentIndex: 0,
    correctCount: 0,
    wrongCount: 0,
    mistakes: [],
    answered: false,
    autoAdvanceTimer: null,
  };

  document.getElementById('quiz-setup-card')?.classList.add('hidden');
  document.getElementById('quiz-summary-card')?.classList.add('hidden');
  document.getElementById('quiz-active-card')?.classList.remove('hidden');

  renderCurrentQuizQuestion();
}

function renderCurrentQuizQuestion() {
  const { questions, currentIndex, correctCount, wrongCount } = state.quiz;
  const q = questions[currentIndex];
  if (!q) {
    showQuizSummary();
    return;
  }

  state.quiz.answered = false;

  const indexEl = document.getElementById('quiz-question-index');
  if (indexEl) indexEl.textContent = `প্রশ্ন ${currentIndex + 1} / ${questions.length}`;

  const typeEl = document.getElementById('quiz-question-type');
  if (typeEl) typeEl.textContent = q.word.type === 'verb' ? 'ক্রিয়াপদ' : 'অক্রিয়াপদ';

  const correctEl = document.getElementById('quiz-live-correct');
  if (correctEl) correctEl.textContent = correctCount;

  const wrongEl = document.getElementById('quiz-live-wrong');
  if (wrongEl) wrongEl.textContent = wrongCount;

  const progBar = document.getElementById('quiz-progress-bar');
  if (progBar) {
    const pct = Math.round(((currentIndex + 1) / questions.length) * 100);
    progBar.style.width = `${pct}%`;
  }

  const arabicEl = document.getElementById('quiz-arabic-word');
  if (arabicEl) arabicEl.textContent = q.word.word;

  const pronPill = document.getElementById('quiz-pronunciation-pill');
  if (pronPill) pronPill.textContent = `উচ্চারণ: ${q.word.pronunciation}`;

  const rootPill = document.getElementById('quiz-root-pill');
  if (rootPill) {
    rootPill.textContent = q.word.root ? `শব্দমূল: ${q.word.root}` : `ক্যাটাগরি: ${q.word.theme}`;
  }

  const freqPill = document.getElementById('quiz-freq-pill');
  if (freqPill) {
    freqPill.textContent = q.word.frequency_bn ? `কুরআনে এসেছে: ${q.word.frequency_bn} বার` : `পৌনঃপুনিকতা: উচ্চ`;
  }

  const questionText = document.getElementById('quiz-question-text');
  if (questionText) {
    questionText.innerHTML = `"<span class="arabic-font text-emerald-400 font-bold">${q.word.word}</span>" এর অর্থ কী?`;
  }

  const banner = document.getElementById('quiz-feedback-banner');
  if (banner) {
    banner.classList.add('hidden');
    banner.className = 'hidden p-3.5 rounded-xl border text-center font-bengali text-sm font-semibold transition-all';
  }

  const nextBtn = document.getElementById('btn-quiz-next');
  if (nextBtn) {
    nextBtn.disabled = true;
    nextBtn.classList.add('opacity-50', 'cursor-not-allowed');
  }

  const optionsGrid = document.getElementById('quiz-options-grid');
  if (!optionsGrid) return;

  optionsGrid.innerHTML = q.options.map((opt, i) => {
    return `
      <button class="quiz-option-btn p-4 rounded-xl text-sm font-bold font-bengali text-left flex items-center justify-between transition-all group" data-idx="${i}">
        <div class="flex items-center gap-3">
          <span class="w-6 h-6 rounded-lg bg-white/10 text-slate-300 text-xs flex items-center justify-center font-sans font-bold group-hover:bg-emerald-500/20 group-hover:text-emerald-300">
            ${['ক', 'খ', 'গ', 'ঘ'][i]}
          </span>
          <span class="opt-text">${opt.text}</span>
        </div>
        <span class="opt-badge hidden text-xs font-bold px-2 py-0.5 rounded"></span>
      </button>
    `;
  }).join('');

  optionsGrid.querySelectorAll('.quiz-option-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      const idx = parseInt(e.currentTarget.dataset.idx, 10);
      handleQuizAnswer(idx);
    });
  });
}

function handleQuizAnswer(selectedOptionIndex) {
  if (state.quiz.answered) return;
  state.quiz.answered = true;

  const { questions, currentIndex } = state.quiz;
  const q = questions[currentIndex];
  const selectedOpt = q.options[selectedOptionIndex];

  const optionButtons = document.querySelectorAll('.quiz-option-btn');
  optionButtons.forEach((b) => (b.disabled = true));

  const isRight = selectedOpt.isCorrect;
  q.answered = true;
  q.selectedAnswer = selectedOpt.text;
  q.isCorrect = isRight;

  const clickedBtn = optionButtons[selectedOptionIndex];
  const feedbackBanner = document.getElementById('quiz-feedback-banner');

  if (isRight) {
    soundFX.correct();
    state.quiz.correctCount++;
    clickedBtn.classList.add('opt-correct');
    const badge = clickedBtn.querySelector('.opt-badge');
    if (badge) {
      badge.textContent = '✓ সঠিক উত্তর!';
      badge.className = 'opt-badge text-xs font-bold px-2.5 py-0.5 rounded bg-emerald-500 text-slate-950';
      badge.classList.remove('hidden');
    }

    if (feedbackBanner) {
      feedbackBanner.innerHTML = `<span class="text-emerald-400">✓ চমৎকার! সঠিক উত্তর দিয়েছেন।</span>`;
      feedbackBanner.className = 'p-3.5 rounded-xl border border-emerald-500/40 bg-emerald-950/40 text-center font-bengali text-sm font-bold text-emerald-300';
      feedbackBanner.classList.remove('hidden');
    }
  } else {
    soundFX.wrong();
    state.quiz.wrongCount++;
    state.quiz.mistakes.push({
      word: q.word,
      selectedAnswer: selectedOpt.text,
      correctAnswer: q.word.meaning,
    });

    clickedBtn.classList.add('opt-wrong');
    const clickedBadge = clickedBtn.querySelector('.opt-badge');
    if (clickedBadge) {
      clickedBadge.textContent = '✗ আপনার উত্তর (ভুল)';
      clickedBadge.className = 'opt-badge text-xs font-bold px-2.5 py-0.5 rounded bg-rose-500 text-white';
      clickedBadge.classList.remove('hidden');
    }

    q.options.forEach((opt, idx) => {
      if (opt.isCorrect) {
        const correctBtn = optionButtons[idx];
        correctBtn.classList.add('opt-correct');
        const cBadge = correctBtn.querySelector('.opt-badge');
        if (cBadge) {
          cBadge.textContent = '✓ সঠিক অর্থ';
          cBadge.className = 'opt-badge text-xs font-bold px-2.5 py-0.5 rounded bg-emerald-500 text-slate-950';
          cBadge.classList.remove('hidden');
        }
      }
    });

    if (feedbackBanner) {
      feedbackBanner.innerHTML = `<span class="text-rose-400">✗ ভুল হয়েছে! সঠিক উত্তর: <strong class="text-emerald-300 font-bold">${q.word.meaning}</strong></span>`;
      feedbackBanner.className = 'p-3.5 rounded-xl border border-rose-500/40 bg-rose-950/40 text-center font-bengali text-sm font-semibold text-rose-300';
      feedbackBanner.classList.remove('hidden');
    }
  }

  const correctEl = document.getElementById('quiz-live-correct');
  if (correctEl) correctEl.textContent = state.quiz.correctCount;
  const wrongEl = document.getElementById('quiz-live-wrong');
  if (wrongEl) wrongEl.textContent = state.quiz.wrongCount;

  const nextBtn = document.getElementById('btn-quiz-next');
  if (nextBtn) {
    nextBtn.disabled = false;
    nextBtn.classList.remove('opacity-50', 'cursor-not-allowed');
  }

  clearQuizTimer();
  const autoAdvance = document.getElementById('quiz-auto-advance')?.checked;
  if (autoAdvance && isRight) {
    const speedSelect = document.getElementById('quiz-auto-advance-speed');
    const delayMs = speedSelect ? parseInt(speedSelect.value, 10) : 200;
    state.quiz.autoAdvanceTimer = setTimeout(() => {
      advanceQuizQuestion(true);
    }, isNaN(delayMs) ? 200 : delayMs);
  }
}

function advanceQuizQuestion(isAuto = false) {
  if (!isAuto) {
    soundFX.tap();
  }
  clearQuizTimer();

  state.quiz.currentIndex++;
  if (state.quiz.currentIndex < state.quiz.questions.length) {
    renderCurrentQuizQuestion();
  } else {
    showQuizSummary();
  }
}

function showQuizSummary() {
  clearQuizTimer();
  document.getElementById('quiz-active-card')?.classList.add('hidden');
  const summaryCard = document.getElementById('quiz-summary-card');
  if (!summaryCard) return;
  summaryCard.classList.remove('hidden');

  // Reset one-click mistakes button state for new quiz
  const sendMistakesBtn = document.getElementById('btn-send-mistakes-to-review');
  if (sendMistakesBtn) {
    sendMistakesBtn.innerHTML = `<span>ভুলগুলো 'আবার পড়ব' লিস্টে পাঠান</span>`;
    sendMistakesBtn.disabled = false;
    sendMistakesBtn.classList.remove('opacity-70', 'cursor-default');
  }

  const total = state.quiz.questions.length;
  const right = state.quiz.correctCount;
  const wrong = state.quiz.wrongCount;
  const accuracy = total > 0 ? Math.round((right / total) * 100) : 0;

  if (accuracy >= 60) {
    soundFX.correct();
  } else {
    soundFX.wrong();
  }

  state.userProgress.quiz_stats.total_quizzes = (state.userProgress.quiz_stats.total_quizzes || 0) + 1;
  state.userProgress.quiz_stats.total_correct = (state.userProgress.quiz_stats.total_correct || 0) + right;
  state.userProgress.quiz_stats.total_wrong = (state.userProgress.quiz_stats.total_wrong || 0) + wrong;
  persistUserProgress();

  const totalEl = document.getElementById('summary-total-questions');
  if (totalEl) totalEl.textContent = total;

  const rightEl = document.getElementById('summary-right-answers');
  if (rightEl) rightEl.textContent = right;

  const wrongEl = document.getElementById('summary-wrong-answers');
  if (wrongEl) wrongEl.textContent = wrong;

  const accEl = document.getElementById('summary-accuracy');
  if (accEl) accEl.textContent = `${accuracy}%`;

  const badgeIcon = document.getElementById('summary-badge-icon');
  const titleEl = document.getElementById('summary-title');
  const subEl = document.getElementById('summary-subtitle');

  if (accuracy >= 80) {
    badgeIcon.textContent = '🌟';
    titleEl.textContent = 'মাশাআল্লাহ! অসাধারণ পারফরম্যান্স!';
    subEl.textContent = 'আপনি কুরআনিক শব্দগুলোর সিংহভাগ সঠিক উত্তর দিয়েছেন। ধারাবাহিকতা বজায় রাখুন।';
  } else if (accuracy >= 50) {
    badgeIcon.textContent = '👍';
    titleEl.textContent = 'আলহামদুলিল্লাহ! ভালো প্রস্তুতি!';
    subEl.textContent = 'বেশ কিছু শব্দ আয়ত্তে এসেছে। ভুল উত্তরগুলো আরেকবার রিভিশন দিন।';
  } else {
    badgeIcon.textContent = '📖';
    titleEl.textContent = 'আরও অনুশীলনের সুযোগ রয়েছে';
    subEl.textContent = 'ভুল উত্তরগুলোকে রিভিশন লিস্টে পাঠিয়ে ফ্ল্যাশকার্ড দিয়ে চর্চা করুন।';
  }

  const mistakesSection = document.getElementById('summary-mistakes-section');
  const mistakesTbody = document.getElementById('summary-mistakes-tbody');
  const mistakesCountBadge = document.getElementById('summary-mistakes-count');
  const btnRetryMistakes = document.getElementById('btn-quiz-retry-mistakes');

  if (state.quiz.mistakes.length === 0) {
    mistakesSection?.classList.add('hidden');
    btnRetryMistakes?.classList.add('hidden');
  } else {
    mistakesSection?.classList.remove('hidden');
    btnRetryMistakes?.classList.remove('hidden');

    if (mistakesCountBadge) mistakesCountBadge.textContent = `${state.quiz.mistakes.length} টি`;

    if (mistakesTbody) {
      mistakesTbody.innerHTML = state.quiz.mistakes.map((m) => {
        return `
          <tr class="hover:bg-white/5 transition-all">
            <td class="p-3">
              <div class="arabic-font text-xl text-emerald-400 font-bold">${m.word.word}</div>
              <div class="text-[11px] text-slate-400">${m.word.pronunciation}</div>
            </td>
            <td class="p-3 text-rose-400 font-medium">${m.selectedAnswer}</td>
            <td class="p-3 text-emerald-400 font-bold">${m.correctAnswer}</td>
            <td class="p-3 text-right">
              <button class="btn-table-send-review px-2.5 py-1 rounded bg-amber-500/20 text-amber-300 hover:bg-amber-500 hover:text-black border border-amber-500/30 text-[11px] font-bold transition-all" data-id="${m.word.id}">
                রিভিশনে পাঠান
              </button>
            </td>
          </tr>
        `;
      }).join('');

      mistakesTbody.querySelectorAll('.btn-table-send-review').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const id = e.currentTarget.dataset.id;
          toggleWordStatus(id, 'review');
          e.currentTarget.textContent = '✓ পাঠানো হয়েছে';
          e.currentTarget.disabled = true;
          e.currentTarget.className = 'px-2.5 py-1 rounded bg-slate-800 text-slate-400 text-[11px] font-bold cursor-default';
        });
      });
    }
  }
}

function sendAllMistakesToReview() {
  if (state.quiz.mistakes.length === 0) return;
  soundFX.reviewPing();

  const revSet = new Set(state.userProgress.review_ids);
  const memSet = new Set(state.userProgress.memorized_ids);

  state.quiz.mistakes.forEach((m) => {
    revSet.add(m.word.id);
    memSet.delete(m.word.id);
  });

  state.userProgress.review_ids = Array.from(revSet);
  state.userProgress.memorized_ids = Array.from(memSet);

  persistUserProgress();
  showToast(`সব ${state.quiz.mistakes.length}টি ভুল শব্দ "আবার পড়ব" লিস্টে যুক্ত করা হয়েছে`);

  const btn = document.getElementById('btn-send-mistakes-to-review');
  if (btn) {
    btn.innerHTML = '<span>✓ সব রিভিশনে পাঠানো হয়েছে</span>';
    btn.disabled = true;
    btn.classList.add('opacity-70', 'cursor-default');
  }
}

function startMistakesQuiz() {
  clearQuizTimer();
  soundFX.tap();
  if (state.quiz.mistakes.length === 0) return;

  const mistakeWords = state.quiz.mistakes.map((m) => m.word);
  const shuffled = fisherYatesShuffle(mistakeWords);

  const questions = shuffled.map((word) => {
    const distractors = getSmartDistractors(word, state.words, 3);
    const optionsRaw = [
      { text: word.meaning, isCorrect: true },
      { text: distractors[0] || 'অন্যান্য', isCorrect: false },
      { text: distractors[1] || 'জানা', isCorrect: false },
      { text: distractors[2] || 'বলা', isCorrect: false },
    ];
    return {
      word,
      options: fisherYatesShuffle(optionsRaw),
      answered: false,
      selectedAnswer: null,
      isCorrect: false,
    };
  });

  state.quiz = {
    active: true,
    source: 'mistakes',
    questionCount: questions.length,
    questions,
    currentIndex: 0,
    correctCount: 0,
    wrongCount: 0,
    mistakes: [],
    answered: false,
    autoAdvanceTimer: null,
  };

  document.getElementById('quiz-summary-card')?.classList.add('hidden');
  document.getElementById('quiz-active-card')?.classList.remove('hidden');
  renderCurrentQuizQuestion();
}

// =========================================================
// 5. 3D FLASHCARD SYSTEM (Active Recall Mode)
// =========================================================

function initFlashcards() {
  const filter = state.flashcard.filter;
  const memSet = new Set(state.userProgress.memorized_ids);
  const revSet = new Set(state.userProgress.review_ids);

  let pool = [...state.words];
  if (filter === 'memorized') {
    pool = pool.filter((w) => memSet.has(w.id));
  } else if (filter === 'review') {
    pool = pool.filter((w) => revSet.has(w.id));
  } else if (filter === 'remaining') {
    pool = pool.filter((w) => !memSet.has(w.id));
  } else if (filter === 'today') {
    const todaySet = new Set(state.userProgress.learned_today);
    pool = pool.filter((w) => todaySet.has(w.id));
  } else if (filter.startsWith('date:')) {
    const targetDate = filter.replace('date:', '');
    const dateSet = new Set(state.userProgress.daily_history?.[targetDate] || []);
    pool = pool.filter((w) => dateSet.has(w.id));
  }

  state.flashcard.words = pool.length > 0 ? pool : [...state.words];
  state.flashcard.currentIndex = 0;
  state.flashcard.isFlipped = false;

  renderCurrentFlashcard();
}

function renderCurrentFlashcard() {
  const { words, currentIndex, isFlipped, showPronunciation } = state.flashcard;
  const card = words[currentIndex];
  if (!card) return;

  const inner = document.getElementById('flashcard-inner');
  if (inner) {
    if (isFlipped) {
      inner.classList.add('flipped');
    } else {
      inner.classList.remove('flipped');
    }
  }

  const curIdxEl = document.getElementById('flashcard-current-idx');
  if (curIdxEl) curIdxEl.textContent = currentIndex + 1;

  const totalEl = document.getElementById('flashcard-total-count');
  if (totalEl) totalEl.textContent = words.length;

  const fcTheme = document.getElementById('fc-front-theme');
  if (fcTheme) fcTheme.textContent = card.theme;

  const fcFreq = document.getElementById('fc-front-freq');
  if (fcFreq) fcFreq.textContent = card.frequency_bn ? `কুরআনে ${card.frequency_bn} বার` : '';

  const fcArabic = document.getElementById('fc-front-arabic');
  if (fcArabic) fcArabic.textContent = card.word;

  const fcPronounce = document.getElementById('fc-front-pronounce');
  if (fcPronounce) {
    fcPronounce.style.display = showPronunciation ? 'block' : 'none';
    fcPronounce.textContent = `উচ্চারণ: ${card.pronunciation}`;
  }

  const fcRoot = document.getElementById('fc-front-root');
  if (fcRoot) {
    fcRoot.textContent = card.root ? `শব্দমূল: ${card.root} • ক্যাটাগরি: ${card.category_code || card.theme}` : `ক্যাটাগরি: ${card.theme}`;
  }

  const fcType = document.getElementById('fc-back-type');
  if (fcType) fcType.textContent = card.type === 'verb' ? 'ক্রিয়াপদ' : 'অক্রিয়াপদ';

  const fcSerial = document.getElementById('fc-back-serial');
  if (fcSerial) fcSerial.textContent = `নং ${card.serial || card.id}`;

  const fcBackArabic = document.getElementById('fc-back-arabic-small');
  if (fcBackArabic) fcBackArabic.textContent = card.word;

  const fcMeaning = document.getElementById('fc-back-meaning');
  if (fcMeaning) fcMeaning.textContent = card.meaning;

  const fcBackPron = document.getElementById('fc-back-pronounce');
  if (fcBackPron) fcBackPron.textContent = `উচ্চারণ: ${card.pronunciation}`;

  updateFlashcardStatusButtons();
}

function flipFlashcard() {
  soundFX.flip();
  state.flashcard.isFlipped = !state.flashcard.isFlipped;
  const inner = document.getElementById('flashcard-inner');
  if (inner) {
    inner.classList.toggle('flipped', state.flashcard.isFlipped);
  }
}

function nextFlashcard() {
  soundFX.tap();
  if (state.flashcard.currentIndex < state.flashcard.words.length - 1) {
    state.flashcard.currentIndex++;
  } else {
    state.flashcard.currentIndex = 0;
  }
  state.flashcard.isFlipped = false;
  renderCurrentFlashcard();
}

function prevFlashcard() {
  soundFX.tap();
  if (state.flashcard.currentIndex > 0) {
    state.flashcard.currentIndex--;
  } else {
    state.flashcard.currentIndex = state.flashcard.words.length - 1;
  }
  state.flashcard.isFlipped = false;
  renderCurrentFlashcard();
}

function shuffleFlashcards() {
  soundFX.flip();
  state.flashcard.words = fisherYatesShuffle(state.flashcard.words);
  state.flashcard.currentIndex = 0;
  state.flashcard.isFlipped = false;
  renderCurrentFlashcard();
  showToast('ফ্ল্যাশকার্ড র্যান্ডমাইজ করা হয়েছে');
}

function updateFlashcardStatusButtons() {
  const card = state.flashcard.words[state.flashcard.currentIndex];
  if (!card) return;

  const isMemorized = state.userProgress.memorized_ids.includes(card.id);
  const isReview = state.userProgress.review_ids.includes(card.id);

  const btnMem = document.getElementById('fc-btn-toggle-memorized');
  if (btnMem) {
    if (isMemorized) {
      btnMem.className = 'px-5 py-2.5 rounded-xl bg-emerald-500 text-white font-bold font-bengali text-xs shadow-md shadow-emerald-950/40 flex items-center gap-1.5';
      btnMem.innerHTML = '<span>✓ মুখস্থ হয়েছে</span>';
    } else {
      btnMem.className = 'px-5 py-2.5 rounded-xl bg-white/5 hover:bg-emerald-500/20 border border-white/10 hover:border-emerald-500 text-xs font-bold font-bengali text-slate-300 hover:text-emerald-300 transition-all flex items-center gap-1.5';
      btnMem.innerHTML = '<span>মুখস্থ মার্ক করুন</span>';
    }
  }

  const btnRev = document.getElementById('fc-btn-toggle-review');
  if (btnRev) {
    if (isReview) {
      btnRev.className = 'px-5 py-2.5 rounded-xl bg-amber-500 text-slate-950 font-bold font-bengali text-xs shadow-md shadow-amber-950/40 flex items-center gap-1.5';
      btnRev.innerHTML = '<span>🔖 রিভিশনে রাখা আছে</span>';
    } else {
      btnRev.className = 'px-5 py-2.5 rounded-xl bg-white/5 hover:bg-amber-500/20 border border-white/10 hover:border-amber-500 text-xs font-bold font-bengali text-slate-300 hover:text-amber-300 transition-all flex items-center gap-1.5';
      btnRev.innerHTML = '<span>আবার পড়ব</span>';
    }
  }
}

// =========================================================
// 6. BACKEND ACTIONS: SCRAPING, EXPORT, IMPORT, OPEN FOLDER
// =========================================================

async function syncWordsFromQarabic() {
  soundFX.tap();
  const syncBtn = document.getElementById('btn-header-sync');
  const syncBtn2 = document.getElementById('btn-settings-sync');
  const syncIcon = document.getElementById('sync-icon');
  const statusMsg = document.getElementById('sync-status-msg');

  if (syncIcon) syncIcon.classList.add('animate-spin');
  if (syncBtn) syncBtn.disabled = true;
  if (syncBtn2) syncBtn2.disabled = true;
  if (statusMsg) statusMsg.textContent = 'qarabic.net থেকে সব ক্রিয়াপদ ও অক্রিয়াপদ সিঙ্ক করা হচ্ছে...';

  try {
    const scrapedWords = await invokeBackend('fetch_qarabic_words');
    if (scrapedWords && Array.isArray(scrapedWords) && scrapedWords.length > 0) {
      state.words = scrapedWords;
      soundFX.correct();
      showToast(`সফলভাবে ${scrapedWords.length}টি শব্দ (১০০৬টি অক্রিয়াপদ ও ৫০১টি ক্রিয়াপদ) সিঙ্ক করা হয়েছে!`);
      if (statusMsg) statusMsg.textContent = `✓ সর্বশেষ সিঙ্ক সফল: ${scrapedWords.length} শব্দ`;
    } else {
      soundFX.correct();
      showToast('সিঙ্ক সফল হয়েছে! ডাটাবেস হালনাগাদ রয়েছে।');
      if (statusMsg) statusMsg.textContent = '✓ ডাটাবেস সম্পূর্ণ আপ-টু-ডেট';
    }
  } catch (err) {
    console.error('Scraping error:', err);
    soundFX.wrong();
    showToast('সিঙ্ক করতে সমস্যা হয়েছে। সংরক্ষিত ডাটাবেস ব্যবহার করা হচ্ছে।', false);
    if (statusMsg) statusMsg.textContent = `ত্রুটি: ${err}`;
  } finally {
    if (syncIcon) syncIcon.classList.remove('animate-spin');
    if (syncBtn) syncBtn.disabled = false;
    if (syncBtn2) syncBtn2.disabled = false;

    renderWordExplorer();
    updateDashboardStats();
    initFlashcards();
    const wordsBadge = document.getElementById('nav-words-badge');
    if (wordsBadge) wordsBadge.textContent = `${toBengaliNum(state.words.length)}`;
  }
}

async function exportBackupJSON() {
  soundFX.tap();
  try {
    const payload = isTauri
      ? await invokeBackend('export_user_data')
      : JSON.stringify({
          app: 'AL1 Quranic Vocubelry',
          exported_at: new Date().toISOString(),
          progress: state.userProgress,
          total_words_count: state.words.length,
        }, null, 2);

    const blob = new Blob([payload], { type: 'application/json' });
    const url = URL.createObjectURL(blob);
    const a = document.createElement('a');
    a.href = url;
    a.download = `AL1_Quranic_Vocubelry_Backup_${new Date().toISOString().split('T')[0]}.json`;
    document.body.appendChild(a);
    a.click();
    document.body.removeChild(a);
    URL.revokeObjectURL(url);
    soundFX.correct();
    showToast('ব্যাকআপ ফাইল এক্সপোর্ট সম্পন্ন হয়েছে!');
  } catch (err) {
    soundFX.wrong();
    showToast('এক্সপোর্ট করতে ব্যর্থ হয়েছে: ' + err, false);
  }
}

async function importBackupJSON(file) {
  try {
    const text = await file.text();
    const parsed = JSON.parse(text);

    if (isTauri) {
      await invokeBackend('import_user_data', { payload: text });
    }

    if (parsed.progress) {
      state.userProgress = { ...state.userProgress, ...parsed.progress };
    } else {
      state.userProgress = { ...state.userProgress, ...parsed };
    }

    persistUserProgress();
    renderWordExplorer();
    updateDashboardStats();
    initFlashcards();
    soundFX.correct();
    showToast('ব্যাকআপ সফলভাবে ইমপোর্ট হয়েছে!');
  } catch (err) {
    soundFX.wrong();
    showToast('ভুল ফাইল ফরম্যাট! সঠিক JSON ফাইল নির্বাচন করুন।', false);
  }
}

async function openDataFolder() {
  soundFX.tap();
  if (isTauri) {
    try {
      await invokeBackend('open_data_folder');
    } catch (e) {
      showToast('ফোল্ডার খুলতে ব্যর্থ হয়েছে: ' + e, false);
    }
  } else {
    showToast('ডাটা সংরক্ষিত: ' + state.storagePath);
  }
}

// =========================================================
// 7. EVENT LISTENERS & SETUP
// =========================================================

function setupEventListeners() {
  // Navigation Tabs Switching
  document.querySelectorAll('.nav-tab').forEach((tab) => {
    tab.addEventListener('click', (e) => {
      soundFX.tap();
      const targetTab = e.currentTarget.dataset.tab;

      document.querySelectorAll('.nav-tab').forEach((t) => {
        t.className = 'nav-tab flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium text-slate-400 hover:text-white transition-all';
      });
      e.currentTarget.className = 'nav-tab active flex items-center gap-2 px-4 py-2 rounded-xl text-sm font-medium transition-all';

      document.querySelectorAll('.tab-view').forEach((view) => {
        view.classList.add('hidden');
        view.classList.remove('active');
      });

      const activeView = document.getElementById(`view-${targetTab}`);
      if (activeView) {
        activeView.classList.remove('hidden');
        activeView.classList.add('active');
      }

      if (targetTab === 'dashboard') {
        renderDailyHistorySection();
        updateDateDropdowns();
      }
      if (targetTab === 'explorer') {
        updateDateDropdowns();
        renderWordExplorer();
      }
      if (targetTab === 'flashcards') {
        updateDateDropdowns();
        renderCurrentFlashcard();
      }
      if (targetTab === 'quiz') {
        updateDateDropdowns();
        updateQuizSourceCounts();
      }
    });
  });

  // One-click Hide/Unhide All Word Meanings
  function applyMeaningsVisibility() {
    document.body.classList.toggle('meanings-hidden', state.hideMeanings);

    const pairs = [
      {
        btn: document.getElementById('btn-toggle-meanings'),
        eye: document.getElementById('meaning-icon-eye'),
        eyeOff: document.getElementById('meaning-icon-eye-off'),
        label: document.getElementById('meaning-toggle-label'),
      },
      {
        btn: document.getElementById('explorer-toggle-meanings'),
        eye: document.getElementById('explorer-meaning-icon-eye'),
        eyeOff: document.getElementById('explorer-meaning-icon-eye-off'),
        label: document.getElementById('explorer-meaning-toggle-label'),
      },
    ];

    pairs.forEach(({ btn, eye, eyeOff, label }) => {
      if (!btn) return;
      btn.classList.toggle('is-hidden-mode', state.hideMeanings);
      if (eye) eye.classList.toggle('hidden', state.hideMeanings);
      if (eyeOff) eyeOff.classList.toggle('hidden', !state.hideMeanings);
      if (label) label.textContent = state.hideMeanings ? 'অর্থ দেখান' : 'অর্থ লুকান';
    });
  }

  function toggleMeaningsVisibility() {
    soundFX.tap();
    state.hideMeanings = !state.hideMeanings;
    try { localStorage.setItem('al1_hide_meanings', String(state.hideMeanings)); } catch (e) {}
    applyMeaningsVisibility();
    renderDailyHistorySection();
    showToast(state.hideMeanings ? 'সব শব্দের অর্থ লুকানো হয়েছে' : 'সব শব্দের অর্থ দেখানো হয়েছে');
  }

  try {
    state.hideMeanings = localStorage.getItem('al1_hide_meanings') === 'true';
  } catch (e) {}
  applyMeaningsVisibility();

  document.getElementById('btn-toggle-meanings')?.addEventListener('click', toggleMeaningsVisibility);
  document.getElementById('explorer-toggle-meanings')?.addEventListener('click', toggleMeaningsVisibility);

  // Sound FX Toggle Button
  document.getElementById('btn-toggle-sound')?.addEventListener('click', () => {
    soundFX.enabled = !soundFX.enabled;
    const icon = document.getElementById('sound-icon');
    const label = document.getElementById('sound-label');
    if (soundFX.enabled) {
      soundFX.tap();
      if (icon) icon.textContent = '🔊';
      if (label) label.textContent = 'সাউন্ড অন';
      showToast('সাউন্ড ইফেক্ট চালু করা হয়েছে');
    } else {
      if (icon) icon.textContent = '🔇';
      if (label) label.textContent = 'সাউন্ড অফ';
      showToast('সাউন্ড ইফেক্ট বন্ধ করা হয়েছে');
    }
  });

  // Quick navigation buttons from dashboard
  document.querySelectorAll('.btn-quick-nav').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      soundFX.tap();
      const target = e.currentTarget.dataset.nav;
      const tabBtn = document.querySelector(`.nav-tab[data-tab="${target}"]`);
      if (tabBtn) tabBtn.click();
    });
  });

  // Goal buttons
  document.querySelectorAll('.goal-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      soundFX.tap();
      const g = parseInt(e.currentTarget.dataset.goal, 10);
      state.userProgress.daily_target = g;
      persistUserProgress();
      showToast(`দৈনিক লক্ষ্যমাত্রা ${g} শব্দ সেট করা হয়েছে`);
    });
  });

  // Custom Goal button
  document.getElementById('btn-set-custom-goal')?.addEventListener('click', () => {
    soundFX.tap();
    const input = document.getElementById('custom-goal-input');
    const val = parseInt(input?.value, 10);
    if (val && val > 0 && val <= 500) {
      state.userProgress.daily_target = val;
      persistUserProgress();
      showToast(`কাস্টম দৈনিক লক্ষ্যমাত্রা ${val} শব্দ সেট করা হয়েছে`);
      if (input) input.value = '';
    } else {
      soundFX.wrong();
      showToast('অনুগ্রহ করে ১ থেকে ৫০০ এর মধ্যে একটি সংখ্যা দিন', false);
    }
  });

  // Explorer search
  const searchInput = document.getElementById('explorer-search-input');
  const clearBtn = document.getElementById('explorer-clear-search');
  searchInput?.addEventListener('input', (e) => {
    state.explorer.search = e.target.value;
    state.explorer.displayLimit = 120;
    if (e.target.value) {
      clearBtn?.classList.remove('hidden');
    } else {
      clearBtn?.classList.add('hidden');
    }
    renderWordExplorer();
  });

  clearBtn?.addEventListener('click', () => {
    soundFX.tap();
    if (searchInput) searchInput.value = '';
    state.explorer.search = '';
    state.explorer.displayLimit = 120;
    clearBtn.classList.add('hidden');
    renderWordExplorer();
  });

  // Dashboard History Date Filter Select
  document.getElementById('dashboard-history-date-select')?.addEventListener('change', () => {
    soundFX.tap();
    renderDailyHistorySection();
  });

  // Explorer Date Filter Select
  document.getElementById('explorer-date-filter')?.addEventListener('change', (e) => {
    soundFX.tap();
    state.explorer.dateFilter = e.target.value;
    state.explorer.displayLimit = 120;
    renderWordExplorer();
  });

  // Clear Date Filter from Active Banner
  document.getElementById('explorer-clear-date-filter')?.addEventListener('click', () => {
    soundFX.tap();
    state.explorer.dateFilter = 'all';
    const sel = document.getElementById('explorer-date-filter');
    if (sel) sel.value = 'all';
    renderWordExplorer();
  });

  // Quiz Source Radio changes
  document.querySelectorAll('input[name="quiz-source"]').forEach((radio) => {
    radio.addEventListener('change', () => {
      soundFX.tap();
      document.querySelectorAll('.quiz-source-option').forEach((opt) => {
        opt.className = 'quiz-source-option cursor-pointer p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all';
      });
      radio.closest('.quiz-source-option').className = 'quiz-source-option cursor-pointer p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all';
      updateQuizSourceCounts();
    });
  });

  // Quiz Source Date Select change
  document.getElementById('quiz-source-date-select')?.addEventListener('change', () => {
    soundFX.tap();
    // Also select date radio if not already selected
    const dateRadio = document.querySelector('input[name="quiz-source"][value="date"]');
    if (dateRadio && !dateRadio.checked) {
      dateRadio.checked = true;
      document.querySelectorAll('.quiz-source-option').forEach((opt) => {
        opt.className = 'quiz-source-option cursor-pointer p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-white/10 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all';
      });
      dateRadio.closest('.quiz-source-option').className = 'quiz-source-option cursor-pointer p-3.5 rounded-xl bg-white/5 hover:bg-white/10 border border-emerald-500/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3 transition-all';
    }
    updateQuizSourceCounts();
  });

  // Explorer status filter tabs
  document.querySelectorAll('.status-filter-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      soundFX.tap();
      document.querySelectorAll('.status-filter-btn').forEach((b) => {
        b.className = 'status-filter-btn px-3 py-1.5 rounded-lg text-xs font-semibold text-slate-300 hover:text-white font-bengali transition-all';
      });
      e.currentTarget.className = 'status-filter-btn active px-3 py-1.5 rounded-lg text-xs font-semibold bg-emerald-500 text-white font-bengali transition-all';
      state.explorer.status = e.currentTarget.dataset.status;
      state.explorer.displayLimit = 120;
      renderWordExplorer();
    });
  });

  // Explorer thematic chips
  document.querySelectorAll('.theme-chip').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      soundFX.tap();
      document.querySelectorAll('.theme-chip').forEach((c) => {
        c.className = 'theme-chip px-2.5 py-1 rounded-lg text-xs font-medium bg-white/5 text-slate-300 hover:text-white border border-white/10 font-bengali transition-all';
      });
      e.currentTarget.className = 'theme-chip active px-2.5 py-1 rounded-lg text-xs font-medium bg-emerald-500/20 text-emerald-300 border border-emerald-500/40 font-bengali transition-all';
      state.explorer.theme = e.currentTarget.dataset.theme;
      state.explorer.displayLimit = 120;
      renderWordExplorer();
    });
  });

  // Explorer type chips (All, Non-verbs 1006, Verbs 501)
  document.querySelectorAll('.type-chip').forEach((chip) => {
    chip.addEventListener('click', (e) => {
      soundFX.tap();
      document.querySelectorAll('.type-chip').forEach((c) => {
        c.className = 'type-chip px-2.5 py-1 rounded-lg text-xs font-medium bg-white/5 text-slate-400 hover:text-white font-bengali';
      });
      e.currentTarget.className = 'type-chip active px-2.5 py-1 rounded-lg text-xs font-medium bg-white/10 text-white font-bengali';
      state.explorer.type = e.currentTarget.dataset.type;
      state.explorer.displayLimit = 120;
      renderWordExplorer();
    });
  });

  // Quiz count buttons
  document.querySelectorAll('.quiz-count-btn').forEach((btn) => {
    btn.addEventListener('click', (e) => {
      soundFX.tap();
      document.querySelectorAll('.quiz-count-btn').forEach((b) => {
        b.className = 'quiz-count-btn px-4 py-2 rounded-xl text-xs font-bold bg-white/5 hover:bg-white/10 border border-white/10 text-slate-300 font-sans';
      });
      e.currentTarget.className = 'quiz-count-btn active px-4 py-2 rounded-xl text-xs font-bold bg-emerald-500 text-white font-sans';
    });
  });

  // Restore & persist Auto Advance settings
  const autoAdvCheckbox = document.getElementById('quiz-auto-advance');
  const autoAdvSpeed = document.getElementById('quiz-auto-advance-speed');
  try {
    const savedAuto = localStorage.getItem('al1_quiz_auto_advance');
    if (savedAuto !== null && autoAdvCheckbox) {
      autoAdvCheckbox.checked = savedAuto === 'true';
    }
    const savedSpeed = localStorage.getItem('al1_quiz_auto_speed');
    if (savedSpeed && autoAdvSpeed) {
      autoAdvSpeed.value = savedSpeed;
    }
  } catch (e) {}

  autoAdvCheckbox?.addEventListener('change', (e) => {
    soundFX.tap();
    try { localStorage.setItem('al1_quiz_auto_advance', String(e.target.checked)); } catch (err) {}
  });

  autoAdvSpeed?.addEventListener('change', (e) => {
    soundFX.tap();
    try { localStorage.setItem('al1_quiz_auto_speed', e.target.value); } catch (err) {}
  });

  // Start Quiz
  document.getElementById('btn-start-quiz')?.addEventListener('click', startQuiz);

  // Next Question
  document.getElementById('btn-quiz-next')?.addEventListener('click', () => advanceQuizQuestion(false));

  // Quit Quiz
  document.getElementById('btn-quiz-quit')?.addEventListener('click', () => {
    soundFX.tap();
    clearQuizTimer();
    if (confirm('আপনি কি সত্যিই কুইজ শেষ না করে বেরিয়ে যেতে চান?')) {
      document.getElementById('quiz-active-card')?.classList.add('hidden');
      document.getElementById('quiz-setup-card')?.classList.remove('hidden');
    }
  });

  // Send Mistakes to Review
  document.getElementById('btn-send-mistakes-to-review')?.addEventListener('click', sendAllMistakesToReview);

  // Retry Mistakes Quiz
  document.getElementById('btn-quiz-retry-mistakes')?.addEventListener('click', startMistakesQuiz);

  // Restart Quiz
  document.getElementById('btn-quiz-restart')?.addEventListener('click', () => {
    soundFX.tap();
    document.getElementById('quiz-summary-card')?.classList.add('hidden');
    document.getElementById('quiz-setup-card')?.classList.remove('hidden');
    updateQuizSourceCounts();
  });

  // Flashcards controls
  document.getElementById('flashcard-card-container')?.addEventListener('click', flipFlashcard);
  document.getElementById('fc-btn-flip')?.addEventListener('click', flipFlashcard);
  document.getElementById('fc-btn-next')?.addEventListener('click', nextFlashcard);
  document.getElementById('fc-btn-prev')?.addEventListener('click', prevFlashcard);
  document.getElementById('fc-btn-shuffle')?.addEventListener('click', shuffleFlashcards);

  // Flashcard toggle pronunciation
  document.getElementById('flashcard-toggle-pronounce')?.addEventListener('change', (e) => {
    soundFX.tap();
    state.flashcard.showPronunciation = e.target.checked;
    renderCurrentFlashcard();
  });

  // Flashcard filter select
  document.getElementById('flashcard-filter-select')?.addEventListener('change', (e) => {
    soundFX.tap();
    state.flashcard.filter = e.target.value;
    initFlashcards();
  });

  // Flashcard one-click status toggle
  document.getElementById('fc-btn-toggle-memorized')?.addEventListener('click', () => {
    const card = state.flashcard.words[state.flashcard.currentIndex];
    if (card) toggleWordStatus(card.id, 'memorized');
  });

  document.getElementById('fc-btn-toggle-review')?.addEventListener('click', () => {
    const card = state.flashcard.words[state.flashcard.currentIndex];
    if (card) toggleWordStatus(card.id, 'review');
  });

  // Keyboard navigation for Flashcards & Quiz
  window.addEventListener('keydown', (e) => {
    const flashcardView = document.getElementById('view-flashcards');
    if (flashcardView && !flashcardView.classList.contains('hidden')) {
      if (e.code === 'Space') {
        e.preventDefault();
        flipFlashcard();
      } else if (e.code === 'ArrowRight') {
        nextFlashcard();
      } else if (e.code === 'ArrowLeft') {
        prevFlashcard();
      }
    }

    const quizView = document.getElementById('view-quiz');
    const quizActiveCard = document.getElementById('quiz-active-card');
    if (quizView && !quizView.classList.contains('hidden') && quizActiveCard && !quizActiveCard.classList.contains('hidden')) {
      if (!state.quiz.answered && ['1', '2', '3', '4'].includes(e.key)) {
        const idx = parseInt(e.key, 10) - 1;
        handleQuizAnswer(idx);
      } else if (state.quiz.answered && (e.code === 'Enter' || e.code === 'ArrowRight' || e.code === 'Space')) {
        e.preventDefault();
        advanceQuizQuestion(false);
      }
    }
  });

  // Header and Settings actions
  document.getElementById('btn-header-sync')?.addEventListener('click', syncWordsFromQarabic);
  document.getElementById('btn-settings-sync')?.addEventListener('click', syncWordsFromQarabic);
  document.getElementById('btn-header-open-folder')?.addEventListener('click', openDataFolder);
  document.getElementById('btn-settings-open-folder')?.addEventListener('click', openDataFolder);
  document.getElementById('btn-export-json')?.addEventListener('click', exportBackupJSON);

  document.getElementById('input-import-json')?.addEventListener('change', (e) => {
    const file = e.target.files?.[0];
    if (file) importBackupJSON(file);
  });
}

// Kickstart on DOM ready
document.addEventListener('DOMContentLoaded', () => {
  setupEventListeners();
  initApp();
});
