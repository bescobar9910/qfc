"use strict";

// GET /api/health — { ok: true, blobConfigured: boolean }.
// Never leaks environment values; blobConfigured only says whether the
// Blob token is present.

var respond = require("./lib/respond");
var store = require("./lib/store");

module.exports = async function (req, res) {
  if (!respond.requireMethod(req, res, ["GET"])) return;
  respond.sendJson(res, 200, { ok: true, blobConfigured: store.useBlob() });
};
