import { useLocalSearchParams } from 'expo-router';

import { SitesBrowser } from '@/components/SitesBrowser';

/** Choose (or create) the site of a dive: the full Miejsca screen (list or map, filters) in choose mode. */
export default function SitePicker() {
  const { diveId, q } = useLocalSearchParams<{ diveId: string; q?: string }>();
  return <SitesBrowser pickFor={Number(diveId)} initialQuery={q} />;
}
