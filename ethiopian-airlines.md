# Flights with Ethiopian Airlines

How flights work today, and what connecting Ethiopian Airlines' real booking service takes. **The airline is not connected.** Every flight, price and reference the platform shows today is made up by the platform, for development and testing.

## 1. Today

| Setting | Development | Production |
|---|---|---|
| `FLIGHT_PROVIDER` | `mock` (default): sample flights | `off` (default): the airline is listed, and its pages say that flights cannot be booked yet. `mock` is refused: the API does not start |
| `FLIGHT_DISCOUNT_PERCENT` | 10 unless set, 0 to 50 | not used while flights are off |

* **One airline.** The platform knows no other: there is no field for an airline in any request, and every offer says Ethiopian Airlines.
* **Sample flights look like samples.** The notice "Sample flight for testing. Not a real offer: no real price, seat or ticket." stands above the results, on every offer, in My Planning, and next to every total that contains such a price. Flight numbers read `ET TEST 101`, references `TEST-1A2B3C`. The button reads "Make a test booking". The database refuses a sample booking whose reference does not start with `TEST-`.
* **The discount** is taken off the fare, never off taxes and charges, and shown as a line of its own ("Partner discount (10 %)"). 10 % is a value for testing. **No rate has been agreed with the airline.**
* **Found like a vendor, by anybody.** The airline has a tile of its own in the Explore grid beside the venues, another among the category cards of every event, a place in the bar of categories, a card at the head of the Transportation list (where it is counted as a vendor), a place in both moving showcases, and a page of its own at `/flights` with the sections of every vendor page: where it flies, and which of your events you are flying for. The card is made like every vendor's; where theirs shows a price, it says "Sample flights for testing", or "Booking not available yet" on the live website. Its badge reads "Not yet verified" and its rating "No reviews yet", because that is what is true today (`frontend/src/lib/airline.ts`). A visitor signs in there and comes back. It has no vendor record, so nobody can edit, review or copy it, and no other airline can be added by a vendor. The photo shows a plane, not one of theirs, and no logo: using the airline's logo needs its permission. **It is there on the live website too, where flights are off:** same tile, card, places in the showcases and page, with who the airline is and where it flies. Only searching and booking are missing, and the page says so.
* **Searched and booked inside an event,** at `/my-events/<id>/explore/flights`. It is reached from `/flights`, from the event's own Explore and Transportation, and from its overview. A flight can be saved to My Choices or Maybe, or booked at once; it counts in My Planning and the budget like everything else.

## 2. How it is built

```
flight pages ──▶ /api/v1/flights ──▶ FlightDesk ──▶ FlightProvider (interface)
                 /api/v1/bookings/flight              ├─ SampleFlightProvider   today
                                                      └─ (Ethiopian Airlines)   to be written
```

The airline sits behind one interface, `backend/src/modules/flights/provider.ts`. Everything else stays as it is when the real service is connected.

| Method | What it must do | NDC message |
|---|---|---|
| `search` | ticket options with fare and taxes per passenger | AirShopping |
| `price` | the offer as it stands now, or nothing if it is no longer sold | OfferPrice |
| `book` | place the order; the same key must always give the same order | OrderCreate |
| `cancel` | cancel an order | OrderCancel |

NDC is the airline industry's standard for selling tickets directly; Ethiopian describes its version at <https://ndc-doc.ethiopianairlines.com/>.

What the platform already takes care of, for any provider:

* The price is asked for again immediately before booking. If it changed, nothing is booked and the customer sees the new price.
* Pressing twice, two windows and a retry after a lost connection all give one booking.
* No database transaction waits for the airline. An order the platform could not keep is cancelled with the airline.
* If the airline does not answer, the customer is told so and nothing is saved.

## 3. What connecting it takes

**From Ethiopian Airlines** (only the business can arrange these):

1. A partner account on their developer portal. It asks for the agency's details, among them an IATA number, or an arrangement with an agency that has one.
2. Credentials for the test system, later for the live one. Their documentation describes an agreement and a deposit for live sales.
3. The discount in writing: the rate, which fares and routes, and whether the airline takes it off the price it sends or the platform gets it as a commission. **If their price already contains it, `FLIGHT_DISCOUNT_PERCENT` must be 0**, or it would be taken off twice.
4. Their rules for changes, refunds and cancellations, and what the page has to say about baggage and conditions.
5. Permission to use their name and logo. Today the site uses the name in plain text and no logo.
6. The list of airports. The cities in `shared/src/catalog/airports.ts` were read from the airline's public pages ([international](https://www.ethiopianairlines.com/fr/en/explore/network/international), [domestic](https://www.ethiopianairlines.com/fr/en/explore/network/domestic)) in December 2026. Those pages show no airport codes: the codes are the usual IATA ones, added here, and need the airline's confirmation.

**To be built then:**

1. One class that implements `FlightProvider`, with its own timeouts, and a new value for `FLIGHT_PROVIDER` in `backend/src/config/env.ts`. The credentials go into `.env` only.
2. **Passenger details.** A real ticket needs each traveller's name as in the passport, date of birth, contact and, for many countries, passport data. The platform asks for none of it today. It is sensitive data: it needs encryption, a time after which it is deleted, and an entry in the privacy notice.
3. **Payment.** A ticket has to be paid for when it is issued. The platform takes no payments yet, so real tickets cannot be sold before that exists.
4. Refunds and changes as the airline's rules allow. Today "Cancel booking" simply cancels.
5. Fares for children and infants. Today every passenger counts as an adult.
6. A small job that asks the airline what became of an order whose answer never arrived.

The tests in `backend/tests/integration/flights.test.ts` run a stand-in for a real airline through all of this (FLT-API-14 to 16): a changed price, no answer, an order that must be taken back. The new class can be put through the same tests.

## 4. Places the airline does not fly to

Iceland is on the marketplace, but not on the airline's list. The flight page says so and names Oslo, Copenhagen and London as places from which to continue with another airline. The platform does not sell that second flight.
