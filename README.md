# RoomCraft — 2D/3D Room Layout & Feng Shui Studio

Interactive architectural room layout planner with a light CAD-style 2D overhead view, real-time 3D preview, superfine snap precision, persistent measurement markings, 3D asset thumbnail library, custom image/texture uploads, and live Feng Shui & spatial diagnostics.

## Features

- **Light Architectural Overhead View**: Warm drafting-paper plan with crisp wall poché, striped/patterned furnishings, and hover-only clearance lines (`<24"` Cramped, `24–29"` Minimal, `30–35"` Standard, `36"+` Generous).
- **Real-Time 3D Viewport**: Three.js scene with ACES Filmic tone mapping, soft shadows, smart near-wall cutaway, adjustable Atmosphere & Studio Lighting (`Sun Azimuth`, `Sun Elevation`, `Exposure`, `Ambient`, `Warmth`), and `Iso` / `Eye` / `Top` camera presets.
- **3D Asset Library**: Real 3D-rendered thumbnail previews for Bedroom, Living Room, Shelves & Media, Kitchen & Dining, and Bathroom items — including straight/loveseat/L-sectional couches, TV media consoles, empty & styled floating wall shelves, wall-mounted clothes shelves, laundry bins, rugs, plants, dining sets, appliances, and bath fixtures.
- **Full Item & Surface Customization**: Edit dimensions, mount elevation, colors, shape/layout variants, and upload custom images for **wallpapers**, **bed sheets/duvets**, **rug patterns**, **floors**, and **TV screens**.
- **Superfine Snap & Measure Tool**: Snap down to `0.25"`, `0.5"`, `1"`, `3"`, `6"`, or free move (`Alt`), arrow-key micro-nudging, smart alignment guides, and a **Measure** tool that leaves persistent dimension markings on the overhead plan.
- **Freely Movable Kavelight-Style Glass Panels**: Every window (`Scene & Build`, `3D Asset Library`, `Customize`, `Notes & Errors`, `Atmosphere`) is translucent, collapsible, hideable, and freely draggable.
- **Spatial Diagnostics & Feng Shui Analyzer**: Detects overlaps, wall/door-swing/window obstructions, tight walkways, and Feng Shui rules (command position, coffin position, mirrors facing bed/door, poison arrows) with pop-up alerts and a Harmony Score.

## Development

```bash
npm install
npm run dev
```

## Production Build

```bash
npm run build
npm run preview
```
