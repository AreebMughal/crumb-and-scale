import { z } from 'zod';
import {
  Category,
  GenericIngredient,
  MeasurementUnit,
  Recipe,
} from '../types/domain';
import { calculateRecipeCost } from './costing';
import { calculateRecipeNutrition } from './nutrition';
import { scaleRecipe } from './scaling';
import { formatNumber, formatScaledQuantity } from './units';

export const RECIPE_FILE_VERSION = 1;

const MeasurementUnitSchema = z.enum([
  'g',
  'kg',
  'lb',
  'oz',
  'ml',
  'L',
  'tsp',
  'tbsp',
  'cups',
  'pcs',
  'eggs',
  'pack',
  'pinch',
  'slice',
]);

export const PortableIngredientSnapshotSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  defaultUnit: MeasurementUnitSchema,
  purchaseQty: z.number().positive(),
  purchaseUnit: MeasurementUnitSchema,
  purchasePrice: z.number().min(0),
  brandNotes: z.string().default(''),
  densityGPerMl: z.number().positive().nullable().default(null),
  gramsPerPiece: z.number().positive().nullable().default(null),
  nutrition: z
    .object({
      kcalPer100g: z.number().min(0),
      proteinPer100g: z.number().min(0).nullable().default(null),
      carbsPer100g: z.number().min(0).nullable().default(null),
      fatPer100g: z.number().min(0).nullable().default(null),
      fiberPer100g: z.number().min(0).nullable().default(null),
      dataSource: z.string().default('Imported'),
      referenceQtyG: z.number().positive().default(100),
      lastUpdated: z.string(),
    })
    .nullable()
    .default(null),
});

export const PortableRecipeFileSchema = z.object({
  format: z.literal('crumb-and-scale-recipe'),
  version: z.number().int().min(1),
  exportedAt: z.string(),
  recipe: z.object({
    name: z.string().min(1),
    description: z.string().default(''),
    categoryName: z.string().min(1),
    servings: z.number().int().positive().nullable().default(null),
    imageBase64: z.string().nullable().default(null),
    scaling: z.object({
      mode: z.enum(['quick', 'ingredient']),
      quickMultiplier: z.number().positive(),
      referenceItemSortOrder: z.number().int().nullable().default(null),
      targetQuantity: z.number().positive().nullable().default(null),
    }),
    items: z
      .array(
        z.object({
          sortOrder: z.number().int().min(0),
          ingredientRefId: z.string().min(1),
          originalQty: z.number().positive(),
          unit: MeasurementUnitSchema,
          pricingSource: z.enum(['generic', 'custom']),
          customPurchaseQty: z.number().positive().nullable().default(null),
          customPurchaseUnit: MeasurementUnitSchema.nullable().default(null),
          customPrice: z.number().min(0).nullable().default(null),
        })
      )
      .min(1),
    instructions: z
      .array(
        z.object({
          stepNumber: z.number().int().min(1),
          text: z.string().min(1),
        })
      )
      .default([]),
  }),
  ingredientsCatalog: z.array(PortableIngredientSnapshotSchema).min(1),
});

export type PortableRecipeFile = z.infer<typeof PortableRecipeFileSchema>;

export interface IngredientMatchPreview {
  snapshot: z.infer<typeof PortableIngredientSnapshotSchema>;
  matchedExisting: GenericIngredient | null;
  action: 'match' | 'create';
}

export interface RecipeImportPreview {
  file: PortableRecipeFile;
  ingredientMatches: IngredientMatchPreview[];
  duplicateNameExists: boolean;
  suggestedName: string;
  suggestedCategoryId: string;
}

