const { test } = require('node:test');
const assert = require('node:assert/strict');
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');
const {
  TRASH_RETENTION_DAYS,
  validateTrashType,
  daysLeftFor,
  withDaysLeft,
  unlinkPhotoFile,
} = require('../utils/trash');

const read = (rel) => fs.readFileSync(path.join(__dirname, '..', rel), 'utf8');

test('trash retention is 30 days and type validation is strict', () => {
  assert.equal(TRASH_RETENTION_DAYS, 30);
  assert.equal(validateTrashType('purchase'), 'purchase');
  assert.equal(validateTrashType('Dispatch'), 'dispatch');
  assert.equal(validateTrashType('events'), 'events');
  assert.equal(validateTrashType(' gallery '), 'gallery');
  assert.equal(validateTrashType('vendors'), 'vendors');
  assert.equal(validateTrashType('Vendors'), 'vendors');
  assert.equal(validateTrashType('dispatch1'), null);
  assert.equal(validateTrashType('counts'), null);
  assert.equal(validateTrashType(''), null);
  assert.equal(validateTrashType(undefined), null);
});

test('daysLeftFor counts down from 30 and clamps at 0', () => {
  const deleted = new Date('2026-01-01T10:00:00');
  assert.equal(daysLeftFor(deleted, new Date('2026-01-01T10:00:00')), 30);
  assert.equal(daysLeftFor(deleted, new Date('2026-01-02T10:00:00')), 29);
  assert.equal(daysLeftFor(deleted, new Date('2026-01-30T10:00:00')), 1);
  assert.equal(daysLeftFor(deleted, new Date('2026-01-31T10:00:00')), 0);
  assert.equal(daysLeftFor(deleted, new Date('2026-03-01T10:00:00')), 0);
  assert.equal(daysLeftFor(null, new Date('2026-01-01T10:00:00')), 30);

  const row = withDaysLeft({ id: 3, deleted_at: deleted }, new Date('2026-01-11T10:00:00'));
  assert.equal(row.daysLeft, 20);
  assert.equal(row.id, 3);
});

test('unlinkPhotoFile removes the file and ignores ENOENT', async () => {
  const dir = fs.mkdtempSync(path.join(os.tmpdir(), 'trash-unlink-'));
  try {
    const file = path.join(dir, 'photo.jpg');
    fs.writeFileSync(file, 'x');
    await unlinkPhotoFile('photo.jpg', dir);
    assert.equal(fs.existsSync(file), false);
    // Second unlink (already missing) resolves instead of throwing.
    await unlinkPhotoFile('photo.jpg', dir);
    await unlinkPhotoFile(null, dir);
    // Path traversal in a stored filename cannot escape the upload dir.
    fs.writeFileSync(file, 'y');
    await unlinkPhotoFile('../../photo.jpg', dir);
    assert.equal(fs.existsSync(file), false);
  } finally {
    fs.rmSync(dir, { recursive: true, force: true });
  }
});

test('migration 013 adds deleted_at + index to all five tables without deleting rows', () => {
  const sql = read('migrations/013_soft_delete_trash.sql');
  for (const table of ['purchase', 'dispatch1', 'events', 'photo_albums', 'event_photos']) {
    assert.match(sql, new RegExp(`ALTER TABLE ${table}[\\s\\S]*?ADD COLUMN deleted_at DATETIME NULL`));
    assert.match(sql, new RegExp(`ADD INDEX idx_${table}_deleted_at \\(deleted_at\\)`));
  }
  assert.doesNotMatch(sql, /^\s*(DELETE|DROP|TRUNCATE)\b/m);
});

test('migration 014 adds deleted_at + index to vendors without deleting rows', () => {
  const sql = read('migrations/014_vendors_soft_delete.sql');
  assert.match(sql, /ALTER TABLE vendors[\s\S]*?ADD COLUMN deleted_at DATETIME NULL/);
  assert.match(sql, /ADD INDEX idx_vendors_deleted_at \(deleted_at\)/);
  assert.doesNotMatch(sql, /^\s*(DELETE|DROP|TRUNCATE)\b/m);
});

