---
name: usetarsee-write-like-a-human
description: Writes or fixes text so it sounds like a person, in English or Indonesian. Use when writing or reviewing posts, captions, video text, customer messages, the website or app text, and always before turning English into Indonesian.
---

People will read this text in a feed, a chat or the app. It has to sound like a colleague wrote it. Posts do not announce that AI helped, because that reads as a disclaimer. When someone asks, we say yes, and we turn on a platform's AI label where its rules ask for it.

1. **Name the reader and the place.** One person, one place, such as "a QA in a Jakarta startup, on Threads".
2. **Write each language from the idea, never from the other text.** For Indonesian, read [references/indonesian.md](references/indonesian.md) first, put the English text away, and write what that reader would say to a colleague. The two versions may have different jokes, examples and lengths. Only the facts must match.
3. **Cut what sounds generated.** Go through the list below.
4. **Say it out loud.** Change every sentence that you would not say to a colleague.
5. **Run the check.** `python3 .claude/skills/usetarsee-write-like-a-human/scripts/check_text.py <file>`, or pipe text into it. It finds known phrases only, so a clean result does not prove that the text sounds natural.
6. **Learn from corrections.** When the owner changes a line, add the before and after to the table in `references/indonesian.md`, or to the English one below.

## What sounds generated, in both languages

- An opening that announces instead of saying: "Let's talk about", "Here's the thing".
- "It's not X, it's Y", when nobody claimed X.
- A last line that repeats the lesson.
- Exactly three of everything.
- A question at the end that nobody would answer. Ask something a reader has a story about.
- Big words for small things: seamless, powerful, unlock, game changer.
- Every post with the same shape. Change the length and the opening.

## Rules

- Every post, caption, picture and video comes in both English and Indonesian. If one language is missing, the piece is not finished.
- Never invent an experience, a customer or a number to sound personal.
- Keep names, numbers and quotes exactly as they are.
- Jokes are about the situation, never about QA, developers or beginners as people.
- App text stays short and clear. Jokes and slang stay out of errors, payments and security.

## English corrections

| Before | After | Why |
| --- | --- | --- |
| Swipe for the other four and a short checklist to use before you close a ticket. | The other four are in the slides, plus a checklist for before you close the ticket. | It read like an ad |
