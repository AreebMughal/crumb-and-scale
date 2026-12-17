import type { SQLiteDatabase } from 'expo-sqlite';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, SEED_INGREDIENTS, SEED_RECIPES } from './seed';

const CURRENT_SCHEMA_VERSION = 2;

const SCHEMA_SQL_V1 = `
PRAGMA foreign_keys = ON;

CREATE TABLE IF NOT EXISTS categories (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL UNIQUE,
  sort_order INTEGER NOT NULL DEFAULT 0,
  is_default INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE IF NOT EXISTS generic_ingredients (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  default_unit TEXT NOT NULL DEFAULT 'g',
  purchase_qty REAL NOT NULL,
  purchase_unit TEXT NOT NULL,
  purchase_price REAL NOT NULL,
  brand_notes TEXT NOT NULL DEFAULT '',
  density_g_per_ml REAL,
  grams_per_piece REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS ingredient_nutrition (
  ingredient_id TEXT PRIMARY KEY NOT NULL REFERENCES generic_ingredients(id) ON DELETE CASCADE,
  kcal_per_100g REAL NOT NULL,
  protein_per_100g REAL,
  carbs_per_100g REAL,
  fat_per_100g REAL,
  fiber_per_100g REAL,
  data_source TEXT NOT NULL DEFAULT 'Custom',
  reference_qty_g REAL NOT NULL DEFAULT 100,
  last_updated TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recipes (
  id TEXT PRIMARY KEY NOT NULL,
  name TEXT NOT NULL,
  description TEXT NOT NULL DEFAULT '',
  category_id TEXT NOT NULL REFERENCES categories(id),
  servings INTEGER,
  image_uri TEXT,
  scaling_mode TEXT NOT NULL DEFAULT 'quick',
  scaling_factor REAL NOT NULL DEFAULT 1,
  scaling_ref_item_id TEXT,
  scaling_target_qty REAL,
  created_at TEXT NOT NULL,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS recipe_ingredients (
  id TEXT PRIMARY KEY NOT NULL,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  generic_ingredient_id TEXT NOT NULL REFERENCES generic_ingredients(id),
  sort_order INTEGER NOT NULL DEFAULT 0,
  original_qty REAL NOT NULL,
  unit TEXT NOT NULL,
  pricing_source TEXT NOT NULL DEFAULT 'generic',
  custom_purchase_qty REAL,
  custom_purchase_unit TEXT,
  custom_price REAL
);

CREATE TABLE IF NOT EXISTS recipe_instructions (
  id TEXT PRIMARY KEY NOT NULL,
  recipe_id TEXT NOT NULL REFERENCES recipes(id) ON DELETE CASCADE,
  step_number INTEGER NOT NULL,
  text TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS app_settings (
  id TEXT PRIMARY KEY NOT NULL,
  currency TEXT NOT NULL DEFAULT 'Rs.',
  decimal_precision INTEGER NOT NULL DEFAULT 2,
  show_g INTEGER NOT NULL DEFAULT 1,
  show_kg INTEGER NOT NULL DEFAULT 0,
  show_lb INTEGER NOT NULL DEFAULT 0,
  show_oz INTEGER NOT NULL DEFAULT 0,
  preferred_weight_unit TEXT NOT NULL DEFAULT 'g',
  preferred_volume_unit TEXT NOT NULL DEFAULT 'ml',
  show_nutrition_source INTEGER NOT NULL DEFAULT 1,
  warn_missing_nutrition INTEGER NOT NULL DEFAULT 1,
  auto_check_updates INTEGER NOT NULL DEFAULT 1,
  last_update_check_at TEXT,
  updated_at TEXT NOT NULL
);

CREATE TABLE IF NOT EXISTS local_snapshots (
  id TEXT PRIMARY KEY NOT NULL,
  created_at TEXT NOT NULL,
  reason TEXT NOT NULL,
  payload_json TEXT NOT NULL
);

CREATE INDEX IF NOT EXISTS idx_recipes_category ON recipes(category_id);
CREATE INDEX IF NOT EXISTS idx_ri_recipe ON recipe_ingredients(recipe_id);
CREATE INDEX IF NOT EXISTS idx_ri_ing ON recipe_ingredients(generic_ingredient_id);
CREATE INDEX IF NOT EXISTS idx_steps_recipe ON recipe_instructions(recipe_id);
`;

export async function runMigrationsAndSeed(db: SQLiteDatabase): Promise<void> {
  await db.execAsync('PRAGMA foreign_keys = ON;');
  const row = await db.getFirstAsync<{ user_version: number }>('PRAGMA user_version;');
  const currentVersion = row?.user_version ?? 0;

  if (currentVersion < 1) {
    await db.execAsync(SCHEMA_SQL_V1);
    await db.execAsync('PRAGMA user_version = 1;');
  }

  if (currentVersion < 2) {
    const cols = await db.getAllAsync<{ name: string }>('PRAGMA table_info(app_settings);');
    const colNames = new Set(cols.map((c) => c.name));
    if (!colNames.has('auto_check_updates')) {
      await db.execAsync(
        'ALTER TABLE app_settings ADD COLUMN auto_check_updates INTEGER NOT NULL DEFAULT 1;'
      );
    }
    if (!colNames.has('last_update_check_at')) {
      await db.execAsync('ALTER TABLE app_settings ADD COLUMN last_update_check_at TEXT;');
    }
    await db.execAsync(`PRAGMA user_version = ${CURRENT_SCHEMA_VERSION};`);
  }

  // Seed default data only when categories table is empty (fresh install)
  const catCount = await db.getFirstAsync<{ cnt: number }>('SELECT COUNT(*) AS cnt FROM categories;');
  if ((catCount?.cnt ?? 0) === 0) {
    await seedInitialDatabase(db);
  }
}

