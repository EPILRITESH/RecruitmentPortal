// =============================================================================
//  PROJECT CONFIG – the ONE file you edit to turn the EPIL master template into a new portal.
//  Everything else (screens, FMS engine, Looker, dashboard, backup) reads from here.
//  This default config is a compact version of the Recruitment FMS-26 (Inward → Outward → Onboarding).
//  A second example lives in examples/order-to-dispatch.config.js.
// =============================================================================

export default {
  app: {
    name: 'EPIL Recruitment',          // sidebar + browser title
    short: 'R',                        // letter in the logo square (used when no logo image)
    subtitle: 'FMS Portal',            // small text under the name
    company: 'EPIL Group',
    logo: '/logo.png',                 // client/public/logo.png (set '' to use the letter)
    timezoneOffsetMin: 330,            // Asia/Kolkata – every date is stored as India wall-clock time
  },

  // Who does what. 'admin' always exists and can do everything.
  roles: {
    admin: 'Admin',
    recruiter: 'Recruiter',
    hr: 'HR',
    pc: 'PC – Process Coordinator',
    approver: 'Approver',
  },

  // Working calendar used for every planned date (same rule as the sheet's WORKDAY + office hours)
  calendar: { workStartHour: 9, workEndHour: 19, weeklyOff: [0] }, // 0 = Sunday

  // Drop-down lists managed by admins in Settings → Masters
  masters: [
    { type: 'company', label: 'Companies' },
    { type: 'department', label: 'Departments' },
    { type: 'source', label: 'Sources / Platforms' },
  ],

  // Daily Google Sheet backup (backup/google-apps-script.gs reads this through /api/config)
  backup: { emails: ['2019paper@gmail.com'], hour: 19 },

  // ---------------------------------------------------------------------------
  //  PROCESSES (= one FMS sheet each). A record moves through the steps in order.
  //
  //  field types: text, textarea, number, money, date, datetime, phone, email,
  //               select (options: [...] or master: 'type'), record (link to a parent process)
  //  field flags: required, list (show as column in the list), search (used by search box)
  //
  //  step: code, name, doer (role), tat: { days } | { hours } (working time from the previous step),
  //        how (text shown to the doer), fields (asked when the step is done), optional (only via `next`)
  //  result: value, color (green|amber|red|slate|blue), and what happens next:
  //        next: 'S05' (jump)   outcome: 'close' | 'reject' | 'drop' | 'hold' | 'replan'
  //        spawn: 'onboarding' (create a record in another process, copying same-named fields)
  //        requires: ['joining_date'] (step fields that must be filled for this result)
  //  process flags: parent (process key), title (fields), closeWhenStepsDone (default true)
  // ---------------------------------------------------------------------------
  processes: [
    {
      key: 'inward',
      label: 'Inward – Requirements',
      noun: 'Requirement',
      icon: 'ClipboardList',
      codePrefix: 'IN',
      codeStart: 1,
      title: ['designation', 'company'],   // record title = these fields joined with " – "
      closeWhenStepsDone: false,           // a requirement stays Open after Step 3 until it is filled / closed by hand
      fields: [
        { key: 'company', label: 'Company', type: 'select', master: 'company', required: true, list: true },
        { key: 'designation', label: 'Designation', type: 'text', required: true, list: true, search: true },
        { key: 'department', label: 'Department', type: 'select', master: 'department', list: true },
        { key: 'openings', label: 'Openings', type: 'number', required: true },
        { key: 'salary_range', label: 'Salary range', type: 'text', list: true },
        { key: 'experience', label: 'Experience', type: 'text' },
        { key: 'requirement_by', label: 'Requirement by', type: 'text', list: true },
        { key: 'notes', label: 'Notes', type: 'textarea' },
      ],
      steps: [
        { code: 'S01', name: 'Checklist Updated', doer: 'recruiter', tat: { days: 1 }, how: 'Fill the requirement checklist', results: [{ value: 'Done', color: 'green' }] },
        { code: 'S02', name: 'Job Posted', doer: 'recruiter', tat: { days: 6 }, how: 'Post on job portals',
          fields: [{ key: 'portals', label: 'Posted on (portals)', type: 'text' }], results: [{ value: 'Posted', color: 'green' }] },
        { code: 'S03', name: 'PC Verification', doer: 'pc', tat: { days: 1 }, how: 'Verify the checklist and posting',
          results: [{ value: 'Verified', color: 'green' }, { value: 'Issue Found', color: 'amber', outcome: 'replan' }] },
      ],
    },
    {
      key: 'outward',
      label: 'Outward – Candidates',
      noun: 'Candidate',
      icon: 'Users',
      codePrefix: 'OUT',
      codeStart: 1,
      parent: 'inward',                      // every candidate belongs to a requirement
      title: ['name'],
      fields: [
        { key: 'requirement', label: 'Requirement', type: 'record', process: 'inward', required: true, list: true },
        { key: 'name', label: 'Name', type: 'text', required: true, list: true, search: true },
        { key: 'mobile', label: 'Mobile', type: 'phone', required: true, list: true, search: true, unique: true },
        { key: 'email', label: 'Email', type: 'email' },
        { key: 'source', label: 'Source', type: 'select', master: 'source', list: true },
        { key: 'experience', label: 'Experience (years)', type: 'number' },
        { key: 'expected_salary', label: 'Expected salary', type: 'money' },
      ],
      steps: [
        { code: 'S04', name: 'Screening', doer: 'recruiter', tat: { hours: 0 },
          results: [{ value: 'Accepted', color: 'green' }, { value: 'Rejected', color: 'red', outcome: 'reject' }] },
        { code: 'S05', name: 'Interested?', doer: 'recruiter', tat: { days: 3 }, how: 'Call / WhatsApp',
          results: [{ value: 'Interested', color: 'green' }, { value: 'Not Interested', color: 'red', outcome: 'reject' }] },
        { code: 'S06', name: 'Interview Scheduled', doer: 'recruiter', tat: { days: 2 },
          fields: [{ key: 'interview_at', label: 'Interview date & time', type: 'datetime' }],
          results: [{ value: 'Scheduled', color: 'green', requires: ['interview_at'] }, { value: 'Not Reachable', color: 'red', outcome: 'drop' }] },
        { code: 'S07', name: 'Came for Interview?', doer: 'recruiter', tat: { days: 1 }, planFrom: 'interview_at',
          results: [{ value: 'Came', color: 'green' }, { value: 'Rescheduled', color: 'amber', outcome: 'replan' }, { value: 'Not Came', color: 'red', outcome: 'drop' }] },
        { code: 'S08', name: 'Interview Result', doer: 'recruiter', tat: { days: 1 },
          results: [{ value: 'Selected', color: 'green' }, { value: 'Hold', color: 'amber', next: 'S09' }, { value: 'Rejected', color: 'red', outcome: 'reject' }] },
        { code: 'S09', name: 'Hold Decision', doer: 'approver', tat: { days: 3 }, optional: true,
          results: [{ value: 'Selected', color: 'green', next: 'S10' }, { value: 'Rejected', color: 'red', outcome: 'reject' }, { value: 'Still Hold', color: 'slate', outcome: 'replan' }] },
        { code: 'S10', name: 'Joining Date Fixed', doer: 'hr', tat: { days: 2 },
          fields: [{ key: 'joining_date', label: 'Joining date', type: 'date' }],
          results: [{ value: 'Date Fixed', color: 'green', requires: ['joining_date'], spawn: 'onboarding', outcome: 'close' }, { value: 'Declined', color: 'red', outcome: 'drop' }] },
      ],
    },
    {
      key: 'onboarding',
      label: 'Onboarding',
      noun: 'Joinee',
      icon: 'UserCheck',
      codePrefix: 'ONB',
      codeStart: 1,
      parent: 'outward',
      title: ['name'],
      fields: [
        { key: 'candidate', label: 'Candidate', type: 'record', process: 'outward', required: true, list: true },
        { key: 'name', label: 'Name', type: 'text', required: true, list: true, search: true },
        { key: 'mobile', label: 'Mobile', type: 'phone', list: true },
        { key: 'joining_date', label: 'Joining date', type: 'date', required: true, list: true },
        { key: 'department', label: 'Department', type: 'select', master: 'department', list: true },
      ],
      steps: [
        { code: 'S11', name: 'Joined?', doer: 'hr', tat: { days: 0 }, planFrom: 'joining_date',
          results: [{ value: 'Joined', color: 'green' }, { value: 'Not Joined', color: 'red', outcome: 'drop' }] },
        { code: 'S12', name: 'Induction & Training', doer: 'hr', tat: { days: 3 }, results: [{ value: 'Done', color: 'green' }] },
        { code: 'S13', name: '30-day Feedback', doer: 'hr', tat: { days: 30 }, results: [{ value: 'Good', color: 'green' }, { value: 'Left', color: 'red', outcome: 'drop' }] },
        { code: 'S14', name: '90-day Retention', doer: 'hr', tat: { days: 60 },
          results: [{ value: 'Retained', color: 'green', outcome: 'close' }, { value: 'Left', color: 'red', outcome: 'drop' }] },
      ],
    },
  ],

  // Dashboard (Looker deck): KPI cards + weekly Plan vs Actual per process (weeks run Monday → Sunday)
  dashboard: {
    kpis: [
      { label: 'Open requirements', process: 'inward', status: 'Open', tone: 'indigo' },
      { label: 'Candidates in process', process: 'outward', status: 'Open', tone: 'sky' },
      { label: 'Selected', process: 'outward', step: 'S08', result: 'Selected', tone: 'green' },
      { label: 'Joined', process: 'onboarding', step: 'S11', result: 'Joined', tone: 'green' },
    ],
  },
};
