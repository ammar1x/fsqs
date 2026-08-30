/**
 * CLI definition and command execution.
 */

import { Command, Option } from 'commander';
import admin from 'firebase-admin';
import type { Firestore } from 'firebase-admin/firestore';
import { mkdir, writeFile } from 'fs/promises';
import { dirname } from 'path';
import * as filterParser from './filter.js';
import * as queryBuilder from './query.js';
import * as output from './output.js';

export interface Options {
  project?: string;
  database?: string;
  limit: number;
  order?: string;
  fields?: string[];
  format: output.OutputFormat;
  idOnly: boolean;
  outputFile?: string;
}

/**
 * Create Firestore client.
 */
export function createFirestore(options: Options): Firestore {
  const projectId = options.project || process.env.GCLOUD_PROJECT;
  const databaseId = options.database;

  // Initialize Firebase Admin if not already initialized
  if (admin.apps.length === 0) {
    admin.initializeApp({
      projectId,
      ...(databaseId && { databaseId }),
    });
  }

  return admin.firestore();
}

/**
 * Check if a path is a collection (odd number of segments) or document (even)
 */
function isCollectionPath(path: string): boolean {
  const segments = path.split('/').filter(s => s.length > 0);
  return segments.length % 2 === 1;
}

/**
 * Write output to file, creating parent directories if needed.
 */
async function writeToFile(filePath: string, content: string): Promise<void> {
  const dir = dirname(filePath);
  if (dir !== '.') {
    await mkdir(dir, { recursive: true });
  }
  await writeFile(filePath, content, 'utf-8');
}

/**
 * Convert Firestore document snapshot to our Document type.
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
 * Convert Firestore values to plain JavaScript types.
 */
