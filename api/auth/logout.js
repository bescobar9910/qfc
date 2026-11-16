"use strict";

// POST /api/auth/logout — clears the admin session cookie.

var respond = require("../lib/respond");
var auth = require("../lib/auth");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["POST"])) return;
  res.setHeader("Set-Cookie", auth.clearCookieHeader());
  respond.sendJson(res, 200, { ok: true });
};
