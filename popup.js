const extAPI = typeof browser !== 'undefined' ? browser : chrome;

const MAX_CHAT_HISTORY = 50;
const REPO_URL = 'https://github.com/subarnomondal/kitsune';
const UPDATE_MANIFEST_URL = 'https://raw.githubusercontent.com/subarnomondal/kitsune/main/manifest.json';
const UPDATE_CHECK_INTERVAL_MS = 24 * 60 * 60 * 1000;
const ALLOWED_IMPORT_KEYS = new Set([
    'crConfig',
    'openRouterAPIKey',
    'watchHistory',
    'historyNotes',
    'watchlist',
    'chatContext',
    'activeProfile',
    'activeProfileAvatar',
    'currentAnimeTitle'
]);
const FALLBACK_POSTER = "data:image/svg+xml;charset=utf-8," + encodeURIComponent(
    `<svg xmlns="http://www.w3.org/2000/svg" width="120" height="170" viewBox="0 0 120 170"><rect width="120" height="170" fill="#18181b"/><text x="60" y="88" fill="#71717a" font-family="sans-serif" font-size="11" text-anchor="middle">NO IMAGE</text></svg>`
);

function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (ch) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
}

function safeImageUrl(url) {
    return typeof url === 'string' && /^https?:\/\//i.test(url) ? url : FALLBACK_POSTER;
}

function openCrunchyrollSearch(title) {
    const url = `https://www.crunchyroll.com/search?q=${encodeURIComponent(title)}`;
    extAPI.tabs.query({ active: true, currentWindow: true }, (tabs) => {
        if (tabs[0]) extAPI.tabs.update(tabs[0].id, { url });
    });
}

function isNewerVersion(remote, local) {
    const r = String(remote || '').split('.').map((n) => parseInt(n, 10) || 0);
    const l = String(local || '').split('.').map((n) => parseInt(n, 10) || 0);
    const len = Math.max(r.length, l.length);
    for (let i = 0; i < len; i++) {
        if ((r[i] || 0) > (l[i] || 0)) return true;
        if ((r[i] || 0) < (l[i] || 0)) return false;
    }
    return false;
}

function getNextJstBroadcast(jstDay, jstTime, now = new Date()) {
    const days = ['Sundays', 'Mondays', 'Tuesdays', 'Wednesdays', 'Thursdays', 'Fridays', 'Saturdays'];
    const dayIdx = days.indexOf(jstDay);
    if (dayIdx === -1 || !jstTime || !jstTime.includes(':')) return null;
    const [hours, minutes] = jstTime.split(':').map(Number);
    if (Number.isNaN(hours) || Number.isNaN(minutes)) return null;

    const JST_OFFSET_MS = 9 * 60 * 60 * 1000;
    const nowJst = new Date(now.getTime() + JST_OFFSET_MS);
    const targetJstMs = Date.UTC(
        nowJst.getUTCFullYear(),
        nowJst.getUTCMonth(),
        nowJst.getUTCDate(),
        hours,
        minutes,
        0,
        0
    );
    let daysUntil = dayIdx - nowJst.getUTCDay();
    if (daysUntil < 0 || (daysUntil === 0 && targetJstMs <= nowJst.getTime())) {
        daysUntil += 7;
    }
    return new Date(targetJstMs + daysUntil * 86400000 - JST_OFFSET_MS);
}

