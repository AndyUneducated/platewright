/** npm run validate: checks every template. Exits with 1 when there is an error. */

import { readTemplateFiles } from "./lib/node";
import { readPlan } from "./lib/plan";
import { validateTemplates } from "./lib/validate-templates";

const files = readTemplateFiles();
const problems = await validateTemplates(files, readPlan());
for (const p of problems) console.log(`${p.level === "error" ? "ERROR  " : "warning"} templates/${p.file}: ${p.message}`);
const errors = problems.filter((p) => p.level === "error").length;
console.log(`${files.length} templates, ${errors} errors, ${problems.length - errors} warnings`);
process.exitCode = errors > 0 ? 1 : 0;
