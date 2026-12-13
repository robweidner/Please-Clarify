// Test-only loader for plain Node. It lets the tests import the app's own modules as the Next.js build does:
// the "@/" path alias, imports without a file extension, .tsx files (JSX, compiled with the project's
// TypeScript) and JSON files without an import attribute.
//   node --import ./tests/loader.mjs --test tests/*.test.ts tests/*.test.tsx
import { registerHooks } from "node:module";
import { readFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import ts from "typescript";

const ROOT = new URL("../", import.meta.url);
const EXTENSIONS = [".ts", ".tsx", "/index.ts", "/index.tsx"];

registerHooks({
  resolve(specifier, context, nextResolve) {
    const spec = specifier.startsWith("@/") ? new URL(specifier.slice(2), ROOT).href : specifier;
    try {
      return nextResolve(spec, context);
    } catch (error) {
      const local = spec.startsWith("file:") || /^\.{1,2}\//.test(spec);
      if (!local || /\.(?:[cm]?[jt]sx?|json)$/.test(spec)) throw error;
      for (const ext of EXTENSIONS) {
        try { return nextResolve(`${spec}${ext}`, context); } catch { /* try the next one */ }
      }
      throw error;
    }
  },
  load(url, context, nextLoad) {
    if (url.startsWith("file:") && url.endsWith(".module.css")) {
      return { format: "module", source: "export default new Proxy({}, { get: (_, name) => String(name) });", shortCircuit: true };
    }
    if (url.startsWith("file:") && url.endsWith(".tsx")) {
      const source = readFileSync(fileURLToPath(url), "utf8");
      const { outputText } = ts.transpileModule(source, {
        fileName: fileURLToPath(url),
        compilerOptions: { jsx: ts.JsxEmit.ReactJSX, module: ts.ModuleKind.ESNext, target: ts.ScriptTarget.ES2022, verbatimModuleSyntax: false },
      });
      return { format: "module", source: outputText, shortCircuit: true };
    }
    if (url.startsWith("file:") && url.endsWith(".json") && !context.importAttributes?.type) {
      return { format: "module", source: `export default ${readFileSync(fileURLToPath(url), "utf8")};`, shortCircuit: true };
    }
    return nextLoad(url, context);
  },
});
