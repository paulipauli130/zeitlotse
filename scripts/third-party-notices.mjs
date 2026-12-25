// Writes THIRD_PARTY_NOTICES.md from the installed production dependencies; --check only compares.
import { existsSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { join } from "node:path";

const TARGET = "THIRD_PARTY_NOTICES.md";
const lock = JSON.parse(readFileSync("package-lock.json", "utf8"));
const packages = Object.entries(lock.packages)
  // Optional packages depend on the platform and would make the result machine-specific.
  .filter(([path, entry]) => path.startsWith("node_modules/") && !entry.dev && !entry.optional && !entry.devOptional && !entry.peer)
  .map(([path, entry]) => ({ path, name: path.slice(path.lastIndexOf("node_modules/") + 13), version: entry.version }))
  .filter(({ path }) => existsSync(path))
  .sort((a, b) => (a.name + a.version < b.name + b.version ? -1 : 1));

const sections = packages.map(({ path, name, version }) => {
  const manifest = JSON.parse(readFileSync(join(path, "package.json"), "utf8"));
  const license = typeof manifest.license === "string" ? manifest.license : manifest.license?.type ?? "siehe Paket";
  const file = readdirSync(path).filter((item) => /^(licen[sc]e|copying|notice)(\.|-|$)/i.test(item)).sort()[0];
  const text = file ? readFileSync(join(path, file), "utf8").replace(/\r/g, "").replace(/[ \t]+$/gm, "").trim() : "Das Paket enthält keinen eigenen Lizenztext.";
  return `## ${name} ${version}\n\nLizenz: ${license}\n\n~~~text\n${text}\n~~~\n`;
});
const content = `# Lizenzen der verwendeten Pakete\n\nErzeugt mit \`node scripts/third-party-notices.mjs\`. Zeitlotse selbst steht unter AGPL-3.0-only, siehe LICENSE.\n\n${sections.join("\n")}`;

if (process.argv.includes("--check")) {
  if (!existsSync(TARGET) || readFileSync(TARGET, "utf8") !== content) {
    console.error(`${TARGET} ist veraltet. Ausführen: node scripts/third-party-notices.mjs`);
    process.exit(1);
  }
} else {
  writeFileSync(TARGET, content);
  console.info(`${packages.length} Pakete in ${TARGET} geschrieben.`);
}
