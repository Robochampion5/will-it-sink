"""English names for car parks. The translations here are ours, not OpenStreetMap's.

Only names of a clear place are translated. The rest stay empty: no name is made up.
"""
import re

OUR_CAR_PARKS = {
    "อาคารจอดรถเมเจอร์เอกมัย": "Major Ekkamai car park",
    "อาคารจอดรถงามวงศ์วาน 1": "Ngam Wong Wan car park 1",
    "อาคารจอดรถงามวงศ์วาน 2": "Ngam Wong Wan car park 2",
    "อาคารจอดรถเซ็นทรัลพลาซาพระราม 2": "CentralPlaza Rama 2 car park",
    "อาคารจอดรถวิภาวดี": "Vibhavadi car park",
    "อาคารจอดรถบางเขน": "Bang Khen car park",
    "อาคารปฏิบัติธรรมพฺรหฺมรํสี": "Wat Rakhang car park",
    "อาคารจอดแล้วจร สถานีแยก คปอ.": "Yaek Kor Por Aor station Park & Ride",
    "อาคารจอดแล้วจร มีนบุรี": "Min Buri Park & Ride",
    "อาคารจอดรถ วัดชัยภูมิการาม": "Wat Chaiyaphum Karam car park",
    "ที่จอดรถตั้งจั้วหลี": "Tang Chua Li car park",
    "ที่จอดรถครัวพริกไท": "Khrua Phrik Thai restaurant car park",
    "ที่จอดรถร้านเนื้อนุ่ม หมูอร่อย": "Nuea Num Mu Aroi restaurant car park",
    "ที่จอดรถอาคารสินทร": "Sindhorn Building car park",
    "ลานจอดรถการกีฬาแห่งประเทศไทย": "Sports Authority of Thailand car park",
    "วัดสุทธาโภชน์": "Wat Sutthaphot car park",
    "ที่จอดรถร้าน Sea Time": "Sea Time car park",
    "ที่จอดรถไปรษณีย์รองเมือง": "Rong Mueang post office car park",
    "ลานจอดรถ North Garden": "North Garden car park",
    "ลาดจอดรถ เดอะมอลล์ บางกะปิ ใหม่": "The Mall Bang Kapi new car park",
    "ลานจอดรถ แมคโคร ลาดพร้าว": "Makro Lat Phrao car park",
    "ลานจอดรถ โต๋เต๋บาร์": "To Te Bar car park",
    "ลานจอดรถ ซุเปอร์คุ้ม": "Super Khum car park",
    "ลานจอดรถประกันสังคม เขตพื้นที่ 9": "Social Security Office Area 9 car park",
    "ลานจอดรถ ตลาดอินทรารักษ์": "Inthararak Market car park",
    "ลานจอดรถคณะพลังงาน": "Faculty of Energy car park",
    "ลานจอดรถหน้าตลาดสามย่าน": "Sam Yan Market car park",
    "ลานจอดรถเซ็นเตอร์พอยท์": "Center Point car park",
    "ลานจอดรถสนามหลวงเหนือ": "North Sanam Luang car park",
    "ลานจอดรถใหญ่ พารากอน": "Paragon main car park",
    "ลานจอดรถโบอิ้ง": "Boeing car park",
    "ที่จอดรถ พรทวีอพาร์ทเม้นท์": "Phon Thawi Apartment car park",
    "ที่จอดรถ บ้านสบายอพาร์ทเม้นท์": "Ban Sabai Apartment car park",
    "ที่จอดรถ บ้านข้าวหอมอพาร์ทเม้นท์": "Ban Khao Hom Apartment car park",
    "ที่จอดรถร้าน Blue Parrot": "Blue Parrot car park",
    "ลาดจอดรถ CQK 1": "CQK 1 car park",
    "ลานจอดรถ CQK 2": "CQK 2 car park",
    "ลานจอดรถป้าตุ๋ม": "Pa Tum car park",
    "ที่จอดรถ Conice": "Conice car park",
    "ที่จอดรถ Cyber Printing Group": "Cyber Printing Group car park",
    "ลานจอดรถโรงพยาบาลศิครินทร์": "Sikarin Hospital car park",
    "ที่จอดรถ R&B Karaoke": "R&B Karaoke car park",
    "ลานจอดรถลีโอ": "Leo car park",
}

THAI = re.compile(r"[\u0e00-\u0e7f]")
# Words that don't say which place it is, and lone letters and numbers such as "S2".
SAYS_NOTHING = re.compile(
    r"\b(car[ -]?park|parking|park (and|&) ride|building|bldg|lot|area|floor|fl|after|vip|red|[a-z]?\d{0,2})\b|[\W_]", re.I)


def english_car_park(tags):
    ours = OUR_CAR_PARKS.get(tags.get("name"))
    if ours:
        return ours
    for name in (tags.get("name:en"), tags.get("name")):
        if name and not THAI.search(name) and SAYS_NOTHING.sub("", name):
            return name
    return None
