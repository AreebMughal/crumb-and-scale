import { Feather } from '@expo/vector-icons';
import { openDatabaseAsync } from 'expo-sqlite';
import { StatusBar } from 'expo-status-bar';
import React, { useEffect, useState } from 'react';
import {
  ActivityIndicator,
  Pressable,
  StyleSheet,
  Text,
  View,
} from 'react-native';
import { SafeAreaProvider, SafeAreaView } from 'react-native-safe-area-context';
import { IngredientEditorScreen } from './src/screens/IngredientEditorScreen';
import { IngredientsScreen } from './src/screens/IngredientsScreen';
import { RecipeDetailScreen } from './src/screens/RecipeDetailScreen';
import { RecipeEditorScreen } from './src/screens/RecipeEditorScreen';
import { RecipesScreen } from './src/screens/RecipesScreen';
import { SettingsScreen } from './src/screens/SettingsScreen';
import { useAppStore } from './src/store/useAppStore';
import { COLORS } from './src/theme/tokens';

type RootTab = 'recipes' | 'ingredients';
type RouteState =
  | { name: 'tab' }
  | { name: 'settings' }
  | { name: 'recipe-detail'; recipeId: string }
  | { name: 'recipe-editor'; recipeId: string | null; returnToId: string | null }
  | { name: 'ingredient-editor'; ingredientId: string | null };

export default function App() {
  const { initialized, isLoading, error, initialize } = useAppStore();
  const [activeTab, setActiveTab] = useState<RootTab>('recipes');
  const [route, setRoute] = useState<RouteState>({ name: 'tab' });

  useEffect(() => {
    let mounted = true;
    (async () => {
      const db = await openDatabaseAsync('crumb_and_scale.db');
      if (mounted) {
        await initialize(db);
      }
    })();
    return () => {
      mounted = false;
    };
  }, [initialize]);

  if (!initialized || isLoading) {
    return (
      <SafeAreaProvider>
        <SafeAreaView style={styles.loadingContainer}>
          <StatusBar style="dark" />
          <ActivityIndicator size="large" color={COLORS.primary} />
          <Text style={styles.loadingTitle}>Crumb &amp; Scale</Text>
          <Text style={styles.loadingSub}>Opening offline recipe database...</Text>
          {error ? <Text style={styles.errorText}>{error}</Text> : null}
        </SafeAreaView>
      </SafeAreaProvider>
    );
  }

  return (
    <SafeAreaProvider>
      <SafeAreaView style={styles.root} edges={['top', 'left', 'right', 'bottom']}>
        <StatusBar style="dark" />

        <View style={styles.content}>
          {route.name === 'recipe-detail' ? (
            <RecipeDetailScreen
              recipeId={route.recipeId}
              onBack={() => setRoute({ name: 'tab' })}
              onEdit={(id) =>
                setRoute({ name: 'recipe-editor', recipeId: id, returnToId: id })
              }
              onSelectRecipe={(id) => setRoute({ name: 'recipe-detail', recipeId: id })}
            />
          ) : route.name === 'recipe-editor' ? (
            <RecipeEditorScreen
              recipeId={route.recipeId}
              onCancel={() =>
                route.returnToId
                  ? setRoute({ name: 'recipe-detail', recipeId: route.returnToId })
                  : setRoute({ name: 'tab' })
              }
              onSaved={(savedId) =>
                setRoute({ name: 'recipe-detail', recipeId: savedId })
              }
            />
          ) : route.name === 'ingredient-editor' ? (
            <IngredientEditorScreen
              ingredientId={route.ingredientId}
              onCancel={() => setRoute({ name: 'tab' })}
              onSaved={() => setRoute({ name: 'tab' })}
            />
          ) : route.name === 'settings' ? (
            <SettingsScreen onBack={() => setRoute({ name: 'tab' })} />
          ) : activeTab === 'recipes' ? (
            <RecipesScreen
              onOpenRecipe={(id) => setRoute({ name: 'recipe-detail', recipeId: id })}
              onNewRecipe={() =>
                setRoute({ name: 'recipe-editor', recipeId: null, returnToId: null })
              }
              onEditRecipe={(id) =>
                setRoute({ name: 'recipe-editor', recipeId: id, returnToId: null })
              }
              onOpenSettings={() => setRoute({ name: 'settings' })}
            />
          ) : (
            <IngredientsScreen
              onAddIngredient={() =>
                setRoute({ name: 'ingredient-editor', ingredientId: null })
              }
              onEditIngredient={(id) =>
                setRoute({ name: 'ingredient-editor', ingredientId: id })
              }
              onOpenSettings={() => setRoute({ name: 'settings' })}
            />
          )}
        </View>

        {route.name === 'tab' ? (
          <View style={styles.tabBar}>
            {[
              { id: 'recipes' as const, label: 'Recipes', icon: 'book-open' as const },
              { id: 'ingredients' as const, label: 'Ingredients', icon: 'package' as const },
            ].map((tab) => {
              const active = activeTab === tab.id;
              return (
                <Pressable
                  key={tab.id}
                  onPress={() => setActiveTab(tab.id)}
                  style={styles.tabItem}
                >
                  <View
                    style={[
                      styles.tabIconWrap,
                      active && { backgroundColor: COLORS.primarySoft },
                    ]}
                  >
                    <Feather
                      name={tab.icon}
                      size={18}
                      color={active ? COLORS.primary : COLORS.muted}
                    />
                  </View>
                  <Text
                    style={[
                      styles.tabLabel,
                      { color: active ? COLORS.primary : COLORS.muted },
                    ]}
                  >
                    {tab.label}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        ) : null}
      </SafeAreaView>
    </SafeAreaProvider>
  );
}

const styles = StyleSheet.create({
  root: { flex: 1, backgroundColor: COLORS.bg },
  content: { flex: 1 },
  loadingContainer: {
    flex: 1,
    backgroundColor: COLORS.bg,
    alignItems: 'center',
    justifyContent: 'center',
    padding: 24,
  },
  loadingTitle: {
    fontSize: 20,
    fontWeight: '800',
    color: COLORS.ink,
    marginTop: 14,
  },
  loadingSub: { fontSize: 13, color: COLORS.muted, marginTop: 4 },
  errorText: { fontSize: 12, color: COLORS.danger, marginTop: 12, textAlign: 'center' },
  tabBar: {
    flexDirection: 'row',
    backgroundColor: COLORS.surface,
    borderTopWidth: 1,
    borderTopColor: COLORS.border,
    paddingVertical: 8,
    paddingHorizontal: 12,
  },
  tabItem: { flex: 1, alignItems: 'center', gap: 2 },
  tabIconWrap: {
    paddingHorizontal: 16,
    paddingVertical: 4,
    borderRadius: 99,
  },
  tabLabel: { fontSize: 11, fontWeight: '700' },
});
