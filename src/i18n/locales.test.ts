import { readFileSync, readdirSync } from "node:fs";
import { join } from "node:path";
import { describe, expect, it } from "vitest";

const LOCALES_DIR = join(__dirname, "locales");
const SRC_DIR = join(__dirname, "..");
const PLURAL = /_(zero|one|two|few|many|other)$/;

type Tree = { [key: string]: string | string[] | Tree };

function keys(tree: Tree, prefix = ""): string[] {
  return Object.entries(tree).flatMap(([k, v]) =>
    v && typeof v === "object" && !Array.isArray(v) ? keys(v, `${prefix}${k}.`) : [prefix + k],
  );
}

/** Plural suffixes differ per language (Russian has "few"/"many"), so compare base keys. */
function baseKeys(lang: string): Set<string> {
  const tree = JSON.parse(readFileSync(join(LOCALES_DIR, `${lang}.json`), "utf8")) as Tree;
  return new Set(keys(tree).map((k) => k.replace(PLURAL, "")));
}

function sources(dir: string): string[] {
  return readdirSync(dir, { withFileTypes: true }).flatMap((entry) => {
    const path = join(dir, entry.name);
    if (entry.isDirectory()) return entry.name === "locales" ? [] : sources(path);
    return /\.tsx?$/.test(entry.name) && !entry.name.includes(".test.") ? [path] : [];
  });
}

const english = baseKeys("en");
const languages = readdirSync(LOCALES_DIR).map((f) => f.replace(".json", ""));

describe("translations", () => {
  it.each(languages)("%s has exactly the same keys as English", (lang) => {
    const own = baseKeys(lang);
    expect([...english].filter((k) => !own.has(k))).toEqual([]);
    expect([...own].filter((k) => !english.has(k))).toEqual([]);
  });

  it("every key used in the code exists", () => {
    const missing = new Set<string>();
    for (const file of sources(SRC_DIR)) {
      for (const [, key] of readFileSync(file, "utf8").matchAll(/\bt\(\s*"([\w.]+)"/g)) {
        const isGroup = [...english].some((k) => k.startsWith(`${key}.`));
        if (!english.has(key) && !isGroup) missing.add(key);
      }
    }
    expect([...missing]).toEqual([]);
  });
});