document.addEventListener('DOMContentLoaded', () => {
    const tabContents = document.querySelectorAll('.tab-content');
    const settingsBtn = document.getElementById('settings-btn');
    const settingsSection = document.getElementById('settings');

    function switchTab(targetId) {
        if (!targetId) return;
        tabContents.forEach((content) => content?.classList.remove('active'));
        document.querySelectorAll('.nav-btn').forEach((btn) => {
            btn.classList.toggle('active', btn.dataset.target === targetId);
        });
        const targetContent = document.getElementById(targetId);
        if (targetContent) targetContent.classList.add('active');
        window.scrollTo({ top: 0, behavior: 'smooth' });

        if (targetId === 'new-arrivals') fetchNewArrivals();
        else if (targetId === 'nexus') syncNexusData();
        else if (targetId === 'pulse') fetchSchedule();
        else if (targetId === 'history') fetchHistory();
        else if (targetId === 'dashboard') updateDashboardStats();
        else if (targetId === 'watchlist') renderWatchlist();
    }

    const attachNav = (selector) => {
        document.querySelectorAll(selector).forEach((btn) => {
            btn.addEventListener('click', (e) => {
                const target = e.currentTarget.dataset.target;
                if (target) switchTab(target);
            });
        });
    };

    attachNav('.btn-nav');
    attachNav('.nav-btn');
    attachNav('.back-btn');
    attachNav('.tab-btn');

    if (settingsBtn) {
        settingsBtn.addEventListener('click', () => switchTab('settings'));
    }

    function updateDashboardStats() {
        extAPI.storage.local.get(['watchHistory', 'watchlist'], (result) => {
            const countEl = document.getElementById('stat-watched');
            const wlEl = document.getElementById('stat-watchlist');
            if (countEl) countEl.innerText = (result.watchHistory || []).length;
            if (wlEl) wlEl.innerText = (result.watchlist || []).length;
        });
    }

    function showSettingsMsg(text, isError = false, clearAfterMs = 3000) {
        const statusMsg = document.getElementById('settings-msg');
        if (!statusMsg) return;
        statusMsg.style.color = isError ? '#f87171' : '#4ade80';
        statusMsg.innerText = text;
        if (clearAfterMs > 0) {
            setTimeout(() => {
                if (statusMsg.innerText === text) {
                    statusMsg.innerText = '';
                    statusMsg.style.color = '#4ade80';
                }
            }, clearAfterMs);
        }
    }

    const chatContainer = document.getElementById('chat-container');
    const aiInput = document.getElementById('ai-input');
    const aiSend = document.getElementById('ai-send');
    const historyList = document.getElementById('history-list');
    const clearHistoryBtn = document.getElementById('clear-history');
    let openRouterAPIKey = '';

    const tgSkip = document.getElementById('pop-tg-skip');
    const tgBinge = document.getElementById('pop-tg-binge');
    const tgTheatre = document.getElementById('pop-tg-theatre');
    const tgBlur = document.getElementById('tg-blur');
    const tgComments = document.getElementById('tg-comments');
    const tgHeader = document.getElementById('tg-header');
    const tgGlow = document.getElementById('tg-glow');
    const tgMenu = document.getElementById('pop-tg-menu');
    const tgTranslate = document.getElementById('pop-tg-translate');
    const tgDubbing = document.getElementById('pop-tg-dubbing');
    const tgLucid = document.getElementById('pop-tg-lucid');
    const tgPip = document.getElementById('pop-tg-pip');

    const filterBrightness = document.getElementById('filter-brightness');
    const tgMaxQuality = document.getElementById('pop-tg-maxquality');
    const audioVolumeBoost = document.getElementById('audio-volume-boost');
    const subFont = document.getElementById('sub-font');
    const filterContrast = document.getElementById('filter-contrast');
    const filterSaturation = document.getElementById('filter-saturation');

    const subSize = document.getElementById('sub-size');
    const subColor = document.getElementById('sub-color');
    const subBgOpacity = document.getElementById('sub-bg-opacity');

    const anilistToken = document.getElementById('anilist-token');
    const malClientId = document.getElementById('mal-client-id');
    const shortcutPlay = document.getElementById('shortcut-play');
    const shortcutFs = document.getElementById('shortcut-fs');
    const shortcutSkip = document.getElementById('shortcut-skip');

    const lucidIntensityRow = document.getElementById('pop-lucid-intensity-row');
    const lucidIntensitySlider = document.getElementById('pop-lucid-intensity');
    const lucidLevelText = document.getElementById('pop-lucid-level');
    const selLang = document.getElementById('pop-sel-lang');
    const selVoice = document.getElementById('pop-sel-voice');
    const clrChatBtn = document.getElementById('clear-chat');
    const userNameInput = document.getElementById('user-name');
    const userGenderSelect = document.getElementById('user-gender');
    const selectStartTab = document.getElementById('pop-start-tab');
    const modelSelect = document.getElementById('model-select');
    const aiCustomNameInput = document.getElementById('ai-custom-name');
    let aiModel = 'openrouter/auto';
    let aiCustomName = 'Aura';
    let chatContext = [];

    // --- Mood Selector ---
    let activeMood = null;
    document.querySelectorAll('.mood-btn').forEach((btn) => {
        btn.addEventListener('click', () => {
            const mood = btn.dataset.mood;
            if (activeMood === mood) {
                activeMood = null;
                btn.classList.remove('active');
            } else {
                document.querySelectorAll('.mood-btn').forEach((b) => b.classList.remove('active'));
                activeMood = mood;
                btn.classList.add('active');
            }
        });
    });

    // --- Countdown Timer ---
    let countdownInterval = null;
    function startCountdown() {
        extAPI.storage.local.get(['currentAnimeTitle'], async (result) => {
            const title = result.currentAnimeTitle;
            if (!title) return;
            try {
                const res = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=1`);
                if (!res.ok) return;
                const data = await res.json();
                const anime = data.data?.[0];
                if (anime?.broadcast?.day && anime?.broadcast?.time) {
                    const widget = document.getElementById('countdown-widget');
                    const animeEl = document.getElementById('countdown-anime');
                    const timerEl = document.getElementById('countdown-timer');
                    if (widget) widget.style.display = 'block';
                    if (animeEl) animeEl.textContent = anime.title;
                    updateCountdownDisplay(anime.broadcast, timerEl);
                    if (countdownInterval) clearInterval(countdownInterval);
                    countdownInterval = setInterval(() => updateCountdownDisplay(anime.broadcast, timerEl), 1000);
                }
            } catch (e) {
                console.log("[Kitsune] Countdown fetch error:", e);
            }
        });
    }

    function updateCountdownDisplay(broadcast, timerEl) {
        if (!timerEl) return;
        const target = getNextJstBroadcast(broadcast.day, broadcast.time);
        if (!target) { timerEl.textContent = '--:--:--'; return; }
        const diff = target.getTime() - Date.now();
        if (diff <= 0) { timerEl.textContent = 'AIRING NOW'; return; }
        const d = Math.floor(diff / 86400000);
        const h = Math.floor((diff % 86400000) / 3600000);
        const m = Math.floor((diff % 3600000) / 60000);
        const s = Math.floor((diff % 60000) / 1000);
        const hhmmss = `${String(h).padStart(2, '0')}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`;
        timerEl.textContent = d > 0 ? `${d}d ${hhmmss}` : hhmmss;
    }

    // --- Init ---
    function init() {
        extAPI.storage.local.get(['activeProfile', 'openRouterAPIKey', 'crConfig', 'chatContext'], (result) => {
            const cfg = result.crConfig || {};
            const profile = cfg.userName || result.activeProfile || 'User';
            const profileDisplay = document.querySelector('[data-dynamic="profile-display"]');
            if (profileDisplay) profileDisplay.innerText = `Hello, ${profile}`;

            const keyEl = document.getElementById('openrouter-key');
            if (result.openRouterAPIKey) {
                openRouterAPIKey = result.openRouterAPIKey;
                if (keyEl) keyEl.value = openRouterAPIKey;
            } else {
                openRouterAPIKey = '';
                if (keyEl) keyEl.placeholder = 'Enter your OpenRouter API Key (sk-or-...)';
            }

            aiModel = cfg.aiModel || 'openrouter/auto';
            if (modelSelect) modelSelect.value = aiModel;
            if (selectStartTab) selectStartTab.value = cfg.defaultTab || 'dashboard';

            if (tgSkip) tgSkip.checked = cfg.autoSkipEnabled !== false;
            if (tgBinge) tgBinge.checked = Boolean(cfg.absoluteBingeMode);
            if (tgTheatre) tgTheatre.checked = Boolean(cfg.theatreModeEnabled);
            if (tgBlur) tgBlur.checked = Boolean(cfg.blurSpoilersEnabled);
            if (tgComments) tgComments.checked = Boolean(cfg.hideComments);
            if (tgHeader) tgHeader.checked = Boolean(cfg.hideHeader);
            if (tgGlow) tgGlow.checked = Boolean(cfg.ambientGlow);
            if (tgMenu) tgMenu.checked = cfg.showFloatingMenu !== false;
            if (tgTranslate) tgTranslate.checked = Boolean(cfg.translationEnabled);
            if (tgDubbing) tgDubbing.checked = Boolean(cfg.dubbingEnabled);
            if (tgPip) tgPip.checked = Boolean(cfg.tabSwitchPip);
            if (selLang) selLang.value = cfg.targetLanguage || 'bn';
            if (selVoice) selVoice.value = cfg.dubbingVoice || 'en-US-AriaNeural';

            if (filterBrightness) filterBrightness.value = cfg.filterBrightness ?? 100;
            if (tgMaxQuality) tgMaxQuality.checked = Boolean(cfg.autoMaxQuality);
            if (audioVolumeBoost) audioVolumeBoost.value = cfg.audioVolumeBoost ?? 100;
            if (subFont) subFont.value = cfg.subFont || 'default';
            if (filterContrast) filterContrast.value = cfg.filterContrast ?? 100;
            if (filterSaturation) filterSaturation.value = cfg.filterSaturation ?? 100;

            if (subSize) subSize.value = cfg.subSize ?? 100;
            if (subColor) subColor.value = cfg.subColor || '#ffffff';
            if (subBgOpacity) subBgOpacity.value = cfg.subBgOpacity ?? 0;

            if (anilistToken) anilistToken.value = cfg.anilistToken || '';
            if (malClientId) malClientId.value = cfg.malClientId || '';
            if (shortcutPlay) shortcutPlay.value = cfg.shortcutPlay || 'Space';
            if (shortcutFs) shortcutFs.value = cfg.shortcutFs || 'f';
            if (shortcutSkip) shortcutSkip.value = cfg.shortcutSkip || 'n';

            if (tgLucid) {
                tgLucid.checked = Boolean(cfg.lucidMode);
                if (lucidIntensityRow) lucidIntensityRow.style.display = cfg.lucidMode ? 'flex' : 'none';
            }
            if (lucidIntensitySlider) {
                lucidIntensitySlider.value = cfg.lucidIntensity || 3;
                if (lucidLevelText) lucidLevelText.textContent = cfg.lucidIntensity || 3;
            }

            if (userNameInput) userNameInput.value = cfg.userName || '';
            if (userGenderSelect) userGenderSelect.value = cfg.userGender || 'none';
            if (aiCustomNameInput) aiCustomNameInput.value = cfg.aiCustomName || 'Aura';

            aiCustomName = cfg.aiCustomName || 'Aura';
            document.querySelectorAll('[data-dynamic="ai-name"]').forEach((el) => el.innerText = aiCustomName);

            if (Array.isArray(result.chatContext) && result.chatContext.length > 0) {
                chatContext = result.chatContext;
                if (chatContainer) chatContainer.innerHTML = '';
                chatContext.forEach((msg) => {
                    if (msg.role !== 'system') addMessage(msg.content, msg.role === 'user' ? 'user' : 'ai');
                });
            } else {
                addMessage(`Greetings. I am your ${aiCustomName} Oracle. I can recommend shows and analyze genres while you watch Crunchyroll.`, "ai");
            }

            switchTab(cfg.defaultTab || 'dashboard');
            updateDashboardStats();
            setTimeout(startCountdown, 500);
        });
    }

    init();

    function saveConfig() {
        const conf = {
            aiModel: modelSelect ? modelSelect.value : 'openrouter/auto',
            autoSkipEnabled: tgSkip ? tgSkip.checked : true,
            absoluteBingeMode: tgBinge ? tgBinge.checked : false,
            theatreModeEnabled: tgTheatre ? tgTheatre.checked : false,
            hideComments: tgComments ? tgComments.checked : false,
            hideHeader: tgHeader ? tgHeader.checked : false,
            ambientGlow: tgGlow ? tgGlow.checked : false,
            showFloatingMenu: tgMenu ? tgMenu.checked : true,
            translationEnabled: tgTranslate ? tgTranslate.checked : false,
            dubbingEnabled: tgDubbing ? tgDubbing.checked : false,
            tabSwitchPip: tgPip ? tgPip.checked : false,
            targetLanguage: selLang ? selLang.value : 'bn',
            dubbingVoice: selVoice ? selVoice.value : 'en-US-AriaNeural',
            defaultTab: selectStartTab ? selectStartTab.value : 'dashboard',
            lucidMode: tgLucid ? tgLucid.checked : false,
            lucidIntensity: lucidIntensitySlider ? parseInt(lucidIntensitySlider.value, 10) : 3,
            filterBrightness: filterBrightness ? parseInt(filterBrightness.value, 10) : 100,
            autoMaxQuality: tgMaxQuality ? tgMaxQuality.checked : false,
            audioVolumeBoost: audioVolumeBoost ? parseInt(audioVolumeBoost.value, 10) : 100,
            subFont: subFont ? subFont.value : 'default',
            filterContrast: filterContrast ? parseInt(filterContrast.value, 10) : 100,
            filterSaturation: filterSaturation ? parseInt(filterSaturation.value, 10) : 100,
            subSize: subSize ? parseInt(subSize.value, 10) : 100,
            subColor: subColor ? subColor.value : '#ffffff',
            subBgOpacity: subBgOpacity ? parseInt(subBgOpacity.value, 10) : 0,
            anilistToken: anilistToken ? anilistToken.value.trim() : '',
            malClientId: malClientId ? malClientId.value.trim() : '',
            shortcutPlay: shortcutPlay ? shortcutPlay.value.trim() : 'Space',
            shortcutFs: shortcutFs ? shortcutFs.value.trim() : 'f',
            shortcutSkip: shortcutSkip ? shortcutSkip.value.trim() : 'n',
            blurSpoilersEnabled: tgBlur ? tgBlur.checked : false,
            userName: userNameInput ? userNameInput.value.trim() : '',
            userGender: userGenderSelect ? userGenderSelect.value : 'none',
            aiCustomName: aiCustomNameInput ? aiCustomNameInput.value.trim() || 'Aura' : 'Aura',
        };
        // Merge with existing crConfig so tokens stored by background.js (e.g. malAccessToken) are preserved.
        extAPI.storage.local.get(['crConfig'], (result) => {
            extAPI.storage.local.set({ crConfig: { ...(result.crConfig || {}), ...conf } });
        });
        if (modelSelect) aiModel = modelSelect.value;
        aiCustomName = conf.aiCustomName;
        document.querySelectorAll('[data-dynamic="ai-name"]').forEach((el) => el.innerText = aiCustomName);
        const profileDisplay = document.querySelector('[data-dynamic="profile-display"]');
        if (profileDisplay && conf.userName) profileDisplay.innerText = `Hello, ${conf.userName}`;
    }

    let sliderSaveTimer = null;
    const scheduleSaveConfig = () => {
        clearTimeout(sliderSaveTimer);
        sliderSaveTimer = setTimeout(saveConfig, 150);
    };

    if (settingsSection) {
        settingsSection.addEventListener('change', (e) => {
            if (e.target.id === 'import-file' || e.target.id === 'openrouter-key') return;
            if (e.target.tagName !== 'INPUT' && e.target.tagName !== 'SELECT') return;
            if (e.target === tgLucid && lucidIntensityRow) {
                lucidIntensityRow.style.display = e.target.checked ? 'flex' : 'none';
            }
            saveConfig();
        });

        settingsSection.addEventListener('input', (e) => {
            if (e.target.type !== 'range' && e.target.type !== 'color') return;
            if (e.target === lucidIntensitySlider && lucidLevelText) {
                lucidLevelText.textContent = e.target.value;
            }
            scheduleSaveConfig();
        });
    }

    if (modelSelect) {
        modelSelect.addEventListener('change', saveConfig);
    }

    // --- Save Settings ---
    const saveSettingsBtn = document.getElementById('save-settings');
    if (saveSettingsBtn) {
        saveSettingsBtn.addEventListener('click', () => {
            const keyEl = document.getElementById('openrouter-key');
            const key = keyEl ? keyEl.value.trim() : '';
            extAPI.storage.local.set({ openRouterAPIKey: key }, () => {
                openRouterAPIKey = key;
                showSettingsMsg("Configuration saved.");
                saveConfig();
            });
        });
    }

    // --- Test Key ---
    const testKeyBtn = document.getElementById('test-key-btn');
    if (testKeyBtn) {
        testKeyBtn.addEventListener('click', async () => {
            const keyEl = document.getElementById('openrouter-key');
            const key = keyEl ? keyEl.value.trim() : '';
            if (!key) {
                showSettingsMsg("Please enter an OpenRouter API Key first.", true);
                return;
            }
            showSettingsMsg("Testing connection...", false, 0);
            try {
                const res = await fetch('https://openrouter.ai/api/v1/auth/key', {
                    method: 'GET',
                    headers: { 'Authorization': `Bearer ${key}` },
                    signal: AbortSignal.timeout(10000)
                });
                if (res.ok) {
                    showSettingsMsg("Key is Valid! Connection Successful.");
                } else {
                    const errData = await res.json().catch(() => ({}));
                    showSettingsMsg(`Oracle Error: ${errData.error?.message || "Invalid Key."}`, true, 5000);
                }
            } catch {
                showSettingsMsg("Network Error: Could not reach OpenRouter API.", true, 5000);
            }
        });
    }

    // --- Chat ---
    function formatMarkdown(text) {
        const escaped = escapeHtml(text);
        const lines = escaped.split('\n');
        let inTable = false;
        const out = [];

        const inlineFormat = (s) => s
            .replace(/`([^`]+)`/g, '<code>$1</code>')
            .replace(/\*\*(.*?)\*\*/g, '<strong>$1</strong>')
            .replace(/\*([^*\n]+)\*/g, '<em>$1</em>');

        for (const line of lines) {
            const tline = line.trim();
            if (tline.startsWith('|') && tline.endsWith('|')) {
                if (!inTable) {
                    inTable = true;
                    out.push('<table>');
                }
                if (/^\|[\s:|-]+\|$/.test(tline)) continue;
                const cells = tline.split('|').slice(1, -1).map((c) => inlineFormat(c.trim()));
                const isHeader = out[out.length - 1] === '<table>';
                const tag = isHeader ? 'th' : 'td';
                out.push(`<tr>${cells.map((c) => `<${tag}>${c}</${tag}>`).join('')}</tr>`);
            } else {
                if (inTable) {
                    inTable = false;
                    out.push('</table>');
                }
                out.push(inlineFormat(line));
            }
        }
        if (inTable) out.push('</table>');
        return out.join('\n')
            .replace(/(<\/table>|<table>|<tr>|<\/tr>|<th>|<\/th>|<td>|<\/td>)\n/g, '$1')
            .replace(/\n/g, '<br>');
    }

    const auraTools = [
        {
            type: "function",
            function: {
                name: "search_anime_database",
                description: "Search for real-time anime information, top anime, or seasonal anime from the public database.",
                parameters: {
                    type: "object",
                    properties: {
                        query_type: { type: "string", enum: ["search", "top", "season"], description: "Type of search." },
                        query: { type: "string", description: "The anime title to search for (if query_type is 'search')." },
                        limit: { type: "integer", description: "Number of results to return (max 10)." }
                    },
                    required: ["query_type"]
                }
            }
        }
    ];

    async function handleToolCall(toolCall) {
        if (toolCall.function.name !== 'search_anime_database') {
            return JSON.stringify({ error: "Unknown tool." });
        }
        let args = {};
        try {
            args = JSON.parse(toolCall.function.arguments || "{}");
        } catch {
            return JSON.stringify({ error: "Invalid tool arguments." });
        }
        const limit = Math.min(Math.max(parseInt(args.limit, 10) || 5, 1), 10);
        let url = '';
        if (args.query_type === 'search') {
            url = `https://api.jikan.moe/v4/anime?q=${encodeURIComponent(args.query || '')}&limit=${limit}`;
        } else if (args.query_type === 'top') {
            url = `https://api.jikan.moe/v4/top/anime?limit=${limit}`;
        } else if (args.query_type === 'season') {
            url = `https://api.jikan.moe/v4/seasons/now?limit=${limit}`;
        } else {
            return JSON.stringify({ error: "Unsupported query_type." });
        }
        try {
            const res = await fetch(url, { signal: AbortSignal.timeout(10000) });
            if (!res.ok) return JSON.stringify({ error: `Database HTTP ${res.status}` });
            const data = await res.json();
            const simplified = (data.data || []).map((a) => ({
                title: a.title,
                score: a.score,
                status: a.status,
                episodes: a.episodes,
                rank: a.rank,
                year: a.year
            }));
            return JSON.stringify(simplified);
        } catch {
            return JSON.stringify({ error: "Failed to fetch data." });
        }
    }

    function addMessage(text, sender) {
        if (!chatContainer) return null;
        const msgDiv = document.createElement('div');
        msgDiv.className = `message ${sender}`;
        msgDiv.innerHTML = formatMarkdown(text);
        chatContainer.appendChild(msgDiv);
        chatContainer.scrollTop = chatContainer.scrollHeight;
        return msgDiv;
    }

    async function promptAI(userQuery, isRetry = false) {
        if (userQuery.trim().toLowerCase() === 'help') {
            addMessage(userQuery, 'user');
            if (aiInput) aiInput.value = '';
            const helpText = `**Kitsune -- Feature Guide**

1. Auto-Skip Intro: Skips anime openings and credits automatically.
2. Quick Skip (N): Press N to jump 85 seconds forward.
3. Screenshot (S): Press S to capture a screenshot.
4. Theatre Mode (T): Press T to maximize the video player.
5. Picture-in-Picture (P): Watch in a floating window.
6. Playback Speed (< / >): Speed up or slow down playback.
7. Subtitle Translation: Translates subtitles to your chosen language.
8. Blur Spoilers: Keeps thumbnails blurry to prevent spoilers.
9. Ambient Glow: Adds a glow around the video player.
10. Hide Elements: Hide comments, headers, and footers.
11. Lucid Mode (L): GPU-enhanced video sharpening.

I can also recommend anime based on your preferences. What genre interests you?`;
            addMessage(helpText, 'ai');
            return;
        }

        if (!openRouterAPIKey) {
            addMessage("The Oracle is currently inactive. Add your OpenRouter API Key in Settings to activate the AI assistant.", 'ai');
            return;
        }

        extAPI.storage.local.get(['currentAnimeTitle'], async (result) => {
            const currentAnime = result.currentAnimeTitle || "";
            const userName = userNameInput ? userNameInput.value.trim() : '';

            const personality = `You are '${aiCustomName}', an absolute badass and the user's best friend. You love anime and talk in a cool, chill, slightly edgy, and very friendly tone. You use slang, hype them up, and act like a loyal bro/baddie. You're an expert on anime but you talk about it like you're geeking out with your best friend on a couch. NEVER use emojis.`;

            let nexusContext = "";
            const nexusData = document.getElementById('nexus-content')?.dataset?.anime;
            if (nexusData) {
                try {
                    const info = JSON.parse(nexusData);
                    nexusContext = `We are currently discussing **${info.title}**. Studio: ${info.studio}, Score: ${info.score}, Genres: ${info.genres}. Use this data to be hyper-informed.`;
                } catch { }
            }

            const moodContext = activeMood ? `The user is currently in a '${activeMood}' mood. Tailor recommendations accordingly.` : '';
            const addressing = userName ? `Your best friend's name is ${userName}. Call them by their name.` : "Your best friend hasn't shared their name yet.";
            const watchingContext = nexusContext || (currentAnime ? `We are currently watching **${currentAnime}**. Hype it up or talk about how good it is!` : "Suggest something awesome to watch.");

            const systemPrompt = `
${personality}
${addressing}
${watchingContext}
${moodContext}

## Protocols:
1. VIBE CHECK: Always keep it cool, friendly, and hype.
2. INTERACT: Treat the user like your best buddy — remember context from earlier in the convo.
3. BE A BADASS: Be confident, a little edgy, and super supportive.
4. NO SPOILERS: Never spoil key plot twists, deaths, or major reveals.
5. NO EMOJIS: Do NOT use emojis under any circumstances. Clean text only.
6. STAY ON TOPIC: Keep convos anime-focused, but casual sidetrack is fine like a real friend would.
7. ANIME IQ: Drop fun facts, rankings, and hot takes when relevant — but keep it conversational, not lecture-y.
8. SHORT & PUNCHY: Keep responses concise. No walls of text. Real friends don't write essays.
9. LIVE DATA: When asked for current, public, or database data, use the tool to fetch it, then format it as a Markdown table.
`.trim();

            if (!isRetry) {
                chatContext.push({ role: 'user', content: userQuery });
                chatContext = chatContext.slice(-MAX_CHAT_HISTORY);
                extAPI.storage.local.set({ chatContext });
                addMessage(userQuery, 'user');
                if (aiInput) aiInput.value = '';
            }
            const loadingMsg = addMessage("Processing...", 'ai');
            if (loadingMsg) loadingMsg.classList.add('thinking');

            const apiMessages = [
                { role: 'system', content: systemPrompt },
                ...chatContext.slice(-10)
            ];
            const modelsWithTools = [
                'meta-llama/llama-3.3-70b-instruct:free',
                'qwen/qwen-2.5-coder-32b-instruct:free',
                'openrouter/auto',
                'deepseek/deepseek-r1:free',
                'mistralai/mistral-nemo:free',
                'nvidia/llama-3.1-nemotron-70b-instruct:free'
            ];
            const requestBody = { model: aiModel, messages: apiMessages };
            if (modelsWithTools.includes(aiModel)) {
                requestBody.tools = auraTools;
            }

            try {
                let response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${openRouterAPIKey}`,
                        'HTTP-Referer': 'https://crunchyroll.com',
                        'X-Title': 'Kitsune Anime Extension'
                    },
                    body: JSON.stringify(requestBody),
                    signal: AbortSignal.timeout(30000)
                });

                if (!response.ok) {
                    const errData = await response.json().catch(() => ({}));
                    const errMsg = errData.error?.message || response.statusText;
                    if (!isRetry && (response.status === 404 || errMsg.includes("No endpoints found")) && aiModel !== 'openrouter/auto') {
                        if (loadingMsg) loadingMsg.innerText = "Model unavailable. Reverting to Auto...";
                        aiModel = 'openrouter/auto';
                        if (modelSelect) modelSelect.value = aiModel;
                        saveConfig();
                        if (loadingMsg) loadingMsg.remove();
                        promptAI(userQuery, true);
                        return;
                    }
                    if (loadingMsg) loadingMsg.innerText = `Oracle error: ${errMsg}`;
                    chatContext.pop();
                    extAPI.storage.local.set({ chatContext });
                    return;
                }

                let data = await response.json();
                if (data.error || !data.choices?.length) {
                    if (loadingMsg) loadingMsg.innerText = data.error ? `Error: ${data.error.message}` : "The Oracle could not generate a response at this time.";
                    chatContext.pop();
                } else {
                    const messageObj = data.choices[0].message;
                    if (messageObj.tool_calls?.length) {
                        if (loadingMsg) loadingMsg.innerText = "Accessing public database...";
                        apiMessages.push(messageObj);
                        for (const toolCall of messageObj.tool_calls) {
                            const resultStr = await handleToolCall(toolCall);
                            apiMessages.push({
                                role: "tool",
                                tool_call_id: toolCall.id,
                                name: toolCall.function.name,
                                content: resultStr
                            });
                        }

                        response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                            method: 'POST',
                            headers: {
                                'Content-Type': 'application/json',
                                'Authorization': `Bearer ${openRouterAPIKey}`,
                                'HTTP-Referer': 'https://crunchyroll.com',
                                'X-Title': 'Kitsune Anime Extension'
                            },
                            body: JSON.stringify({ model: aiModel, messages: apiMessages }),
                            signal: AbortSignal.timeout(30000)
                        });
                        data = await response.json().catch(() => ({}));
                        if (!response.ok || data.error || !data.choices?.length) {
                            if (loadingMsg) loadingMsg.innerText = `Oracle error: ${data.error?.message || response.statusText}`;
                            chatContext.pop();
                            extAPI.storage.local.set({ chatContext });
                            return;
                        }
                    }

                    const aiReply = data.choices[0].message?.content || "Data retrieved.";
                    if (loadingMsg) loadingMsg.innerHTML = formatMarkdown(aiReply);
                    chatContext.push({ role: 'assistant', content: aiReply });
                    chatContext = chatContext.slice(-MAX_CHAT_HISTORY);
                }
            } catch (err) {
                if (loadingMsg) loadingMsg.innerText = err.name === 'TimeoutError'
                    ? "Request timed out. Please try again."
                    : "Network error. Could not reach the Kitsune network.";
                console.error(err);
                chatContext.pop();
            } finally {
                if (loadingMsg) loadingMsg.classList.remove('thinking');
            }
            extAPI.storage.local.set({ chatContext });
        });
    }

    if (aiSend) {
        aiSend.addEventListener('click', () => {
            const query = aiInput ? aiInput.value.trim() : '';
            if (query) promptAI(query);
        });
    }

    if (aiInput) {
        aiInput.addEventListener('keydown', (e) => {
            if (e.key === 'Enter') {
                const query = aiInput.value.trim();
                if (query) promptAI(query);
            }
        });
    }

    if (clrChatBtn) {
        clrChatBtn.addEventListener('click', () => {
            chatContext = [];
            extAPI.storage.local.set({ chatContext: [] });
            if (chatContainer) chatContainer.innerHTML = '';
            addMessage("Records cleared. Ready for new queries.", "ai");
        });
    }

    // --- Trending ---
    async function fetchNewArrivals() {
        const grid = document.getElementById('anime-grid');
        const loading = document.getElementById('loading-arrivals');

        extAPI.storage.local.get(['trendingCache', 'trendingTimestamp'], async (result) => {
            const now = Date.now();
            const cacheAge = result.trendingTimestamp ? now - result.trendingTimestamp : Infinity;
            const oneHour = 60 * 60 * 1000;

            if (result.trendingCache && cacheAge < oneHour) {
                renderAnimeGrid(grid, result.trendingCache);
                if (loading) loading.style.display = 'none';
                return;
            }

            if (loading) {
                loading.style.display = 'block';
                loading.innerText = 'Scanning the network...';
            }
            try {
                const res = await fetch('https://api.jikan.moe/v4/seasons/now?limit=10&sfw=true', { signal: AbortSignal.timeout(10000) });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                if (data.data) {
                    renderAnimeGrid(grid, data.data);
                    extAPI.storage.local.set({ trendingCache: data.data, trendingTimestamp: now });
                }
                if (loading) loading.style.display = 'none';
            } catch (err) {
                if (loading) loading.innerText = "Network busy. Try again.";
                console.error(err);
            }
        });
    }

    function renderAnimeGrid(container, animeList, badgeLabel = '') {
        if (!container) return;
        container.innerHTML = '';
        animeList.forEach((anime) => {
            const title = anime.title || 'Unknown';
            const img = safeImageUrl(anime.images?.jpg?.image_url);
            const score = anime.score ? Number(anime.score).toFixed(2) : 'N/A';
            const safeTitle = escapeHtml(title);
            const safeBadge = badgeLabel ? `<div style="position:absolute; top:6px; left:6px; background:#000; border:1px solid rgba(255,255,255,0.3); color:#fff; font-family:'JetBrains Mono',monospace; font-size:7px; padding:2px 6px; font-weight:700; letter-spacing:1px;">${escapeHtml(badgeLabel)}</div>` : '';

            const card = document.createElement('div');
            card.className = 'anime-card';
            card.innerHTML = `
                <div style="position:relative;">
                    <img src="${escapeHtml(img)}" alt="${safeTitle}" loading="lazy">
                    ${safeBadge}
                    <button class="watchlist-add-btn" data-title="${safeTitle}" data-img="${escapeHtml(img)}" data-score="${escapeHtml(score)}" style="position:absolute; top:6px; right:6px; background:#000; border:1px solid rgba(255,255,255,0.3); color:#fff; width:24px; height:24px; cursor:pointer; display:flex; align-items:center; justify-content:center; font-size:14px; transition:all 0.2s;" title="Add to Watchlist">+</button>
                </div>
                <div class="anime-card-info">
                    <h3 class="anime-title" title="${safeTitle}">${safeTitle}</h3>
                    <div class="anime-score">${escapeHtml(score)}</div>
                </div>
            `;
            card.addEventListener('click', (e) => {
                if (e.target.closest('.watchlist-add-btn')) return;
                openCrunchyrollSearch(title);
            });
            card.querySelector('.watchlist-add-btn').addEventListener('click', (e) => {
                e.stopPropagation();
                const btn = e.currentTarget;
                addToWatchlist({ title, img, score });
                btn.textContent = '✓';
                btn.style.background = '#fff';
                btn.style.color = '#000';
            });
            container.appendChild(card);
        });
    }

    // --- Dub Finder ---
    const dubGrid = document.getElementById('dub-grid');
    const loadingDubs = document.getElementById('loading-dubs');
    const applyFiltersBtn = document.getElementById('apply-filters');

    async function fetchDubs() {
        if (!dubGrid || !loadingDubs) return;
        loadingDubs.style.display = 'block';
        dubGrid.innerHTML = '';
        const genre = document.getElementById('filter-genre')?.value || '';
        const season = document.getElementById('filter-season')?.value || '';
        const yearRaw = document.getElementById('filter-year')?.value.trim() || '';
        const lang = document.getElementById('filter-lang')?.value || '';
        const type = document.getElementById('filter-type')?.value || '';
        const search = document.getElementById('filter-search')?.value.trim() || '';

        let query = 'https://api.jikan.moe/v4/anime?limit=12&sfw=true';
        if (genre) query += `&genres=${encodeURIComponent(genre)}`;
        if (season) query += `&season=${encodeURIComponent(season)}`;
        if (/^\d{4}$/.test(yearRaw)) query += `&start_date=${yearRaw}-01-01&end_date=${yearRaw}-12-31`;

        const searchParts = [search, lang, type].filter(Boolean);
        if (searchParts.length > 0) query += `&q=${encodeURIComponent(searchParts.join(' '))}`;

        let badgeLabel = 'ANIME';
        if (lang && type) badgeLabel = `${lang.charAt(0).toUpperCase() + lang.slice(1)} ${type.toUpperCase()}`;
        else if (lang) badgeLabel = lang.charAt(0).toUpperCase() + lang.slice(1);
        else if (type) badgeLabel = type.toUpperCase();

        try {
            const res = await fetch(query, { signal: AbortSignal.timeout(10000) });
            if (!res.ok) throw new Error(res.status === 429 ? 'Rate limited. Wait a second and retry.' : `HTTP ${res.status}`);
            const data = await res.json();
            if (!data.data || data.data.length === 0) {
                dubGrid.innerHTML = '<div class="message info" style="grid-column:1/-1;">No results found. Try different filters.</div>';
            } else {
                renderAnimeGrid(dubGrid, data.data, badgeLabel);
            }
        } catch (err) {
            dubGrid.innerHTML = `<div class="message info" style="grid-column:1/-1;">${escapeHtml(err.message || 'Error fetching results.')}</div>`;
        } finally {
            loadingDubs.style.display = 'none';
        }
    }

    let searchTimeout = null;
    if (applyFiltersBtn) {
        applyFiltersBtn.addEventListener('click', () => {
            if (searchTimeout) return;
            fetchDubs();
            applyFiltersBtn.disabled = true;
            searchTimeout = setTimeout(() => {
                applyFiltersBtn.disabled = false;
                searchTimeout = null;
            }, 1000);
        });
    }

    ['filter-search', 'filter-year'].forEach((id) => {
        const el = document.getElementById(id);
        if (el && applyFiltersBtn) {
            el.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') applyFiltersBtn.click();
            });
        }
    });

    // --- History ---
    function fetchHistory() {
        extAPI.storage.local.get(['watchHistory', 'historyNotes'], (result) => {
            const history = result.watchHistory || [];
            const notes = result.historyNotes || {};
            if (history.length === 0) {
                historyList.innerHTML = '<div class="message info" style="text-align:center; padding:40px 20px;">History is empty.</div>';
                return;
            }
            historyList.innerHTML = '';
            history.forEach((item) => {
                const date = new Date(item.timestamp).toLocaleDateString(undefined, {
                    month: 'short', day: 'numeric', hour: '2-digit', minute: '2-digit'
                });
                const note = notes[item.title] || '';
                const safeTitle = escapeHtml(item.title);
                const safeNote = escapeHtml(note);
                const entry = document.createElement('div');
                entry.className = 'glass-panel';
                entry.style.cssText = 'padding:16px; margin-bottom:12px; border-radius:12px; display:flex; justify-content:space-between; align-items:center;';
                entry.innerHTML = `
                    <div style="display:flex; flex-direction:column; gap:4px; flex:1; min-width:0;">
                        <div style="display:flex; align-items:center; gap:8px;">
                            <span style="font-size:16px; font-weight:600; color:var(--text-primary); white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${safeTitle}</span>
                            <span style="font-size:10px; color:var(--text-secondary); white-space:nowrap;">${escapeHtml(date)}</span>
                        </div>
                        ${note ? `<span style="font-size:12px; color:rgba(255,255,255,0.8);">${safeNote}</span>` : ''}
                        <input class="history-note-input" type="text" placeholder="Add note..." value="${safeNote}" data-title="${safeTitle}">
                    </div>
                    <button class="history-watch-btn btn-solid" style="padding:6px 16px; font-size:10px; margin-left:16px; width:auto;">WATCH</button>
                `;
                entry.querySelector('.history-watch-btn').addEventListener('click', () => {
                    extAPI.tabs.query({ active: true, currentWindow: true }, (tabs) => {
                        if (tabs[0] && /^https:\/\/([\w-]+\.)?crunchyroll\.com\//i.test(item.url || '')) {
                            extAPI.tabs.update(tabs[0].id, { url: item.url });
                        } else {
                            openCrunchyrollSearch(item.title);
                        }
                    });
                });
                entry.querySelector('.history-note-input').addEventListener('change', (e) => {
                    const title = e.target.dataset.title;
                    extAPI.storage.local.get(['historyNotes'], (res) => {
                        const n = res.historyNotes || {};
                        n[title] = e.target.value;
                        extAPI.storage.local.set({ historyNotes: n });
                    });
                });
                historyList.appendChild(entry);
            });
        });
    }

    // --- Nexus ---
    async function syncNexusData() {
        const nexusContent = document.getElementById('nexus-content');
        const nexusLoading = document.getElementById('nexus-loading');

        extAPI.storage.local.get(['currentAnimeTitle'], async (result) => {
            const title = result.currentAnimeTitle;
            if (!title) {
                nexusLoading.innerHTML = '<div style="padding:40px; text-align:center; color:rgba(255,255,255,0.3); font-family:JetBrains Mono,monospace; font-size:11px;">Open a Crunchyroll video to sync Wiki data.</div>';
                nexusLoading.style.display = 'block';
                nexusContent.style.display = 'none';
                return;
            }
            nexusLoading.innerText = 'Tuning into the Kitsune Network...';
            nexusLoading.style.display = 'block';
            try {
                const res = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(title)}&limit=1`, { signal: AbortSignal.timeout(10000) });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                if (data.data?.[0]) {
                    renderNexus(data.data[0]);
                } else {
                    nexusLoading.innerText = 'No Wiki entry found for this title.';
                }
            } catch (err) {
                console.error("Nexus sync error:", err);
                nexusLoading.innerText = 'Could not reach Wiki network. Try again.';
            }
        });
    }

    function renderNexus(anime) {
        const nexusContent = document.getElementById('nexus-content');
        const nexusLoading = document.getElementById('nexus-loading');
        const genres = (anime.genres || []).map((g) => g.name).join(', ');
        const studio = anime.studios?.[0]?.name || 'Unknown';
        const title = anime.title || 'Unknown';
        const img = safeImageUrl(anime.images?.jpg?.large_image_url || anime.images?.jpg?.image_url);
        const synopsis = anime.synopsis ? `${anime.synopsis.substring(0, 300)}...` : 'No synopsis available.';

        nexusContent.dataset.anime = JSON.stringify({ title, studio, score: anime.score, genres });
        nexusContent.innerHTML = `
            <section style="position:relative; width:100%; height:300px; border-radius:12px; overflow:hidden; margin-bottom:16px;">
                <img src="${escapeHtml(img)}" alt="${escapeHtml(title)}" style="position:absolute; inset:0; width:100%; height:100%; object-fit:cover; mask-image:linear-gradient(to bottom, black 40%, transparent 100%); -webkit-mask-image:linear-gradient(to bottom, black 40%, transparent 100%);">
                <div style="position:absolute; inset:0; display:flex; flex-direction:column; justify-content:flex-end; padding:16px;">
                    <div class="glass-panel" style="padding:12px; border-radius:12px; transform:translateY(8px); box-shadow:0 8px 32px rgba(0,0,0,0.5);">
                        <div style="display:flex; align-items:center; justify-content:space-between; margin-bottom:8px;">
                            <span style="font-size:10px; color:var(--text-secondary); letter-spacing:0.2em; text-transform:uppercase;">Wiki Nexus</span>
                            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="var(--text-secondary)" stroke-width="2"><path d="m19 21-7-5-7 5V5a2 2 0 0 1 2-2h10a2 2 0 0 1 2 2z"/></svg>
                        </div>
                        <h1 style="font-size:24px; font-weight:600; color:var(--text-primary); letter-spacing:-0.5px; line-height:1.1; margin:0;">${escapeHtml(title.toUpperCase())}</h1>
                    </div>
                </div>
            </section>
            <div style="display:flex; flex-direction:column; gap:24px;">
                <section style="display:grid; grid-template-columns:1fr 1fr; gap:12px;">
                    <div class="glass-panel" style="padding:16px; border-radius:8px; display:flex; flex-direction:column; justify-content:center; align-items:flex-start;">
                        <span style="font-size:10px; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.1em; margin-bottom:4px; opacity:0.7;">STUDIO</span>
                        <span style="font-size:20px; font-weight:600; color:var(--text-primary); line-height:1;">${escapeHtml(studio)}</span>
                    </div>
                    <div class="glass-panel" style="padding:16px; border-radius:8px; display:flex; flex-direction:column; justify-content:center; align-items:flex-start;">
                        <span style="font-size:10px; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.1em; margin-bottom:4px; opacity:0.7;">SCORE</span>
                        <div style="display:flex; align-items:center; gap:4px;">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="var(--text-primary)" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg>
                            <span style="font-size:20px; font-weight:600; color:var(--text-primary); line-height:1;">${escapeHtml(anime.score ?? 'N/A')}</span>
                        </div>
                    </div>
                    <div class="glass-panel" style="padding:16px; border-radius:8px; display:flex; flex-direction:column; justify-content:center; align-items:flex-start;">
                        <span style="font-size:10px; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.1em; margin-bottom:4px; opacity:0.7;">SEASON</span>
                        <span style="font-size:16px; font-weight:400; color:var(--text-primary); line-height:1; text-transform:uppercase;">${escapeHtml(anime.season || '?')} ${escapeHtml(anime.year || '')}</span>
                    </div>
                    <div class="glass-panel" style="padding:16px; border-radius:8px; display:flex; flex-direction:column; justify-content:center; align-items:flex-start;">
                        <span style="font-size:10px; color:var(--text-secondary); text-transform:uppercase; letter-spacing:0.1em; margin-bottom:4px; opacity:0.7;">STATUS</span>
                        <span style="font-size:16px; font-weight:400; color:var(--text-primary); line-height:1; text-transform:uppercase;">${escapeHtml(anime.status || 'Unknown')}</span>
                    </div>
                </section>
                <section style="display:flex; flex-direction:column; gap:8px;">
                    <div style="display:flex; align-items:center; gap:8px; padding:0 8px;">
                        <div style="width:4px; height:16px; background:var(--text-primary); border-radius:999px; box-shadow:0 0 8px rgba(255,255,255,0.5);"></div>
                        <h2 style="font-size:14px; font-weight:500; color:var(--text-primary); text-transform:uppercase; letter-spacing:0.1em; margin:0;">Synopsis</h2>
                    </div>
                    <div class="glass-panel" style="border-radius:12px; padding:24px;">
                        <p style="font-size:14px; color:rgba(255,255,255,0.8); line-height:1.7; margin:0;">${escapeHtml(synopsis)}</p>
                    </div>
                </section>
            </div>
        `;
        nexusLoading.style.display = 'none';
        nexusContent.style.display = 'block';
    }

    // --- Schedule ---
    function jstToLocal(jstDay, jstTime) {
        const next = getNextJstBroadcast(jstDay, jstTime);
        if (!next) return jstTime ? `${jstTime} JST` : 'TBD';
        const localTime = next.toLocaleTimeString([], { hour: '2-digit', minute: '2-digit', hour12: true });
        const localDay = next.toLocaleDateString([], { weekday: 'long' });
        return `${localDay} ${localTime} LOCAL`;
    }

    async function fetchSchedule() {
        const list = document.getElementById('pulse-schedule');
        const loading = document.getElementById('loading-pulse');
        if (loading) {
            loading.style.display = 'block';
            loading.innerText = 'Intercepting broadcast signals...';
        }
        try {
            const days = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
            const today = days[new Date().getDay()];
            const res = await fetch(`https://api.jikan.moe/v4/schedules?filter=${today}&limit=8`, { signal: AbortSignal.timeout(10000) });
            if (!res.ok) throw new Error(`HTTP ${res.status}`);
            const data = await res.json();
            if (data.data) {
                list.innerHTML = '';
                data.data.forEach((anime) => {
                    const item = document.createElement('div');
                    item.className = 'glass-panel';
                    item.style.cssText = 'padding:16px; margin-bottom:12px; border-radius:12px; display:flex; justify-content:space-between; align-items:center; cursor:pointer; transition:all 0.2s ease;';
                    item.addEventListener('mouseenter', () => { item.style.background = 'rgba(255,255,255,0.08)'; item.style.transform = 'translateY(-2px)'; });
                    item.addEventListener('mouseleave', () => { item.style.background = ''; item.style.transform = ''; });

                    const localBroadcast = jstToLocal(anime.broadcast?.day, anime.broadcast?.time);
                    item.innerHTML = `
                        <div style="display:flex; flex-direction:column; gap:6px; max-width:80%;">
                            <span style="font-size:16px; font-weight:600; color:var(--text-primary); letter-spacing:-0.5px; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${escapeHtml(anime.title)}</span>
                            <div style="display:flex; align-items:center; gap:6px;">
                                <div style="width:6px; height:6px; border-radius:50%; background:#00ff88; box-shadow:0 0 8px #00ff88;"></div>
                                <span style="font-size:12px; color:rgba(255,255,255,0.6);">${escapeHtml(localBroadcast)}</span>
                            </div>
                        </div>
                        <div style="padding:4px 8px; border-radius:999px; background:rgba(255,255,255,0.1); border:1px solid rgba(255,255,255,0.2);">
                            <span style="font-size:10px; color:#fff; font-weight:700; letter-spacing:1px; font-family:'Hanken Grotesk',sans-serif;">LIVE</span>
                        </div>
                    `;
                    item.addEventListener('click', () => openCrunchyrollSearch(anime.title));
                    list.appendChild(item);
                });
                if (loading) loading.style.display = 'none';
            }
        } catch (err) {
            console.error("Pulse error:", err);
            if (loading) loading.innerText = 'Could not load schedule. Try again.';
        }
    }

    if (clearHistoryBtn) {
        clearHistoryBtn.addEventListener('click', () => {
            if (confirm("Clear entire watch history?")) {
                extAPI.storage.local.remove(['watchHistory', 'historyNotes'], () => {
                    fetchHistory();
                    updateDashboardStats();
                });
            }
        });
    }

    // --- Watchlist ---
    function addToWatchlist(item) {
        extAPI.storage.local.get(['watchlist'], (result) => {
            let list = result.watchlist || [];
            if (list.find((w) => w.title === item.title)) return;
            list.unshift(item);
            if (list.length > 50) list = list.slice(0, 50);
            extAPI.storage.local.set({ watchlist: list }, updateDashboardStats);
        });
    }

    function renderWatchlist() {
        const container = document.getElementById('watchlist-container');
        if (!container) return;
        extAPI.storage.local.get(['watchlist'], (result) => {
            const list = result.watchlist || [];
            if (list.length === 0) {
                container.innerHTML = '<div class="watchlist-empty" style="grid-column:1/-1;">Watchlist is empty. Add anime from Trending or Dub Finder.</div>';
                return;
            }
            container.innerHTML = '';
            list.forEach((item) => {
                const safeTitle = escapeHtml(item.title);
                const card = document.createElement('div');
                card.className = 'glass-panel';
                card.style.cssText = 'position:relative; border-radius:12px; overflow:hidden; aspect-ratio:3/4; cursor:pointer; transition:transform 0.3s ease;';
                card.addEventListener('mouseenter', () => card.style.transform = 'scale(1.02)');
                card.addEventListener('mouseleave', () => card.style.transform = '');

                card.innerHTML = `
                    <img src="${escapeHtml(safeImageUrl(item.img))}" alt="${safeTitle}" loading="lazy" style="width:100%; height:100%; object-fit:cover;">
                    <div style="position:absolute; inset:0; background:linear-gradient(to top, rgba(0,0,0,0.9) 0%, rgba(0,0,0,0.4) 50%, transparent 100%);"></div>
                    <button class="watchlist-remove-btn" data-title="${safeTitle}" style="position:absolute; top:8px; right:8px; width:24px; height:24px; border-radius:50%; background:rgba(0,0,0,0.5); backdrop-filter:blur(4px); border:1px solid rgba(255,255,255,0.2); color:#fff; display:flex; align-items:center; justify-content:center; cursor:pointer; font-size:12px;" title="Remove">×</button>
                    <div style="position:absolute; bottom:0; left:0; right:0; padding:12px; display:flex; flex-direction:column; gap:4px;">
                        <div style="display:inline-block; align-self:flex-start; padding:2px 8px; border-radius:999px; background:rgba(255,255,255,0.1); border:1px solid rgba(255,255,255,0.2);">
                            <span style="font-size:8px; font-weight:700; color:var(--text-primary); letter-spacing:1px; text-transform:uppercase;">${escapeHtml(item.score || 'N/A')}</span>
                        </div>
                        <h3 style="font-size:14px; font-weight:600; color:var(--text-primary); margin:0; white-space:nowrap; overflow:hidden; text-overflow:ellipsis;">${safeTitle}</h3>
                    </div>
                `;
                card.querySelector('.watchlist-remove-btn').addEventListener('click', (e) => {
                    e.stopPropagation();
                    extAPI.storage.local.get(['watchlist'], (res) => {
                        const wl = (res.watchlist || []).filter((w) => w.title !== item.title);
                        extAPI.storage.local.set({ watchlist: wl }, () => {
                            renderWatchlist();
                            updateDashboardStats();
                        });
                    });
                });
                card.addEventListener('click', (e) => {
                    if (e.target.closest('.watchlist-remove-btn')) return;
                    openCrunchyrollSearch(item.title);
                });
                container.appendChild(card);
            });
        });
    }

    // --- Export / Import ---
    const exportBtn = document.getElementById('export-data');
    const importBtn = document.getElementById('import-data');
    const importFile = document.getElementById('import-file');

    if (exportBtn) {
        exportBtn.addEventListener('click', () => {
            extAPI.storage.local.get(null, (data) => {
                const blob = new Blob([JSON.stringify(data, null, 2)], { type: 'application/json' });
                const url = URL.createObjectURL(blob);
                const a = document.createElement('a');
                a.href = url;
                a.download = `kitsune_backup_${Date.now()}.json`;
                a.click();
                URL.revokeObjectURL(url);
                showSettingsMsg('Data exported.');
            });
        });
    }

    if (importBtn && importFile) {
        importBtn.addEventListener('click', () => importFile.click());
        importFile.addEventListener('change', (e) => {
            const file = e.target.files[0];
            if (!file) return;
            const reader = new FileReader();
            reader.onload = (ev) => {
                try {
                    const parsed = JSON.parse(ev.target.result);
                    if (!parsed || typeof parsed !== 'object' || Array.isArray(parsed)) {
                        throw new Error('Invalid backup object');
                    }
                    const sanitized = {};
                    for (const [k, v] of Object.entries(parsed)) {
                        if (ALLOWED_IMPORT_KEYS.has(k)) sanitized[k] = v;
                    }
                    if (Object.keys(sanitized).length === 0) {
                        throw new Error('No recognized Kitsune keys found');
                    }
                    extAPI.storage.local.set(sanitized, () => {
                        showSettingsMsg('Data imported. Reloading...', false, 0);
                        setTimeout(() => location.reload(), 1200);
                    });
                } catch {
                    showSettingsMsg('Invalid file format.', true);
                }
            };
            reader.readAsText(file);
            e.target.value = '';
        });
    }

    // --- Advanced AI Recommender ---
    const btnScanHistory = document.getElementById('btn-scan-history');
    if (btnScanHistory) {
        btnScanHistory.addEventListener('click', () => {
            const loadingEl = document.getElementById('ai-recommend-loading');
            const resultsEl = document.getElementById('ai-recommend-results');
            const profileContainer = document.getElementById('ai-taste-profile');
            const profileText = document.getElementById('ai-taste-text');
            const cravingInput = document.getElementById('ai-craving-input');

            btnScanHistory.style.display = 'none';
            if (cravingInput) cravingInput.disabled = true;
            loadingEl.style.display = 'block';
            resultsEl.innerHTML = '';
            profileContainer.style.display = 'none';

            extAPI.storage.local.get(['watchHistory'], (res) => {
                const history = res.watchHistory || [];
                if (history.length === 0) {
                    loadingEl.style.display = 'none';
                    btnScanHistory.style.display = 'flex';
                    if (cravingInput) cravingInput.disabled = false;
                    resultsEl.innerHTML = '<div style="text-align:center; color:var(--text-secondary);">Watch history is empty. Go watch some anime first!</div>';
                    return;
                }

                const craving = cravingInput ? cravingInput.value.trim() : '';

                extAPI.runtime.sendMessage({ action: "getAdvancedAIRecommendations", history, craving }, async (response) => {
                    loadingEl.style.display = 'none';
                    btnScanHistory.style.display = 'flex';
                    if (cravingInput) cravingInput.disabled = false;

                    if (extAPI.runtime.lastError || !response) {
                        resultsEl.innerHTML = `<div style="color:#ff3366; text-align:center;">Error: ${escapeHtml(extAPI.runtime.lastError?.message || 'No response from background worker.')}</div>`;
                        return;
                    }
                    if (response.error) {
                        resultsEl.innerHTML = `<div style="color:#ff3366; text-align:center;">Error: ${escapeHtml(response.error)}</div>`;
                        return;
                    }

                    const data = response.data;
                    if (!response.success || !data) {
                        resultsEl.innerHTML = '<div style="color:#ff3366; text-align:center;">Failed to parse AI response.</div>';
                        return;
                    }

                    if (data.profile) {
                        profileText.textContent = data.profile;
                        profileContainer.style.display = 'block';
                    }

                    if (Array.isArray(data.recommendations)) {
                        resultsEl.innerHTML = '';
                        for (let i = 0; i < data.recommendations.length; i++) {
                            const rec = data.recommendations[i] || {};
                            let imgUrl = FALLBACK_POSTER;
                            let scoreStr = 'N/A';
                            let epsStr = '?';
                            let displayTitle = rec.title || 'Unknown';
                            const category = String(rec.category || 'Wildcard');

                            // Space Jikan lookups slightly to respect its 3 req/s rate limit.
                            if (i > 0) await new Promise((r) => setTimeout(r, 350));
                            try {
                                const jikanRes = await fetch(`https://api.jikan.moe/v4/anime?q=${encodeURIComponent(displayTitle)}&limit=1`, { signal: AbortSignal.timeout(8000) });
                                if (jikanRes.ok) {
                                    const jikanData = await jikanRes.json();
                                    const anime = jikanData.data?.[0];
                                    if (anime) {
                                        imgUrl = safeImageUrl(anime.images?.webp?.large_image_url || anime.images?.jpg?.large_image_url);
                                        scoreStr = anime.score ?? 'N/A';
                                        epsStr = anime.episodes ?? '?';
                                        displayTitle = anime.title || displayTitle;
                                    }
                                }
                            } catch {
                                console.log("Jikan fetch failed for", displayTitle);
                            }

                            let badgeClass = 'badge-wildcard';
                            if (category.includes('Masterpiece')) badgeClass = 'badge-masterpiece';
                            else if (category.includes('Gem')) badgeClass = 'badge-gem';

                            const card = document.createElement('div');
                            card.className = 'recommend-card';
                            card.innerHTML = `
                                <div class="recommend-badge ${badgeClass}">${escapeHtml(category.toUpperCase())}</div>
                                <div class="recommend-header">
                                    <img src="${escapeHtml(imgUrl)}" class="recommend-img" alt="${escapeHtml(displayTitle)}">
                                    <div>
                                        <div class="recommend-title">${escapeHtml(displayTitle)}</div>
                                        <div class="recommend-meta">
                                            <span style="display:flex; align-items:center; gap:4px;"><svg width="10" height="10" viewBox="0 0 24 24" fill="currentColor" stroke="none"><polygon points="12 2 15.09 8.26 22 9.27 17 14.14 18.18 21.02 12 17.77 5.82 21.02 7 14.14 2 9.27 8.91 8.26 12 2"/></svg> ${escapeHtml(scoreStr)}</span>
                                            <span>•</span>
                                            <span>${escapeHtml(epsStr)} EPS</span>
                                        </div>
                                    </div>
                                </div>
                                <div class="recommend-reason">"${escapeHtml(rec.reason || '')}"</div>
                            `;
                            card.addEventListener('click', () => openCrunchyrollSearch(displayTitle));
                            resultsEl.appendChild(card);
                        }
                    }
                });
            });
        });

        const cravingInput = document.getElementById('ai-craving-input');
        if (cravingInput) {
            cravingInput.addEventListener('keydown', (e) => {
                if (e.key === 'Enter') {
                    e.preventDefault();
                    btnScanHistory.click();
                }
            });
        }
    }

    // --- Update Notifier ---
    function showUpdateBanner(latestVersion, state) {
        const banner = document.getElementById('update-banner');
        const text = document.getElementById('update-banner-text');
        const openBtn = document.getElementById('update-open-btn');
        const dismissBtn = document.getElementById('update-dismiss-btn');
        if (!banner || !text) return;

        text.textContent = `Update available: v${latestVersion}`;
        banner.style.display = 'flex';
        if (openBtn) {
            openBtn.onclick = () => extAPI.tabs.create({ url: REPO_URL });
        }
        if (dismissBtn) {
            dismissBtn.onclick = () => {
                banner.style.display = 'none';
                extAPI.storage.local.set({ updateCheck: { ...state, dismissedVersion: latestVersion } });
            };
        }
    }

    function checkForUpdates() {
        const localVersion = extAPI.runtime.getManifest?.().version || '0';
        const badge = document.getElementById('version-badge');
        if (badge) badge.textContent = `v${localVersion}`;

        extAPI.storage.local.get(['updateCheck'], async (result) => {
            const cached = result.updateCheck || {};
            const now = Date.now();
            if (cached.latestVersion && cached.checkedAt && (now - cached.checkedAt) < UPDATE_CHECK_INTERVAL_MS) {
                if (isNewerVersion(cached.latestVersion, localVersion) && cached.dismissedVersion !== cached.latestVersion) {
                    showUpdateBanner(cached.latestVersion, cached);
                }
                return;
            }
            try {
                const res = await fetch(UPDATE_MANIFEST_URL, { cache: 'no-store', signal: AbortSignal.timeout(8000) });
                if (!res.ok) return;
                const remoteManifest = await res.json();
                const latestVersion = typeof remoteManifest?.version === 'string' ? remoteManifest.version.trim() : '';
                if (!latestVersion) return;

                const nextState = {
                    checkedAt: now,
                    latestVersion,
                    dismissedVersion: cached.dismissedVersion || ''
                };
                extAPI.storage.local.set({ updateCheck: nextState });
                if (isNewerVersion(latestVersion, localVersion) && nextState.dismissedVersion !== latestVersion) {
                    showUpdateBanner(latestVersion, nextState);
                }
            } catch {
                // Offline or blocked — fail silently.
            }
        });
    }

    checkForUpdates();
});
