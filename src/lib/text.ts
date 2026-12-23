// Every sentence, label and error on screen, in both languages. The keys are in the same order in both.
// Only what is the same in both languages stays in the code: brand names, required credits and car names.

export type Lang = 'en' | 'th'
type Value = string | number

const en = {
  // Language switch: each choice is written in its own language
  language: { label: 'Language', th: 'ไทย', en: 'English' },

  // Names and units
  cm: 'cm',
  centimetres: (cm: Value) => `${cm} cm`,
  and: (first: Value, last: Value) => `${first} and ${last}`,
  car: 'car',
  yourCar: (car: Value) => `your ${car}`,
  yourGarage: 'your garage entrance',
  yourBasement: 'your basement',
  roadName: (road: Value) => `${road}`,
  districtName: (district: Value) => `${district}`,
  place: (road: Value, district: Value) => `${road} in ${district}`,
  body: { sedan: 'Sedan', hatchback: 'Hatchback', suv: 'SUV', mpv: 'MPV', pickup: 'Pickup' },

  // Dates
  months: ['Jan', 'Feb', 'Mar', 'Apr', 'May', 'Jun', 'Jul', 'Aug', 'Sep', 'Oct', 'Nov', 'Dec'],
  weekdays: ['Sun', 'Mon', 'Tue', 'Wed', 'Thu', 'Fri', 'Sat'],
  today: 'Today',

  // The answer
  status: {
    SAFE: 'Safe',
    AT_RISK: 'At risk',
    REMOVE_NOW: 'Remove now',
    STAY_AWAY: 'Stay away',
    NOT_ENOUGH_DATA: 'Not enough data',
  },
  answer: {
    label: 'Answer',
    disclaimer: 'Based on past floods. This is not a guarantee. Follow official warnings first.',
    waterStreet: 'Water is already around my car',
    waterBasement: 'Water is already on the road or ramp',
    // Stay away
    stayAway: 'Water is already there. Do not go to your car.',
    lifeFirst: "A car can be replaced. You can't.",
    // Remove now
    moveNow: 'If the road is still dry, move your car now.',
    officialWarning: 'There is an official flood warning.',
    rainForecast: 'Heavy rain is forecast.',
    rainExpected: 'Heavy rain is expected.',
    // Upper floor
    upperFloor: "Street floods can't reach an upper floor.",
    leaveIt: 'Leave it there.',
    roadsAround: 'The roads around it can still flood, so check before you drive.',
    // A road with flood records
    flooded: (place: Value, worst: Value) => `${place} has flooded up to ${worst}.`,
    deepEnough: (yours: Value) => `That's deep enough to reach ${yours}.`,
    deeperCould: (yours: Value) => `A deeper flood could reach ${yours}.`,
    floodedOnce: (place: Value) => `${place} has flooded only once on record, so we can't call it safe.`,
    floodedTwice: (place: Value) => `${place} has flooded only twice on record, so we can't call it safe.`,
    safe: (place: Value, worst: Value, yours: Value) => `The worst flood on ${place} was ${worst}. That doesn't reach ${yours}.`,
    canLeaveIt: 'You can leave it where it is.',
    floodsWithoutRain: 'Roads here can also flood on days with little rain in the forecast.',
    fewRecords: "We have few records here, so we're being extra careful.",
    // A road without flood records
    noRecord: 'We have no flood record for this road.',
    cannotJudge: "We have no flood record for this road, so we can't judge it.",
    noRecordBut: (why: Value) => `We have no flood record for this road, but ${why}.`,
    moreLikely: 'this spot is more likely than most to get a flood report',
    moreLikelySentence: 'This spot is more likely than most to get a flood report.',
    parkHigherIfDry: 'If the road is still dry, park somewhere higher to be careful.',
    parkHigherInRain: 'Park somewhere higher when rain is coming.',
    parkHigherIfWater: 'If water gathers here when it rains, park somewhere higher.',
  },

  // Heights
  height: {
    garageLabel: 'How high is your garage entrance? (cm)',
    carLabel: 'How high is its underside? (cm)',
    enterGarage: 'Enter the height of your garage entrance',
    enterCar: "Enter the height of your car's underside",
    check: 'Check the height',
    garageHelp: "Measure from the road to the top of the hump or barrier. If it's flat, enter 0.",
    carHelp: 'Your handbook calls it ground clearance.',
    garageIs: (height: Value) => `Your garage entrance: ${height}`,
    carIs: (height: Value) => `Underside of your car: ${height}`,
    invalid: (example: Value) => `Enter a number in centimetres, such as ${example}.`,
    carTooHigh: "That's higher than the cars we know. Measure from the road to the lowest part under the car, not the door.",
    oneMetre: "That's 1 metre.",
    overOneMetre: "That's over 1 metre.",
    enterCentimetres: 'Enter the height in centimetres.',
    didYouMean: (height: Value) => `Did you mean ${height}?`,
    garageTooHigh: "We can't check entrances of 1 metre or higher.",
    use: (height: Value) => `Use ${height}`,
  },

  // Questions in the top bar
  ask: {
    road: 'Where is it parked?',
    roadHint: 'Choose your road',
    roadUnlisted: "My road isn't listed",
    chosenRoad: (road: Value, district: Value) => `${road}, ${district}`,
    spot: 'What kind of spot?',
    street: 'Street',
    basement: 'Basement',
    upper: 'Upper floor',
    car: 'Which car?',
    carHint: 'Choose your car',
    carUnlisted: "My car isn't listed",
    forgetCar: 'Forget my car',
  },

  // First screen
  start: {
    title: "Could a flood reach your parked car in Bangkok? Choose your road and car.",
    example: 'See an example',
    isExample: 'Example. Choose your own road and car above.',
  },

  // Drawing
  drawing: {
    toScale: 'Heights to scale',
    worst: 'Worst flood here',
    noFlood: 'No flood on record for this road',
    noWater: 'No flood on record for this road, so no water is drawn',
    garage: 'Your garage entrance',
    underside: (yours: Value) => `Underside of ${yours}`,
    varies: ', varies by version',
    upperFloor: 'Your car is on an upper floor',
  },

  // Flood history
  history: {
    none: 'No floods on record',
    noneNote: 'We have no flood record for this road. That does not mean it stays dry.',
    days: (place: Value, days: Value, since: Value) => `${place} has flooded on ${days} ${days === 1 ? 'day' : 'days'} since ${since}`,
    reached: (reached: Value, days: Value, yours: Value) =>
      `${reached} of ${days} past flood ${days === 1 ? 'day' : 'days'} here reached ${yours}'s height`,
    last: (date: Value, worst: Value) => `Last flood: ${date}. Deepest: ${worst}.`,
    showDates: 'Show all dates',
    allDates: 'All flood dates, newest first',
  },

  // Rain
  rain: {
    subtitle: 'Rain forecast for Bangkok, in mm',
    loading: 'Checking the rain forecast',
    low: 'Little or no rain today and tomorrow',
    watch: 'Some rain today or tomorrow',
    high: 'Heavy rain today or tomorrow',
    unavailable: 'Forecast unavailable',
    askDriver: 'What does your weather app say for today and tomorrow?',
    answerLow: 'Little or no rain',
    answerWatch: 'Some rain',
    answerHigh: 'Heavy rain',
    chance: (percent: Value) =>
      `On days with a forecast like this, a main road somewhere in Bangkok flooded about ${percent}% of the time. This is for all of Bangkok, not your street.`,
    warning: 'There is an official flood warning for my area',
  },

  // Flood reports from the public
  reports: {
    tapTitle: "Tap the map where you're parked",
    tapNote: "We'll check flood reports from the public near that spot.",
    noneTitle: 'No reports for this spot',
    noneNote:
      "We have no reports for this spot, so we can't compare it. We only have reports from Bangkok. That doesn't mean it stays dry.",
    lower: 'Chance of a flood report: lower than usual',
    average: 'Chance of a flood report: about average',
    higher: 'Chance of a flood report: higher than usual',
    compared: 'Compared with other places in Bangkok where people report problems.',
    nearPin: 'Flood reports near the pin',
    nearSpot: 'Flood reports near this spot',
    noneNear: 'No flood reports within about 100 m since 2022.',
    noneNearButClose: 'No flood reports within about 100 m since 2022, but there are some a little further away.',
    near: (count: Value, years: Value) => `${count} flood ${count === 1 ? 'report' : 'reports'} within about 100 m, in ${years}.`,
    deepest: (depth: Value) => `Deepest level people reported: ${depth}.`,
    depth: { ankle: 'up to the ankle', shin: 'up to the shin', knee: 'up to the knee', waist: 'up to the waist or higher' },
    extra: "This is extra information. It doesn't change the answer.",
    few: "Few reports doesn't mean it stays dry.",
    notAll: "People don't report every flood. This doesn't mean it stays dry.",
    roadsReached: (yours: Value, reached: Value, roads: Value) =>
      `On Bangkok roads with records, the worst flood reached ${yours}'s height on ${reached} of ${roads}.`,
    send: 'Report a flood to the city',
  },

  // Parking
  parking: {
    stayTitle: 'Leave the car where it is',
    stayNote:
      "Stay on higher ground and wait for the water to go down. Don't start the engine afterwards. Call a mechanic or your insurer first.",
    moveTitle: 'Move it to one of these',
    otherTitle: 'Other parking nearby',
    saferTitle: 'Safer parking nearby',
    noNeed: "You don't need to move. These are here if you want them.",
    followWarning: 'Follow what the official warning tells you.',
    higherButFollow: 'Your spot is higher than the floods on record, but follow what the official warning tells you.',
    useUpper: 'In a multi-storey car park, use an upper floor.',
    callFirst: "We don't know if spaces are free. Call or check before you go.",
    none: (km: Value) => `We found no suitable car park within ${km} km.`,
    needMap: 'We need the map to find parking near you. Reload the page to try again.',
    multistorey: 'Multi-storey car park',
    open: 'Open car park',
    near: (kind: Value, road: Value) => `${kind} near ${road}`,
    metresAway: (metres: Value) => `about ${metres} m away`,
    kilometresAway: (km: Value) => `about ${km} km away`,
    nameAndDistance: (name: Value, metres: Value) => `${name} (${metres} m away)`,
    directions: 'Directions',
    directionsTo: (name: Value) => `Directions to ${name}`,
  },

  // Map
  map: {
    label: 'Map',
    cityHelp: 'Map of roads that flood often. Arrow keys move it, plus and minus zoom.',
    spotHelp: 'Map of your parking spot. Arrow keys move it, plus and minus zoom, Enter puts the pin in the middle.',
    zoomIn: 'Zoom in',
    zoomOut: 'Zoom out',
    roadsOften: 'Roads that flood often',
    often: 'Floods often',
    tapToShow: 'Tap the map to show where your car is.',
    tapExact: 'Zoom in and tap your exact spot',
    approximate: 'Approximate area. Tap the map to move the pin to your car.',
    movePin: 'Tap the map to move the pin to your car',
    broken: "The map couldn't load.",
  },

  // Share
  share: {
    button: 'Share',
    includePin: 'Include my pin',
    pinNote: 'This shows where your car is parked.',
    copied: 'Link copied',
    copyByHand: 'Copy this link',
  },

  // The two boxes that send text to Google's AI
  ai: {
    privacy: "This is sent to Google's AI, which may use it to improve its products. Don't include personal details.",
    cancel: 'Cancel',
    close: 'Close',
    yes: 'Yes',
    no: 'No',
    // Flood warning reader
    openWarning: 'Have a flood warning? Paste it or add a screenshot.',
    warningBox: 'Flood warning',
    addPicture: 'Add a screenshot',
    pictureAdded: 'Screenshot added',
    removePicture: 'Remove',
    trySample: 'Try a sample',
    isSample: 'Sample, not a real warning',
    sample: (date: Value) =>
      `Flood warning for all of Bangkok, ${date}. Very heavy rain is expected today and tonight. Low-lying roads may flood. Move belongings to higher ground.`,
    readWarning: 'Read the warning',
    readingWarning: 'Reading the warning...',
    warningFailed: "We couldn't read it. If you have an official warning, tick the box yourself.",
    notWarning: "This doesn't look like a flood warning.",
    elsewhere: "This warning doesn't name a part of Bangkok that we know.",
    otherDistrict: (districts: Value, mine: Value) => `This warning is for ${districts}. It doesn't mention ${mine}.`,
    myArea: 'your area',
    ended: (date: Value) => `This warning ended on ${date}.`,
    old: (date: Value) => `This warning is from ${date}. Look for a newer one.`,
    later: (date: Value) => `This warning starts on ${date}. Check again closer to that day.`,
    askDistrict: (districts: Value) => `This warning is for ${districts}. Is your car there?`,
    askDate: 'Is this warning for today or tomorrow?',
    wholeCity: 'all of Bangkok',
    warningFor: (place: Value) => `For ${place}`,
    oneDay: (date: Value) => `On ${date}`,
    fromDay: (date: Value) => `From ${date}`,
    untilDay: (date: Value) => `Until ${date}`,
    days: (first: Value, last: Value) => `From ${first} to ${last}`,
    useIt: 'Use this warning?',
    cannotCheck: "We can't check if this warning is real. Make sure it came from the city or the weather department.",
    used: 'We ticked the box because of this warning. You can untick it.',
    // Describe it in your own words
    openDescribe: 'Or describe it',
    describeBox: 'Describe where your car is',
    describeHint: 'My Honda City is in a basement near Asok. The ramp is about 20 cm high.',
    describe: 'Fill in the form',
    describing: 'Reading your description...',
    describeFailed: "We couldn't read it. Choose your road and car yourself.",
    filled: 'We filled in what we found. Check it before you trust the answer.',
    isUpper: 'Is your car on an upper floor?',
    isBasement: (height: Value) => `Is your car in a basement with an entrance ${height} high?`,
    whichRoad: 'Which road?',
    whichCar: 'Which car?',
    more: 'If yours is not here, choose it in the list.',
    unknownRoad: "We couldn't find that road. Choose it in the list, or choose \"My road isn't listed\".",
    unknownCar: "We couldn't find that car. Choose it in the list, or choose \"My car isn't listed\".",
    noRoad: 'You didn\'t name a road. Choose it in the list.',
    noCar: 'You didn\'t name a car. Choose it in the list.',
    noSpot: 'You didn\'t say what kind of spot it is. Check that too.',
  },

  // Footer: each one goes before or around a link
  footer: {
    records: 'Flood records:',
    recordsFrom: 'from the Bangkok Metropolitan Administration',
    roads: 'Roads and car parks:',
    contributors: 'OpenStreetMap contributors',
    forecast: 'Forecast:',
    reports: 'Flood reports:',
  },
}

