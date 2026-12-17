# Production on Swarm

The production origin is `https://www.progwise.net`. The base stack has no published port, public proxy network or routing labels. Deploying a new image does not switch traffic. Keep Pages running during acceptance.

## Provisioning

Use a trusted manager and deploy `ops/production.yml` as `progwise-prod`. Render with `docker stack config` privately. Its output contains account configuration. Never include it in CI logs.

- Supply IMAGE by digest and WORKER as a stable node hostname. For a locally loaded bootstrap image use a unique commit tag and `docker stack deploy --resolve-image never`.
- Supply the team JSON, owner, sender, Turnstile site key, allowed business domains and vector store ID through the manager environment. Map each SECRET_* variable to an existing external Swarm secret name. Keep the actual mappings, roster and provisioning scripts private.
- Use one replica on the pinned worker. The local volume `progwise-prod_data` holds SQLite state. Moving to a different worker requires restoring that volume first. Stop-first updates avoid concurrent writers and cause a brief interruption.
- Before ingress, pipe `ops/smoke.mjs` to `docker exec -i CONTAINER node --input-type=module` on the worker. This tests localhost with the configured HTTPS Origin, including live Calendar availability, without sending mail. It assumes the private proxy setting.

## Release contract

The Booking checks workflow tests pull requests. A push to main runs the checks again, publishes the commit image to GHCR and passes its digest to a serialized production job. Superseded commits are skipped. The Pages workflow remains independent.

Limit the production environment to the main branch. Store DEPLOY_HOST (user@host), DEPLOY_KNOWN_HOSTS (verified host key) and DEPLOY_KEY (dedicated SSH private key) there. The manager must allow SSH from the runner. Install the matching public key with OpenSSH restrict and a fixed forced command. Rotate by checking the new key before removing the old one.

The private command accepts only `check` or `deploy sha256:<64 lowercase hex characters>`. It locks deployments, reads a short-lived package read token from stdin, uses temporary Docker credentials, and updates only `progwise-prod_web` to `ghcr.io/progwise/web` at that digest. It verifies the final digest and completed update state. A rollback must fail the job. Verify the first main run has package write and read access. Retain the running and previous images on the worker. For recovery on an empty worker, authenticate again to pull the selected digest.

## Recovery and cutover

- Check `docker service ps progwise-prod_web` and the update status. Swarm rolls back failed tasks during the three-minute monitor window. To revert an otherwise healthy bad release, use `docker service rollback progwise-prod_web` after checking the previous spec and schema compatibility. Image rollback does not revert data. Revert the corresponding Git change before another release.
- The worker snapshots SQLite daily using its online backup API, verifies integrity and retains seven days locally. Monitor snapshot age and the progwise-prod system log. Arrange encrypted off-host copies before opening bookings. To restore, stop writes by scaling to zero, preserve the current volume, check the snapshot in isolation, then restore it as bookings.sqlite in a clean volume with UID 1000 and no stale WAL or SHM files. Reconcile Calendar and queued mail before resuming.
- Before changing DNS, configure TLS and a restricted proxy path. Replace loopback trust with the actual immediate proxy IP and overwrite X-Real-IP from a verified client address. Follow [the proxy checklist](../BOOKING.md#deployment-and-proxy). Verify both hostnames, the apex redirect to www, two client addresses, Turnstile, mail links, both booking flows, cancellation and reminders. Coordinate retirement of any overlapping booking schedules. Keep Luma for workshops.
