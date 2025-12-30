/**
 * Interactive REPL with filesystem-like navigation.
 */

import { createInterface } from 'readline';
import { existsSync } from 'fs';
import { readFile, writeFile } from 'fs/promises';
import { homedir } from 'os';
import { join } from 'path';
import { spawn } from 'child_process';
import admin from 'firebase-admin';
import type { Firestore } from 'firebase-admin/firestore';
import * as filterParser from './filter.js';
import * as queryBuilder from './query.js';
import * as output from './output.js';
import * as config from './config.js';
import type { Options } from './cli.js';
import chalk from 'chalk';
import { stringify as yamlStringify } from 'yaml';

interface State {
  path: string[]; // Path segments
  options: Options;
  firestore: Firestore;
  lastResult: output.Document[];
  collectionsCache: Map<string, string[]>; // Cache for collection names
  documentsCache: Map<string, string[]>;   // Cache for document IDs
}

/**
 * Run the interactive REPL.
 */
export async function run(options: Options): Promise<void> {
  const state: State = {
    path: [],
    options,
    firestore: createFirestore(options),
    lastResult: [],
    collectionsCache: new Map(),
    documentsCache: new Map(),
  };

  printConnectionInfo(state);
  console.log("Type 'help' for commands, 'exit' to quit");
  console.log("Use Tab for auto-complete, Ctrl+R for history search\n");

  const historyFile = join(homedir(), '.fsqs_history');

  // Auto-complete function
  const completer = async (line: string): Promise<[string[], string]> => {
    const completions = await getCompletions(state, line);
    return [completions, line];
  };

  const rl = createInterface({
    input: process.stdin,
    output: process.stdout,
    prompt: buildPrompt(state),
    historySize: 1000,
    completer: completer,
    terminal: true,
  });

  // Load history
  if (existsSync(historyFile)) {
    try {
      const content = await readFile(historyFile, 'utf-8');
      const lines = content.split('\n').filter(l => l.trim());
      for (const line of lines) {
        (rl as any).history.push(line);
      }
    } catch {
      // Ignore read errors
    }
  }

  // Save history on exit
  const saveHistory = async () => {
    const history = (rl as any).history || [];
    try {
      await writeFile(historyFile, history.slice(0, 1000).join('\n'), 'utf-8');
    } catch {
      // Ignore write errors
    }
  };

  rl.on('line', async (line: string) => {
    const trimmed = line.trim();
    if (trimmed) {
      const shouldExit = await processCommand(state, trimmed);
      if (shouldExit) {
        saveHistory();
        rl.close();
        process.exit(0);
      }
    }
    rl.setPrompt(buildPrompt(state));
    rl.prompt();
  });

  rl.on('close', () => {
    saveHistory();
    process.exit(0);
  });

  rl.on('SIGINT', () => {
    console.log("\nUse 'exit' to quit");
    rl.prompt();
  });

  rl.prompt();
}

/**
 * Create Firestore client.
 */
function createFirestore(options: Options): Firestore {
  const projectId = options.project || process.env.GCLOUD_PROJECT;
  const databaseId = options.database;

  if (admin.apps.length === 0) {
    admin.initializeApp({
      projectId,
      ...(databaseId && { databaseId }),
    });
  }

  return admin.firestore();
}

/**
 * Print connection information.
 */
function printConnectionInfo(state: State): void {
  const projectId = state.options.project || process.env.GCLOUD_PROJECT || '(default from gcloud)';
  const databaseId = state.options.database || '(default)';
  console.log(`Connected to: ${projectId} / ${databaseId}`);
}

/**
 * Build command prompt.
 */
function buildPrompt(state: State): string {
  const pathStr = state.path.length === 0 ? '/' : '/' + state.path.join('/');
  return `fsqs:${pathStr}> `;
}

/**
 * Process a REPL command. Returns true if should exit.
 */
