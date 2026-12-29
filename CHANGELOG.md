# Changelog

This is the changelog for ranger-ims-go/ranger-ims-server. This is intended to summarize changes over time. It's
probably too verbose for consumption by general users of IMS, but it might be useful for anyone
trying to follow along with IMS's progression as a system.

This file must use the [Common Changelog format](https://common-changelog.org/), with the variation
that we use months rather than version numbers. We don't include dependency version upgrades in the
changelog, as those would pollute this too much.

<!--
Each month below should look like the following, using the same ordering for the four categories:
## YYYY-MM
### Changed
### Added
### Removed
### Fixed

This page accounts for changes up until:
https://github.com/burningmantech/ranger-ims-go/commit/7c30d6a
-->

## 2026-12

### Changed

- Moved "Mark as Junk" from a red button at the top of the Incident, Field Report, and Visit pages into a "⋯" menu beside the page heading. https://github.com/burningmantech/ranger-ims-go/commit/6e08fab
- Sped up the event-wide Incidents, Field Reports, and Visits lists, which no longer fetch every report entry in the event, and use much less memory. This also fixes a query for summaries that could take many seconds on a large event. https://github.com/burningmantech/ranger-ims-go/commit/e602060 https://github.com/burningmantech/ranger-ims-go/commit/0401af5
- For local development, `make compose/live` now runs the IMS server directly on the host, with only its seeded databases in Docker Compose. It reads its settings from `.env.dev` alone, and on Linux it uses a rootless Docker daemon if one is running. https://github.com/burningmantech/ranger-ims-go/commit/b17adba https://github.com/burningmantech/ranger-ims-go/commit/9c2925a

### Added

- Text in the report entry box when a file is attached now becomes part of the file's report entry, e.g. to describe a photo. https://github.com/burningmantech/ranger-ims-go/commit/6d8e9cd
- Added an "Include attachments when printing" checkbox to the Incident, Field Report, and Visit pages, which prints images and text files after the record, and lists other attachments by name. https://github.com/burningmantech/ranger-ims-go/commit/7b1b2df

### Removed

- Removed the quickstart Docker Compose stack (`make compose/quickstart`). To try the IMS-native directory, use `make compose/live` with `IMS_DIRECTORY=ims` instead.
- Removed the days filter from the Incidents page, as no one seemed to use it. https://github.com/burningmantech/ranger-ims-go/commit/c1cbd20

### Fixed

- Attaching a Visit or Field Report to an Incident, or detaching one, now requires write access to Incidents. Previously, being able to write the Visit or Field Report was enough. https://github.com/burningmantech/ranger-ims-go/commit/ac79ed0
- Fixed the arrival time being overwritten with the current time when it was the first thing set on a new Visit. https://github.com/burningmantech/ranger-ims-go/commit/03c0a04
- Typing an unparseable date into a date-time picker now shows an error and keeps the saved value, rather than clearing it. https://github.com/burningmantech/ranger-ims-go/commit/03c0a04
- Fixed a double-click on the Field Report page's "create incident" button creating two Incidents. https://github.com/burningmantech/ranger-ims-go/commit/03c0a04
- Fixed the admin Places page holding on to the previous event's places when a newly selected event's places failed to load, from where they could be saved to the wrong event. https://github.com/burningmantech/ranger-ims-go/commit/03c0a04
- Kept the on-duty dialog's buttons in view when its list of Rangers is long. https://github.com/burningmantech/ranger-ims-go/commit/1e52992

## 2026-11

### Changed

- The Incident and Visit pages' Clubhouse links now go to the Clubhouse server for IMS's deployment (training, staging, or production), like the login page's password reset link. https://github.com/burningmantech/ranger-ims-go/commit/1516b6f
- Report entry timestamps are now shorter, like "Sun, Aug 16 @ 21:38", with the year only when it isn't the current one. The full date is in the timestamp's tooltip. https://github.com/burningmantech/ranger-ims-go/commit/7f5d341
- Date-time pickers now show and accept the same format as report entry timestamps, preceded by the day's name if it has one. https://github.com/burningmantech/ranger-ims-go/commit/6228fb8
- Junk records on the list pages are now counted in the table's info line ("including N junk"), with a link to show only the junk records. While they're shown, a notice above the table offers a way back. The junk badge is now red. https://github.com/burningmantech/ranger-ims-go/commit/cc70e7d https://github.com/burningmantech/ranger-ims-go/commit/978586f
- Switched IMS's database connections to the `READ COMMITTED` transaction isolation level, avoiding deadlocks between concurrent transactions that delete and insert rows on different events. https://github.com/burningmantech/ranger-ims-go/commit/4a35b7c
- Replaced a few third-party Go libraries (for the command line, `.env` files, and Server-Sent Events) with small in-repo packages. The `healthcheck` command's flag is now `--server-url`, though `--server_url` still works. https://github.com/burningmantech/ranger-ims-go/commit/5e4053f https://github.com/burningmantech/ranger-ims-go/commit/836ba39 https://github.com/burningmantech/ranger-ims-go/commit/4b27358 https://github.com/burningmantech/ranger-ims-go/commit/35cab9b

### Added

- Added names for particular days of an event (e.g. "Man Burn"), set on the new admin Day Names page. A day's name is shown before the timestamps of report entries written that day, in date tooltips and pickers, and in place of the date in the list tables. https://github.com/burningmantech/ranger-ims-go/commit/755f36c https://github.com/burningmantech/ranger-ims-go/commit/7f5d341 https://github.com/burningmantech/ranger-ims-go/commit/bffdda2
- Added an "on-duty" dialog to the Incident page for adding Rangers to an Incident, listing who's on duty in the Clubhouse now (or at a chosen time), sorted by position, with pod-mates (including mentor and child pods) grouped together. It links to Cruise Direction for that time. https://github.com/burningmantech/ranger-ims-go/commit/ec00da7 https://github.com/burningmantech/ranger-ims-go/commit/9180554 https://github.com/burningmantech/ranger-ims-go/commit/d11ab3b https://github.com/burningmantech/ranger-ims-go/commit/1100993 https://github.com/burningmantech/ranger-ims-go/commit/ee37b21 https://github.com/burningmantech/ranger-ims-go/commit/1516b6f
- Added `IMS_DMS_TIME_ZONE` (default `America/Phoenix`), the time zone of the Clubhouse database's zoneless datetimes, so on-duty lookups no longer depend on the database's own clock. https://github.com/burningmantech/ranger-ims-go/commit/203974c
- Incidents now show the Rangers on their attached, non-junk Visits, in the Incidents list and read-only on the Incident page, and Incident search matches those Rangers' handles. https://github.com/burningmantech/ranger-ims-go/commit/a02c0b5
- Added admin-only pprof profiling endpoints, linked from the admin debug page, which `IMS_DISABLE_PPROF` turns off. https://github.com/burningmantech/ranger-ims-go/commit/b59e6f9
- Added the server's AWS ECS task metadata to the admin debug page. https://github.com/burningmantech/ranger-ims-go/commit/3534653

### Fixed

- Rejected Incident, Field Report, and Visit text that's too long for its database column with a clear error, rather than a server error, and capped those inputs' lengths in the web UI. Text is now cut to length by characters, not bytes, so a cut can't split a multibyte character. https://github.com/burningmantech/ranger-ims-go/commit/1964dc7 https://github.com/burningmantech/ranger-ims-go/commit/bd55bea
- Fixed an Incident location whose name matched some other option on the page (a state, Ranger handle, or Incident Type) being dropped. https://github.com/burningmantech/ranger-ims-go/commit/1964dc7
- Fixed a Reporter being locked out of a Field Report they created with no summary or text, since it had no author. Such a Field Report now gets a "Created Field Report" entry. https://github.com/burningmantech/ranger-ims-go/commit/1964dc7
- Made replacing an event's Places, and editing a person in the IMS directory, all-or-nothing, so a failure partway leaves the old data intact. https://github.com/burningmantech/ranger-ims-go/commit/1964dc7 https://github.com/burningmantech/ranger-ims-go/commit/bd55bea
- Fixed Visit pages missing updates made while their live-update connection was down. https://github.com/burningmantech/ranger-ims-go/commit/1964dc7
- Attaching a file to a nonexistent Incident or Visit is now a 404, checked before the file is stored, and a file whose name isn't valid UTF-8 can now be attached. https://github.com/burningmantech/ranger-ims-go/commit/bd55bea
- Places must now have a JSON object (or null) for their external data, and an event's Places list no longer fails over a stored row that has something else. https://github.com/burningmantech/ranger-ims-go/commit/bd55bea
- Fixed creating an Incident from a Field Report not adding the Field Report's author as a Ranger on the new Incident. https://github.com/burningmantech/ranger-ims-go/commit/58978bf
- The `onduty:` event access rules offered on the admin Events page now include positions available to all Rangers, and those rules now match Rangers on duty in them. https://github.com/burningmantech/ranger-ims-go/commit/cf5a203
- Fixed local attachment files being left open after they were served. https://github.com/burningmantech/ranger-ims-go/commit/8708b47
- Removing a Ranger who isn't on an Incident's or Visit's roster no longer records a report entry, and a failed removal in the web UI now shows an error. https://github.com/burningmantech/ranger-ims-go/commit/bd55bea

## 2026-10

### Changed

- Every date and time in the web UI is now shown and edited in IMS's time zone, set by the new `IMS_TIME_ZONE` (default `America/Los_Angeles`), rather than the time zone of each viewer's device. System entries recording a changed start, arrival, or departure time use that zone too, instead of UTC. https://github.com/burningmantech/ranger-ims-go/commit/67fc7da
- Replaced the top bar's color scheme dropdown with a single button that toggles between the light and dark themes, and dropped the Auto option from the color scheme controls. IMS follows the device's light/dark setting until an explicit Light or Dark choice is made. https://github.com/burningmantech/ranger-ims-go/commit/420a98b
- Stopped sending report entries in the event-wide Incidents, Field Reports, and Visits lists, so that reading a record's contents takes a request for that one record, which the Action Log records. The lists are also much smaller by the end of an event. The Incidents and Field Reports pages' searches now run on the server, with the same syntax as before. https://github.com/burningmantech/ranger-ims-go/commit/0cb5236
- Made the "Go to…" box available on every page, not just event pages, with a picker for which event to go to. Leaving the number empty goes to that event's list instead. The box was also restyled. https://github.com/burningmantech/ranger-ims-go/commit/da38787 https://github.com/burningmantech/ranger-ims-go/commit/a0a3f97 https://github.com/burningmantech/ranger-ims-go/commit/ba57908
- Replaced Bootstrap's JavaScript with native popovers for dropdowns and `<details>` elements for accordions, so `bootstrap.bundle.min.js` is no longer loaded. https://github.com/burningmantech/ranger-ims-go/commit/4861ea1
- Added a strict Content-Security-Policy to IMS's web pages, which run scripts only from IMS's own files. Templates no longer carry inline event handlers. https://github.com/burningmantech/ranger-ims-go/commit/ccd2a2b
- Replaced `IMS_DMS_HOSTNAME` (a `host:port` string) with separate `IMS_DMS_HOST_NAME` and `IMS_DMS_HOST_PORT` settings, consistent with the IMS database's settings. https://github.com/burningmantech/ranger-ims-go/commit/a09f2d4
- Capped search queries, both on the Search page and the list pages, at 256 characters. https://github.com/burningmantech/ranger-ims-go/commit/d03b36f
- Reduced database lock contention and deadlocks under concurrent edits: the active event moved out of the `EVENT` table, Ranger roster tables are now keyed by event, number, and handle, roster writes lock the parent record first, striking a report entry updates a single row, and the list queries got lighter. Event deletion and setting the active event now retry on conflicts. https://github.com/burningmantech/ranger-ims-go/commit/4d9449a https://github.com/burningmantech/ranger-ims-go/commit/deda08e https://github.com/burningmantech/ranger-ims-go/commit/9f96c82 https://github.com/burningmantech/ranger-ims-go/commit/943dc27 https://github.com/burningmantech/ranger-ims-go/commit/c457884 https://github.com/burningmantech/ranger-ims-go/commit/0b47ced https://github.com/burningmantech/ranger-ims-go/commit/7b1a1b3
- Raised the long-lived `Cache-Control` max age for static files from 2 hours to 8. https://github.com/burningmantech/ranger-ims-go/commit/7e34672
- IMS now requires TLS for its connections to the IMS and Clubhouse databases, though it doesn't verify the server's certificate. https://github.com/burningmantech/ranger-ims-go/commit/d2e2b77 https://github.com/burningmantech/ranger-ims-go/commit/71b66d1
- The admin Debug page shows the server's start time in IMS's time zone, and its uptime to the second. https://github.com/burningmantech/ranger-ims-go/commit/01e4a7d

### Added

- Added the ability to mark one event as active, from the Admin Events page's Edit Event dialog. The home page links to the active event, rather than to a hardcoded year. https://github.com/burningmantech/ranger-ims-go/commit/f23dd15
- Added Event and type filter menus to the Search page, which is now called "Search Everywhere". https://github.com/burningmantech/ranger-ims-go/pull/850
- Added support for MariaDB 13.0, while remaining compatible with 10.5. https://github.com/burningmantech/ranger-ims-go/commit/1ec0b21
- Started showing the database schema version on the admin Debug page. https://github.com/burningmantech/ranger-ims-go/commit/c2b2bc1
- Added a way to mark an Incident, Field Report, or Visit as junk, for one created by mistake or duplicating another. A junk record is kept, but the list pages hide it unless asked to show it, search leaves it out unless "Include junk" is checked, and it isn't offered for attaching to an Incident. A banner on its page says it's junk, with a button to undo that. Either change is logged in the record's history. https://github.com/burningmantech/ranger-ims-go/commit/4ab6087 https://github.com/burningmantech/ranger-ims-go/commit/fd339dc
- Added connection and server details for the IMS and Clubhouse databases to the admin Debug page, along with a way to list every variable and status value each database server reports. https://github.com/burningmantech/ranger-ims-go/commit/d2dc547

### Removed

- Removed the "Junk" Incident Type. Schema 48 marks every Incident that had it as junk instead. https://github.com/burningmantech/ranger-ims-go/commit/4ab6087

### Fixed

- Fixed dates in list tables wrapping onto a third line. https://github.com/burningmantech/ranger-ims-go/commit/851b892

## 2026-09

### Changed

- Switched the web client's authentication from an `Authorization` header to an `HttpOnly`, `SameSite=Strict` cookie, so the browser's JavaScript never sees the access token. Cross-origin requests that would carry the cookie are refused, and a token is also rejected once its user has been deactivated, deleted, or renamed in the directory. Non-browser clients can still request the token in the response body and send it as a Bearer token. https://github.com/burningmantech/ranger-ims-go/pull/812
- Started serving attachment previews and downloads as plain URLs that the browser handles itself, rather than fetching each file into a JavaScript Blob first. https://github.com/burningmantech/ranger-ims-go/pull/812
- Started reading a user's positions, teams, and on-site/on-duty status from the server's cached directory data rather than from their JWT. Tokens are smaller, and a change to someone's position or team membership now takes effect in IMS without them logging in again. https://github.com/burningmantech/ranger-ims-go/commit/5d59a7c
- Changed `IMS_TOKEN_LIFETIME` from a number of seconds to a duration string (e.g. `"8h"` or `"604800s"`), consistent with the other duration settings. A bare number is no longer accepted. https://github.com/burningmantech/ranger-ims-go/commit/2a1ee13
- Replaced the browser's built-in alert and confirm popups, and the Bootstrap modals, with native `<dialog>` elements styled to match the rest of IMS. https://github.com/burningmantech/ranger-ims-go/commit/eb8494a https://github.com/burningmantech/ranger-ims-go/commit/25b2602
- Started showing keyboard shortcuts as keycaps, on the Help page and in each page's shortcut list. On a Mac, `⌘`+`Enter` now adds an entry, as `Ctrl`+`Enter` does elsewhere. https://github.com/burningmantech/ranger-ims-go/commit/efd4346
- Made the Incident page load its data concurrently, as it was always meant to, rather than one request after another. https://github.com/burningmantech/ranger-ims-go/commit/e441841
- Set the Clubhouse database's connection pool to 20 connections by default, matching the IMS database's. https://github.com/burningmantech/ranger-ims-go/commit/3f58a0c

### Added

- Added `IMS_LONG_TOKEN_USERS` and `IMS_LONG_TOKEN_LIFETIME`, which give the listed handles a longer login than `IMS_TOKEN_LIFETIME`, so that an account signed into an event dashboard can stay logged in for the whole event. https://github.com/burningmantech/ranger-ims-go/commit/4a19bd7
- Added a help dialog, opened with `?`, to every page, listing that page's keyboard shortcuts. https://github.com/burningmantech/ranger-ims-go/commit/148745b
- Made the Incidents page's Type filter menu searchable: typing narrows the list of types, and "Select/Deselect Matching" toggles just those. https://github.com/burningmantech/ranger-ims-go/commit/c377373
- Added an "On Hold" filter option to the Incidents page, which can also be picked as the default on the Settings page. https://github.com/burningmantech/ranger-ims-go/commit/fe6206b
- Made URLs in report entries clickable. IMS pages now send `Referrer-Policy: same-origin`, so following such a link doesn't leak IMS paths to the other site. https://github.com/burningmantech/ranger-ims-go/commit/21c0d18
- Started recording the mutation itself in the Action Log, as the API JSON the requestor sent, and showing it in an expandable row on the Action Logs admin page. Logins and attachment uploads are recorded without their bodies, as are bulk Places updates; passwords are redacted and an oversized body is truncated. The page also gained a filter on the page the request came from. https://github.com/burningmantech/ranger-ims-go/pull/826
- Added a "Go to…" box, opened with `Ctrl`+`K` (`⌘`+`K` on a Mac) from any event page, even while typing in a field, for going straight to an Incident, Field Report, or Sanctuary Visit by number. It previews the record's summary before you go, and `Ctrl`+`Enter` or a `Ctrl`-click on "Go" opens it in a new tab. https://github.com/burningmantech/ranger-ims-go/commit/ea344d0 https://github.com/burningmantech/ranger-ims-go/commit/f9a4bf3 https://github.com/burningmantech/ranger-ims-go/commit/d44764f

### Removed

- Removed refresh tokens. The web client now gets a single token that lasts `IMS_TOKEN_LIFETIME` (8 hours by default) from login, after which the user logs in again. `IMS_ACCESS_TOKEN_LIFETIME` is gone. https://github.com/burningmantech/ranger-ims-go/pull/812
- Removed jQuery, by upgrading to DataTables 3. https://github.com/burningmantech/ranger-ims-go/commit/13c184c
- Removed the multi-search popup (the `m` shortcut) from the list pages. The magnifying glass beside their search boxes now links to the Search page, which searches across every event. https://github.com/burningmantech/ranger-ims-go/commit/ea344d0

### Fixed

- Improved the error message for a user whose stored password still uses the old SHA-1 format. https://github.com/burningmantech/ranger-ims-go/commit/6dc9e89
- Improved the error message shown when a user's session has ended. https://github.com/burningmantech/ranger-ims-go/commit/c7467c5
- Fixed single-key shortcuts being ignored while focus was on a link or other non-text element. They're now blocked only in fields that take typed characters. https://github.com/burningmantech/ranger-ims-go/commit/e3f51dd
- Fixed seeding the docker-compose dev stack on macOS, where MariaDB's case-insensitive table name handling left the `INCIDENT__RANGER` table unreachable after its index was created. https://github.com/burningmantech/ranger-ims-go/commit/6f163fe
- Fixed the Field Report page not refreshing when someone else edited the Field Report. https://github.com/burningmantech/ranger-ims-go/commit/1681118
- Fixed the Incident page showing an error when an attached Field Report or Visit was one the user isn't allowed to read, and a lack of access to Visits clearing the Incident page's Field Report list instead. https://github.com/burningmantech/ranger-ims-go/commit/1681118

## 2026-08

### Changed

- Dropped the ETag/If-Match handshake that clients used to guard their edits. The server now does the concurrency check itself: it re-reads the record, merges the change, and retries if someone else got there first, so a client no longer has to track a version or handle a "your copy is stale" rejection. Report entries, Ranger rosters, Incident Types, links, and Field Report/Visit assignment live in their own tables, so none of them can clobber (or be clobbered by) an edit to the record's own fields. https://github.com/burningmantech/ranger-ims-go/pull/732
- Made the IMS logo in the navbar link to the current event's Incidents table, rather than to the home page. The user dropdown also gained a "Home" link (and some emoji). https://github.com/burningmantech/ranger-ims-go/commit/4175083
- Moved Places out of the user dropdown and up into the navbar, alongside Incidents, Field Reports, and Sanctuary Visits, and gave it the same highlight the others get when you're on that page. "Visits" is now labelled "Sanctuary Visits", and on a narrow screen the two longest labels shorten to "FRs" and "Sanc" so the bar still fits. https://github.com/burningmantech/ranger-ims-go/commit/3c7950d
- Started opening a Sanctuary Visit's collapsed sections that already have something recorded in them, so an existing Visit's details are visible on arrival rather than behind a click each. A section you close stays closed. https://github.com/burningmantech/ranger-ims-go/commit/3c7950d
- Started saying "Set role for X" in the change log when a Ranger's role within an Incident or Sanctuary Visit changes, rather than describing it as a removal and re-addition. https://github.com/burningmantech/ranger-ims-go/commit/9ae0919
- Made the Error Logs admin page show the last 7 days of errors by default. https://github.com/burningmantech/ranger-ims-go/commit/bf10896
- Made the Admin Places page save one section at a time, which is faster and less error-prone than saving everything at once. https://github.com/burningmantech/ranger-ims-go/commit/d710614
- Made the search page run a search only when the user clicks "Search", rather than on every keypress, since each search is fairly demanding on the server. https://github.com/burningmantech/ranger-ims-go/commit/fb83904
- Started matching Field Reports on their author in search. https://github.com/burningmantech/ranger-ims-go/commit/6420d76
- Extended the time allowed for an attachment upload from 1 minute to 5, for Rangers on poor playa connections. https://github.com/burningmantech/ranger-ims-go/commit/7a32e7f
- Made the event card sticky on the Admin Events page, so it's easier to tell which event you're editing. https://github.com/burningmantech/ranger-ims-go/pull/769
- Clarified the Field Report page's IMS # placeholder for users who lack permission to change it. https://github.com/burningmantech/ranger-ims-go/commit/bb7e592
- Dropped the tech cadre email address from the Incident access error message. https://github.com/burningmantech/ranger-ims-go/commit/08404e0

### Added

- Added server-side error logging, surfaced on a new Error Logs admin page. This makes it much easier to spot problems during the event. https://github.com/burningmantech/ranger-ims-go/pull/737
- Added "Set from API" buttons to the Admin Places page for camps, art, and mutant vehicles, so that an admin can have the server pull that data from the Burning Man API for a given year rather than pasting the response in by hand. This needs a Burning Man API key in the server's config (`IMS_BM_API_KEY`); without one, the buttons stay disabled. https://github.com/burningmantech/ranger-ims-go/commit/caa020e
- Added normalization of Black Rock City addresses, so that an Incident location or a Sanctuary Visit guest camp address typed as "7+e" is saved as "7:00 & E". It's opt-in per event, toggled from the Admin Events page, so it can be turned on or off without a server restart. https://github.com/burningmantech/ranger-ims-go/pull/736
- Made a Place's detail popup on the Places page linkable: opening one adds a short code for that Place to the page's URL, and following such a link opens the same Place's popup straight away. The code is derived from the Place's Burning Man ID (or from its name and type, for a Place that has no such ID), so a link keeps working across the wholesale deletion and reimport of an event's places. https://github.com/burningmantech/ranger-ims-go/commit/bceac0d
- Added a color scheme control to the Settings page, alongside the existing one in the navbar dropdown. https://github.com/burningmantech/ranger-ims-go/commit/1c81fb4
- Added embargoes on camp and art Place locations and on an event's map link, which stay hidden from non-admins until release times set on the event. https://github.com/burningmantech/ranger-ims-go/commit/01dd4f3
- Added an Author column to the Field Reports page. https://github.com/burningmantech/ranger-ims-go/commit/c921356
- Added "Now" and clear buttons for a Sanctuary Visit's arrival and departure times. https://github.com/burningmantech/ranger-ims-go/commit/b1cf2a5
- Added upload progress bars for attachments, and download progress percentages on the Preview and Download buttons. https://github.com/burningmantech/ranger-ims-go/commit/7a32e7f https://github.com/burningmantech/ranger-ims-go/commit/cd032f6
- Added the server's config, with secrets redacted, to the admin Debug page. https://github.com/burningmantech/ranger-ims-go/commit/1b5748a

### Fixed

- Stopped the Incident location autocomplete from putting the whole "Name (address)" string into the name field. Picking a place now fills in just the name, and the address goes in the address field, where it belongs. https://github.com/burningmantech/ranger-ims-go/commit/70bc5d7
- Fixed attachment Preview on slow connections, where browsers would block the new window because too much time had passed since the click. The user can now click again once the file has loaded. https://github.com/burningmantech/ranger-ims-go/commit/cd032f6
- Fixed Preview and Download for a Sanctuary Visit's report entry shown on the Incident page, which fetched the attachment from the wrong record. https://github.com/burningmantech/ranger-ims-go/commit/27f7406
- Fixed Preview and Download being disabled on a Field Report the user can read but not write. https://github.com/burningmantech/ranger-ims-go/commit/535fc67
- Fixed Field Report attachment uploads being gated on read rather than write permission, and added the missing authorship check on striking a Field Report's report entries. https://github.com/burningmantech/ranger-ims-go/commit/1048e0f
- Stopped a slow database from hanging the server by blocking requests on full action and error log queues; those queues now drop rows and report how many. Also kept more idle database connections open and retired them before anything upstream can drop them. https://github.com/burningmantech/ranger-ims-go/commit/1048e0f
- Fixed a Sanctuary Visit edit that moves both arrival and departure being wrongly rejected, and made clearing either time say so in the change log rather than logging a zero time. https://github.com/burningmantech/ranger-ims-go/commit/1048e0f
- Fixed descriptions not showing for Places of type "other" on the Places page. https://github.com/burningmantech/ranger-ims-go/commit/be516d7
- Made search anywhere much more efficient, and lengthened its timeout, after it was timing out in prod. The timeout error now suggests trying again. https://github.com/burningmantech/ranger-ims-go/commit/38abe0c https://github.com/burningmantech/ranger-ims-go/commit/7974d43
- Made search match more Place data, such as a Place's Salesforce ID. https://github.com/burningmantech/ranger-ims-go/commit/7e8080e
- Added logging for when a user's stored password is invalid. https://github.com/burningmantech/ranger-ims-go/commit/c5362c6

## 2026-07

### Changed

- Improved handling of concurrent edits: a field's contents are no longer replaced while a user is actively editing it (e.g. when someone else changes the same field), and rapid successive edits by one user no longer let a later change stomp an earlier one still in flight. https://github.com/burningmantech/ranger-ims-go/commit/b75ff0b
- Made the web app much friendlier to screen readers and other assistive technology, and started actively testing every page for accessibility problems with axe-core. https://github.com/burningmantech/ranger-ims-go/commit/84f4ff6
- Reorganized how event permissions are displayed on the Admin Events page, grouping the grants so that they're much easier to read and manage. Rule badges now count matching expressions rather than people, grant dates show as a bare date (with the full datetime on hover), a bare `*` who-expression is spelled out as "(ALL authenticated users)", and a grant's description appears on its own line above its terms. https://github.com/burningmantech/ranger-ims-go/pull/704 https://github.com/burningmantech/ranger-ims-go/pull/707 https://github.com/burningmantech/ranger-ims-go/commit/34c5781
- Stopped using flatpickr for the date inputs on the Admin Events page. There were enough of them that the page got noticeably slow to render, and it's an admin-only page, so manual datetime entry is a fair trade. https://github.com/burningmantech/ranger-ims-go/pull/703
- Replaced the event name text input on the Admin Places page with a real dropdown of events, newest first. https://github.com/burningmantech/ranger-ims-go/pull/708
- Made the Admin Places page keep the selected event in the URL, so a filtered view can be bookmarked or shared and comes back with that event's places already loaded. https://github.com/burningmantech/ranger-ims-go/commit/6c2c0b8
- Expanded the help page considerably, linked to it from the home page, and replaced the Incident page's "Link IMS #" placeholder with a clearer hint. https://github.com/burningmantech/ranger-ims-go/commit/34df1dc
- Changed how the Incident page adds and removes an Incident Type or a link to another Incident: each of those gestures is now its own request against a new per-item endpoint, rather than a rewrite of the whole list. Such a request says only "attach this one" or "remove this one", so it can't undo a change someone else made, it's safe to repeat, and it never conflicts with a concurrent edit to the Incident's other fields. The whole-list fields on the Incident API still work as before. https://github.com/burningmantech/ranger-ims-go/pull/729

### Added

- Allowed an event permission expression to carry more than one access mode for the same event, e.g. so that `person:Hardware` can be a reader of Incidents while also being a writer of Sanctuary Visits. https://github.com/burningmantech/ranger-ims-go/commit/ff87508
- Added a Places link to the navbar's user dropdown. https://github.com/burningmantech/ranger-ims-go/pull/711
- Added `hammer`, a standalone load-testing tool under `bin/`, for putting a local or test IMS server under load. https://github.com/burningmantech/ranger-ims-go/commit/b275e9d
- Added an IMS-native user store, allowing IMS to run without a Clubhouse database. This includes a new admin page for managing users in the IMS-native user tables. https://github.com/burningmantech/ranger-ims-go/commit/7be7b05
- Added versioning of Incidents, Field Reports, and Sanctuary Visits. Each is now served with a version (as an HTTP ETag), and a write that's based on a stale version is rejected rather than silently stomping someone else's concurrent change. https://github.com/burningmantech/ranger-ims-go/pull/680
- Added a proper multi-event search page, which also supports regular expression searches across all the events a user can read. https://github.com/burningmantech/ranger-ims-go/pull/678 https://github.com/burningmantech/ranger-ims-go/commit/a7e1d2e
- Added a help page to IMS, with documentation of how to use the system. https://github.com/burningmantech/ranger-ims-go/commit/bcf2490
- Added a type filter to the Places table. https://github.com/burningmantech/ranger-ims-go/commit/2b3a74e
- Added instructions to the Sanctuary Visit page. https://github.com/burningmantech/ranger-ims-go/commit/7451c37
- Added the ability to delete events, gated behind a flag that is never enabled in production. This lets local/test runs (e.g. Playwright) clean up the events they create. https://github.com/burningmantech/ranger-ims-go/commit/a63af83

### Removed

- Removed the concentric streets feature and its Admin Streets page, which had been unused for many months. https://github.com/burningmantech/ranger-ims-go/pull/672
- Removed some unhelpful placeholder text. https://github.com/burningmantech/ranger-ims-go/pull/679

### Fixed

- Prevented a subtle (and low-risk) CSRF attack. https://github.com/burningmantech/ranger-ims-go/pull/688
- Pointed the Incident page's "On-Duty" link at the incident's start time, so it shows who was on duty then rather than now. https://github.com/burningmantech/ranger-ims-go/pull/708
- Added cachebusting for style.css, as we already did for our JavaScript files. https://github.com/burningmantech/ranger-ims-go/pull/706
- Avoided database contention over the next number to assign when creating Incidents, Field Reports, and Sanctuary Visits. https://github.com/burningmantech/ranger-ims-go/commit/93bde89
- Fixed a data-loss bug on the Incident page: clicking two Incident Types' (or two linked Incidents') X buttons in quick succession would remove one and put the other one back, because the second request was built from the list as it looked before the first click. https://github.com/burningmantech/ranger-ims-go/pull/729
- Stopped a Ranger roster change on the Incident or Sanctuary Visit page from spuriously rejecting a field edit that was in flight at the same time. https://github.com/burningmantech/ranger-ims-go/pull/729
- Stopped allowing an Incident Type to be created or renamed with an empty name. A nameless type can't be shown to anyone, and it's indistinguishable from a type that doesn't exist to anything that looks one up by name. https://github.com/burningmantech/ranger-ims-go/pull/729
- Stopped the Incident page's "Link IMS #" field from sending a link to Incident #0 when what was typed wasn't a number. It now says so, and an emptied field no longer tries to link anything (or, on an unsaved Incident, to create one).
- Told password managers to ignore another field that isn't a password. https://github.com/burningmantech/ranger-ims-go/pull/671
- Made the "don't autofill this" hints consistent across the web UI. Blocking autofill takes several attributes, and only a handful of the ~34 fields that opted out had all of them, so some still drew fill and save prompts. https://github.com/burningmantech/ranger-ims-go/commit/147d0ca

