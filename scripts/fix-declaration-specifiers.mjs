import ts from "typescript";
import { existsSync, readdirSync, readFileSync, realpathSync, statSync, writeFileSync } from "node:fs";
import { dirname, isAbsolute, join, relative, resolve, sep } from "node:path";
import { fileURLToPath } from "node:url";

/**
 * Rewrite relative declaration specifiers to explicit `.js` paths so the emitted
 * `.d.ts` graph resolves identically under NodeNext and Bundler. Module targets
 * are unchanged: `./a` -> `./a.js` (a.d.ts), `./A.vue` -> `./A.vue.js`
 * (A.vue.d.ts), `..` -> `../index.js` (index.d.ts). Unresolvable specifiers fail.
 */
export function fixDeclarationSpecifiers(directory) {
  directory = resolve(directory);
  const realDirectory = realpathSync(directory);
  const within = (root, path) => {
    const rel = relative(root, path);
    return rel !== "" && rel !== ".." && !rel.startsWith(".." + sep) && !isAbsolute(rel);
  };
  // Both the lexical path and its realpath must stay inside the directory, so
  // `..` escapes and symlinks never read or rewrite anything outside it.
  const assertWithin = (path, what) => {
    if (!within(directory, path) || !within(realDirectory, realpathSync(path))) throw new Error(`${what} escapes ${relative(process.cwd(), directory) || "."}: ${path}`);
  };
  const files = [];
  const collect = path => {
    for (const entry of readdirSync(path, { withFileTypes: true })) {
      const child = join(path, entry.name);
      if (entry.isDirectory()) collect(child);
      else if (entry.name.endsWith(".d.ts")) { assertWithin(child, "Declaration file"); files.push(child); }
    }
  };
  collect(directory);
  let rewritten = 0;
  for (const file of files) {
    const text = readFileSync(file, "utf8");
    const source = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true);
    const edits = [];
    const fix = literal => {
      const specifier = literal.text;
      if (!specifier.startsWith(".")) return;
      const base = resolve(dirname(file), specifier);
      let next;
      let target;
      if (specifier.endsWith(".js")) {
        target = base.slice(0, -3) + ".d.ts";
        if (!existsSync(target)) throw new Error(`Missing declaration for ${specifier} in ${relative(directory, file)}`);
      } else if (existsSync(base + ".d.ts")) { target = base + ".d.ts"; next = specifier + ".js"; }
      else if (existsSync(base) && statSync(base).isDirectory() && existsSync(join(base, "index.d.ts"))) { target = join(base, "index.d.ts"); next = specifier.replace(/\/$/, "") + "/index.js"; }
      else throw new Error(`Unresolvable declaration specifier ${specifier} in ${relative(directory, file)}`);
      assertWithin(target, `Declaration specifier ${specifier} in ${relative(directory, file)}`);
      if (next === undefined) return;
      // Keep the original quote style; replace only the literal body.
      edits.push({ start: literal.getStart(source) + 1, end: literal.getEnd() - 1, next });
    };
    const walk = node => {
      if ((ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) && node.moduleSpecifier && ts.isStringLiteral(node.moduleSpecifier)) fix(node.moduleSpecifier);
      else if (ts.isImportTypeNode(node) && ts.isLiteralTypeNode(node.argument) && ts.isStringLiteral(node.argument.literal)) fix(node.argument.literal);
      ts.forEachChild(node, walk);
    };
    walk(source);
    if (!edits.length) continue;
    let output = text;
    for (const edit of edits.sort((a, b) => b.start - a.start)) output = output.slice(0, edit.start) + edit.next + output.slice(edit.end);
    writeFileSync(file, output);
    rewritten += edits.length;
  }
  return { files: files.length, rewritten };
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  try {
    const result = fixDeclarationSpecifiers(process.argv[2] ?? "dist");
    console.log(`declaration-specifiers: ${result.rewritten} rewritten in ${result.files} files (${relative(process.cwd(), resolve(process.argv[2] ?? "dist")).split(sep).join("/") || "."})`);
  } catch (error) {
    console.error("declaration-specifiers: failed\n" + error.message);
    process.exitCode = 1;
  }
}