type Text = typeof en

const CAR = 'รถ'
const LONG_NAMES = /^(ถนน|ซอย|ตรอก|สะพาน|ทาง)/ // names that already say what they are

const th: Text = {
  // Language switch: each choice is written in its own language
  language: { label: 'ภาษา', th: 'ไทย', en: 'English' },

  // Names and units
  cm: 'ซม.',
  centimetres: (cm) => `${cm} ซม.`,
  and: (first, last) => `${first} และ ${last}`,
  car: CAR,
  yourCar: (car) => (car === CAR ? 'รถของคุณ' : `รถ ${car} ของคุณ`),
  yourGarage: 'ทางเข้าที่จอดรถของคุณ',
  yourBasement: 'ที่จอดรถชั้นใต้ดินของคุณ',
  // A number after Sukhumvit, or ซอย and a number at the end, is a side street.
  roadName: (road) => (LONG_NAMES.test(`${road}`) ? `${road}` : `${/^สุขุมวิท \d|ซอย \d+$/.test(`${road}`) ? 'ซอย' : 'ถนน'}${road}`),
  districtName: (district) => `เขต${district}`,
  place: (road, district) => `${road} ${district}`,
  body: { sedan: 'รถเก๋ง', hatchback: 'รถแฮทช์แบ็ก', suv: 'รถ SUV', mpv: 'รถ MPV', pickup: 'รถกระบะ' },

  // Dates
  months: ['ม.ค.', 'ก.พ.', 'มี.ค.', 'เม.ย.', 'พ.ค.', 'มิ.ย.', 'ก.ค.', 'ส.ค.', 'ก.ย.', 'ต.ค.', 'พ.ย.', 'ธ.ค.'],
  weekdays: ['อา.', 'จ.', 'อ.', 'พ.', 'พฤ.', 'ศ.', 'ส.'],
  today: 'วันนี้',

  // The answer
  status: {
    SAFE: 'ปลอดภัย',
    AT_RISK: 'เสี่ยง',
    REMOVE_NOW: 'ย้ายรถทันที',
    STAY_AWAY: 'ห้ามเข้าใกล้',
    NOT_ENOUGH_DATA: 'ข้อมูลไม่พอ',
  },
  answer: {
    label: 'คำตอบ',
    disclaimer: 'ประเมินจากน้ำท่วมในอดีต ไม่ใช่การรับประกัน ให้ทำตามประกาศเตือนของทางการก่อนเสมอ',
    waterStreet: 'มีน้ำรอบรถของฉันแล้ว',
    waterBasement: 'มีน้ำบนถนนหรือทางลาดแล้ว',
    // Stay away
    stayAway: 'มีน้ำอยู่ตรงนั้นแล้ว ห้ามไปที่รถเด็ดขาด',
    lifeFirst: 'รถหาใหม่ได้ แต่ชีวิตหาใหม่ไม่ได้',
    // Remove now
    moveNow: 'ถ้าถนนยังแห้งอยู่ ให้ย้ายรถทันที',
    officialWarning: 'มีประกาศเตือนน้ำท่วมจากทางการ',
    rainForecast: 'พยากรณ์อากาศบอกว่าจะมีฝนตกหนัก',
    rainExpected: 'คาดว่าจะมีฝนตกหนัก',
    // Upper floor
    upperFloor: 'น้ำที่ท่วมถนนขึ้นไม่ถึงชั้นบน',
    leaveIt: 'จอดรถไว้ที่เดิม',
    roadsAround: 'ถนนรอบ ๆ ยังท่วมได้ ให้ตรวจสอบก่อนขับรถออกไป',
    // A road with flood records
    flooded: (place, worst) => `${place} เคยท่วมสูงถึง ${worst}`,
    deepEnough: (yours) => `น้ำสูงขนาดนี้ท่วมถึง${yours}ได้`,
    deeperCould: (yours) => `ถ้าน้ำสูงกว่านี้ อาจท่วมถึง${yours}`,
    floodedOnce: (place) => `${place} มีบันทึกน้ำท่วมเพียงครั้งเดียว เราจึงบอกไม่ได้ว่าปลอดภัย`,
    floodedTwice: (place) => `${place} มีบันทึกน้ำท่วมเพียงสองครั้ง เราจึงบอกไม่ได้ว่าปลอดภัย`,
    safe: (place, worst, yours) => `น้ำท่วมสูงสุดที่เคยบันทึกไว้ที่${place} คือ ${worst} ซึ่งไม่ถึง${yours}`,
    canLeaveIt: 'จอดไว้ที่เดิมได้',
    floodsWithoutRain: 'ถนนแถวนี้ท่วมได้ แม้ในวันที่พยากรณ์ว่าฝนตกน้อย',
    fewRecords: 'ที่นี่มีบันทึกน้อย เราจึงประเมินอย่างระวังเป็นพิเศษ',
    // A road without flood records
    noRecord: 'เราไม่มีบันทึกน้ำท่วมของถนนนี้',
    cannotJudge: 'เราไม่มีบันทึกน้ำท่วมของถนนนี้ จึงประเมินไม่ได้',
    noRecordBut: (why) => `เราไม่มีบันทึกน้ำท่วมของถนนนี้ แต่${why}`,
    moreLikely: 'จุดนี้มีโอกาสมีคนแจ้งน้ำท่วมมากกว่าจุดส่วนใหญ่',
    moreLikelySentence: 'จุดนี้มีโอกาสมีคนแจ้งน้ำท่วมมากกว่าจุดส่วนใหญ่',
    parkHigherIfDry: 'ถ้าถนนยังแห้งอยู่ ให้ไปจอดในที่ที่สูงกว่านี้ เพื่อความไม่ประมาท',
    parkHigherInRain: 'เมื่อฝนกำลังจะมา ให้ไปจอดในที่ที่สูงกว่านี้',
    parkHigherIfWater: 'ถ้าตรงนี้มีน้ำขังเวลาฝนตก ให้ไปจอดในที่ที่สูงกว่านี้',
  },

  // Heights
  height: {
    garageLabel: 'ทางเข้าที่จอดรถสูงจากพื้นถนนเท่าไร (ซม.)',
    carLabel: 'ใต้ท้องรถสูงจากพื้นเท่าไร (ซม.)',
    enterGarage: 'ใส่ความสูงของทางเข้าที่จอดรถ',
    enterCar: 'ใส่ความสูงใต้ท้องรถของคุณ',
    check: 'ตรวจสอบความสูงอีกครั้ง',
    garageHelp: 'วัดจากพื้นถนนถึงจุดสูงสุดของเนินหรือแผงกั้นน้ำ ถ้าทางเข้าเรียบเสมอถนน ให้ใส่ 0',
    carHelp: 'ในคู่มือรถเรียกว่า ระยะต่ำสุดจากพื้น หรือ ความสูงใต้ท้องรถ',
    garageIs: (height) => `ทางเข้าที่จอดรถของคุณ: ${height}`,
    carIs: (height) => `ใต้ท้องรถของคุณ: ${height}`,
    invalid: (example) => `ใส่ตัวเลขเป็นเซนติเมตร เช่น ${example}`,
    carTooHigh: 'สูงกว่ารถทุกรุ่นที่เรารู้จัก ให้วัดจากพื้นถนนถึงจุดต่ำสุดใต้ท้องรถ ไม่ใช่ถึงประตู',
    oneMetre: 'นั่นคือ 1 เมตร',
    overOneMetre: 'นั่นสูงเกิน 1 เมตร',
    enterCentimetres: 'ใส่ความสูงเป็นเซนติเมตร',
    didYouMean: (height) => `คุณหมายถึง ${height} ใช่ไหม`,
    garageTooHigh: 'เราตรวจสอบทางเข้าที่สูงตั้งแต่ 1 เมตรขึ้นไปไม่ได้',
    use: (height) => `ใช้ ${height}`,
  },

  // Questions in the top bar
  ask: {
    road: 'จอดรถที่ไหน',
    roadHint: 'เลือกถนน',
    roadUnlisted: 'ไม่มีถนนของฉัน',
    chosenRoad: (road, district) => `${road} ${district}`,
    spot: 'จอดแบบไหน',
    street: 'ริมถนน',
    basement: 'ชั้นใต้ดิน',
    upper: 'ชั้นบน',
    car: 'รถรุ่นไหน',
    carHint: 'เลือกรถ',
    carUnlisted: 'ไม่มีรถของฉัน',
    forgetCar: 'ลบรถที่จำไว้',
  },

  // First screen
  start: {
    title: 'น้ำจะท่วมถึงรถที่คุณจอดในกรุงเทพฯ ได้ไหม เลือกถนนและรถของคุณ',
    example: 'ดูตัวอย่าง',
    isExample: 'นี่คือตัวอย่าง เลือกถนนและรถของคุณเองด้านบน',
  },

  // Drawing
  drawing: {
    toScale: 'ความสูงในภาพเป็นไปตามสัดส่วนจริง',
    worst: 'น้ำท่วมสูงสุดที่นี่',
    noFlood: 'ไม่มีบันทึกน้ำท่วมของถนนนี้',
    noWater: 'ไม่มีบันทึกน้ำท่วมของถนนนี้ จึงไม่ได้วาดน้ำไว้',
    garage: 'ทางเข้าที่จอดรถของคุณ',
    underside: (yours) => `ใต้ท้อง${yours}`,
    varies: ' (ต่างกันไปตามรุ่นย่อย)',
    upperFloor: 'รถของคุณอยู่ชั้นบน',
  },

  // Flood history
  history: {
    none: 'ไม่มีบันทึกน้ำท่วม',
    noneNote: 'เราไม่มีบันทึกน้ำท่วมของถนนนี้ แต่ไม่ได้แปลว่าถนนนี้จะไม่ท่วม',
    days: (place, days, since) => `${place} เคยท่วม ${days} วัน ตั้งแต่ปี ${since}`,
    reached: (reached, days, yours) => `ที่นี่เคยท่วม ${days} วัน มี ${reached} วันที่น้ำสูงถึงระดับ${yours}`,
    last: (date, worst) => `ท่วมล่าสุด: ${date} สูงสุด: ${worst}`,
    showDates: 'ดูวันที่ทั้งหมด',
    allDates: 'วันที่น้ำท่วมทั้งหมด เรียงจากล่าสุด',
  },

  // Rain
  rain: {
    subtitle: 'พยากรณ์ฝนในกรุงเทพฯ หน่วยเป็น มม.',
    loading: 'กำลังตรวจสอบพยากรณ์ฝน',
    low: 'วันนี้และพรุ่งนี้ฝนตกน้อยหรือไม่ตก',
    watch: 'วันนี้หรือพรุ่งนี้มีฝนบ้าง',
    high: 'วันนี้หรือพรุ่งนี้มีฝนตกหนัก',
    unavailable: 'ไม่มีข้อมูลพยากรณ์ฝน',
    askDriver: 'แอปพยากรณ์อากาศของคุณบอกว่าวันนี้และพรุ่งนี้เป็นอย่างไร',
    answerLow: 'ฝนน้อยหรือไม่มีฝน',
    answerWatch: 'มีฝนบ้าง',
    answerHigh: 'ฝนตกหนัก',
    chance: (percent) =>
      `ที่ผ่านมา ในวันที่พยากรณ์ฝนเป็นแบบนี้ ประมาณ ${percent}% ของวันมีถนนสายหลักอย่างน้อยหนึ่งสายในกรุงเทพฯ ท่วม ตัวเลขนี้เป็นของทั้งกรุงเทพฯ ไม่ใช่ของถนนที่คุณจอด`,
    warning: 'มีประกาศเตือนน้ำท่วมจากทางการในพื้นที่ของฉัน',
  },

  // Flood reports from the public
  reports: {
    tapTitle: 'แตะแผนที่ตรงจุดที่คุณจอดรถ',
    tapNote: 'เราจะตรวจดูรายงานน้ำท่วมจากประชาชนใกล้จุดนั้น',
    noneTitle: 'ไม่มีรายงานสำหรับจุดนี้',
    noneNote: 'เรามีรายงานเฉพาะในกรุงเทพฯ จุดนี้ไม่มีรายงาน จึงเปรียบเทียบไม่ได้ แต่ไม่ได้แปลว่าจุดนี้จะไม่ท่วม',
    lower: 'โอกาสมีรายงานน้ำท่วม: น้อยกว่าปกติ',
    average: 'โอกาสมีรายงานน้ำท่วม: ประมาณค่าเฉลี่ย',
    higher: 'โอกาสมีรายงานน้ำท่วม: มากกว่าปกติ',
    compared: 'เทียบกับที่อื่นในกรุงเทพฯ ที่มีคนแจ้งปัญหา',
    nearPin: 'รายงานน้ำท่วมใกล้หมุด',
    nearSpot: 'รายงานน้ำท่วมใกล้จุดนี้',
    noneNear: 'ไม่มีรายงานน้ำท่วมในระยะประมาณ 100 ม. ตั้งแต่ปี 2022',
    noneNearButClose: 'ไม่มีรายงานน้ำท่วมในระยะประมาณ 100 ม. ตั้งแต่ปี 2022 แต่มีรายงานไกลออกไปอีกเล็กน้อย',
    near: (count, years) => `มีรายงานน้ำท่วม ${count} ครั้งในระยะประมาณ 100 ม. ในปี ${years}`,
    deepest: (depth) => `ระดับน้ำสูงสุดที่มีคนรายงาน: ${depth}`,
    depth: { ankle: 'ถึงข้อเท้า', shin: 'ถึงหน้าแข้ง', knee: 'ถึงหัวเข่า', waist: 'ถึงเอวหรือสูงกว่า' },
    extra: 'นี่เป็นข้อมูลเพิ่มเติม ไม่ได้เปลี่ยนคำตอบ',
    few: 'มีรายงานน้อย ไม่ได้แปลว่าจะไม่ท่วม',
    notAll: 'น้ำท่วมบางครั้งไม่มีคนรายงาน ข้อมูลนี้ไม่ได้แปลว่าจะไม่ท่วม',
    roadsReached: (yours, reached, roads) =>
      `จากถนนในกรุงเทพฯ ที่มีบันทึก ${roads} สาย มี ${reached} สายที่น้ำท่วมสูงสุดถึงระดับ${yours}`,
    send: 'แจ้งน้ำท่วมให้กรุงเทพมหานคร',
  },

  // Parking
  parking: {
    stayTitle: 'ทิ้งรถไว้ที่เดิม ห้ามไปเอารถ',
    stayNote: 'อยู่บนที่สูงและรอให้น้ำลด หลังน้ำลดแล้วห้ามส\u2060ตาร์ตเครื่องยนต์ ให้โทรหาช่างหรือบริษัทประกันก่อน',
    moveTitle: 'ย้ายรถไปที่จอดแห่งใดแห่งหนึ่งต่อไปนี้',
    otherTitle: 'ที่จอดรถอื่นใกล้คุณ',
    saferTitle: 'ที่จอดรถใกล้คุณที่ปลอดภัยกว่า',
    noNeed: 'คุณไม่จำเป็นต้องย้ายรถ เราแสดงที่จอดเหล่านี้ไว้เผื่อคุณต้องการ',
    followWarning: 'ให้ทำตามประกาศเตือนของทางการ',
    higherButFollow: 'จุดจอดของคุณสูงกว่าน้ำท่วมที่เคยบันทึกไว้ แต่ให้ทำตามประกาศเตือนของทางการ',
    useUpper: 'ถ้าเป็นอาคารจอดรถ ให้จอดชั้นบน',
    callFirst: 'เราไม่รู้ว่ามีที่ว่างหรือไม่ ให้โทรถามหรือตรวจสอบก่อนไป',
    none: (km) => `เราไม่พบที่จอดรถที่เหมาะสมในระยะ ${km} กม.`,
    needMap: 'เราต้องใช้แผนที่เพื่อหาที่จอดรถใกล้คุณ โหลดหน้านี้ใหม่เพื่อลองอีกครั้ง',
    multistorey: 'อาคารจอดรถ',
    open: 'ลานจอดรถ',
    near: (kind, road) => `${kind} ใกล้ ${road}`,
    metresAway: (metres) => `ห่างประมาณ ${metres}\u00a0ม.`,
    kilometresAway: (km) => `ห่างประมาณ ${km}\u00a0กม.`,
    nameAndDistance: (name, metres) => `${name} (ห่าง ${metres} ม.)`,
    directions: 'นำทาง',
    directionsTo: (name) => `นำทางไป ${name}`,
  },

  // Map
  map: {
    label: 'แผนที่',
    cityHelp: 'แผนที่ถนนที่ท่วมบ่อย กดปุ่มลูกศรเพื่อเลื่อน กดบวกหรือลบเพื่อซูม',
    spotHelp: 'แผนที่จุดจอดรถของคุณ กดปุ่มลูกศรเพื่อเลื่อน กดบวกหรือลบเพื่อซูม กดเอนเทอร์เพื่อปักหมุดตรงกลาง',
    zoomIn: 'ซูมเข้า',
    zoomOut: 'ซูมออก',
    roadsOften: 'ถนนที่ท่วมบ่อย',
    often: 'ท่วมบ่อย',
    tapToShow: 'แตะแผนที่เพื่อบอกว่ารถของคุณอยู่ที่ไหน',
    tapExact: 'ซูมเข้าแล้วแตะจุดที่จอดรถ',
    approximate: 'ตำแหน่งโดยประมาณ แตะแผนที่เพื่อย้ายหมุดไปที่รถของคุณ',
    movePin: 'แตะแผนที่เพื่อย้ายหมุดไปที่รถของคุณ',
    broken: 'โหลดแผนที่ไม่ได้',
  },

  // Share
  share: {
    button: 'แชร์',
    includePin: 'รวมหมุดของฉันด้วย',
    pinNote: 'คนที่เห็นลิงก์จะรู้ว่ารถของคุณจอดอยู่ที่ไหน',
    copied: 'คัดลอกลิงก์แล้ว',
    copyByHand: 'คัดลอกลิงก์นี้',
  },

  // The two boxes that send text to Google's AI
  ai: {
    privacy: 'ข้อความหรือภาพนี้จะถูกส่งไปที่ AI ของ Google ซึ่งอาจนำไปใช้พัฒนาผลิตภัณฑ์ กรุณาอย่าใส่ข้อมูลส่วนตัว',
    cancel: 'ยกเลิก',
    close: 'ปิด',
    yes: 'ใช่',
    no: 'ไม่ใช่',
    // Flood warning reader
    openWarning: 'มีประกาศเตือนน้ำท่วมไหม วางข้อความหรือเพิ่มภาพหน้าจอได้',
    warningBox: 'ประกาศเตือนน้ำท่วม',
    addPicture: 'เพิ่มภาพหน้าจอ',
    pictureAdded: 'เพิ่มภาพแล้ว',
    removePicture: 'ลบภาพ',
    trySample: 'ลองใช้ตัวอย่าง',
    isSample: 'ตัวอย่าง ไม่ใช่ประกาศจริง',
    sample: (date) =>
      `ประกาศเตือนน้ำท่วมทั่วกรุงเทพฯ วันที่ ${date} คาดว่าจะมีฝนตกหนักมากในวันนี้และคืนนี้ ถนนในที่ลุ่มอาจมีน้ำท่วม ขอให้ยกของขึ้นที่สูง`,
    readWarning: 'อ่านประกาศ',
    readingWarning: 'กำลังอ่านประกาศ...',
    warningFailed: 'เราอ่านไม่ได้ ถ้าคุณมีประกาศเตือนจากทางการ ให้ติ๊กช่องด้วยตัวเอง',
    notWarning: 'ข้อความนี้ดูไม่เหมือนประกาศเตือนน้ำท่วม',
    elsewhere: 'ประกาศนี้ไม่ได้ระบุพื้นที่ในกรุงเทพฯ ที่เรารู้จัก',
    otherDistrict: (districts, mine) => `ประกาศนี้สำหรับ${districts} ไม่ได้พูดถึง${mine}`,
    myArea: 'พื้นที่ของคุณ',
    ended: (date) => `ประกาศนี้สิ้นสุดแล้วเมื่อวันที่ ${date}`,
    old: (date) => `ประกาศนี้เป็นของวันที่ ${date} กรุณาหาประกาศที่ใหม่กว่านี้`,
    later: (date) => `ประกาศนี้เริ่มวันที่ ${date} กรุณาตรวจสอบอีกครั้งเมื่อใกล้ถึงวันนั้น`,
    askDistrict: (districts) => `ประกาศนี้สำหรับ${districts} รถของคุณอยู่ที่นั่นใช่ไหม`,
    askDate: 'ประกาศนี้สำหรับวันนี้หรือพรุ่งนี้ใช่ไหม',
    wholeCity: 'ทั่วกรุงเทพฯ',
    warningFor: (place) => `พื้นที่: ${place}`,
    oneDay: (date) => `วันที่ ${date}`,
    fromDay: (date) => `ตั้งแต่วันที่ ${date}`,
    untilDay: (date) => `ถึงวันที่ ${date}`,
    days: (first, last) => `ตั้งแต่วันที่ ${first} ถึง ${last}`,
    useIt: 'ใช้ประกาศนี้ใช่ไหม',
    cannotCheck: 'เราตรวจสอบไม่ได้ว่าประกาศนี้เป็นของจริงหรือไม่ กรุณาดูให้แน่ใจว่ามาจากกรุงเทพมหานครหรือกรมอุตุนิยมวิทยา',
    used: 'เราติ๊กช่องให้ตามประกาศนี้ คุณเอาออกได้',
    // Describe it in your own words
    openDescribe: 'หรือเล่าด้วยคำของคุณเอง',
    describeBox: 'เล่าว่ารถของคุณจอดอยู่ที่ไหน',
    describeHint: 'รถ Honda City จอดอยู่ชั้นใต้ดินใกล้อโศก ทางลาดสูงประมาณ 20 ซม.',
    describe: 'กรอกข้อมูลให้ฉัน',
    describing: 'กำลังอ่านข้อความของคุณ...',
    describeFailed: 'เราอ่านไม่ได้ กรุณาเลือกถนนและรถด้วยตัวเอง',
    filled: 'เรากรอกข้อมูลที่พบให้แล้ว กรุณาตรวจสอบก่อนเชื่อคำตอบ',
    isUpper: 'รถของคุณจอดอยู่ชั้นบนใช่ไหม',
    isBasement: (height) => `รถของคุณจอดอยู่ชั้นใต้ดินที่มีทางเข้าสูง ${height} ใช่ไหม`,
    whichRoad: 'ถนนไหน',
    whichCar: 'รถรุ่นไหน',
    more: 'ถ้าไม่มีในนี้ ให้เลือกจากรายการ',
    unknownRoad: 'เราไม่พบถนนนี้ ให้เลือกจากรายการ หรือเลือก "ไม่มีถนนของฉัน"',
    unknownCar: 'เราไม่พบรถรุ่นนี้ ให้เลือกจากรายการ หรือเลือก "ไม่มีรถของฉัน"',
    noRoad: 'คุณไม่ได้บอกชื่อถนน ให้เลือกจากรายการ',
    noCar: 'คุณไม่ได้บอกรุ่นรถ ให้เลือกจากรายการ',
    noSpot: 'คุณไม่ได้บอกว่าจอดในที่แบบไหน กรุณาตรวจสอบด้วย',
  },

  // Footer: each one goes before or around a link
  footer: {
    records: 'บันทึกน้ำท่วม:',
    recordsFrom: 'ข้อมูลจากกรุงเทพมหานคร',
    roads: 'ถนนและที่จอดรถ:',
    contributors: 'ผู้ร่วมสร้าง OpenStreetMap',
    forecast: 'พยากรณ์อากาศ:',
    reports: 'รายงานน้ำท่วม:',
  },
}

export const TEXT: Record<Lang, Text> = { en, th }

// Thai writes a space between sentences, not a full stop.
export const joinSentences = (parts: string[], lang: Lang = 'en'): string =>
  parts.join(lang === 'th' ? ' ' : '. ').replaceAll('..', '.')

// Map data has invisible zero-width characters and a few Thai digits (ร.๙). We show normal digits.
export const cleanThai = (name: string): string =>
  name
    .replace(/[\u200b-\u200d\u2060\ufeff]/g, '')
    .replace(/[\u0e50-\u0e59]/g, (digit) => String(digit.charCodeAt(0) - 0x0e50))
