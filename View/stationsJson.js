<!-- ═══════════════════════════════════════════════════════════════════
 ★ बदलाव-बिंदु #1 : STATIONS JSON  (स्टेशन की जानकारी)
 ───────────────────────────────────────────────────────────────────
 defaultStation   : पेज खुलते ही कौन सा स्टेशन चुना होगा (हर बार यही)
 defaultDwellSec  : बीच (mid) के स्टेशन पर रुकने का समय (सेकंड) = 20
                    ★ mid स्टेशन का Departure = (timetable में दिया Arrival समय) + यह dwell
 defaultHoldSec   : start / end स्टेशन पर दिशा बदलने से पहले का होल्डिंग समय (सेकंड)
 हर स्टेशन में:
   code, name       : कोड और नाम
   status           : "active"   = चालू (dropdown में चुन सकते हैं)
                      "proposed" = प्रस्तावित (सिर्फ़ map पर, dropdown में disabled)
                      ➜ नया स्टेशन चालू करने के लिए "proposed" को "active" करें और
                        timetable में उसके समय जोड़ें. (जो आख़िरी active होगा वही end स्टेशन बन जाएगा)
   interchange      : दूसरी लाइन का नाम (map पर दिखता है), interchangeColor = उसका रंग
   holdSec          : (वैकल्पिक) सिर्फ़ इसी स्टेशन का होल्डिंग समय — जैसे KITC पहुँचने पर अलग हो सकता है
   dwellSec         : (वैकल्पिक) सिर्फ़ इसी स्टेशन का स्टॉप समय (default से अलग हो तो)
   x, y             : map पर स्टेशन की जगह (SVG 480×760)
 ★ stations का क्रम = लाइन का क्रम (KKSO से KITC तक). क्रम मत बदलना.
 ★ Start station = पहला active स्टेशन, End station = आख़िरी active स्टेशन (अपने-आप).
   Mid station = बाक़ी सभी active स्टेशन.
 ═══════════════════════════════════════════════════════════════════ -->
const stationsJson = {
 "line": "Orange Line",
 "defaultStation": "KKSO",
 "defaultDwellSec": 20,
 "defaultHoldSec": 120,
 "stations": [
 { "code": "KKSO", "name": "Kavi Subhash", "status": "active", "interchange": "Blue Line (KKVS)", "interchangeColor": "#4d8dff", "holdSec": 120, "x": 120, "y": 710 },
 { "code": "KSJR", "name": "Satyajit Ray", "status": "active", "interchange": "", "x": 120, "y": 650 },
 { "code": "KJNN", "name": "Joytrindra Nandi", "status": "active", "interchange": "", "x": 155, "y": 592 },
 { "code": "KKSK", "name": "Kavi Sukanta", "status": "active", "interchange": "", "x": 190, "y": 534 },
 { "code": "KHMD", "name": "Hemanta Mukherjee", "status": "active", "interchange": "", "x": 215, "y": 474 },
 { "code": "KVIB", "name": "VIP Bazar", "status": "active", "interchange": "", "x": 215, "y": 414 },
 { "code": "KRWT", "name": "Ritwik Ghatak", "status": "active", "interchange": "", "x": 215, "y": 354 },
 { "code": "KBST", "name": "Barunsen Gupta", "status": "active", "interchange": "", "dwellSec": 20, "x": 215, "y": 294 },
 { "code": "KBGA", "name": "Beleghata", "status": "active", "interchange": "", "holdSec": 120, "x": 215, "y": 234 },
 { "code": "KGKG", "name": "Gour Kishor Ghosh", "status": "proposed", "interchange": "", "x": 215, "y": 174 },
 { "code": "KNLN", "name": "Nalban", "status": "proposed", "interchange": "", "x": 215, "y": 114 },
 { "code": "KITC", "name": "IT Centre", "status": "proposed", "interchange": "Green Line (Sector V)", "interchangeColor": "#2ee66b", "holdSec": 120, "x": 215, "y": 54 }
 ]
}
