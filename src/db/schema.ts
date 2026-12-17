import { sqliteTable, text, integer, real } from 'drizzle-orm/sqlite-core';

export const categories = sqliteTable('categories', {
  id: text('id').primaryKey(),
  name: text('name').notNull().unique(),
  sortOrder: integer('sort_order').notNull().default(0),
  isDefault: integer('is_default', { mode: 'boolean' }).notNull().default(false),
});

export const genericIngredients = sqliteTable('generic_ingredients', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  defaultUnit: text('default_unit').notNull().default('g'),
  purchaseQty: real('purchase_qty').notNull(),
  purchaseUnit: text('purchase_unit').notNull(),
  purchasePrice: real('purchase_price').notNull(),
  brandNotes: text('brand_notes').notNull().default(''),
  densityGPerMl: real('density_g_per_ml'),
  gramsPerPiece: real('grams_per_piece'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const ingredientNutrition = sqliteTable('ingredient_nutrition', {
  ingredientId: text('ingredient_id')
    .primaryKey()
    .references(() => genericIngredients.id, { onDelete: 'cascade' }),
  kcalPer100g: real('kcal_per_100g').notNull(),
  proteinPer100g: real('protein_per_100g'),
  carbsPer100g: real('carbs_per_100g'),
  fatPer100g: real('fat_per_100g'),
  fiberPer100g: real('fiber_per_100g'),
  dataSource: text('data_source').notNull().default('Custom'),
  referenceQtyG: real('reference_qty_g').notNull().default(100),
  lastUpdated: text('last_updated').notNull(),
});

export const recipes = sqliteTable('recipes', {
  id: text('id').primaryKey(),
  name: text('name').notNull(),
  description: text('description').notNull().default(''),
  categoryId: text('category_id')
    .notNull()
    .references(() => categories.id),
  servings: integer('servings'),
  imageUri: text('image_uri'),
  scalingMode: text('scaling_mode').notNull().default('quick'),
  scalingFactor: real('scaling_factor').notNull().default(1),
  scalingRefItemId: text('scaling_ref_item_id'),
  scalingTargetQty: real('scaling_target_qty'),
  createdAt: text('created_at').notNull(),
  updatedAt: text('updated_at').notNull(),
});

export const recipeIngredients = sqliteTable('recipe_ingredients', {
  id: text('id').primaryKey(),
  recipeId: text('recipe_id')
    .notNull()
    .references(() => recipes.id, { onDelete: 'cascade' }),
  genericIngredientId: text('generic_ingredient_id')
    .notNull()
    .references(() => genericIngredients.id),
  sortOrder: integer('sort_order').notNull().default(0),
  originalQty: real('original_qty').notNull(),
  unit: text('unit').notNull(),
  pricingSource: text('pricing_source').notNull().default('generic'),
  customPurchaseQty: real('custom_purchase_qty'),
  customPurchaseUnit: text('custom_purchase_unit'),
  customPrice: real('custom_price'),
});

export const recipeInstructions = sqliteTable('recipe_instructions', {
  id: text('id').primaryKey(),
  recipeId: text('recipe_id')
    .notNull()
    .references(() => recipes.id, { onDelete: 'cascade' }),
  stepNumber: integer('step_number').notNull(),
  text: text('text').notNull(),
});

export const appSettings = sqliteTable('app_settings', {
  id: text('id').primaryKey(),
  currency: text('currency').notNull().default('Rs.'),
  decimalPrecision: integer('decimal_precision').notNull().default(2),
  showG: integer('show_g', { mode: 'boolean' }).notNull().default(true),
  showKg: integer('show_kg', { mode: 'boolean' }).notNull().default(false),
  showLb: integer('show_lb', { mode: 'boolean' }).notNull().default(false),
  showOz: integer('show_oz', { mode: 'boolean' }).notNull().default(false),
  preferredWeightUnit: text('preferred_weight_unit').notNull().default('g'),
  preferredVolumeUnit: text('preferred_volume_unit').notNull().default('ml'),
  showNutritionSource: integer('show_nutrition_source', { mode: 'boolean' }).notNull().default(true),
  warnMissingNutrition: integer('warn_missing_nutrition', { mode: 'boolean' }).notNull().default(true),
  autoCheckUpdates: integer('auto_check_updates', { mode: 'boolean' }).notNull().default(true),
  lastUpdateCheckAt: text('last_update_check_at'),
  updatedAt: text('updated_at').notNull(),
});

export const localSnapshots = sqliteTable('local_snapshots', {
  id: text('id').primaryKey(),
  createdAt: text('created_at').notNull(),
  reason: text('reason').notNull(),
  payloadJson: text('payload_json').notNull(),
});