export function serializePortableRecipe(
  recipe: Recipe,
  categories: Category[],
  ingredientMap: Record<string, GenericIngredient>,
  imageBase64: string | null = null
): PortableRecipeFile {
  const category = categories.find((c) => c.id === recipe.categoryId);
  const usedIds = new Set(recipe.items.map((item) => item.genericIngredientId));
  const refItem = recipe.items.find((item) => item.id === recipe.scaling.referenceItemId);

  const ingredientsCatalog = Array.from(usedIds)
    .map((id) => ingredientMap[id])
    .filter((ing): ing is GenericIngredient => Boolean(ing))
    .map((ing) => ({
      id: ing.id,
      name: ing.name,
      defaultUnit: ing.defaultUnit,
      purchaseQty: ing.purchaseQty,
      purchaseUnit: ing.purchaseUnit,
      purchasePrice: ing.purchasePrice,
      brandNotes: ing.brandNotes,
      densityGPerMl: ing.densityGPerMl,
      gramsPerPiece: ing.gramsPerPiece,
      nutrition: ing.nutrition,
    }));

  return {
    format: 'crumb-and-scale-recipe',
    version: RECIPE_FILE_VERSION,
    exportedAt: new Date().toISOString(),
    recipe: {
      name: recipe.name,
      description: recipe.description,
      categoryName: category?.name ?? 'General Cooking',
      servings: recipe.servings,
      imageBase64,
      scaling: {
        mode: recipe.scaling.mode,
        quickMultiplier: recipe.scaling.quickMultiplier,
        referenceItemSortOrder: refItem ? refItem.sortOrder : null,
        targetQuantity: recipe.scaling.targetQuantity,
      },
      items: recipe.items.map((item) => ({
        sortOrder: item.sortOrder,
        ingredientRefId: item.genericIngredientId,
        originalQty: item.originalQty,
        unit: item.unit,
        pricingSource: item.pricingSource,
        customPurchaseQty: item.customPurchaseQty,
        customPurchaseUnit: item.customPurchaseUnit,
        customPrice: item.customPrice,
      })),
      instructions: recipe.instructions.map((step) => ({
        stepNumber: step.stepNumber,
        text: step.text,
      })),
    },
    ingredientsCatalog,
  };
}

export function parseAndPreviewRecipeImport(
  rawJson: string,
  existingIngredients: GenericIngredient[],
  existingRecipes: Recipe[],
  categories: Category[]
): RecipeImportPreview {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawJson);
  } catch {
    throw new Error('The selected file is not valid JSON.');
  }

  const parsed = PortableRecipeFileSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new Error('Unsupported or corrupted .recipe file structure.');
  }

  const file = parsed.data;
  if (file.version > RECIPE_FILE_VERSION) {
    throw new Error(`This .recipe file uses newer version v${file.version}. Please update the app.`);
  }

  // Match imported ingredients by normalized name (case-insensitive) without overwriting local generic prices
  const ingByLowerName = new Map<string, GenericIngredient>();
  for (const ing of existingIngredients) {
    ingByLowerName.set(ing.name.trim().toLowerCase(), ing);
  }

  const ingredientMatches: IngredientMatchPreview[] = file.ingredientsCatalog.map((snap) => {
    const matched = ingByLowerName.get(snap.name.trim().toLowerCase()) ?? null;
    return {
      snapshot: snap,
      matchedExisting: matched,
      action: matched ? 'match' : 'create',
    };
  });

  const existingNames = new Set(existingRecipes.map((r) => r.name.trim().toLowerCase()));
  const baseName = file.recipe.name.trim();
  const duplicateNameExists = existingNames.has(baseName.toLowerCase());
  let suggestedName = baseName;
  if (duplicateNameExists) {
    let counter = 2;
    while (existingNames.has(`${baseName} (${counter})`.toLowerCase())) {
      counter += 1;
    }
    suggestedName = `${baseName} (${counter})`;
  }

  const matchedCat =
    categories.find((c) => c.name.toLowerCase() === file.recipe.categoryName.toLowerCase()) ??
    categories[0];

  return {
    file,
    ingredientMatches,
    duplicateNameExists,
    suggestedName,
    suggestedCategoryId: matchedCat?.id ?? 'cat_general',
  };
}

