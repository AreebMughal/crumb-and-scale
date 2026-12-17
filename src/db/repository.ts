import type { SQLiteDatabase } from 'expo-sqlite';
import {
  AppSettings,
  Category,
  GenericIngredient,
  LocalSnapshot,
  MeasurementUnit,
  PricingSource,
  Recipe,
  RecipeIngredient,
  RecipeInstruction,
  ScalingConfig,
} from '../types/domain';
import { DatabaseBackupPayload } from '../engines/backup';
import { RecipeImportPreview } from '../engines/recipePortability';
import { DEFAULT_SETTINGS } from './seed';
import { createId } from '../utils/id';

export interface LoadedDatabaseState {
  categories: Category[];
  ingredients: GenericIngredient[];
  recipes: Recipe[];
  settings: AppSettings;
  snapshots: LocalSnapshot[];
}

interface CategoryRow {
  id: string;
  name: string;
  sort_order: number;
  is_default: number;
}

interface IngredientRow {
  id: string;
  name: string;
  default_unit: string;
  purchase_qty: number;
  purchase_unit: string;
  purchase_price: number;
  brand_notes: string;
  density_g_per_ml: number | null;
  grams_per_piece: number | null;
  created_at: string;
  updated_at: string;
  kcal_per_100g: number | null;
  protein_per_100g: number | null;
  carbs_per_100g: number | null;
  fat_per_100g: number | null;
  fiber_per_100g: number | null;
  data_source: string | null;
  reference_qty_g: number | null;
  last_updated: string | null;
}

interface RecipeRow {
  id: string;
  name: string;
  description: string;
  category_id: string;
  servings: number | null;
  image_uri: string | null;
  scaling_mode: string;
  scaling_factor: number;
  scaling_ref_item_id: string | null;
  scaling_target_qty: number | null;
  created_at: string;
  updated_at: string;
}

interface RecipeItemRow {
  id: string;
  recipe_id: string;
  generic_ingredient_id: string;
  sort_order: number;
  original_qty: number;
  unit: string;
  pricing_source: string;
  custom_purchase_qty: number | null;
  custom_purchase_unit: string | null;
  custom_price: number | null;
}

interface RecipeStepRow {
  id: string;
  recipe_id: string;
  step_number: number;
  text: string;
}

interface SettingsRow {
  currency: string;
  decimal_precision: number;
  show_g: number;
  show_kg: number;
  show_lb: number;
  show_oz: number;
  preferred_weight_unit: string;
  preferred_volume_unit: string;
  show_nutrition_source: number;
  warn_missing_nutrition: number;
  auto_check_updates: number;
  last_update_check_at: string | null;
}

