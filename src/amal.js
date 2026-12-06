// Modular "আমল ও রিমাইন্ডার" (Amal & Reminders) Workspace Engine
// Persists separately to C:\AL1_Quranic_Vocubelry_Data\amal_reminders_data.json (+ localStorage fallback)

const AMAL_STORAGE_KEY = 'al1_amal_reminders_data';
const DEMO_SOUND_URL = './sounds/demo-reminder.wav';

const DEFAULT_AMAL_DATA = {
  amals: [
    {
      id: 'dorud',
      title: 'দরুদ শরীফ',
      arabic: 'اللَّهُمَّ صَلِّ عَلَى مُحَمَّدٍ',
      dailyTarget: 100,
      color: 'indigo',
      totalCount: 0,
      dailyCounts: {},
      isDefault: true,
    },
    {
      id: 'istighfar',
      title: 'ইস্তিগফার',
      arabic: 'أَسْتَغْفِرُ اللَّهَ',
      dailyTarget: 100,
      color: 'emerald',
      totalCount: 0,
      dailyCounts: {},
      isDefault: true,
    },
    {
      id: 'subhanallah',
      title: 'সুবহানাল্লাহ',
      arabic: 'سُبْحَانَ اللَّهِ',
      dailyTarget: 100,
      color: 'violet',
      totalCount: 0,
      dailyCounts: {},
      isDefault: true,
    },
  ],
  reminders: [
    {
      id: 'rem_default_dorud',
      amalId: 'dorud',
      title: 'দরুদ শরীফ পড়ুন',
      message: 'আল্লাহকে ভয় করো, সময় নষ্ট করো না',
      intervalMinutes: 30,
      enabled: false,
      soundType: 'demo',
      customSoundPath: '',
      customSoundName: '',
      nextTriggerAt: 0,
      lastTriggeredAt: 0,
      completedTodayCount: 0,
      completedDate: '',
    },
  ],
};

const AMAL_COLOR_STYLES = {
  indigo: {
    ring: 'rgba(99, 102, 241, 0.45)',
    bg: 'rgba(99, 102, 241, 0.16)',
    text: '#A5B4FC',
    glow: '0 0 18px rgba(99, 102, 241, 0.35)',
  },
  emerald: {
    ring: 'rgba(16, 185, 129, 0.45)',
    bg: 'rgba(16, 185, 129, 0.16)',
    text: '#6EE7B7',
    glow: '0 0 18px rgba(16, 185, 129, 0.32)',
  },
  violet: {
    ring: 'rgba(139, 92, 246, 0.45)',
    bg: 'rgba(139, 92, 246, 0.16)',
    text: '#DDD6FE',
    glow: '0 0 18px rgba(139, 92, 246, 0.35)',
  },
  amber: {
    ring: 'rgba(245, 158, 11, 0.45)',
    bg: 'rgba(245, 158, 11, 0.16)',
    text: '#FCD34D',
    glow: '0 0 18px rgba(245, 158, 11, 0.3)',
  },
  rose: {
    ring: 'rgba(244, 63, 94, 0.45)',
    bg: 'rgba(244, 63, 94, 0.16)',
    text: '#FDA4AF',
    glow: '0 0 18px rgba(244, 63, 94, 0.3)',
  },
  cyan: {
    ring: 'rgba(6, 182, 212, 0.45)',
    bg: 'rgba(6, 182, 212, 0.16)',
    text: '#67E8F9',
    glow: '0 0 18px rgba(6, 182, 212, 0.3)',
  },
};