async function processCommand(state: State, input: string): Promise<boolean> {
  const parts = input.split(/\s+/);
  const cmd = parts[0].toLowerCase();
  const args = parts.slice(1);

  try {
    switch (cmd) {
      case 'exit':
      case 'quit':
      case 'q':
        return true;

      case 'help':
      case '?':
        printHelp();
        break;

      case 'pwd':
        console.log(state.path.length === 0 ? '/' : '/' + state.path.join('/'));
        break;

      case 'cd':
        handleCd(state, args);
        break;

      case 'ls':
        await handleLs(state, args);
        break;

      case 'cat':
        await handleCat(state, args);
        break;

      case 'count':
        await handleCount(state, args);
        break;

      case '.json':
        state.options.format = 'json';
        console.log('Output: JSON');
        break;

      case '.yaml':
        state.options.format = 'yaml';
        console.log('Output: YAML');
        break;

      case '.csv':
        state.options.format = 'csv';
        console.log('Output: CSV');
        break;

      case '.jsonl':
        state.options.format = 'jsonLines';
        console.log('Output: JSON Lines');
        break;

      case '.table':
        state.options.format = 'table';
        console.log('Output: Table');
        break;

      case '.limit':
        if (args.length === 0) {
          console.log(`Current limit: ${state.options.limit}`);
        } else {
          const limit = parseInt(args[0], 10);
          if (isNaN(limit) || limit <= 0) {
            console.log('Usage: .limit <positive-number>');
          } else {
            state.options.limit = limit;
            console.log(`Limit: ${limit}`);
          }
        }
        break;

      case '.profile':
        if (args.length === 0) {
          const profiles = await config.getProfileNames();
          if (profiles.length === 0) {
            console.log('No profiles configured. Add profiles to ~/.fsqsrc');
          } else {
            console.log('Available profiles:', profiles.join(', '));
          }
        } else {
          const profileConfig = await config.loadConfigWithProfile(args[0]);
          if (profileConfig.project) state.options.project = profileConfig.project;
          if (profileConfig.database) state.options.database = profileConfig.database;
          if (profileConfig.limit) state.options.limit = profileConfig.limit;
          if (profileConfig.format) state.options.format = profileConfig.format;
          state.path = [];
          state.firestore = createFirestore(state.options);
          console.log(`Switched to profile: ${args[0]}`);
          printConnectionInfo(state);
        }
        break;

      case '.project':
        if (args.length === 0) {
          console.log(`Current project: ${state.options.project || '(default from gcloud)'}`);
        } else {
          state.options.project = args[0];
          state.path = [];
          state.firestore = createFirestore(state.options);
          printConnectionInfo(state);
        }
        break;

      case '.database':
      case '.db':
        if (args.length === 0) {
          console.log(`Current database: ${state.options.database || '(default)'}`);
        } else {
          state.options.database = args[0];
          state.path = [];
          state.firestore = createFirestore(state.options);
          printConnectionInfo(state);
        }
        break;

      case '.connect':
        printConnectionInfo(state);
        break;

      case 'export':
        if (args.length === 0) {
          console.log('Usage: export <filename>');
        } else {
          await exportToFile(state.lastResult, args[0]);
        }
        break;

      case 'copy':
        await copyToClipboard(state.lastResult);
        break;

      case 'bookmark':
      case 'bm':
        await handleBookmark(state, args);
        break;

      case 'go':
        await handleGo(state, args);
        break;

      default:
        // Try to interpret as a filter expression or path
        if (input.includes('=') || input.includes('>') || input.includes('<')) {
          // It's a filter expression - run ls with it
          await handleLs(state, parts);
        } else {
          console.log(`Unknown command: ${cmd} (type 'help' for commands)`);
        }
    }
  } catch (error: any) {
    console.error(`Error: ${error.message}`);
  }

  return false;
}

/**
 * Handle cd command.
 */
function handleCd(state: State, args: string[]): void {
  if (args.length === 0) {
    // cd with no args - go to root
    state.path = [];
    console.log('/');
    return;
  }

  const target = args[0];

  if (target === '..') {
    if (state.path.length > 0) {
      state.path.pop();
    }
    console.log(state.path.length === 0 ? '/' : '/' + state.path.join('/'));
  } else if (target === '/') {
    state.path = [];
    console.log('/');
  } else {
    // Navigate to target
    const targetPath = target.startsWith('/')
      ? target.substring(1).split('/').filter(s => s)
      : [...state.path, ...target.split('/').filter(s => s)];

    // Validate path (simplified - in production would check existence)
    state.path = targetPath;
    console.log('/' + state.path.join('/'));
  }
}

/**
 * Parse command flags from args.
 */
