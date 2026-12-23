/**
 * Reference data for the CIN / LLPIN checker.
 *
 * Everything the checker claims about an identifier comes from this file.
 * Nothing here is guessed: each table says where it comes from and, where a code
 * is uncertain or historical, says so in a note that the page shows to the user.
 */

/* ------------------------------------------------------------------ *
 * 1. State / union-territory codes (CIN positions 7–8)
 *
 * MCA assigns one two-letter code per state or union territory, set by the
 * Registrar of Companies that incorporated the company. All 36 current codes
 * are listed, plus the historical codes that still appear in older CINs.
 * ------------------------------------------------------------------ */

export const STATES = {
  AN: { name: 'Andaman & Nicobar Islands' },
  AP: {
    name: 'Andhra Pradesh',
    note: 'Companies now in Telangana were incorporated under AP before the 2014 split and were recoded to TG. An older document may still show AP.',
  },
  AR: { name: 'Arunachal Pradesh' },
  AS: { name: 'Assam' },
  BR: { name: 'Bihar' },
  CH: { name: 'Chandigarh' },
  CT: { name: 'Chhattisgarh' },
  DC: {
    name: 'Delhi',
    note: 'Registrar of Companies, NCT of Delhi-II (central, west, north, north-west and north-east Delhi, and Shahdara). RoC office created by MCA notification S.O. 4850(E) of 23 October 2025; the code has been seen on CINs issued since February 2026.',
  },
  DL: { name: 'Delhi' },
  DN: { name: 'Dadra & Nagar Haveli and Daman & Diu' },
  GA: { name: 'Goa' },
  GJ: { name: 'Gujarat' },
  HP: { name: 'Himachal Pradesh' },
  HR: { name: 'Haryana' },
  JH: { name: 'Jharkhand' },
  JK: { name: 'Jammu & Kashmir' },
  KA: { name: 'Karnataka' },
  KL: { name: 'Kerala' },
  LD: { name: 'Lakshadweep' },
  LH: { name: 'Ladakh' },
  ME: {
    name: 'Maharashtra',
    note: 'Registrar of Companies, Nagpur, covering the Vidarbha districts. RoC office created by MCA notification S.O. 4850(E) of 23 October 2025; the code has been seen on CINs issued since February 2026.',
  },
  MH: { name: 'Maharashtra' },
  ML: { name: 'Meghalaya' },
  MN: { name: 'Manipur' },
  MP: { name: 'Madhya Pradesh' },
  MR: {
    name: 'Maharashtra',
    note: 'Registrar of Companies, Mumbai-II at Navi Mumbai (Thane, Palghar, Raigad, Nashik and nearby districts). RoC office created by MCA notification S.O. 4850(E) of 23 October 2025; the code has been seen on CINs issued since February 2026.',
  },
  MZ: { name: 'Mizoram' },
  NL: { name: 'Nagaland' },
  OD: { name: 'Odisha' },
  PB: { name: 'Punjab' },
  PN: {
    name: 'Maharashtra',
    note: 'Maharashtra companies on the Pune register carry PN rather than MH.',
  },
  PY: { name: 'Puducherry' },
  RJ: { name: 'Rajasthan' },
  SK: { name: 'Sikkim' },
  TG: { name: 'Telangana', note: 'Includes companies recoded from AP after the 2014 split.' },
  TN: { name: 'Tamil Nadu' },
  TR: { name: 'Tripura' },
  TS: {
    name: 'Telangana',
    note: 'Newer Telangana CINs use TS; older ones use TG.',
  },
  TZ: {
    name: 'Tamil Nadu',
    note: 'Tamil Nadu companies registered with the Coimbatore Registrar carry TZ rather than TN. Seen in L74999TZ1984PLC001456 (Titan Company).',
  },
  UP: { name: 'Uttar Pradesh' },
  UR: { name: 'Uttarakhand' },
  UT: {
    name: 'Uttarakhand',
    note: 'Newer Uttarakhand CINs use UT; older ones use UR.',
  },
  UW: {
    name: 'Uttar Pradesh',
    note: 'Registrar of Companies, Uttar Pradesh-II at Noida (Gautam Buddha Nagar, Ghaziabad, Meerut, Agra and nearby districts). RoC office created by MCA notification S.O. 4850(E) of 23 October 2025; the code has been seen on CINs issued since February 2026.',
  },
  WB: { name: 'West Bengal' },
  WR: {
    name: 'West Bengal',
    note: 'Registrar of Companies, Kolkata-II, covering West Bengal outside Kolkata district. RoC office created by MCA notification S.O. 4850(E) of 23 October 2025; the code has been seen on CINs issued since February 2026.',
  },

  // Historical codes. Still valid on the CINs that carry them.
  OR: {
    name: 'Odisha',
    historical: true,
    note: 'Historical code, used before the state was renamed. New CINs use OD.',
  },
  DD: {
    name: 'Daman & Diu',
    historical: true,
    note: 'Historical code. Daman & Diu merged with Dadra & Nagar Haveli in 2020; new CINs use DN.',
  },
};

