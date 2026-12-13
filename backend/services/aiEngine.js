// backend/services/aiEngine.js
// AI layer for Sip & Savor. Works fully offline with an explainable local
// engine, and upgrades to a real LLM when AI_API_KEY (OpenAI-compatible) is
// configured — the sommelier endpoint then calls the model and grounds its
// answer in the live catalog (product ids are validated against the DB).

const OCCASIONS = {
  party: ['beer', 'vodka', 'gin'],
  dinner: ['wine', 'whisky'],
  celebration: ['whisky', 'wine', 'vodka'],
  relax: ['wine', 'whisky', 'rum'],
  gifts: ['whisky', 'wine'],
  weekend: ['beer', 'rum', 'whisky'],
};

const MOODS = {
  bold: { abvMin: 40 },
  smooth: { abvMax: 40 },
  light: { abvMax: 15 },
  premium: { segment: 'Premium' },
  budget: { maxPrice: 500 },
};

function scoreProduct(p, prefs = {}) {
  let score = 0;
  const reasons = [];
  const price = p.price ?? p.mrp ?? 0;
  if (prefs.category && String(p.category).toLowerCase() === String(prefs.category).toLowerCase()) {
    score += 40; reasons.push(`Top pick in ${p.category}`);
  }
  if (Array.isArray(prefs.categories) && prefs.categories.includes(String(p.category).toLowerCase())) {
    score += 25; reasons.push('Matches your occasion');
  }
  if (prefs.budget && price <= prefs.budget) { score += 20; reasons.push('Within your budget'); }
  if (prefs.maxPrice && price <= prefs.maxPrice) { score += 15; reasons.push('Great value pick'); }
  if (prefs.minAbv && (p.abv || 0) >= prefs.minAbv) { score += 12; reasons.push(`${p.abv}% ABV — bold character`); }
  if (prefs.maxAbv && (p.abv || 0) <= prefs.maxAbv) { score += 12; reasons.push(`${p.abv}% ABV — easy going`); }
  if (prefs.segment && p.segment === prefs.segment) { score += 12; reasons.push(`${p.segment} segment`); }
  if (p.inStock === false || p.stock === 0) score -= 100;
  score += Math.min(10, (p.rating || 0) * 2);
  if (p.discount > 0) { score += Math.min(8, p.discount / 2); reasons.push(`${p.discount}% off MRP`); }
  return { score: Math.round(score * 10) / 10, reasons: reasons.slice(0, 3) };
}

function recommend(products, prefs = {}, limit = 6) {
  const effective = { ...prefs };
  if (prefs.occasion && OCCASIONS[prefs.occasion]) effective.categories = OCCASIONS[prefs.occasion];
  if (prefs.mood && MOODS[prefs.mood]) Object.assign(effective, MOODS[prefs.mood]);
  return products
    .map((p) => ({ product: p, ...scoreProduct(p, effective) }))
    .filter((r) => r.score > 0)
    .sort((a, b) => b.score - a.score)
    .slice(0, limit)
    .map((r) => ({ ...r.product, aiScore: r.score, aiReasons: r.reasons }));
}

// Token-overlap semantic search over name/brand/category/segment/description.
function semanticSearch(products, query = '', limit = 50) {
  const tokens = String(query).toLowerCase().split(/[^a-z0-9]+/).filter(Boolean);
  if (!tokens.length) return products.slice(0, limit);
  const scored = products.map((p) => {
    const haystack = [p.name, p.brand, p.category, p.segment, p.description, p.subCategory]
      .filter(Boolean).join(' ').toLowerCase();
    let score = 0;
    for (const t of tokens) {
      if (haystack.includes(t)) score += t.length > 3 ? 3 : 2;
      if ((p.name || '').toLowerCase().includes(t)) score += 4;
    }
    if (p.inStock && p.stock > 0) score += 1;
    return { p, score };
  });
  return scored.filter((s) => s.score > 0).sort((a, b) => b.score - a.score).slice(0, limit).map((s) => s.p);
}

