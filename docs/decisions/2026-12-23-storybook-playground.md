# The component playground is Storybook on GitHub Pages

- Status: accepted
- Decided by: captain

The owner asked for a playground in the founding brief and has no local machine, so it has to open in a browser. The site starts when the product code exists, after the owner approves the technical plan.

## Why

- One set of examples gives us the playground, the documentation, the accessibility checks and the tests.
- It builds to a static website, and this repository is already public.

## What we rejected

- **Ladle:** starts faster, but has fewer add-ons and its last release is over a year old.
- **Histoire:** its focus is Vue.
- **Our own server:** works too, but is one more thing to keep running.

## What would make us reopen this

Add-ons that do not support Storybook 11, slow builds, or a private repository. GitHub Pages must not run an online business, so the hosted product never moves there.
