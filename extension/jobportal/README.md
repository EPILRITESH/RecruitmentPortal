# EPIL Portal – WorkIndia & Apna capture (Chrome / Edge extension)

Sends applicants from the WorkIndia and Apna (apnaHire) employer pages to the portal's **Outward → Review queue**
(via the Inbound URL in Settings). "Candidate from" is set from the site: workindia.in → WORK INDIA, apna.co → APNA JOB.

- `content.js` finds candidates without knowing the site's page design: every block holding one mobile number = one candidate.
- `background.js` posts them to the portal (downloads the CV with the HR login and uploads the file), runs "Fetch all now"
  and the auto fetch (chrome.alarms) over the saved applicants pages.
- Add another job portal: add its host to `host_permissions` in `manifest.json` and to `PLATFORMS` in `background.js`.
- After changing any file here, rebuild the download (`client/public/downloads/epil-jobportal-extension.zip`, folder
  `epil-jobportal-extension/…`) and bump `version` in `manifest.json`.
