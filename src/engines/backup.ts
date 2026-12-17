import { gcm } from '@noble/ciphers/aes.js';
import { argon2idAsync } from '@noble/hashes/argon2.js';
import { z } from 'zod';
import {
  AppSettings,
  Category,
  GenericIngredient,
  Recipe,
} from '../types/domain';
import { PortableIngredientSnapshotSchema } from './recipePortability';

export const BACKUP_FORMAT_ID = 'crumb-and-scale-full-backup';
export const BACKUP_FORMAT_VERSION = 1;
export const DB_SCHEMA_VERSION = 1;

const MeasurementUnitSchema = z.enum([
  'g',
  'kg',
  'lb',
  'oz',
  'ml',
  'L',
  'tsp',
  'tbsp',
  'cups',
  'pcs',
  'eggs',
  'pack',
  'pinch',
  'slice',
]);

export const BackupCategorySchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  sortOrder: z.number().int(),
  isDefault: z.boolean(),
});

export const BackupGenericIngredientSchema = PortableIngredientSnapshotSchema.extend({
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const BackupRecipeSchema = z.object({
  id: z.string().min(1),
  name: z.string().min(1),
  description: z.string().default(''),
  categoryId: z.string().min(1),
  servings: z.number().int().positive().nullable().default(null),
  imageUri: z.string().nullable().default(null),
  scaling: z.object({
    mode: z.enum(['quick', 'ingredient']),
    quickMultiplier: z.number().positive(),
    referenceItemId: z.string().nullable().default(null),
    targetQuantity: z.number().positive().nullable().default(null),
  }),
  items: z.array(
    z.object({
      id: z.string().min(1),
      recipeId: z.string().min(1),
      genericIngredientId: z.string().min(1),
      sortOrder: z.number().int(),
      originalQty: z.number().positive(),
      unit: MeasurementUnitSchema,
      pricingSource: z.enum(['generic', 'custom']),
      customPurchaseQty: z.number().positive().nullable().default(null),
      customPurchaseUnit: MeasurementUnitSchema.nullable().default(null),
      customPrice: z.number().min(0).nullable().default(null),
    })
  ),
  instructions: z.array(
    z.object({
      id: z.string().min(1),
      recipeId: z.string().min(1),
      stepNumber: z.number().int().min(1),
      text: z.string(),
    })
  ),
  createdAt: z.string(),
  updatedAt: z.string(),
});

export const BackupSettingsSchema = z.object({
  currency: z.string().min(1),
  decimalPrecision: z.number().int().min(0).max(6),
  weightDisplay: z.object({
    g: z.boolean(),
    kg: z.boolean(),
    lb: z.boolean(),
    oz: z.boolean(),
  }),
  preferredWeightUnit: z.enum(['g', 'kg', 'lb', 'oz']),
  preferredVolumeUnit: z.enum(['ml', 'L', 'tsp', 'tbsp', 'cups']),
  showNutritionSource: z.boolean(),
  warnMissingNutrition: z.boolean(),
  autoCheckUpdates: z.boolean().default(true),
  lastUpdateCheckAt: z.string().nullable().default(null),
});

export const DatabaseBackupPayloadSchema = z.object({
  schemaVersion: z.number().int().min(1),
  exportedAt: z.string(),
  categories: z.array(BackupCategorySchema),
  genericIngredients: z.array(BackupGenericIngredientSchema),
  recipes: z.array(BackupRecipeSchema),
  settings: BackupSettingsSchema,
});

export type DatabaseBackupPayload = z.infer<typeof DatabaseBackupPayloadSchema>;

export const EncryptedBackupEnvelopeSchema = z.object({
  format: z.literal(BACKUP_FORMAT_ID),
  version: z.number().int().min(1),
  exportedAt: z.string(),
  metadata: z.object({
    recipeCount: z.number().int().min(0),
    ingredientCount: z.number().int().min(0),
    categoryCount: z.number().int().min(0),
    schemaVersion: z.number().int().min(1),
  }),
  kdf: z.object({
    algorithm: z.literal('argon2id'),
    t: z.number().int().min(1),
    m: z.number().int().min(1024),
    p: z.number().int().min(1),
    saltB64: z.string().min(16),
  }),
  cipher: z.object({
    algorithm: z.literal('aes-256-gcm'),
    nonceB64: z.string().min(12),
  }),
  ciphertextB64: z.string().min(16),
});

export type EncryptedBackupEnvelope = z.infer<typeof EncryptedBackupEnvelopeSchema>;

export class BackupError extends Error {
  constructor(
    public readonly code:
      | 'EMPTY_PASSWORD'
      | 'INVALID_PASSWORD'
      | 'CORRUPTED_FILE'
      | 'UNSUPPORTED_FORMAT'
      | 'UNSUPPORTED_VERSION',
    message: string
  ) {
    super(message);
    this.name = 'BackupError';
  }
}

const BASE64_CHARS = 'ABCDEFGHIJKLMNOPQRSTUVWXYZabcdefghijklmnopqrstuvwxyz0123456789+/';

export function bytesToBase64(bytes: Uint8Array): string {
  let out = '';
  for (let i = 0; i < bytes.length; i += 3) {
    const b0 = bytes[i];
    const b1 = i + 1 < bytes.length ? bytes[i + 1] : 0;
    const b2 = i + 2 < bytes.length ? bytes[i + 2] : 0;
    const triple = (b0 << 16) | (b1 << 8) | b2;
    out += BASE64_CHARS[(triple >> 18) & 0x3f];
    out += BASE64_CHARS[(triple >> 12) & 0x3f];
    out += i + 1 < bytes.length ? BASE64_CHARS[(triple >> 6) & 0x3f] : '=';
    out += i + 2 < bytes.length ? BASE64_CHARS[triple & 0x3f] : '=';
  }
  return out;
}

export function base64ToBytes(b64: string): Uint8Array {
  const clean = b64.replace(/\s+/g, '');
  if (clean.length % 4 !== 0) {
    throw new BackupError('CORRUPTED_FILE', 'Corrupted base64 encoding in backup file.');
  }
  const padding = clean.endsWith('==') ? 2 : clean.endsWith('=') ? 1 : 0;
  const byteLen = (clean.length / 4) * 3 - padding;
  const out = new Uint8Array(byteLen);
  let outIdx = 0;

  for (let i = 0; i < clean.length; i += 4) {
    const c0 = BASE64_CHARS.indexOf(clean[i]);
    const c1 = BASE64_CHARS.indexOf(clean[i + 1]);
    const c2 = clean[i + 2] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 2]);
    const c3 = clean[i + 3] === '=' ? 0 : BASE64_CHARS.indexOf(clean[i + 3]);
    if (c0 < 0 || c1 < 0 || (clean[i + 2] !== '=' && c2 < 0) || (clean[i + 3] !== '=' && c3 < 0)) {
      throw new BackupError('CORRUPTED_FILE', 'Invalid characters found in backup payload.');
    }
    const triple = (c0 << 18) | (c1 << 12) | (c2 << 6) | c3;
    if (outIdx < byteLen) out[outIdx++] = (triple >> 16) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = (triple >> 8) & 0xff;
    if (outIdx < byteLen) out[outIdx++] = triple & 0xff;
  }
  return out;
}

