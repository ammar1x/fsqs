# fsqs - Firestore Query CLI

Navigate and query Firestore like a filesystem.

## Features

- **Filesystem-like navigation**: `cd`, `ls`, `pwd` commands
- **Intuitive filtering**: `ls status=active age>18`
- **REPL mode**: Interactive shell with history and tab completion
- **Multiple output formats**: Table, JSON, CSV, JSON Lines
- **Collection group queries**: Query across all subcollections

## Installation

```bash
npm install -g fsqs
```

## Usage

### Basic Commands

```bash
# List collections at root
fsqs ls

# List documents in a collection
fsqs ls users

# Show a specific document
fsqs cat users/abc123

# Count documents
fsqs count users

# Filter results
fsqs ls users status=active age>18

# Order results
fsqs ls users -o createdAt:desc -n 50

# Select specific fields
fsqs ls users -f name,email,age

# Output as JSON
fsqs ls users -j
```

### REPL Mode

Start interactive mode (default when no command given):

```bash
fsqs
```

REPL commands:
- `cd <path>` - Navigate to collection/document
- `cd ..` - Go up one level
- `ls [filters]` - List at current location
- `cat <id>` - Show document
- `count [filters]` - Count documents
- `pwd` - Show current path
- `.json` / `.table` - Switch output format
- `.limit <n>` - Set default limit
- `.project <id>` - Switch GCP project
- `.database <id>` - Switch Firestore database
- `export <file>` - Export last results
- `copy` - Copy last results to clipboard
- `help` - Show help
- `exit` - Quit

### Filter Syntax

- `field=value` - Equals
- `field!=value` - Not equals
- `field>value`, `field>=value` - Greater than/equal
- `field<value`, `field<=value` - Less than/equal
- `field~prefix` - Starts with
- `id=value` - Filter by document ID
- `nested.field=value` - Nested fields

Values are auto-typed:
- Numbers: `age>18`, `price=99.99`
- Booleans: `active=true`
- Null: `deletedAt=null`
- Dates: `createdAt>2024-01-01`
- Datetimes: `updatedAt>2024-01-01T10:30:00`
- Strings: `status=active` (no quotes needed)

### Examples

```bash
# REPL session
$ fsqs
Connected to: my-project / (default)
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

fsqs:/users> cat user1
id: user1
path: users/user1
---
status: active
email: user1@example.com
age: 25
createdAt: 2024-01-01T00:00:00Z

fsqs:/users> count status=active
42

fsqs:/users> export active-users.json
Exported 5 documents to: active-users.json

fsqs:/users> exit
```

## CLI Options

Global flags (before subcommand):
- `-p, --project <id>` - GCP project ID
- `-d, --database <id>` - Firestore database ID
- `-n, --limit <number>` - Max results (default: 10)
- `-o, --order <spec>` - Order by field (e.g., 'name' or 'age:desc')
- `-f, --fields <fields>` - Fields to show (comma-separated)
- `-j, --json` - Output as JSON
- `-i, --id-only` - Show only document IDs

## Authentication

Uses Google Cloud Application Default Credentials. Set up with:

```bash
gcloud auth application-default login
```

Or use a service account key:

```bash
export GOOGLE_APPLICATION_CREDENTIALS=/path/to/key.json
```

## License

MIT
