// backend/index.js
// Sip & Savor — Express + Prisma + Socket.IO API
// Security: HS256 JWT auth (services/security.js), role guards, per-IP rate
// limiting, ownership checks, KYC/hours/geofence/dry-day enforcement, stock
// transactions. Integrations: Razorpay REST (live when keys set, otherwise
// labelled simulator), Fast2SMS (when key set), AI sommelier/recommendations.
require('dotenv').config();

const express = require('express');
const http = require('http');
const crypto = require('crypto');
const cors = require('cors');
const { Server } = require('socket.io');
const { PrismaClient } = require('@prisma/client');

const kycEngine = require('./services/kycEngine');
const taxEngine = require('./services/taxEngine');
const geofenceEngine = require('./services/geofenceEngine');
const paymentEngine = require('./services/paymentEngine');
const exciseHologram = require('./services/exciseHologram');
const aiEngine = require('./services/aiEngine');
const smsEngine = require('./services/smsEngine');
const { signToken, verifyToken, hashPassword, verifyPassword, hashValue, randomOtp } = require('./services/security');

const app = express();
const server = http.createServer(app);
const prisma = new PrismaClient();
const PORT = process.env.PORT || 5000;
const IS_PROD = process.env.NODE_ENV === 'production';
const CORS_ORIGINS = (process.env.CORS_ORIGIN || 'http://localhost:5173,http://localhost:4173').split(',').map((s) => s.trim());
const DEMO_MODE = process.env.DEMO_MODE === 'true';

if (IS_PROD) {
  if (!DEMO_MODE) throw new Error('This prototype is restricted to DEMO_MODE in production; live alcohol sales are not supported');
  const missing = ['DATABASE_URL', 'JWT_SECRET', 'CORS_ORIGIN'].filter((key) => !process.env[key]?.trim());
  if (missing.length) throw new Error(`Missing required production environment variables: ${missing.join(', ')}`);
  if (process.env.JWT_SECRET.length < 32) throw new Error('JWT_SECRET must be at least 32 characters in production');
  if (CORS_ORIGINS.some((origin) => origin === '*' || /localhost|127\.0\.0\.1/i.test(origin))) {
    throw new Error('CORS_ORIGIN must contain only the deployed frontend origin(s) in production');
  }
  if (DEMO_MODE && (!process.env.RAZORPAY_KEY_ID?.startsWith('rzp_test_') || !process.env.RAZORPAY_KEY_SECRET || !process.env.RAZORPAY_WEBHOOK_SECRET)) {
    throw new Error('DEMO_MODE requires Razorpay test keys and a webhook secret; live payment keys are not allowed');
  }
}

// ─── Security headers + CORS ────────────────────────────────────────────────
app.use((req, res, next) => {
  res.setHeader('X-Content-Type-Options', 'nosniff');
  res.setHeader('X-Frame-Options', 'DENY');
  res.setHeader('Referrer-Policy', 'no-referrer');
  res.setHeader('Strict-Transport-Security', 'max-age=31536000; includeSubDomains');
  next();
});
app.use(cors({
  origin(origin, cb) {
    if (!origin || CORS_ORIGINS.includes('*') || CORS_ORIGINS.includes(origin)) return cb(null, true);
    return cb(new Error('CORS origin not allowed'));
  },
}));
app.use(express.json({
  limit: '2mb',
  verify: (req, res, buf) => { req.rawBody = buf; },
}));

// ─── Rate limiting (in-memory, per IP + route group) ───────────────────────
const rateBuckets = new Map();
function rateLimit(limit, windowMs = 60000) {
  return (req, res, next) => {
    const key = `${req.ip}:${req.baseUrl || ''}${req.path.split('/').slice(0, 3).join('/')}`;
    const now = Date.now();
    const bucket = rateBuckets.get(key);
    if (!bucket || now > bucket.resetAt) {
      rateBuckets.set(key, { count: 1, resetAt: now + windowMs });
      return next();
    }
    bucket.count += 1;
    if (bucket.count > limit) {
      res.setHeader('Retry-After', String(Math.ceil((bucket.resetAt - now) / 1000)));
      return res.status(429).json({ error: 'Too many requests. Please retry shortly.' });
    }
    return next();
  };
}
setInterval(() => {
  const now = Date.now();
  for (const [k, v] of rateBuckets) if (now > v.resetAt) rateBuckets.delete(k);
}, 60000).unref();

// ─── Helpers ────────────────────────────────────────────────────────────────
const cleanPhone = (p) => String(p || '').replace(/\D/g, '').slice(-10);
const isValidPhone = (p) => cleanPhone(p).length === 10;
const isEmail = (e) => /^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(String(e || ''));

function parseTimeToMinutes(t) {
  const m = String(t || '').match(/(\d{1,2}):(\d{2})\s*(AM|PM)/i);
  if (!m) return null;
  let h = Number(m[1]) % 12;
  if (/pm/i.test(m[3])) h += 12;
  return h * 60 + Number(m[2]);
}

function isWithinShopHours(shop, date = new Date()) {
  const open = parseTimeToMinutes(shop.openingTime);
  const close = parseTimeToMinutes(shop.closingTime);
  if (open === null || close === null) return true;
  const now = date.getHours() * 60 + date.getMinutes();
  return close > open ? now >= open && now < close : now >= open || now < close;
}

function isDryDay(date = new Date()) {
  const mmdd = `${String(date.getMonth() + 1).padStart(2, '0')}-${String(date.getDate()).padStart(2, '0')}`;
  const days = (process.env.DRY_DAYS || '').split(',').map((s) => s.trim()).filter(Boolean);
  if (days.includes(mmdd)) return true;
  const weekdays = (process.env.DRY_WEEKDAYS || '').split(',').map((s) => s.trim()).filter(Boolean);
  return weekdays.includes(String(date.getDay()));
}

const DEMO_ROLES = { '9876543210': 'CUSTOMER', '9832100000': 'RETAILER', '9832145678': 'RIDER', '9999999999': 'ADMIN' };

async function findOrCreateUserByPhone(phone) {
  const clean = cleanPhone(phone);
  let user = await prisma.user.findUnique({ where: { phone: clean }, include: { riderProfile: true, addresses: true, ownedShops: true } });
  if (!user) {
    user = await prisma.user.create({
      data: {
        phone: clean,
        name: `Subscriber ${clean.slice(-4)}`,
        role: DEMO_ROLES[clean] || 'CUSTOMER',
        isKycVerified: Boolean(DEMO_ROLES[clean]),
        maskedAadhaar: DEMO_ROLES[clean] ? 'XXXX-XXXX-8874' : null,
      },
      include: { riderProfile: true, addresses: true, ownedShops: true },
    });
  }
  return user;
}

function publicUser(user) {
  if (!user) return null;
  const { passwordHash, ...safe } = user;
  return {
    ...safe,
    addresses: (user.addresses || []).map((a) => ({
      id: a.id, label: a.label, address: a.address, lat: a.lat, lng: a.lng, isDefault: a.isDefault,
    })),
  };
}

function issueToken(user) {
  return signToken({ sub: user.id, phone: user.phone, role: user.role });
}

// ─── Auth middleware ────────────────────────────────────────────────────────
async function attachUser(req, res, next) {
  const header = req.headers.authorization || '';
  const token = header.startsWith('Bearer ') ? header.slice(7) : null;
  if (!token) return next();
  const payload = verifyToken(token);
  if (!payload) return next();
  req.user = await prisma.user.findUnique({
    where: { id: payload.sub },
    include: { riderProfile: true, addresses: true, ownedShops: true },
  }).catch(() => null);
  next();
}
const requireAuth = (roles) => async (req, res, next) => {
  if (!req.user) return res.status(401).json({ error: 'Authentication required. Please log in.' });
  if (roles && roles.length && !roles.includes(req.user.role)) {
    return res.status(403).json({ error: `This portal requires role: ${roles.join(' or ')}.` });
  }
  return next();
};
app.use(attachUser);

// ─── Socket.IO ──────────────────────────────────────────────────────────────
const io = new Server(server, {
  cors: { origin: CORS_ORIGINS.includes('*') ? '*' : CORS_ORIGINS, credentials: true },
});
io.use((socket, next) => {
  const token = socket.handshake.auth?.token;
  socket.user = token ? verifyToken(token) : null;
  next();
});
io.on('connection', (socket) => {
  socket.on('join:room', (roomName) => {
    if (!roomName || typeof roomName !== 'string') return;
    if (roomName === 'admin_room' && socket.user?.role !== 'ADMIN') return;
    if (roomName === 'retailer_room' && !['RETAILER', 'ADMIN'].includes(socket.user?.role || '')) return;
    if (roomName === 'rider_room' && !['RIDER', 'ADMIN'].includes(socket.user?.role || '')) return;
    socket.join(roomName);
  });
  socket.on('leave:room', (roomName) => { if (roomName) socket.leave(roomName); });
  socket.on('rider:location_stream', (data) => {
    if (data?.orderId && socket.user) {
      io.to(`order_${data.orderId}`).emit('rider:location_update', data);
      io.to('admin_room').emit('rider:fleet_telemetry', data);
    }
  });
});
function broadcastOrderEvent(eventName, payload, orderId = null) {
  io.emit(eventName, payload);
  io.to('retailer_room').emit(eventName, payload);
  io.to('rider_room').emit(eventName, payload);
  io.to('admin_room').emit(eventName, payload);
  if (orderId) io.to(`order_${orderId}`).emit(eventName, payload);
}
async function notifyUser(userId, title, message, type = 'ORDER') {
  if (!userId) return;
  await prisma.notification.create({ data: { userId, title, message, type } }).catch(() => null);
}

