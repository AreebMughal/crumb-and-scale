import { Recipe, RecipeIngredient, ScalingConfig } from '../types/domain';

export interface QuickScalePreset {
  id: string;
  label: string;
  multiplier: number;
}

export const QUICK_SCALE_PRESETS: QuickScalePreset[] = [
  { id: '1x', label: '1x', multiplier: 1 },
  { id: '1/2x', label: '½x', multiplier: 0.5 },
  { id: '1/4x', label: '¼x', multiplier: 0.25 },
  { id: '3/4x', label: '¾x', multiplier: 0.75 },
  { id: '1/8x', label: '⅛x', multiplier: 0.125 },
  { id: '2x', label: '2x', multiplier: 2 },
  { id: '3x', label: '3x', multiplier: 3 },
];

export interface ScaledIngredientResult {
  item: RecipeIngredient;
  originalQty: number;
  scaledQty: number;
  isReferenceIngredient: boolean;
}

export interface RecipeScaleResult {
  factor: number;
  items: ScaledIngredientResult[];
}

/**
 * Computes exact scaling factor from the immutable original recipe quantities.
 * Never compounds or re-scales from previously scaled values.
 */
export function resolveScalingFactor(items: RecipeIngredient[], scaling: ScalingConfig): number {
  if (scaling.mode === 'quick') {
    return Number.isFinite(scaling.quickMultiplier) && scaling.quickMultiplier > 0
      ? scaling.quickMultiplier
      : 1;
  }

  const refItem = items.find((item) => item.id === scaling.referenceItemId) ?? items[0];
  if (!refItem || refItem.originalQty <= 0) {
    return 1;
  }

  const target = scaling.targetQuantity;
  if (target === null || !Number.isFinite(target) || target <= 0) {
    return 1;
  }

  return target / refItem.originalQty;
}

/**
 * Scales every ingredient directly from originalQty * factor.
 * Piece-based ingredients (e.g., pcs, eggs) are NOT rounded to whole numbers.
 */
export function scaleRecipe(recipe: Pick<Recipe, 'items' | 'scaling'>): RecipeScaleResult {
  const factor = resolveScalingFactor(recipe.items, recipe.scaling);
  const refId = recipe.scaling.mode === 'ingredient' ? recipe.scaling.referenceItemId : null;

  const items: ScaledIngredientResult[] = recipe.items.map((item) => ({
    item,
    originalQty: item.originalQty,
    scaledQty: item.originalQty * factor,
    isReferenceIngredient: refId !== null && item.id === refId,
  }));

  return { factor, items };
}
