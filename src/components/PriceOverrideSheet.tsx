import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { calculateIngredientCost } from '../engines/costing';
import { ALL_UNITS, formatNumber, formatScaledQuantity } from '../engines/units';
import { COLORS, RADII, SPACING } from '../theme/tokens';
import {
  GenericIngredient,
  MeasurementUnit,
  PricingSource,
  RecipeIngredient,
} from '../types/domain';

interface PriceOverrideSheetProps {
  visible: boolean;
  recipeName: string;
  item: RecipeIngredient | null;
  scaledQty: number;
  ingredient: GenericIngredient | undefined;
  currency: string;
  precision: number;
  onClose: () => void;
  onSave: (update: {
    pricingSource: PricingSource;
    customPurchaseQty: number | null;
    customPurchaseUnit: MeasurementUnit | null;
    customPrice: number | null;
  }) => Promise<void>;
}

export const PriceOverrideSheet: React.FC<PriceOverrideSheetProps> = ({
  visible,
  recipeName,
  item,
  scaledQty,
  ingredient,
  currency,
  precision,
  onClose,
  onSave,
}) => {
  const [source, setSource] = useState<PricingSource>('generic');
  const [qtyText, setQtyText] = useState('1000');
  const [unit, setUnit] = useState<MeasurementUnit>('g');
  const [priceText, setPriceText] = useState('0');
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!item) return;
    setSource(item.pricingSource);
    setQtyText(
      String(item.customPurchaseQty ?? ingredient?.purchaseQty ?? 1)
    );
    setUnit(item.customPurchaseUnit ?? ingredient?.purchaseUnit ?? item.unit);
    setPriceText(
      String(item.customPrice ?? ingredient?.purchasePrice ?? 0)
    );
    setError(null);
  }, [item, ingredient, visible]);

  if (!item) return null;

  const parsedQty = parseFloat(qtyText);
  const parsedPrice = parseFloat(priceText);

  const previewItem: RecipeIngredient = {
    ...item,
    pricingSource: source,
    customPurchaseQty: Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : null,
    customPurchaseUnit: unit,
    customPrice: Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : null,
  };
  const preview = calculateIngredientCost(previewItem, scaledQty, ingredient);

  const handleSave = async () => {
    if (source === 'custom') {
      if (!Number.isFinite(parsedQty) || parsedQty <= 0) {
        setError('Enter a valid custom purchase quantity greater than 0.');
        return;
      }
      if (!Number.isFinite(parsedPrice) || parsedPrice < 0) {
        setError('Enter a valid custom price (0 or higher).');
        return;
      }
    }
    await onSave({
      pricingSource: source,
      customPurchaseQty:
        Number.isFinite(parsedQty) && parsedQty > 0 ? parsedQty : item.customPurchaseQty,
      customPurchaseUnit: unit,
      customPrice:
        Number.isFinite(parsedPrice) && parsedPrice >= 0 ? parsedPrice : item.customPrice,
    });
    onClose();
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <View style={{ flex: 1 }}>
              <Text style={styles.title}>Recipe Price Override</Text>
              <Text style={styles.subtitle}>
                {ingredient?.name ?? item.genericIngredientId} &bull; {recipeName} only
              </Text>
            </View>
            <Pressable onPress={onClose} style={styles.closeBtn}>
              <Text style={styles.closeText}>Cancel</Text>
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
            {/* Option 1: Generic DB Price */}
            <Pressable
              onPress={() => setSource('generic')}
              style={[
                styles.optionCard,
                source === 'generic'
                  ? { borderColor: COLORS.sage, backgroundColor: COLORS.sageSoft }
                  : { borderColor: COLORS.border, backgroundColor: COLORS.bg },
              ]}
            >
              <View style={styles.optionHeader}>
                <Text style={[styles.optionTitle, { color: COLORS.sage }]}>
                  Use Generic DB Price
                </Text>
                <Text style={styles.optionPrice}>
                  {ingredient
                    ? `${currency} ${formatNumber(ingredient.purchasePrice, 2)} / ${ingredient.purchaseQty} ${ingredient.purchaseUnit}`
                    : 'Not set'}
                </Text>
              </View>
              <Text style={styles.optionNote}>
                Updates automatically whenever you change this ingredient in the Ingredient DB.
              </Text>
            </Pressable>

            {/* Option 2: Custom Single-Recipe Override */}
            <Pressable
              onPress={() => setSource('custom')}
              style={[
                styles.optionCard,
                source === 'custom'
                  ? { borderColor: COLORS.amber, backgroundColor: COLORS.amberSoft }
                  : { borderColor: COLORS.border, backgroundColor: COLORS.bg },
              ]}
            >
              <View style={styles.optionHeader}>
                <Text style={[styles.optionTitle, { color: COLORS.amber }]}>
                  Custom Price for This Recipe
                </Text>
                <Text style={styles.optionHint}>Overrides DB</Text>
              </View>
              <Text style={styles.optionNote}>
                Saved only on this recipe. Generic Ingredient DB price stays unchanged.
              </Text>

              <View style={styles.inputGrid}>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Pack Qty</Text>
                  <TextInput
                    value={qtyText}
                    onChangeText={(t) => {
                      setSource('custom');
                      setQtyText(t);
                    }}
                    keyboardType="decimal-pad"
                    style={styles.input}
                    placeholder="1000"
                  />
                </View>
                <View style={{ flex: 1 }}>
                  <Text style={styles.inputLabel}>Price ({currency})</Text>
                  <TextInput
                    value={priceText}
                    onChangeText={(t) => {
                      setSource('custom');
                      setPriceText(t);
                    }}
                    keyboardType="decimal-pad"
                    style={[styles.input, { borderColor: COLORS.primary }]}
                    placeholder="2400"
                  />
                </View>
              </View>

              <Text style={[styles.inputLabel, { marginTop: 8 }]}>Pack Unit</Text>
              <ScrollView
                horizontal
                showsHorizontalScrollIndicator={false}
                contentContainerStyle={styles.unitChips}
              >
                {ALL_UNITS.map((u) => {
                  const active = unit === u;
                  return (
                    <Pressable
                      key={u}
                      onPress={() => {
                        setSource('custom');
                        setUnit(u);
                      }}
                      style={[
                        styles.unitChip,
                        active
                          ? { backgroundColor: COLORS.primary, borderColor: COLORS.primary }
                          : { backgroundColor: COLORS.white, borderColor: COLORS.border },
                      ]}
                    >
                      <Text
                        style={[
                          styles.unitChipText,
                          { color: active ? COLORS.white : COLORS.ink },
                        ]}
                      >
                        {u}
                      </Text>
                    </Pressable>
                  );
                })}
              </ScrollView>
            </Pressable>

            <View style={styles.previewBar}>
              <Text style={styles.previewLabel}>
                Cost for {formatScaledQuantity(scaledQty, precision)} {item.unit}:
              </Text>
              <Text style={styles.previewValue}>
                {preview.cost !== null
                  ? `${currency} ${formatNumber(preview.cost, 2)}`
                  : preview.unresolvableReason ?? 'Unavailable'}
              </Text>
            </View>

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </ScrollView>

          <Pressable onPress={handleSave} style={styles.saveBtn}>
            <Text style={styles.saveBtnText}>Save Price Setting</Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: {
    flex: 1,
    backgroundColor: 'rgba(0,0,0,0.45)',
    justifyContent: 'flex-end',
  },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  handle: {
    width: 42,
    height: 4,
    borderRadius: 99,
    backgroundColor: COLORS.border,
    alignSelf: 'center',
  },
  headerRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
  },
  title: {
    fontSize: 16,
    fontWeight: '700',
    color: COLORS.ink,
  },
  subtitle: {
    fontSize: 12,
    color: COLORS.muted,
    marginTop: 2,
  },
  closeBtn: {
    paddingHorizontal: 8,
    paddingVertical: 4,
  },
  closeText: {
    fontSize: 13,
    fontWeight: '600',
    color: COLORS.muted,
  },
  optionCard: {
    borderWidth: 1.5,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  optionHeader: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
  },
  optionTitle: {
    fontSize: 13,
    fontWeight: '700',
  },
  optionPrice: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  optionHint: {
    fontSize: 11,
    color: COLORS.muted,
    fontWeight: '600',
  },
  optionNote: {
    fontSize: 11,
    color: COLORS.muted,
    marginTop: 4,
  },
  inputGrid: {
    flexDirection: 'row',
    gap: SPACING.sm,
    marginTop: SPACING.md,
  },
  inputLabel: {
    fontSize: 11,
    fontWeight: '600',
    color: COLORS.muted,
    marginBottom: 4,
  },
  input: {
    backgroundColor: COLORS.white,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 8,
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.ink,
    fontVariant: ['tabular-nums'],
  },
  unitChips: {
    gap: 6,
    paddingVertical: 2,
  },
  unitChip: {
    borderWidth: 1,
    borderRadius: RADII.sm,
    paddingHorizontal: 10,
    paddingVertical: 6,
  },
  unitChipText: {
    fontSize: 12,
    fontWeight: '600',
  },
  previewBar: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.surfaceAlt,
    padding: SPACING.md,
    borderRadius: RADII.md,
  },
  previewLabel: {
    fontSize: 12,
    color: COLORS.muted,
    flex: 1,
  },
  previewValue: {
    fontSize: 14,
    fontWeight: '700',
    color: COLORS.primary,
    fontVariant: ['tabular-nums'],
  },
  errorText: {
    fontSize: 12,
    color: COLORS.danger,
    marginTop: 8,
    fontWeight: '600',
  },
  saveBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  saveBtnText: {
    color: COLORS.white,
    fontSize: 14,
    fontWeight: '700',
  },
});
