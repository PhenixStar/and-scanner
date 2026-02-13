# Code Review -- SQL Injection & Input Validation Audit (2026-02-13)

**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/services/documents.ts`

## Executive Summary
| Metric | Result |
|--------|--------|
| Overall Assessment | Needs Work |
| Security Score     | D |
| Maintainability    | B |
| Test Coverage      | none detected |

---

## Edge Case Findings

### 1. `findFolders` SQL injection via folder name (line 141)

**Verdict: RED -- Unhandled**

```typescript
// documents.ts:136-145
postfix: new SqlQuery([
    `LEFT JOIN DocumentsFolders df ON f.id = df.folder_id`,
    rootFolder
        ? `WHERE f.name LIKE "${rootFolder.name}/%"`
        : ``,
    `GROUP BY f.id;`
])
```

`new SqlQuery([...strings])` treats every array element as a **raw SQL string** (type `QueryPart = string`). The `rootFolder.name` is interpolated via JS template literal into the raw string before it reaches kiss-orm, so it is embedded directly into the SQL text with zero parameterization or escaping.

A folder named `" OR 1=1 --` would produce: `WHERE f.name LIKE "" OR 1=1 --/%"`, breaking out of the LIKE clause entirely.

**Attack vector:** Folder names come from user input (folder creation UI) and are stored in the DB. A malicious folder name persisted once would trigger injection on every subsequent `findFolders` call.

**Fix:** Use the tagged template `sql` helper for parameterized binding:
```typescript
postfix: rootFolder
    ? sql`LEFT JOIN DocumentsFolders df ON f.id = df.folder_id
          WHERE f.name LIKE ${rootFolder.name + '/%'}
          GROUP BY f.id`
    : sql`LEFT JOIN DocumentsFolders df ON f.id = df.folder_id
          GROUP BY f.id`
```

---

### 2. `findDocuments` order param injection (line 557)

**Verdict: YELLOW -- Partial (low practical risk, structurally unsafe)**

```typescript
// documents.ts:557
orderBy: new SqlQuery([`d.${order}`]),
```

`order` defaults to `'id DESC'` and comes from `ApplicationSettings.getString(SETTINGS_SORT_ORDER, DEFAULT_SORT_ORDER)` in `MainList.svelte:139`. The value is constructed at lines 764/768:
```typescript
sortOrder = `${item.id} ${currentAscending ? 'ASC' : 'DESC'}`;
```

Where `item.id` is one of the keys from the hardcoded `sortKeys` object (`id`, `createdDate`, `modifiedDate`, `name`). So the value set is constrained by UI logic.

**However:** `ApplicationSettings` is device-local persistent storage. On a rooted/jailbroken device, or if another app on the device can write to shared preferences, an attacker could set `sort_order` to `1; DROP TABLE Document --`. Since `new SqlQuery([string])` embeds the string as raw SQL, this would execute.

**Practical risk:** Low -- requires physical device access or root. But structurally unsound.

**Fix:** Allowlist the column name:
```typescript
const ALLOWED_ORDER_COLUMNS = ['id', 'createdDate', 'modifiedDate', 'name'];
const [col, dir] = order.split(' ');
const safeCol = ALLOWED_ORDER_COLUMNS.includes(col) ? col : 'id';
const safeDir = dir === 'ASC' ? 'ASC' : 'DESC';
// ...
orderBy: new SqlQuery([`d.${safeCol} ${safeDir}`]),
```

---

### 3. `escapeLike` incomplete -- single quotes (line 53-59)

**Verdict: GREEN -- Handled (not a real issue)**

```typescript
// documents.ts:53-59
function escapeLike(val: string) {
    if (!val) { return val; }
    return val.replace(/[\\%_]/g, (m) => '\\' + m);
}
```

`escapeLike` is only responsible for escaping LIKE wildcard metacharacters (`%`, `_`, `\`). It is **not** responsible for preventing SQL injection of single quotes.

**However**, examining where `escapeLike` is actually used (line 569-570):
```typescript
const escaped = escapeLike(normalizedFilter);
const where = `p.nameSearch LIKE '%${escaped}%' OR d.nameSearch LIKE '%${escaped}%' ...`;
// ...
args.where = new SqlQuery([where]);
```

This is the real problem: the escaped value is embedded in a raw `new SqlQuery([string])` call, not parameterized. So a filter containing `'` **would** break the SQL string context. The `escapeLike` function is doing its specific job correctly, but the calling code at line 570 bypasses parameterization entirely.

**The actual vulnerability is the raw SQL construction at line 570, not `escapeLike` itself.**

**Fix:** Use parameterized query:
```typescript
const escaped = escapeLike(normalizedFilter);
const pattern = `%${escaped}%`;
args.where = sql`p.nameSearch LIKE ${pattern} ESCAPE '\\' OR d.nameSearch LIKE ${pattern} ESCAPE '\\' OR p.ocrDataSearch LIKE ${pattern} ESCAPE '\\'`;
```

---

### 4. `normalizeSearchString` accepts any type -- no max-length guard (line 30)

**Verdict: GREEN -- Handled (acceptable for context)**

