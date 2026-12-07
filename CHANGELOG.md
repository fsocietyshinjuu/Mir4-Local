# Changelog

All notable changes to Mir4Local. The newest version is first.

## 1.2.0 — 2026-12-06

- Clicking a summon badge name (or its thumbnail) in **Crafting** now opens a modal with the full badge image.
- Event schedules can now use a limited-time window such as `Wed 22:00–23:00`; the countdown shows **Live now** with the end time while the window is open, and windows crossing midnight roll over correctly.
- The Admin app now edits and validates limited-time windows, shows them in tables and the dashboard, and previews badge images in-app instead of opening the raw URL.
- Badge image modals are now sized to the badge image and titled with the summon badge name.
- Public Home now starts showing World Bosses and Events 10 minutes before they occur, then keeps them visible while live.
- World Boss and Events tabs now show a single current or next occurrence with a Missions-style countdown instead of every schedule line.
- Badge uploads now keep the original PNG, JPEG or WebP resolution instead of shrinking to 256×256 WebP, so badge images stay sharp.
- Public Home removes the character card and adds a top-right profile menu for switching characters and viewing character info.
- Added smoother hover, row, dialog and popup transitions across the public app and Admin.
- Added a **Curated Guides** library with original in-app articles in all 12 languages — no external guide links.
- Added a **Community** view showing official top-10 power rankings, Hidden Valley Capture, Bicheon Castle Siege and Sabuk Clash results from a published snapshot.
- Community results are now split into tabs with live search plus server, region and gateway filters, result counts and keyboard-friendly tab navigation.
- Community list contents now scroll inside the panel instead of trapping the page; only the Sabuk Clash list card shows a panel title.
- World Boss and Events now list live entries first, then the soonest upcoming occurrence, with unscheduled entries last.
- World Boss now lets you add a personal schedule (location, day and time — no boss name needed) saved per character, with edit/delete actions and reminders that follow the existing reminder settings.
- Added **Announcements** to Admin: write a title and message, translate it into the other 11 languages, toggle public visibility and publish alongside the rest of the data.
- The public app now shows active announcements in a modal once per announcement, with a translated title, dismiss button and multi-announcement list.
- Public Home now has quick links to Guides, Community, your personal World Boss schedule and active announcements, and personal schedules appear in **Coming up** while live or starting soon.
- The Admin dashboard now shows announcements, guides, a community-results summary and live limited-time window coverage, counts every content section, links straight to announcement editing and includes announcements in publish previews, backups and rollback counts.
- Fixed a first-load refresh case where a cached 304 response could skip applying the published data and announcements.

## 1.1.0

### Added

- **World Boss, Events, Crafting and Mystery tabs** with translated boss, map, area and location names, schedules, countdowns, summon badges, scroll lists and tutorial links.
- **Home dashboard** now shows upcoming world bosses and events and a weekly completion message instead of falling back to unfavorite bosses.
- **Per-field translations** for published boss, mission, map, area and location names in all 12 languages.
- **Admin CRUD** for every new section, with schedule editors, multiple event areas, multiple Mystery scrolls, per-field translation editors and auto-translate.
- **Badge image uploads** in Admin → Crafting: images are resized to at most 256×256 WebP, published to `data/assets/badges/` and deleted when replaced or removed.
- **Publish previews**, validation, automatic backups of the last 10 published versions and one-click rollback.
- **Data load status** in the public app: validated data, ETag rechecks, retries, a Retry button, cached/bundled fallback and a visible status message.
- **Reminder reliability**: deduplication across restarts, resync when the tab becomes active and an in-app toast fallback when notifications are blocked.
- **Landing page** now highlights the new World Boss, Events, Crafting, Mystery and reliability features in all 12 languages.

### Changed

- Updated the README, CHANGELOG and RELEASE_NOTES for the new feature set.
- GitHub Pages deployment now builds the site in a separate job from the deploy step.

### Fixed

- `24:00` spawn countdowns landing on the previous day.
- GitHub Pages deployment failing with "Fetching artifact metadata failed" and "No artifacts named github-pages were found": added the `actions: read` permission, an explicit `github-pages` artifact name and disabled in-progress cancellation.

## 1.0.0

First release.

- Live boss spawn countdowns with spawning-soon and spawned highlights.
- Home dashboard.
- Toast and sound reminders, with tray mode.
- Characters with their own favorites and progress.
- Dropdown filters, search, favorites, hide done.
- Random-spawn and respawn-after-kill bosses.
- 12 languages, light and dark themes.
- Desktop app (Windows, macOS, Linux) with automatic updates, and a web app.
- Private admin app for publishing mission data.
