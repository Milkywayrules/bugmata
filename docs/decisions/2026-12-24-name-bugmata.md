# The product is called bugmata

- Status: accepted
- Decided by: owner

The name is **bugmata**: one word, always in lowercase, also at the start of a sentence. The domain is bugmata.com. It replaces [usetarsee](2026-12-23-name-usetarsee.md).

## Why

- "Tarsee" is a registered trademark in the Philippines until July 2036. Its classes include online software for travel booking. Our old name contained the whole word.
- "Mata" is Indonesian for "eye", which fits the big eyes of [our mascot](2026-12-23-tarsier-mascot.md). "Bug" says what the product is about in both languages.
- One word serves as the domain, the package name and the command, without "use" in front.

On 24 December 2026 the owner found no conflict in the Indonesian register and in WIPO's Global Brand Database, and the US register had no exact match. This is not legal advice.

## What changes

Everything, at once: the interface, package names, the command, database roles, the ids of the capture and report formats, the prefix of project tokens (now `bgm_`), the development id of the extension in Firefox, the image names and the GitHub repository. The merged migrations were edited in place, which is safe this one time because nothing is deployed and there is no data to keep. The id of the extension in Chrome comes from a key and stays the same.

A development setup starts again with an empty database, storage and sign-in. Nothing was moved from the old names. Whoever ran a development build should remove the old extension.

Older decisions, lessons and dated research keep the old name, because they describe the past.

## What we rejected

The owner had [passed over Bugmata](2026-12-23-name-usetarsee.md#what-we-rejected) the first time, before the registers were searched.

- **Keeping usetarsee:** the risk would grow with every post and every customer.
- **Tangkasi, Jejakbug, Reprowl and Reprosee:** the owner did not like them.

## What would make us reopen this

- Somebody with an older right to a similar name for software objects.
- The domain bugmata.com turns out not to be available.
