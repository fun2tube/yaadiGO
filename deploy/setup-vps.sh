#!/usr/bin/env bash
# YaadiGo on a Linux VPS, as Docker containers behind a shared nginx-proxy
# (jwilder/nginx-proxy + acme-companion, network "proxy"). On the Hostinger box
# that proxy already exists; on a fresh server (the Bluehost VPS) `bootstrap`
# installs Docker and starts one. Runbooks: docs/deploy-vps.md (Hostinger) and
# docs/deploy-bluehost.md (Bluehost).
#
#   bash setup-vps.sh bootstrap  fresh server only: Docker, the proxy network, nginx-proxy + HTTPS
#   bash setup-vps.sh inspect    read-only: containers, routing, ports
#   bash setup-vps.sh app        clone or update, env, database, migrate, build, start
#   bash setup-vps.sh cutover    route yaadigo.com to the app, retire "Coming Soon"
#   bash setup-vps.sh rollback   put the version before the last deploy back, without a build
#   bash setup-vps.sh unroute    undo cutover: TAKES yaadigo.com OFFLINE, "Coming Soon" comes back
#   bash setup-vps.sh backup         dump the database and photos to /root/yaadigo-backups
#   bash setup-vps.sh restore-check  restore the newest dump into a scratch database
#   bash setup-vps.sh schedule       install the nightly backup, weekly check and hourly follow-ups (cron)
#   bash setup-vps.sh follow-ups     run the CRM follow-up job once (chasers, SLA alerts, outbox)
#   bash setup-vps.sh set-secrets    store KEY=value settings from stdin in the env file (used by the workflow)
#   bash setup-vps.sh restore DUMP [UPLOADS_TGZ]  load a backup (e.g. from the old server)
#
# Every stage is safe to run again. `app` never changes what yaadigo.com serves:
# a new build only goes live through `cutover` (or, once cut over, by being
# recreated with the routing it already has).
set -euo pipefail

APP_DIR=/opt/yaadigo-os
REPO=https://github.com/fun2tube/yaadiGO.git
BRANCH="${BRANCH:-main}"
DB_PASSWORD_FILE=/root/yaadigo-db-password
# The production secrets (Razorpay, Gemini, ADMIN_*, ...) uploaded from the
# owner's machine. DATABASE_URL in it is replaced; Supabase keys are dropped.
ENV_SOURCE="${ENV_SOURCE:-/root/yaadigo.env}"
HOSTS="${HOSTS:-yaadigo.com,www.yaadigo.com}"
# The address the box's existing yaadigo.com certificate was issued to.
LETSENCRYPT_EMAIL="${LETSENCRYPT_EMAIL:-info@yaadigo.com}"
# The "Coming Soon" container (/home/super-admin/yaadigo-frontend) on the
# Hostinger box. Absent on a fresh server, where cutover simply skips it.
OLD_CONTAINER="${OLD_CONTAINER:-yaadigo-frontend}"
APP_IMAGE=yaadigo-os-app
# Which commit is running; `.previous` beside it names the one kept for rollback.
BUILD_FILE="${BUILD_FILE:-/root/yaadigo-build}"
BACKUP_DIR=/root/yaadigo-backups
KEEP_DAYS=14
# Off-server copy (optional, off until set). A backup on the same disk as the
# database is lost with the server. Set both to turn it on:
#   BACKUP_REMOTE           an rclone destination, e.g. "b2:yaadigo-backups"
#   BACKUP_PASSPHRASE_FILE  root-only file holding the encryption passphrase
# Copies are encrypted with gpg before they leave the box.
# Or put them in /root/yaadigo-backup.env (mode 600), read here.
[ -f /root/yaadigo-backup.env ] && . /root/yaadigo-backup.env
BACKUP_REMOTE="${BACKUP_REMOTE:-}"
BACKUP_PASSPHRASE_FILE="${BACKUP_PASSPHRASE_FILE:-/root/.yaadigo-backup-passphrase}"

log() { printf '\n\033[1m== %s\033[0m\n' "$*"; }
# The Hostinger box has the standalone docker-compose v2 binary, not the CLI
# plugin. Before `bootstrap` there may be neither; only bootstrap runs then.
if docker compose version >/dev/null 2>&1; then COMPOSE=(docker compose); else COMPOSE=(docker-compose); fi
compose() { DB_PASSWORD_FILE="$DB_PASSWORD_FILE" "${COMPOSE[@]}" -f "$APP_DIR/deploy/docker-compose.yml" "$@"; }

# GET a path from inside the app container (the image has no curl).
probe() {
  docker exec yaadigo-app node -e '
    const t = Date.now();
    fetch("http://127.0.0.1:3000" + process.argv[1], { redirect: "manual" })
      .then((r) => console.log(`GET ${process.argv[1]} -> ${r.status} in ${Date.now() - t}ms`))
      .catch((e) => { console.log(`GET ${process.argv[1]} -> ${e.message}`); process.exitCode = 1; });
  ' "$1"
}

# A fresh server (the Bluehost VPS): Docker, the shared "proxy" network and an
# nginx-proxy + acme-companion pair that owns ports 80/443 and issues the
# Let's Encrypt certificates. Safe to run again; skips what already exists.
bootstrap() {
  log "Docker"
  if ! command -v docker >/dev/null 2>&1; then
    curl -fsSL https://get.docker.com | sh
    systemctl enable --now docker
  fi
  docker version --format 'docker {{.Server.Version}}'
  docker compose version

  log "git, openssl, curl"
  for tool in git openssl curl; do
    command -v "$tool" >/dev/null 2>&1 && continue
    if command -v apt-get >/dev/null 2>&1; then apt-get update -qq && apt-get install -y -qq "$tool"
    else dnf install -y -q "$tool" || yum install -y -q "$tool"; fi
  done

  log "Proxy network"
  docker network inspect proxy >/dev/null 2>&1 || docker network create proxy

  log "nginx-proxy on ports 80/443"
  if docker ps --format '{{.Names}}' | grep -qx nginx-proxy; then
    echo "Already running."
  elif ss -ltnp | grep -qE ':(80|443) '; then
    # cPanel/WHM VPS plans run Apache (httpd) here. Stopping it would take down
    # every other site on the box, so this is the owner's call, not the script's.
    ss -ltnp | grep -E ':(80|443) '
    echo "Ports 80/443 are taken by the program above (on a cPanel VPS, Apache)."
    echo "See 'Ports 80/443 already in use' in docs/deploy-bluehost.md. Nothing was changed."
    exit 1
  else
    docker run -d --name nginx-proxy --restart always --network proxy \
      -p 80:80 -p 443:443 \
      -v nginx-certs:/etc/nginx/certs -v nginx-vhost:/etc/nginx/vhost.d -v nginx-html:/usr/share/nginx/html \
      -v /var/run/docker.sock:/tmp/docker.sock:ro \
      -e DEFAULT_EMAIL="$LETSENCRYPT_EMAIL" \
      --label com.github.nginx-proxy.nginx=true \
      nginxproxy/nginx-proxy:1.11
    docker run -d --name nginx-proxy-acme --restart always --network proxy \
      --volumes-from nginx-proxy \
      -v acme-state:/etc/acme.sh \
      -v /var/run/docker.sock:/var/run/docker.sock:ro \
      -e DEFAULT_EMAIL="$LETSENCRYPT_EMAIL" \
      nginxproxy/acme-companion:2.8
  fi

  log "Firewall"
  if command -v ufw >/dev/null 2>&1 && ufw status | grep -q active; then ufw allow 80/tcp; ufw allow 443/tcp; fi
  if command -v firewall-cmd >/dev/null 2>&1 && firewall-cmd --state >/dev/null 2>&1; then
    firewall-cmd --permanent --add-service=http --add-service=https && firewall-cmd --reload
  fi
  echo "Ready. Next: upload /root/yaadigo.env, then: bash $0 app"
}

# Loads a backup taken by `backup` (here or on the old server) into the live
# database, and the photos into the uploads volume. Replaces what is there.
restore() {
  local dump="${1:-}" photos="${2:-}"
  [ -f "$dump" ] || { echo "usage: bash $0 restore /root/yaadigo-<date>.dump [/root/uploads-<date>.tar.gz]"; exit 1; }
  log "Database from $(basename "$dump")"
  docker exec -i yaadigo-db pg_restore -U yaadigo -d yaadigo --clean --if-exists --no-owner < "$dump"
  if [ -n "$photos" ]; then
    log "Photos from $(basename "$photos")"
    docker exec -i -u root yaadigo-app tar xzf - -C /app < "$photos"
    docker exec -u root yaadigo-app chown -R node:node /app/uploads
  fi
  docker restart yaadigo-app >/dev/null
  echo "Restored. yaadigo-app restarted."
}

inspect() {
  log "System"
  hostname; grep PRETTY_NAME /etc/os-release || true
  free -h | sed -n 2p; df -h / | tail -1; echo "cpus: $(nproc)"
  docker version --format 'docker {{.Server.Version}}'; "${COMPOSE[@]}" version
  log "Containers"
  docker ps -a --format '{{.Names}}\t{{.Image}}\t{{.Status}}'
  echo "running: $(cat "$BUILD_FILE" 2>/dev/null || echo unknown)"
  echo "kept for rollback: $(if [ -n "$(image_id "$APP_IMAGE:previous")" ]; then cat "$BUILD_FILE.previous" 2>/dev/null || echo yes; else echo nothing; fi)"
  log "Who serves yaadigo.com"
  for c in $(docker ps -aq); do
    docker inspect "$c" --format '{{.Name}} {{range .Config.Env}}{{println .}}{{end}}' | grep -i 'VIRTUAL_HOST=.*yaadigo' || true
  done
  log "Port 5433 (the database's localhost port)"
  ss -ltn | awk 'NR==1 || /:5433 /'
  live_pages_check || true
  not_found_report || true
  leads_report
  app_install_check
  trip_save_check
  payment_link_check
  payments_check
  if [ "${RUN_AICHECK:-0}" = 1 ]; then ai_check; fi
  if [ "${RUN_ASSISTANTCHECK:-0}" = 1 ]; then assistant_check; fi
  if [ "${RUN_DISK:-0}" = 1 ]; then disk_report; fi
  quote_data_check
  retired_number_check || true
  backup_report || true
  pdf_check
  if [ -n "$DOCKER_CLEANUP_ONCE" ] && [ ! -e "/root/docker-cleanup-$DOCKER_CLEANUP_ONCE" ]; then
    docker_cleanup_once
  else
    site_status
    cleanup_plan
  fi
  server_health
  if [ "$RUN_LOADTEST" = 1 ]; then load_test; fi
}

