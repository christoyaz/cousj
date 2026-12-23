**DRAFT, NOT APPROVED**

# Live-location notice (`live_location@v2`)

The text a driver accepts before publishing a trip, shown in the sheet "Live location while you drive" with "Share
my location" and "Not now". It is design 08 §20.8's `live.disclosure` with one correction to match the code: the
time limit counts from the driver's latest arrival time, not the planned one
(`supabase/migrations/20261219090000_b38a_live_switch_race.sql`). Nothing here is published anywhere until the student
approves it.

## The text

Title: **Live location while you drive**

To offer rides, you share your live location while you drive. Only the booked passengers of the trip see your position
on the map, from when you tap Start trip until the trip ends: arrival at the campus, the last drop-off, or the time
limit (30 minutes after your latest arrival time, and never more than 2 hours). During the trip only, the app keeps
using your location when it is in the background or the screen is off. Your location is sent live and never stored.
During the trip your phone also uses your location, on the device only, to detect arrival at the campus; only the
"arrived" event is sent, never the position. If you don't accept, you can still ride as a passenger, but you can't offer
rides. If your phone's location is off during a trip, the trip still goes ahead and your passengers see that your
location isn't shared. You can withdraw this in the Privacy centre; it then applies from your next trip.

## Not yet tried on a phone

Sharing in the background or with the screen off, and arrival detection, are built and tested in code only.

## The other texts the demo needs

| Text                                      | Where it lives                      | Needed for                                    | Draft                                |
| ----------------------------------------- | ----------------------------------- | --------------------------------------------- | ------------------------------------ |
| Charter (`charter@v1`)                    | a published `legal_documents` row   | first run: nobody new gets past it without it | [annex B](annex-b-charter.md)        |
| Privacy notice (`privacy@v1`)             | a published `legal_documents` row   | first run                                     | [annex A](annex-a-privacy-notice.md) |
| Live-location notice (`live_location@v2`) | a published `legal_documents` row   | publishing any trip, and live sharing         | this page                            |
| 18+ and accept-terms ticks                | app text (`onboarding.*`)           | first run                                     | already in the app                   |
| Licence and insurance statements          | app text (`profile.driver.*`)       | before the first publish                      | already in the app                   |
| Location-for-pin explanation              | app text (`pin.location_explainer`) | "Use my location"                             | already in the app                   |

The wallet terms are not needed: the wallet is off. No screen or function publishes a `legal_documents` row today.

The licence and insurance screen shows two ticks ("I hold a valid driving licence", "The car I drive is insured"),
where design 08 §20.8 writes one longer sentence.
