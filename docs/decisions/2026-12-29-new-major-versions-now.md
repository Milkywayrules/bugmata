# We move to Hono 5, Nodemailer 11 and Storybook 11 now

- Status: accepted
- Decided by: owner

We use Hono 5, Nodemailer 11 and Storybook 11. The [technical research](../research/stack-security-hosting/deep-research-brief.md) wanted to wait with Hono 5 and Storybook 11 until they had settled. Its other choices stay.

The packages of Storybook work only in the same version, so Dependabot now proposes them together.

## Why

Our code needed no change for any of them, and the whole staging test passes. An update costs least while nobody depends on us yet, and more of our code would need the old versions later.

## What we rejected

- **Wait until late January:** others would find the first bugs, and Hono 4 gets security fixes until the end of April 2027. But we would do the same work later, with more at risk.

## What would make us reopen this

- One of them causes a problem that its makers do not fix within a week. Then we go back to the version before.