function convertValues(obj: any): any {
  if (obj === null || obj === undefined) return obj;

  // Handle Firestore Timestamp
  if (obj instanceof admin.firestore.Timestamp) {
    return obj.toDate();
  }

  // Handle Firestore GeoPoint
  if (obj.latitude !== undefined && obj.longitude !== undefined) {
    return { lat: obj.latitude, lng: obj.longitude };
  }

  // Handle arrays
  if (Array.isArray(obj)) {
    return obj.map(convertValues);
  }

  // Handle objects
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
 * List collections at root or under a document.
 * Returns formatted output string if options.outputFile is set, otherwise prints to console.
 */
async function listCollections(
  firestore: Firestore,
  documentPath?: string,
  options?: Options
): Promise<void> {
  const collections = documentPath
    ? await firestore.doc(documentPath).listCollections()
    : await firestore.listCollections();

  let outputContent = '';

  if (collections.length === 0) {
    outputContent = '(no collections)';
  } else {
    outputContent = collections.map(c => `${c.id}/`).join('\n');
  }

  if (options?.outputFile) {
    await writeToFile(options.outputFile, outputContent);
  } else {
    console.log(outputContent);
  }
}

/**
 * List documents in a collection with optional filters.
 * Returns formatted output string if options.outputFile is set, otherwise prints to console.
 */
async function listDocuments(
  firestore: Firestore,
  collectionPath: string,
  filterExprs: string[],
  options: Options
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

  let outputContent = '';

  if (docs.length === 0) {
    outputContent = '(no documents)';
  } else if (options.idOnly) {
    // ID-only mode: just print document IDs
    outputContent = docs.map(doc => doc.id).join('\n');
  } else {
    switch (options.format) {
      case 'json':
        outputContent = output.formatJson(docs);
        break;
      case 'yaml':
        outputContent = output.formatYaml(docs);
        break;
      case 'csv':
        outputContent = output.formatCsv(docs);
        break;
      case 'jsonLines':
        outputContent = output.formatJsonLines(docs);
        break;
      default:
        outputContent = output.formatTable(docs);
    }

    if (docs.length === options.limit) {
      outputContent += `\n(${docs.length} shown - use -n to see more)`;
    }
  }

  if (options.outputFile) {
    await writeToFile(options.outputFile, outputContent);
  } else {
    console.log(outputContent);
  }

  return docs;
}

/**
 * Execute ls command.
 */
export async function executeLs(
  path: string | undefined,
  filterExprs: string[],
  options: Options
): Promise<void> {
  const firestore = createFirestore(options);

  try {
    if (!path) {
      // List root collections
      await listCollections(firestore, undefined, options);
    } else if (isCollectionPath(path)) {
      // List documents in a collection
      await listDocuments(firestore, path, filterExprs, options);
    } else {
      // It's a document path - list its subcollections
      await listCollections(firestore, path, options);
    }
  } catch (error: any) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

/**
 * Execute cat command.
 */
export async function executeCat(path: string, options: Options): Promise<void> {
  const firestore = createFirestore(options);

  try {
    const docRef = firestore.doc(path);
    const snapshot = await docRef.get();

    if (snapshot.exists) {
      const doc = snapshotToDocument(snapshot);
      const outputContent = output.formatDocument(doc, options.format);
      
      if (options.outputFile) {
        await writeToFile(options.outputFile, outputContent);
      } else {
        console.log(outputContent);
      }
    } else {
      const msg = `Document not found: ${path}`;
      if (options.outputFile) {
        await writeToFile(options.outputFile, msg);
      } else {
        console.log(msg);
      }
    }
  } catch (error: any) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

/**
 * Execute count command.
 */
export async function executeCount(
  path: string | undefined,
  filterExprs: string[],
  options: Options
): Promise<void> {
  const firestore = createFirestore(options);

  try {
    if (!path) {
      console.error('Error: Specify a collection to count');
      process.exit(1);
    }

    if (!isCollectionPath(path)) {
      console.error(`Error: '${path}' is a document path, not a collection`);
      process.exit(1);
    }

    const filters = filterExprs.length > 0 ? filterParser.parseAll(filterExprs) : [];

    // Build query without limit for count
    let query: admin.firestore.Query = firestore.collection(path);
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
  } catch (error: any) {
    console.error(`Error: ${error.message}`);
    process.exit(1);
  }
}

export interface ConfigDefaults {
  project?: string;
  database?: string;
  limit?: number;
  format?: output.OutputFormat;
}

/**
 * Create the CLI program.
 */
export function createProgram(replRunner?: (opts: Options) => Promise<void>, defaults?: ConfigDefaults): Command {
  const program = new Command();

  program
    .name('fsqs')
    .version('0.1.0')
    .description('Firestore Query - navigate and query Firestore like a filesystem');

  // Global options (with config file defaults)
  program
    .option('--profile <name>', 'Use named profile from config file')
    .option('-p, --project <id>', 'GCP project ID', defaults?.project)
    .option('-d, --database <id>', 'Firestore database ID', defaults?.database || '(default)')
    .option('-n, --limit <number>', 'Max results', String(defaults?.limit || 10))
    .option('-o, --order <spec>', 'Order by field (e.g., "name" or "age:desc")')
    .option('-f, --fields <fields>', 'Fields to show (comma-separated)')
    .option('-j, --json', 'Output as JSON')
    .option('-y, --yaml', 'Output as YAML')
    .option('--csv', 'Output as CSV')
    .option('--jsonl', 'Output as JSON Lines (one object per line)')
    .option('-i, --id-only', 'Show only document IDs', false)
    .option('-O, --output <file>', 'Write output to file (creates parent directories)')
    .action(async () => {
      // No subcommand = REPL mode
      if (replRunner) {
        const opts = program.opts();
        await replRunner(parseOptions(opts));
      }
    });

  // ls command
  program
    .command('ls')
    .description('List collections or documents')
    .argument('[path]', 'Collection or document path')
    .argument('[filters...]', 'Filter expressions (e.g., status=active age>18)')
    .action(async (path, filters, cmdOptions, command) => {
      const globalOpts = command.parent?.opts() || {};
      const options = parseOptions(globalOpts);
      await executeLs(path, filters, options);
    });

  // cat command
  program
    .command('cat')
    .description('Show a document')
    .argument('<path>', 'Document path')
    .action(async (path, cmdOptions, command) => {
      const globalOpts = command.parent?.opts() || {};
      const options = parseOptions(globalOpts);
      await executeCat(path, options);
    });

  // count command
  program
    .command('count')
    .description('Count documents')
    .argument('[path]', 'Collection path')
    .argument('[filters...]', 'Filter expressions')
    .action(async (path, filters, cmdOptions, command) => {
      const globalOpts = command.parent?.opts() || {};
      const options = parseOptions(globalOpts);
      await executeCount(path, filters, options);
    });

  return program;
}

/**
 * Parse options from commander into our Options type.
 */
function parseOptions(opts: any): Options {
  // Determine output format from flags
  let format: output.OutputFormat = 'table';
  if (opts.json) format = 'json';
  else if (opts.yaml) format = 'yaml';
  else if (opts.csv) format = 'csv';
  else if (opts.jsonl) format = 'jsonLines';

  return {
    project: opts.project,
    database: opts.database,
    limit: parseInt(opts.limit, 10),
    order: opts.order,
    fields: opts.fields ? opts.fields.split(',').map((f: string) => f.trim()) : undefined,
    format,
    idOnly: opts.idOnly,
    outputFile: opts.output,
  };
}
