---
title: ADR-0002 PolyForm Noncommercial license
category: rule
purpose: Why the project is licensed PolyForm-Noncommercial-1.0.0.
status: active
updated: 2026-12-07
source: conversation, LICENSE, package.json
confidence: confirmed
verified_at: 2026-12-07
keywords: license, PolyForm-Noncommercial-1.0.0, noncommercial, Required Notice
order: 2
---

# ADR-0002 PolyForm Noncommercial license

> The user requires that the software not be used commercially.

## Decision

PolyForm-Noncommercial-1.0.0, official text in `LICENSE`, preceded by the line
`Required Notice: Copyright 2026 dtbao`. `package.json` carries the SPDX id.

## Rationale

- Written for software and has an SPDX identifier.
- CC BY-NC 4.0 was rejected: Creative Commons advises against its licences for code.
- "All rights reserved" was rejected: it grants no non-commercial use at all.

## Consequences

- The project is source-available, not OSI open source.
- Anyone redistributing must keep the license URL/terms and the Required Notice line.
- The README badge escapes hyphens as `--` for shields.io.
