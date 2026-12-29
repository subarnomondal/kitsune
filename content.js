// content.js
const extAPI = typeof browser !== 'undefined' ? browser : chrome;

let STATE = {
    autoSkipEnabled: true,
    blurSpoilersEnabled: false,
    theatreModeEnabled: false,
    autoPauseEnabled: false,
    autoNextEnabled: true,
    showFloatingMenu: true,
    translationEnabled: false,
    targetLanguage: 'bn',
    hideComments: false,
    hideHeader: false,
    ambientGlow: false,
    lucidMode: false,
    lucidIntensity: 3,
    skipIntroText: ["skip intro", "skip credits", "skip preview", "skip", "skip outro", "next episode"],
    checkInterval: 1000,
    themeColor: '#ffffff',
    activeProfile: 'Default',
    tabSwitchPip: false,
    absoluteBingeMode: false,
    autoMaxQuality: false,
    audioVolumeBoost: 100,
    filterBrightness: 100,
    filterContrast: 100,
    filterSaturation: 100,
    subSize: 100,
    subColor: '#ffffff',
    subBgOpacity: 0,
    subFont: 'default',
    anilistToken: '',
    malClientId: '',
    dubbingEnabled: false,
    dubbingVoice: 'en-US-AriaNeural',
    shortcutPlay: 'Space',
    shortcutFs: 'f',
    shortcutSkip: 'n'
};

const KITSUNE_ICON_SVG = '<svg width="22" height="22" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5" stroke-linejoin="round" stroke-linecap="round"><path d="M4 4l3.5 6L12 8l4.5 2L20 4v7c0 5-5 10-8 10S4 16 4 11V4z"/><path d="M9 12h.01M15 12h.01"/><path d="M12 15l-1 2h2l-1-2z" fill="currentColor"/></svg>';
const CLOSE_ICON_SVG = '<svg width="18" height="18" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M18 6 6 18M6 6l12 12"/></svg>';

let dubbingAudio = new Audio();
let savedVideoVolume = null;
let duckedVideo = null;

function restoreVideoVolume() {
    if (duckedVideo && savedVideoVolume !== null) {
        duckedVideo.volume = savedVideoVolume;
    }
    savedVideoVolume = null;
    duckedVideo = null;
}

function escapeHtml(str) {
    return String(str ?? '').replace(/[&<>"']/g, (ch) => (
        { '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;', "'": '&#39;' }[ch]
    ));
}

function updateConfig(patch) {
    extAPI.storage.local.get(['crConfig'], (result) => {
        extAPI.storage.local.set({ crConfig: { ...(result.crConfig || {}), ...patch } });
    });
}

function updateSpeedDisplay(rate) {
    const spdVal = document.getElementById('cr-spd-val');
    if (spdVal) spdVal.innerText = rate.toFixed(2).replace(/\.00$/, '') + 'x';
}

extAPI.storage.local.get(['crConfig'], (result) => {
    if (result.crConfig) {
        Object.assign(STATE, result.crConfig);
        applyPremiumFeatures();
        if (STATE.translationEnabled || STATE.dubbingEnabled) {
            startSubtitleObserver();
        }
    }
});

extAPI.storage.onChanged.addListener((changes, areaName) => {
    if (areaName === 'local' && changes.crConfig?.newValue) {
        const wasSubActive = STATE.translationEnabled || STATE.dubbingEnabled;
        Object.assign(STATE, changes.crConfig.newValue);
        applyPremiumFeatures();
        const isSubActive = STATE.translationEnabled || STATE.dubbingEnabled;
        if (isSubActive && !wasSubActive) {
            startSubtitleObserver();
        } else if (!isSubActive && subtitleObserver) {
            subtitleObserver.disconnect();
            subtitleObserver = null;
        }
    }
});

