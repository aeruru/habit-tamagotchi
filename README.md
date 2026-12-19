# Habit Tamagotchi

A local-first habit tracker with an animated piglet, editable history, and optional Google Sheets sync. The v1 requirements live in [the design spec](design/habit-pet-design-spec.md).

## Generate a sprite sheet for another pet

Put the transparent PNG in `src/pet-display/web/assets/pet/`. The renderer uses a 3,136 × 960 px sheet with seven columns and three rows. Each cell is 448 × 320 px. The body center and ground contact point are at x = 216 and y = 310 within each cell.

> Create an original cozy storybook pet sprite sheet for **[animal]**, facing right in a consistent three-quarter view. Use a transparent 3,136 × 960 px canvas with seven columns and three rows of 448 × 320 px cells. Keep the same proportions, lighting, and scale across frames. In each cell, center the body at x = 216 and align feet or the sleeping body to y = 310. Leave padding around the silhouette. Keep scenery, text, grid lines, and watermarks out of the sheet.
>
> Row 1, left to right, contains seven standing moods from 1 (very tired) through 7 (excited). Row 2 contains blink, yawn, chew, and sleep in that order, followed by three empty transparent cells. Row 3 contains six evenly spaced frames of a loopable walking cycle, followed by one empty transparent cell. Use the same ground contact point in every frame.

If the generator produces an uneven grid, align the frames to the cell boundaries and anchor before adding the PNG. Register a new pet and its display scale in `src/pet-display/web/scene.js` when integrating it into the app.

Generate a second transparent PNG for the pet’s optional activity animations. Register its filename, scale, and alignment alongside the main sprite sheet.

> Using the same pet as the character reference, create a square transparent sprite sheet with four columns and four rows. Keep the pet facing right at the same scale and position in each cell. Use a relaxed, neutral face so these actions fit any mood. Leave clear space between frames. Keep text, grid lines, and scenery out of the sheet.
>
> Row 1 shows a sniff cycle with a standing pose, lowered nose, sniff, and raised head. Row 2 shows a hop with a crouch, takeoff, airborne apex, and landing. Row 3 shows a wake-up stretch with sleep, eyes opening, front paws stretching, and standing. Row 4 shows a puddle splash with approach, hop, landing with droplets, and settling ripples. The puddle and the hop’s shadow stay at a fixed ground position so the pet’s height reads clearly.

## Run locally

Use Node.js 22 or later. There are no package dependencies.

```sh
npm start
npm test
```

Open [localhost:43183](http://localhost:43183) and connect Google to see and log check-ins. To try the app with sample entries, choose **Load test data** in the footer. Edits in test mode are temporary and never sync. Use **History** to edit or remove a check-in, **Trends** to view charts or backfill, and **Settings** to configure habits and pet effects.

Under **Settings → Habits**, edit a starter habit or add your own. Every habit has a name, emoji, daily or weekly goal, and a Count, Clock time, or Number check-in. Count entries add their entered number of occurrences. Clock-time and number entries each count once. Clock-time habits can require a check-in by a goal time and set a later almost-goal time. Numbers range from 0 to 10,000 and allow up to two decimal places (for example, 7.55 or 120). Choose **No goal** under **Goal based on** to record check-ins without awarding progress or treats. Changing the schedule regroups past check-ins, and changing the input type applies to new check-ins. Notes can be up to 500 characters.

## Enable Google Sheets

1. In Google Cloud, enable the Google Drive and Google Sheets APIs and configure the OAuth consent screen. Add test accounts if the app is in testing.
2. Create a Web application OAuth client. Add `http://localhost:43183` and any HTTPS hosting origin to its authorized JavaScript origins.
3. Put the public client ID in the `google-client-id` meta tag in `index.html`, or enter it in **Connect Google**. The app uses Google Identity Services in the browser and requires no client secret.
4. Connect your account. Choose a habit profile in the footer, or use **New profile** to create a spreadsheet such as `habit-tamagotchi-aerry-2611`. Profile names accept letters, numbers, and hyphens. The existing **Habit Tamagotchi** spreadsheet appears as **Original** and keeps its check-ins. Each profile has a separate habit history, and the browser remembers your selection for each Google account.
5. Use **Open spreadsheet** in the footer to view the active profile's data. The current tab can reuse its short-lived Google token after reload. Reconnect when the token expires or when starting a new browser session.

If sync pauses with HTTP 403, check the operation and Google reason shown in the footer. For `SERVICE_DISABLED` or `accessNotConfigured`, enable the named API in the same Google Cloud project as the OAuth client, then choose **Sync now**. For `ACCESS_TOKEN_SCOPE_INSUFFICIENT` or `insufficientPermissions`, disconnect, reconnect, and grant the requested permissions.

App operations are stored locally and synced to Google's private app-data folder. Set **Category** to **Health**, **Work**, or **Family** in the habit editor. Sync puts check-ins in the corresponding **Health habits**, **Work habits**, or **Family habits** tab in the same spreadsheet, alongside shared **Habits**, **Habit settings**, and **Pet settings** tabs. Existing habits default to Health, and an existing **Habit records** tab is renamed **Health habits** on the next sync. Place your own charts and analysis on a separate tab. App retries reuse record and operation IDs. The client serializes sync in a browser where Web Locks are available. Simultaneous first-time spreadsheet creation from separate devices can race. A later sync selects a single tagged spreadsheet consistently.

Link to Google cloud hub for project: https://console.cloud.google.com/auth/audience?project=habit-tamagotchi

## Defaults

- Weeks start Monday. Bedtime defaults to one check-in by 11:00 p.m. per day, with 11:30 p.m. as the almost-goal time. Sleep defaults to one entry in hours per day. Saved times and durations retain their original units in History.
- Exercise defaults to three occurrences a week, walks to two occurrences a day, and hunger to one number check-in a day. The recorded hunger number does not affect whether the goal is met.
- Walks award one randomly selected treat per achieved daily goal by default. History changes recalculate progress without playing rewards.
- Weather, mood, and hut each use levels 1–7. The scene uses original provisional Canvas artwork with a ramen preview and reusable placement anchors.
