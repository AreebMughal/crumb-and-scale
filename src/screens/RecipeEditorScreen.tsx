import { Feather } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  Image,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ALL_UNITS } from '../engines/units';
import { pickRecipeImage } from '../services/nativeIO';
import { useAppStore } from '../store/useAppStore';
import { COLORS, RADII, SPACING } from '../theme/tokens';
import {
  GenericIngredient,
  MeasurementUnit,
  Recipe,
  RecipeIngredient,
} from '../types/domain';
import { createId } from '../utils/id';

interface RecipeEditorScreenProps {
  recipeId: string | null; // null = create new recipe
  onCancel: () => void;
  onSaved: (savedId: string) => void;
}

interface DraftItem {
  id: string;
  genericIngredientId: string;
  qtyText: string;
  unit: MeasurementUnit;
  existingMeta?: Pick<
    RecipeIngredient,
    'pricingSource' | 'customPurchaseQty' | 'customPurchaseUnit' | 'customPrice'
  >;
}

interface DraftStep {
  id: string;
  text: string;
}

export const RecipeEditorScreen: React.FC<RecipeEditorScreenProps> = ({
  recipeId,
  onCancel,
  onSaved,
}) => {
  const { recipes, categories, ingredients, saveRecipe, createCategory } = useAppStore();
  const existing = recipeId ? recipes.find((r) => r.id === recipeId) ?? null : null;

  const [name, setName] = useState(existing?.name ?? '');
  const [description, setDescription] = useState(existing?.description ?? '');
  const [categoryId, setCategoryId] = useState(
    existing?.categoryId ?? categories[0]?.id ?? 'cat_cakes'
  );
  const [servingsText, setServingsText] = useState(
    existing?.servings ? String(existing.servings) : ''
  );
  const [imageUri, setImageUri] = useState<string | null>(existing?.imageUri ?? null);

  const [items, setItems] = useState<DraftItem[]>(() => {
    if (existing && existing.items.length > 0) {
      return existing.items.map((it) => ({
        id: it.id,
        genericIngredientId: it.genericIngredientId,
        qtyText: String(it.originalQty),
        unit: it.unit,
        existingMeta: {
          pricingSource: it.pricingSource,
          customPurchaseQty: it.customPurchaseQty,
          customPurchaseUnit: it.customPurchaseUnit,
          customPrice: it.customPrice,
        },
      }));
    }
    const starter = ingredients[0];
    return starter
      ? [
          {
            id: createId('ri'),
            genericIngredientId: starter.id,
            qtyText: '100',
            unit: starter.defaultUnit,
          },
        ]
      : [];
  });

  const [steps, setSteps] = useState<DraftStep[]>(() => {
    if (existing && existing.instructions.length > 0) {
      return existing.instructions.map((s) => ({ id: s.id, text: s.text }));
    }
    return [{ id: createId('st'), text: '' }];
  });

  const [pickerItemIdx, setPickerItemIdx] = useState<number | null>(null);
  const [ingQuery, setIngQuery] = useState('');
  const [newCatModal, setNewCatModal] = useState(false);
  const [newCatName, setNewCatName] = useState('');
  const [saving, setSaving] = useState(false);

  const ingredientMap = useMemo(() => {
    const map: Record<string, GenericIngredient> = {};
    for (const ing of ingredients) map[ing.id] = ing;
    return map;
  }, [ingredients]);

  const filteredPickerIngredients = useMemo(() => {
    const q = ingQuery.trim().toLowerCase();
    return ingredients.filter(
      (i) => !q || i.name.toLowerCase().includes(q) || i.brandNotes.toLowerCase().includes(q)
    );
  }, [ingredients, ingQuery]);

  const handleAddIngredient = () => {
    const first = ingredients[0];
    if (!first) {
      Alert.alert('No Ingredients', 'Please add an ingredient in the Ingredient DB tab first.');
      return;
    }
    setItems((prev) => [
      ...prev,
      {
        id: createId('ri'),
        genericIngredientId: first.id,
        qtyText: '100',
        unit: first.defaultUnit,
      },
    ]);
  };

  const handleAddStep = () => {
    setSteps((prev) => [...prev, { id: createId('st'), text: '' }]);
  };

  const handleMoveStep = (index: number, dir: -1 | 1) => {
    const target = index + dir;
    if (target < 0 || target >= steps.length) return;
    setSteps((prev) => {
      const copy = [...prev];
      const temp = copy[index];
      copy[index] = copy[target];
      copy[target] = temp;
      return copy;
    });
  };

  const handlePickPhoto = async () => {
    const uri = await pickRecipeImage();
    if (uri) setImageUri(uri);
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Recipe Name Required', 'Please enter a name for this recipe.');
      return;
    }
    if (items.length === 0) {
      Alert.alert('Ingredients Required', 'Please add at least one ingredient.');
      return;
    }

    const parsedItems: RecipeIngredient[] = [];
    const targetRecipeId = existing?.id ?? createId('rec');

    for (let i = 0; i < items.length; i++) {
      const row = items[i];
      const qty = parseFloat(row.qtyText);
      if (!Number.isFinite(qty) || qty <= 0) {
        const ingName = ingredientMap[row.genericIngredientId]?.name ?? 'Ingredient';
        Alert.alert('Invalid Quantity', `Enter a quantity greater than 0 for ${ingName}.`);
        return;
      }
      parsedItems.push({
        id: row.id,
        recipeId: targetRecipeId,
        genericIngredientId: row.genericIngredientId,
        sortOrder: i + 1,
        originalQty: qty,
        unit: row.unit,
        pricingSource: row.existingMeta?.pricingSource ?? 'generic',
        customPurchaseQty: row.existingMeta?.customPurchaseQty ?? null,
        customPurchaseUnit: row.existingMeta?.customPurchaseUnit ?? null,
        customPrice: row.existingMeta?.customPrice ?? null,
      });
    }

    const servingsVal = servingsText.trim() ? parseInt(servingsText, 10) : null;
    if (servingsVal !== null && (!Number.isFinite(servingsVal) || servingsVal <= 0)) {
      Alert.alert('Invalid Servings', 'Servings must be a positive whole number.');
      return;
    }

    const cleanedSteps = steps
      .map((s) => ({ ...s, text: s.text.trim() }))
      .filter((s) => s.text.length > 0)
      .map((s, idx) => ({
        id: s.id,
        recipeId: targetRecipeId,
        stepNumber: idx + 1,
        text: s.text,
      }));

    const now = new Date().toISOString();
    const recipeToSave: Recipe = {
      id: targetRecipeId,
      name: name.trim(),
      description: description.trim(),
      categoryId,
      servings: servingsVal,
      imageUri,
      scaling: existing?.scaling ?? {
        mode: 'quick',
        quickMultiplier: 1,
        referenceItemId: null,
        targetQuantity: null,
      },
      items: parsedItems,
      instructions: cleanedSteps,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    setSaving(true);
    try {
      await saveRecipe(recipeToSave);
      onSaved(recipeToSave.id);
    } finally {
      setSaving(false);
    }
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <Pressable onPress={onCancel}>
          <Text style={styles.cancelText}>Cancel</Text>
        </Pressable>
        <Text style={styles.headerTitle}>
          {existing ? 'Edit Recipe' : 'New Recipe'}
        </Text>
        <Pressable
          onPress={handleSave}
          disabled={saving}
          style={[styles.saveBtn, saving && { opacity: 0.6 }]}
        >
          <Text style={styles.saveBtnText}>{saving ? 'Saving...' : 'Save'}</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        {/* Basic Metadata */}
        <View style={styles.card}>
          <Text style={styles.label}>Recipe Name *</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Almond Cake"
            style={styles.input}
          />

          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Servings (optional)</Text>
              <TextInput
                value={servingsText}
                onChangeText={setServingsText}
                keyboardType="number-pad"
                placeholder="e.g. 8"
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1, justifyContent: 'flex-end' }}>
              <Pressable onPress={handlePickPhoto} style={styles.photoBtn}>
                <Feather name="image" size={14} color={COLORS.primary} />
                <Text style={styles.photoBtnText}>
                  {imageUri ? 'Change Photo' : 'Add Photo'}
                </Text>
              </Pressable>
            </View>
          </View>

          {imageUri ? (
            <View style={{ position: 'relative' }}>
              <Image source={{ uri: imageUri }} style={styles.previewImg} />
              <Pressable
                onPress={() => setImageUri(null)}
                style={styles.removePhotoBadge}
              >
                <Feather name="x" size={14} color={COLORS.white} />
              </Pressable>
            </View>
          ) : null}

          <View style={styles.rowBetween}>
            <Text style={styles.label}>Category</Text>
            <Pressable onPress={() => setNewCatModal(true)}>
              <Text style={styles.addLink}>+ Category</Text>
            </Pressable>
          </View>
          <ScrollView
            horizontal
            showsHorizontalScrollIndicator={false}
            contentContainerStyle={{ gap: 8 }}
          >
            {categories.map((c) => {
              const active = c.id === categoryId;
              return (
                <Pressable
                  key={c.id}
                  onPress={() => setCategoryId(c.id)}
                  style={[
                    styles.catChip,
                    active
                      ? { backgroundColor: COLORS.primary, borderColor: COLORS.primary }
                      : { backgroundColor: COLORS.bg, borderColor: COLORS.border },
                  ]}
                >
                  <Text
                    style={{
                      fontSize: 12,
                      fontWeight: '700',
                      color: active ? COLORS.white : COLORS.ink,
                    }}
                  >
                    {c.name}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>

          <Text style={styles.label}>Description (optional)</Text>
          <TextInput
            value={description}
            onChangeText={setDescription}
            placeholder="Short notes about texture, pan size, or flavor..."
            multiline
            style={[styles.input, { minHeight: 56, textAlignVertical: 'top' }]}
          />
        </View>

        {/* Ingredients Section (Clean: NO prices displayed here) */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Ingredients ({items.length})</Text>
            <Pressable onPress={handleAddIngredient} style={styles.addPillBtn}>
              <Feather name="plus" size={13} color={COLORS.primary} />
              <Text style={styles.addPillText}>Add Ingredient</Text>
            </Pressable>
          </View>

          {items.map((row, idx) => {
            const ing = ingredientMap[row.genericIngredientId];
            return (
              <View key={row.id} style={styles.itemRowCard}>
                <View style={styles.itemHeaderRow}>
                  <Pressable
                    onPress={() => {
                      setIngQuery('');
                      setPickerItemIdx(idx);
                    }}
                    style={styles.ingPickerBtn}
                  >
                    <Text style={styles.ingPickerText} numberOfLines={1}>
                      {ing?.name ?? 'Select ingredient'}
                    </Text>
                    <Feather name="chevron-down" size={15} color={COLORS.muted} />
                  </Pressable>
                  <Pressable
                    onPress={() =>
                      setItems((prev) => prev.filter((_, i) => i !== idx))
                    }
                    hitSlop={8}
                    style={styles.removeIconBtn}
                  >
                    <Feather name="trash-2" size={15} color={COLORS.muted} />
                  </Pressable>
                </View>

                <View style={styles.qtyUnitRow}>
                  <TextInput
                    value={row.qtyText}
                    onChangeText={(t) =>
                      setItems((prev) =>
                        prev.map((it, i) => (i === idx ? { ...it, qtyText: t } : it))
                      )
                    }
                    keyboardType="decimal-pad"
                    placeholder="Qty"
                    style={styles.qtyInput}
                  />
                  <ScrollView
                    horizontal
                    showsHorizontalScrollIndicator={false}
                    contentContainerStyle={{ gap: 6, alignItems: 'center' }}
                  >
                    {ALL_UNITS.map((u) => {
                      const active = row.unit === u;
                      return (
                        <Pressable
                          key={u}
                          onPress={() =>
                            setItems((prev) =>
                              prev.map((it, i) => (i === idx ? { ...it, unit: u } : it))
                            )
                          }
                          style={[
                            styles.unitChip,
                            active
                              ? { backgroundColor: COLORS.primary, borderColor: COLORS.primary }
                              : { backgroundColor: COLORS.white, borderColor: COLORS.border },
                          ]}
                        >
                          <Text
                            style={{
                              fontSize: 12,
                              fontWeight: '700',
                              color: active ? COLORS.white : COLORS.ink,
                            }}
                          >
                            {u}
                          </Text>
                        </Pressable>
                      );
                    })}
                  </ScrollView>
                </View>
              </View>
            );
          })}
        </View>

        {/* Preparation Steps Section */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Preparation Steps ({steps.length})</Text>
            <Pressable onPress={handleAddStep} style={styles.addPillBtn}>
              <Feather name="plus" size={13} color={COLORS.primary} />
              <Text style={styles.addPillText}>Add Step</Text>
            </Pressable>
          </View>

          {steps.length === 0 ? (
            <Text style={{ fontSize: 12, color: COLORS.muted, paddingVertical: 8 }}>
              No steps yet. Tap &ldquo;+ Add Step&rdquo; above to add instructions.
            </Text>
          ) : null}

          {steps.map((step, sIdx) => (
            <View key={step.id} style={styles.stepCard}>
              <View style={styles.stepBadgeCol}>
                <View style={styles.stepBadge}>
                  <Text style={styles.stepBadgeText}>{sIdx + 1}</Text>
                </View>
                {sIdx > 0 ? (
                  <Pressable onPress={() => handleMoveStep(sIdx, -1)} hitSlop={6}>
                    <Feather name="chevron-up" size={14} color={COLORS.muted} />
                  </Pressable>
                ) : null}
                {sIdx < steps.length - 1 ? (
                  <Pressable onPress={() => handleMoveStep(sIdx, 1)} hitSlop={6}>
                    <Feather name="chevron-down" size={14} color={COLORS.muted} />
                  </Pressable>
                ) : null}
              </View>
              <TextInput
                value={step.text}
                onChangeText={(t) =>
                  setSteps((prev) =>
                    prev.map((st, i) => (i === sIdx ? { ...st, text: t } : st))
                  )
                }
                placeholder={`Describe step ${sIdx + 1}...`}
                multiline
                style={styles.stepInput}
              />
              <Pressable
                onPress={() =>
                  setSteps((prev) => prev.filter((_, i) => i !== sIdx))
                }
                hitSlop={8}
                style={{ paddingTop: 4 }}
              >
                <Feather name="x" size={16} color={COLORS.muted} />
              </Pressable>
            </View>
          ))}
        </View>
      </ScrollView>

      {/* Ingredient Selector Modal */}
      <Modal
        visible={pickerItemIdx !== null}
        transparent
        animationType="slide"
        onRequestClose={() => setPickerItemIdx(null)}
      >
        <Pressable style={styles.modalBackdrop} onPress={() => setPickerItemIdx(null)}>
          <Pressable style={styles.pickerSheet} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sectionTitle}>Choose Ingredient</Text>
            <TextInput
              value={ingQuery}
              onChangeText={setIngQuery}
              placeholder="Search generic ingredients..."
              style={[styles.input, { marginTop: 8 }]}
            />
            <ScrollView style={{ maxHeight: 360, marginTop: 10 }}>
              {filteredPickerIngredients.map((ig) => (
                <Pressable
                  key={ig.id}
                  onPress={() => {
                    if (pickerItemIdx === null) return;
                    setItems((prev) =>
                      prev.map((row, idx) =>
                        idx === pickerItemIdx
                          ? { ...row, genericIngredientId: ig.id, unit: ig.defaultUnit }
                          : row
                      )
                    );
                    setPickerItemIdx(null);
                  }}
                  style={styles.pickerRow}
                >
                  <Text style={{ fontSize: 14, fontWeight: '700', color: COLORS.ink }}>
                    {ig.name}
                  </Text>
                  <Text style={{ fontSize: 12, color: COLORS.muted }}>
                    Default: {ig.defaultUnit}
                  </Text>
                </Pressable>
              ))}
            </ScrollView>
          </Pressable>
        </Pressable>
      </Modal>

      {/* New Category Modal */}
      <Modal
        visible={newCatModal}
        transparent
        animationType="fade"
        onRequestClose={() => setNewCatModal(false)}
      >
        <Pressable style={styles.modalCenterBackdrop} onPress={() => setNewCatModal(false)}>
          <Pressable style={styles.modalCenterCard} onPress={(e) => e.stopPropagation()}>
            <Text style={styles.sectionTitle}>New Category</Text>
            <TextInput
              value={newCatName}
              onChangeText={setNewCatName}
              placeholder="e.g. Pastries"
              style={[styles.input, { marginTop: 10 }]}
            />
            <View style={{ flexDirection: 'row', gap: 10, marginTop: 14 }}>
              <Pressable
                onPress={() => setNewCatModal(false)}
                style={[styles.modalBtn, { backgroundColor: COLORS.surfaceAlt }]}
              >
                <Text style={{ fontWeight: '700', color: COLORS.ink }}>Cancel</Text>
              </Pressable>
              <Pressable
                onPress={async () => {
                  if (!newCatName.trim()) return;
                  const created = await createCategory(newCatName.trim());
                  setCategoryId(created.id);
                  setNewCatName('');
                  setNewCatModal(false);
                }}
                style={[styles.modalBtn, { backgroundColor: COLORS.primary }]}
              >
                <Text style={{ fontWeight: '700', color: COLORS.white }}>Add</Text>
              </Pressable>
            </View>
          </Pressable>
        </Pressable>
      </Modal>
    </View>
  );
};

const styles = StyleSheet.create({
  container: { flex: 1, backgroundColor: COLORS.bg },
  header: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingHorizontal: SPACING.lg,
    paddingVertical: SPACING.md,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.border,
    backgroundColor: COLORS.bg,
  },
  cancelText: { fontSize: 14, fontWeight: '600', color: COLORS.muted },
  headerTitle: { fontSize: 16, fontWeight: '800', color: COLORS.ink },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.sm,
    paddingHorizontal: 14,
    paddingVertical: 7,
  },
  saveBtnText: { fontSize: 13, fontWeight: '800', color: COLORS.white },
  scrollContent: { padding: SPACING.md, gap: SPACING.md, paddingBottom: 40 },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 10,
  },
  label: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  sectionTitle: { fontSize: 15, fontWeight: '800', color: COLORS.ink },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 9,
    fontSize: 14,
    color: COLORS.ink,
    backgroundColor: COLORS.bg,
  },
  row2: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  photoBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'center',
    gap: 6,
    borderWidth: 1,
    borderStyle: 'dashed',
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.sm,
    paddingVertical: 10,
  },
  photoBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  previewImg: { width: '100%', height: 130, borderRadius: RADII.md },
  removePhotoBadge: {
    position: 'absolute',
    top: 8,
    right: 8,
    backgroundColor: 'rgba(0,0,0,0.6)',
    borderRadius: 14,
    padding: 5,
  },
  addLink: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  catChip: { borderWidth: 1, borderRadius: RADII.pill, paddingHorizontal: 12, paddingVertical: 6 },
  addPillBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 4,
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  addPillText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  itemRowCard: {
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 10,
    gap: 8,
  },
  itemHeaderRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  ingPickerBtn: {
    flex: 1,
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  ingPickerText: { fontSize: 13, fontWeight: '700', color: COLORS.ink, flex: 1 },
  removeIconBtn: { padding: 4 },
  qtyUnitRow: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  qtyInput: {
    width: 84,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 7,
    fontSize: 14,
    fontWeight: '800',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  unitChip: { borderWidth: 1, borderRadius: RADII.sm, paddingHorizontal: 10, paddingVertical: 7 },
  stepCard: {
    flexDirection: 'row',
    alignItems: 'flex-start',
    gap: 8,
    backgroundColor: COLORS.bg,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 10,
  },
  stepBadgeCol: { alignItems: 'center', gap: 4, paddingTop: 2 },
  stepBadge: {
    width: 22,
    height: 22,
    borderRadius: 11,
    backgroundColor: COLORS.primarySoft,
    alignItems: 'center',
    justifyContent: 'center',
  },
  stepBadgeText: { fontSize: 11, fontWeight: '800', color: COLORS.primary },
  stepInput: {
    flex: 1,
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 13,
    color: COLORS.ink,
    minHeight: 54,
    textAlignVertical: 'top',
  },
  modalBackdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  pickerSheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: SPACING.lg,
  },
  pickerRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingVertical: 12,
    borderBottomWidth: 1,
    borderBottomColor: COLORS.surfaceAlt,
  },
  modalCenterBackdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'center',
    padding: SPACING.lg,
  },
  modalCenterCard: {
    backgroundColor: COLORS.surface,
    borderRadius: RADII.lg,
    padding: SPACING.lg,
  },
  modalBtn: { flex: 1, borderRadius: RADII.sm, paddingVertical: 11, alignItems: 'center' },
});
