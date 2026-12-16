import { checkpoint } from './verify-recovery-facts.mjs';
import { mkdir } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { pathToFileURL } from 'node:url';

import { accessToken, ciphertextDigest, downloadNewest, MAX_RECOVERY_BACKUP_AGE_MS, validateFolderId } from './google-drive-backup.mjs';

/** @param {{output:string, folderId:string, token:string, selection?:ReturnType<typeof checkpoint>, fetchImpl?:typeof fetch, now?:number}} options */
export async function downloadRecoveryBackup({ output, folderId, token, selection = undefined, fetchImpl = fetch, now }) {
  await mkdir(dirname(resolve(output)), { recursive: true });
  const result = await downloadNewest({
    archiveIdHash: selection?.idHash,
    token,
    folderId,
    outputPath: output,
    fetchImpl,
    now,
    maxAgeMs: MAX_RECOVERY_BACKUP_AGE_MS,
  });
  if (selection) {
    if (await ciphertextDigest(output) !== selection.sha) throw new Error('Checkpoint ciphertext mismatch');
  }
  return result;
}

async function main() {
  const output = process.argv[2];
  if (!output) throw new Error('Usage: node scripts/ops/download-google-drive-backup.mjs <encrypted-output-path>');
  try {
    const selection = checkpoint(process.env.ARCHIVE_ID_SHA256, process.env.ARCHIVE_SHA256, process.env.EXPECTED_VERSION);
    const folderId = validateFolderId(process.env.BACKUP_DRIVE_FOLDER_ID ?? '');
    const token = await accessToken();
    const backup = await downloadRecoveryBackup({ output, folderId, token, selection });
    console.log(`Selected owned encrypted pilot backup downloaded. Created ${backup.createdTime}; age ${backup.ageMs} ms.`);
  } catch {
    throw new Error('Selected owned encrypted pilot backup download failed.');
  }
}

if (process.argv[1] && import.meta.url === pathToFileURL(process.argv[1]).href) {
  main().catch((error) => {
    console.error(error instanceof Error ? error.message : String(error));
    process.exitCode = 1;
  });
}