## 2026-06

### Added

- Showed an "uploading" indicator while a file attachment is in progress. https://github.com/burningmantech/ranger-ims-go/pull/661
- Added a "not before" access mode and renamed the old "expired" concept to "not after". Together these let admins specify both when an event permission becomes active and when it lapses. https://github.com/burningmantech/ranger-ims-go/pull/648
- Started using flatpickr for selecting the "not before" and "not after" permission times. https://github.com/burningmantech/ranger-ims-go/pull/649
- Added an optional map link for each event, which surfaces as a "Map" link (e.g. on the Incident page) pointing to the official PDF map of public camps. https://github.com/burningmantech/ranger-ims-go/pull/652 https://github.com/burningmantech/ranger-ims-go/pull/653

### Changed

- Improved the event permissions display on the Admin Events page. https://github.com/burningmantech/ranger-ims-go/pull/655 https://github.com/burningmantech/ranger-ims-go/pull/656

### Fixed

- Distinguished access tokens from refresh tokens by adding a token-type claim, closing a gap in which the two were interchangeable. https://github.com/burningmantech/ranger-ims-go/pull/650
- Told password managers that address fields aren't passwords, to stop spurious "save password" prompts. https://github.com/burningmantech/ranger-ims-go/pull/641

## 2026-05

### Added

