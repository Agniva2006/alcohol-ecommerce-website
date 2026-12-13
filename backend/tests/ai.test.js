const { test } = require('node:test');
const assert = require('node:assert/strict');
const ai = require('../services/aiEngine');

const catalog = [
  { id: 'A', name: 'Kingfisher Strong', category: 'beer', volume: '650ml', abv: 8, price: 170, mrp: 170, rating: 4.2, discount: 0, inStock: true, stock: 45, segment: 'Popular' },
  { id: 'B', name: 'Single Malt Whisky', category: 'whisky', volume: '750ml', abv: 43, price: 3200, mrp: 3400, rating: 4.8, discount: 6, inStock: true, stock: 9, segment: 'Premium' },
  { id: 'C', name: 'Value Whisky', category: 'whisky', volume: '750ml', abv: 42.8, price: 450, mrp: 450, rating: 3.9, discount: 0, inStock: true, stock: 45, segment: 'Popular' },
  { id: 'D', name: 'Sold Out Vodka', category: 'vodka', volume: '750ml', abv: 42.8, price: 900, mrp: 900, rating: 4.5, discount: 0, inStock: false, stock: 0, segment: 'Premium' },
];

test('recommend ranks budget whisky first when budget given', () => {
  const picks = ai.recommend(catalog, { category: 'whisky', budget: 1000 });
  assert.ok(picks.length >= 1);
  assert.equal(picks[0].id, 'C');
  assert.ok(picks[0].aiScore > 0);
});

test('recommend excludes out-of-stock items', () => {
  const picks = ai.recommend(catalog, { category: 'vodka' }, 10);
  assert.ok(!picks.some((p) => p.id === 'D'));
});

test('semantic search matches name tokens', () => {
  const results = ai.semanticSearch(catalog, 'single malt');
  assert.equal(results[0].id, 'B');
});

test('forecast extrapolates an upward trend', () => {
  const series = [100, 120, 140, 160, 180, 200, 220].map((sales) => ({ sales }));
  const f = ai.forecastDemand(series, 3);
  assert.equal(f.horizon.length, 3);
  assert.ok(f.horizon[2].predictedSales > f.horizon[0].predictedSales);
  assert.ok(f.trendPerDay > 0);
});

test('forecast handles empty history', () => {
  const f = ai.forecastDemand([], 7);
  assert.equal(f.confidence, 'low');
});

test('local sommelier understands budget + category', async () => {
  const out = await ai.sommelier('Whisky under 1000 for dinner', catalog);
  assert.equal(out.provider, 'local-engine');
  assert.ok(out.reply.toLowerCase().includes('whisky'));
  assert.ok(out.picks.some((p) => p.id === 'C'));
});
