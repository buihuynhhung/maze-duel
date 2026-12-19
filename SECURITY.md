# Security Policy

## Supported versions

Only the latest release and the `main` branch receive security fixes.

## Reporting a vulnerability

Please do not open a public issue for security problems.

Report them privately through [GitHub's private vulnerability reporting](https://github.com/buihuynhhung/maze-duel/security/advisories/new). Include:

- what the problem is and what an attacker could do with it,
- the steps or a proof of concept to reproduce it,
- the version or commit you tested.

You should get a first reply within 7 days. Once a fix is ready, it will be released and the advisory will be published, with credit to you if you want it.

## Scope

In scope: the game server (`apps/server`), the web app (`apps/web`), shared logic (`packages/core`) and the Docker and Caddy setup in this repository.

Out of scope: problems in your own deployment settings, such as weak organizer passwords or an exposed database file, and denial of service by sheer traffic volume.
