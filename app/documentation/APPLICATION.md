# Teddy Sheddy App

A React application for visitors of the Teddy Sheddy compound. Built with Vite, React, TypeScript, and a custom newsprint/ad-page design system, with integrated parsers using OpenAI and Langchain.

## Features

- 🏠 **Home Page**: Masthead, tide strip, and section tiles in the newspaper/ad-page style
- 🏷️ **Ad Cards**: Place cards with period ad layouts, frames, type voices, halftone photos, and drawing fallbacks
- 🔍 **Search & Filter**: Search places by name, tagline, quote, description, tags, category, address, or type
- 🗺️ **Map View**: Interactive Leaflet map with Esri Street tiles, category pins, and notice popups
- 📋 **Ads / List Views**: Mosaic ads wall and compact list with "Show N more" pagination (30 at a time)
- 🌊 **Tides**: Paper-style NOAA/USNO tide chart with month navigation, extremes, and moon phases
- 🔐 **Authentication**: Password-protected access with admin and guest roles
- 📱 **Responsive Design**: Works on desktop and mobile
- 🎨 **Admin Drawer**: Sitewide right-side admin panel for parser runs, tide sync, place editing, photo uploads, and quick-add

## Protected Content

- **Shady**: Guest-level protected content (requires guest password)
- **Lofty**: Guest-level protected content (requires guest password)
- **Admin Drawer**: Admin-only panel opened from the footer `Admin` link, the bottom-right `Edit` button, or `/admin`

## Getting Started

1. **Install dependencies**:
   ```bash
   npm install
   ```

2. **Set up environment variables**:
   Create a `.env` file in the app directory with required variables (see ENVIRONMENT_VARIABLES.md)

3. **Start development** (Vite + API together):
   ```bash
   npm run dev:all
   ```

   Or run separately: `npm run dev` (frontend) and `npm start` (API).

4. **Optional local data** without running the parser:
   ```bash
   npm run seed-local
   ```

5. **Open your browser**: Navigate to `http://localhost:5173` (dev) or `http://localhost:3000` (production build)

## Authentication

The app uses JWT-based authentication with two role levels:
- **Guest**: Access to Shady and Lofty content
- **Admin**: Full access including the admin drawer and place editor

Authentication is handled via the `AuthContext` and `ProtectedRoute` components.

## Project Structure

```
src/
├── components/
│   ├── AdminDrawer.tsx        # Sitewide admin drawer (parser, tides, place editor)
│   ├── Footer.tsx             # App footer
│   ├── GettingHere.tsx        # Visitor information
│   ├── Home.tsx               # Landing page
│   ├── Lofty.tsx              # Protected Lofty content
│   ├── MapView.tsx            # Leaflet map component
│   ├── Navigation.tsx         # Main navigation
│   ├── PlaceCard.tsx          # Ad card component
│   ├── PlacesList.tsx         # Places browser with Ads/List/Map views
│   ├── ProtectedRoute.tsx     # Authentication wrapper + gate
│   ├── Shady.tsx              # Protected Shady content
│   ├── TideChart.tsx          # Tide sheet
│   ├── useHouseMechanics.ts   # Custom hook for house mechanics data
│   ├── useTides.ts            # Custom hook for tide data
│   └── index.ts               # Component exports
├── contexts/
│   └── AuthContext.tsx        # Authentication context
├── design/
│   └── adStyles.ts            # Deterministic ad styling + shared helpers
├── styles/
│   └── design.css             # Ported design-lab stylesheet
├── parser/                    # Data parsing, enrichment, photo halftone, place edits
│   ├── config.js              # Parser configuration
│   ├── index.js               # Main parser entry point
│   ├── place-edit-service.js  # Admin place edit/photo persistence
│   ├── photo-service.js       # Google Places Photo Media + halftone storage
│   └── ...                    # Other parser modules
├── tides/                     # Tide sync/transform (isolated from parser config)
├── types.ts                   # TypeScript type definitions
├── App.tsx                    # Main app component with routing
└── main.tsx                   # App entry point
```

## Data Sources

- **Places Data**: Generated from Google Docs via the integrated parser; editable via the admin drawer
- **Photos**: Real Google Places photos processed into halftone prints (`photos/print/{placeId}.png`) or admin uploads
- **House Mechanics**: Markdown files for Lofty and Shady content
- **Authentication**: Server-side with JWT tokens

## Available Scripts

- `npm run dev` - Start development server
- `npm run build` - Build for production
- `npm start` - Start production server
- `npm run preview` - Preview production build
- `npm run lint` - Run ESLint
- `npm run parse` - Run the data parser
- `npm run parse-debug` - Run parser with debug logging
- `npm run update-data` - Update place data

## Technology Stack

- **Frontend**: React 19, TypeScript, Vite
- **UI**: Custom newsprint design system (port of `design-lab/styles.css`)
- **Routing**: React Router DOM
- **Authentication**: JWT tokens, bcrypt
- **Maps**: Leaflet + Esri Street tiles
- **Images**: sharp (halftone processing)
- **Backend**: Express.js server
- **Data**: OpenAI API, Langchain, Google Docs API
- **Storage**: Google Cloud Storage integration
