"use strict";

// Storage layer: one interface, two backends.
//
//   * Vercel Blob when BLOB_READ_WRITE_TOKEN is set (production on Vercel).
//     One JSON record per client / application, stored at
//     clients/<clientId>.json and applications/<appId>.json.
//   * Local filesystem stub when the token is absent, so the whole flow
//     can be verified on a laptop with no cloud store. Files live under
//     BLOB_LOCAL_DIR (default /tmp/qfc-blob-stub).
//
// Layout (both backends):
//   clients/<clientId>.json
//   applications/<appId>.json
//   meta/seq.json            { "next": 1001 } — next application number
//
// NOTE on nextApplicationNumber: it reads the counter, then writes the
// incremented value back. Two calls at the same instant could read the
// same number before either writes. That race is accepted here because
// there is a single admin creating applications; it is not safe for
// high-concurrency use.

var fs = require("fs");
var fsp = fs.promises;
var path = require("path");

function useBlob() {
  return !!process.env.BLOB_READ_WRITE_TOKEN;
}

function localDir() {
  return process.env.BLOB_LOCAL_DIR || "/tmp/qfc-blob-stub";
}

// ---------- Filesystem stub backend ----------

function stubPath(key) {
  return path.join(localDir(), key);
}

async function stubGet(key) {
  try {
    var raw = await fsp.readFile(stubPath(key), "utf8");
    return JSON.parse(raw);
  } catch (e) {
    if (e && (e.code === "ENOENT" || e instanceof SyntaxError)) return null;
    throw e;
  }
}

async function stubPut(key, obj) {
  var file = stubPath(key);
  await fsp.mkdir(path.dirname(file), { recursive: true });
  var tmp = file + ".tmp-" + process.pid + "-" + Date.now();
  await fsp.writeFile(tmp, JSON.stringify(obj, null, 2), "utf8");
  await fsp.rename(tmp, file);
  return obj;
}

async function stubList(prefix) {
  var dir = path.join(localDir(), prefix);
  var out = [];
  try {
    var names = await fsp.readdir(dir);
    names.sort();
    for (var i = 0; i < names.length; i++) {
      if (!names[i].endsWith(".json")) continue;
      var rec = await stubGet(prefix + names[i]);
      if (rec) out.push(rec);
    }
  } catch (e) {
    if (!e || e.code !== "ENOENT") throw e;
  }
  return out;
}

// ---------- Vercel Blob backend ----------
// @vercel/blob has no single-record "get": we list by exact prefix to
// find the blob URL, then fetch its JSON. The package is required lazily
// so the filesystem stub works with no install at all.

function blobClient() {
  return require("@vercel/blob");
}

async function blobGet(key) {
  var blob = blobClient();
  var found = await blob.list({ prefix: key });
  var hit = null;
  for (var i = 0; i < found.blobs.length; i++) {
    if (found.blobs[i].pathname === key) { hit = found.blobs[i]; break; }
  }
  if (!hit) return null;
  var res = await fetch(hit.url);
  if (!res.ok) return null;
  return await res.json();
}

async function blobPut(key, obj) {
  var blob = blobClient();
  await blob.put(key, JSON.stringify(obj), {
    access: "public",
    contentType: "application/json",
    addRandomSuffix: false
  });
  return obj;
}

async function blobList(prefix) {
  var blob = blobClient();
  var out = [];
  var cursor;
  do {
    var page = await blob.list({ prefix: prefix, cursor: cursor });
    for (var i = 0; i < page.blobs.length; i++) {
      var b = page.blobs[i];
      if (b.pathname === prefix) continue;
      var res = await fetch(b.url);
      if (res.ok) out.push(await res.json());
    }
    cursor = page.cursor;
  } while (cursor);
  return out;
}

// ---------- Shared interface ----------

async function getRecord(key) {
  return useBlob() ? blobGet(key) : stubGet(key);
}

async function putRecord(key, obj) {
  return useBlob() ? blobPut(key, obj) : stubPut(key, obj);
}

async function listRecords(prefix) {
  return useBlob() ? blobList(prefix) : stubList(prefix);
}

