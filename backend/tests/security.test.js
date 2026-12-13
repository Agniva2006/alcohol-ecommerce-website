const { test } = require('node:test');
const assert = require('node:assert/strict');
const { signToken, verifyToken, hashPassword, verifyPassword, hashValue } = require('../services/security');

test('JWT round-trips payload', () => {
  const token = signToken({ sub: 'u1', role: 'CUSTOMER' });
  const payload = verifyToken(token);
  assert.equal(payload.sub, 'u1');
  assert.equal(payload.role, 'CUSTOMER');
  assert.ok(payload.exp > Math.floor(Date.now() / 1000));
});

test('JWT rejects tampered and expired tokens', () => {
  const token = signToken({ sub: 'u1' }, -10);
  assert.equal(verifyToken(token), null);
  const good = signToken({ sub: 'u1' });
  assert.equal(verifyToken(`${good}x`), null);
  assert.equal(verifyToken('not-a-token'), null);
  assert.equal(verifyToken(''), null);
});

test('password hashing verifies correct password only', () => {
  const stored = hashPassword('Customer@123');
  assert.ok(verifyPassword('Customer@123', stored));
  assert.equal(verifyPassword('wrong-password', stored), false);
  assert.equal(verifyPassword('Customer@123', 'garbage'), false);
  assert.notEqual(hashPassword('Customer@123'), stored); // salted
});

test('hashValue is stable sha256', () => {
  assert.equal(hashValue('1234'), hashValue('1234'));
  assert.equal(hashValue('1234').length, 64);
});
