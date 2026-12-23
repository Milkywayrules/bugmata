# Brand

The usetarsee logo and its mascot, a yellow [tarsier](../docs/decisions/2026-12-23-tarsier-mascot.md). These files have [their own license](LICENSE.md).

## Logo

<picture>
  <source media="(prefers-color-scheme: dark)" srcset="logo/logo-on-dark.svg">
  <img src="logo/logo-on-light.svg" alt="The word usetarsee, with a yellow tarsier peeking around its last letter" width="560">
</picture>

| Use | On a light background | On a dark background |
| --- | --- | --- |
| Logo | [logo-on-light.svg](logo/logo-on-light.svg) | [logo-on-dark.svg](logo/logo-on-dark.svg) |
| Wordmark without the tarsier | [wordmark-on-light.svg](logo/wordmark-on-light.svg) | [wordmark-on-dark.svg](logo/wordmark-on-dark.svg) |

Where the logo would be too small to read, use the square icon instead.

## Mascot

| Moment | File |
| --- | --- |
| General use | [tarsier.svg](mascot/tarsier.svg) |
| Large illustrations, holding a text cursor | [tarsier-cursor.svg](mascot/tarsier-cursor.svg) |
| QA is recording a bug | [tarsier-recording.svg](mascot/tarsier-recording.svg) |
| A bug is being reproduced | [tarsier-reproducing.svg](mascot/tarsier-reproducing.svg) |
| QA confirmed the fix | [tarsier-fix-confirmed.svg](mascot/tarsier-fix-confirmed.svg) |
| A bug could not be reproduced | [tarsier-could-not-reproduce.svg](mascot/tarsier-could-not-reproduce.svg) |
| The report list is empty | [tarsier-no-bugs-yet.svg](mascot/tarsier-no-bugs-yet.svg) |
| Secrets were removed from a report | [tarsier-secrets-hidden.svg](mascot/tarsier-secrets-hidden.svg) |

Place the mascot on a light or colored background. On near-black its outlines disappear.

## Icons

`icons/` has the extension icon as SVG and PNG at 16, 32, 48 and 128 px. The 16 px version is a separate, simpler drawing that keeps only the eyes, so do not scale another size down to it.

## Colors

The drawings use the brand values from [the look and colors decision](../docs/decisions/2026-12-23-look-and-colors.md), plus pink `#fc9e8c`, lilac `#bab2f5` and sand `#fbe5ca`.

In the interface, yellow, indigo and red-orange each have a meaning. Inside a drawing they are only paint, so always put words next to a drawing that shows a state.

The letters are outlines of Gabarito ExtraBold, so no font needs to be installed.