- Applied a batch of Sanctuary Visit enhancements requested by the Green Dot Cadre, including switching the Sanctuary Visit page over to accordions to make the information much easier to read. https://github.com/burningmantech/ranger-ims-go/pull/630 https://github.com/burningmantech/ranger-ims-go/pull/634

### Fixed

- Stopped an infinite redirect loop on /ims/app/. https://github.com/burningmantech/ranger-ims-go/pull/629
- Tidied up a few client-side oddities. https://github.com/burningmantech/ranger-ims-go/pull/633
- Made section capitalization consistent across the web UI. https://github.com/burningmantech/ranger-ims-go/pull/636

## 2026-04

### Changed

- Renamed "Destinations" to "Places", and "Sanctuary Stays" to "Sanctuary Visits", since both names read better. https://github.com/burningmantech/ranger-ims-go/pull/610 https://github.com/burningmantech/ranger-ims-go/pull/603
- Made MariaDB the default DB store type. https://github.com/burningmantech/ranger-ims-go/pull/612

### Added

- Added support for mutant vehicles in Places, alongside camps and art. https://github.com/burningmantech/ranger-ims-go/pull/599
- Added a "what's new in 2026" summary to the home page for logged-in users. https://github.com/burningmantech/ranger-ims-go/pull/605

### Fixed

