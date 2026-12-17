import { Feather } from '@expo/vector-icons';
import React, { useEffect, useMemo, useState } from 'react';
import {
  Alert,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { PriceOverrideSheet } from '../components/PriceOverrideSheet';
import { RecipeArtBanner } from '../components/RecipeArtBanner';
import { calculateRecipeCost } from '../engines/costing';
import { calculateRecipeNutrition } from '../engines/nutrition';
import {
  buildPrintableRecipeHtml,
  serializePortableRecipe,
} from '../engines/recipePortability';
import { QUICK_SCALE_PRESETS, scaleRecipe } from '../engines/scaling';
import {
  formatEnabledWeightDisplays,
  formatNumber,
  formatScaledQuantity,
} from '../engines/units';
import {
  exportAndSharePortableRecipe,
  exportAndSharePrintablePdf,
  readImageAsBase64,
} from '../services/nativeIO';
import { useAppStore } from '../store/useAppStore';
import { COLORS, RADII, SPACING } from '../theme/tokens';
import { GenericIngredient, RecipeIngredient } from '../types/domain';

interface RecipeDetailScreenProps {
  recipeId: string;
  onBack: () => void;
  onEdit: (recipeId: string) => void;
  onSelectRecipe: (recipeId: string) => void;
}

type DetailTab = 'ingredients' | 'summary' | 'steps';

export const RecipeDetailScreen: React.FC<RecipeDetailScreenProps> = ({
  recipeId,
  onBack,
  onEdit,
  onSelectRecipe,
}) => {
  const {
    recipes,
    categories,
    ingredients,
    settings,
    updateScaling,
    updateItemPricing,
    duplicateRecipe,
  } = useAppStore();

  const recipe = recipes.find((r) => r.id === recipeId);
  const [activeTab, setActiveTab] = useState<DetailTab>('ingredients');
  const [customMultiplierText, setCustomMultiplierText] = useState('1');
  const [targetQtyText, setTargetQtyText] = useState('');
  const [overrideItem, setOverrideItem] = useState<RecipeIngredient | null>(null);
  const [refPickerVisible, setRefPickerVisible] = useState(false);

  const ingredientMap = useMemo(() => {
    const map: Record<string, GenericIngredient> = {};
    for (const ing of ingredients) map[ing.id] = ing;
    return map;
  }, [ingredients]);

  const categoryName = useMemo(() => {
    if (!recipe) return '';
    return categories.find((c) => c.id === recipe.categoryId)?.name ?? 'General Cooking';
  }, [categories, recipe]);

  useEffect(() => {
    if (!recipe) return;
    setCustomMultiplierText(String(recipe.scaling.quickMultiplier || 1));
    const refItem =
      recipe.items.find((it) => it.id === recipe.scaling.referenceItemId) ?? recipe.items[0];
    setTargetQtyText(
      String(recipe.scaling.targetQuantity ?? refItem?.originalQty ?? 1)
    );
  }, [recipe?.id]);

  if (!recipe) {
    return (
      <View style={[styles.container, { justifyContent: 'center', alignItems: 'center' }]}>
        <Text style={{ color: COLORS.muted, fontSize: 14 }}>Recipe not found.</Text>
        <Pressable onPress={onBack} style={{ marginTop: 12 }}>
          <Text style={{ color: COLORS.primary, fontWeight: '700' }}>Back to Recipes</Text>
        </Pressable>
      </View>
    );
  }

  const scaled = scaleRecipe(recipe);
  const costSummary = calculateRecipeCost(scaled.items, ingredientMap, recipe.servings);
  const nutritionSummary = calculateRecipeNutrition(
    scaled.items,
    ingredientMap,
    recipe.servings
  );

  const currentRefItem =
    recipe.items.find((it) => it.id === recipe.scaling.referenceItemId) ?? recipe.items[0];
  const currentRefIng = currentRefItem
    ? ingredientMap[currentRefItem.genericIngredientId]
    : undefined;

  const handleQuickMultiplier = (mult: number) => {
    setCustomMultiplierText(String(mult));
    updateScaling(recipe.id, {
      ...recipe.scaling,
      mode: 'quick',
      quickMultiplier: mult,
    });
  };

  const handleCustomMultiplierInput = (text: string) => {
    setCustomMultiplierText(text);
    const val = parseFloat(text);
    if (Number.isFinite(val) && val > 0) {
      updateScaling(recipe.id, {
        ...recipe.scaling,
        mode: 'quick',
        quickMultiplier: val,
      });
    }
  };

  const handleSwitchScaleMode = (mode: 'quick' | 'ingredient') => {
    if (mode === 'ingredient') {
      const ref = currentRefItem ?? recipe.items[0];
      const tgt = recipe.scaling.targetQuantity ?? ref?.originalQty ?? 1;
      setTargetQtyText(String(tgt));
      updateScaling(recipe.id, {
        ...recipe.scaling,
        mode: 'ingredient',
        referenceItemId: ref?.id ?? null,
        targetQuantity: tgt,
      });
    } else {
      updateScaling(recipe.id, { ...recipe.scaling, mode: 'quick' });
    }
  };

  const handleSelectReferenceItem = (item: RecipeIngredient) => {
    setRefPickerVisible(false);
    setTargetQtyText(String(item.originalQty));
    updateScaling(recipe.id, {
      ...recipe.scaling,
      mode: 'ingredient',
      referenceItemId: item.id,
      targetQuantity: item.originalQty,
    });
  };

  const handleTargetQtyInput = (text: string) => {
    setTargetQtyText(text);
    const val = parseFloat(text);
    if (Number.isFinite(val) && val > 0 && currentRefItem) {
      updateScaling(recipe.id, {
        ...recipe.scaling,
        mode: 'ingredient',
        referenceItemId: currentRefItem.id,
        targetQuantity: val,
      });
    }
  };

  const handleShareMenu = () => {
    Alert.alert(`Share "${recipe.name}"`, 'Choose an export format', [
      {
        text: 'Share .recipe File',
        onPress: async () => {
          try {
            const imgB64 = await readImageAsBase64(recipe.imageUri);
            const portable = serializePortableRecipe(
              recipe,
              categories,
              ingredientMap,
              imgB64
            );
            await exportAndSharePortableRecipe(
              recipe.name,
              JSON.stringify(portable, null, 2)
            );
          } catch (err) {
            Alert.alert(
              'Export Failed',
              err instanceof Error ? err.message : 'Unable to share .recipe file.'
            );
          }
        },
      },
      {
        text: 'Export Printable PDF',
        onPress: async () => {
          try {
            const html = buildPrintableRecipeHtml(
              recipe,
              categoryName,
              ingredientMap,
              settings.currency,
              settings.decimalPrecision
            );
            await exportAndSharePrintablePdf(recipe.name, html);
          } catch (err) {
            Alert.alert(
              'PDF Export Failed',
              err instanceof Error ? err.message : 'Unable to create printable PDF.'
            );
          }
        },
      },
      {
        text: 'Duplicate Recipe',
        onPress: async () => {
          const copy = await duplicateRecipe(recipe.id);
          if (copy) onSelectRecipe(copy.id);
        },
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <View style={styles.container}>
      {/* Top Bar */}
      <View style={styles.topBar}>
        <Pressable onPress={onBack} style={styles.backBtn}>
          <Feather name="chevron-left" size={20} color={COLORS.ink} />
          <Text style={styles.backText}>Recipes</Text>
        </Pressable>
        <View style={styles.topActions}>
          <Pressable onPress={() => onEdit(recipe.id)} style={styles.editBtn}>
            <Text style={styles.editBtnText}>Edit</Text>
          </Pressable>
          <Pressable onPress={handleShareMenu} style={styles.shareBtn}>
            <Feather name="share-2" size={14} color={COLORS.white} />
            <Text style={styles.shareBtnText}>Share</Text>
          </Pressable>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* Hero Card */}
        <View style={styles.card}>
          <RecipeArtBanner imageUri={recipe.imageUri} categoryName={categoryName} />
          <View style={styles.heroHeader}>
            <View style={{ flex: 1 }}>
              <View style={styles.titleRow}>
                <Text style={styles.recipeTitle}>{recipe.name}</Text>
                <View style={styles.catPill}>
                  <Text style={styles.catPillText}>{categoryName}</Text>
                </View>
              </View>
              {recipe.description ? (
                <Text style={styles.description}>{recipe.description}</Text>
              ) : null}
            </View>
            {recipe.servings ? (
              <View style={styles.servingsBox}>
                <Text style={styles.servingsLabel}>Servings</Text>
                <Text style={styles.servingsValue}>{recipe.servings}</Text>
              </View>
            ) : null}
          </View>

          <View style={styles.kpiGrid}>
            <View style={styles.kpiTile}>
              <Text style={styles.kpiLabel}>Scaled Cost</Text>
              <Text style={[styles.kpiVal, { color: COLORS.primary }]}>
                {settings.currency} {formatNumber(costSummary.totalCost, 2)}
              </Text>
            </View>
            <View style={styles.kpiTile}>
              <Text style={styles.kpiLabel}>Cost / Serving</Text>
              <Text style={styles.kpiVal}>
                {costSummary.costPerServing !== null
                  ? `${settings.currency} ${formatNumber(costSummary.costPerServing, 2)}`
                  : '—'}
              </Text>
            </View>
            <View style={[styles.kpiTile, { backgroundColor: COLORS.sageSoft }]}>
              <Text style={[styles.kpiLabel, { color: COLORS.sage }]}>Est. Calories</Text>
              <Text style={[styles.kpiVal, { color: COLORS.sage }]}>
                {Math.round(nutritionSummary.totalKcal)} kcal
              </Text>
            </View>
          </View>
        </View>

        {/* Scaling Engine Card */}
        <View style={styles.card}>
          <View style={styles.scaleHeader}>
            <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
              <Text style={styles.sectionTitle}>Scaling Engine</Text>
              <View style={styles.factorBadge}>
                <Text style={styles.factorBadgeText}>
                  {formatNumber(scaled.factor, 3)}&times;
                </Text>
              </View>
            </View>
            <View style={styles.segmented}>
              <Pressable
                onPress={() => handleSwitchScaleMode('quick')}
                style={[
                  styles.segBtn,
                  recipe.scaling.mode === 'quick' && styles.segBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segText,
                    recipe.scaling.mode === 'quick' && styles.segTextActive,
                  ]}
                >
                  Quick
                </Text>
              </Pressable>
              <Pressable
                onPress={() => handleSwitchScaleMode('ingredient')}
                style={[
                  styles.segBtn,
                  recipe.scaling.mode === 'ingredient' && styles.segBtnActive,
                ]}
              >
                <Text
                  style={[
                    styles.segText,
                    recipe.scaling.mode === 'ingredient' && styles.segTextActive,
                  ]}
                >
                  By Ingredient
                </Text>
              </Pressable>
            </View>
          </View>

          {recipe.scaling.mode === 'quick' ? (
            <View style={styles.presetWrap}>
              {QUICK_SCALE_PRESETS.map((preset) => {
                const active = Math.abs(recipe.scaling.quickMultiplier - preset.multiplier) < 0.0001;
                return (
                  <Pressable
                    key={preset.id}
                    onPress={() => handleQuickMultiplier(preset.multiplier)}
                    style={[
                      styles.presetBtn,
                      active
                        ? { backgroundColor: COLORS.primary, borderColor: COLORS.primary }
                        : { backgroundColor: COLORS.bg, borderColor: COLORS.border },
                    ]}
                  >
                    <Text
                      style={[
                        styles.presetText,
                        { color: active ? COLORS.white : COLORS.ink },
                      ]}
                    >
                      {preset.label}
                    </Text>
                  </Pressable>
                );
              })}
              <View style={styles.customScaleBox}>
                <Text style={{ fontSize: 11, color: COLORS.muted }}>Custom:</Text>
                <TextInput
                  value={customMultiplierText}
                  onChangeText={handleCustomMultiplierInput}
                  keyboardType="decimal-pad"
                  style={styles.customScaleInput}
                />
                <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.ink }}>&times;</Text>
              </View>
            </View>
          ) : (
            <View style={styles.refScaleRow}>
              <Pressable
                onPress={() => setRefPickerVisible(true)}
                style={styles.refSelector}
              >
                <Text style={styles.refLabel}>Reference Ingredient</Text>
                <View style={styles.refSelectorValueRow}>
                  <Text style={styles.refSelectorValue} numberOfLines={1}>
                    {currentRefIng?.name ?? 'Select'} ({currentRefItem?.originalQty}{' '}
                    {currentRefItem?.unit})
                  </Text>
                  <Feather name="chevron-down" size={14} color={COLORS.muted} />
                </View>
              </Pressable>
              <View style={styles.targetBox}>
                <Text style={styles.refLabel}>Target ({currentRefItem?.unit})</Text>
                <TextInput
                  value={targetQtyText}
                  onChangeText={handleTargetQtyInput}
                  keyboardType="decimal-pad"
                  style={styles.targetInput}
                />
              </View>
            </View>
          )}

          <View style={styles.scaleFooter}>
            <Text style={styles.scaleFootnote}>
              Calculated directly from immutable original quantities
            </Text>
            {scaled.factor !== 1 ? (
              <Pressable onPress={() => handleQuickMultiplier(1)}>
                <Text style={styles.resetLink}>Reset 1&times;</Text>
              </Pressable>
            ) : null}
          </View>
        </View>

        {/* Sub-Tabs */}
        <View style={styles.subTabBar}>
          <Pressable
            onPress={() => setActiveTab('ingredients')}
            style={[styles.subTab, activeTab === 'ingredients' && styles.subTabActive]}
          >
            <Text
              style={[
                styles.subTabText,
                activeTab === 'ingredients' && styles.subTabTextActive,
              ]}
            >
              Ingredients ({recipe.items.length})
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab('summary')}
            style={[styles.subTab, activeTab === 'summary' && styles.subTabActive]}
          >
            <Text
              style={[
                styles.subTabText,
                activeTab === 'summary' && styles.subTabTextActive,
              ]}
            >
              Cost &amp; Macros
            </Text>
          </Pressable>
          <Pressable
            onPress={() => setActiveTab('steps')}
            style={[styles.subTab, activeTab === 'steps' && styles.subTabActive]}
          >
            <Text
              style={[
                styles.subTabText,
                activeTab === 'steps' && styles.subTabTextActive,
              ]}
            >
              Steps ({recipe.instructions.length})
            </Text>
          </Pressable>
        </View>

        {/* TAB 1: INGREDIENTS */}
        {activeTab === 'ingredients' ? (
          <View style={{ gap: SPACING.sm }}>
            {scaled.items.map((entry) => {
              const ing = ingredientMap[entry.item.genericIngredientId];
              const weightDisplays = formatEnabledWeightDisplays(
                entry.scaledQty,
                entry.item.unit,
                settings.weightDisplay,
                settings.decimalPrecision
              );
              const costRes = costSummary.itemCosts[entry.item.id];
              const nutRes = nutritionSummary.itemNutrition[entry.item.id];
              const isCustomPrice = entry.item.pricingSource === 'custom';

              return (
                <View
                  key={entry.item.id}
                  style={[
                    styles.ingCard,
                    entry.isReferenceIngredient && { borderColor: COLORS.primary, borderWidth: 1.5 },
                  ]}
                >
                  <View style={styles.ingTopRow}>
                    <View style={{ flex: 1, paddingRight: 8 }}>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 6, flexWrap: 'wrap' }}>
                        <Text style={styles.ingName}>{ing?.name ?? entry.item.genericIngredientId}</Text>
                        {entry.isReferenceIngredient ? (
                          <View style={styles.refTag}>
                            <Text style={styles.refTagText}>SCALING REF</Text>
                          </View>
                        ) : null}
                      </View>
                      <Text style={styles.ingMeta}>
                        Orig: {formatNumber(entry.originalQty, settings.decimalPrecision)}{' '}
                        {entry.item.unit}
                        {weightDisplays.length > 0 ? `  •  ${weightDisplays.join(' | ')}` : ''}
                      </Text>
                    </View>
                    <View style={{ alignItems: 'flex-end' }}>
                      <Text style={styles.scaledQtyText}>
                        {formatScaledQuantity(entry.scaledQty, settings.decimalPrecision)}{' '}
                        <Text style={styles.scaledUnitText}>{entry.item.unit}</Text>
                      </Text>
                    </View>
                  </View>

                  <View style={styles.ingBottomRow}>
                    <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                      <Pressable
                        onPress={() => setOverrideItem(entry.item)}
                        style={[
                          styles.pricePill,
                          {
                            backgroundColor: isCustomPrice ? COLORS.amberSoft : COLORS.sageSoft,
                          },
                        ]}
                      >
                        <Text
                          style={[
                            styles.pricePillText,
                            { color: isCustomPrice ? COLORS.amber : COLORS.sage },
                          ]}
                        >
                          {isCustomPrice ? 'Custom Price' : 'Generic Price'}
                        </Text>
                        <Feather
                          name="edit-2"
                          size={10}
                          color={isCustomPrice ? COLORS.amber : COLORS.sage}
                        />
                      </Pressable>
                      <Text style={styles.itemCostText}>
                        {costRes?.cost !== null && costRes?.cost !== undefined
                          ? `${settings.currency} ${formatNumber(costRes.cost, 2)}`
                          : 'No price'}
                      </Text>
                    </View>
                    <View>
                      {nutRes?.kcal !== null && nutRes?.kcal !== undefined ? (
                        <Text style={styles.itemKcalText}>{Math.round(nutRes.kcal)} kcal</Text>
                      ) : settings.warnMissingNutrition ? (
                        <View style={styles.missingNutPill}>
                          <Text style={styles.missingNutText}>Missing nutrition</Text>
                        </View>
                      ) : null}
                    </View>
                  </View>
                </View>
              );
            })}
          </View>
        ) : null}

        {/* TAB 2: COST & MACROS */}
        {activeTab === 'summary' ? (
          <View style={{ gap: SPACING.md }}>
            <View style={styles.card}>
              <View style={styles.scaleHeader}>
                <Text style={styles.sectionTitle}>Estimated Nutrition</Text>
                {settings.showNutritionSource && nutritionSummary.dataSources.length > 0 ? (
                  <View style={styles.sourcePill}>
                    <Text style={styles.sourcePillText}>
                      {nutritionSummary.dataSources.join(', ')}
                    </Text>
                  </View>
                ) : null}
              </View>

              <View style={styles.nutKpiRow}>
                <View style={styles.nutTile}>
                  <Text style={styles.kpiLabel}>Total Recipe</Text>
                  <Text style={styles.nutBigVal}>
                    {Math.round(nutritionSummary.totalKcal)} kcal
                  </Text>
                </View>
                <View style={[styles.nutTile, { backgroundColor: COLORS.sageSoft }]}>
                  <Text style={[styles.kpiLabel, { color: COLORS.sage }]}>
                    Per Serving {recipe.servings ? `(1/${recipe.servings})` : ''}
                  </Text>
                  <Text style={[styles.nutBigVal, { color: COLORS.sage }]}>
                    {nutritionSummary.kcalPerServing !== null
                      ? `${Math.round(nutritionSummary.kcalPerServing)} kcal`
                      : '—'}
                  </Text>
                </View>
              </View>

              <View style={styles.macroGrid}>
                <View style={styles.macroCell}>
                  <Text style={styles.macroLabel}>Protein</Text>
                  <Text style={styles.macroVal}>
                    {formatNumber(nutritionSummary.totalProteinG, 1)}g
                  </Text>
                </View>
                <View style={styles.macroCell}>
                  <Text style={styles.macroLabel}>Carbs</Text>
                  <Text style={styles.macroVal}>
                    {formatNumber(nutritionSummary.totalCarbsG, 1)}g
                  </Text>
                </View>
                <View style={styles.macroCell}>
                  <Text style={styles.macroLabel}>Fat</Text>
                  <Text style={styles.macroVal}>
                    {formatNumber(nutritionSummary.totalFatG, 1)}g
                  </Text>
                </View>
                <View style={styles.macroCell}>
                  <Text style={styles.macroLabel}>Fiber</Text>
                  <Text style={styles.macroVal}>
                    {formatNumber(nutritionSummary.totalFiberG, 1)}g
                  </Text>
                </View>
              </View>

              {nutritionSummary.missingIngredients.length > 0 ? (
                <View style={styles.warnBox}>
                  <Text style={styles.warnBoxTitle}>
                    Incomplete nutrition estimate (missing items not counted as zero):
                  </Text>
                  {nutritionSummary.missingIngredients.map((m) => (
                    <Text key={m.itemId} style={styles.warnBoxItem}>
                      &bull; {m.name}: {m.reason}
                    </Text>
                  ))}
                </View>
              ) : null}

              <Text style={styles.disclaimerText}>
                Nutritional values are offline estimates derived from scaled ingredient quantities.
              </Text>
            </View>

            {/* Cost Breakdown with single-recipe override */}
            <View style={styles.card}>
              <View style={styles.scaleHeader}>
                <Text style={styles.sectionTitle}>Cost Breakdown</Text>
                <Text style={styles.scaleFootnote}>
                  {costSummary.customPricedCount} custom &bull; {costSummary.genericPricedCount} generic
                </Text>
              </View>
              <Text style={styles.scaleFootnote}>
                Tap any row to set a custom price override for this recipe only.
              </Text>

              <View style={{ gap: 8, marginTop: 6 }}>
                {scaled.items.map((entry) => {
                  const ing = ingredientMap[entry.item.genericIngredientId];
                  const res = costSummary.itemCosts[entry.item.id];
                  const isCustom = entry.item.pricingSource === 'custom';
                  return (
                    <Pressable
                      key={entry.item.id}
                      onPress={() => setOverrideItem(entry.item)}
                      style={styles.costBreakdownRow}
                    >
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8, flex: 1 }}>
                        <Text style={styles.costRowName} numberOfLines={1}>
                          {ing?.name ?? entry.item.genericIngredientId}
                        </Text>
                        <View
                          style={[
                            styles.miniBadge,
                            { backgroundColor: isCustom ? COLORS.amberSoft : COLORS.sageSoft },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 10,
                              fontWeight: '700',
                              color: isCustom ? COLORS.amber : COLORS.sage,
                            }}
                          >
                            {isCustom ? 'Custom' : 'Generic'}
                          </Text>
                        </View>
                      </View>
                      <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                        <Text style={styles.costRowVal}>
                          {res?.cost !== null && res?.cost !== undefined
                            ? `${settings.currency} ${formatNumber(res.cost, 2)}`
                            : 'N/A'}
                        </Text>
                        <Text style={styles.overrideLink}>Override</Text>
                      </View>
                    </Pressable>
                  );
                })}
              </View>

              <View style={styles.totalCostFooter}>
                <Text style={styles.totalCostLabel}>Total Scaled Cost</Text>
                <Text style={styles.totalCostValue}>
                  {settings.currency} {formatNumber(costSummary.totalCost, 2)}
                </Text>
              </View>
            </View>
          </View>
        ) : null}

        {/* TAB 3: PREPARATION STEPS */}
        {activeTab === 'steps' ? (
          <View style={styles.card}>
            <Text style={styles.sectionTitle}>Preparation Steps</Text>
            {recipe.instructions.length === 0 ? (
              <Text style={styles.scaleFootnote}>
                No preparation steps added. Tap Edit to add instructions.
              </Text>
            ) : (
              <View style={{ gap: 12, marginTop: 4 }}>
                {recipe.instructions.map((step) => (
                  <View key={step.id} style={styles.stepRow}>
                    <View style={styles.stepNumBadge}>
                      <Text style={styles.stepNumText}>{step.stepNumber}</Text>
                    </View>
                    <Text style={styles.stepText}>{step.text}</Text>
                  </View>
                ))}
              </View>
            )}
          </View>
        ) : null}
      </ScrollView>

      {/* Reference Ingredient Selector Modal */}
      <Modal
        visible={refPickerVisible}
        transparent
        animationType="fade"
        onRequestClose={() => setRefPickerVisible(false)}
      >
        <Pressable
          style={styles.modalBackdrop}
          onPress={() => setRefPickerVisible(false)}
        >
          <Pressable style={styles.modalCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sectionTitle}>Select Scaling Ingredient</Text>
            <ScrollView style={{ maxHeight: 340, marginTop: 8 }}>
              {recipe.items.map((it) => {
                const ig = ingredientMap[it.genericIngredientId];
                const selected = it.id === currentRefItem?.id;
                return (
                  <Pressable
                    key={it.id}
                    onPress={() => handleSelectReferenceItem(it)}
                    style={[
                      styles.refModalOption,
                      selected && { backgroundColor: COLORS.primarySoft, borderColor: COLORS.primary },
                    ]}
                  >
                    <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.ink }}>
                      {ig?.name ?? it.genericIngredientId}
                    </Text>
                    <Text style={{ fontSize: 12, color: COLORS.muted, fontVariant: ['tabular-nums'] }}>
                      Orig: {it.originalQty} {it.unit}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* Single-Recipe Price Override Bottom Sheet */}
      <PriceOverrideSheet
        visible={overrideItem !== null}
        recipeName={recipe.name}
        item={overrideItem}
        scaledQty={overrideItem ? overrideItem.originalQty * scaled.factor : 0}
        ingredient={overrideItem ? ingredientMap[overrideItem.genericIngredientId] : undefined}
        currency={settings.currency}
        precision={settings.decimalPrecision}
        onClose={() => setOverrideItem(null)}
        onSave={async (update) => {
          if (!overrideItem) return;
          await updateItemPricing(recipe.id, overrideItem.id, update);
        }}
      />
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  topBar: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.md,
    paddingVertical: SPACING.sm,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4 },
  backText: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  topActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  editBtn: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  editBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  shareBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  shareBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.white },
  scrollContent: { padding: SPACING.md, gap: SPACING.md, paddingBottom: 36 },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: SPACING.sm,
  },
  heroHeader: { flexDirection: 'row', justifyContent: 'space-between', gap: 10 },
  titleRow: { flexDirection: 'row', alignItems: 'center', gap: 8, flexWrap: 'wrap' },
  recipeTitle: { fontSize: 18, fontWeight: '800', color: COLORS.ink },
  catPill: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  catPillText: { fontSize: 11, fontWeight: '700', color: COLORS.primary },
  description: { fontSize: 12, color: COLORS.muted, marginTop: 4 },
  servingsBox: { alignItems: 'flex-end' },
  servingsLabel: { fontSize: 10, color: COLORS.muted },
  servingsValue: { fontSize: 15, fontWeight: '800', color: COLORS.ink, fontVariant: ['tabular-nums'] },
  kpiGrid: { flexDirection: 'row', gap: 8 },
  kpiTile: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.md,
    padding: 10,
  },
  kpiLabel: { fontSize: 10, color: COLORS.muted, fontWeight: '600' },
  kpiVal: { fontSize: 13, fontWeight: '800', color: COLORS.ink, marginTop: 2, fontVariant: ['tabular-nums'] },
  scaleHeader: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  factorBadge: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.sm,
    paddingHorizontal: 7,
    paddingVertical: 2,
  },
  factorBadgeText: { fontSize: 11, fontWeight: '800', color: COLORS.primary, fontVariant: ['tabular-nums'] },
  segmented: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.sm,
    padding: 2,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  segBtn: { paddingHorizontal: 10, paddingVertical: 5, borderRadius: 6 },
  segBtnActive: { backgroundColor: COLORS.surface },
  segText: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  segTextActive: { color: COLORS.ink },
  presetWrap: { flexDirection: 'row', flexWrap: 'wrap', gap: 6 },
  presetBtn: { borderWidth: 1, borderRadius: RADII.sm, paddingHorizontal: 11, paddingVertical: 7 },
  presetText: { fontSize: 12, fontWeight: '700', fontVariant: ['tabular-nums'] },
  customScaleBox: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  customScaleInput: {
    minWidth: 38,
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.ink,
    padding: 2,
    textAlign: 'center',
    fontVariant: ['tabular-nums'],
  },
  refScaleRow: {
    flexDirection: 'row',
    gap: 8,
    backgroundColor: COLORS.surfaceAlt,
    padding: 10,
    borderRadius: RADII.md,
  },
  refSelector: { flex: 1 },
  refLabel: { fontSize: 10, fontWeight: '700', color: COLORS.muted, marginBottom: 4 },
  refSelectorValueRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 9,
  },
  refSelectorValue: { fontSize: 12, fontWeight: '700', color: COLORS.ink, flex: 1 },
  targetBox: { width: 104 },
  targetInput: {
    backgroundColor: COLORS.white,
    borderWidth: 1.5,
    borderColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 13,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  scaleFooter: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  scaleFootnote: { fontSize: 11, color: COLORS.muted },
  resetLink: { fontSize: 11, fontWeight: '800', color: COLORS.primary, textDecorationLine: 'underline' },
  subTabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.md,
    padding: 4,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
  subTab: { flex: 1, alignItems: 'center', paddingVertical: 8, borderRadius: RADII.sm },
  subTabActive: { backgroundColor: COLORS.surface },
  subTabText: { fontSize: 12, fontWeight: '700', color: COLORS.muted },
  subTabTextActive: { color: COLORS.ink },
  ingCard: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 12,
    gap: 8,
  },
  ingTopRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  ingName: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  refTag: { backgroundColor: COLORS.primarySoft, borderRadius: 4, paddingHorizontal: 6, paddingVertical: 1 },
  refTagText: { fontSize: 9, fontWeight: '800', color: COLORS.primary },
  ingMeta: { fontSize: 11, color: COLORS.muted, marginTop: 3, fontVariant: ['tabular-nums'] },
  scaledQtyText: { fontSize: 16, fontWeight: '800', color: COLORS.primary, fontVariant: ['tabular-nums'] },
  scaledUnitText: { fontSize: 12, fontWeight: '700' },
  ingBottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.surfaceAlt,
  },
  pricePill: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    borderRadius: 6,
    paddingHorizontal: 8,
    paddingVertical: 3,
  },
  pricePillText: { fontSize: 11, fontWeight: '700' },
  itemCostText: { fontSize: 12, fontWeight: '700', color: COLORS.ink, fontVariant: ['tabular-nums'] },
  itemKcalText: { fontSize: 12, fontWeight: '700', color: COLORS.sage, fontVariant: ['tabular-nums'] },
  missingNutPill: { backgroundColor: COLORS.amberSoft, borderRadius: 6, paddingHorizontal: 7, paddingVertical: 2 },
  missingNutText: { fontSize: 10, fontWeight: '700', color: COLORS.amber },
  sourcePill: { backgroundColor: COLORS.sageSoft, borderRadius: RADII.pill, paddingHorizontal: 8, paddingVertical: 3 },
  sourcePillText: { fontSize: 10, fontWeight: '700', color: COLORS.sage },
  nutKpiRow: { flexDirection: 'row', gap: 10 },
  nutTile: { flex: 1, backgroundColor: COLORS.surfaceAlt, borderRadius: RADII.md, padding: 12 },
  nutBigVal: { fontSize: 18, fontWeight: '800', color: COLORS.ink, marginTop: 2, fontVariant: ['tabular-nums'] },
  macroGrid: { flexDirection: 'row', gap: 8 },
  macroCell: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingVertical: 10,
    alignItems: 'center',
  },
  macroLabel: { fontSize: 10, color: COLORS.muted, fontWeight: '600' },
  macroVal: { fontSize: 13, fontWeight: '800', color: COLORS.ink, marginTop: 2, fontVariant: ['tabular-nums'] },
  warnBox: { backgroundColor: COLORS.amberSoft, borderRadius: RADII.md, padding: 10, gap: 3 },
  warnBoxTitle: { fontSize: 11, fontWeight: '800', color: COLORS.amber },
  warnBoxItem: { fontSize: 11, color: COLORS.amber },
  disclaimerText: { fontSize: 11, color: COLORS.muted },
  costBreakdownRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceAlt,
  },
  costRowName: { fontSize: 13, fontWeight: '600', color: COLORS.ink, flexShrink: 1 },
  miniBadge: { borderRadius: 4, paddingHorizontal: 6, paddingVertical: 2 },
  costRowVal: { fontSize: 13, fontWeight: '700', color: COLORS.ink, fontVariant: ['tabular-nums'] },
  overrideLink: { fontSize: 11, fontWeight: '700', color: COLORS.primary, textDecorationLine: 'underline' },
  totalCostFooter: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 10,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
  },
  totalCostLabel: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  totalCostValue: { fontSize: 16, fontWeight: '800', color: COLORS.primary, fontVariant: ['tabular-nums'] },
  stepRow: { flexDirection: 'row', gap: 10, alignItems: 'flex-start' },
  stepNumBadge: {
    width: 24,
    height: 24,
    borderRadius: 12,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepNumText: { fontSize: 12, fontWeight: '800', color: COLORS.primary },
  stepText: { flex: 1, fontSize: 13, color: COLORS.ink, lineHeight: 19 },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'center', padding: SPACING.lg },
  modalCard: { backgroundColor: COLORS.surface, borderRadius: RADII.xl, padding: SPACING.lg },
  refModalOption: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    padding: 12,
    borderRadius: RADII.md,
    borderWidth: 1,
    borderColor: COLORS.border,
    marginBottom: 8,
  },
});
