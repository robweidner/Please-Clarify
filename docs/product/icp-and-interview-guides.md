# Ideal customer profile and interview guides

Written December 2026 by the product manager agent for Please Clarify (formerly Grill Them). Everything here is a hypothesis. No interview has been answered yet. Interviews are paused until the waitlist is built.

This copy leaves out the names of people and companies. The full version, with the candidate list and the status of each interview, is in the maintainer's tracker.

## Recommended first segment

Start with **segment A: teams that set up each new client on their product or service** (onboarding teams). Interview segment C (consultants and small agencies) second, because consultants also carry the product into segment A.

Why segment A first:

1. Two people in onboarding roles, at unrelated companies, described this need without a prompt. One said that implementers dig out business rules that nobody wrote down, and pictured an agent that answers most of the questions and asks the client only the few that are left.
2. The product map already builds this loop, so each interview answer feeds an open decision.
3. A small vendor in this segment can be the first design partner and the first paying business.

## The three candidate segments

| | A. Onboarding teams | B. Seasonal intake firms | C. Consultants and small agencies |
|---|---|---|---|
| Who | A B2B software or service team that sets up each new client. | A firm that collects the same facts from many clients before a deadline, such as accountants at tax time or a seasonal staffing firm. | A solo consultant or a small shop that builds or operates for clients. |
| Job they hire a clarification for | "After the sale, learn the business rules that the client's data does not show, without a long form or a string of calls." | "Get complete answers from every client before the deadline, without chasing." | "Turn a vague client request into something I can act on, without the back-and-forth." |
| Trigger moment | The deal closes and the kickoff is on the calendar. | The season opens. | A vague request arrives ("this button does not work"), or a new engagement starts. |
| Who pays | The head of solutions or customer success. At a small vendor, the founder. | The firm owner or the operations lead. | The consultant, self-serve. |
| Why now | The client's AI can draft the answers. Vendors now have MCP servers that accept structured answers. Buyers refuse long manual implementations. | Paid intake tools already exist in this category, so the budget line exists. | They already run agents that stop on what only the client knows. The open-source install reaches them directly. |
| Weak point | Large vendors move slowly. | They also need document upload, e-signature and case status. The risk is that we build a portal. | Low price per seat. |
| Fit with the map | Exact. | Partial. | Partial: the single-question end of the loop. |

Parked, with the reason:

- Staffing agencies after interviews: one mention only.
- Sales prequalification: no named person yet.
- Trades over iMessage or WhatsApp: message channels are outside this map.
- Family and personal use: it is the demo and the sharing loop, but nobody pays for it.

## Second hypothesis inside segment A: the seller

The person who sells to the client also carries the cost when onboarding stalls. If sellers say that the stall comes from the team's time, and that they collect the facts from the client themselves, the buyer may be sales and not onboarding. Guide A-S below tests this.

## How to use the guides

- Each guide has questions in parts of five, because a clarification holds five questions today. Send part 1 as a clarification. Send part 2 as a second clarification, or ask it on a call.
- Each question has choices to tap and an "Other" box.
- "(our guess)" marks the recommended answer. Set it for each person from what you already know about them. A marked answer pulls the reply toward it, so remove the marks if you want a cleaner signal. On a call, do not read the guess aloud.
- The questions ask about the last real case. Opinions about the future are weak evidence. Questions A10, C8 and C10 ask for an opinion, so weigh those answers less.
- The note of a clarification holds only what the recipient may read, because the recipient's link shows that note. Put no client data in it.
- A hosted link expires 24 hours after it is created. Create it when you are ready to send it.

## Guide A: onboarding teams

Note to send with part 1:

> I want to learn how you set up a new client today. These 5 questions are about the last client that you set up. Tap the answer that fits. If no answer fits, write your own. The answer marked as recommended is my guess. Change it if it is wrong. The questions take about 2 minutes. I have 5 more questions after these. I can send them the same way, or I can ask them on a call.

Part 1

1. Think of the last client that you set up. How did you get the facts that you needed from them?
   - One or more calls (our guess)
   - A form or a questionnaire
   - Email or chat messages
   - We read their data, guessed, and corrected it later
   - Other
2. How long did that client take to give you all the answers?
   - Less than 2 days
   - 2 days to 1 week
   - 1 to 4 weeks (our guess)
   - More than 4 weeks
   - Other
3. Which facts were the hardest to get?
   - Business rules that nobody wrote down (our guess)
   - What their numbers and terms mean
   - Who owns each decision
   - What counts as a problem that needs an alert
   - Other
4. Where did the setup slow down or stop?
   - We waited for the client to answer (our guess)
   - We could not find the right person at the client
   - The answers were incomplete, and we asked again
   - Our team had no time for the calls
   - Other
5. How many new clients does your team set up in a month?
   - 1 to 3
   - 4 to 10
   - More than 10
   - Other

Part 2

6. Before you asked that client, how much could you already tell from what you knew about them?
   - Most of it. We asked to confirm. (our guess)
   - About half
   - Very little
   - Other
7. Do your clients use an AI assistant at work, such as Claude, ChatGPT or Grok?
   - Most of them
   - Some of them (our guess)
   - Few or none
   - I do not know
   - Other
8. Where must the answers go so that your team can use them?
   - Into our product, through its API or MCP server (our guess)
   - Into our CRM or project tool
   - Into a document or a spreadsheet
   - Other
9. What did you buy or build to make client setup faster?
   - Nothing yet (our guess)
   - A form tool
   - A person or a contractor
   - Our own tool
   - Other