interface ParsedArgs {
  flags: Record<string, string>;
  positional: string[];
}

function parseArgs(args: string[]): ParsedArgs {
  const flags: Record<string, string> = {};
  const positional: string[] = [];

  let i = 0;
  while (i < args.length) {
    const arg = args[i];
    if (arg.startsWith('-') && i + 1 < args.length && !args[i + 1].startsWith('-')) {
      flags[arg] = args[i + 1];
      i += 2;
    } else if (!arg.startsWith('-')) {
      positional.push(arg);
      i++;
    } else {
      i++;
    }
  }

  return { flags, positional };
}

/**
 * Handle ls command.
 */
async function handleLs(state: State, args: string[]): Promise<void> {
  const parsed = parseArgs(args);

  // Override options with flags
  const effectiveOptions = { ...state.options };
  if (parsed.flags['-n']) {
    effectiveOptions.limit = parseInt(parsed.flags['-n'], 10);
  }
  if (parsed.flags['-o']) {
    effectiveOptions.order = parsed.flags['-o'];
  }
  if (parsed.flags['-f']) {
    effectiveOptions.fields = parsed.flags['-f'].split(',').map(f => f.trim());
  }
  const idOnly = !!parsed.flags['-i'];
  const groupQuery = parsed.flags['-g'] || parsed.flags['--group'];

  // Collection group query
  if (groupQuery) {
    await executeCollectionGroup(state, groupQuery, parsed.positional, effectiveOptions);
    return;
  }

  // Determine if we're listing at current path or a different path
  const isCollection = state.path.length % 2 === 1;
  const isDocument = state.path.length % 2 === 0 && state.path.length > 0;
  const isRoot = state.path.length === 0;

  // Check if first arg is a path or filter
  if (parsed.positional.length > 0) {
    const firstArg = parsed.positional[0];
    if (firstArg.includes('=') || firstArg.includes('>') || firstArg.includes('<')) {
      // All args are filters
      if (isCollection) {
        state.lastResult = await listDocuments(
          state.firestore,
          state.path.join('/'),
          parsed.positional,
          effectiveOptions,
          idOnly
        );
      } else {
        console.log('Navigate to a collection first (use "cd <collection>")');
      }
    } else {
      // First arg is a path
      const targetPath = [...state.path, ...firstArg.split('/').filter(s => s)];
      const filters = parsed.positional.slice(1);

      if (targetPath.length % 2 === 1) {
        // Collection - list documents
        state.lastResult = await listDocuments(
          state.firestore,
          targetPath.join('/'),
          filters,
          effectiveOptions,
          idOnly
        );
      } else if (targetPath.length > 0) {
        // Document - list subcollections
        await listCollections(state.firestore, targetPath.join('/'));
      }
    }
  } else {
    // No args - list at current path
    if (isRoot) {
      await listCollections(state.firestore);
    } else if (isDocument) {
      await listCollections(state.firestore, state.path.join('/'));
    } else {
      state.lastResult = await listDocuments(
        state.firestore,
        state.path.join('/'),
        [],
        effectiveOptions,
        idOnly
      );
    }
  }
}

/**
 * Handle cat command.
 */
async function handleCat(state: State, args: string[]): Promise<void> {
  if (args.length === 0) {
    if (state.path.length % 2 === 0 && state.path.length > 0) {
      // Current path is a document
      await showDocument(state.firestore, state.path.join('/'), state.options);
    } else {
      console.log('Usage: cat <document-id>');
    }
  } else {
    const id = args[0];
    const isCollection = state.path.length % 2 === 1;
    const docPath = isCollection
      ? [...state.path, id].join('/')
      : [...state.path.slice(0, -1), id].join('/');
    await showDocument(state.firestore, docPath, state.options);
  }
}

/**
 * Handle count command.
 */
