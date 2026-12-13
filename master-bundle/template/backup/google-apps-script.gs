/**
 * EPIL master template – daily Google Sheet backup (Apps Script, runs every day at BACKUP_HOUR).
 *
 * Where it lives: a Google Sheet named "<Portal name> – Backup" → Extensions → Apps Script.
 * What it does every day:
 *   1. Downloads all portal data from <portal>/api/backup/export (protected by the backup key).
 *   2. Overwrites one tab per process / table in this sheet (always the latest copy – Looker Studio can read it).
 *   3. Saves a dated .xlsx copy of the whole sheet in a Drive folder (kept for KEEP_DAYS days).
 *   4. Adds a row to the "Backup Log" tab and emails the people in project.config.js → backup.emails.
 *   If anything fails, the same people get a "Backup FAILED" email with the reason.
 * One-time setup: paste this file, fill PORTAL_URL + BACKUP_KEY (Settings → Backup in the portal),
 * Run → setup, allow access. NEVER commit the real key to git.
 */
const PORTAL_URL = 'https://YOUR-PORTAL.workers.dev/api/backup/export';
const BACKUP_KEY = 'PASTE-BACKUP-KEY-HERE';
const BACKUP_HOUR = 19;          // 7 PM
const FOLDER_ID = '';            // optional Drive folder id; empty = a folder "<sheet name> – daily copies" is created
const KEEP_DAYS = 60;
const TZ = 'Asia/Kolkata';

/** Run once: creates the daily trigger (replaces an older one). */
function setup() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'runBackup').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('runBackup').timeBased().everyDays(1).atHour(BACKUP_HOUR).nearMinute(0).inTimezone(TZ).create();
  SpreadsheetApp.getActive().toast(`Daily backup set for ${BACKUP_HOUR}:00 (${TZ}).`, 'Backup', 8);
}

function folder_(ss) {
  if (FOLDER_ID) return DriveApp.getFolderById(FOLDER_ID);
  const name = `${ss.getName()} – daily copies`;
  const it = DriveApp.getFoldersByName(name);
  return it.hasNext() ? it.next() : DriveApp.createFolder(name);
}

function runBackup() {
  const ss = SpreadsheetApp.getActive();
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  let emails = [];
  let app = 'Portal';
  try {
    const res = UrlFetchApp.fetch(PORTAL_URL, { headers: { 'X-Backup-Key': BACKUP_KEY }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error(`Portal answered ${res.getResponseCode()}: ${res.getContentText().slice(0, 200)}`);
    const data = JSON.parse(res.getContentText());
    emails = data.emails || [];
    app = data.app || app;
    const names = Object.keys(data.tables);
    let total = 0;
    const counts = [];
    names.forEach((n) => {
      const t = data.tables[n];
      const sh = ss.getSheetByName(n) || ss.insertSheet(n);
      sh.clearContents();
      const values = [t.columns].concat(t.rows);
      const width = t.columns.length;
      if (sh.getMaxColumns() < width) sh.insertColumnsAfter(sh.getMaxColumns(), width - sh.getMaxColumns());
      if (sh.getMaxRows() < values.length) sh.insertRowsAfter(sh.getMaxRows(), values.length - sh.getMaxRows());
      for (let i = 0; i < values.length; i += 5000) {
        const part = values.slice(i, i + 5000);
        sh.getRange(i + 1, 1, part.length, width).setValues(part);
      }
      sh.getRange(1, 1, 1, width).setFontWeight('bold');
      sh.setFrozenRows(1);
      total += t.rows.length;
      counts.push(`${n}: ${t.rows.length}`);
    });
    // tabs that are no longer part of the backup are removed
    ss.getSheets().forEach((sh) => { if (sh.getName() !== 'Backup Log' && names.indexOf(sh.getName()) < 0) ss.deleteSheet(sh); });
    SpreadsheetApp.flush();

    // dated .xlsx copy + clean-up of old copies
    const folder = folder_(ss);
    const day = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    const blob = UrlFetchApp.fetch(`https://docs.google.com/spreadsheets/d/${ss.getId()}/export?format=xlsx`, {
      headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` },
    }).getBlob().setName(`${app} Backup ${day}.xlsx`);
    const copy = folder.createFile(blob);
    const cutoff = Date.now() - KEEP_DAYS * 864e5;
    const old = folder.getFiles();
    while (old.hasNext()) {
      const f = old.next();
      if (/ Backup \d{4}-\d{2}-\d{2}\.xlsx$/.test(f.getName()) && f.getDateCreated().getTime() < cutoff) f.setTrashed(true);
    }

    log_(ss, [stamp, 'Done', names.length, total, copy.getUrl(), '']);
    MailApp.sendEmail({
      to: emails.join(','),
      subject: `✅ ${app} backup done – ${stamp}`,
      htmlBody: `<p>The daily backup of ${app} is done.</p>
        <p><b>Time:</b> ${stamp} (IST)<br><b>Tabs:</b> ${names.length}<br><b>Total rows:</b> ${total}</p>
        <p><b>Live backup sheet:</b> <a href="${ss.getUrl()}">${ss.getName()}</a><br>
        <b>Today's copy:</b> <a href="${copy.getUrl()}">${copy.getName()}</a></p>
        <p style="color:#666">${counts.join(' · ')}</p>`,
    });
  } catch (e) {
    log_(ss, [stamp, 'FAILED', '', '', '', String(e && e.message || e)]);
    if (!emails.length) emails = [Session.getEffectiveUser().getEmail()];
    MailApp.sendEmail({
      to: emails.join(','),
      subject: `❌ ${app} backup FAILED – ${stamp}`,
      htmlBody: `<p>The daily backup could not be completed.</p><p><b>Reason:</b> ${String(e && e.message || e)}</p><p>Sheet: <a href="${ss.getUrl()}">${ss.getName()}</a></p>`,
    });
    throw e;
  }
}

function log_(ss, row) {
  const sh = ss.getSheetByName('Backup Log') || ss.insertSheet('Backup Log', 0);
  if (sh.getLastRow() === 0) sh.appendRow(['Backup time (IST)', 'Status', 'Tables', 'Total rows', 'Daily copy', 'Note']);
  sh.appendRow(row);
}