function injectCSS() {
    if (document.getElementById('cr-enhancer-styles')) return;
    const style = document.createElement('style');
    style.id = 'cr-enhancer-styles';
    style.textContent = `
        body.cr-theatre-mode [data-t="video-player-container"],
        body.cr-theatre-mode [data-testid="video-player-container"],
        body.cr-theatre-mode .video-player-wrapper,
        body.cr-theatre-mode #player_container {
            position: fixed !important;
            top: 0 !important; left: 0 !important;
            width: 100vw !important; height: 100vh !important;
            z-index: 9999 !important; background: #000 !important;
        }
        body.cr-theatre-mode { overflow: hidden !important; }
        body.cr-video-filters video {
            filter: var(--video-filters) !important;
            image-rendering: -webkit-optimize-contrast !important;
        }
        body.cr-blur-spoilers .thumbnail,
        body.cr-blur-spoilers img[src*="thumbnails"] {
            filter: blur(15px) !important; transition: filter 0.3s ease !important;
        }
        body.cr-blur-spoilers .thumbnail:hover,
        body.cr-blur-spoilers img[src*="thumbnails"]:hover {
            filter: blur(0px) !important;
        }
        #cr-floating-menu {
            --cr-dur: 380ms;
            --cr-op-dur: 260ms;
            --cr-delay-scale: 0;
            position: fixed; bottom: 90px; right: 24px; width: 280px;
            background: rgba(10, 10, 10, 0.68); border: 1px solid rgba(255,255,255,0.1);
            border-radius: 999px;
            backdrop-filter: blur(24px) saturate(1.5);
            -webkit-backdrop-filter: blur(24px) saturate(1.5);
            padding: 24px; z-index: 2147483647;
            display: flex; flex-direction: column; gap: 14px;
            transform-origin: calc(100% - 24px) calc(100% + 42px);
            transform: translate3d(0, 18px, 0) scale(0.18);
            opacity: 0; visibility: hidden; pointer-events: none;
            will-change: transform, opacity, border-radius;
            transition:
                transform var(--cr-dur) cubic-bezier(0.4, 0, 0.2, 1),
                opacity var(--cr-op-dur) ease-out,
                border-radius var(--cr-dur) cubic-bezier(0.4, 0, 0.2, 1),
                visibility 0s linear var(--cr-dur);
            font-family: system-ui, -apple-system, sans-serif;
            box-shadow: 0 20px 40px rgba(0,0,0,0.5), inset 0 1px 1px rgba(255,255,255,0.12);
        }
        #cr-floating-menu.open {
            opacity: 1; visibility: visible; pointer-events: auto;
            border-radius: 22px;
            transform: translate3d(0, 0, 0) scale(1);
            transition:
                transform var(--cr-dur) cubic-bezier(0.34, 1.32, 0.64, 1),
                opacity var(--cr-op-dur) ease,
                border-radius var(--cr-dur) cubic-bezier(0.22, 1, 0.36, 1),
                visibility 0s linear 0s;
        }
        #cr-floating-toggle {
            position: fixed; bottom: 24px; right: 24px;
            width: 48px; height: 48px; border-radius: 24px;
            background: rgba(10, 10, 10, 0.65); border: 1px solid rgba(255,255,255,0.08);
            backdrop-filter: blur(24px) saturate(1.5);
            -webkit-backdrop-filter: blur(24px) saturate(1.5);
            color: #fff; font-size: 20px; cursor: pointer;
            z-index: 2147483647;
            display: flex; align-items: center; justify-content: center;
            transition: transform 0.32s cubic-bezier(0.34, 1.4, 0.64, 1), background 0.25s ease, color 0.25s ease, box-shadow 0.25s ease;
            box-shadow: 0 8px 16px rgba(0,0,0,0.4), inset 0 1px 1px rgba(255,255,255,0.1);
        }
        #cr-floating-toggle:hover {
            transform: scale(1.08);
            background: rgba(255,255,255,0.12);
        }
        #cr-floating-toggle:active {
            transform: scale(0.86);
        }
        #cr-floating-toggle svg {
            animation: cr-icon-pop 0.28s cubic-bezier(0.34, 1.4, 0.64, 1);
        }
        @keyframes cr-icon-pop {
            0% { opacity: 0; transform: scale(0.5) rotate(-35deg); }
            100% { opacity: 1; transform: scale(1) rotate(0deg); }
        }
        *:fullscreen #cr-floating-toggle {
            opacity: 0.3 !important;
        }
        *:fullscreen #cr-floating-toggle:hover {
            opacity: 1 !important;
            background: rgba(255,255,255,0.1) !important;
        }
        #cr-floating-menu > div {
            display: flex; align-items: center; justify-content: space-between;
            gap: 12px; font-size: 13px; font-weight: 500; color: rgba(255,255,255,0.9);
            opacity: 0; transform: translateY(8px) scale(0.96);
            transition: opacity var(--cr-op-dur) ease, transform var(--cr-dur) ease;
        }
        #cr-floating-menu.open > div {
            opacity: 1; transform: translateY(0) scale(1);
            transition: opacity var(--cr-op-dur) ease, transform var(--cr-dur) cubic-bezier(0.22, 1, 0.36, 1);
        }
        #cr-floating-menu.open > div:nth-child(2) { transition-delay: calc(0.03s * var(--cr-delay-scale)); }
        #cr-floating-menu.open > div:nth-child(3) { transition-delay: calc(0.05s * var(--cr-delay-scale)); }
        #cr-floating-menu.open > div:nth-child(4) { transition-delay: calc(0.07s * var(--cr-delay-scale)); }
        #cr-floating-menu.open > div:nth-child(5) { transition-delay: calc(0.09s * var(--cr-delay-scale)); }
        #cr-floating-menu.open > div:nth-child(6) { transition-delay: calc(0.11s * var(--cr-delay-scale)); }
        #cr-floating-menu.open > div:nth-child(7) { transition-delay: calc(0.13s * var(--cr-delay-scale)); }
        #cr-floating-menu.open > div:nth-child(8) { transition-delay: calc(0.15s * var(--cr-delay-scale)); }
        #cr-floating-menu.open > div:nth-child(n+9) { transition-delay: calc(0.17s * var(--cr-delay-scale)); }
        @media (prefers-reduced-motion: reduce) {
            #cr-floating-menu, #cr-floating-menu > div, #cr-floating-toggle, #cr-floating-toggle svg, #kitsune-chat-overlay {
                transition: none !important;
                animation: none !important;
            }
        }
        #kitsune-chat-overlay {
            --cr-dur: 360ms;
            --cr-op-dur: 240ms;
            transform-origin: bottom right;
            transform: translate3d(0, 24px, 0) scale(0.84);
            opacity: 0; visibility: hidden; pointer-events: none;
            border-radius: 36px;
            transition:
                transform var(--cr-dur) cubic-bezier(0.4, 0, 0.2, 1),
                opacity var(--cr-op-dur) ease-out,
                border-radius var(--cr-dur) cubic-bezier(0.4, 0, 0.2, 1),
                visibility 0s linear var(--cr-dur);
        }
        #kitsune-chat-overlay.open {
            transform: translate3d(0, 0, 0) scale(1);
            opacity: 1; visibility: visible; pointer-events: auto;
            border-radius: 16px;
            transition:
                transform var(--cr-dur) cubic-bezier(0.34, 1.28, 0.64, 1),
                opacity var(--cr-op-dur) ease,
                border-radius var(--cr-dur) cubic-bezier(0.22, 1, 0.36, 1),
                visibility 0s linear 0s;
        }
        #cr-floating-menu .cr-shortcuts {
            display: grid; grid-template-columns: 1fr 1fr;
            gap: 6px 12px; margin-top: 4px; padding-top: 10px;
            border-top: 1px solid rgba(255,255,255,0.1);
            font-family: 'JetBrains Mono', ui-monospace, monospace;
            font-size: 10px; font-weight: 500; color: rgba(255,255,255,0.55);
        }
        #cr-floating-menu .cr-shortcut-item {
            display: flex; align-items: center; justify-content: flex-start;
            gap: 6px; white-space: nowrap;
        }
        #cr-floating-menu .cr-shortcuts kbd {
            background: rgba(255,255,255,0.08);
            border: 1px solid rgba(255,255,255,0.14);
            border-radius: 4px;
            padding: 1px 5px;
            font-family: inherit;
            font-size: 9px;
            font-weight: 700;
            color: rgba(255,255,255,0.85);
            line-height: 1.4;
        }
        #cr-btn-chat.cr-btn-glass {
            background: linear-gradient(135deg, rgba(255,0,204,0.28), rgba(51,51,255,0.28)) !important;
            border-color: rgba(255,0,204,0.45) !important;
        }
        #cr-btn-chat.cr-btn-glass:hover {
            background: linear-gradient(135deg, rgba(255,0,204,0.42), rgba(51,51,255,0.42)) !important;
        }
        #cr-btn-spd-down.cr-btn-glass,
        #cr-btn-spd-up.cr-btn-glass {
            padding: 4px 10px !important;
            flex: 0 0 auto !important;
        }
        .cr-switch { position: relative; display: inline-block; width: 36px; height: 20px; flex-shrink: 0; }
        .cr-switch input { opacity: 0; width: 0; height: 0; }
        .cr-slider {
            position: absolute; cursor: pointer; top: 0; left: 0; right: 0; bottom: 0;
            background: rgba(255,255,255,0.1); border: 1px solid rgba(255,255,255,0.1);
            border-radius: 20px; transition: .4s cubic-bezier(0.16,1,0.3,1);
        }
        .cr-slider:before {
            position: absolute; content: ""; height: 14px; width: 14px;
            left: 2px; bottom: 2px; background: #fff; border-radius: 50%;
            transition: .4s cubic-bezier(0.16,1,0.3,1);
            box-shadow: 0 2px 4px rgba(0,0,0,0.3);
        }
        input:checked + .cr-slider { background: #ffffff; border-color: #ffffff; }
        input:checked + .cr-slider:before { transform: translateX(16px); background: #000; }

        .cr-btn-glass {
            background: rgba(255,255,255,0.05) !important;
            border: 1px solid rgba(255,255,255,0.1) !important;
            border-radius: 8px !important;
            color: #fff !important;
            padding: 10px 12px !important;
            cursor: pointer !important;
            font-family: system-ui, -apple-system, sans-serif !important;
            font-size: 11px !important;
            font-weight: 600 !important;
            flex: 1 !important;
            transition: all 0.2s cubic-bezier(0.16,1,0.3,1) !important;
            letter-spacing: 0.5px !important;
        }
        .cr-btn-glass:hover {
            background: rgba(255,255,255,0.15) !important;
            transform: translateY(-2px) !important;
        }
        .cr-btn-glass:active {
            transform: scale(0.93) !important;
        }
        .cr-sel-glass {
            background: rgba(0,0,0,0.4) !important;
            color: #fff !important;
            border: 1px solid rgba(255,255,255,0.1) !important;
            border-radius: 8px !important;
            font-family: system-ui, -apple-system, sans-serif !important;
            font-size: 12px !important;
            width: 100% !important;
            padding: 8px 12px !important;
            outline: none !important;
            appearance: none !important;
        }

        body.cr-hide-comments #comments,
        body.cr-hide-comments .erc-comments { display: none !important; }
        body.cr-hide-header .erc-header, body.cr-hide-header .erc-footer,
        body.cr-hide-header header, body.cr-hide-header footer { display: none !important; }
        body.cr-ambient-glow [data-t="video-player-container"] {
            box-shadow: 0 0 80px rgba(255,255,255,0.15) !important;
            transition: box-shadow 2s ease-in-out;
        }
    `;
    document.head.appendChild(style);
}

async function translateText(text, targetLang) {
    if (!text || !targetLang) return text;
    try {
        const response = await new Promise((resolve) => {
            extAPI.runtime.sendMessage({ action: "translateText", text, targetLang }, (res) => {
                if (extAPI.runtime.lastError) {
                    console.warn("[Kitsune] Translation msg error:", extAPI.runtime.lastError.message);
                    resolve(null);
                } else {
                    resolve(res);
                }
            });
        });
        if (response?.translatedText) return response.translatedText;
    } catch (e) {
        console.error("[Kitsune] Translation error:", e);
    }
    return text;
}

function applyPremiumFeatures() {
    document.body.classList.toggle('cr-hide-comments', STATE.hideComments);
    document.body.classList.toggle('cr-hide-header', STATE.hideHeader);
    document.body.classList.toggle('cr-ambient-glow', STATE.ambientGlow);
    document.body.classList.toggle('cr-theatre-mode', STATE.theatreModeEnabled);
    document.body.classList.toggle('cr-blur-spoilers', STATE.blurSpoilersEnabled);

    const floatToggle = document.getElementById('cr-floating-toggle');
    if (floatToggle) {
        floatToggle.style.display = STATE.showFloatingMenu ? 'flex' : 'none';
    }
    syncSwitches();
    applyVideoFilters();
    applySubtitleStyles();
    const video = document.querySelector('video');
    if (video) applyVolumeBoost(video);
}

