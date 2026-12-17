import React, { useState } from 'react';
import {
  Alert,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { ALL_UNITS } from '../engines/units';
import { useAppStore } from '../store/useAppStore';
import { COLORS, RADII, SPACING } from '../theme/tokens';
import { GenericIngredient, MeasurementUnit } from '../types/domain';
import { createId } from '../utils/id';

interface IngredientEditorScreenProps {
  ingredientId: string | null; // null = create new
  onCancel: () => void;
  onSaved: () => void;
}

export const IngredientEditorScreen: React.FC<IngredientEditorScreenProps> = ({
  ingredientId,
  onCancel,
  onSaved,
}) => {
  const { ingredients, settings, saveIngredient, deleteIngredient } = useAppStore();
  const existing = ingredientId
    ? ingredients.find((i) => i.id === ingredientId) ?? null
    : null;

  const [name, setName] = useState(existing?.name ?? '');
  const [brandNotes, setBrandNotes] = useState(existing?.brandNotes ?? '');
  const [defaultUnit, setDefaultUnit] = useState<MeasurementUnit>(
    existing?.defaultUnit ?? 'g'
  );
  const [purchaseQty, setPurchaseQty] = useState(
    String(existing?.purchaseQty ?? 1000)
  );
  const [purchaseUnit, setPurchaseUnit] = useState<MeasurementUnit>(
    existing?.purchaseUnit ?? 'g'
  );
  const [purchasePrice, setPurchasePrice] = useState(
    String(existing?.purchasePrice ?? 0)
  );
  const [densityText, setDensityText] = useState(
    existing?.densityGPerMl !== null && existing?.densityGPerMl !== undefined
      ? String(existing.densityGPerMl)
      : ''
  );
  const [gramsPerPieceText, setGramsPerPieceText] = useState(
    existing?.gramsPerPiece !== null && existing?.gramsPerPiece !== undefined
      ? String(existing.gramsPerPiece)
      : ''
  );

  const [hasNutrition, setHasNutrition] = useState(existing?.nutrition !== null && existing !== null ? true : existing === null ? false : false);
  const [kcalText, setKcalText] = useState(
    existing?.nutrition ? String(existing.nutrition.kcalPer100g) : ''
  );
  const [proteinText, setProteinText] = useState(
    existing?.nutrition?.proteinPer100g !== null && existing?.nutrition?.proteinPer100g !== undefined
      ? String(existing.nutrition.proteinPer100g)
      : ''
  );
  const [carbsText, setCarbsText] = useState(
    existing?.nutrition?.carbsPer100g !== null && existing?.nutrition?.carbsPer100g !== undefined
      ? String(existing.nutrition.carbsPer100g)
      : ''
  );
  const [fatText, setFatText] = useState(
    existing?.nutrition?.fatPer100g !== null && existing?.nutrition?.fatPer100g !== undefined
      ? String(existing.nutrition.fatPer100g)
      : ''
  );
  const [fiberText, setFiberText] = useState(
    existing?.nutrition?.fiberPer100g !== null && existing?.nutrition?.fiberPer100g !== undefined
      ? String(existing.nutrition.fiberPer100g)
      : ''
  );
  const [dataSource, setDataSource] = useState(
    existing?.nutrition?.dataSource ?? 'Custom'
  );

  const parseOpt = (val: string): number | null => {
    const trimmed = val.trim();
    if (!trimmed) return null;
    const n = parseFloat(trimmed);
    return Number.isFinite(n) && n >= 0 ? n : null;
  };

  const handleSave = async () => {
    if (!name.trim()) {
      Alert.alert('Name Required', 'Enter an ingredient name.');
      return;
    }
    const pQty = parseFloat(purchaseQty);
    const pPrice = parseFloat(purchasePrice);
    if (!Number.isFinite(pQty) || pQty <= 0) {
      Alert.alert('Invalid Purchase Quantity', 'Must be greater than 0.');
      return;
    }
    if (!Number.isFinite(pPrice) || pPrice < 0) {
      Alert.alert('Invalid Price', 'Price must be 0 or higher.');
      return;
    }

    let nutrition = null;
    if (hasNutrition) {
      const kcal = parseFloat(kcalText);
      if (!Number.isFinite(kcal) || kcal < 0) {
        Alert.alert('Invalid Calories', 'Enter calories per 100g (0 or higher).');
        return;
      }
      nutrition = {
        kcalPer100g: kcal,
        proteinPer100g: parseOpt(proteinText),
        carbsPer100g: parseOpt(carbsText),
        fatPer100g: parseOpt(fatText),
        fiberPer100g: parseOpt(fiberText),
        dataSource: dataSource.trim() || 'Custom',
        referenceQtyG: 100,
        lastUpdated: new Date().toISOString(),
      };
    }

    const density = parseOpt(densityText);
    const gPerPc = parseOpt(gramsPerPieceText);
    const now = new Date().toISOString();

    const record: GenericIngredient = {
      id: existing?.id ?? createId('ing'),
      name: name.trim(),
      defaultUnit,
      purchaseQty: pQty,
      purchaseUnit,
      purchasePrice: pPrice,
      brandNotes: brandNotes.trim(),
      densityGPerMl: density && density > 0 ? density : null,
      gramsPerPiece: gPerPc && gPerPc > 0 ? gPerPc : null,
      nutrition,
      createdAt: existing?.createdAt ?? now,
      updatedAt: now,
    };

    await saveIngredient(record);
    onSaved();
  };

  const handleDelete = () => {
    if (!existing) return;
    Alert.alert('Delete Ingredient?', `Remove "${existing.name}"?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const res = await deleteIngredient(existing.id);
          if (!res.deleted) {
            Alert.alert('Cannot Delete', res.reason ?? 'Ingredient is used in recipes.');
            return;
          }
          onSaved();
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <Pressable onPress={onCancel}>
          <Text style={styles.cancelText}>Back</Text>
        </Pressable>
        <Text style={styles.headerTitle}>
          {existing ? 'Edit Ingredient' : 'New Ingredient'}
        </Text>
        <Pressable onPress={handleSave} style={styles.saveBtn}>
          <Text style={styles.saveBtnText}>Save</Text>
        </Pressable>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        keyboardShouldPersistTaps="handled"
        showsVerticalScrollIndicator={false}
      >
        <View style={styles.card}>
          <Text style={styles.label}>Ingredient Name *</Text>
          <TextInput
            value={name}
            onChangeText={setName}
            placeholder="e.g. Butter (Unsalted)"
            style={styles.input}
          />

          <Text style={styles.label}>Brand / Notes (optional)</Text>
          <TextInput
            value={brandNotes}
            onChangeText={setBrandNotes}
            placeholder="Brand, grade, or packaging notes"
            style={styles.input}
          />

          <Text style={styles.label}>Default Recipe Unit</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {ALL_UNITS.map((u) => {
              const active = defaultUnit === u;
              return (
                <Pressable
                  key={u}
                  onPress={() => setDefaultUnit(u)}
                  style={[styles.unitChip, active && styles.unitChipActive]}
                >
                  <Text style={[styles.unitText, active && { color: COLORS.white }]}>
                    {u}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Generic Pricing</Text>
          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Purchase Qty</Text>
              <TextInput
                value={purchaseQty}
                onChangeText={setPurchaseQty}
                keyboardType="decimal-pad"
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Generic Price ({settings.currency})</Text>
              <TextInput
                value={purchasePrice}
                onChangeText={setPurchasePrice}
                keyboardType="decimal-pad"
                style={[styles.input, { borderColor: COLORS.primary }]}
              />
            </View>
          </View>
          <Text style={styles.label}>Purchase Unit</Text>
          <ScrollView horizontal showsHorizontalScrollIndicator={false} contentContainerStyle={{ gap: 6 }}>
            {ALL_UNITS.map((u) => {
              const active = purchaseUnit === u;
              return (
                <Pressable
                  key={u}
                  onPress={() => setPurchaseUnit(u)}
                  style={[styles.unitChip, active && styles.unitChipActive]}
                >
                  <Text style={[styles.unitText, active && { color: COLORS.white }]}>
                    {u}
                  </Text>
                </Pressable>
              );
            })}
          </ScrollView>
          <Text style={styles.hint}>
            Updating this generic price updates all recipes using Generic pricing. Custom recipe prices stay unchanged.
          </Text>
        </View>

        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Conversions (Optional)</Text>
          <View style={styles.row2}>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Density (g per ml)</Text>
              <TextInput
                value={densityText}
                onChangeText={setDensityText}
                keyboardType="decimal-pad"
                placeholder="e.g. 0.529"
                style={styles.input}
              />
            </View>
            <View style={{ flex: 1 }}>
              <Text style={styles.label}>Edible g per piece</Text>
              <TextInput
                value={gramsPerPieceText}
                onChangeText={setGramsPerPieceText}
                keyboardType="decimal-pad"
                placeholder="e.g. 50"
                style={styles.input}
              />
            </View>
          </View>
          <Text style={styles.hint}>
            Required to convert volume or count ingredients into grams for cost and nutrition estimates.
          </Text>
        </View>

        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Nutrition (per 100g)</Text>
            <Switch
              value={hasNutrition}
              onValueChange={setHasNutrition}
              trackColor={{ false: COLORS.border, true: COLORS.sage }}
            />
          </View>

          {hasNutrition ? (
            <View style={{ gap: 10 }}>
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Calories (kcal) *</Text>
                  <TextInput
                    value={kcalText}
                    onChangeText={setKcalText}
                    keyboardType="decimal-pad"
                    placeholder="e.g. 717"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Protein (g)</Text>
                  <TextInput
                    value={proteinText}
                    onChangeText={setProteinText}
                    keyboardType="decimal-pad"
                    placeholder="0.9"
                    style={styles.input}
                  />
                </View>
              </View>
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Carbs (g)</Text>
                  <TextInput
                    value={carbsText}
                    onChangeText={setCarbsText}
                    keyboardType="decimal-pad"
                    placeholder="0.1"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Fat (g)</Text>
                  <TextInput
                    value={fatText}
                    onChangeText={setFatText}
                    keyboardType="decimal-pad"
                    placeholder="81.1"
                    style={styles.input}
                  />
                </View>
              </View>
              <View style={styles.row2}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Fiber (g)</Text>
                  <TextInput
                    value={fiberText}
                    onChangeText={setFiberText}
                    keyboardType="decimal-pad"
                    placeholder="0"
                    style={styles.input}
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.label}>Data Source</Text>
                  <TextInput
                    value={dataSource}
                    onChangeText={setDataSource}
                    placeholder="USDA FoodData Central"
                    style={styles.input}
                  />
                </View>
              </View>
            </View>
          ) : (
            <Text style={styles.hint}>
              Disabled — recipes using this ingredient will flag it as missing nutrition rather than assuming 0 kcal.
            </Text>
          )}
        </View>

        {existing ? (
          <Pressable onPress={handleDelete} style={styles.deleteBtn}>
            <Text style={styles.deleteBtnText}>Delete Generic Ingredient</Text>
          </Pressable>
        ) : null}
      </ScrollView>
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
    gap: 8,
  },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  label: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 11,
    paddingVertical: 8,
    fontSize: 14,
    color: COLORS.ink,
    backgroundColor: COLORS.bg,
    fontVariant: ['tabular-nums'],
  },
  row2: { flexDirection: 'row', gap: 10 },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  unitChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  unitChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  unitText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  hint: { fontSize: 11, color: COLORS.muted, lineHeight: 16 },
  deleteBtn: {
    borderWidth: 1,
    borderColor: COLORS.danger,
    backgroundColor: COLORS.dangerSoft,
    borderRadius: RADII.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  deleteBtnText: { fontSize: 13, fontWeight: '700', color: COLORS.danger },
});
