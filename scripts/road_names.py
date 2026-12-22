"""Road names fixed or written by hand. Except for some search names, everything here is ours, not OpenStreetMap's.

The raw flood list spells some streets in two ways. SAME_ROAD joins them, so one
street has one flood record. The raw files are never edited.

OUR_ENGLISH holds English names we wrote, for roads OpenStreetMap doesn't cover or
names differently from what people say.
"""
import re

SAME_ROAD = {
    "ราชดำริห์": "ราชดำริ",
    "สาธรใต้": "สาทรใต้",
    "ประดิพัทธิ": "ประดิพัทธ์",
    "เซนต์หลุยส์": "เซนหลุยส์",
    "อโศกมนตรี": "สุขุมวิท 21(อโศก)",
    "เพชรบุรีตัดใหม่": "เพชรบุรี",
    "สุขุมวิท 103": "อุดมสุข",
    "เเจ้งวัฒนะ": "แจ้งวัฒนะ",  # typed with two "เ" instead of one "แ"
}
SAME_ROAD_IN_DISTRICT = {
    ("bangkok-chatuchak", "เสนานิคม 1 ซอย 1"): "เสนานิคม",
}

# Other names for a road: what people may type, and what OpenStreetMap calls it.
ALSO_CALLED = {
    "สุขุมวิท 21(อโศก)": ["Asok Montri"],
    "เพชรบุรี": ["New Phetchaburi"],
    "อุดมสุข": ["Udom Suk"],
    "ประชาราษฎร์ 1": ["Pracha Rat Sai 1", "ประชาราษฎร์สาย 1"],
    "ประชาราษฎร์ 2": ["Pracha Rat Sai 2", "ประชาราษฎร์สาย 2"],
}


def fix_road(district_slug, name):
    """Return the one name we use for this road."""
    return SAME_ROAD_IN_DISTRICT.get((district_slug, name)) or SAME_ROAD.get(name, name)


def search_names(district_slug, name):
    """Return the other names this road can be found by. For search only, never shown."""
    old = [o for o, new in SAME_ROAD.items() if new == name]
    old += [o for (slug, o), new in SAME_ROAD_IN_DISTRICT.items() if (slug, new) == (district_slug, name)]
    return ALSO_CALLED.get(name, []) + old


OUR_ENGLISH = {
    "สุขุมวิท 21(อโศก)": "Sukhumvit 21 (Asok)",
    "อุดมสุข": "Sukhumvit 103 (Udom Suk)",
    "เอกมัย": "Ekkamai",
    "บางนา-ตราด": "Bang Na-Trat",
    "อินทามระ": "Inthamara",
    "เสนานิคม": "Sena Nikhom",
    "เสนานิคม 1 ซอย 1": "Sena Nikhom 1 Soi 1",
    "ประชาราษฎร์": "Pracha Rat",
    "ประชาราษฎร์ 1": "Pracha Rat 1",
    "ประชาราษฎร์ 2": "Pracha Rat 2",
    "ตก": "Thanon Tok",
    "เพชรเกษม (ซอย 69 อินทาปัจ) (หนองแขม)": "Phet Kasem 69",
    "พระราม 3": "Rama 3",
    "เซนหลุยส์": "Saint Louis",
    "ถาวรธวัช": "Thawon Thawat",
    "ปัญญาเนเชอรัลพาร์ค": "Panya Natural Park",
    "เข้าคลองศาลเจ้า": "Khlong San Chao",
    "เลียบทางรถไฟสายใต้๑": "Southern Railway Road 1",
}
RAMA_NUMBERS = {"I": "1", "II": "2", "III": "3", "IV": "4", "V": "5", "VI": "6", "VII": "7", "VIII": "8", "IX": "9"}


def english_road(name_th, published):
    """Return the English name we show: ours, or the published one in our style, or None."""
    if name_th in OUR_ENGLISH:
        return OUR_ENGLISH[name_th]
    if not published or re.search(r"[\u0e00-\u0e7f]", published):
        return None
    name = re.sub(r" (Road|Avenue)$", "", published.strip())
    name = re.sub(r"^Soi (?=Sukhumvit\b)", "", name)
    return re.sub(r"\bRama ([IVX]+)\b", lambda m: "Rama " + RAMA_NUMBERS.get(m[1], m[1]), name)
