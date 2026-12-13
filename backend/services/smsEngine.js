// backend/services/smsEngine.js
// SMS delivery abstraction.
// - If FAST2SMS_API_KEY is configured, sends a real OTP SMS via Fast2SMS.
// - Otherwise logs to console (dev/simulator mode) — callers must not leak
//   the OTP to clients in production; they only do so in explicit dev mode.
async function sendOtpSms(phone, otp) {
  const apiKey = process.env.FAST2SMS_API_KEY;
  if (apiKey) {
    const url = new URL('https://www.fast2sms.com/dev/bulkV2');
    url.searchParams.set('authorization', apiKey);
    url.searchParams.set('route', process.env.FAST2SMS_ROUTE || 'otp');
    url.searchParams.set('variables_values', otp);
    url.searchParams.set('flash', '0');
    url.searchParams.set('numbers', phone);
    const res = await fetch(url.toString(), { method: 'GET' });
    if (!res.ok) throw new Error(`Fast2SMS responded ${res.status}`);
    return { provider: 'fast2sms', delivered: true };
  }
  console.log(`[SMS-SIMULATOR] OTP for +91 ${phone}: ${otp}`);
  return { provider: 'simulator', delivered: false };
}

module.exports = { sendOtpSms };