export async function loadAllDatabaseState(db: SQLiteDatabase): Promise<LoadedDatabaseState> {
  const catRows = await db.getAllAsync<CategoryRow>(
    'SELECT id, name, sort_order, is_default FROM categories ORDER BY sort_order ASC, name ASC;'
  );
  const categories: Category[] = catRows.map((c) => ({
    id: c.id,
    name: c.name,
    sortOrder: c.sort_order,
    isDefault: c.is_default === 1,
  }));

  const ingRows = await db.getAllAsync<IngredientRow>(
    `SELECT g.*, n.kcal_per_100g, n.protein_per_100g, n.carbs_per_100g,
            n.fat_per_100g, n.fiber_per_100g, n.data_source, n.reference_qty_g, n.last_updated
     FROM generic_ingredients g
     LEFT JOIN ingredient_nutrition n ON n.ingredient_id = g.id
     ORDER BY g.name COLLATE NOCASE ASC;`
  );
  const ingredients: GenericIngredient[] = ingRows.map((r) => ({
    id: r.id,
    name: r.name,
    defaultUnit: r.default_unit as MeasurementUnit,
    purchaseQty: r.purchase_qty,
    purchaseUnit: r.purchase_unit as MeasurementUnit,
    purchasePrice: r.purchase_price,
    brandNotes: r.brand_notes,
    densityGPerMl: r.density_g_per_ml,
    gramsPerPiece: r.grams_per_piece,
    nutrition:
      r.kcal_per_100g !== null
        ? {
            kcalPer100g: r.kcal_per_100g,
            proteinPer100g: r.protein_per_100g,
            carbsPer100g: r.carbs_per_100g,
            fatPer100g: r.fat_per_100g,
            fiberPer100g: r.fiber_per_100g,
            dataSource: r.data_source ?? 'Custom',
            referenceQtyG: r.reference_qty_g ?? 100,
            lastUpdated: r.last_updated ?? r.updated_at,
          }
        : null,
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const recipeRows = await db.getAllAsync<RecipeRow>(
    'SELECT * FROM recipes ORDER BY updated_at DESC;'
  );
  const itemRows = await db.getAllAsync<RecipeItemRow>(
    'SELECT * FROM recipe_ingredients ORDER BY sort_order ASC;'
  );
  const stepRows = await db.getAllAsync<RecipeStepRow>(
    'SELECT * FROM recipe_instructions ORDER BY step_number ASC;'
  );

  const itemsByRecipe = new Map<string, RecipeIngredient[]>();
  for (const row of itemRows) {
    const list = itemsByRecipe.get(row.recipe_id) ?? [];
    list.push({
      id: row.id,
      recipeId: row.recipe_id,
      genericIngredientId: row.generic_ingredient_id,
      sortOrder: row.sort_order,
      originalQty: row.original_qty,
      unit: row.unit as MeasurementUnit,
      pricingSource: (row.pricing_source as PricingSource) || 'generic',
      customPurchaseQty: row.custom_purchase_qty,
      customPurchaseUnit: row.custom_purchase_unit as MeasurementUnit | null,
      customPrice: row.custom_price,
    });
    itemsByRecipe.set(row.recipe_id, list);
  }

  const stepsByRecipe = new Map<string, RecipeInstruction[]>();
  for (const row of stepRows) {
    const list = stepsByRecipe.get(row.recipe_id) ?? [];
    list.push({
      id: row.id,
      recipeId: row.recipe_id,
      stepNumber: row.step_number,
      text: row.text,
    });
    stepsByRecipe.set(row.recipe_id, list);
  }

  const recipes: Recipe[] = recipeRows.map((r) => ({
    id: r.id,
    name: r.name,
    description: r.description,
    categoryId: r.category_id,
    servings: r.servings,
    imageUri: r.image_uri,
    scaling: {
      mode: r.scaling_mode === 'ingredient' ? 'ingredient' : 'quick',
      quickMultiplier: r.scaling_factor || 1,
      referenceItemId: r.scaling_ref_item_id,
      targetQuantity: r.scaling_target_qty,
    },
    items: itemsByRecipe.get(r.id) ?? [],
    instructions: stepsByRecipe.get(r.id) ?? [],
    createdAt: r.created_at,
    updatedAt: r.updated_at,
  }));

  const sRow = await db.getFirstAsync<SettingsRow>(
    'SELECT * FROM app_settings WHERE id = ?;',
    ['singleton']
  );
  const settings: AppSettings = sRow
    ? {
        currency: sRow.currency,
        decimalPrecision: sRow.decimal_precision,
        weightDisplay: {
          g: sRow.show_g === 1,
          kg: sRow.show_kg === 1,
          lb: sRow.show_lb === 1,
          oz: sRow.show_oz === 1,
        },
        preferredWeightUnit: (sRow.preferred_weight_unit as AppSettings['preferredWeightUnit']) || 'g',
        preferredVolumeUnit: (sRow.preferred_volume_unit as AppSettings['preferredVolumeUnit']) || 'ml',
        showNutritionSource: sRow.show_nutrition_source === 1,
        warnMissingNutrition: sRow.warn_missing_nutrition === 1,
        autoCheckUpdates: sRow.auto_check_updates !== 0,
        lastUpdateCheckAt: sRow.last_update_check_at ?? null,
      }
    : DEFAULT_SETTINGS;

  const snapRows = await db.getAllAsync<{
    id: string;
    created_at: string;
    reason: string;
    payload_json: string;
  }>('SELECT id, created_at, reason, payload_json FROM local_snapshots ORDER BY created_at DESC LIMIT 5;');
  const snapshots: LocalSnapshot[] = snapRows.map((s) => ({
    id: s.id,
    createdAt: s.created_at,
    reason: s.reason,
    payloadJson: s.payload_json,
  }));

  return { categories, ingredients, recipes, settings, snapshots };
}

export async function upsertGenericIngredient(
  db: SQLiteDatabase,
  ingredient: GenericIngredient
): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO generic_ingredients (
        id, name, default_unit, purchase_qty, purchase_unit, purchase_price,
        brand_notes, density_g_per_ml, grams_per_piece, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        default_unit = excluded.default_unit,
        purchase_qty = excluded.purchase_qty,
        purchase_unit = excluded.purchase_unit,
        purchase_price = excluded.purchase_price,
        brand_notes = excluded.brand_notes,
        density_g_per_ml = excluded.density_g_per_ml,
        grams_per_piece = excluded.grams_per_piece,
        updated_at = excluded.updated_at;`,
      [
        ingredient.id,
        ingredient.name,
        ingredient.defaultUnit,
        ingredient.purchaseQty,
        ingredient.purchaseUnit,
        ingredient.purchasePrice,
        ingredient.brandNotes,
        ingredient.densityGPerMl,
        ingredient.gramsPerPiece,
        ingredient.createdAt,
        ingredient.updatedAt,
      ]
    );

    if (ingredient.nutrition) {
      await db.runAsync(
        `INSERT INTO ingredient_nutrition (
          ingredient_id, kcal_per_100g, protein_per_100g, carbs_per_100g,
          fat_per_100g, fiber_per_100g, data_source, reference_qty_g, last_updated
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?)
        ON CONFLICT(ingredient_id) DO UPDATE SET
          kcal_per_100g = excluded.kcal_per_100g,
          protein_per_100g = excluded.protein_per_100g,
          carbs_per_100g = excluded.carbs_per_100g,
          fat_per_100g = excluded.fat_per_100g,
          fiber_per_100g = excluded.fiber_per_100g,
          data_source = excluded.data_source,
          reference_qty_g = excluded.reference_qty_g,
          last_updated = excluded.last_updated;`,
        [
          ingredient.id,
          ingredient.nutrition.kcalPer100g,
          ingredient.nutrition.proteinPer100g,
          ingredient.nutrition.carbsPer100g,
          ingredient.nutrition.fatPer100g,
          ingredient.nutrition.fiberPer100g,
          ingredient.nutrition.dataSource,
          ingredient.nutrition.referenceQtyG,
          ingredient.nutrition.lastUpdated,
        ]
      );
    } else {
      await db.runAsync('DELETE FROM ingredient_nutrition WHERE ingredient_id = ?;', [ingredient.id]);
    }
  });
}

export async function deleteGenericIngredientById(
  db: SQLiteDatabase,
  ingredientId: string
): Promise<{ deleted: boolean; reason?: string }> {
  const usage = await db.getFirstAsync<{ cnt: number }>(
    'SELECT COUNT(*) AS cnt FROM recipe_ingredients WHERE generic_ingredient_id = ?;',
    [ingredientId]
  );
  if ((usage?.cnt ?? 0) > 0) {
    return {
      deleted: false,
      reason: `This ingredient is used in ${usage?.cnt} recipe item(s). Remove it from those recipes first.`,
    };
  }
  await db.runAsync('DELETE FROM generic_ingredients WHERE id = ?;', [ingredientId]);
  return { deleted: true };
}

export async function saveRecipeFull(db: SQLiteDatabase, recipe: Recipe): Promise<void> {
  await db.withTransactionAsync(async () => {
    await db.runAsync(
      `INSERT INTO recipes (
        id, name, description, category_id, servings, image_uri,
        scaling_mode, scaling_factor, scaling_ref_item_id, scaling_target_qty, created_at, updated_at
      ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?)
      ON CONFLICT(id) DO UPDATE SET
        name = excluded.name,
        description = excluded.description,
        category_id = excluded.category_id,
        servings = excluded.servings,
        image_uri = excluded.image_uri,
        scaling_mode = excluded.scaling_mode,
        scaling_factor = excluded.scaling_factor,
        scaling_ref_item_id = excluded.scaling_ref_item_id,
        scaling_target_qty = excluded.scaling_target_qty,
        updated_at = excluded.updated_at;`,
      [
        recipe.id,
        recipe.name,
        recipe.description,
        recipe.categoryId,
        recipe.servings,
        recipe.imageUri,
        recipe.scaling.mode,
        recipe.scaling.quickMultiplier,
        recipe.scaling.referenceItemId,
        recipe.scaling.targetQuantity,
        recipe.createdAt,
        recipe.updatedAt,
      ]
    );

    await db.runAsync('DELETE FROM recipe_ingredients WHERE recipe_id = ?;', [recipe.id]);
    for (let i = 0; i < recipe.items.length; i++) {
      const item = recipe.items[i];
      await db.runAsync(
        `INSERT INTO recipe_ingredients (
          id, recipe_id, generic_ingredient_id, sort_order, original_qty,
          unit, pricing_source, custom_purchase_qty, custom_purchase_unit, custom_price
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          item.id,
          recipe.id,
          item.genericIngredientId,
          i + 1,
          item.originalQty,
          item.unit,
          item.pricingSource,
          item.customPurchaseQty,
          item.customPurchaseUnit,
          item.customPrice,
        ]
      );
    }

    await db.runAsync('DELETE FROM recipe_instructions WHERE recipe_id = ?;', [recipe.id]);
    for (let i = 0; i < recipe.instructions.length; i++) {
      const step = recipe.instructions[i];
      await db.runAsync(
        'INSERT INTO recipe_instructions (id, recipe_id, step_number, text) VALUES (?, ?, ?, ?);',
        [step.id, recipe.id, i + 1, step.text]
      );
    }
  });
}