function syncSwitches() {
    const toggles = {
        'cr-tg-skip': STATE.autoSkipEnabled,
        'cr-tg-theatre': STATE.theatreModeEnabled,
        'cr-tg-blur': STATE.blurSpoilersEnabled,
        'cr-tg-translate': STATE.translationEnabled,
        'cr-tg-comments': STATE.hideComments,
        'cr-tg-header': STATE.hideHeader,
        'cr-tg-glow': STATE.ambientGlow,
        'cr-tg-lucid': STATE.lucidMode
    };
    for (const [id, val] of Object.entries(toggles)) {
        const el = document.getElementById(id);
        if (el) el.checked = Boolean(val);
    }
    const selLang = document.getElementById('cr-sel-lang');
    if (selLang) selLang.value = STATE.targetLanguage;
    const lucidIntensity = document.getElementById('cr-lucid-intensity');
    if (lucidIntensity) lucidIntensity.value = STATE.lucidIntensity;
    const lucidLevel = document.getElementById('cr-lucid-level');
    if (lucidLevel) lucidLevel.textContent = STATE.lucidIntensity;
    const sliderRow = document.getElementById('cr-lucid-slider-row');
    if (sliderRow) sliderRow.style.display = STATE.lucidMode ? 'flex' : 'none';
}

function applyVideoFilters() {
    let contrast = (STATE.filterContrast ?? 100) / 100;
    let saturate = (STATE.filterSaturation ?? 100) / 100;
    let brightness = (STATE.filterBrightness ?? 100) / 100;
    let filterString = `contrast(${contrast}) saturate(${saturate}) brightness(${brightness})`;

    if (STATE.lucidMode) {
        const i = STATE.lucidIntensity || 3;
        const sharpen = 0.6 + (i * 0.35);
        contrast *= (1.0 + (i * 0.04));
        saturate *= (1.0 + (i * 0.06));
        brightness *= (1.0 + (i * 0.015));
        const svgData = `<svg xmlns='http://www.w3.org/2000/svg'><filter id='s'><feConvolveMatrix order='3' kernelMatrix='0 -${sharpen} 0 -${sharpen} ${1 + 4 * sharpen} -${sharpen} 0 -${sharpen} 0' preserveAlpha='true'/></filter></svg>`;
        const encodedSvg = 'data:image/svg+xml;charset=utf-8,' + encodeURIComponent(svgData);
        filterString = `contrast(${contrast}) saturate(${saturate}) brightness(${brightness}) url("${encodedSvg}#s")`;
    }

    if (STATE.lucidMode || contrast !== 1 || saturate !== 1 || brightness !== 1) {
        document.body.classList.add('cr-video-filters');
        document.documentElement.style.setProperty('--video-filters', filterString);
    } else {
        document.body.classList.remove('cr-video-filters');
        document.documentElement.style.removeProperty('--video-filters');
    }
}

function applySubtitleStyles() {
    let styleEl = document.getElementById('cr-custom-subs-style');
    if (!styleEl) {
        styleEl = document.createElement('style');
        styleEl.id = 'cr-custom-subs-style';
        document.head.appendChild(styleEl);
    }

    const subSize = STATE.subSize ?? 100;
    const subColor = /^#[0-9a-fA-F]{3,8}$/.test(STATE.subColor || '') ? STATE.subColor : '#ffffff';
    const subBgOpacity = STATE.subBgOpacity ?? 0;
    const safeFont = STATE.subFont && STATE.subFont !== 'default' && !/[;{}]/.test(STATE.subFont)
        ? STATE.subFont
        : '';

    if (subSize === 100 && subColor === '#ffffff' && subBgOpacity === 0 && !safeFont) {
        styleEl.textContent = '';
        return;
    }

    const fontRule = safeFont ? `font-family: ${safeFont} !important;` : '';

    styleEl.textContent = `
        /* Overrides for Crunchyroll HTML Subtitles */
        .erc-text-subtitle {
            font-size: ${subSize}% !important;
            color: ${subColor} !important;
            background-color: rgba(0, 0, 0, ${subBgOpacity / 100}) !important;
            text-shadow: 0 1px 3px rgba(0,0,0,0.8), 0 1px 6px rgba(0,0,0,0.6) !important;
            padding: 2px 6px !important;
            border-radius: 4px !important;
            ${fontRule}
        }

        /* Overrides for SVG Subtitles (used sometimes depending on region/stream) */
        svg.vjs-text-track-display text {
            font-size: ${subSize}% !important;
            fill: ${subColor} !important;
            ${fontRule}
            paint-order: stroke !important;
            stroke: rgba(0,0,0, ${subBgOpacity / 100}) !important;
            stroke-width: 4px !important;
            stroke-linecap: round !important;
            stroke-linejoin: round !important;
        }
    `;
}

