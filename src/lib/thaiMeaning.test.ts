import { expect, it } from 'vitest'
import { TEXT } from '@/lib/text'

// These Thai words decide what a driver answers or does. A swapped label or a lost "not" would look fine to
// every other test, so each one is written out here. Change it only after someone has read the new Thai.
const MEANING: Record<string, string> = {
  'ask.street': 'ริมถนน',
  'ask.basement': 'ชั้นใต้ดิน',
  'ask.upper': 'ชั้นบน',
  'answer.waterStreet': 'มีน้ำรอบรถของฉันแล้ว',
  'answer.waterBasement': 'มีน้ำบนถนนหรือทางลาดแล้ว',
  'answer.stayAway': 'มีน้ำอยู่ตรงนั้นแล้ว ห้ามไปที่รถเด็ดขาด',
  'answer.lifeFirst': 'รถหาใหม่ได้ แต่ชีวิตหาใหม่ไม่ได้',
  'answer.moveNow': 'ถ้าถนนยังแห้งอยู่ ให้ย้ายรถทันที',
  'answer.upperFloor': 'น้ำที่ท่วมถนนขึ้นไม่ถึงชั้นบน',
  'answer.roadsAround': 'ถนนรอบ ๆ ยังท่วมได้ ให้ตรวจสอบก่อนขับรถออกไป',
  'answer.floodedOnce': 'A มีบันทึกน้ำท่วมเพียงครั้งเดียว เราจึงบอกไม่ได้ว่าปลอดภัย',
  'answer.floodedTwice': 'A มีบันทึกน้ำท่วมเพียงสองครั้ง เราจึงบอกไม่ได้ว่าปลอดภัย',
  'answer.safe': 'น้ำท่วมสูงสุดที่เคยบันทึกไว้ที่A คือ B ซึ่งไม่ถึงC',
  'answer.canLeaveIt': 'จอดไว้ที่เดิมได้',
  'answer.floodsWithoutRain': 'ถนนแถวนี้ท่วมได้ แม้ในวันที่พยากรณ์ว่าฝนตกน้อย',
  'answer.noRecord': 'เราไม่มีบันทึกน้ำท่วมของถนนนี้',
  'answer.cannotJudge': 'เราไม่มีบันทึกน้ำท่วมของถนนนี้ จึงประเมินไม่ได้',
  'status.SAFE': 'ปลอดภัย',
  'status.AT_RISK': 'เสี่ยง',
  'status.REMOVE_NOW': 'ย้ายรถทันที',
  'status.STAY_AWAY': 'ห้ามเข้าใกล้',
  'status.NOT_ENOUGH_DATA': 'ข้อมูลไม่พอ',
  'rain.answerLow': 'ฝนน้อยหรือไม่มีฝน',
  'rain.answerWatch': 'มีฝนบ้าง',
  'rain.answerHigh': 'ฝนตกหนัก',
  'rain.low': 'วันนี้และพรุ่งนี้ฝนตกน้อยหรือไม่ตก',
  'rain.watch': 'วันนี้หรือพรุ่งนี้มีฝนบ้าง',
  'rain.high': 'วันนี้หรือพรุ่งนี้มีฝนตกหนัก',
  'rain.warning': 'มีประกาศเตือนน้ำท่วมจากทางการในพื้นที่ของฉัน',
  'reports.lower': 'โอกาสมีรายงานน้ำท่วม: น้อยกว่าปกติ',
  'reports.average': 'โอกาสมีรายงานน้ำท่วม: ประมาณค่าเฉลี่ย',
  'reports.higher': 'โอกาสมีรายงานน้ำท่วม: มากกว่าปกติ',
  'reports.noneNote': 'เรามีรายงานเฉพาะในกรุงเทพฯ จุดนี้ไม่มีรายงาน จึงเปรียบเทียบไม่ได้ แต่ไม่ได้แปลว่าจุดนี้จะไม่ท่วม',
  'reports.few': 'มีรายงานน้อย ไม่ได้แปลว่าจะไม่ท่วม',
  'reports.notAll': 'น้ำท่วมบางครั้งไม่มีคนรายงาน ข้อมูลนี้ไม่ได้แปลว่าจะไม่ท่วม',
  'history.noneNote': 'เราไม่มีบันทึกน้ำท่วมของถนนนี้ แต่ไม่ได้แปลว่าถนนนี้จะไม่ท่วม',
  'parking.stayTitle': 'ทิ้งรถไว้ที่เดิม ห้ามไปเอารถ',
  'parking.stayNote': 'อยู่บนที่สูงและรอให้น้ำลด หลังน้ำลดแล้วห้ามส\u2060ตาร์ตเครื่องยนต์ ให้โทรหาช่างหรือบริษัทประกันก่อน',
  'parking.useUpper': 'ถ้าเป็นอาคารจอดรถ ให้จอดชั้นบน',
  'ai.useIt': 'ใช้ประกาศนี้ใช่ไหม',
  'ai.askDate': 'ประกาศนี้สำหรับวันนี้หรือพรุ่งนี้ใช่ไหม',
  'ai.otherDistrict': 'ประกาศนี้สำหรับA ไม่ได้พูดถึงB',
  'ai.askDistrict': 'ประกาศนี้สำหรับA รถของคุณอยู่ที่นั่นใช่ไหม',
  'ai.cannotCheck': 'เราตรวจสอบไม่ได้ว่าประกาศนี้เป็นของจริงหรือไม่ กรุณาดูให้แน่ใจว่ามาจากกรุงเทพมหานครหรือกรมอุตุนิยมวิทยา',
  'ai.warningFailed': 'เราอ่านไม่ได้ ถ้าคุณมีประกาศเตือนจากทางการ ให้ติ๊กช่องด้วยตัวเอง',
  'ai.isSample': 'ตัวอย่าง ไม่ใช่ประกาศจริง',
  'ai.isUpper': 'รถของคุณจอดอยู่ชั้นบนใช่ไหม',
  'ai.yes': 'ใช่',
  'ai.no': 'ไม่ใช่',
  'parking.followWarning': 'ให้ทำตามประกาศเตือนของทางการ',
}

it.each(Object.entries(MEANING))('Thai for %s is still the checked sentence', (path, thai) => {
  const entry = path.split('.').reduce<unknown>((group, key) => (group as Record<string, unknown>)[key], TEXT.th)
  expect(typeof entry === 'function' ? entry('A', 'B', 'C') : entry).toBe(thai)
})