# Measured load on the public pages, from this server, read-only GETs through
# the public address (TLS and nginx included). The load tool shares this
# box's 2 CPUs and is capped at half of one, so these numbers understate what
# the site does for visitors arriving from outside. Stops a page early when
# errors pass 1% or p97.5 passes 5 s. Writes nothing.
RUN_LOADTEST=0

# How long each free Gemini model takes to start answering a short Hindi
# question with a tool on offer, as the staff assistant asks it. Made-up data,
# two tries each, so it costs about a dozen free requests. Off by default.
RUN_ASSISTANTCHECK=0
assistant_check() {
  log "Staff assistant: time to first words per model"
  docker exec yaadigo-app node -e '
    const key = process.env.GEMINI_API_KEY || process.env.GOOGLE_API_KEY;
    const models = ["gemini-3.5-flash-lite", "gemini-flash-lite-latest", "gemini-3-flash-preview", "gemini-3.5-flash", "gemini-3.6-flash"];
    const body = (m) => JSON.stringify({
      systemInstruction: { parts: [{ text: "You help a salesperson in a travel CRM. Reply in Hindi, Devanagari, two short spoken sentences. Known: overdue call Neha (Kerala, due 20 Dec); due today Rahul (Manali, new enquiry)." }] },
      contents: [{ role: "user", parts: [{ text: "मुझे सबसे पहले किसको कॉल करना है?" }] }],
      tools: [{ functionDeclarations: [{ name: "find_leads", description: "Search leads by name", parameters: { type: "object", properties: { search: { type: "string" } } } }] }],
      generationConfig: { maxOutputTokens: 1500, ...(/lite/.test(m) ? {} : { thinkingConfig: { thinkingBudget: 0 } }) },
    });
    (async () => {
      for (let n = 1; n <= 2; n++) for (const m of models) {
        const t = Date.now(); let first = null, text = "";
        try {
          const r = await fetch("https://generativelanguage.googleapis.com/v1beta/models/" + m + ":streamGenerateContent?alt=sse", { method: "POST", headers: { "content-type": "application/json", "x-goog-api-key": key }, body: body(m), signal: AbortSignal.timeout(15000) });
          if (!r.ok) { const e = await r.json().catch(() => ({})); console.log(n, m, "HTTP", r.status, String(e.error?.status), Date.now() - t + "ms"); continue; }
          const d = new TextDecoder(); let buf = "";
          for await (const c of r.body) { buf += d.decode(c, { stream: true }); first ??= Date.now() - t; }
          for (const l of buf.split("\n")) if (l.startsWith("data: ")) for (const p of JSON.parse(l.slice(6)).candidates?.[0]?.content?.parts ?? []) text += p.text ?? (p.functionCall ? "[tool]" : "");
          console.log(n, m, "first", first + "ms", "done", Date.now() - t + "ms", JSON.stringify(text.slice(0, 160)));
        } catch (e) { console.log(n, m, "failed", e.name, Date.now() - t + "ms"); }
      }
    })();
  ' || true
  log "Staff assistant: recent reply times"
  docker logs --since 24h yaadigo-app 2>&1 | grep -E "\[assistant\]|skipped for a spoken" | tail -20 || true
}
ai_check() {
  log "AI settings (names only)"
  docker exec yaadigo-app node -e '
    const e = process.env;
    console.log("provider:", e.AI_PROVIDER || "(default)", "| model:", e.AI_MODEL || "(preset default)",
      "| gemini key set:", Boolean(e.GEMINI_API_KEY || e.GOOGLE_API_KEY),
      "| fallback models:", e.AI_FALLBACK_MODELS || "(none)",
      "| thinking visitor/admin:", e.GEMINI_THINKING_BUDGET ?? "(0)", "/", e.GEMINI_ADMIN_THINKING_BUDGET ?? "(-1)");
  ' || true
  log "AI messages in the app log, last 48 hours (masked, counts then last 12)"
  docker logs --since 48h yaadigo-app 2>&1 | grep -E '\[ai\]|RESOURCE_EXHAUSTED|UNAVAILABLE|quota|429|planner' \
    | sed -E 's/[A-Za-z0-9._%+-]+@[A-Za-z0-9.-]+/(email)/g; s/[0-9]{8,}/(n)/g; s/AIza[0-9A-Za-z_-]+/(key)/g' \
    | cut -c1-180 > /tmp/yd-ai.log || true
  echo "lines: $(wc -l < /tmp/yd-ai.log)"
  sed -E 's/^.{0,25}//; s/[0-9]+/#/g' /tmp/yd-ai.log | cut -c1-70 | sort | uniq -c | sort -rn | head -8
  tail -12 /tmp/yd-ai.log; rm -f /tmp/yd-ai.log
  for target in http://127.0.0.1:3001 http://127.0.0.1:3000 https://yaadigo.com; do
    log "Build my itinerary: live test at $target (3 days, Manali)"
    docker exec -e TARGET="$target" yaadigo-app node -e '
      const t0 = Date.now(); const at = () => ((Date.now() - t0) / 1000).toFixed(1) + "s";
      fetch(process.env.TARGET + "/api/plan/generate", { method: "POST",
        headers: { "content-type": "application/json", "x-real-ip": "10.255.0." + Math.floor(Math.random() * 200) },
        body: JSON.stringify({ destination: "Manali", durationDays: 3, month: "", travellers: 2, travelWith: "couple",
          budget: "comfortable", pace: "balanced", interests: ["Adventure"], notes: "" }) })
      .then(async (r) => {
        console.log("status", r.status, "encoding", r.headers.get("content-encoding"), "headers after", at());
        const dec = new TextDecoder(); const seen = []; let n = 0;
        for await (const chunk of r.body) { n++; for (const m of dec.decode(chunk, { stream: true }).matchAll(/^event: (\S+)$/gm)) seen.push(m[1] + "@" + at()); }
        console.log("chunks", n, "events:", seen.join(" "));
      }).catch((e) => console.log("failed:", e.message, "after", at()));
    ' || true
  done
}

disk_report() {
  log "Disk (read only)"
  df -h / | tail -1
  log "Top folders on / (same disk only)"
  du -xh -d1 / 2>/dev/null | sort -rh | head -12
  log "Inside /var/lib/docker"
  du -xh -d1 /var/lib/docker 2>/dev/null | sort -rh | head -8
  log "Docker's own summary"
  docker system df
  log "Biggest Docker volumes"
  docker system df -v 2>/dev/null | awk '/^VOLUME NAME/{f=1;next} /^$/{f=0} f' | sort -k3 -rh | head -15
  log "Biggest images"
  docker images --format '{{.Size}}\t{{.Repository}}:{{.Tag}}\t{{.CreatedSince}}' | sort -rh | head -15
  log "Dangling images and stopped containers"
  echo "dangling images: $(docker images -f dangling=true -q | wc -l)"
  docker ps -a -f status=exited --format '{{.Names}}\t{{.Size}}\t{{.Status}}' | head -10
  log "Build cache"
  docker buildx du 2>/dev/null | tail -2 || true
  log "Logs"
  du -sh /var/log 2>/dev/null; journalctl --disk-usage 2>/dev/null | tail -1
  find /var/lib/docker/containers -name '*-json.log' -size +50M -printf '%s %p\n' 2>/dev/null | sort -rn | head -5 \
    | while read -r size path; do id=$(basename "$(dirname "$path")"); echo "$((size/1024/1024)) MB $(docker inspect -f '{{.Name}}' "$id" 2>/dev/null)"; done
  log "Folders under /opt, /root, /home, /srv (top 12)"
  du -xh -d2 /opt /root /home /srv 2>/dev/null | sort -rh | head -12
  log "YaadiGo backups"
  du -sh "$BACKUP_DIR" 2>/dev/null; ls "$BACKUP_DIR" 2>/dev/null | wc -l
}

load_test() {
  log "Load test (GET only, 15 s per level)"
  local page c out
  echo "page | concurrency | req/s | p50 ms | p97.5 ms | p99 ms | non-2xx | errors | app cpu, db cpu mid-run"
  for page in / /group-tours /group-tours/chakrata-from-delhi /customized-tours; do
    for c in 10 25 50 100; do
      docker run --rm --cpus 0.5 --network host node:22-alpine \
        sh -c "npx -y autocannon@8 -j -c $c -d 15 https://yaadigo.com$page 2>/dev/null" > /tmp/ac.json &
      local pid=$!
      sleep 12
      local mid; mid="$(docker stats --no-stream --format '{{.Name}}={{.CPUPerc}}' yaadigo-app yaadigo-db | tr '\n' ' ')"
      wait $pid
      out="$(python3 -c '
import json,sys
d=json.load(open("/tmp/ac.json")); l=d["latency"]; t=max(d["requests"]["total"],1)
bad=(d["non2xx"]+d["errors"]+d["timeouts"])/t>0.01 or l["p97_5"]>5000
print(round(d["requests"]["average"],1), l["p50"], l["p97_5"], l["p99"], d["non2xx"], d["errors"]+d["timeouts"], "STOP" if bad else "ok")' 2>/dev/null || echo "no result")"
      echo "$page | $c | $out | $mid"
      case "$out" in *STOP*|"no result") echo "  stopped this page at $c"; sleep 20; break ;; esac
      sleep 5
    done
  done
  rm -f /tmp/ac.json
}

