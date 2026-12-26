# 429: The other words in a title

2,500 live titles were read by level, label and kind of work. Levels were nearly all right. Four kinds of work still held jobs
of another kind, because one common word decided: "Coordinator" and "Assistant" (office work), "Engineering Manager"
(software), "Lab" (science) and "Support Specialist" (customer support).

- About 950 jobs move, by the words beside the common one (`LAST_LOOK` in `apps/crawler/src/last-look.ts`): case managers and
  clinic assistants to healthcare, transmission and plant engineering managers to engineering, Salesforce and mainframe
  engineers to software, hospital labs to healthcare. Every title that changed was read, old against new, and the wrong
  moves were taken back and are in the tests.
- The head of a school ("Principal, Valverde Elementary", "Principal 2027 - 2028") is a leader. "Principal Engineer" stays senior.
- A title that ends in "Day" ("Forklift Operator, Day") gets no "Nights" label from hours the text lists for other jobs.
- Left as they are: a plain "Order Taker" (office, a warehouse or a kitchen) and "Laboratory Technician" (science).
