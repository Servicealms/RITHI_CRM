/**
 * CallReg — RITHI CRM bridge for the Field / Installation Call Register.
 *
 * This is a STANDALONE Google Apps Script project (named "CallReg"), pasted
 * separately — it is NOT bound to the spreadsheet. Because there is no "active
 * spreadsheet", it opens the Call Register by ID (SPREADSHEET_ID below).
 *
 * Deploy it as a Web App (see DEPLOY.md). The RITHI CRM web app then reads and
 * writes calls through the single Web App URL — the Sheet stays the one source
 * of truth.
 *
 * Endpoints (all on the same /exec URL):
 *   GET  ?action=ping                       -> { ok, sheet, headers, count }
 *   GET  ?action=list[&type=FIELD][&limit=] -> { ok, rows: [ {header: value} ] }
 *   POST { action:'add', call:{...} }        -> { ok, ucn, row }
 *   POST { action:'update', ucn, patch:{} }  -> { ok, ucn }
 *
 * The POST body is sent as text/plain (JSON string) so browsers treat it as a
 * "simple" request and skip the CORS pre-flight that Apps Script cannot answer.
 */

// The Call Register spreadsheet this bridge talks to. Take it from the sheet
// URL: https://docs.google.com/spreadsheets/d/<THIS IS THE ID>/edit
var SPREADSHEET_ID = '1aMSnQV4TIWC2FuZfXxBIcLTxTk_I52wRr6AZgNIFv_I';

// The Product Master ("ProdMaster") spreadsheet used to look up an item when
// registering a call (party, product, warranty, contract auto-fill).
var PRODMASTER_ID = '1mJvWGE7Ixn39vTfYm2RMYp52eGyvM98gRVkJ2ghBIXM';
var PROD_SERIAL_HEADER = 'Item Serial Number';
// Columns a product search query is matched against.
var PROD_SEARCH_HEADERS = ['Item Serial Number', 'Item Code', 'Item Name', 'Party Name'];

// The Party Master spreadsheet — source of the full party list for the cascade.
var PARTYMASTER_ID = '1wdd2LpVTDbsYuxUdX5N3d_hKkIlMAiNq5hzvy8KWFrQ';
var PARTY_NAME_HEADER = 'Party Name';

// Call Registration Request workflow spreadsheet (engineer requests + the
// transformed Data-2026 tab whose UCN-less rows are the Hotline pending list).
var CRN_ID = '1U7GRICswNErdJjacQN45QZxOI0MFh4krL-fvMDRtP7s';
var CRN_REQUEST_TAB = '2026-CRNRequest';
var CRN_DATA_TAB = 'Data-2026';
var CRN_UCN_HEADER = 'UC Number';

// Spare Request Register (26_SpareRequest) — engineers raise spare requests
// (Call Based, linked to a UC Number). v2_ORReq-All is the intake; v2_OR_Req is
// the exploded per-part status view (approval + dispatch chain).
var SPAREREQ_ID = '1ABx7lfLGH24-btRauO56btlPLFMC0BQyUsdN5ss8uDU';
var SPAREREQ_INTAKE_TAB = 'v2_ORReq-All';
var SPAREREQ_STATUS_TAB = 'v2_OR_Req';

// Report-time captures — standalone spreadsheets (NOT tabs of the Call Register).
// Spare consumption and customer feedback from the call report land here.
var CONSUMPTION_ID = '1j1IHT3PL4Ott19wbmKt59JPS-Z66CYYt1PSL2JgdG7o';
var FEEDBACK_ID = '1Mi-b-JYebEnO7wlg8kgOVSgyN7g9-44hHDpplk-nqXc';

// ITEM Master — the spare/part list (Item Details = "Code|Name"); Active only.
var ITEMMASTER_ID = '1253ilQjQWUsy801PA2Jt6PQOX5dhJOU6BYrxhjOj6r8';

// The User Master spreadsheet — source of app logins.
var USERMASTER_ID = '1WUoxk_4hLlK4ZLP59SHQRSAxWqmutjcCIiFsul5r-mc';
var USER_EMAIL_HEADER = 'Email ID';   // Air Liquide login id
var USER_GMAIL_HEADER = 'GMAIL ID';   // Gmail login id
var USER_NAME_HEADER = 'User Name';
var USER_VALIDITY_HEADER = 'Validity'; // TRUE = may log in

// The column that holds the Unique Call Number, and the value written into the
// Call Type column for calls raised from the Field Call screen.
var UCN_HEADER = 'UC Number';
var CALLTYPE_HEADER = 'Call Type';
var REGDATE_HEADER = 'Call Registeration Date';

// Call reporting tab — engineers report / update a call here (keyed by UCN).
var REPORT_TAB = 'Reporting-N';

// ---------------------------------------------------------------------------
// HTTP entry points
// ---------------------------------------------------------------------------
function doGet(e) {
  try {
    if (!_authOk(e, null)) return _reply(e, { ok: false, error: 'unauthorized' });
    return _reply(e, _dispatchGet(e));
  } catch (err) {
    return _reply(e, { ok: false, error: String(err) });
  }
}

// Optional shared-secret gate. If a Script Property named ACCESS_TOKEN is set,
// every request must carry a matching ?token= (or body.token). If it is not
// set, the endpoint is open (URL acts as the secret). This lets the app gate
// the data without a redeploy — just set the property and the token in Settings.
function _authOk(e, body) {
  var need = PropertiesService.getScriptProperties().getProperty('ACCESS_TOKEN');
  if (!need) return true;
  var got = (e && e.parameter && e.parameter.token) || (body && body.token) || '';
  return String(got) === String(need);
}

function _dispatchGet(e) {
  var action = (e && e.parameter && e.parameter.action) || 'ping';
  var tab = e.parameter.tab || '';
  if (action === 'ping') return _ping(tab);
  if (action === 'tabs') return { ok: true, tabs: _tabs() };
  if (action === 'list') return { ok: true, rows: _list(e.parameter.type, Number(e.parameter.limit) || 0, tab, e.parameter.book) };
  if (action === 'parties') return { ok: true, values: _distinctFrom(_partySheet(), PARTY_NAME_HEADER) };
  if (action === 'products') return { ok: true, values: _distinctWhere('Item Name', 'Party Name', e.parameter.party) };
  if (action === 'items') return { ok: true, rows: _items(e.parameter.party, e.parameter.product, Number(e.parameter.limit) || 200) };
  if (action === 'prodsearch') return { ok: true, rows: _searchProducts(e.parameter, Number(e.parameter.limit) || 100) };
  if (action === 'auth') return _auth(e.parameter.mode, e.parameter.id, e.parameter.password);
  if (action === 'users') return { ok: true, rows: _users(e.parameter.q, Number(e.parameter.limit) || 300) };
  // Admin config — sheet links stored in the backend + verification.
  if (action === 'config') return { ok: true, config: _getConfig() };
  if (action === 'setconfig') return _setConfig(_parse(e.parameter.data));
  if (action === 'configcheck') return { ok: true, checks: _configCheck() };
  // Call Registration Request workflow (pending list + engineer requests).
  if (action === 'pending') return { ok: true, rows: _pending(Number(e.parameter.limit) || 200) };
  if (action === 'crnrequest') return _addCrn(_parse(e.parameter.data));
  if (action === 'setucn') return _setUcn(e.parameter.uid, e.parameter.ucn);
  // Shared "default for everyone" table views (admin-set), stored in script props.
  // Drive upload hand-off: read back the link for a POSTed file by its ref.
  if (action === 'driveref') return _getRef(e.parameter.ref);
  // Bulk report mapping: resolve AppSheet file names to Drive links (read-only).
  if (action === 'drivefind') return _driveFind(e.parameter.names, e.parameter.folderId);
  // Serve a document the app uploaded, so the app can SHOW it (see _driveFile).
  if (action === 'drivefile') return _driveFile(e.parameter.id);
  // DCCR mirror, run by hand. The four time-driven triggers call dccrMirror()
  // directly; this is how somebody fires one now and SEES the answer, which
  // the trigger log does not make easy. Gated by ACCESS_TOKEN like everything
  // else here.
  if (action === 'dccrmirror') return dccrMirror();
  if (action === 'dccrinstall') return installDccrMirror();
  if (action === 'dccrremove') return removeDccrMirror();
  // Product Database mirror, the same three (see PRODUCT DATABASE MIRROR).
  if (action === 'pdbmirror') return productDbMirror();
  if (action === 'pdbinstall') return installProductDbMirror();
  if (action === 'pdbremove') return removeProductDbMirror();
  // Drive folders onto the document pages (see DRIVE SHELVES).
  if (action === 'drivesync') return driveShelvesSync();
  if (action === 'driveinstall') return installDriveShelvesSync();
  if (action === 'getview') return { ok: true, view: _getView(e.parameter.key) };
  if (action === 'setview') return _setView(e.parameter.key, e.parameter.data);
  // Writes are also accepted over GET (JSONP) so they work when the browser
  // blocks reading a cross-origin POST response.
  if (action === 'add') return _addCall(_parse(e.parameter.data), e.parameter.tab || tab);
  if (action === 'update') return _updateCall(e.parameter.ucn, _parse(e.parameter.patch), e.parameter.tab || tab);
  // Call reporting (Reporting-N tab): fetch/upsert a report by UC Number.
  if (action === 'reportget') return _getReport(e.parameter.ucn);
  if (action === 'report') return _saveReport(e.parameter.ucn, _parse(e.parameter.patch));
  // Generic tab helpers (spare consumption -> v2Consumption, feedback -> v2Feedback).
  if (action === 'tabmeta') return _tabMeta(e.parameter.tab, e.parameter.book);
  if (action === 'tabappend') return _tabAppend(e.parameter.tab, _parse(e.parameter.data), e.parameter.book);
  // Master lists (Party / Product / Standard Complaint / Call Type ...): the
  // distinct values of a configured master column, for form dropdowns.
  if (action === 'master') return _master(e.parameter.name, Number(e.parameter.limit) || 0);
  if (action === 'masters') return { ok: true, registry: _masters() };
  if (action === 'setmasters') return _setMasters(_parse(e.parameter.data));
  return { ok: false, error: 'Unknown action: ' + action };
}

function doPost(e) {
  try {
    var body = {};
    if (e && e.postData && e.postData.contents) body = JSON.parse(e.postData.contents);
    var action = body.action || 'add';
    if (action === 'add') return _json(_addCall(body.call || {}, body.tab || ''));
    if (action === 'update') return _json(_updateCall(body.ucn, body.patch || {}, body.tab || ''));
    if (action === 'reportget') return _json(_getReport(body.ucn));
    if (action === 'report') return _json(_saveReport(body.ucn, body.patch || {}));
    if (action === 'tabmeta') return _json(_tabMeta(body.tab, body.book));
    if (action === 'tabappend') return _json(_tabAppend(body.tab, body.data || {}, body.book));
    if (action === 'upload') return _json(_uploadReport(body));
    if (action === 'driveupload') return _json(_driveUpload(body));
    if (action === 'ffrpdfsave') return _json(_ffrPdfSave(body));
    if (action === 'sheetexport') return _json(_sheetExport(body));
    if (action === 'master') return _json(_master(body.name, Number(body.limit) || 0));
    if (action === 'masters') return _json({ ok: true, registry: _masters() });
    if (action === 'setmasters') return _json(_setMasters(body.data || {}));
    return _json({ ok: false, error: 'Unknown action: ' + action });
  } catch (err) {
    return _json({ ok: false, error: String(err) });
  }
}

// ---------------------------------------------------------------------------
// Core operations
// ---------------------------------------------------------------------------
function _ping(tab) {
  var sheet = _registerSheet(tab);
  var headers = _headers(sheet);
  return {
    ok: true,
    sheet: sheet.getName(),
    headers: headers,
    count: Math.max(0, sheet.getLastRow() - 1),
    tabs: _tabNames(),
  };
}

// All tab names + headers + row counts (introspection, for picking the right tab).
function _tabs() {
  var ss = SpreadsheetApp.openById(_cfg('register'));
  var sheets = ss.getSheets();
  var out = [];
  for (var i = 0; i < sheets.length; i++) {
    out.push({ name: sheets[i].getName(), rows: Math.max(0, sheets[i].getLastRow() - 1), headers: _headers(sheets[i]) });
  }
  return out;
}

function _tabNames() {
  return SpreadsheetApp.openById(_cfg('register')).getSheets().map(function (s) { return s.getName(); });
}

function _list(type, limit, tab, book) {
  var sheet = book ? _bookSheet(book, tab) : _registerSheet(tab);
  var headers = _headers(sheet);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var typeIdx = headers.indexOf(CALLTYPE_HEADER);
  // Without a type filter, read only the newest `limit` rows instead of the
  // whole tab — keeps reads fast when a register holds thousands of rows.
  var startRow = 2, numRows = last - 1;
  if (!type && limit && numRows > limit) { numRows = limit; startRow = last - limit + 1; }
  var values = sheet.getRange(startRow, 1, numRows, headers.length).getValues();
  var out = [];
  for (var i = values.length - 1; i >= 0; i--) {
    var r = values[i];
    if (type && typeIdx >= 0 && String(r[typeIdx]).toUpperCase().indexOf(type.toUpperCase()) === -1) continue;
    var obj = {};
    for (var c = 0; c < headers.length; c++) obj[headers[c]] = _cell(r[c]);
    out.push(obj);
    if (limit && out.length >= limit) break;
  }
  return out;
}