async function handleCount(state: State, args: string[]): Promise<void> {
  if (state.path.length % 2 !== 1) {
    console.log('Navigate to a collection first (use "cd <collection>")');
    return;
  }

  const filters = filterParser.parseAll(args);

  // Build query without limit for count
  let query: admin.firestore.Query = state.firestore.collection(state.path.join('/'));
  for (const filter of filters) {
    const fieldPath = filter.field === 'id' ? '__name__' : filter.field;
    const value = filter.value.type === 'null' ? null : filter.value.value;
    switch (filter.op) {
      case 'eq': query = query.where(fieldPath, '==', value); break;
      case 'notEq': query = query.where(fieldPath, '!=', value); break;
      case 'lt': query = query.where(fieldPath, '<', value); break;
      case 'ltEq': query = query.where(fieldPath, '<=', value); break;
      case 'gt': query = query.where(fieldPath, '>', value); break;
      case 'gtEq': query = query.where(fieldPath, '>=', value); break;
      case 'startsWith':
        if (filter.value.type === 'string') {
          const prefix = filter.value.value;
          query = query.where(fieldPath, '>=', prefix).where(fieldPath, '<', prefix + '\uf8ff');
        }
        break;
    }
  }

  const snapshot = await query.count().get();
  console.log(snapshot.data().count);
}

/**
 * Handle bookmark command.
 */
async function handleBookmark(state: State, args: string[]): Promise<void> {
  const subCmd = args[0]?.toLowerCase();

  if (!subCmd || subCmd === 'list') {
    // List all bookmarks
    const bookmarks = await config.getBookmarks();
    const entries = Object.entries(bookmarks);
    if (entries.length === 0) {
      console.log(chalk.dim('(no bookmarks)'));
      console.log(chalk.dim('Use: bookmark add <name> to save current path'));
    } else {
      console.log(chalk.cyan('Bookmarks:'));
      for (const [name, path] of entries.sort()) {
        console.log(`  ${chalk.yellow(name)} ${chalk.dim('->')} ${path}`);
      }
    }
    return;
  }

  if (subCmd === 'add' || subCmd === 'save') {
    const name = args[1];
    if (!name) {
      console.log('Usage: bookmark add <name>');
      return;
    }
    const currentPath = '/' + state.path.join('/');
    await config.saveBookmark(name, currentPath);
    console.log(`${chalk.green('Saved:')} ${chalk.yellow(name)} ${chalk.dim('->')} ${currentPath}`);
    return;
  }

  if (subCmd === 'del' || subCmd === 'delete' || subCmd === 'rm') {
    const name = args[1];
    if (!name) {
      console.log('Usage: bookmark del <name>');
      return;
    }
    const deleted = await config.deleteBookmark(name);
    if (deleted) {
      console.log(`${chalk.green('Deleted:')} ${name}`);
    } else {
      console.log(`${chalk.red('Not found:')} ${name}`);
    }
    return;
  }

  console.log('Usage: bookmark [list|add <name>|del <name>]');
}

/**
 * Handle go command (jump to bookmark).
 */
async function handleGo(state: State, args: string[]): Promise<void> {
  const name = args[0];
  if (!name) {
    // List bookmarks as a hint
    const bookmarks = await config.getBookmarks();
    const names = Object.keys(bookmarks);
    if (names.length === 0) {
      console.log(chalk.dim('No bookmarks. Use: bookmark add <name>'));
    } else {
      console.log(`Usage: go <bookmark>`);
      console.log(`Available: ${names.join(', ')}`);
    }
    return;
  }

  const bookmarks = await config.getBookmarks();
  const path = bookmarks[name];

  if (!path) {
    console.log(`${chalk.red('Bookmark not found:')} ${name}`);
    const available = Object.keys(bookmarks);
    if (available.length > 0) {
      console.log(`Available: ${available.join(', ')}`);
    }
    return;
  }

  // Navigate to bookmarked path
  const segments = path.split('/').filter(s => s);
  state.path = segments;
  state.collectionsCache.clear();
  state.documentsCache.clear();
  console.log(chalk.green(path || '/'));
}

/**
 * List collections.
 */
async function listCollections(firestore: Firestore, documentPath?: string): Promise<void> {
  const collections = documentPath
    ? await firestore.doc(documentPath).listCollections()
    : await firestore.listCollections();

  if (collections.length === 0) {
    console.log('(no collections)');
  } else {
    for (const collection of collections) {
      console.log(`${collection.id}/`);
    }
  }
}

/**
 * List documents in a collection.
 */