- Ordered events on the multisearch page. https://github.com/burningmantech/ranger-ims-go/pull/604

## 2026-03

### Added

- Added the ability to filter the Sanctuary Stays table by current vs. all. https://github.com/burningmantech/ranger-ims-go/pull/590 https://github.com/burningmantech/ranger-ims-go/pull/589

### Changed

- Made a few small style tweaks. https://github.com/burningmantech/ranger-ims-go/pull/592

## 2026-02

### Added

- Introduced "Sanctuary Stays" (later renamed "Sanctuary Visits"), which lets the Green Dot Cadre track all Sanctuary visit information inside IMS and attach visits to Incidents. https://github.com/burningmantech/ranger-ims-go/pull/560 https://github.com/burningmantech/ranger-ims-go/pull/561
- Started showing Stays in the navbar. https://github.com/burningmantech/ranger-ims-go/pull/561

### Fixed

- Removed broken filters on the Stays page. https://github.com/burningmantech/ranger-ims-go/pull/563

## 2026-01

### Added

- Added "Roles" for Rangers within an incident. These are short textual representations of a Ranger's role within an incident, e.g. "Incident Commander" or "First on scene". https://github.com/burningmantech/ranger-ims-go/issues/451

## 2025-11

### Added

- Added "event groups", which allow for much easier administration of event permissions. https://github.com/burningmantech/ranger-ims-go/pull/493