# Server hardening and headroom, read-only. Settings and counts, no secrets.
server_health() {
  log "Resources"
  uptime; free -m | sed -n 1,2p; df -h / | tail -1; nproc
  docker stats --no-stream --format '{{.Name}} cpu {{.CPUPerc}} mem {{.MemUsage}}'
  docker inspect -f '{{.Name}} restart={{.HostConfig.RestartPolicy.Name}} memlimit={{.HostConfig.Memory}}' $(docker ps -q)
  log "SSH settings"
  sshd -T 2>/dev/null | grep -Ei '^(port|permitrootlogin|passwordauthentication|kbdinteractiveauthentication|pubkeyauthentication|maxauthtries) ' || true
  log "Firewall"
  (ufw status 2>/dev/null | head -12) || true
  echo "iptables INPUT policy: $(iptables -S INPUT 2>/dev/null | head -1)"
  echo "fail2ban: $(systemctl is-active fail2ban 2>/dev/null || echo absent)"
  log "Listening ports (address:port only)"
  ss -ltnH | awk '{print $4}' | sort -u | tr '\n' ' '; echo
  log "Updates"
  echo "unattended-upgrades: $(systemctl is-active unattended-upgrades 2>/dev/null || echo absent)"
  echo "pending updates: $(apt list --upgradable 2>/dev/null | grep -c upgradable)"
  echo "reboot required: $([ -f /var/run/reboot-required ] && echo yes || echo no)"
  log "Backups"
  ls -lt "$BACKUP_DIR" 2>/dev/null | sed -n 2,4p | awk '{print $6, $7, $8, $5, $9}' || true
  echo "off-server copy configured: $([ -n "${BACKUP_REMOTE:-}" ] && echo yes || echo no); rclone: $(command -v rclone >/dev/null && echo installed || echo absent)"
  tail -3 /var/log/yaadigo-backup.log 2>/dev/null | cut -c1-160 || true
  log "Response headers of the home page"
  curl -sI --max-time 15 https://yaadigo.com/ | grep -Ei '^(strict-transport|x-frame|x-content-type|referrer-policy|permissions-policy|content-security|server|x-powered-by|cache-control)' || true
}

# Payments wiring: key source, test or live, whether Razorpay accepts the keys
# (read-only) and a signed webhook self-test. The route answers without keys.
payments_check() {
  log "Payments check"
  docker exec yaadigo-app node -e '
    fetch("http://127.0.0.1:3000/api/cron/payments-check", { headers: { authorization: "Bearer " + process.env.CRON_SECRET } })
      .then(async (r) => console.log(r.status, await r.text()))
      .catch((e) => console.log("payments check failed:", e.message));
  ' || true
}

# Did a payment link or QR get made? Status codes only: no addresses, no
# booking, and none of Razorpay's own answer beyond its reason.
payment_link_check() {
  log "Payment link requests, last 6 hours (time, method, path, status, bytes)"
  docker logs --since 6h nginx-proxy 2>&1 | grep 'payments/link' \
    | sed -n -E 's/^.*\[([^]]+)\] "([A-Z]+) ([^ ?"]+)[^"]*" ([0-9]{3}) ([0-9]+).*/\1 \2 \3 \4 \5/p' | tail -20 || true
  docker logs --since 6h yaadigo-app 2>&1 | grep -A3 -F '[razorpay]' \
    | sed -E 's/[[:alnum:]._%+-]+@[[:alnum:].-]+/<email>/g; s/[0-9]{6,}/<n>/g; s/rzp_[a-z]+_[A-Za-z0-9]+/<key>/g' | cut -c1-200 | tail -20 || true
}

# Why did a trip save or publish fail? Status codes of the editor's requests
# (no client addresses), the trip's state, and the app's recent error lines
# with long numbers and email addresses masked. Public log: nothing private.
trip_save_check() {
  log "Trip editor requests, last 6 hours (time, method, status, bytes)"
  docker logs --since 6h nginx-proxy 2>&1 | grep 'trips/manage' \
    | sed -n -E 's/^.*\[([^]]+)\] "([A-Z]+) ([^ ?"]+)[^"]*" ([0-9]{3}) ([0-9]+).*/\1 \2 \3 \4 \5/p' | tail -40 || true
  log "Kedarkantha trip state"
  db_sql -At -F ' ' -c "
    select slug, status, version, (draft is not null) as has_draft, (live is not null) as has_live,
           coalesce(coalesce(draft, live)->'captain'->>'name', '') <> '' as draft_has_captain_name,
           coalesce(coalesce(draft, live)->'captain'->>'photoUrl', '') <> '' as draft_has_captain_photo,
           left(coalesce(coalesce(draft, live)->'captain'->>'photoUrl', ''), 12) as photo_url_start,
           jsonb_array_length(coalesce(draft->'pickups', live->'pickups', '[]'::jsonb)) as pickups,
           pg_column_size(draft) as draft_bytes, updated_at,
           live->>'advanceAmount' as live_advance, draft->>'advanceAmount' as draft_advance
    from trips where slug like 'kedarkantha%'" || true
  db_sql -At -F ' ' -c "select key, status, published_at from trip_versions where trip_slug like 'kedarkantha%' order by version" || true
  log "Phone alerts sent, last 6 hours"
  docker logs --since 6h yaadigo-app 2>&1 | grep -F "[push]" | cut -c1-160 | tail -30 || true
  log "App errors, last 6 hours (masked, first 160 characters)"
  docker logs --since 6h yaadigo-app 2>&1 \
    | grep -E -A4 '⨯|Error|error|Unhandled|FATAL|413|Payload' \
    | sed -E 's/[[:alnum:]._%+-]+@[[:alnum:].-]+/<email>/g; s/[0-9]{6,}/<n>/g' | cut -c1-160 | tail -80 || true
}

# Can a phone install the apps? Headers of the manifests, icons and service
# worker as the public site serves them, and the manifest link each app's
# sign-in page carries. Public URLs only, nothing private.
app_install_check() {
  log "App install check"
  local base="https://yaadigo.com" p
  for p in /manifest.webmanifest /admin/manifest.webmanifest /partner/manifest.webmanifest /sw.js /offline \
           /brand/icon-192.png /brand/icon-512.png /brand/icon-maskable-512.png; do
    printf '%s  ' "$p"
    curl -s -o /dev/null -w '%{http_code} %{content_type} %{size_download}B\n' --max-time 15 "$base$p" || echo "curl failed"
  done
  for p in /admin/manifest.webmanifest /partner/manifest.webmanifest; do
    echo "$p:"; curl -s --max-time 15 "$base$p" | head -c 400; echo
  done
  for p in /admin/login /partner/login /admin; do
    printf '%s manifest link: ' "$p"
    curl -sL --max-time 15 "$base$p" | grep -o '<link rel="manifest"[^>]*>' | head -3 | tr '\n' ' '; echo
  done
  # Counts only: how many phones have alerts on, staff and partners.
  printf 'phones with alerts: '
  db_sql -A -t -c "select coalesce(string_agg(k || '=' || n, ' '), 'none') from (
      select case when data->>'userId' like 'agent:%' then 'partner' else 'staff' end k, count(*) n
      from documents where collection = 'pushSubscriptions' group by 1) t" || true
  printf 'push keys made: '
  db_sql -A -t -c "select count(*) from documents where collection = 'siteSettings' and data->>'key' = 'vapid' and data ? 'publicKey'" || true
  printf 'sw.js cache headers: '; curl -sI --max-time 15 "$base/sw.js" | grep -i -E '^(cache-control|service-worker-allowed)' | tr -d '\r' | tr '\n' ' '; echo
}

# Read-only export of one travel-site account's published trips (marketing
# content only: no leads, customers or user details) from the travel sites'
# MySQL, for importing as YaadiGo customised trips. Printed gzipped+base64
# between markers. Set TRAVEL_EXPORT_USER to the account id.
travel_trips_export() {
  local db
  db="$(docker ps --format '{{.Names}}' | grep -E '^travel-backend-db' | head -1)"
  [ -n "$db" ] || { echo "travel db container not found"; return 0; }
  log "Travel sites: accounts and trip counts"
  docker exec "$db" sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -N travelcrm -e "SELECT u.id, u.website, COUNT(t.id), SUM(t.is_published) FROM users u JOIN trips t ON t.user_id = u.id GROUP BY u.id, u.website"' 2>/dev/null || true
  log "Travel sites: trip export for account ${TRAVEL_EXPORT_USER:-4}"
  echo "===TRAVEL-EXPORT-BEGIN==="
  docker exec -e U="${TRAVEL_EXPORT_USER:-4}" "$db" sh -c 'mysql -uroot -p"$MYSQL_ROOT_PASSWORD" -N --raw travelcrm -e "
    SET SESSION group_concat_max_len = 1000000;
    SELECT JSON_OBJECT(
      \"id\", t.id, \"title\", t.title, \"slug\", t.slug, \"overview\", t.overview,
      \"destination\", d.title, \"destinationType\", t.destination_type, \"themes\", t.themes,
      \"categoryId\", t.category_id, \"hotelCategory\", t.hotel_category,
      \"pickup\", t.pickup_location, \"drop\", t.drop_location, \"days\", t.days, \"nights\", t.nights,
      \"pricingModel\", t.pricing_model, \"highlights\", t.highlights, \"inclusions\", t.inclusions,
      \"exclusions\", t.exclusions, \"heroImage\", t.hero_image, \"gallery\", t.gallery_images,
      \"faqs\", t.faqs, \"metaTitle\", t.meta_title, \"metaDescription\", t.meta_description,
      \"order\", t.display_order, \"published\", t.is_published,
      \"pricing\", (SELECT p.data FROM trip_pricing p WHERE p.trip_id = t.id ORDER BY p.id DESC LIMIT 1),
      \"media\", (SELECT JSON_OBJECT(\"hero\", m.hero_image_url, \"thumb\", m.thumbnail_url, \"gallery\", m.gallery_urls) FROM trip_media m WHERE m.trip_id = t.id ORDER BY m.id DESC LIMIT 1),
      \"days_\", (SELECT JSON_ARRAYAGG(JSON_OBJECT(\"day\", i.day_number, \"title\", i.title, \"detail\", i.description, \"hotel\", i.hotel_name, \"meals\", i.meal_plan, \"activities\", i.activities)) FROM itineraries i WHERE i.trip_id = t.id)
    ) FROM trips t LEFT JOIN destinations d ON d.id = t.destination_id
    WHERE t.user_id = $U AND t.is_published = 1 ORDER BY t.display_order, t.id"' 2>/dev/null | gzip -9 | base64 -w 0
  echo
  echo "===TRAVEL-EXPORT-END==="
}