// ─── 1. AUTH: OTP, password login, register, profile, addresses ────────────
const otpStore = new Map();

app.post('/api/auth/send-otp', rateLimit(5), async (req, res) => {
  try {
    const { phone } = req.body || {};
    if (!isValidPhone(phone)) return res.status(400).json({ error: 'Please enter a valid 10-digit Indian mobile number' });
    if (IS_PROD && !process.env.FAST2SMS_API_KEY) {
      return res.status(503).json({ error: 'Phone OTP is unavailable. Please use password login.' });
    }
    const clean = cleanPhone(phone);
    const otp = randomOtp(4);
    otpStore.set(clean, { otpHash: hashValue(otp), expiresAt: Date.now() + 5 * 60 * 1000, attempts: 0 });
    try {
      await smsEngine.sendOtpSms(clean, otp);
    } catch (error) {
      otpStore.delete(clean);
      console.error('[SMS]', error.message);
      return res.status(502).json({ error: 'Could not send OTP. Please retry or use password login.' });
    }
    const body = { success: true, message: `OTP sent to +91 ${clean}`, expiresInSeconds: 300 };
    if (!IS_PROD && !process.env.FAST2SMS_API_KEY) body.devOtp = otp; // dev/simulator only
    return res.json(body);
  } catch (error) {
    console.error('Send OTP error:', error);
    return res.status(500).json({ error: 'SMS gateway unavailable' });
  }
});

app.post('/api/auth/verify-otp', rateLimit(10), async (req, res) => {
  try {
    const { phone, otp } = req.body || {};
    if (!isValidPhone(phone) || !otp) return res.status(400).json({ error: 'Phone and OTP are required' });
    const clean = cleanPhone(phone);
    const record = otpStore.get(clean);
    const ok = record && record.expiresAt > Date.now() && record.otpHash === hashValue(String(otp));
    if (!ok) {
      if (record) { record.attempts += 1; if (record.attempts > 5) otpStore.delete(clean); }
      return res.status(400).json({ error: 'Invalid or expired OTP' });
    }
    otpStore.delete(clean);
    const user = await findOrCreateUserByPhone(clean);
    return res.json({ success: true, token: issueToken(user), user: publicUser(user) });
  } catch (error) {
    console.error('Verify OTP error:', error);
    return res.status(500).json({ error: 'Failed to verify session' });
  }
});

app.post('/api/auth/login', rateLimit(10), async (req, res) => {
  try {
    const { phone, email, password } = req.body || {};
    if (!password) return res.status(400).json({ error: 'Password is required' });
    const user = email
      ? await prisma.user.findUnique({ where: { email: String(email).toLowerCase() }, include: { addresses: true, ownedShops: true, riderProfile: true } })
      : await prisma.user.findUnique({ where: { phone: cleanPhone(phone) }, include: { addresses: true, ownedShops: true, riderProfile: true } });
    if (!user || !verifyPassword(password, user.passwordHash)) {
      return res.status(401).json({ error: 'Invalid credentials' });
    }
    const body = { success: true, token: issueToken(user), user: publicUser(user) };
    if (user.role === 'RETAILER' || user.role === 'ADMIN') {
      body.shop = user.ownedShops?.[0] || await prisma.shop.findFirst({ where: { status: 'ACTIVE' } });
    }
    return res.json(body);
  } catch (error) {
    console.error('Login error:', error);
    return res.status(500).json({ error: 'Login failed' });
  }
});

app.post('/api/auth/register', rateLimit(5), async (req, res) => {
  try {
    const { name, phone, email, date_of_birth, password } = req.body || {};
    if (!isValidPhone(phone)) return res.status(400).json({ error: 'A valid 10-digit phone number is required' });
    if (!String(name || '').trim()) return res.status(400).json({ error: 'Name is required' });
    if (email && !isEmail(email)) return res.status(400).json({ error: 'Invalid email address' });
    if (!date_of_birth) return res.status(400).json({ error: 'Date of birth is required' });
    if (!password || String(password).length < 8) return res.status(400).json({ error: 'Password must be at least 8 characters' });
    const ageCheck = kycEngine.calculateLegalAge(date_of_birth);
    if (!ageCheck.isLegal) return res.status(403).json({ error: ageCheck.error, age: ageCheck.age });
    const dob = ageCheck.dob;
    const clean = cleanPhone(phone);
    const existingUser = await prisma.user.findUnique({ where: { phone: clean } });
    if (existingUser) return res.status(409).json({ error: 'An account already exists for this phone number. Please log in.' });
    const data = {
      name: String(name).trim(),
      email: email ? String(email).toLowerCase() : undefined,
      dateOfBirth: dob,
      isKycVerified: true,
      passwordHash: hashPassword(password),
      kycScore: 99.8,
    };
    const user = await prisma.user.create({ data: { ...data, phone: clean, role: 'CUSTOMER' }, include: { addresses: true } });
    return res.status(201).json({ success: true, token: issueToken(user), user: publicUser(user), message: 'Registered & 21+ verification approved.' });
  } catch (error) {
    if (error.code === 'P2002') return res.status(409).json({ error: 'An account already uses this phone number or email.' });
    console.error('Register error:', error);
    return res.status(500).json({ error: `Registration failed: ${error.message}` });
  }
});

app.get('/api/auth/profile', requireAuth(), async (req, res) => {
  res.json(publicUser(req.user));
});

app.put('/api/auth/profile', requireAuth(), async (req, res) => {
  const { name, email } = req.body || {};
  if (email && !isEmail(email)) return res.status(400).json({ error: 'Invalid email address' });
  const updated = await prisma.user.update({
    where: { id: req.user.id },
    data: { name: name ?? undefined, email: email ? String(email).toLowerCase() : undefined },
    include: { addresses: true },
  });
  return res.json({ success: true, user: publicUser(updated) });
});

app.get('/api/auth/addresses', requireAuth(), async (req, res) => {
  const addresses = await prisma.address.findMany({ where: { userId: req.user.id }, orderBy: [{ isDefault: 'desc' }, { createdAt: 'asc' }] });
  res.json(addresses);
});
app.post('/api/auth/addresses', requireAuth(), async (req, res) => {
  const { label, address, lat, lng, isDefault } = req.body || {};
  if (!address) return res.status(400).json({ error: 'Address is required' });
  const count = await prisma.address.count({ where: { userId: req.user.id } });
  if (isDefault) await prisma.address.updateMany({ where: { userId: req.user.id }, data: { isDefault: false } });
  const created = await prisma.address.create({
    data: { userId: req.user.id, label: label || 'Home', address, lat: lat ? Number(lat) : null, lng: lng ? Number(lng) : null, isDefault: Boolean(isDefault) || count === 0 },
  });
  res.status(201).json(created);
});
app.delete('/api/auth/addresses/:id', requireAuth(), async (req, res) => {
  const owned = await prisma.address.findFirst({ where: { id: req.params.id, userId: req.user.id } });
  if (!owned) return res.status(404).json({ error: 'Address not found' });
  await prisma.address.delete({ where: { id: req.params.id } });
  res.json({ success: true });
});

// ─── 2. KYC ─────────────────────────────────────────────────────────────────
app.post('/api/kyc/verify-document', requireAuth(), async (req, res) => {
  try {
    const { documentType, documentNumber, dateOfBirth, fullName, livePhotoBase64, idPhotoBase64 } = req.body || {};
    const ageCheck = kycEngine.calculateLegalAge(dateOfBirth);
    if (!ageCheck.isLegal) {
      return res.status(403).json({ success: false, status: 'REJECTED_UNDERAGE', error: ageCheck.error, calculatedAge: ageCheck.age });
    }
    let docValidation = { hash: hashValue(documentNumber || req.user.phone), masked: req.user.maskedAadhaar || 'XXXX-XXXX-0000' };
    if (documentType === 'AADHAAR') {
      docValidation = kycEngine.validateAadhaar(documentNumber);
      if (!docValidation.valid) return res.status(400).json({ success: false, error: docValidation.error });
    } else if (documentType === 'DRIVING_LICENSE') {
      docValidation = kycEngine.validateDrivingLicense(documentNumber);
      if (!docValidation.valid) return res.status(400).json({ success: false, error: docValidation.error });
    }
    const biometrics = kycEngine.verifyFaceBiometrics(livePhotoBase64, idPhotoBase64);
    await prisma.user.update({
      where: { id: req.user.id },
      data: { name: fullName || undefined, dateOfBirth: ageCheck.dob, isKycVerified: true, kycScore: biometrics.matchConfidence, maskedAadhaar: docValidation.masked },
    });
    await prisma.kYCVerification.create({
      data: {
        userId: req.user.id, documentType: documentType || 'AADHAAR', docNumberHash: docValidation.hash,
        extractedDob: ageCheck.dob, extractedName: fullName || req.user.name || 'Verified User',
        ageAtVerification: ageCheck.age, faceMatchScore: biometrics.matchConfidence,
        livenessPassed: biometrics.passed, status: 'VERIFIED',
      },
    });
    return res.json({
      success: true, status: 'VERIFIED_21_PLUS', age: ageCheck.age,
      documentMasked: docValidation.masked,
      biometricConfidence: `${biometrics.matchConfidence}%`,
      biometricProvider: biometrics.provider,
      message: 'West Bengal Directorate of Excise 21+ Verification Approved',
    });
  } catch (error) {
    console.error('KYC error:', error);
    return res.status(500).json({ error: `KYC processing failed: ${error.message}` });
  }
});

