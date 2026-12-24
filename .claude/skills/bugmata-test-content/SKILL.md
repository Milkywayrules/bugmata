---
name: bugmata-test-content
description: Compares versions of posts, videos, captions or page text (A/B test) and says what the result allows us to conclude. Use when somebody wants to try several styles, openings or wordings, asks which version works better, or wants to read the results of labelled content.
---

With few pieces and a small audience, most differences happen by chance. A good test here is simple, labelled and patient.

1. **Write the question as one sentence.** "Because we saw …, we think … will make more people …, and we measure …". One question decides one test.
2. **Pick the kind of test** from the table below.
3. **Choose one number that decides,** before anything goes out. For a video that is usually the share of people who finish it. Openings are judged by who is still there after three seconds. Shares and saves are a second look, and likes are not a goal.
4. **Give every piece its labels.** The tested label has two or three values. Other things that may matter, such as topic, opening and time slot, get labels too, but they don't decide this test.
5. **Draw lots.** Group similar pieces, at least as many in a group as there are values, then let the script choose who gets which value: `python3 .claude/skills/bugmata-test-content/scripts/ab.py assign <pieces.csv> --values a,b --seed 1`. Never give a style to the pieces where it "fits best", because then the topic wins and not the style. The script warns when a draw can never answer the question.
6. **Write the plan** with the [template](references/templates.md), including the date on which we look. Looking earlier is fine for broken posts and not for picking a winner.
7. **Read the result** with `ab.py compare <results.csv>`, when each piece has one score. Compare inside one platform and one language only. It compares similar pieces with each other, so keep the groups in the file. For yes or no per visitor, such as a click on a page, use a test for shares.
8. **Write down what we learned,** also when nothing won, and then change the next batch.

## Which kind of test

| Situation | Test | How sure it can be |
| --- | --- | --- |
| The platform can show versions of the same piece to different people | Same piece, two versions, on that platform | Good |
| It can't, and we have many pieces | Different pieces, one label each, by lot | Weak. Finds big differences only |
| Text on our own page, with enough visitors | Same page, two versions. The script here doesn't read this one | Good |
| Fewer than five pieces for each of two values, or six for each of three, in groups that hold all the values | No test yet. Collect more, or ask three people from the audience to read it out loud | An opinion, and we call it that |

Look up what the platform offers before you plan, because it changes every few months. Why we do it this way, and how much a small test can show, is in [references/evidence.md](references/evidence.md).

## Reading the result

| We see | We say | We do |
| --- | --- | --- |
| Clear difference on the chosen number, and the second numbers don't disagree | "a works better here, for now" | Use it for most pieces and keep some of the other one |
| Small or mixed difference | "We can't tell" | Keep what is easier to make, or test something bolder |
| One piece did ten times better than all others | "One hit, not a style" | Look at that piece alone. The script compares ranks for this reason |
| A style gets complaints | Stop that style | Don't wait for the date |

## Rules

- One piece carries one version. Don't post the same video twice on one account to compare it, because platforms may limit repeated content and people notice. The exception is a platform's own test tool.
- Three values need more pieces for each value than two do. Start with the two that differ the most, unless the owner asks for all.
- The script names a winner when shuffled labels give such a difference in fewer than 10% of tries. So about one test in ten finds a winner that isn't there. Repeat a test before a big decision.
- A label is stored with the piece and stays the same after it's out.
- Never invent a number, and always say how many pieces a result comes from.
- A test never changes the limits: honesty, safety, prices and what the owner has to approve stay the same in every version.
- Plans and results of marketing tests go to the private repository. This skill holds only the method.
