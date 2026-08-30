/**
 * Output formatting for query results.
 */

import Table from 'cli-table3';
import chalk from 'chalk';
import { stringify as yamlStringify } from 'yaml';

export interface Document {
  id: string;
  path: string;
  data: Record<string, any>;
}

export type OutputFormat = 'table' | 'json' | 'jsonLines' | 'csv' | 'yaml';

/**
 * Format a single document (for cat command) as a string.
 */
export function formatDocument(doc: Document, format: OutputFormat): string {
  if (format === 'json' || format === 'jsonLines') {
    return colorizeJson(documentToObject(doc));
  } else if (format === 'yaml') {
    return yamlStringify(documentToObject(doc));
  } else {
    // Pretty print as key: value pairs
    const lines: string[] = [];
    lines.push(`${chalk.dim('id:')} ${chalk.yellow(doc.id)}`);
    lines.push(`${chalk.dim('path:')} ${chalk.gray(doc.path)}`);
    lines.push(chalk.dim('---'));
    const entries = Object.entries(doc.data).sort(([a], [b]) => a.localeCompare(b));
    for (const [key, value] of entries) {
      lines.push(`${chalk.cyan(key)}: ${colorizeValue(value)}`);
    }
    return lines.join('\n');
  }
}

/**
 * Render a single document (for cat command).
 */
export function renderDocument(doc: Document, format: OutputFormat): void {
  console.log(formatDocument(doc, format));
}

/**
 * Format documents as a table string.
 */
export function formatTable(docs: Document[]): string {
  if (docs.length === 0) {
    return '(no documents)';
  }

  // Collect all field names
  const allFields = new Set<string>();
  for (const doc of docs) {
    for (const field of Object.keys(doc.data)) {
      allFields.add(field);
    }
  }
  const fields = Array.from(allFields).sort();
  const columns = ['id', ...fields];

  // Create table
  const table = new Table({
    head: columns.map(c => chalk.cyan(c)),
    style: {
      head: [],
      border: ['gray'],
    },
    wordWrap: true,
    wrapOnWordBoundary: true,
  });

  // Add rows
  for (const doc of docs) {
    const row: string[] = [];
    for (const col of columns) {
      if (col === 'id') {
        row.push(doc.id);
      } else {
        const value = doc.data[col];
        row.push(value !== undefined ? truncate(formatValue(value), 40) : '');
      }
    }
    table.push(row);
  }

  return table.toString();
}

/**
 * Render documents as a table.
 */
export function renderTable(docs: Document[]): void {
  console.log(formatTable(docs));
}

/**
 * Format documents as JSON array string.
 */
export function formatJson(docs: Document[]): string {
  const objects = docs.map(documentToObject);
  return colorizeJson(objects);
}

/**
 * Render documents as JSON array.
 */
export function renderJson(docs: Document[]): void {
  console.log(formatJson(docs));
}

/**
 * Format documents as JSON Lines string (one JSON object per line).
 */
export function formatJsonLines(docs: Document[]): string {
  return docs.map(doc => JSON.stringify(documentToObject(doc))).join('\n');
}

/**
 * Render documents as JSON Lines (one JSON object per line).
 */
export function renderJsonLines(docs: Document[]): void {
  console.log(formatJsonLines(docs));
}

/**
 * Format documents as YAML string.
 */
export function formatYaml(docs: Document[]): string {
  const objects = docs.map(documentToObject);
  return yamlStringify(objects);
}

/**
 * Render documents as YAML.
 */
export function renderYaml(docs: Document[]): void {
  console.log(formatYaml(docs));
}

/**
 * Format documents as CSV string.
 */
export function formatCsv(docs: Document[]): string {
  if (docs.length === 0) return '';

  // Collect all field names
  const allFields = new Set<string>();
  for (const doc of docs) {
    for (const field of Object.keys(doc.data)) {
      allFields.add(field);
    }
  }
  const fields = Array.from(allFields).sort();
  const columns = ['id', ...fields];

  const lines: string[] = [];
  // Print header
  lines.push(columns.map(escapeCsv).join(','));

  // Print rows
  for (const doc of docs) {
    const row: string[] = [];
    for (const col of columns) {
      if (col === 'id') {
        row.push(escapeCsv(doc.id));
      } else {
        const value = doc.data[col];
        row.push(value !== undefined ? escapeCsv(formatValue(value)) : '');
      }
    }
    lines.push(row.join(','));
  }

  return lines.join('\n');
}

