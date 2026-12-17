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
import { formatNumber } from '../engines/units';
import { useAppStore } from '../store/useAppStore';
import { COLORS, RADII, SPACING } from '../theme/tokens';

interface IngredientsScreenProps {
  onAddIngredient: () => void;
  onEditIngredient: (ingredientId: string) => void;
  onOpenSettings: () => void;
}

type FilterMode = 'all' | 'missing_nutrition' | 'has_density';

export const IngredientsScreen: React.FC<IngredientsScreenProps> = ({
  onAddIngredient,
  onEditIngredient,
  onOpenSettings,
}) => {
  const { ingredients, settings, latestRelease, deleteIngredient } = useAppStore();
  const [search, setSearch] = useState('');
  const [filter, setFilter] = useState<FilterMode>('all');

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return ingredients.filter((ing) => {
      if (filter === 'missing_nutrition' && ing.nutrition !== null) return false;
      if (filter === 'has_density' && ing.densityGPerMl === null && ing.gramsPerPiece === null) {
        return false;
      }
      if (!q) return true;
      return (
        ing.name.toLowerCase().includes(q) ||
        ing.brandNotes.toLowerCase().includes(q)
      );
    });
  }, [ingredients, search, filter]);

  const handleDelete = (id: string, name: string) => {
    Alert.alert('Delete Ingredient?', `Remove "${name}" from the generic database?`, [
      { text: 'Cancel', style: 'cancel' },
      {
        text: 'Delete',
        style: 'destructive',
        onPress: async () => {
          const res = await deleteIngredient(id);
          if (!res.deleted) {
            Alert.alert('Cannot Delete', res.reason ?? 'Ingredient is currently in use.');
          }
        },
      },
    ]);
  };

  return (
    <View style={styles.container}>
      <View style={styles.header}>
        <View style={{ flex: 1 }}>
          <Text style={styles.title}>Ingredient DB</Text>
          <Text style={styles.subtitle}>
            {ingredients.length} centralized ingredients &bull; USDA &amp; generic prices
          </Text>
        </View>
        <View style={styles.headerActions}>
          <Pressable onPress={onAddIngredient} style={styles.addBtn}>
            <Feather name="plus" size={16} color={COLORS.white} />
            <Text style={styles.addBtnText}>Add</Text>
          </Pressable>
          <Pressable onPress={onOpenSettings} style={styles.settingsBtn} accessibilityLabel="Open Settings">
            <Feather name="settings" size={18} color={COLORS.ink} />
            {latestRelease?.hasUpdate ? <View style={styles.updateDot} /> : null}
          </Pressable>
        </View>
      </View>

      <View style={styles.searchWrap}>
        <Feather name="search" size={16} color={COLORS.muted} />
        <TextInput
          value={search}
          onChangeText={setSearch}
          placeholder="Search ingredients or brand notes..."
          placeholderTextColor={COLORS.muted}
          style={styles.searchInput}
        />
        {search.length > 0 ? (
          <Pressable onPress={() => setSearch('')}>
            <Feather name="x" size={16} color={COLORS.muted} />
          </Pressable>
        ) : null}
      </View>

      <View style={{ height: 42 }}>
        <ScrollView
          horizontal
          showsHorizontalScrollIndicator={false}
          contentContainerStyle={styles.chipsRow}
        >
          {[
            { id: 'all' as const, label: 'All' },
            { id: 'missing_nutrition' as const, label: 'Missing Nutrition' },
            { id: 'has_density' as const, label: 'With Density / Piece Wt' },
          ].map((f) => {
            const active = filter === f.id;
            return (
              <Pressable
                key={f.id}
                onPress={() => setFilter(f.id)}
                style={[styles.chip, active ? styles.chipActive : styles.chipIdle]}
              >
                <Text
                  style={[
                    styles.chipText,
                    { color: active ? COLORS.white : COLORS.muted },
                  ]}
                >
                  {f.label}
                </Text>
              </Pressable>
            );
          })}
        </ScrollView>
      </View>

      <FlatList
        data={filtered}
        keyExtractor={(item) => item.id}
        contentContainerStyle={styles.listContent}
        renderItem={({ item }) => (
          <Pressable
            onPress={() => onEditIngredient(item.id)}
            onLongPress={() => handleDelete(item.id, item.name)}
            style={styles.card}
          >
            <View style={styles.topRow}>
              <View style={{ flex: 1, paddingRight: 8 }}>
                <Text style={styles.name}>{item.name}</Text>
                <Text style={styles.meta}>
                  {item.brandNotes ? `${item.brandNotes} • ` : ''}Default: {item.defaultUnit}
                </Text>
              </View>
              <View style={{ alignItems: 'flex-end' }}>
                <Text style={styles.price}>
                  {settings.currency} {formatNumber(item.purchasePrice, 2)}
                </Text>
                <Text style={styles.meta}>
                  per {item.purchaseQty} {item.purchaseUnit}
                </Text>
              </View>
            </View>

            <View style={styles.bottomRow}>
              <Text style={styles.meta}>
                {item.densityGPerMl
                  ? `Density: ${item.densityGPerMl} g/ml`
                  : item.gramsPerPiece
                  ? `Edible wt: ${item.gramsPerPiece} g/pc`
                  : 'No density / piece wt'}
              </Text>
              {item.nutrition ? (
                <View style={styles.nutBadge}>
                  <Text style={styles.nutBadgeText}>
                    {Math.round(item.nutrition.kcalPer100g)} kcal / 100g
                  </Text>
                </View>
              ) : (
                <View style={styles.warnBadge}>
                  <Text style={styles.warnBadgeText}>Nutrition missing</Text>
                </View>
              )}
            </View>
          </Pressable>
        )}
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
  addBtn: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 5,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    paddingHorizontal: 13,
    paddingVertical: 8,
  },
  addBtnText: { fontSize: 13, fontWeight: '800', color: COLORS.white },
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
  chip: { borderWidth: 1, borderRadius: RADII.pill, paddingHorizontal: 13, paddingVertical: 6 },
  chipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  chipIdle: { backgroundColor: COLORS.surface, borderColor: COLORS.border },
  chipText: { fontSize: 12, fontWeight: '700' },
  listContent: { padding: SPACING.lg, gap: SPACING.sm, paddingBottom: 24 },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 8,
  },
  topRow: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'flex-start' },
  name: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  meta: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  price: { fontSize: 14, fontWeight: '800', color: COLORS.primary, fontVariant: ['tabular-nums'] },
  bottomRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    paddingTop: 8,
    borderTopWidth: 1,
    borderTopColor: COLORS.surfaceAlt,
  },
  nutBadge: { backgroundColor: COLORS.sageSoft, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  nutBadgeText: { fontSize: 11, fontWeight: '700', color: COLORS.sage, fontVariant: ['tabular-nums'] },
  warnBadge: { backgroundColor: COLORS.amberSoft, borderRadius: 6, paddingHorizontal: 8, paddingVertical: 3 },
  warnBadgeText: { fontSize: 11, fontWeight: '700', color: COLORS.amber },
});