async function listDocuments(
  firestore: Firestore,
  collectionPath: string,
  filterExprs: string[],
  options: Options,
  idOnly: boolean = false
): Promise<output.Document[]> {
  const filters = filterExprs.length > 0 ? filterParser.parseAll(filterExprs) : [];
  const query = queryBuilder.buildQuery(
    firestore,
    collectionPath,
    filters,
    options.order,
    options.limit
  );

  const snapshot = await query.get();
  let docs = snapshot.docs.map(snapshotToDocument);

  // Filter fields if requested
  if (options.fields && options.fields.length > 0) {
    docs = docs.map(doc => {
      const filteredData: Record<string, any> = {};
      for (const field of options.fields!) {
        if (doc.data[field] !== undefined) {
          filteredData[field] = doc.data[field];
        }
      }
      return { ...doc, data: filteredData };
    });
  }

  if (docs.length === 0) {
    console.log('(no documents)');
  } else if (idOnly) {
    for (const doc of docs) {
      console.log(doc.id);
    }
  } else {
    switch (options.format) {
      case 'json':
        output.renderJson(docs);
        break;
      case 'yaml':
        output.renderYaml(docs);
        break;
      case 'csv':
        output.renderCsv(docs);
        break;
      case 'jsonLines':
        output.renderJsonLines(docs);
        break;
      default:
        output.renderTable(docs);
    }

    if (docs.length === options.limit) {
      console.error(`(${docs.length} shown - use 'ls -n 50' for more)`);
    }
  }

  return docs;
}

/**
 * Show a single document.
 */
async function showDocument(
  firestore: Firestore,
  docPath: string,
  options: Options
): Promise<void> {
  const snapshot = await firestore.doc(docPath).get();

  if (snapshot.exists) {
    const doc = snapshotToDocument(snapshot);
    output.renderDocument(doc, options.format);
  } else {
    console.log(`Document not found: ${docPath}`);
  }
}

/**
 * Execute collection group query.
 */
async function executeCollectionGroup(
  state: State,
  collectionId: string,
  filterExprs: string[],
  options: Options
): Promise<void> {
  const filters = filterExprs.length > 0 ? filterParser.parseAll(filterExprs) : [];
  let query: admin.firestore.Query = state.firestore.collectionGroup(collectionId);

  // Apply filters
  for (const filter of filters) {
    const fieldPath = filter.field === 'id' ? '__name__' : filter.field;
    const value = toFirestoreValue(filter.value);

    switch (filter.op) {
      case 'eq':
        query = query.where(fieldPath, '==', value);
        break;
      case 'notEq':
        query = query.where(fieldPath, '!=', value);
        break;
      case 'lt':
        query = query.where(fieldPath, '<', value);
        break;
      case 'ltEq':
        query = query.where(fieldPath, '<=', value);
        break;
      case 'gt':
        query = query.where(fieldPath, '>', value);
        break;
      case 'gtEq':
        query = query.where(fieldPath, '>=', value);
        break;
      case 'startsWith':
        if (filter.value.type !== 'string') {
          throw new Error('StartsWith (~) requires a string value');
        }
        const prefix = filter.value.value;
        const end = prefix + '\uf8ff';
        query = query.where(fieldPath, '>=', prefix).where(fieldPath, '<', end);
        break;
    }
  }

  // Apply ordering
  if (options.order) {
    const [field, direction] = queryBuilder.parseOrderSpec(options.order);
    query = query.orderBy(field, direction);
  }

  // Apply limit
  query = query.limit(options.limit);

  const snapshot = await query.get();
  const docs = snapshot.docs.map(snapshotToDocument);

  if (docs.length === 0) {
    console.log(`(no documents in collection group '${collectionId}')`);
  } else {
    // For collection group, show full path
    for (const doc of docs) {
      console.log(doc.path);
    }
    if (docs.length === options.limit) {
      console.error(`(${docs.length} shown - use -n for more)`);
    }
  }

  state.lastResult = docs;
}

/**
 * Convert filter value to Firestore value.
 */
function toFirestoreValue(value: filterParser.FilterValue): any {
  switch (value.type) {
    case 'string':
      return value.value;
    case 'number':
      return value.value;
    case 'boolean':
      return value.value;
    case 'timestamp':
      return value.value;
    case 'null':
      return null;
  }
}

/**
 * Convert snapshot to document.
 */
