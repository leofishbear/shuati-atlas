import { cpSync, mkdirSync } from "node:fs";
import { createRequire } from "node:module";
import path from "node:path";

const require = createRequire(import.meta.url);
const root = path.dirname(require.resolve("pdfjs-dist/package.json"));
const dest = path.resolve("public/pdfjs");
mkdirSync(path.join(dest, "cmaps"), { recursive: true });
cpSync(path.join(root, "build/pdf.worker.min.mjs"), path.join(dest, "pdf.worker.min.mjs"));
cpSync(path.join(root, "cmaps"), path.join(dest, "cmaps"), { recursive: true });
cpSync(path.join(root, "standard_fonts"), path.join(dest, "standard_fonts"), { recursive: true });