/**
 * Render documents as CSV.
 */
export function renderCsv(docs: Document[]): void {
  console.log(formatCsv(docs));
}

/**
 * Convert document to plain object for JSON serialization.
 */
function documentToObject(doc: Document): any {
  return {
    id: doc.id,
    ...doc.data,
  };
}

/**
 * Format a value for display.
 */
function formatValue(v: any): string {
  if (v === null || v === undefined) return 'null';
  if (typeof v === 'string') return v;
  if (v instanceof Date) return v.toISOString();
  if (Array.isArray(v)) {
    if (v.length === 0) return '[]';
    if (v.length <= 3) return `[${v.map(formatValue).join(', ')}]`;
    return `[${v.length} items]`;
  }
  if (typeof v === 'object') {
    const keys = Object.keys(v);
    if (keys.length === 0) return '{}';
    return `{${keys.length} fields}`;
  }
  return String(v);
}

/**
 * Truncate string to max length.
 */
function truncate(s: string, maxLen: number): string {
  if (s.length <= maxLen) return s;
  return s.substring(0, maxLen - 1) + '…';
}

/**
 * Escape a value for CSV output.
 */
function escapeCsv(s: string): string {
  if (s.includes(',') || s.includes('"') || s.includes('\n')) {
    return '"' + s.replace(/"/g, '""') + '"';
  }
  return s;
}

/**
 * Colorize a value for terminal display.
 */
function colorizeValue(v: any): string {
  if (v === null || v === undefined) return chalk.dim('null');
  if (typeof v === 'boolean') return chalk.yellow(String(v));
  if (typeof v === 'number') return chalk.green(String(v));
  if (typeof v === 'string') return chalk.white(`"${v}"`);
  if (v instanceof Date) return chalk.magenta(v.toISOString());
  if (Array.isArray(v)) {
    if (v.length === 0) return chalk.dim('[]');
    if (v.length <= 3) return `[${v.map(colorizeValue).join(', ')}]`;
    return chalk.dim(`[${v.length} items]`);
  }
  if (typeof v === 'object') {
    const keys = Object.keys(v);
    if (keys.length === 0) return chalk.dim('{}');
    if (keys.length <= 2) {
      const pairs = keys.map(k => `${chalk.cyan(k)}: ${colorizeValue(v[k])}`);
      return `{${pairs.join(', ')}}`;
    }
    return chalk.dim(`{${keys.length} fields}`);
  }
  return String(v);
}

/**
 * Colorize JSON output with syntax highlighting.
 */
function colorizeJson(obj: any, indent: number = 0): string {
  const pad = '  '.repeat(indent);
  const pad1 = '  '.repeat(indent + 1);

  if (obj === null) return chalk.dim('null');
  if (typeof obj === 'boolean') return chalk.yellow(String(obj));
  if (typeof obj === 'number') return chalk.green(String(obj));
  if (typeof obj === 'string') return chalk.white(`"${obj}"`);
  if (obj instanceof Date) return chalk.magenta(`"${obj.toISOString()}"`);

  if (Array.isArray(obj)) {
    if (obj.length === 0) return '[]';
    const items = obj.map(item => pad1 + colorizeJson(item, indent + 1));
    return `[\n${items.join(',\n')}\n${pad}]`;
  }

  if (typeof obj === 'object') {
    const keys = Object.keys(obj);
    if (keys.length === 0) return '{}';
    const pairs = keys.map(k => `${pad1}${chalk.cyan(`"${k}"`)}: ${colorizeJson(obj[k], indent + 1)}`);
    return `{\n${pairs.join(',\n')}\n${pad}}`;
  }

  return String(obj);
}
