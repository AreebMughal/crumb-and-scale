import * as Crypto from 'expo-crypto';
import * as DocumentPicker from 'expo-document-picker';
import { File, Paths } from 'expo-file-system';
import * as ImagePicker from 'expo-image-picker';
import * as Print from 'expo-print';
import * as Sharing from 'expo-sharing';

export function nativeRandomBytes(length: number): Uint8Array {
  return Crypto.getRandomBytes(length);
}

function sanitizeFileName(name: string): string {
  const cleaned = name
    .trim()
    .toLowerCase()
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
  return cleaned || 'recipe';
}

export async function writeAndShareTextFile(
  filename: string,
  content: string,
  mimeType: string,
  dialogTitle: string
): Promise<string> {
  const file = new File(Paths.cache, filename);
  if (!file.exists) {
    file.create({ intermediates: true, overwrite: true });
  }
  await file.write(content);

  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(file.uri, {
      mimeType,
      dialogTitle,
    });
  }
  return file.uri;
}

export async function saveTextFileLocally(filename: string, content: string): Promise<string> {
  const file = new File(Paths.document, filename);
  if (!file.exists) {
    file.create({ intermediates: true, overwrite: true });
  }
  await file.write(content);
  return file.uri;
}

export async function exportAndSharePortableRecipe(
  recipeName: string,
  jsonContent: string
): Promise<string> {
  const filename = `${sanitizeFileName(recipeName)}.recipe`;
  return writeAndShareTextFile(
    filename,
    jsonContent,
    'application/json',
    `Share ${recipeName}`
  );
}

export async function exportAndShareEncryptedBackup(
  encryptedContent: string,
  shareViaSheet: boolean
): Promise<string> {
  const stamp = new Date().toISOString().slice(0, 10);
  const filename = `crumb-and-scale-backup-${stamp}.bakescale.enc`;
  if (shareViaSheet) {
    return writeAndShareTextFile(
      filename,
      encryptedContent,
      'application/octet-stream',
      'Share Encrypted Database Backup'
    );
  }
  return saveTextFileLocally(filename, encryptedContent);
}

export async function exportAndSharePrintablePdf(
  recipeName: string,
  html: string
): Promise<string> {
  const { uri } = await Print.printToFileAsync({ html });
  const canShare = await Sharing.isAvailableAsync();
  if (canShare) {
    await Sharing.shareAsync(uri, {
      mimeType: 'application/pdf',
      dialogTitle: `Share ${recipeName} PDF`,
      UTI: 'com.adobe.pdf',
    });
  }
  return uri;
}

export async function pickAndReadTextDocument(): Promise<{
  name: string;
  content: string;
} | null> {
  const result = await DocumentPicker.getDocumentAsync({
    type: ['*/*'],
    copyToCacheDirectory: true,
    multiple: false,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const asset = result.assets[0];
  const file = new File(asset.uri);
  const content = await file.text();
  return { name: asset.name, content };
}

export async function pickRecipeImage(): Promise<string | null> {
  const permission = await ImagePicker.requestMediaLibraryPermissionsAsync();
  if (!permission.granted) {
    return null;
  }
  const result = await ImagePicker.launchImageLibraryAsync({
    mediaTypes: ['images'],
    allowsEditing: true,
    aspect: [16, 9],
    quality: 0.7,
  });

  if (result.canceled || !result.assets || result.assets.length === 0) {
    return null;
  }

  const pickedUri = result.assets[0].uri;
  const ext = pickedUri.split('.').pop()?.toLowerCase() || 'jpg';
  const dest = new File(Paths.document, `recipe-img-${Date.now()}.${ext}`);
  const src = new File(pickedUri);
  await src.copy(dest);
  return dest.uri;
}

export async function readImageAsBase64(uri: string | null): Promise<string | null> {
  if (!uri) return null;
  try {
    const file = new File(uri);
    if (!file.exists) return null;
    return await file.base64();
  } catch {
    return null;
  }
}
