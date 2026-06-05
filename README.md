# EMC Range

A Chrome extension that overlays a nation's claim **range** onto the live [EarthMC map](https://map.earthmc.net).

The map already draws town claims but nothing about range. EMC Range draws the area a nation can reach to invite towns: the union of a 5,000-block radius around the capital's home plot plus a 1,500-block radius around every member town's home plot. It shows how town chains extend a nation's reach across the map.

## Status

Early. v1 draws the reach area for one nation at a time (defaults to Aba, with a text input to switch).

## Install (load unpacked)

1. Download or clone this repo.
2. Open `chrome://extensions`.
3. Enable **Developer mode** (top right).
4. Click **Load unpacked** and select this folder.
5. Open [map.earthmc.net](https://map.earthmc.net).

Chrome / Chromium only. The extension uses a `"world": "MAIN"` content script, which Firefox does not support.

## How it works

- A `MAIN`-world content script attaches to the page's Leaflet map and draws the range overlay.
- An isolated content script fetches town data from the official EarthMC API and passes coordinates to the drawing layer.
- Everything runs in the browser. No analytics, no tracking, no third-party scripts.

## Privacy

No data leaves your browser except calls to the public EarthMC API (same as visiting the map). No telemetry of any kind.

## Credits

Inspired by [3meraldK/earthmc-dynmap](https://github.com/3meraldK/earthmc-dynmap) (EarthMC Dynmap+). This is an independent, clean-room project and shares no code with it.

## License

[MIT](LICENSE)
