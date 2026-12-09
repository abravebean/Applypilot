# Updating ApplyPilot automatically

## While you work on it (your own Chrome)

1. Developer mode on at `chrome://extensions` (Chrome disables a reloading unpacked extension without it).
2. `npm run dev -w @applypilot/extension` and leave it running.
3. The first time only: **Load unpacked** and pick `apps/extension/dist`.

From then on every saved change rebuilds, the extension reloads itself, and the ApplyPilot page you had open
comes back. The extension ID is pinned (`bflnogcdjokidlfbjpfbcpmikbkcaegg`, from the `key` in
`static/manifest.json`), so your saved data stays across reloads, folders and computers. Updating from a zip works
the same way: replace the folder's files and press the reload arrow, no need to remove the extension.

## For everyone else (Chrome Web Store)

Chrome updates store extensions by itself, so users never reinstall. Every push to `main` that touches the
extension or core runs `.github/workflows/extension.yml`: tests, a build, and (once the secrets below exist) an
upload and publish with the Chrome Web Store API v2. Each upload goes through the store's review first.

One-time setup:

1. **Developer account.** Register at the Chrome Web Store Developer Dashboard (one-time fee).
2. **First upload by hand.** The API can't create a listing. Download the `applypilot-extension` artifact from a
   run of the workflow (it has no pinned key), upload it in the dashboard, fill in the Store listing and Privacy
   tabs (a privacy policy URL is required), choose **Unlisted** to share by link only, and submit.
3. **API access.** In Google Cloud: create a project, enable the *Chrome Web Store API*, configure the OAuth consent
   screen, and create an OAuth client (Desktop app). Get a refresh token for the
   `https://www.googleapis.com/auth/chromewebstore` scope (the OAuth 2.0 Playground works for this).
4. **GitHub secrets** (repository settings → Secrets and variables → Actions):

   | Secret | Where it comes from |
   |---|---|
   | `CWS_CLIENT_ID`, `CWS_CLIENT_SECRET` | the OAuth client from step 3 |
   | `CWS_REFRESH_TOKEN` | the refresh token from step 3 |
   | `CWS_PUBLISHER_ID` | the Developer Dashboard's account page |
   | `CWS_EXTENSION_ID` | the item's ID in the dashboard (the store's, not the pinned development ID) |

Without the secrets the workflow still tests and builds every push and keeps the zip as an artifact; it just
doesn't publish. Versions are numbered automatically: major.minor from the manifest, patch = the run number.

The store copy has a different extension ID from your development copy, so the two keep separate data and can
be installed side by side.