### Changed

- Did a bunch of internal frontend cleanups, moved a lot of templatizing into HTML template elements.

## 2025-10

### Changed

- Got rid of the location address dropdowns (concentric, radial hour, radial minute), and replaced them with a string field. https://github.com/burningmantech/ranger-ims-go/pull/463

### Added

- Added a "Places" functionality to IMS, so that users can see all the art and camps for an event. Users can also quickly set the location of an Incident to match one of those camps or art pieces. https://github.com/burningmantech/ranger-ims-go/pull/461
- Started allowing setting the IMS number for an FR from the FR page. https://github.com/burningmantech/ranger-ims-go/pull/452

## 2025-09

### Changed

- Started including inactive Rangers in "add Rangers" options. This makes it possible to add a Ranger to an incident while they're on their first shift in years. https://github.com/burningmantech/ranger-ims-go/pull/382
- Began populating summary values from the first report entry. Previously we just populated the placeholder. This makes it easier for a user to modify that value, rather than just start from scratch. https://github.com/burningmantech/ranger-ims-go/pull/397
- For local development, switched from an in-process MySQL clone into using Docker Compose with full MariaDB containers. https://github.com/burningmantech/ranger-ims-go/pull/428 https://github.com/burningmantech/ranger-ims-go/pull/431
- Started using an external library to detect file attachment file types. This gives the right type much more reliably, allowing for better previewing. https://github.com/burningmantech/ranger-ims-go/pull/415
- Switched to RFC 9457-style errors in all APIs. This allows for cleaner error handling and better message display to users. https://github.com/burningmantech/ranger-ims-go/pull/408 https://github.com/burningmantech/ranger-ims-go/pull/409
- Improved suggested filename when printing to PDF. https://github.com/burningmantech/ranger-ims-go/issues/416

### Added

- Introduced Incident "linking". This is a way to create bidirectional connections between Incidents from the Incident page. https://github.com/burningmantech/ranger-ims-go/issues/435
- Created access expirations, which allow permissions to expire at a provided time. https://github.com/burningmantech/ranger-ims-go/pull/389
- Added a show/hide password button on the login screen. https://github.com/burningmantech/ranger-ims-go/pull/388
- Started saving and restoring Incidents table state, so that navigating to an Incident and back doesn't reset the table filters/pagination. https://github.com/burningmantech/ranger-ims-go/pull/424 https://github.com/burningmantech/ranger-ims-go/pull/440
- Added support for previewing Quicktime file attachments, with special casing for Chromium browsers. https://github.com/burningmantech/ranger-ims-go/pull/417
- Began indicating on Admin Events page when a permission references an unknown person, position, or team. https://github.com/burningmantech/ranger-ims-go/pull/411
- Added an Incident "closed" time to the data model and API, and backfilled those in the database. https://github.com/burningmantech/ranger-ims-go/pull/401
- Added a way to pick a preferred Incidents table state filter, such that the preference persists through the IMS session. https://github.com/burningmantech/ranger-ims-go/pull/445 https://github.com/burningmantech/ranger-ims-go/pull/450

