// Language and storage fakes shared by every test file.
jest.mock('expo-secure-store', () => {
  const store = new Map<string, string>([['lang', process.env.TEST_LANG ?? 'pl']]);
  return {
    getItem: (k: string) => store.get(k) ?? null,
    setItem: (k: string, v: string) => void store.set(k, v),
    getItemAsync: async (k: string) => store.get(k) ?? null,
    setItemAsync: async (k: string, v: string) => void store.set(k, v),
    deleteItemAsync: async (k: string) => void store.delete(k),
  };
});
