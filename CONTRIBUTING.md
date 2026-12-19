# Contributing to Maze Duel

Thanks for your interest in Maze Duel. Bug reports, ideas and pull requests are all welcome. You can write in English or Vietnamese.

## Reporting a bug or asking for a feature

Open an [issue](https://github.com/buihuynhhung/maze-duel/issues/new/choose) and pick the matching template. For bugs, include the steps to reproduce, the game mode, your browser and OS, and any errors from the browser console or server log.

Please do not report security problems in public issues. See [SECURITY.md](SECURITY.md).

## Setting up

You need Node.js 22.13 or newer and npm.

```sh
npm ci
npm run dev
```

The web app opens at <http://localhost:5173> and talks to the server on port 3001. See the [Development](README.md#development) section of the README for every command.

## Making a change

1. Fork the repository and create a branch from `main`.
2. Keep each pull request focused on one change.
3. Put shared game logic in `packages/core`, server code in `apps/server` and UI code in `apps/web`. [docs/ARCHITECTURE.md](docs/ARCHITECTURE.md) explains how the parts fit together.
4. Add or update tests: Vitest unit tests next to the code (`*.test.ts`), Playwright tests in `tests/`.
5. If you change gameplay, update [docs/GAME_RULES.md](docs/GAME_RULES.md). If you change a command or setting, update both `README.md` and `README.vi.md`.
6. Add a line under `Unreleased` in [CHANGELOG.md](CHANGELOG.md).

## Before you open a pull request

Run the same checks as CI:

```sh
npm run typecheck
npm test
npm run build
npx playwright install chromium
npm run test:e2e
```

CI also builds and smoke-tests the Docker image.

## Commit messages

Write a short summary in the imperative mood, such as "Keep a queued tap when the server tick runs past the input lease". Add a body when the reason for the change is not obvious.

## Code of Conduct

This project follows the [Code of Conduct](CODE_OF_CONDUCT.md). By taking part, you agree to follow it.

## License

By contributing, you agree that your contributions are licensed under the [MIT License](LICENSE).
