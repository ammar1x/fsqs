/**
 * Builds Firestore queries from parsed filters.
 */

import type { Firestore, Query, FieldPath } from 'firebase-admin/firestore';
import type { Filter, FilterValue } from './filter.js';

export type OrderDirection = 'asc' | 'desc';

/**
 * Build a Firestore query for a collection with filters.
 */
export function buildQuery(
  firestore: Firestore,
  collectionPath: string,
  filters: Filter[],
  orderBy: string | undefined,
  limit: number
): Query {
  let query: Query = firestore.collection(collectionPath);

  // Apply filters
  for (const filter of filters) {
    query = applyFilter(query, filter);
  }

  // Apply ordering
  if (orderBy) {
    const [fieldName, direction] = parseOrderSpec(orderBy);
    query = query.orderBy(fieldName, direction);
  }

  // Apply limit
  query = query.limit(limit);

  return query;
}

/**
 * Parse order specification like "name" or "age:desc"
 */
export function parseOrderSpec(spec: string): [string, OrderDirection] {
  const parts = spec.split(':');
  if (parts.length === 2) {
    const field = parts[0].trim();
    const dir = parts[1].trim().toLowerCase();
    if (dir === 'desc' || dir === 'descending') {
      return [field, 'desc'];
    }
    if (dir === 'asc' || dir === 'ascending') {
      return [field, 'asc'];
    }
    throw new Error(`Invalid order direction: '${dir}'. Use 'asc' or 'desc'`);
  }
  return [spec.trim(), 'asc'];
}

/**
 * Apply a single filter to a query.
 * Special handling for "id" field - uses FieldPath.documentId().
 */
function applyFilter(query: Query, filter: Filter): Query {
  const { field, op, value } = filter;

  // "id" is special - it refers to document ID, not a field
  const fieldPath = field === 'id' ? '__name__' : field;

  const firestoreValue = toFirestoreValue(value);

  switch (op) {
    case 'eq':
      return query.where(fieldPath, '==', firestoreValue);
    case 'notEq':
      return query.where(fieldPath, '!=', firestoreValue);
    case 'lt':
      return query.where(fieldPath, '<', firestoreValue);
    case 'ltEq':
      return query.where(fieldPath, '<=', firestoreValue);
    case 'gt':
      return query.where(fieldPath, '>', firestoreValue);
    case 'gtEq':
      return query.where(fieldPath, '>=', firestoreValue);
    case 'startsWith':
      if (value.type !== 'string') {
        throw new Error('StartsWith (~) requires a string value');
      }
      const prefix = value.value;
      const end = prefix + '\uf8ff';
      // We need to use two separate where clauses
      return query.where(fieldPath, '>=', prefix).where(fieldPath, '<', end);
    default:
      throw new Error(`Unknown operator: ${op}`);
  }
}

/**
 * Convert parsed value to Firestore value.
 */
function toFirestoreValue(value: FilterValue): any {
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