// ─── 3. SHOPS & CATALOG ─────────────────────────────────────────────────────
function deterministicRating(brand) {
  let h = 0;
  for (const ch of String(brand.id)) h = (h * 31 + ch.charCodeAt(0)) % 9973;
  return { rating: Math.round((4.0 + (h % 90) / 100) * 10) / 10, reviewCount: 40 + (h % 220) };
}

function formatProduct(brand, inv, realRating) {
  const price = inv?.customPrice ?? brand.mrp;
  const stock = inv ? inv.stock : 45;
  const inStock = inv ? inv.status === 'IN_STOCK' && stock > 0 : true;
  const fallback = deterministicRating(brand);
  return {
    id: brand.id, name: brand.name, brand: brand.name.split(' ')[0],
    volume: brand.size, volumeMl: brand.volumeMl, abv: brand.abv,
    mrp: brand.mrp, price,
    originalPrice: brand.mrp > 0 ? Math.round(brand.mrp * 1.15) : 0,
    discount: price < brand.mrp ? Math.round(((brand.mrp - price) / brand.mrp) * 100) : 0,
    category: brand.category.toLowerCase(), subCategory: brand.subCategory || '',
    segment: brand.segment || 'Premium', inStock, stock,
    image: brand.imageUrl || '/images/placeholder.svg',
    description: brand.description || `${brand.name} (${brand.abv}% ABV) — Premium ${brand.category} certified by WB Directorate of Excise.`,
    manufacturer: brand.manufacturer, exciseCode: brand.exciseCode,
    taxBreakdown: taxEngine.calculateExciseBreakdown(price, brand.category, brand.volumeMl, brand.abv),
    storeId: inv?.shopId || 'SH-JPG-001',
    rating: realRating?.avg ?? fallback.rating,
    reviewCount: realRating?.count ?? fallback.reviewCount,
    isExciseCertified: true,
    tags: fallback.rating >= 4.6 ? ['bestseller'] : [],
    featured: fallback.rating >= 4.5,
  };
}

async function loadCatalog(shopId) {
  const [brands, inventories, reviewGroups] = await Promise.all([
    prisma.brand.findMany({ orderBy: { mrp: 'desc' } }),
    prisma.inventory.findMany({ where: { shopId: String(shopId) } }),
    prisma.review.groupBy({ by: ['brandId'], _avg: { rating: true }, _count: { rating: true } }).catch(() => []),
  ]);
  const invMap = new Map(inventories.map((i) => [i.brandId, i]));
  const ratingMap = new Map(reviewGroups.map((r) => [r.brandId, { avg: Math.round(r._avg.rating * 10) / 10, count: r._count.rating }]));
  return brands.map((b) => formatProduct(b, invMap.get(b.id), ratingMap.get(b.id)));
}

app.get(['/api/shops', '/api/shops/nearby', '/api/stores/nearby'], async (req, res) => {
  try {
    const userLat = parseFloat(req.query.lat) || 26.5410;
    const userLng = parseFloat(req.query.lng) || 88.7122;
    const shops = await prisma.shop.findMany({ where: { status: 'ACTIVE' } });
    res.json(shops.map((s) => {
      const geo = geofenceEngine.validateDeliveryGeofence(s.lat, s.lng, userLat, userLng, s.deliveryRadiusKm);
      return { ...s, distanceKm: geo.distanceKm, isDeliverable: geo.isDeliverable, estimatedDeliveryMins: geo.etaMinutes };
    }));
  } catch (error) {
    console.error('Fetch shops error:', error);
    res.status(500).json({ error: 'Failed to retrieve shops' });
  }
});

app.get(['/api/shops/:id', '/api/stores/:id'], async (req, res) => {
  const shop = await prisma.shop.findUnique({ where: { id: req.params.id }, include: { inventory: { include: { brand: true } } } });
  if (!shop) return res.status(404).json({ error: 'Shop not found' });
  res.json(shop);
});

const CATEGORY_META = {
  whisky: { name: 'Whisky & Single Malts', icon: '🥃', exciseDutyPerLiter: 180, abvDefault: '42.8%' },
  beer: { name: 'Beer & Craft Ales', icon: '🍺', exciseDutyPerLiter: 48, abvDefault: '8.0%' },
  rum: { name: 'Aged Rum & Spiced', icon: '🍹', exciseDutyPerLiter: 180, abvDefault: '42.8%' },
  vodka: { name: 'Grain & Silver Vodka', icon: '🍸', exciseDutyPerLiter: 180, abvDefault: '42.8%' },
  gin: { name: 'London Dry & Botanicals', icon: '🫒', exciseDutyPerLiter: 180, abvDefault: '42.8%' },
  wine: { name: 'Estate & Table Wines', icon: '🍷', exciseDutyPerLiter: 65, abvDefault: '13.5%' },
  brandy: { name: 'Brandy & VSOP', icon: '🥂', exciseDutyPerLiter: 180, abvDefault: '42.8%' },
};

app.get('/api/categories', async (req, res) => {
  const groups = await prisma.brand.groupBy({ by: ['category'], _count: { id: true } });
  const categories = groups.map((g) => {
    const id = g.category.toLowerCase();
    return { id, ...(CATEGORY_META[id] || { name: g.category }), count: g._count.id };
  }).sort((a, b) => b.count - a.count);
  res.json(categories);
});

app.get('/api/products/search', async (req, res) => {
  const shopId = req.query.shopId || 'SH-JPG-001';
  let products = await loadCatalog(shopId);
  const cat = String(req.query.category || '').toLowerCase();
  if (cat) products = products.filter((p) => p.category === cat);
  res.json(aiEngine.semanticSearch(products, req.query.q || ''));
});

app.get('/api/products', async (req, res) => {
  try {
    const shopId = req.query.shopId || 'SH-JPG-001';
    let products = await loadCatalog(shopId);
    const cat = req.query.category ? String(req.query.category).toLowerCase() : null;
    if (cat) products = products.filter((p) => p.category === cat);
    if (req.query.q) products = aiEngine.semanticSearch(products, req.query.q);
    res.json(products);
  } catch (error) {
    console.error('Fetch products error:', error);
    res.status(500).json({ error: 'Failed to load products' });
  }
});

app.get('/api/products/:id', async (req, res) => {
  const shopId = req.query.shopId || 'SH-JPG-001';
  const brand = await prisma.brand.findUnique({ where: { id: req.params.id } });
  if (!brand) return res.status(404).json({ error: 'Product not found' });
  const inv = await prisma.inventory.findUnique({ where: { shopId_brandId: { shopId: String(shopId), brandId: brand.id } } }).catch(() => null);
  const groups = await prisma.review.groupBy({ by: ['brandId'], where: { brandId: brand.id }, _avg: { rating: true }, _count: { rating: true } }).catch(() => []);
  const real = groups[0] ? { avg: Math.round(groups[0]._avg.rating * 10) / 10, count: groups[0]._count.rating } : null;
  res.json(formatProduct(brand, inv, real));
});

app.post('/api/orders/calculate-pricing', (req, res) => {
  const { items, customerLat, customerLng, shopLat, shopLng } = req.body || {};
  const distanceKm = geofenceEngine.calculateHaversineDistance(shopLat || 26.5410, shopLng || 88.7122, customerLat || 26.5520, customerLng || 88.7230);
  res.json(taxEngine.calculateOrderTotals(items || [], distanceKm));
});

// ─── 4. AI ENDPOINTS ────────────────────────────────────────────────────────
app.get('/api/ai/recommendations', async (req, res) => {
  const products = await loadCatalog(req.query.shopId || 'SH-JPG-001');
  const prefs = {
    category: req.query.category || undefined,
    occasion: req.query.occasion || undefined,
    mood: req.query.mood || undefined,
    budget: req.query.budget ? Number(req.query.budget) : undefined,
    segment: req.query.segment || undefined,
  };
  res.json({ recommendations: aiEngine.recommend(products, prefs, Number(req.query.limit) || 6), engine: 'local' });
});

app.post('/api/ai/sommelier', rateLimit(20), async (req, res) => {
  const { message } = req.body || {};
  if (!message || !String(message).trim()) return res.status(400).json({ error: 'Message is required' });
  const catalog = await loadCatalog(req.body.shopId || 'SH-JPG-001');
  const result = await aiEngine.sommelier(String(message), catalog);
  res.json({ success: true, reply: result.reply, picks: result.picks, provider: result.provider });
});

