Hubward's pixel-art icon, a compass star with the hub at its heart. The art is drawn on a 32-cell grid in
`pixel-icon.mjs`, which writes every icon file from it:

```bash
node tools/icons/pixel-icon.mjs
```

- `web/icon.svg`, `web/icon-192.png`, `web/icon-512.png`: the launcher icon on
  a rounded near-black square.
- `tools/icons/maskable.svg`, `web/icon-maskable-512.png`: full bleed, art
  inside the 80% safe zone.
- `web/apple-touch-icon.png`: full bleed, art a little larger, since iOS only
  rounds the corners.
- `tools/icons/badge.svg`, `web/badge-96.png`: the notification badge, alpha
  only.

The script also stamps each icon's content hash onto its URL in
`web/manifest.webmanifest` (`icon-512.png?v=…`). Chrome only offers installed
apps a new icon when that URL changes; `npm run check:web` fails if a stamp is
stale.

Android needs PNGs: SVG is ignored for notification icons/badges, and a
manifest without a >=144px raster icon installs as a plain Chrome shortcut
instead of a WebAPK. The PNGs are rasterised by the script itself at
whole-number scales, so every pixel is the same size and edges stay sharp and no image tools are
needed.