function _addCall(call, tab) {
  var lock = LockService.getScriptLock();
  lock.waitLock(20000); // serialise UCN assignment
  try {
    var sheet = _registerSheet(tab);
    var headers = _headers(sheet);
    var now = new Date();
    var callType = call[CALLTYPE_HEADER] || 'FIELD';
    var ucn = _nextUcn(sheet, headers, callType, now);

    var record = {};
    for (var k in call) record[k] = call[k];
    record[UCN_HEADER] = ucn;
    record[CALLTYPE_HEADER] = callType;
    if (!record[REGDATE_HEADER]) record[REGDATE_HEADER] = _fmt(now, 'dd-MMM-yyyy HH:mm:ss');

    var row = headers.map(function (h) { return record[h] != null ? record[h] : ''; });
    sheet.appendRow(row);

    var obj = {};
    for (var c = 0; c < headers.length; c++) obj[headers[c]] = _cell(row[c]);
    return { ok: true, ucn: ucn, row: obj };
  } finally {
    lock.releaseLock();
  }
}

function _updateCall(ucn, patch, tab) {
  if (!ucn) return { ok: false, error: 'ucn required' };
  var sheet = _registerSheet(tab);
  var headers = _headers(sheet);
  var ucnIdx = headers.indexOf(UCN_HEADER);
  var last = sheet.getLastRow();
  var col = sheet.getRange(2, ucnIdx + 1, last - 1, 1).getValues();
  for (var i = 0; i < col.length; i++) {
    if (String(col[i][0]) === String(ucn)) {
      var rowNum = i + 2;
      for (var h in patch) {
        var ci = headers.indexOf(h);
        if (ci >= 0) sheet.getRange(rowNum, ci + 1).setValue(patch[h]);
      }
      return { ok: true, ucn: ucn };
    }
  }
  return { ok: false, error: 'UCN not found: ' + ucn };
}

// ---------------------------------------------------------------------------
// Call reporting (Reporting-N tab). A report is stored per call, keyed by UC
// Number. reportget returns the tab headers (so the app can build the form)
// plus the existing report row for a UCN (empty if none yet). report upserts:
// it updates the matching row in place, or appends a new row carrying the UCN.
// ---------------------------------------------------------------------------
function _reportSheet() {
  var ss = SpreadsheetApp.openById(_cfg('register'));
  var s = ss.getSheetByName(REPORT_TAB);
  if (!s) throw new Error('Reporting tab "' + REPORT_TAB + '" not found in the Call Register.');
  return s;
}

function _getReport(ucn) {
  var sheet = _reportSheet();
  var headers = _headers(sheet);
  var row = {};
  var ucnIdx = headers.indexOf(UCN_HEADER);
  var last = sheet.getLastRow();
  if (ucn && ucnIdx >= 0 && last >= 2) {
    var col = sheet.getRange(2, ucnIdx + 1, last - 1, 1).getValues();
    for (var i = 0; i < col.length; i++) {
      if (String(col[i][0]) === String(ucn)) {
        var vals = sheet.getRange(i + 2, 1, 1, headers.length).getValues()[0];
        for (var c = 0; c < headers.length; c++) row[headers[c]] = _cell(vals[c]);
        break;
      }
    }
  }
  return { ok: true, headers: headers, row: row };
}