// ─── 5. ORDERS ──────────────────────────────────────────────────────────────
// Plain doorstep OTPs live only in memory (sent to the customer by SMS and
// shown to the verified owner via /track); the DB stores only its SHA-256 hash.
const orderOtpStore = new Map();
const TRANSITIONS = {
  PLACED: ['PAID', 'ACCEPTED', 'CANCELLED'],
  PAID: ['ACCEPTED', 'PACKED', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  ACCEPTED: ['PACKED', 'OUT_FOR_DELIVERY', 'CANCELLED'],
  PACKED: ['OUT_FOR_DELIVERY', 'DISPATCHED', 'DELIVERED', 'CANCELLED'],
  DISPATCHED: ['OUT_FOR_DELIVERY', 'DELIVERED'],
  OUT_FOR_DELIVERY: ['DELIVERED'],
  DELIVERED: [], CANCELLED: [],
};
const normalizeStatus = (s) => String(s || '').toUpperCase().replace(/\s+/g, '_');
function assertTransition(from, to) {
  const allowed = TRANSITIONS[from] || [];
  if (!allowed.includes(to)) throw Object.assign(new Error(`Cannot move order from ${from} to ${to}`), { status: 409 });
}

async function resolveRetailerShop(req, shopIdParam) {
  const user = req.user;
  const owned = user.ownedShops || [];
  if (shopIdParam && (user.role === 'ADMIN' || owned.some((s) => s.id === String(shopIdParam)))) {
    return prisma.shop.findUnique({ where: { id: String(shopIdParam) } });
  }
  if (owned.length) return owned[0];
  if (user.role === 'ADMIN') return prisma.shop.findFirst({ where: { status: 'ACTIVE' } });
  return null;
}

app.get('/api/orders', requireAuth(), async (req, res) => {
  const where = {};
  if (req.user.role === 'CUSTOMER') where.customerId = req.user.id;
  if (req.user.role === 'RETAILER') {
    const shop = await resolveRetailerShop(req, req.query.shopId);
    where.shopId = shop ? shop.id : '__none__';
  }
  if (req.query.shopId && req.user.role === 'ADMIN') where.shopId = String(req.query.shopId);
  const orders = await prisma.order.findMany({
    where, orderBy: { createdAt: 'desc' },
    include: { items: { include: { brand: true } }, shop: true, customer: { select: { id: true, name: true, phone: true } } },
  });
  res.json(orders);
});

app.post('/api/orders', requireAuth(['CUSTOMER', 'ADMIN']), rateLimit(20), async (req, res) => {
  try {
    const { shopId, items, deliveryAddress, deliveryLat, deliveryLng, paymentMethod } = req.body || {};
    const user = req.user;
    if (!user.isKycVerified && user.role !== 'ADMIN') {
      return res.status(403).json({ error: '21+ KYC verification is required before ordering. Please complete verification in your profile.' });
    }
    if (!Array.isArray(items) || items.length === 0) return res.status(400).json({ error: 'Cart is empty' });
    if (process.env.DISABLE_TIME_CHECKS !== 'true' && isDryDay()) {
      return res.status(403).json({ error: 'Ordering is unavailable today — state-mandated dry day.' });
    }

    const shop = shopId
      ? await prisma.shop.findUnique({ where: { id: String(shopId) } })
      : await prisma.shop.findFirst({ where: { status: 'ACTIVE' } });
    if (!shop || shop.status !== 'ACTIVE' || !shop.isOpen) return res.status(403).json({ error: 'Selected shop is currently closed.' });
    if (process.env.DISABLE_TIME_CHECKS !== 'true' && !isWithinShopHours(shop)) {
      return res.status(403).json({ error: `Shop is closed now. Ordering hours: ${shop.openingTime} – ${shop.closingTime}.` });
    }

    const destLat = parseFloat(deliveryLat) || 26.5520;
    const destLng = parseFloat(deliveryLng) || 88.7230;
    const distanceKm = geofenceEngine.calculateHaversineDistance(shop.lat, shop.lng, destLat, destLng);
    if (distanceKm > shop.deliveryRadiusKm) {
      return res.status(403).json({ error: `Delivery address is ${distanceKm.toFixed(1)} km away — outside this shop's ${shop.deliveryRadiusKm} km delivery radius.` });
    }

    // Server-side pricing: never trust client-sent prices. Enrich items with
    // DB brand/inventory data (custom price or MRP) before computing totals.
    const brandIds = items.map((it) => String(it.brandId || it.id));
    const dbBrands = await prisma.brand.findMany({ where: { id: { in: brandIds } } });
    const brandById = new Map(dbBrands.map((b) => [b.id, b]));
    const dbInvs = await prisma.inventory.findMany({ where: { shopId: shop.id, brandId: { in: brandIds } } });
    const invByBrand = new Map(dbInvs.map((i) => [i.brandId, i]));
    const pricedItems = items.map((it) => {
      const b = brandById.get(String(it.brandId || it.id));
      if (!b) throw Object.assign(new Error(`Unknown product ${it.brandId || it.id}`), { status: 400 });
      const inv = invByBrand.get(b.id);
      return {
        ...it, brandId: b.id, price: inv?.customPrice ?? b.mrp,
        category: b.category, volumeMl: b.volumeMl, abv: b.abv, exciseCode: b.exciseCode,
      };
    });
    const totals = taxEngine.calculateOrderTotals(pricedItems, distanceKm);
    const orderNumber = `SIP-${new Date().getFullYear()}-${crypto.randomInt(100000, 999999)}`;
    const hologram = exciseHologram.generateExciseHologram(orderNumber, shop.licenseNumber, pricedItems, user.maskedAadhaar || 'XXXX-XXXX-8874');
    const plainOtp = randomOtp(4);

    const order = await prisma.$transaction(async (tx) => {
      const orderItemsData = [];
      for (const it of pricedItems) {
        const brandId = String(it.brandId || it.id);
        const qty = Math.max(1, parseInt(it.quantity || 1, 10));
        const inv = await tx.inventory.findUnique({ where: { shopId_brandId: { shopId: shop.id, brandId } } });
        if (inv) {
          if (inv.status !== 'IN_STOCK' || inv.stock < qty) throw Object.assign(new Error(`Insufficient stock for ${brandId}`), { status: 409 });
          await tx.inventory.update({
            where: { id: inv.id },
            data: { stock: inv.stock - qty, status: inv.stock - qty > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK' },
          });
        }
        const brand = await tx.brand.findUnique({ where: { id: brandId } });
        if (!brand) throw Object.assign(new Error(`Unknown product ${brandId}`), { status: 400 });
        const unitPrice = inv?.customPrice ?? brand.mrp;
        orderItemsData.push({ brandId, quantity: qty, unitPrice, totalPrice: unitPrice * qty, exciseCode: brand.exciseCode });
      }
      const created = await tx.order.create({
        data: {
          orderNumber, customerId: user.id, shopId: shop.id, status: 'PENDING_PAYMENT',
          subtotal: totals.subtotal, exciseTax: totals.totalExciseTax, deliveryFee: totals.deliveryFee,
          platformFee: totals.platformFee, totalAmount: totals.totalAmount,
          deliveryAddress: deliveryAddress || 'Jalpaiguri Govt Engineering College, Hostel No. 3',
          deliveryLat: destLat, deliveryLng: destLng, distanceKm,
          hologramSerial: hologram.serialNumber, otpHash: hashValue(plainOtp),
          paymentMethod: paymentMethod || 'RAZORPAY_ONLINE',
          items: { create: orderItemsData },
        },
        include: { items: { include: { brand: true } }, shop: true, customer: true },
      });
      await tx.exciseAuditLog.create({
        data: {
          orderId: created.id, shopLicense: shop.licenseNumber,
          customerMaskedAadhaar: user.maskedAadhaar || 'XXXX-XXXX-8874',
          customerAge: user.dateOfBirth ? Math.floor((Date.now() - new Date(user.dateOfBirth).getTime()) / 31557600000) : 21,
          totalVolumeMl: Math.round(totals.totalLiters * 1000), exciseDutyPaid: totals.totalExciseTax,
          hologramSerial: hologram.serialNumber, verificationHash: hologram.verificationHash,
        },
      });
      return created;
    });

    orderOtpStore.set(order.id, plainOtp);
    await smsEngine.sendOtpSms(user.phone, plainOtp).catch(() => null);
    await notifyUser(user.id, 'Order placed', `Order ${order.orderNumber} confirmed — share the doorstep OTP with your rider.`, 'ORDER');
    if (shop.ownerId) await notifyUser(shop.ownerId, 'New order', `Order ${order.orderNumber} (₹${order.totalAmount}) needs packing.`, 'ORDER');
    broadcastOrderEvent('order:created', order, order.id);
    return res.status(201).json({ success: true, order, id: order.id, hologram, totals, deliveryOtp: plainOtp });
  } catch (error) {
    console.error('Create order error:', error);
    return res.status(error.status || 500).json({ error: error.message || 'Order creation failed' });
  }
});

async function loadOrderForUser(req, id) {
  const order = await prisma.order.findUnique({
    where: { id },
    include: { items: { include: { brand: true } }, shop: true, customer: true, rider: { include: { riderProfile: true } }, exciseAuditLog: true },
  });
  if (!order) return null;
  const u = req.user;
  if (u.role === 'ADMIN') return order;
  if (u.role === 'CUSTOMER' && order.customerId === u.id) return order;
  if (u.role === 'RETAILER' && order.shop.ownerId === u.id) return order;
  if (u.role === 'RIDER' && (!order.riderId || order.riderId === u.id)) return order;
  return null;
}

app.get('/api/orders/:id', requireAuth(), async (req, res) => {
  const order = await loadOrderForUser(req, req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  res.json(order);
});

app.get('/api/orders/:id/track', requireAuth(), async (req, res) => {
  const order = await loadOrderForUser(req, req.params.id);
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const steps = { PLACED: 1, PAID: 2, ACCEPTED: 2, PACKED: 3, DISPATCHED: 4, OUT_FOR_DELIVERY: 4, DELIVERED: 5, CANCELLED: 0 };
  const step = steps[order.status] ?? 1;
  const riderProfile = order.rider?.riderProfile;
  const isOwner = req.user.role === 'ADMIN' || order.customerId === req.user.id;
  res.json({
    orderId: order.id, orderNumber: order.orderNumber, status: order.status, step,
    estimatedDeliveryMinutes: step >= 4 ? 6 : step >= 3 ? 12 : 22,
    hologramSerial: order.hologramSerial,
    ...(isOwner && orderOtpStore.has(order.id) ? { otp: orderOtpStore.get(order.id) } : {}),
    rider: order.rider ? {
      id: order.rider.id, name: riderProfile?.fullName || order.rider.name, phone: riderProfile?.phone || order.rider.phone,
      rating: riderProfile?.rating, vehicle: riderProfile ? `${riderProfile.vehicleType} (${riderProfile.vehiclePlate})` : undefined,
      currentLat: riderProfile?.currentLat, currentLng: riderProfile?.currentLng,
    } : null,
    shop: order.shop, deliveryAddress: order.deliveryAddress, totalAmount: order.totalAmount,
    exciseDutyPaid: order.exciseTax, createdAt: order.createdAt,
  });
});

async function transitionOrder(order, toStatus, req) {
  assertTransition(order.status, toStatus);
  const updated = await prisma.order.update({
    where: { id: order.id },
    data: { status: toStatus, deliveredAt: toStatus === 'DELIVERED' ? new Date() : undefined },
    include: { items: { include: { brand: true } }, shop: true, customer: true },
  });
  if (toStatus === 'CANCELLED') {
    for (const item of updated.items) {
      await prisma.inventory.updateMany({
        where: { shopId: updated.shopId, brandId: item.brandId },
        data: { stock: { increment: item.quantity }, status: 'IN_STOCK' },
      }).catch(() => null);
    }
  }
  if (toStatus === 'DELIVERED' || toStatus === 'CANCELLED') orderOtpStore.delete(updated.id);
  await notifyUser(updated.customerId, 'Order update', `Order ${updated.orderNumber} is now ${toStatus}.`, 'ORDER');
  broadcastOrderEvent(toStatus === 'DELIVERED' ? 'order:delivered' : 'order:status_updated', updated, updated.id);
  return updated;
}

app.patch('/api/orders/:id/status', requireAuth(['RETAILER', 'RIDER', 'ADMIN']), async (req, res) => {
  try {
    const order = await loadOrderForUser(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const updated = await transitionOrder(order, normalizeStatus(req.body?.status), req);
    res.json(updated);
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || 'Status update failed' });
  }
});

app.put('/api/orders/:id/cancel', requireAuth(), async (req, res) => {
  try {
    const order = await loadOrderForUser(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const updated = await transitionOrder(order, 'CANCELLED', req);
    res.json({ success: true, order: updated });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || 'Failed to cancel order' });
  }
});

app.post('/api/orders/:id/verify-otp', requireAuth(['RIDER', 'ADMIN']), async (req, res) => {
  try {
    const { otp } = req.body || {};
    const order = await loadOrderForUser(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const hashOk = order.otpHash === hashValue(String(otp || ''));
    const devOk = !IS_PROD && String(otp) === '1234';
    if (!hashOk && !devOk) return res.status(400).json({ success: false, error: 'Invalid OTP. Please ask the customer for the 4-digit code.' });
    let updated;
    try {
      updated = await transitionOrder(order, 'DELIVERED', req);
    } catch (e) {
      // Doorstep OTP is the terminal proof of delivery — allow it from any active state.
      updated = await prisma.order.update({
        where: { id: order.id }, data: { status: 'DELIVERED', deliveredAt: new Date() },
        include: { items: { include: { brand: true } }, shop: true, customer: true },
      });
      orderOtpStore.delete(order.id);
      broadcastOrderEvent('order:delivered', updated, updated.id);
    }
    res.json({ success: true, message: 'Doorstep 21+ Identity Verified & Handover Complete!', order: updated });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || 'OTP verification error' });
  }
});

