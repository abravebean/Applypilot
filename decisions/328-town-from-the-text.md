# The town in the text, when the board names only a state

About 7,000 US jobs that aren't remote show only "Texas", "South Carolina" or "United States", so no search near a city finds
them. A tenth of them say in their text where the work is: "Location: Farmington, NM", "join our Emergency Department team in
Florence, SC", "Ability to commute: Tulsa, OK 74135".

`townToldIn` (`place.ts`) takes that town when the text's one "Location:" line names it, or when it is the only town in the
whole text. It gives nothing when:

- the text names a second town, a list ("Berkeley, or Folsom, CA"), a sales area, or a pay range for a place;
- the town is only the employer's seat or past ("a regional distributor in Miami, Florida");
- it is in another state than the board's;
- the title is regional, traveling or nationwide work.

Not done: guessing the town from the employer's other jobs. A hospital group has more than one building.
