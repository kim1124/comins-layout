import assert from "node:assert/strict";
import { mkdtempSync, mkdirSync, writeFileSync, readFileSync, rmSync, symlinkSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, dirname } from "node:path";
import test from "node:test";
import { fixDeclarationSpecifiers } from "../../scripts/fix-declaration-specifiers.mjs";

const outsideDeclaration = "export declare const outside: number;";
function fixture() {
  const root = mkdtempSync(join(tmpdir(), "comins-declaration-specifiers-"));
  const put = (file, content) => { mkdirSync(dirname(join(root, file)), { recursive: true }); writeFileSync(join(root, file), content); };
  const read = file => readFileSync(join(root, file), "utf8");
  put("outside.d.ts", outsideDeclaration);
  put("dist/vue/Grid.vue.d.ts", "declare const Grid: unknown; export default Grid;");
  put("dist/core/index.d.ts", "export declare const n: number;");
  return { root, dist: join(root, "dist"), put, read, clean: () => rmSync(root, { recursive: true, force: true }) };
}

test("rewrites in-directory module, SFC, and directory specifiers", () => {
  const f = fixture();
  try {
    f.put("dist/index.d.ts", "export { default as Grid } from './vue/Grid.vue';\nexport * from \"./core\";\nexport type T = import('./core/index.js').X;");
    assert.deepEqual(fixDeclarationSpecifiers(f.dist), { files: 3, rewritten: 2 });
    assert.equal(f.read("dist/index.d.ts"), "export { default as Grid } from './vue/Grid.vue.js';\nexport * from \"./core/index.js\";\nexport type T = import('./core/index.js').X;");
  } finally { f.clean(); }
});

for (const [name, specifier] of [["extensionless", "../outside"], [".js", "../outside.js"]]) {
  test(`rejects lexical ${name} escapes and leaves files unchanged`, () => {
    const f = fixture();
    try {
      const declaration = `export * from '${specifier}';`;
      f.put("dist/index.d.ts", declaration);
      assert.throws(() => fixDeclarationSpecifiers(f.dist), /escapes/);
      assert.equal(f.read("dist/index.d.ts"), declaration);
      assert.equal(f.read("outside.d.ts"), outsideDeclaration);
    } finally { f.clean(); }
  });
}

test("rejects in-directory symlinks whose target resolves outside", () => {
  const f = fixture();
  try {
    symlinkSync(join(f.root, "outside.d.ts"), join(f.dist, "linked.d.ts"));
    f.put("dist/index.d.ts", "export * from './linked';");
    assert.throws(() => fixDeclarationSpecifiers(f.dist), /escapes/);
    assert.equal(f.read("dist/index.d.ts"), "export * from './linked';");
    assert.equal(f.read("outside.d.ts"), outsideDeclaration);
  } finally { f.clean(); }
});

test("rejects symlinked directories whose index resolves outside", () => {
  const f = fixture();
  try {
    f.put("elsewhere/index.d.ts", outsideDeclaration);
    symlinkSync(join(f.root, "elsewhere"), join(f.dist, "linkdir"), "dir");
    f.put("dist/index.d.ts", "export * from './linkdir';");
    assert.throws(() => fixDeclarationSpecifiers(f.dist), /escapes/);
    assert.equal(f.read("dist/index.d.ts"), "export * from './linkdir';");
  } finally { f.clean(); }
});

test("never rewrites a symlinked declaration file outside the directory", () => {
  const f = fixture();
  try {
    const outside = "export * from './dist/core';";
    f.put("outside-source.d.ts", outside);
    symlinkSync(join(f.root, "outside-source.d.ts"), join(f.dist, "aliased.d.ts"));
    assert.throws(() => fixDeclarationSpecifiers(f.dist), /escapes/);
    assert.equal(f.read("outside-source.d.ts"), outside);
  } finally { f.clean(); }
});
