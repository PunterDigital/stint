# Stint: what it does and the rules it follows

Say or type a task, the timer starts, and the history shows how long things really take, so
the next time box is realistic. One person uses it, on a computer and a phone, many times a day.
**Every design choice is judged by one question: how fast can a distracted person start the
right timer?** From opening the app to a running timer is one action (say it, or type + Enter).

## Words

- **Stint**: one stretch of time on one thing. The running one has no `ended_at`. At most one runs.
- **Task**: all stints with the same `title_key` (lower case, punctuation removed).
- **Go**: all finished stints of one task in one local day, added up. A lunch break in the
  middle doesn't make a task look half as long. Goes under 60 seconds are ignored in
  statistics (a timer started by mistake).
- **Typical**: the median of a task's goes. Screen text: "Usually 35 min".
- **Box**: the optional planned minutes (1–720).

Interface text: sentence case, plain verbs, no jargon. A button says what happens ("Start",
"Stop"). Never "entry", "session", "tracking", "median". Minutes as "24 min", "1 h 05 min";
under a minute "under 1 min"; the running clock as `4:07` then `1:04:07`.

## Rules the server owns (`App\Stints\Tracker`)

All writes happen in a transaction that locks the user's row, so two devices can't leave two
running stints.

1. **Start** `{id, title, tags[], planned_minutes, started_at, source}`. `started_at` later than now is
   set to now. The same id again returns the stored stint and changes nothing (offline replay).
   An id that belongs to someone else is a 404.
2. Starting ends whatever runs, at the new `started_at`. An offline start that arrives late is filed as if it
   had arrived in order: it ends where the next stint began, and cuts the one that had run up
   to that moment back to its own start. What runs now carries on. A start that arrives again after
   its stint was deleted is a 404.
