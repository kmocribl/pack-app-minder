# Pack Minder

Checks every day for newer versions of the packs installed in your Cribl.Cloud organization, upgrades them in place, and emails you the report through Cribl.Cloud's built-in email.

## Summary

Pack Minder is a Cribl app for keeping installed packs current. It helps users see which packs have newer versions in the Cribl Marketplace, upgrade them without leaving the app, and get the report by email daily, weekly, or monthly.

## What This App Does

* Primary purpose: Find and upgrade out-of-date packs across a Cribl.Cloud organization.
* Key capabilities:
  * Runs a daily check against the Cribl Marketplace catalog, the same catalog Cribl uses to offer ⋯ > Upgrade.
  * Lists packs with newer versions across every Stream Worker Group, Edge Fleet, and Cribl Search, showing the pack name, current version, and latest version.
  * Upgrades one pack or several selected packs. Each upgrade makes the same API call as ⋯ > Upgrade and asks you to confirm first.
  * Emails the report after each daily check through Cribl.Cloud's built-in email (the `system_email` Notification Target), with a link straight to the app's Packs page.
  * Shows every Worker Group and Fleet on the Overview, labeling each pack update and suggested pack with where it applies, such as (Worker Group: Production) or (Fleet: Laptops).
  * Filters the Packs page by Worker Group or Fleet. The choice is remembered per user.
  * Suggests Marketplace packs you haven't installed, based on your configured Sources, Destinations, and Search and Lake datasets.
* Intended users:
  * Admin / Platform owner
* Works with:
  * Stream / Edge / Search / Cribl.Cloud

## When To Use This App

* You manage many packs across several Worker Groups and Fleets, and want to know when updates come out.
* You want one place to review and apply pack upgrades.
* You want a daily email when updates become available.

## Before You Install

* Required Cribl product or deployment type: Cribl.Cloud.
* Required permissions or roles: An admin installs and shares the app. The app's permissions come from its declared policies (see Permissions).
* Required external systems or APIs: Cribl Marketplace (public). For email, Cribl.Cloud's `system_email` Notification Target (Enterprise plans), plus Cribl Search and Cribl Lake.
* Required configuration values: For email, the recipients and this app's URL in Cribl.
* Known limits or prerequisites: Packs installed from Git, and custom packs that aren't in the Marketplace, aren't checked.

## Installation

### Install From Marketplace or URL
1. Go to Apps in your Cribl environment.
2. Choose the Marketplace or import from URL option.
3. If the app is available in the Cribl Marketplace, install it directly from there.
4. If the app is distributed as a Marketplace-hosted URL, use the URL to import it.
5. Review the app details and complete installation.

### If The App Is Not Yet In The Cribl Marketplace
1. Get the `.tgz` app package for the version you want, for example by running `npm run package` from this repository.
2. In Cribl, go to Apps and choose import from file.
3. Upload the `.tgz` file.
4. Review the app details and complete installation.

## Configuration

Email settings are on **Settings > Email**. The update check works without any configuration.

| Setting | Required | Description | Example | Scope |
|---|---|---|---|---|
| Send the daily report by email | No | Turns the daily email on or off. Off by default. | On | shared |
| Recipients | Yes, when email is on | Comma-separated addresses that receive the report. | admin@example.com, ops@example.com | shared |
| App URL | Yes, when email is on | This app's URL in Cribl, used for the link in the email. Prefilled when the app can detect it. | https://main-yourorg.cribl.cloud/apps/pack-app-minder | shared |
| Also send when everything is up to date | No | Sends the report even when there are no updates. Off by default. | Off | shared |

Saving these settings creates or changes, after you confirm, a Cribl Lake dataset (`pack_app_minder_reports`, 30-day retention) and one saved search in Cribl Search (`pack_app_minder_daily_report`) with an email notification through `system_email`. Choose how often you get the email: **Daily** (8:00 AM Eastern), **Weekly** (Mondays at 8:00 AM Eastern), or **Monthly** (the 1st at 8:00 AM Eastern). The daily check writes its report to the dataset each morning, and the saved search emails that morning's report when packs need an update. Nothing in Cribl is changed or deleted automatically.

