// backend/services/paymentEngine.js
// Razorpay integration.
// - Live mode: when RAZORPAY_KEY_ID + RAZORPAY_KEY_SECRET are set, creates real
//   orders via the Razorpay REST API and verifies HMAC-SHA256 signatures
//   (timing-safe). Webhooks can be verified with RAZORPAY_WEBHOOK_SECRET.
// - Simulator mode (no keys): clearly-labelled fake orders so the demo flow
//   still works. Simulator responses carry `simulator: true`.
const crypto = require('crypto');

function isLive() {
  return Boolean(process.env.RAZORPAY_KEY_ID && process.env.RAZORPAY_KEY_SECRET);
}

function isSimulatorAllowed() {
  return process.env.NODE_ENV !== 'production' && process.env.ALLOW_PAYMENT_SIMULATOR === 'true';
}

function mode() {
  if (!isLive()) return 'simulator';
  return process.env.RAZORPAY_KEY_ID.startsWith('rzp_test_') ? 'test' : 'live';
}

async function createRazorpayOrder(amountRupees, orderId, receiptTag = 'sip_order') {
  const amountPaise = Math.round(Number(amountRupees || 0) * 100);
  if (!Number.isSafeInteger(amountPaise) || amountPaise < 100) {
    throw new Error('Payment amount must be at least ₹1.00');
  }
  if (!isLive()) {
    return {
      id: `order_sim_${Date.now().toString(36)}`,
      entity: 'order',
      amount: amountPaise,
      amount_paid: 0,
      amount_due: amountPaise,
      currency: 'INR',
      receipt: `${receiptTag}_${orderId}`,
      status: 'created',
      simulator: true,
      mode: 'simulator',
      keyId: null,
    };
  }
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch('https://api.razorpay.com/v1/orders', {
    method: 'POST',
    headers: { Authorization: `Basic ${auth}`, 'Content-Type': 'application/json' },
    body: JSON.stringify({
      amount: amountPaise,
      currency: 'INR',
      receipt: `${receiptTag}_${orderId}`.slice(0, 40),
      payment_capture: 1,
    }),
  });
  if (!res.ok) {
    const text = await res.text().catch(() => '');
    throw new Error(`Razorpay order creation failed (${res.status}): ${text}`);
  }
  const order = await res.json();
  return { ...order, simulator: false, mode: mode(), keyId: process.env.RAZORPAY_KEY_ID };
}

async function fetchPayment(paymentId) {
  if (!isLive()) return { id: paymentId, status: 'captured' };
  const auth = Buffer.from(`${process.env.RAZORPAY_KEY_ID}:${process.env.RAZORPAY_KEY_SECRET}`).toString('base64');
  const res = await fetch(`https://api.razorpay.com/v1/payments/${encodeURIComponent(paymentId)}`, {
    headers: { Authorization: `Basic ${auth}` },
  });
  if (!res.ok) throw new Error(`Razorpay payment lookup failed (${res.status})`);
  return res.json();
}

function verifyRazorpaySignature(orderId, paymentId, signature) {
  if (!isLive()) {
    // Local demo only, explicitly opted in. Never mark payments as paid implicitly.
    const allowed = isSimulatorAllowed();
    return { isValid: allowed && signature === 'simulator_signature', simulator: allowed };
  }
  if (!orderId || !paymentId || !signature) return { isValid: false, simulator: false };
  const expected = crypto
    .createHmac('sha256', process.env.RAZORPAY_KEY_SECRET)
    .update(`${orderId}|${paymentId}`)
    .digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  const isValid = a.length === b.length && crypto.timingSafeEqual(a, b);
  return { isValid, simulator: false };
}

function verifyWebhookSignature(rawBody, signature) {
  const secret = process.env.RAZORPAY_WEBHOOK_SECRET;
  if (!secret || !rawBody || !signature) return false;
  const expected = crypto.createHmac('sha256', secret).update(rawBody).digest('hex');
  const a = Buffer.from(expected);
  const b = Buffer.from(String(signature));
  return a.length === b.length && crypto.timingSafeEqual(a, b);
}

module.exports = { createRazorpayOrder, fetchPayment, verifyRazorpaySignature, verifyWebhookSignature, isLive, mode };