function encodeUtf8(str: string): Uint8Array {
  return new TextEncoder().encode(str);
}

function decodeUtf8(bytes: Uint8Array): string {
  return new TextDecoder('utf-8', { fatal: true }).decode(bytes);
}

function buildAuthenticatedMetadataBytes(
  envelopeWithoutCiphertext: Omit<EncryptedBackupEnvelope, 'ciphertextB64'>
): Uint8Array {
  return encodeUtf8(JSON.stringify(envelopeWithoutCiphertext));
}

export type RandomBytesFn = (length: number) => Uint8Array;

function defaultRandomBytes(length: number): Uint8Array {
  if (typeof globalThis.crypto !== 'undefined' && typeof globalThis.crypto.getRandomValues === 'function') {
    const arr = new Uint8Array(length);
    globalThis.crypto.getRandomValues(arr);
    return arr;
  }
  throw new Error('No secure random byte generator available. Pass randomBytes explicitly.');
}

export function buildBackupPayload(data: {
  categories: Category[];
  genericIngredients: GenericIngredient[];
  recipes: Recipe[];
  settings: AppSettings;
}): DatabaseBackupPayload {
  return {
    schemaVersion: DB_SCHEMA_VERSION,
    exportedAt: new Date().toISOString(),
    categories: data.categories,
    genericIngredients: data.genericIngredients,
    recipes: data.recipes,
    settings: data.settings,
  };
}

/**
 * Encrypts the complete local database using Argon2id + AES-256-GCM.
 * Password is never stored; header metadata is authenticated via GCM AAD.
 */