# Short page cache in the shared nginx-proxy, for visitors who are not signed in.
#
# Every public page is rendered on each request (the root layout checks the
# admin cookie), and the Dec 18 load test measured about 21 pages a second on
# one CPU core. With this, nginx keeps each rendered page for 10 seconds and
# serves it to everyone else in that window, so a burst of visitors costs one
# render per page every 10 seconds. Never cached: signed-in staff (admin
# cookie), anything but GET/HEAD, /admin, /api, /partner, /team, /q/, /trip/,
# /my-trips, /saved, /plan, /chat, /pdf,
# and any response that sets a cookie. Ad-click tags (utm_*, fbclid, gclid...)
# don't split the cache when they are the only query parameters.
#
# Safe to run on every deploy: it writes two small files, tests the whole
# nginx config, and takes them back out if the test fails, so the other sites
# on this proxy never see a broken config. PAGE_CACHE=0 removes it.
page_cache() {
  local proxy=nginx-proxy zone=/etc/nginx/conf.d/yaadigo-page-cache.conf
  docker ps --format '{{.Names}}' | grep -qx "$proxy" || { echo "page cache: no $proxy container, skipped"; return 0; }
  local hosts; hosts="$(printf '%s' "$HOSTS" | tr ',' ' ')"
  [ -n "$hosts" ] || { echo "page cache: no hosts, skipped"; return 0; }

  if [ "${PAGE_CACHE:-0}" = 0 ]; then
    docker exec "$proxy" sh -c "rm -f $zone $(for h in $hosts; do printf '/etc/nginx/vhost.d/%s_location ' "$h"; done)"
    docker exec "$proxy" nginx -t >/dev/null 2>&1 && docker exec "$proxy" nginx -s reload
    echo "page cache: removed"; return 0
  fi

  docker exec -i "$proxy" sh -c "mkdir -p /var/cache/nginx/yaadigo && (chown -R nginx:nginx /var/cache/nginx/yaadigo 2>/dev/null || chmod 777 /var/cache/nginx/yaadigo) && cat > $zone" <<'CONF'
proxy_cache_path /var/cache/nginx/yaadigo levels=1:2 keys_zone=yaadigo_pages:10m max_size=256m inactive=10m use_temp_path=off;
map $args $yaadigo_cache_args {
  default $args;
  "~^((utm_[a-z_]+|fbclid|gclid|gbraid|wbraid|msclkid|ttclid|igshid|srsltid|_gl)=[^&]*&?)+$" "";
}
CONF
  local location
  location=$(cat <<'CONF'
set $yaadigo_skip 0;
if ($request_method !~ ^(GET|HEAD)$) { set $yaadigo_skip 1; }
if ($http_cookie ~* "yaadigo_admin|__prerender_bypass") { set $yaadigo_skip 1; }
if ($uri ~* "^/(admin|api|partner|team|q/|trip/|my-trips|saved|plan|chat|pdf|_next/image)") { set $yaadigo_skip 1; }
proxy_cache yaadigo_pages;
proxy_cache_key "$scheme$host$uri?$yaadigo_cache_args|$http_rsc|$http_next_router_state_tree|$http_next_router_prefetch|$http_next_url";
proxy_cache_valid 200 10s;
proxy_ignore_headers Cache-Control Expires X-Accel-Buffering;
proxy_cache_lock on;
proxy_cache_lock_timeout 5s;
proxy_cache_background_update on;
proxy_cache_use_stale updating error timeout http_500 http_502 http_503 http_504;
proxy_cache_bypass $yaadigo_skip;
proxy_no_cache $yaadigo_skip;
add_header X-Page-Cache $upstream_cache_status always;
CONF
)
  for h in $hosts; do
    printf '%s\n' "$location" | docker exec -i "$proxy" sh -c "cat > /etc/nginx/vhost.d/${h}_location"
  done

  # nginx-proxy only adds the include for a *_location file when it rebuilds
  # its config, which it does on container events. A throwaway container
  # starting and stopping is such an event.
  regen() {
    docker run --rm --network none --entrypoint true "$(docker inspect -f '{{.Config.Image}}' "$proxy")" >/dev/null 2>&1 || true
    sleep 4
  }
  regen
  local first; first="${hosts%% *}"
  if docker exec "$proxy" grep -q "vhost.d/${first}_location" /etc/nginx/conf.d/default.conf \
     && docker exec "$proxy" nginx -t >/dev/null 2>&1; then
    docker exec "$proxy" nginx -s reload
    sleep 2
    for _ in 1 2 3; do curl -s -o /dev/null "https://${first}/" || true; done
    echo "page cache: on (10 s, visitors not signed in); cached pages now: $(docker exec "$proxy" sh -c 'find /var/cache/nginx/yaadigo -type f | wc -l')"
    docker exec "$proxy" sh -c 'ls -ld /var/cache/nginx/yaadigo; ps -o user= -C nginx 2>/dev/null | sort | uniq -c' || true
    for _ in 1 2; do curl -s -D - -o /dev/null "https://${first}/group-tours" | grep -iE '^(x-page-cache|content-length|transfer-encoding|x-accel|expires|vary):' | tr '\n' ' '; echo; done || true
    curl -sI "https://${first}/" | grep -iE '^(cache-control|vary|set-cookie|x-nextjs-cache|x-accel-buffering):' | sed -E 's/(set-cookie: [^=]*)=.*/\1=(hidden)/I' || true
    docker exec "$proxy" nginx -T 2>/dev/null | grep -nE 'server_name .*yaadigo|listen ' | cut -c1-100 | head -40 || true
    docker exec "$proxy" nginx -T 2>/dev/null | grep -nE 'proxy_buffering|proxy_cache |yaadigo.com_location|proxy_max_temp_file_size|^# configuration file' | cut -c1-120 | head -30 || true
    docker exec "$proxy" sh -c 'awk "/server_name yaadigo.com/,/^}/" /etc/nginx/conf.d/default.conf | grep -vE "ssl_|certificate" | head -40' || true
    docker logs --since 3m "$proxy" 2>&1 | grep -iE 'cache|crit|emerg|permission' | sed -E 's/[0-9]+\.[0-9]+\.[0-9]+\.[0-9]+/x.x.x.x/g' | cut -c1-200 | tail -5 || true
  else
    echo "page cache: not taken up by nginx, taking it back out"
    docker exec "$proxy" nginx -t 2>&1 | tail -3
    docker exec "$proxy" sh -c "rm -f $zone $(for h in $hosts; do printf '/etc/nginx/vhost.d/%s_location ' "$h"; done)"
    regen
    docker exec "$proxy" nginx -t >/dev/null 2>&1 && docker exec "$proxy" nginx -s reload
  fi
}

write_env() {
  [ -f "$ENV_SOURCE" ] || { echo "Missing $ENV_SOURCE: upload the production env file first (see runbook)."; exit 1; }
  local password base
  password="$(cat "$DB_PASSWORD_FILE")"
  base="$(grep -vE '^(DATABASE_URL|DIRECT_DATABASE_URL|SUPABASE_[A-Z_]*|CHROME_PATH)=' "$ENV_SOURCE" | tr -d '\r')"
  # The app reaches Postgres by container name. Not the service name "db": the
  # app is also on the shared proxy network, where musclesspark-db answers to
  # "db" too, and Docker's DNS handed the app that one.
  printf '%s\nDATABASE_URL=postgres://yaadigo:%s@yaadigo-db:5432/yaadigo\n' "$base" "$password" > "$APP_DIR/.env.runtime"
  # ...the build, on the host network, through the localhost port.
  printf '%s\nDATABASE_URL=postgres://yaadigo:%s@127.0.0.1:5433/yaadigo\n' "$base" "$password" > "$APP_DIR/.env.build"
  chmod 600 "$APP_DIR/.env.runtime" "$APP_DIR/.env.build"
}

app() {
  if docker ps --format '{{.Names}}' | grep -qx yaadigo-db && docker ps --format '{{.Names}}' | grep -qx yaadigo-app; then
    log "Backup before deploying"
    backup
  fi

  log "Code ($BRANCH)"
  if [ -d "$APP_DIR/.git" ]; then
    git -C "$APP_DIR" fetch --quiet origin "$BRANCH"
    git -C "$APP_DIR" reset --hard "origin/$BRANCH"
  else
    git clone --branch "$BRANCH" "$REPO" "$APP_DIR"
  fi
  git -C "$APP_DIR" log --oneline -1

  log "Database password"
  if [ ! -s "$DB_PASSWORD_FILE" ]; then
    # Hex only, so it never needs escaping inside a connection URL. Postgres
    # takes it once, when the volume is first created.
    openssl rand -hex 24 > "$DB_PASSWORD_FILE"
    chmod 600 "$DB_PASSWORD_FILE"
  fi
  echo "in $DB_PASSWORD_FILE"

  log "Environment"
  # Only the live server tells Bing about changed pages (src/lib/seo/indexnow.js).
  env_default INDEXNOW on
  write_env

  log "Database"
  compose up -d --wait db

  log "Migrations"
  compose build migrate
  compose run --rm migrate

  purge_leads_once

  log "Build"
  # The build takes over the tag, and the image that had it would be gone. A
  # second name keeps the running version for `rollback`.
  docker image inspect "$APP_IMAGE:latest" >/dev/null 2>&1 && docker tag "$APP_IMAGE:latest" "$APP_IMAGE:replaced"
  compose build app
  keep_previous

  log "Start"
  compose up -d app

  log "Smoke test (inside the container)"
  for _ in $(seq 1 30); do probe / >/dev/null 2>&1 && break; sleep 2; done
  probe / || true
  probe /corporate || true
  probe /group-tours || true

  log "Data tasks (safe to repeat)"
  # Moves anything still defined in code into the database, and so on: see
  # src/app/api/cron/maintenance. The secret is read inside the container.
  docker exec yaadigo-app node -e '
    fetch("http://127.0.0.1:3000/api/cron/maintenance", { headers: { authorization: "Bearer " + process.env.CRON_SECRET } })
      .then(async (r) => { const b = await r.json(); console.log(r.status, JSON.stringify({ moved: b.trips?.moved?.length, skipped: b.trips?.skipped?.length, failed: b.trips?.failed ?? b.message, vendorCreated: b.vendor?.created, vendorTopped: b.vendor?.topped?.length, vendorFailed: b.vendor?.failed, customCreated: b.custom?.created, customFailed: b.custom?.failed, reworded: b.wording?.changed?.length, wordingFailed: b.wording?.failed, indexnow: b.indexnow }));  process.exitCode = r.ok ? 0 : 1; })
      .catch((e) => { console.log("maintenance failed:", e.message); process.exitCode = 1; });
  ' || echo "Maintenance did not complete: check docker logs yaadigo-app"

  if [ -s "$APP_DIR/.env.routing" ]; then
    page_cache || echo "page cache: step failed, site still served without it"
    echo "Live: routed to $HOSTS."
    live_pages_check || true
    not_found_report || true
  else
    echo "Not routed yet. yaadigo.com still shows $OLD_CONTAINER. Run: bash $0 cutover"
  fi
}

