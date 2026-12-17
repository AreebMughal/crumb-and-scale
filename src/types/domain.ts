export type WeightUnit = 'g' | 'kg' | 'lb' | 'oz';
export type VolumeUnit = 'ml' | 'L' | 'tsp' | 'tbsp' | 'cups';
export type CountUnit = 'pcs' | 'eggs' | 'pack' | 'pinch' | 'slice';
export type MeasurementUnit = WeightUnit | VolumeUnit | CountUnit;

export type UnitCategory = 'weight' | 'volume' | 'count';

export type PricingSource = 'generic' | 'custom';
export type ScalingMode = 'quick' | 'ingredient';

export interface Category {
  id: string;
  name: string;
  sortOrder: number;
  isDefault: boolean;
}

export interface NutritionInfo {
  kcalPer100g: number;
  proteinPer100g: number | null;
  carbsPer100g: number | null;
  fatPer100g: number | null;
  fiberPer100g: number | null;
  dataSource: string;
  referenceQtyG: number;
  lastUpdated: string;
}

export interface GenericIngredient {
  id: string;
  name: string;
  defaultUnit: MeasurementUnit;
  purchaseQty: number;
  purchaseUnit: MeasurementUnit;
  purchasePrice: number;
  brandNotes: string;
  densityGPerMl: number | null;
  gramsPerPiece: number | null;
  nutrition: NutritionInfo | null;
  createdAt: string;
  updatedAt: string;
}

export interface RecipeIngredient {
  id: string;
  recipeId: string;
  genericIngredientId: string;
  sortOrder: number;
  originalQty: number;
  unit: MeasurementUnit;
  pricingSource: PricingSource;
  customPurchaseQty: number | null;
  customPurchaseUnit: MeasurementUnit | null;
  customPrice: number | null;
}

export interface RecipeInstruction {
  id: string;
  recipeId: string;
  stepNumber: number;
  text: string;
}

export interface ScalingConfig {
  mode: ScalingMode;
  quickMultiplier: number;
  referenceItemId: string | null;
  targetQuantity: number | null;
}

export interface Recipe {
  id: string;
  name: string;
  description: string;
  categoryId: string;
  servings: number | null;
  imageUri: string | null;
  scaling: ScalingConfig;
  items: RecipeIngredient[];
  instructions: RecipeInstruction[];
  createdAt: string;
  updatedAt: string;
}

export interface WeightDisplayPrefs {
  g: boolean;
  kg: boolean;
  lb: boolean;
  oz: boolean;
}

export interface AppSettings {
  currency: string;
  decimalPrecision: number;
  weightDisplay: WeightDisplayPrefs;
  preferredWeightUnit: WeightUnit;
  preferredVolumeUnit: VolumeUnit;
  showNutritionSource: boolean;
  warnMissingNutrition: boolean;
  autoCheckUpdates: boolean;
  lastUpdateCheckAt: string | null;
}

export interface LocalSnapshot {
  id: string;
  createdAt: string;
  reason: string;
  payloadJson: string;
}
