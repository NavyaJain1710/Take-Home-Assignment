// The service definition: one place that describes what the customer buys,
// what it costs, and every step to done. Served to the browser via /api/service.
module.exports = {
  id: 'gst-registration',
  name: 'GST Registration',
  tagline: 'Get your GSTIN without visiting a CA office. A licensed professional files it; you track every step here.',
  price: 1499,
  govtFee: 0,
  slaWorkingDays: 7,
  constitutions: ['Proprietorship', 'Partnership', 'LLP', 'Private Limited'],
  states: [
    'Andhra Pradesh', 'Assam', 'Bihar', 'Chhattisgarh', 'Delhi', 'Goa', 'Gujarat', 'Haryana',
    'Himachal Pradesh', 'Jharkhand', 'Karnataka', 'Kerala', 'Madhya Pradesh', 'Maharashtra',
    'Odisha', 'Punjab', 'Rajasthan', 'Tamil Nadu', 'Telangana', 'Uttar Pradesh', 'Uttarakhand',
    'West Bengal', 'Other'
  ],
  // who = whose turn it is while the order sits in this step
  stages: [
    { key: 'documents', title: 'Upload your documents', who: 'customer', typical: 'About 1 day',
      desc: 'Upload the documents below. Clear photos or PDFs are fine.' },
    { key: 'review', title: 'Professional reviews them', who: 'pro', typical: '1 working day',
      desc: 'A GST professional checks every document. If something is unclear, we ask you to re-upload it.' },
    { key: 'filed', title: 'Filed on the GST portal', who: 'govt', typical: '1 working day',
      desc: 'Your application is submitted. You get an application number (ARN) to track it.' },
    { key: 'verification', title: 'Department verification', who: 'govt', typical: '3 to 4 working days',
      desc: 'A tax officer checks the application. Sometimes they ask a question; we will tell you if so.' },
    { key: 'issued', title: 'GSTIN issued', who: 'none', typical: 'Done',
      desc: 'Your GST number is ready. Certificate is attached here.' }
  ],
  docs: [
    { key: 'pan', label: 'PAN card', hint: 'Of the proprietor, partner or company', required: true },
    { key: 'aadhaar', label: 'Aadhaar card', hint: 'Front and back, of the owner or authorised signatory', required: true },
    { key: 'photo', label: 'Passport-size photo', hint: 'JPG or PNG', required: true },
    { key: 'address', label: 'Business address proof', hint: 'Electricity bill, or rent agreement with the owner\'s bill', required: true },
    { key: 'bank', label: 'Bank proof', hint: 'Cancelled cheque or first page of passbook', required: true },
    { key: 'incorp', label: 'Constitution proof', hint: 'Partnership deed, LLP agreement or Certificate of Incorporation', required: true,
      onlyFor: ['Partnership', 'LLP', 'Private Limited'] }
  ]
};
