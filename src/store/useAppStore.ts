import type { SQLiteDatabase } from 'expo-sqlite';
import { create } from 'zustand';
import {
  AppSettings,
  Category,
  GenericIngredient,
  LocalSnapshot,
  MeasurementUnit,
  PricingSource,
  Recipe,
  ScalingConfig,
} from '../types/domain';
import { DEFAULT_SETTINGS } from '../db/seed';
import { runMigrationsAndSeed } from '../db/migrations';
import {
  addCustomCategory,
  commitPortableRecipeImport,
  deleteGenericIngredientById,
  deleteRecipeById,
  loadAllDatabaseState,
  restoreDatabaseFromBackup,
  saveAppSettings,
  saveRecipeFull,
  updateRecipeItemPricing,
  updateRecipeScalingConfig,
  upsertGenericIngredient,
} from '../db/repository';
import { buildBackupPayload, DatabaseBackupPayload } from '../engines/backup';
import { RecipeImportPreview } from '../engines/recipePortability';
import { AppReleaseInfo } from '../engines/updater';
import {
  downloadVerifyAndInstallUpdate,
  fetchLatestRelease,
} from '../services/updaterService';
import { createId } from '../utils/id';

export type UpdateCheckStatus =
  | 'idle'
  | 'checking'
  | 'up_to_date'
  | 'available'
  | 'downloading'
  | 'error';

interface AppStoreState {
  db: SQLiteDatabase | null;
  initialized: boolean;
  isLoading: boolean;
  error: string | null;

  categories: Category[];
  ingredients: GenericIngredient[];
  recipes: Recipe[];
  settings: AppSettings;
  snapshots: LocalSnapshot[];

  initialize: (db: SQLiteDatabase) => Promise<void>;
  refreshAll: () => Promise<void>;

  saveRecipe: (recipe: Recipe) => Promise<void>;
  duplicateRecipe: (recipeId: string) => Promise<Recipe | null>;
  deleteRecipe: (recipeId: string) => Promise<void>;
  updateScaling: (recipeId: string, scaling: ScalingConfig) => Promise<void>;
  updateItemPricing: (
    recipeId: string,
    itemId: string,
    update: {
      pricingSource: PricingSource;
      customPurchaseQty: number | null;
      customPurchaseUnit: MeasurementUnit | null;
      customPrice: number | null;
    }
  ) => Promise<void>;

  saveIngredient: (ingredient: GenericIngredient) => Promise<void>;
  deleteIngredient: (ingredientId: string) => Promise<{ deleted: boolean; reason?: string }>;

  updateSettings: (partial: Partial<AppSettings>) => Promise<void>;
  createCategory: (name: string) => Promise<Category>;

  updateStatus: UpdateCheckStatus;
  latestRelease: AppReleaseInfo | null;
  downloadProgress: number;
  updateError: string | null;
  updateBannerDismissed: boolean;
  dismissUpdateBanner: () => void;
  checkForUpdates: (silent?: boolean) => Promise<void>;
  installAvailableUpdate: () => Promise<void>;

  importRecipe: (
    preview: RecipeImportPreview,
    options: { recipeName: string; categoryId: string; createMissingIngredients: boolean }
  ) => Promise<Recipe>;

  buildCurrentBackupPayload: () => DatabaseBackupPayload;
  restoreBackup: (payload: DatabaseBackupPayload, mode: 'merge' | 'replace') => Promise<void>;
  restoreLocalSnapshot: (snapshotId: string) => Promise<void>;
}

