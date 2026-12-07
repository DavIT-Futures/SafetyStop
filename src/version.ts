import changelog from '@/data/changelog.json';

export type Release = {
  version: string;
  date: string;
  kind: 'build' | 'update';
  build?: number;
  title: string;
  features: string[];
  commits: string[];
};

/** App version including over-the-air updates: 1.1.x = native build 1.1.0 + update x. */
export const APP_VERSION: string = changelog.current;
export const RELEASES = changelog.releases as Release[];
