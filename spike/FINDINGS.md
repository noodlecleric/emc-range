# Spike findings (Phase 0)

Target: `https://map.earthmc.net` (Terra Nostra era). Leaflet **1.9.4**.

## Map instance
- Not exposed on `window` (bundled SPA). Capture by wrapping `L.Evented.prototype.fire`
  and nudging the map (any event fires; `this instanceof L.Map`). See `recon2.js`.
- For the extension: register `L.Map.addInitHook` at `document_start` (MAIN world) instead.

## CRS
- `crs.code = undefined` (custom, Simple-style).
- `crs.transformation = (1, 0, -1, 0)` → y-axis flipped, like `L.CRS.Simple`.
- `crs.scale(z) = 2^z`, zoom range 0..7.

## World (block) -> Leaflet latLng transform  **[CONFIRMED]**
Single scale, no offset, z inverted:

```
K = 32
lat = -blockZ / K
lng =  blockX / K
```

Verified exactly against the Aba nation-star capital marker:
- capital block (x=2568, z=6424) -> latLng (lat -200.75, lng 80.25)
  -> 2568/32 = 80.25 ✓ , -6424/32 = -200.75 ✓
- Bioko block (x=3144, z=6698) -> click latLng (-208.8125, 98.3125)
  -> 3144/32 = 98.25 , -6698/32 = -209.31 (within click wobble) ✓

Radii in latLng units: divide block radius by K.
- 5000-block (capital) = 156.25 units
- 1500-block (town)    = 46.875 units

## Status (spike COMPLETE 2026-06-04)
- [x] reach the live map
- [x] derive + verify the coordinate transform
- [x] draw correctly-sized rings on the map (draw-test.js) — capital 5000 + Bioko 1500, both centered correctly
- [x] dashed inline-style layer renders cleanly (page CSP does not block it)

Next: extension shell (manifest + MAIN/isolated content scripts + popup) wiring the
confirmed transform to live API data.