function injectUI() {
    if (document.getElementById('cr-floating-menu') || !document.body) return;
    const host = document.fullscreenElement || document.body;

    let toggleBtn = document.getElementById('cr-floating-toggle');
    if (!toggleBtn) {
        toggleBtn = document.createElement('button');
        toggleBtn.id = 'cr-floating-toggle';
        toggleBtn.innerHTML = KITSUNE_ICON_SVG;
        toggleBtn.title = 'Kitsune Settings';
        toggleBtn.setAttribute('aria-label', 'Kitsune Settings');
        toggleBtn.style.display = STATE.showFloatingMenu ? 'flex' : 'none';
        host.appendChild(toggleBtn);
    }

    const menu = document.createElement('div');
    menu.id = 'cr-floating-menu';

    const makeToggle = (id, label, stateKey) => `
        <div>
            <span style="font-size:11px;">${label}</span>
            <label class="cr-switch">
                <input type="checkbox" id="${id}" ${STATE[stateKey] ? 'checked' : ''}>
                <span class="cr-slider"></span>
            </label>
        </div>
    `;

    menu.innerHTML = `
        <div style="border-bottom:1px solid rgba(255,255,255,0.15); padding-bottom:8px; margin-bottom:4px;">
            <span style="font-family:'JetBrains Mono',monospace; font-size:9px; font-weight:700; letter-spacing:2px;">KITSUNE</span>
            <button id="cr-menu-close" aria-label="Close Kitsune menu" style="background:none; border:none; color:rgba(255,255,255,0.4); cursor:pointer; padding:2px; display:flex;">
                <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" stroke-width="1.5"><path d="M18 6 6 18M6 6l12 12"/></svg>
            </button>
        </div>
        ${makeToggle('cr-tg-skip', 'Auto-Skip Intro', 'autoSkipEnabled')}
        ${makeToggle('cr-tg-theatre', 'Theatre Mode (T)', 'theatreModeEnabled')}
        ${makeToggle('cr-tg-blur', 'Blur Thumbnails', 'blurSpoilersEnabled')}
        ${makeToggle('cr-tg-comments', 'Hide Comments', 'hideComments')}
        ${makeToggle('cr-tg-header', 'Hide Header/Footer', 'hideHeader')}
        ${makeToggle('cr-tg-glow', 'Ambient Glow', 'ambientGlow')}
        ${makeToggle('cr-tg-lucid', 'Lucid Mode (L)', 'lucidMode')}
        <div id="cr-lucid-slider-row" style="padding:2px 0; display:${STATE.lucidMode ? 'flex' : 'none'}; align-items:center; gap:8px;">
            <span style="font-family:'JetBrains Mono',monospace; font-size:9px; color:rgba(255,255,255,0.5);">Intensity</span>
            <input type="range" id="cr-lucid-intensity" min="1" max="5" value="${STATE.lucidIntensity}" style="flex:1; accent-color:#fff; height:3px; cursor:pointer;">
            <span id="cr-lucid-level" style="font-family:'JetBrains Mono',monospace; font-size:10px; font-weight:700; min-width:14px; text-align:center;">${STATE.lucidIntensity}</span>
        </div>
        <div style="padding: 4px 0;">
            <span style="font-size:11px;">Subtitle Translation</span>
            <label class="cr-switch">
                <input type="checkbox" id="cr-tg-translate" ${STATE.translationEnabled ? 'checked' : ''}>
                <span class="cr-slider"></span>
            </label>
        </div>
        <div style="padding: 4px 0;">
            <select id="cr-sel-lang" class="cr-sel-glass">
                <option value="bn" ${STATE.targetLanguage === 'bn' ? 'selected' : ''}>Bengali</option>
                <option value="hi" ${STATE.targetLanguage === 'hi' ? 'selected' : ''}>Hindi</option>
                <option value="en" ${STATE.targetLanguage === 'en' ? 'selected' : ''}>English</option>
                <option value="es" ${STATE.targetLanguage === 'es' ? 'selected' : ''}>Spanish</option>
                <option value="fr" ${STATE.targetLanguage === 'fr' ? 'selected' : ''}>French</option>
                <option value="de" ${STATE.targetLanguage === 'de' ? 'selected' : ''}>German</option>
                <option value="ja" ${STATE.targetLanguage === 'ja' ? 'selected' : ''}>Japanese</option>
                <option value="ko" ${STATE.targetLanguage === 'ko' ? 'selected' : ''}>Korean</option>
                <option value="zh-CN" ${STATE.targetLanguage === 'zh-CN' ? 'selected' : ''}>Chinese (Simplified)</option>
                <option value="pt" ${STATE.targetLanguage === 'pt' ? 'selected' : ''}>Portuguese</option>
                <option value="ru" ${STATE.targetLanguage === 'ru' ? 'selected' : ''}>Russian</option>
                <option value="ar" ${STATE.targetLanguage === 'ar' ? 'selected' : ''}>Arabic</option>
                <option value="tr" ${STATE.targetLanguage === 'tr' ? 'selected' : ''}>Turkish</option>
                <option value="vi" ${STATE.targetLanguage === 'vi' ? 'selected' : ''}>Vietnamese</option>
                <option value="th" ${STATE.targetLanguage === 'th' ? 'selected' : ''}>Thai</option>
                <option value="id" ${STATE.targetLanguage === 'id' ? 'selected' : ''}>Indonesian</option>
                <option value="it" ${STATE.targetLanguage === 'it' ? 'selected' : ''}>Italian</option>
            </select>
        </div>
        <div style="display:flex; justify-content:space-between; align-items:center; margin-top:12px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.15);">
            <div style="font-size:10px; font-weight:700; letter-spacing:1px;">SPEED</div>
            <div style="display:flex; gap:4px; align-items:center;">
                <button id="cr-btn-spd-down" class="cr-btn-glass" style="padding:2px 8px; font-weight:bold;">-</button>
                <span id="cr-spd-val" style="font-size:11px; font-family:'JetBrains Mono', monospace; min-width:28px; text-align:center;">1.0x</span>
                <button id="cr-btn-spd-up" class="cr-btn-glass" style="padding:2px 8px; font-weight:bold;">+</button>
            </div>
        </div>
        <div style="display:flex; gap:8px; margin-top:12px; padding-top:12px; border-top:1px solid rgba(255,255,255,0.15);">
            <button id="cr-btn-skip-op" class="cr-btn-glass" title="Skip 85 seconds">SKIP</button>
            <button id="cr-btn-pip" class="cr-btn-glass" title="Picture-in-Picture">PIP</button>
            <button id="cr-btn-screen" class="cr-btn-glass" title="Screenshot">SNAP</button>
        </div>
        <div style="margin-top:8px;">
            <button id="cr-btn-chat" class="cr-btn-glass" title="Toggle AI Chat" style="font-weight: bold; width: 100%;">AI CHAT</button>
        </div>
        <div class="cr-shortcuts">
            <span class="cr-shortcut-item"><kbd>&lt; / &gt;</kbd><span>Speed</span></span>
            <span class="cr-shortcut-item"><kbd>N</kbd><span>Skip 85s</span></span>
            <span class="cr-shortcut-item"><kbd>S</kbd><span>Snap</span></span>
            <span class="cr-shortcut-item"><kbd>P</kbd><span>PiP</span></span>
            <span class="cr-shortcut-item"><kbd>T</kbd><span>Theatre</span></span>
            <span class="cr-shortcut-item"><kbd>L</kbd><span>Lucid</span></span>
        </div>
    `;

    host.appendChild(menu);

    document.getElementById('cr-btn-skip-op').addEventListener('click', () => {
        const video = document.querySelector('video');
        if (video) { video.currentTime += 85; showOSDText("Skipped 85s"); }
    });
    document.getElementById('cr-btn-pip').addEventListener('click', togglePiP);
    document.getElementById('cr-btn-screen').addEventListener('click', takeScreenshot);
    document.getElementById('cr-btn-chat').addEventListener('click', toggleAIChatOverlay);

    document.getElementById('cr-btn-spd-down').addEventListener('click', () => {
        const video = document.querySelector('video');
        if (video) {
            video.playbackRate = Math.max(0.25, video.playbackRate - 0.25);
            updateSpeedDisplay(video.playbackRate);
        }
    });
    document.getElementById('cr-btn-spd-up').addEventListener('click', () => {
        const video = document.querySelector('video');
        if (video) {
            video.playbackRate = Math.min(3.0, video.playbackRate + 0.25);
            updateSpeedDisplay(video.playbackRate);
        }
    });

    const handleMenuToggle = () => {
        const willOpen = !menu.classList.contains('open');
        const frac = setSpringOpen(menu, willOpen, 0.18, 520, 380);
        toggleBtn.innerHTML = willOpen ? CLOSE_ICON_SVG : KITSUNE_ICON_SVG;
        const iconSvg = toggleBtn.querySelector('svg');
        if (iconSvg) iconSvg.style.animationDuration = `${Math.max(100, Math.round(280 * frac))}ms`;
        toggleBtn.style.background = willOpen ? '#fff' : 'rgba(10, 10, 10, 0.65)';
        toggleBtn.style.color = willOpen ? '#000' : '#fff';
    };

    toggleBtn.addEventListener('click', handleMenuToggle);
    document.getElementById('cr-menu-close').addEventListener('click', handleMenuToggle);

    const syncFloatingState = () => updateConfig({
        autoSkipEnabled: STATE.autoSkipEnabled,
        theatreModeEnabled: STATE.theatreModeEnabled,
        blurSpoilersEnabled: STATE.blurSpoilersEnabled,
        showFloatingMenu: STATE.showFloatingMenu,
        translationEnabled: STATE.translationEnabled,
        targetLanguage: STATE.targetLanguage,
        hideComments: STATE.hideComments,
        hideHeader: STATE.hideHeader,
        ambientGlow: STATE.ambientGlow,
        lucidMode: STATE.lucidMode,
        lucidIntensity: STATE.lucidIntensity
    });

    document.getElementById('cr-tg-skip').addEventListener('change', (e) => { STATE.autoSkipEnabled = e.target.checked; syncFloatingState(); });
    document.getElementById('cr-tg-theatre').addEventListener('change', (e) => { STATE.theatreModeEnabled = e.target.checked; applyPremiumFeatures(); syncFloatingState(); });
    document.getElementById('cr-tg-blur').addEventListener('change', (e) => {
        STATE.blurSpoilersEnabled = e.target.checked;
        document.body.classList.toggle('cr-blur-spoilers', STATE.blurSpoilersEnabled);
        syncFloatingState();
    });
    document.getElementById('cr-tg-translate').addEventListener('change', (e) => {
        STATE.translationEnabled = e.target.checked;
        if (STATE.translationEnabled) startSubtitleObserver();
        syncFloatingState();
    });
    document.getElementById('cr-sel-lang').addEventListener('change', (e) => { STATE.targetLanguage = e.target.value; syncFloatingState(); });
    document.getElementById('cr-tg-comments').addEventListener('change', (e) => { STATE.hideComments = e.target.checked; applyPremiumFeatures(); syncFloatingState(); });
    document.getElementById('cr-tg-header').addEventListener('change', (e) => { STATE.hideHeader = e.target.checked; applyPremiumFeatures(); syncFloatingState(); });
    document.getElementById('cr-tg-glow').addEventListener('change', (e) => { STATE.ambientGlow = e.target.checked; applyPremiumFeatures(); syncFloatingState(); });
    document.getElementById('cr-tg-lucid').addEventListener('change', (e) => {
        STATE.lucidMode = e.target.checked;
        const sliderRow = document.getElementById('cr-lucid-slider-row');
        if (sliderRow) sliderRow.style.display = STATE.lucidMode ? 'flex' : 'none';
        applyVideoFilters();
        showOSDText(STATE.lucidMode ? `Lucid Mode ON (${STATE.lucidIntensity})` : 'Lucid Mode OFF');
        syncFloatingState();
    });
    document.getElementById('cr-lucid-intensity').addEventListener('input', (e) => {
        STATE.lucidIntensity = parseInt(e.target.value, 10);
        const levelDisplay = document.getElementById('cr-lucid-level');
        if (levelDisplay) levelDisplay.textContent = STATE.lucidIntensity;
        applyVideoFilters();
        showOSDText(`Lucid: ${STATE.lucidIntensity}/5`);
        syncFloatingState();
    });

    if (STATE.theatreModeEnabled) document.body.classList.add('cr-theatre-mode');
    if (STATE.blurSpoilersEnabled) document.body.classList.add('cr-blur-spoilers');
}

