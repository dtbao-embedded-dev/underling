---
title: No copied third-party source or upstream attribution
category: rule
purpose: Implementation is written fresh; no file names or links the studied reference design.
status: active
updated: 2026-12-07
source: conversation
confidence: confirmed
verified_at: 2026-12-07
keywords: attribution, third-party code, clean implementation, UNDERLING_ prefix
order: 2
---

# No copied third-party source or upstream attribution

> Write every line of underling yourself; never paste external source and never name the design it was studied from.

## When this applies

Any change to source, docs, changelog, commit messages or this memory bank.

## The rule

1. Take ideas and architecture only (agent loop, concurrency gate, sandboxed
   working directory). Do not copy code: the design studied before scaffolding
   had no licence, so its code is all-rights-reserved.
2. Do not name, link or credit that design anywhere in the repository (user
   decision, 2026-12-07).
3. Use the project's own identifiers: environment variables are prefixed `UNDERLING_`.

## Example

Do: implement a semaphore from the requirement "bound concurrent delegations".
Don't: paste a ready-made agent loop from another repository.
