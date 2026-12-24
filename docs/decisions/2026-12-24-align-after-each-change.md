# A change is finished only when everything says the same

- Status: accepted
- Decided by: owner

After a change or a decision, everything that depends on it is brought in line: skills, guides, docs, code, names, rules, crew members and our internal tools. One skill, [usetarsee-align](../../.claude/skills/usetarsee-align/SKILL.md), does it the same way each time.

- The crew runs it without being asked, in the pull request that makes the change.
- The owner can start it with one casual line that begins with "align". The crew works out the details and asks only when the change itself is unclear.

## Why

Many threads work side by side, so an old rule stays behind easily. The owner should not have to list every place that needs an update.

## What we rejected

- **A reminder in the docs without a fixed map:** each run would check different places.
- **A search alone:** it finds words, but not a table or a limit that follows from the old rule.
- **A separate skill for each repository:** two procedures would drift apart. The private repository only has its own map.

## What would make us reopen this

Runs that cost more time than the wrong places they find.
