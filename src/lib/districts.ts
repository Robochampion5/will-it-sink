import { cleanThai } from '@/lib/text'

// All 50, in English and Thai. Names from data/raw/thailand-flood-risk-zones.csv.
export const DISTRICTS: Record<string, string> = {
  'Bang Bon': 'บางบอน', 'Bang Kapi': 'บางกะปิ', 'Bang Khae': 'บางแค', 'Bang Khen': 'บางเขน', 'Bang Kho Laem': 'บางคอแหลม',
  'Bang Khun Thian': 'บางขุนเทียน', 'Bang Na': 'บางนา', 'Bang Phlat': 'บางพลัด', 'Bang Rak': 'บางรัก',
  'Bang Sue': 'บางซื่อ', 'Bangkok Noi': 'บางกอกน้อย', 'Bangkok Yai': 'บางกอกใหญ่', 'Bung Kum': 'บึงกุ่ม',
  Chatuchak: 'จตุจักร', 'Chom Thong': 'จอมทอง', 'Din Daeng': 'ดินแดง', 'Don Mueang': 'ดอนเมือง', Dusit: 'ดุสิต',
  'Huai Khwang': 'ห้วยขวาง', 'Khan Na Yao': 'คันนายาว', 'Khlong Sam Wa': 'คลองสามวา', 'Khlong San': 'คลองสาน',
  'Khlong Toei': 'คลองเตย', 'Lak Si': 'หลักสี่', 'Lat Krabang': 'ลาดกระบัง', 'Lat Phrao': 'ลาดพร้าว', 'Min Buri': 'มีนบุรี',
  'Nong Chok': 'หนองจอก', 'Nong Khaem': 'หนองแขม', 'Pathum Wan': 'ปทุมวัน', 'Phasi Charoen': 'ภาษีเจริญ',
  'Phaya Thai': 'พญาไท', 'Phra Khanong': 'พระโขนง', 'Phra Nakhon': 'พระนคร', 'Pom Prap Sattru Phai': 'ป้อมปราบศัตรูพ่าย',
  Prawet: 'ประเวศ', 'Rat Burana': 'ราษฎร์บูรณะ', Ratchathewi: 'ราชเทวี', 'Sai Mai': 'สายไหม', Samphanthawong: 'สัมพันธวงศ์',
  'Saphan Sung': 'สะพานสูง', Sathorn: 'สาทร', 'Suan Luang': 'สวนหลวง', 'Taling Chan': 'ตลิ่งชัน',
  'Thawi Watthana': 'ทวีวัฒนา', 'Thon Buri': 'ธนบุรี', 'Thung Khru': 'ทุ่งครุ', 'Wang Thonglang': 'วังทองหลาง',
  Watthana: 'วัฒนา', Yannawa: 'ยานนาวา',
}

// Names that the sound rules below can't match
const OTHER: [string, string][] = [
  ['Pom Prap', 'Pom Prap Sattru Phai'], ['ป้อมปราบ', 'Pom Prap Sattru Phai'], ['สาธร', 'Sathorn'],
  ['Rajthevi', 'Ratchathewi'], ['Ratchthewi', 'Ratchathewi'], ['Bang Khun Tien', 'Bang Khun Thian'],
]

/** Letters, vowel marks and digits only, with the ways of typing the same Thai word made equal. */
export const plain = (text: string): string =>
  cleanThai(text).normalize('NFKC').toLowerCase().replaceAll('เเ', 'แ').replaceAll('ฏ', 'ฎ')
    .replace(/([\u0e48-\u0e4b])\u0e4d/g, '\u0e4d$1').replace(/[^a-z0-9\u0e01-\u0e2e\u0e30-\u0e4e]/g, '')

// Thai names have many English spellings: Lat Phrao, Lad Prao. This gives them all the same letters.
const sound = (text: string): string =>
  // kh, ph and th come first, while the spaces are there: "Khet Huai" has no th.
  plain(text.toLowerCase().replace(/([pktd])h/g, '$1')).replace(/ch/g, 'j').replace(/d/g, 't').replace(/b/g, 'p').replace(/v/g, 'w').replace(/y/g, 'i')
    .replace(/ue|eu|oo/g, 'u').replace(/ee/g, 'i').replace(/ae/g, 'a').replace(/or/g, 'o').replace(/([a-z])\1/g, '$1')

const SPELLINGS = [...Object.entries(DISTRICTS).flatMap(([en, th]) => [[en, en], [th, en]]), ...OTHER]
  .map(([name, en]) => [sound(name), en])
  .sort(([a], [b]) => b.length - a.length) // Thawi Watthana before Watthana
const NOT_DISTRICTS = ['Chaeng Watthana'].map(sound) // a road

/** The districts named in a text, by their English name in our list. */
export function districtsIn(text: string): string[] {
  let left = NOT_DISTRICTS.reduce((rest, name) => rest.replaceAll(name, ' '), sound(text))
  const found = new Set<string>()
  for (const [name, en] of SPELLINGS)
    if (left.includes(name)) {
      found.add(en)
      left = left.replaceAll(name, ' ')
    }
  return [...found]
}
