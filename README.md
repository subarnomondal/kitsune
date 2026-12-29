# Kitsune — Crunchyroll Enhancer

> A lightweight, fan-made Crunchyroll enhancer with auto-skip, live subtitle translation, video sharpening, anime lookup, and optional AI chat & recommendations.

![Manifest V3](https://img.shields.io/badge/Manifest-V3-blue)
![Chrome](https://img.shields.io/badge/Chrome-114+-green)
![Edge](https://img.shields.io/badge/Edge-114+-blue)
![Firefox](https://img.shields.io/badge/Firefox-109+-orange)
![License](https://img.shields.io/badge/License-MIT-yellow)

---

## Features

- **Smart Playback:** Auto-skip intros/outros, auto next episode, Absolute Binge Mode, auto-max quality, quick skip (`N`), Theatre Mode (`T`), Picture-in-Picture (`P`), custom playback speed (`<` / `>`), volume boost (up to 300%), and tab-switch auto PiP.
- **Visual Controls:** Lucid Mode sharpening (`L`), brightness/contrast/saturation sliders, ambient glow, blur spoiler thumbnails, hide comments/header/footer, and custom subtitle font, size, color, and background opacity.
- **Translation & Neural Dubbing:** Live subtitle translation in 17 languages plus optional Edge TTS audio dubbing (with Google TTS fallback).
- **Discovery & Tracking:** Trending seasonal anime, airing schedule (converted to your local timezone), episode countdown timer, Wiki Nexus info panel, Dub Finder with filters, local watchlist, watch history with notes, and JSON backup/restore.
- **AniList & MyAnimeList Sync:** Optional automatic episode progress sync and AniList score badges on series pages.
- **Optional AI Companion (Bring Your Own Key):** In-page and popup chat plus taste-profile recommendations from your watch history using your own OpenRouter API key.
- **Update Alerts:** Automatically checks GitHub once every 24 hours and shows a banner when a newer version is available.
- **Screenshots:** Instant snapshot button and hotkey (`S`).

---

## Installation

### Chrome / Edge / Brave (Chromium)

1. Clone or download this repository:
   ```bash
   git clone https://github.com/subarnomondal/kitsune.git
   ```
2. Open `chrome://extensions/` (or `edge://extensions/`)
3. Enable **Developer Mode**
4. Click **Load unpacked** and select the `kitsune` folder
5. Click the **Kitsune** icon (or right-click it → **Open Kitsune in Sidebar**)

### Firefox

1. Open `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on**
3. Select `manifest.json` inside the `kitsune` folder

---

## How to Use

### 1. On Crunchyroll (Floating Menu)
Open any Crunchyroll video and click the **Kitsune fox icon** in the bottom-right corner to quickly toggle:
- **Auto-Skip Intro**, **Theatre Mode (`T`)**, **Blur Thumbnails**, **Hide Comments**, **Hide Header/Footer**, **Ambient Glow**, and **Lucid Mode (`L`)** (with intensity 1–5)
- **Subtitle Translation** + language selector (17 languages)
- **Playback Speed** (`-` / `+`)
- Quick actions: **SKIP** (+85s), **PIP**, **SNAP** (screenshot), and **AI CHAT** (in-page overlay)

### 2. In the Popup / Side Panel
Use the dashboard cards and bottom navigation bar:
- **Dashboard:** Pick a mood (influences AI suggestions), view next-episode countdown, and check your watched/watchlist totals.
- **Aura Oracle (Chat):** Ask about anime, recommendations, or type `help` for a quick feature list.
- **Smart Recommendations:** Enter an optional craving and click send to analyze your watch history and get 3 tailored picks (*Masterpiece Match*, *Hidden Gem*, *Wildcard*).
- **Wiki Nexus:** Shows studio, score, season, status, and synopsis for the anime you are watching.
- **Relay Pulse:** Today's airing schedule converted to your local time.
- **Trend Relay:** Current seasonal anime — click a card to search it on Crunchyroll, or click `+` to save to your Watchlist.
- **Dub Finder:** Filter by genre, season, year, language, type, or title (press `Enter` or **Search Database**).
- **Watchlist & Archives:** Manage saved shows, jump back into watched episodes, and add personal notes.
- **Settings:** Adjust filters, volume boost, subtitle styling, dubbing voice, custom hotkeys, AniList/MAL sync, API key, and **Export / Import** JSON backups.

### 3. Optional Setup

- **AI Chat & Recommendations:** Create an API key at [OpenRouter](https://openrouter.ai/), paste it into **Settings → OpenRouter API Key**, click **Apply Changes**, and optionally click **Test Key**.
- **AniList Sync:** Paste your AniList Personal Access Token into **Settings → Integrations**. Once saved, watching past 90% of an episode updates your progress and adds a score badge on series pages.
- **MyAnimeList Sync:** Paste your MAL OAuth Client ID into **Settings → Integrations**. The first time an episode reaches 90%, you will be prompted to authorize in a popup window.

---

## Keyboard Shortcuts

| Key | Action |
|-----|--------|
| `Space` | Play / Pause (customizable) |
| `F` | Toggle Fullscreen (customizable) |
| `N` | Skip Intro / Next Episode / +85s (customizable) |
| `S` | Screenshot |
| `T` | Toggle Theatre Mode |
| `P` | Toggle Picture-in-Picture |
| `L` | Toggle Lucid Mode |
| `<` / `>` | Decrease / Increase Playback Speed |

*Shortcuts are automatically paused while typing in text fields or pressing `Ctrl` / `Alt` / `Cmd`.*

---

## How to Update

Kitsune checks GitHub once every 24 hours and displays a green **Update available** banner at the top of the popup whenever a newer version is published.

1. Click **UPDATE** in the banner to open the repository.
2. Pull the latest changes (if you cloned with git):
   ```bash
   cd kitsune
   git pull
   ```
   *(Or download the latest ZIP from GitHub and replace the files in your folder.)*
3. Go to `chrome://extensions/` and click the **Reload** icon on **Kitsune**.

> **For the maintainer:** To notify all users of a new update, bump `"version"` in `manifest.json` (for example, `"5.0"` → `"5.1"`) and push to `main`. The popup header badge updates automatically too.

---

## Project Structure

```text
kitsune/
├── manifest.json          # Extension config (MV3)
├── background.js          # Service worker (AI, translation, TTS, sync)
├── content.js             # Crunchyroll player enhancements & floating menu
├── popup.html             # Popup / side panel layout
├── popup.css              # Glassmorphism styling
├── popup.js               # Popup UI logic, Jikan API & update checker
├── icon_128.png           # Extension icon
├── images/
│   └── kitsune_logo.png   # Popup logo
├── PRIVACY.md             # Privacy policy
├── README.md              # This file
└── LICENSE                # MIT License
```

---

## Privacy & Disclaimer

- All settings, watch history, watchlist, and API keys are stored locally in your browser (`storage.local`).
- No analytics or tracking. See [PRIVACY.md](PRIVACY.md) for the list of external APIs used.
- Unofficial, fan-made extension — not affiliated with or endorsed by Crunchyroll.

---

## License

MIT License — see [LICENSE](LICENSE) for details.
