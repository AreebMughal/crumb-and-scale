import { GenericIngredient, RecipeIngredient } from '../types/domain';
import { toGrams } from './units';

export interface ItemNutritionResult {
  itemId: string;
  ingredientName: string;
  gramsUsed: number | null;
  kcal: number | null;
  proteinG: number | null;
  carbsG: number | null;
  fatG: number | null;
  fiberG: number | null;
  dataSource: string | null;
  missingReason: string | null;
}

export interface RecipeNutritionSummary {
  itemNutrition: Record<string, ItemNutritionResult>;
  totalKcal: number;
  kcalPerServing: number | null;
  totalProteinG: number;
  totalCarbsG: number;
  totalFatG: number;
  totalFiberG: number;
  missingIngredients: Array<{ itemId: string; name: string; reason: string }>;
  dataSources: string[];
  isEstimateComplete: boolean;
}

/**
 * Estimates recipe calories and macronutrients using actual scaled ingredient quantities.
 * Never assumes zero calories for missing nutrition data; reports missing items explicitly.
 */
export function calculateRecipeNutrition(
  scaledItems: Array<{ item: RecipeIngredient; scaledQty: number }>,
  ingredientMap: Record<string, GenericIngredient>,
  servings: number | null
): RecipeNutritionSummary {
  const itemNutrition: Record<string, ItemNutritionResult> = {};
  const missingIngredients: Array<{ itemId: string; name: string; reason: string }> = [];
  const sourceSet = new Set<string>();

  let totalKcal = 0;
  let totalProteinG = 0;
  let totalCarbsG = 0;
  let totalFatG = 0;
  let totalFiberG = 0;

  for (const { item, scaledQty } of scaledItems) {
    const ing = ingredientMap[item.genericIngredientId];
    const name = ing?.name ?? item.genericIngredientId;

    if (!ing || !ing.nutrition) {
      const reason = 'No nutritional data configured';
      itemNutrition[item.id] = {
        itemId: item.id,
        ingredientName: name,
        gramsUsed: null,
        kcal: null,
        proteinG: null,
        carbsG: null,
        fatG: null,
        fiberG: null,
        dataSource: null,
        missingReason: reason,
      };
      missingIngredients.push({ itemId: item.id, name, reason });
      continue;
    }

    const grams = toGrams(scaledQty, item.unit, ing);
    if (grams === null) {
      const reason = `Missing density or piece weight for ${item.unit}`;
      itemNutrition[item.id] = {
        itemId: item.id,
        ingredientName: name,
        gramsUsed: null,
        kcal: null,
        proteinG: null,
        carbsG: null,
        fatG: null,
        fiberG: null,
        dataSource: ing.nutrition.dataSource,
        missingReason: reason,
      };
      missingIngredients.push({ itemId: item.id, name, reason });
      continue;
    }

    const refGrams = ing.nutrition.referenceQtyG > 0 ? ing.nutrition.referenceQtyG : 100;
    const ratio = grams / refGrams;

    const kcal = ing.nutrition.kcalPer100g * ratio;
    const proteinG = ing.nutrition.proteinPer100g !== null ? ing.nutrition.proteinPer100g * ratio : null;
    const carbsG = ing.nutrition.carbsPer100g !== null ? ing.nutrition.carbsPer100g * ratio : null;
    const fatG = ing.nutrition.fatPer100g !== null ? ing.nutrition.fatPer100g * ratio : null;
    const fiberG = ing.nutrition.fiberPer100g !== null ? ing.nutrition.fiberPer100g * ratio : null;

    totalKcal += kcal;
    if (proteinG !== null) totalProteinG += proteinG;
    if (carbsG !== null) totalCarbsG += carbsG;
    if (fatG !== null) totalFatG += fatG;
    if (fiberG !== null) totalFiberG += fiberG;
    if (ing.nutrition.dataSource) sourceSet.add(ing.nutrition.dataSource);

    itemNutrition[item.id] = {
      itemId: item.id,
      ingredientName: name,
      gramsUsed: grams,
      kcal,
      proteinG,
      carbsG,
      fatG,
      fiberG,
      dataSource: ing.nutrition.dataSource,
      missingReason: null,
    };
  }

  return {
    itemNutrition,
    totalKcal,
    kcalPerServing: servings && servings > 0 ? totalKcal / servings : null,
    totalProteinG,
    totalCarbsG,
    totalFatG,
    totalFiberG,
    missingIngredients,
    dataSources: Array.from(sourceSet),
    isEstimateComplete: missingIngredients.length === 0,
  };
}