cutover() {
  log "Route $HOSTS to yaadigo-app"
  printf 'VIRTUAL_HOST=%s\nLETSENCRYPT_HOST=%s\nLETSENCRYPT_EMAIL=%s\n' "$HOSTS" "$HOSTS" "$LETSENCRYPT_EMAIL" > "$APP_DIR/.env.routing"
  # Two containers claiming one VIRTUAL_HOST get load-balanced, so retire the
  # old one first. restart=no stops it coming back after a reboot; the
  # container and its source in /home/super-admin are kept for rollback.
  if docker inspect "$OLD_CONTAINER" >/dev/null 2>&1; then
    docker update --restart=no "$OLD_CONTAINER" >/dev/null
    docker stop "$OLD_CONTAINER" >/dev/null
    echo "Stopped $OLD_CONTAINER"
  fi
  compose up -d app
  sleep 8
  for host in yaadigo.com www.yaadigo.com; do
    curl -s -o /dev/null -w "https://$host/ -> %{http_code} in %{time_total}s\n" "https://$host/" || true
  done
}

image_id() { docker image inspect --format '{{.Id}}' "$1" 2>/dev/null || true; }

# After a build: what was running becomes :previous. A deploy that built the
# same image again leaves the older one in place.
keep_previous() {
  local old new; old="$(image_id "$APP_IMAGE:replaced")"; new="$(image_id "$APP_IMAGE:latest")"
  if [ -n "$old" ]; then
    if [ "$old" != "$new" ]; then
      docker tag "$APP_IMAGE:replaced" "$APP_IMAGE:previous"
      if [ -s "$BUILD_FILE" ]; then cp "$BUILD_FILE" "$BUILD_FILE.previous"; else echo "the version before this one" > "$BUILD_FILE.previous"; fi
    fi
    docker rmi "$APP_IMAGE:replaced" >/dev/null 2>&1 || true
  fi
  git -C "$APP_DIR" log -1 --format='%h %s' > "$BUILD_FILE"
  echo "Kept for rollback: $(cat "$BUILD_FILE.previous" 2>/dev/null || echo 'nothing yet')"
}

# The version before the last deploy, back in a few seconds. Only the app
# changes: the database and photos stay as they are. Run it again to undo it.
rollback() {
  local now before; now="$(image_id "$APP_IMAGE:latest")"; before="$(image_id "$APP_IMAGE:previous")"
  if [ -z "$before" ] || [ "$before" = "$now" ]; then
    echo "No earlier version is kept on this server. Nothing was changed."
    echo "Instead: revert the release on GitHub, then run stage app."
    return 1
  fi
  log "Back to: $(cat "$BUILD_FILE.previous" 2>/dev/null || echo 'the previous version')"
  docker tag "$APP_IMAGE:latest" "$APP_IMAGE:replaced"
  docker tag "$APP_IMAGE:previous" "$APP_IMAGE:latest"
  docker tag "$APP_IMAGE:replaced" "$APP_IMAGE:previous"
  docker rmi "$APP_IMAGE:replaced" >/dev/null 2>&1 || true
  if [ -e "$BUILD_FILE.previous" ]; then
    mv "$BUILD_FILE.previous" "$BUILD_FILE.swap"
    [ -e "$BUILD_FILE" ] && mv "$BUILD_FILE" "$BUILD_FILE.previous"
    mv "$BUILD_FILE.swap" "$BUILD_FILE"
  fi
  compose up -d --no-build app
  for _ in $(seq 1 30); do probe / >/dev/null 2>&1 && break; sleep 2; done
  probe /
  probe /admin/login
  echo "The next stage app deploys main again, so revert the release on GitHub too."
}

# Takes the site off its address. Not a way back to an earlier version, and
# not offered by the workflow: it was the "rollback" stage until Dec 25, 2026.
unroute() {
  log "Back to $OLD_CONTAINER"
  rm -f "$APP_DIR/.env.routing"
  compose up -d app
  if docker inspect "$OLD_CONTAINER" >/dev/null 2>&1; then
    docker update --restart=always "$OLD_CONTAINER" >/dev/null
    docker start "$OLD_CONTAINER" >/dev/null
    echo "yaadigo.com is served by $OLD_CONTAINER again; yaadigo-app keeps running unrouted."
  else
    echo "Unrouted. No $OLD_CONTAINER on this server, so the domain shows nginx-proxy's 503 page."
  fi
}

backup() {
  # Customer names, phones and payments: root-only, like the env files.
  umask 077
  mkdir -p "$BACKUP_DIR" && chmod 700 "$BACKUP_DIR"
  local stamp; stamp="$(date -u +%F-%H%M)"
  local dump="$BACKUP_DIR/yaadigo-$stamp.dump" photos="$BACKUP_DIR/uploads-$stamp.tar.gz"
  # Written under a .part name and renamed when complete, so a dump cut short
  # (disk full, container restart) is never mistaken for a good one.
  docker exec yaadigo-db pg_dump -U yaadigo -Fc yaadigo > "$dump.part"
  # A dump pg_restore cannot read is not a backup.
  docker exec -i yaadigo-db pg_restore --list < "$dump.part" > /dev/null
  mv "$dump.part" "$dump"
  docker exec yaadigo-app tar czf - -C /app uploads > "$photos.part"
  mv "$photos.part" "$photos"
  find "$BACKUP_DIR" -name '*.part' -mmin +60 -delete
  find "$BACKUP_DIR" -type f -mtime +"$KEEP_DAYS" -delete
  ls -lh "$dump" "$photos"
  offsite "$dump" "$photos"
}

offsite() {
  if [ -z "$BACKUP_REMOTE" ]; then
    echo "off-server copy: off (set BACKUP_REMOTE to turn it on)"
    return 0
  fi
  command -v rclone >/dev/null || { echo "off-server copy: rclone is not installed" >&2; return 1; }
  command -v gpg >/dev/null || { echo "off-server copy: gpg is not installed" >&2; return 1; }
  [ -s "$BACKUP_PASSPHRASE_FILE" ] || { echo "off-server copy: no passphrase at $BACKUP_PASSPHRASE_FILE" >&2; return 1; }
  local file
  for file in "$@"; do
    gpg --batch --yes --pinentry-mode loopback --passphrase-file "$BACKUP_PASSPHRASE_FILE" \
      --symmetric --cipher-algo AES256 -o "$file.gpg" "$file"
    rclone copy "$file.gpg" "$BACKUP_REMOTE" && rm -f "$file.gpg"
  done
  # Keep the same number of days off the server as on it.
  rclone delete --min-age "${KEEP_DAYS}d" "$BACKUP_REMOTE"
  echo "off-server copy: sent to $BACKUP_REMOTE"
}

# ---- Test-data clean-up (Dec 2026) ----------------------------------------
# This repository and its Actions logs are PUBLIC, so the lead list is printed
# only encrypted to a one-off certificate whose private key never leaves the
# operator's machine. Counts are printed in the clear.
REPORT_CERT='-----BEGIN CERTIFICATE-----
MIIEEzCCAnugAwIBAgIULTrjqLBG0375tyw+Yh27g3kDKnMwDQYJKoZIhvcNAQEL
BQAwGTEXMBUGA1UEAwwOeWFhZGlnby1yZXBvcnQwHhcNMjYxMjE4MDczODIwWhcN
MjYxMjIxMDczODIwWjAZMRcwFQYDVQQDDA55YWFkaWdvLXJlcG9ydDCCAaIwDQYJ
KoZIhvcNAQEBBQADggGPADCCAYoCggGBAOaJADGcGFn0sulyGlcs7UGrMm2WQQ+8
vyBolWFbB8BXVdxByielMTp/UTpq0+tmPqy1qxvoGMMzGvzmwKa+JNQ7U81bjxn9
HXDje7TpblNUTthRA+GQ9JVCuFnbKxrKnpdoDaRhELhRP6keOztoJfniuvtvUg64
P8xxARezAj/LS/WlOMkwsyWPqitOVUDnGJtkxJaygffL+GlgHJ3ZRL8QKMUGX9ky
i1AfOZ1164Qcqrq/xcM/fMVenhjHeoVdFXdG1vYe1HlW4w7TUOuIZJsjXcGVSZth
f/h3yCCjYAQkJMF3Zyea5fqDcZoWHL+9oGS3rOD9+fWtsSg87wB7OxeOz4pDbYFr
Op5L0naxU+u06SB0o8TvKXYWDbYtENm4BXDTwWD93CR9aQ55sB9PR+AKMgSGS5lY
g7R+9273V+QcsPwWmkea+ynwhevFJGjKgsfmv6DklmUfc6RwqA1NjwUucuQ24K3R
fIt/H9T72+URncCsBdNUTA25p+4OzbeVRwIDAQABo1MwUTAdBgNVHQ4EFgQULitx
z4SSjxSVgA8G37HyIFJoFXkwHwYDVR0jBBgwFoAULitxz4SSjxSVgA8G37HyIFJo
FXkwDwYDVR0TAQH/BAUwAwEB/zANBgkqhkiG9w0BAQsFAAOCAYEAWOH0vH6MO3DX
0BZiFxbtX2OTbkF5n8WW0yaM7Sav2SkofHzL3wL39r1AlsK81oolkvtPZdoeHoFE
rHEZffLAhoI9np2564ckUtyLSNWGJR3NR+wSYBpA+AfcDodfedW2XF7KAvIppFuM
G7n6tPzsm4Te/ayU+m1ctfFpqWLGEv7u1GalKvMrQhW7gkFf/UmdpRHuk1dijaoV
BOmuxPAry4pjeZXRIvoONrm4BRDf0jdzGX1VmzW8Dm713ILY4EHEHjBBpg2bj9Zt
gPnFR+B17tx/StfsBvrkrRJf29ehzGtwCdJctr1NUVRp4IQl1jpxz81+pe8hXaqk
N76kh1+Nkn01xcwIVGbn/1CSqzgvE1Og/Lo3nhBg0XLM5LaQoK/+uxFzEIFadbOR
VHt712uIhU4WTbssWyhP1NNlLwN0lPtrV6iU4iMmdZ/qj+MOEAFcQhAbuJ9VwRgM
grke+epP72pORO08qcdg0K/HwFmNS9UnMD6slnlYlkWZnFL2wj+4
-----END CERTIFICATE-----'

