import { DEPARTMENTS } from '@one-inbox/shared';

// Phone numbers use the 0300-0000xxx range so they read as obviously fake.
const fakePhone = (n: number) => `0300-${String(n).padStart(7, '0')}`;

const OWNER_NAMES = [
  'Zubair Ahmed', 'Muhammad Aslam', 'Fatima Noor', 'Bilal Hussain', 'Ayesha Siddiqui',
  'Kamran Yousaf', 'Sadia Malik', 'Tariq Mehmood', 'Nadeem Akhtar', 'Rabia Khan',
  'Shahid Iqbal', 'Hina Rauf', 'Waqas Javed', 'Farhan Saeed', 'Samina Bibi',
  'Adeel Chaudhry', 'Naveed Anjum', 'Mariam Shah', 'Rashid Latif', 'Uzma Farooq',
  'Hamza Butt', 'Khalid Mahmood', 'Saima Parveen', 'Junaid Ali', 'Asif Raza',
];
export const OWNERS = OWNER_NAMES.map((name, i) => ({
  membershipNo: `ET-${String(i + 1).padStart(4, '0')}`,
  name,
  phone: fakePhone(101 + i),
}));

export const DEALERS = [
  ['Rehmat Estate', 'Imran'],
  ['Al-Madina Properties', 'Sajid Mehmood'],
  ['City Star Associates', 'Faisal Qureshi'],
  ['Punjab Land Advisors', 'Usama Tahir'],
  ['Green Valley Realtors', 'Nasir Abbas'],
  ['Prime Plot Consultants', 'Danish Ali'],
].map(([agencyName, agentName], i) => ({ agencyName, agentName, phone: fakePhone(201 + i) }));

export const CUSTOMERS = [
  { name: 'Salman Haider', kind: 'LEAD' as const },
  { name: 'Iqra Nawaz', kind: 'LEAD' as const },
  { name: 'Owais Qadir', kind: 'LEAD' as const },
  { name: 'Mehwish Tahir', kind: 'CUSTOMER' as const },
  { name: 'Zeeshan Haq', kind: 'CUSTOMER' as const },
].map((customer, i) => ({ ...customer, phone: fakePhone(301 + i) }));

/** One login per department (e.g. file.transfer.possession@oneinbox.test) plus the clerk, whose role is ADMIN. */
export const STAFF = [
  ...DEPARTMENTS.map((department) => ({
    email: `${department.toLowerCase().replaceAll('_', '.')}@oneinbox.test`,
    name: `${department.toLowerCase().replaceAll('_', ' ')} test user`,
    role: 'STAFF' as const,
    department,
  })),
  { email: 'admin@oneinbox.test', name: 'clerk test user', role: 'ADMIN' as const, department: null },
];
