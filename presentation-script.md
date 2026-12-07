# Nest Watch: Pitch Script

About 10 minutes plus Q&A. 14 slides. This script matches the speaker notes in the deck.

| # | Slide | Speaker | Time |
|---|-------|---------|------|
| 1 | Cover | Claudio | 0:30 |
| 2 | Problem | Claudio | 0:45 |
| 3 | Why nobody checks | Claudio | 0:40 |
| 4 | Who it's for | Claudio | 0:35 |
| 5 | Our solution | Claudio | 0:20 |
| 6 | How it works | Weijie | 0:50 |
| 7 | What's built | Weijie | 0:45 |
| 8 | Live demo | Weijie drives, all narrate | 2:00 |
| 9 | Under the hood | Albert | 0:45 |
| 10 | Business model | Albert | 0:50 |
| 11 | Why we win | Albert | 0:40 |
| 12 | Roadmap | Albert | 0:35 |
| 13 | Team | Claudio | 0:25 |
| 14 | Close | Claudio | 0:30 |

---

## Before you present

- [ ] Open the deployed site in a second tab and sign in to a demo account.
- [ ] Save 2–3 buildings ahead of time so "compare" works immediately.
- [ ] Pick a demo address you've tested that has real violations and photos.
- [ ] Take screenshots of each demo step in case the Wi-Fi fails.
- [ ] Fill in the two placeholders: the Pro price on slide 10 and the site link on slide 14.
- [ ] Check the renter figure on slide 4 (2023 NYC Housing and Vacancy Survey: about 2 in 3 households rent).

---

## 1. Cover (Claudio)

> Good [morning/afternoon], everyone. We're Nest Watch. I'm Claudio, and this is Weijie and Albert.
>
> Quick question before we start: raise your hand if you've ever rented an apartment in New York. Keep it up if, before you signed, you checked whether that building had open violations: no heat, mold, pests.
>
> *(Pause. Almost every hand drops.)*
>
> That's the problem we're here to solve. Nest Watch lets you know the building before you move in.

## 2. Problem (Claudio)

> When you look for an apartment, you go to a listing site. And a listing site is built to sell you the apartment. You get the price, great photos, and a sentence about how "vibrant" the neighborhood is.
>
> What you don't get is the building's record. Has the landlord been cited for no heat? Is there an open mold violation? Have neighbors been calling 311 about pests for two years?
>
> That information exists. It's public. But almost nobody sees it before signing, and they find out after they've moved in, when it's too late and the deposit is already paid.

## 3. Why nobody checks (Claudio)

> So why doesn't everyone check? Because the data is split across three city agencies.
>
> HPD has housing violations: heat, mold, pests. The Department of Buildings has construction and safety complaints. And 311 has what residents report every day.
>
> Each one has its own website, its own search, its own format. Some need a building ID number most people have never heard of.
>
> To check one apartment properly you'd need time, technical skill, and to know these sites exist. Most first-time renters have none of the three. That's the gap.

## 4. Who it's for (Claudio)

> And this isn't a niche problem. About two out of three households in New York City rent, which is over two million households, and every one of them signs or renews a lease.
>
> Our users are first-time renters, like a lot of us here. Buyers, about to make the biggest purchase of their lives. And families relocating who don't know the neighborhoods yet.
>
> They all have the same question: is this building going to be a problem? Here's our answer.

## 5. Our solution (Claudio, then hand off)

> That's Nest Watch. One address, every record, one page.
>
> You type an address, and we pull the records from HPD, the Department of Buildings, and 311, clean them up, and put them in one place anyone can read.
>
> Weijie is going to show you how it works.

## 6. How it works (Weijie)

> Thanks, Claudio. Using Nest Watch takes four steps.
>
> **One: search.** You type an address and get suggestions that are only real NYC addresses. We use the city's own Geoclient service, so when you pick one we already know its official building ID.
>
> **Two: see the record.** You land on the building's page with its violations and complaints, photos of the building, and a heatmap of how it compares to its neighbors.
>
> **Three: check the area.** Look up a whole zip code to see whether it's the building or the entire neighborhood.
>
> **Four: save and compare.** Sign in, bookmark buildings, and put two or three side by side, with a one-click link to current prices.

## 7. What's built (Weijie)

> On top of that flow, we built features that give the data context.
>
> The **block heatmap** answers the question renters really care about: is it this building, or the whole block?
>
> **Zip leaderboards** rank neighborhoods as cleanest, highest risk, and most improved. We count per 1,000 homes, so a big zip doesn't look worse just for being big, and a script refreshes them every day.
>
> The **citywide map** colors every zip by housing violations so you can explore before you have an address.
>
> **Community notes** let tenants share what the data can't, like noise or the laundry room.
>
> Plus a real **photo gallery**, and **accounts** that save your buildings and search history. Let me show you it live.