export function createAmalModule(deps) {
  const {
    isTauri,
    invokeBackend,
    soundFX,
    showToast,
    toBengaliNum,
    formatBengaliDate,
    onSwitchToAmalWorkspace,
  } = deps;

  const amalState = {
    data: JSON.parse(JSON.stringify(DEFAULT_AMAL_DATA)),
    quickModalAmalId: null,
    selectedColor: 'indigo',
    newReminderSoundType: 'demo',
    newReminderSoundPath: '',
    newReminderSoundName: '',
    newReminderSoundDataUrl: '',
    audioCache: new Map(),
    schedulerTimer: null,
  };

  function getTodayStr() {
    return new Date().toISOString().split('T')[0];
  }

  async function persistAmalData() {
    const jsonStr = JSON.stringify(amalState.data, null, 2);
    if (isTauri) {
      try {
        await invokeBackend('save_amal_data', { data: jsonStr });
      } catch (err) {
        console.warn('Failed to save amal_reminders_data.json:', err);
      }
    }
    try {
      localStorage.setItem(AMAL_STORAGE_KEY, jsonStr);
    } catch (e) {}
  }

  async function loadAmalData() {
    let loaded = null;
    if (isTauri) {
      try {
        const raw = await invokeBackend('load_amal_data');
        if (raw && raw.trim()) loaded = JSON.parse(raw);
      } catch (e) {}
    }
    if (!loaded) {
      try {
        const localRaw = localStorage.getItem(AMAL_STORAGE_KEY);
        if (localRaw) loaded = JSON.parse(localRaw);
      } catch (e) {}
    }
    if (loaded && Array.isArray(loaded.amals)) {
      amalState.data = {
        amals: loaded.amals,
        reminders: Array.isArray(loaded.reminders) ? loaded.reminders : [],
      };
    } else {
      await persistAmalData();
    }

    // Reset daily reminder completion counters on day rollover & refresh schedules
    const today = getTodayStr();
    const now = Date.now();
    amalState.data.reminders.forEach((r) => {
      if (r.completedDate !== today) {
        r.completedDate = today;
        r.completedTodayCount = 0;
      }
      if (r.enabled && (!r.nextTriggerAt || r.nextTriggerAt <= now)) {
        r.nextTriggerAt = now + (Number(r.intervalMinutes) || 10) * 60_000;
      }
    });
  }

  async function requestNotificationPermissionIfNeeded() {
    if ('Notification' in window && Notification.permission === 'default') {
      try {
        await Notification.requestPermission();
      } catch (e) {}
    }
  }

  async function resolveCustomAudioUrl(path, inlineDataUrl = '') {
    if (inlineDataUrl) return inlineDataUrl;
    if (!path) return '';
    if (amalState.audioCache.has(path)) return amalState.audioCache.get(path);
    if (isTauri) {
      try {
        const dataUrl = await invokeBackend('read_audio_base64', { path });
        if (dataUrl) {
          amalState.audioCache.set(path, dataUrl);
          return dataUrl;
        }
      } catch (err) {
        console.warn('Could not load custom audio from disk:', err);
      }
    }
    return '';
  }

  async function playReminderAudio(soundType, customPath = '', inlineDataUrl = '') {
    try {
      let src = DEMO_SOUND_URL;
      if (soundType === 'custom' && (customPath || inlineDataUrl)) {
        const resolved = await resolveCustomAudioUrl(customPath, inlineDataUrl);
        if (resolved) src = resolved;
      }
      const audio = new Audio(src);
      audio.volume = 0.85;
      await audio.play();
    } catch (err) {
      soundFX.reminderChime();
    }
  }

  async function pickAudioFile() {
    if (isTauri && window.__TAURI__?.dialog?.open) {
      try {
        const selected = await window.__TAURI__.dialog.open({
          multiple: false,
          filters: [{ name: 'Audio Files', extensions: ['mp3', 'wav', 'ogg', 'm4a'] }],
        });
        if (selected && typeof selected === 'string') {
          const parts = selected.split(/[/\\]/);
          return {
            path: selected,
            name: parts[parts.length - 1] || 'custom-audio',
            dataUrl: '',
          };
        }
        return null;
      } catch (e) {}
    }

    // Browser / fallback file input
    return new Promise((resolve) => {
      const input = document.createElement('input');
      input.type = 'file';
      input.accept = '.mp3,.wav,.ogg,.m4a,audio/*';
      input.onchange = async () => {
        const file = input.files?.[0];
        if (!file) return resolve(null);
        const reader = new FileReader();
        reader.onload = () => {
          resolve({
            path: '',
            name: file.name,
            dataUrl: String(reader.result || ''),
          });
        };
        reader.readAsDataURL(file);
      };
      input.click();
    });
  }

  function addAmalCount(amalId, delta = 1) {
    const amount = Math.max(1, parseInt(delta, 10) || 1);
    const amal = amalState.data.amals.find((a) => a.id === amalId);
    if (!amal) return;

    const today = getTodayStr();
    amal.dailyCounts = amal.dailyCounts || {};
    amal.dailyCounts[today] = (amal.dailyCounts[today] || 0) + amount;
    amal.totalCount = (amal.totalCount || 0) + amount;

    soundFX.tap();
    persistAmalData();
    renderAmalDashboard();
    renderAmalHistory();
    refreshQuickModalDisplay();
  }

  function openQuickTasbihModal(amalId, reminderTitle = '', reminderMessage = '') {
    const amal = amalState.data.amals.find((a) => a.id === amalId) || amalState.data.amals[0];
    if (!amal) return;
    amalState.quickModalAmalId = amal.id;

    const modal = document.getElementById('amal-quick-modal');
    const titleEl = document.getElementById('quick-modal-reminder-title');
    const msgEl = document.getElementById('quick-modal-reminder-msg');
    const amalTitleEl = document.getElementById('quick-modal-amal-title');
    const amalArabicEl = document.getElementById('quick-modal-amal-arabic');

    if (titleEl) titleEl.textContent = reminderTitle || amal.title;
    if (msgEl) msgEl.textContent = reminderMessage || 'তাসবিহ বাটনে ট্যাপ করে অথবা স্পেসবার চেপে গণনা করুন';
    if (amalTitleEl) amalTitleEl.textContent = amal.title;
    if (amalArabicEl) amalArabicEl.textContent = amal.arabic || '';

    refreshQuickModalDisplay();
    modal?.classList.remove('hidden');
  }

  function refreshQuickModalDisplay() {
    if (!amalState.quickModalAmalId) return;
    const amal = amalState.data.amals.find((a) => a.id === amalState.quickModalAmalId);
    if (!amal) return;
    const today = getTodayStr();
    const todayVal = amal.dailyCounts?.[today] || 0;

    const todayEl = document.getElementById('quick-modal-today-count');
    const totalEl = document.getElementById('quick-modal-total-count');
    if (todayEl) todayEl.textContent = toBengaliNum(todayVal);
    if (totalEl) totalEl.textContent = toBengaliNum(amal.totalCount || 0);
  }

  function fireReminder(reminder) {
    const today = getTodayStr();
    const now = Date.now();
    reminder.lastTriggeredAt = now;
    reminder.nextTriggerAt = now + (Number(reminder.intervalMinutes) || 10) * 60_000;
    if (reminder.completedDate !== today) {
      reminder.completedDate = today;
      reminder.completedTodayCount = 0;
    }
    reminder.completedTodayCount = (reminder.completedTodayCount || 0) + 1;
    persistAmalData();

    playReminderAudio(reminder.soundType, reminder.customSoundPath, reminder.customSoundDataUrl);

    // Native OS Desktop Notification
    if ('Notification' in window && Notification.permission === 'granted') {
      try {
        const notif = new Notification(reminder.title || 'আমল রিমাইন্ডার', {
          body: reminder.message || 'আপনার নির্ধারিত আমলের সময় হয়েছে।',
          silent: true,
        });
        notif.onclick = async () => {
          if (isTauri) {
            try {
              await invokeBackend('focus_main_window');
            } catch (e) {}
          } else {
            window.focus();
          }
          if (typeof onSwitchToAmalWorkspace === 'function') {
            onSwitchToAmalWorkspace();
          }
          openQuickTasbihModal(reminder.amalId, reminder.title, reminder.message);
        };
      } catch (e) {}
    }

    // Also surface the quick-counter modal inside the app
    openQuickTasbihModal(reminder.amalId, reminder.title, reminder.message);
    renderAmalDashboard();
    renderAmalReminders();
  }

  function formatCountdown(ms) {
    if (!ms || ms <= 0) return '00:00';
    const totalSec = Math.ceil(ms / 1000);
    const hrs = Math.floor(totalSec / 3600);
    const mins = Math.floor((totalSec % 3600) / 60);
    const secs = totalSec % 60;
    const pad = (n) => String(n).padStart(2, '0');
    if (hrs > 0) return `${pad(hrs)}:${pad(mins)}:${pad(secs)}`;
    return `${pad(mins)}:${pad(secs)}`;
  }

  function tickScheduler() {
    const now = Date.now();
    const today = getTodayStr();
    let nearestNext = null;

    for (const r of amalState.data.reminders) {
      if (!r.enabled) continue;
      if (!r.nextTriggerAt) {
        r.nextTriggerAt = now + (Number(r.intervalMinutes) || 10) * 60_000;
      }
      if (now >= r.nextTriggerAt) {
        fireReminder(r);
      }
      if (r.nextTriggerAt && (!nearestNext || r.nextTriggerAt < nearestNext)) {
        nearestNext = r.nextTriggerAt;
      }
    }

    const countdownEl = document.getElementById('amal-stat-next-countdown');
    if (countdownEl) {
      countdownEl.textContent = nearestNext ? formatCountdown(nearestNext - now) : 'নেই';
    }

    const activeCountEl = document.getElementById('amal-stat-active-reminders');
    if (activeCountEl) {
      activeCountEl.textContent = toBengaliNum(amalState.data.reminders.filter((r) => r.enabled).length);
    }

    const completedEl = document.getElementById('amal-stat-completed-reminders');
    if (completedEl) {
      const doneToday = amalState.data.reminders.reduce(
        (sum, r) => sum + (r.completedDate === today ? (r.completedTodayCount || 0) : 0),
        0
      );
      completedEl.textContent = toBengaliNum(doneToday);
    }
  }

  function renderAmalDashboard() {
    const today = getTodayStr();
    const dateEl = document.getElementById('amal-dashboard-date');
    if (dateEl) {
      dateEl.textContent = new Date().toLocaleDateString('bn-BD', {
        weekday: 'long',
        year: 'numeric',
        month: 'long',
        day: 'numeric',
      });
    }

    const totalToday = amalState.data.amals.reduce(
      (sum, a) => sum + (a.dailyCounts?.[today] || 0),
      0
    );
    const todayEl = document.getElementById('amal-stat-today-total');
    if (todayEl) todayEl.textContent = toBengaliNum(totalToday);

    const grid = document.getElementById('amal-cards-grid');
    if (grid) {
      grid.innerHTML = amalState.data.amals
        .map((a) => {
          const st = AMAL_COLOR_STYLES[a.color] || AMAL_COLOR_STYLES.indigo;
          const todayCount = a.dailyCounts?.[today] || 0;
          const target = Number(a.dailyTarget) || 0;
          const pct = target > 0 ? Math.min(100, Math.round((todayCount / target) * 100)) : 0;

          return `
            <div class="surface-card amal-card p-5 flex flex-col justify-between space-y-4" style="border-color: ${st.ring};">
              <div class="flex items-start justify-between gap-2">
                <div class="flex items-center gap-3 min-w-0">
                  <div class="w-10 h-10 rounded-xl flex items-center justify-center shrink-0" style="background: ${st.bg}; border: 1px solid ${st.ring}; color: ${st.text}; box-shadow: ${st.glow};">
                    <svg class="w-5 h-5" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.75" stroke-linecap="round" stroke-linejoin="round">
                      <path d="M12 3a6 6 0 0 0 9 9 9 9 0 1 1-9-9Z"/>
                    </svg>
                  </div>
                  <div class="min-w-0">
                    <h4 class="text-base font-bold text-[#F3F4F6] font-bengali truncate">${a.title}</h4>
                    ${a.arabic ? `<div class="arabic-font text-sm text-[#C4B5FD] truncate">${a.arabic}</div>` : ''}
                  </div>
                </div>
                ${
                  !a.isDefault
                    ? `<button class="btn-delete-amal icon-btn-xs text-rose-400" data-id="${a.id}" title="আমল মুছুন">✕</button>`
                    : ''
                }
              </div>

              <!-- Today & Lifetime Stats -->
              <div class="surface-inset p-3.5 space-y-2.5">
                <div class="flex items-center justify-between text-xs font-bengali">
                  <span class="text-[#9CA3AF]">আজকে: <strong class="text-lg font-bold text-[#F3F4F6] font-sans tabular-nums ml-1">${toBengaliNum(todayCount)}</strong>${target > 0 ? ` <span class="text-[#6B7280] tabular-nums">/ ${toBengaliNum(target)}</span>` : ''}</span>
                  <span class="text-[#9CA3AF]">সর্বমোট: <strong class="text-[#A5B4FC] font-sans tabular-nums">${toBengaliNum(a.totalCount || 0)}</strong></span>
                </div>
                ${
                  target > 0
                    ? `<div class="progress-track h-2"><div class="progress-fill" style="width: ${pct}%"></div></div>`
                    : ''
                }
              </div>

              <!-- Tactile Tap Tasbih + Manual Input -->
              <div class="flex items-center gap-3">
                <button class="tasbih-tap-btn shrink-0" data-amal-id="${a.id}" title="ট্যাপ করে +১ গণনা করুন">
                  <span class="text-base font-extrabold">+১</span>
                </button>

                <div class="flex-1 space-y-2 min-w-0">
                  <div class="flex items-center gap-1.5">
                    <input type="number" min="1" max="100000" placeholder="সংখ্যা (যেমন ৫০)" class="amal-manual-input input-compact w-full tabular-nums" data-amal-id="${a.id}" />
                    <button class="btn-amal-add-manual btn-primary-xs font-bengali shrink-0" data-amal-id="${a.id}">যোগ করুন</button>
                  </div>
                  <button class="btn-amal-open-quick btn-ghost w-full justify-center text-[11px] font-bengali py-1.5" data-amal-id="${a.id}">
                    ফোকাসড তাসবিহ ওপেন করুন
                  </button>
                </div>
              </div>
            </div>
          `;
        })
        .join('');

      grid.querySelectorAll('.tasbih-tap-btn').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const el = e.currentTarget;
          el.classList.remove('is-rippling');
          void el.offsetWidth;
          el.classList.add('is-rippling');
          addAmalCount(el.dataset.amalId, 1);
        });
      });

      grid.querySelectorAll('.btn-amal-add-manual').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const id = e.currentTarget.dataset.amalId;
          const input = grid.querySelector(`.amal-manual-input[data-amal-id="${id}"]`);
          const val = parseInt(input?.value, 10);
          if (val && val > 0) {
            addAmalCount(id, val);
            if (input) input.value = '';
            showToast(`${toBengaliNum(val)} বার যোগ করা হয়েছে`);
          } else {
            soundFX.wrong();
            showToast('সঠিক সংখ্যা লিখুন (১ বা তার বেশি)', false);
          }
        });
      });

      grid.querySelectorAll('.btn-amal-open-quick').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          soundFX.tap();
          openQuickTasbihModal(e.currentTarget.dataset.amalId);
        });
      });

      grid.querySelectorAll('.btn-delete-amal').forEach((btn) => {
        btn.addEventListener('click', (e) => {
          const id = e.currentTarget.dataset.id;
          amalState.data.amals = amalState.data.amals.filter((a) => a.id !== id);
          amalState.data.reminders = amalState.data.reminders.filter((r) => r.amalId !== id);
          persistAmalData();
          renderAmalDashboard();
          renderAmalReminders();
          renderAmalHistory();
          showToast('আমল মুছে ফেলা হয়েছে');
        });
      });
    }

    renderAmalHistoryGrid('amal-dashboard-history-list', 6);
    tickScheduler();
  }

  function renderAmalHistoryGrid(containerId, limit = 0, filterDate = 'all') {
    const container = document.getElementById(containerId);
    if (!container) return;

    const dateSet = new Set([getTodayStr()]);
    amalState.data.amals.forEach((a) => {
      Object.keys(a.dailyCounts || {}).forEach((d) => {
        if ((a.dailyCounts[d] || 0) > 0) dateSet.add(d);
      });
    });

    const sortedDates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));
    const filteredDates =
      filterDate === 'all' ? sortedDates : sortedDates.filter((d) => d === filterDate);
    const displayDates = limit > 0 ? filteredDates.slice(0, limit) : filteredDates;

    container.innerHTML = displayDates
      .map((dateStr) => {
        const dInfo = formatBengaliDate(dateStr);
        const rows = amalState.data.amals
          .map((a) => ({ title: a.title, count: a.dailyCounts?.[dateStr] || 0 }))
          .filter((x) => x.count > 0);
        const dayTotal = rows.reduce((s, x) => s + x.count, 0);

        return `
          <div class="surface-inset p-4 rounded-2xl space-y-3">
            <div class="flex items-center justify-between gap-2">
              <div>
                <div class="text-sm font-bold text-[#F3F4F6] font-bengali">${dInfo.formattedDate}${dInfo.relative ? ` — ${dInfo.relative}` : ''}</div>
                <div class="text-[11px] text-[#9CA3AF] font-bengali">${dInfo.dayName || ''}</div>
              </div>
              <span class="badge-accent tabular-nums">${toBengaliNum(dayTotal)} বার</span>
            </div>
            <div class="space-y-1.5 pt-2 border-t border-white/[0.08]">
              ${
                rows.length > 0
                  ? rows
                      .map(
                        (r) => `
                  <div class="flex items-center justify-between text-xs font-bengali">
                    <span class="text-[#D1D5DB]">${r.title}</span>
                    <span class="text-[#A5B4FC] font-semibold font-sans tabular-nums">${toBengaliNum(r.count)} বার</span>
                  </div>
                `
                      )
                      .join('')
                  : '<div class="text-xs text-[#6B7280] font-bengali">এই তারিখে এখনও কোনো আমল রেকর্ড হয়নি</div>'
              }
            </div>
          </div>
        `;
      })
      .join('');
  }

  function renderAmalHistory() {
    const select = document.getElementById('amal-history-date-select');
    const dateSet = new Set([getTodayStr()]);
    amalState.data.amals.forEach((a) => {
      Object.keys(a.dailyCounts || {}).forEach((d) => {
        if ((a.dailyCounts[d] || 0) > 0) dateSet.add(d);
      });
    });
    const sortedDates = Array.from(dateSet).sort((a, b) => b.localeCompare(a));

    if (select) {
      const cur = select.value || 'all';
      select.innerHTML =
        `<option value="all">সব দিনের তালিকা</option>` +
        sortedDates
          .map((d) => {
            const dInfo = formatBengaliDate(d);
            return `<option value="${d}" class="bg-[#111625]">${dInfo.fullLabel}</option>`;
          })
          .join('');
      if (sortedDates.includes(cur)) select.value = cur;
    }

    renderAmalHistoryGrid('amal-history-full-list', 0, select?.value || 'all');
  }

  function renderAmalReminders() {
    const amalSelect = document.getElementById('reminder-amal-select');
    if (amalSelect) {
      const prev = amalSelect.value;
      amalSelect.innerHTML = amalState.data.amals
        .map((a) => `<option value="${a.id}" class="bg-[#111625]">${a.title}</option>`)
        .join('');
      if (amalState.data.amals.some((a) => a.id === prev)) amalSelect.value = prev;
    }

    const listEl = document.getElementById('amal-reminders-list');
    if (!listEl) return;

    if (amalState.data.reminders.length === 0) {
      listEl.innerHTML = `<div class="surface-inset p-8 text-center text-xs text-[#9CA3AF] font-bengali">কোনো রিমাইন্ডার তৈরি করা হয়নি। উপর থেকে নতুন রিমাইন্ডার যোগ করুন।</div>`;
      return;
    }

    listEl.innerHTML = amalState.data.reminders
      .map((r) => {
        const linked = amalState.data.amals.find((a) => a.id === r.amalId);
        const soundLabel =
          r.soundType === 'custom' && r.customSoundName
            ? `কাস্টম: ${r.customSoundName}`
            : 'বিল্ট-ইন ডেমো সাউন্ড';

        return `
          <div class="surface-card p-5 flex flex-col lg:flex-row lg:items-center justify-between gap-4">
            <div class="space-y-1.5 min-w-0">
              <div class="flex items-center gap-2 flex-wrap">
                <span class="text-base font-bold text-[#F3F4F6] font-bengali">${r.title}</span>
                <span class="badge-accent font-bengali">${linked ? linked.title : 'আমল'}</span>
                <span class="badge-neutral font-bengali tabular-nums">প্রতি ${toBengaliNum(r.intervalMinutes)} মিনিট পর</span>
              </div>
              <p class="text-xs text-[#9CA3AF] font-bengali">${r.message}</p>
              <div class="text-[11px] text-[#A5B4FC] font-bengali">${soundLabel}</div>
            </div>

            <div class="flex items-center gap-2 flex-wrap shrink-0">
              <button class="btn-rem-pick-sound btn-ghost text-[11px] font-bengali" data-id="${r.id}">
                কাস্টম সাউন্ড নির্বাচন করুন
              </button>
              <button class="btn-rem-test-sound btn-ghost text-[11px] font-bengali" data-id="${r.id}">
                Test Sound
              </button>
              <button class="btn-rem-open-counter btn-secondary text-[11px] font-bengali" data-id="${r.id}">
                কাউন্টার
              </button>
              <label class="amal-switch" title="রিমাইন্ডার অন/অফ">
                <input type="checkbox" class="rem-toggle-input" data-id="${r.id}" ${r.enabled ? 'checked' : ''} />
                <span class="amal-switch-slider"></span>
              </label>
              <button class="btn-rem-delete icon-btn-xs text-rose-400" data-id="${r.id}" title="মুছুন">✕</button>
            </div>
          </div>
        `;
      })
      .join('');

    listEl.querySelectorAll('.rem-toggle-input').forEach((chk) => {
      chk.addEventListener('change', async (e) => {
        soundFX.tap();
        const id = e.currentTarget.dataset.id;
        const rem = amalState.data.reminders.find((x) => x.id === id);
        if (!rem) return;
        rem.enabled = e.currentTarget.checked;
        if (rem.enabled) {
          await requestNotificationPermissionIfNeeded();
          rem.nextTriggerAt = Date.now() + (Number(rem.intervalMinutes) || 10) * 60_000;
          showToast(`"${rem.title}" রিমাইন্ডার চালু হয়েছে`);
        } else {
          rem.nextTriggerAt = 0;
          showToast(`"${rem.title}" রিমাইন্ডার বন্ধ করা হয়েছে`);
        }
        persistAmalData();
        tickScheduler();
      });
    });

    listEl.querySelectorAll('.btn-rem-test-sound').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const rem = amalState.data.reminders.find((x) => x.id === e.currentTarget.dataset.id);
        if (rem) playReminderAudio(rem.soundType, rem.customSoundPath, rem.customSoundDataUrl);
      });
    });

    listEl.querySelectorAll('.btn-rem-pick-sound').forEach((btn) => {
      btn.addEventListener('click', async (e) => {
        const rem = amalState.data.reminders.find((x) => x.id === e.currentTarget.dataset.id);
        if (!rem) return;
        const picked = await pickAudioFile();
        if (picked) {
          rem.soundType = 'custom';
          rem.customSoundPath = picked.path;
          rem.customSoundName = picked.name;
          rem.customSoundDataUrl = picked.dataUrl;
          persistAmalData();
          renderAmalReminders();
          showToast(`সাউন্ড সেট হয়েছে: ${picked.name}`);
        }
      });
    });

    listEl.querySelectorAll('.btn-rem-open-counter').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const rem = amalState.data.reminders.find((x) => x.id === e.currentTarget.dataset.id);
        if (rem) openQuickTasbihModal(rem.amalId, rem.title, rem.message);
      });
    });

    listEl.querySelectorAll('.btn-rem-delete').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        const id = e.currentTarget.dataset.id;
        amalState.data.reminders = amalState.data.reminders.filter((x) => x.id !== id);
        persistAmalData();
        renderAmalReminders();
        tickScheduler();
        showToast('রিমাইন্ডার মুছে ফেলা হয়েছে');
      });
    });
  }

  function setupAmalEventListeners() {
    // Custom Amal Modal
    document.getElementById('btn-open-new-amal')?.addEventListener('click', () => {
      soundFX.tap();
      document.getElementById('amal-create-modal')?.classList.remove('hidden');
    });
    document.getElementById('btn-close-new-amal')?.addEventListener('click', () => {
      soundFX.tap();
      document.getElementById('amal-create-modal')?.classList.add('hidden');
    });

    document.querySelectorAll('.amal-color-opt').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        soundFX.tap();
        amalState.selectedColor = e.currentTarget.dataset.color || 'indigo';
        document.querySelectorAll('.amal-color-opt').forEach((b) => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
      });
    });

    document.getElementById('btn-save-new-amal')?.addEventListener('click', () => {
      const titleInput = document.getElementById('new-amal-title');
      const arabicInput = document.getElementById('new-amal-arabic');
      const targetInput = document.getElementById('new-amal-target');
      const title = titleInput?.value.trim();
      if (!title) {
        soundFX.wrong();
        showToast('অনুগ্রহ করে আমলের নাম লিখুন', false);
        return;
      }

      const newAmal = {
        id: 'amal_' + Date.now(),
        title,
        arabic: arabicInput?.value.trim() || '',
        dailyTarget: Math.max(0, parseInt(targetInput?.value, 10) || 0),
        color: amalState.selectedColor || 'indigo',
        totalCount: 0,
        dailyCounts: {},
        isDefault: false,
      };
      amalState.data.amals.push(newAmal);
      persistAmalData();

      if (titleInput) titleInput.value = '';
      if (arabicInput) arabicInput.value = '';
      if (targetInput) targetInput.value = '';
      document.getElementById('amal-create-modal')?.classList.add('hidden');

      soundFX.correct();
      renderAmalDashboard();
      renderAmalReminders();
      renderAmalHistory();
      showToast(`"${title}" আমল যোগ করা হয়েছে`);
    });

    // Reminder Interval Presets
    document.querySelectorAll('.reminder-interval-btn').forEach((btn) => {
      btn.addEventListener('click', (e) => {
        soundFX.tap();
        const mins = e.currentTarget.dataset.mins;
        const input = document.getElementById('reminder-interval-input');
        if (input) input.value = mins;
        document.querySelectorAll('.reminder-interval-btn').forEach((b) => b.classList.remove('active'));
        e.currentTarget.classList.add('active');
      });
    });

    document.getElementById('btn-pick-new-reminder-sound')?.addEventListener('click', async () => {
      const picked = await pickAudioFile();
      if (picked) {
        amalState.newReminderSoundType = 'custom';
        amalState.newReminderSoundPath = picked.path;
        amalState.newReminderSoundName = picked.name;
        amalState.newReminderSoundDataUrl = picked.dataUrl;
        const lbl = document.getElementById('new-reminder-sound-label');
        if (lbl) lbl.textContent = `নির্বাচিত: ${picked.name}`;
      }
    });

    document.getElementById('btn-reset-new-reminder-sound')?.addEventListener('click', () => {
      soundFX.tap();
      amalState.newReminderSoundType = 'demo';
      amalState.newReminderSoundPath = '';
      amalState.newReminderSoundName = '';
      amalState.newReminderSoundDataUrl = '';
      const lbl = document.getElementById('new-reminder-sound-label');
      if (lbl) lbl.textContent = 'বিল্ট-ইন ডেমো সাউন্ড';
    });

    document.getElementById('btn-test-new-reminder-sound')?.addEventListener('click', () => {
      playReminderAudio(
        amalState.newReminderSoundType,
        amalState.newReminderSoundPath,
        amalState.newReminderSoundDataUrl
      );
    });

    document.getElementById('btn-add-reminder')?.addEventListener('click', async () => {
      const amalId = document.getElementById('reminder-amal-select')?.value || amalState.data.amals[0]?.id;
      const title = document.getElementById('reminder-title-input')?.value.trim();
      const message = document.getElementById('reminder-message-input')?.value.trim();
      const intervalMinutes = Math.max(1, parseInt(document.getElementById('reminder-interval-input')?.value, 10) || 10);

      if (!title) {
        soundFX.wrong();
        showToast('রিমাইন্ডার শিরোনাম লিখুন', false);
        return;
      }

      await requestNotificationPermissionIfNeeded();
      const newRem = {
        id: 'rem_' + Date.now(),
        amalId,
        title,
        message: message || 'আপনার নির্ধারিত আমলের সময় হয়েছে',
        intervalMinutes,
        enabled: true,
        soundType: amalState.newReminderSoundType,
        customSoundPath: amalState.newReminderSoundPath,
        customSoundName: amalState.newReminderSoundName,
        customSoundDataUrl: amalState.newReminderSoundDataUrl,
        nextTriggerAt: Date.now() + intervalMinutes * 60_000,
        lastTriggeredAt: 0,
        completedTodayCount: 0,
        completedDate: getTodayStr(),
      };
      amalState.data.reminders.unshift(newRem);
      persistAmalData();

      document.getElementById('reminder-title-input').value = '';
      document.getElementById('reminder-message-input').value = '';
      soundFX.correct();
      renderAmalReminders();
      tickScheduler();
      showToast(`"${title}" রিমাইন্ডার সেট করা হয়েছে`);
    });

    // History filter
    document.getElementById('amal-history-date-select')?.addEventListener('change', () => {
      soundFX.tap();
      renderAmalHistory();
    });

    // Quick Tasbih Modal controls (Spacebar + Tap + Manual Add)
    document.getElementById('quick-tasbih-tap-btn')?.addEventListener('click', (e) => {
      const el = e.currentTarget;
      el.classList.remove('is-rippling');
      void el.offsetWidth;
      el.classList.add('is-rippling');
      if (amalState.quickModalAmalId) addAmalCount(amalState.quickModalAmalId, 1);
    });

    document.getElementById('btn-quick-tasbih-add')?.addEventListener('click', () => {
      const input = document.getElementById('quick-tasbih-manual-input');
      const val = parseInt(input?.value, 10);
      if (val && val > 0 && amalState.quickModalAmalId) {
        addAmalCount(amalState.quickModalAmalId, val);
        if (input) input.value = '';
        showToast(`${toBengaliNum(val)} বার যোগ করা হয়েছে`);
      } else {
        soundFX.wrong();
        showToast('সঠিক সংখ্যা লিখুন', false);
      }
    });

    document.getElementById('btn-close-quick-modal')?.addEventListener('click', () => {
      soundFX.tap();
      amalState.quickModalAmalId = null;
      document.getElementById('amal-quick-modal')?.classList.add('hidden');
    });

    window.addEventListener('keydown', (e) => {
      const modal = document.getElementById('amal-quick-modal');
      if (modal && !modal.classList.contains('hidden') && e.code === 'Space') {
        if (document.activeElement?.tagName !== 'INPUT') {
          e.preventDefault();
          document.getElementById('quick-tasbih-tap-btn')?.click();
        }
      }
    });
  }

  async function init() {
    await loadAmalData();
    setupAmalEventListeners();
    renderAmalDashboard();
    renderAmalReminders();
    renderAmalHistory();
    if (!amalState.schedulerTimer) {
      amalState.schedulerTimer = setInterval(tickScheduler, 1000);
    }
  }

  return {
    init,
    renderAmalDashboard,
    renderAmalReminders,
    renderAmalHistory,
  };
}
