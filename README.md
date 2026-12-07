# underling

![Version](https://img.shields.io/badge/version-v0.0.1-blue)
![License](https://img.shields.io/badge/license-PolyForm--Noncommercial--1.0.0-green)
![MCP](https://img.shields.io/badge/MCP-server-8A2BE2)
![Node](https://img.shields.io/badge/Node-22%2B-339933)

Claude Code plugin that delegates self-contained coding tasks to a local LLM subagent over an OpenAI-compatible endpoint via MCP.

## Background

<!-- Why this exists: the problem, who it is for, and what makes it different from
the obvious alternatives. Two or three short paragraphs. -->

underling is a MCP server by dtbao.

## Install

### Requirements

| Tool | Version | Notes |
|------|---------|-------|
| Node.js | 22+ |  |

### From source

```bash
git clone <repository-url>
cd underling
npm install
```

## Usage

```bash
npm run build
```

```text
Register the built server with an MCP client; it speaks stdio.
```

## Build from source

```bash
npm run build
```

Run the same checks CI runs before opening a pull request:

```bash
npm test
```

The CI workflow is the authoritative build recipe.

## Project structure

```text
src/           one module per tool: a handler plus its schema
docs/          changelog, release script, memory bank
```

Application code is organised as modules of functions — one concern per module, no god-classes.

## Contributing

1. Branch from `developing` as `feat/<name>` or `fix/<name>`; `main` holds released
   code only.
2. Commit with [Conventional Commits](https://www.conventionalcommits.org/) and note
   the change in [`docs/CHANGELOG/Unreleased.md`](docs/CHANGELOG/Unreleased.md).
3. Make sure the checks above pass, then open a pull request against `developing`.

Releases follow [Semantic Versioning](https://semver.org/) and are cut with
`python docs/scripts/tool-release.py vX.Y.Z`; each one has its notes in
[`docs/CHANGELOG/`](docs/CHANGELOG/). [CLAUDE.md](CLAUDE.md) holds the full rules.

## License

[PolyForm-Noncommercial-1.0.0](LICENSE) © 2026 dtbao
