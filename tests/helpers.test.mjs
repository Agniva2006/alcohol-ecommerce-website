import { test } from 'node:test';
import assert from 'node:assert/strict';
import { formatCurrency, formatNumber, isValidPhone, isValidEmail } from '../src/utils/helpers.js';

test('formatCurrency renders INR without decimals', () => {
  assert.match(formatCurrency(1450), /₹1,450/);
});

test('formatNumber uses Indian grouping', () => {
  assert.equal(formatNumber(145320), '1,45,320');
});

test('phone validation', () => {
  assert.equal(isValidPhone('9876543210'), true);
  assert.equal(isValidPhone('+91 98765 43210'), true);
  assert.equal(isValidPhone('12345'), false);
});

test('email validation', () => {
  assert.equal(isValidEmail('admin@sipandsavor.in'), true);
  assert.equal(isValidEmail('not-an-email'), false);
});