export async function updateRecipeScalingConfig(
  db: SQLiteDatabase,
  recipeId: string,
  scaling: ScalingConfig
): Promise<void> {
  await db.runAsync(
    `UPDATE recipes
     SET scaling_mode = ?, scaling_factor = ?, scaling_ref_item_id = ?, scaling_target_qty = ?, updated_at = ?
     WHERE id = ?;`,
    [
      scaling.mode,
      scaling.quickMultiplier,
      scaling.referenceItemId,
      scaling.targetQuantity,
      new Date().toISOString(),
      recipeId,
    ]
  );
}

export async function updateRecipeItemPricing(
  db: SQLiteDatabase,
  item: Pick<
    RecipeIngredient,
    'id' | 'pricingSource' | 'customPurchaseQty' | 'customPurchaseUnit' | 'customPrice'
  >
): Promise<void> {
  await db.runAsync(
    `UPDATE recipe_ingredients
     SET pricing_source = ?, custom_purchase_qty = ?, custom_purchase_unit = ?, custom_price = ?
     WHERE id = ?;`,
    [
      item.pricingSource,
      item.customPurchaseQty,
      item.customPurchaseUnit,
      item.customPrice,
      item.id,
    ]
  );
}

export async function deleteRecipeById(db: SQLiteDatabase, recipeId: string): Promise<void> {
  await db.runAsync('DELETE FROM recipes WHERE id = ?;', [recipeId]);
}

