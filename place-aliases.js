// Official building abbreviations used by search, keyed by Atlas building code.
// Each alias lists where it is published; an alias appears only if a source names it for that building.
//  map: CUHK campus map data, bldg_code + shortname (cuhk_location_db.js), retrieved 2026-12-01
//  gs:  CUHK Graduate School, teaching timetable building abbreviations, retrieved 2026-12-01
// Room codes (e.g. TYW LT) point to the building that contains the room.
const placeAliasSources={
  map:'https://www.cuhk.edu.hk/english/js/campus/cuhk_location_db.js?20161006',
  gs:'https://www.gs.cuhk.edu.hk/academics/teaching-timetable/building-abbreviation'
};
const placeAliases={
  "C1":[["ELB", "map", "gs"]],
  "C39A":[["YIA", "map", "gs"]],
  "C39B":[["WMY", "map", "gs"]],
  "C39C":[["ARC", "gs"]],
  "C3A":[["HYS", "map", "gs"]],
  "C3B":[["FYB", "map", "gs"]],
  "C3C":[["CKB", "map", "gs"]],
  "C3D":[["SB", "map", "gs"], ["LKC", "gs"]],
  "C4":[["CCCC", "map", "gs"]],
  "C5":[["CCT", "map", "gs"]],
  "C6":[["LN", "map", "gs"]],
  "C8":[["HTB", "map", "gs"]],
  "E8":[["CYT", "map", "gs"]],
  "H10":[["SC", "map", "gs"]],
  "H10A":[["SCE", "map", "gs"]],
  "H11":[["BMS", "map", "gs"]],
  "H21":[["USC", "gs"]],
  "H22":[["KSB", "map", "gs"], ["KSB SQ", "gs"]],
  "H23":[["LDS", "map", "gs"]],
  "H23A":[["LSK", "map", "gs"]],
  "H24":[["LSB", "map", "gs"]],
  "H25":[["SHB", "map", "gs"], ["TYW LT", "gs"]],
  "H27":[["KHB", "map", "gs"], ["SWH", "gs"]],
  "H28":[["KKB", "map", "gs"]],
  "H30":[["MMW", "map", "gs"]],
  "H32":[["ERB", "map", "gs"]],
  "H4":[["ICS", "map", "gs"]],
  "H4B":[["AMEW", "map", "gs"]],
  "H7":[["HCA", "map", "gs"]],
  "H8":[["LHC", "map", "gs"], ["LPN LT", "gs"]],
  "H9":[["RRS", "map", "gs"]],
  "N1":[["NAA", "map", "gs"]],
  "N2":[["NAH", "map", "gs"]],
  "N3":[["CML", "map", "gs"]],
  "S3":[["WLS", "map", "gs"]],
  "S5":[["SWC LT", "map", "gs"]],
  "U1":[["UCA", "map", "gs"]],
  "U3":[["UCC", "map", "gs"]],
  "XSPORT":[["HCF", "gs"]]
};