export const useAppStore = create<AppStoreState>((set, get) => ({
  db: null,
  initialized: false,
  isLoading: false,
  error: null,

  categories: [],
  ingredients: [],
  recipes: [],
  settings: DEFAULT_SETTINGS,
  snapshots: [],

  updateStatus: 'idle',
  latestRelease: null,
  downloadProgress: 0,
  updateError: null,
  updateBannerDismissed: false,

  initialize: async (db) => {
    set({ db, isLoading: true, error: null });
    try {
      await runMigrationsAndSeed(db);
      const data = await loadAllDatabaseState(db);
      set({
        ...data,
        initialized: true,
        isLoading: false,
      });

      if (data.settings.autoCheckUpdates) {
        const lastCheck = data.settings.lastUpdateCheckAt
          ? Date.parse(data.settings.lastUpdateCheckAt)
          : 0;
        const twelveHoursMs = 12 * 60 * 60 * 1000;
        if (!lastCheck || Date.now() - lastCheck > twelveHoursMs) {
          void get().checkForUpdates(true);
        }
      }
    } catch (err) {
      set({
        isLoading: false,
        error: err instanceof Error ? err.message : 'Failed to initialize local database.',
      });
    }
  },

  refreshAll: async () => {
    const { db } = get();
    if (!db) return;
    const data = await loadAllDatabaseState(db);
    set(data);
  },

  saveRecipe: async (recipe) => {
    const { db } = get();
    if (!db) return;
    await saveRecipeFull(db, recipe);
    await get().refreshAll();
  },

  duplicateRecipe: async (recipeId) => {
    const { db, recipes } = get();
    if (!db) return null;
    const source = recipes.find((r) => r.id === recipeId);
    if (!source) return null;

    const now = new Date().toISOString();
    const newId = createId('rec');
    const existingNames = new Set(recipes.map((r) => r.name.toLowerCase()));
    let copyName = `${source.name} (Copy)`;
    let idx = 2;
    while (existingNames.has(copyName.toLowerCase())) {
      copyName = `${source.name} (Copy ${idx++})`;
    }

    const itemIdMap = new Map<string, string>();
    const items = source.items.map((it) => {
      const id = createId('ri');
      itemIdMap.set(it.id, id);
      return { ...it, id, recipeId: newId };
    });

    const copy: Recipe = {
      ...source,
      id: newId,
      name: copyName,
      scaling: {
        ...source.scaling,
        referenceItemId: source.scaling.referenceItemId
          ? itemIdMap.get(source.scaling.referenceItemId) ?? null
          : null,
      },
      items,
      instructions: source.instructions.map((s) => ({
        ...s,
        id: createId('st'),
        recipeId: newId,
      })),
      createdAt: now,
      updatedAt: now,
    };

    await saveRecipeFull(db, copy);
    await get().refreshAll();
    return copy;
  },

  deleteRecipe: async (recipeId) => {
    const { db } = get();
    if (!db) return;
    await deleteRecipeById(db, recipeId);
    await get().refreshAll();
  },

  updateScaling: async (recipeId, scaling) => {
    const { db, recipes } = get();
    // Optimistically update in-memory state for instant calculation feedback
    set({
      recipes: recipes.map((r) => (r.id === recipeId ? { ...r, scaling } : r)),
    });
    if (db) {
      await updateRecipeScalingConfig(db, recipeId, scaling);
    }
  },

  updateItemPricing: async (recipeId, itemId, update) => {
    const { db, recipes } = get();
    set({
      recipes: recipes.map((r) =>
        r.id === recipeId
          ? {
              ...r,
              items: r.items.map((it) => (it.id === itemId ? { ...it, ...update } : it)),
            }
          : r
      ),
    });
    if (db) {
      await updateRecipeItemPricing(db, { id: itemId, ...update });
    }
  },

  saveIngredient: async (ingredient) => {
    const { db } = get();
    if (!db) return;
    await upsertGenericIngredient(db, ingredient);
    await get().refreshAll();
  },

  deleteIngredient: async (ingredientId) => {
    const { db } = get();
    if (!db) return { deleted: false, reason: 'Database unavailable' };
    const result = await deleteGenericIngredientById(db, ingredientId);
    if (result.deleted) {
      await get().refreshAll();
    }
    return result;
  },

  updateSettings: async (partial) => {
    const { db, settings } = get();
    const next: AppSettings = {
      ...settings,
      ...partial,
      weightDisplay: partial.weightDisplay
        ? { ...settings.weightDisplay, ...partial.weightDisplay }
        : settings.weightDisplay,
    };
    set({ settings: next });
    if (db) {
      await saveAppSettings(db, next);
    }
  },

  createCategory: async (name) => {
    const { db } = get();
    if (!db) throw new Error('Database unavailable');
    const cat = await addCustomCategory(db, name);
    await get().refreshAll();
    return cat;
  },

  importRecipe: async (preview, options) => {
    const { db } = get();
    if (!db) throw new Error('Database unavailable');
    const created = await commitPortableRecipeImport(db, preview, options);
    await get().refreshAll();
    return created;
  },

  buildCurrentBackupPayload: () => {
    const { categories, ingredients, recipes, settings } = get();
    return buildBackupPayload({
      categories,
      genericIngredients: ingredients,
      recipes,
      settings,
    });
  },

  restoreBackup: async (payload, mode) => {
    const { db } = get();
    if (!db) throw new Error('Database unavailable');
    const snapshot = get().buildCurrentBackupPayload();
    await restoreDatabaseFromBackup(db, payload, mode, snapshot);
    await get().refreshAll();
  },

  restoreLocalSnapshot: async (snapshotId) => {
    const { db, snapshots } = get();
    if (!db) throw new Error('Database unavailable');
    const snap = snapshots.find((s) => s.id === snapshotId);
    if (!snap) throw new Error('Local snapshot not found.');
    const payload = JSON.parse(snap.payloadJson) as DatabaseBackupPayload;
    const current = get().buildCurrentBackupPayload();
    await restoreDatabaseFromBackup(db, payload, 'replace', current);
    await get().refreshAll();
  },

  dismissUpdateBanner: () => {
    set({ updateBannerDismissed: true });
  },

  checkForUpdates: async (silent = false) => {
    if (!silent) {
      set({ updateStatus: 'checking', updateError: null });
    }
    try {
      const release = await fetchLatestRelease();
      await get().updateSettings({ lastUpdateCheckAt: new Date().toISOString() });
      set({
        latestRelease: release,
        updateStatus: release.hasUpdate ? 'available' : 'up_to_date',
        updateError: null,
        updateBannerDismissed: release.hasUpdate ? false : get().updateBannerDismissed,
      });
    } catch (err) {
      if (!silent) {
        set({
          updateStatus: 'error',
          updateError:
            err instanceof Error ? err.message : 'Unable to check for updates.',
        });
      }
    }
  },

  installAvailableUpdate: async () => {
    const { latestRelease } = get();
    if (!latestRelease) return;
    set({ updateStatus: 'downloading', downloadProgress: 0, updateError: null });
    try {
      await downloadVerifyAndInstallUpdate(latestRelease, (fraction) => {
        set({ downloadProgress: fraction });
      });
      set({ updateStatus: 'available', downloadProgress: 1 });
    } catch (err) {
      set({
        updateStatus: 'error',
        updateError:
          err instanceof Error ? err.message : 'Failed to download or install update.',
      });
    }
  },
}));