The check runs every day at 11:45 UTC (6:45 AM EST, 7:45 AM EDT), before the 8:00 AM Eastern email. You can see the schedule on **Settings > Schedule**. To change it, edit `config/schedules.yml` and publish a new version.

## How To Use

### Typical Workflow
1. Open the app from the Apps page. The Overview shows how many pack updates are available.
2. Open **Packs** to see each pack's current and latest versions.
3. Select **Upgrade** on a row, or select several rows and then **Upgrade selected**.
4. Confirm in the dialog. A message reports whether each upgrade succeeded.
5. For packs in a Stream Worker Group or Edge Fleet, commit and deploy the group so Workers get the new version.

### First-Run Checklist
* Open the app once. It runs a check right away.
* On **Settings > Email**, enter the recipients and select **Send test email** to confirm Cribl can deliver to them.
* Select **Save**, review the changes, and select **Save and apply**.

## Permissions

The app runs in Strict mode (`policiesOnly`). It can call only the Cribl API paths below, whatever the signed-in user's own role allows. Pack upgrades and changes to the email setup always need an explicit click and a confirmation.

### Cribl API Endpoints Used

| Method | Endpoint | Purpose |
|---|---|---|
| GET | `/api/v1/master/groups` (also with `?product=stream` and `?product=edge`) | List every Worker Group and Fleet so the app can check each one's packs. |
| GET | `/api/v1/m/{group}/packs` | List the packs installed in a group, including `default_search`. |
| PATCH | `/api/v1/m/{group}/packs/{id}` | Upgrade a pack to the latest Marketplace version, the same call as ⋯ > Upgrade. |
| GET | `/api/v1/m/{group}/system/inputs` | Read configured Sources, to suggest relevant packs. |
| GET | `/api/v1/m/{group}/system/outputs` | Read configured Destinations, to suggest relevant packs. |
| GET | `/api/v1/m/default_search/search/datasets` | Read Cribl Search datasets, to suggest relevant packs. |
| GET | `/api/v1/products/lake/lakes/default/datasets` | Read Cribl Lake datasets, to suggest relevant packs. |
| POST | `/api/v1/products/lake/lakes/default/datasets` | Create the `pack_app_minder_reports` dataset, when you turn on email and confirm. |
| GET | `/api/v1/notification-targets` and `/api/v1/m/default_search/notification-targets` | Check that the `system_email` target is available. |
| POST | `/api/v1/notification-targets/system_email/test` | Send Cribl's test email to the recipients, when you select Send test email. |
| GET/POST/PATCH/DELETE | `/api/v1/m/default_search/search/saved` and `/saved/pack_app_minder_daily_report` | Create or change the app's saved search (DELETE only removes the 5:00 PM search an earlier version created), when you save Settings and confirm. |
| POST/PATCH/DELETE | `/api/v1/m/default_search/search/saved/pack_app_minder_daily_report/notifications/...` | Add or change the app's email notification, and delete notifications for targets from earlier settings, when you save Settings and confirm. |
| POST | `/api/v1/m/default_search/search/jobs` | Write the daily report event to the reports dataset. |
| GET/PUT | `/api/v1/kvstore/*` | Store the latest report and the settings in the app's own KV store. |

If a group can't be read, the app keeps checking the other groups and lists the problem on the Overview page.

## External API Access

### Default Configuration
* `default/proxies.yml` — allows `marketplace.cribl.io` (pack catalog path only).
* `default/policies.yml` — the Cribl API paths listed above.
* `default/schedules.yml` — runs the `daily-check` backend endpoint every day at 11:45 UTC.

### External Endpoints
* Cribl Marketplace (`marketplace.cribl.io`) — reads the public pack catalog to find the latest versions.

## Data And Storage