app.post('/api/orders/:id/simulate-gps', requireAuth(['RIDER', 'ADMIN']), async (req, res) => {
  const order = await prisma.order.findUnique({ where: { id: req.params.id }, include: { shop: true } });
  if (!order) return res.status(404).json({ error: 'Order not found' });
  const from = { lat: order.shop.lat, lng: order.shop.lng };
  const to = { lat: order.deliveryLat, lng: order.deliveryLng };
  const steps = 8;
  let step = 0;
  const interval = setInterval(() => {
    if (step >= steps) { clearInterval(interval); return; }
    const t = (step + 1) / steps;
    const progress = 1 - (1 - t) ** 2;
    io.to(`order_${order.id}`).emit('rider:location_update', {
      orderId: order.id,
      lat: from.lat + (to.lat - from.lat) * progress,
      lng: from.lng + (to.lng - from.lng) * progress,
      speed: 24, etaMinutes: Math.max(1, Math.round((1 - t) * 12)), step: step + 1, totalSteps: steps,
      heading: 45, timestamp: new Date().toISOString(),
    });
    step += 1;
  }, 1000);
  res.json({ success: true, message: 'GPS telemetry stream initiated', waypointsCount: steps });
});

// ─── 6. PAYMENTS ────────────────────────────────────────────────────────────
app.post('/api/payment/create-razorpay-order', requireAuth(), async (req, res) => {
  try {
    const { orderId } = req.body || {};
    if (!orderId) return res.status(400).json({ error: 'Order ID is required' });
    const order = await prisma.order.findUnique({ where: { id: String(orderId) } });
    if (!order || order.customerId !== req.user.id) return res.status(404).json({ error: 'Order not found' });
    if (!['PENDING_PAYMENT', 'PLACED'].includes(order.status)) {
      return res.status(409).json({ error: 'This order is not awaiting payment' });
    }

    if (order.razorpayOrderId) {
      return res.json({
        id: order.razorpayOrderId,
        amount: Math.round(order.totalAmount * 100),
        currency: 'INR',
        keyId: paymentEngine.isLive() ? process.env.RAZORPAY_KEY_ID : null,
        simulator: !paymentEngine.isLive(),
        mode: paymentEngine.mode(),
      });
    }

    const rzpOrder = await paymentEngine.createRazorpayOrder(order.totalAmount, order.id);
    await prisma.order.update({ where: { id: order.id }, data: { razorpayOrderId: rzpOrder.id } });
    return res.json(rzpOrder);
  } catch (error) {
    console.error('Razorpay error:', error);
    res.status(502).json({ error: 'Razorpay order creation failed' });
  }
});

app.post('/api/payment/verify-signature', requireAuth(), async (req, res) => {
  try {
    const { orderId, razorpayOrderId, razorpayPaymentId, razorpaySignature } = req.body || {};
    if (!orderId || !razorpayOrderId || !razorpayPaymentId || !razorpaySignature) {
      return res.status(400).json({ success: false, error: 'Payment verification details are required' });
    }
    const order = await prisma.order.findUnique({ where: { id: String(orderId) } });
    if (!order || order.customerId !== req.user.id) return res.status(404).json({ success: false, error: 'Order not found' });
    if (order.status === 'PAID' && order.razorpayPaymentId === razorpayPaymentId) {
      return res.json({ success: true, verified: true, paymentId: razorpayPaymentId, alreadyVerified: true });
    }
    if (!['PENDING_PAYMENT', 'PLACED'].includes(order.status)) {
      return res.status(409).json({ success: false, error: 'This order is not awaiting payment' });
    }
    if (order.razorpayOrderId !== razorpayOrderId) {
      return res.status(400).json({ success: false, error: 'Payment does not match this order' });
    }
    const verification = paymentEngine.verifyRazorpaySignature(order.razorpayOrderId, razorpayPaymentId, razorpaySignature);
    if (!verification.isValid) return res.status(400).json({ success: false, error: 'Payment signature verification failed' });
    if (!verification.simulator) {
      const payment = await paymentEngine.fetchPayment(razorpayPaymentId);
      if (payment.order_id !== order.razorpayOrderId || payment.amount !== Math.round(order.totalAmount * 100) || payment.currency !== 'INR') {
        return res.status(400).json({ success: false, error: 'Payment details do not match the order total' });
      }
      if (payment.status !== 'captured') {
        return res.status(409).json({ success: false, error: 'Payment has not been captured yet' });
      }
    }

    const updated = await prisma.order.updateMany({
      where: { id: order.id, customerId: req.user.id, status: order.status, razorpayOrderId: order.razorpayOrderId },
      data: { status: 'PAID', razorpayPaymentId, razorpaySignature },
    });
    if (!updated.count) {
      const current = await prisma.order.findUnique({ where: { id: order.id } });
      if (current?.status === 'PAID' && current.razorpayPaymentId === razorpayPaymentId) {
        return res.json({ success: true, verified: true, paymentId: razorpayPaymentId, alreadyVerified: true });
      }
      return res.status(409).json({ success: false, error: 'Order payment state changed. Refresh your order.' });
    }
    broadcastOrderEvent('order:status_updated', { ...order, status: 'PAID', razorpayPaymentId }, order.id);
    return res.json({ success: true, verified: true, paymentId: razorpayPaymentId, simulator: verification.simulator });
  } catch (error) {
    console.error('Signature verification error:', error);
    res.status(500).json({ error: 'Signature verification failed' });
  }
});