### Fixed

- Stopped resetting pagination (to page 1) anytime an incident/field report SSE arrives. https://github.com/burningmantech/ranger-ims-go/pull/387
- Disabled autocomplete on fields like "summary" for which autocomplete is annoying rather than useful. https://github.com/burningmantech/ranger-ims-go/pull/386
- Resolved a bug in which "override start time" and "permission expiration times" would fail to set in Safari desktop and mobile. https://github.com/burningmantech/ranger-ims-go/pull/431
- Made it so that ctrl/cmd+clicking any Incidents table row always opens in a new tab. This is basically what we were doing before, but it was glitchy sometimes. https://github.com/burningmantech/ranger-ims-go/pull/420
- Fixed an issue where clearing a search box wouldn't always reset the view. https://github.com/burningmantech/ranger-ims-go/pull/414
- Resolved a race condition that sometimes led to each Incident being shown twice in the Incidents table. https://github.com/burningmantech/ranger-ims-go/pull/400

## 2025-08

### Changed

- Upgraded to Go 1.25 and started using some new features (e.g. of os.Root).

### Added

- Created "multisearch", which makes it easier to query multiple events at once. https://github.com/burningmantech/ranger-ims-go/pull/351 https://github.com/burningmantech/ranger-ims-go/pull/352 https://github.com/burningmantech/ranger-ims-go/pull/354 https://github.com/burningmantech/ranger-ims-go/pull/356

### Fixed

- Started properly detecting HEIC image file attachments. https://github.com/burningmantech/ranger-ims-go/pull/367
- Fixed handling of text/plain file attachments. https://github.com/burningmantech/ranger-ims-go/pull/364

## 2025-07

### Changed

- Limited concurrent access to password validation code, since Argon2id (by design) uses a lot of memory, and we don't want IMS to grow too fast and get killed by Fargate. https://github.com/burningmantech/ranger-ims-go/pull/300 https://github.com/burningmantech/ranger-ims-go/pull/301

### Added

- Added a "password reset" link, which just redirects to Clubhouse prod/staging. https://github.com/burningmantech/ranger-ims-go/pull/337 https://github.com/burningmantech/ranger-ims-go/pull/344
- Made modals on the event access page that show which Rangers have access via which rules. https://github.com/burningmantech/ranger-ims-go/pull/320 https://github.com/burningmantech/ranger-ims-go/pull/314
- Started doing some tuning of the Go memory limit when IMS is running on AWS Fargate, to help ensure IMS stays below its allowed cgroup limit. https://github.com/burningmantech/ranger-ims-go/pull/310 https://github.com/burningmantech/ranger-ims-go/pull/309 https://github.com/burningmantech/ranger-ims-go/pull/308 https://github.com/burningmantech/ranger-ims-go/pull/307 https://github.com/burningmantech/ranger-ims-go/pull/306 https://github.com/burningmantech/ranger-ims-go/pull/305 https://github.com/burningmantech/ranger-ims-go/pull/304
- Added a ROC chat Slack link to the Incidents page in production. https://github.com/burningmantech/ranger-ims-go/pull/296

### Fixed

- Improved print display a bit, by forcing the site into light mode for printing. https://github.com/burningmantech/ranger-ims-go/pull/322
- Made regexp searches involving spaces work properly. https://github.com/burningmantech/ranger-ims-go/pull/289
- Made changes to Cloudflare CDN caching instructions, mostly so that Cloudflare doesn't cache our JS excessively long.

## 2025-06

### Changed

- Made the access token JWT much shorter, by switching from position/team names to IDs, and then representing those IDs as bitsets. https://github.com/burningmantech/ranger-ims-go/pull/187 https://github.com/burningmantech/ranger-ims-go/pull/189
- Limited Cloudflare caching of IMS's JavaScript files. This was annoying before, because Cloudflare would override our Cache-Control header and tell clients to cache for 4 hours. That was a problem when we were pushing out new code and wanted clients to get the new code soon after the server code was updated.
- Switched over to talking about Incident Types by ID rather than name in the APIs. https://github.com/burningmantech/ranger-ims-go/pull/239 https://github.com/burningmantech/ranger-ims-go/pull/240
- Improved linkification of rows on Incidents and Field Reports tables.

### Added

- Implemented "preview" and "download" functionality for file attachments. https://github.com/burningmantech/ranger-ims-go/pull/185 https://github.com/burningmantech/ranger-ims-go/pull/184
- Added action logging to IMS. This lets admins see who did what in IMS. https://github.com/burningmantech/ranger-ims-go/pull/267 https://github.com/burningmantech/ranger-ims-go/pull/269 https://github.com/burningmantech/ranger-ims-go/pull/271
- Added "on-duty" link to Clubhouse on Incident page. https://github.com/burningmantech/ranger-ims-go/pull/261
- Allowed permissions based on the current position for which a person is on-duty. https://github.com/burningmantech/ranger-ims-go/pull/258
- Added Incident Type descriptions as a concept. Admins can set the descriptions, and users can view the descriptions via popup on the Incident page. https://github.com/burningmantech/ranger-ims-go/pull/241
- Added admin debugging pages to the server.
- Added link to #ranger-operations-center Slack channel from Incidents page in prod. https://github.com/burningmantech/ranger-ims-go/pull/296

### Removed

- Dropped the "show attached entries" checkbox on the Incident page. We now just always show attached entries. It was overly complex to allow toggling that. https://github.com/burningmantech/ranger-ims-go/pull/256

### Fixed

- Resolved a bunch of page load flickering problems. https://github.com/burningmantech/ranger-ims-go/pull/175 https://github.com/burningmantech/ranger-ims-go/pull/176 https://github.com/burningmantech/ranger-ims-go/pull/177
- Resolved DB contention problem with development in-process MySQL. https://github.com/burningmantech/ranger-ims-go/pull/282
- Fixed remote address logging. https://github.com/burningmantech/ranger-ims-go/pull/276
- Made keyboard shortcuts work in more cases. https://github.com/burningmantech/ranger-ims-go/pull/264
- Stopped padding radial hour numbers, allowing for simpler data entry (e.g. highlight field, press "5" to select 5, rather than needing to press "0" then "5"). https://github.com/burningmantech/ranger-ims-go/pull/255
- Restricted concurrent access to Argon2id code to stop AWS from killing the server. https://github.com/burningmantech/ranger-ims-go/issues/294 https://github.com/burningmantech/ranger-ims-go/pull/300 https://github.com/burningmantech/ranger-ims-go/pull/301
- Fixed regular expression searching handling of literal " ". https://github.com/burningmantech/ranger-ims-go/pull/289
- Corrected how we figure out a remote caller's IP address. https://github.com/burningmantech/ranger-ims-go/pull/276

## 2025-05

Abraham rewrote the IMS server in Go, with that new server living in https://github.com/burningmantech/ranger-ims-go.
This CHANGELOG now talks mainly about that replacement server.

### Changed

- Started opening incidents in the same tab by default. A user can still open incidents in new tabs though, using standard approaches (e.g. middle click, or right-click on incident number and click "open in new tab"). https://github.com/burningmantech/ranger-ims-go/issues/91 https://github.com/burningmantech/ranger-ims-go/pull/92
- Made a helpful and clean HTTPError struct/package to manage errors in the API layer. https://github.com/burningmantech/ranger-ims-go/pull/93
- Improved Incidents page load times with more concurrency. https://github.com/burningmantech/ranger-ims-go/pull/101

