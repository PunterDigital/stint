# Stint

Say it, start it. Stint is a timer for people who lose track of time: say or type what you are
doing and the clock runs. The history then shows how long things really take you, so the next
guess is a better one.

- **One action to start.** Tap the microphone and say "write report hashtag deep for 30 minutes",
  or type it and press Enter. Starting something else stops what was running.
- **Hard to forget.** The whole screen turns the colour of what is running, and the clock can
  float above your other windows.
- **Learns your pace.** Every task shows what it usually takes while you type it.
- **Tags** with a colour each, a history you can search, filter, correct and export as CSV.
- **Works on a phone and a computer** as an installable web app. Start and stop keep working
  when the connection drops, and are sent later.

| Ready to start                                                                                                                                                                              | Running                                                                                                                                                                               | How long things take                                                                                                                                   |
| ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------- | ------------------------------------------------------------------------------------------------------------------------------------------------------ |
| ![The timer page with one line to type in, a microphone button, recent tasks and today as a line of blocks](https://raw.githubusercontent.com/PunterDigital/stint/pr-assets/6361/timer.png) | ![The page in the colour of the running task, with a large clock and the time left in the time box](https://raw.githubusercontent.com/PunterDigital/stint/pr-assets/6361/running.png) | ![Each task with its usual time and small bars for its recent goes](https://raw.githubusercontent.com/PunterDigital/stint/pr-assets/6361/how-long.png) |

## Voice

Dictation uses the browser's own speech recognition: Chrome, Edge, Safari and recent Firefox on a
computer, Chrome on Android, Safari on iPhone. The browser may send the sound to its maker to turn
it into words. Stint only receives the words. Where a browser can't do it, the button isn't shown
and the keyboard's own microphone key does the job.

## Widgets

A web app can't add its own widget to an iPhone or Android Home Screen. Settings → Widgets
explains, step by step, what does work:

- **iPhone and Mac:** a Shortcut that listens, starts the timer and shows a notification. It
  can be a Home Screen widget, the Action button or a menu bar item.
- **Android:** install Stint, touch and hold its icon, "Start by voice".
- **Windows:** install Stint, pin it to the taskbar, keep the mini window open.

Shortcuts and scripts use a small API with a token from that page:

```bash
curl -X POST https://your-stint.example/api/start \
  -H "Authorization: Bearer YOUR-TOKEN" \
  -H "Content-Type: application/json" \
  -d '{"text": "write report #deep 30m"}'
# {"message": "Started Write report, 30 min planned. Usually 58 min.", ...}
```

`POST /api/stop`, `POST /api/toggle` (stop, or start the last task again) and `GET /api/now` work the
same way. Add `Accept: text/plain` to get only the message.

## Run it yourself

You need PHP 8.4, Composer and Node 24. The default database is an SQLite file.

```bash
composer install
npm ci
cp .env.example .env && php artisan key:generate
touch database/database.sqlite && php artisan migrate
npm run build
composer run dev        # the app and Vite, at http://localhost:8000
```

Open it and create your account. Sign-up closes by itself once the first account exists;
`REGISTRATION_OPEN=true` keeps it open, and `php artisan app:create-user` makes an account by hand. On a public
server, make your account with that command **before** the address goes live: until then, the
first visitor can take it. The microphone and installing the app only work over https or on
localhost.

To look around with six weeks of made-up history: `php artisan db:seed --class=DemoSeeder`, then log
in as `demo@example.com` with the password `password`.

## Checks

The same ones CI runs:

```bash
vendor/bin/pint --test
vendor/bin/phpstan analyse --memory-limit=1G
npm run build
npm run check
npm run types:check
npm run test:js
php artisan test
npm run test:e2e        # Playwright, on a throwaway SQLite file
```

[docs/SPEC.md](docs/SPEC.md) describes every rule the app follows.

## Licence

MIT, see [LICENSE](LICENSE). The fonts (Bricolage Grotesque and Instrument Sans) are under the SIL
Open Font License, in `resources/fonts`.
