// Runs inside an isolated tarball consumer with that consumer's pinned TypeScript.
// Type-checks each public entry under NodeNext and Bundler (strict, skipLibCheck=false)
// and prints the exported names per entry so the caller can compare both modes.
import ts from "typescript";
import { writeFileSync } from "node:fs";
import { resolve } from "node:path";

const entries = JSON.parse(process.argv[2]);
const lib = JSON.parse(process.argv[3]);
const root = process.cwd();
const file = resolve(root, "resolution-entries.ts");
writeFileSync(file, entries.map((entry, index) => `import * as entry${index} from ${JSON.stringify(entry)};\nexport { entry${index} };`).join("\n") + "\n");

const modes = {
  NodeNext: { module: "NodeNext", moduleResolution: "NodeNext" },
  Bundler: { module: "ESNext", moduleResolution: "Bundler" },
};
const result = { typescript: ts.version };
for (const [mode, resolution] of Object.entries(modes)) {
  const converted = ts.convertCompilerOptionsFromJson({ ...resolution, target: "ES2022", lib, types: [], strict: true, skipLibCheck: false, noEmit: true }, root);
  if (converted.errors.length) throw new Error(ts.flattenDiagnosticMessageText(converted.errors[0].messageText, "\n"));
  const program = ts.createProgram([file], converted.options);
  const diagnostics = ts.getPreEmitDiagnostics(program);
  if (diagnostics.length) {
    process.stderr.write(`${mode}: ${diagnostics.length} error(s)\n` + ts.formatDiagnostics(diagnostics, { getCanonicalFileName: name => name, getCurrentDirectory: () => root, getNewLine: () => "\n" }));
    process.exit(1);
  }
  const checker = program.getTypeChecker();
  const source = program.getSourceFile(file);
  const exports = {};
  for (const statement of source.statements) {
    if (!ts.isImportDeclaration(statement)) continue;
    const symbol = checker.getSymbolAtLocation(statement.moduleSpecifier);
    if (!symbol) throw new Error(`${mode}: unresolved ${statement.moduleSpecifier.text}`);
    exports[statement.moduleSpecifier.text] = checker.getExportsOfModule(symbol).map(item => item.name).sort();
  }
  result[mode] = exports;
}
process.stdout.write(JSON.stringify(result));
