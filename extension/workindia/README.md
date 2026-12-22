# EPIL Portal – WorkIndia capture (Chrome / Edge extension)

Sends applicants from the WorkIndia employer page to the portal's **Outward → Review queue** (via the Inbound URL in Settings).

- `content.js` finds candidates without knowing WorkIndia's page design: every block holding one mobile number = one candidate.
- `background.js` posts them to the portal (and downloads the CV with the HR login, then uploads the file).
- After changing any file here, rebuild the download: zip this folder as `epil-workindia-extension/…` into
  `client/public/downloads/epil-workindia-extension.zip` and bump `version` in `manifest.json`.
