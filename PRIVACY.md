# Privacy Policy — Kitsune

**Last updated:** May 2026

## Data Collection

**Kitsune does NOT collect, store, or transmit any personal data.**

## What We Store (Locally)

All data is stored exclusively in your browser's local storage (`chrome.storage.local`):

- **Extension settings** (toggles, theme color, language preferences)
- **User profile** (name, gender — used only for AI personalization)
- **API key** (your OpenRouter key, never shared with anyone)
- **Watch history** (titles and URLs of anime you watch on Crunchyroll)
- **Current anime title** (for the AI watch-along feature)

## External Services

Kitsune communicates with the following external services:

| Service | Purpose | Data Sent |
|---------|---------|-----------|
| [OpenRouter API](https://openrouter.ai) | AI chat & recommendations | Your chat messages, watch history (for recommendations) + API key |
| [Jikan API](https://jikan.moe) | Anime data (Wiki Nexus, Schedule, Trending, Dub Finder) | Search queries only |
| [Google Translate](https://translate.google.com) | Subtitle translation & TTS fallback | Subtitle text only |
| [AniList API](https://graphql.anilist.co) | Optional progress sync & scores | Anime title, episode number + your AniList token |
| [MyAnimeList API](https://myanimelist.net) | Optional progress sync | Anime title, episode number + your MAL OAuth token |
| [Microsoft Edge TTS](https://speech.platform.bing.com) | Optional AI dubbing audio | Subtitle text + selected voice |
| [GitHub Raw](https://raw.githubusercontent.com) | Check for newer extension versions (once every 24h) | None (read-only fetch of `manifest.json`) |

## Third-Party Access

- No third-party analytics or tracking services are used
- No cookies are set by the extension
- No data is sold or shared with any third party

## Your Rights

- You can delete all stored data at any time by clearing the extension's storage
- You can remove your API key at any time from Settings
- Uninstalling the extension removes all local data

## Contact

For privacy concerns, please open an issue on the [GitHub repository](https://github.com/subarnomondal/kitsune).