export async function seedInitialDatabase(db: SQLiteDatabase): Promise<void> {
  const now = new Date().toISOString();
  await db.withTransactionAsync(async () => {
    for (const cat of DEFAULT_CATEGORIES) {
      await db.runAsync(
        'INSERT OR IGNORE INTO categories (id, name, sort_order, is_default) VALUES (?, ?, ?, ?);',
        [cat.id, cat.name, cat.sortOrder, cat.isDefault ? 1 : 0]
      );
    }

    await db.runAsync(
      `INSERT OR IGNORE INTO app_settings (
        id, currency, decimal_precision, show_g, show_kg, show_lb, show_oz,
        preferred_weight_unit, preferred_volume_unit, show_nutrition_source, warn_missing_nutrition,
        auto_check_updates, last_update_check_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
      [
        'singleton',
        DEFAULT_SETTINGS.currency,
        DEFAULT_SETTINGS.decimalPrecision,
        DEFAULT_SETTINGS.weightDisplay.g ? 1 : 0,
        DEFAULT_SETTINGS.weightDisplay.kg ? 1 : 0,
        DEFAULT_SETTINGS.weightDisplay.lb ? 1 : 0,
        DEFAULT_SETTINGS.weightDisplay.oz ? 1 : 0,
        DEFAULT_SETTINGS.preferredWeightUnit,
        DEFAULT_SETTINGS.preferredVolumeUnit,
        DEFAULT_SETTINGS.showNutritionSource ? 1 : 0,
        DEFAULT_SETTINGS.warnMissingNutrition ? 1 : 0,
        DEFAULT_SETTINGS.autoCheckUpdates ? 1 : 0,
        DEFAULT_SETTINGS.lastUpdateCheckAt,
        now,
      ]
    );

    for (const ing of SEED_INGREDIENTS) {
      await db.runAsync(
        `INSERT OR IGNORE INTO generic_ingredients (
          id, name, default_unit, purchase_qty, purchase_unit, purchase_price,
          brand_notes, density_g_per_ml, grams_per_piece, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          ing.id,
          ing.name,
          ing.defaultUnit,
          ing.purchaseQty,
          ing.purchaseUnit,
          ing.purchasePrice,
          ing.brandNotes,
          ing.densityGPerMl,
          ing.gramsPerPiece,
          ing.createdAt,
          ing.updatedAt,
        ]
      );

      if (ing.nutrition) {
        await db.runAsync(
          `INSERT OR IGNORE INTO ingredient_nutrition (
            ingredient_id, kcal_per_100g, protein_per_100g, carbs_per_100g,
            fat_per_100g, fiber_per_100g, data_source, reference_qty_g, last_updated
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            ing.id,
            ing.nutrition.kcalPer100g,
            ing.nutrition.proteinPer100g,
            ing.nutrition.carbsPer100g,
            ing.nutrition.fatPer100g,
            ing.nutrition.fiberPer100g,
            ing.nutrition.dataSource,
            ing.nutrition.referenceQtyG,
            ing.nutrition.lastUpdated,
          ]
        );
      }
    }

    for (const rec of SEED_RECIPES) {
      await db.runAsync(
        `INSERT OR IGNORE INTO recipes (
          id, name, description, category_id, servings, image_uri,
          scaling_mode, scaling_factor, scaling_ref_item_id, scaling_target_qty, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          rec.id,
          rec.name,
          rec.description,
          rec.categoryId,
          rec.servings,
          rec.imageUri,
          rec.scaling.mode,
          rec.scaling.quickMultiplier,
          rec.scaling.referenceItemId,
          rec.scaling.targetQuantity,
          rec.createdAt,
          rec.updatedAt,
        ]
      );

      for (const item of rec.items) {
        await db.runAsync(
          `INSERT OR IGNORE INTO recipe_ingredients (
            id, recipe_id, generic_ingredient_id, sort_order, original_qty,
            unit, pricing_source, custom_purchase_qty, custom_purchase_unit, custom_price
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            item.id,
            rec.id,
            item.genericIngredientId,
            item.sortOrder,
            item.originalQty,
            item.unit,
            item.pricingSource,
            item.customPurchaseQty,
            item.customPurchaseUnit,
            item.customPrice,
          ]
        );
      }

      for (const step of rec.instructions) {
        await db.runAsync(
          'INSERT OR IGNORE INTO recipe_instructions (id, recipe_id, step_number, text) VALUES (?, ?, ?, ?);',
          [step.id, rec.id, step.stepNumber, step.text]
        );
      }
    }
  });
}