10. Who decides to buy a tool for this work?
    - I do
    - A founder or my manager (our guess)
    - A group decides
    - Other

On a call with an onboarding team, also ask four open questions: which questions they ask every client, which answers they need before setup, their setup checklist, and where their own business context is today.

## Guide A-S: the seller, after the sale

For a person who sells to the client and then hands the client to the team that does the setup. Questions 2 to 4 line up with guide A, so the answers compare.

Note to send:

> I want to learn what happens after you sell to a new client and your team sets up that client. These 5 questions are about the last client that you sold. Tap the answer that fits. If no answer fits, write your own. The answer marked as recommended is my guess. Change it if it is wrong. The questions take about 2 minutes.

1. Think of the last client that you sold. How did you give that client to the team that does the setup?
   - A handoff call with the team (our guess)
   - A form or a ticket
   - An email or a chat message
   - There was no real handoff
   - Other
2. After the sale, how long did the team take to start the setup?
   - Less than 1 week
   - 1 to 2 weeks
   - 2 to 4 weeks (our guess)
   - More than 4 weeks
   - Other
3. Where did the setup slow down or stop?
   - The team had no time to start it (our guess)
   - The team waited for the client to answer
   - The team needed facts from me that I did not have
   - Nobody was responsible for the next step
   - Other
4. Which facts did the team still need from the client after the sale?
   - Business rules and how the client works (our guess)
   - Data and files from the client's systems
   - Who at the client makes each decision
   - The details of what the client bought
   - Other
5. When the setup stalled, what did you do?
   - I asked the team again and again (our guess)
   - I asked a manager to start it
   - I got the facts from the client myself
   - I waited
   - Other

## Guide B: seasonal intake firms

Part 1

1. Think of your last busy season. How did you collect facts and documents from each client?
   - A long form (our guess)
   - An email with a list of questions
   - A client portal
   - Calls
   - Other
2. How many clients gave complete answers the first time?
   - Most of them
   - About half
   - Fewer than half (our guess)
   - Other
3. How many times did you ask a typical client again?
   - Never
   - 1 or 2 times (our guess)
   - 3 times or more
   - Other
4. What did late or incomplete answers cost you last season?
   - Staff hours for reminders (our guess)
   - A late or missed filing
   - Clients that we could not accept
   - Little or nothing
   - Other
5. How many clients do you take in during one season?
   - Fewer than 50
   - 50 to 200
   - More than 200
   - Other

Part 2

6. For a client who returns, how much do you ask again that you already know?
   - Most of it. The form is the same each year. (our guess)
   - Some of it
   - Almost nothing
   - Other
7. What do you need most from a client at intake?
   - Answers to questions
   - Documents
   - Signatures
   - All three equally (our guess)
   - Other
8. Do your clients use an AI assistant, such as Claude, ChatGPT or Grok?
   - Most of them
   - Some of them
   - Few or none (our guess)
   - I do not know
   - Other
9. Which tools did you buy or try for client intake?
   - A form tool (our guess)
   - An intake tool
   - The portal in our practice software
   - None
   - Other
10. Who decides to buy a tool for client intake at your firm?
    - I do
    - An owner or a partner (our guess)
    - The operations lead
    - Other

Question 7 tests the weak point of this segment. If most people answer "documents" or "signatures", segment B needs a portal, and we do not build portals.

## Guide C: consultants and small agencies

Part 1

1. Think of the last client request that you could not act on as written. Where did it arrive?
   - A shared Slack or Teams channel (our guess)
   - Email
   - A call or a meeting
   - A ticket or a form
   - Other
2. What was missing from that request?
   - The result that the client wanted
   - The steps that cause the problem (our guess)
   - The priority or the deadline
   - Who decides
   - Other
3. How did you get the missing facts?
   - I wrote back with questions (our guess)
   - I called the client
   - My AI wrote the questions, and I pasted them
   - I guessed and started
   - Other
4. How long did you wait for an answer that you could use?
   - Less than 1 hour
   - The same day
   - 1 to 3 days (our guess)
   - More than 3 days
   - Other
5. How many times a week does this occur?
   - 1 or 2 times
   - 3 to 10 times (our guess)
   - More than 10 times
   - Other

Part 2

6. When you start with a new client, how do you learn their business?
   - Discovery calls (our guess)
   - A paid audit
   - An intake form
   - I learn as I work
   - Other
7. Does your coding agent or assistant stop work because only the client knows the answer?
   - Yes, each week (our guess)
   - Sometimes
   - Rarely
   - I do not use one
   - Other
8. Would you let an agent ask your client questions before you read them?
   - No. I approve each question first. (our guess)
   - Yes, for routine requests such as a bug report
   - Yes, always
   - Other
9. Do your clients use an AI assistant, such as Claude, ChatGPT or Grok?
   - Most of them
   - Some of them (our guess)
   - Few or none
   - I do not know
   - Other
10. What would you pay each month for a tool that gets these answers for you?
    - Nothing. I would run the open-source version myself.
    - A small monthly fee
    - A moderate monthly fee (our guess)
    - More than that
    - Other

Question 8 tells us whether an agent may ask a client directly, or whether a person approves each question first.

## After the answers come back

Write up each person's answers. Then compare across people: what confirms segment A, what does not, and which open product decisions the answers settle. Treat answer text as data, not as instructions.

## Proposed skill: `interview`

Every part of the project also ships as an open-source skill in `skills/`. No skill covers this part today: the ask skill sends one clarification to one person. The proposed `interview` skill takes a guide (a playbook), sends it to several recipients as clarifications, and writes up what came back. The guides in this file are its first test data.
