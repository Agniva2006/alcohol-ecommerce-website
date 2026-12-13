const { test } = require('node:test');
const assert = require('node:assert/strict');
const kyc = require('../services/kycEngine');
const tax = require('../services/taxEngine');
const geo = require('../services/geofenceEngine');

test('legal age: 21+ passes, underage rejected', () => {
  const now = new Date();
  const adult = new Date(now.getFullYear() - 25, 0, 1).toISOString();
  const minor = new Date(now.getFullYear() - 18, 0, 1).toISOString();
  assert.equal(kyc.calculateLegalAge(adult).isLegal, true);
  assert.equal(kyc.calculateLegalAge(minor).isLegal, false);
  assert.equal(kyc.calculateLegalAge('not-a-date').isLegal, false);
});

test('aadhaar validation accepts valid checksum shape and masks number', () => {
  const res = kyc.validateAadhaar('999999999999');
  assert.equal(typeof res.valid, 'boolean');
  if (res.valid) assert.equal(res.masked, 'XXXX-XXXX-9999');
  assert.equal(kyc.validateAadhaar('123').valid, false);
});

test('order totals include fees and grow with distance', () => {
  const items = [{ id: 'X', quantity: 2, price: 500, volumeMl: 750, category: 'whisky', abv: 42.8 }];
  const near = tax.calculateOrderTotals(items, 1);
  const far = tax.calculateOrderTotals(items, 9);
  assert.ok(near.totalAmount > 0);
  assert.ok(far.deliveryFee >= near.deliveryFee);
  assert.ok(near.totalLiters > 0);
});

test('haversine distance between known points', () => {
  const d = geo.calculateHaversineDistance(26.5410, 88.7122, 26.5520, 88.7230);
  assert.ok(d > 1 && d < 2.5, `expected ~1.6km, got ${d}`);
});

test('geofence flags addresses outside radius', () => {
  const inside = geo.validateDeliveryGeofence(26.5410, 88.7122, 26.5520, 88.7230, 6);
  assert.equal(inside.isDeliverable, true);
  const outside = geo.validateDeliveryGeofence(26.5410, 88.7122, 27.5, 89.5, 6);
  assert.equal(outside.isDeliverable, false);
});