export async function saveAppSettings(db: SQLiteDatabase, settings: AppSettings): Promise<void> {
  await db.runAsync(
    `UPDATE app_settings
     SET currency = ?, decimal_precision = ?, show_g = ?, show_kg = ?, show_lb = ?, show_oz = ?,
         preferred_weight_unit = ?, preferred_volume_unit = ?,
         show_nutrition_source = ?, warn_missing_nutrition = ?,
         auto_check_updates = ?, last_update_check_at = ?, updated_at = ?
     WHERE id = ?;`,
    [
      settings.currency,
      settings.decimalPrecision,
      settings.weightDisplay.g ? 1 : 0,
      settings.weightDisplay.kg ? 1 : 0,
      settings.weightDisplay.lb ? 1 : 0,
      settings.weightDisplay.oz ? 1 : 0,
      settings.preferredWeightUnit,
      settings.preferredVolumeUnit,
      settings.showNutritionSource ? 1 : 0,
      settings.warnMissingNutrition ? 1 : 0,
      settings.autoCheckUpdates ? 1 : 0,
      settings.lastUpdateCheckAt,
      new Date().toISOString(),
      'singleton',
    ]
  );
}

export async function addCustomCategory(db: SQLiteDatabase, name: string): Promise<Category> {
  const clean = name.trim();
  const cat: Category = {
    id: createId('cat'),
    name: clean,
    sortOrder: 99,
    isDefault: false,
  };
  await db.runAsync(
    'INSERT INTO categories (id, name, sort_order, is_default) VALUES (?, ?, ?, ?);',
    [cat.id, cat.name, cat.sortOrder, 0]
  );
  return cat;
}

