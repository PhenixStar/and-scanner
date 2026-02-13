# AND Scanner - Project Journal

## Session Overview

Forked and hardened the [Akylas/OSS-DocumentScanner](https://github.com/Akylas/OSS-DocumentScanner) NativeScript app, ran a parallel edge-case review, fixed 32 issues, built a signed release APK, and deployed to GitHub.

---

## Phase 1: Repository Setup

- Cloned `Akylas/OSS-DocumentScanner` into `/home/dgx/Desktop/aff/ai/and-scanner/OSS-DocumentScanner`
- Initialized git submodules: `tools`, `zxingcpp`, `zxingcpp/zint`
- Ran `yarn install` (1215 packages via Yarn 4.9.4 + corepack)

## Phase 2: Parallel Codebase Review (`/review:codebase:parallel`)

### Edge Case Identification
Exhaustive analysis identified **37 edge cases** across 6 categories:

| Category | Edge Cases |
|----------|-----------|
| OCR & Image Processing | 7 |
| Security & Auth | 6 |
| CRUD & Data Integrity | 7 |
| Sync & Concurrency | 7 |
| SQL Injection & Input Validation | 5 |
| File I/O & Resources | 5 |

### Parallel Verification
6 `code-reviewer` agents dispatched simultaneously. Results:
- **~6 Handled** (already covered in codebase)
- **~20 Unhandled** (no protection at all)
- **~12 Partial** (incomplete coverage)

## Phase 3: Parallel Edge Case Fixes

5 fix agents ran in parallel, modifying **8 files** and creating **1 new file**:

### Files Modified

1. **`app/services/documents.ts`** - 3 SQL injection fixes (parameterized tagged templates, `escapeLike()` + `ESCAPE '\\'`), `ALLOWED_ORDER_COLUMNS`/`ALLOWED_ORDER_DIRS` whitelist, missing `await`, `Number.isFinite()` guards, per-document delete error tracking

2. **`app/models/OCRDocument.ts`** - Bounds checking in `movePage`, regex `g` flag fix, null guards for `sourceImagePath`, pages null access guards, ID collision handling with random suffix

3. **`app/services/security.ts`** - `showPasscodeWindow` now rejects with Error instead of bare return, `changePasscode` shows snack on mismatch

4. **`app/components/security/PasscodeWindow.svelte`** - Fixed `setState` parameter shadowing component-level `state` variable (renamed to `newState`)

5. **`app/services/sync.ts`** - Optional chaining for deep db access, deserialization try/catch, `MAX_DELETE_IDS = 1000` cap, `stop()` with `Promise.race` 10s timeout

6. **`app/workers/SyncWorker.ts`** - Updated import to use shared `sync-utils`

7. **`app/services/backup.ts`** - Skip counters + DEV_LOG in `restoreBackup`, iOS security-scoped resource try/finally

8. **`app/webdav/auth/digest.ts`** - Improved `makeNonce` with timestamp prefix + monotonic counter

9. **`app/services/ocr.ts`** - imagePath validation (falsy/empty/file existence), download cleanup in catch, null check for confirmDownload callback

### New File
- **`app/utils/sync-utils.ts`** - Extracted `findArrayDiffs` as shared utility

## Phase 4: GitHub Repository

- Created repo: [PhenixStar/and-scanner](https://github.com/PhenixStar/and-scanner)
- Set remotes: `origin` (new repo), `upstream` (Akylas original)
- Pushed upstream history + edge case fix commit

## Phase 5: Build Environment Setup

### Tools Installed/Configured
| Tool | Version | Location |
|------|---------|----------|
| JDK (runtime) | 21.0.2 | `/home/dgx/jdk-21.0.2/` |
| JDK (toolchain) | 17.0.2 | `/home/dgx/jdk-17.0.2/` |
| Android SDK | 34/35/36 | `/home/dgx/Android/Sdk/` |
| NDK | 25.2.9519653 | via Android SDK |
| NativeScript CLI | 9.0.3 | via fnm/Node 25.6.0 |
| Yarn | 4.9.4 | via corepack |
| Gradle | 8.14.3 | auto-downloaded by NS runtime |

### Native Libraries
Downloaded from `Akylas/OSS-DocumentScanner` `dev_resources` release:
- OpenCV static libs (per ABI: arm64-v8a, armeabi-v7a, x86, x86_64)
- Tesseract static libs (per ABI)

### Keystore
- Path: `/home/dgx/Desktop/aff/ai/and-scanner/and-scanner.keystore`
- Alias: `and-scanner`

## Phase 6: Build Issues & Fixes

### Issue 1: No JDK (only JRE, no sudo)
**Fix:** Downloaded OpenJDK 21.0.2 binary manually via curl.

### Issue 2: NativeScript falling back to wrong runtime
NS CLI tried installing `@nativescript/android` instead of `@akylas/nativescript-android-runtime`.
**Fix:** Symlinked `node_modules/@nativescript/android` -> `@akylas/nativescript-android-runtime`.

### Issue 3: webpack-cli 6 breaking `--env.KEY` syntax
`@akylas/nativescript-webpack` bundles webpack-cli 6.0.1 which removed `--env.KEY` syntax. NS CLI generates the old format.
**Fix:** Patched NS CLI's `bundler-compiler-service.js` to use `--env KEY` format:
```javascript
// BEFORE: args.push(`--env.${item}`)
// AFTER:  args.push(`--env`, `${item}`)
```
File: `/home/dgx/.local/share/fnm/node-versions/v25.6.0/installation/lib/node_modules/nativescript/lib/services/bundler/bundler-compiler-service.js`

### Issue 4: Missing native libraries (OpenCV/Tesseract)
Symlinks pointed to non-existent `opencv/android` and `tesseract/android` directories.
**Fix:** Downloaded `android.zip` from `dev_resources` release, extracted to project root.

### Issue 5: `generateLicenseReport` hook failure
Post-prepare hook from `@nativescript-community/licenses` tried running a Gradle `generateLicenseReport` task that didn't exist.
**Fix:** Removed the hook file from `hooks/after-prepareNativeApp/`.

### Issue 6: Gradle requires Java 17 toolchain
App uses `jvmToolchain(17)` but only JDK 21 was installed.
**Fix:** Downloaded OpenJDK 17.0.2 and configured Gradle's `org.gradle.java.installations.paths` property.

### Issue 7: Circular Gradle dependency
`buildMetadata` -> `compileReleaseArtProfile` -> `minifyReleaseWithR8` -> `createProguard` -> `buildMetadata` (cycle).
The NativeScript runtime's generated `build.gradle` adds `compileArtProfile` and `optimizeResources` as dependencies of `buildMetadata`, which conflicts with R8.
**Fix:** Two-step build:
1. `ns prepare android --release` (generates Gradle project)
2. Patched generated `platforms/android/app/build.gradle`:
   - Removed `compileArtProfile` dependency from `buildMetadata`
   - Removed `optimizeResources` dependency from `buildMetadata`
   - Commented out `buildMetadata.finalizedBy(minifyWithR8)`
3. Ran `./gradlew assembleRelease` directly with signing params

### Issue 8: Keystore property names mismatch
Running Gradle directly required different property names than NS CLI uses.
**Fix:** Used correct properties: `-Prelease -PksPath=... -PksPassword=... -Palias=... -Ppassword=...`

## Phase 7: Release

- **APK**: `and-scanner-v1.16.9-release.apk` (91 MB)
- **APK features**: R8 minified, resource-shrunk, signed, minSdk 21, targetSdk 35
- **GitHub Release**: [v1.16.9](https://github.com/PhenixStar/and-scanner/releases/tag/v1.16.9)

## Final Status

| Task | Status |
|------|--------|
| Clone & setup | Done |
| Parallel codebase review (37 edge cases) | Done |
| Fix 32 unhandled/partial edge cases | Done |
| Create GitHub repo | Done |
| Build environment setup | Done |
| Compile release APK | Done |
| Deploy GitHub release | Done |

## Technical Stack

- **Framework**: NativeScript 8.9.13 (Akylas fork)
- **UI**: Svelte via `@nativescript-community/svelte-native`
- **ORM**: kiss-orm with SQLite (`NSQLDatabase`)
- **OCR**: Tesseract (native C++)
- **Image Processing**: OpenCV (native C++)
- **Barcode**: ZXing C++ wrapper
- **Sync**: WebDAV with digest auth
- **Build**: webpack 5.103 + Gradle 8.14.3
