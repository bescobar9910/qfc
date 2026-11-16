"use strict";

// Session auth, server-side only.
//
// Token format: base64url(JSON { exp }) + "." + base64url(HMAC-SHA256)
// The payload holds only an expiry timestamp (seconds since epoch).
// No user data, no passcode, nothing sensitive travels in the cookie.
//
// SESSION_SECRET must come from the environment. If it is missing, auth
// fails closed: every admin check returns a 500 "server misconfigured"
// and no session is ever issued. There is no fallback secret and no
// default passcode anywhere in this code.

var crypto = require("crypto");

var COOKIE_NAME = "qfc_admin_session";
var SESSION_MAX_AGE_SECONDS = 12 * 60 * 60; // 12 hours

function b64urlEncode(buf) {
  return Buffer.from(buf).toString("base64url");
}

function b64urlDecode(str) {
  return Buffer.from(str, "base64url");
}

function getSecret() {
  var s = process.env.SESSION_SECRET;
  return s && s.length >= 16 ? s : null;
}

function hmac(payloadB64, secret) {
  return crypto.createHmac("sha256", secret).update(payloadB64).digest();
}

// Issue a session token valid for 12 hours.
function issueSession() {
  var secret = getSecret();
  if (!secret) return null;
  var exp = Math.floor(Date.now() / 1000) + SESSION_MAX_AGE_SECONDS;
  var payloadB64 = b64urlEncode(JSON.stringify({ exp: exp }));
  var sigB64 = b64urlEncode(hmac(payloadB64, secret));
  return payloadB64 + "." + sigB64;
}

// Verify a token. Returns { exp } on success, null on any failure.
function verifySession(token) {
  var secret = getSecret();
  if (!secret) return null;
  if (typeof token !== "string") return null;
  var parts = token.split(".");
  if (parts.length !== 2) return null;
  var payloadB64 = parts[0];
  var sigB64 = parts[1];
  var expected;
  var given;
  try {
    expected = hmac(payloadB64, secret);
    given = b64urlDecode(sigB64);
  } catch (e) {
    return null;
  }
  if (given.length !== expected.length) return null;
  if (!crypto.timingSafeEqual(given, expected)) return null;
  var payload;
  try {
    payload = JSON.parse(b64urlDecode(payloadB64).toString("utf8"));
  } catch (e) {
    return null;
  }
  if (!payload || !Number.isInteger(payload.exp)) return null;
  if (payload.exp <= Math.floor(Date.now() / 1000)) return null;
  return payload;
}

function parseCookies(req) {
  var out = {};
  var header = req.headers && req.headers.cookie;
  if (!header) return out;
  header.split(";").forEach(function (pair) {
    var idx = pair.indexOf("=");
    if (idx === -1) return;
    var name = pair.slice(0, idx).trim();
    var value = pair.slice(idx + 1).trim();
    if (name) out[name] = decodeURIComponent(value);
  });
  return out;
}

function readSessionToken(req) {
  var cookies = parseCookies(req);
  if (cookies[COOKIE_NAME]) return cookies[COOKIE_NAME];
  var auth = req.headers && req.headers.authorization;
  if (typeof auth === "string" && auth.slice(0, 7).toLowerCase() === "bearer ") {
    return auth.slice(7).trim();
  }
  return null;
}

// Admin gate for handlers. Returns { ok: true, session } when the
// request carries a valid session, otherwise { ok: false, status, error }.
// When SESSION_SECRET is missing the server is misconfigured: 500.
function requireAdmin(req) {
  if (!getSecret()) {
    return { ok: false, status: 500, error: "Server misconfigured" };
  }
  var token = readSessionToken(req);
  var session = token ? verifySession(token) : null;
  if (!session) {
    return { ok: false, status: 401, error: "Not signed in" };
  }
  return { ok: true, session: session };
}

// Constant-time passcode comparison. Both values are hashed first so the
// comparison never leaks length, and a missing env passcode is handled
// by the caller with the same generic failure as a wrong passcode.
function passcodeMatches(candidate) {
  var expected = process.env.ADMIN_PASSCODE;
  if (!expected || typeof candidate !== "string") return false;
  var a = crypto.createHash("sha256").update(candidate).digest();
  var b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

function sessionCookieHeader(token) {
  return COOKIE_NAME + "=" + encodeURIComponent(token) +
    "; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=" + SESSION_MAX_AGE_SECONDS;
}

function clearCookieHeader() {
  return COOKIE_NAME + "=; HttpOnly; Secure; SameSite=Lax; Path=/; Max-Age=0";
}

// Constant-time token comparison for public application tokens (used by
// the public endpoints so a wrong token is indistinguishable from a
// missing application).
function tokenMatches(candidate, expected) {
  if (typeof candidate !== "string" || typeof expected !== "string") return false;
  var a = crypto.createHash("sha256").update(candidate).digest();
  var b = crypto.createHash("sha256").update(expected).digest();
  return crypto.timingSafeEqual(a, b);
}

module.exports = {
  COOKIE_NAME: COOKIE_NAME,
  SESSION_MAX_AGE_SECONDS: SESSION_MAX_AGE_SECONDS,
  getSecret: getSecret,
  issueSession: issueSession,
  verifySession: verifySession,
  requireAdmin: requireAdmin,
  passcodeMatches: passcodeMatches,
  sessionCookieHeader: sessionCookieHeader,
  clearCookieHeader: clearCookieHeader,
  tokenMatches: tokenMatches
};
