import assert from 'node:assert/strict';
import { access, readFile, readdir } from 'node:fs/promises';
import { join } from 'node:path';
import { fileURLToPath } from 'node:url';

const apiDirectory = fileURLToPath(new URL('../', import.meta.url));
const requiredArtifacts = [
  'dist/src/main.js',
  'dist/src/app.module.js',
  'dist/src/app.setup.js',
  'dist/src/auth/auth.js',
  'dist/src/database/database.service.js',
];

await Promise.all(requiredArtifacts.map((path) => access(join(apiDirectory, path))));

const migrationDirectory = join(apiDirectory, 'drizzle');
const migrations = (await readdir(migrationDirectory)).filter((name) => name.endsWith('.sql')).sort();
assert.ok(migrations.length > 0, 'No SQL migrations found');
await Promise.all(
  migrations.map(async (name) => {
    const [source, compiled] = await Promise.all([
      readFile(join(migrationDirectory, name)),
      readFile(join(apiDirectory, 'dist/src/drizzle', name)),
    ]);
    assert.ok(source.equals(compiled), `Compiled SQL migration differs: ${name}`);
  }),
);
console.log(`verified ${requiredArtifacts.length} build artifacts and ${migrations.length} SQL migrations`);