db_sql() { docker exec -i yaadigo-db psql -U yaadigo -d yaadigo -v ON_ERROR_STOP=1 "$@"; }

crm_counts() {
  db_sql -At -F ' ' -c "
    select 'leads', count(*) from leads
    union all select 'quotations', count(*) from quotations
    union all select 'bookings_from_leads', count(*) from bookings where lead_id is not null
    union all select 'bookings_without_lead', count(*) from bookings where lead_id is null
    union all select 'payments', count(*) from payments
    union all select 'invoices', count(*) from invoices
    union all select 'customers', count(*) from customers
    union all select 'lead_listings', count(*) from lead_listings
    union all select 'events_with_lead', count(*) from events where lead_id is not null
    union all select 'outbox_with_lead', count(*) from outbox where lead_id is not null"
}

leads_report() {
  log "CRM counts"
  crm_counts
  log "Leads and bookings (encrypted; decrypt with the operator's key)"
  local cert; cert="$(mktemp)"; printf '%s\n' "$REPORT_CERT" > "$cert"
  db_sql -A -F '|' -c "
    select 'LEAD', id, received_at, source, status, name, phone, email, destination,
           left(regexp_replace(coalesce(message, ''), '\s+', ' ', 'g'), 80), (visit_id is not null)
    from leads order by received_at" -c "
    select 'BOOKING', id, created_at, lead_id, departure_id, status, name, phone, email, seats_held
    from bookings order by created_at" \
    | openssl cms -encrypt -binary -aes256 -outform PEM "$cert"
  rm -f "$cert"
}

# Leads to keep, by id (ids only, never names). Empty = delete every lead.
KEEP_LEADS=""
# The workflow's stage list can't be changed from here, so the one-off purge
# runs inside the next "app" deploy when this is set, once (marker file).
PURGE_LEADS_ONCE=""
PURGE_MARKER="/root/yaadigo-leads-purged"

purge_leads_once() {
  [ -n "$PURGE_LEADS_ONCE" ] || return 0
  if [ -e "$PURGE_MARKER-$PURGE_LEADS_ONCE" ]; then
    echo "Test leads already purged ($PURGE_LEADS_ONCE)."
    return 0
  fi
  purge_leads
  date -u > "$PURGE_MARKER-$PURGE_LEADS_ONCE"
}

purge_leads() {
  log "Backup first"
  backup
  log "Before"
  crm_counts
  local keep="''"
  local k; for k in $KEEP_LEADS; do keep="$keep,'$k'"; done
  log "Deleting leads and everything made from them"
  db_sql -c "
begin;
create temp table gone_leads on commit drop as select id from leads where id not in ($keep);
create temp table gone_bookings on commit drop as select id, departure_id, seats_held from bookings where lead_id in (select id from gone_leads);
-- Seats those bookings held go back on sale.
update departures d set seats_left = least(d.seats_total, d.seats_left + g.seats)
  from (select departure_id, sum(seats_held) seats from gone_bookings where departure_id is not null and seats_held > 0 group by departure_id) g
  where d.id = g.departure_id;
update seat_holds set status = 'released'
  where status = 'active' and (lead_id in (select id from gone_leads) or booking_id in (select id from gone_bookings));
delete from credit_notes where invoice_id in (select id from invoices where booking_id in (select id from gone_bookings));
delete from invoices where booking_id in (select id from gone_bookings);
delete from ledger_entries where booking_id in (select id from gone_bookings);
delete from lead_purchases where listing_id in (select id from lead_listings where lead_id in (select id from gone_leads));
delete from lead_listings where lead_id in (select id from gone_leads);
delete from events where lead_id in (select id from gone_leads) or booking_id in (select id from gone_bookings);
delete from outbox where lead_id in (select id from gone_leads) or booking_id in (select id from gone_bookings);
delete from notifications where lead_id in (select id from gone_leads) or booking_id in (select id from gone_bookings);
delete from bookings where id in (select id from gone_bookings);
delete from leads where id in (select id from gone_leads);
delete from customers c where not exists (select 1 from leads l where l.customer_id = c.id);
commit;"
  log "After"
  crm_counts
}

# Restores the newest dump into a scratch database and compares every table's
# row count with the live one. Run weekly by cron; safe on the live box.
restore_check() {
  local dump scratch=yaadigo_restore_check
  dump="$(ls -t "$BACKUP_DIR"/yaadigo-*.dump 2>/dev/null | head -1)"
  [ -n "$dump" ] || { echo "No dump in $BACKUP_DIR"; exit 1; }
  log "Restoring $(basename "$dump") into $scratch"
  psql_db() { docker exec -i yaadigo-db psql -U yaadigo -d "$1" -tAq -v ON_ERROR_STOP=1 -c "$2"; }
  psql_db postgres "drop database if exists $scratch"
  psql_db postgres "create database $scratch"
  docker exec -i yaadigo-db pg_restore -U yaadigo -d "$scratch" --no-owner --exit-on-error < "$dump"
  local tables table
  tables="$(psql_db "$scratch" "select tablename from pg_tables where schemaname = 'public' order by 1")"
  # For the eye, not a pass/fail: rows written or deleted since the dump make
  # the two differ legitimately. pg_restore --exit-on-error is the real test.
  for table in $tables; do
    printf '%-22s restored %6s   live now %6s\n' "$table" \
      "$(psql_db "$scratch" "select count(*) from \"$table\"")" \
      "$(psql_db yaadigo "select count(*) from \"$table\"")"
  done
  psql_db postgres "drop database $scratch"
  [ -n "$tables" ] || { echo "FAIL: the restore has no tables"; exit 1; }
  echo "OK: $(echo "$tables" | wc -w) tables restored from $(basename "$dump")"
}

# Stores production settings that come from GitHub (Settings > Secrets and
# variables > Actions), so nobody has to type them on the server. The deploy
# workflow pipes KEY=value lines on stdin; only the keys below are accepted and
# values are never printed. Secrets the server can make itself
# (ADMIN_SESSION_SECRET, CRON_SECRET) are generated once if missing, and plain
# settings get their defaults, so the env file is complete after one run.
set_secrets() {
  umask 077
  touch "$ENV_SOURCE"
  chmod 600 "$ENV_SOURCE"
  local line key value
  while IFS= read -r line || [ -n "$line" ]; do
    case "$line" in *=*) ;; *) continue ;; esac
    key="${line%%=*}"; value="${line#*=}"
    [ -n "$value" ] || continue
    case "$key" in
      SMTP_URL|ADMIN_PASSWORD|GEMINI_API_KEY|ANTHROPIC_API_KEY|COMPANY_GSTIN|RAZORPAY_KEY_ID|RAZORPAY_KEY_SECRET|RAZORPAY_WEBHOOK_SECRET|WHATSAPP_TOKEN|WHATSAPP_PHONE_ID) ;;
      *) echo "   ignored $key (not an accepted setting)"; continue ;;
    esac
    # Values are single-quoted in the file so Docker and Next keep them exactly
    # as typed; a ' or $ cannot be held safely that way, so it is refused.
    case "$value" in *"'"*|*'$'*) echo "   NOT saved $key: it contains ' or \$. Choose another value."; continue ;; esac
    env_set "$key" "'$value'"
    echo "   saved $key"
  done
  env_default ADMIN_SESSION_SECRET "$(openssl rand -hex 32)"
  env_default CRON_SECRET "$(openssl rand -hex 32)"
  # Seals the tracking and partner keys saved in admin. Made once here and
  # kept: changing it makes those saved keys unreadable (re-enter them).
  env_default YAADIGO_SECRETS_KEY "$(openssl rand -hex 32)"
  env_default ADMIN_EMAIL "info@yaadigo.com"
  env_default NOTIFY_FROM_EMAIL "'YaadiGo <info@yaadigo.com>'"
  env_default NOTIFY_REPLY_TO "info@yaadigo.com"
  env_default AI_PROVIDER "gemini"
  echo "Settings in $ENV_SOURCE: $(grep -cE '^[A-Z_]+=' "$ENV_SOURCE") keys (values not shown)."
}

# env_set KEY VALUE: replace or append one line of the env file.
env_set() {
  grep -v "^$1=" "$ENV_SOURCE" > "$ENV_SOURCE.new" || true
  printf '%s=%s\n' "$1" "$2" >> "$ENV_SOURCE.new"
  mv "$ENV_SOURCE.new" "$ENV_SOURCE"
  chmod 600 "$ENV_SOURCE"
}

# env_default KEY VALUE: set only when the key is missing or empty.
env_default() {
  grep -qE "^$1=.+" "$ENV_SOURCE" || { env_set "$1" "$2"; echo "   set $1 (default)"; }
}

# Calls /api/cron/follow-ups from inside the app container: quotation
# chasers, SLA alerts and outbox retries. Every write there is guarded, so
# running it hourly cannot send a customer the same reminder twice.
follow_ups() {
  docker exec yaadigo-app node -e '
    fetch("http://127.0.0.1:3000/api/cron/follow-ups", { headers: { authorization: "Bearer " + process.env.CRON_SECRET } })
      .then(async (r) => { console.log(new Date().toISOString(), r.status, await r.text()); process.exitCode = r.ok ? 0 : 1; })
      .catch((e) => { console.log("follow-ups failed:", e.message); process.exitCode = 1; });
  '
}

# Nightly backup at 03:00 IST, weekly restore check on Sundays at 04:00 IST,
# and the follow-up job every hour at :15 (the server runs on UTC). Output
# goes to /var/log/yaadigo-backup.log and /var/log/yaadigo-cron.log.
schedule() {
  cat > /etc/cron.d/yaadigo-backup <<EOF
# Installed by $APP_DIR/deploy/setup-vps.sh schedule. Times are UTC.
30 21 * * * root bash $APP_DIR/deploy/setup-vps.sh backup >> /var/log/yaadigo-backup.log 2>&1
30 22 * * 6 root bash $APP_DIR/deploy/setup-vps.sh restore-check >> /var/log/yaadigo-backup.log 2>&1
15 * * * * root bash $APP_DIR/deploy/setup-vps.sh follow-ups >> /var/log/yaadigo-cron.log 2>&1
EOF
  chmod 644 /etc/cron.d/yaadigo-backup
  cat /etc/cron.d/yaadigo-backup
}

