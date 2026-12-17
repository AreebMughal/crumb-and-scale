import assert from 'node:assert/strict';
import { randomBytes } from 'node:crypto';
import test from 'node:test';
import { DEFAULT_CATEGORIES, DEFAULT_SETTINGS, SEED_INGREDIENTS, SEED_RECIPES } from '../src/db/seed';
import {
  BackupError,
  buildBackupPayload,
  decryptDatabaseBackup,
  encryptDatabaseBackup,
} from '../src/engines/backup';
import { calculateRecipeCost } from '../src/engines/costing';
import { calculateRecipeNutrition } from '../src/engines/nutrition';
import {
  parseAndPreviewRecipeImport,
  serializePortableRecipe,
} from '../src/engines/recipePortability';
import { scaleRecipe } from '../src/engines/scaling';
import {
  compareSemVer,
  extractLatestReleaseInfo,
  parseSha256Sums,
} from '../src/engines/updater';
import {
  convertQuantity,
  formatEnabledWeightDisplays,
  toGrams,
} from '../src/engines/units';
import { GenericIngredient } from '../src/types/domain';

const ingredientMap: Record<string, GenericIngredient> = {};
for (const ing of SEED_INGREDIENTS) {
  ingredientMap[ing.id] = ing;
}

const almondCake = SEED_RECIPES.find((r) => r.id === 'rec_almond_cake')!;

test('Scaling Engine: Almond Cake ingredient-based scaling (Eggs = 1 pc)', () => {
  const scaled = scaleRecipe({
    items: almondCake.items,
    scaling: {
      mode: 'ingredient',
      quickMultiplier: 1,
      referenceItemId: 'ri_ac_egg',
      targetQuantity: 1,
    },
  });

  assert.ok(Math.abs(scaled.factor - 1 / 3) < 1e-12);
  const byId = Object.fromEntries(scaled.items.map((i) => [i.item.id, i.scaledQty]));

  assert.ok(Math.abs(byId.ri_ac_butter - 125 / 3) < 1e-9);
  assert.ok(Math.abs(byId.ri_ac_sugar - 125 / 3) < 1e-9);
  assert.ok(Math.abs(byId.ri_ac_egg - 1) < 1e-9);
  assert.ok(Math.abs(byId.ri_ac_flour - 100 / 3) < 1e-9);
  assert.ok(Math.abs(byId.ri_ac_almond - 25 / 3) < 1e-9);
  assert.ok(Math.abs(byId.ri_ac_bp - 4 / 3) < 1e-9);
  assert.ok(Math.abs(byId.ri_ac_lemon - 0.5 / 3) < 1e-9);
});

test('Scaling Engine: does not round piece-based ingredients to whole numbers', () => {
  const scaled = scaleRecipe({
    items: almondCake.items,
    scaling: {
      mode: 'quick',
      quickMultiplier: 0.5,
      referenceItemId: null,
      targetQuantity: null,
    },
  });
  const egg = scaled.items.find((i) => i.item.id === 'ri_ac_egg')!;
  assert.equal(egg.scaledQty, 1.5);
  assert.equal(egg.originalQty, 3); // Immutable original
});

test('Unit Conversion: exact weight & volume factors and no universal volume->weight', () => {
  assert.ok(Math.abs(convertQuantity(1, 'lb', 'g')! - 453.59237) < 1e-9);
  assert.ok(Math.abs(convertQuantity(1, 'oz', 'g')! - 28.349523125) < 1e-9);
  assert.equal(convertQuantity(0.5, 'tsp', 'ml'), 2.5);
  assert.equal(convertQuantity(2, 'tbsp', 'ml'), 30);

  // Without density, volume -> weight must return null
  assert.equal(convertQuantity(100, 'ml', 'g', ingredientMap.ing_lemon_essence), null);
  // With density, volume -> weight uses ingredient density
  assert.ok(
    Math.abs(convertQuantity(100, 'ml', 'g', ingredientMap.ing_milk)! - 103) < 1e-9
  );

  const displays = formatEnabledWeightDisplays(
    125,
    'g',
    { g: true, kg: false, lb: true, oz: false },
    2
  );
  assert.deepEqual(displays, ['125 g', '0.276 lb']);
  assert.equal(toGrams(3, 'pcs', ingredientMap.ing_egg), 150);
});

test('Cost Calculation Engine: matches Almond Cake spec examples & custom overrides', () => {
  const scaled = scaleRecipe(almondCake);
  const cost = calculateRecipeCost(scaled.items, ingredientMap, almondCake.servings);

  // Butter: 125/1000 * 2000 = 250
  assert.ok(Math.abs(cost.itemCosts.ri_ac_butter.cost! - 250) < 1e-9);
  // Lemon Essence: 0.5 tsp = 2.5 ml; 2.5/30 * 250 = 20.8333...
  assert.ok(Math.abs(cost.itemCosts.ri_ac_lemon.cost! - (2.5 / 30) * 250) < 1e-9);
  // Eggs: 3/12 * 360 = 90
  assert.ok(Math.abs(cost.itemCosts.ri_ac_egg.cost! - 90) < 1e-9);

  // Custom override on Butter (2400 instead of 2000) -> 300
  const customItems = scaled.items.map((entry) =>
    entry.item.id === 'ri_ac_butter'
      ? {
          ...entry,
          item: { ...entry.item, pricingSource: 'custom' as const },
        }
      : entry
  );
  const customCost = calculateRecipeCost(customItems, ingredientMap, almondCake.servings);
  assert.ok(Math.abs(customCost.itemCosts.ri_ac_butter.cost! - 300) < 1e-9);
});

