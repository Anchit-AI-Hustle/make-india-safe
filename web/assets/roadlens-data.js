/* RoadLens data. Everything under NODES of kind camera, greyspot or bay is simulated.
   Pin positions are real places; readings, scores and counts are not. */
(function () {
  var SRC = {
    samruddhi: ["Free Press Journal, 9 Sep 2026", "https://www.freepressjournal.in/mumbai/maharashtra-samruddhi-mahamarg-gets-nearly-4000-ai-cameras-as-1700-crore-itms-project-gains-pace"],
    attariZee: ["Zee News", "https://embed2.zeenews.com/india/unable-to-detect-contrabands-full-body-truck-scanner-is-rejected-by-agencies-concerned-2446662.html"],
    attariTrib: ["The Tribune, 26 Apr 2022", "https://www.tribuneindia.com/news/punjab/heroin-seizure-delhi-importer-customs-agent-quizzed-389723"],
    cbp: ["Business Wire, 15 Apr 2021", "https://www.businesswire.com/news/home/20210415005088/en/Smiths-Detection-awarded-U.S.-Customs-and-Border-Protection-contract-for-drive-through-X-ray-inspection-portals"],
    iraste: ["iRASTE Nagpur, IIIT Hyderabad", "https://inaix.iiit.ac.in/iraste-nagpur.html"],
    irasteReport: ["iRASTE detailed report (PDF)", "https://www.inai.ai/img/docs/iraste-nagpur/iRASATE-Detailed-Report.pdf"],
    tsrtc: ["iRASTE Telangana, IIIT Hyderabad", "https://inaix.iiit.ac.in/iraste-telangana.html"],
    nhai: ["Indian Infrastructure, 1 Dec 2026", "https://indianinfrastructure.com/news/nhai-brings-50000-km-of-national-highways-under-dashcam-surveillance-detects-over-92000-defects-12855146"],
    rsa: ["RSA Insurance case study", "https://www.rsainsurance.co.uk/news/case-studies/reducing-risks-on-the-road/"],
    rsaFig: ["EaP Road Safety Observatory", "http://eaprso.org/news-and-events/editorial-the-role-of-ai-in-occupational-road-safety/"],
    nayan: ["YesPress company profile", "https://yespress.io/nayan"],
    proroute: ["ProRoute founder, LinkedIn", "https://www.linkedin.com/in/pankajj-kumar-asnani-transport-safety/"],
    fleetx: ["Fleetx: collision reconstruction", "https://blog.fleetx.ai/collision-reconstruction-with-video-telematics/"],
    fleetx2: ["Fleetx: claims evidence", "https://blog.fleetx.ai/why-telematics-video-evidence-matters-in-commercial-vehicle-insurance-claims/"],
    samsara: ["Samsara", "https://www.samsara.com/resources/samsara-vs-lytx"],
    tractable: ["Tractable", "https://tractable.ai/"]
  };

  var REGIONS = {
    ncr: { name: "Noida / Delhi-NCR", tag: "Default pilot corridor", bounds: [[28.38, 76.96], [28.65, 77.53]] },
    nagpur: { name: "Nagpur (iRASTE)", tag: "Benchmark city", bounds: [[21.01, 78.97], [21.20, 79.14]] },
    sam: { name: "Samruddhi Corridor", tag: "Expressway ITMS", bounds: [[19.55, 73.9], [21.2, 79.2]] },
    attari: { name: "Attari ICP", tag: "Border screening", bounds: [[31.575, 74.55], [31.63, 74.63]] }
  };

  function cam(id, r, name, lat, lng, risk, brg, lanes, limit, scn, mix) { return { id: id, kind: "camera", region: r, name: name, lat: lat, lng: lng, risk: risk, bearing: brg, lanes: lanes, limit: limit, scenario: scn, sensor: "4K fixed + ANPR, 70 deg FoV", mix: mix }; }
  function spot(id, r, name, lat, lng, risk, near, cat, lanes, limit, scn, pattern, fix, after, mix) { return { id: id, kind: "greyspot", region: r, name: name, lat: lat, lng: lng, risk: risk, near: near, cat: cat, lanes: lanes, limit: limit, scenario: scn, pattern: pattern, fix: fix, after: after, sensor: "Existing CCTV + fleet dashcams", mix: mix }; }
  function bay(id, r, name, lat, lng, risk, lanes, note) { return { id: id, kind: "bay", region: r, name: name, lat: lat, lng: lng, risk: risk, lanes: lanes, limit: 20, sensor: "ANPR flag, then secondary X-ray bay", note: note, mix: { "ANPR flag": 46, "Route pattern": 31, "Tip-off": 14, "Officer referral": 9 } }; }
  var M1 = { Speeding: 44, "Lane cutting": 27, "No seatbelt": 18, "Wrong side": 11 },
      M2 = { "Red light": 38, "Lane cutting": 29, Speeding: 21, "Illegal stop": 12 },
      M3 = { Speeding: 52, "Lane cutting": 21, "Overloaded": 15, "Illegal stop": 12 };

  var NODES = [
    cam("CAM-NCR-01", "ncr", "Mahamaya Flyover, Noida", 28.55747, 77.32824, 78, 140, 6, 80, "cutin", M1),
    cam("CAM-NCR-02", "ncr", "Noida-Greater Noida Expressway", 28.51981, 77.37762, 72, 320, 6, 100, "cutin", M1),
    cam("CAM-NCR-03", "ncr", "Akshardham, NH-9", 28.61251, 77.27731, 66, 80, 8, 60, "rearend", M2),
    cam("CAM-NCR-04", "ncr", "DND Flyway, west end", 28.57772, 77.27792, 58, 110, 8, 80, "cutin", M1),
    cam("CAM-NCR-05", "ncr", "Expressway, Garhi stretch", 28.49246, 77.42305, 64, 300, 6, 100, "cutin", M1),
    cam("CAM-NCR-06", "ncr", "Botanical Garden Metro, Noida", 28.56403, 77.33337, 61, 200, 4, 50, "rearend", M2),
    cam("CAM-NAG-01", "nagpur", "Zero Mile Stone, Nagpur", 21.14978, 79.08068, 69, 180, 4, 50, "signal", M2),
    cam("CAM-NAG-02", "nagpur", "Airport, Wardha Road", 21.0895, 79.04602, 55, 30, 6, 60, "rearend", M1),
    cam("CAM-NAG-03", "nagpur", "Samruddhi start, Hingna", 21.02622, 78.99447, 48, 235, 6, 120, "cutin", M3),
    cam("CAM-SAM-01", "sam", "Samruddhi, Wardha stretch", 20.81426, 78.74637, 59, 240, 6, 120, "cutin", M3),
    cam("CAM-SAM-02", "sam", "Samruddhi, Washim stretch", 20.38985, 77.21982, 71, 250, 6, 120, "cutin", M3),
    cam("CAM-SAM-03", "sam", "Samruddhi, Jalna stretch", 19.90176, 75.69697, 63, 270, 6, 120, "cutin", M3),
    cam("CAM-SAM-04", "sam", "Samruddhi, Shirdi stretch", 19.79563, 74.14125, 57, 250, 6, 120, "cutin", M3),
    cam("CAM-ATT-01", "attari", "GT Road approach, Attari", 31.6008, 74.60605, 52, 285, 4, 60, "rearend", M2),

    spot("GS-NCR-01", "ncr", "Sector 62, Noida", 28.62114, 77.36434, 91, 38, "signal", 6, 50, "signal", "Late amber entries clash with the first right-turn wave", "Add 2 s all-red clearance and a protected right-turn phase", 54, { "Signal conflict": 52, "Rear-end": 21, Pedestrian: 17, "Side swipe": 10 }),
    spot("GS-NCR-02", "ncr", "Pari Chowk, Greater Noida", 28.46312, 77.50809, 88, 34, "median", 8, 60, "cutin", "Rotary weaving as buses stop inside the exit lane", "Move the bus stop 80 m on and mark spiral lanes", 58, { "Weaving": 49, "Side swipe": 26, "Rear-end": 15, Pedestrian: 10 }),
    spot("GS-NCR-03", "ncr", "Kalindi Kunj bridge approach", 28.54291, 77.31011, 86, 31, "visibility", 6, 50, "cutin", "Four lanes squeeze into the bridge with little warning", "Advance merge arrows, zip-merge sign and night lighting", 61, { "Late merge": 55, "Rear-end": 24, "Side swipe": 21 }),
    spot("GS-NCR-04", "ncr", "Rajiv Chowk, Gurugram", 28.44745, 77.03274, 83, 27, "median", 8, 50, "signal", "U-turning vehicles block through traffic at the underpass mouth", "Close the median gap, add a signalled U-turn 250 m ahead", 57, { "U-turn conflict": 51, "Rear-end": 29, Pedestrian: 20 }),
    spot("GS-NCR-05", "ncr", "Ashram Chowk, Delhi", 28.5734, 77.2595, 79, 24, "visibility", 8, 50, "rearend", "Flyover ramp traffic meets surface traffic at a blind merge", "Longer merge taper, rumble strips and a convex warning sign", 66, { "Late merge": 47, "Rear-end": 35, "Side swipe": 18 }),
    spot("GS-NAG-01", "nagpur", "Medical Square, Nagpur", 21.13144, 79.09772, 85, 29, "signal", 4, 40, "signal", "Ambulances and autos cross on a short pedestrian phase", "Longer pedestrian phase with a 4 s head start", 59, { Pedestrian: 45, "Signal conflict": 34, "Rear-end": 21 }),
    spot("GS-NAG-02", "nagpur", "Variety Square, Nagpur", 21.14349, 79.08098, 76, 21, "signal", 4, 40, "signal", "Unprotected right turns across fast through traffic", "Protected right-turn arrow at peak hours", 63, { "Signal conflict": 48, "Side swipe": 28, Pedestrian: 24 }),
    spot("GS-NAG-03", "nagpur", "Automotive Square, Nagpur", 21.18579, 79.1195, 74, 19, "median", 6, 50, "rearend", "Vehicles cross a broken median to skip the U-turn", "Repair the median and add a pedestrian refuge", 60, { "U-turn conflict": 44, Pedestrian: 31, "Rear-end": 25 }),
    spot("GS-SAM-01", "sam", "Samruddhi, Mehkar stretch", 20.10969, 76.49117, 81, 16, "visibility", 6, 120, "rearend", "Long straight run: late reaction to slow trucks at night", "Transverse rumble bars, truck lay-by and speed feedback signs", 64, { "Rear-end": 62, "Lane drift": 27, "Side swipe": 11 }),

    bay("BAY-NCR-01", "ncr", "DND Toll, Noida", 28.57604, 77.30353, 46, 2, "Only flagged vehicles leave the main lanes. Everyone else drives through."),
    bay("BAY-NCR-02", "ncr", "Kherki Daula, Gurugram", 28.3951, 76.9817, 54, 3, "Sits beside the plaza so the main line never slows for screening."),
    bay("BAY-NCR-03", "ncr", "Ghazipur, Delhi-UP border", 28.6284, 77.325, 62, 2, "State border bay. Locality-level pin."),
    bay("BAY-SAM-01", "sam", "Samruddhi, Karanja stretch", 20.65895, 77.94414, 41, 2, "Commercial vehicles only, triggered by route pattern."),
    bay("BAY-ATT-01", "attari", "Attari cargo lane", 31.5975, 74.5925, 73, 1, "Border cargo lane. X-ray supports a manual search, it does not replace it."),

    { id: "REF-SAM", kind: "benchmark", region: "sam", name: "Samruddhi Mahamarg ITMS", lat: 19.94215, lng: 74.97499, date: "Sep 2026", fact: "Installation has started on nearly 4,000 AI cameras covering 17 offence types, in a project of about Rs 1,700 crore led by an NCC Ltd consortium.", src: ["samruddhi"] },
    { id: "REF-ATT", kind: "benchmark", region: "attari", name: "Attari truck scanner", lat: 31.60522, lng: 74.57955, date: "2021 to 2022", fact: "A Rs 23 crore full-body truck scanner failed to detect contraband and was dropped. In April 2022, officers found 102 kg of heroin by manual search while the scanner lay unused. Pin is approximate.", src: ["attariZee", "attariTrib"] },
    { id: "REF-NAG", kind: "benchmark", region: "nagpur", name: "Project iRASTE Nagpur", lat: 21.1185, lng: 79.0702, date: "2021 to 2024", fact: "150 city buses with driver-alert devices had 41% fewer accidents than 250 without them (Jan to Aug 2023). The project mapped 33 greyspots. City-level pin.", src: ["iraste", "irasteReport"] },
    { id: "REF-NHAI", kind: "benchmark", region: "ncr", name: "NHAI dashcam analytics", lat: 28.585, lng: 77.045, date: "Dec 2026", fact: "Patrol-car dashcams now cover nearly 50,000 km of national highway and log 40 defect types: 92,088 found in two months, about 72% fixed. National programme, pin near NHAI's Dwarka base.", src: ["nhai"] }
  ];

  var CORRIDORS = {"sam":[[21.02581,78.99463],[21.03064,78.99113],[21.03007,78.99344],[21.02521,78.99497],[21.01279,78.99442],[20.97996,78.96976],[20.97746,78.92637],[20.96847,78.91235],[20.92693,78.89171],[20.88102,78.88916],[20.87127,78.88653],[20.85823,78.87973],[20.83805,78.85773],[20.83438,78.81745],[20.81468,78.75181],[20.81447,78.6999],[20.80831,78.6148],[20.79209,78.56522],[20.78947,78.55061],[20.79064,78.49112],[20.80682,78.42085],[20.80585,78.40589],[20.79602,78.35804],[20.7952,78.32208],[20.73725,78.14872],[20.64338,77.90298],[20.61767,77.85507],[20.60359,77.70828],[20.53544,77.57607],[20.52564,77.55293],[20.51737,77.52179],[20.51137,77.4508],[20.50758,77.43802],[20.42393,77.29817],[20.40214,77.23924],[20.3905,77.22065],[20.37649,77.20414],[20.3681,77.18398],[20.32113,77.10486],[20.28747,76.97367],[20.24576,76.89585],[20.21657,76.80778],[20.18788,76.56283],[20.18477,76.55044],[20.17485,76.53693],[20.10643,76.48819],[20.09719,76.47706],[20.05538,76.40407],[20.04864,76.38235],[20.04318,76.33865],[20.01775,76.2791],[20.00761,76.20945],[19.98871,76.13344],[19.9787,76.11283],[19.94933,76.07737],[19.92977,76.03849],[19.90829,75.95489],[19.89629,75.93551],[19.89194,75.92383],[19.88383,75.87615],[19.88448,75.84764],[19.89392,75.81307],[19.89653,75.7892],[19.90605,75.75286],[19.90094,75.72233],[19.89887,75.56362],[19.89994,75.5365],[19.90618,75.51159],[19.90551,75.4511],[19.91082,75.43887],[19.94373,75.40037],[19.97493,75.37228],[19.97942,75.35882],[19.93163,75.25128],[19.9215,75.21598],[19.92225,75.20434],[19.93673,75.15186],[19.94385,75.09508],[19.9448,75.06458],[19.94828,75.04064],[19.94589,74.98813],[19.92981,74.94498],[19.90864,74.8613],[19.89059,74.76566],[19.89123,74.71084],[19.88637,74.69477],[19.86909,74.66682],[19.86617,74.65714],[19.85504,74.55428],[19.84411,74.49214],[19.84244,74.45791],[19.83514,74.40468],[19.80545,74.31111],[19.7901,74.27611],[19.79032,74.22099],[19.7957,74.14397],[19.79115,74.06383]],"nge":[[28.55746,77.32822],[28.55556,77.32396],[28.55503,77.32366],[28.55453,77.32389],[28.55439,77.32436],[28.55457,77.3248],[28.55575,77.32542],[28.55645,77.32476],[28.55685,77.32401],[28.55633,77.32256],[28.55557,77.32269],[28.5555,77.32362],[28.55667,77.32572],[28.55723,77.32592],[28.5576,77.32571],[28.55775,77.32518],[28.55757,77.32478],[28.55721,77.32459],[28.55676,77.32471],[28.55203,77.33048],[28.54541,77.33782],[28.53626,77.35237],[28.53039,77.36075],[28.52668,77.36738],[28.52346,77.37166],[28.52113,77.3761],[28.51258,77.38536],[28.50848,77.389],[28.50726,77.39052],[28.50631,77.39235],[28.49704,77.4154],[28.49509,77.41968],[28.48574,77.43247],[28.48005,77.43993],[28.4751,77.44553],[28.47274,77.44782],[28.46612,77.45773],[28.46275,77.461],[28.45455,77.47021],[28.45159,77.4729],[28.44675,77.47653],[28.44593,77.47726],[28.44501,77.47862],[28.44431,77.48056],[28.44416,77.48195],[28.4446,77.48437],[28.44551,77.48615],[28.46101,77.50583],[28.46308,77.50812]],"dnd":[[28.57338,77.25952],[28.57751,77.26585],[28.58063,77.26953],[28.58095,77.27004],[28.58135,77.27142],[28.58139,77.27258],[28.58112,77.27376],[28.58069,77.27464],[28.57824,77.27747],[28.57689,77.27929],[28.57609,77.28128],[28.57583,77.2832],[28.57596,77.28452],[28.57635,77.28609],[28.5798,77.29437],[28.58022,77.29577],[28.58036,77.29698],[28.58005,77.2991],[28.57897,77.30136],[28.57692,77.30308],[28.57623,77.30389],[28.5744,77.3048],[28.57366,77.30541],[28.57287,77.30654],[28.57245,77.30806],[28.57255,77.30953],[28.57311,77.3106],[28.57353,77.31061],[28.5738,77.31038],[28.57392,77.31002],[28.57373,77.30956],[28.57336,77.3094],[28.57289,77.30953],[28.56533,77.31511],[28.56518,77.31593],[28.56588,77.32039],[28.56623,77.32216],[28.5666,77.32278],[28.56785,77.3244],[28.56844,77.32377],[28.56908,77.32378],[28.56915,77.32265],[28.5705,77.32281]],"ward":[[21.14979,79.0808],[21.15212,79.08085],[21.15275,79.08097],[21.15274,79.08115],[21.15207,79.08098],[21.15004,79.08094],[21.14839,79.0807],[21.14656,79.08142],[21.1435,79.08099],[21.1414,79.08051],[21.12712,79.07559],[21.11962,79.07267],[21.11712,79.07189],[21.10253,79.06795],[21.08398,79.06335],[21.08261,79.06278],[21.08272,79.06239],[21.08207,79.0618],[21.07855,79.06006],[21.07891,79.05772],[21.07945,79.05544],[21.08285,79.04852],[21.08495,79.04293],[21.0869,79.04339],[21.08606,79.04554]],"gt":[[31.5933,74.58776],[31.5959,74.58862],[31.59596,74.58788],[31.59647,74.58777],[31.59641,74.58506],[31.60024,74.58495],[31.60027,74.58562],[31.60339,74.58561],[31.60586,74.5853],[31.60592,74.58479],[31.63336,74.84815],[31.63497,74.87097],[31.63401,74.87231]]};
  var CORRIDOR_META = {
    nge: { name: "Noida-Greater Noida Expressway", region: "ncr", color: "#38bdf8" },
    dnd: { name: "DND Flyway", region: "ncr", color: "#38bdf8" },
    ward: { name: "Wardha Road, Nagpur", region: "nagpur", color: "#38bdf8" },
    sam: { name: "Samruddhi Mahamarg", region: "sam", color: "#38bdf8" },
    gt: { name: "GT Road, Attari to Amritsar", region: "attari", color: "#38bdf8" }
  };

  var FAILS = [
    ["zap", "Hardware physics", "A camera cannot do this", "X-ray needs a powered source on one side and detectors on the other. It is a gantry you drive through, not a chip you add to a pole."],
    ["radio-tower", "Repeated exposure", "Twice a day, every day", "One low-dose scan can sit within limits. A commuter, a child or a pregnant passenger scanned on every trip never agreed to that total."],
    ["gauge", "Throughput", "100+ against 1,000+ an hour", "The portal maker quotes over 100 vehicles an hour. A busy traffic lane carries well over 1,000, so blanket scanning creates the jam."],
    ["search", "Material accuracy", "Shape and density, not a label", "X-ray shows an odd shape, not the word heroin. Attari's Rs 23 crore scanner missed contraband and was dropped."],
    ["octagon-alert", "False alarms", "1% wrong is 1,000 stops", "Scan 1 lakh vehicles a day at a 1% error rate and about 1,000 innocent drivers are pulled over daily."],
    ["scale", "Privacy law", "Article 21", "Searching everyone without suspicion has to pass the necessity and proportionality tests set in the Puttaswamy judgment. That is a hard case to make."]
  ];

  var EVIDENCE = [
    ["Samruddhi Mahamarg ITMS", "Sep 2026", "~4,000", "AI cameras going in, covering 17 offence types. About Rs 1,700 crore, led by NCC Ltd.", ["samruddhi"], "emerald"],
    ["Attari full-body truck scanner", "2021 to 2022", "Rs 23 cr", "Failed to detect contraband and was dropped. 102 kg of heroin was later found by hand while it lay unused.", ["attariZee", "attariTrib"], "rose"],
    ["US drive-through X-ray portals", "Apr 2021", "100+/hr", "Vehicles per hour quoted by Smiths Detection for the portal ordered by US Customs and Border Protection.", ["cbp"], "amber"],
    ["Project iRASTE Nagpur", "Jan to Aug 2023", "41%", "Fewer accidents on 150 alert-equipped buses than on 250 without. Driver risk scores fell 30%, 33 greyspots mapped.", ["iraste", "irasteReport"], "emerald"],
    ["Telangana 200-bus pilot", "Apr 2023 to Mar 2024", "40%", "Fewer accidents on equipped highway buses than on others using the same routes. 60 greyspots ranked.", ["tsrtc"], "emerald"],
    ["NHAI dashcam analytics", "Dec 2026", "92,088", "Road defects found in two months across nearly 50,000 km. About 72% fixed. Proof that dashcams can drive road repair.", ["nhai"], "sky"]
  ];

  /* Speeds are km/h keyframes [t, v]. Weights are illustrative and add up to 100. */
  var SCENARIOS = {
    signal: {
      name: "Junction Signal Cut-Off", short: "Red-light entry", place: "Sector 62 style four-arm junction", type: "junction", impact: 4.6, ref: "RL-SIM-001",
      a: { label: "Vehicle A", desc: "Eastbound on green", v: [[0, 48], [4.1, 48], [4.6, 34]] }, b: { label: "Vehicle B", desc: "Southbound on red", v: [[0, 42], [4.6, 42]] }, confidence: 86,
      events: [[0, "Both vehicles in view of two cameras"], [1.8, "Signal for Vehicle B turns red"], [3.7, "Vehicle B passes the stop line on red"], [4.1, "Vehicle A brakes"], [4.6, "Impact: front of A, right side of B"], [6.6, "Both vehicles at rest"]],
      factors: [["Entered on red", "Signal log + overhead camera", 0, 50], ["No braking before impact", "Speed trace B", 0, 20], ["B over the 40 km/h limit", "Speed trace B: 42 km/h", 0, 10], ["A over the 40 km/h limit", "Speed trace A: 48 km/h", 15, 0], ["Late reaction by A", "0.5 s of braking", 5, 0]]
    },
    cutin: {
      name: "Expressway Sudden Lane Cut-In", short: "Unsafe lane change", place: "Expressway, three lanes, 100 km/h limit", type: "highway", impact: 5.0, ref: "RL-SIM-002",
      a: { label: "Vehicle A", desc: "Middle lane, steady", v: [[0, 96], [4.3, 96], [5.0, 76]] }, b: { label: "Vehicle B", desc: "Left lane, cuts across", v: [[0, 82], [3.2, 82], [4.4, 62], [5.0, 52]] }, confidence: 81,
      events: [[0, "Dashcam A and gantry camera aligned"], [2.6, "Vehicle B starts to drift, no indicator"], [3.2, "Vehicle B brakes while changing lane"], [4.3, "Vehicle A brakes"], [5.0, "Impact: front of A, rear of B"], [7.2, "Both vehicles slow to a stop"]],
      factors: [["Changed lane into a closing gap", "Lane position + gap trace", 0, 35], ["No indicator", "Dashcam A frames", 0, 25], ["Braked while merging", "Speed trace B", 0, 15], ["Late reaction by A", "1.7 s after the drift began", 15, 0], ["Did not open a gap", "Gap trace", 10, 0]]
    },
    rearend: {
      name: "Urban Rear-End Sudden Brake", short: "Following too close", place: "City arterial, two lanes, 40 km/h limit", type: "urban", impact: 4.4, ref: "RL-SIM-003",
      a: { label: "Vehicle A", desc: "Following", v: [[0, 46], [3.7, 46], [4.4, 30]] }, b: { label: "Vehicle B", desc: "Leading, brakes hard", v: [[0, 40], [2.6, 40], [4.2, 4], [4.4, 3]] }, confidence: 89,
      events: [[0, "Rear dashcam B and shop CCTV aligned"], [2.4, "Pedestrian steps out ahead"], [2.6, "Vehicle B brakes hard"], [3.7, "Vehicle A brakes, 1.1 s later"], [4.4, "Impact: front of A, rear of B"], [5.8, "Both vehicles at rest"]],
      factors: [["Following too close", "Gap trace", 45, 0], ["Slow reaction by A", "1.1 s after brake lights", 20, 0], ["A over the 40 km/h limit", "Speed trace A: 46 km/h", 15, 0], ["Sudden stop by B", "Speed trace B", 0, 15], ["No early slowing by B", "Pedestrian visible at 2.4 s", 0, 5]]
    }
  };

  var CATS = { all: "All Zones", signal: "Signal Timing", median: "Median / U-Turn", visibility: "Visibility / Merge" };

  /* cells: fault report, near-miss map, before/after loop. Values: yes, part, no */
  var COMPETITORS = [
    { name: "RoadLens (Gap)", where: "India", self: true, what: "Concept. Takes footage from any camera, needs no new hardware, and joins all three jobs.", cells: ["yes", "yes", "yes"], note: "Planned capability, not a shipped product", src: [] },
    { name: "Fleetx", where: "India", what: "Fleet AI dashcams with up to 5 channels, incident timeline and an evidence portal. Markets collision reconstruction.", cells: ["part", "no", "no"], note: "Closest rival. Tied to its own fleet customers and cameras.", src: ["fleetx", "fleetx2"] },
    { name: "NAYAN AI", where: "India", what: "Dashcams on buses and police cars that log violations, potholes and drowsiness. 1.9M+ events, 12+ countries (company figures).", cells: ["no", "part", "no"], note: "Sees hazards, does not settle fault", src: ["nayan"] },
    { name: "ProRoute Rakshak AI", where: "India", what: "AI fleet camera with GPS and clear footage for incident review.", cells: ["part", "no", "no"], note: "Gives raw video, not a reasoned report", src: ["proroute"] },
    { name: "Samsara", where: "Global", what: "Fleet telematics and AI dashcams with driver coaching. 220B+ customer miles.", cells: ["part", "no", "no"], note: "Built for fleet operations", src: ["samsara"] },
    { name: "Lytx", where: "Global", what: "AI dashcams with claims links. In an RSA trial with one HGV fleet, claims frequency fell from 29% to 8% and loss ratio from 48% to 15%.", cells: ["part", "no", "no"], note: "Trial had no comparison group", src: ["rsa", "rsaFig"] },
    { name: "Tractable", where: "Global", what: "Reads damage photos to price repairs for insurers.", cells: ["no", "no", "no"], note: "Judges damage, not who caused it", src: ["tractable"] }
  ];

  window.RL = { SRC: SRC, REGIONS: REGIONS, NODES: NODES, CORRIDORS: CORRIDORS, CORRIDOR_META: CORRIDOR_META, FAILS: FAILS, EVIDENCE: EVIDENCE, SCENARIOS: SCENARIOS, CATS: CATS, COMPETITORS: COMPETITORS };
})();
