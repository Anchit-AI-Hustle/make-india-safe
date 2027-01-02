# Test evidence

Each row is a test that runs in CI or can be run again with the command given. "Actual" is what it returned on 2 January 2027. All inputs are made up, except where a row says live.

Run: `npm run check`, `npm run e2e`, `npm run e2e:live`, `node e2e/peer.mjs`.

| | Input | Expected | Actual | |
| --- | --- | --- | --- | --- |
| A | Alert sample: slump 0.85, distress 0.8, wrong way, weave 0.9, zone breach, bag 90 s | Mudra about 0.77, Sadak about 0.92, Seema about 0.85, CRITICAL, consensus about 0.88 | 0.765, 0.92, 0.85, CRITICAL, 0.866 | Pass |
| A | Calm sample | LOW, no triggers | LOW, 0.108, none | Pass |
| A | Vital signs at 2 m with no thermal camera | Unsupported, score 0 | Unsupported, 0 | Pass |
| A | Nervous sync on both cameras | 25 agents | 25 of 25 firing | Pass |
| A | One agent silent | Asked again, then unsupported, with a trace | Unsupported, gap listed | Pass |
| B | Open `/alerts`, press nothing | Alert within 12 s, 11 stages | 3.7 s, 11 stages in order | Pass |
| B | Signal gets worse, eases, then clears | Updates on one alert | Same alert ID throughout | Pass |
| B | Audio and vital signs stop | Failure recorded | Recorded, and the return too | Pass |
| B | The agent or camera that raised an alert goes silent | Alert stays open, and its severity is not lowered | Stays open. Closing by time is written as a failure | Pass |
| B | A live camera is unplugged | Severity unknown, never calm | UNKNOWN, and the page says so | Pass |
| B | Publish from a screen that is out of date | Refused before anything is sent | 409, nothing published | Pass |
| B | A colleague approved the milder alert, then it gets worse | Goes back to a person | Waiting for review again, at CRITICAL | Pass |
| B | The server refuses the log | Says "This device only", and the alert still reaches the control room | As expected | Pass |
| B | Signed in, with made-up alerts and workflows | Nothing made up reaches the control room | 0 cases, 0 actions | Pass |
| B | A second tab opens while live cameras are read, or after a pause | The cameras keep the loop, and a pause stays | As expected | Pass |
| B | The signal changes after approval | What was approved is what gets published | Same words and severity | Pass |
| B | Nobody reviews for the time limit | Expired, and recorded as a failure | Expired at 150 s in the sample | Pass |
| B | Pause, resume, reload, export | Shown as an alert, continues, log kept, JSON | All as expected | Pass |
| B | Notifications allowed, then refused | Shown, then recorded as refused | As expected, with the browser's answer simulated | Pass |
| C | Six workflow samples | Each stops for consent or review | 6 of 6 | Pass |
| C | Nagrik Setu at 48.8 N, 2.3 E | Refused, outside India | No action | Pass |
| C | Referral, approved and carried out | Fails honestly | Failed, "nothing was sent" | Pass |
| D | Near me from Greater Kailash 2 | Accident with a distance, then over | 1.2 km, then over | Pass |
| D | Saved route to Cyber City at 08:30 | Delay and another way | Both shown | Pass |
| D | Location allowed, refused, abroad | Used, sample used, sample used | As expected, no coordinates stored | Pass |
| D | A real position, or a saved route | Never written in the log | Not in the log | Pass |
| D | 28.533512, 77.243423 sent with an action | Rounded before it is stored | 28.53, 77.24 | Pass |
| E | Irreversible action without a clear yes | 428 | 428 | Pass |
| E | Old version | 409 | 409 | Pass |
| E | Same key again, then with other content | Same action, then 409 | As expected | Pass |
| E | Not signed in, wrong role, other organisation | 401, 403, 404 | 401, 403, 404 | Pass |
| E | `call_112`, `issue_fine`, `identify_person`, `dispatch_police` | 403 for everyone | 403 | Pass |
| E | Another origin calls an action we do not share, or repeats a request | Refused | "Action is not exposed to this caller", "Invalid or repeated request ID" | Pass |
| E | Another origin posts to the API | 403 | 403 | Pass |
| E | Live: our page asks QuakeShield Desk for air quality near Delhi | A real answer | US AQI 178, answered in 0.7 s | Pass |
| E | Live: from QuakeShield Desk's page to our bridge | A real answer | Helplines and safeguards returned | Pass |
| E | A model answers through a visitor's own key | An answer | Not run. It needs a key | Not tested |
| F | Live pages, 9 routes | 200 | 200 | Pass |
| F | Live APK | Same file as in the repository | SHA-256 `d8b1e511...ece21e` on both | Pass |
| F | Live iPhone profile | `application/x-apple-aspen-config` | The same | Pass |
| F | Live camera proxy asked for another host | 403 | 403 | Pass |
| F | Live `/api/v1/health` | Storage connected | 503, not connected | **Blocked** |
| F | Accessibility at 390, 820 and 1440 pixels | No WCAG A or AA findings by axe | None on the pages checked | Pass |
| F | Pages ask Cloudflare not to add its scripts | `no-transform` on pages, not on large files | As expected | Pass |
| F | Pitch deck dots at all three sizes | At least 24 pixels | 24 pixels | Pass |
| G | Pitch deck: each of the ten concerns | A reason, a solution, who decides, what works today with a link that opens, and what is left | 10 of 10 | Pass |
| H | God's Eye: choose Mumbai, then search Jaipur | The map and the 360 picture move there. An unchecked place says a picture may be missing | As expected | Pass |
| H | God's Eye: a place outside India, or one that does not exist | Refused, with the reason | As expected | Pass |
| H | Lahore, Kathmandu, Dhaka, Colombo, Thimphu and Paris, then 12 places across India | Abroad refused, India accepted | 18 of 18. Points within about 10 km outside the border can still pass | Pass |
| H | Home page without a server, then with a failed answer | "Not connected", then "Not known", never 0 | As expected | Pass |
| H | The page is left while the browser asks for the camera | The camera is switched off | Off | Pass |
| H | Map name layers | The satellite picture shows through them | See-through | Pass |
| H | CCTV wall: this device's camera, then its picture freezes | "Live", then "Picture has stopped" | As expected, with a simulated camera | Pass |
| H | CCTV wall: a satellite picture | Cannot be checked as evidence or sent | No such button | Pass |
| H | A registered camera, then a failed request | Its real picture with its age, then a failure | As expected, with a stand-in camera | Pass |
| H | 12 places, 360 picture opened on 2 January 2027 | An outdoor picture at each | 12 of 12, looked at by hand | Pass |
| G | Crash demo with approval | Under 2 minutes | 8.4 s | Pass |
| G | Six workflows | Under 1 minute | Under 1 s | Pass |
