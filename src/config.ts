/**
 * Config file support for fsqs.
 * Reads from ~/.fsqsrc (JSON format)
 */

import { homedir } from 'os';
import { join } from 'path';
import { existsSync } from 'fs';
import { readFile, writeFile } from 'fs/promises';

export type OutputFormat = 'table' | 'json' | 'yaml' | 'csv' | 'jsonLines';

export interface FqConfig {
  project?: string;
  database?: string;
  limit?: number;
  format?: OutputFormat;
  bookmarks?: Record<string, string>; // name -> path
}

const CONFIG_FILE = join(homedir(), '.fsqsrc');
const BOOKMARKS_FILE = join(homedir(), '.fsqs_bookmarks');

let cachedConfig: FqConfig | null = null;

/**
 * Load config from ~/.fsqsrc
 */
export async function loadConfig(): Promise<FqConfig> {
  if (cachedConfig) return cachedConfig;

  const config: FqConfig = {};

  // Load main config
  if (existsSync(CONFIG_FILE)) {
    try {
      const content = await readFile(CONFIG_FILE, 'utf-8');
      const parsed = JSON.parse(content);
      Object.assign(config, parsed);
    } catch (e) {
      // Ignore parse errors
    }
  }

  // Load bookmarks
  if (existsSync(BOOKMARKS_FILE)) {
    try {
      const content = await readFile(BOOKMARKS_FILE, 'utf-8');
      config.bookmarks = JSON.parse(content);
    } catch (e) {
      // Ignore parse errors
    }
  }

  cachedConfig = config;
  return config;
}

/**
 * Save config to ~/.fsqsrc
 */
export async function saveConfig(config: Partial<FqConfig>): Promise<void> {
  const existing = await loadConfig();
  const { bookmarks, ...rest } = config;

  // Save main config (without bookmarks)
  const newConfig = { ...existing, ...rest };
  delete (newConfig as any).bookmarks;
  await writeFile(CONFIG_FILE, JSON.stringify(newConfig, null, 2), 'utf-8');

  cachedConfig = null; // Invalidate cache
}

/**
 * Get all bookmarks.
 */
export async function getBookmarks(): Promise<Record<string, string>> {
  const config = await loadConfig();
  return config.bookmarks || {};
}

/**
 * Save a bookmark.
 */
export async function saveBookmark(name: string, path: string): Promise<void> {
  const bookmarks = await getBookmarks();
  bookmarks[name] = path;
  await writeFile(BOOKMARKS_FILE, JSON.stringify(bookmarks, null, 2), 'utf-8');
  cachedConfig = null; // Invalidate cache
}

/**
 * Delete a bookmark.
 */
export async function deleteBookmark(name: string): Promise<boolean> {
  const bookmarks = await getBookmarks();
  if (!(name in bookmarks)) return false;
  delete bookmarks[name];
  await writeFile(BOOKMARKS_FILE, JSON.stringify(bookmarks, null, 2), 'utf-8');
  cachedConfig = null; // Invalidate cache
  return true;
}

/**
 * Get config file path (for display).
 */
export function getConfigPath(): string {
  return CONFIG_FILE;
}

/**
 * Get bookmarks file path (for display).
 */
export function getBookmarksPath(): string {
  return BOOKMARKS_FILE;
}
