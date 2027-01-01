# RoadWatch — CD Pipeline Setup Guide

This document explains how to provision a staging server and activate the GitHub Actions
Continuous Deployment pipeline so that every push to `main` that passes CI automatically
deploys to staging.

---

## Architecture overview

```
GitHub main branch
    │
    ▼
CI workflow (ci.yml)           ← existing, unchanged
    │ on success
    ▼
CD workflow (cd.yml)
    ├── Gate (CI passed + STAGING_DEPLOY_ENABLED=true)
    ├── Build → push images to GHCR
    ├── Deploy → SSH to staging server, pull + restart
    ├── Health check → /v1/health, /v1/ready, /login
    └── Notify on failure
```

Images are pushed to GitHub Container Registry (GHCR) — free for public repos, 500 MB
free for private. No external registry account is needed.

---

## Step 1 — Provision a staging server

You need a Linux server with Docker installed. Cheapest suitable options (all free tier or
under $6/month):

| Provider | Plan | Notes |
|----------|------|-------|
| **Oracle Cloud Free Tier** | 4 vCPU / 24 GB ARM | Permanently free, best value |
| **DigitalOcean Droplet** | $6/mo Basic (1 vCPU, 1 GB) | 2 GB minimum recommended |
| **Hetzner CAX11** | €3.79/mo (2 vCPU ARM, 4 GB) | Best EU price |
| **AWS EC2 t2.micro** | Free tier 12 months | 1 vCPU, 1 GB |

### Minimum requirements

- Ubuntu 22.04 or 24.04 LTS
- 2 GB RAM (4 GB recommended for vision inference)
- Docker Engine 24+
- TCP ports 80 and 443 open in firewall
- A public IP or hostname

### Server setup commands (run once as root)

```sh
# Install Docker
curl -fsSL https://get.docker.com | sh
usermod -aG docker ubuntu          # replace 'ubuntu' with your user

# Install Caddy (TLS termination)
apt install -y debian-keyring debian-archive-keyring apt-transport-https
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/gpg.key' \
  | gpg --dearmor -o /usr/share/keyrings/caddy-stable-archive-keyring.gpg
curl -1sLf 'https://dl.cloudsmith.io/public/caddy/stable/debian.deb.txt' \
  | tee /etc/apt/sources.list.d/caddy-stable.list
apt update && apt install -y caddy

# Create app directory
mkdir -p /opt/roadwatch
chown ubuntu:ubuntu /opt/roadwatch

# Authenticate GHCR (replace with your GitHub username and a PAT with read:packages)
echo "YOUR_GITHUB_PAT" | docker login ghcr.io -u YOUR_GITHUB_USER --password-stdin
```

---

## Step 2 — Point a domain at your server

1. Buy or use an existing domain (Namecheap, Cloudflare, etc.)
2. Create an **A record**: `staging.yourdomain.com` → `YOUR_SERVER_IP`
3. Wait for DNS to propagate (usually < 5 minutes with Cloudflare proxy off)

If you do not have a domain, use the server's public IP directly and skip HTTPS for now
(set `STAGING_APP_ORIGIN=http://YOUR_IP:3000` and remove the Caddy step).

---

## Step 3 — Configure MongoDB Atlas for staging

1. Log in to https://cloud.mongodb.com
2. Go to **Security → Network Access → Add IP Address**
3. Add your staging server's **outbound IP** (not 0.0.0.0/0)
4. Create a database user: **Security → Database Access → Add New Database User**
   - Username: `roadwatch_staging`
   - Password: generate 24+ random chars
   - Role: `readWrite` on database `roadwatch`
5. Copy the connection string from **Database → Connect → Drivers**:
   ```
   mongodb+srv://roadwatch_staging:PASSWORD@cluster0.igwx8in.mongodb.net/roadwatch?retryWrites=true&w=majority&appName=Cluster0
   ```

---

## Step 4 — Generate secrets

Run these commands locally to generate strong secrets:

```sh
# Session secret (32 bytes hex)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"

# Vision service key (32 bytes hex)
node -e "console.log(require('crypto').randomBytes(32).toString('hex'))"
```

---

## Step 5 — Add GitHub Secrets

Go to: **GitHub → your repo → Settings → Secrets and variables → Actions → New repository secret**

### Required secrets

| Secret name | Description | Example value |
|-------------|-------------|---------------|
| `STAGING_HOST` | Server IP or hostname | `203.0.113.10` |
| `STAGING_USER` | SSH login user | `ubuntu` |
| `STAGING_SSH_KEY` | Full private SSH key | `-----BEGIN OPENSSH PRIVATE KEY-----...` |
| `STAGING_APP_ORIGIN` | Public HTTPS URL | `https://staging.yourdomain.com` |
| `STAGING_DB_URL` | Atlas connection string | `mongodb+srv://user:pass@cluster0.../roadwatch?...` |
| `STAGING_ADMIN_EMAIL` | Admin account email | `admin@yourdomain.com` |
| `STAGING_ADMIN_PASS` | Admin password (≥16 chars) | `g3N#xRp...` |
| `STAGING_SESSION_SECRET` | 32-byte hex string | `a1b2c3d4...` (64 hex chars) |
| `STAGING_VISION_KEY` | 32-byte hex string | `e5f6a7b8...` (64 hex chars) |

### Optional secrets (leave blank to disable the feature)