### Added

- Moved the prototype Go server into burningmantech: https://github.com/burningmantech/ranger-ims-go/pull/1
- Made a bunch of integration tests, which thoroughly test the whole round trip of interacting with IMS,
  from the API layer all the way down to the database. https://github.com/burningmantech/ranger-ims-go/tree/master/api/integration
- Started issuing refresh tokens to clients, and made access tokens have a much shorter validity. https://github.com/burningmantech/ranger-ims-go/pull/19 https://github.com/burningmantech/ranger-ims-go/pull/18
- Created a Dockerfile for the new server. The image with the new server is only about 30 MiB!
- Added database migration functionality, with tests that ensure that a migrated DB's schema matches the current schema, as it's specified in the repo.
- Created a threadsafe cache mechanism for storing Clubhouse data. https://github.com/burningmantech/ranger-ims-go/pull/58
- Added authorization testing for all current API endpoints. https://github.com/burningmantech/ranger-ims-go/pull/63
- Built incident/field report attachments functionality in the new server, which allows either local or S3 storage. It's fast and it works well! https://github.com/burningmantech/ranger-ims-go/issues/68
- Added a Makefile with some neat targets, like one to hot-reload a local IMS server on any code changes. https://github.com/burningmantech/ranger-ims-go/pull/102
- Added an in-process MySQL implementation, so that developers can run IMS locally without needing to run MariaDB. https://github.com/burningmantech/ranger-ims-go/pull/159 https://github.com/burningmantech/ranger-ims-go/pull/168

### Fixed

- Started doing an all-in-one statement to insert an incident/FR with a new number. Previously we did an
  unfortunate two-step process. https://github.com/burningmantech/ranger-ims-go/pull/100

## 2025-04

### Changed

- Dropped all dependence on the old TWISTED_SESSION cookie, which previously is how clients authenticated with the
  server. Now we're using an Authorization JWT instead. The main benefit to users is that they won't be "logged out"
  when an IMS server restarts; they'll just be able to carry on as soon as it's back on-line (this is how Clubhouse
  already
  works). https://github.com/burningmantech/ranger-ims-server/issues/1683 https://github.com/burningmantech/ranger-ims-server/issues/1682 https://github.com/burningmantech/ranger-ims-server/issues/1681 https://github.com/burningmantech/ranger-ims-server/issues/1678 https://github.com/burningmantech/ranger-ims-server/issues/1670
- Got rid of the two-stage templating of Incident(s)/Field Report(s) pages. Now there's just a single template each.
  This is an internal cleanup that makes things much
  simpler. https://github.com/burningmantech/ranger-ims-server/issues/1666
- Upgraded to modern JavaScript ES modules, which have a bunch of
  benefits. https://github.com/burningmantech/ranger-ims-server/issues/1660

### Fixed

- Changed some table keys to reduce chance of transaction deadlock (e.g. when multiple users are modifying any two
  incidents' Rangers lists at the same
  time). https://github.com/burningmantech/ranger-ims-server/issues/1689 https://github.com/burningmantech/ranger-ims-server/issues/1665 https://github.com/burningmantech/ranger-ims-server/issues/1658

## 2025-03

### Changed

- Upgraded all of our JavaScript to TypeScript. This makes for much safer frontend code, as well as much more pleasant
  development. https://github.com/burningmantech/ranger-ims-server/issues/1628
- Moved away from JQuery, toward modern browser JavaScript. https://github.com/burningmantech/ranger-ims-server/issues/1628 https://github.com/burningmantech/ranger-ims-server/pull/1636 https://github.com/burningmantech/ranger-ims-server/pull/1639 https://github.com/burningmantech/ranger-ims-server/pull/1642 https://github.com/burningmantech/ranger-ims-server/pull/1644

### Added

- Allowed creation of Streets via the Admin Streets
  page. https://github.com/burningmantech/ranger-ims-server/issues/1643
- Added some Playwright testing, which we've since been
  improving. https://github.com/burningmantech/ranger-ims-server/issues/1648
- Started adding support for file attachments on Incidents and Field
  Reports. https://github.com/burningmantech/ranger-ims-server/issues/7 https://github.com/burningmantech/ranger-ims-server/pull/1607

## 2025-02

<!-- TODO: document keyboard shortcut updates, once they've settled down a bit -->

### Changed

- Reordered columns on Incidents page for improved readability and mobile experience. The summary field is now much
  farther left. We also added a "last modified" column, which may or may not prove useful for
  people. https://github.com/burningmantech/ranger-ims-server/pull/1589 https://github.com/burningmantech/ranger-ims-server/pull/1595

### Added

- Started allowing searches using regular expressions on the Incidents and Field Reports pages, mostly to support "OR"
  -based queries. https://github.com/burningmantech/ranger-ims-server/issues/1570
- Created the ability to have a search query as part of an Incidents or Field Reports page URL. This allows
  bookmarking. https://github.com/burningmantech/ranger-ims-server/issues/1570
- Put all the table filters (state, type, rows, days-ago) into the URLs, making all of those bookmarkable, in addition
  to search. https://github.com/burningmantech/ranger-ims-server/issues/1570
- Converted the "show incident type" dropdown into a multiselect, allowing filtering the Incidents page to any number of
  Incident Types. https://github.com/burningmantech/ranger-ims-server/issues/1581
- Added "created" timestamp to Incident page, where "priority" used to
  be. https://github.com/burningmantech/ranger-ims-server/pull/1599
- Added team-based access control, e.g. to allow all members of Council to have year-round
  access. https://github.com/burningmantech/ranger-ims-server/pull/1587
- Created links in the navbar to the current event's Incidents and Field Reports
  pages. https://github.com/burningmantech/ranger-ims-server/pull/1580
- Added popup alert when user tries to close an incident that doesn't have any incident
  type. https://github.com/burningmantech/ranger-ims-server/pull/1600

### Removed

- Dropped Incident "priority" from the UI, since almost no one was using
  it. https://github.com/burningmantech/ranger-ims-server/issues/1574
- Removed the "show all" keyboard shortcut for Incidents and Field Reports pages, since the new bookmarkable filtered
  views make such a shortcut unnecessary. https://github.com/burningmantech/ranger-ims-server/issues/1570

### Fixed

- Prevented duplicate report entries from getting saved during periods of network
  latency. https://github.com/burningmantech/ranger-ims-server/pull/1593

## 2025-01

### Changed

- Sped up the incidents page background refresh by only refreshing the incident that changed. Previously we reloaded all
  the data from the server for the whole table on any update to any
  incident. https://github.com/burningmantech/ranger-ims-server/pull/1493
- Improved background refresh resiliency by having clients track their last received server-side
  event. https://github.com/burningmantech/ranger-ims-server/pull/1504
- Created a slight pause after search field input prior to actually running the search. This will reduce perceived
  latency in typing/deleting in the search
  field. https://github.com/burningmantech/ranger-ims-server/issues/1481 https://github.com/burningmantech/ranger-ims-server/pull/1483
- Started Field Report numbering from 1 each event, as we already did for
  Incidents. https://github.com/burningmantech/ranger-ims-server/pull/1506
- Enhanced the "permission denied" error page, to make it more descriptive for when we block access for an authenticated
  Ranger. https://github.com/burningmantech/ranger-ims-server/pull/1530
- Stopped showing Ranger legal names in IMS; started linking from Ranger handles into Clubhouse person pages
  instead. https://github.com/burningmantech/ranger-ims-server/issues/1536
- Switched from LocalStorage caching of Incident Types and Personnel to HTTP
  caching. https://github.com/burningmantech/ranger-ims-server/pull/1561

### Added

- Introduced "striking" of report entries. This allows a user to hide an outdated/inaccurate entry, such that it doesn't
  appear by default on the Incident or Field Report page. https://github.com/burningmantech/ranger-ims-server/issues/249
- Added help modals, toggled by pressing "?", which show keyboard shortcuts for the current
  page. https://github.com/burningmantech/ranger-ims-server/issues/1482
