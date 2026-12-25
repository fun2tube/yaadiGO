# Deploying to the Bluehost VPS

**Decided 2026-12-04:** YaadiGo moves to a Bluehost VPS. It is a Next.js
server app with its own PostgreSQL and Chromium for PDFs, so Bluehost shared or
WordPress hosting cannot run it; a VPS (or dedicated server) can.

The setup is the same as on the Hostinger box (`docs/deploy-vps.md`): the app
and Postgres run as Docker containers behind nginx-proxy, which serves HTTPS
with Let's Encrypt. The difference is that a fresh Bluehost VPS has no
nginx-proxy yet, so `setup-vps.sh bootstrap` installs Docker and starts one.

**What the server needs:** a self-managed VPS with root SSH, Ubuntu 22.04/24.04
or AlmaLinux 8/9, at least **4 GB RAM** (the Next.js build plus Postgres) and
20 GB disk. A cPanel/WHM VPS also works but needs the extra step under
"Ports 80/443 already in use".

## 0. One-time: turn on the deploy workflow

Copy `deploy/deploy-bluehost.workflow.yml` to
`.github/workflows/deploy-bluehost.yml` on `main` (GitHub web: **Add file →
Create new file**, name it `.github/workflows/deploy-bluehost.yml`, paste the
contents, commit). The Actions tab then shows **Deploy to Bluehost**.

## 1. One-time: SSH key for GitHub Actions

On your own computer:
```bash
ssh-keygen -t ed25519 -f ~/.ssh/yaadigo_deploy -C "github-actions deploy" -N ""
ssh-copy-id -i ~/.ssh/yaadigo_deploy.pub root@<BLUEHOST_IP>
ssh-keyscan <BLUEHOST_IP>            # copy this output for BLUEHOST_KNOWN_HOSTS
```

In GitHub: **Settings → Secrets and variables → Actions → New repository
secret**, add:

| Secret | Value |
|---|---|
| `BLUEHOST_HOST` | the VPS IP (Bluehost portal → VPS → server details) |
| `BLUEHOST_SSH_KEY` | the whole contents of `~/.ssh/yaadigo_deploy` (the private key) |
| `BLUEHOST_KNOWN_HOSTS` | the `ssh-keyscan` output above |
| `BLUEHOST_SSH_USER` | only if not `root` (that user needs passwordless sudo) |
| `BLUEHOST_SSH_PORT` | only if SSH is not on port 22 |

Never paste these into chat or commit them.

## 2. Upload the production env file

The app's secrets (`ADMIN_*`, `GEMINI_API_KEY`, `SMTP_URL`, `CRON_SECRET`,
Razorpay, …) go straight to the server, not to GitHub. Easiest is to copy the
one already on the Hostinger box:
```bash
scp root@72.60.202.179:/root/yaadigo.env ./yaadigo.env
scp ./yaadigo.env root@<BLUEHOST_IP>:/root/yaadigo.env
ssh root@<BLUEHOST_IP> 'chmod 600 /root/yaadigo.env'
rm ./yaadigo.env
```
`DATABASE_URL` in it is replaced by the script; leave it as it is.

## 3. Prepare the server and build the app (not live yet)

GitHub → **Actions → Deploy to Bluehost → Run workflow**, from `main`:

1. stage **bootstrap**: installs Docker, the `proxy` network, nginx-proxy and
   the certificate companion, and opens ports 80/443 in the firewall.
2. stage **app**: clones the repo to `/opt/yaadigo-os`, creates the database,
   runs migrations, builds the image (about 10 minutes) and starts it,
   unrouted. Ends with a smoke test inside the container.

## 4. Bring the data over from Hostinger

Skip if starting empty. Do this right before the DNS switch, so no new
enquiries land on the old server after the copy.
```bash
ssh root@72.60.202.179 'bash /opt/yaadigo-os/deploy/setup-vps.sh backup'
# note the two file names it prints, then:
scp root@72.60.202.179:/root/yaadigo-backups/{yaadigo-<stamp>.dump,uploads-<stamp>.tar.gz} .
scp yaadigo-<stamp>.dump uploads-<stamp>.tar.gz root@<BLUEHOST_IP>:/root/
ssh root@<BLUEHOST_IP> 'bash /opt/yaadigo-os/deploy/setup-vps.sh restore /root/yaadigo-<stamp>.dump /root/uploads-<stamp>.tar.gz'
```
Delete the local copies afterwards: they hold customer data.

## 5. Point the domain at Bluehost

Wherever yaadigo.com's DNS is managed, set:

| Type | Name | Value |
|---|---|---|
| A | `@` | `<BLUEHOST_IP>` |
| A | `www` | `<BLUEHOST_IP>` (or CNAME to `yaadigo.com`) |

Leave `api.yaadigo.com` and the other sites pointing at Hostinger. Wait until
`dig +short yaadigo.com` and `dig +short www.yaadigo.com` both return the
Bluehost IP: the certificate is only issued once they do.

## 6. Go live

Actions → Deploy to Bluehost → stage **cutover**. It routes yaadigo.com and
www to the app and the certificate is issued within a minute or two. Then run
stage **schedule** for the nightly backup and weekly restore check.

Sign in at `https://yaadigo.com/admin/login` to check.

Undo the go-live itself: `bash /root/yaadigo-setup.sh unroute` on the server.
It takes yaadigo.com OFFLINE (or back to "Coming Soon"); to fully return, point
DNS back at 72.60.202.179, where the old deploy is untouched.

## Updating

Merge to `main`, then Actions → Deploy to Bluehost → stage **app**. Once cut
over, the new build goes live as soon as it starts (a few seconds of 502).

## Going back a version

Every deploy keeps the version it replaced. Stage **rollback** puts it back in
a few seconds, without a build. The database and photos are not touched, so a
release that changed the tables needs a look first. Running it again brings the
newer version back. Then revert the release on GitHub, because the next
**app** deploys `main` again.

With no version kept, stage rollback says so and changes nothing: revert the
release on GitHub and run stage **app**, which rebuilds it.

## Ports 80/443 already in use (cPanel VPS)

On a cPanel/WHM VPS, Apache owns 80/443 and `bootstrap` stops with the
program it found, changing nothing. Two ways forward:

- **Preferred:** reinstall the VPS as self-managed (no cPanel) from the
  Bluehost portal, if nothing else is hosted on it.
- Keep cPanel: let Apache proxy to the app. Add
  `ports: ["127.0.0.1:3000:3000"]` to the `app` service in
  `deploy/docker-compose.yml`, create the `proxy` network by hand
  (`docker network create proxy`), and in WHM add a proxy include for the
  domain that does `ProxyPass / http://127.0.0.1:3000/` with AutoSSL for the
  certificate. Ask for this to be scripted if you go this way.