test('vendors endpoints soft-delete and filter deleted rows everywhere', () => {
  const event = read('Routes/event.js');
  // Normal list, expiry alert and send-report fallback all exclude trash.
  assert.match(event, /SELECT \* FROM vendors WHERE deleted_at IS NULL/);
  assert.match(event, /FROM vendors WHERE deleted_at IS NULL/);
  assert.match(event, /vendors WHERE deleted_at IS NULL ORDER BY name ASC/);
  // Update cannot touch a deleted vendor; delete is a soft delete.
  assert.match(event, /UPDATE vendors SET name = \?.*WHERE id = \? AND deleted_at IS NULL/s);
  assert.match(event, /UPDATE vendors SET deleted_at = NOW\(\) WHERE id = \? AND deleted_at IS NULL/);
  assert.doesNotMatch(event, /DELETE FROM vendors WHERE/);

  const trash = read('utils/trash.js');
  assert.match(trash, /'vendors'/);
  assert.match(trash, /UPDATE vendors SET deleted_at = NULL WHERE id = \? AND deleted_at IS NOT NULL/);
  assert.match(trash, /DELETE FROM vendors WHERE id = \? AND deleted_at IS NOT NULL/);
  assert.match(trash, /COUNT\(\*\) AS count FROM vendors WHERE deleted_at IS NOT NULL/);
  assert.match(trash, /DELETE FROM vendors WHERE \$\{expired\}/);

  const routerSrc = read('Routes/recentlyDeleted.js');
  assert.match(routerSrc, /type === 'vendors'/);
  assert.match(routerSrc, /FROM vendors WHERE deleted_at IS NOT NULL/);
  assert.match(routerSrc, /expiryDate/);
});

test('normal delete endpoints now soft-delete instead of DELETE FROM', () => {
  const purchase = read('Routes/Purchase.js');
  assert.match(purchase, /UPDATE purchase SET deleted_at = NOW\(\)/);
  assert.doesNotMatch(purchase, /DELETE FROM purchase WHERE/);
  assert.match(purchase, /deleted_at IS NULL/); // recent-history filter

  const dispatch = read('Routes/Dispatch.js');
  assert.match(dispatch, /UPDATE dispatch1 SET deleted_at = NOW\(\)/);
  assert.doesNotMatch(dispatch, /DELETE FROM dispatch1 WHERE/);

  const event = read('Routes/event.js');
  assert.match(event, /UPDATE events SET deleted_at = NOW\(\)/);
  assert.doesNotMatch(event, /DELETE FROM events WHERE/);
  assert.match(event, /FROM events WHERE deleted_at IS NULL/);

  const photos = read('Routes/eventPhotos.js');
  assert.match(photos, /UPDATE event_photos SET deleted_at = NOW\(\)/);
  assert.match(photos, /softDeleteAlbum/);
  assert.doesNotMatch(photos, /DELETE FROM (event_photos|photo_albums)/);
});

test('reports, graphs and history filter deleted rows', () => {
  for (const rel of [
    'Routes/Monthly.js',
    'Routes/Category.js',
    'Routes/Comparison.js',
    'Routes/CategoryComparison.js',
    'Routes/ItemWise.js',
    'Routes/graph.js',
    'utils/residentialData.js',
  ]) {
    assert.match(read(rel), /deleted_at IS NULL/, rel);
  }
});

test('recentlyDeleted router exposes counts/list/restore/permanent/empty and is auth-mounted', () => {
  const routerSrc = read('Routes/recentlyDeleted.js');
  assert.match(routerSrc, /router\.get\('\/counts'/);
  assert.match(routerSrc, /router\.get\('\/:type'/);
  assert.match(routerSrc, /router\.post\('\/:type\/:id\/restore'/);
  assert.match(routerSrc, /router\.delete\('\/:type\/:id\/permanent'/);
  assert.match(routerSrc, /router\.delete\('\/:type\/empty'/);
  assert.match(routerSrc, /ORDER BY deleted_at DESC/);

  const server = read('server.js');
  assert.match(server, /app\.use\('\/recently-deleted', requireAuth, recentlyDeletedRtr\)/);
  assert.match(server, /startTrashCleanup\(\)/);
});

test('trash core reverses stock on restore and never re-adjusts on permanent delete', () => {
  const trash = read('utils/trash.js');
  // Purchase restore adds stock back; dispatch restore takes it back out.
  assert.match(trash, /UPDATE current SET quantity = quantity \+ \? WHERE item = \?/);
  assert.match(trash, /UPDATE current SET quantity = quantity - \? WHERE item = \? AND quantity >= \?/);
  // Permanent deletes only remove soft-deleted rows (no `current` updates
  // inside permanentlyDeleteTrashRecord).
  const permanentBody = trash.slice(
    trash.indexOf('async function permanentlyDeleteTrashRecord'),
    trash.indexOf('// Empty one trash section')
  );
  assert.doesNotMatch(permanentBody, /UPDATE current/);
  assert.match(permanentBody, /DELETE FROM purchase WHERE id = \? AND deleted_at IS NOT NULL/);
  // 30-day purge + daily interval.
  assert.match(trash, /deleted_at < NOW\(\) - INTERVAL 30 DAY/);
  assert.match(trash, /setInterval\(run, 24 \* 60 \* 60 \* 1000\)/);
  // Album restore matches the album's deleted_at timestamp.
  assert.match(trash, /UPDATE event_photos SET deleted_at = NULL WHERE album_id = \? AND deleted_at = \?/);
});
