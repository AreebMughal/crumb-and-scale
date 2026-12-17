import { z } from 'zod';

export const RELEASES_REPO = 'AreebMughal/crumb-and-scale-releases';
export const LATEST_RELEASE_API_URL = `https://api.github.com/repos/${RELEASES_REPO}/releases/latest`;
export const RELEASES_PAGE_URL = `https://github.com/${RELEASES_REPO}/releases`;

const GitHubAssetSchema = z.object({
  name: z.string().min(1),
  size: z.number().nonnegative(),
  browser_download_url: z.string().url(),
});

const GitHubReleaseSchema = z.object({
  tag_name: z.string().min(1),
  name: z.string().optional().default(''),
  body: z.string().nullable().optional().default(''),
  html_url: z.string().url(),
  published_at: z.string().nullable().optional().default(null),
  prerelease: z.boolean().optional().default(false),
  draft: z.boolean().optional().default(false),
  assets: z.array(GitHubAssetSchema).default([]),
});

export interface AppReleaseInfo {
  tagName: string;
  version: string;
  title: string;
  notes: string;
  htmlUrl: string;
  publishedAt: string | null;
  hasUpdate: boolean;
  apkAsset: {
    name: string;
    sizeBytes: number;
    downloadUrl: string;
  } | null;
  checksumAsset: {
    name: string;
    downloadUrl: string;
  } | null;
}

export function normalizeVersion(raw: string): string {
  return raw.trim().replace(/^v/i, '');
}

export function parseSemVer(raw: string): {
  major: number;
  minor: number;
  patch: number;
  prerelease: string | null;
} | null {
  const cleaned = normalizeVersion(raw);
  const match = cleaned.match(/^(\d+)\.(\d+)\.(\d+)(?:-([0-9A-Za-z.-]+))?(?:\+.*)?$/);
  if (!match) return null;
  return {
    major: Number(match[1]),
    minor: Number(match[2]),
    patch: Number(match[3]),
    prerelease: match[4] ?? null,
  };
}

/**
 * Returns 1 if a > b, -1 if a < b, 0 if equal.
 */
export function compareSemVer(aRaw: string, bRaw: string): number {
  const a = parseSemVer(aRaw);
  const b = parseSemVer(bRaw);
  if (!a || !b) {
    return normalizeVersion(aRaw).localeCompare(normalizeVersion(bRaw));
  }

  if (a.major !== b.major) return a.major > b.major ? 1 : -1;
  if (a.minor !== b.minor) return a.minor > b.minor ? 1 : -1;
  if (a.patch !== b.patch) return a.patch > b.patch ? 1 : -1;

  // Stable version > prerelease of same numeric version
  if (a.prerelease === null && b.prerelease !== null) return 1;
  if (a.prerelease !== null && b.prerelease === null) return -1;
  if (a.prerelease !== null && b.prerelease !== null && a.prerelease !== b.prerelease) {
    return a.prerelease > b.prerelease ? 1 : -1;
  }
  return 0;
}

export function parseSha256Sums(content: string, targetFileName: string): string | null {
  const lines = content.split(/\r?\n/);
  const lowerTarget = targetFileName.trim().toLowerCase();

  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed) continue;
    const match = trimmed.match(/^([a-fA-F0-9]{64})\s+\*?(.+)$/);
    if (!match) continue;
    const hash = match[1].toLowerCase();
    const file = match[2].trim().replace(/^\.\//, '').toLowerCase();
    if (file === lowerTarget) {
      return hash;
    }
  }
  return null;
}

export function extractLatestReleaseInfo(
  rawPayload: unknown,
  currentVersion: string
): AppReleaseInfo {
  const parsed = GitHubReleaseSchema.safeParse(rawPayload);
  if (!parsed.success) {
    throw new Error('Unexpected response format from GitHub Releases API.');
  }

  const rel = parsed.data;
  const latestVersion = normalizeVersion(rel.tag_name);
  const hasUpdate = compareSemVer(latestVersion, currentVersion) > 0;

  const apk =
    rel.assets.find((a) => a.name.toLowerCase().endsWith('.apk')) ?? null;
  const checksum =
    rel.assets.find((a) => a.name.toLowerCase() === 'sha256sums.txt') ?? null;

  return {
    tagName: rel.tag_name,
    version: latestVersion,
    title: rel.name || `Crumb & Scale ${rel.tag_name}`,
    notes: (rel.body ?? '').trim(),
    htmlUrl: rel.html_url,
    publishedAt: rel.published_at ?? null,
    hasUpdate,
    apkAsset: apk
      ? {
          name: apk.name,
          sizeBytes: apk.size,
          downloadUrl: apk.browser_download_url,
        }
      : null,
    checksumAsset: checksum
      ? {
          name: checksum.name,
          downloadUrl: checksum.browser_download_url,
        }
      : null,
  };
}
