# Changelog

All notable changes to this project are listed here. The format follows [Keep a Changelog](https://keepachangelog.com/en/1.1.0/), and versions follow [Semantic Versioning](https://semver.org/).

## [Unreleased]

### Added

- CONTRIBUTING, SECURITY and Code of Conduct guides.
- Issue and pull request templates.
- Dependabot updates for npm, GitHub Actions, Docker and Go.

### Changed

- Moved GAME_RULES, ARCHITECTURE, PLAN and TASKS into `docs/`.

## [0.1.0] - 2026-12-19

First public version.

### Added

- Real-time maze racing on freshly generated, symmetric mazes (15×15, 21×21, 25×25) with three keys and a central gate.
- Items, switches and doors, with Full map and Fog of war vision modes.
- Practice mode, solo or against an Easy, Medium or Hard bot that follows the same fog rules.
- Friendly 1v1 rooms with room codes, invite links, auto-reconnect, match history and a leaderboard.
- Single-elimination tournaments for 2 to 50 players with BO1, BO3 or BO5, seeding, scheduling and a third-place match.
- Delayed spectating, an operations screen for organizers, audit log, replays and CSV export.
- Accounts and roles, with CLI tools to create organizers, reset passwords and change roles.
- SQLite (WAL) storage with backup and restore commands.
- Docker Compose deployment behind Caddy with automatic HTTPS.
- CI with typecheck, unit tests, build, Playwright end-to-end tests and a Docker image smoke test.
- English and Vietnamese READMEs, MIT license.

[Unreleased]: https://github.com/buihuynhhung/maze-duel/compare/v0.1.0...HEAD
[0.1.0]: https://github.com/buihuynhhung/maze-duel/releases/tag/v0.1.0