function _saveReport(ucn, patch) {
  if (!ucn) return { ok: false, error: 'ucn required' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = _reportSheet();
    var headers = _headers(sheet);
    var ucnIdx = headers.indexOf(UCN_HEADER);
    if (ucnIdx < 0) return { ok: false, error: 'Reporting tab has no "' + UCN_HEADER + '" column.' };
    var last = sheet.getLastRow();
    if (last >= 2) {
      var col = sheet.getRange(2, ucnIdx + 1, last - 1, 1).getValues();
      for (var i = 0; i < col.length; i++) {
        if (String(col[i][0]) === String(ucn)) {
          var rowNum = i + 2;
          for (var h in patch) {
            var ci = headers.indexOf(h);
            if (ci >= 0) sheet.getRange(rowNum, ci + 1).setValue(patch[h]);
          }
          return { ok: true, ucn: ucn, mode: 'updated' };
        }
      }
    }
    // No existing report for this UCN — append a new row carrying the UCN.
    var record = {};
    for (var k in patch) record[k] = patch[k];
    record[UCN_HEADER] = ucn;
    var newRow = headers.map(function (h) { return record[h] != null ? record[h] : ''; });
    sheet.appendRow(newRow);
    return { ok: true, ucn: ucn, mode: 'appended' };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// Generic tab helpers — used by the call-report sub-forms: spare consumption
// (v2Consumption) and customer feedback (v2Feedback). A `book` selects the
// spreadsheet: '' / 'register' → the Call Register; any other value resolves to
// a script-property cfg_<book> spreadsheet id if one has been set.
// ---------------------------------------------------------------------------
// Resolve a book name to a spreadsheet: a CFG_KEYS entry (register / prodmaster /
// partymaster / usermaster / crn / sparereq / consumption / feedback), else a
// cfg_<book> script property, else the Call Register.
function _bookSS(book) {
  if (book && CFG_KEYS[book]) return SpreadsheetApp.openById(_cfg(book));
  var pid = book ? PropertiesService.getScriptProperties().getProperty('cfg_' + book) : '';
  return pid ? SpreadsheetApp.openById(pid) : SpreadsheetApp.openById(_cfg('register'));
}

function _bookSheet(book, tab) {
  var ss = _bookSS(book);
  if (tab) {
    var s = ss.getSheetByName(tab);
    if (!s) throw new Error('Tab "' + tab + '" not found in the ' + (book || 'register') + ' book.');
    return s;
  }
  // No tab given: prefer a sheet whose name hints at the book (e.g. a
  // "…Consumption…"/"…Feedback…" tab), else the first sheet.
  var sheets = ss.getSheets();
  if (book) {
    var hint = String(book).toLowerCase();
    for (var i = 0; i < sheets.length; i++) {
      if (String(sheets[i].getName()).toLowerCase().indexOf(hint) >= 0) return sheets[i];
    }
  }
  return sheets[0];
}

function _tabMeta(tab, book) {
  if (!tab && !book) return { ok: false, error: 'tab or book required' };
  return { ok: true, headers: _headers(_bookSheet(book, tab)) };
}

function _tabAppend(tab, data, book) {
  if (!tab && !book) return { ok: false, error: 'tab or book required' };
  if (!data) return { ok: false, error: 'no data' };
  var lock = LockService.getScriptLock();
  lock.waitLock(20000);
  try {
    var sheet = _bookSheet(book, tab);
    var headers = _headers(sheet);
    var row = headers.map(function (h) { return data[h] != null ? data[h] : ''; });
    sheet.appendRow(row);
    return { ok: true };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// Master value lists — the distinct values of a configured column, used to fill
// form dropdowns (Party, Product, Standard Complaint, Call Type, ...). The
// registry lives in a single script property `cfg_MASTERS` (JSON) so masters
// can be pointed at any sheet/tab/column from Admin Config without a redeploy:
//   { "complaint": { "id":"<sheetId>", "tab":"...", "col":"Standard Complaint" },
//     "calltype":  { "id":"<sheetId>", "tab":"...", "col":"Call Type" } }
// Each entry may use `id` (explicit spreadsheet id) or `book` (a cfg key such as
// partymaster / prodmaster / register). Party & Product work by default.
// ---------------------------------------------------------------------------
function _masters() {
  var raw = PropertiesService.getScriptProperties().getProperty('cfg_MASTERS');
  var reg = {};
  try { reg = raw ? JSON.parse(raw) : {}; } catch (e) { reg = {}; }
  if (!reg.party) reg.party = { book: 'partymaster', col: PARTY_NAME_HEADER };
  if (!reg.product) reg.product = { book: 'prodmaster', col: 'Item Name' };
  // Masters that live in "200 All Masters" (each identified by its column header;
  // the tab is located automatically when no tab is given).
  var ALLM = '1bhpInqMlfmbsqtWm6s6CwOhTHdGruDAe672I275xGEE';
  if (!reg.complaint) reg.complaint = { id: ALLM, tab: 'Standard Complaint', col: 'Complaint Name' };
  if (!reg.calltype) reg.calltype = { id: ALLM, col: 'Call Type' };
  if (!reg.pendingreason) reg.pendingreason = { id: ALLM, col: 'Call Pending Reason Name' };
  if (!reg.cancelreason) reg.cancelreason = { id: ALLM, col: 'Call Cancel Reason Name' };
  // Spare parts list from ITEM Master — "Item Details" (Code|Name), Active only.
  if (!reg.spare) reg.spare = { book: 'itemmaster', tab: 'ITEM Master', col: 'Item Details', whereCol: 'Active/Inactive?', whereVal: 'Active' };
  // Customer feedback rating scale (Excellent / Good / Average / Poor).
  if (!reg.feedbackrating) reg.feedbackrating = { id: ALLM, tab: 'Feedback', col: 'Feedback' };
  return reg;
}

function _setMasters(data) {
  // Merge the provided entries into the registry (empty/absent entries kept).
  var reg = _masters();
  for (var k in data) { if (data[k]) reg[k] = data[k]; }
  PropertiesService.getScriptProperties().setProperty('cfg_MASTERS', JSON.stringify(reg));
  return { ok: true, registry: reg };
}

function _masterSS(m) {
  if (m.id) return SpreadsheetApp.openById(m.id);
  if (m.book) {
    if (CFG_KEYS[m.book]) return SpreadsheetApp.openById(_cfg(m.book));
    var pid = PropertiesService.getScriptProperties().getProperty('cfg_' + m.book);
    if (pid) return SpreadsheetApp.openById(pid);
  }
  return SpreadsheetApp.openById(_cfg('register'));
}

function _master(name, limit) {
  if (!name) return { ok: false, error: 'name required' };
  var m = _masters()[name];
  if (!m || !m.col) return { ok: false, error: 'Master not configured: ' + name };
  var ss = _masterSS(m);
  var sheet = m.tab ? ss.getSheetByName(m.tab) : null;
  if (m.tab && !sheet) return { ok: false, error: 'Tab "' + m.tab + '" not found for master ' + name };
  if (!sheet) {
    // No tab given: pick the first sheet that has the column.
    var all = ss.getSheets();
    for (var i = 0; i < all.length; i++) { if (_headers(all[i]).indexOf(m.col) >= 0) { sheet = all[i]; break; } }
    if (!sheet) sheet = ss.getActiveSheet();
  }
  var headers = _headers(sheet);
  var ci = headers.indexOf(m.col);
  if (ci < 0) return { ok: false, error: 'Column "' + m.col + '" not found for master ' + name };
  var last = sheet.getLastRow();
  if (last < 2) return { ok: true, values: [], col: m.col };
  // Optional filter: only rows where whereCol == whereVal (e.g. Active items).
  var wi = m.whereCol ? headers.indexOf(m.whereCol) : -1;
  var want = String(m.whereVal == null ? '' : m.whereVal).trim().toLowerCase();
  var vals = sheet.getRange(2, 1, last - 1, headers.length).getValues();
  var seen = {}, out = [];
  for (var r = 0; r < vals.length; r++) {
    if (wi >= 0 && want && String(vals[r][wi]).trim().toLowerCase() !== want) continue;
    var v = String(vals[r][ci]).trim();
    if (v && !seen[v]) { seen[v] = 1; out.push(v); }
  }
  out.sort();
  if (limit && out.length > limit) out = out.slice(0, limit);
  return { ok: true, values: out, col: m.col };
}

// ---------------------------------------------------------------------------
// Manual report upload — store the file in Drive and write its link into the
// report's column on Reporting-N (keyed by UCN). POSTed as base64 so the file
// travels in the request body. The browser can't read this response (opaque
// cross-origin), so the app confirms by re-reading the report afterwards.
// ---------------------------------------------------------------------------
// ---------------------------------------------------------------------------
// WHERE A FILE GOES — one shared drive, five folders, chosen by what the file IS.
//
// The user, 2026-09-20: "RE-route the File Storage ... Map it to the appropriate
// folders". Everything used to land in ONE flat folder, which is why a Field
// report, an Installation KYC and a PM report were indistinguishable the moment
// they were uploaded. Storage is now the AIR LIQUIDE "Reports" shared drive and
// each kind of document gets the folder that already exists for it.
//
// RESOLVED BY NAME, NOT BY A PASTED ID, and that is the load-bearing decision:
// a shared drive's subfolder ids cannot be read from outside the drive, so an
// id copied off a screenshot is a GUESS — and a wrong one does not fail, it
// files the document somewhere nobody thinks to look. The names below are the
// folders as that drive lists them. Each id is resolved once and remembered in
// script properties, so this costs one lookup per folder per deployment, and a
// remembered id that stops resolving (folder moved, renamed, deleted) is
// dropped and looked up again rather than trusted.
//
// A KEY THAT CANNOT BE RESOLVED FALLS BACK TO THE DRIVE ROOT — never to an
// error and never to nothing. Losing an engineer's signed report is worse than
// filing it one level up, and the root is still inside the shared drive.
// ---------------------------------------------------------------------------
var DRIVE_ROOT_ID = '0AEcWDaijkhs_Uk9PVA';   // "Reports" shared drive (AIR LIQUIDE)

var DRIVE_FOLDERS = {
  field:        'Field Reports',          // a Field call's service report
  installation: 'Installation Reports',   // an Installation call's report
  pm:           'PM Reports',             // a PM call's report
  kyc:          'KYC',                    // Call Request -> KYC
  additional:   'Additional Reports',     // Call Request -> Installation Report
  indoor:       'INDOOR Service Reports', // an Indoor Service job's signed service report (2026-10-03)
  transfer:     'Ownership Transfers',    // papers kept with an ownership transfer (2026-10-06)
  stocktransfer: 'Stock Transfers',       // files kept with a stock transfer (2026-10-13)
  materialreturn: 'Material Returns'      // files kept with a material return (2026-10-13)
};

// The flat folder everything went to before today. STILL READ, NEVER WRITTEN:
// every report uploaded until now lives in it, and dropping it from here would
// make all of them unservable through `drivefile` — see _isAppDocument.
var REPORT_FOLDER_ID = '1-46Ud9j3mXnInzlYr_zfFGEL-xx4z2La';

function _legacyFolder() {
  try { return DriveApp.getFolderById(REPORT_FOLDER_ID); }
  catch (e) {
    var name = 'RITHI Manual Reports';
    var it = DriveApp.getFoldersByName(name);
    return it.hasNext() ? it.next() : DriveApp.createFolder(name);
  }
}

function _driveRoot() {
  try { return DriveApp.getFolderById(DRIVE_ROOT_ID); } catch (e) { return null; }
}

// The id of one mapped folder, remembered between runs. '' when the drive or
// the folder is out of reach — the caller falls back, it does not throw.
function _folderIdFor(key) {
  var name = DRIVE_FOLDERS[key];
  if (!name) return '';
  var props = null, cached = '';
  try { props = PropertiesService.getScriptProperties(); cached = props.getProperty('folder_' + key) || ''; }
  catch (e) { /* properties optional */ }
  if (cached) {
    try { DriveApp.getFolderById(cached); return cached; }
    catch (e) { try { if (props) props.deleteProperty('folder_' + key); } catch (e2) { /* ignore */ } }
  }
  var root = _driveRoot();
  if (!root) return '';
  var it = root.getFoldersByName(name);
  if (!it.hasNext()) return '';
  var id = it.next().getId();
  try { if (props) props.setProperty('folder_' + key, id); } catch (e) { /* properties optional */ }
  return id;
}

// The named folder, else the drive root, else the flat folder this system used
// before — in that order, so an upload is never lost.
function _driveFolder(key) {
  var id = key ? _folderIdFor(key) : '';
  if (id) { try { return DriveApp.getFolderById(id); } catch (e) { /* fall through */ } }
  return _driveRoot() || _legacyFolder();
}

// WHICH FOLDER A VISIT REPORT BELONGS IN, read off the UCN. `next_ucn` builds
// <YY><MonthLetter><DD><TypeLetter><nnnn>, so the SIXTH character is the type:
// I installation, P PM, anything else field. Mirrors call_table_for() in SQL.
function _folderKeyForUcn(ucn) {
  var t = String(ucn || '').charAt(5).toUpperCase();
  if (t === 'I') return 'installation';
  if (t === 'P') return 'pm';
  return 'field';
}

function _uploadReport(body) {
  var ucn = body.ucn;
  var column = body.column || 'Manual Report';
  var b64 = body.dataBase64 || '';
  if (!ucn || !b64) return { ok: false, error: 'ucn and file required' };
  var bytes = Utilities.base64Decode(b64);
  var blob = Utilities.newBlob(bytes, body.mimeType || 'application/octet-stream', body.filename || ('report-' + ucn));
  // The caller may name the folder; otherwise the UCN says which call this is.
  var file = _driveFolder(body.folder || _folderKeyForUcn(ucn)).createFile(blob);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* domain policy may forbid */ }
  var url = file.getUrl();
  var patch = {}; patch[column] = url;
  _saveReport(ucn, patch); // link the file into the report row
  return { ok: true, url: url };
}

// ---------------------------------------------------------------------------
// Generic Drive upload — stores a file and returns its link WITHOUT writing to
// a sheet. Used by Request Call Registration (Installation Report / KYC), which
// has no UCN yet. The browser can't read the POST response, so the client sends
// a `ref` and picks the link up afterwards with the `driveref` GET action.
// ---------------------------------------------------------------------------
// A folder that overrides the mapping entirely, for a deployment that wants one
// place for the request documents. Empty is the normal case: `body.folder`
// decides, and Request Call Registration sends 'kyc' or 'additional'.
var REQUEST_DOC_FOLDER_ID = '';

function _driveUpload(body) {
  var b64 = body.dataBase64 || '';
  if (!b64) return { ok: false, error: 'file required' };
  var name = body.filename || ('upload-' + Date.now());
  if (body.prefix) name = String(body.prefix).replace(/[\\/:*?"<>|]/g, '-').slice(0, 80) + ' - ' + name;
  var bytes = Utilities.base64Decode(b64);
  var blob = Utilities.newBlob(bytes, body.mimeType || 'application/octet-stream', name);
  // WHICH FOLDER: whatever the caller asked for. An unknown key is not an
  // error — _driveFolder falls back to the drive root rather than refusing a
  // document somebody is standing there waiting to attach.
  var folder = REQUEST_DOC_FOLDER_ID
    ? (function () { try { return DriveApp.getFolderById(REQUEST_DOC_FOLDER_ID); } catch (e) { return _driveFolder(body.folder); } })()
    : _driveFolder(body.folder);
  var file = folder.createFile(blob);
  try { file.setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* domain policy may forbid */ }
  var url = file.getUrl();
  if (body.ref) _putRef(String(body.ref), url);
  return { ok: true, url: url, name: name };
}

// ---------------------------------------------------------------------------
// SERVE A DOCUMENT THE APP UPLOADED, so the app can SHOW it.
//
// The user, 2026-09-08: "my org doesn't allow anyone with link can view" — so
// the setSharing() call above has been failing all along (it is wrapped in a
// catch precisely because a domain policy can forbid it), and a report is
// readable only by somebody who already has access to the folder. Embedding the
// Drive preview therefore shows Google's "you need access" page to everybody
// else, and — because the frame is cross-origin — the app cannot even tell.
//
// THIS SCRIPT ALREADY HAS THE ACCESS THE BROWSER LACKS. It is deployed
// "Execute as: Me" (DEPLOY.md), which is how it writes into the folder in the
// first place; so it can read back out of it and hand the bytes to the app.
// Nothing about the file's sharing changes, and the engineer needs no Google
// account at all.
//
// ONLY THE APP'S OWN FOLDERS. `_isAppDocument` walks the file's parents and
// refuses anything that is not in the reports folder (or the request-documents
// folder where one is configured). Without that check this action is a reader
// for the whole of the deploying account's Drive — a far larger thing than the
// service reports it exists to show. It is the one guard here that must not be
// relaxed.
//
// AND IT IS STILL AN OPEN ENDPOINT. Whoever can reach the /exec URL can ask for
// a file if they know its id — which is, in effect, the "anyone with the link"
// the domain policy forbids, arrived at from another direction. That is a
// decision for whoever owns this system rather than a detail: setting the
// ACCESS_TOKEN script property (see _authOk above) puts every request behind a
// shared secret if an open endpoint is not acceptable.
//
// BASE64 IN JSON, because ContentService cannot return arbitrary binary — the
// same shape the upload uses in the other direction. The app decodes it to a
// blob and renders that.
// ---------------------------------------------------------------------------
var DRIVE_SERVE_MAX_BYTES = 10 * 1024 * 1024;   // the upload cap, mirrored

function _driveFile(id) {
  if (!id) return { ok: false, error: 'file id required' };
  var file;
  try { file = DriveApp.getFileById(String(id)); }
  catch (err) { return { ok: false, error: 'not found, or this account cannot open it' }; }
  if (!_isAppDocument(file)) return { ok: false, error: 'not a document this app uploaded' };
  // A Google-native file (Doc/Sheet) has no original bytes; getBlob() gives a
  // PDF rendering of it, which is what a reader wants anyway.
  var size = 0;
  try { size = file.getSize(); } catch (err) { size = 0; }
  if (size > DRIVE_SERVE_MAX_BYTES) {
    return { ok: false, error: 'too large to show here (' + Math.round(size / 1024 / 1024) + ' MB) — open it in Drive' };
  }
  var blob = file.getBlob();
  return {
    ok: true,
    name: file.getName(),
    mimeType: blob.getContentType() || 'application/octet-stream',
    size: size,
    dataBase64: Utilities.base64Encode(blob.getBytes())
  };
}

// Is this file one of ours? PARENTS, not names: a name can be anything, and the
// folder a file sits in is the only thing that says the app put it there.
function _isAppDocument(file) {
  var want = {};
  // EVERY folder this app writes to, and the one it used to write to. Leaving
  // the old one out would refuse every report uploaded before the re-route —
  // they would stop opening in the app with no error to explain it.
  try { want[_legacyFolder().getId()] = true; } catch (err) { /* folder unreachable */ }
  try { var r = _driveRoot(); if (r) want[r.getId()] = true; } catch (err) { /* drive unreachable */ }
  for (var key in DRIVE_FOLDERS) {
    var id = _folderIdFor(key);
    if (id) want[id] = true;
  }
  if (REQUEST_DOC_FOLDER_ID) want[REQUEST_DOC_FOLDER_ID] = true;
  try {
    var it = file.getParents();
    while (it.hasNext()) { if (want[it.next().getId()]) return true; }
  } catch (err) { /* no access to the parents = not ours */ }
  return false;
}

// ---------------------------------------------------------------------------
// Drive lookup by FILE NAME — for the bulk report -> call mapping, which is
// recovering visit history whose attachments are still AppSheet references
// (`Reports_Images/foo.png`) rather than Drive links.
//
// Read-only, and served over GET because a GET response IS readable
// cross-origin — no ref/poll dance needed, unlike the uploads above.
//
// `names` is a newline-separated batch, so a few hundred rows resolve in a
// handful of calls instead of one call each. An AMBIGUOUS name (the same file
// name in more than one place) comes back as an empty string rather than a
// guess: attaching the wrong photo to a service record is worse than attaching
// none, and the import shows it as unresolved for a human to settle.
// ---------------------------------------------------------------------------
function _driveFind(namesRaw, folderId) {
  var names = String(namesRaw || '').split('\n')
    .map(function (n) { return n.trim(); })
    .filter(function (n) { return n.length; })
    .slice(0, 200);                       // one batch; the client pages
  if (!names.length) return { ok: false, error: 'names required' };

  var root = null;
  if (folderId) { try { root = DriveApp.getFolderById(folderId); } catch (e) { return { ok: false, error: 'folder not found: ' + folderId }; } }

  var out = {}, ambiguous = [];
  for (var i = 0; i < names.length; i++) {
    var n = names[i];
    var it = root ? root.getFilesByName(n) : DriveApp.getFilesByName(n);
    var found = [];
    while (it.hasNext() && found.length < 3) found.push(it.next());
    // A folder search only sees that folder's own files, so fall back to a
    // whole-Drive search by name when a folder was given and came up empty --
    // AppSheet nests its image folders one level down.
    if (!found.length && root) {
      var g = DriveApp.getFilesByName(n);
      while (g.hasNext() && found.length < 3) found.push(g.next());
    }
    if (found.length === 1) {
      try { found[0].setSharing(DriveApp.Access.ANYONE_WITH_LINK, DriveApp.Permission.VIEW); } catch (e) { /* domain policy may forbid */ }
      out[n] = found[0].getUrl();
    } else if (found.length > 1) {
      out[n] = '';
      ambiguous.push(n);
    } else {
      out[n] = '';
    }
  }
  return { ok: true, links: out, ambiguous: ambiguous };
}

// ref -> url hand-off. Cached for 15 min; the property copy is the fallback and
// is deleted once the client has read it, so nothing accumulates.
// ---------------------------------------------------------------------------
// SAVE AN EXPORT AS A GOOGLE SHEET (the user, 2026-10-04): "In all downloads -
// Add a provision for the user to save it as a google sheet" ... "In this
// folder, Create a folder for the user and save the export there" ... "When
// the same user is exporting for the 2nd time ... dont create again, instead
// save it in the existing folder".
//
// ONE FOLDER PER PERSON, FOUND BEFORE IT IS MADE. The folder's id is
// remembered under the person's email (script property `exportfolder_<email>`)
// so a renamed folder is still theirs; if the id is gone, a folder already
// carrying their name is adopted; only then is one created — under a lock, so
// two exports started together cannot make two folders.
//
// CELLS ARRIVE TYPED: a number, { d: serial, t: 1|0 } for a date (with or
// without time — Sheets counts serials from the same day as Excel), or text.
// Text is written under the plain-text format '@', so a Serial No made of
// digits keeps its leading zeros; dates carry dd-mmm-yyyy [hh:mm:ss].
//
// The answer goes back through the ref store `driveref` reads, as the link or
// as 'ERROR: <reason>', because the browser cannot read this POST's reply.
// ---------------------------------------------------------------------------
var EXPORT_FOLDER_ID = '1qZ0ri-iP2hovCsLEko6TeuOYwYHloFy5';

function _exportUserFolder(user) {
  var email = String((user && user.email) || '').trim().toLowerCase();
  if (!email) throw new Error('no email for the exporting user');
  var name = String((user && user.name) || '').trim();
  var folderName = (name && name.toLowerCase() !== email ? name + ' (' + email + ')' : email)
    .replace(/[\\/:*?"<>|]/g, '-').slice(0, 120);
  var props = PropertiesService.getScriptProperties();
  var key = 'exportfolder_' + email;
  var lock = LockService.getScriptLock();
  lock.waitLock(30000);
  try {
    var id = props.getProperty(key);
    if (id) {
      try { var f = DriveApp.getFolderById(id); if (!f.isTrashed()) return f; } catch (e) { /* gone: look again */ }
    }
    var root = DriveApp.getFolderById(EXPORT_FOLDER_ID);
    var it = root.getFoldersByName(folderName);
    var folder = it.hasNext() ? it.next() : root.createFolder(folderName);
    props.setProperty(key, folder.getId());
    return folder;
  } finally {
    lock.releaseLock();
  }
}

function _sheetExport(body) {
  var ref = String(body.ref || '');
  try {
    var sheets = body.sheets || [];
    if (!sheets.length) throw new Error('nothing to export');
    var folder = _exportUserFolder(body.user);
    var stamp = Utilities.formatDate(new Date(), 'Asia/Kolkata', 'dd-MMM-yyyy HH:mm:ss');
    var title = String(body.title || 'RITHI export').replace(/\.(csv|xlsx|xls)$/i, '') + ' ' + stamp;
    var ss = SpreadsheetApp.create(title);
    sheets.forEach(function (s, i) {
      var sh = i === 0 ? ss.getSheets()[0] : ss.insertSheet();
      var tabName = String(s.name || ('Sheet' + (i + 1))).replace(/[\[\]*?:\\/]/g, ' ').slice(0, 99) || ('Sheet' + (i + 1));
      try { sh.setName(tabName); } catch (e) { sh.setName(tabName + ' ' + (i + 1)); }
      var cols = (s.columns || []).map(String);
      var width = Math.max(1, cols.length);
      var values = [cols.length ? cols : ['']];
      var formats = [values[0].map(function () { return '@'; })];
      (s.rows || []).forEach(function (r) {
        var vr = [], fr = [];
        for (var c = 0; c < width; c++) {
          var v = r[c];
          if (typeof v === 'number') { vr.push(v); fr.push('General'); }
          else if (v && typeof v === 'object' && typeof v.d === 'number') { vr.push(v.d); fr.push(v.t ? 'dd-mmm-yyyy hh:mm:ss' : 'dd-mmm-yyyy'); }
          else { vr.push(v == null ? '' : String(v)); fr.push('@'); }
        }
        values.push(vr); formats.push(fr);
      });
      if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
      if (sh.getMaxRows() < values.length) sh.insertRowsAfter(sh.getMaxRows(), values.length - sh.getMaxRows());
      var range = sh.getRange(1, 1, values.length, width);
      range.setNumberFormats(formats);
      range.setValues(values);
      sh.getRange(1, 1, 1, width).setFontWeight('bold');
      sh.setFrozenRows(1);
    });
    var file = DriveApp.getFileById(ss.getId());
    file.moveTo(folder);
    var url = ss.getUrl();
    if (ref) _putRef(ref, url);
    return { ok: true, url: url };
  } catch (e) {
    var msg = 'ERROR: ' + (e && e.message ? e.message : String(e));
    if (ref) _putRef(ref, msg);
    return { ok: false, error: msg };
  }
}

function _putRef(ref, url) {
  try { CacheService.getScriptCache().put('ref_' + ref, url, 900); } catch (e) { /* cache optional */ }
  try { PropertiesService.getScriptProperties().setProperty('ref_' + ref, url); } catch (e) { /* props optional */ }
}

function _getRef(ref) {
  if (!ref) return { ok: false, error: 'ref required' };
  var url = null;
  try { url = CacheService.getScriptCache().get('ref_' + ref); } catch (e) { /* cache optional */ }
  var props = PropertiesService.getScriptProperties();
  if (!url) { try { url = props.getProperty('ref_' + ref); } catch (e) { /* props optional */ } }
  if (!url) return { ok: false, error: 'pending' };
  try { props.deleteProperty('ref_' + ref); } catch (e) { /* best effort */ }
  return { ok: true, url: url };
}

// ---------------------------------------------------------------------------
// Product Master lookup — match a query against serial / code / name / party
// and return up to `limit` matching product rows (keyed by header).
// ---------------------------------------------------------------------------
function _searchProducts(params, limit) {
  // Accept a legacy string (global q) or a params object with explicit fields.
  if (typeof params === 'string') params = { q: params };
  params = params || {};
  limit = limit || 100;
  var q = String(params.q || '').trim().toLowerCase();
  var fParty = String(params.party || '').trim().toLowerCase();
  var fProduct = String(params.product || '').trim().toLowerCase();
  var fSerial = String(params.serial || '').trim().toLowerCase();
  var fStatus = String(params.status || '').trim().toLowerCase();

  var sheet = _prodSheet();
  var headers = _headers(sheet);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var nRows = last - 1;

  var anyFilter = q || fParty || fProduct || fSerial || fStatus;

  // No filter -> browse the first `limit` products (so the view isn't blank).
  if (!anyFilter) {
    var head = sheet.getRange(2, 1, Math.min(limit, nRows), headers.length).getValues();
    var browse = [];
    for (var b = 0; b < head.length; b++) {
      var ob = {};
      for (var bc = 0; bc < headers.length; bc++) ob[headers[bc]] = _cell(head[b][bc]);
      browse.push(ob);
    }
    return browse;
  }

  // Read only the columns we need to test (ProdMaster is large).
  var col = function (h) { var i = headers.indexOf(h); return i >= 0 ? sheet.getRange(2, i + 1, nRows, 1).getValues() : null; };
  var cParty = col('Party Name'), cName = col('Item Name'), cSerial = col('Item Serial Number'), cCode = col('Item Code'), cStatus = col('Item Status');

  var out = [];
  for (var i = 0; i < nRows; i++) {
    if (fParty && !(cParty && String(cParty[i][0]).toLowerCase().indexOf(fParty) !== -1)) continue;
    if (fProduct && !(cName && String(cName[i][0]).toLowerCase().indexOf(fProduct) !== -1)) continue;
    if (fSerial && !(cSerial && String(cSerial[i][0]).toLowerCase().indexOf(fSerial) !== -1)) continue;
    if (fStatus && !(cStatus && String(cStatus[i][0]).toLowerCase() === fStatus)) continue;
    if (q) {
      var hit = false;
      var scan = [cParty, cName, cSerial, cCode];
      for (var s = 0; s < scan.length; s++) {
        if (scan[s] && String(scan[s][i][0]).toLowerCase().indexOf(q) !== -1) { hit = true; break; }
      }
      if (!hit) continue;
    }
    var rowVals = sheet.getRange(i + 2, 1, 1, headers.length).getValues()[0];
    var obj = {};
    for (var c = 0; c < headers.length; c++) obj[headers[c]] = _cell(rowVals[c]);
    out.push(obj);
    if (out.length >= limit) break;
  }
  return out;
}

function _prodSheet() {
  var ss = SpreadsheetApp.openById(_cfg('prodmaster'));
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (_headers(sheets[i]).indexOf(PROD_SERIAL_HEADER) >= 0) return sheets[i];
  }
  return ss.getActiveSheet();
}

function _partySheet() {
  var ss = SpreadsheetApp.openById(_cfg('partymaster'));
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (_headers(sheets[i]).indexOf(PARTY_NAME_HEADER) >= 0) return sheets[i];
  }
  return ss.getActiveSheet();
}

// Distinct non-empty values of one column in the given sheet.
function _distinctFrom(sheet, header) {
  var headers = _headers(sheet);
  var ci = headers.indexOf(header);
  var last = sheet.getLastRow();
  if (ci < 0 || last < 2) return [];
  var col = sheet.getRange(2, ci + 1, last - 1, 1).getValues();
  var seen = {}, out = [];
  for (var i = 0; i < col.length; i++) {
    var v = String(col[i][0]).trim();
    if (v && !seen[v]) { seen[v] = 1; out.push(v); }
  }
  out.sort();
  return out;
}

// Distinct values of `header` where `whereHeader` == whereVal (Product for a Party).
function _distinctWhere(header, whereHeader, whereVal) {
  whereVal = String(whereVal || '').trim();
  var sheet = _prodSheet();
  var headers = _headers(sheet);
  var ci = headers.indexOf(header), wi = headers.indexOf(whereHeader);
  var last = sheet.getLastRow();
  if (ci < 0 || wi < 0 || last < 2 || !whereVal) return [];
  var n = last - 1;
  var colV = sheet.getRange(2, ci + 1, n, 1).getValues();
  var colW = sheet.getRange(2, wi + 1, n, 1).getValues();
  var seen = {}, out = [];
  for (var i = 0; i < n; i++) {
    if (String(colW[i][0]).trim() !== whereVal) continue;
    var v = String(colV[i][0]).trim();
    if (v && !seen[v]) { seen[v] = 1; out.push(v); }
  }
  out.sort();
  return out;
}

// Full product rows for a Party (+ optional Product), for the Serial dropdown.
function _items(party, product, limit) {
  party = String(party || '').trim();
  product = String(product || '').trim();
  limit = limit || 200;
  var sheet = _prodSheet();
  var headers = _headers(sheet);
  var pi = headers.indexOf('Party Name'), ni = headers.indexOf('Item Name');
  var last = sheet.getLastRow();
  if (pi < 0 || last < 2 || !party) return [];
  var n = last - 1;
  var colP = sheet.getRange(2, pi + 1, n, 1).getValues();
  var colN = ni >= 0 ? sheet.getRange(2, ni + 1, n, 1).getValues() : null;
  var out = [];
  for (var i = 0; i < n; i++) {
    if (String(colP[i][0]).trim() !== party) continue;
    if (product && colN && String(colN[i][0]).trim() !== product) continue;
    var rowVals = sheet.getRange(i + 2, 1, 1, headers.length).getValues()[0];
    var obj = {};
    for (var c = 0; c < headers.length; c++) obj[headers[c]] = _cell(rowVals[c]);
    out.push(obj);
    if (out.length >= limit) break;
  }
  return out;
}

// ---------------------------------------------------------------------------
// UCN — 26 + monthLetter(A=Jan..L=Dec) + DD + typeLetter(F/I) + 4-digit seq
// The sequence resets per calendar day + call type, matching the existing sheet.
// ---------------------------------------------------------------------------
function _nextUcn(sheet, headers, callType, when) {
  var yy = _fmt(when, 'yy');
  var monthLetter = String.fromCharCode(65 + when.getMonth()); // 0=Jan -> 'A'
  var dd = _fmt(when, 'dd');
  var typeLetter = _typeLetter(callType);
  var prefix = yy + monthLetter + dd + typeLetter; // e.g. 26A02F
  var ucnIdx = headers.indexOf(UCN_HEADER);
  var last = sheet.getLastRow();
  var max = 0;
  if (last >= 2 && ucnIdx >= 0) {
    var col = sheet.getRange(2, ucnIdx + 1, last - 1, 1).getValues();
    for (var i = 0; i < col.length; i++) {
      var v = String(col[i][0]);
      if (v.indexOf(prefix) === 0) {
        var n = parseInt(v.substring(prefix.length), 10);
        if (!isNaN(n) && n > max) max = n;
      }
    }
  }
  return prefix + _pad(max + 1, 4);
}

function _typeLetter(callType) {
  var t = String(callType || '').toUpperCase();
  if (t.indexOf('INSTALL') === 0) return 'I';
  if (t.indexOf('FIELD') === 0) return 'F';
  return t.charAt(0) || 'F';
}

// ---------------------------------------------------------------------------
// User Master login. Passwords are stored as salted SHA-256 hashes in the
// script's private properties (never written into the sheet). Only users with
// Validity = TRUE may log in. First login (no password yet) returns
// needsPassword so the app can prompt to set one.
// ---------------------------------------------------------------------------
function _auth(mode, id, password) {
  mode = mode || 'login';
  id = String(id || '').trim().toLowerCase();
  if (!id) return { ok: false, error: 'id required' };
  var u = _findUser(id);
  if (!u) return { ok: false, error: 'not_found' };
  if (String(u[USER_VALIDITY_HEADER]).toUpperCase() !== 'TRUE') return { ok: false, error: 'inactive' };

  var props = PropertiesService.getScriptProperties();
  var key = 'pw_' + _userKey(u);
  if (mode === 'setpassword') {
    var pw = String(password || '');
    if (pw.length < 5) return { ok: false, error: 'weak' };
    props.setProperty(key, _hash(pw));
    return { ok: true, user: _userPublic(u) };
  }
  var stored = props.getProperty(key);
  if (!stored) return { ok: true, needsPassword: true, user: _userPublic(u) };
  if (_hash(String(password || '')) !== stored) return { ok: false, error: 'bad_password' };
  return { ok: true, user: _userPublic(u) };
}

// All User Master rows (irrespective of Validity), optionally filtered by q.
function _users(q, limit) {
  q = String(q || '').trim().toLowerCase();
  limit = limit || 300;
  var sheet = _userSheet();
  var headers = _headers(sheet);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var ni = headers.indexOf(USER_NAME_HEADER);
  var searchIdx = [USER_NAME_HEADER, USER_EMAIL_HEADER, USER_GMAIL_HEADER, 'REGION', 'Designation', 'RM', 'RGM']
    .map(function (h) { return headers.indexOf(h); })
    .filter(function (i) { return i >= 0; });
  var vals = sheet.getRange(2, 1, last - 1, headers.length).getValues();
  var out = [];
  for (var i = 0; i < vals.length; i++) {
    if (ni >= 0 && !String(vals[i][ni]).trim()) continue; // skip blank rows
    if (q) {
      var hit = false;
      for (var s = 0; s < searchIdx.length; s++) {
        if (String(vals[i][searchIdx[s]]).toLowerCase().indexOf(q) !== -1) { hit = true; break; }
      }
      if (!hit) continue;
    }
    var o = {};
    for (var c = 0; c < headers.length; c++) o[headers[c]] = _cell(vals[i][c]);
    out.push(o);
    if (out.length >= limit) break;
  }
  return out;
}

function _userSheet() {
  var ss = SpreadsheetApp.openById(_cfg('usermaster'));
  var sheets = ss.getSheets();
  for (var i = 0; i < sheets.length; i++) {
    if (_headers(sheets[i]).indexOf(USER_EMAIL_HEADER) >= 0) return sheets[i];
  }
  return ss.getActiveSheet();
}

function _findUser(id) {
  var sheet = _userSheet();
  var headers = _headers(sheet);
  var ei = headers.indexOf(USER_EMAIL_HEADER), gi = headers.indexOf(USER_GMAIL_HEADER);
  var last = sheet.getLastRow();
  if (last < 2) return null;
  var vals = sheet.getRange(2, 1, last - 1, headers.length).getValues();
  for (var i = 0; i < vals.length; i++) {
    var em = ei >= 0 ? String(vals[i][ei]).trim().toLowerCase() : '';
    var gm = gi >= 0 ? String(vals[i][gi]).trim().toLowerCase() : '';
    if (em === id || gm === id) {
      var o = {};
      for (var c = 0; c < headers.length; c++) o[headers[c]] = _cell(vals[i][c]);
      return o;
    }
  }
  return null;
}

function _userKey(u) {
  return String(u[USER_EMAIL_HEADER] || u[USER_GMAIL_HEADER] || '').trim().toLowerCase();
}

function _userPublic(u) {
  return {
    name: u[USER_NAME_HEADER] || '',
    email: u[USER_EMAIL_HEADER] || '',
    gmail: u[USER_GMAIL_HEADER] || '',
    designation: u['Designation'] || '',
    region: u['REGION'] || '',
    rm: u['RM'] || '',
    rgm: u['RGM'] || '',
  };
}

function _hash(pw) {
  var raw = Utilities.computeDigest(Utilities.DigestAlgorithm.SHA_256, 'rithi$' + pw, Utilities.Charset.UTF_8);
  return raw.map(function (b) {
    var v = (b < 0 ? b + 256 : b).toString(16);
    return v.length === 1 ? '0' + v : v;
  }).join('');
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function _registerSheet(tab) {
  // Standalone script: open the Call Register by ID (no active spreadsheet).
  var ss = SpreadsheetApp.openById(_cfg('register'));
  // If a specific tab is requested, use it.
  if (tab) {
    var named = ss.getSheetByName(tab);
    if (named) return named;
  }
  var sheets = ss.getSheets();
  // Otherwise prefer the tab whose header row contains the UCN column.
  for (var i = 0; i < sheets.length; i++) {
    var h = _headers(sheets[i]);
    if (h.indexOf(UCN_HEADER) >= 0) return sheets[i];
  }
  return ss.getActiveSheet();
}

function _headers(sheet) {
  var lastCol = sheet.getLastColumn();
  if (lastCol < 1) return [];
  return sheet.getRange(1, 1, 1, lastCol).getValues()[0].map(function (h) { return String(h).trim(); });
}

function _cell(v) {
  if (v instanceof Date) return _fmt(v, 'dd-MMM-yyyy HH:mm:ss');
  return v == null ? '' : v;
}

function _fmt(d, pattern) {
  return Utilities.formatDate(d, Session.getScriptTimeZone() || 'Asia/Kolkata', pattern);
}

function _pad(n, width) {
  var s = String(n);
  while (s.length < width) s = '0' + s;
  return s;
}

function _parse(s) {
  try { return JSON.parse(s || '{}'); } catch (e) { return {}; }
}

// ---------------------------------------------------------------------------
// Backend config — sheet links stored in script properties (cfg_*), with the
// constants above as defaults. Editable + verifiable from the Admin Config UI.
// ---------------------------------------------------------------------------
var CFG_KEYS = {
  register: 'SPREADSHEET_ID',
  prodmaster: 'PRODMASTER_ID',
  partymaster: 'PARTYMASTER_ID',
  usermaster: 'USERMASTER_ID',
  crn: 'CRN_ID',
  sparereq: 'SPAREREQ_ID',
  consumption: 'CONSUMPTION_ID',
  feedback: 'FEEDBACK_ID',
  itemmaster: 'ITEMMASTER_ID',
};
var CFG_DEFAULTS = {
  register: SPREADSHEET_ID,
  prodmaster: PRODMASTER_ID,
  partymaster: PARTYMASTER_ID,
  usermaster: USERMASTER_ID,
  crn: CRN_ID,
  sparereq: SPAREREQ_ID,
  consumption: CONSUMPTION_ID,
  feedback: FEEDBACK_ID,
  itemmaster: ITEMMASTER_ID,
};
function _cfg(name) {
  var v = PropertiesService.getScriptProperties().getProperty('cfg_' + CFG_KEYS[name]);
  return v || CFG_DEFAULTS[name];
}
function _getConfig() {
  var o = {};
  for (var k in CFG_KEYS) o[k] = _cfg(k);
  return o;
}
function _setConfig(data) {
  var props = PropertiesService.getScriptProperties();
  for (var k in CFG_KEYS) {
    if (data[k] != null && String(data[k]).trim()) props.setProperty('cfg_' + CFG_KEYS[k], String(data[k]).trim());
  }
  return { ok: true, config: _getConfig() };
}
function _openName(id) {
  try {
    var ss = SpreadsheetApp.openById(id);
    return { ok: true, name: ss.getName(), tabs: ss.getSheets().map(function (s) { return s.getName(); }) };
  } catch (e) {
    return { ok: false, error: String(e) };
  }
}
function _configCheck() {
  var c = _getConfig();
  var out = {};
  for (var k in c) out[k] = _openName(c[k]);
  return out;
}

// ---------------------------------------------------------------------------
// Call Registration Request workflow.
// ---------------------------------------------------------------------------
function _crnSheet(name) {
  return SpreadsheetApp.openById(_cfg('crn')).getSheetByName(name);
}

// Data-2026 rows without a UC Number = the Hotline pending list.
function _pending(limit) {
  limit = limit || 200;
  var sheet = _crnSheet(CRN_DATA_TAB);
  if (!sheet) return [];
  var headers = _headers(sheet);
  var last = sheet.getLastRow();
  if (last < 2) return [];
  var ui = headers.indexOf(CRN_UCN_HEADER);
  var vals = sheet.getRange(2, 1, last - 1, headers.length).getValues();
  var out = [];
  for (var i = vals.length - 1; i >= 0; i--) {
    if (ui >= 0 && String(vals[i][ui]).trim() !== '') continue; // already has a UCN
    var hasData = false;
    for (var c = 0; c < headers.length; c++) { if (String(vals[i][c]).trim()) { hasData = true; break; } }
    if (!hasData) continue;
    var o = { _row: i + 2 };
    for (var c2 = 0; c2 < headers.length; c2++) o[headers[c2]] = _cell(vals[i][c2]);
    out.push(o);
    if (out.length >= limit) break;
  }
  return out;
}

function _addCrn(data) {
  var sheet = _crnSheet(CRN_REQUEST_TAB);
  if (!sheet) return { ok: false, error: 'no request tab' };
  var headers = _headers(sheet);
  if (!data['Timestamp']) data['Timestamp'] = _fmt(new Date(), 'dd-MMM-yyyy HH:mm:ss');
  var row = headers.map(function (h) { return data[h] != null ? data[h] : ''; });
  sheet.appendRow(row);
  return { ok: true };
}

// Back-fill a UC Number into a Data-2026 row (identified by its sheet row).
function _setUcn(rowNum, ucn) {
  var sheet = _crnSheet(CRN_DATA_TAB);
  if (!sheet) return { ok: false, error: 'no Data tab' };
  var headers = _headers(sheet);
  var ui = headers.indexOf(CRN_UCN_HEADER);
  if (ui < 0) return { ok: false, error: 'no UC Number column' };
  var r = Number(rowNum);
  if (!r || r < 2) return { ok: false, error: 'bad row' };
  sheet.getRange(r, ui + 1).setValue(ucn);
  return { ok: true };
}

function _getView(key) {
  if (!key) return null;
  var v = PropertiesService.getScriptProperties().getProperty('view_' + key);
  return v ? _parse(v) : null;
}

function _setView(key, data) {
  if (!key) return { ok: false, error: 'key required' };
  PropertiesService.getScriptProperties().setProperty('view_' + key, String(data || '{}'));
  return { ok: true };
}

// ===========================================================================
// DCCR MIRROR — the Daily Complaint Review Register, written to a Google Sheet.
//
//   The user, 2026-09-24: "The DCCR Register should be written to the Google
//   Sheet ... Tab 'DCCR_Mirror' ; Frequency : every 6 hrs ; Starting today by
//   10PM", and then: "DCCR - Update the CallReg google script".
//
// WHY IT LIVES HERE AND NOT IN THE APP. A browser cannot run on a schedule. The
// register lives in Supabase and the destination is a Google Sheet, so the one
// thing that can sit between them on a timer, with rights to both, is this
// script -- which already holds this operation's Sheets credentials and nothing
// else does.
//
// ----------------------------------------------------------------------------
// WHAT TO PUT IN SCRIPT PROPERTIES  (Project Settings -> Script Properties)
//
//   SUPABASE_URL        https://<project>.supabase.co
//   SUPABASE_ANON_KEY   the publishable anon key (the same one the web app
//                       ships; it is public by design and enforces nothing on
//                       its own)
//
//   ...and then ONE of these two, and the FIRST is strongly preferred:
//
//   (a)  DCCR_EMAIL / DCCR_PASSWORD
//        A REAL SUPABASE LOGIN, made for this job and nothing else, on a role
//        that can read the review register and write nothing. The script signs
//        in, gets a short-lived token, and reads AS THAT USER -- so row-level
//        security applies exactly as it does on screen, and the worst a leak of
//        this property can do is what that one account can do. Revoking it is
//        deactivating a user.
//
//   (b)  SUPABASE_SERVICE_KEY
//        The service_role key. IT BYPASSES ROW-LEVEL SECURITY ENTIRELY and can
//        read and WRITE every table in the project. This script will use it if
//        it is set, because a mirror that cannot read is useless -- but it is a
//        master key sitting in a Google project, and (a) exists so it does not
//        have to. The web app has never carried this key and must not.
//
// The script's TIMEZONE decides what "10 PM" means: set it to Asia/Kolkata in
// Project Settings, or the four runs land on somebody else's clock.
// ----------------------------------------------------------------------------
var DCCR_MIRROR_ID  = '1AclacXLGRxn21NT5JdrB1wWMsdiqJPU-K-MBlDc_gaI';
var DCCR_MIRROR_TAB = 'DCCR_Mirror';
// One small tab beside it, because a mirror nobody can tell has stopped is a
// mirror nobody can trust: it says when it last ran, how many rows it wrote and
// what went wrong if anything did. Newest first, capped.
var DCCR_STATUS_TAB = 'DCCR_Mirror_Status';
var DCCR_STATUS_KEEP = 200;
// EVERY SIX HOURS FROM 10 PM. Apps Script cannot anchor `everyHours(6)` to a
// clock time -- it starts counting from whenever the trigger was made -- so the
// schedule is four DAILY triggers instead. Apps Script fires a time-driven
// trigger within about an hour of the stated one; these are the hours it aims
// at, not a guarantee to the minute.
var DCCR_HOURS = [22, 4, 10, 16];
// PostgREST answers at most 1,000 rows however large a range asks for, and a
// FULL page says nothing about whether another exists -- so the loop below ends
// on a SHORT one. Same rule as the app's own pager, for the same reason.
var DCCR_PAGE = 1000;
// The view the Daily Complaint Review Register itself reads, so the sheet is
// the register and not a second opinion -- but OLDEST FIRST, the way the old
// DCCR tab grew downwards (the user, 2026-10-04), where the screen is newest
// first. id breaks a tie so a page boundary cannot double or drop a row.
var DCCR_VIEW  = 'field_call_review';
var DCCR_ORDER = 'reg_date.asc.nullslast,id.asc';  // OLDEST FIRST (the user, 2026-10-04)
// ONLY 2026 CALLS (the user, 2026-10-08: "In DCCR mirror, don't send old calls.
// During the scheduled run. old Calls meaning 2025 calls. Only 2026 calls should
// be sent to DCCR mirror"). The register also holds the old DCCR register's
// 2025 calls (0394/0395); the mirror reads from this registration date on. The
// tab is cleared and rewritten every run, so the first run after this change
// takes the 2025 rows off it. A call with no registration date is not a 2026
// call either, and is left out with them.
var DCCR_FROM  = '2026-01-01';

// THE COLUMNS, AND THEY ARE A COPY. `DCCR_EXPORT_COLUMNS` in src/lib/dccr.ts is
// the original -- the WRR-2026 shape, so an export pastes into that workbook
// without shifting a column -- and `npm run check:ui` compares this list with
// it KEY FOR KEY AND HEADING FOR HEADING on every run. Change one, change both;
// the check is what stops the sheet and the CSV drifting into two registers.
var DCCR_COLUMNS = [
  ['updated_by', 'Updated By'],
  ['updated_date', 'Updated Date'],
  ['sl_no', 'Sl. NO'],
  ['reg_date', 'CALL DATE'],
  ['complaint_date', 'COMPLAINT DATE'],
  ['call_number', 'Call Number'],
  ['ucn', 'UC Number'],
  ['party_name', 'CUSTOMER NAME'],
  ['city', 'PLACE'],
  ['product_name', 'PRODUCT'],
  ['serial', 'SERIAL No.'],
  ['call_type', 'CALL TYPE'],
  ['standard_complaint', 'Standard Complaint'],
  ['complaint_reported', 'NATURE OF COMPLAINT'],
  ['item_status', 'EQUIP. STATUS'],
  ['allocated_to', 'ENGINEER'],
  ['call_status', 'CALL STATUS'],
  ['pending_reason', 'CALL PENDING REASON'],
  ['warranty_number', 'WARRANTY NO'],
  ['warranty_start', 'WARRANTY START DATE'],
  ['call_details', 'CALL DETAILS'],
  ['visit_remarks', 'VISIT REMARKS'],
  ['change_product', 'CHANGE PRODUCT?'],
  ['public_health_threat', 'Public Health Threat?'],
  ['death', 'Death?'],
  ['serious_incident', 'Serious Incident?'],
  ['review1_at', 'DATE OF REVIEW 1'],
  ['review1_completed', 'Review1 Completed'],
  ['risk_to_patient', 'RISK TO PATIENT/ANY CLINICAL IMPACT'],
  ['warranty_failure', 'WARRANTY FAILURE (1YR)'],
  ['frequent_failure', 'FREQUENT FAILURE'],
  ['review2_at', 'DATE OF REVIEW 2'],
  ['review2_completed', 'Review2 Completed'],
  ['any_potential_effect', 'ANY POTENTIAL EFFECT'],
  ['action_taken', 'ACTION TAKEN'],
  ['service_observation', 'Service Dept Observation'],
  ['complaint_grouping', 'COMPLAINT GROUPING'],
  ['root_cause_keyword', 'ROOT CAUSE KEY WORD'],
  ['spare_category', 'SPARE / CONSUMABLE / CORRECTION / CALIBRATION'],
  ['review3_at', 'DATE OF REVIEW 3'],
  ['review3_completed', 'Review3 Completed'],
  ['review_status', 'Review Status'],
  ['send_email_defective_spare', 'SEND EMAIL FOR DEFECTIVE SPARE'],
  ['current_call_status', 'CURRENT CALL STATUS'],
  ['last_visit_at', 'Call Solved Date & Time'],
  ['visit_details', 'VISIT REMARKS (Reporting)'],
  ['spares_consumed', 'SPARES CONSUMED'],
  ['sw_version', 'SW Version'],
  ['sl_no_t', 'SL NO(T)'],
  ['complaint', 'Complaint'],
  ['age_days', 'Failure within how many days/yrs'],
  ['age_group', 'Failure Within Grouping'],
  ['dummy_column', 'DUMMY COLUMN'],
];

// BLANK ON PURPOSE, not "not implemented": these hold the WRR-2026 shape so a
// paste lands in the right columns. The app's own export leaves exactly these
// empty, and the two must agree.
var DCCR_BLANK = ['call_details', 'visit_remarks',
                  'change_product', 'send_email_defective_spare', 'sl_no_t',
                  'complaint', 'dummy_column'];

// THE OLD REGISTER'S FORMULA COLUMNS, written AS FORMULAS (the user,
// 2026-10-04, who supplied each one from the DCCR tab, verbatim). Each is an
// ARRAYFORMULA put in ROW 2 that fills its column downwards, so the data cells
// beneath it are written EMPTY -- a value there would stop it spreading
// ("#REF! array result was not expanded"). The tab is cleared and rewritten on
// every run, so a formula typed into it by hand would be gone by the next one:
// this list is how they survive.
//
// THE LETTERS ARE THE MIRROR'S OWN LAYOUT (DCCR_COLUMNS above, A..BA, the same
// order as the DCCR tab), and `check:ui` checks every letter a formula reads
// and writes against that list, so a column moved there cannot silently point
// a formula at the wrong data.
//
// SL NO(T) IS COPIED AS GIVEN, #REF! AND ALL. Its lookup parts were already
// broken in the old sheet, and IFERROR there falls back to TEXT(K,"0000") --
// the serial padded to four digits -- which is what it gives here too. The
// lookup it once did is not guessed at.
var DCCR_FORMULAS = {
  sl_no:         '=ARRAYFORMULA(IF(LEN(F2:F)<1,"",ROW(F2:F)-1))',
  call_details:  '=ARRAYFORMULA("CUST : "&H2:H&" , "&I2:I&CHAR(10)&"PRODUCT : "&J2:J&" ( "&K2:K&" ) "&CHAR(10)&"COMPLAINT : "&N2:N&CHAR(10)&"ENGINEER : "&P2:P)',
  visit_remarks: '=ARRAYFORMULA("VISIT REMARKS : "&char(10)&AT2:AT&char(10)&char(10)&"SPARES CONSUMED : " &char(10)&AU2:AU)',
  sl_no_t:       '=ARRAYFORMULA(if(J2:J="CPX CARE",Text(K2:K,"0000"),if(J2:J="AIR SUPPLY",Text(K2:K,"0000"),iferror((arrayformula(if(#REF!="NA",TEXT(K2:K,"0000"),iferror(TEXT((VLOOKUP((#REF!&"|CPX CARE"),#REF!,15,0)),"0000"),TEXT((VLOOKUP((#REF!&"|AIR SUPPLY"),#REF!,15,0)),"0000"))))),TEXT(K2:K,"0000")))))',
  age_days:      '=ARRAYFORMULA(DAYS360(T2:T,D2:D))',
  age_group:     '=ARRAYFORMULA(VLOOKUP(AY2:AY,BackWork!I:J,2,1))',
};

// A REAL DATE, NOT THE TEXT OF ONE. A string Excel and Sheets cannot sort,
// filter by month or subtract is the fault this project has fixed twice in the
// downloads; a mirror is read the same way. The value written is a Date and the
// COLUMN carries the format, which is the standing rule -- dd-MMM-yyyy, month
// NAMED so it cannot be read the other way round.
var DCCR_DATE_COLS = ['updated_date', 'reg_date', 'complaint_date', 'warranty_start',
                      'review1_at', 'review2_at', 'review3_at'];
var DCCR_DATETIME_COLS = ['last_visit_at'];

/** The entry point the time-driven triggers call. */
function dccrMirror() {
  var started = new Date();
  // ONE RUN AT A TIME (the Run now button on Admin Config, 2026-11-28). Apps
  // Script has one lock per script, so a DCCR run and a Product Database run
  // also wait for each other; the message says a mirror, not which.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { ok: false, error: 'A mirror run is already going -- try again in a few minutes.' };
  try {
    var rows = _dccrFetchAll();
    var written = _dccrWrite(rows);
    _dccrStatus('OK', written, started,
      _dccrFormulaFaults.length ? 'Formula not written -- ' + _dccrFormulaFaults.join(' ; ') : '');
    return { ok: true, rows: written };
  } catch (err) {
    // RECORDED, NOT SWALLOWED. A mirror that fails silently is worse than one
    // that does not exist: the sheet still holds yesterday's rows and reads as
    // current.
    _dccrStatus('FAILED', 0, started, String(err));
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/** Create the four daily triggers. Run this ONCE, by hand, from the editor. */
function installDccrMirror() {
  var made = [];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dccrMirror') ScriptApp.deleteTrigger(t);
  });
  DCCR_HOURS.forEach(function (h) {
    ScriptApp.newTrigger('dccrMirror').timeBased().atHour(h).nearMinute(0).everyDays(1).create();
    made.push(h + ':00');
  });
  return { ok: true, hours: made, timezone: Session.getScriptTimeZone() };
}

/** Remove them again. */
function removeDccrMirror() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'dccrMirror') { ScriptApp.deleteTrigger(t); n++; }
  });
  return { ok: true, removed: n };
}

// ---- reading Supabase ------------------------------------------------------

function _dccrProp(name) {
  return String(PropertiesService.getScriptProperties().getProperty(name) || '').trim();
}

/**
 * The Authorization the reads will carry.
 *
 * A SIGN-IN IS TRIED FIRST, so the mirror reads under row-level security as one
 * named account rather than past it. The service key is the fallback and says
 * so in the status tab, because "which of the two is in use" is a thing
 * somebody must be able to find out without reading the properties.
 */
function _dccrAuth() {
  var url = _dccrProp('SUPABASE_URL');
  var anon = _dccrProp('SUPABASE_ANON_KEY');
  if (!url) throw new Error('Script Property SUPABASE_URL is not set.');
  if (!anon) throw new Error('Script Property SUPABASE_ANON_KEY is not set.');

  var email = _dccrProp('DCCR_EMAIL');
  var pass = _dccrProp('DCCR_PASSWORD');
  if (email && pass) {
    var res = UrlFetchApp.fetch(url + '/auth/v1/token?grant_type=password', {
      method: 'post',
      contentType: 'application/json',
      headers: { apikey: anon },
      payload: JSON.stringify({ email: email, password: pass }),
      muteHttpExceptions: true,
    });
    var body = _parse(res.getContentText()) || {};
    if (res.getResponseCode() !== 200 || !body.access_token) {
      throw new Error('DCCR_EMAIL could not sign in: '
        + (body.error_description || body.msg || res.getContentText()).toString().slice(0, 200));
    }
    return { url: url, apikey: anon, bearer: body.access_token, as: 'signed in as ' + email };
  }

  var svc = _dccrProp('SUPABASE_SERVICE_KEY');
  if (svc) return { url: url, apikey: svc, bearer: svc, as: 'service key (bypasses row-level security)' };

  throw new Error('Set DCCR_EMAIL + DCCR_PASSWORD (preferred), or SUPABASE_SERVICE_KEY.');
}

function _dccrFetchAll() {
  var auth = _dccrAuth();
  _dccrAuthUsed = auth.as;
  var out = [];
  for (var from = 0; ; from += DCCR_PAGE) {
    var to = from + DCCR_PAGE - 1;
    var res = UrlFetchApp.fetch(
      auth.url + '/rest/v1/' + DCCR_VIEW + '?select=*&reg_date=gte.' + DCCR_FROM
        + '&order=' + encodeURIComponent(DCCR_ORDER),
      {
        method: 'get',
        headers: {
          apikey: auth.apikey,
          Authorization: 'Bearer ' + auth.bearer,
          Range: from + '-' + to,
          'Range-Unit': 'items',
        },
        muteHttpExceptions: true,
      });
    var code = res.getResponseCode();
    if (code !== 200 && code !== 206) {
      throw new Error('Supabase answered ' + code + ': ' + res.getContentText().slice(0, 300));
    }
    var page = _parse(res.getContentText()) || [];
    out = out.concat(page);
    // THE ONLY END-OF-DATA SIGNAL THERE IS. A full page may be the last one or
    // may not; a short one cannot be anything else.
    if (page.length < DCCR_PAGE) break;
    // A guard, not a limit: 200 pages is 200,000 review rows.
    if (from / DCCR_PAGE > 200) break;
  }
  return out;
}
var _dccrAuthUsed = '';

// ---- shaping ---------------------------------------------------------------

var DCCR_MON = ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun',
                'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'];

/** A Date where the value is one, the value itself where it is not. */
function _dccrDate(v) {
  var s = String(v == null ? '' : v).trim();
  if (!s) return '';
  var d = new Date(s);
  return isNaN(d.getTime()) ? s : d;
}

function _dccrText(v) { return v == null ? '' : v; }

/** ONE ROW, shaped exactly as toExportRow() in src/lib/dccr.ts shapes it. */
function _dccrRow(r, index) {
  var o = {};
  DCCR_BLANK.forEach(function (k) { o[k] = ''; });
  // 0344: the imported register's values, else the email of whoever
  // registered the call and the call's registration date.
  o.updated_by = _dccrText(r.dccr_updated_by);
  o.updated_date = _dccrDate(r.dccr_updated_date);
  o.sl_no = index + 1;
  o.reg_date = _dccrDate(r.reg_date);
  o.complaint_date = _dccrDate(r.complaint_date);
  o.call_number = _dccrText(r.call_number);
  o.ucn = _dccrText(r.ucn);
  o.party_name = _dccrText(r.party_name);
  o.city = _dccrText(r.city);
  o.product_name = _dccrText(r.product_name);
  o.serial = _dccrText(r.serial);
  o.call_type = _dccrText(r.call_type);
  o.standard_complaint = _dccrText(r.standard_complaint);
  o.complaint_reported = _dccrText(r.complaint_reported);
  o.item_status = _dccrText(r.item_status);
  o.allocated_to = _dccrText(r.allocated_to);
  o.call_status = r.last_status || r.status || '';
  o.pending_reason = _dccrText(r.pending_reason);
  o.warranty_number = _dccrText(r.warranty_number);
  o.warranty_start = _dccrDate(r.warranty_start);
  o.public_health_threat = _dccrText(r.public_health_threat);
  o.death = _dccrText(r.death);
  o.serious_incident = _dccrText(r.serious_incident);
  o.review1_at = _dccrDate(r.review1_at);
  o.review1_completed = r.review1_done ? 'Yes' : 'No';
  o.risk_to_patient = _dccrText(r.risk_to_patient);
  o.warranty_failure = _dccrText(r.warranty_failure);
  o.frequent_failure = _dccrText(r.frequent_failure);
  o.review2_at = _dccrDate(r.review2_at);
  o.review2_completed = r.review2_done ? 'Yes' : 'No';
  o.any_potential_effect = _dccrText(r.any_potential_effect);
  o.action_taken = _dccrText(r.action_taken);
  o.service_observation = _dccrText(r.service_observation);
  o.complaint_grouping = _dccrText(r.complaint_grouping);
  o.root_cause_keyword = _dccrText(r.root_cause_keyword);
  o.spare_category = _dccrText(r.spare_category);
  o.review3_at = _dccrDate(r.review3_at);
  o.review3_completed = r.review3_done ? 'Yes' : 'No';
  o.review_status = _dccrText(r.review_status);
  o.current_call_status = r.open_state || r.last_status || r.status || '';
  o.last_visit_at = _dccrDate(r.last_visit_at);
  o.visit_details = _dccrText(r.visit_details);
  o.spares_consumed = _dccrText(r.spares_consumed);
  o.sw_version = _dccrText(r.sw_version);
  o.age_days = _dccrText(r.age_days);
  o.age_group = _dccrText(r.age_group);
  return o;
}

// ---- writing the sheet -----------------------------------------------------

function _dccrSheet(id, name) {
  var ss = SpreadsheetApp.openById(id);
  var sh = ss.getSheetByName(name);
  if (!sh) sh = ss.insertSheet(name);
  return sh;
}

function _dccrWrite(rows) {
  var sh = _dccrSheet(DCCR_MIRROR_ID, DCCR_MIRROR_TAB);
  var heads = DCCR_COLUMNS.map(function (c) { return c[1]; });
  var keys = DCCR_COLUMNS.map(function (c) { return c[0]; });

  var grid = [heads];
  for (var i = 0; i < rows.length; i++) {
    var o = _dccrRow(rows[i], i);
    var line = [];
    // A formula column's cells stay EMPTY: its row-2 ARRAYFORMULA fills them.
    for (var c = 0; c < keys.length; c++) line.push(DCCR_FORMULAS[keys[c]] || o[keys[c]] === undefined ? '' : o[keys[c]]);
    grid.push(line);
  }

  // CLEARED AND REWRITTEN WHOLE, never appended: the register is corrected in
  // place -- a review answered today changes a row that already exists -- so an
  // append would leave two versions of one call in the sheet and no way to say
  // which is current.
  //
  // CLEARED FIRST, and only the range that HAD content, so a run that returns
  // fewer rows than the last does not leave the tail of the old one behind
  // reading as live data.
  var lastRow = sh.getLastRow();
  var lastCol = sh.getLastColumn();
  if (lastRow > 0 && lastCol > 0) sh.getRange(1, 1, lastRow, Math.max(lastCol, heads.length)).clearContent();

  // ONE setValues FOR THE WHOLE GRID. Written cell by cell, four thousand rows
  // is tens of thousands of calls across the Apps Script boundary and the run
  // hits the six-minute ceiling long before it finishes.
  sh.getRange(1, 1, grid.length, heads.length).setValues(grid);

  // THE COLUMN CARRIES THE FORMAT, so the value stays a real date and still
  // READS dd-MMM-yyyy -- the standing rule, in the one place a mirror can obey
  // it. Applied to the body only; row 1 is the heading.
  if (grid.length > 1) {
    keys.forEach(function (k, idx) {
      var fmt = DCCR_DATE_COLS.indexOf(k) >= 0 ? 'dd-mmm-yyyy'
              : DCCR_DATETIME_COLS.indexOf(k) >= 0 ? 'dd-mmm-yyyy hh:mm:ss' : '';
      if (fmt) sh.getRange(2, idx + 1, grid.length - 1, 1).setNumberFormat(fmt);
    });
  }
  // THE FORMULAS LAST, after the values they read. One refused formula does
  // not undo the mirror: it is named in the status tab and the rest stand.
  _dccrFormulaFaults = [];
  if (grid.length > 1) {
    keys.forEach(function (k, idx) {
      if (!DCCR_FORMULAS[k]) return;
      try { sh.getRange(2, idx + 1).setFormula(DCCR_FORMULAS[k]); }
      catch (e) { _dccrFormulaFaults.push(heads[idx] + ': ' + (e && e.message ? e.message : e)); }
    });
  }
  sh.setFrozenRows(1);
  return rows.length;
}

var _dccrFormulaFaults = [];

function _dccrStatus(outcome, rows, started, err) {
  try {
    var sh = _dccrSheet(DCCR_MIRROR_ID, DCCR_STATUS_TAB);
    if (sh.getLastRow() === 0) {
      sh.appendRow(['Run at', 'Outcome', 'Rows written', 'Seconds', 'Read as', 'Error']);
      sh.setFrozenRows(1);
    }
    var secs = Math.round((new Date().getTime() - started.getTime()) / 100) / 10;
    // NEWEST FIRST: the answer to "did it run?" is the top of the sheet, not the
    // bottom of four hundred rows.
    sh.insertRowAfter(1);
    sh.getRange(2, 1, 1, 6).setValues([[
      Utilities.formatDate(started, Session.getScriptTimeZone(), 'dd-MMM-yyyy HH:mm:ss'),
      outcome, rows, secs, _dccrAuthUsed || '(not reached)', err || '',
    ]]);
    var extra = sh.getLastRow() - (DCCR_STATUS_KEEP + 1);
    if (extra > 0) sh.deleteRows(DCCR_STATUS_KEEP + 2, extra);
  } catch (e) {
    // The status tab failing must not take the mirror down with it.
  }
}

// ===========================================================================
// PRODUCT DATABASE MIRROR — the install base, written to the DCCR mirror's
// spreadsheet beside it (the user, 2026-11-28: "Product Database Mirror -
// Similar to DCCR Mirror"; "Same SpreadSheet as DCCR_Mirror"; "Along with
// DCCR_Mirror"; "Added Tab - ProductDB_Mirror").
//
// SAME SIGN-IN, SAME SCHEDULE, OWN TRIGGERS. It reads with _dccrAuth() -- the
// DCCR_EMAIL login (or the service key) -- so that login must be able to read
// the Product Database. It runs at the DCCR hours, but on triggers of its own,
// because Apps Script gives each execution six minutes and 20,000 machines
// should not share them with the review register.
//
// It reads `product_database` (0235), the view the Product Database screen
// reads, so Item Status and Service Engineer are TODAY's, worked out the same
// way, and each column falls back to the file's own value in `extra` exactly
// as productRowToSheet() in src/lib/supabase.ts does.
// ===========================================================================
// WHERE IT WRITES IS SET ON A SCREEN (0510, the user, 2026-11-28: "the Sheet
// might change or Increase tomorrow, So i will need a Ui to configure this so
// that i dont come and touch the Code"). Admin Config -> Product Database
// mirror holds one row per destination -- a spreadsheet (link or ID), a tab,
// the Item Names it receives (none = every product) and "only machines with an
// Address" (the old sheets' QUERY `Where Col7 <> ''`). Each run reads the
// install base ONCE, writes every destination that is On, and records the
// outcome on its row. The single full ProductDB_Mirror tab is no longer written
// (the user: "Can be dropped").
var PDB_STATUS_TAB = 'ProductDB_Mirror_Status';
var PDB_VIEW  = 'product_database';
var PDB_TARGETS = 'product_mirror_targets';

// THE 16 COLUMNS OF THE OLD ProdMaster B:Q, IN THAT ORDER (the user,
// 2026-11-28). [heading, column, extra-key]: each falls back to the file's own
// value in `extra`, exactly as productRowToSheet() in src/lib/supabase.ts does.
var PDB_COLUMNS = [
  ['Item Details Long', 'item_details_long', 'Item Details Long'],
  ['Item Details', 'item_details', 'Item Details'],
  ['Party Name', 'party_name', ''],
  ['Sold Through', 'sold_through', 'Sold Through'],
  ['State', 'state', 'State'],
  ['City', 'city', 'City'],
  ['Address', 'address', 'Address'],
  ['Item Code', 'item_code', 'Item Code'],
  ['Item Name', 'item_name', ''],
  ['Item Serial Number', 'serial_number', ''],
  ['PO No.', 'po_no', 'PO No.'],
  ['PO Date', 'po_date', 'PO Date'],
  ['Warranty Number', 'warranty_number', ''],
  ['Warranty Start Date', 'warranty_start', ''],
  ['Warranty End Date', 'warranty_end', ''],
  ['Warranty Status', 'warranty_status_keyed', 'Warranty Status'],
];
var PDB_DATE_HEADS = ['PO Date', 'Warranty Start Date', 'Warranty End Date'];

/** The entry point the time-driven triggers call. */
function productDbMirror() {
  var started = new Date();
  // ONE RUN AT A TIME: the Run now button on Admin Config and a scheduled run
  // must not write the same tabs together. A run that finds another going
  // says so rather than waiting out its six minutes.
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { ok: false, error: 'A mirror run is already going -- try again in a few minutes.' };
  try {
    var auth = _dccrAuth();
    _pdbAuthUsed = auth.as;
    var targets = _pdbTargets(auth);
    if (!targets.length) {
      _pdbStatus('OK', 0, started, 'No destination is On -- add one on Admin Config -> Product Database mirror.');
      return { ok: true, destinations: 0 };
    }
    var lines = _pdbFetchAll(auth).map(_pdbLine);
    var total = 0, failed = [];
    targets.forEach(function (t) {
      var at = new Date();
      try {
        var n = _pdbWriteTarget(t, lines);
        total += n;
        _pdbRecord(auth, t.id, { last_run_at: at.toISOString(), last_rows: n, last_error: '' });
      } catch (e) {
        // ONE DESTINATION FAILING DOES NOT STOP THE OTHERS: it is named on its
        // own row and in the status tab.
        var msg = String(e && e.message ? e.message : e).slice(0, 500);
        failed.push((t.name || t.tab_name) + ': ' + msg);
        _pdbRecord(auth, t.id, { last_run_at: at.toISOString(), last_rows: 0, last_error: msg });
      }
    });
    _pdbStatus(failed.length ? 'PARTLY' : 'OK', total, started,
      targets.length + ' destination(s)' + (failed.length ? ' -- failed: ' + failed.join(' ; ') : ''));
    return { ok: !failed.length, destinations: targets.length, rows: total, failed: failed };
  } catch (err) {
    _pdbStatus('FAILED', 0, started, String(err));
    throw err;
  } finally {
    lock.releaseLock();
  }
}

/** The destinations that are On, from the Admin Config screen. */
function _pdbTargets(auth) {
  var res = UrlFetchApp.fetch(auth.url + '/rest/v1/' + PDB_TARGETS
      + '?select=id,name,spreadsheet,tab_name,item_names,needs_address&active=eq.true&order=id.asc', {
    method: 'get',
    headers: { apikey: auth.apikey, Authorization: 'Bearer ' + auth.bearer },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) {
    throw new Error('Could not read the destinations (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
  }
  return _parse(res.getContentText()) || [];
}

/** The outcome, written back on the destination's row for the screen. */
function _pdbRecord(auth, id, patch) {
  try {
    UrlFetchApp.fetch(auth.url + '/rest/v1/' + PDB_TARGETS + '?id=eq.' + Number(id), {
      method: 'patch',
      contentType: 'application/json',
      headers: { apikey: auth.apikey, Authorization: 'Bearer ' + auth.bearer, Prefer: 'return=minimal' },
      payload: JSON.stringify(patch),
      muteHttpExceptions: true,
    });
  } catch (e) {
    // Recording the outcome failing must not undo the write.
  }
}

/** A spreadsheet link or a bare ID -> the ID. */
function _pdbSheetId(v) {
  var s = String(v || '').trim();
  var m = /\/d\/([a-zA-Z0-9_-]{20,})/.exec(s);
  return m ? m[1] : s;
}

/** One machine, shaped once: its 16 cells plus what the filters test. */
function _pdbLine(r) {
  var ex = r.extra || {};
  var cells = [];
  for (var c = 0; c < PDB_COLUMNS.length; c++) {
    var col = PDB_COLUMNS[c][1], key = PDB_COLUMNS[c][2];
    var v = r[col];
    if ((v === undefined || v === null || v === '') && key) v = ex[key];
    if (v === undefined || v === null) v = '';
    if (PDB_DATE_HEADS.indexOf(PDB_COLUMNS[c][0]) >= 0) v = _pdbDate(v);
    else if (typeof v === 'object') v = JSON.stringify(v);
    cells.push(v);
  }
  // ITEM DETAILS ARE BUILT, NOT STORED (the user, 2026-11-28: "Long is
  // Code|Item Name|Serial No, Item Details is Item Name|Serial No"). The
  // install base carries them blank, so each is assembled from this machine's
  // own Item Code (cells[7]), Item Name (cells[8]) and Serial (cells[9]).
  var part = function (x) { return String(x == null ? '' : x).trim(); };
  cells[0] = part(cells[7]) + '|' + part(cells[8]) + '|' + part(cells[9]);
  cells[1] = part(cells[8]) + '|' + part(cells[9]);
  return {
    item: String(r.item_name || '').trim().toLowerCase(),
    address: String(cells[6] || '').trim() !== '',
    cells: cells,
  };
}

function _pdbWriteTarget(t, lines) {
  var want = {};
  (t.item_names || []).forEach(function (n) { want[String(n || '').trim().toLowerCase()] = true; });
  var any = Object.keys(want).length === 0;   // none chosen = every product
  var heads = PDB_COLUMNS.map(function (c) { return c[0]; });
  var body = [];
  for (var i = 0; i < lines.length; i++) {
    var l = lines[i];
    if (!any && !want[l.item]) continue;
    if (t.needs_address && !l.address) continue;
    body.push(l.cells);
  }
  var ss = SpreadsheetApp.openById(_pdbSheetId(t.spreadsheet));
  var sh = ss.getSheetByName(t.tab_name) || ss.insertSheet(t.tab_name);
  // ROW 1 IS NEVER TOUCHED (the user, 2026-11-28: "dont touch Row 1, Paste it
  // from Row 2"): the sheet's own heading row stays exactly as it is. Only
  // rows 2 onwards are cleared and rewritten -- never appended, since a
  // corrected machine changes a row that already exists -- and the clear
  // reaches the old last row, so a shorter run leaves no stale tail.
  var lastRow = sh.getLastRow();
  var width = Math.max(sh.getLastColumn(), heads.length);
  if (lastRow >= 2) sh.getRange(2, 1, lastRow - 1, width).clearContent();
  if (body.length) {
    sh.getRange(2, heads.indexOf('Item Serial Number') + 1, body.length, 1).setNumberFormat('@');
    sh.getRange(2, 1, body.length, heads.length).setValues(body);
    PDB_DATE_HEADS.forEach(function (h) {
      sh.getRange(2, heads.indexOf(h) + 1, body.length, 1).setNumberFormat('dd-mmm-yyyy');
    });
  }
  return body.length;
}

/** Create its daily triggers at the DCCR hours. Run ONCE, by hand. */
function installProductDbMirror() {
  var made = [];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'productDbMirror') ScriptApp.deleteTrigger(t);
  });
  DCCR_HOURS.forEach(function (h) {
    ScriptApp.newTrigger('productDbMirror').timeBased().atHour(h).nearMinute(0).everyDays(1).create();
    made.push(h + ':00');
  });
  return { ok: true, hours: made, timezone: Session.getScriptTimeZone() };
}

