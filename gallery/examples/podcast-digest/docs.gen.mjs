#!/usr/bin/env node
// The podcast-digest template's example: a standard-length digest of ./transcript.md (a fictional episode), made with
// the docs type's own command line the way an agent following the template writes it. Run `npm run build` first; it
// rewrites ./docs.
import { execFileSync } from 'node:child_process';
import { cpSync, mkdtempSync, rmSync } from 'node:fs';
import { basename, join, resolve } from 'node:path';
import { tmpdir } from 'node:os';

const cli = resolve(import.meta.dirname, '../../../artifact-types/docs/scripts/cli.mjs');
const destination = join(import.meta.dirname, 'docs');
const scratch = mkdtempSync(join(tmpdir(), 'gallery-podcast-'));
const root = join(scratch, 'digest');
const run = (verb, ...words) => execFileSync(process.execPath, [cli, verb, root, ...words], {
  encoding: 'utf8',
  env: { ...process.env, OPEN_ARTIFACTS_TYPE_SERVER_HOME: join(scratch, 'home'), OPEN_ARTIFACTS_USER: 'Open Artifacts' },
});

const markdown = `# How one on-call team cut its pages from 30 a week to 8

*The On-Call Hour*, episode 42, “Fewer pages, better sleep” · <?oa block date?> · Host Dana Brooks, guest Priya Raman · A fictional episode written as an example for the Open Artifacts gallery

Most of the alerts that wake on-call engineers at night need nobody to do anything. Priya Raman’s team found that out the slow way: they exported three months of pages, 412 of them, and labelled each one by hand. Only 83 had needed a person to act within the hour to protect a customer. The rest had fixed themselves, or could have waited until morning.

Raman runs site reliability at a freight-booking software company with about 120 engineers. A year ago her team was paged about 30 times a week, and two engineers had told her on-call was the reason they were thinking of leaving. Two quarters after the changes she describes, it is about 8 pages a week, and about one a week at night. For anyone who carries a pager, or manages people who do, the useful part is how little of it needed new tools: a rule for what may page, alerts on what customers notice, and a 15-minute meeting every Monday.

## A page must be urgent, actionable and something a customer would notice

The labelling produced a rule with three tests. A page has to be urgent, meaning it cannot wait until morning; actionable, meaning there is something a person can do; and about something a customer would notice. An alert that fails any of the three no longer pages. It opens a ticket that someone looks at during working hours.

Most alerts were demoted rather than deleted, which answered the team’s main worry, that a slow problem such as a filling disk would go unnoticed. The disk alert now opens a ticket at 85 percent and pages at 97. Some alerts were deleted outright because nobody could say what they were for; one was watching a server the company had switched off two years earlier.

## The person who was woken up decides whether the alert stays

Raman called this the change she would recommend to any team, even one that does nothing else. Every Monday the engineer coming off on-call and the one going on meet for 15 minutes. The outgoing engineer reads out every page from their week, and for each one the two decide whether to keep the alert, fix what caused it, or change the alert. The person who was woken up has the final say: if they say a page should not have woken them, it does not page the next week.

Before, she said, an alert belonged to whoever wrote it, often someone who was not on the rotation at all. With the handover, in her words, “the cost and the decision sit with the same person.”[^1] In the first two months of handovers the team changed or removed about sixty alerts.

## Alerts moved from causes to what customers feel

The team’s old alerts mostly watched causes: CPU, memory, queue length, a lagging database copy. Raman’s point was that a cause can look bad while no customer notices, and customers can be hurting while no cause alert fires. The pages now watch three things customers do, checked from outside every minute: searching for a shipment, booking one, and receiving the booking confirmation.

Each has a target. For booking, 99.5 percent of attempts should succeed over a rolling 30 days, which leaves a small allowance for failures, what engineers call an error budget. The team is paged only when that allowance is being used up fast enough to run out within a few hours; a short failure in the middle of the night shows up in the morning report instead. The monitoring system already supported this. The slow part, about six weeks of meetings, was agreeing the targets with product managers, who started out asking for 100 percent; Raman said that would have meant a page for every failed request.

## The change cost them one missed outage

The team missed one incident because of the changes. An alert on a payment provider’s webhook had been demoted, and when the provider had an outage on a Saturday a few weeks later, the team learned about it from a customer. They added a symptom alert on payments confirmed in the last 30 minutes, which Raman said would have caught it. She did not say how the team looks for other gaps of the same kind.

## Also in the episode

Asked about AI, Raman said the team uses a model to draft each incident summary from the chat channel and the timeline, which saves about half an hour per incident, but stopped using one to decide whether an alert should page, because no one could explain its mistakes. The team already paid a flat weekly amount for on-call plus time off after a night page; she said that had not fixed anything on its own. Her advice to a small team with no reliability engineers was to export its pages, label them with the three tests and start the Monday handover, and leave targets and symptom alerts for later.

---

*Source: The On-Call Hour, episode 42 (fictional), host Dana Brooks, guest Priya Raman. The quotation is word for word; everything else is summarised, not quoted.*

[^1]: At 05:46 in the episode.`;

const birth = {
  name: 'How one on-call team cut its pages from 30 a week to 8',
  doc: { markdown, blocks: { date: { type: 'date', value: '2026-12-15' } } },
};

try {
  run('create', JSON.stringify(birth));
  process.stdout.write(run('check'));
  rmSync(destination, { recursive: true, force: true });
  cpSync(join(root, 'doc'), join(destination, 'doc'), { recursive: true, filter: (name) => basename(name) !== 'history' });
} finally {
  rmSync(scratch, { recursive: true, force: true });
}
