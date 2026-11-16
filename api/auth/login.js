"use strict";

// POST /api/auth/login  { passcode }
// Compares against env ADMIN_PASSCODE. A missing env passcode and a wrong
// passcode both return the same generic 401; the difference is only
// logged server-side, never revealed to the caller.

var respond = require("../lib/respond");
var auth = require("../lib/auth");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["POST"])) return;
  var body = respond.readBody(req);
  if (body.__parseError) {
    respond.sendError(res, 400, "Request body must be valid JSON.");
    return;
  }
  if (!process.env.ADMIN_PASSCODE) {
    console.error("[qfc] login attempt while ADMIN_PASSCODE is not configured");
    respond.sendError(res, 401, "Invalid passcode");
    return;
  }
  if (!auth.passcodeMatches(body.passcode)) {
    respond.sendError(res, 401, "Invalid passcode");
    return;
  }
  var token = auth.issueSession();
  if (!token) {
    // SESSION_SECRET missing or too short — fail closed.
    console.error("[qfc] login succeeded but SESSION_SECRET is not configured");
    respond.sendError(res, 500, "Server misconfigured");
    return;
  }
  res.setHeader("Set-Cookie", auth.sessionCookieHeader(token));
  respond.sendJson(res, 200, { ok: true, adminName: "Admin" });
};
