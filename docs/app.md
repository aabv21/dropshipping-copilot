# The app

## Languages

Every text is in `src/i18n/en.ts` and `src/i18n/es.ts`, with the same keys. TypeScript refuses an unknown key, and a test compares the blanks (`{n}`). The app opens in the first language of the device it supports, or in Spanish. A person's choice is kept on the device.

## Themes and styles

`src/theme/tokens.css` holds the colors for light and dark. With no choice made, CSS alone follows the device. A choice sets `data-theme` on the page.

Styles are plain CSS, in `src/theme/app.css`. The layout depends on the width of the app in `rem`, not on the screen: someone who doubles the text size on a computer gets the phone layout instead of a broken one.

## With no connection

Two separate copies live on the device:

| Copy | Where | What |
|---|---|---|
| The app's files | the service worker, `src/sw.ts` | everything the build produced, saved on the first visit |
| The person's last data | IndexedDB, `src/lib/offlineCache.ts` | the answers already read, one entry per person |

- The app opens at once with the last data, and says when it was read. It never waits for the network to show it.
- Who is signed in comes from the saved session, without asking the server. That only chooses which copy to open; the database decides what each person may read.
- `clearCache()` empties the device and the memory, and drops any save still waiting. **Signing out must call it.**
- Writing needs a connection. A form keeps what was typed.

The service worker is written by hand because the usual plugin (`vite-plugin-pwa`) depends on a package that lost its proof of origin, and our dependency policy refuses it. The build writes the list of files and their version at the top of `dist/sw.js`. It only exists in the built app: try it with `pnpm build && pnpm preview`.

## Updates

A new version downloads in the background and waits. The person sees "There is a new version" and decides when to update, so nobody loses a form halfway.
