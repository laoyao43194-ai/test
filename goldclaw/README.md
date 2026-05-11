# GoldClaw · Maritime AI Platform

> **金爪** — Where every lobster is worth its weight in gold.

GoldClaw is a mobile-first web application designed for commercial lobster fishermen. Built for the harsh realities of the North Atlantic deck — wet hands, pitching boats, grey skies — it combines AI-powered catch scanning with a live peer-to-peer trading market.

## Features

### AI Scan
- Camera-based lobster identification using LobsterVision v3.2
- Instant **KEEP / RELEASE** verdict with 98%+ confidence
- Carapace measurement, weight estimation, egg-bearing detection
- Automatic catch ID generation and logging

### Live Market (Halifax Wharf Exchange)
- Real-time peer-to-peer lobster auction
- Live price ticker (spot, 24h high/low, volume)
- Grade-based listings (S / A / B)
- Deposit-locked bidding — one tap locks your 10% guarantee

### Wallet & Compliance
- Season earnings dashboard
- Transaction history (sales, deposits, refunds, withdrawals)
- Honor badges for compliance milestones

### Captain Profile
- Vessel management
- Zone & license tracking
- Perfect compliance record display

## Visual Design: Cold Water Gold

| Element | Value |
|---|---|
| Background | Navy Blue `#0a1628` / Dark Charcoal `#141820` |
| Gold accent | Brushed Gold `#c9a84c` / Bright Gold `#f0c040` |
| Keep signal | Lime Green `#8bff3a` |
| Release/Alert | Alert Red `#ff3b30` |
| Font | Oswald (headings) + Roboto Condensed (body) |

All buttons are large-radius, wet-hand optimized, and tuned for one-handed glove use.

## Getting Started

```bash
npm install
npm run dev
```

Production build:

```bash
npm run build
npm run preview
```

## Tech Stack

- **React 19** + **Vite 8**
- Pure CSS (no UI framework — custom Cold Water Gold design system)
- SVG-based logo & icons
