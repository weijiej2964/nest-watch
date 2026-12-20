# Nest Watch

**Know a building's history before you sign the lease.**

Nest Watch is a web app that pulls NYC's public housing and building records into one place. You type in an address, and Nest Watch shows the violation, complaint, and permit history for that building. You can also look at a whole zip code to see how it compares to others.

Built by a team of Hunter College Computer Science students.

**Live site:** [https://nest-watch-one.vercel.app](https://nest-watch-one.vercel.app)

---

## Table of Contents

1. [Purpose](#purpose)
2. [Features](#features)
3. [How It Works](#how-it-works)
4. [Tech Stack](#tech-stack)
5. [Requirements](#requirements)
6. [Installation and Setup](#installation-and-setup)
7. [Environment Variables](#environment-variables)
8. [Running the Project](#running-the-project)
9. [Using the App](#using-the-app)
10. [Leaderboard Refresh Script](#leaderboard-refresh-script)
11. [Repository Organization](#repository-organization)
12. [Data Sources](#data-sources)
13. [Design Decisions](#design-decisions)
14. [Troubleshooting](#troubleshooting)
15. [Team and Roles](#team-and-roles)
16. [Limitations and Future Work](#limitations-and-future-work)
17. [Acknowledgments](#acknowledgments)

---

## Purpose

Renting or buying in New York City is a big decision. Information about a building's problems is public, but it is spread across many city websites and datasets. It is hard to find and hard to read.

Nest Watch solves this by:

- Letting people search by **address** and see the full record for that building.
- Letting people look at an **area (zip code)** to see how risky or clean it is overall.
- Letting people **save and compare** buildings side by side.

The goal is to give renters and buyers clear facts so they can make a safer choice.

---

## Features

### Address search
- Start typing an address and get live suggestions.
- Pick a suggestion and go straight to that building's page.

### Building details page
- Violation and complaint history for the building.
- Building image carousel.
- **Nearby Buildings** section.
- Bookmark a building to save it.

### Maps and heatmaps
- Interactive map of NYC built with **Leaflet** and **MapLibre GL**.
- **Heatmaps** show where violations and complaints are most dense, so you can spot trouble areas at a glance.
- Charts and visuals are drawn with **D3**.

### Compare buildings
- Put bookmarked buildings next to each other on a comparison page.

### Area stats (by zip code)
- Search a zip code with a simple text form (press Enter or click the button).
- The zip code is checked against open data before the page loads.
- Shows HPD violations, DOB complaints, and 311 complaints for that area.
- Can be viewed on the map and heatmap.
- Results are cached in Firestore so repeat searches load fast.

### Zip code leaderboards
- **Cleanest** areas
- **Highest risk** areas
- **Most improved** areas
- Ranked by **open violations per 1,000 homes**, not raw counts, so big areas are not unfairly punished.

### Accounts
- Sign in with Firebase Authentication so bookmarks are saved to your account.

---

## How It Works

### Address search flow

1. The user types an address into the search bar.
2. The input is sent to **NYC Geoclient**, which returns address suggestions.
3. The user picks a suggestion.
4. The selected address is looked up through the **NYC API Portal (Geoclient)** to get its **BIN** (Building Identification Number).
5. The app redirects to the building page and passes the BIN as a URL parameter.
6. The building page uses the BIN to load records and images.

```
User input -> Geoclient (suggestions) -> Pick address -> Geoclient (get BIN)
          -> Redirect to /building?bin=XXXXXXX -> Load building data
```

### Area stats flow

1. The user enters a zip code.
2. The app validates the zip against NYC open data.
3. `getAreaStats(zip)` checks **Firestore** first.
4. If the data is not there, it fetches HPD, DOB, and 311 data, saves it to Firestore, and returns it.
5. The page shows the stats and where the zip sits on the leaderboards.

---

## Tech Stack

| Area | Tools |
|------|-------|
| Framework | Next.js 16 (App Router) with React 19 |
| Language | TypeScript 5.9 |
| Styling | Tailwind CSS 4, `tw-animate-css`, `lucide-react` icons |
| Maps and heatmaps | Leaflet, MapLibre GL |
| Charts and data visuals | D3 |
| Database and cache | Firebase Firestore (`firebase`, `firebase-admin`, `@google-cloud/firestore`) |
| Authentication | Firebase Authentication |
| Address suggestions and BIN lookup | NYC API Portal (Geoclient) |
| Data | NYC Open Data (HPD violations, DOB complaints, 311 complaints) |
| Scripts | `tsx` (runs TypeScript scripts directly) |
| Linting | ESLint 9 with `eslint-config-next` |
| Hosting | Vercel |

### Dependencies

These come from `package.json`. Running `npm install` installs all of them.

**Runtime dependencies**

| Package | Version | Used for |
|---------|---------|----------|
| `next` | 16.3.4 | App framework and routing |
| `react`, `react-dom` | 19.2.8 | UI |
| `firebase` | ^12.19.0 | Client-side auth and Firestore |
| `firebase-admin` | ^14.5.0 | Server-side and script access to Firebase |
| `@google-cloud/firestore` | ^9.4.0 | Server-side Firestore access |
| `d3`, `@types/d3` | ^7.9.0 | Charts and data visuals |
| `leaflet` | ^1.9.4 | Interactive maps |
| `maplibre-gl` | ^6.18.0 | Vector maps and heatmap layers |
| `lucide-react` | ^1.48.0 | Icons |
| `tw-animate-css` | ^1.4.0 | Tailwind animations |

**Dev dependencies**

| Package | Version | Used for |
|---------|---------|----------|
| `typescript` | 5.9.3 | Type checking |
| `tailwindcss`, `@tailwindcss/postcss` | ^4 | Styling |
| `eslint`, `eslint-config-next` | ^9 / 16.3.4 | Linting |
| `tsx` | ^4.23.15 | Running scripts like the leaderboard refresh |
| `@types/node`, `@types/react`, `@types/react-dom`, `@types/leaflet` | various | Type definitions |

The `overrides` entry in `package.json` pins `jwks-rsa` to 3.2.2 for `firebase-admin`. Leave it in place.

### npm scripts

| Command | What it does |
|---------|--------------|
| `npm run dev` | Starts the dev server |
| `npm run build` | Builds for production |
| `npm start` | Runs the production build |
| `npm run lint` | Runs ESLint |

---

## Requirements

### Software
- **Node.js** 20.9 or newer (20 LTS or 22 LTS recommended). Next.js 16 does not support older versions.
- **npm** 9 or newer (or yarn/pnpm if your team prefers)
- **Git**
- A modern web browser (Chrome, Firefox, Safari, or Edge)

### Accounts and keys
You will need your own access to:
- A **Firebase** project (Firestore and Authentication enabled)
- An **NYC API Portal** subscription for **Geoclient**
- *(Optional)* An **NYC Open Data (Socrata) app token**. It is not required, but it avoids strict rate limits.

### Operating system
Works on macOS, Windows, and Linux.

---

## Installation and Setup

### 1. Clone the repository

```bash
git clone https://github.com/weijiej2964/nest-watch
cd nest-watch
```

### 2. Install dependencies

```bash
npm install
```

### 3. Set up Firebase

1. Go to the [Firebase Console](https://console.firebase.google.com/) and create a project.
2. Turn on **Firestore Database**.
3. Turn on **Authentication** and enable the sign-in method(s) the app uses.
4. In Project Settings, add a **Web app** and copy the config values.
5. For the leaderboard script, create a **service account key** (Project Settings -> Service Accounts -> Generate new private key). Keep this file private.

### 4. Get a Geoclient key

1. Create an account on the [NYC API Portal](https://api-portal.nyc.gov/).
2. Subscribe to the **Geoclient** API.
3. Copy your subscription key.

### 5. Create your environment file

Copy the example file and fill in your values:

```bash
cp .env.example .env.local
```

See [Environment Variables](#environment-variables) below.

---

## Environment Variables

Create a `.env.local` file in the project root. **Never commit this file.** The names below are examples. Match them to the names used in your code.

```env
# Firebase (client)
NEXT_PUBLIC_FIREBASE_API_KEY=
NEXT_PUBLIC_FIREBASE_AUTH_DOMAIN=
NEXT_PUBLIC_FIREBASE_PROJECT_ID=
NEXT_PUBLIC_FIREBASE_STORAGE_BUCKET=
NEXT_PUBLIC_FIREBASE_MESSAGING_SENDER_ID=
NEXT_PUBLIC_FIREBASE_APP_ID=

# Firebase Admin (server / scripts)
FIREBASE_SERVICE_ACCOUNT_PATH=./serviceAccountKey.json

# NYC API Portal (Geoclient)
GEOCLIENT_API_KEY=

# NYC Open Data (optional but recommended)
NYC_OPEN_DATA_APP_TOKEN=
```

Make sure `.env.local` and your service account key file are listed in `.gitignore`.

---

## Running the Project

There is nothing to run. The app is already deployed and live here:

**[https://nest-watch-one.vercel.app](https://nest-watch-one.vercel.app)**

Open the link in any modern browser to use it. See [Using the App](#using-the-app) below for a walkthrough.

The setup steps above are only needed if you want your own local copy of the code.

---

## Using the App

### Search for a building
1. Go to the home or search page.
2. Start typing an address, for example `123 Main St, Brooklyn`.
3. Pick the right suggestion from the list.
4. You will land on the building page for that address.

### Read the building page
- Scroll through the violation and complaint history.
- Use the image carousel to see the building.
- Check **Nearby Buildings** to explore the surrounding blocks.

### Bookmark and compare
1. Sign in.
2. Click the bookmark button on any building page.
3. Open the comparison page to view your saved buildings side by side.

### Explore an area
1. Go to the area search page.
2. Enter a 5-digit NYC zip code and press Enter (or click the button).
3. View HPD, DOB, and 311 stats and the leaderboards.

---

## Leaderboard Refresh Script

The zip code leaderboards are built by a script instead of on every page load. This keeps the site fast.

**What it does:**
1. Pulls HPD violations, DOB complaints, and 311 complaints.
2. Groups them by zip code.
3. Calculates **open violations per 1,000 homes** for each zip.
4. Builds three lists: cleanest, highest risk, and most improved.
5. Writes the results to Firestore.

**Run it manually:**

```bash
npx tsx scripts/refresh-leaderboards.ts
```

*(Adjust the path and command to match your repo.)*

**Run it on a schedule:** use a scheduler such as a cron job, GitHub Actions, or Cloud Scheduler to run the script on a regular basis (for example, once a day).

### Minimum cut-offs

To avoid unfair rankings from tiny areas, the script uses three minimums:

| Setting | Meaning |
|---------|---------|
| `min recent` | Minimum recent records an area needs to be ranked |
| `min previous` | Minimum earlier records needed to measure improvement |
| `min units` | Minimum number of homes in the zip code |

These values are **calculated from the data**, not picked by hand. This was done on purpose to avoid bias.

---

## Repository Organization

> Update this tree to match your real folders.

```
nest-watch/
├── app/ or pages/            # Next.js routes (search, building, area, compare)
├── components/
│   ├── Header.tsx            # Site header
│   ├── Footer.tsx            # Site footer
│   ├── AreaLeaderboard.tsx   # Zip code leaderboard display
│   ├── (map / heatmap components)
│   └── ...                   # Carousel, search bar, nearby buildings, etc.
├── lib/                      # Helpers: Firebase setup, API clients, getAreaStats(zip)
├── scripts/
│   └── refresh-leaderboards.ts   # Builds and saves leaderboards
├── public/                   # Static files
├── .env.example              # Example environment file
├── package.json
├── tailwind.config.js
├── tsconfig.json
└── README.md
```

---

## Data Sources

All data is public.

| Source | Used for |
|--------|----------|
| [NYC Open Data](https://opendata.cityofnewyork.us/) HPD violations | Housing maintenance violations |
| NYC Open Data DOB complaints | Department of Buildings complaints |
| NYC Open Data 311 complaints | Resident service complaints |
| Map tiles (used by Leaflet and MapLibre GL) | Base maps behind the heatmaps |
| [NYC API Portal](https://api-portal.nyc.gov/) Geoclient | Address suggestions and turning an address into a BIN |

**Terms:**
- **HPD** = NYC Department of Housing Preservation and Development
- **DOB** = NYC Department of Buildings
- **BIN** = Building Identification Number
- **311** = NYC's non-emergency service line

---

## Design Decisions

- **BIN as the building ID.** The BIN is passed in the URL so any page can load a building on its own.
- **Firestore as a cache.** City APIs can be slow. We save results so the same zip does not need to be fetched twice.
- **Per 1,000 homes, not raw counts.** Large zips have more violations just because they have more homes. Rates make comparisons fair.
- **Data-driven cut-offs.** Minimums are computed from the data so we do not choose numbers that favor certain areas.
- **Leaderboards built by a script.** Heavy math runs on a schedule, not while the user waits.

---

## Troubleshooting

| Problem | What to try |
|---------|-------------|
| No address suggestions appear | Check your internet connection and your `GEOCLIENT_API_KEY`. Geoclient may be rate limited. |
| Address does not turn into a BIN | Check your `GEOCLIENT_API_KEY` and that your Geoclient subscription is active. |
| Firebase errors on load | Check every `NEXT_PUBLIC_FIREBASE_*` value in `.env.local`, then restart the dev server. |
| Env changes do nothing | Stop and restart `npm run dev`. Next.js reads env files at start. |
| Leaderboards are empty or old | Run the refresh script and check Firestore rules and service account access. |
| Open Data requests fail | You may be rate limited. Add an `NYC_OPEN_DATA_APP_TOKEN`. |
| Zip code is rejected | Use a valid 5-digit NYC zip code. |

---

## Team and Roles

Nest Watch is a team project by Hunter College Computer Science students.

| Member | Focus |
|--------|-------|
| **Wei (Weijie Jiang)** | Backend architecture, search route handling, Geoclient integration, search page frontend, header and footer components, area stats and leaderboards |
| **Claudio Andre Hernandez Zavala** | Building detail retrieval, building image mapping, image carousel (frontend and backend), Nearby Buildings feature, bookmarking, comparison page |
| **Third teammate** *(add name)* | Firebase setup and authentication |

---

## Limitations and Future Work

- Data is only as fresh and complete as the city's open datasets.
- Not every building has images or a full record.
- Violation counts do not tell the whole story. Always visit a place and ask questions before you decide.
- Ideas for the future:
  - More heatmap layers (for example, by year or by complaint type)
  - Email alerts for new violations on bookmarked buildings
  - Permit history charts over time
  - Support for more data sources

---

## Acknowledgments

- NYC Open Data and the NYC API Portal (including Geoclient) for making this data public
- The Leaflet, MapLibre GL, and D3 communities for the mapping and visual tools
- Our Hunter College professor for guidance, including pushing us to use data-driven cut-offs

---

## License

This is a course project
