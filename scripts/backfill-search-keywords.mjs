/**
 * One-time Admin backfill script for SchoolStage `users/{uid}.searchKeywords`.
 *
 * IMPORTANT:
 * - Do NOT commit service account keys or `.env` files to the repository.
 * - Point `GOOGLE_APPLICATION_CREDENTIALS` to a service account JSON outside this repo.
 *
 * Prerequisites:
 *   cd functions && npm install && cd ..
 *
 * Usage (dry run first — reads docs and reports what would change without writing):
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json \
 *     node scripts/backfill-search-keywords.mjs --dry-run
 *
 * Usage (commit changes to Firestore):
 *   GOOGLE_APPLICATION_CREDENTIALS=/path/to/service-account.json \
 *     node scripts/backfill-search-keywords.mjs --commit
 *
 * Optional env override:
 *   FIRESTORE_DATABASE_ID=ai-studio-schoolstage-158fd4d8-4457-40b1-88e3-32262dd92308
 */

import { createRequire } from 'node:module';

const require = createRequire(import.meta.url);

function loadFirebaseAdmin() {
  const candidates = [
    'firebase-admin/app',
    new URL('../functions/node_modules/firebase-admin/app', import.meta.url).pathname,
  ];
  for (const candidate of candidates) {
    try {
      const appMod = require(candidate);
      const base = candidate.replace(/\/app$/, '');
      const firestoreMod = require(`${base}/firestore`);
      return { ...appMod, ...firestoreMod };
    } catch {
      // try next resolution path
    }
  }
  console.error(
    'Could not load firebase-admin. Run `cd functions && npm install` (or install firebase-admin) first.'
  );
  process.exit(1);
}

const args = new Set(process.argv.slice(2));
const isCommit = args.has('--commit');
const isDryRun = !isCommit || args.has('--dry-run');

if (!args.has('--dry-run') && !args.has('--commit')) {
  console.log('No mode flag provided — defaulting to --dry-run (pass --commit to write changes).');
}

const DEFAULT_DATABASE_ID = 'ai-studio-schoolstage-158fd4d8-4457-40b1-88e3-32262dd92308';
const DATABASE_ID = process.env.FIRESTORE_DATABASE_ID || DEFAULT_DATABASE_ID;
const BATCH_LIMIT = 400;

function normalizeSearchToken(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .trim()
    .toLowerCase()
    .normalize('NFD')
    .replace(/[\u0300-\u036f]/g, '');
}

function extractSubWords(raw) {
  if (!raw || typeof raw !== 'string') return [];
  const normalized = normalizeSearchToken(raw);
  if (!normalized) return [];

  const words = new Set();
  const cleanedFull = normalized.replace(/[^a-z0-9_-]/g, '');
  if (cleanedFull) words.add(cleanedFull);

  for (const part of normalized.split(/[\s\-_.@,+/]+/)) {
    const clean = part.replace(/[^a-z0-9]/g, '');
    if (clean) words.add(clean);
  }

  const camelSplit = raw
    .replace(/([a-z])([A-Z])/g, '$1 $2')
    .replace(/([a-zA-Z])([0-9])/g, '$1 $2')
    .replace(/([0-9])([a-zA-Z])/g, '$1 $2');
  for (const ct of normalizeSearchToken(camelSplit).split(/[\s\-_.@,+/]+/)) {
    const clean = ct.replace(/[^a-z0-9]/g, '');
    if (clean) words.add(clean);
  }

  return Array.from(words);
}

