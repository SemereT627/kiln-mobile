// Lets Node load the app's lib/ files: "@/" paths, and stand-ins for the
// parts that only exist on a phone. SQLite and the Supabase client are real.
import { registerHooks } from "node:module";
import { pathToFileURL } from "node:url";
import { resolve } from "node:path";

const root = pathToFileURL(`${resolve(import.meta.dirname, "..")}/`).href;
// Point LIB_ROOT at an older copy of the code to see a test fail on it.
const source = process.env.LIB_ROOT ? pathToFileURL(`${resolve(process.env.LIB_ROOT)}/`).href : root;

const stubs = {
  "react-native-url-polyfill/auto": "",
  "react-native": `export const AppState = { currentState: "background", addEventListener() {} };`,
  "expo-secure-store": `
    export const store = (globalThis.secureStore ??= new Map());
    export const getItemAsync = async (key) => store.get(key) ?? null;
    export const setItemAsync = async (key, value) => void store.set(key, value);
    export const deleteItemAsync = async (key) => void store.delete(key);`,
  "expo-sqlite": `
    import { DatabaseSync } from "node:sqlite";
    export async function openDatabaseAsync() {
      const db = (globalThis.phoneDb = new DatabaseSync(":memory:"));
      return {
        execAsync: async (sql) => db.exec(sql),
        runAsync: async (sql, params = []) => db.prepare(sql).run(...params),
        getAllAsync: async (sql, params = []) => db.prepare(sql).all(...params),
        getFirstAsync: async (sql, params = []) => db.prepare(sql).get(...params) ?? null,
        async withTransactionAsync(work) {
          db.exec("BEGIN");
          try { await work(); db.exec("COMMIT"); } catch (e) { db.exec("ROLLBACK"); throw e; }
        },
      };
    }`,
};

registerHooks({
  resolve(specifier, context, next) {
    if (specifier in stubs) return { url: `stub:${specifier}`, shortCircuit: true };
    if (specifier.startsWith("@/")) return next(`${source}${specifier.slice(2)}.ts`, context);
    if (source !== root && context.parentURL?.startsWith(source)) return next(specifier, { ...context, parentURL: `${root}index.js` });
    return next(specifier, context);
  },
  load(url, context, next) {
    if (!url.startsWith("stub:")) return next(url, context);
    return { format: "module", source: stubs[url.slice(5)], shortCircuit: true };
  },
});

process.env.EXPO_PUBLIC_SUPABASE_URL = "http://project.localhost";
process.env.EXPO_PUBLIC_SUPABASE_ANON_KEY = "test-anon-key";
process.env.EXPO_PUBLIC_API_URL = "http://kiln.localhost";
