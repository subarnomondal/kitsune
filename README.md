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
- **Screenshots:** Instant snapshot button and hotkey (`S`).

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

---

## Installation

### Chrome / Edge / Brave (Chromium)

1. Clone this repository:
   ```bash
   git clone https://github.com/subarnomondal/kitsune.git
   ```
2. Go to `chrome://extensions/` (or `edge://extensions/`)
3. Enable **Developer Mode**
4. Click **Load unpacked** and select the `kitsune` folder
5. Click the **Kitsune** icon (or right-click it to open in the side panel)

### Firefox

1. Go to `about:debugging#/runtime/this-firefox`
2. Click **Load Temporary Add-on**
3. Select `manifest.json` inside the `kitsune` folder

---

## AI Setup (Optional)

1. Create an API key at [OpenRouter](https://openrouter.ai/)
2. Open **Kitsune** -> **Settings**
3. Paste your key into **OpenRouter API Key** and click **Apply Changes**
4. Optionally click **Test Key** to verify the connection

---

## Project Structure

```text
kitsune/
├── manifest.json          # Extension config (MV3)
├── background.js          # Service worker (AI, translation, TTS, sync)
├── content.js             # Crunchyroll player enhancements & floating menu
├── popup.html             # Popup / side panel layout
├── popup.css              # Glassmorphism styling
├── popup.js               # Popup UI logic & Jikan API integration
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
