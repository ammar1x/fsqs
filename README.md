# fsqs - Firestore Query CLI

Navigate and query Firestore like a filesystem.

## Features

- **Two modes**: Interactive REPL or one-shot CLI commands
- **Filesystem-like navigation**: `cd`, `ls`, `pwd` commands
- **Intuitive filtering**: `ls status=active age>18`
- **Multiple output formats**: Table, JSON, YAML, CSV, JSON Lines
- **Collection group queries**: Query across all subcollections
- **Bookmarks**: Save and jump to frequently used paths

## Installation

```bash
npm install -g fsqs
```

## Two Ways to Use fsqs

### 1. CLI Mode (One-shot Commands)

Run commands directly from your terminal:

```bash
# List collections at root
fsqs ls

# List documents in a collection
fsqs ls users

# Filter and format output
fsqs ls users status=active --yaml

# Show a specific document
fsqs cat users/abc123

# Count documents
fsqs count users status=active

# Write output to file (creates parent directories)
fsqs ls users --json -O output/users.json
fsqs ls users --yaml -O data/users.yaml
fsqs cat users/abc123 --json -O backups/user.json
fsqs ls users status=active --csv -O exports/active_users.csv
```

### 2. REPL Mode (Interactive Shell)

Start an interactive session for exploration:

```bash
fsqs
```

This launches an interactive shell with:
- Command history (up/down arrows)
- Tab completion
- Persistent state (current path, output format)
- Bookmarks for quick navigation

```
fsqs:/> ls
users/
orders/
products/

fsqs:/> cd users
fsqs:/users> ls status=active -n 5
┌────────────┬────────┬───────────────┬──────┐
│ id         │ status │ email         │ age  │
├────────────┼────────┼───────────────┼──────┤
│ user1      │ active │ user1@ex.com  │ 25   │
│ user2      │ active │ user2@ex.com  │ 30   │
└────────────┴────────┴───────────────┴──────┘

fsqs:/users> .yaml
Output: YAML

fsqs:/users> cat user1
id: user1
email: user1@example.com
status: active
age: 25

fsqs:/users> exit
```

## Output Formats

### CLI Flags

```bash
fsqs ls users                    # Table (default)
fsqs ls users -j                 # JSON
fsqs ls users --json             # JSON
fsqs ls users -y                 # YAML
fsqs ls users --yaml             # YAML
fsqs ls users --csv              # CSV
fsqs ls users --jsonl            # JSON Lines (one object per line)
```

### REPL Commands

```
.table    Switch to table output (default)
.json     Switch to JSON output
.yaml     Switch to YAML output
.csv      Switch to CSV output
.jsonl    Switch to JSON Lines output
```

## CLI Reference

### Commands

| Command | Description |
|---------|-------------|
| `fsqs ls [path] [filters...]` | List collections or documents |
| `fsqs cat <path>` | Show a document |
| `fsqs count <path> [filters...]` | Count documents |
| `fsqs` | Start REPL mode |

### Global Options

| Flag | Description |
|------|-------------|
| `-p, --project <id>` | GCP project ID |
| `-d, --database <id>` | Firestore database ID |
| `-n, --limit <number>` | Max results (default: 10) |
| `-o, --order <spec>` | Order by field (e.g., `name` or `age:desc`) |
| `-f, --fields <fields>` | Fields to show (comma-separated) |
| `-j, --json` | Output as JSON |
| `-y, --yaml` | Output as YAML |
| `--csv` | Output as CSV |
| `--jsonl` | Output as JSON Lines |
| `-i, --id-only` | Show only document IDs |
| `-O, --output <file>` | Write output to file (creates parent directories) |

## REPL Reference

### Navigation

| Command | Description |
|---------|-------------|
| `cd <path>` | Navigate to collection or document |
| `cd ..` | Go up one level |
| `cd /` | Go to root |
| `pwd` | Show current path |

### Querying

| Command | Description |
|---------|-------------|
| `ls` | List at current location |
| `ls <filters>` | List with filters |
| `ls -n 50` | Override limit |
| `ls -o name:desc` | Override order |
| `ls -f name,email` | Show only specific fields |
| `ls -i` | ID-only mode |
| `ls -g orders` | Collection group query |
| `cat <id>` | Show a document |
| `count [filters]` | Count documents |

### Bookmarks

| Command | Description |
|---------|-------------|
| `bookmark` | List all bookmarks |
| `bookmark add <name>` | Save current path |
| `bookmark del <name>` | Delete a bookmark |
| `go <name>` | Jump to bookmark |

### Export

| Command | Description |
|---------|-------------|
| `export <file>` | Export last result (.json, .yaml, .csv, .jsonl) |
| `copy` | Copy last result to clipboard (JSON) |

### Settings

| Command | Description |
|---------|-------------|
| `.table` | Switch to table output |
| `.json` | Switch to JSON output |
| `.yaml` | Switch to YAML output |
| `.csv` | Switch to CSV output |
| `.jsonl` | Switch to JSON Lines output |
| `.limit <n>` | Set default limit |
| `.project <id>` | Switch GCP project |
| `.database <id>` | Switch Firestore database |

## Filter Syntax

```bash
field=value          # Equals
field!=value         # Not equals
field>value          # Greater than
field>=value         # Greater or equal
field<value          # Less than
field<=value         # Less or equal
field~prefix         # Starts with
nested.field=value   # Nested fields
```

Values are auto-typed:
- Numbers: `age>18`, `price=99.99`
- Booleans: `active=true`
- Null: `deletedAt=null`
- Dates: `createdAt>2024-01-01`
- Datetimes: `updatedAt>2024-01-01T10:30:00`
- Strings: `status=active` (no quotes needed)

## Configuration

Create `~/.fsqsrc` to set defaults:

```json
{
  "project": "my-project-id",
  "database": "(default)",
  "limit": 20,
  "format": "table"
}
```

## Authentication

Uses Google Cloud Application Default Credentials:

```bash
gcloud auth application-default login
```

Or use a service account key:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json
```

## License

MIT