function escapeHtml(text: string): string {
  return text
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

export function buildPrintableRecipeHtml(
  recipe: Recipe,
  categoryName: string,
  ingredientMap: Record<string, GenericIngredient>,
  currency: string,
  precision: number
): string {
  const scaled = scaleRecipe(recipe);
  const cost = calculateRecipeCost(scaled.items, ingredientMap, recipe.servings);
  const nutrition = calculateRecipeNutrition(scaled.items, ingredientMap, recipe.servings);

  const rowsHtml = scaled.items
    .map((entry) => {
      const ing = ingredientMap[entry.item.genericIngredientId];
      const itemCost = cost.itemCosts[entry.item.id]?.cost;
      const itemKcal = nutrition.itemNutrition[entry.item.id]?.kcal;
      return `
        <tr>
          <td>${escapeHtml(ing?.name ?? entry.item.genericIngredientId)}</td>
          <td style="text-align:right">${formatNumber(entry.originalQty, precision)} ${entry.item.unit}</td>
          <td style="text-align:right"><b>${formatScaledQuantity(entry.scaledQty, precision)} ${entry.item.unit}</b></td>
          <td style="text-align:right">${itemCost !== null && itemCost !== undefined ? `${escapeHtml(currency)} ${formatNumber(itemCost, 2)}` : '—'}</td>
          <td style="text-align:right">${itemKcal !== null && itemKcal !== undefined ? `${Math.round(itemKcal)} kcal` : 'Missing'}</td>
        </tr>`;
    })
    .join('');

  const stepsHtml = recipe.instructions
    .map((s) => `<li>${escapeHtml(s.text)}</li>`)
    .join('');

  return `<!DOCTYPE html>
  <html>
  <head>
    <meta charset="utf-8" />
    <style>
      body { font-family: -apple-system, Roboto, sans-serif; color: #1F1A17; padding: 24px; }
      h1 { margin: 0 0 4px 0; color: #C85A32; }
      .meta { color: #6E6259; font-size: 13px; margin-bottom: 16px; }
      .summary { display: flex; gap: 16px; background: #FAF7F2; border: 1px solid #E8DFD1; padding: 12px; border-radius: 10px; margin-bottom: 18px; font-size: 13px; }
      table { width: 100%; border-collapse: collapse; margin-bottom: 18px; font-size: 13px; }
      th, td { border-bottom: 1px solid #E8DFD1; padding: 8px 6px; text-align: left; }
      th { background: #F3EDE3; font-size: 12px; text-transform: uppercase; }
      ol { padding-left: 20px; font-size: 13px; line-height: 1.5; }
      .note { font-size: 11px; color: #6E6259; margin-top: 16px; }
    </style>
  </head>
  <body>
    <h1>${escapeHtml(recipe.name)}</h1>
    <div class="meta">${escapeHtml(categoryName)} &bull; Scale: ${formatNumber(scaled.factor, 3)}&times; ${recipe.servings ? `&bull; ${recipe.servings} servings` : ''}</div>
    ${recipe.description ? `<p style="font-size:13px;">${escapeHtml(recipe.description)}</p>` : ''}
    <div class="summary">
      <div><b>Total Cost:</b> ${escapeHtml(currency)} ${formatNumber(cost.totalCost, 2)}</div>
      ${cost.costPerServing !== null ? `<div><b>Per Serving:</b> ${escapeHtml(currency)} ${formatNumber(cost.costPerServing, 2)}</div>` : ''}
      <div><b>Est. Calories:</b> ${Math.round(nutrition.totalKcal)} kcal</div>
      ${nutrition.kcalPerServing !== null ? `<div><b>Kcal/Serving:</b> ${Math.round(nutrition.kcalPerServing)} kcal</div>` : ''}
    </div>
    <table>
      <thead>
        <tr>
          <th>Ingredient</th>
          <th style="text-align:right">Original</th>
          <th style="text-align:right">Scaled</th>
          <th style="text-align:right">Est. Cost</th>
          <th style="text-align:right">Est. Calories</th>
        </tr>
      </thead>
      <tbody>${rowsHtml}</tbody>
    </table>
    ${recipe.instructions.length > 0 ? `<h3>Preparation Steps</h3><ol>${stepsHtml}</ol>` : ''}
    <div class="note">Nutrition values are offline estimates${nutrition.dataSources.length ? ` (${escapeHtml(nutrition.dataSources.join(', '))})` : ''}.</div>
  </body>
  </html>`;
}