# ---------------------------------------------------------------------------
# Docker cleanup (Dec 18, Pankaj's yes): only build cache and old versions of
# images whose app still runs a newer one. Never: volumes, containers, any
# image a container uses (running or stopped), any image named in a compose
# file, the newest unused version of each app (rollback), dangling images,
# and nothing at all that belongs to Indian Mountain Rovers or the shared
# travel sites (his words: "dont delete anything for indianmountainrovers.com").
# Prints host names, status codes, image names and sizes only. Never config.
# ---------------------------------------------------------------------------
PROTECT_RE='rover|mountain|imr|travel|holiday|hp-|be-yaadigo|wordpress|wp_|mysql|mongo|postgres|redis|caddy|nginx'

site_hosts() {
  { docker exec rentals-caddy-1 sh -c 'cat /etc/caddy/Caddyfile /etc/caddy/sites/*.caddy /data/migrated/*.caddy 2>/dev/null' 2>/dev/null \
      | grep -E '^[^#[:space:]][^{]*\{' | sed 's/{.*//' | tr ', ' '\n\n' ; } \
    | sed 's#^https\?://##; s#:.*##' | grep -E '^[a-z0-9.-]+\.[a-z]{2,}$' | grep -v '^\*' | sort -u
}

# Every address in the sitemap, asked for the way Google's crawler asks. Prints
# public paths, status codes and how many other pages link to each. Read only.
live_pages_check() {
  log "Every sitemap page, as Googlebot (status  linked from  path)"
  local dir agent path n code robots links bad=0
  dir="$(mktemp -d)"
  agent='Mozilla/5.0 (compatible; Googlebot/2.1; +http://www.google.com/bot.html)'
  get() { curl -s -m 30 -A "$agent" --resolve yaadigo.com:443:127.0.0.1 "$@"; }
  get https://yaadigo.com/sitemap.xml | grep -oE '<loc>https://yaadigo\.com[^<]*' | sed 's#<loc>https://yaadigo.com##' > "$dir/paths"
  n=0
  while read -r path; do
    n=$((n + 1))
    code="$(get -D "$dir/$n.head" -o "$dir/$n.html" -w '%{http_code}' "https://yaadigo.com$path" < /dev/null)"
    robots=""
    if grep -qi '^x-robots-tag:.*noindex' "$dir/$n.head" || grep -qiE '<meta name="robots"[^>]*noindex' "$dir/$n.html"; then robots="noindex"; fi
    grep -oE 'href="/[^"#?]*' "$dir/$n.html" | sed 's/href="//' | sort -u | grep -vxF "$path" >> "$dir/links" || true
    printf '%s\t%s\t%s\n' "$code" "$path" "$robots" >> "$dir/result"
    sleep 0.1
  done < "$dir/paths"
  while IFS="$(printf '\t')" read -r code path robots; do
    links="$(grep -cxF "$path" "$dir/links" || true)"
    if [ "$code" != 200 ] || [ -n "$robots" ] || [ "$links" = 0 ]; then bad=$((bad + 1)); robots="$robots  <-- look"; fi
    printf '%s  %4s  %s %s\n' "$code" "$links" "$path" "$robots"
  done < "$dir/result"
  echo "pages: $n, needing a look: $bad"
  echo "pages showing the retired private number: $(for x in contact llms.txt; do get "https://yaadigo.com/$x" -o "$dir/extra-$x.html"; done; grep -lE "$(retired_number)" "$dir"/*.html | wc -l)"
  rm -rf "$dir"
}

# A private mobile that was shown as YaadiGo's until Dec 2026. Written so that
# the number itself is not in this public file; however it is spaced, this matches.
retired_number() { echo ODgxMDYxNTc4OA== | base64 -d | sed 's/./&[ ().-]{0,2}/g'; }

# Rows that still hold it, by table. Counts only. Staff logins may keep theirs.
retired_number_check() {
  log "Rows holding the retired private number (table count)"
  local t c re; re="$(retired_number)"
  for t in $(db_sql -At -c "select tablename from pg_tables where schemaname = 'public' order by 1" 2>/dev/null); do
    c="$(db_sql -At -c "select count(*) from \"$t\" t where t::text ~ '$re'" 2>/dev/null || echo '?')"
    [ "$c" = 0 ] || echo "$t $c"
  done
  db_sql -At -c "select 'in documents: ' || collection || ' ' || count(*) from documents d where d::text ~ '$re' group by collection" 2>/dev/null || true
  echo "done"
}

# How many backups there are, how big, and whether old ones are being cleared.
backup_report() {
  log "Backups in $BACKUP_DIR (kept $KEEP_DAYS days)"
  echo "files: $(find "$BACKUP_DIR" -type f | wc -l), total: $(du -sh "$BACKUP_DIR" 2>/dev/null | cut -f1)"
  echo "database dumps: $(find "$BACKUP_DIR" -type f -name '*.dump*' | wc -l)"
  echo "older than $KEEP_DAYS days: $(find "$BACKUP_DIR" -type f -mtime +"$KEEP_DAYS" | wc -l)"
  echo "oldest: $(find "$BACKUP_DIR" -type f -printf '%TY-%Tm-%Td %f\n' | sort | head -1)"
  echo "newest: $(find "$BACKUP_DIR" -type f -printf '%TY-%Tm-%Td %f\n' | sort | tail -1)"
  find "$BACKUP_DIR" -type f -printf '%TY-%Tm-%Td\n' | sort | uniq -c
  grep -rhs 'yaadigo.*backup\|setup-vps.sh backup' /etc/cron.d /var/spool/cron/crontabs 2>/dev/null | sed 's/^/schedule: /' || true
}

# Public trip and guide addresses that answered 404, from the web server's own
# log. Only these three kinds of path, no visitor details.
not_found_report() {
  log "Trip and guide pages answered with 404 (path, last day, times)"
  local c dir; dir="$(mktemp -d)"
  # Whichever web server sits in front keeps the log: nginx-proxy writes
  # combined lines, Caddy JSON. Both become "day status path crawler".
  for c in nginx-proxy rentals-caddy-1; do
    timeout 90 docker logs "$c" > "$dir/raw" 2>&1 < /dev/null || true
    sed -E 's/\x1b\[[0-9;]*m//g' "$dir/raw" | grep -aE 'yaadigo\.com' | grep -aE '/(group-tours|customized-tours|blog)/' > "$dir/$c" || true
    echo "$c: $(wc -l < "$dir/raw") lines kept, $(wc -l < "$dir/$c") for trips and guides"
  done
  python3 - "$dir/nginx-proxy" "$dir/rentals-caddy-1" <<'PY' || true
import collections, datetime, json, re, sys
want = re.compile(r"^/(group-tours|customized-tours|blog)/[a-z0-9-]+$")
rows = []
for name in sys.argv[1:]:
    for line in open(name, errors="replace"):
        m = re.search(r'\[(\d\d/\w{3}/\d{4}):[^\]]*\] "(?:GET|HEAD) (\S+)[^"]*" (\d{3})', line)
        if m:
            day, uri, status = datetime.datetime.strptime(m[1], "%d/%b/%Y").date(), m[2], m[3]
        else:
            try:
                d = json.loads(line[line.index("{"):])
                day, uri, status = datetime.date.fromtimestamp(float(d["ts"])), d["request"]["uri"], str(d["status"])
            except Exception:
                continue
        path = uri.split("?")[0]
        if want.match(path):
            rows.append((day, path, status, "Googlebot" in line or "Google-InspectionTool" in line))
missing = collections.defaultdict(list)
for day, path, status, bot in rows:
    if status == "404":
        missing[path].append((day, bot))
for path, hits in sorted(missing.items())[:80]:
    print(path, "last", max(d for d, _ in hits), "times", len(hits), "by Google", sum(b for _, b in hits))
print("Google's own visits to /customized-tours/mauritius-beaches:")
for (day, status), n in sorted(collections.Counter((d, s) for d, p, s, b in rows if b and p == "/customized-tours/mauritius-beaches").items()):
    print(" ", day, status, "x", n)
if rows:
    print("log covers", min(r[0] for r in rows), "to", max(r[0] for r in rows))
PY
  rm -rf "$dir"
}

site_status() {
  log "Sites (host  status  seconds)"
  local h
  for h in $(site_hosts); do
    printf '%-40s %s\n' "$h" "$(curl -s -o /dev/null -m 20 -w '%{http_code} %{time_total}' --resolve "$h:443:127.0.0.1" "https://$h/" || echo 'fail')"
  done
  log "Containers up: $(docker ps -q | wc -l), stopped: $(docker ps -aq -f status=exited | wc -l)"
  docker ps -a --format '{{.Names}}\t{{.Status}}' | sort
}

# Image ids that must stay: used by any container, named in a compose file,
# or matching the protected names.
cleanup_keep_ids() {
  docker ps -aq | xargs -r docker inspect --format '{{.Image}}' | sed 's/^sha256://' | cut -c1-12
  local ref
  for ref in $(grep -rhoE '^\s*image:\s*\S+' /opt /root /home /srv 2>/dev/null --include='*.yml' --include='*.yaml' | awk '{print $2}' | tr -d '"'"'" | sort -u); do
    docker image inspect --format '{{.Id}}' "$ref" 2>/dev/null | sed 's/^sha256://' | cut -c1-12
  done
  docker images --format '{{.ID}} {{.Repository}}:{{.Tag}}' | grep -iE "$PROTECT_RE" | awk '{print $1}'
  # Images whose labels point at a protected compose project.
  docker images -q | sort -u | while read -r id; do
    docker image inspect --format '{{json .Config.Labels}}' "$id" 2>/dev/null | grep -qiE "$PROTECT_RE" && echo "$id"
  done
}

# Prints "id repo:tag size" for every image cleanup would remove.
cleanup_candidates() {
  local keep; keep="$(cleanup_keep_ids | sort -u)"
  # Repositories with at least one image in use by a container.
  local used_repos
  used_repos="$(docker ps -a --format '{{.Image}}' | sed 's/:[^:/]*$//' | sort -u)"
  docker images --format '{{.ID}} {{.Repository}} {{.Tag}} {{.Size}} {{.CreatedAt}}' \
    | grep -v ' <none> <none> ' | sort -k5,6r \
    | awk -v keep="$keep" -v used="$used_repos" '
        BEGIN { n=split(keep,k,"\n"); for(i=1;i<=n;i++) K[k[i]]=1; m=split(used,u,"\n"); for(i=1;i<=m;i++) U[u[i]]=1 }
        { id=$1; repo=$2; tag=$3; size=$4
          if (id in K) next
          if (!(repo in U)) next          # app not running: unclear, keep
          if (!(repo in SEEN)) { SEEN[repo]=1; next }   # newest unused version: keep for rollback
          if (id in DONE) next; DONE[id]=1
          print id, repo ":" tag, size }'
}

