"use strict";

// Small response helpers shared by every API handler.
// Same-origin JSON API: no CORS headers are set on purpose — the portal
// pages and the API live on the same site, so cross-origin calls are not
// needed and are not allowed.

function sendJson(res, status, obj) {
  var body = JSON.stringify(obj);
  res.statusCode = status;
  res.setHeader("Content-Type", "application/json; charset=utf-8");
  res.setHeader("Cache-Control", "no-store");
  res.end(body);
}

function sendError(res, status, message) {
  sendJson(res, status, { ok: false, error: message });
}

// Returns true when the method is allowed, otherwise sends 405 and
// returns false. Call it at the top of every handler.
function requireMethod(req, res, methods) {
  if (methods.indexOf(req.method) !== -1) return true;
  res.setHeader("Allow", methods.join(", "));
  sendError(res, 405, "Method not allowed");
  return false;
}

// Body parsing. On Vercel, req.body is already parsed for JSON requests.
// The local harness also passes a parsed object. A raw string body is
// parsed here so handlers never have to care which one they got.
function readBody(req) {
  if (req.body === undefined || req.body === null) return {};
  if (typeof req.body === "object") return req.body;
  if (typeof req.body === "string") {
    if (!req.body.trim()) return {};
    try {
      var parsed = JSON.parse(req.body);
      return parsed && typeof parsed === "object" ? parsed : {};
    } catch (e) {
      return { __parseError: true };
    }
  }
  return {};
}

// Query params. On Vercel, req.query is populated (including the [id]
// route param). Fall back to parsing req.url for the local harness.
function readQuery(req) {
  if (req.query && typeof req.query === "object") return req.query;
  var out = {};
  try {
    var u = new URL(req.url || "/", "http://localhost");
    u.searchParams.forEach(function (v, k) { out[k] = v; });
  } catch (e) { /* leave out empty */ }
  return out;
}

module.exports = { sendJson: sendJson, sendError: sendError, requireMethod: requireMethod, readBody: readBody, readQuery: readQuery };