const spaObserver = new MutationObserver(() => {
    if (!document.getElementById('cr-floating-menu')) injectUI();
});

function startObservers() {
    if (document.body) {
        spaObserver.observe(document.body, { childList: true });
        injectUI();
    } else {
        document.addEventListener('DOMContentLoaded', () => {
            if (document.body) spaObserver.observe(document.body, { childList: true });
            injectUI();
        });
    }

    document.addEventListener('fullscreenchange', () => {
        const fsElement = document.fullscreenElement;
        const toggleBtn = document.getElementById('cr-floating-toggle');
        const menu = document.getElementById('cr-floating-menu');
        const target = fsElement || document.body;

        if (target && toggleBtn && menu && !target.contains(toggleBtn)) {
            target.appendChild(menu);
            target.appendChild(toggleBtn);
        }
    });
}

startObservers();

function detectProfile() {
    const nickSelectors = ['[data-testid="user-menu-nickname"]', '.user-menu-nickname', '.username-content', '#username'];
    const avatarSelectors = ['[data-testid="user-menu-avatar"] img', '.user-menu-avatar img', '.avatar--4O9pM', '.user-menu-btn img'];
    let foundName = null, foundAvatar = null;
    for (const s of nickSelectors) { const el = document.querySelector(s); if (el?.innerText?.trim()) { foundName = el.innerText.trim(); break; } }
    for (const s of avatarSelectors) { const el = document.querySelector(s); if (el?.src) { foundAvatar = el.src; break; } }
    if (foundName && foundName !== STATE.activeProfile) {
        STATE.activeProfile = foundName;
        extAPI.storage.local.set({ activeProfile: foundName, activeProfileAvatar: foundAvatar || '' });
        console.log("[Kitsune] Profile detected:", foundName);
    }
}

setTimeout(detectProfile, 2000);

let lastSyncedAnilist = null;
let lastSyncedMal = null;

let audioCtx = null;
let gainNode = null;
let sourceNode = null;
let connectedVideo = null;

function applyVolumeBoost(video) {
    const boost = STATE.audioVolumeBoost ?? 100;
    if (boost <= 100) {
        if (gainNode) gainNode.gain.value = 1;
        return;
    }
    const targetGain = boost / 100;

    if (!audioCtx || connectedVideo !== video) {
        try {
            if (!audioCtx) {
                audioCtx = new (window.AudioContext || window.webkitAudioContext)();
                gainNode = audioCtx.createGain();
                gainNode.connect(audioCtx.destination);
            }
            if (sourceNode) {
                try { sourceNode.disconnect(); } catch { }
            }
            sourceNode = audioCtx.createMediaElementSource(video);
            sourceNode.connect(gainNode);
            connectedVideo = video;
            console.log("[Kitsune] Audio booster attached.");
        } catch (e) {
            console.warn("[Kitsune] Could not attach audio booster (CORS or already attached):", e);
            STATE.audioVolumeBoost = 100;
            return;
        }
    }

    if (audioCtx.state === 'suspended') {
        audioCtx.resume().catch(() => { });
    }
    if (gainNode) {
        gainNode.gain.value = targetGain;
    }
}

let qualityForced = false;
let currentVideoSrc = "";

function forceMaxQuality(video) {
    if (!STATE.autoMaxQuality) return;
    const src = video.currentSrc || video.src;
    if (currentVideoSrc !== src) {
        currentVideoSrc = src;
        qualityForced = false;
    }
    if (qualityForced) return;

    const settingsBtn = document.querySelector('[data-testid="vilos-settings_menu"] [role="button"]') || document.querySelector('[data-testid="settings-menu-button"]');
    if (settingsBtn) {
        qualityForced = true;
        setTimeout(() => {
            try {
                settingsBtn.click();
                setTimeout(() => {
                    const subMenus = document.querySelectorAll('[role="menuitem"]');
                    let qualityMenu = null;
                    for (const m of subMenus) {
                        if (m.textContent.includes('Quality') || m.textContent.includes('1080p') || m.textContent.includes('720p')) {
                            qualityMenu = m;
                        }
                    }
                    if (qualityMenu) qualityMenu.click();

                    setTimeout(() => {
                        const options = document.querySelectorAll('[role="menuitemradio"]');
                        if (options.length > 0) {
                            let topQuality = options[1] || options[0];
                            for (const o of options) {
                                if (o.textContent.includes('1080')) { topQuality = o; break; }
                            }
                            topQuality.click();

                            setTimeout(() => {
                                const closeBtn = document.querySelector('[data-testid="vilos-settings_menu"] [role="button"]') || document.querySelector('[data-testid="settings-menu-button"]');
                                if (closeBtn) closeBtn.click();
                            }, 50);
                        }
                    }, 100);
                }, 100);
            } catch { }
        }, 1500);
    }
}

function tryClickSkipButton() {
    const skipSelectors = ['[data-testid="skip-intro-button"]', '[data-testid="skipBridge"]', '.vilos-skip-button', '.video-player-skip-button', '.skip-button', '[aria-label*="Skip"]'];
    for (const selector of skipSelectors) {
        const btn = document.querySelector(selector);
        if (btn) { btn.click(); return true; }
    }
    const candidates = document.querySelectorAll('button, [role="button"]');
    for (const btn of candidates) {
        const text = btn.innerText?.trim().toLowerCase();
        if (text && STATE.skipIntroText.includes(text) && !text.includes("next")) {
            const style = window.getComputedStyle(btn);
            if (style.display !== 'none' && style.visibility !== 'hidden' && style.opacity !== '0') {
                btn.click();
                return true;
            }
        }
    }
    return false;
}

let lastUrl = location.href;

function checkForSkipButton() {
    // Lightweight SPA URL change detection (replaces document-wide MutationObserver)
    if (location.href !== lastUrl) {
        lastUrl = location.href;
        anilistBadgeInjected = false;
        console.log("[Kitsune] URL changed.");
        saveToHistory();
        detectProfile();
        if (STATE.translationEnabled || STATE.dubbingEnabled) startSubtitleObserver();
    }

    checkSeriesPageForAnilist();

    const video = document.querySelector('video');
    if (video) {
        applyVolumeBoost(video);
        forceMaxQuality(video);
    }

    if (STATE.absoluteBingeMode && video && video.duration > 0 && !video.paused) {
        if (video.duration - video.currentTime <= 90) {
            const nextBtn = document.querySelector('[data-testid="upNextButton"], .up-next-button');
            if (nextBtn) {
                console.log("[Kitsune] Absolute Binge Mode triggered next episode.");
                nextBtn.click();
                return;
            }
        }
    }

    if (location.pathname.includes('/watch/') && (STATE.anilistToken || STATE.malClientId) && video && video.duration > 0) {
        if (video.currentTime / video.duration > 0.9) {
            const titleObj = document.querySelector('[data-testid="series-title"], .show-title-link, .series-title');
            const epObj = document.querySelector('h1.title, .current-episode, [data-testid="episode-title"], .header-title');

            if (titleObj && epObj) {
                const title = titleObj.textContent.trim();
                const epText = epObj.textContent.trim();
                const epMatch = epText.match(/E\s*(\d+)|Episode\s*(\d+)|Ep\s*(\d+)/i);
                if (epMatch) {
                    const epNum = parseInt(epMatch[1] || epMatch[2] || epMatch[3], 10);
                    const syncKey = `${title}-${epNum}`;
                    if (STATE.anilistToken && lastSyncedAnilist !== syncKey) {
                        lastSyncedAnilist = syncKey;
                        extAPI.runtime.sendMessage({ action: "syncAnilist", title, episode: epNum }, (res) => {
                            if (extAPI.runtime.lastError || res?.error) {
                                console.warn("[Kitsune] AniList sync failed:", extAPI.runtime.lastError?.message || res?.error);
                            }
                        });
                        console.log(`[Kitsune] Sent AniList sync request for ${title} Ep ${epNum}`);
                    }
                    if (STATE.malClientId && lastSyncedMal !== syncKey) {
                        lastSyncedMal = syncKey;
                        extAPI.runtime.sendMessage({ action: "syncMal", title, epNum }, (res) => {
                            if (extAPI.runtime.lastError || res?.error) {
                                console.warn("[Kitsune] MAL sync failed:", extAPI.runtime.lastError?.message || res?.error);
                            }
                        });
                        console.log(`[Kitsune] Sent MAL sync request for ${title} Ep ${epNum}`);
                    }
                }
            }
        }
    }

    if (STATE.autoSkipEnabled && tryClickSkipButton()) {
        console.log("[Kitsune] Auto-skipped.");
        return;
    }
    if (STATE.autoNextEnabled) {
        const nextBtn = document.querySelector('[data-testid="upNextButton"]');
        if (nextBtn) { nextBtn.click(); console.log("[Kitsune] Auto next episode."); }
    }
}

