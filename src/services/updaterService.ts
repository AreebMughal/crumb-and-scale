import Constants from 'expo-constants';
import { File, Paths } from 'expo-file-system';
import { getContentUriAsync } from 'expo-file-system/legacy';
import * as IntentLauncher from 'expo-intent-launcher';
import { Linking, Platform } from 'react-native';
import {
  AppReleaseInfo,
  extractLatestReleaseInfo,
  LATEST_RELEASE_API_URL,
  parseSha256Sums,
  RELEASES_PAGE_URL,
} from '../engines/updater';

const FLAG_GRANT_READ_URI_PERMISSION = 1;
const FLAG_ACTIVITY_NEW_TASK = 0x10000000;

export function getInstalledAppVersion(): string {
  return Constants.expoConfig?.version ?? '1.0.0';
}

export async function fetchLatestRelease(timeoutMs = 10000): Promise<AppReleaseInfo> {
  const controller = new AbortController();
  const timer = setTimeout(() => controller.abort(), timeoutMs);

  try {
    const response = await fetch(LATEST_RELEASE_API_URL, {
      method: 'GET',
      headers: {
        Accept: 'application/vnd.github+json',
        'X-GitHub-Api-Version': '2022-11-28',
      },
      signal: controller.signal,
    });

    if (response.status === 404) {
      throw new Error('No published releases found yet.');
    }
    if (!response.ok) {
      throw new Error(`Update server returned HTTP ${response.status}.`);
    }

    const json = (await response.json()) as unknown;
    return extractLatestReleaseInfo(json, getInstalledAppVersion());
  } catch (err) {
    if (err instanceof Error && err.name === 'AbortError') {
      throw new Error('Update check timed out. Check your internet connection.');
    }
    throw err instanceof Error
      ? err
      : new Error('Unable to check for updates while offline.');
  } finally {
    clearTimeout(timer);
  }
}

export async function downloadVerifyAndInstallUpdate(
  release: AppReleaseInfo,
  onProgress?: (fraction: number) => void
): Promise<void> {
  if (!release.apkAsset) {
    await Linking.openURL(release.htmlUrl || RELEASES_PAGE_URL);
    return;
  }

  if (Platform.OS !== 'android') {
    await Linking.openURL(release.htmlUrl || RELEASES_PAGE_URL);
    return;
  }

  const destFile = new File(Paths.cache, release.apkAsset.name);
  if (destFile.exists) {
    destFile.delete();
  }

  const task = File.createDownloadTask(release.apkAsset.downloadUrl, destFile, {
    onProgress: ({ bytesWritten, totalBytes }) => {
      if (onProgress && totalBytes > 0) {
        onProgress(Math.min(1, bytesWritten / totalBytes));
      }
    },
  });

  const downloadedFile = await task.downloadAsync();
  if (!downloadedFile) {
    throw new Error('APK download did not complete.');
  }

  // Verify SHA-256 checksum if SHA256SUMS.txt is attached to the release
  if (release.checksumAsset) {
    const sumRes = await fetch(release.checksumAsset.downloadUrl);
    if (sumRes.ok) {
      const sumText = await sumRes.text();
      const expectedHash = parseSha256Sums(sumText, release.apkAsset.name);
      if (expectedHash) {
        const actualHash = (await downloadedFile.digest('SHA-256')).toLowerCase();
        if (actualHash !== expectedHash) {
          downloadedFile.delete();
          throw new Error(
            'Downloaded APK failed SHA-256 security verification and was discarded.'
          );
        }
      }
    }
  }

  const contentUri = await getContentUriAsync(downloadedFile.uri);
  await IntentLauncher.startActivityAsync('android.intent.action.VIEW', {
    data: contentUri,
    flags: FLAG_GRANT_READ_URI_PERMISSION | FLAG_ACTIVITY_NEW_TASK,
    type: 'application/vnd.android.package-archive',
  });
}
