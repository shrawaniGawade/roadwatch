# Contributing to RoadWatch

Thank you for contributing to RoadWatch! This guide covers local setup, branching and commit conventions, and what to check before opening a pull request.

## Prerequisites

- **Node.js 24** (`package.json` specifies `>=22`; CI runs Node 24)
- **Python 3.12** and **uv**
- **npm**
- **MongoDB 7+** (CI uses MongoDB 8.0 as a replica set `rs0`)

## Development Setup

1. Fork and clone the repository:
   ```sh
   git clone https://github.com/<your-username>/roadwatch.git
   cd roadwatch
   ```
2. Install Node dependencies and create the local environment:
   ```sh
   npm run setup
   ```
   To install dependencies matching the lockfile without running the full setup script:
   ```sh
   npm ci
   uv venv --python 3.12 .venv
   uv pip install --python .venv/bin/python --require-hashes -r requirements-dev.lock
   uv pip install --python .venv/bin/python --no-deps -e services/vision -e services/edge
   node scripts/setup.mjs --env-only
   ```
3. Start the application locally:
   ```sh
   npm run dev
   ```
   - Web app: **http://localhost:3000**
   - API: port **3001**
   - Vision service: port **8001**
   - MongoDB: port **27017**

   Generated local credentials are written to `.local/credentials.txt` (excluded from Git). Do not commit `.env`, secrets, evidence media, model weights, or local database files.

## Branch Naming Conventions

Create a new branch from the default branch using one of these prefixes:

- `feature/<short-description>` — new features or enhancements (e.g., `feature/export-csv-filters`)
- `fix/<short-description>` — bug fixes (e.g., `fix/defect-priority-null-width`)
- `docs/<short-description>` — documentation and contributor guides (e.g., `docs/contributing-guide`)

## Commit Message Format

Keep commit messages concise and written in the imperative mood, using a conventional prefix:

```text
<type>: <short imperative summary>
```

Common types:
- `feat:` — a new feature
- `fix:` — a bug fix
- `docs:` — documentation changes
- `test:` — adding or updating tests
- `refactor:` — code changes that neither fix a bug nor add a feature
- `chore:` — tooling, CI, or maintenance tasks

Example: `docs: add CONTRIBUTING.md and PR/issue templates`

## Verification

Run the checks relevant to your change before opening a PR (see `.github/workflows/ci.yml` for the full CI pipeline):

```sh
npm run build            # Build domain, storage, api, and web workspaces
npm run typecheck        # Type-check workspaces
npm test                 # Unit tests across workspaces
npm run test:vision      # Python vision and edge tests (.venv/bin/python -m pytest)
```

With the local application running (`npm run dev`):

```sh
npm run test:integration # API integration and contract tests
npx playwright install chromium
npm run test:e2e         # End-to-end browser tests
```

## Pull Request Checklist

Before requesting review, confirm that:

- [ ] Your branch follows the naming convention (`feature/`, `fix/`, or `docs/`).
- [ ] The PR stays focused on a single issue or change and links the related issue (e.g., `Closes #123`).
- [ ] Relevant verification checks (`npm run build`, `npm test`, `npm run test:vision`, `test:integration`, `test:e2e`) were run, and the PR states honestly what could not be run.
- [ ] No secrets, `.env` files, evidence media, model weights, or local database files are included.
- [ ] Documentation is updated if setup, APIs, or workflows changed.
