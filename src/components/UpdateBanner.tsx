import * as Updates from 'expo-updates';

import { tr } from '@/i18n';

/** Short version label: build runtime + OTA update id. */
export function versionLabel(): string {
  if (!Updates.isEnabled) return 'dev';
  const runtime = Updates.runtimeVersion?.slice(0, 7) ?? '?';
  const update = Updates.isEmbeddedLaunch ? 'wbudowana' : (Updates.updateId?.slice(0, 8) ?? '?');
  return tr('build {runtime} · wersja {update}', { runtime, update });
}
