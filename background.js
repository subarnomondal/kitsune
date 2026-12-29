// background.js - Service Worker for Kitsune Extension
const extAPI = typeof browser !== 'undefined' ? browser : chrome;
// Enables side panel for browsers that support it (Chrome 114+)
// Falls back to default popup for Edge, Firefox, and older browsers

const MAX_CHAT_HISTORY = 50;

function mergeConfig(patch) {
    return new Promise((resolve) => {
        extAPI.storage.local.get(['crConfig'], (latest) => {
            extAPI.storage.local.set(
                { crConfig: { ...(latest.crConfig || {}), ...patch } },
                resolve
            );
        });
    });
}

function arrayBufferToBase64(buffer) {
    const bytes = new Uint8Array(buffer);
    const chunkSize = 0x8000;
    let binary = '';
    for (let i = 0; i < bytes.length; i += chunkSize) {
        binary += String.fromCharCode(...bytes.subarray(i, i + chunkSize));
    }
    return btoa(binary);
}

function extractJsonObject(raw) {
    const cleaned = String(raw || '')
        .replace(/<think>[\s\S]*?<\/think>/gi, '')
        .trim()
        .replace(/^```(?:json)?\s*/i, '')
        .replace(/\s*```$/, '')
        .trim();
    try {
        return JSON.parse(cleaned);
    } catch {
        const start = cleaned.indexOf('{');
        const end = cleaned.lastIndexOf('}');
        if (start !== -1 && end > start) {
            return JSON.parse(cleaned.slice(start, end + 1));
        }
        throw new Error('Failed to parse JSON.');
    }
}

