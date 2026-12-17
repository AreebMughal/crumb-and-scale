import {
  GenericIngredient,
  MeasurementUnit,
  PricingSource,
  RecipeIngredient,
} from '../types/domain';
import { convertQuantity } from './units';

export interface ItemCostResult {
  itemId: string;
  cost: number | null;
  pricingSource: PricingSource;
  effectivePurchaseQty: number | null;
  effectivePurchaseUnit: MeasurementUnit | null;
  effectivePurchasePrice: number | null;
  unresolvableReason: string | null;
}

export interface RecipeCostSummary {
  itemCosts: Record<string, ItemCostResult>;
  totalCost: number;
  costPerServing: number | null;
  isComplete: boolean;
  missingCostCount: number;
  customPricedCount: number;
  genericPricedCount: number;
}

/**
 * Calculates cost for a single scaled recipe ingredient.
 * Supports Generic DB price (default) and Recipe-Specific Custom price override.
 */
export function calculateIngredientCost(
  item: RecipeIngredient,
  scaledQty: number,
  genericIngredient: GenericIngredient | undefined
): ItemCostResult {
  const useCustom =
    item.pricingSource === 'custom' &&
    item.customPurchaseQty !== null &&
    item.customPurchaseQty > 0 &&
    item.customPurchaseUnit !== null &&
    item.customPrice !== null &&
    item.customPrice >= 0;

  const pQty = useCustom ? item.customPurchaseQty! : genericIngredient?.purchaseQty ?? null;
  const pUnit = useCustom ? item.customPurchaseUnit! : genericIngredient?.purchaseUnit ?? null;
  const pPrice = useCustom ? item.customPrice! : genericIngredient?.purchasePrice ?? null;

  const activeSource: PricingSource = item.pricingSource;

  if (pQty === null || pUnit === null || pPrice === null || pQty <= 0) {
    return {
      itemId: item.id,
      cost: null,
      pricingSource: activeSource,
      effectivePurchaseQty: pQty,
      effectivePurchaseUnit: pUnit,
      effectivePurchasePrice: pPrice,
      unresolvableReason: 'Missing purchase price or quantity',
    };
  }

  if (item.unit === pUnit) {
    return {
      itemId: item.id,
      cost: (scaledQty / pQty) * pPrice,
      pricingSource: activeSource,
      effectivePurchaseQty: pQty,
      effectivePurchaseUnit: pUnit,
      effectivePurchasePrice: pPrice,
      unresolvableReason: null,
    };
  }

  const convertedPurchaseQty = convertQuantity(pQty, pUnit, item.unit, genericIngredient);
  if (convertedPurchaseQty !== null && convertedPurchaseQty > 0) {
    return {
      itemId: item.id,
      cost: (scaledQty / convertedPurchaseQty) * pPrice,
      pricingSource: activeSource,
      effectivePurchaseQty: pQty,
      effectivePurchaseUnit: pUnit,
      effectivePurchasePrice: pPrice,
      unresolvableReason: null,
    };
  }

  return {
    itemId: item.id,
    cost: null,
    pricingSource: activeSource,
    effectivePurchaseQty: pQty,
    effectivePurchaseUnit: pUnit,
    effectivePurchasePrice: pPrice,
    unresolvableReason: `Cannot convert ${pUnit} to ${item.unit} without density/piece weight`,
  };
}

export function calculateRecipeCost(
  scaledItems: Array<{ item: RecipeIngredient; scaledQty: number }>,
  ingredientMap: Record<string, GenericIngredient>,
  servings: number | null
): RecipeCostSummary {
  const itemCosts: Record<string, ItemCostResult> = {};
  let totalCost = 0;
  let missingCostCount = 0;
  let customPricedCount = 0;
  let genericPricedCount = 0;

  for (const entry of scaledItems) {
    const ing = ingredientMap[entry.item.genericIngredientId];
    const result = calculateIngredientCost(entry.item, entry.scaledQty, ing);
    itemCosts[entry.item.id] = result;

    if (entry.item.pricingSource === 'custom') {
      customPricedCount += 1;
    } else {
      genericPricedCount += 1;
    }

    if (result.cost !== null) {
      totalCost += result.cost;
    } else {
      missingCostCount += 1;
    }
  }

  return {
    itemCosts,
    totalCost,
    costPerServing: servings && servings > 0 ? totalCost / servings : null,
    isComplete: missingCostCount === 0,
    missingCostCount,
    customPricedCount,
    genericPricedCount,
  };
}
