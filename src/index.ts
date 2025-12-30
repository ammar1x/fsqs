#!/usr/bin/env node

/**
 * fsqs - Firestore Query CLI
 * Navigate and query Firestore like a filesystem
 */

import { createProgram } from './cli.js';
import { run as runRepl } from './repl.js';
import { loadConfigWithProfile } from './config.js';

/**
 * Extract --profile value from args before full parsing.
 */
function extractProfile(args: string[]): string | undefined {
  for (let i = 0; i < args.length; i++) {
    if (args[i] === '--profile' && args[i + 1]) {
      return args[i + 1];
    }
    if (args[i].startsWith('--profile=')) {
      return args[i].split('=')[1];
    }
  }
  return undefined;
}

async function main() {
  // Extract profile from args before parsing
  const profileName = extractProfile(process.argv);

  // Load config with profile applied
  const config = await loadConfigWithProfile(profileName);

  const program = createProgram(runRepl, {
    project: config.project,
    database: config.database,
    limit: config.limit,
    format: config.format,
  });

  await program.parseAsync(process.argv);
}

main().catch(error => {
  console.error('Error:', error.message);
  process.exit(1);
});