function escapeXml(str) {
    return String(str)
        .replace(/&/g, '&amp;')
        .replace(/</g, '&lt;')
        .replace(/>/g, '&gt;')
        .replace(/"/g, '&quot;')
        .replace(/'/g, '&apos;');
}

function createPkceVerifier() {
    const bytes = new Uint8Array(48);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('');
}

try {
    if (extAPI.sidePanel) {
        extAPI.sidePanel.setPanelBehavior({ openPanelOnActionClick: false })
            .catch(() => { });
    }
} catch {
    // Side panel not supported — popup will handle everything
}

// Context menu to open in side panel (for browsers that support it)
extAPI.runtime.onInstalled.addListener(() => {
    try {
        if (extAPI.contextMenus) {
            extAPI.contextMenus.create({
                id: 'openSidePanel',
                title: 'Open Kitsune in Sidebar',
                contexts: ['action']
            }, () => { void extAPI.runtime.lastError; });
        }
    } catch { }
});

extAPI.contextMenus && extAPI.contextMenus.onClicked.addListener((info, tab) => {
    if (info.menuItemId === 'openSidePanel' && tab) {
        try {
            if (extAPI.sidePanel) {
                extAPI.sidePanel.open({ windowId: tab.windowId });
            }
        } catch { }
    }
});

extAPI.runtime.onMessage.addListener((request, sender, sendResponse) => {
    if (!request || !request.action) return;

    if (request.action === "captureScreenshot") {
        if (!sender.tab || !request.rect) {
            sendResponse({ error: "Invalid screenshot request." });
            return;
        }
        extAPI.tabs.captureVisibleTab(sender.tab.windowId, { format: "png" }, (dataUrl) => {
            if (extAPI.runtime.lastError) {
                console.error("Capture failed:", extAPI.runtime.lastError);
                sendResponse({ error: extAPI.runtime.lastError.message });
                return;
            }
            sendResponse({ dataUrl, devicePixelRatio: request.rect.devicePixelRatio || 1 });
        });
        return true;
    }

    if (request.action === "chatWithAI") {
        const userQuery = typeof request.query === 'string' ? request.query.trim() : '';
        const currentAnime = typeof request.currentAnime === 'string' ? request.currentAnime.trim() : '';
        if (!userQuery) {
            sendResponse({ error: "Empty message." });
            return;
        }

        extAPI.storage.local.get(['openRouterAPIKey', 'crConfig', 'chatContext'], async (result) => {
            if (!result.openRouterAPIKey) {
                sendResponse({ error: "No API Key found. Add it in the Kitsune side panel settings." });
                return;
            }
            try {
                const apiKey = result.openRouterAPIKey;
                const cfg = result.crConfig || {};
                const aiModel = cfg.aiModel || 'openrouter/auto';
                const aiName = cfg.aiCustomName || 'Aura';
                const userName = cfg.userName ? `The user's name is ${cfg.userName}.` : '';
                const watching = currentAnime ? `The user is currently watching "${currentAnime}".` : '';
                const systemPrompt = [
                    `You are '${aiName}', a cool, concise, knowledgeable anime companion. Avoid spoilers for major twists and keep replies short and conversational.`,
                    userName,
                    watching
                ].filter(Boolean).join(' ');

                const chatContext = Array.isArray(result.chatContext) ? result.chatContext : [];
                const apiMessages = [
                    { role: 'system', content: systemPrompt },
                    ...chatContext.slice(-10),
                    { role: 'user', content: userQuery }
                ];
                const response = await fetch('https://openrouter.ai/api/v1/chat/completions', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Authorization': `Bearer ${apiKey}`,
                        'HTTP-Referer': 'https://crunchyroll.com',
                        'X-Title': 'Kitsune Anime Extension'
                    },
                    body: JSON.stringify({ model: aiModel, messages: apiMessages }),
                    signal: AbortSignal.timeout(25000)
                });

                const data = await response.json().catch(() => ({}));
                if (!response.ok || data.error) {
                    sendResponse({ error: data.error?.message || `HTTP ${response.status}` });
                } else if (data.choices && data.choices.length > 0 && data.choices[0].message?.content) {
                    const aiReply = data.choices[0].message.content;
                    const updated = [
                        ...chatContext,
                        { role: 'user', content: userQuery },
                        { role: 'assistant', content: aiReply }
                    ].slice(-MAX_CHAT_HISTORY);
                    extAPI.storage.local.set({ chatContext: updated });
                    sendResponse({ reply: aiReply });
                } else {
                    sendResponse({ error: "The Oracle could not generate a response." });
                }
            } catch (err) {
                sendResponse({ error: err.name === 'TimeoutError' ? "Request timed out." : "Network error reaching Kitsune network." });
            }
        });
        return true;
    }

    if (request.action === "translateText") {
        const text = typeof request.text === 'string' ? request.text : '';
        if (!text.trim()) {
            sendResponse({ translatedText: text });
            return;
        }
        const targetLang = encodeURIComponent(request.targetLang || 'en');
        const q = encodeURIComponent(text);
        const endpoints = [
            `https://translate.googleapis.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${q}`,
            `https://translate.google.com/translate_a/single?client=gtx&sl=auto&tl=${targetLang}&dt=t&q=${q}`
        ];

        async function tryTranslate(index) {
            if (index >= endpoints.length) {
                sendResponse({ translatedText: text, error: "All translation endpoints failed" });
                return;
            }
            try {
                const res = await fetch(endpoints[index], { signal: AbortSignal.timeout(5000) });
                if (!res.ok) throw new Error(`HTTP ${res.status}`);
                const data = await res.json();
                let translatedText = text;
                if (Array.isArray(data?.[0])) {
                    const joined = data[0].map((x) => x?.[0]).filter(Boolean).join('');
                    if (joined) translatedText = joined;
                }
                sendResponse({ translatedText });
            } catch (err) {
                console.warn(`[Kitsune] Translation endpoint ${index + 1} failed:`, err.message);
                tryTranslate(index + 1);
            }
        }

        tryTranslate(0);
        return true;
    }

    if (request.action === "fetchAnilistScore") {
        if (!request.title) {
            sendResponse({ error: "Missing title" });
            return;
        }
        extAPI.storage.local.get(['crConfig'], async (result) => {
            const token = result.crConfig?.anilistToken;
            if (!token) {
                sendResponse({ error: "No token" });
                return;
            }
            try {
                const query = `
                    query ($search: String) {
                        Media (search: $search, type: ANIME) {
                            id
                            title { romaji english native }
                            averageScore
                            mediaListEntry {
                                status
                                score
                            }
                        }
                    }
                `;
                const res = await fetch('https://graphql.anilist.co', {
                    method: 'POST',
                    headers: {
                        'Authorization': 'Bearer ' + token,
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                    },
                    body: JSON.stringify({ query, variables: { search: request.title } }),
                    signal: AbortSignal.timeout(10000)
                });
                if (!res.ok) {
                    sendResponse({ error: `HTTP ${res.status}` });
                    return;
                }
                const json = await res.json();
                if (json.data?.Media) {
                    sendResponse({
                        averageScore: json.data.Media.averageScore,
                        userScore: json.data.Media.mediaListEntry?.score,
                        status: json.data.Media.mediaListEntry?.status
                    });
                } else {
                    sendResponse({ error: "Not found" });
                }
            } catch (e) {
                sendResponse({ error: e.toString() });
            }
        });
        return true;
    }

    // MAL Sync Logic
    if (request.action === "syncMal") {
        const epNum = parseInt(request.epNum, 10);
        if (!request.title || !Number.isInteger(epNum) || epNum <= 0) {
            sendResponse({ error: "Invalid MAL sync payload" });
            return;
        }
        extAPI.storage.local.get(['crConfig'], async (result) => {
            const clientId = result.crConfig?.malClientId;
            if (!clientId) {
                sendResponse({ error: "No MAL Client ID provided" });
                return;
            }
            try {
                let accessToken = result.crConfig?.malAccessToken;

                if (!accessToken) {
                    // MAL OAuth2 PKCE supports the 'plain' code challenge method.
                    const codeVerifier = createPkceVerifier();
                    const authUrl = new URL('https://myanimelist.net/v1/oauth2/authorize');
                    authUrl.searchParams.append('response_type', 'code');
                    authUrl.searchParams.append('client_id', clientId);
                    authUrl.searchParams.append('code_challenge', codeVerifier);
                    authUrl.searchParams.append('code_challenge_method', 'plain');

                    const redirectUrl = await new Promise((resolve, reject) => {
                        extAPI.identity.launchWebAuthFlow({
                            url: authUrl.toString(),
                            interactive: true
                        }, (url) => {
                            if (extAPI.runtime.lastError) reject(extAPI.runtime.lastError);
                            else resolve(url);
                        });
                    });

                    if (!redirectUrl) {
                        sendResponse({ error: "MAL authorization cancelled." });
                        return;
                    }
                    const code = new URL(redirectUrl).searchParams.get('code');
                    if (!code) {
                        sendResponse({ error: "MAL authorization code missing." });
                        return;
                    }

                    const tokenRes = await fetch('https://myanimelist.net/v1/oauth2/token', {
                        method: 'POST',
                        headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
                        body: new URLSearchParams({
                            client_id: clientId,
                            code,
                            code_verifier: codeVerifier,
                            grant_type: 'authorization_code'
                        }),
                        signal: AbortSignal.timeout(10000)
                    });
                    const tokenData = await tokenRes.json().catch(() => ({}));
                    if (!tokenRes.ok || !tokenData.access_token) {
                        sendResponse({ error: tokenData.message || tokenData.error || `MAL token HTTP ${tokenRes.status}` });
                        return;
                    }
                    accessToken = tokenData.access_token;
                    await mergeConfig({ malAccessToken: accessToken });
                }

                // 1. Search MAL for Anime ID
                const searchRes = await fetch(`https://api.myanimelist.net/v2/anime?q=${encodeURIComponent(request.title)}&limit=3`, {
                    headers: { 'Authorization': 'Bearer ' + accessToken },
                    signal: AbortSignal.timeout(10000)
                });
                if (searchRes.status === 401) {
                    await mergeConfig({ malAccessToken: '' });
                    sendResponse({ error: "MAL token expired. Re-authorize on next episode." });
                    return;
                }
                if (!searchRes.ok) {
                    sendResponse({ error: `MAL search HTTP ${searchRes.status}` });
                    return;
                }
                const searchData = await searchRes.json();
                if (!searchData.data || searchData.data.length === 0) {
                    sendResponse({ error: "Anime not found on MAL" });
                    return;
                }

                const animeId = searchData.data[0].node.id;

                // 2. Update Progress
                const updateRes = await fetch(`https://api.myanimelist.net/v2/anime/${animeId}/my_list_status`, {
                    method: 'PUT',
                    headers: {
                        'Authorization': 'Bearer ' + accessToken,
                        'Content-Type': 'application/x-www-form-urlencoded'
                    },
                    body: new URLSearchParams({
                        num_watched_episodes: String(epNum),
                        status: 'watching'
                    }),
                    signal: AbortSignal.timeout(10000)
                });
                if (updateRes.status === 401) {
                    await mergeConfig({ malAccessToken: '' });
                    sendResponse({ error: "MAL token expired. Re-authorize on next episode." });
                    return;
                }
                const updateData = await updateRes.json().catch(() => ({}));
                if (!updateRes.ok) {
                    sendResponse({ error: updateData.message || `MAL update HTTP ${updateRes.status}` });
                    return;
                }

                console.log("[Kitsune] MAL Sync Success:", updateData);
                sendResponse({ success: true, data: updateData });
            } catch (err) {
                console.error("[Kitsune] MAL Sync Error:", err);
                sendResponse({ error: err.message || err.toString() });
            }
        });
        return true;
    }

    if (request.action === "syncAnilist") {
        const epNum = parseInt(request.episode, 10);
        if (!request.title || !Number.isInteger(epNum) || epNum <= 0) {
            sendResponse({ error: "Invalid AniList sync payload" });
            return;
        }
        extAPI.storage.local.get(['crConfig'], async (result) => {
            const token = result.crConfig?.anilistToken;
            if (!token) {
                sendResponse({ error: "No AniList token provided" });
                return;
            }
            try {
                const searchQuery = `
                query ($search: String) {
                  Media (search: $search, type: ANIME) {
                    id
                  }
                }`;
                const searchRes = await fetch('https://graphql.anilist.co', {
                    method: 'POST',
                    headers: {
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                    },
                    body: JSON.stringify({
                        query: searchQuery,
                        variables: { search: request.title }
                    }),
                    signal: AbortSignal.timeout(10000)
                });
                if (!searchRes.ok) throw new Error(`AniList search HTTP ${searchRes.status}`);
                const searchData = await searchRes.json();
                if (!searchData.data?.Media) {
                    throw new Error("Anime not found on AniList");
                }
                const mediaId = searchData.data.Media.id;

                const updateMutation = `
                mutation ($mediaId: Int, $progress: Int) {
                  SaveMediaListEntry (mediaId: $mediaId, progress: $progress) {
                    id
                    progress
                  }
                }`;
                const updateRes = await fetch('https://graphql.anilist.co', {
                    method: 'POST',
                    headers: {
                        'Authorization': 'Bearer ' + token,
                        'Content-Type': 'application/json',
                        'Accept': 'application/json',
                    },
                    body: JSON.stringify({
                        query: updateMutation,
                        variables: { mediaId, progress: epNum }
                    }),
                    signal: AbortSignal.timeout(10000)
                });
                const updateData = await updateRes.json().catch(() => ({}));
                if (!updateRes.ok || updateData.errors) {
                    throw new Error(updateData.errors?.[0]?.message || `AniList update HTTP ${updateRes.status}`);
                }
                sendResponse({ success: true });
            } catch (err) {
                console.error("[Kitsune] AniList Sync Error:", err);
                sendResponse({ error: err.message });
            }
        });
        return true;
    }

    if (request.action === "getAdvancedAIRecommendations") {
        const { history, craving } = request;
        if (!Array.isArray(history) || history.length === 0) {
            sendResponse({ error: "Watch history is empty." });
            return;
        }
        extAPI.storage.local.get(['openRouterAPIKey', 'crConfig'], async (result) => {
            if (!result.openRouterAPIKey) {
                sendResponse({ error: "Please enter your OpenRouter API Key in the settings." });
                return;
            }
            try {
                const apiKey = result.openRouterAPIKey;
                const aiModel = result.crConfig?.aiModel || 'openrouter/auto';
                const historyList = history.map((item) => item.title).filter(Boolean).join(', ');
                const cravingText = craving
                    ? `The user's current craving is: "${craving}".`
                    : "The user has no specific craving right now, base it purely on their history.";

                const systemPrompt = `You are an elite anime recommendation AI.
Analyze the user's watch history: [${historyList}].
${cravingText}

1. Generate a brief psychological taste profile describing their taste in anime based on their history and craving.
2. Recommend 3 anime they should watch next:
   - A "Masterpiece Match" (the absolute best fit for their taste).
   - A "Hidden Gem" (a highly-rated but obscure or less mainstream show).
   - A "Wildcard" (a show outside their usual genres that they will surprisingly love).

You MUST respond ONLY with a valid JSON object matching this exact schema:
{
  "profile": "string",
  "recommendations": [
    {
      "category": "Masterpiece Match" | "Hidden Gem" | "Wildcard",
      "title": "string",
      "reason": "string"
    }
  ]
}`;

                const apiMessages = [
                    { role: 'system', content: systemPrompt },
                    { role: 'user', content: 'Generate my advanced recommendations in JSON format.' }
                ];

                const callOpenRouter = (includeResponseFormat) => {
                    const body = { model: aiModel, messages: apiMessages };
                    if (includeResponseFormat) body.response_format = { type: "json_object" };
                    return fetch('https://openrouter.ai/api/v1/chat/completions', {
                        method: 'POST',
                        headers: {
                            'Content-Type': 'application/json',
                            'Authorization': `Bearer ${apiKey}`,
                            'HTTP-Referer': 'https://crunchyroll.com',
                            'X-Title': 'Kitsune Anime Extension'
                        },
                        body: JSON.stringify(body),
                        signal: AbortSignal.timeout(30000)
                    });
                };

                let response = await callOpenRouter(true);
                if (response.status === 400) {
                    response = await callOpenRouter(false);
                }

                const data = await response.json().catch(() => ({}));
                if (!response.ok || data.error) {
                    sendResponse({ error: data.error?.message || `HTTP ${response.status}` });
                } else if (data.choices && data.choices.length > 0 && data.choices[0].message?.content) {
                    const parsed = extractJsonObject(data.choices[0].message.content);
                    sendResponse({ success: true, data: parsed });
                } else {
                    sendResponse({ error: "The Oracle could not generate a response." });
                }
            } catch (err) {
                console.error("[Kitsune] AI Recommendation Error:", err);
                sendResponse({ error: err.message || "Network error reaching Kitsune network." });
            }
        });
        return true;
    }

    if (request.action === "synthesizeAudio") {
        const text = typeof request.text === 'string' ? request.text.trim() : '';
        if (!text) {
            sendResponse({ error: "Empty text" });
            return;
        }
        const voice = /^[a-zA-Z0-9-]+$/.test(request.voice || '') ? request.voice : 'en-US-AriaNeural';
        const xmlLang = voice.split('-').slice(0, 2).join('-') || 'en-US';
        let responded = false;
        let wsTimeout = null;

        const finish = (payload) => {
            if (responded) return;
            responded = true;
            if (wsTimeout) clearTimeout(wsTimeout);
            sendResponse(payload);
        };

        function useGoogleTTSFallback() {
            if (responded) return;
            const langCode = encodeURIComponent(voice.split('-')[0] || 'en');
            const url = `https://translate.google.com/translate_tts?ie=UTF-8&client=tw-ob&tl=${langCode}&q=${encodeURIComponent(text.slice(0, 200))}`;
            fetch(url, { signal: AbortSignal.timeout(8000) })
                .then((res) => {
                    if (!res.ok) throw new Error(`HTTP ${res.status}`);
                    return res.arrayBuffer();
                })
                .then((buffer) => {
                    if (!buffer.byteLength) throw new Error("Empty audio");
                    finish({ audioData: "data:audio/mp3;base64," + arrayBufferToBase64(buffer) });
                })
                .catch((err) => {
                    console.error("[Kitsune] Google TTS fallback failed", err);
                    finish({ error: "TTS failed" });
                });
        }

        try {
            const ws = new WebSocket('wss://speech.platform.bing.com/consumer/speech/synthesize/readaloud/edge/v1?TrustedClientToken=6A5AA1D4EAFF4E9FB37E23D68491D6F4');
            ws.binaryType = "arraybuffer";
            const requestId = crypto.randomUUID().replace(/-/g, '');
            const audioChunks = [];
            let success = false;

            wsTimeout = setTimeout(() => {
                if (!success && !responded) {
                    console.warn("[Kitsune] Edge TTS timed out. Using Google TTS fallback.");
                    try { ws.close(); } catch { }
                    useGoogleTTSFallback();
                }
            }, 8000);

            ws.onopen = () => {
                const timestamp = new Date().toISOString();
                const configMsg = `X-Timestamp:${timestamp}\r\nContent-Type:application/json; charset=utf-8\r\nPath:speech.config\r\n\r\n{"context":{"synthesis":{"audio":{"metadataoptions":{"sentenceBoundaryEnabled":"false","wordBoundaryEnabled":"true"},"outputFormat":"audio-24khz-48kbitrate-mono-mp3"}}}}`;
                ws.send(configMsg);

                const ssmlMsg = `X-RequestId:${requestId}\r\nContent-Type:application/ssml+xml\r\nX-Timestamp:${timestamp}\r\nPath:ssml\r\n\r\n<speak version='1.0' xmlns='http://www.w3.org/2001/10/synthesis' xml:lang='${xmlLang}'><voice name='${voice}'><prosody pitch='+0Hz' rate='+15%' volume='100%'>${escapeXml(text)}</prosody></voice></speak>`;
                ws.send(ssmlMsg);
            };

            ws.onmessage = (event) => {
                if (typeof event.data === "string") {
                    if (event.data.includes("Path:turn.end")) {
                        const totalLength = audioChunks.reduce((acc, chunk) => acc + chunk.byteLength, 0);
                        if (totalLength === 0) {
                            ws.close();
                            return;
                        }
                        success = true;
                        ws.close();
                        const combined = new Uint8Array(totalLength);
                        let offset = 0;
                        for (const chunk of audioChunks) {
                            combined.set(new Uint8Array(chunk), offset);
                            offset += chunk.byteLength;
                        }
                        finish({ audioData: "data:audio/mp3;base64," + arrayBufferToBase64(combined.buffer) });
                    }
                } else if (event.data instanceof ArrayBuffer) {
                    const view = new Uint8Array(event.data);
                    let headerEnd = -1;
                    for (let i = 0; i < view.length - 3; i++) {
                        if (view[i] === 13 && view[i + 1] === 10 && view[i + 2] === 13 && view[i + 3] === 10) {
                            headerEnd = i + 4;
                            break;
                        }
                    }
                    if (headerEnd !== -1) {
                        audioChunks.push(event.data.slice(headerEnd));
                    }
                }
            };

            ws.onerror = (err) => {
                console.error("[Kitsune] Edge TTS WebSocket Error", err);
            };

            ws.onclose = () => {
                if (!success && !responded) {
                    console.warn("[Kitsune] Edge TTS failed or blocked. Using Google TTS fallback.");
                    useGoogleTTSFallback();
                }
            };
        } catch (err) {
            console.error("[Kitsune] Edge TTS Error", err);
            useGoogleTTSFallback();
        }
        return true;
    }
});
