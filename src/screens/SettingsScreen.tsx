import { Feather } from '@expo/vector-icons';
import React, { useState } from 'react';
import {
  ActivityIndicator,
  Alert,
  Linking,
  Pressable,
  ScrollView,
  StyleSheet,
  Switch,
  Text,
  View,
} from 'react-native';
import { BackupExportSheet, BackupImportSheet } from '../components/BackupSheets';
import { RELEASES_PAGE_URL } from '../engines/updater';
import { formatEnabledWeightDisplays } from '../engines/units';
import { getInstalledAppVersion } from '../services/updaterService';
import { useAppStore } from '../store/useAppStore';
import { COLORS, RADII, SPACING } from '../theme/tokens';
import { VolumeUnit, WeightDisplayPrefs, WeightUnit } from '../types/domain';

interface SettingsScreenProps {
  onBack?: () => void;
}

const CURRENCIES = ['Rs.', '$', '€', '£'];
const PRECISIONS = [0, 1, 2, 3];
const WEIGHT_PREF_UNITS: WeightUnit[] = ['g', 'kg', 'lb', 'oz'];
const VOLUME_PREF_UNITS: VolumeUnit[] = ['ml', 'L', 'tsp', 'tbsp', 'cups'];

export const SettingsScreen: React.FC<SettingsScreenProps> = ({ onBack }) => {
  const {
    settings,
    recipes,
    ingredients,
    snapshots,
    updateStatus,
    latestRelease,
    downloadProgress,
    updateError,
    updateSettings,
    buildCurrentBackupPayload,
    restoreBackup,
    restoreLocalSnapshot,
    checkForUpdates,
    installAvailableUpdate,
  } = useAppStore();

  const [exportOpen, setExportOpen] = useState(false);
  const [importOpen, setImportOpen] = useState(false);

  const installedVersion = getInstalledAppVersion();

  const previewStrings = formatEnabledWeightDisplays(
    125,
    'g',
    settings.weightDisplay,
    settings.decimalPrecision
  );

  const toggleWeightKey = (key: keyof WeightDisplayPrefs) => {
    updateSettings({
      weightDisplay: {
        ...settings.weightDisplay,
        [key]: !settings.weightDisplay[key],
      },
    });
  };

  return (
    <View style={styles.container}>
      {/* Top Header with Back Button */}
      <View style={styles.topBar}>
        {onBack ? (
          <Pressable onPress={onBack} style={styles.backBtn}>
            <Feather name="chevron-left" size={20} color={COLORS.ink} />
            <Text style={styles.backText}>Back</Text>
          </Pressable>
        ) : (
          <View />
        )}
        <Text style={styles.topTitle}>Settings</Text>
        <View style={styles.versionBadge}>
          <Text style={styles.versionBadgeText}>v{installedVersion}</Text>
        </View>
      </View>

      <ScrollView
        contentContainerStyle={styles.scrollContent}
        showsVerticalScrollIndicator={false}
      >
        {/* App Updates & Auto-Update */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <View>
              <Text style={styles.sectionTitle}>App Updates</Text>
              <Text style={styles.toggleSub}>
                Installed: v{installedVersion}
                {settings.lastUpdateCheckAt
                  ? ` • Checked ${new Date(settings.lastUpdateCheckAt).toLocaleDateString()}`
                  : ''}
              </Text>
            </View>
            <View style={[styles.pill, { backgroundColor: COLORS.primarySoft }]}>
              <Text style={[styles.pillText, { color: COLORS.primary }]}>GitHub Releases</Text>
            </View>
          </View>

          <View style={styles.toggleRow}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.toggleLabel}>Auto-Check for Updates</Text>
              <Text style={styles.toggleSub}>
                Silently checks for new APK releases on launch when online
              </Text>
            </View>
            <Switch
              value={settings.autoCheckUpdates}
              onValueChange={(v) => updateSettings({ autoCheckUpdates: v })}
              trackColor={{ false: COLORS.border, true: COLORS.primary }}
            />
          </View>

          <Pressable
            onPress={() => checkForUpdates(false)}
            disabled={updateStatus === 'checking' || updateStatus === 'downloading'}
            style={[
              styles.secondaryBtn,
              (updateStatus === 'checking' || updateStatus === 'downloading') && {
                opacity: 0.65,
              },
            ]}
          >
            {updateStatus === 'checking' ? (
              <View style={{ flexDirection: 'row', alignItems: 'center', gap: 8 }}>
                <ActivityIndicator size="small" color={COLORS.ink} />
                <Text style={styles.secondaryBtnText}>Checking GitHub Releases...</Text>
              </View>
            ) : (
              <Text style={styles.secondaryBtnText}>Check for Update</Text>
            )}
          </Pressable>

          {updateStatus === 'up_to_date' ? (
            <View style={[styles.statusBox, { backgroundColor: COLORS.sageSoft }]}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.sage }}>
                You are on the latest version (v{installedVersion}).
              </Text>
            </View>
          ) : null}

          {updateStatus === 'error' && updateError ? (
            <View style={[styles.statusBox, { backgroundColor: COLORS.amberSoft }]}>
              <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.amber }}>
                {updateError}
              </Text>
            </View>
          ) : null}

          {latestRelease?.hasUpdate ? (
            <View style={styles.updateCard}>
              <View style={styles.rowBetween}>
                <Text style={{ fontSize: 13, fontWeight: '800', color: COLORS.primary }}>
                  New Release Available: v{latestRelease.version}
                </Text>
                {latestRelease.apkAsset ? (
                  <Text style={{ fontSize: 11, color: COLORS.muted, fontWeight: '700' }}>
                    {(latestRelease.apkAsset.sizeBytes / (1024 * 1024)).toFixed(1)} MB
                  </Text>
                ) : null}
              </View>
              {latestRelease.notes ? (
                <Text style={styles.releaseNotes} numberOfLines={4}>
                  {latestRelease.notes}
                </Text>
              ) : null}

              {updateStatus === 'downloading' ? (
                <View style={{ gap: 6 }}>
                  <View style={styles.progressTrack}>
                    <View
                      style={[
                        styles.progressFill,
                        { width: `${Math.round(downloadProgress * 100)}%` },
                      ]}
                    />
                  </View>
                  <Text style={{ fontSize: 11, color: COLORS.primary, fontWeight: '700' }}>
                    Downloading &amp; verifying SHA-256... {Math.round(downloadProgress * 100)}%
                  </Text>
                </View>
              ) : (
                <View style={styles.btnRow}>
                  <Pressable onPress={installAvailableUpdate} style={styles.primaryBtn}>
                    <Text style={styles.primaryBtnText}>Download &amp; Install APK</Text>
                  </Pressable>
                  <Pressable
                    onPress={() => Linking.openURL(latestRelease.htmlUrl || RELEASES_PAGE_URL)}
                    style={styles.secondaryBtn}
                  >
                    <Text style={styles.secondaryBtnText}>Release Page</Text>
                  </Pressable>
                </View>
              )}
            </View>
          ) : null}
        </View>

        {/* Export / Import Full Database Backup */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Export / Import Database</Text>
            <View style={[styles.pill, { backgroundColor: COLORS.sageSoft }]}>
              <Text style={[styles.pillText, { color: COLORS.sage }]}>AES-256-GCM</Text>
            </View>
          </View>
          <Text style={styles.toggleSub}>
            Exports all recipes, generic ingredients, prices, nutrition, categories, and settings into a password-encrypted .bakescale.enc archive.
          </Text>
          <View style={styles.btnRow}>
            <Pressable onPress={() => setExportOpen(true)} style={styles.primaryBtn}>
              <Text style={styles.primaryBtnText}>Export Database</Text>
            </Pressable>
            <Pressable onPress={() => setImportOpen(true)} style={styles.secondaryBtn}>
              <Text style={styles.secondaryBtnText}>Import Database</Text>
            </Pressable>
          </View>

          {snapshots.length > 0 ? (
            <View style={{ marginTop: 8, gap: 6 }}>
              <Text style={styles.label}>Local Recovery Snapshots</Text>
              {snapshots.map((snap) => (
                <Pressable
                  key={snap.id}
                  onPress={() =>
                    Alert.alert(
                      'Restore Snapshot?',
                      `Revert local database to snapshot from ${new Date(snap.createdAt).toLocaleString()}?`,
                      [
                        { text: 'Cancel', style: 'cancel' },
                        {
                          text: 'Restore',
                          onPress: () => restoreLocalSnapshot(snap.id),
                        },
                      ]
                    )
                  }
                  style={styles.snapshotRow}
                >
                  <Text style={{ fontSize: 12, fontWeight: '600', color: COLORS.ink }}>
                    {snap.reason}
                  </Text>
                  <Text style={{ fontSize: 11, color: COLORS.primary, fontWeight: '700' }}>
                    {new Date(snap.createdAt).toLocaleDateString()} &bull; Restore
                  </Text>
                </Pressable>
              ))}
            </View>
          ) : null}
        </View>

        {/* Weight Display Toggles */}
        <View style={styles.card}>
          <View style={styles.rowBetween}>
            <Text style={styles.sectionTitle}>Weight Unit Display</Text>
            <View style={styles.pill}>
              <Text style={styles.pillText}>Multi-unit</Text>
            </View>
          </View>
          <View style={styles.previewBox}>
            <Text style={styles.previewHint}>Live preview (Butter 125 g):</Text>
            <Text style={styles.previewValue}>
              {previewStrings.length > 0 ? previewStrings.join(' | ') : 'No weight units enabled'}
            </Text>
          </View>

          {[
            { key: 'g' as const, label: 'Grams (g)', sub: 'Base metric weight' },
            { key: 'kg' as const, label: 'Kilograms (kg)', sub: '1 kg = 1,000 g' },
            { key: 'lb' as const, label: 'Pounds (lb)', sub: '1 lb = 453.59237 g' },
            { key: 'oz' as const, label: 'Ounces (oz)', sub: '1 oz = 28.34952 g' },
          ].map((row) => (
            <View key={row.key} style={styles.toggleRow}>
              <View>
                <Text style={styles.toggleLabel}>{row.label}</Text>
                <Text style={styles.toggleSub}>{row.sub}</Text>
              </View>
              <Switch
                value={settings.weightDisplay[row.key]}
                onValueChange={() => toggleWeightKey(row.key)}
                trackColor={{ false: COLORS.border, true: COLORS.primary }}
              />
            </View>
          ))}
        </View>

        {/* Preferred Default Units */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Preferred Default Units</Text>
          <Text style={styles.label}>Preferred Weight Unit</Text>
          <View style={styles.chipRow}>
            {WEIGHT_PREF_UNITS.map((u) => {
              const active = settings.preferredWeightUnit === u;
              return (
                <Pressable
                  key={u}
                  onPress={() => updateSettings({ preferredWeightUnit: u })}
                  style={[styles.choiceChip, active && styles.choiceChipActive]}
                >
                  <Text style={[styles.choiceText, active && { color: COLORS.white }]}>
                    {u}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 6 }]}>Preferred Volume Unit</Text>
          <View style={styles.chipRow}>
            {VOLUME_PREF_UNITS.map((u) => {
              const active = settings.preferredVolumeUnit === u;
              return (
                <Pressable
                  key={u}
                  onPress={() => updateSettings({ preferredVolumeUnit: u })}
                  style={[styles.choiceChip, active && styles.choiceChipActive]}
                >
                  <Text style={[styles.choiceText, active && { color: COLORS.white }]}>
                    {u}
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Currency & Precision */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Currency &amp; Decimal Precision</Text>
          <Text style={styles.label}>Currency Symbol</Text>
          <View style={styles.chipRow}>
            {CURRENCIES.map((c) => {
              const active = settings.currency === c;
              return (
                <Pressable
                  key={c}
                  onPress={() => updateSettings({ currency: c })}
                  style={[styles.choiceChip, active && styles.choiceChipActive]}
                >
                  <Text style={[styles.choiceText, active && { color: COLORS.white }]}>
                    {c}
                  </Text>
                </Pressable>
              );
            })}
          </View>

          <Text style={[styles.label, { marginTop: 6 }]}>Display Precision (Decimals)</Text>
          <View style={styles.chipRow}>
            {PRECISIONS.map((p) => {
              const active = settings.decimalPrecision === p;
              return (
                <Pressable
                  key={p}
                  onPress={() => updateSettings({ decimalPrecision: p })}
                  style={[styles.choiceChip, active && styles.choiceChipActive]}
                >
                  <Text style={[styles.choiceText, active && { color: COLORS.white }]}>
                    {p} dec
                  </Text>
                </Pressable>
              );
            })}
          </View>
        </View>

        {/* Nutrition Preferences */}
        <View style={styles.card}>
          <Text style={styles.sectionTitle}>Nutritional Calculation Preferences</Text>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.toggleLabel}>Show Nutrition Data Source</Text>
              <Text style={styles.toggleSub}>Displays USDA FoodData Central / Custom labels</Text>
            </View>
            <Switch
              value={settings.showNutritionSource}
              onValueChange={(v) => updateSettings({ showNutritionSource: v })}
              trackColor={{ false: COLORS.border, true: COLORS.sage }}
            />
          </View>
          <View style={styles.toggleRow}>
            <View style={{ flex: 1, paddingRight: 8 }}>
              <Text style={styles.toggleLabel}>Highlight Missing Nutrition</Text>
              <Text style={styles.toggleSub}>Warns instead of assuming zero calories</Text>
            </View>
            <Switch
              value={settings.warnMissingNutrition}
              onValueChange={(v) => updateSettings({ warnMissingNutrition: v })}
              trackColor={{ false: COLORS.border, true: COLORS.amber }}
            />
          </View>
        </View>
      </ScrollView>

      <BackupExportSheet
        visible={exportOpen}
        recipeCount={recipes.length}
        ingredientCount={ingredients.length}
        buildPayload={buildCurrentBackupPayload}
        onClose={() => setExportOpen(false)}
        onExportComplete={(msg) => Alert.alert('Backup Ready', msg)}
      />

      <BackupImportSheet
        visible={importOpen}
        onClose={() => setImportOpen(false)}
        onRestore={restoreBackup}
        onRestoreComplete={(msg) => Alert.alert('Restore Complete', msg)}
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
  backBtn: { flexDirection: 'row', alignItems: 'center', gap: 4, paddingVertical: 4, minWidth: 64 },
  backText: { fontSize: 14, fontWeight: '700', color: COLORS.ink },
  topTitle: { fontSize: 17, fontWeight: '800', color: COLORS.ink },
  versionBadge: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.pill,
    paddingHorizontal: 9,
    paddingVertical: 3,
    minWidth: 64,
    alignItems: 'center',
  },
  versionBadgeText: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  scrollContent: { padding: SPACING.lg, gap: SPACING.md, paddingBottom: 32 },
  card: {
    backgroundColor: COLORS.surface,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.lg,
    padding: SPACING.md,
    gap: 8,
  },
  rowBetween: { flexDirection: 'row', justifyContent: 'space-between', alignItems: 'center' },
  sectionTitle: { fontSize: 14, fontWeight: '800', color: COLORS.ink },
  pill: { backgroundColor: COLORS.primarySoft, borderRadius: RADII.pill, paddingHorizontal: 8, paddingVertical: 3 },
  pillText: { fontSize: 10, fontWeight: '800', color: COLORS.primary },
  statusBox: { borderRadius: RADII.md, padding: 10 },
  updateCard: {
    backgroundColor: COLORS.primarySoft,
    borderWidth: 1,
    borderColor: COLORS.primary,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 8,
  },
  releaseNotes: { fontSize: 11, color: COLORS.ink, lineHeight: 16 },
  progressTrack: {
    height: 8,
    borderRadius: 99,
    backgroundColor: COLORS.white,
    overflow: 'hidden',
  },
  progressFill: {
    height: '100%',
    backgroundColor: COLORS.primary,
  },
  previewBox: { backgroundColor: COLORS.surfaceAlt, borderRadius: RADII.md, padding: 10 },
  previewHint: { fontSize: 11, color: COLORS.muted },
  previewValue: { fontSize: 13, fontWeight: '800', color: COLORS.ink, marginTop: 2, fontVariant: ['tabular-nums'] },
  toggleRow: {
    flexDirection: 'row',
    alignItems: 'center',
    justifyContent: 'space-between',
    paddingVertical: 6,
    borderTopWidth: 1,
    borderTopColor: COLORS.surfaceAlt,
  },
  toggleLabel: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  toggleSub: { fontSize: 11, color: COLORS.muted, marginTop: 1 },
  label: { fontSize: 11, fontWeight: '700', color: COLORS.muted },
  chipRow: { flexDirection: 'row', flexWrap: 'wrap', gap: 8 },
  choiceChip: {
    borderWidth: 1,
    borderColor: COLORS.border,
    backgroundColor: COLORS.bg,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 7,
  },
  choiceChipActive: { backgroundColor: COLORS.primary, borderColor: COLORS.primary },
  choiceText: { fontSize: 12, fontWeight: '700', color: COLORS.ink },
  btnRow: { flexDirection: 'row', gap: 10, marginTop: 4 },
  primaryBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '800' },
  secondaryBtn: {
    flex: 1,
    backgroundColor: COLORS.surfaceAlt,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingVertical: 12,
    alignItems: 'center',
  },
  secondaryBtnText: { color: COLORS.ink, fontSize: 13, fontWeight: '800' },
  snapshotRow: {
    flexDirection: 'row',
    justifyContent: 'space-between',
    alignItems: 'center',
    backgroundColor: COLORS.bg,
    borderRadius: RADII.sm,
    padding: 10,
    borderWidth: 1,
    borderColor: COLORS.border,
  },
});