/**
 * Two-letter codes people reach for that MCA does not use, with the code it
 * does use. Shown as a hint, never applied automatically.
 */
export const STATE_CONFUSIONS = {
  UK: 'UT',
  UA: 'UT',
  LA: 'LH',
  CG: 'CT',
  OL: 'OD',
  DH: 'DN',
  PO: 'PY',
  MA: 'MH',
};

/* ------------------------------------------------------------------ *
 * 2. Company class codes (CIN positions 13–15)
 *
 * `confidence: 'high'` means the meaning is attested by MCA or MoSPI material.
 * `confidence: 'reported'` means it is consistent across professional
 * references but we have not seen it in a government document; the page labels
 * those so a CA can tell the difference.
 * ------------------------------------------------------------------ */

export const CLASSES = {
  PLC: { label: 'Public limited company', private: false, confidence: 'high' },
  PTC: { label: 'Private limited company', private: true, confidence: 'high' },
  OPC: { label: 'One Person Company', private: true, confidence: 'high', since: 2014 },
  NPL: {
    label: 'Section 8 company (not-for-profit)',
    private: false,
    confidence: 'high',
  },
  GOI: { label: 'Government company (Union Government)', private: false, confidence: 'high' },
  SGC: { label: 'Government company (State Government)', private: false, confidence: 'high' },
  FTC: {
    label: 'Private company that is a subsidiary of a foreign company',
    private: true,
    confidence: 'high',
  },
  FLC: {
    label: 'Public company that is a subsidiary of a foreign company',
    private: false,
    confidence: 'high',
  },
  GAP: { label: 'Public company limited by guarantee', private: false, confidence: 'reported' },
  GAT: { label: 'Private company limited by guarantee', private: true, confidence: 'reported' },
  ULL: { label: 'Public company with unlimited liability', private: false, confidence: 'reported' },
  ULT: { label: 'Private company with unlimited liability', private: true, confidence: 'reported' },
  SGT: {
    label: 'State Government company, private',
    private: true,
    confidence: 'reported',
  },
  NPV: {
    label: 'Section 8 company, private',
    private: true,
    confidence: 'reported',
  },
};

/* ------------------------------------------------------------------ *
 * 3. Industry code (CIN positions 2–6)
 *
 * The first two digits are the NIC division. The table below is NIC-2008,
 * which is what MCA has used since 2008. Companies incorporated earlier carry
 * a code from NIC-1987, NIC-1998 or NIC-2004, where the same two digits can
 * mean something else, so the page labels any pre-2008 reading as uncertain.
 * ------------------------------------------------------------------ */

