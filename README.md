<p align="center">
  <img src="./assets/icon.png" alt="Crumb & Scale App Icon" width="110" />
</p>

<h1 align="center">Crumb &amp; Scale</h1>

<p align="center">
  <strong>Offline-first Android Recipe Scaling, Cost &amp; Nutrition Calculator for Bakers and Cooks</strong>
</p>

<p align="center">
  <a href="https://github.com/AreebMughal/crumb-and-scale-releases/releases">Download APK Releases</a> &bull;
  <a href="#features">Features</a> &bull;
  <a href="#architecture">Architecture</a> &bull;
  <a href="#development">Development</a>
</p>

---

## Overview

**Crumb & Scale** is a lightweight, 100% offline Android application built with React Native, Expo, TypeScript, SQLite, and Drizzle ORM. It is designed around baking precision—keeping original recipe quantities immutable while recalculating scaled weights, multi-unit conversions, ingredient costs, and estimated nutritional profiles instantaneously on-device.

No cloud account, backend server, or internet connection is required.

---

## Screenshots

<p align="center">
  <img src="./docs/screenshots/app-showcase.png" alt="Crumb & Scale App Screens Preview" width="100%" />
</p>

---

## Features

- **Recipe Management**: Create, edit, duplicate, categorize, search, and delete recipes with ingredients, preparation steps, servings, and optional local photos.
- **Dual Scaling Engine**:
  - **Quick Scaling**: Presets (`1x`, `½x`, `¼x`, `¾x`, `⅛x`, `2x`, `3x`) and custom multipliers.
  - **Ingredient-Based Scaling**: Select any ingredient (e.g., *3 Eggs → 1 Egg* or *100g Flour → 500g*) to dynamically compute `Scaling Factor = Target Qty / Original Qty`.
  - Original saved quantities are never mutated or cumulatively rounded, and count units (e.g., `pcs`, `eggs`) retain fractional precision.
- **Configurable Weight & Unit Conversions**:
  - Independent display toggles for `g`, `kg`, `lb`, and `oz` (e.g., `125 g | 0.276 lb`) with adjustable decimal precision.
  - Exact conversion factors (`1 kg = 1,000 g`, `1 lb = 453.59237 g`, `1 oz = 28.349523125 g`, `1 tsp = 5 ml`, `1 tbsp = 15 ml`).
  - Volume-to-weight conversions require ingredient-specific density (`g/ml`) rather than universal assumptions.
- **Centralized Ingredient Database & Dual Pricing**:
  - Reusable ingredient catalog storing purchase quantity, purchase price, default unit, density, edible piece weight, and USDA FoodData Central macros per `100 g`.
  - **Generic vs. Custom Recipe Pricing**: Each recipe ingredient defaults to the centralized Generic DB price or can be overridden with a recipe-specific custom price without affecting other recipes.
- **Offline Nutrition Estimator**:
  - Estimates total and per-serving calories (`kcal`), protein, carbs, fat, and fiber from scaled ingredient weights.
  - Clearly highlights missing nutritional or density data rather than treating unknown values as zero.
- **Encrypted Backups & Portable `.recipe` Sharing**:
  - **Full Database Backup (`.bakescale.enc`)**: Password-protected with **Argon2id** (`@noble/hashes`) + **AES-256-GCM** (`@noble/ciphers`) with unique random salts/nonces and authenticated metadata (AAD). Supports safe **Merge** or **Replace** (with an automatic pre-restore local recovery snapshot).
  - **Individual Recipe Sharing (`.recipe` & PDF)**: Share portable JSON `.recipe` files or printable scaled PDF sheets via Android's native share sheet.

---

## Architecture

```text
src/
├── db/
│   ├── schema.ts              # Normalized Drizzle ORM SQLite schema
│   ├── migrations.ts          # PRAGMA user_version migrations & seeding
│   ├── seed.ts                # Starter categories, USDA ingredients & Almond Cake
│   └── repository.ts          # Transactional CRUD, merge/replace & .recipe import
├── engines/
│   ├── scaling.ts             # Immutable quick & ingredient-based scaling
│   ├── units.ts               # Weight/volume conversions & multi-unit display
│   ├── costing.ts             # Generic & recipe-specific custom costing
│   ├── nutrition.ts           # Scaled USDA macro estimation & missing-data flags
│   ├── backup.ts              # Argon2id + AES-256-GCM encrypted backup engine
│   └── recipePortability.ts   # Versioned .recipe Zod schema & printable HTML
├── services/
│   └── nativeIO.ts            # Expo FileSystem, DocumentPicker, Sharing, Print, Crypto
├── store/
│   └── useAppStore.ts         # Reactive Zustand state backed by SQLite
├── screens/                   # Recipes, RecipeDetail, RecipeEditor, Ingredients, Settings
└── components/                # PriceOverrideSheet, BackupSheets, RecipeImportSheet
```

---

## Development

### Prerequisites
- Node.js 20+ (tested on Node v24)
- Android Studio / Android SDK & JDK 17 (for native Android builds)

### Setup & Verification

```bash
npm install
npm run typecheck
npm test
```

### Run or Build on Android

```bash
npx expo prebuild --platform android
npm run android
```

> **Windows Build Note:** This project includes [`plugins/withWindowsCmakePathFix.js`](./plugins/withWindowsCmakePathFix.js), which sets `-DCMAKE_OBJECT_PATH_MAX=240` so CMake/Ninja codegen object paths remain under Windows' 260-character `MAX_PATH` limit.

---

## Releases

Prebuilt Android APK installers and release notes are published in the dedicated releases repository:
**[github.com/AreebMughal/crumb-and-scale-releases](https://github.com/AreebMughal/crumb-and-scale-releases/releases)**

---

## License

Licensed under the [MIT License](./LICENSE).
