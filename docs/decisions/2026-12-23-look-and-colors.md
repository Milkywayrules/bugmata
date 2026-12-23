# Yellow is for people, indigo for AI, red-orange only for bugs

- Status: accepted
- Decided by: owner

The owner approved the look and asked for color values that are ours and not copied from the reference image.

| Color | Value | Means |
| --- | --- | --- |
| Yellow | `#fccf08` | A person's turn, and the main action |
| Indigo | `#2f1da9` | AI |
| Red-orange | `#f64b2b` | The bug, and nothing else |

A word and an icon always say the same thing as the color. Dark text goes on yellow, and yellow is never text on white. Headings use Gabarito, text uses Atkinson Hyperlegible Next, and corners start at 12 px.

All values for light and dark are in [theme.css](../research/design-system-onboarding/theme.css). It is the one source until the product code has its own copy.

## Why

- Everyone can see whose turn it is, whether a person or an AI fixes the bug.
- The three colors stay apart in our simulation of the common kinds of color blindness.
- All text pairs that we checked meet WCAG 2.2 AA in both themes.

The [design research](../research/design-system-onboarding/deep-research-brief.md) has the details.

## What we rejected

The exact values of the reference image, its logo and its cat. Also color without words, because the evidence for giving AI its own color is mixed.

## What would make us reopen this

People who cannot say what the colors mean, or who read yellow as a warning.
