/**
 * EPIL Recruitment Portal – daily Google Sheet backup (runs every day at 7 PM IST).
 *
 * Where it lives: the "EPIL Recruitment Portal – Live Backup" Google Sheet → Extensions → Apps Script.
 * What it does at 7 PM:
 *   1. Downloads every portal table from /api/backup/export (protected by the backup key).
 *   2. Overwrites one tab per table in this sheet (always the latest copy).
 *   3. Saves a dated .xlsx copy of the whole sheet in the backup folder (kept for KEEP_DAYS days).
 *   4. Adds a row to the "Backup Log" tab and emails the people in EMAILS.
 *   If anything fails, the same people get a "Backup FAILED" email with the reason.
 * One-time setup: paste this file, put the backup key in BACKUP_KEY, Run → setup, allow access.
 */
const PORTAL_URL = 'https://epil-recruitment.epil.workers.dev/api/backup/export';
const BACKUP_KEY = 'PASTE-BACKUP-KEY-HERE';
const EMAILS = ['2019paper@gmail.com', 'eminentpaperindustry@gmail.com'];
const FOLDER_ID = '1HDEJe5ZZsm3JVh4sf1ZlEBQN2yaTaENB'; // "EPIL Recruitment Portal – Backups"
const KEEP_DAYS = 60;
const TZ = 'Asia/Kolkata';
const FIRST = ['requirements', 'candidates', 'step_instances', 'onboardings', 'jds', 'placement_payments', 'portal_payments', 'users', 'masters', 'steps'];

/** Run once: creates the daily 7 PM trigger (replaces an older one). */
function setup() {
  ScriptApp.getProjectTriggers().filter((t) => t.getHandlerFunction() === 'runBackup').forEach((t) => ScriptApp.deleteTrigger(t));
  ScriptApp.newTrigger('runBackup').timeBased().everyDays(1).atHour(19).nearMinute(0).inTimezone(TZ).create();
  SpreadsheetApp.getActive().toast('Daily backup set for 7 PM (IST).', 'EPIL backup', 8);
}

function runBackup() {
  const ss = SpreadsheetApp.getActive();
  const stamp = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd HH:mm');
  try {
    const res = UrlFetchApp.fetch(PORTAL_URL, { headers: { 'X-Backup-Key': BACKUP_KEY }, muteHttpExceptions: true });
    if (res.getResponseCode() !== 200) throw new Error(`Portal answered ${res.getResponseCode()}: ${res.getContentText().slice(0, 200)}`);
    const data = JSON.parse(res.getContentText());
    const names = FIRST.filter((n) => data.tables[n]).concat(Object.keys(data.tables).filter((n) => FIRST.indexOf(n) < 0));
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
    SpreadsheetApp.flush();

    // dated .xlsx copy + clean-up of old copies
    const folder = DriveApp.getFolderById(FOLDER_ID);
    const day = Utilities.formatDate(new Date(), TZ, 'yyyy-MM-dd');
    const blob = UrlFetchApp.fetch(`https://docs.google.com/spreadsheets/d/${ss.getId()}/export?format=xlsx`, {
      headers: { Authorization: `Bearer ${ScriptApp.getOAuthToken()}` },
    }).getBlob().setName(`EPIL Recruitment Backup ${day}.xlsx`);
    const copy = folder.createFile(blob);
    const cutoff = Date.now() - KEEP_DAYS * 864e5;
    const old = folder.getFiles();
    while (old.hasNext()) {
      const f = old.next();
      if (/^EPIL Recruitment Backup \d{4}-\d{2}-\d{2}\.xlsx$/.test(f.getName()) && f.getDateCreated().getTime() < cutoff) f.setTrashed(true);
    }

    log_(ss, [stamp, 'Done', names.length, total, copy.getUrl(), '']);
    MailApp.sendEmail({
      to: EMAILS.join(','),
      subject: `✅ Recruitment portal backup done – ${stamp}`,
      htmlBody: `<p>The daily backup of the EPIL Recruitment Portal is done.</p>
        <p><b>Time:</b> ${stamp} (IST)<br><b>Tables:</b> ${names.length}<br><b>Total rows:</b> ${total}</p>
        <p><b>Live backup sheet:</b> <a href="${ss.getUrl()}">${ss.getName()}</a><br>
        <b>Today's copy:</b> <a href="${copy.getUrl()}">${copy.getName()}</a></p>
        <p style="color:#666">${counts.slice(0, 10).join(' · ')}</p>`,
    });
  } catch (e) {
    log_(ss, [stamp, 'FAILED', '', '', '', String(e && e.message || e)]);
    MailApp.sendEmail({
      to: EMAILS.join(','),
      subject: `❌ Recruitment portal backup FAILED – ${stamp}`,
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