3. **Stop** `{ended_at}`: clamped to between `started_at` and now. A stopped stint only changes when the new
   end is earlier (an offline stop arriving after another device's start had already ended it).
   **Carry on** (an edit with `ended_at: null`) sends the end it takes back as `reopen_if_ended_at`. If the
   stint has another end by now, another device stopped it: it stays stopped, the rest of the edit
   still applies, and the answer is a normal 200 with the stint as it is. Without the field it always reopens.
4. Tags are made the first time they're used: lower case, spaces to `-`, only letters, digits,
   `-` and `_`, at most 40 characters, at most 5 per stint. A new tag gets the least used colour,
   in `TagColor` order.
5. Renaming a tag to a name that exists merges the two.
6. Edit checks: `ended_at` after `started_at`, neither in the future, at most 24 hours long.
   Overlapping stints are allowed.
7. Times are stored in UTC to the second. "Today", goes and history days use `users.timezone`, also
   across clock changes.

## One line in, a task out

`TaskParser` (PHP, for the widget API) and `resources/js/stint/parse.ts` (for the live preview) both
pass every case in `tests/fixtures/parse-cases.json`:

- `#admin`, "hashtag admin", "tagged admin" at the end, and "tag admin" at the end when that tag exists.
  After "hashtag"/"tagged"/"tag", the longest run of words matching a known tag wins ("client
  work" → `client-work`); otherwise one word. `#` followed by a digit, or not at the start of a word, is text.
- A time at the end (before or after the tags) is the box: "for 30 minutes", "25m", "for half an
  hour", "1h30". Number words up to fifty-nine. Outside 1–720 minutes, or nothing left for a title, it stays text.
- First letter upper case (not when the second letter is already upper case: "iPhone"), final full
  stop and spaces dropped. Only tags: the first tag is the title.

## Web JSON routes (session sign-in, `routes/web.php`, prefix `/data`, names `data.*`)

JSON shapes are the types in `resources/js/stint/types.ts`. Errors are 422 `{message, errors}`.

| Route                         | Body → answer                                                                                                                                                  |
| ----------------------------- | -------------------------------------------------------------------------------------------------------------------------------------------------------------- |
| `GET /data/state`             | → `StintState`                                                                                                                                                 |
| `POST /data/stints/start`     | rule 1 → 201 `{stint, stopped}` (200 for a repeat)                                                                                                             |
| `POST /data/stints/{id}/stop` | `{ended_at}` → `{stint}`                                                                                                                                       |
| `POST /data/stints`           | `{id, title, tags, started_at, ended_at, planned_minutes, source}` → 201 `{stint}`; also Undo. `ended_at: null` puts a running stint back, 409 if another runs |
| `PATCH /data/stints/{id}`     | `StintPatch` + `reopen_if_ended_at?` (rule 3) → `{stint}`                                                                                                      |
| `DELETE /data/stints/{id}`    | → 204                                                                                                                                                          |
| `GET /data/stints`            | `HistoryQuery` → `HistoryPage`, newest first, 100 a page, whole days never matter                                                                              |
| `PATCH /data/tags/{id}`       | `{name?, color?}` → `{tags}`                                                                                                                                   |
| `DELETE /data/tags/{id}`      | → `{tags}` (stints keep existing, without the tag)                                                                                                             |
| `PUT /data/timezone`          | `{timezone}` → 204                                                                                                                                             |

`StintState.earlier` is the last finished stint that started before today: just after midnight it's
the one that a new start took over from.

`StintState.today` has the newest 500 stints at most. An account has 300 tags at most: after that, new
tags are left out, the stint is saved without them, and the answer names them in `tags_left_out` so the
app can say it. `/data` takes 300 requests a minute per account;
after a 429 the app keeps its changes and sends them later. The export: ten a minute.

Every signed-in Inertia page also gets the state as the shared prop `stint`.
Pages: `/` (`Timer.vue`, name `home`), `/history` (`History.vue`, name `history.index`),
`/history/export` (CSV, name `history.export`), `/settings/*`.

## Widget API (Bearer token, `routes/api.php`)

For an iPhone or Mac Shortcuts widget, an Android HTTP button, or a script. Every answer has a
`message` fit to show or speak, so a Shortcut needs no logic. Plain text with `Accept: text/plain`.

| Route                                                    | What                                                                                                    |
| -------------------------------------------------------- | ------------------------------------------------------------------------------------------------------- |
| `POST /api/start` `{text}` (or the raw text as the body) | Parses the line, starts it. "Started Write report. Usually 35 min."                                     |
| `POST /api/stop`                                         | "Stopped Write report after 24 min." / "Nothing was running." (200)                                     |
| `POST /api/toggle`                                       | Stops what runs; otherwise restarts the last task                                                       |
| `GET /api/now`                                           | `{message, running, title, tags, color, started_at, elapsed_seconds, planned_minutes, typical_seconds}` |

60 requests a minute per token, and 1000 starts and stops a day per account. Tokens are made in Settings → Widgets, shown once, at most 10.
A new password removes them. The page and a new token ask for the password or a passkey first. A token ends
after six months without use: it's refused at once, and removed daily (`app:remove-unused-tokens`, needs the scheduler).

## Accounts

- Forms that ask for the current password (new address, new password, delete, "is it you?") share six tries a
  minute per account. New passwords through an emailed link: five a minute per IP address.
- The visitor's address is the one Cloudflare names (`VisitorAddressFromCloudflare`). Limits per address use
  `App\Support\ClientNetwork`, which counts an IPv6 /64 as one visitor.
- A link that doesn't work gets one answer, whatever the reason. Links end with the address they were sent to,
  and old ones are cleared daily (`auth:clear-resets`, needs the scheduler).
- Sign-ins and account changes go to `storage/logs/security-<date>.log` (`App\Auth\SecurityLog`), kept for 14 days:
  the time, what happened, the account's id and the IP address, and nothing else.
- The account's owner gets an email about a new password, about a new address (to the old one), and after 20
  failed sign-ins in an hour, once a day at most (`App\Auth\AccountMail`).
- With `SENTRY_LARAVEL_DSN` set, server errors go to Sentry: the kind of error, the place in the code, the page
  and the browser. `App\Support\SentryScrubber` takes out the rest. Without it nothing is sent.
- The app answers only on the hosts in `config/stint.php`, APP_URL's and localhost.
- The browser's history is encrypted; logging out or deleting the account starts a new one.

## Screens

**Timer, nothing running.** A calm screen. One large line to type in (focused on a computer, not on a
phone, where the keyboard would cover the page) and one large microphone button, the biggest
target on the phone, near the thumb. Enter or Start begins. While typing, matching known tasks
show underneath with what they usually take; picking one fills title and tags. Parsed tags and
box show as small removable chips. Below: up to 6 recent tasks, one tap restarts each. Then
today's stints as a line of coloured blocks across the day plus the total.

**Timer, running.** The whole page turns the stint's colour. Title, huge clock, "Usually 35 min" and
how far along that is, a big Stop. If there is a box: what's left, then how far over, said
plainly ("6 min over"). Next comes switching: a line to type in and the 3 (phone) or 4 tasks used
last, one tap each, in reach without scrolling on a phone. Typing or saying a new task switches too.
The rest is quiet, words without a button around them: "Started earlier?" (5, 10 or 15 minutes, or a
time that isn't still to come), the time box, "Notify me when time's up" (only with a box, until it's
answered), the mini window (desktop Chrome/Edge, Document Picture-in-Picture), discard. If another
stint ended exactly where this one began, "Started earlier?" moves that end back too, so no minute
counts twice. A stint that has run over 4 hours asks "Still going?" with "Yes" and "No, I stopped at…".

**Undo.** Starting by voice, switching, stopping ("Carry on"), discarding, deleting and moving a start
each show a message with a way back for 12 seconds. The next start or stop takes away the ones it
makes wrong; a discarded or deleted stint can still come back, and if something else runs by then it
comes back as stopped at the moment it was thrown away. Cmd/Ctrl+Z does the latest one, except in a
field with text of its own.

**Keys.** `/` goes to the line to type in, `V` talks, Cmd/Ctrl+Z undoes: said once, beside "Switch to
something else". While listening `V`, Space and Enter mean "done" and Escape cancels. After Stop the
line has the focus. The big buttons ignore a second tap in the 0.4 seconds after they change.

**Voice.** Tap the microphone (or press Space on the empty line, `V` elsewhere, or open `/?voice=1` from the app icon's shortcut), speak, see the words
live, and the timer starts by itself when you stop speaking, with Undo. It uses the
browser's own speech recognition (Chrome and Edge, Safari on Mac and iPhone); the settings page
says plainly that the browser may send the sound to its maker. Where it's missing, the button
isn't shown, and a hint points to the keyboard's own dictation key.

**History.** Two views of the same data. _Days_: grouped by day with the day's total and its line of
blocks, filter by tag, search, date range; tap a stint to edit, delete with Undo, add one by hand.
_How long things take_: each task with its usual time, range, number of goes and a small chart of
recent goes; tap for detail and "Start with a box of …".

**Offline.** With the app open and no connection, start and stop still work and are sent later,
in order. Opening it offline shows a short page saying it needs a connection.

## Design

Cool paper, blue-black ink, and one loud thing: the colour of the running stint. Bricolage Grotesque
(`font-display`) for titles and the clock, Instrument Sans for the rest. Colours only from
`toneStyle()` and the tokens in `app.css`; both themes work. The recurring shape is a block on a line (the
logo, the day line, the progress line), so use that instead of rings or gauges. Cards only
where something is a separate object; lists are plain rows. Touch targets at least 44 px, visible focus, all
text at least 4.5:1, works at 320 px wide and respects reduced motion.