function snapshotToDocument(snapshot: admin.firestore.DocumentSnapshot): output.Document {
  const data = snapshot.data() || {};
  return {
    id: snapshot.id,
    path: snapshot.ref.path,
    data: convertValues(data),
  };
}

/**
 * Convert Firestore values to plain JavaScript.
 */
function convertValues(obj: any): any {
  if (obj === null || obj === undefined) return obj;

  if (obj instanceof admin.firestore.Timestamp) {
    return obj.toDate();
  }

  if (Array.isArray(obj)) {
    return obj.map(convertValues);
  }

  if (typeof obj === 'object') {
    const result: any = {};
    for (const [key, value] of Object.entries(obj)) {
      result[key] = convertValues(value);
    }
    return result;
  }

  return obj;
}

/**
 * Export documents to file.
 */
async function exportToFile(docs: output.Document[], filename: string): Promise<void> {
  if (docs.length === 0) {
    console.log("No data to export. Run a query first (e.g., 'ls')");
    return;
  }

  try {
    let content: string;
    const objects = docs.map(d => ({ id: d.id, ...d.data }));

    if (filename.endsWith('.csv')) {
      content = formatAsCsv(docs);
    } else if (filename.endsWith('.jsonl') || filename.endsWith('.ndjson')) {
      content = objects.map(d => JSON.stringify(d)).join('\n');
    } else if (filename.endsWith('.yaml') || filename.endsWith('.yml')) {
      content = yamlStringify(objects);
    } else {
      content = JSON.stringify(objects, null, 2);
    }

    await writeFile(filename, content, 'utf-8');
    console.log(`Exported ${docs.length} documents to: ${filename}`);
  } catch (error: any) {
    console.error(`Error exporting: ${error.message}`);
  }
}

/**
 * Format documents as CSV.
 */
function formatAsCsv(docs: output.Document[]): string {
  const allFields = new Set<string>();
  for (const doc of docs) {
    for (const field of Object.keys(doc.data)) {
      allFields.add(field);
    }
  }
  const fields = Array.from(allFields).sort();
  const columns = ['id', ...fields];

  const lines: string[] = [];
  lines.push(columns.map(escapeCsv).join(','));

  for (const doc of docs) {
    const row: string[] = [];
    for (const col of columns) {
      if (col === 'id') {
        row.push(escapeCsv(doc.id));
      } else {
        const value = doc.data[col];
        row.push(value !== undefined ? escapeCsv(String(value)) : '');
      }
    }
    lines.push(row.join(','));
  }

  return lines.join('\n');
}