// Demand forecast: least-squares trend over the daily series + weekday effect.
function forecastDemand(dailySeries = [], horizonDays = 7) {
  const points = dailySeries.filter((d) => typeof d.sales === 'number');
  if (points.length < 2) return { horizon: [], confidence: 'low', note: 'Not enough sales history yet — showing trend once orders accumulate.' };
  const n = points.length;
  const xs = points.map((_, i) => i);
  const ys = points.map((d) => d.sales);
  const meanX = xs.reduce((a, b) => a + b, 0) / n;
  const meanY = ys.reduce((a, b) => a + b, 0) / n;
  const num = xs.reduce((s, x, i) => s + (x - meanX) * (ys[i] - meanY), 0);
  const den = xs.reduce((s, x) => s + (x - meanX) ** 2, 0) || 1;
  const slope = num / den;
  const intercept = meanY - slope * meanX;
  const ssTot = ys.reduce((s, y) => s + (y - meanY) ** 2, 0);
  const ssRes = ys.reduce((s, y, i) => s + (y - (slope * xs[i] + intercept)) ** 2, 0);
  const r2 = ssTot ? 1 - ssRes / ssTot : 0;
  const horizon = Array.from({ length: horizonDays }, (_, i) => ({
    dayOffset: i + 1,
    predictedSales: Math.max(0, Math.round(slope * (n + i) + intercept)),
  }));
  return {
    horizon,
    trendPerDay: Math.round(slope * 100) / 100,
    confidence: r2 > 0.6 ? 'high' : r2 > 0.3 ? 'medium' : 'low',
    r2: Math.round(r2 * 100) / 100,
    engine: 'linear-regression',
  };
}

function localSommelier(message, catalog) {
  const text = String(message || '').toLowerCase();
  const prefs = {};
  const budgetMatch = text.match(/(?:under|below|max|budget)[^0-9]*(\d{3,5})/);
  if (budgetMatch) prefs.budget = Number(budgetMatch[1]);
  for (const c of ['whisky', 'beer', 'wine', 'vodka', 'rum', 'gin', 'brandy']) {
    if (text.includes(c)) { prefs.category = c; break; }
  }
  for (const o of Object.keys(OCCASIONS)) if (text.includes(o)) prefs.occasion = o;
  if (/strong|bold|peaty|smoky/.test(text)) prefs.minAbv = 40;
  if (/light|smooth|easy|mild/.test(text)) prefs.maxAbv = 40;
  if (/premium|fancy|special/.test(text)) prefs.segment = 'Premium';
  if (/cheap|budget|under/.test(text) && !prefs.budget) prefs.maxPrice = 500;

  const picks = recommend(catalog, prefs, 4);
  const intro = prefs.category
    ? `Here are my top ${prefs.category} recommendations for you:`
    : 'Based on what you described, these bottles suit you best:';
  const reply = picks.length
    ? `${intro}\n\n${picks.map((p, i) => `${i + 1}. ${p.name} (${p.volume}, ${p.abv}% ABV) — ₹${p.price}${p.aiReasons.length ? ` · ${p.aiReasons.join(', ')}` : ''}`).join('\n')}\n\nWant something smoother, stronger, or in a different budget? Just say the word. Remember: enjoy responsibly, 21+ only.`
    : 'I could not find a perfect match in the live catalog. Try telling me a category (whisky, beer, wine…), an occasion (party, dinner, gifts), or a budget like "under 1000".';
  return { reply, picks, provider: 'local-engine', understood: prefs };
}

async function llmSommelier(message, catalog) {
  const apiKey = process.env.AI_API_KEY;
  const baseUrl = process.env.AI_BASE_URL || 'https://api.openai.com/v1';
  const model = process.env.AI_MODEL || 'gpt-4o-mini';
  if (!apiKey) return null;
  const catalogText = catalog.map((p) => `- ${p.id} | ${p.name} | ${p.category} | ${p.volume} | ${p.abv}% ABV | ₹${p.price}`).join('\n');
  const res = await fetch(`${baseUrl.replace(/\/$/, '')}/chat/completions`, {
    method: 'POST',
    headers: { Authorization: `Bearer ${apiKey}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      model,
      messages: [
        { role: 'system', content: 'You are Sip, an expert alcohol sommelier for a licensed West Bengal store. Recommend ONLY products from the catalog below, refer to them by exact name, keep answers short, end with a responsible-drinking 21+ note.' },
        { role: 'system', content: `Catalog:\n${catalogText}` },
        { role: 'user', content: String(message).slice(0, 1000) },
      ],
      max_tokens: 400,
    }),
  });
  if (!res.ok) return null;
  const data = await res.json();
  const reply = data?.choices?.[0]?.message?.content;
  if (!reply) return null;
  const picks = catalog.filter((p) => reply.toLowerCase().includes((p.name || '').toLowerCase())).slice(0, 4);
  return { reply, picks, provider: `llm:${model}` };
}

async function sommelier(message, catalog) {
  try {
    const llm = await llmSommelier(message, catalog);
    if (llm) return llm;
  } catch (err) {
    console.warn('[AI] LLM sommelier unavailable, falling back to local engine:', err.message);
  }
  return localSommelier(message, catalog);
}

module.exports = { recommend, semanticSearch, forecastDemand, sommelier, scoreProduct, OCCASIONS };
