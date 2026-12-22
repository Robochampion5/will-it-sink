"""Road names fixed or written by hand. Everything here is ours, not OpenStreetMap's.

The raw flood list spells some streets in two ways. SAME_ROAD joins them, so one
street has one flood record. The raw files are never edited.
"""

SAME_ROAD = {
    "ราชดำริห์": "ราชดำริ",
    "สาธรใต้": "สาทรใต้",
    "ประดิพัทธิ": "ประดิพัทธ์",
    "เซนต์หลุยส์": "เซนหลุยส์",
    "เเจ้งวัฒนะ": "แจ้งวัฒนะ",  # typed with two "เ" instead of one "แ"
}
SAME_ROAD_IN_DISTRICT = {
    ("bangkok-chatuchak", "เสนานิคม 1 ซอย 1"): "เสนานิคม",
}


def fix_road(district_slug, name):
    """Return the one name we use for this road."""
    return SAME_ROAD_IN_DISTRICT.get((district_slug, name)) or SAME_ROAD.get(name, name)
