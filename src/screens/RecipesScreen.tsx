import { Feather } from '@expo/vector-icons';
import React, { useMemo, useState } from 'react';
import {
  Alert,
  FlatList,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import { RecipeArtBanner } from '../components/RecipeArtBanner';
import { RecipeImportSheet } from '../components/RecipeImportSheet';
import { calculateRecipeCost } from '../engines/costing';
import { calculateRecipeNutrition } from '../engines/nutrition';
import {
  parseAndPreviewRecipeImport,
  RecipeImportPreview,
  serializePortableRecipe,
} from '../engines/recipePortability';
import { scaleRecipe } from '../engines/scaling';
import { formatNumber } from '../engines/units';
import {
  exportAndSharePortableRecipe,
  pickAndReadTextDocument,
  readImageAsBase64,
} from '../services/nativeIO';
import { useAppStore } from '../store/useAppStore';
import { COLORS, RADII, SPACING } from '../theme/tokens';
import { GenericIngredient, Recipe } from '../types/domain';

interface RecipesScreenProps {
  onOpenRecipe: (recipeId: string) => void;
  onNewRecipe: () => void;
  onEditRecipe: (recipeId: string) => void;
  onOpenSettings: () => void;
}

export const RecipesScreen: React.FC<RecipesScreenProps> = ({
  onOpenRecipe,
  onNewRecipe,
  onEditRecipe,
  onOpenSettings,
}) => {
  const {
    recipes,
    categories,
    ingredients,
    settings,
    latestRelease,
    updateBannerDismissed,
    dismissUpdateBanner,
    duplicateRecipe,
    deleteRecipe,
    importRecipe,
  } = useAppStore();

  const [search, setSearch] = useState('');
  const [selectedCategoryId, setSelectedCategoryId] = useState<string>('ALL');
  const [importPreview, setImportPreview] = useState<RecipeImportPreview | null>(null);

  const ingredientMap = useMemo(() => {
    const map: Record<string, GenericIngredient> = {};
    for (const ing of ingredients) map[ing.id] = ing;
    return map;
  }, [ingredients]);

  const categoryNameMap = useMemo(() => {
    const map: Record<string, string> = {};
    for (const c of categories) map[c.id] = c.name;
    return map;
  }, [categories]);

  const filteredRecipes = useMemo(() => {
    const q = search.trim().toLowerCase();
    return recipes.filter((r) => {
      const catMatch = selectedCategoryId === 'ALL' || r.categoryId === selectedCategoryId;
      if (!catMatch) return false;
      if (!q) return true;
      if (r.name.toLowerCase().includes(q)) return true;
      if (r.description.toLowerCase().includes(q)) return true;
      return r.items.some((it) => {
        const ing = ingredientMap[it.genericIngredientId];
        return ing?.name.toLowerCase().includes(q);
      });
    });
  }, [recipes, selectedCategoryId, search, ingredientMap]);

  const handleImportPick = async () => {
    try {
      const picked = await pickAndReadTextDocument();
      if (!picked) return;
      const preview = parseAndPreviewRecipeImport(
        picked.content,
        ingredients,
        recipes,
        categories
      );
      setImportPreview(preview);
    } catch (err) {
      Alert.alert(
        'Cannot Import Recipe',
        err instanceof Error ? err.message : 'Invalid .recipe file.'
      );
    }
  };

  const handleShareRecipe = async (recipe: Recipe) => {
    try {
      const imgB64 = await readImageAsBase64(recipe.imageUri);
      const portable = serializePortableRecipe(recipe, categories, ingredientMap, imgB64);
      await exportAndSharePortableRecipe(recipe.name, JSON.stringify(portable, null, 2));
    } catch (err) {
      Alert.alert(
        'Share Failed',
        err instanceof Error ? err.message : 'Could not export .recipe file.'
      );
    }
  };

  const handleRecipeActions = (recipe: Recipe) => {
    Alert.alert(recipe.name, 'Choose an action', [
      { text: 'Edit', onPress: () => onEditRecipe(recipe.id) },
      {
        text: 'Duplicate',
        onPress: async () => {
          const copy = await duplicateRecipe(recipe.id);
          if (copy) onOpenRecipe(copy.id);
        },
      },
      { text: 'Share .recipe', onPress: () => handleShareRecipe(recipe) },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: () =>
          Alert.alert('Delete Recipe?', `Remove "${recipe.name}" from your device?`, [
            { text: 'Cancel', style: 'cancel' },
            { text: 'Delete', style: 'destructive', onPress: () => deleteRecipe(recipe.id) },
          ]),
      },
      { text: 'Cancel', style: 'cancel' },
    ]);
  };

  return (
    <View style={styles.container}>
      {/* Header */}
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>My Recipes</Text>
          <Text style={styles.subtitle}>
            {recipes.length} recipe{recipes.length === 1 ? '' : 's'} &bull; Offline SQLite
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={handleImportPick} style={styles.importBtn}>
            <Feather name="download" size={14} color={COLORS.ink} />
            <Text style={styles.importBtnText}>Import .recipe</Text>
          </Pressable>
          <Pressable onPress={onOpenSettings} style={styles.settingsBtn} accessibilityLabel="Open Settings">
            <Feather name="settings" size={18} color={COLORS.ink} />
            {latestRelease?.hasUpdate ? <View style={styles.updateDot} /> : null}
          </Pressable>
        </View>
      </View>

      {latestRelease?.hasUpdate && !updateBannerDismissed ? (
        <View style={styles.updateBanner}>
          <Pressable onPress={onOpenSettings} style={{ flex: 1 }}>
            <Text style={styles.updateBannerText}>
              Update v{latestRelease.version} available &bull; Tap to download
            </Text>
          </Pressable>
          <Pressable onPress={dismissUpdateBanner} hitSlop={8}>
            <Feather name="x" size={14} color={COLORS.primary} />
          </Pressable>
        </View>
      ) : null}

      {/* Search */}
      <View style={styles.searchWrap}>
        <Feather name="search" size={16} color={COLORS.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search recipes or ingredients..."
          placeholderTextColor={COLORS.muted}
          style={styles.searchInput}
        />
        {search.length > 0 ? (
          <Pressable onPress={() => setSearch('')}>
            <Feather name="x" size={16} color={COLORS.muted} />
          </Pressable>
        ) : null}
      </View>

      {/* Category Filter Chips */}
      <View style={{ height: 42 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          <Pressable
            onPress={() => setSelectedCategoryId('ALL')}
            style={[
              styles.chip,
              selectedCategoryId === 'ALL' ? styles.chipActive : styles.chipIdle,
            ]}
          >
            <Text
              style={[
                styles.chipText,
                { color: selectedCategoryId === 'ALL' ? COLORS.white : COLORS.muted },
              ]}
            >
              All
            </Text>
          </Pressable>
          {categories.map((cat) => {
            const active = selectedCategoryId === cat.id;
            return (
              <Pressable
                key={cat.id}
                onPress={() => setSelectedCategoryId(cat.id)}
                style={[styles.chip, active ? styles.chipActive : styles.chipIdle]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? COLORS.white : COLORS.muted },
                  ]}
                >
                  {cat.name}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      {/* Recipe List */}
      <FlatList
        data={filteredRecipes}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        ListEmptyComponent={
          <View style={styles.emptyBox}>
            <Text style={styles.emptyTitle}>No matching recipes</Text>
            <Text style={styles.emptySub}>
              Tap &ldquo;+ New Recipe&rdquo; below or import a .recipe file.
            </Text>
          </View>
        }
        renderItem={({ item }) => {
          const catName = categoryNameMap[item.categoryId] ?? 'General Cooking';
          const scaled = scaleRecipe(item);
          const cost = calculateRecipeCost(scaled.items, ingredientMap, item.servings);
          const nutrition = calculateRecipeNutrition(scaled.items, ingredientMap, item.servings);

          return (
            <Pressable
              onPress={() => onOpenRecipe(item.id)}
              onLongPress={() => handleRecipeActions(item)}
              style={styles.card}
            >
              <View style={styles.cardRow}>
                <RecipeArtBanner imageUri={item.imageUri} categoryName={catName} compact />
                <View style={{ flex: 1, minWidth: 0 }}>
                  <View style={styles.cardTopRow}>
                    <Text style={styles.cardTitle} numberOfLines={1}>
                      {item.name}
                    </Text>
                    <Pressable
                      onPress={() => handleRecipeActions(item)}
                      hitSlop={8}
                      style={{ paddingLeft: 6 }}
                    >
                      <Feather name="more-vertical" size={16} color={COLORS.muted} />
                    </Pressable>
                  </View>
                  <View style={styles.badgeRow}>
                    <View style={styles.catBadge}>
                      <Text style={styles.catBadgeText}>{catName}</Text>
                    </View>
                    {scaled.factor !== 1 ? (
                      <View style={styles.scaleBadge}>
                        <Text style={styles.scaleBadgeText}>
                          {formatNumber(scaled.factor, 2)}&times;
                        </Text>
                      </View>
                    ) : null}
                  </View>
                  <View style={styles.kpiRow}>
                    <Text style={styles.costText}>
                      {settings.currency} {formatNumber(cost.totalCost, 2)}
                    </Text>
                    <Text style={styles.kcalText}>
                      ~{Math.round(nutrition.totalKcal)} kcal
                    </Text>
                    <Text style={styles.metaText}>
                      {item.items.length} items{item.servings ? ` • ${item.servings} srv` : ''}
                    </Text>
                  </View>
                </View>
              </View>
            </Pressable>
          );
        }}
      />

      {/* FAB */}
      <Pressable onPress={onNewRecipe} style={styles.fab}>
        <Feather name="plus" size={18} color={COLORS.white} />
        <Text style={styles.fabText}>New Recipe</Text>
      </Pressable>

      <RecipeImportSheet
        visible={importPreview !== null}
        preview={importPreview}
        categories={categories}
        onClose={() => setImportPreview(null)}
        onConfirmImport={async (opts) => {
          if (!importPreview) return;
          const created = await importRecipe(importPreview, opts);
          onOpenRecipe(created.id);
        }}
      />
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
    paddingTop: SPACING.md,
    paddingBottom: SPACING.sm,
  },
  title: { fontSize: 22, fontWeight: '800', color: COLORS.ink },
  subtitle: { fontSize: 12, color: COLORS.muted, marginTop: 2 },
  headerActions: { flexDirection: 'row', alignItems: 'center', gap: 8 },
  importBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 6,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 10,
    paddingVertical: 8,
  },
  importBtnText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  settingsBtn: {
    position: 'relative',
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: 8,
  },
  updateDot: {
    position: 'absolute',
    top: 5,
    right: 5,
    width: 8,
    height: 8,
    borderRadius: 4,
    backgroundColor: COLORS.primary,
  },
  updateBanner: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 8,
  },
  updateBannerText: { fontSize: 12, fontWeight: '700', color: COLORS.primary },
  searchWrap: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    marginHorizontal: SPACING.lg,
    marginBottom: SPACING.sm,
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingHorizontal: 12,
    paddingVertical: 9,
  },
  searchInput: { flex: 1, fontSize: 14, color: COLORS.ink, padding: 0 },
  chipsRow: { paddingHorizontal: SPACING.lg, gap: 8, alignItems: 'center' },
  chip: {
    borderWidth: 1,
    borderRadius: RADII.pill,
    paddingHorizontal: 14,
    paddingVertical: 6,
  },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipIdle: { backgroundColor: COLORS.surface, borderColor: COLORS.border },
  chipText: { fontSize: 12, fontWeight: '700' },
  listContent: { padding: SPACING.lg, paddingBottom: 92, gap: SPACING.md },
  emptyBox: {
    alignItems: 'center',
    paddingVertical: 48,
    paddingHorizontal: 24,
  },
  emptyTitle: { fontSize: 16, fontWeight: '700', color: COLORS.ink },
  emptySub: { fontSize: 13, color: COLORS.muted, textAlign: 'center', marginTop: 6 },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
  },
  cardRow: { flexDirection: 'row', gap: SPACING.md, alignItems: 'center' },
  cardTopRow: { flexDirection: 'row', alignItems: 'center', justifyContent: 'space-between' },
  cardTitle: { fontSize: 15, fontWeight: '700', color: COLORS.ink, flex: 1 },
  badgeRow: { flexDirection: 'row', gap: 6, marginTop: 4 },
  catBadge: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  catBadgeText: { fontSize: 10, fontWeight: '700', color: COLORS.muted },
  scaleBadge: {
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.pill,
    paddingHorizontal: 8,
    paddingVertical: 2,
  },
  scaleBadgeText: { fontSize: 10, fontWeight: '700', color: COLORS.primary },
  kpiRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    marginTop: 8,
  },
  costText: {
    fontSize: 12,
    fontWeight: '800',
    color: COLORS.primary,
    fontVariant: ['tabular-nums'],
  },
  kcalText: {
    fontSize: 12,
    fontWeight: '700',
    color: COLORS.sage,
    fontVariant: ['tabular-nums'],
  },
  metaText: { fontSize: 11, color: COLORS.muted },
  fab: {
    position: 'absolute',
    right: SPACING.lg,
    bottom: SPACING.lg,
    flexDirection: 'row',
    alignItems: 'center',
    gap: 8,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.lg,
    paddingHorizontal: 16,
    paddingVertical: 13,
    elevation: 4,
    shadowColor: '#000',
    shadowOpacity: 0.18,
    shadowRadius: 8,
    shadowOffset: { width: 0, height: 3 },
  },
  fabText: { color: COLORS.white, fontSize: 14, fontWeight: '800' },
});