document.addEventListener("visibilitychange", () => {
    const video = document.querySelector('video');
    if (!video) return;

    if (document.visibilityState === 'hidden') {
        if (STATE.autoPauseEnabled && !video.paused && !document.pictureInPictureElement) {
            video.pause();
            video.setAttribute('data-cr-auto-paused', 'true');
        }
        if (STATE.tabSwitchPip && !video.paused && !document.pictureInPictureElement) {
            video.removeAttribute('disablePictureInPicture');
            video.requestPictureInPicture().catch(e => console.error(e));
        }
    } else {
        if (STATE.autoPauseEnabled && video.getAttribute('data-cr-auto-paused') === 'true') {
            video.play().catch(e => console.error("[Kitsune] Auto-resume error:", e));
            video.removeAttribute('data-cr-auto-paused');
        }
        if (STATE.tabSwitchPip && document.pictureInPictureElement) {
            document.exitPictureInPicture().catch(e => console.error(e));
        }
    }
});

async function togglePiP() {
    const video = document.querySelector('video');
    if (!video) return;
    try {
        video.removeAttribute('disablePictureInPicture');
        if (document.pictureInPictureElement) await document.exitPictureInPicture();
        else await video.requestPictureInPicture();
    } catch (err) {
        console.error("[Kitsune] PiP error:", err);
        showOSDText("PiP Blocked or Failed");
    }
}

extAPI.runtime.onMessage.addListener((request) => {
    if (request.action === "togglePiP") togglePiP();
});

// --- AI Chat Overlay Logic ---
function injectAIChatOverlay() {
    if (document.getElementById('kitsune-chat-overlay')) return;

    const overlay = document.createElement('div');
    overlay.id = 'kitsune-chat-overlay';
    overlay.style.cssText = `
        position: fixed; top: 10%; right: 2%; width: 350px; height: 70%;
        background: rgba(10, 10, 15, 0.6); backdrop-filter: blur(20px); -webkit-backdrop-filter: blur(20px);
        border: 1px solid rgba(255,255,255,0.1);
        box-shadow: 0 0 30px rgba(255,0,204,0.1), inset 0 0 20px rgba(51,51,255,0.05);
        z-index: 9999999; display: flex; flex-direction: column; overflow: hidden;
        font-family: 'Inter', sans-serif;
    `;

    overlay.innerHTML = `
        <div style="padding: 15px; border-bottom: 1px solid rgba(255,255,255,0.1); display: flex; justify-content: space-between; align-items: center; background: linear-gradient(90deg, rgba(255,0,204,0.1), rgba(51,51,255,0.1));">
            <span style="color: #fff; font-weight: bold; text-shadow: 0 0 10px rgba(255,255,255,0.5);">Kitsune AI</span>
            <button id="k-chat-close" aria-label="Close AI chat" style="background: none; border: none; color: #fff; font-size: 16px; cursor: pointer; opacity: 0.7;">✕</button>
        </div>
        <div id="k-chat-history" style="flex: 1; overflow-y: auto; padding: 15px; display: flex; flex-direction: column; gap: 10px;">
            <div style="color: #ccc; font-size: 13px; text-align: center; margin-top: auto; margin-bottom: auto; opacity: 0.5;">Say hi to your anime buddy!</div>
        </div>
        <div style="padding: 10px; border-top: 1px solid rgba(255,255,255,0.1); display: flex; gap: 8px;">
            <input type="text" id="k-chat-input" placeholder="Type a message..." style="flex: 1; background: rgba(0,0,0,0.3); border: 1px solid rgba(255,255,255,0.1); border-radius: 8px; color: #fff; padding: 10px; outline: none; font-size: 14px;">
            <button id="k-chat-send" style="background: rgba(255,0,204,0.3); border: 1px solid rgba(255,0,204,0.5); color: #fff; border-radius: 8px; padding: 0 15px; cursor: pointer; font-weight: bold;">Send</button>
        </div>
    `;

    document.body.appendChild(overlay);

    document.getElementById('k-chat-close').addEventListener('click', toggleAIChatOverlay);

    const input = document.getElementById('k-chat-input');
    const sendBtn = document.getElementById('k-chat-send');

    input.addEventListener('keydown', (e) => {
        if (e.key === 'Enter' && !e.shiftKey) {
            e.preventDefault();
            sendChatMessage();
        }
        e.stopPropagation();
    });

    sendBtn.addEventListener('click', sendChatMessage);
}

function setSpringOpen(el, willOpen, closedScale = 0.18, openMs = 520, closeMs = 280) {
    const raw = getComputedStyle(el).transform;
    const currentScale = raw && raw !== 'none'
        ? new DOMMatrixReadOnly(raw).a
        : (el.classList.contains('open') ? 1 : closedScale);
    const span = 1 - closedScale;
    const rawFrac = willOpen ? (1 - currentScale) / span : (currentScale - closedScale) / span;
    const frac = Math.max(0.12, Math.min(1, Number.isFinite(rawFrac) ? rawFrac : 1));
    const durMs = Math.round((willOpen ? openMs : closeMs) * frac);
    el.style.setProperty('--cr-dur', `${durMs}ms`);
    el.style.setProperty('--cr-op-dur', `${Math.round(durMs * 0.68)}ms`);
    el.style.setProperty('--cr-delay-scale', willOpen ? frac.toFixed(2) : '0');
    el.classList.toggle('open', willOpen);
    return frac;
}

let chatFocusTimer = null;
function toggleAIChatOverlay() {
    let overlay = document.getElementById('kitsune-chat-overlay');
    if (!overlay) {
        injectAIChatOverlay();
        overlay = document.getElementById('kitsune-chat-overlay');
        // Force reflow so the first open plays the spring animation smoothly.
        void overlay.offsetWidth;
    }

    const willOpen = !overlay.classList.contains('open');
    setSpringOpen(overlay, willOpen, 0.84, 500, 360);
    clearTimeout(chatFocusTimer);
    if (willOpen) {
        chatFocusTimer = setTimeout(() => {
            if (overlay.classList.contains('open')) document.getElementById('k-chat-input')?.focus();
        }, 120);
    }
}

function appendChatMessage(text, sender) {
    const history = document.getElementById('k-chat-history');
    if (!history) return null;
    if (history.textContent.includes("Say hi to your anime buddy!")) history.innerHTML = '';

    const bubble = document.createElement('div');
    bubble.style.cssText = `
        max-width: 80%; padding: 10px 14px; border-radius: 12px; font-size: 14px; line-height: 1.4; word-wrap: break-word;
    `;

    if (sender === 'user') {
        bubble.style.background = 'rgba(51,51,255,0.3)';
        bubble.style.color = '#fff';
        bubble.style.alignSelf = 'flex-end';
        bubble.style.borderBottomRightRadius = '4px';
    } else {
        bubble.style.background = 'rgba(255,255,255,0.05)';
        bubble.style.color = '#eee';
        bubble.style.alignSelf = 'flex-start';
        bubble.style.borderBottomLeftRadius = '4px';
    }

    bubble.innerHTML = escapeHtml(text).replace(/\n/g, '<br>');
    history.appendChild(bubble);
    history.scrollTop = history.scrollHeight;
    return bubble;
}

