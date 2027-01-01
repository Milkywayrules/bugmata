---
name: bugmata-write-like-a-human
description: Writes or fixes text so it sounds like a person, in English or Indonesian. Use when writing or reviewing posts, captions, video text, customer messages, the website or app text, and always before turning English into Indonesian.
---

People will read this text in a feed, a chat or the app. It has to sound like a colleague wrote it. Posts do not announce that AI helped, because that reads as a disclaimer. When someone asks, we say yes, and we turn on a platform's AI label where its rules ask for it.

1. **Name the reader and the place.** One person, one place, such as "a QA in a Jakarta startup, on Threads".
2. **Write each language from the idea, never from the other text.** For Indonesian, read [references/indonesian.md](references/indonesian.md) first, put the English text away, and write what that reader would say to a colleague. The two versions may have different jokes, examples and lengths. Only the facts must match. For an Indonesian caption, post or reply on social media, also follow [references/netizen.md](references/netizen.md).
3. **For posts, videos and jokes, give it a speaker.** Skip this step for app text, errors, payments, security and customer messages, which stay short and clear. Decide who says this line, how they feel right now and what they want from the other person. Then follow [Sound like somebody](#sound-like-somebody). For a video, or a post that has to stop somebody, pick an opening from [references/openings.md](references/openings.md). For a script with people in it, read [references/funny-stories.md](references/funny-stories.md) first.
4. **Cut what sounds generated.** Go through the list below.
5. **Say it out loud.** Change every sentence that you would not say to a colleague.
6. **Run the check.** `python3 .claude/skills/bugmata-write-like-a-human/scripts/check_text.py <file>`, or pipe text into it. It finds known phrases only, so a clean result does not prove that the text sounds natural.
7. **Learn from corrections.** When the owner changes a line, add the before and after to the table in `references/indonesian.md`, or to the English one below. These files are the source. A document or page made for the owner only shows them, so nothing may live there alone.

## Sound like somebody

Removing the signs of generated text only makes it clean. Clean text can still sound like nobody. Our own first scripts passed every check and still sounded like a machine, because every line was a short, complete and slightly wise sentence.

- **Let people react before they explain.** "Huh. Wait. It did ask." comes before the conclusion.
- **Let them be petty, tired, proud or wrong.** A line needs an opinion, not only information.
- **Leave sentences unfinished** when the other person already understands, and let people interrupt.
- **Use what people really type at work:** "any update on this?", "just rerun it", "udah aku chat, nggak dibales". Take the joke from that sentence, not from a clever comparison.
- **Pick the exact small thing.** "14 photos and one is a cat" is funnier than "many useless screenshots".
- **Mix the lengths.** A whole text of short sentences sounds like a trailer. Put a long, breathless one next to a single word.
- **Give each character their own way to talk.** Cover the names. If you can't tell who is speaking, rewrite.
- **Stop at the joke.** Don't add a line that explains it or teaches something.
- **For a new tone, show the owner a few lines first,** as before and after, and rewrite the rest when they agree.
- **A tagline is a sentence that somebody would say in the office.** If a friend would answer "what does that even mean?", drop it.

## What sounds generated, in both languages

- An opening that announces instead of saying: "Let's talk about", "Here's the thing".
- "It's not X, it's Y", when nobody claimed X.
- A last line that repeats the lesson.
- Exactly three of everything.
- A question at the end that nobody would answer. Ask something a reader has a story about.
- Big words for small things: seamless, powerful, unlock, game changer.
- Every post with the same shape. Change the length and the opening.
- Pairs that mirror each other, such as "One builds it. Another one breaks it."
- A narrator's fragments used as jokes: "It opened." "And they were gone." One in a text is enough.
- A noun that does a person's job: "The cat has no comment."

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
| The problem was in our own test. | Huh. Okay, so that one's on us. | Nobody was embarrassed |
| Usually, people just run me again. | And everyone goes, eh, just rerun it. | Now you can hear them |
