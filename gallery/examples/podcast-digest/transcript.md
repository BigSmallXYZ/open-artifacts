# The On-Call Hour, episode 42: "Fewer pages, better sleep"

A fictional episode written for the Open Artifacts gallery: the show, the people and the figures are made up. It is
the material the example digest in `docs/` was written from.

**[00:00] Dana Brooks:** Welcome to The On-Call Hour. I'm Dana Brooks. My guest today is Priya Raman, who runs the
site reliability team at a freight-booking software company, about 120 engineers. A year ago her team was getting
paged around thirty times a week. Now it's about eight. Priya, welcome.

**[00:21] Priya Raman:** Thanks for having me. And to be fair, eight is a bad week now. Most weeks it's five or six.

**[00:28] Dana Brooks:** Let's start with how bad it was. What did on-call look like a year ago?

**[00:33] Priya Raman:** Honestly, people were scared of it. You'd get paged three or four times a night, often for
something that had fixed itself by the time you opened your laptop. Two people on the team told me in their
one-on-ones that on-call was the reason they were thinking about leaving. That was the moment I said, okay, this is
the top priority, above any project.

**[01:02] Dana Brooks:** So what did you do first?

**[01:05] Priya Raman:** We did something very boring. We exported every page from the previous three months, 412 of
them, into a spreadsheet, and the whole team sat down for two afternoons and labelled each one. For every page we
asked: did a human have to do something, within the hour, to protect a customer?

**[01:31] Dana Brooks:** And the answer?

**[01:33] Priya Raman:** About one in five. Eighty-three of the 412. The rest were things like a disk at 85 percent
that would have been fine for another week, a CPU spike during the nightly batch job, a health check that flapped.
Nobody had to do anything. They were information, and we were delivering information at 3 a.m. by waking people up.

**[02:01] Dana Brooks:** I think a lot of teams would recognise that. But it's scary to delete alerts. What if the
disk does fill up?

**[02:08] Priya Raman:** Right, and that was the main argument against. So we made a rule with three parts. A page
has to be urgent: it can't wait until morning. It has to be actionable: there's a thing a human can do. And it has to
be about something a customer would notice. If an alert fails any of the three, it doesn't page. It becomes a ticket
that someone looks at during working hours. The disk alert didn't disappear; it opens a ticket at 85 percent and
pages at 97.

**[02:42] Dana Brooks:** So you didn't delete them, you demoted them.

**[02:44] Priya Raman:** Most of them, yes. Some we did delete, because nobody could explain what they were for. One
of them was watching a server we'd turned off two years earlier.

**[02:55] Dana Brooks:** Of course it was. You also changed what you alert on, I think. You mentioned symptoms.

**[03:15] Priya Raman:** Yes, that was the second big change. Most of our old alerts were about causes: CPU, memory,
queue length, one database replica lagging. The problem is that a cause can be bad without any customer noticing, and
customers can be hurting without any of your cause alerts firing. So we moved the pages to symptoms. The main ones
now are: can customers search for a shipment, can they book one, and are the booking confirmations going out. We
check each of those from the outside, every minute.

**[03:52] Dana Brooks:** And how do you decide when a symptom is bad enough to page?

**[03:56] Priya Raman:** We set a target for each one. For booking, it's that 99.5 percent of attempts succeed over a
rolling 30 days. That leaves a small allowance for failure; people call it an error budget. We page when we're using
up that allowance fast enough that it would be gone in a few hours. A short blip at 2 a.m. that costs a tiny bit of
the allowance doesn't wake anyone; it shows up in the morning report.

**[04:30] Dana Brooks:** That sounds like it needs a lot of tooling.

**[04:33] Priya Raman:** Less than you'd think. Our monitoring system already supported it; we just hadn't used it.
The hard part wasn't the tooling, it was agreeing on the targets with the product managers. They wanted 100 percent,
and we had to explain that 100 percent means we'd page on every single failed request.

**[04:58] Dana Brooks:** How long did that take?

**[05:00] Priya Raman:** About six weeks of meetings for the three main flows.

**[05:05] Dana Brooks:** Okay. The third thing you told me about before we started recording was the handover.

**[05:10] Priya Raman:** This is the one I'd recommend to anyone, even if you do nothing else. Every Monday, the
person coming off on-call and the person going on spend fifteen minutes together. The outgoing person reads every
page from their week out loud. And for each one, they decide: keep it, fix the thing that caused it, or change the
alert. And the person who got woken up has the final say. If they say this alert shouldn't have woken me, it doesn't
page next week.

**[05:44] Dana Brooks:** The person who suffered gets to decide.

**[05:46] Priya Raman:** Exactly. Before, alerts were owned by whoever wrote them, often someone who wasn't even on
the rotation. Now the cost and the decision sit with the same person. In the first two months of handovers, we
changed or removed about sixty alerts.

**[06:05] Dana Brooks:** Did anything go wrong? Did you miss an incident because an alert was gone?

**[06:10] Priya Raman:** Once. We demoted an alert on a payment provider's webhook, and a few weeks later the provider
had an outage on a Saturday and we found out from a customer. That was bad. We added a symptom alert for "payments
confirmed in the last 30 minutes", and that would have caught it. But I won't pretend it was free.

**[06:38] Dana Brooks:** Where are the numbers now?

**[06:40] Priya Raman:** Two quarters later: from around 30 pages a week to around 8. Night-time pages, between
10 p.m. and 7 a.m., went from about six a week to about one. And the two people who were thinking about leaving are
still on the team.

**[06:58] Dana Brooks:** Do you pay people for being on call?

**[07:01] Priya Raman:** Yes, a flat amount per week, plus time off after a night page. But that was in place before
all this, and it didn't fix anything on its own. And we're all in one time zone, so handing the nights to an office
somewhere else was never an option for us.

**[07:15] Dana Brooks:** Let me ask about AI, because everyone asks. Are you using a model to triage alerts?

**[07:20] Priya Raman:** We tried two things. We use a model to write the first draft of the incident summary after
the fact, from the chat channel and the timeline. That works well; it saves maybe half an hour per incident. We also
tried letting it decide whether an alert should page someone, and we stopped. When it got it wrong, nobody could
explain why, and the whole point of the handover is that someone can explain why.

**[07:49] Dana Brooks:** Last question. A small team listening, five engineers, no SRE team. Where do they start?

**[07:55] Priya Raman:** Export your pages, label them with the three questions, and start the Monday handover. You
don't need any new tool for that. The symptom alerts and the targets can come later.

**[08:07] Dana Brooks:** Priya Raman, thank you.

**[08:09] Priya Raman:** Thank you.
