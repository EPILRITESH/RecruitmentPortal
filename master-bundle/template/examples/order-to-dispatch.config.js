// =============================================================================
//  EXAMPLE: Order-to-Dispatch FMS (sales order → production → dispatch → payment)
//  Copy over server/project.config.js, or: npm run new-project -- ../o2d-portal "EPIL O2D" --example order-to-dispatch
//  Shows that a completely different Google-Sheet FMS becomes a portal by changing ONLY this file.
// =============================================================================
export default {
  app: { name: 'EPIL Order to Dispatch', short: 'O', subtitle: 'O2D FMS Portal', company: 'EPIL Group', logo: '/logo.png', timezoneOffsetMin: 330 },

  roles: { admin: 'Admin', sales: 'Sales Coordinator', ppc: 'PPC / Planning', production: 'Production', qc: 'Quality Check', dispatch: 'Dispatch', accounts: 'Accounts' },

  calendar: { workStartHour: 9, workEndHour: 19, weeklyOff: [0] },

  masters: [
    { type: 'customer', label: 'Customers' },
    { type: 'product', label: 'Products' },
    { type: 'transporter', label: 'Transporters' },
  ],

  backup: { emails: ['2019paper@gmail.com'], hour: 19 },

  processes: [
    {
      key: 'order', label: 'Sales Orders', noun: 'Order', icon: 'ShoppingCart', codePrefix: 'SO', codeStart: 1001,
      title: ['customer', 'product'],
      fields: [
        { key: 'customer', label: 'Customer', type: 'select', master: 'customer', required: true, list: true, search: true },
        { key: 'product', label: 'Product', type: 'select', master: 'product', required: true, list: true },
        { key: 'quantity', label: 'Quantity (kg)', type: 'number', required: true, list: true },
        { key: 'rate', label: 'Rate (₹/kg)', type: 'money', required: true },
        { key: 'po_number', label: 'Customer PO no.', type: 'text', search: true },
        { key: 'delivery_date', label: 'Promised delivery', type: 'date', list: true },
        { key: 'priority', label: 'Priority', type: 'select', options: ['Normal', 'Urgent'], list: true },
        { key: 'remarks', label: 'Remarks', type: 'textarea' },
      ],
      steps: [
        { code: 'O1', name: 'Order Confirmation', doer: 'sales', tat: { hours: 4 }, how: 'Confirm rate, quantity and date with the customer',
          results: [{ value: 'Confirmed', color: 'green' }, { value: 'Cancelled', color: 'red', outcome: 'drop' }] },
        { code: 'O2', name: 'Production Planning', doer: 'ppc', tat: { days: 1 },
          fields: [{ key: 'plan_date', label: 'Planned production date', type: 'date' }],
          results: [{ value: 'Planned', color: 'green', requires: ['plan_date'] }, { value: 'Material Short', color: 'amber', outcome: 'replan' }] },
        { code: 'O3', name: 'Production Done', doer: 'production', tat: { days: 0 }, planFrom: 'plan_date',
          fields: [{ key: 'produced_qty', label: 'Produced quantity (kg)', type: 'number' }],
          results: [{ value: 'Done', color: 'green', requires: ['produced_qty'] }, { value: 'Delayed', color: 'amber', outcome: 'replan' }] },
        { code: 'O4', name: 'Quality Check', doer: 'qc', tat: { hours: 6 },
          results: [{ value: 'Passed', color: 'green' }, { value: 'Rework', color: 'amber', next: 'O3' }] },
        { code: 'O5', name: 'Dispatch', doer: 'dispatch', tat: { days: 1 },
          fields: [{ key: 'invoice_no', label: 'Invoice no.', type: 'text' }, { key: 'transporter', label: 'Transporter', type: 'select', master: 'transporter' }, { key: 'lr_no', label: 'LR / vehicle no.', type: 'text' }],
          results: [{ value: 'Dispatched', color: 'green', requires: ['invoice_no'], spawn: 'payment' }] },
        { code: 'O6', name: 'Delivery Confirmation', doer: 'sales', tat: { days: 3 },
          results: [{ value: 'Delivered', color: 'green', outcome: 'close' }, { value: 'Complaint', color: 'red', outcome: 'hold' }] },
      ],
    },
    {
      key: 'payment', label: 'Payment Follow-up', noun: 'Payment', icon: 'Wallet', codePrefix: 'PAY', codeStart: 1, parent: 'order',
      title: ['customer', 'invoice_no'],
      fields: [
        { key: 'order', label: 'Order', type: 'record', process: 'order', required: true, list: true },
        { key: 'customer', label: 'Customer', type: 'select', master: 'customer', list: true },
        { key: 'invoice_no', label: 'Invoice no.', type: 'text', list: true, search: true },
        { key: 'amount', label: 'Invoice amount', type: 'money', list: true },
      ],
      steps: [
        { code: 'P1', name: 'Payment Reminder', doer: 'accounts', tat: { days: 25 }, how: 'Call the customer 5 days before the due date',
          results: [{ value: 'Reminded', color: 'green' }] },
        { code: 'P2', name: 'Payment Received', doer: 'accounts', tat: { days: 5 },
          fields: [{ key: 'received_amount', label: 'Amount received', type: 'money' }, { key: 'utr', label: 'UTR / cheque no.', type: 'text' }],
          results: [{ value: 'Received', color: 'green', requires: ['received_amount'], outcome: 'close' }, { value: 'Part / Not Received', color: 'amber', outcome: 'replan' }] },
      ],
    },
  ],

  dashboard: {
    kpis: [
      { label: 'Open orders', process: 'order', status: 'Open', tone: 'indigo' },
      { label: 'Dispatched (dates)', process: 'order', step: 'O5', result: 'Dispatched', tone: 'green' },
      { label: 'On hold / complaints', process: 'order', status: 'Hold', tone: 'amber' },
      { label: 'Payments pending', process: 'payment', status: 'Open', tone: 'red' },
    ],
  },
};