function buildSearchKeywords(firstName, surname, username) {
  const rawFirst = typeof firstName === 'string' ? firstName : '';
  const rawSurname = typeof surname === 'string' ? surname : '';
  const rawUsername = typeof username === 'string' ? username.trim().replace(/^@+/, '') : '';

  const normFirst = normalizeSearchToken(rawFirst);
  const normSurname = normalizeSearchToken(rawSurname);
  const normFullName = [normFirst, normSurname].filter(Boolean).join(' ').trim();
  const normReversedName = [normSurname, normFirst].filter(Boolean).join(' ').trim();

  const primaryWords = new Set();
  const secondaryWords = new Set();

  const addPrimaryWords = (raw) => {
    const norm = normalizeSearchToken(raw);
    if (!norm) return;
    for (const part of norm.split(/[\s\-_.@,+/]+/)) {
      const clean = part.replace(/[^a-z0-9]/g, '');
      if (clean) primaryWords.add(clean);
    }
  };

  addPrimaryWords(rawFirst);
  addPrimaryWords(rawSurname);
  addPrimaryWords(rawUsername);

  for (const w of extractSubWords(rawFirst)) {
    if (!primaryWords.has(w)) secondaryWords.add(w);
  }
  for (const w of extractSubWords(rawSurname)) {
    if (!primaryWords.has(w)) secondaryWords.add(w);
  }
  for (const w of extractSubWords(rawUsername)) {
    if (!primaryWords.has(w)) secondaryWords.add(w);
  }

  const prefixes = new Set();
  const addPrefixes = (word) => {
    if (!word) return;
    const maxLen = Math.min(word.length, 20);
    for (let i = 1; i <= maxLen; i++) {
      prefixes.add(word.slice(0, i));
    }
  };

  primaryWords.forEach(addPrefixes);
  secondaryWords.forEach(addPrefixes);

  if (normFullName && normFullName.includes(' ')) {
    const cleanFull = normFullName.replace(/[^a-z0-9_ -]/g, '');
    const maxFullLen = Math.min(cleanFull.length, 20);
    for (let i = 1; i <= maxFullLen; i++) {
      prefixes.add(cleanFull.slice(0, i));
    }
  }

  if (normReversedName && normReversedName.includes(' ')) {
    const cleanRev = normReversedName.replace(/[^a-z0-9_ -]/g, '');
    const maxRevLen = Math.min(cleanRev.length, 20);
    for (let i = 1; i <= maxRevLen; i++) {
      prefixes.add(cleanRev.slice(0, i));
    }
  }

  return Array.from(prefixes).slice(0, 350);
}

function resolveNameParts(data) {
  const explicitFirst = typeof data.firstName === 'string' ? data.firstName.trim() : '';
  const explicitSurname =
    typeof (data.surname ?? data.lastName) === 'string'
      ? String(data.surname ?? data.lastName).trim()
      : '';
  if (explicitFirst || explicitSurname) {
    return { firstName: explicitFirst, surname: explicitSurname };
  }
  const full = String(data.fullName || data.name || data.displayName || '').trim();
  if (!full) return { firstName: '', surname: '' };
  const parts = full.split(/\s+/).filter(Boolean);
  return {
    firstName: parts[0] || '',
    surname: parts.length > 1 ? parts.slice(1).join(' ') : '',
  };
}

function arraysEqual(a, b) {
  if (!Array.isArray(a) || !Array.isArray(b)) return false;
  if (a.length !== b.length) return false;
  return a.every((v, idx) => v === b[idx]);
}

async function main() {
  const { initializeApp, getApps, getFirestore, FieldValue } = loadFirebaseAdmin();
  const app = getApps().length ? getApps()[0] : initializeApp();
  const db =
    DATABASE_ID && DATABASE_ID !== '(default)'
      ? getFirestore(app, DATABASE_ID)
      : getFirestore(app);

  console.log(`Database: ${DATABASE_ID}`);
  console.log(`Mode: ${isDryRun ? 'DRY RUN (no writes)' : 'COMMIT (writing updates)'}`);

  const snap = await db.collection('users').get();
  const total = snap.docs.length;
  let toUpdate = 0;
  let skipped = 0;
  let batch = db.batch();
  let batchCount = 0;

  for (const docSnap of snap.docs) {
    const data = docSnap.data() || {};
    const { firstName, surname } = resolveNameParts(data);
    const username = String(data.username || data.handle || docSnap.id.slice(0, 8)).trim();
    const newKeywords = buildSearchKeywords(firstName, surname, username);
    const existingKeywords = Array.isArray(data.searchKeywords) ? data.searchKeywords : [];

    if (arraysEqual(existingKeywords, newKeywords)) {
      skipped++;
      continue;
    }

    toUpdate++;
    if (isDryRun) {
      if (toUpdate <= 10) {
        console.log(
          `[dry-run] Would update users/${docSnap.id} (${firstName} ${surname} / @${username}): ${existingKeywords.length} -> ${newKeywords.length} keywords`
        );
      }
      continue;
    }

    batch.update(docSnap.ref, {
      searchKeywords: newKeywords,
      updatedAt: FieldValue.serverTimestamp(),
    });
    batchCount++;

    if (batchCount >= BATCH_LIMIT) {
      await batch.commit();
      batch = db.batch();
      batchCount = 0;
    }
  }

  if (!isDryRun && batchCount > 0) {
    await batch.commit();
  }

  console.log(
    `Done. Total: ${total}, ${isDryRun ? 'Would update' : 'Updated'}: ${toUpdate}, Already up to date: ${skipped}.`
  );
}

main().catch((err) => {
  console.error('Backfill failed:', err);
  process.exit(1);
});