```typescript
// documents.ts:30-51
function normalizeSearchString(value: any) {
    if (value === null || value === undefined) { return ''; }
    const s = isString(value) ? value : typeof value === 'object' ? JSON.stringify(value) : String(value);
    // ... normalize diacritics ...
}
```

This is a **local-only mobile app** with a **local SQLite database**. There is no remote API surface -- all data originates from the device user themselves (scanned documents, OCR text). The `JSON.stringify` fallback handles edge cases where OCR data or page metadata might be passed as objects.

No max-length guard is needed because:
- SQLite has no practical column size limit issues for TEXT
- There is no network transmission where payload size matters
- The function is internal, not exposed to external callers

**Verdict: Acceptable as-is.** Adding a length guard would be YAGNI for a local mobile app.

---

### 5. `cleanUndefined` doesn't handle nested objects (line 20-27)

**Verdict: GREEN -- Handled (by design)**

```typescript
// documents.ts:20-27
function cleanUndefined(obj) {
    Object.keys(obj).forEach(function (key) {
        if (typeof obj[key] === 'undefined') { delete obj[key]; }
    });
    return obj;
}
```

This function is used exclusively in `createPage` (line 286) and `createDocument` (line 454) to strip `undefined` values before passing flat attribute objects to kiss-orm's `create()`. These attribute objects are always flat key-value maps corresponding to database columns -- they never contain nested objects that need recursive cleaning.

Nested values like `crop`, `colorMatrix`, `ocrData`, and `extra` are explicitly serialized to JSON strings **before** being passed into the object that `cleanUndefined` processes (lines 296-298, 458).

**Verdict: Correct behavior for its usage. Not a bug.**

---

### 6. `folderRepository.existsById` uses `QueryIdentifier` (line 126)

**Verdict: RED -- Unhandled (structurally unsafe)**

```typescript
// documents.ts:124-128
async existsById(itemId: string) {
    const result = await this.exists({
        where: sql`id = ${new QueryIdentifier(itemId)}`
    });
    return result;
}
```

`QueryIdentifier` is designed for SQL identifiers (table names, column names), not for data values. From the kiss-orm source:

```typescript
// QueryIdentifier.ts
export default class QueryIdentifier {
    public readonly identifier: string;
    constructor (identifier: string) { this.identifier = identifier; }
}
```

And critically, `NSQLDatabase` implements `formatIdentifier` as a **no-op**:
```typescript
// NSQLDatabase.ts
function formatIdentifier(i: string): string {
    return i;  // NO ESCAPING
}
```

So `new QueryIdentifier(itemId)` embeds `itemId` as raw, unescaped SQL text. The generated SQL becomes `id = <raw itemId>` with no quoting.

**Same issue exists in `DocumentRepository.existsById` at line 544-548.**

In `backup.ts:67`, `folderData.id` comes from `JSON.parse(foldersFile.readTextSync())` -- data parsed from a backup ZIP file. A crafted backup file could inject arbitrary SQL.

In `backup.ts:106`, `docProps.id` comes from the same untrusted backup source.

**Fix:** Use plain parameterized value instead of `QueryIdentifier`:
```typescript
async existsById(itemId: string) {
    const result = await this.exists({
        where: sql`id = ${itemId}`
    });
    return result;
}
```
When a value is not a `QueryIdentifier`, `QueryParam`, or `SqlQuery`, kiss-orm's `createFromTemplateString` wraps it in `QueryParam` automatically, making it a safe parameterized bind.

---

## Summary Table

| # | Edge Case | Verdict | Risk |
|---|-----------|---------|------|
| 1 | `findFolders` folder name in LIKE | RED Unhandled | SQL injection via persisted folder name |
| 2 | `findDocuments` order param | YELLOW Partial | Structurally unsafe, low practical risk (device-local) |
| 3 | `escapeLike` missing single-quote escape | GREEN Not the issue | The real bug is raw SQL construction at line 570 |
| 4 | `normalizeSearchString` no max-length | GREEN Acceptable | Local-only app, no external API surface |
| 5 | `cleanUndefined` shallow only | GREEN By design | Callers always pass flat objects |
| 6 | `existsById` uses `QueryIdentifier` | RED Unhandled | Backup restore path accepts untrusted data |

## Action Checklist
- [ ] **Fix line 141:** Replace raw string interpolation in `findFolders` LIKE clause with parameterized `sql` tagged template
- [ ] **Fix lines 570, 573, 579:** Replace all `new SqlQuery([...])` with user data in `findDocuments` where/filter clauses with parameterized queries
- [ ] **Fix line 557:** Allowlist `order` column names against known-safe values
- [ ] **Fix lines 126 and 546:** Replace `new QueryIdentifier(itemId)` with plain parameterized value in both `existsById` methods
- [ ] **Audit all `new SqlQuery([...])` calls** across the codebase for any other raw string interpolation of user data

## Unresolved Questions
- Is there any other code path (e.g., sync worker, import) that calls `findDocuments` with externally-sourced `order` values?
- Are folder names validated/sanitized at creation time anywhere in the UI layer?
