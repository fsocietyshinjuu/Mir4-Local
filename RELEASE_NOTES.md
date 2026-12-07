# Mir4Local v1.2.0

Guides, community results, announcements and personal boss schedules — plus sharper schedules and a cleaner Home.

## ✨ Highlights

- **🧭 Curated Guides** — original in-app articles about server time, boss schedules, event windows, crafting and reminders. Written for MIR4 players and available in all 12 languages, with search and category filters.
- **🏆 Community Results** — official Top 10 power rankings, Hidden Valley Capture, Bicheon Castle Siege and Sabuk Clash results in one place, with tabs, live search and server, region and gateway filters.
- **📣 Announcements** — the admin app can write a title and message, translate it into the other 11 languages, preview it, toggle visibility and publish it with the rest of the data. The public app shows active announcements in a translated modal once per announcement.
- **🗓️ Your own World Boss schedule** — add a personal location, day and time for each character, with edit and delete actions. Personal schedules appear next to published bosses and use the same reminder settings.
- **🎪 Limited-time event windows** — schedules can include an end time such as `Wed 21:30–22:30`. While the window is open the countdown shows **Live now** with the end time, and windows crossing midnight roll over correctly.
- **🏠 A cleaner Home** — the character card is replaced by a top-right profile menu. Home starts showing bosses and events 10 minutes before they occur and keeps them visible while live, and a quick-links row opens Guides, Community, your personal boss schedule and active announcements.
- **🐉 One current or next occurrence** — World Boss and Events show a single live or upcoming entry with a Missions-style countdown, sorted live first, then soonest, with unscheduled entries last.

## 🛠️ Admin and polish

- The admin app edits and validates limited-time windows, shows them in tables and on the dashboard, and previews badge images in-app.
- The dashboard now covers announcements, guides, community results and live limited-time window coverage, notes that personal boss schedules stay local, links straight to announcement editing, and includes announcements in publish previews, backups and rollback counts.
- Badge images are uploaded at their original PNG, JPEG or WebP resolution, and badge previews open in a modal sized to the image.
- Community results scroll inside their panel instead of trapping the page, and only the Sabuk Clash list card keeps a panel title.
- Smoother hover, row, dialog and popup transitions across the public app and Admin.

## 🐞 Fixes

- A cached first-load refresh could skip applying published data and announcements; it now applies them when the content differs.
- World Boss and Events now order live entries first, then the soonest upcoming occurrence, with unscheduled entries last.

## ⬆️ Upgrading from v1.1.0

Install the new version normally over the old one. Your characters, favorites, progress, settings and any personal boss schedules are kept. New content is downloaded from GitHub, so there is nothing else to configure.

## 📌 Good to know

- **Personal boss schedules stay on your device.** They are stored per character and are never published or sent anywhere.
- **Announcements are published content.** They appear in a modal the next time the app opens; dismissing one remembers it for that announcement.
- **Community results come from a published snapshot**, so they update with the rest of the site data.
- **Guides work offline** because the articles ship with the app in all 12 languages.
- **After a publish, data can take about 5 minutes to appear** because of GitHub's CDN cache. The app checks every 15 minutes; click **Refresh** in Settings to check sooner.
- Toasts do not appear over games in exclusive fullscreen. Use windowed or borderless fullscreen.
- The app must be running for reminders to work. It can stay minimized or live in the tray.
- On Windows, SmartScreen may warn the first time because the app is not code-signed: choose **More info → Run anyway**.

## ⬇️ Downloads

| Platform | File |
|---|---|
| Windows | Installer (`.exe`) |
| macOS | Disk image (`.dmg`) |
| Linux | `.AppImage` |
| Browser | [Open the web app](https://fsocietyshinjuu.github.io/Mir4-Local/app/) |

Installed copies update themselves from here on. See the [changelog](CHANGELOG.md) for the full list of changes.