* KV keys: `report/latest` (the latest check results), `suggestions/latest` (suggested packs, refreshed daily), `prefs/<userId>` (each user's chosen Worker Group), `settings` (email settings), and `notify/last` (whether the last daily report was handed to Cribl).
* All data is shared across the app's users and kept between sessions.
* The platform removes the app's KV store when the app is uninstalled.

## Support

### Community Built
This app is provided as a community contribution and does not carry an official support commitment from Cribl. Contact the maintainer, Kevin Morris, with questions or issues.

## Known Limitations

* Apps aren't checked. Cribl doesn't let an app read or upgrade other apps, so upgrade apps from Cribl's Apps page.
* Only packs whose latest version is published in the Cribl Marketplace are checked. Packs installed from Git or uploaded as custom builds are skipped.
* Email goes only through Cribl.Cloud's `system_email` target, which needs an Enterprise plan. Cribl sends notifications only from scheduled searches, so the report goes out at 8:00 AM Eastern Time on the days you choose; Check now doesn't send one.
* Suggestions are keyword matches between your configured items and Marketplace names, tags, and descriptions. They're hints, not compatibility guarantees, and they aren't included in the email.
* After a pack upgrade in a Stream Worker Group or Edge Fleet, you still need to commit and deploy in Cribl.
* The check time is fixed by `config/schedules.yml`.

## Troubleshooting

### The App Opens But Some Features Do Not Work
Possible causes:
* An admin turned off or changed the app's permissions.
* Some groups, such as Outposts, don't host packs. Those groups are skipped.
* If the Packs page warns that it couldn't list your Worker Groups and Fleets, the picker shows only the groups found by the last check. Check that the app still has permission to read Worker Groups and Fleets.

### The App Cannot Connect To An API Or Service
Check:
* The email doesn't arrive: check your Spam or Junk folder (mail comes from a `criblcloud.email` address), then select **Send test email** on **Settings > Email**. If Cribl can't send, its error shows there.
* Settings says Cribl.Cloud email isn't available: `system_email` needs a Cribl.Cloud Enterprise plan, and Cribl can turn it off for an organization. Ask Cribl Support.

### The App Works Locally But Not In Cribl
Check:
* That the installed version includes the current `policies.yml` and `proxies.yml`.

## Development

```bash
npm install
npm run dev
npm run package
```

* Shared check and upgrade logic lives in `backend/lib/minder.ts`, and notification logic in `backend/lib/notify.ts`. Both the frontend and the `daily-check` backend endpoint use them.
* `npm run build` type-checks the app, bundles the frontend, and bundles the backend endpoint with `apps build`.

## Project Layout

```text
src/
  App.tsx              [shell, navigation, routes]
  ReportProvider.tsx   [loads, refreshes, and upgrades the report]
  pages/               [Overview, Packs (UpdatesPage), Settings, Documentation]
backend/
  daily-check.ts       [scheduled endpoint: check, store, hand the report to Cribl]
  lib/minder.ts        [shared check and upgrade logic]
  lib/notify.ts        [system_email notification, saved search, and report dataset]
config/
  backend.yml    [backend endpoint declarations]
  policies.yml   [Cribl API access grants]
  proxies.yml    [external domain declarations]
  schedules.yml  [daily schedule]
README.md
```

## Versioning And Releases

* Follows semantic versioning. `npm run package` bumps the patch version by default.

## License

See LICENSE.

## App Metadata

| Field | Value |
|---|---|
| App Name | Pack Minder |
| App ID | pack-app-minder |
| Version | 1.0.0 |
| Author | Kevin Morris |
| Support Model | community-built |
| Support Label | Community Built |
| Support Contact | Kevin Morris |
| License | See LICENSE |
| License File | [Apache License 2.0](https://www.apache.org/licenses/LICENSE-2.0.txt) |
| Product Tags | stream, edge, search |
| Category | Administration |
| Audience | admin, platform-owner |
| Availability | preview |
| Requires External Access | yes |
| Repository | |
| Documentation | |
| README Schema Version | 1.0 |
