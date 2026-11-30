/**
 * Paperbone App Scaffold Script
 * Usage: node scripts/scaffold-app.mjs <app-name>
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const appName = process.argv[2];

if (!appName) {
  console.error('Usage: node scripts/scaffold-app.mjs <app-name>');
  console.error('Example: node scripts/scaffold-app.mjs myapp');
  process.exit(1);
}

// Validate app name (alphanumeric and hyphens only)
if (!/^[a-z0-9-]+$/.test(appName)) {
  console.error('App name must be lowercase alphanumeric with hyphens only');
  process.exit(1);
}

const templateDir = path.join(__dirname, '..', 'apps', '_template');
const targetDir = path.join(__dirname, '..', 'apps', appName);

console.log(`Scaffolding app: ${appName}`);

// Check if target already exists
if (fs.existsSync(targetDir)) {
  console.error(`Error: App directory already exists: ${targetDir}`);
  process.exit(1);
}

// Copy template directory
console.log(`Copying template to ${targetDir}...`);
fs.cpSync(templateDir, targetDir, { recursive: true });

// Update package.json
const packageJsonPath = path.join(targetDir, 'package.json');
const packageJson = JSON.parse(fs.readFileSync(packageJsonPath, 'utf-8'));
packageJson.name = `@paperbone/app-${appName}`;
fs.writeFileSync(packageJsonPath, JSON.stringify(packageJson, null, 2));

// Update app name in App.tsx
const appTsxPath = path.join(targetDir, 'src', 'App.tsx');
let appContent = fs.readFileSync(appTsxPath, 'utf-8');
appContent = appContent.replace('Paperbone App Template', `Paperbone ${appName}`);
fs.writeFileSync(appTsxPath, appContent);

console.log(`App scaffolded successfully at ${targetDir}`);
console.log('\nNext steps:');
console.log(`1. cd apps/${appName}`);
console.log('2. npm install');
console.log('3. npm run dev');