export async function encryptDatabaseBackup(
  payload: DatabaseBackupPayload,
  password: string,
  randomBytes: RandomBytesFn = defaultRandomBytes
): Promise<string> {
  if (!password || password.length < 4) {
    throw new BackupError(
      'EMPTY_PASSWORD',
      'Please enter a backup password (at least 4 characters).'
    );
  }

  const salt = randomBytes(16);
  const nonce = randomBytes(12);
  const kdfParams = {
    algorithm: 'argon2id' as const,
    t: 3,
    m: 16384, // 16 MiB — mobile-safe Argon2id parameter
    p: 1,
    saltB64: bytesToBase64(salt),
  };

  const key = await argon2idAsync(encodeUtf8(password), salt, {
    t: kdfParams.t,
    m: kdfParams.m,
    p: kdfParams.p,
    dkLen: 32,
  });

  const header: Omit<EncryptedBackupEnvelope, 'ciphertextB64'> = {
    format: BACKUP_FORMAT_ID,
    version: BACKUP_FORMAT_VERSION,
    exportedAt: payload.exportedAt,
    metadata: {
      recipeCount: payload.recipes.length,
      ingredientCount: payload.genericIngredients.length,
      categoryCount: payload.categories.length,
      schemaVersion: payload.schemaVersion,
    },
    kdf: kdfParams,
    cipher: {
      algorithm: 'aes-256-gcm',
      nonceB64: bytesToBase64(nonce),
    },
  };

  const aad = buildAuthenticatedMetadataBytes(header);
  const plaintext = encodeUtf8(JSON.stringify(payload));
  const ciphertext = gcm(key, nonce, aad).encrypt(plaintext);

  const envelope: EncryptedBackupEnvelope = {
    ...header,
    ciphertextB64: bytesToBase64(ciphertext),
  };

  return JSON.stringify(envelope, null, 2);
}

export function inspectEncryptedBackupHeader(rawContent: string): EncryptedBackupEnvelope {
  let parsedJson: unknown;
  try {
    parsedJson = JSON.parse(rawContent);
  } catch {
    throw new BackupError('CORRUPTED_FILE', 'Backup file is not valid JSON or is corrupted.');
  }

  if (
    typeof parsedJson === 'object' &&
    parsedJson !== null &&
    'format' in parsedJson &&
    (parsedJson as { format: unknown }).format !== BACKUP_FORMAT_ID
  ) {
    throw new BackupError('UNSUPPORTED_FORMAT', 'This file is not a Crumb & Scale database backup.');
  }

  const parsed = EncryptedBackupEnvelopeSchema.safeParse(parsedJson);
  if (!parsed.success) {
    throw new BackupError('CORRUPTED_FILE', 'Backup header is incomplete or corrupted.');
  }

  if (parsed.data.version > BACKUP_FORMAT_VERSION) {
    throw new BackupError(
      'UNSUPPORTED_VERSION',
      `Backup version v${parsed.data.version} is newer than this app supports.`
    );
  }

  return parsed.data;
}

function migrateBackupPayload(rawPayload: unknown): DatabaseBackupPayload {
  const validated = DatabaseBackupPayloadSchema.safeParse(rawPayload);
  if (!validated.success) {
    throw new BackupError('CORRUPTED_FILE', 'Decrypted backup data failed schema integrity validation.');
  }
  if (validated.data.schemaVersion > DB_SCHEMA_VERSION) {
    throw new BackupError(
      'UNSUPPORTED_VERSION',
      `Database schema v${validated.data.schemaVersion} requires a newer app version.`
    );
  }
  return validated.data;
}

/**
 * Decrypts, authenticates (GCM tag + AAD), and validates a full database backup.
 */
export async function decryptDatabaseBackup(
  rawContent: string,
  password: string
): Promise<DatabaseBackupPayload> {
  if (!password) {
    throw new BackupError('EMPTY_PASSWORD', 'Please enter the password for this backup.');
  }

  const envelope = inspectEncryptedBackupHeader(rawContent);
  const salt = base64ToBytes(envelope.kdf.saltB64);
  const nonce = base64ToBytes(envelope.cipher.nonceB64);
  const ciphertext = base64ToBytes(envelope.ciphertextB64);

  const key = await argon2idAsync(encodeUtf8(password), salt, {
    t: envelope.kdf.t,
    m: envelope.kdf.m,
    p: envelope.kdf.p,
    dkLen: 32,
  });

  const { ciphertextB64: _ignored, ...header } = envelope;
  const aad = buildAuthenticatedMetadataBytes(header);

  let plaintextBytes: Uint8Array;
  try {
    plaintextBytes = gcm(key, nonce, aad).decrypt(ciphertext);
  } catch {
    throw new BackupError(
      'INVALID_PASSWORD',
      'Incorrect password or tampered backup file (authentication failed).'
    );
  }

  let parsedPayload: unknown;
  try {
    parsedPayload = JSON.parse(decodeUtf8(plaintextBytes));
  } catch {
    throw new BackupError('CORRUPTED_FILE', 'Decrypted backup contents could not be parsed.');
  }

  return migrateBackupPayload(parsedPayload);
}
