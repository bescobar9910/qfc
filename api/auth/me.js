"use strict";

// GET /api/auth/me — { authenticated: true/false }. Never returns 401;
// the front end uses it to decide whether to show the login screen.

var respond = require("../lib/respond");
var auth = require("../lib/auth");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["GET"])) return;
  var gate = auth.requireAdmin(req);
  respond.sendJson(res, 200, { authenticated: gate.ok });
};
