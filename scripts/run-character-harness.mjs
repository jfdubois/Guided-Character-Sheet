import { build } from 'esbuild';
import { unlink, writeFile } from 'node:fs/promises';
import { resolve } from 'node:path';
import { createRequire } from 'node:module';

const options = { vault: 'TEST-Vault', output: '.planning/output', mode: 'seed', ruleset: undefined, scenario: undefined, option: undefined, type: undefined, dryRun: false, species: undefined, classPath: undefined, background: undefined, maxScenarios: 1000 };
for (let index = 2; index < process.argv.length; index += 1) {
  const argument = process.argv[index];
  if (argument === '--vault' && process.argv[index + 1]) options.vault = process.argv[++index];
  else if (argument === '--output' && process.argv[index + 1]) options.output = process.argv[++index];
  else if (argument === '--mode' && process.argv[index + 1]) options.mode = process.argv[++index];
  else if (argument === '--ruleset' && process.argv[index + 1]) options.ruleset = process.argv[++index];
  else if (argument === '--scenario' && process.argv[index + 1]) options.scenario = process.argv[++index];
  else if (argument === '--option' && process.argv[index + 1]) options.option = process.argv[++index];
  else if (argument === '--type' && process.argv[index + 1]) options.type = process.argv[++index];
  else if (argument === '--dry-run') options.dryRun = true;
  else if (argument === '--species' && process.argv[index + 1]) options.species = process.argv[++index];
  else if (argument === '--class' && process.argv[index + 1]) options.classPath = process.argv[++index];
  else if (argument === '--background' && process.argv[index + 1]) options.background = process.argv[++index];
  else if (argument === '--max-scenarios' && process.argv[index + 1]) options.maxScenarios = Number(process.argv[++index]);
  else { console.error(`Unknown or incomplete argument: ${argument}`); process.exitCode = 2; process.exit(); }
}
const result = await build({ entryPoints: ['tools/character-harness.ts'], bundle: true, platform: 'node', format: 'cjs', target: 'node22', write: false });
const code = result.outputFiles[0]?.text;
if (!code) throw new Error('Harness bundle was not produced');
const temporaryBundle = resolve(`scripts/.character-harness-${process.pid}.cjs`);
try {
  await writeFile(temporaryBundle, code, 'utf8');
  const harness = createRequire(import.meta.url)(temporaryBundle);
  process.exitCode = await harness.runHarness(options);
} finally {
  await unlink(temporaryBundle).catch(() => undefined);
}
