import {
  CountUnit,
  GenericIngredient,
  MeasurementUnit,
  UnitCategory,
  VolumeUnit,
  WeightDisplayPrefs,
  WeightUnit,
} from '../types/domain';

export const WEIGHT_UNITS: WeightUnit[] = ['g', 'kg', 'lb', 'oz'];
export const VOLUME_UNITS: VolumeUnit[] = ['ml', 'L', 'tsp', 'tbsp', 'cups'];
export const COUNT_UNITS: CountUnit[] = ['pcs', 'eggs', 'pack', 'pinch', 'slice'];
export const ALL_UNITS: MeasurementUnit[] = [...WEIGHT_UNITS, ...VOLUME_UNITS, ...COUNT_UNITS];

// Exact standard conversion factors from specification (Section 4C)
export const WEIGHT_TO_GRAMS: Record<WeightUnit, number> = {
  g: 1,
  kg: 1000,
  lb: 453.59237,
  oz: 28.349523125,
};

export const VOLUME_TO_ML: Record<VolumeUnit, number> = {
  ml: 1,
  L: 1000,
  tsp: 5,
  tbsp: 15,
  cups: 240,
};

export function isWeightUnit(unit: MeasurementUnit): unit is WeightUnit {
  return unit in WEIGHT_TO_GRAMS;
}

export function isVolumeUnit(unit: MeasurementUnit): unit is VolumeUnit {
  return unit in VOLUME_TO_ML;
}

export function getUnitCategory(unit: MeasurementUnit): UnitCategory {
  if (isWeightUnit(unit)) return 'weight';
  if (isVolumeUnit(unit)) return 'volume';
  return 'count';
}

/**
 * Converts between compatible units while preserving full floating-point precision.
 * Never converts volume <-> weight using a universal formula; requires ingredient-specific density.
 */
export function convertQuantity(
  quantity: number,
  fromUnit: MeasurementUnit,
  toUnit: MeasurementUnit,
  ingredient?: Pick<GenericIngredient, 'densityGPerMl' | 'gramsPerPiece'> | null
): number | null {
  if (!Number.isFinite(quantity)) return null;
  if (fromUnit === toUnit) return quantity;

  if (isWeightUnit(fromUnit) && isWeightUnit(toUnit)) {
    const grams = quantity * WEIGHT_TO_GRAMS[fromUnit];
    return grams / WEIGHT_TO_GRAMS[toUnit];
  }

  if (isVolumeUnit(fromUnit) && isVolumeUnit(toUnit)) {
    const ml = quantity * VOLUME_TO_ML[fromUnit];
    return ml / VOLUME_TO_ML[toUnit];
  }

  // Weight <-> Volume requires ingredient-specific density (g/ml)
  if (ingredient?.densityGPerMl && ingredient.densityGPerMl > 0) {
    if (isVolumeUnit(fromUnit) && isWeightUnit(toUnit)) {
      const ml = quantity * VOLUME_TO_ML[fromUnit];
      const grams = ml * ingredient.densityGPerMl;
      return grams / WEIGHT_TO_GRAMS[toUnit];
    }
    if (isWeightUnit(fromUnit) && isVolumeUnit(toUnit)) {
      const grams = quantity * WEIGHT_TO_GRAMS[fromUnit];
      const ml = grams / ingredient.densityGPerMl;
      return ml / VOLUME_TO_ML[toUnit];
    }
  }

  // Count <-> Weight requires edible weight per piece (g/pc)
  if (ingredient?.gramsPerPiece && ingredient.gramsPerPiece > 0) {
    if ((fromUnit === 'pcs' || fromUnit === 'eggs') && isWeightUnit(toUnit)) {
      const grams = quantity * ingredient.gramsPerPiece;
      return grams / WEIGHT_TO_GRAMS[toUnit];
    }
    if (isWeightUnit(fromUnit) && (toUnit === 'pcs' || toUnit === 'eggs')) {
      const grams = quantity * WEIGHT_TO_GRAMS[fromUnit];
      return grams / ingredient.gramsPerPiece;
    }
  }

  return null;
}

/**
 * Converts an ingredient quantity into grams for nutritional calculation.
 * Returns null if no valid conversion exists (e.g., volume without density or count without gramsPerPiece).
 */
export function toGrams(
  quantity: number,
  unit: MeasurementUnit,
  ingredient?: Pick<GenericIngredient, 'densityGPerMl' | 'gramsPerPiece'> | null
): number | null {
  return convertQuantity(quantity, unit, 'g', ingredient);
}

export function formatNumber(value: number, precision: number): string {
  if (!Number.isFinite(value)) return '0';
  const clampedPrecision = Math.max(0, Math.min(6, precision));
  const rounded = Number(value.toFixed(clampedPrecision));
  return rounded.toLocaleString('en-US', {
    maximumFractionDigits: clampedPrecision,
  });
}

export function formatScaledQuantity(value: number, precision: number): string {
  // Preserve readability for small fractional spice/extract quantities (e.g., 0.167 tsp)
  const effectivePrecision = value > 0 && value < 0.5 && precision < 3 ? 3 : precision;
  return formatNumber(value, effectivePrecision);
}

/**
 * Formats all enabled weight units for a weight-based ingredient (Section 4A).
 * Example: Butter 125 g -> ["125 g", "0.276 lb"]
 */
export function formatEnabledWeightDisplays(
  quantity: number,
  unit: MeasurementUnit,
  prefs: WeightDisplayPrefs,
  precision: number
): string[] {
  if (!isWeightUnit(unit)) return [];
  const grams = quantity * WEIGHT_TO_GRAMS[unit];
  const outputs: string[] = [];

  if (prefs.g) {
    outputs.push(`${formatNumber(grams, precision)} g`);
  }
  if (prefs.kg) {
    outputs.push(`${formatNumber(grams / WEIGHT_TO_GRAMS.kg, Math.max(precision, 3))} kg`);
  }
  if (prefs.lb) {
    outputs.push(`${formatNumber(grams / WEIGHT_TO_GRAMS.lb, Math.max(precision, 3))} lb`);
  }
  if (prefs.oz) {
    outputs.push(`${formatNumber(grams / WEIGHT_TO_GRAMS.oz, precision)} oz`);
  }

  return outputs;
}