function clientKey(id) { return "clients/" + id + ".json"; }
function appKey(id) { return "applications/" + id + ".json"; }
var SEQ_KEY = "meta/seq.json";
var FIRST_APP_NUMBER = 1001;

async function getClient(id) {
  if (!id) return null;
  return getRecord(clientKey(id));
}

async function putClient(client) {
  client.updatedAt = new Date().toISOString();
  await putRecord(clientKey(client.id), client);
  return client;
}

async function listClients() {
  var list = await listRecords("clients/");
  list.sort(function (a, b) {
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });
  return list;
}

async function getApplication(id) {
  if (!id) return null;
  return getRecord(appKey(id));
}

async function putApplication(app) {
  app.updatedAt = new Date().toISOString();
  await putRecord(appKey(app.id), app);
  return app;
}

async function listApplications() {
  var list = await listRecords("applications/");
  list.sort(function (a, b) {
    return String(b.createdAt || "").localeCompare(String(a.createdAt || ""));
  });
  return list;
}

async function getSeq() {
  var rec = await getRecord(SEQ_KEY);
  if (rec && Number.isInteger(rec.next) && rec.next >= FIRST_APP_NUMBER) return rec.next;
  return FIRST_APP_NUMBER;
}

// Returns the next application number (1001, 1002, ...) and advances the
// counter. See the race note at the top of this file.
async function nextApplicationNumber() {
  var next = await getSeq();
  await putRecord(SEQ_KEY, { next: next + 1 });
  return next;
}

async function getAll() {
  var clients = await listClients();
  var applications = await listApplications();
  var seq = await getSeq();
  return { clients: clients, applications: applications, seq: seq };
}

// Replace the whole store with backup data. The caller validates the
// structure first (see validate.js validateBackup); this only writes.
async function replaceAll(data) {
  var existingClients = await listClients();
  var existingApps = await listApplications();
  // Write the new records first, then advance the counter.
  // Caveat on Blob: records that exist in the store but are NOT in the
  // backup are not deleted (the Blob client has no delete-by-prefix
  // helper wired here), so a Blob import is an upsert plus counter
  // reset, not a strict replace. The filesystem stub below deletes
  // stale records, so the local import is a true replace.
  var clients = data.clients || [];
  var applications = data.applications || [];
  for (var i = 0; i < clients.length; i++) {
    await putRecord(clientKey(clients[i].id), clients[i]);
  }
  for (var j = 0; j < applications.length; j++) {
    await putRecord(appKey(applications[j].id), applications[j]);
  }
  var seq = data.seq;
  if (!Number.isInteger(seq) || seq < FIRST_APP_NUMBER) {
    var max = FIRST_APP_NUMBER;
    applications.forEach(function (a) {
      var n = parseInt(String(a.id).replace(/\D/g, ""), 10);
      if (!isNaN(n) && n >= max) max = n + 1;
    });
    seq = max;
  }
  await putRecord(SEQ_KEY, { next: seq });
  if (!useBlob()) {
    // Filesystem stub: delete records that are not in the backup so the
    // import is a true replace.
    var keepClients = {};
    clients.forEach(function (c) { keepClients[c.id] = true; });
    for (var k = 0; k < existingClients.length; k++) {
      if (!keepClients[existingClients[k].id]) {
        try { await fsp.unlink(stubPath(clientKey(existingClients[k].id))); } catch (e) { /* already gone */ }
      }
    }
    var keepApps = {};
    applications.forEach(function (a) { keepApps[a.id] = true; });
    for (var m = 0; m < existingApps.length; m++) {
      if (!keepApps[existingApps[m].id]) {
        try { await fsp.unlink(stubPath(appKey(existingApps[m].id))); } catch (e) { /* already gone */ }
      }
    }
  }
  return { clients: clients.length, applications: applications.length };
}

module.exports = {
  useBlob: useBlob,
  getClient: getClient,
  putClient: putClient,
  listClients: listClients,
  getApplication: getApplication,
  putApplication: putApplication,
  listApplications: listApplications,
  nextApplicationNumber: nextApplicationNumber,
  getSeq: getSeq,
  getAll: getAll,
  replaceAll: replaceAll,
  FIRST_APP_NUMBER: FIRST_APP_NUMBER
};
