/**
 * Simple filter parser for intuitive CLI syntax.
 *
 * Syntax:
 *   field=value      equals
 *   field!=value     not equals
 *   field>value      greater than
 *   field>=value     greater or equal
 *   field<value      less than
 *   field<=value     less or equal
 *   field~value      starts with
 *
 * Values are auto-typed:
 *   123, 45.67            numbers
 *   true, false           booleans
 *   null                  null
 *   2024-01-01            date (midnight UTC)
 *   2024-01-01T10:30:00   datetime
 *   everything else       strings (no quotes needed)
 */

export type CompareOp = 'eq' | 'notEq' | 'lt' | 'ltEq' | 'gt' | 'gtEq' | 'startsWith';

export type FilterValue =
  | { type: 'string'; value: string }
  | { type: 'number'; value: number }
  | { type: 'boolean'; value: boolean }
  | { type: 'timestamp'; value: Date }
  | { type: 'null' };

export interface Filter {
  field: string;
  op: CompareOp;
  value: FilterValue;
}

// Operator patterns (order matters - longer first)
const operators: Array<[string, CompareOp]> = [
  ['>=', 'gtEq'],
  ['<=', 'ltEq'],
  ['!=', 'notEq'],
  ['>', 'gt'],
  ['<', 'lt'],
  ['~', 'startsWith'],
  ['=', 'eq'],
];

/**
 * Parse a single filter expression like "age>18" or "status=active"
 */
export function parseOne(expr: string): Filter {
  const trimmed = expr.trim();

  // Find which operator is used
  for (const [opStr, op] of operators) {
    if (trimmed.includes(opStr)) {
      const parts = trimmed.split(opStr);
      if (parts.length !== 2) {
        throw new Error(`Invalid filter: '${expr}'`);
      }
      const field = parts[0].trim();
      const valueStr = parts[1].trim();
      if (!field) {
        throw new Error(`Missing field name in: '${expr}'`);
      }
      return { field, op, value: parseValue(valueStr) };
    }
  }

  throw new Error(`No operator found in: '${expr}'. Use =, !=, >, >=, <, <=, or ~`);
}

/**
 * Parse multiple filter expressions
 */
export function parseAll(exprs: string[]): Filter[] {
  return exprs.map(parseOne);
}

// Date patterns
const datePattern = /^\d{4}-\d{2}-\d{2}$/;
const dateTimePattern = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}(:\d{2})?Z?$/;

/**
 * Auto-detect value type from string
 */
function parseValue(s: string): FilterValue {
  const trimmed = s.trim();

  // Remove quotes if present
  let unquoted = trimmed;
  if (
    (trimmed.startsWith('"') && trimmed.endsWith('"')) ||
    (trimmed.startsWith("'") && trimmed.endsWith("'"))
  ) {
    unquoted = trimmed.substring(1, trimmed.length - 1);
  }

  const lower = unquoted.toLowerCase();

  // Check for special values
  if (lower === 'null') return { type: 'null' };
  if (lower === 'true') return { type: 'boolean', value: true };
  if (lower === 'false') return { type: 'boolean', value: false };

  // Try to parse as date/datetime first (before number, since dates start with digits)
  if (datePattern.test(unquoted)) {
    try {
      const date = new Date(unquoted + 'T00:00:00Z');
      if (!isNaN(date.getTime())) {
        return { type: 'timestamp', value: date };
      }
    } catch {
      // Fall through to string
    }
  }

  if (dateTimePattern.test(unquoted)) {
    try {
      let normalized = unquoted.endsWith('Z') ? unquoted : unquoted + 'Z';
      // Handle missing seconds
      const colonCount = (normalized.match(/:/g) || []).length;
      if (colonCount === 1) {
        normalized = normalized.replace('Z', ':00Z');
      }
      const date = new Date(normalized);
      if (!isNaN(date.getTime())) {
        return { type: 'timestamp', value: date };
      }
    } catch {
      // Fall through to string
    }
  }

  // Try to parse as number
  const num = Number(unquoted);
  if (!isNaN(num) && unquoted !== '') {
    return { type: 'number', value: num };
  }

  // Default to string
  return { type: 'string', value: unquoted };
}

/**
 * Format a filter for display
 */
export function format(filter: Filter): string {
  const opStr = {
    eq: '=',
    notEq: '!=',
    lt: '<',
    ltEq: '<=',
    gt: '>',
    gtEq: '>=',
    startsWith: '~',
  }[filter.op];

  let valStr: string;
  switch (filter.value.type) {
    case 'string':
      valStr = filter.value.value;
      break;
    case 'number':
      valStr = filter.value.value.toString();
      break;
    case 'boolean':
      valStr = filter.value.value.toString();
      break;
    case 'timestamp':
      valStr = filter.value.value.toISOString();
      break;
    case 'null':
      valStr = 'null';
      break;
  }

  return `${filter.field}${opStr}${valStr}`;
}
