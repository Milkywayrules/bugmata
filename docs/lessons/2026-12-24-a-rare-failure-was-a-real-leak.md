# A test that fails now and then can be the only sign of a real leak

- Status: covered by "a video never shows a site that QA did not allow" in the browser tests of the [extension](../../apps/extension/README.md)
- Seen: 1

## What happened

A test looked at one moment near the end of a video and expected black, because the tab showed a site that QA had not allowed. It failed about once in 25 runs, on a busy machine. The two sites of the test looked the same, so the failure could mean a late picture of the allowed site, which is harmless, or a picture of the other one. With a red page as the other site, 2 of 21 videos showed it. No version had been released.

## Why

The browser tells an extension about a new page only after it is there. We made the picture black after that news, and everything in between was already recorded.

## What prevents it

- A test about what must not be seen uses a page that nobody can mix up with the allowed one, and looks at the whole result and not at one moment.
- News from the browser comes late. So we keep a piece of video only after we saw that the tab was still on an allowed site.
