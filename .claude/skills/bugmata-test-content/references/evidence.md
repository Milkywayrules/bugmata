# What we know, and where it comes from

Checked on 24 December 2026. Read this when you plan a test or when somebody asks why we do it this way.

## Why the method looks like this

- **One change at a time, one number, a fixed date.** The usual advice for tests on social media, for example from [Sprout Social](https://sproutsocial.com/insights/social-media-experiment/).
- **Lots, inside groups of similar pieces.** Topic changes a result more than wording does. A [matched pair](https://www.growthbook.io/insights/matched-pairs-design-explained-definition-benefits) takes most of that away.
- **Few pieces show only big differences.** We tried the script with invented numbers: finish rates around 35% that differ between topics by about 6 points and between two similar videos by about 5.

  | True difference | Winner found with 8 pairs | With 12 pairs |
  | --- | --- | --- |
  | none | a wrong one in about 10% | a wrong one in about 10% |
  | 3 points | 30% | 39% |
  | 5 points | 53% | 72% |
  | 10 points | 96% | 100% |

  So "we can't tell" is the normal answer for small differences. These are 300 tries for each number, 1,500 in the first row, and our real numbers may vary more.
- **Common tables ask for thousands of visitors.** They are made for clicks on one page. They don't fit ten videos, so we call our results weak.

## Skills we looked at

[ab-testing by Corey Haines](https://github.com/coreyhaines31/marketingskills/tree/main/skills/ab-testing) (MIT) is the best known one. We took its sentence for a hypothesis and its habit of keeping a record of every test. It's made for web pages with a lot of traffic and doesn't cover normal posts, so we wrote our own.