export async function commitPortableRecipeImport(
  db: SQLiteDatabase,
  preview: RecipeImportPreview,
  options: {
    recipeName: string;
    categoryId: string;
    createMissingIngredients: boolean;
  }
): Promise<Recipe> {
  const now = new Date().toISOString();
  const refIdToLocalId = new Map<string, string>();

  await db.withTransactionAsync(async () => {
    for (const match of preview.ingredientMatches) {
      if (match.matchedExisting) {
        refIdToLocalId.set(match.snapshot.id, match.matchedExisting.id);
      } else if (options.createMissingIngredients) {
        const newIngId = createId('ing');
        refIdToLocalId.set(match.snapshot.id, newIngId);
        await db.runAsync(
          `INSERT INTO generic_ingredients (
            id, name, default_unit, purchase_qty, purchase_unit, purchase_price,
            brand_notes, density_g_per_ml, grams_per_piece, created_at, updated_at
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            newIngId,
            match.snapshot.name,
            match.snapshot.defaultUnit,
            match.snapshot.purchaseQty,
            match.snapshot.purchaseUnit,
            match.snapshot.purchasePrice,
            match.snapshot.brandNotes,
            match.snapshot.densityGPerMl,
            match.snapshot.gramsPerPiece,
            now,
            now,
          ]
        );

        if (match.snapshot.nutrition) {
          await db.runAsync(
            `INSERT INTO ingredient_nutrition (
              ingredient_id, kcal_per_100g, protein_per_100g, carbs_per_100g,
              fat_per_100g, fiber_per_100g, data_source, reference_qty_g, last_updated
            ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?);`,
            [
              newIngId,
              match.snapshot.nutrition.kcalPer100g,
              match.snapshot.nutrition.proteinPer100g,
              match.snapshot.nutrition.carbsPer100g,
              match.snapshot.nutrition.fatPer100g,
              match.snapshot.nutrition.fiberPer100g,
              match.snapshot.nutrition.dataSource,
              match.snapshot.nutrition.referenceQtyG,
              match.snapshot.nutrition.lastUpdated,
            ]
          );
        }
      }
    }
  });

  const recipeId = createId('rec');
  const items: RecipeIngredient[] = [];
  for (const item of preview.file.recipe.items) {
    const localIngId = refIdToLocalId.get(item.ingredientRefId);
    if (!localIngId) {
      throw new Error('Missing ingredient creation was declined for a required recipe ingredient.');
    }
    items.push({
      id: createId('ri'),
      recipeId,
      genericIngredientId: localIngId,
      sortOrder: item.sortOrder,
      originalQty: item.originalQty,
      unit: item.unit,
      pricingSource: item.pricingSource,
      customPurchaseQty: item.customPurchaseQty,
      customPurchaseUnit: item.customPurchaseUnit,
      customPrice: item.customPrice,
    });
  }

  let refItemId: string | null = null;
  if (preview.file.recipe.scaling.referenceItemSortOrder !== null) {
    const matched = items.find(
      (i) => i.sortOrder === preview.file.recipe.scaling.referenceItemSortOrder
    );
    refItemId = matched?.id ?? null;
  }

  const instructions: RecipeInstruction[] = preview.file.recipe.instructions.map((s) => ({
    id: createId('st'),
    recipeId,
    stepNumber: s.stepNumber,
    text: s.text,
  }));

  const newRecipe: Recipe = {
    id: recipeId,
    name: options.recipeName.trim() || preview.suggestedName,
    description: preview.file.recipe.description,
    categoryId: options.categoryId,
    servings: preview.file.recipe.servings,
    imageUri: null,
    scaling: {
      mode: preview.file.recipe.scaling.mode,
      quickMultiplier: preview.file.recipe.scaling.quickMultiplier,
      referenceItemId: refItemId,
      targetQuantity: preview.file.recipe.scaling.targetQuantity,
    },
    items,
    instructions,
    createdAt: now,
    updatedAt: now,
  };

  await saveRecipeFull(db, newRecipe);
  return newRecipe;
}

export async function createLocalSnapshot(
  db: SQLiteDatabase,
  reason: string,
  payload: DatabaseBackupPayload
): Promise<void> {
  await db.runAsync(
    'INSERT INTO local_snapshots (id, created_at, reason, payload_json) VALUES (?, ?, ?, ?);',
    [createId('snap'), new Date().toISOString(), reason, JSON.stringify(payload)]
  );
}

export async function restoreDatabaseFromBackup(
  db: SQLiteDatabase,
  payload: DatabaseBackupPayload,
  mode: 'merge' | 'replace',
  currentSnapshotPayload: DatabaseBackupPayload
): Promise<void> {
  if (mode === 'replace') {
    await createLocalSnapshot(db, 'Pre-restore automatic backup', currentSnapshotPayload);
  }

  await db.withTransactionAsync(async () => {
    if (mode === 'replace') {
      await db.runAsync('DELETE FROM recipe_instructions;');
      await db.runAsync('DELETE FROM recipe_ingredients;');
      await db.runAsync('DELETE FROM recipes;');
      await db.runAsync('DELETE FROM ingredient_nutrition;');
      await db.runAsync('DELETE FROM generic_ingredients;');
      await db.runAsync('DELETE FROM categories;');
    }

    // Load existing names/ids for safe merge deduplication
    const existingCats = await db.getAllAsync<{ id: string; name: string }>(
      'SELECT id, name FROM categories;'
    );
    const catByLowerName = new Map(existingCats.map((c) => [c.name.toLowerCase(), c.id]));
    const catIdMap = new Map<string, string>();

    for (const cat of payload.categories) {
      const existingId = catByLowerName.get(cat.name.toLowerCase());
      if (existingId && mode === 'merge') {
        catIdMap.set(cat.id, existingId);
      } else {
        await db.runAsync(
          'INSERT OR REPLACE INTO categories (id, name, sort_order, is_default) VALUES (?, ?, ?, ?);',
          [cat.id, cat.name, cat.sortOrder, cat.isDefault ? 1 : 0]
        );
        catIdMap.set(cat.id, cat.id);
      }
    }

    const existingIngs = await db.getAllAsync<{ id: string; name: string }>(
      'SELECT id, name FROM generic_ingredients;'
    );
    const ingByLowerName = new Map(existingIngs.map((i) => [i.name.toLowerCase(), i.id]));
    const ingIdMap = new Map<string, string>();

    for (const ing of payload.genericIngredients) {
      const existingId = ingByLowerName.get(ing.name.toLowerCase());
      if (existingId && mode === 'merge') {
        ingIdMap.set(ing.id, existingId);
        continue;
      }

      await db.runAsync(
        `INSERT OR REPLACE INTO generic_ingredients (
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
          `INSERT OR REPLACE INTO ingredient_nutrition (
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
      ingIdMap.set(ing.id, ing.id);
    }

    const existingRecipes = await db.getAllAsync<{ id: string; name: string }>(
      'SELECT id, name FROM recipes;'
    );
    const existingRecipeIds = new Set(existingRecipes.map((r) => r.id));
    const existingRecipeNames = new Set(existingRecipes.map((r) => r.name.toLowerCase()));

    for (const rec of payload.recipes) {
      let targetRecId = rec.id;
      let targetName = rec.name;

      if (mode === 'merge') {
        if (existingRecipeIds.has(targetRecId)) {
          targetRecId = createId('rec');
        }
        if (existingRecipeNames.has(targetName.toLowerCase())) {
          let counter = 2;
          while (existingRecipeNames.has(`${rec.name} (${counter})`.toLowerCase())) {
            counter += 1;
          }
          targetName = `${rec.name} (${counter})`;
        }
        existingRecipeIds.add(targetRecId);
        existingRecipeNames.add(targetName.toLowerCase());
      }

      const mappedCatId = catIdMap.get(rec.categoryId) ?? rec.categoryId;
      const itemIdMap = new Map<string, string>();
      const preparedItems = rec.items.map((item) => {
        const newItemId = mode === 'merge' ? createId('ri') : item.id;
        itemIdMap.set(item.id, newItemId);
        return {
          ...item,
          id: newItemId,
          recipeId: targetRecId,
          genericIngredientId: ingIdMap.get(item.genericIngredientId) ?? item.genericIngredientId,
        };
      });

      const mappedRefId = rec.scaling.referenceItemId
        ? itemIdMap.get(rec.scaling.referenceItemId) ?? null
        : null;

      await db.runAsync(
        `INSERT OR REPLACE INTO recipes (
          id, name, description, category_id, servings, image_uri,
          scaling_mode, scaling_factor, scaling_ref_item_id, scaling_target_qty, created_at, updated_at
        ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
        [
          targetRecId,
          targetName,
          rec.description,
          mappedCatId,
          rec.servings,
          rec.imageUri,
          rec.scaling.mode,
          rec.scaling.quickMultiplier,
          mappedRefId,
          rec.scaling.targetQuantity,
          rec.createdAt,
          rec.updatedAt,
        ]
      );

      for (const item of preparedItems) {
        await db.runAsync(
          `INSERT OR REPLACE INTO recipe_ingredients (
            id, recipe_id, generic_ingredient_id, sort_order, original_qty,
            unit, pricing_source, custom_purchase_qty, custom_purchase_unit, custom_price
          ) VALUES (?, ?, ?, ?, ?, ?, ?, ?, ?, ?);`,
          [
            item.id,
            targetRecId,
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
        const newStepId = mode === 'merge' ? createId('st') : step.id;
        await db.runAsync(
          'INSERT OR REPLACE INTO recipe_instructions (id, recipe_id, step_number, text) VALUES (?, ?, ?, ?);',
          [newStepId, targetRecId, step.stepNumber, step.text]
        );
      }
    }

    if (mode === 'replace') {
      await saveAppSettings(db, payload.settings);
    }
  });
}