/** Remove them again. */
function removeProductDbMirror() {
  var n = 0;
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'productDbMirror') { ScriptApp.deleteTrigger(t); n++; }
  });
  return { ok: true, removed: n };
}

// IN WINDOWS OF IDS, CLOSED AT BOTH ENDS (measured 2026-11-28,
// _product_database_read_timing.sql). Read signed in, the view's Party Master
// join runs as a nested loop over EVERY machine the query lets through BEFORE
// the limit is applied: by OFFSET a page took 67-75 s, and `id > last` alone
// still let all 20,000 through on the first page (the run of 28-Nov 02:15 died
// on it). `id >= A and id <= B` lets through only that window's machines
// (351 in 1.4 s). So: list the ids from the plain table first -- one column,
// no join, fast -- then read the view one window of PDB_PAGE ids at a time.
var PDB_PAGE = 300;
function _pdbIds(auth) {
  var ids = [];
  for (var after = 0, n = 0; n < 500; n++) {
    var res = UrlFetchApp.fetch(
      auth.url + '/rest/v1/products?select=id&id=gt.' + after + '&order=id.asc&limit=1000',
      { method: 'get', headers: { apikey: auth.apikey, Authorization: 'Bearer ' + auth.bearer }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) {
      throw new Error('Could not list the machines (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
    }
    var page = _parse(res.getContentText()) || [];
    for (var i = 0; i < page.length; i++) ids.push(Number(page[i].id));
    if (page.length < 1000) break;
    after = ids[ids.length - 1];
  }
  return ids;
}
function _pdbFetchAll(auth) {
  var ids = _pdbIds(auth);
  var out = [];
  for (var w = 0; w < ids.length; w += PDB_PAGE) {
    var lo = ids[w], hi = ids[Math.min(w + PDB_PAGE, ids.length) - 1];
    var page = _pdbWindow(auth, lo, hi, out.length);
    out = out.concat(page);
  }
  return out;
}
// One window; a window that still times out is read again as two halves.
function _pdbWindow(auth, lo, hi, done) {
  var res = UrlFetchApp.fetch(
    auth.url + '/rest/v1/' + PDB_VIEW + '?select=*&id=gte.' + lo + '&id=lte.' + hi + '&order=id.asc',
    { method: 'get', headers: { apikey: auth.apikey, Authorization: 'Bearer ' + auth.bearer }, muteHttpExceptions: true });
  if (res.getResponseCode() === 200) return _parse(res.getContentText()) || [];
  var text = res.getContentText();
  if (/57014/.test(text) && hi - lo > 20) {
    var mid = Math.floor((lo + hi) / 2);
    return _pdbWindow(auth, lo, mid, done).concat(_pdbWindow(auth, mid + 1, hi, done));
  }
  throw new Error('Supabase answered ' + res.getResponseCode() + ' after ' + done + ' machines: ' + text.slice(0, 300));
}
var _pdbAuthUsed = '';

// A REAL DATE ONLY WHERE THE VALUE IS ISO (yyyy-mm-dd...). A value from the
// file in another shape is written as it stands: `new Date('03/12/2024')` reads
// it month-first, and a wrong date is worse than the text of the right one.
function _pdbDate(v) {
  var s = String(v == null ? '' : v).trim();
  var m = /^(\d{4})-(\d{2})-(\d{2})$/.exec(s);
  if (m) return new Date(Number(m[1]), Number(m[2]) - 1, Number(m[3]));
  if (/^\d{4}-\d{2}-\d{2}T/.test(s)) { var d = new Date(s); if (!isNaN(d.getTime())) return d; }
  return s;
}

function _pdbStatus(outcome, rows, started, err) {
  try {
    var ss = SpreadsheetApp.openById(DCCR_MIRROR_ID);
    var sh = ss.getSheetByName(PDB_STATUS_TAB) || ss.insertSheet(PDB_STATUS_TAB);
    if (sh.getLastRow() === 0) {
      sh.appendRow(['Run at', 'Outcome', 'Rows written', 'Seconds', 'Read as', 'Error']);
      sh.setFrozenRows(1);
    }
    var secs = Math.round((new Date().getTime() - started.getTime()) / 100) / 10;
    sh.insertRowAfter(1);
    sh.getRange(2, 1, 1, 6).setValues([[
      Utilities.formatDate(started, Session.getScriptTimeZone(), 'dd-MMM-yyyy HH:mm:ss'),
      outcome, rows, secs, _pdbAuthUsed || '(not reached)', err || '',
    ]]);
    var extra = sh.getLastRow() - (DCCR_STATUS_KEEP + 1);
    if (extra > 0) sh.deleteRows(DCCR_STATUS_KEEP + 2, extra);
  } catch (e) {
    // The status tab failing must not take the mirror down with it.
  }
}

// ===========================================================================
// DRIVE SHELVES — the shared drive's folders, mirrored onto the document pages
// (0512, the user, 2026-12-01: "inside that there are Folders and Files - So i
// need to mimic it here - recursively and maintain the Structure as in Drive").
//
// Admin Config -> Drive folders sets which Drive folder feeds which page
// (drive_shelves). Each run walks every folder that is On, and every folder
// under it, and hands the whole tree to replace_drive_items(), which swaps the
// page's rows in one transaction. Reads as the DCCR mirror's login (a super
// admin), at the DCCR hours on triggers of its own, or now from the Sync now
// button. The account that owns this script must be able to open the folders.
// ===========================================================================
var DRIVE_SYNC_BUDGET_MS = 5 * 60 * 1000;   // stop before Apps Script's six minutes

function driveShelvesSync() {
  var lock = LockService.getScriptLock();
  if (!lock.tryLock(5000)) return { ok: false, error: 'A mirror or sync run is already going -- try again in a few minutes.' };
  var started = new Date().getTime();
  try {
    var auth = _dccrAuth();
    var res = UrlFetchApp.fetch(auth.url + '/rest/v1/drive_shelves?select=shelf,label,folder,active&active=eq.true&order=shelf.asc', {
      method: 'get', headers: { apikey: auth.apikey, Authorization: 'Bearer ' + auth.bearer }, muteHttpExceptions: true,
    });
    if (res.getResponseCode() !== 200) throw new Error('Could not read the Drive folder settings (' + res.getResponseCode() + '): ' + res.getContentText().slice(0, 300));
    var shelves = (_parse(res.getContentText()) || []).filter(function (s) { return String(s.folder || '').trim(); });
    var done = [], failed = [];
    shelves.forEach(function (s) {
      try {
        var items = _driveTree(_driveFolderId(s.folder), started);
        var put = UrlFetchApp.fetch(auth.url + '/rest/v1/rpc/replace_drive_items', {
          method: 'post', contentType: 'application/json',
          headers: { apikey: auth.apikey, Authorization: 'Bearer ' + auth.bearer },
          payload: JSON.stringify({ p_shelf: s.shelf, p_items: items }), muteHttpExceptions: true,
        });
        if (put.getResponseCode() !== 200) throw new Error('Saving answered ' + put.getResponseCode() + ': ' + put.getContentText().slice(0, 300));
        done.push((s.label || s.shelf) + ': ' + items.length);
      } catch (e) {
        var msg = String(e && e.message ? e.message : e).slice(0, 500);
        failed.push((s.label || s.shelf) + ': ' + msg);
        // The page keeps its last good tree; the error is shown on Admin Config.
        UrlFetchApp.fetch(auth.url + '/rest/v1/drive_shelves?shelf=eq.' + encodeURIComponent(s.shelf), {
          method: 'patch', contentType: 'application/json',
          headers: { apikey: auth.apikey, Authorization: 'Bearer ' + auth.bearer, Prefer: 'return=minimal' },
          payload: JSON.stringify({ last_error: msg }), muteHttpExceptions: true,
        });
      }
    });
    return { ok: !failed.length, shelves: shelves.length, done: done, failed: failed };
  } finally {
    lock.releaseLock();
  }
}

// ---------------------------------------------------------------------------
// SAVE AN FFR PDF INTO THE FFR FOLDER (0523; the user, 2026-12-03: "I want to
// Generate all FFR and Store it to Drive", "FFRs should be in PDF format").
//
// The app draws the report and posts it here; this writes it into the folder
// set on Admin Config (app_settings.ffr_pdf_folder), read through the same
// sign-in the Drive shelves use. The app then records the link (ffr_pdf_saved).
//
// NARROWER THAN driveupload, ON PURPOSE:
//   * ONE folder, the configured one -- the caller cannot name another.
//   * A PDF only: the bytes must start %PDF and the name end .pdf.
//   * SHARING IS NOT TOUCHED. An FFR carries a customer's name and address;
//     the file is readable by whoever can already read that folder.
//   * The copy it replaces -- the file id sent as replaceId, and any file of
//     the same name -- is moved to the bin only when it is IN that folder, so
//     a replace cannot reach anything else in the account's Drive.
// ---------------------------------------------------------------------------
function _ffrPdfFolder() {
  var auth = _dccrAuth();
  var res = UrlFetchApp.fetch(auth.url + '/rest/v1/app_settings?select=value&key=eq.ffr_pdf_folder', {
    headers: { apikey: auth.apikey, Authorization: 'Bearer ' + auth.bearer },
    muteHttpExceptions: true,
  });
  if (res.getResponseCode() !== 200) throw new Error('could not read the FFR PDF folder setting (' + res.getResponseCode() + ')');
  var rows = _parse(res.getContentText()) || [];
  var id = _driveFolderId(rows.length ? rows[0].value : '');
  if (!id) throw new Error('No FFR PDF folder is set on Admin Config.');
  return DriveApp.getFolderById(id);
}

function _ffrPdfSave(body) {
  var ref = body.ref ? String(body.ref) : '';
  try {
    var b64 = body.dataBase64 || '';
    var name = String(body.filename || '').replace(/[\\/:*?"<>|]/g, '-').slice(0, 180);
    if (!b64) throw new Error('file required');
    if (!/\.pdf$/i.test(name)) throw new Error('an FFR PDF must be named .pdf');
    var bytes = Utilities.base64Decode(b64);
    if (bytes.length < 5 || String.fromCharCode(bytes[0], bytes[1], bytes[2], bytes[3]) !== '%PDF') throw new Error('not a PDF');
    var root = _ffrPdfFolder();
    // YEAR-WISE (the user, 2026-12-03: "i need it year wise"): a subfolder per
    // FFR year inside the configured folder, made when first needed. A year
    // that is not four digits goes in the folder itself.
    var year = /^\d{4}$/.test(String(body.year || '')) ? String(body.year) : '';
    var folder = root;
    if (year) {
      var subs = root.getFoldersByName(year);
      folder = subs.hasNext() ? subs.next() : root.createFolder(year);
    }
    var mine = {};
    mine[root.getId()] = true;
    mine[folder.getId()] = true;
    // A replaced copy may sit in the folder itself (saved before the year
    // subfolders) or in its year's subfolder -- either, and nowhere else.
    var inFolder = function (f) {
      var ps = f.getParents();
      while (ps.hasNext()) if (mine[ps.next().getId()]) return true;
      return false;
    };
    var lock = LockService.getScriptLock();
    lock.waitLock(30000);
    try {
      if (body.replaceId) {
        try { var old = DriveApp.getFileById(String(body.replaceId)); if (inFolder(old)) old.setTrashed(true); } catch (e) { /* already gone */ }
      }
      var same = folder.getFilesByName(name);
      while (same.hasNext()) { try { same.next().setTrashed(true); } catch (e) { /* not ours to bin */ } }
      var file = folder.createFile(Utilities.newBlob(bytes, 'application/pdf', name));
      var url = file.getUrl();
      if (ref) _putRef(ref, url);
      return { ok: true, url: url, id: file.getId(), name: name };
    } finally {
      lock.releaseLock();
    }
  } catch (e) {
    var msg = 'ERROR: ' + (e && e.message ? e.message : String(e));
    if (ref) _putRef(ref, msg);
    return { ok: false, error: msg };
  }
}

/** A Drive folder link (…/drive/folders/<id>?…, …/d/<id>, ?id=<id>) or a bare id -> the id. */
function _driveFolderId(v) {
  var t = String(v || '').trim();
  var m = /\/folders\/([a-zA-Z0-9_-]{10,})/.exec(t) || /\/d\/([a-zA-Z0-9_-]{10,})/.exec(t) || /[?&]id=([a-zA-Z0-9_-]{10,})/.exec(t);
  return m ? m[1] : t;
}

/** Every folder and file under a folder, recursively, as flat rows that keep
 *  the tree: each row names its parent (none at the top) and its path. */
function _driveTree(rootId, started) {
  var root = DriveApp.getFolderById(rootId);
  var out = [];
  var walk = function (folder, parentId, path) {
    if (new Date().getTime() - started > DRIVE_SYNC_BUDGET_MS) {
      throw new Error('Stopped after ' + out.length + ' items: the folder is too large to walk in one run.');
    }
    var subs = folder.getFolders();
    while (subs.hasNext()) {
      var f = subs.next();
      out.push({ id: f.getId(), parent_id: parentId, name: f.getName(), is_folder: true, mime_type: 'folder',
                 url: f.getUrl(), size_bytes: null, modified_at: f.getLastUpdated().toISOString(), path: path });
      walk(f, f.getId(), path ? path + ' / ' + f.getName() : f.getName());
    }
    var files = folder.getFiles();
    while (files.hasNext()) {
      var x = files.next();
      out.push({ id: x.getId(), parent_id: parentId, name: x.getName(), is_folder: false, mime_type: x.getMimeType(),
                 url: x.getUrl(), size_bytes: x.getSize(), modified_at: x.getLastUpdated().toISOString(), path: path });
    }
  };
  walk(root, '', '');
  return out;
}

/** Its daily triggers, at the DCCR hours. Run ONCE, by hand. */
function installDriveShelvesSync() {
  var made = [];
  ScriptApp.getProjectTriggers().forEach(function (t) {
    if (t.getHandlerFunction() === 'driveShelvesSync') ScriptApp.deleteTrigger(t);
  });
  DCCR_HOURS.forEach(function (h) {
    ScriptApp.newTrigger('driveShelvesSync').timeBased().atHour(h).nearMinute(30).everyDays(1).create();
    made.push(h + ':30');
  });
  return { ok: true, hours: made, timezone: Session.getScriptTimeZone() };
}

function _json(obj) {
  return ContentService.createTextOutput(JSON.stringify(obj)).setMimeType(ContentService.MimeType.JSON);
}

// GET reply that supports JSONP when a ?callback= is supplied. JSONP lets the
// browser read the response cross-origin without CORS headers (which Apps
// Script cannot set), so reads work reliably from the hosted app.
function _reply(e, obj) {
  var cb = e && e.parameter && e.parameter.callback;
  if (cb) {
    return ContentService
      .createTextOutput(cb + '(' + JSON.stringify(obj) + ')')
      .setMimeType(ContentService.MimeType.JAVASCRIPT);
  }
  return _json(obj);
}