function sendChatMessage() {
    const input = document.getElementById('k-chat-input');
    const text = input?.value.trim();
    if (!text) return;

    input.value = '';
    appendChatMessage(text, 'user');
    const loadingBubble = appendChatMessage("...", 'ai');

    const titleObj = document.querySelector('[data-testid="series-title"], .show-title-link, .series-title');
    const currentAnime = titleObj ? titleObj.textContent.trim() : "";

    extAPI.runtime.sendMessage({
        action: "chatWithAI",
        query: text,
        currentAnime
    }, (res) => {
        if (loadingBubble?.isConnected) loadingBubble.remove();
        if (extAPI.runtime.lastError || !res) {
            appendChatMessage("Error: " + (extAPI.runtime.lastError?.message || "No response from background worker."), 'ai');
        } else if (res.error) {
            appendChatMessage("Error: " + res.error, 'ai');
        } else {
            appendChatMessage(res.reply, 'ai');
        }
    });
}

function matchesShortcut(e, configured) {
    if (!configured) return false;
    const norm = configured.trim().toLowerCase();
    if (norm === 'space') return e.code === 'Space' || e.key === ' ';
    return e.key.toLowerCase() === norm;
}

document.addEventListener('keydown', (e) => {
    if (e.ctrlKey || e.metaKey || e.altKey) return;
    const tag = e.target?.tagName;
    if (tag === 'INPUT' || tag === 'TEXTAREA' || tag === 'SELECT' || e.target?.isContentEditable) return;

    // Custom shortcuts take priority over built-in single-key shortcuts
    if (matchesShortcut(e, STATE.shortcutPlay)) {
        const video = document.querySelector('video');
        if (video) {
            e.preventDefault();
            if (video.paused) video.play().catch(() => { });
            else video.pause();
        }
        return;
    }

    if (matchesShortcut(e, STATE.shortcutFs)) {
        const player = document.querySelector('[data-testid="video-player-container"], .video-player-wrapper') || document.body;
        e.preventDefault();
        if (!document.fullscreenElement) player.requestFullscreen().catch(err => console.error(err));
        else document.exitFullscreen().catch(() => { });
        return;
    }

    if (matchesShortcut(e, STATE.shortcutSkip)) {
        e.preventDefault();
        if (tryClickSkipButton()) return;
        const nextBtn = document.querySelector('[data-testid="upNextButton"]');
        if (nextBtn) { nextBtn.click(); return; }
        const video = document.querySelector('video');
        if (video) { video.currentTime += 85; showOSDText("Skipped 85s"); }
        return;
    }

    const key = e.key.toLowerCase();
    if (key === 'p') togglePiP();
    else if (key === 't') {
        const cb = document.getElementById('cr-tg-theatre');
        if (cb) { cb.checked = !cb.checked; cb.dispatchEvent(new Event('change')); }
    } else if (key === '<' || key === '>') {
        const video = document.querySelector('video');
        if (video) {
            video.playbackRate = key === '<'
                ? Math.max(0.25, video.playbackRate - 0.25)
                : Math.min(3.0, video.playbackRate + 0.25);
            showOSDText(`Speed: ${video.playbackRate}x`);
            updateSpeedDisplay(video.playbackRate);
        }
    } else if (key === 'n') {
        const video = document.querySelector('video');
        if (video) { video.currentTime += 85; showOSDText("Skipped 85s"); }
    } else if (key === 's') {
        takeScreenshot();
    } else if (key === 'l') {
        STATE.lucidMode = !STATE.lucidMode;
        const cb = document.getElementById('cr-tg-lucid'); if (cb) cb.checked = STATE.lucidMode;
        const sliderRow = document.getElementById('cr-lucid-slider-row');
        if (sliderRow) sliderRow.style.display = STATE.lucidMode ? 'flex' : 'none';
        applyVideoFilters();
        showOSDText(STATE.lucidMode ? `Lucid Mode ON (${STATE.lucidIntensity})` : 'Lucid Mode OFF');
        updateConfig({ lucidMode: STATE.lucidMode, lucidIntensity: STATE.lucidIntensity });
    }
});

function takeScreenshot() {
    const video = document.querySelector('video');
    if (!video) {
        showOSDText("No video found");
        return;
    }

    const hiddenEls = [];
    document.querySelectorAll('#cr-floating-toggle, #cr-floating-menu, #kitsune-chat-overlay, #cr-speed-osd').forEach((el) => {
        if (el.style.display !== 'none') {
            hiddenEls.push({ el, prev: el.style.display });
            el.style.display = 'none';
        }
    });

    setTimeout(() => {
        _captureScreenshot(video, () => {
            hiddenEls.forEach(({ el, prev }) => {
                el.style.display = prev || '';
            });
        });
    }, 50);
}

function _captureScreenshot(video, onDone) {
    try {
        const w = video.videoWidth || video.clientWidth;
        const h = video.videoHeight || video.clientHeight;
        if (!w || !h) throw new Error("Video has no dimensions");

        const canvas = document.createElement('canvas');
        canvas.width = w;
        canvas.height = h;
        const ctx = canvas.getContext('2d');
        ctx.drawImage(video, 0, 0, canvas.width, canvas.height);

        const data = ctx.getImageData(0, 0, canvas.width, canvas.height).data;
        let isBlack = true;
        for (let i = 0; i < data.length; i += 400) {
            if (data[i] !== 0 || data[i + 1] !== 0 || data[i + 2] !== 0) {
                isBlack = false;
                break;
            }
        }
        if (isBlack) throw new Error("Blank/Black canvas");

        const dataUrl = canvas.toDataURL('image/png');
        if (dataUrl === "data:,") throw new Error("Empty canvas");

        downloadScreenshot(dataUrl);
        onDone();
    } catch (err) {
        console.warn("[Kitsune] Native screenshot failed (likely DRM), falling back to viewport capture...", err);
        const rect = video.getBoundingClientRect();
        extAPI.runtime.sendMessage({
            action: "captureScreenshot",
            rect: { x: rect.left, y: rect.top, width: rect.width, height: rect.height, devicePixelRatio: window.devicePixelRatio }
        }, (response) => {
            if (!extAPI.runtime.lastError && response?.dataUrl) {
                const img = new Image();
                img.onload = () => {
                    let scale = response.devicePixelRatio || 1;
                    if (Math.abs(img.width - window.innerWidth) < 10) scale = 1;
                    const canvas = document.createElement('canvas');
                    canvas.width = rect.width * scale;
                    canvas.height = rect.height * scale;
                    const ctx = canvas.getContext('2d');
                    ctx.drawImage(img, rect.left * scale, rect.top * scale, rect.width * scale, rect.height * scale, 0, 0, canvas.width, canvas.height);
                    downloadScreenshot(canvas.toDataURL('image/png'));
                    onDone();
                };
                img.onerror = () => {
                    showOSDText("Screenshot failed");
                    onDone();
                };
                img.src = response.dataUrl;
            } else {
                console.error("[Kitsune] Fallback screenshot failed.", extAPI.runtime.lastError || response);
                showOSDText("Screenshot failed (DRM Protected)");
                onDone();
            }
        });
    }
}

function downloadScreenshot(dataUrl) {
    const a = document.createElement('a');
    a.href = dataUrl;
    let title = "Crunchyroll";
    try {
        const el = document.querySelector('[data-testid="series-title"], .show-title-link, .series-title');
        if (el?.innerText) title = el.innerText.trim();
    } catch { }
    a.download = `${title.replace(/[^a-z0-9]/gi, '_')}_${Date.now()}.png`;
    a.click();
    showOSDText("Screenshot saved");
}

function showOSDText(text) {
    let osd = document.getElementById('cr-speed-osd');
    if (!osd) {
        osd = document.createElement('div');
        osd.id = 'cr-speed-osd';
        osd.style.cssText = 'position:fixed; top:30px; left:50%; transform:translateX(-50%); background:#000; color:#fff; padding:10px 24px; border:1px solid rgba(255,255,255,0.2); font-weight:700; font-family:"JetBrains Mono",monospace; z-index:999999; pointer-events:none; transition:opacity 0.3s; text-transform:uppercase; letter-spacing:1px; font-size:11px;';
        document.body.appendChild(osd);
    }
    osd.innerText = text;
    osd.style.opacity = '1';
    clearTimeout(window.osdTimeout);
    window.osdTimeout = setTimeout(() => { osd.style.opacity = '0'; }, 1000);
}