- Started publishing Field Report entity updates to the web clients (via server-sent events), and started automatically
  background-updating the Field Reports (table) and Field Report pages on
  updates. https://github.com/burningmantech/ranger-ims-server/issues/1498
- Also started background-updating the Incident page based on Field Report updates, so that the user shouldn't ever need
  to reload an Incident page to pick up updates from the
  server. https://github.com/burningmantech/ranger-ims-server/pull/1555
- Added a help link from the Incident page to documentation about the meaning of the many Incident
  Types. https://github.com/burningmantech/ranger-ims-server/pull/1512
- Added Subresource Integrity checks to our JavaScript dependencies, improving our security against supply chain
  attacks. https://github.com/burningmantech/ranger-ims-server/issues/1517
- Got rid of the "requireActive" global setting, and changed it into a "validity" property of each event permission
  instead. This allows us to specify which permissions should be granted all year, and which should only be available to
  Rangers while they are on-playa. https://github.com/burningmantech/ranger-ims-server/issues/1540

### Removed

- Dropped "\*\*"-style ACLs, which we didn't use and didn't actually work at
  all. https://github.com/burningmantech/ranger-ims-server/pull/1553
- Dropped lscache frontend
  dependency. https://github.com/burningmantech/ranger-ims-server/pull/1558 https://github.com/burningmantech/ranger-ims-server/pull/1561

### Fixed

- Removed confusing messaging from login screen when a user was already logged
  in. https://github.com/burningmantech/ranger-ims-server/pull/1511 https://github.com/burningmantech/ranger-ims-server/issues/1508
- Made the session cookie use more secure by adding a SameSite value and setting
  HttpOnly. https://github.com/burningmantech/ranger-ims-server/pull/1563

## 2024-12

### Changed

- Upgraded to Bootstrap 5 (from 3). This unlocks a bunch of neat new features. It required many minor UI
  changes https://github.com/burningmantech/ranger-ims-server/pull/1445
- Started collapsing the Instructions on the Field Report page by
  default https://github.com/burningmantech/ranger-ims-server/pull/1445
- Modernized the login screen a bit, by using form-floating input
  fields https://github.com/burningmantech/ranger-ims-server/pull/1445

### Added

- Added dark mode and a light/dark mode
  toggler https://github.com/burningmantech/ranger-ims-server/pull/1445 https://github.com/burningmantech/ranger-ims-server/issues/290
- Started showing the (currently read-only) IMS number on the Field Report
  page https://github.com/burningmantech/ranger-ims-server/pull/1429
- Added a button on the Field Report page that allows instant creation of a new Incident based on that Field Report.
  This button will only appear for users with writeIncident permission (e.g. Operators and Shift
  Command) https://github.com/burningmantech/ranger-ims-server/pull/1429

### Fixed

- Resolved a longstanding bug in which a user would be forced to log in twice in a short period of
  time. https://github.com/burningmantech/ranger-ims-server/pull/1456
- Fixed a glitch in which the placeholder text for the "Summary" field was never showing up on the Incident and Field
  Report pages. We simultaneously altered the Field Report summary placeholder to suggest the user include an IMS number
  in that field. https://github.com/burningmantech/ranger-ims-server/pull/1443

## 2024-11

### Changed

- Switched to text-fields with datalists for "Add Ranger" and "Add Incident Types" on the incident page. Previously we
  used select dropdowns, which were long and
  cumbersome https://github.com/burningmantech/ranger-ims-server/pull/1292, https://github.com/burningmantech/ranger-ims-server/pull/1365
- Stopped showing empty locations in the UI as "(?:?)@?", but rather as just an empty
  string https://github.com/burningmantech/ranger-ims-server/pull/1362
- Tightened security on the personnel endpoint, by restricting it to those with at least readIncident permission, and by
  removing Ranger email addresses from the
  response https://github.com/burningmantech/ranger-ims-server/pull/1355, https://github.com/burningmantech/ranger-ims-server/pull/1317
- Made the incidents table load another 2x faster, by not retrieving system-generated report entries as part of that
  call. This should make the table more responsive too https://github.com/burningmantech/ranger-ims-server/pull/1396
- Tweaked the navbar's formatting to align better with
  Clubhouse https://github.com/burningmantech/ranger-ims-server/pull/1394
- On incident page, for a brand-new incident, stopped scrolling down to focus on the "add entry" box. Instead the page
  will focus on the summary field in that case. https://github.com/burningmantech/ranger-ims-server/pull/1419
- Started hiding system-generated incident history by default on the incident page. This can still be toggled by the "
  show history" checkbox, but the default is now that this is
  unchecked https://github.com/burningmantech/ranger-ims-server/pull/1421

### Added

- Added an Incident Type filter to the Incidents page https://github.com/burningmantech/ranger-ims-server/pull/1401
- Added full Unicode support to IMS. All text fields now accept previously unsupported characters, like those from
  Cyrillic, Chinese, emoji, and much more https://github.com/burningmantech/ranger-ims-server/issues/1353
- Started doing client-side retries on any EventSource connection failures. This should mean that an IMS web session
  will be better kept in sync with incident updates, in particular in the off-season, when IMS is running on
  AWS https://github.com/burningmantech/ranger-ims-server/pull/1389
- Added a warning banner to non-production instances of the web UI, to make sure people don't accidentally put prod data
  into non-production IMS instances. https://github.com/burningmantech/ranger-ims-server/issues/1366
- Started showing full datetimes, including time zone, when a user hovers over a time on the incidents page. All times
  have always been in the user's locale, but this wasn't indicated
  anywhere https://github.com/burningmantech/ranger-ims-server/pull/1412

### Removed

- Got rid of Moment.js dependency, as it's deprecated and we're able to use the newer Intl JavaScript browser construct
  instead https://github.com/burningmantech/ranger-ims-server/pull/1412

### Fixed

- Made incident printouts look much
  better https://github.com/burningmantech/ranger-ims-server/pull/1382, https://github.com/burningmantech/ranger-ims-server/pull/1405
- Fixed bug that caused the incident page to reload data multiple times for each incident
  update https://github.com/burningmantech/ranger-ims-server/issues/1369
- Uncovered and resolved some subtle XSS vulnerabilities https://github.com/burningmantech/ranger-ims-server/pull/1402

## 2024-10

### Changed

- Resolved IMS's longstanding 6-open-tab limitation, by using a BroadcastChannel to share one EventSource connection
  between
  tabs https://github.com/burningmantech/ranger-ims-server/issues/1320, https://github.com/burningmantech/ranger-ims-server/pull/1322
- Changed login screen to encourage users to log in by email address, rather than by Ranger
  handle https://github.com/burningmantech/ranger-ims-server/pull/1293
- Optimized the API calls that back the incidents endpoint. This speeds up the web UI incidents table load by around
  3x https://github.com/burningmantech/ranger-ims-server/pull/1349, https://github.com/burningmantech/ranger-ims-server/issues/1324

### Added

- Added groupings to the "add Field Report" dropdown, which emphasize which Field Reports are or are not attached to any
  other incident. This also simplified the sort order for that
  list https://github.com/burningmantech/ranger-ims-server/pull/1321

### Fixed

- Stopped using hardcoded 1-hour duration limit on IMS sessions, allowing us to make sessions that will last for a whole
  shift on playa. https://github.com/burningmantech/ranger-ims-server/pull/1301
- Got rid of the browser popup alerts that occurred frequently on JavaScript errors. Instead, error messages will now be
  written to a text field near the top of each page https://github.com/burningmantech/ranger-ims-server/pull/1335

## 2024-01

### Added

- Added "Changes you made may not be saved" browser popup when a user might otherwise lose data on incident entries and
  Field Report entries https://github.com/burningmantech/ranger-ims-server/pull/1088

### Fixed

- Do case-insensitive sorting of Ranger handles on incident
  page https://github.com/burningmantech/ranger-ims-server/pull/1089
