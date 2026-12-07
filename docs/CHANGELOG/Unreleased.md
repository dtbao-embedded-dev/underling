# Unreleased

> Write every change here as it lands, so the release does not have to be
> reconstructed from git history later. `docs/scripts/tool-release.py` renames this
> file to `<tag>.md` at release time and leaves a fresh copy of this skeleton behind.

### Added

- Usage log: every delegation is appended to `~/.underling/usage.jsonl` with its
  working directory, task key, status, the tokens the local model read and wrote,
  and the size of the task text, so you can see how much output the local model
  took off the calling model. `status` sums it per working directory. New keys
  `usage_log` (`off` disables it) and `max_failures`.
- `outcome` tool and `task_key` argument: the caller reports each review as pass
  or fail; after `max_failures` (3) failed attempts on one task in one working
  directory the task is logged as escalated and handed back to the caller instead
  of being retried on the local model.
- Delegate results report the local model's token use (`local tokens: N out, M in`).

### Changed

### Fixed

### Removed
