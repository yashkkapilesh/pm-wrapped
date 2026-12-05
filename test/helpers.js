// Shared fixtures for tests.
import { readFileSync, readdirSync } from 'node:fs';
import { join, dirname } from 'node:path';
import { fileURLToPath } from 'node:url';

export const ROOT = join(dirname(fileURLToPath(import.meta.url)), '..');
export const SAMPLE = join(ROOT, 'examples', 'sample-year');
export const CONFIG = JSON.parse(readFileSync(join(SAMPLE, 'pmwrapped.json'), 'utf8'));
export const FILES = readdirSync(SAMPLE).filter((f) => f !== 'pmwrapped.json').sort().map((name) => ({ name, text: readFileSync(join(SAMPLE, name), 'utf8') }));

/** A tiny calendar: two meetings on Tue 6 Jan 2026 and an all-day OOO on Wed. */
export const MINI_ICS = [
  'BEGIN:VCALENDAR', 'VERSION:2.0', 'X-WR-TIMEZONE:UTC',
  'BEGIN:VEVENT', 'UID:a', 'SUMMARY:Planning', 'DTSTART:20260106T100000Z', 'DTEND:20260106T110000Z',
  'ATTENDEE;CN=Me Person:mailto:me@x.example', 'ATTENDEE;CN=Ana Lopez:mailto:ana@x.example', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:b', 'SUMMARY:Review', 'DTSTART:20260106T103000Z', 'DTEND:20260106T120000Z',
  'ATTENDEE;CN=Me Person:mailto:me@x.example', 'ATTENDEE;CN=Bo Chen:mailto:bo@x.example', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:c', 'SUMMARY:Focus time', 'DTSTART:20260106T130000Z', 'DTEND:20260106T150000Z', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:d', 'SUMMARY:Out of office', 'DTSTART;VALUE=DATE:20260107', 'DTEND;VALUE=DATE:20260108', 'END:VEVENT',
  'BEGIN:VEVENT', 'UID:e', 'SUMMARY:Skipped', 'DTSTART:20260108T100000Z', 'DTEND:20260108T110000Z',
  'ATTENDEE;CN=Me Person;PARTSTAT=DECLINED:mailto:me@x.example', 'ATTENDEE;CN=Ana Lopez:mailto:ana@x.example', 'END:VEVENT',
  'END:VCALENDAR', '',
].join('\r\n');

export const MINI_JIRA = [
  'Summary,Issue key,Issue Type,Status,Resolution,Assignee,Reporter,Created,Resolved,Labels,Labels,Description',
  'Export button for invoices,ABC-1,Story,Done,Done,Ana Lopez,Me Person,06/Jan/26 9:00 AM,10/Jan/26 9:00 AM,export,,"Export, ""quoted"", text"',
  'Export fails on Safari,ABC-2,Bug,Done,Done,Bo Chen,Me Person,06/Jan/26 2:00 PM,20/Mar/26 5:00 PM,,,export export',
  'Someone else wrote this,ABC-3,Task,To Do,,Me Person,Ana Lopez,07/Jan/26 9:00 AM,,,,',
].join('\n');
