# The extension has one id for development and another in each store

- Status: accepted
- Decided by: captain

A sign-in returns to an address that follows from the id of the extension, and our server trusts that address. So nobody else may hold an id that a real server trusts.

| Where | Id in Chrome | Id in Firefox |
| --- | --- | --- |
| Development and tests | From the key in [ids.ts](../../apps/extension/ids.ts) | The one in [ids.ts](../../apps/extension/ids.ts) |
| Stores | Given by the Chrome Web Store at the first upload | Chosen by us, and given to the build as `STORE_FIREFOX_ID` |

The store id for Firefox has a random part, so nobody can guess it. It stays out of this repository, its issues and its pull requests until our first upload. After that it is ours, and we write it down here.

A production server lists only the store addresses in `AUTH_EXTENSION_REDIRECTS`, never the ones for development. The API does not start in production when one of those is in the list.

## Why

- Mozilla accepts [any id in the right format](https://developer.mozilla.org/en-US/docs/Mozilla/Add-ons/WebExtensions/manifest.json/browser_specific_settings) and does not ask who owns the domain in it. It only checks at the first signing that the id is unique.
- Mozilla staff say that the id is [reserved at the moment of submission](https://discourse.mozilla.org/t/my-first-addon-says-duplicate-add-on-id-found/148807), and that the id of a deleted add-on cannot be used again.
- So a stranger can take any id that they read here before we upload. Another id in this public repository would have the same problem.

## What we rejected

- **A different id in the repository:** just as easy to take.
- **Uploading now to reserve one:** it needs the owner's store account. It is still the best next step once that account exists.

## What would make us reopen this

- Mozilla starts to check who owns the domain in an id.