test('Nutrition Engine: calculates Butter 896.25 kcal & flags missing nutrition', () => {
  const scaled = scaleRecipe(almondCake);
  const nutrition = calculateRecipeNutrition(scaled.items, ingredientMap, almondCake.servings);

  assert.ok(Math.abs(nutrition.itemNutrition.ri_ac_butter.kcal! - 896.25) < 1e-9);
  assert.equal(nutrition.isEstimateComplete, false);
  assert.equal(nutrition.missingIngredients.length, 1);
  assert.equal(nutrition.missingIngredients[0].name, 'Lemon Essence');
});

test('Encrypted Backup: AES-256-GCM + Argon2id round-trip & tamper/password rejection', async () => {
  const payload = buildBackupPayload({
    categories: DEFAULT_CATEGORIES,
    genericIngredients: SEED_INGREDIENTS,
    recipes: SEED_RECIPES,
    settings: DEFAULT_SETTINGS,
  });

  const encrypted = await encryptDatabaseBackup(payload, 'S3cretBaker!', (n) =>
    new Uint8Array(randomBytes(n))
  );

  const decrypted = await decryptDatabaseBackup(encrypted, 'S3cretBaker!');
  assert.equal(decrypted.recipes.length, SEED_RECIPES.length);
  assert.equal(decrypted.genericIngredients.length, SEED_INGREDIENTS.length);

  await assert.rejects(
    () => decryptDatabaseBackup(encrypted, 'WrongPassword'),
    (err: unknown) => err instanceof BackupError && err.code === 'INVALID_PASSWORD'
  );

  // Tamper authenticated metadata -> GCM AAD verification must fail
  const parsed = JSON.parse(encrypted);
  parsed.metadata.recipeCount = 999;
  await assert.rejects(
    () => decryptDatabaseBackup(JSON.stringify(parsed), 'S3cretBaker!'),
    (err: unknown) => err instanceof BackupError && err.code === 'INVALID_PASSWORD'
  );
});

test('Portable .recipe Export & Import Preview: matches existing ingredients & safe duplicate naming', () => {
  const portable = serializePortableRecipe(almondCake, DEFAULT_CATEGORIES, ingredientMap, null);
  const raw = JSON.stringify(portable);

  const preview = parseAndPreviewRecipeImport(
    raw,
    SEED_INGREDIENTS,
    SEED_RECIPES,
    DEFAULT_CATEGORIES
  );

  assert.equal(preview.duplicateNameExists, true);
  assert.equal(preview.suggestedName, 'Almond Cake (2)');
  assert.ok(preview.ingredientMatches.every((m) => m.action === 'match'));
});

test('Auto-Update Engine: SemVer comparison, SHA-256 parsing, and GitHub release parsing', () => {
  assert.equal(compareSemVer('1.0.1', '1.0.0'), 1);
  assert.equal(compareSemVer('v1.2.0', '1.1.9'), 1);
  assert.equal(compareSemVer('v1.0.0', '1.0.0'), 0);
  assert.equal(compareSemVer('1.0.0-beta.1', '1.0.0'), -1);

  const sums = '1cb72855458321a86d4321ca67e61257986b2ab8cdf0d9cd5fe90908a57b5aa1  crumb-and-scale-v1.1.0-universal.apk\n';
  assert.equal(
    parseSha256Sums(sums, 'crumb-and-scale-v1.1.0-universal.apk'),
    '1cb72855458321a86d4321ca67e61257986b2ab8cdf0d9cd5fe90908a57b5aa1'
  );

  const parsed = extractLatestReleaseInfo(
    {
      tag_name: 'v1.1.0',
      name: 'Crumb & Scale v1.1.0',
      body: 'Added auto-update support.',
      html_url: 'https://github.com/AreebMughal/crumb-and-scale-releases/releases/tag/v1.1.0',
      published_at: '2026-12-18T00:00:00Z',
      assets: [
        {
          name: 'crumb-and-scale-v1.1.0-universal.apk',
          size: 75000000,
          browser_download_url:
            'https://github.com/AreebMughal/crumb-and-scale-releases/releases/download/v1.1.0/crumb-and-scale-v1.1.0-universal.apk',
        },
        {
          name: 'SHA256SUMS.txt',
          size: 120,
          browser_download_url:
            'https://github.com/AreebMughal/crumb-and-scale-releases/releases/download/v1.1.0/SHA256SUMS.txt',
        },
      ],
    },
    '1.0.0'
  );

  assert.equal(parsed.hasUpdate, true);
  assert.equal(parsed.version, '1.1.0');
  assert.equal(parsed.apkAsset?.name, 'crumb-and-scale-v1.1.0-universal.apk');
  assert.equal(parsed.checksumAsset?.name, 'SHA256SUMS.txt');
});
