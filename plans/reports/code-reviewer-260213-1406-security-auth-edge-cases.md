# Code Review -- Security & Authentication Edge Cases (2026-02-13)

## Executive Summary
| Metric | Result |
|--------|--------|
| Overall Assessment | Needs Work |
| Security Score     | D |
| Maintainability    | C |
| Test Coverage      | none detected |

---

## Edge Case Verification

### 1. Passcode stored as plaintext

**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/services/security.ts:23`
**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/services/BackendService.ts:3-28`

**Status:** UNHANDLED

`@stringProperty` is a thin wrapper around `ApplicationSettings.setString()` (NativeScript's SharedPreferences on Android / NSUserDefaults on iOS). The passcode is stored as a raw string with zero hashing or encryption. Any app with root access or a backup extraction can read it directly.

- `BackendService.ts:20` -- `ApplicationSettings.setString(actualkey, newVal)` stores verbatim.
- `security.ts:149` -- comparison `this.storedPassword === r.oldPasscode` confirms plaintext equality check; a hash would compare hashes.

**Impact:** On rooted/jailbroken devices, passcode is trivially recoverable. Even on stock devices, ADB backups or iTunes unencrypted backups can expose it.

**Suggested fix:** Hash with bcrypt/scrypt/PBKDF2 before storage. Compare by hashing user input and comparing digests. Alternatively, use Android Keystore / iOS Keychain for secure credential storage.

---

### 2. Race condition in `validateSecurity`

**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/services/security.ts:184-212`

**Status:** PARTIAL

The `validating` boolean flag at line 184 does prevent re-entry: if `validateSecurity` is already running, a second call returns `undefined` (early return at line 185). This is a reasonable guard for a single-threaded JS environment.

However:
- The early return yields `undefined` rather than a `Promise<boolean>`, so callers like `validateSecurityOrClose` (line 101) receive `undefined` instead of `true`/`false`. Since `validateSecurityOrClose` does not check the return value, this is benign *for that caller*, but `validateSecurity` is public and other callers could misinterpret `undefined` as falsy/failure.
- Line 201 sets `this.validating = false` before `notify()` inside the try block, but the `finally` block at line 211 also sets `this.validating = false`. Double-set is harmless but indicates the code structure is fragile -- the comment on line 199-200 acknowledges this.

**Impact:** Low in practice due to single-threaded JS. The undefined return is a latent bug for future callers.

**Suggested fix:** Return a sentinel value (e.g., `return false`) instead of bare `return` at line 185. Remove the duplicate `this.validating = false` at line 201 and let `finally` handle it exclusively.

---

### 3. `showPasscodeWindow` returns undefined when already showing

**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/services/security.ts:156-159`

**Status:** UNHANDLED

When `this.showingPasscodeWindow` is `true`, the method returns `undefined` (bare `return` at line 158). The return type is `Promise<{ passcode: string; ... }>`, so callers receive `undefined`.

Callers affected:
- `createPasscode` (line 138-142): calls `.then((r) => { this.storedPassword = r.passcode })`. If `r` is `undefined`, this throws `TypeError: Cannot read property 'passcode' of undefined`.
- `changePasscode` (line 145-148): `r.oldPasscode` throws the same `TypeError`.
- `validateSecurity` (line 193-194): `result` could be `undefined`; line 194 does `result && (result.validated ...)` which safely handles `undefined` via short-circuit. This caller is fine.

**Impact:** `createPasscode` and `changePasscode` will crash with an unhandled TypeError if called while the passcode window is already open. While unlikely in normal flow, rapid double-taps or programmatic calls could trigger it.

**Suggested fix:** Either throw a descriptive error, return a rejected promise, or return a distinguishable sentinel object like `{ passcode: null, cancelled: true }`.

---

### 4. Digest auth nonce not cryptographically secure

**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/webdav/auth/digest.ts:55-61`

**Status:** UNHANDLED

`makeNonce()` uses `Math.random()` which is a PRNG, not a CSPRNG. The generated `cnonce` is predictable if the internal state of `Math.random()` can be inferred.

```typescript
uid = `${uid}${NONCE_CHARS[Math.floor(Math.random() * NONCE_CHARS.length)]}`;
```

Per RFC 7616, the cnonce should be cryptographically random to prevent chosen-plaintext attacks on the digest.

**Impact:** Medium. An attacker who can observe multiple cnonce values may predict future ones, enabling replay or precomputation attacks against the digest authentication. Practical exploitability depends on the threat model (local network vs. internet-facing WebDAV).

**Suggested fix:** Use `crypto.getRandomValues()` (available in NativeScript via `java.security.SecureRandom` on Android or a polyfill). Example:

```typescript
function makeNonce(): string {
    const bytes = new Uint8Array(NONCE_SIZE / 2);
    crypto.getRandomValues(bytes);
    return Array.from(bytes, b => b.toString(16).padStart(2, '0')).join('');
}
```

---

### 5. Digest auth header parsing regex -- unbounded exec loop

**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/webdav/auth/digest.ts:68-75`

**Status:** HANDLED (acceptable)

```typescript
const re = /([a-z0-9_-]+)=(?:"([^"]+)"|([a-z0-9_-]+))/gi;
for (;;) {
    const match = re.exec(authHeader);
    if (!match) { break; }
    _digest[match[1]] = match[2] || match[3];
}
```

This is a standard `RegExp.exec` with global flag pattern. The loop terminates when `exec` returns `null` (no more matches). The regex itself is non-pathological:
- No nested quantifiers or catastrophic backtracking patterns.
- Character classes are bounded (`[a-z0-9_-]`, `[^"]`).
- Input is an HTTP header (`www-authenticate`), which is bounded by HTTP spec (typically < 8KB).

The only concern is that `_digest[match[1]]` writes arbitrary keys from the header into the digest object, which could overwrite existing properties (prototype pollution is not a risk here since the key comes from `[a-z0-9_-]+` which cannot produce `__proto__` or `constructor`). However, an attacker-controlled server could inject unexpected digest parameters.

**Impact:** Low. No ReDoS risk. Property injection is constrained by the alphanumeric regex.

---

### 6. `changePasscode` accepts mismatch silently

**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/services/security.ts:144-153`

**Status:** PARTIAL

```typescript
async changePasscode() {
    const r = await this.showPasscodeWindow({ change: true, storePassword: this.storedPassword });
    if (this.storedPassword === r.oldPasscode) {
        this.storedPassword = r.passcode;
        return true;
    }
    return false;  // <-- silent failure
}
```

The method returns `false` on mismatch with no user notification. However, examining the PasscodeWindow.svelte component reveals that the old passcode validation actually happens *inside* the modal:

- `PasscodeWindow.svelte:196-207`: In `State.CurrentPasswordQuery`, if the entered passcode does not match `storePassword`, the UI shows `lc('wrong_passcode')` and closes the modal with `null`.
- If the modal returns `null`, line 149 in security.ts would throw `TypeError: Cannot read property 'oldPasscode' of null`.

So the `return false` at line 153 is effectively dead code -- the old passcode is already validated in the UI. But if somehow `r` is not null and `oldPasscode` differs from `storedPassword` (e.g., storedPassword changed between modal open and close), the silent `return false` gives no feedback.

**Impact:** The silent failure path is practically unreachable in normal use but represents a defensive gap. The bigger issue is the null dereference when the user enters the wrong current passcode (modal returns `null`, line 149 crashes).

**Suggested fix:** Add null check for `r` before accessing properties. If returning `false`, show a snackbar or notification:

```typescript
async changePasscode() {
    const r = await this.showPasscodeWindow({ change: true, storePassword: this.storedPassword });
    if (!r) return false; // user cancelled or wrong current passcode
    if (this.storedPassword === r.oldPasscode) {
        this.storedPassword = r.passcode;
        return true;
    }
    showSnack({ message: l('wrong_passcode') });
    return false;
}
```

---

## Bonus: Bug found during review

**File:** `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner/app/components/security/PasscodeWindow.svelte:146-161`

```typescript
function setState(state: State) {
    if (state !== state) {  // BUG: parameter shadows outer `state` variable
        state = state;      // always false, body never executes
```

The parameter `state` shadows the component-level `let state` variable. The condition `state !== state` compares the parameter to itself, which is always `false`. The function body (which resets arrays based on state transitions) **never executes**. This means `setState(State.ConfirmPasswordQuery)` at line 212 does NOT clear `passCodeConfirmationArray`, and `setState(State.PasswordQuery)` at line 182 does NOT reset arrays on mismatch.

**Impact:** Medium. State transition cleanup is broken. Arrays may retain stale values across state changes, causing incorrect passcode validation behavior.

---

## Action Checklist
- [ ] **[CRITICAL]** Hash passcode before storing in ApplicationSettings (edge case 1)
- [ ] **[CRITICAL]** Fix `setState` parameter shadowing bug in PasscodeWindow.svelte
- [ ] **[HIGH]** Add null guard in `showPasscodeWindow` early return -- return rejected promise or typed sentinel (edge case 3)
- [ ] **[HIGH]** Add null check for `r` in `changePasscode` before property access (edge case 6)
- [ ] **[MEDIUM]** Replace `Math.random()` with CSPRNG in digest nonce generation (edge case 4)
- [ ] **[LOW]** Return explicit `false` instead of bare `return` in `validateSecurity` guard (edge case 2)
- [ ] **[LOW]** Remove duplicate `this.validating = false` at line 201, let `finally` handle it (edge case 2)

## Unresolved Questions
- Is there an external encryption layer (e.g., Android EncryptedSharedPreferences) wrapping ApplicationSettings that was not visible in the reviewed files?
- Are there callers of `changePasscode` that handle the `false` return and show UI feedback?
- Is the `setState` shadowing bug intentional (dead code) or an oversight?