let historySaveTimer = null;
function saveToHistory() {
    clearTimeout(historySaveTimer);
    if (!location.href.includes('/watch/')) return;
    historySaveTimer = setTimeout(() => {
        const titleSelectors = ['[data-testid="series-title"]', '.show-title-link', '.series-title', 'h4.series-title a'];
        let seriesTitle = "";
        for (const selector of titleSelectors) {
            const el = document.querySelector(selector);
            if (el?.innerText) { seriesTitle = el.innerText.trim(); break; }
        }
        if (!seriesTitle) seriesTitle = document.title.split('-')[0].replace(/^Watch\s+/i, '').trim();
        if (seriesTitle && seriesTitle !== "Crunchyroll") {
            extAPI.storage.local.set({ currentAnimeTitle: seriesTitle });
            extAPI.storage.local.get(['watchHistory'], (result) => {
                let history = result.watchHistory || [];
                history = history.filter(item => item.title !== seriesTitle);
                history.unshift({ title: seriesTitle, url: location.href, timestamp: new Date().toISOString() });
                if (history.length > 50) history = history.slice(0, 50);
                extAPI.storage.local.set({ watchHistory: history });
                console.log("[Kitsune] Saved to history:", seriesTitle);
            });
        }
    }, 5000);
}

let subtitleObserver = null;
let nativeTrack = null;
let nativeTrackVideo = null;
const subtitleCache = new Map();

function getNativeTrack(video) {
    if (nativeTrack && nativeTrackVideo === video) return nativeTrack;
    nativeTrack = null;
    nativeTrackVideo = video;
    for (let i = 0; i < video.textTracks.length; i++) {
        if (video.textTracks[i].label === 'Kitsune Translation') {
            nativeTrack = video.textTracks[i];
            return nativeTrack;
        }
    }
    nativeTrack = video.addTextTrack("subtitles", "Kitsune Translation", STATE.targetLanguage);
    nativeTrack.mode = "showing";
    return nativeTrack;
}

async function handleSubtitleMutation(mutations) {
    if (!STATE.translationEnabled && !STATE.dubbingEnabled) return;
    const video = document.querySelector('video');
    if (!video) return;
    for (const mutation of mutations) {
        const nodesToProcess = [];
        if (mutation.type === 'childList') {
            mutation.addedNodes.forEach((node) => {
                if (node.nodeType === Node.ELEMENT_NODE) nodesToProcess.push(node);
                else if (node.nodeType === Node.TEXT_NODE && node.parentElement) nodesToProcess.push(node.parentElement);
            });
        } else if (mutation.type === 'characterData' && mutation.target.parentElement) {
            nodesToProcess.push(mutation.target.parentElement);
        }
        for (const target of nodesToProcess) {
            if (!target?.textContent) continue;
            const text = target.textContent.trim();
            if (!text) continue;
            // Skip our own last written translation so reused subtitle nodes still translate new lines.
            if (target.getAttribute?.('data-nen-translated') === text) continue;

            let translatedObj = subtitleCache.get(text);
            let finalText = text;

            if (STATE.translationEnabled) {
                if (!translatedObj || translatedObj.lang !== STATE.targetLanguage) {
                    const translated = await translateText(text, STATE.targetLanguage);
                    if (subtitleCache.size > 200) subtitleCache.delete(subtitleCache.keys().next().value);
                    translatedObj = { lang: STATE.targetLanguage, translated: (translated && translated !== text) ? translated : text };
                    subtitleCache.set(text, translatedObj);
                }

                if (translatedObj?.translated && translatedObj.translated !== text) {
                    if (target.isConnected) {
                        target.setAttribute?.('data-nen-translated', translatedObj.translated);
                        target.textContent = translatedObj.translated;

                        const track = getNativeTrack(video);
                        if (track.cues) { while (track.cues.length > 0) track.removeCue(track.cues[0]); }
                        try { track.addCue(new VTTCue(video.currentTime, video.currentTime + 4.0, translatedObj.translated)); } catch { }
                    }
                    finalText = translatedObj.translated;
                }
            }

            if (STATE.dubbingEnabled && subtitleCache.get(text + '_dub') !== STATE.dubbingVoice) {
                if (subtitleCache.size > 200) subtitleCache.delete(subtitleCache.keys().next().value);
                subtitleCache.set(text + '_dub', STATE.dubbingVoice);

                extAPI.runtime.sendMessage({
                    action: "synthesizeAudio",
                    text: finalText,
                    voice: STATE.dubbingVoice
                }, (response) => {
                    if (extAPI.runtime.lastError) {
                        console.warn("[Kitsune] Dubbing msg error:", extAPI.runtime.lastError.message);
                        return;
                    }
                    if (response?.audioData) {
                        dubbingAudio.pause();
                        dubbingAudio.src = response.audioData;
                        if (savedVideoVolume === null && !video.paused) {
                            savedVideoVolume = video.volume;
                            duckedVideo = video;
                            video.volume = Math.max(0.1, savedVideoVolume * 0.2);
                        }
                        dubbingAudio.onended = restoreVideoVolume;
                        dubbingAudio.onerror = restoreVideoVolume;
                        dubbingAudio.play().catch((e) => {
                            restoreVideoVolume();
                            console.error("[Kitsune] Dubbing play error:", e);
                        });
                    }
                });
            }
        }
    }
}

let subtitleRetryInterval = null;
function startSubtitleObserver() {
    if (subtitleObserver) { subtitleObserver.disconnect(); subtitleObserver = null; }
    if (subtitleRetryInterval) { clearInterval(subtitleRetryInterval); subtitleRetryInterval = null; }
    if (!STATE.translationEnabled && !STATE.dubbingEnabled) return;

    const selectors = ['.shaka-text-container', '.erc-subtitles', '.video-player-subtitles', '[data-testid="video-player-subtitles"]', '.vilos-subtitles', '#vilosSubtitles', '.subtitle-overlay', '.velocity-subtitle-container', '.vjs-text-track-display', '[data-testid="vjs-text-track-display"]'];
    const findAndObserve = () => {
        for (const selector of selectors) {
            const container = document.querySelector(selector);
            if (container) {
                subtitleObserver = new MutationObserver(handleSubtitleMutation);
                subtitleObserver.observe(container, { childList: true, subtree: true, characterData: true });
                console.log("[Kitsune] Subtitle observer attached:", selector);
                return true;
            }
        }
        return false;
    };
    if (!findAndObserve()) {
        subtitleRetryInterval = setInterval(() => {
            if (findAndObserve() && subtitleRetryInterval) {
                clearInterval(subtitleRetryInterval);
                subtitleRetryInterval = null;
            }
        }, 2000);
        setTimeout(() => {
            if (subtitleRetryInterval) { clearInterval(subtitleRetryInterval); subtitleRetryInterval = null; }
        }, 30000);
    }
}

// Bi-directional AniList Sync
let anilistBadgeInjected = false;
function checkSeriesPageForAnilist() {
    if (!STATE.anilistToken) return;
    if (!window.location.pathname.includes('/series/')) {
        anilistBadgeInjected = false;
        return;
    }
    if (anilistBadgeInjected) return;

    const titleEl = document.querySelector('h1.heading--nKNOf, h1[data-t="series-title"], [data-testid="series-title"], main h1');
    if (!titleEl || titleEl.querySelector('.kitsune-anilist-badge')) return;

    anilistBadgeInjected = true;
    const title = titleEl.innerText.trim();

    extAPI.runtime.sendMessage({ action: "fetchAnilistScore", title }, (res) => {
        if (extAPI.runtime.lastError || !res || res.error || titleEl.querySelector('.kitsune-anilist-badge')) return;

        const badge = document.createElement('div');
        badge.className = 'kitsune-anilist-badge';
        badge.style.cssText = 'display:inline-flex; align-items:center; gap:6px; padding:4px 10px; background:linear-gradient(45deg, #02a9ff, #3333ff); color:#fff; border-radius:16px; font-size:12px; font-weight:bold; margin-left:12px; box-shadow:0 0 10px rgba(2, 169, 255, 0.4); vertical-align:middle;';

        const statusText = res.status ? res.status.replace(/_/g, ' ') : 'UNWATCHED';
        const scoreText = res.userScore ? `${res.userScore}/10` : `(Avg: ${res.averageScore ?? 'N/A'}%)`;
        badge.innerText = `AniList: ${statusText} | ${scoreText}`;

        titleEl.appendChild(badge);
    });
}

function init() {
    console.log("[Kitsune] Starting...");
    injectCSS();
    injectUI();
    startSubtitleObserver();
    saveToHistory();
    setInterval(checkForSkipButton, STATE.checkInterval);
}

if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', init);
else init();