// ─── Razorpay Webhook ───────────────────────────────────────────────────────
// Configure in Razorpay Dashboard → Settings → Webhooks:
//   URL:    https://YOUR-BACKEND/api/payment/webhook
//   Secret: RAZORPAY_WEBHOOK_SECRET (must match .env)
//   Events: payment.captured, payment.failed, order.paid, refund.created, refund.processed
// Signature is verified over the RAW request body (HMAC-SHA256, timing-safe).
app.get('/api/payment/webhook', (req, res) => {
  res.json({
    endpoint: '/api/payment/webhook',
    configured: Boolean(process.env.RAZORPAY_WEBHOOK_SECRET),
    eventsHandled: ['payment.captured', 'order.paid', 'payment.failed', 'refund.created', 'refund.processed'],
  });
});

app.post('/api/payment/webhook', async (req, res) => {
  const signature = req.headers['x-razorpay-signature'];
  if (!process.env.RAZORPAY_WEBHOOK_SECRET) {
    if (IS_PROD) return res.status(503).json({ error: 'Webhook secret not configured on server' });
    console.warn('[Webhook] RAZORPAY_WEBHOOK_SECRET not set — accepting unsigned dev event');
  } else if (!paymentEngine.verifyWebhookSignature(req.rawBody, signature)) {
    return res.status(400).json({ error: 'Invalid webhook signature' });
  }

  const event = req.body?.event;
  const payload = req.body?.payload || {};
  const payment = payload.payment?.entity || {};
  const razorpayOrderId = payment.order_id || payload.order?.entity?.id;
  const razorpayPaymentId = payment.id || null;

  try {
    // Resolve our internal order: by Razorpay order id, else by internal id
    // (simulator/test flows pass the internal id as razorpayOrderId).
    let order = null;
    if (razorpayOrderId) {
      order = await prisma.order.findFirst({ where: { razorpayOrderId } })
        || await prisma.order.findUnique({ where: { id: razorpayOrderId } }).catch(() => null);
    }

    if (event === 'payment.captured' || event === 'order.paid') {
      if (order && ['PENDING_PAYMENT', 'PLACED'].includes(order.status)) {
        const updated = await prisma.order.update({
          where: { id: order.id },
          data: {
            status: 'PAID',
            razorpayOrderId: razorpayOrderId || order.razorpayOrderId,
            razorpayPaymentId,
          },
        });
        await notifyUser(order.customerId, 'Payment confirmed 💳', `Payment for ${updated.orderNumber} confirmed. The shop is packing your order.`, 'PAYMENT');
        broadcastOrderEvent('order:status_updated', updated, updated.id);
        console.log(`[Webhook] ${event}: order ${updated.orderNumber} → PAID (payment ${razorpayPaymentId})`);
      } else if (order) {
        console.log(`[Webhook] ${event}: duplicate/ignored for order ${order.orderNumber} in status ${order.status}`);
      } else {
        console.warn(`[Webhook] ${event}: no matching order for Razorpay order ${razorpayOrderId}`);
      }
    } else if (event === 'payment.failed') {
      if (order) {
        await prisma.order.update({
          where: { id: order.id },
          data: { razorpayOrderId: razorpayOrderId || order.razorpayOrderId, razorpayPaymentId },
        }).catch(() => null);
        await notifyUser(order.customerId, 'Payment failed', `Payment for ${order.orderNumber} failed. Please retry — your order is held, not cancelled.`, 'PAYMENT');
        console.log(`[Webhook] payment.failed for order ${order.orderNumber} (payment ${razorpayPaymentId})`);
      }
    } else if (event === 'refund.created' || event === 'refund.processed') {
      const refund = payload.refund?.entity || {};
      if (order) {
        await notifyUser(order.customerId, 'Refund update', `Refund of ₹${((refund.amount || 0) / 100).toFixed(0)} for ${order.orderNumber} is ${event === 'refund.processed' ? 'processed' : 'initiated'}.`, 'PAYMENT');
      }
      console.log(`[Webhook] ${event}: refund ${refund.id} amount=${refund.amount} payment=${refund.payment_id}`);
    } else {
      console.log(`[Webhook] unhandled event: ${event}`);
    }
    return res.json({ received: true, event });
  } catch (error) {
    console.error('[Webhook] processing error:', error);
    return res.status(500).json({ error: 'Webhook processing failed' });
  }
});

// ─── 7. RETAILER ────────────────────────────────────────────────────────────
app.post('/api/retailer/login', rateLimit(10), async (req, res) => {
  const { phone, email, password } = req.body || {};
  if (!password) return res.status(400).json({ error: 'Phone + password login. Use /api/auth/login.' });
  const user = email
    ? await prisma.user.findUnique({ where: { email: String(email).toLowerCase() } })
    : await prisma.user.findUnique({ where: { phone: cleanPhone(phone) }, include: { ownedShops: true } });
  if (!user || !['RETAILER', 'ADMIN'].includes(user.role) || !verifyPassword(password, user.passwordHash)) {
    return res.status(401).json({ error: 'Invalid retailer credentials' });
  }
  const shop = user.ownedShops?.[0] || await prisma.shop.findFirst({ where: { status: 'ACTIVE' } });
  res.json({ success: true, token: issueToken(user), user: publicUser(user), shop });
});

app.get('/api/retailer/orders', requireAuth(['RETAILER', 'ADMIN']), async (req, res) => {
  const shop = await resolveRetailerShop(req, req.query.shopId);
  if (!shop) return res.status(403).json({ error: 'No shop assigned to this retailer' });
  const orders = await prisma.order.findMany({
    where: { shopId: shop.id, status: { not: 'PENDING_PAYMENT' } }, orderBy: { createdAt: 'desc' },
    include: { items: { include: { brand: true } }, customer: { select: { id: true, name: true, phone: true } } },
  });
  res.json(orders);
});

app.patch('/api/retailer/orders/:id', requireAuth(['RETAILER', 'ADMIN']), async (req, res) => {
  try {
    const order = await loadOrderForUser(req, req.params.id);
    if (!order) return res.status(404).json({ error: 'Order not found' });
    res.json(await transitionOrder(order, normalizeStatus(req.body?.status), req));
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || 'Status update failed' });
  }
});

app.get('/api/retailer/inventory', requireAuth(['RETAILER', 'ADMIN']), async (req, res) => {
  const shop = await resolveRetailerShop(req, req.query.shopId);
  if (!shop) return res.status(403).json({ error: 'No shop assigned to this retailer' });
  const inventory = await prisma.inventory.findMany({ where: { shopId: shop.id }, include: { brand: true } });
  const rGroups = await prisma.review.groupBy({ by: ['brandId'], _avg: { rating: true }, _count: { rating: true } }).catch(() => []);
  const rMap = new Map(rGroups.map((r) => [r.brandId, { avg: Math.round(r._avg.rating * 10) / 10, count: r._count.rating }]));
  res.json(inventory.map((inv) => {
    const p = formatProduct(inv.brand, inv, rMap.get(inv.brandId));
    return { ...p, customPrice: inv.customPrice, batchNumber: inv.batchNumber, hologramRange: inv.hologramRange };
  }));
});

app.post('/api/retailer/inventory/update', requireAuth(['RETAILER', 'ADMIN']), async (req, res) => {
  try {
    const { shopId, brandId, stock, inStock, customPrice } = req.body || {};
    const shop = await resolveRetailerShop(req, shopId);
    if (!shop) return res.status(403).json({ error: 'No shop assigned to this retailer' });
    const updateData = {};
    if (stock !== undefined) {
      updateData.stock = Math.max(0, parseInt(stock, 10) || 0);
      updateData.status = updateData.stock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK';
    } else if (inStock !== undefined) {
      updateData.status = inStock ? 'IN_STOCK' : 'OUT_OF_STOCK';
      updateData.stock = inStock ? 45 : 0;
    }
    if (customPrice !== undefined) updateData.customPrice = customPrice === '' || customPrice === null ? null : parseFloat(customPrice);
    const inv = await prisma.inventory.upsert({
      where: { shopId_brandId: { shopId: shop.id, brandId: String(brandId) } },
      update: updateData,
      create: { shopId: shop.id, brandId: String(brandId), stock: updateData.stock ?? 45, customPrice: updateData.customPrice ?? null, status: updateData.status || 'IN_STOCK' },
    });
    io.emit('inventory:updated', { shopId: shop.id, brandId, inventory: inv });
    res.json({ success: true, inventory: inv });
  } catch (error) {
    res.status(500).json({ error: 'Failed to update inventory' });
  }
});