function escapeCsv(s: string): string {
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

/**
 * Copy documents to clipboard.
 */
async function copyToClipboard(docs: output.Document[]): Promise<void> {
  if (docs.length === 0) {
    console.log("No data to copy. Run a query first (e.g., 'ls')");
    return;
  }

  try {
    const content = JSON.stringify(docs.map(d => ({ id: d.id, ...d.data })), null, 2);

    // Try pbcopy on macOS
    const proc = spawn('pbcopy');

    await new Promise<void>((resolve, reject) => {
      proc.on('error', reject);
      proc.on('close', (code) => {
        if (code === 0) resolve();
        else reject(new Error(`pbcopy exited with code ${code}`));
      });
      proc.stdin.write(content);
      proc.stdin.end();
    });

    console.log(`Copied ${docs.length} documents to clipboard`);
  } catch (error) {
    console.error("Clipboard not available. Use 'export <filename>' instead.");
  }
}

/**
 * Get auto-completions for current input.
 */
async function getCompletions(state: State, line: string): Promise<string[]> {
  const commands = [
    'ls', 'cd', 'cat', 'count', 'pwd', 'help', 'exit', 'quit',
    'export', 'copy', 'bookmark', 'bm', 'go',
    '.json', '.yaml', '.csv', '.jsonl', '.table', '.limit', '.profile', '.project', '.database', '.connect'
  ];

  const parts = line.split(/\s+/);
  const cmd = parts[0]?.toLowerCase() || '';
  const arg = parts[1] || '';

  // If no command yet, complete commands
  if (parts.length <= 1) {
    return commands.filter(c => c.startsWith(line)).map(c => c + ' ');
  }

  // If command is cd, ls, or cat, complete with paths
  if (['cd', 'ls', 'cat'].includes(cmd)) {
    try {
      const pathCompletions = await getPathCompletions(state, arg);
      return pathCompletions.map(p => `${cmd} ${p}`);
    } catch {
      return [];
    }
  }

  // If command is go, complete with bookmark names
  if (cmd === 'go') {
    try {
      const bookmarks = await config.getBookmarks();
      const names = Object.keys(bookmarks);
      return names.filter(n => n.startsWith(arg)).map(n => `go ${n}`);
    } catch {
      return [];
    }
  }

  // If command is bookmark, complete subcommands
  if (cmd === 'bookmark' || cmd === 'bm') {
    const subcommands = ['list', 'add', 'del'];
    if (parts.length === 2) {
      return subcommands.filter(s => s.startsWith(arg)).map(s => `${cmd} ${s}`);
    }
  }

  return [];
}

/**
 * Get path completions (collections or documents).
 */
async function getPathCompletions(state: State, partial: string): Promise<string[]> {
  const cacheKey = state.path.join('/') || '/';

  // Determine if we're at a collection or document level
  const isCollection = state.path.length % 2 === 1;
  const isRoot = state.path.length === 0;
  const isDocument = state.path.length % 2 === 0 && state.path.length > 0;

  try {
    if (isRoot || isDocument) {
      // Complete with collection names
      let collections = state.collectionsCache.get(cacheKey);
      if (!collections) {
        const collRefs = isRoot
          ? await state.firestore.listCollections()
          : await state.firestore.doc(state.path.join('/')).listCollections();
        collections = collRefs.map(c => c.id);
        state.collectionsCache.set(cacheKey, collections);
      }
      return collections
        .filter(c => c.toLowerCase().startsWith(partial.toLowerCase()))
        .map(c => c + '/');
    } else {
      // Complete with document IDs
      let docIds = state.documentsCache.get(cacheKey);
      if (!docIds) {
        const snapshot = await state.firestore
          .collection(state.path.join('/'))
          .limit(100)
          .get();
        docIds = snapshot.docs.map(d => d.id);
        state.documentsCache.set(cacheKey, docIds);
      }
      return docIds
        .filter(id => id.toLowerCase().startsWith(partial.toLowerCase()));
    }
  } catch {
    return [];
  }
}

/**
 * Print help.
 */
function printHelp(): void {
  console.log(`
Navigation:
  cd <path>         Navigate to collection or document
  cd ..             Go up one level
  cd /              Go to root
  pwd               Show current path

Listing:
  ls                   List collections or documents
  ls <filters>         List with filters: ls status=active age>18
  ls -n 50             Override limit for this command
  ls -o name:desc      Override order for this command
  ls -f name,email     Show only specific fields
  ls -i                ID-only mode (just print IDs)
  ls -g orders         Collection group query (all 'orders' subcollections)
  cat <id>             Show a document
  count                Count documents (with optional filters)

Filters:
  field=value          Equals
  field!=value         Not equals
  field>value          Greater than (works with dates: createdAt>2024-01-01)
  field>=value         Greater or equal
  field<value          Less than
  field<=value         Less or equal
  field~prefix         Starts with
  nested.field=value   Nested fields supported

Export:
  export <file>        Export last result to file (.json, .csv, .jsonl)
  copy                 Copy last result to clipboard (JSON)

Bookmarks:
  bookmark             List all bookmarks
  bookmark add <name>  Save current path as bookmark
  bookmark del <name>  Delete a bookmark
  go <name>            Jump to a bookmarked path

Output formats:
  .table               Switch to table output (default)
  .json                Switch to JSON output
  .yaml                Switch to YAML output
  .csv                 Switch to CSV output
  .jsonl               Switch to JSON Lines output
  .limit <n>           Set max results

Connection:
  .profile             List available profiles
  .profile <name>      Switch to a named profile from ~/.fsqsrc
  .project <id>        Switch to a different GCP project
  .database <id>       Switch to a different Firestore database
  .connect             Show current connection info

Examples:
  ls                            # List what's here
  cd users                      # Enter users collection
  ls status=active              # Filter documents
  ls createdAt>2024-01-01       # Filter by date
  ls -g orders total>100        # Query all 'orders' subcollections
  cat abc123                    # View a document
  export users.json             # Export last result to file
  copy                          # Copy last result to clipboard
`);
}
