#!/usr/bin/env node

/**
 * fsqs - Firestore Query CLI
 * Navigate and query Firestore like a filesystem
 */

import { createProgram } from './cli.js';
import { run as runRepl } from './repl.js';
import { loadConfig } from './config.js';

async function main() {
  // Load config file defaults
  const config = await loadConfig();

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