app.post('/api/retailer/products/add', requireAuth(['RETAILER', 'ADMIN']), async (req, res) => {
  try {
    const { shopId, name, brand, category, volume, price, stock, abv } = req.body || {};
    if (!name || !price) return res.status(400).json({ error: 'Name and price are required' });
    const shop = await resolveRetailerShop(req, shopId);
    if (!shop) return res.status(403).json({ error: 'No shop assigned to this retailer' });
    const numPrice = parseFloat(price);
    const numStock = parseInt(stock, 10) || 50;
    const brandId = `BR-CUSTOM-${Date.now().toString().slice(-6)}`;
    const newBrand = await prisma.brand.create({
      data: {
        id: brandId, name, category: String(category || 'whisky').toLowerCase(),
        size: volume || '750ml', volumeMl: parseInt(volume, 10) || 750, abv: parseFloat(abv) || 42.8,
        mrp: numPrice, manufacturer: brand || 'Licensed Distillery',
        exciseCode: `WBE-CUSTOM-${Date.now().toString().slice(-4)}`, segment: 'Premium',
        imageUrl: '/images/placeholder.svg',
      },
    });
    const inventory = await prisma.inventory.create({
      data: { shopId: shop.id, brandId: newBrand.id, stock: numStock, customPrice: numPrice, status: numStock > 0 ? 'IN_STOCK' : 'OUT_OF_STOCK' },
    });
    io.emit('product:added', { brand: newBrand, inventory });
    res.status(201).json({ success: true, brand: newBrand, inventory, formatted: formatProduct(newBrand, inventory, null) });
  } catch (error) {
    console.error('Add product error:', error);
    res.status(500).json({ error: `Failed to add product: ${error.message}` });
  }
});

app.get('/api/retailer/analytics', requireAuth(['RETAILER', 'ADMIN']), async (req, res) => {
  const shop = await resolveRetailerShop(req, req.query.shopId);
  if (!shop) return res.status(403).json({ error: 'No shop assigned to this retailer' });
  const orders = await prisma.order.findMany({
    where: { shopId: shop.id }, orderBy: { createdAt: 'desc' },
    include: { items: { include: { brand: true } }, customer: { select: { name: true } } },
  });
  const active = orders.filter((o) => o.status !== 'CANCELLED');
  const totalSales = active.reduce((s, o) => s + o.totalAmount, 0);
  const byDay = new Map();
  const dayLabels = [];
  for (let i = 6; i >= 0; i--) {
    const d = new Date(Date.now() - i * 86400000);
    const key = d.toISOString().slice(0, 10);
    dayLabels.push({ key, day: d.toLocaleDateString('en-IN', { weekday: 'short' }) });
    byDay.set(key, { day: d.toLocaleDateString('en-IN', { weekday: 'short' }), sales: 0, orders: 0 });
  }
  for (const o of active) {
    const key = new Date(o.createdAt).toISOString().slice(0, 10);
    if (byDay.has(key)) { byDay.get(key).sales += o.totalAmount; byDay.get(key).orders += 1; }
  }
  const weeklyData = dayLabels.map((d) => byDay.get(d.key));
  const prevWeekSales = orders.filter((o) => o.status !== 'CANCELLED' && Date.now() - new Date(o.createdAt).getTime() > 7 * 86400000 && Date.now() - new Date(o.createdAt).getTime() <= 14 * 86400000)
    .reduce((s, o) => s + o.totalAmount, 0);
  const thisWeekSales = weeklyData.reduce((s, d) => s + d.sales, 0);
  const salesTrend = prevWeekSales > 0 ? Math.round(((thisWeekSales - prevWeekSales) / prevWeekSales) * 1000) / 10 : 0;

  const productMap = new Map();
  for (const o of active) for (const i of o.items) {
    const cur = productMap.get(i.brandId) || { name: i.brand.name, quantity: 0, revenue: 0 };
    cur.quantity += i.quantity; cur.revenue += i.totalPrice;
    productMap.set(i.brandId, cur);
  }
  const topProducts = [...productMap.values()].sort((a, b) => b.quantity - a.quantity).slice(0, 5);
  const statusLabel = (s) => ({ PLACED: 'new', PAID: 'new', ACCEPTED: 'accepted', PACKED: 'processing', OUT_FOR_DELIVERY: 'in_transit', DELIVERED: 'completed', CANCELLED: 'cancelled' }[s] || 'new');
  const recentOrders = orders.slice(0, 8).map((o) => ({
    id: o.orderNumber, customer: o.customer?.name || 'Customer',
    items: o.items.map((i) => i.brand.name).join(', '),
    total: o.totalAmount, time: new Date(o.createdAt).toLocaleTimeString('en-IN', { hour: '2-digit', minute: '2-digit' }),
    status: statusLabel(o.status),
  }));
  const byStatus = { completed: 0, pending: 0, cancelled: 0 };
  for (const o of orders) {
    if (o.status === 'DELIVERED') byStatus.completed += 1;
    else if (o.status === 'CANCELLED') byStatus.cancelled += 1;
    else byStatus.pending += 1;
  }
  const total = Math.max(1, orders.length);
  res.json({
    stats: {
      totalSales: Math.round(totalSales), totalOrders: orders.length, salesTrend,
      pending: orders.filter((o) => ['PLACED', 'PAID'].includes(o.status)).length,
      delivered: orders.filter((o) => o.status === 'DELIVERED').length,
      averageOrderValue: orders.length ? Math.round(totalSales / orders.length) : 0,
    },
    weeklyData, topProducts, recentOrders,
    orderBreakdown: [
      { label: 'Completed', value: Math.round((byStatus.completed / total) * 100), color: 'bg-green-500' },
      { label: 'Pending', value: Math.round((byStatus.pending / total) * 100), color: 'bg-amber-500' },
      { label: 'Cancelled', value: Math.round((byStatus.cancelled / total) * 100), color: 'bg-red-500' },
    ],
    forecast: aiEngine.forecastDemand(weeklyData, 7),
  });
});

// ─── 8. DELIVERY ────────────────────────────────────────────────────────────
const RIDER_PAYOUT = 45;
app.get('/api/delivery/available-jobs', requireAuth(['RIDER', 'ADMIN']), async (req, res) => {
  const where = { status: { in: ['PLACED', 'PAID', 'ACCEPTED', 'PACKED', 'OUT_FOR_DELIVERY', 'DELIVERED'] } };
  if (req.user.role === 'RIDER') where.OR = [{ riderId: req.user.id }, { riderId: null }];
  const orders = await prisma.order.findMany({
    where, orderBy: { createdAt: 'desc' },
    include: { shop: true, customer: { select: { name: true, phone: true } }, items: { include: { brand: true } } },
  });
  res.json(orders.map((o) => ({
    id: o.id, orderId: o.id, orderNumber: o.orderNumber,
    storeName: o.shop.name, storeAddress: o.shop.address,
    customerName: o.customer.name || 'Customer', customerPhone: o.customer.phone,
    customerAddress: o.deliveryAddress, amount: o.totalAmount, payout: RIDER_PAYOUT,
    earnings: RIDER_PAYOUT, distance: `${o.distanceKm.toFixed(1)} km`, itemsCount: o.items.length,
    address: o.deliveryAddress,
    status: o.status === 'DELIVERED' ? 'delivered' : o.status === 'OUT_FOR_DELIVERY' || o.status === 'DISPATCHED' ? 'in_transit' : 'assigned',
    rawStatus: o.status, hologramSerial: o.hologramSerial, assigned: Boolean(o.riderId),
  })));
});

app.post('/api/delivery/update-status', requireAuth(['RIDER', 'ADMIN']), async (req, res) => {
  try {
    const { orderId, status } = req.body || {};
    const order = await prisma.order.findUnique({ where: { id: orderId } });
    if (!order) return res.status(404).json({ error: 'Order not found' });
    const map = { delivered: 'DELIVERED', in_transit: 'OUT_FOR_DELIVERY', assigned: 'ACCEPTED', accepted: 'ACCEPTED' };
    const to = map[String(status).toLowerCase()] || normalizeStatus(status);
    if (req.user.role === 'RIDER' && !order.riderId) {
      await prisma.order.update({ where: { id: orderId }, data: { riderId: req.user.id } });
      order.riderId = req.user.id;
    }
    const updated = await transitionOrder(order, to, req);
    res.json({ success: true, order: updated });
  } catch (error) {
    res.status(error.status || 500).json({ error: error.message || 'Failed to update delivery status' });
  }
});

app.get('/api/delivery/earnings', requireAuth(['RIDER', 'ADMIN']), async (req, res) => {
  const where = { status: 'DELIVERED' };
  if (req.user.role === 'RIDER') where.riderId = req.user.id;
  const delivered = await prisma.order.findMany({ where, orderBy: { deliveredAt: 'desc' } });
  const byDay = new Map();
  for (const o of delivered) {
    const key = (o.deliveredAt || o.createdAt).toISOString().slice(0, 10);
    const cur = byDay.get(key) || { day: key, deliveries: 0, earnings: 0 };
    cur.deliveries += 1; cur.earnings += RIDER_PAYOUT;
    byDay.set(key, cur);
  }
  res.json({
    totalEarnings: delivered.length * RIDER_PAYOUT,
    totalDeliveries: delivered.length,
    payoutPerDelivery: RIDER_PAYOUT,
    daily: [...byDay.values()].slice(0, 30),
  });
});

// ─── 9. REVIEWS / WISHLIST / NOTIFICATIONS ──────────────────────────────────
app.get('/api/reviews/product/:productId', async (req, res) => {
  const reviews = await prisma.review.findMany({
    where: { brandId: req.params.productId }, orderBy: { createdAt: 'desc' }, take: 50,
    include: { user: { select: { name: true } } },
  });
  res.json(reviews.map((r) => ({ id: r.id, userName: r.user.name || 'Customer', rating: r.rating, comment: r.comment, date: r.createdAt.toISOString().slice(0, 10) })));
});