## 8. Live demo (Weijie drives, about 2 minutes)

1. **Search (Weijie):** "I'll type an address. The suggestions are only real NYC addresses, and they come back almost instantly." Pick it.
2. **Building record (Claudio):** "Here's the building page: address, borough, and every DOB violation with dates and outcomes. On the side, real photos of the building."
3. **Heatmap (Claudio):** "The yellow dot is this building; the colors around it are its neighbors. The quick read tells you how it compares to the block."
4. **Community notes (Claudio):** "And here are notes from people who've lived or toured here, things no government database records."
5. **Zip dashboard (Albert):** "Now let's zoom out to the zip. These charts show the most common violation types here, and the leaderboard shows where this zip ranks."
6. **Save and compare (Albert):** "I'm signed in, so I can save this building and compare it side by side with others. One click opens current prices on Zillow."

> Back to the slides: "That's the product. Albert will talk about how it's built and how it becomes a business."

## 9. Under the hood (Albert)

> Everything comes straight from official NYC sources: HPD, the Department of Buildings, 311, and PLUTO, which tells us how many homes are in each zip so our rankings are fair. The city's Geoclient turns an address into the building's official ID.
>
> We built it to be fast. A typical address search comes back in 50 to 100 milliseconds. Pulling a whole zip code is slow, so we cache it: each repeat lookup saves 10 to 30 seconds. And a scheduled job refreshes the leaderboards daily.
>
> All API keys stay on the server, and our database rules make sure each user only sees their own saved data.

## 10. Business model (Albert)

> So how does this become a business?
>
> For renters it's free, and it stays free. That's how we grow.
>
> We make money from the people whose job is moving others. A **Pro** plan for brokers and buyers, at [price], adds alerts when a saved building gets a new violation, and shareable building reports.
>
> **Partners** like university housing offices, relocation companies, and tenant organizations license dashboards for the buildings they send people to. Hunter's housing office could be our first.
>
> And since we already link every building to its listings, **referral fees** are another revenue stream.

*(This model is a proposal; the paid tiers aren't built. If asked, say so honestly.)*

## 11. Why we win (Albert)

> Listing sites are great at price and photos, but they earn from landlords, so they have no reason to show violations.
>
> City portals have the data, but it's split across three sites and built for experts.
>
> Nest Watch has the official records on one page in plain language, adds block and zip context nobody else has, and lets you compare side by side.
>
> Our advantage: we work for the renter, not the landlord.

## 12. Roadmap (Albert, then hand back)

> Everything in the first column is built and working today.
>
> Next: alerts when a saved building gets a new violation, 311 data in the building dashboard, more price data, and a pilot with a university housing office.
>
> Later: paid plans, a native mobile app, and other cities, because every major city publishes this kind of data.
>
> Claudio will wrap us up.

## 13. Team (Claudio)

> We're three CS students at Hunter, and we split the product the way a startup would.
>
> Weijie owns search and data: address search, area stats, and the leaderboards with their daily refresh.
>
> Albert owns accounts and dashboards: sign-in, profiles, the building and zip dashboards, and the citywide map.
>
> And I own the building experience: the building page, photos, comparison, the block heatmap, and community notes.

## 14. Close (Claudio)

> Remember the question from the start? Most of you didn't check your building before you signed. With Nest Watch, it takes ten seconds.
>
> Our pitch is simple: **search the address before you sign the lease.**
>
> Try it at [link]. We're looking for a first pilot partner and your feedback.
>
> Thank you. We're happy to take questions.

---

## Likely questions

| Question | Who | Answer |
|---|---|---|
| How accurate is the data? | Weijie | It comes straight from NYC Open Data. We spot-checked results against the city portal, and leaderboards refresh daily. |
| What stops a listing site from copying this? | Albert | They earn from landlords, so showing violations works against them. We work for the renter. |
| Can people abuse community notes? | Claudio | Posting needs an account, each note is tied to it, and length is capped. Moderation and reporting are next. |
| How do you make money if it's free? | Albert | Free for renters; Pro for brokers and buyers, licenses for partners, and listing referrals. |
| Why only DOB violations on the building page? | Claudio | The building dashboard toggle adds HPD and DOB insights; 311 in the building view is on the roadmap. |
| Is this legal or financial advice? | Anyone | No. We show public records; the decision stays with the user. |