| Secret name | Description |
|-------------|-------------|
| `STAGING_S3_BUCKET` | S3 bucket name for evidence (leave blank for local storage) |
| `STAGING_S3_REGION` | AWS/R2 region |
| `STAGING_S3_KMS_KEY` | KMS key ARN for server-side encryption |
| `STAGING_SENTRY_DSN` | Sentry DSN for error tracking |

### How to add the SSH key

```sh
# On your local machine — generate a deploy key pair
ssh-keygen -t ed25519 -C "roadwatch-staging-deploy" -f ~/.ssh/roadwatch_staging

# Copy public key to server (run on your local machine)
ssh-copy-id -i ~/.ssh/roadwatch_staging.pub ubuntu@YOUR_SERVER_IP

# Copy private key content into GitHub secret STAGING_SSH_KEY
cat ~/.ssh/roadwatch_staging
# Paste the entire output (including -----BEGIN/END----- lines)
```

---

## Step 6 — Add GitHub Variable to enable deployment

Go to: **GitHub → your repo → Settings → Secrets and variables → Actions → Variables → New repository variable**

| Variable name | Value |
|---------------|-------|
| `STAGING_DEPLOY_ENABLED` | `true` |

This acts as a master switch. Set it to anything other than `true` to pause all deployments
without removing secrets.

---

## Step 7 — Trigger the first deployment

```sh
# Push any change to main (or trigger manually)
git commit --allow-empty -m "chore: trigger first CD deploy"
git push origin main
```

Or go to: **GitHub → Actions → Deploy to Staging → Run workflow**

Watch the workflow at: https://github.com/shrawaniGawade/roadwatch/actions

---

## Files created by this setup

| File | Purpose |
|------|---------|
| `.github/workflows/cd.yml` | CD pipeline — build, push, deploy, health check |
| `.github/workflows/ci.yml` | CI pipeline — unchanged |
| `compose.staging.yaml` | Compose override for staging (GHCR images + Caddy) |
| `infra/Caddyfile.staging` | Caddy TLS config for staging domain |
| `docs/CD-SETUP.md` | This file |

---

## Pipeline stages

```
CI (ci.yml) ─── on push/PR to any branch ──────────────────────────────
  1. Start MongoDB replica set
  2. npm ci + uv install
  3. npm run build (NODE_ENV=production)
  4. npm test (unit)
  5. npm run test:vision (Python)
  6. npm run test:integration
  7. npm run test:e2e (Playwright)
  8. npm audit

CD (cd.yml) ─── only when CI passes on main ────────────────────────────
  1. Gate  — CI succeeded AND STAGING_DEPLOY_ENABLED=true
  2. Build — docker buildx → push to GHCR (app + vision images)
  3. Deploy — SSH to server, pull new images, docker compose up -d
  4. Health check — poll /v1/health, /v1/ready, /login (2-minute timeout)
  5. Notify — summarise result in GitHub Actions job summary
```

---

## What is never exposed

- `STAGING_DB_URL`, `STAGING_SESSION_SECRET`, `STAGING_ADMIN_PASS` and all other secrets
  are injected as GitHub Actions masked secrets. They never appear in logs.
- The `.env.staging` file is written in the runner's ephemeral workspace and deleted after
  the run. It is never committed to git.
- The `compose.atlas.yaml` and `compose.staging.yaml` files contain no credential values —
  only references to environment variables.
- `GITHUB_TOKEN` (used for GHCR push) is the runner's auto-generated token, not a PAT.
  It has `packages:write` scope added only in `cd.yml`.

---

## Troubleshooting

### `STAGING_DEPLOY_ENABLED is not 'true'`
Set the GitHub **Variable** (not secret) `STAGING_DEPLOY_ENABLED` to `true`.

### `Missing required secrets`
Check Settings → Secrets and variables → Actions and add the listed secrets.

### `Health check: /v1/ready → database: disconnected`
The Atlas IP allowlist does not include your staging server IP.
Run on the server: `curl ifconfig.me` and add the output to Atlas Network Access.

### `SSH: Connection refused`
- Confirm port 22 is open in your server's firewall
- Confirm `STAGING_USER` and `STAGING_HOST` are correct
- Confirm the public key from `STAGING_SSH_KEY` is in `~/.ssh/authorized_keys` on the server

### Docker image pull fails on server
The server needs GHCR credentials:
```sh
echo "YOUR_GITHUB_PAT" | docker login ghcr.io -u YOUR_GITHUB_USER --password-stdin
```

### Services restart but web returns 502
Caddy is running but the web container hasn't started yet. Check:
```sh
docker compose logs web --tail=50
```

---

## Rollback

Each deployment pushes two image tags:
- `staging-latest` — always points to the newest deploy
- `sha-<commit>` — pinned to the exact commit

To roll back to a previous commit:
```sh
ssh ubuntu@YOUR_SERVER_IP
cd /opt/roadwatch

# Find previous sha tag (from GitHub Actions run history)
APP_IMAGE=ghcr.io/shrawanigawade/roadwatch-app:sha-PREVIOUS_SHA
VISION_IMAGE=ghcr.io/shrawanigawade/roadwatch-vision:sha-PREVIOUS_SHA

docker compose --env-file .env.staging \
  -f compose.yaml -f compose.atlas.yaml -f compose.staging.yaml \
  up -d --no-build
```

---

## GitHub Actions cost

All steps use `ubuntu-latest` runners.
- CI: ~2 min 30 s per run
- CD: ~8–12 min per deploy (GHCR cache keeps it fast after the first build)
- GitHub Free plan includes 2,000 CI/CD minutes per month — well within limits for a
  single-developer project with 5–10 pushes per day.
