import React, { useState } from 'react';
import {
  ActivityIndicator,
  Modal,
  Pressable,
  ScrollView,
  StyleSheet,
  Text,
  TextInput,
  View,
} from 'react-native';
import {
  BackupError,
  DatabaseBackupPayload,
  decryptDatabaseBackup,
  encryptDatabaseBackup,
  EncryptedBackupEnvelope,
  inspectEncryptedBackupHeader,
} from '../engines/backup';
import {
  exportAndShareEncryptedBackup,
  nativeRandomBytes,
  pickAndReadTextDocument,
} from '../services/nativeIO';
import { COLORS, RADII, SPACING } from '../theme/tokens';

interface BackupExportSheetProps {
  visible: boolean;
  recipeCount: number;
  ingredientCount: number;
  buildPayload: () => DatabaseBackupPayload;
  onClose: () => void;
  onExportComplete: (message: string) => void;
}

export const BackupExportSheet: React.FC<BackupExportSheetProps> = ({
  visible,
  recipeCount,
  ingredientCount,
  buildPayload,
  onClose,
  onExportComplete,
}) => {
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const handleExport = async (shareViaSheet: boolean) => {
    if (password.length < 4) {
      setError('Enter a password of at least 4 characters.');
      return;
    }
    if (password !== confirmPassword) {
      setError('Passwords do not match.');
      return;
    }

    setBusy(true);
    setError(null);
    try {
      const payload = buildPayload();
      const encrypted = await encryptDatabaseBackup(payload, password, nativeRandomBytes);
      const uri = await exportAndShareEncryptedBackup(encrypted, shareViaSheet);
      setPassword('');
      setConfirmPassword('');
      onClose();
      onExportComplete(
        shareViaSheet
          ? 'Encrypted backup prepared for sharing.'
          : `Encrypted backup saved locally:\n${uri}`
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to create encrypted backup.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={onClose}>
      <Pressable style={styles.backdrop} onPress={onClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>Export Encrypted Backup</Text>
            <Pressable onPress={onClose}>
              <Text style={styles.closeText}>Close</Text>
            </Pressable>
          </View>

          <View style={[styles.infoBanner, { backgroundColor: COLORS.sageSoft }]}>
            <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.sage }}>
              AES-256-GCM + Argon2id Key Derivation
            </Text>
            <Text style={{ fontSize: 11, color: COLORS.muted, marginTop: 2 }}>
              Unique random salt &amp; nonce. Metadata authenticated. Password is never stored.
            </Text>
          </View>

          <View style={styles.metaBox}>
            <Text style={styles.metaLine}>Recipes &amp; Steps: {recipeCount}</Text>
            <Text style={styles.metaLine}>Generic Ingredients &amp; Nutrition: {ingredientCount}</Text>
            <Text style={styles.metaLine}>Format: .bakescale.enc (v1)</Text>
          </View>

          <View>
            <Text style={styles.label}>Backup Password</Text>
            <TextInput
              value={password}
              onChangeText={setPassword}
              secureTextEntry
              placeholder="Enter strong password"
              style={styles.input}
            />
          </View>
          <View>
            <Text style={styles.label}>Confirm Password</Text>
            <TextInput
              value={confirmPassword}
              onChangeText={setConfirmPassword}
              secureTextEntry
              placeholder="Re-enter password"
              style={styles.input}
            />
          </View>

          {error ? <Text style={styles.errorText}>{error}</Text> : null}

          {busy ? (
            <View style={{ paddingVertical: 12, alignItems: 'center' }}>
              <ActivityIndicator color={COLORS.primary} />
              <Text style={{ fontSize: 12, color: COLORS.muted, marginTop: 6 }}>
                Deriving key &amp; encrypting database...
              </Text>
            </View>
          ) : (
            <View style={styles.btnRow}>
              <Pressable onPress={() => handleExport(false)} style={styles.secondaryBtn}>
                <Text style={styles.secondaryBtnText}>Save Locally</Text>
              </Pressable>
              <Pressable onPress={() => handleExport(true)} style={styles.primaryBtn}>
                <Text style={styles.primaryBtnText}>Share Backup</Text>
              </Pressable>
            </View>
          )}
        </Pressable>
      </Pressable>
    </Modal>
  );
};

interface BackupImportSheetProps {
  visible: boolean;
  onClose: () => void;
  onRestore: (payload: DatabaseBackupPayload, mode: 'merge' | 'replace') => Promise<void>;
  onRestoreComplete: (message: string) => void;
}

export const BackupImportSheet: React.FC<BackupImportSheetProps> = ({
  visible,
  onClose,
  onRestore,
  onRestoreComplete,
}) => {
  const [fileName, setFileName] = useState<string | null>(null);
  const [rawContent, setRawContent] = useState<string | null>(null);
  const [envelope, setEnvelope] = useState<EncryptedBackupEnvelope | null>(null);
  const [password, setPassword] = useState('');
  const [decrypted, setDecrypted] = useState<DatabaseBackupPayload | null>(null);
  const [mode, setMode] = useState<'merge' | 'replace'>('merge');
  const [replaceConfirmed, setReplaceConfirmed] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const reset = () => {
    setFileName(null);
    setRawContent(null);
    setEnvelope(null);
    setPassword('');
    setDecrypted(null);
    setMode('merge');
    setReplaceConfirmed(false);
    setError(null);
  };

  const handleClose = () => {
    reset();
    onClose();
  };

  const handlePickFile = async () => {
    setError(null);
    try {
      const picked = await pickAndReadTextDocument();
      if (!picked) return;
      const header = inspectEncryptedBackupHeader(picked.content);
      setFileName(picked.name);
      setRawContent(picked.content);
      setEnvelope(header);
      setDecrypted(null);
    } catch (err) {
      setError(
        err instanceof BackupError
          ? err.message
          : 'Could not read backup file. Ensure it is a valid .bakescale.enc file.'
      );
    }
  };

  const handleDecrypt = async () => {
    if (!rawContent) return;
    setBusy(true);
    setError(null);
    try {
      const payload = await decryptDatabaseBackup(rawContent, password);
      setDecrypted(payload);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Failed to decrypt backup.');
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmRestore = async () => {
    if (!decrypted) return;
    if (mode === 'replace' && !replaceConfirmed) {
      setError('Please confirm overwriting your current local database.');
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await onRestore(decrypted, mode);
      handleClose();
      onRestoreComplete(
        mode === 'replace'
          ? 'Database replaced from backup (a local recovery snapshot was saved first).'
          : 'Backup merged safely into your local database.'
      );
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Restore failed.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <Modal visible={visible} transparent animationType="slide" onRequestClose={handleClose}>
      <Pressable style={styles.backdrop} onPress={handleClose}>
        <Pressable style={styles.sheet} onPress={(e) => e.stopPropagation()}>
          <View style={styles.handle} />
          <View style={styles.headerRow}>
            <Text style={styles.title}>Restore Encrypted Backup</Text>
            <Pressable onPress={handleClose}>
              <Text style={styles.closeText}>Cancel</Text>
            </Pressable>
          </View>

          <ScrollView style={{ maxHeight: 460 }} showsVerticalScrollIndicator={false}>
            <Pressable onPress={handlePickFile} style={styles.pickBtn}>
              <Text style={styles.pickBtnText}>
                {fileName ? `Selected: ${fileName}` : '1. Choose Backup File (.bakescale.enc)'}
              </Text>
            </Pressable>

            {envelope && !decrypted ? (
              <View style={{ marginTop: 12, gap: 10 }}>
                <View style={styles.metaBox}>
                  <Text style={styles.metaLine}>
                    Exported: {new Date(envelope.exportedAt).toLocaleString()}
                  </Text>
                  <Text style={styles.metaLine}>
                    Contains: {envelope.metadata.recipeCount} recipes,{' '}
                    {envelope.metadata.ingredientCount} ingredients
                  </Text>
                </View>

                <Text style={styles.label}>2. Enter Backup Password</Text>
                <TextInput
                  value={password}
                  onChangeText={setPassword}
                  secureTextEntry
                  placeholder="Backup password"
                  style={styles.input}
                />

                <Pressable
                  onPress={handleDecrypt}
                  disabled={busy}
                  style={styles.primaryBtnFull}
                >
                  <Text style={styles.primaryBtnText}>
                    {busy ? 'Decrypting & Verifying...' : 'Verify & Preview Contents'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {decrypted ? (
              <View style={{ marginTop: 12, gap: 10 }}>
                <View style={[styles.infoBanner, { backgroundColor: COLORS.sageSoft }]}>
                  <Text style={{ fontSize: 12, fontWeight: '700', color: COLORS.sage }}>
                    Verified &amp; Decrypted Successfully
                  </Text>
                  <Text style={{ fontSize: 11, color: COLORS.muted, marginTop: 2 }}>
                    {decrypted.recipes.length} recipes &bull; {decrypted.genericIngredients.length}{' '}
                    ingredients &bull; {decrypted.categories.length} categories
                  </Text>
                </View>

                <Pressable
                  onPress={() => {
                    setMode('merge');
                    setReplaceConfirmed(false);
                  }}
                  style={[
                    styles.modeCard,
                    mode === 'merge' && { borderColor: COLORS.primary, backgroundColor: COLORS.primarySoft },
                  ]}
                >
                  <Text style={styles.modeTitle}>Merge with Existing Data</Text>
                  <Text style={styles.modeSub}>
                    Keeps your current recipes &amp; ingredients; renames duplicate recipe names safely.
                  </Text>
                </Pressable>

                <Pressable
                  onPress={() => setMode('replace')}
                  style={[
                    styles.modeCard,
                    mode === 'replace' && { borderColor: COLORS.danger, backgroundColor: COLORS.dangerSoft },
                  ]}
                >
                  <Text style={[styles.modeTitle, mode === 'replace' && { color: COLORS.danger }]}>
                    Replace Entire Local Database
                  </Text>
                  <Text style={styles.modeSub}>
                    Automatically saves a recoverable local snapshot before replacing.
                  </Text>
                </Pressable>

                {mode === 'replace' ? (
                  <Pressable
                    onPress={() => setReplaceConfirmed(!replaceConfirmed)}
                    style={styles.confirmCheck}
                  >
                    <View
                      style={[
                        styles.checkbox,
                        replaceConfirmed && { backgroundColor: COLORS.danger, borderColor: COLORS.danger },
                      ]}
                    />
                    <Text style={{ fontSize: 12, color: COLORS.danger, fontWeight: '600', flex: 1 }}>
                      I understand this replaces all current local recipes and settings.
                    </Text>
                  </Pressable>
                ) : null}

                <Pressable
                  onPress={handleConfirmRestore}
                  disabled={busy}
                  style={styles.primaryBtnFull}
                >
                  <Text style={styles.primaryBtnText}>
                    {busy ? 'Restoring...' : 'Confirm Database Restore'}
                  </Text>
                </Pressable>
              </View>
            ) : null}

            {error ? <Text style={styles.errorText}>{error}</Text> : null}
          </ScrollView>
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
  infoBanner: { borderRadius: RADII.md, padding: SPACING.md },
  metaBox: {
    backgroundColor: COLORS.surfaceAlt,
    borderRadius: RADII.md,
    padding: SPACING.md,
    gap: 4,
  },
  metaLine: { fontSize: 12, color: COLORS.ink, fontWeight: '600' },
  label: { fontSize: 11, fontWeight: '700', color: COLORS.muted, marginBottom: 4 },
  input: {
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.sm,
    paddingHorizontal: 12,
    paddingVertical: 10,
    fontSize: 14,
    backgroundColor: COLORS.bg,
    color: COLORS.ink,
  },
  btnRow: { flexDirection: 'row', gap: SPACING.sm },
  secondaryBtn: {
    flex: 1,
    borderWidth: 1,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  secondaryBtnText: { color: COLORS.ink, fontSize: 13, fontWeight: '700' },
  primaryBtn: {
    flex: 1,
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnFull: {
    backgroundColor: COLORS.primary,
    borderRadius: RADII.md,
    paddingVertical: 13,
    alignItems: 'center',
  },
  primaryBtnText: { color: COLORS.white, fontSize: 13, fontWeight: '700' },
  pickBtn: {
    borderWidth: 1.5,
    borderStyle: 'dashed',
    borderColor: COLORS.primary,
    backgroundColor: COLORS.primarySoft,
    borderRadius: RADII.md,
    paddingVertical: 14,
    paddingHorizontal: 12,
    alignItems: 'center',
  },
  pickBtnText: { color: COLORS.primary, fontSize: 13, fontWeight: '700' },
  modeCard: {
    borderWidth: 1.5,
    borderColor: COLORS.border,
    borderRadius: RADII.md,
    padding: SPACING.md,
    backgroundColor: COLORS.bg,
  },
  modeTitle: { fontSize: 13, fontWeight: '700', color: COLORS.ink },
  modeSub: { fontSize: 11, color: COLORS.muted, marginTop: 2 },
  confirmCheck: {
    flexDirection: 'row',
    alignItems: 'center',
    gap: 10,
    paddingVertical: 4,
  },
  checkbox: {
    width: 18,
    height: 18,
    borderRadius: 4,
    borderWidth: 1.5,
    borderColor: COLORS.danger,
  },
  errorText: { color: COLORS.danger, fontSize: 12, fontWeight: '600', marginTop: 8 },
});
