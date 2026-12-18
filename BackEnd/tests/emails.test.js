const { test } = require('node:test');
const assert = require('node:assert/strict');
const {
  isValidEmail,
  normalizeEmail,
  parseCategory,
  sanitizeLabel,
  escapeLikePattern,
} = require('../utils/emailValidation');

test('isValidEmail accepts normal addresses and rejects malformed ones', () => {
  assert.equal(isValidEmail('office@rmkec.ac.in'), true);
  assert.equal(isValidEmail('  user.name+tag@example.com  '), true);
  assert.equal(isValidEmail('not-an-email'), false);
  assert.equal(isValidEmail('missing@domain'), false);
  assert.equal(isValidEmail('two@@example.com'), false);
  assert.equal(isValidEmail(''), false);
  assert.equal(isValidEmail(undefined), false);
  assert.equal(normalizeEmail('  a@b.com '), 'a@b.com');
});

test('parseCategory normalizes case/whitespace and defaults when missing', () => {
  assert.equal(parseCategory('Residential'), 'residential');
  assert.equal(parseCategory(' GENERAL '), 'general');
  assert.equal(parseCategory('all'), 'all');
  assert.equal(parseCategory(undefined), 'all');
  assert.equal(parseCategory(''), 'all');
  assert.equal(parseCategory('bogus'), null);
  assert.equal(parseCategory('residential', null), 'residential');
  assert.equal(parseCategory(undefined, null), null);
});

test('sanitizeLabel trims and caps at 100 characters', () => {
  assert.equal(sanitizeLabel('  Office  '), 'Office');
  assert.equal(sanitizeLabel(null), '');
  assert.equal(sanitizeLabel('x'.repeat(150)).length, 100);
});

test('escapeLikePattern escapes LIKE wildcards', () => {
  assert.equal(escapeLikePattern('50%_off\\'), '50\\%\\_off\\\\');
  assert.equal(escapeLikePattern('plain'), 'plain');
});