export const NIC_DIVISIONS = {
  '01': 'Crop and animal production, hunting and related activities',
  '02': 'Forestry and logging',
  '03': 'Fishing and aquaculture',
  '05': 'Mining of coal and lignite',
  '06': 'Extraction of crude petroleum and natural gas',
  '07': 'Mining of metal ores',
  '08': 'Other mining and quarrying',
  '09': 'Mining support service activities',
  10: 'Manufacture of food products',
  11: 'Manufacture of beverages',
  12: 'Manufacture of tobacco products',
  13: 'Manufacture of textiles',
  14: 'Manufacture of wearing apparel',
  15: 'Manufacture of leather and related products',
  16: 'Manufacture of wood and products of wood and cork',
  17: 'Manufacture of paper and paper products',
  18: 'Printing and reproduction of recorded media',
  19: 'Manufacture of coke and refined petroleum products',
  20: 'Manufacture of chemicals and chemical products',
  21: 'Manufacture of pharmaceuticals, medicinal chemical and botanical products',
  22: 'Manufacture of rubber and plastics products',
  23: 'Manufacture of other non-metallic mineral products',
  24: 'Manufacture of basic metals',
  25: 'Manufacture of fabricated metal products, except machinery and equipment',
  26: 'Manufacture of computer, electronic and optical products',
  27: 'Manufacture of electrical equipment',
  28: 'Manufacture of machinery and equipment not elsewhere classified',
  29: 'Manufacture of motor vehicles, trailers and semi-trailers',
  30: 'Manufacture of other transport equipment',
  31: 'Manufacture of furniture',
  32: 'Other manufacturing',
  33: 'Repair and installation of machinery and equipment',
  35: 'Electricity, gas, steam and air conditioning supply',
  36: 'Water collection, treatment and supply',
  37: 'Sewerage',
  38: 'Waste collection, treatment and disposal; materials recovery',
  39: 'Remediation and other waste management services',
  41: 'Construction of buildings',
  42: 'Civil engineering',
  43: 'Specialised construction activities',
  45: 'Wholesale and retail trade and repair of motor vehicles and motorcycles',
  46: 'Wholesale trade, except of motor vehicles and motorcycles',
  47: 'Retail trade, except of motor vehicles and motorcycles',
  49: 'Land transport and transport via pipelines',
  50: 'Water transport',
  51: 'Air transport',
  52: 'Warehousing and support activities for transportation',
  53: 'Postal and courier activities',
  55: 'Accommodation',
  56: 'Food and beverage service activities',
  58: 'Publishing activities',
  59: 'Motion picture, video, television and music production',
  60: 'Programming and broadcasting activities',
  61: 'Telecommunications',
  62: 'Computer programming, consultancy and related activities',
  63: 'Information service activities',
  64: 'Financial service activities, except insurance and pension funding',
  65: 'Insurance, reinsurance and pension funding',
  66: 'Activities auxiliary to financial service and insurance activities',
  68: 'Real estate activities',
  69: 'Legal and accounting activities',
  70: 'Head office and management consultancy activities',
  71: 'Architecture and engineering; technical testing and analysis',
  72: 'Scientific research and development',
  73: 'Advertising and market research',
  74: 'Other professional, scientific and technical activities',
  75: 'Veterinary activities',
  77: 'Rental and leasing activities',
  78: 'Employment activities',
  79: 'Travel agency, tour operator and reservation services',
  80: 'Security and investigation activities',
  81: 'Services to buildings and landscape activities',
  82: 'Office administrative and business support activities',
  84: 'Public administration and defence; compulsory social security',
  85: 'Education',
  86: 'Human health activities',
  87: 'Residential care activities',
  88: 'Social work activities without accommodation',
  90: 'Creative, arts and entertainment activities',
  91: 'Libraries, archives, museums and other cultural activities',
  92: 'Gambling and betting activities',
  93: 'Sports, amusement and recreation activities',
  94: 'Activities of membership organisations',
  95: 'Repair of computers and personal and household goods',
  96: 'Other personal service activities',
  97: 'Activities of households as employers of domestic personnel',
  98: 'Undifferentiated goods- and services-producing activities of households',
  99: 'Activities of extraterritorial organisations and bodies',
};

/** MCA's placeholder for "industry not classified". Very common on older CINs. */
export const NIC_UNCLASSIFIED = '99999';

/**
 * MCA moved to NIC-2008 in 2008. A CIN issued before then carries a code from
 * an earlier NIC edition, so the division name above may not be the industry
 * that was actually recorded.
 */
export const NIC_2008_FROM = 2008;
