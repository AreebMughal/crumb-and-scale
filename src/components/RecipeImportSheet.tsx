import React, { useEffect, useState } from 'react';
import {
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  TextInput,
  View,
} from 'react-native';
import { RecipeImportPreview } from '../engines/recipePortability';
import { COLORS, RADII, SPACING } from '../theme/tokens';
import { Category } from '../types/domain';

interface RecipeImportSheetProps {
  visible: boolean;
  preview: RecipeImportPreview | null;
  categories: Category[];
  onClose: () => void;
  onConfirmImport: (options: {
    recipeName: string;
    categoryId: string;
    createMissingIngredients: boolean;
  }) => Promise<void>;
}

export const RecipeImportSheet: React.FC<RecipeImportSheetProps> = ({
  visible,
  preview,
  categories,
  onClose,
  onConfirmImport,
}) => {
  const [recipeName, setRecipeName] = useState('');
  const [categoryId, setCategoryId] = useState('');
  const [createMissing, setCreateMissing] = useState(true);
  const [isSaving, setIsSaving] = useState(false);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => {
    if (!preview) return;
    setRecipeName(preview.suggestedName);
    setCategoryId(preview.suggestedCategoryId);
    setCreateMissing(true);
    setError(null);
  }, [preview, visible]);

  if (!preview) return null;

  const matchedCount = preview.ingredientMatches.filter((m) => m.action === 'match').length;
  const missingCount = preview.ingredientMatches.filter((m) => m.action === 'create').length;

  const handleConfirm = async () => {
    if (missingCount > 0 && !createMissing) {
      setError('Enable creating missing ingredients so all recipe items can be linked.');
      return;
    }
    setIsSaving(true);
    setError(null);
    try {
      await onConfirmImport({
        recipeName: recipeName.trim() || preview.suggestedName,
        categoryId,
        createMissingIngredients: createMissing,
      });
      onClose();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to import recipe.');
    } finally {
      setIsSaving(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>Import Recipe (.recipe)</Text>
            <Pressable onPress={onClose}>
              <Text style={styles.closeText}>Cancel</Text>
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 450 }} showsVerticalScrollIndicator={false}>
            <View style={styles.summaryCard}>
              <Text style={styles.recipeTitle}>{preview.file.recipe.name}</Text>
              <Text style={styles.metaText}>
                {preview.file.recipe.items.length} ingredients &bull;{' '}
                {preview.file.recipe.instructions.length} steps &bull; Original quantities preserved
              </Text>
              {preview.duplicateNameExists ? (
                <Text style={styles.warnText}>
                  A recipe with this name already exists. Suggested safe name applied below.
                </Text>
              ) : null}
            </View>

            <Text style={styles.label}>Recipe Name</Text>
            <TextInput
              value={recipeName}
              onChangeText={setRecipeName}
              style={styles.input}
              placeholder="Recipe name"
            />

            <Text style={[styles.label, { marginTop: 12 }]}>Target Category</Text>
            <ScrollView
              horizontal
              showsHorizontalScrollIndicator={false}
              contentContainerStyle={styles.catRow}
            >
              {categories.map((cat) => {
                const active = cat.id === categoryId;
                return (
                  <Pressable
                    key={cat.id}
                    onPress={() => setCategoryId(cat.id)}
                    style={[
                      styles.catChip,
                      active
                        ? { backgroundColor: COLORS.primary, borderColor: COLORS.primary }
                        : { backgroundColor: COLORS.bg, borderColor: COLORS.border },
                    ]}
                  >
                    <Text style={{ fontSize: 12, fontWeight: '600', color: active ? COLORS.white : COLORS.ink }}>
                      {cat.name}
                    </Text>
                  </Pressable>
                );
              })}
            </ScrollView>

            <Text style={[styles.label, { marginTop: 12 }]}>Ingredient Matching</Text>
            <View style={[styles.matchBox, { backgroundColor: COLORS.sageSoft }]}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.sage }}>
                {matchedCount} matched to existing Generic DB
              </Text>
              <Text style={{ fontSize: 11, color: COLORS.muted, marginTop: 2 }}>
                Existing generic prices will NOT be overwritten. Custom recipe prices preserved.
              </Text>
            </View>

            {missingCount > 0 ? (
              <View style={[styles.matchBox, { backgroundColor: COLORS.amberSoft, marginTop: 8 }]}>
                <View style={styles.switchRow}>
                  <View style={{ flex: 1, paddingRight: 8 }}>
                    <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.amber }}>
                      Create {missingCount} missing ingredient(s)
                    </Text>
                    <Text style={{ fontSize: 11, color: COLORS.muted, marginTop: 2 }}>
                      {preview.ingredientMatches
                        .filter((m) => m.action === 'create')
                        .map((m) => m.snapshot.name)
                        .join(', ')}
                    </Text>
                  </View>
                  <Switch
                    value={createMissing}
                    onValueChange={setCreateMissing}
                    trackColor={{ false: COLORS.border, true: COLORS.primary }}
                  />
                </View>
              </View>
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </ScrollView>

          <Pressable
            onPress={handleConfirm}
            disabled={isSaving}
            style={[styles.confirmBtn, isSaving && { opacity: 0.6 }]}
          >
            <Text style={styles.confirmBtnText}>
              {isSaving ? 'Importing...' : 'Confirm Recipe Import'}
            </Text>
          </Pressable>
        </Pressable>
      </Pressable>
    </Modal>
  );
};

const styles = StyleSheet.create({
  backdrop: { flex: 1, backgroundColor: 'rgba(0,0,0,0.45)', justifyContent: 'flex-end' },
  sheet: {
    backgroundColor: COLORS.surface,
    borderTopLeftRadius: 24,
    borderTopRightRadius: 24,
    padding: SPACING.lg,
    gap: SPACING.md,
  },
  handle: { width: 42, height: 4, borderRadius: 99, backgroundColor: COLORS.border, alignSelf: 'center' },
  headerRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  title: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  closeText: { fontSize: 13, fontWeight: '600', color: COLORS.muted },
  summaryCard: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.md,
    padding: SPACING.md,
    marginBottom: SPACING.md,
  },
  recipeTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink },
  metaText: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  warnText: { fontSize: 11, color: COLORS.amber, marginTop: 6, fontWeight: '600' },
  label: { fontSize: 11, fontWeight: '700', color: COLORS.muted, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    fontWeight: '600',
    color: COLORS.ink,
    backgroundColor: COLORS.bg,
  },
  catRow: { gap: 8, paddingVertical: 4 },
  catChip: { borderWidth: 1, borderRadius: RADII.pill, paddingHorizontal: 12, paddingVertical: 7 },
  matchBox: { borderRadius: RADII.md, padding: SPACING.md },
  switchRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  errorText: { color: COLORS.danger, fontSize: 12, fontWeight: '600', marginTop: 8 },
  confirmBtn: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    paddingVertical: 14,
    alignItems: 'center',
  },
  confirmBtnText: { color: COLORS.white, fontSize: 14, fontWeight: '700' },
});
