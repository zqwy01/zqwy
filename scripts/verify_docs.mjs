#!/usr/bin/env node

import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const here = path.dirname(fileURLToPath(import.meta.url));
const project = path.resolve(here, "..");
const packageFile = path.join(project, "package.json");
const readmeFile = path.join(project, "README.md");
const buildInfoFile = path.join(project, "dev", "data", "build-info.json");

const pkg = JSON.parse(fs.readFileSync(packageFile, "utf8"));
const readme = fs.readFileSync(readmeFile, "utf8");
const problems = [];

if (!pkg.version) {
  problems.push("package.json must contain a version");
} else if (!readme.includes(pkg.version)) {
  problems.push(`README.md must include package.json version ${pkg.version}`);
}

const documentedScripts = new Set(
  [...readme.matchAll(/\bnpm run ([A-Za-z0-9:_-]+)/g)].map((match) => match[1]),
);

for (const scriptName of documentedScripts) {
  if (!Object.hasOwn(pkg.scripts || {}, scriptName)) {
    problems.push(`README.md documents unknown npm script: npm run ${scriptName}`);
  }
}

if (fs.existsSync(buildInfoFile)) {
  const buildInfo = JSON.parse(fs.readFileSync(buildInfoFile, "utf8"));
  if (buildInfo.version && buildInfo.version !== pkg.version) {
    problems.push(
      `dev/data/build-info.json version ${buildInfo.version} differs from package.json ${pkg.version}`,
    );
  }
}

if (problems.length > 0) {
  console.error("Documentation verification failed:");
  for (const problem of problems) console.error(`- ${problem}`);
  process.exit(1);
}

console.log(
  `Documentation verified: version ${pkg.version}; ${documentedScripts.size} documented npm scripts`,
);