cleanup_plan() {
  log "Disk now"; df -BG / | tail -1
  docker system df
  log "Old image versions that cleanup would remove"
  local c; c="$(cleanup_candidates)"
  if [ -n "$c" ]; then echo "$c"; else echo "(none)"; fi
  echo "count: $(printf '%s' "$c" | grep -c . || true)"
  log "Build cache older than 7 days that cleanup would remove"
  docker buildx du --filter until=168h 2>/dev/null | tail -2 || true
}

# Quote reminder check (counts only, never names or contacts).
quote_reminder_check() {
  log "Quote reminders (counts only)"
  db_sql -At -F ' | ' -c "
    select 'sent quotations', count(*)::text from quotations where status = 'sent'
    union all select 'reminder events, last 7 days', count(*)::text from events where type = 'quotation.reminder' and at > now() - interval '7 days'
    union all select 'reminder events, last 24 hours', count(*)::text from events where type = 'quotation.reminder' and at > now() - interval '24 hours'
    union all select 'reminder events, last 2 hours', count(*)::text from events where type = 'quotation.reminder' and at > now() - interval '2 hours'
    union all select 'quotations reminded (7 days)', count(distinct quotation_id)::text from events where type = 'quotation.reminder' and at > now() - interval '7 days'
    union all select 'leads reminded (7 days)', count(distinct lead_id)::text from events where type = 'quotation.reminder' and at > now() - interval '7 days'
    union all select 'most reminders on one quotation (7 days)', coalesce(max(c), 0)::text from (select count(*) c from events where type = 'quotation.reminder' and at > now() - interval '7 days' group by quotation_id) x
    union all select 'first reminder event', coalesce(min(at)::text, '-') from events where type = 'quotation.reminder'
    union all select 'quotations now at 2 reminders', count(*)::text from quotations where jsonb_array_length(reminders) >= 2
    union all select 'cold-alert events, last 24 hours', count(*)::text from events where type = 'quotation.cold' and at > now() - interval '24 hours'
  " 2>&1 || true
}

# PDF check: masked [pdf] log lines and a test render inside the app container.
pdf_check() {
  log "PDF errors in the app log (signatures masked)"
  docker logs --since 72h yaadigo-app 2>&1 | grep -A4 '\[pdf\]' \
    | sed -E 's/(sig|exp|token)=[^&" ]*/\1=***/g; s#/q/[A-Za-z0-9_-]+#/q/***#g' | tail -40 || true
  log "Test render inside the app container"
  local qid; qid="$(db_sql -At -c "select id from quotations order by created_at desc limit 1" 2>/dev/null)"
  docker exec -i -e PDF_TEST_QUOTATION="$qid" yaadigo-app node - <<'JS' 2>&1 | tail -20
const t0 = Date.now();
(async () => {
  let puppeteer;
  try { puppeteer = (await import("puppeteer-core")).default; } catch (e) { console.log("puppeteer-core import failed:", e.message); return; }
  console.log("chrome path", process.env.CHROME_PATH, "no-sandbox", process.env.CHROME_NO_SANDBOX);
  let b;
  try {
    b = await puppeteer.launch({ executablePath: process.env.CHROME_PATH, headless: true,
      args: ["--no-first-run", "--no-default-browser-check", "--disable-extensions", "--no-sandbox"] });
    console.log("launched in", Date.now() - t0, "ms, version", await b.version());
  } catch (e) { console.log("launch failed:", String(e.message).split("\n").slice(0, 6).join(" | ")); return; }
  for (const url of ["http://127.0.0.1:3001/", "http://127.0.0.1:3000/", "https://yaadigo.com/"]) {
    const p = await b.newPage(); const t = Date.now();
    try {
      const r = await p.goto(url, { waitUntil: "networkidle0", timeout: 30000 });
      const pdf = await p.pdf({ format: "A4" });
      console.log(url, "status", r && r.status(), "pdf bytes", pdf.length, "ms", Date.now() - t);
    } catch (e) { console.log(url, "failed:", String(e.message).split("\n")[0], "ms", Date.now() - t); }
    await p.close();
  }
  // End to end: the newest quotation's own PDF page, signed like the app does.
  const qid = process.env.PDF_TEST_QUOTATION;
  if (qid && process.env.ADMIN_SESSION_SECRET) {
    const crypto = await import("node:crypto");
    const exp = Math.floor(Date.now() / 1000) + 300;
    const sig = crypto.createHmac("sha256", process.env.ADMIN_SESSION_SECRET).update(`pdf:quotation:${qid}:${exp}`).digest("base64url");
    const p = await b.newPage(); const t = Date.now();
    try {
      await p.emulateMediaType("print");
      const r = await p.goto(`http://127.0.0.1:3001/pdf/quotation/${encodeURIComponent(qid)}?exp=${exp}&sig=${sig}`, { waitUntil: "networkidle0", timeout: 45000 });
      await p.waitForSelector("[data-pdf-ready]", { timeout: 20000 });
      const facts = await p.evaluate(() => {
        const t = document.body.innerText.toLowerCase();
        return {
          dayByDay: t.includes("day by day"),
          days: (t.match(/\bday \d+\b/g) || []).length,
          cookieNotice: t.includes("can we use cookies"),
          minusBalance: /₹-|−₹/.test(t),
          images: Array.from(document.images).filter((i) => i.naturalWidth > 0).length,
          photos: Array.from(document.images).filter((i) => i.naturalWidth > 500).length,
        };
      });
      console.log("quotation page facts", JSON.stringify(facts));
      const pdf = await p.pdf({ format: "A4", printBackground: true });
      console.log("quotation page status", r && r.status(), "pdf bytes", pdf.length, "ms", Date.now() - t);
    } catch (e) { console.log("quotation page failed:", String(e.message).split("\n")[0].replace(/sig=[^& ]+/, "sig=***"), "ms", Date.now() - t); }
    await p.close();
  }
  await b.close();
  // Through the app itself, three times running: from the second render on, a
  // leftover service worker once broke every PDF (Dec 22). A made-up plan.
  const day = { day: 1, title: "Arrive", location: "Manali", morning: "Arrive.", afternoon: "Rest.", evening: "Walk.", stay: "Hotel", meals: "Dinner", travelTime: "None", tips: ["Carry a jacket"] };
  const plan = { title: "PDF self test", destination: "Manali", durationDays: 1, summary: "A test.", bestTimeNote: "Any", estimatedCostPerPerson: { currency: "INR", min: 1, max: 2, note: "Test" }, days: [day], packing: ["Jacket"], watchOuts: ["None"] };
  for (let i = 1; i <= 3; i += 1) {
    const r = await fetch("http://127.0.0.1:3000/api/plan/pdf", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(plan) }).catch((e) => ({ status: e.message }));
    console.log("app render", i, "status", r.status, r.ok ? (await r.arrayBuffer()).byteLength + " bytes" : r.text ? (await r.text()).slice(0, 160) : "");
  }
})();
JS
  docker exec yaadigo-app sh -c 'df -h /dev/shm | tail -1; free -m | sed -n 2p' 2>&1
}

# What the quotations carry for the PDF (counts and yes/no only).
quote_data_check() {
  log "Quotations: itinerary days, template, photos (no names)"
  db_sql -At -F ' | ' -c "
    select left(q.id, 8), q.status, coalesce(jsonb_array_length(q.itinerary->'days'), 0) as days,
      coalesce(q.content->>'template', '-') as template,
      (q.content ? 'heroImageId' or q.content ? 'heroImageUrl') as hero,
      coalesce(jsonb_array_length(q.content->'galleryImageIds'), 0) as gallery,
      (l.itinerary is not null) as lead_plan, left(coalesce(l.source, '-'), 20) as source,
      q.duration_days, left(coalesce(q.destination, '-'), 30)
    from quotations q left join leads l on l.id = q.lead_id order by q.created_at desc limit 10" 2>&1 || true
  db_sql -At -c "select string_agg(distinct k, ' ') from quotations, jsonb_object_keys(coalesce(content, '{}'::jsonb)) k" 2>&1 || true
}

DOCKER_CLEANUP_ONCE="2026-12-18-old-rentals-images"
docker_cleanup_once() {
  [ -n "$DOCKER_CLEANUP_ONCE" ] || return 0
  local marker="/root/docker-cleanup-$DOCKER_CLEANUP_ONCE"
  [ -e "$marker" ] && { echo "Docker cleanup already done ($DOCKER_CLEANUP_ONCE)."; return 0; }
  site_status > /tmp/sites-before.txt; cat /tmp/sites-before.txt
  log "Disk before"; df -BG / | tail -1
  local id
  for id in $(cleanup_candidates | awk '{print $1}'); do
    docker rmi "$id" >/dev/null 2>&1 && echo "removed $id" || echo "kept $id (in use or shared)"
  done
  # Build cache is shared by every site's builds, Indian Mountain Rovers'
  # included, so it stays until Pankaj says otherwise.
  log "Disk after"; df -BG / | tail -1
  docker system df
  sleep 5
  site_status > /tmp/sites-after.txt; cat /tmp/sites-after.txt
  log "Sites whose status changed"
  diff <(awk '{print $1, $2}' /tmp/sites-before.txt) <(awk '{print $1, $2}' /tmp/sites-after.txt) || true
  date -u > "$marker"
}

case "${1:-}" in
  bootstrap) bootstrap ;;
  inspect) inspect ;;
  app) app ;;
  cutover) cutover ;;
  rollback) rollback ;;
  unroute) unroute ;;
  backup) backup ;;
  restore-check) restore_check ;;
  schedule) schedule ;;
  follow-ups) follow_ups ;;
  set-secrets) set_secrets ;;
  restore) restore "${2:-}" "${3:-}" ;;
  *) echo "usage: bash $0 bootstrap|inspect|app|cutover|rollback|unroute|backup|restore-check|schedule|follow-ups|set-secrets|restore"; exit 1 ;;
esac
