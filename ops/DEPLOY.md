# Provision, release and roll back

## Rebuild order

Use an approved commit on trusted hosts. Commands below run from the repository root unless noted. Review [private inputs](ACCESS.md) first. Use a clean, authorized checkout and a private terminal. Do not pipe rendered stack files into logs.

1. Provision Linux AMD64 manager and worker machines with Docker Engine, OpenSSH, time synchronization, Bash, Python 3.11+, OpenSSL and a non-root service account with UID 1000 and Docker access. Treat Docker access as root-equivalent. Verify host fingerprints through an independent trusted channel. Limit operator SSH, isolate cluster traffic and expose public HTTP and HTTPS only at the ingress. Follow [Docker's Swarm setup](https://docs.docker.com/engine/swarm/swarm-tutorial/). Initialize on the private manager address, join the worker with the private join command and confirm both are Ready with `docker node ls`. Never publish join tokens. A single manager has no control-plane failover.
2. Recover the private accounts and inputs in [Access](ACCESS.md). Confirm or recreate the internal Google grant, Mailjet sender, managed Turnstile widget, OpenAI store and approved knowledge. Pin the worker that owns the volume. For replacement or disaster recovery, **restore and reconcile the database before starting web** using [Recovery](RECOVERY.md). Starting an empty volume will not recover reservations.
3. On the manager authenticate to GHCR with read-only package access using `docker login ghcr.io --password-stdin -u "$REGISTRY_USER"` with the credential on stdin. Use an isolated temporary Docker config. Set `IMAGE` to `ghcr.io/progwise/web@sha256:<approved manifest digest>`. Check `docker buildx imagetools inspect "$IMAGE"`. Verify the image source revision and platform. If the registry is lost, build a reviewed checkout with `docker buildx build --platform linux/amd64 --push -t "ghcr.io/progwise/web:$(git rev-parse HEAD)" .` using authorized publish access. Record and approve the new registry digest.
4. Export the private web variables and versioned secret references. Place the seven secret files in `SECRET_DIR` with permissions 0600 or 0400. Run the following on the manager for **a new stack only**.

```sh
ops/provision.sh secrets
ops/provision.sh private
docker stack services progwise-prod
docker service ps progwise-prod_web
```

5. On the worker verify exactly one healthy web task, then test private loopback. This step calls Calendar. After gateway trust is enabled, loopback API requests should return 403.

```sh
cid=$(docker ps -q --filter label=com.docker.swarm.service.name=progwise-prod_web --filter health=healthy)
docker exec -i "$cid" node --input-type=module - --loopback < ops/smoke.mjs
```

6. Install the [backups and independent monitor](RECOVERY.md). Confirm a verified upload, a successful restore and a healthy status check. Prepare the edge and CI access below. Keep acceptance and the decision to switch traffic separate.

## Edge and HTTPS

The live route is Cloudflare → Caddy → NGINX → Node. Caddy on the manager uses Docker service labels and persists Let's Encrypt state. NGINX joins the edge and private overlays. Web joins only the private overlay. The routing mesh obscures the original source address. Caddy requires an authenticated Cloudflare connection and NGINX overwrites forwarded addresses using the Cloudflare client header. The web service checks the immediate peer against current `tasks.gateway` IPv4 answers and fails closed on DNS errors. NGINX refreshes `tasks.web` directly to avoid service VIP translation.

- Prepare the [internal gateway certificates](#internal-gateway-certificates) first. Reuse the existing trusted Caddy overlay. For an empty cluster only, choose a dedicated non-overlapping private IPv4 subnet, set `EDGE_NETWORK`, `MANAGER` and a pinned, reviewed [caddy-docker-proxy](https://github.com/lucaslorentz/caddy-docker-proxy) image with inline CA support. Run `docker network create --driver overlay --subnet "$EDGE_SUBNET" "$EDGE_NETWORK"` and `docker stack deploy -c ops/edge/bootstrap.yml caddy`. The plugin has highly privileged Docker socket access even with a read-only mount. Restrict services, network membership and label writers accordingly. Never deploy a duplicate listener on a shared edge.
- NGINX requires both an allowed source address and a client certificate from the dedicated internal CA on port 8443. The old plaintext listener is removed. Only trusted infrastructure may join it. Review membership and IPAM before enabling the route. Re-render if the subnet changes. The gateway must share the private overlay with web. Do not publish either application's port.
- Use [Cloudflare Global Authenticated Origin Pulls](https://developers.cloudflare.com/ssl/origin-configuration/authenticated-origin-pull/set-up/global/). Verify the CA from Cloudflare and check its expiry. The shared certificate authenticates the Cloudflare network, not an individual account. The origin pulls CA is distinct from the public Let's Encrypt server certificate. The zone used Full mode at cutover. Review strict certificate verification for this hostname separately before making zone-wide changes.
- On the manager, set `ORIGIN_CA_FILE`, `EDGE_NETWORK`, `GATEWAY_CONFIG` and `WORKER`. Run `ops/edge/deploy.sh` after the private web network exists. It creates a versioned NGINX config and adds the gateway to the existing stack. Run `ops/provision.sh live` with the approved web variables to switch trust to `tasks.gateway`. Never use `--prune` with these partial stack files. Check the service tasks and Caddy configuration. Applying labels starts certificate issuance.
- Preserve the previous web record and proxy mode privately. For a planned cutover, arrange certificate validation in advance where possible. HTTP validation must reach Caddy on port 80. The first request can fail while the old origin still answers. A 525 can occur until Caddy retries and installs the certificate. Keep the validation path working for renewals. Coordinate the proxied www record with the approved ingress address. Preserve mail, apex and unrelated DNS records.
- Run `node ops/smoke.mjs` through the public host. Verify HTTP to HTTPS, apex to www and rejection of unauthenticated direct origin traffic. Check both audiences in different languages from independent clients, including Turnstile, real mail to an authorized mailbox, the invitation, rescheduling, cancellation and release of both buffers. Verify Luma. During a controlled exercise replace the gateway task and repeat the API checks. Check certificate rotation and app health separately.

### Internal gateway certificates

This is a manual infrastructure upgrade. Deploying a new web image alone leaves the previous gateway unchanged. Schedule a maintenance window for shared Caddy updates and the gateway port change. Save both previous service specs and keep their configs and secrets available for rollback.

1. On a trusted workstation with OpenSSL 3 and Git, set `CERT_DIR` to a new absolute directory outside any checkout or synced folder. Run `ops/edge/issue.sh "$CERT_DIR"`. Use the resulting CA exclusively for this pair. Keep the CA key offline. This CA is separate from the public Let's Encrypt and Cloudflare Origin Pull certificates.
2. With a secure Docker context targeting the manager, export five fresh versioned secret **names** from the private inventory. Create the secrets below. Run the stack commands with the same names. Never put key contents in labels, config files or environment variables.

```sh
docker secret create "$EDGE_CA_PEM" "$CERT_DIR/ca.pem"
docker secret create "$EDGE_CADDY_PEM" "$CERT_DIR/caddy.pem"
docker secret create "$EDGE_CADDY_KEY" "$CERT_DIR/caddy.key"
docker secret create "$EDGE_GATEWAY_PEM" "$CERT_DIR/gateway.pem"
docker secret create "$EDGE_GATEWAY_KEY" "$CERT_DIR/gateway.key"
```

3. Fresh clusters use the bootstrap mounts above. For an existing Caddy service, first check for target name conflicts and confirm the proxy supports the TLS transport settings in `edge/stack.yml`. Add these mounts to its managed service definition so future deployments preserve them. For the initial upgrade the equivalent command for a root-run proxy is

```sh
docker service update \
  --secret-add "source=$EDGE_CA_PEM,target=ca.pem,mode=0400" \
  --secret-add "source=$EDGE_CADDY_PEM,target=caddy.pem,mode=0400" \
  --secret-add "source=$EDGE_CADDY_KEY,target=caddy.key,mode=0400" \
  "$CADDY_SERVICE"
```

4. Verify Caddy health before deploying the gateway as above. The gateway mounts only the CA certificate and its own server pair. Run `ops/edge/test.sh` for an isolated Docker check with disposable certificates. After deployment verify the public smoke checks and confirm a direct gateway request without a client certificate is rejected. If the upgrade fails, restore the previous gateway service and then the prior Caddy spec.
5. The leaf certificates expire after 365 days. Schedule renewal at least 30 days early. Repeat issuance with a fresh CA and new secret names. In a maintenance window replace the previous mounts at the same targets on both services, redeploy with a fresh gateway config and repeat the checks. Expect interrupted access while trust differs. Retire old secrets only after the rollback window.

## Delivery from GitHub

The [booking workflow](../.github/workflows/booking.yml) tests pull requests and main pushes. It checks both builds, the container and operations templates. On successful main runs it publishes to GHCR via Buildx and checks that the digest resolves. The production job serializes releases and skips superseded commits. The [Pages workflow](../.github/workflows/deploy.yml) is independent.

1. Limit the GitHub `production` environment to the main branch. Review changes to workflows, the image and the release command as privileged code. Permit the workflow to publish and read the package. Ensure the runner can reach SSH on the manager.
2. Install `ops/release.sh` on the manager under the deployment account as a fixed, owner-only executable. Generate a dedicated Ed25519 key pair on a trusted administration machine using `ssh-keygen -t ed25519 -f "$KEY_FILE" -N ''` in a protected temporary directory. Add **only** the public key as a new authorized_keys line. Substitute the absolute installed path and the generated public key.

```text
restrict,command="/absolute/path/to/release.sh" ssh-ed25519 <public-key>
```

3. Save the independently verified SSH host key in a private known_hosts file for the exact hostname used below. Test the deployment key before retiring any previous key. The check should report the target service and rollback policy. The second command should exit 64.

```sh
ssh -i "$KEY_FILE" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$HOSTS_FILE" "$DEPLOY_HOST" check
ssh -i "$KEY_FILE" -o IdentitiesOnly=yes -o StrictHostKeyChecking=yes -o UserKnownHostsFile="$HOSTS_FILE" "$DEPLOY_HOST" 'deploy latest'
```

4. Set `DEPLOY_HOST` to the SSH user and hostname, then install the three environment secrets through stdin in the authorized repository.

```sh
printf '%s' "$DEPLOY_HOST" | gh secret set DEPLOY_HOST --env production
gh secret set DEPLOY_KEY --env production < "$KEY_FILE"
gh secret set DEPLOY_KNOWN_HOSTS --env production < "$HOSTS_FILE"
```

The forced command accepts only `check` or `deploy sha256:<64 lowercase hex characters>`. It locks updates, uses a job-scoped registry token in a temporary config and checks the final service image and update status. Retain the previous image locally. A cold pull after the job token expires may require renewed registry authentication. Confirm the next approved release in Actions, compare the running digest with the published one, then run the public smoke check.

## Rollback and staging

Swarm monitors a stop-first update for three minutes and rolls back a failing task. For a bad but healthy release, first verify the previous spec, secret availability and database compatibility. Pause concurrent releases. Run `docker service rollback progwise-prod_web` and verify the image and routes. A service rollback also restores previous configuration and cannot revert data. If the previous spec is unsuitable, explicitly redeploy the last compatible digest with `ops/provision.sh live`. Revert the corresponding Git change through review. For a failed traffic cutover restore the saved proxied www record only after checking the fallback. Pages cannot handle direct booking or management URLs. Preserve the database and arrange continuity for existing appointments.

For private staging use a separate stack, worker volume, provider inputs and secret references. Render and deploy with `docker stack deploy --with-registry-auth -c ops/production.yml -c ops/staging.yml progwise-stage`. Never attach the public gateway. Run `ops/tunnel.sh WORKER_SSH_ALIAS` from the workstation and open the loopback origin on port 4388. Reconnect after replacement. A separate volume does not isolate a shared provider account. Use controlled recipients and calendars, cancel tests and account for provider quotas.
