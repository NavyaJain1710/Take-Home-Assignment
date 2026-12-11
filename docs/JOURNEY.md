# GST Registration: customer journey, price and success numbers

Take-home task for the eSahayak Product Engineer Intern role.

## Why this service

- **Who buys:** anyone starting to sell online or above the turnover limit: small online sellers, freelancers who cross the threshold, new shops, startups. Many are first-time filers and are scared of the portal.
- **Why they pay:** the GST portal is confusing, and a mistake means a rejection and weeks lost. A licensed professional removes that risk.
- **Why it suits eSahayak:** it already sells paperwork online to a large customer base, and a typical customer needs a GSTIN right after a rent agreement or a company setup.
- **Price:** ₹1,499 all-inclusive (government fee is ₹0). A local CA charges roughly ₹1,500 to ₹3,000, so this sits at the low end while the tracking page adds the visible difference. This is a hypothesis to test, not a fact: the first 4 weeks should also compare conversion at ₹1,499 and ₹1,999.

## Journey from order to done

| # | Step | Whose turn | Typical time | What the customer sees |
|---|------|-----------|--------------|------------------------|
| 0 | Order and pay | Customer | 3 min | Price, steps, expected date before paying |
| 1 | Upload documents | **Customer** | ~1 day | Checklist of 5 or 6 documents, each with a hint, and a status badge |
| 2 | Professional reviews | Professional | 1 working day | "A professional is checking your documents. Nothing for you to do." If a document is poor: it is sent back with the reason, and the page says it is their turn again |
| 3 | Filed on GST portal | Government | 1 working day | ARN shown, so they can also track it on the government site |
| 4 | Department verification | Government (or customer if the officer asks a question) | 3 to 4 working days | Plain-language status. If the officer has a question, the banner turns amber and it is shown with a chat reply box |
| 5 | GSTIN issued | Done | | GSTIN shown large, with a green banner |

Design rule: **the page always answers "whose turn is it, and when will it be done?"** in the banner at the top. Most "where is my order?" calls come from not knowing this.

### What they see while waiting
- A banner with whose turn it is and a one-line reason.
- An expected date, calculated as 7 working days from the order.
- A timeline with the current step explained and the future steps' usual time.
- An activity feed with timestamps and a chat with the professional.
- A "Contact support" button. Pressing it is counted (it feeds number 3 below).

### What the professional does (work tool at `#/pro`)
Queue filtered by "needs me", "with department", "waiting on customer"; review and approve or send back each document with a reason; enter ARN to file; log officer questions; enter the GSTIN to finish. Every action updates the customer's page immediately.

## The 3 numbers to check after 4 weeks

| # | Number | Target | What it tells us | If it is bad |
|---|--------|--------|------------------|--------------|
| 1 | **% of orders with all documents uploaded within 48 hours** | 70% or more | Whether the checklist and upload step are clear. Customer delay is the biggest source of slow orders | Fix the document hints, add a reminder message, allow phone-camera upload |
| 2 | **Median days from order to GSTIN** | 9 calendar days or fewer (7 working days + weekend) | Whether the promise on the page is real. Median, not average, so a few slow officers do not hide or fake a trend | Look at which step has the longest wait on the funnel chart |
| 3 | **"Where is my order?" contacts per order** | 0.30 or fewer | Whether the tracking page does its job. Counted from the Contact support button and chat | Improve the banner text; show more detail about the department step |

Reading them together avoids being fooled by one good week: look at all orders in the 4 weeks, not the best week, and wait until at least 20 orders have completed before judging number 2. Compare each week with the one before; two weeks in a row beyond target before acting.

These are calculated live at `#/metrics` from the orders in the app.

## What I'd do next
- Reminders by WhatsApp and email when it is the customer's turn for more than 24 hours.
- Real payments, and real notifications (here they are shown on the page only).
- Reuse the order flow for trademark filing and company registration: the steps, documents and times are all in `service.js`, so a new service is mostly a new config.
- Prefill from data eSahayak already has for returning customers (name, address from a rent agreement).