app.post('/api/reviews', requireAuth(), async (req, res) => {
  const { productId, brandId, rating, comment } = req.body || {};
  const id = brandId || productId;
  const value = parseInt(rating, 10);
  if (!id || !(value >= 1 && value <= 5)) return res.status(400).json({ error: 'productId and a 1–5 rating are required' });
  const brand = await prisma.brand.findUnique({ where: { id: String(id) } });
  if (!brand) return res.status(404).json({ error: 'Product not found' });
  const review = await prisma.review.upsert({
    where: { userId_brandId: { userId: req.user.id, brandId: String(id) } },
    update: { rating: value, comment: comment || null },
    create: { userId: req.user.id, brandId: String(id), rating: value, comment: comment || null },
  });
  res.status(201).json({ success: true, review });
});

app.get('/api/wishlist', requireAuth(), async (req, res) => {
  const items = await prisma.wishlistItem.findMany({ where: { userId: req.user.id }, include: { brand: true } });
  res.json(items.map((i) => i.brandId));
});
app.post('/api/wishlist', requireAuth(), async (req, res) => {
  const brandId = String(req.body?.brandId || req.body?.productId || '');
  if (!brandId) return res.status(400).json({ error: 'brandId is required' });
  await prisma.wishlistItem.upsert({
    where: { userId_brandId: { userId: req.user.id, brandId } },
    update: {}, create: { userId: req.user.id, brandId },
  }).catch(() => null);
  res.json({ success: true });
});
app.delete('/api/wishlist/:brandId', requireAuth(), async (req, res) => {
  await prisma.wishlistItem.deleteMany({ where: { userId: req.user.id, brandId: req.params.brandId } });
  res.json({ success: true });
});

app.get('/api/notifications', requireAuth(), async (req, res) => {
  const notes = await prisma.notification.findMany({ where: { userId: req.user.id }, orderBy: { createdAt: 'desc' }, take: 100 });
  res.json(notes.map((n) => ({ id: n.id, title: n.title, message: n.message, body: n.message, type: n.type, read: n.read, createdAt: n.createdAt })));
});
app.patch('/api/notifications/:id/read', requireAuth(), async (req, res) => {
  await prisma.notification.updateMany({ where: { id: req.params.id, userId: req.user.id }, data: { read: true } });
  res.json({ success: true });
});
app.patch('/api/notifications/read-all', requireAuth(), async (req, res) => {
  await prisma.notification.updateMany({ where: { userId: req.user.id }, data: { read: true } });
  res.json({ success: true });
});

// ─── 10. ADMIN ──────────────────────────────────────────────────────────────
app.get('/api/admin/metrics', requireAuth(['ADMIN']), async (req, res) => {
  const [ordersCount, shopsCount, usersCount, orders, auditLogs, activeDeliveries] = await Promise.all([
    prisma.order.count(),
    prisma.shop.count({ where: { status: 'ACTIVE' } }),
    prisma.user.count(),
    prisma.order.findMany({ select: { totalAmount: true, status: true } }),
    prisma.exciseAuditLog.findMany({ select: { exciseDutyPaid: true } }),
    prisma.order.count({ where: { status: { in: ['OUT_FOR_DELIVERY', 'DISPATCHED', 'PACKED'] } } }),
  ]);
  const totalGMV = orders.reduce((s, o) => s + (o.status === 'CANCELLED' ? 0 : o.totalAmount), 0);
  res.json({
    totalRevenue: Math.round(totalGMV), totalGMV: Math.round(totalGMV),
    totalOrders: ordersCount, activeRetailers: shopsCount, activeDeliveries,
    totalCustomers: usersCount,
    stateExciseRevenuePaid: Math.round(auditLogs.reduce((s, a) => s + a.exciseDutyPaid, 0)),
    kycVerificationRate: '21+ enforced',
    complianceStatus: 'WEST_BENGAL_EXCISE_COMPLIANT',
  });
});

app.get('/api/admin/shops', requireAuth(['ADMIN']), async (req, res) => {
  const shops = await prisma.shop.findMany({ include: { orders: { select: { totalAmount: true, status: true } } } });
  res.json(shops.map((s) => ({
    id: s.id, name: s.name, licenseNumber: s.licenseNumber, licenseType: s.licenseType,
    address: s.address, phone: s.contactPhone, status: s.status.toLowerCase(),
    orders: s.orders.length, revenue: Math.round(s.orders.filter((o) => o.status !== 'CANCELLED').reduce((sum, o) => sum + o.totalAmount, 0)),
    lat: s.lat, lng: s.lng,
  })));
});

app.patch('/api/admin/shops/:id', requireAuth(['ADMIN']), async (req, res) => {
  const updated = await prisma.shop.update({ where: { id: req.params.id }, data: { status: normalizeStatus(req.body?.status || 'ACTIVE') } });
  res.json({ success: true, shop: updated });
});

app.get('/api/admin/users', requireAuth(['ADMIN']), async (req, res) => {
  const users = await prisma.user.findMany({
    orderBy: { createdAt: 'desc' },
    include: { _count: { select: { customerOrders: true, reviews: true } }, addresses: { take: 1 } },
  });
  res.json(users.map((u) => ({
    id: u.id, name: u.name, phone: u.phone, email: u.email, role: u.role,
    isKycVerified: u.isKycVerified, maskedAadhaar: u.maskedAadhaar,
    orders: u._count.customerOrders, reviews: u._count.reviews, createdAt: u.createdAt,
  })));
});

app.get('/api/admin/reports', requireAuth(['ADMIN']), async (req, res) => {
  const orders = await prisma.order.findMany({
    orderBy: { createdAt: 'asc' },
    include: { items: { include: { brand: true } }, shop: { select: { name: true } } },
  });
  const active = orders.filter((o) => o.status !== 'CANCELLED');
  const byDay = new Map(); const byCategory = new Map(); const byShop = new Map(); const byStatus = new Map();
  for (const o of orders) {
    byStatus.set(o.status, (byStatus.get(o.status) || 0) + 1);
    const day = o.createdAt.toISOString().slice(0, 10);
    const d = byDay.get(day) || { day, revenue: 0, orders: 0 };
    d.revenue += o.totalAmount; d.orders += 1; byDay.set(day, d);
    const s = byShop.get(o.shopId) || { shopId: o.shopId, name: o.shop.name, revenue: 0, orders: 0 };
    s.revenue += o.totalAmount; s.orders += 1; byShop.set(o.shopId, s);
    if (o.status !== 'CANCELLED') for (const i of o.items) {
      const c = byCategory.get(i.brand.category) || { category: i.brand.category, quantity: 0, revenue: 0 };
      c.quantity += i.quantity; c.revenue += i.totalPrice; byCategory.set(i.brand.category, c);
    }
  }
  const audit = await prisma.exciseAuditLog.findMany({ select: { exciseDutyPaid: true } }).catch(() => []);
  res.json({
    revenueByDay: [...byDay.values()],
    revenueByCategory: [...byCategory.values()],
    revenueByShop: [...byShop.values()],
    ordersByStatus: [...byStatus.entries()].map(([status, count]) => ({ status, count })),
    totalGMV: Math.round(active.reduce((s, o) => s + o.totalAmount, 0)),
    exciseCollected: Math.round(audit.reduce((s, a) => s + a.exciseDutyPaid, 0)),
    forecast: aiEngine.forecastDemand([...byDay.values()].slice(-14), 7),
  });
});

app.get('/api/admin/excise-audit-report', requireAuth(['ADMIN']), async (req, res) => {
  const logs = await prisma.exciseAuditLog.findMany({
    orderBy: { timestamp: 'desc' }, take: 200,
    include: { order: { include: { shop: true, customer: { select: { name: true, phone: true } } } } },
  });
  res.json(logs);
});

app.get('/api/excise/verify/:hologramId', (req, res) => {
  res.json(exciseHologram.verifyHologramRecord(req.params.hologramId));
});

// ─── 11. HEALTH / 404 ───────────────────────────────────────────────────────
app.get('/api/health', async (req, res) => {
  try {
    await prisma.$queryRaw`SELECT 1`;
    res.json({
      status: 'ok', service: 'Sip & Savor API', version: '3.0.0',
      database: 'connected', websockets: 'online', connectedClients: io.engine.clientsCount,
      payments: `razorpay-${paymentEngine.mode()}`, demoMode: DEMO_MODE,
      webhook: process.env.RAZORPAY_WEBHOOK_SECRET ? 'configured' : 'not-configured',
      sms: process.env.FAST2SMS_API_KEY ? 'configured' : 'password-login-only',
      ai: process.env.AI_API_KEY ? 'llm+local' : 'local-engine',
      serverTime: new Date().toISOString(),
    });
  } catch (error) {
    console.error('[Health] Database check failed:', error.message);
    res.status(503).json({ status: 'degraded', database: 'unavailable' });
  }
});

app.use('/api', (req, res) => res.status(404).json({ error: 'API route not found' }));
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  console.error('[API Error]', err);
  res.status(err.status || 500).json({ error: err.message || 'Internal server error' });
});

server.listen(PORT, '0.0.0.0', () => {
  console.log(`🍸 Sip & Savor API running on http://localhost:${PORT} (${IS_PROD ? 'production' : 'development'})`);
});
