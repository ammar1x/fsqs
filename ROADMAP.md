# fsqs Roadmap

Feature proposals for future development.

## Configuration & Convenience

### Profiles
Named profiles in `~/.fsqsrc` to switch between environments:
```json
{
  "profiles": {
    "prod": { "project": "my-prod", "database": "(default)" },
    "staging": { "project": "my-staging", "database": "staging-db" }
  },
  "default": "prod"
}
```
Usage: `fsqs --profile staging ls users` or `.profile staging` in REPL.

### Auto-detect Project
Read project from:
1. `--project` flag (highest priority)
2. `GOOGLE_CLOUD_PROJECT` or `GCLOUD_PROJECT` env var
3. `gcloud config get-value project` (shell out)
4. Config file default

### Shell Completions
Generate shell completions for bash/zsh/fish:
```bash
fsqs completions bash > /etc/bash_completion.d/fsqs
fsqs completions zsh > ~/.zsh/completions/_fsqs
```

## Query & Output Enhancements

### Nested Field Selection
Support dot notation in field selection:
```bash
fsqs ls users -f metadata.createTime,profile.email,name
```

### Output to File (CLI)
Direct file output from CLI without piping:
```bash
fsqs ls users --yaml -o users.yaml
fsqs ls users --jsonl -o users.jsonl
```

### Pagination
Support for paginating through large result sets:
```bash
fsqs ls users --start-after abc123 -n 100
fsqs ls users --offset 100 -n 100
```
REPL: `next` command to fetch next page.

### Aggregations
Beyond count - support sum and avg:
```bash
fsqs sum orders amount
fsqs avg users age
fsqs sum orders amount status=completed
```

### Array Contains Filter
Query documents where array contains a value:
```bash
fsqs ls users tags[]=admin
fsqs ls posts categories[]=featured
```

## Data Export & Import

### Bulk Export
Export entire collections with automatic pagination:
```bash
fsqs export users/ -o users.jsonl
fsqs export users/ --all -o users.jsonl  # no limit
fsqs export accounts/abc/flags/ -o flags.yaml
```

### Import (Read-only Validation)
Parse and validate import files without writing:
```bash
fsqs validate users.jsonl --collection users
```
Shows what would be imported, validates document structure.

## Developer Experience

### Query History
Save and replay queries across sessions:
```bash
fsqs history          # show recent queries
fsqs history -n 20    # show last 20
fsqs !3               # replay 3rd query from history
```
REPL: `history` command, `!n` to replay.

### Schema Inference
Analyze a collection and show field types/frequency:
```bash
fsqs schema users
fsqs schema users -n 100  # sample size
```
Output:
```
users (sampled 100 documents)
  id           string   100%
  email        string   100%
  age          number    85%
  metadata     map      100%
    createTime timestamp 100%
    updateTime timestamp  98%
  tags         array     45%
  deletedAt    timestamp  12%  (nullable)
```

### Query Explain
Show query execution details:
```bash
fsqs explain ls users status=active age>18 -o createdAt:desc
```
Output: indexes used, whether query requires composite index, estimated efficiency.

## Integration & Scripting

### Pipe-friendly Mode
Auto-detect when stdout is not a TTY:
- Disable colors
- Disable table formatting (use CSV or JSON)
- No interactive prompts

Or explicit flag: `--no-color`, `--plain`

### Machine-readable Errors
Structured error output for scripting:
```bash
fsqs ls users --machine 2>&1
```
```json
{"error": "permission-denied", "message": "Missing required permissions", "code": 7}
```

## Implementation Priority

Suggested order based on impact:

1. **Profiles** - biggest daily friction reducer
2. **Auto-detect project** - zero-config for simple cases
3. **Output to file (CLI)** - common need
4. **Bulk export** - real-world data extraction
5. **Pipe-friendly mode** - essential for scripting
6. **Shell completions** - quality of life
7. **Nested field selection** - power user feature
8. **Query history** - convenience
9. **Schema inference** - exploration tool
10. **Pagination** - large dataset handling
11. **Aggregations** - analytics
12. **Array contains filter** - query completeness
13. **Query explain** - debugging
14. **Machine-readable errors** - automation
15. **Import validation** - data verification
