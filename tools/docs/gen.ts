// pnpm docs:gen (design 09 §9.3): writes the generated docs (steps.md, the FS cards, the configuration
// reference, the RPC catalogue, the data inventory). Later steps add the other catalogues, the matrices and the
// screenshots (the ERD has its own script, erd.ts). With --fold (`pnpm docs:fold`,
// in a fold pull request only) it first appends the landed notes of docs/notes/ to the shared logs and deletes them
// (notes.ts); without it, it never touches the shared logs.
// Usage: node tools/docs/gen.ts [--fold]
import { mkdirSync, writeFileSync } from 'node:fs';
import { dirname, join } from 'node:path';
import { repoRoot } from '../checks/lib/repo.ts';
import { generatedFiles } from './check.ts';
import { foldAll } from './notes.ts';
import { rcmPages } from './rcm.ts';

/* v8 ignore next -- @preserve */
if (import.meta.main) {
  if (process.argv.includes('--fold')) {
    try {
      const folded = await foldAll(repoRoot);
      console.log(
        `docs:fold: wrote ${String(folded.length)} files (${folded.join(', ') || 'no notes'})`,
      );
    } catch (error) {
      console.error((error as Error).message);
      process.exit(1);
    }
  }
  // Everything is generated before anything is written, so a damaged card stops the run with no file changed.
  let files: Map<string, string>;
  try {
    files = new Map([...generatedFiles(), ...rcmPages()]);
  } catch (error) {
    console.error(`docs:gen: ${(error as Error).message}`);
    process.exit(1);
  }
  for (const [path, text] of files) {
    const absolute = join(repoRoot, path);
    mkdirSync(dirname(absolute), { recursive: true });
    writeFileSync(absolute, text);
  }
  console.log(`docs:gen: wrote ${String(files.size)} files`);
}
