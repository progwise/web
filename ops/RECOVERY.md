# Booking backups and recovery

The worker runs `backup/daily.sh` through cron at 04:17 Europe/Berlin. It gives the pipeline 20 minutes. A successful day produces a verified local SQLite snapshot and an encrypted, verified R2 copy. A daily schedule can lose up to a day of changes, more after missed runs. No fixed recovery time is guaranteed. Infrastructure, provider settings, documents and secrets need separate recovery access.

## Install on a worker

Use Bash 5, Docker access, cron, GNU coreutils, util-linux, Python 3.11+ with SQLite, curl with AWS SigV4 support and age. Use a protected service account with UID 1000, the Berlin system time zone and a working system log. Keep the manager and worker clocks synchronized.

1. In Cloudflare provision a private **Standard** R2 bucket restricted to the European Union jurisdiction. Disable public URLs. Apply an enabled seven-day lock and a separate lifecycle rule deleting all objects after seven days. The default multipart abort rule alone does not expire snapshots. Verify the [bucket lock](https://developers.cloudflare.com/r2/buckets/bucket-locks/) and [lifecycle settings](https://developers.cloudflare.com/r2/buckets/object-lifecycles/). Deletion may occur later than the expiration timestamp.
2. Create an [account token](https://developers.cloudflare.com/r2/api/tokens/) with object read/write on this bucket only. Keep the S3 access pair in the vault. On a secure recovery computer generate an age identity **only for a new installation**. Use `age-keygen -o "$IDENTITY"` with umask 077. Store and verify an independent protected copy of the identity. Derive the public recipient with `age-keygen -y "$IDENTITY"`. Only that recipient belongs on the worker.
3. On the worker, create `$HOME/.progwise-prod-tools` with mode 0700. Use the private inputs below, each owned by the service account with mode 0600. Populate with a secure editor or vault integration. Avoid credentials in arguments and shell history.

| Filename | Contents |
| --- | --- |
| endpoint | One line in the form `https://<account-id>.eu.r2.cloudflarestorage.com/<bucket>` without a trailing slash |
| recipient | The age public recipient |
| r2.curl | One curl config line in the form `user = "<access-key-id>:<secret-access-key>"` |

4. Run `ops/backup/install.sh` on the worker. It installs the snapshot, uploader and wrapper together. Preserve previous scripts for rollback before an upgrade. It does not install a cron entry. For the first check use the following on an authorized recovery workstation. The synthetic archive contains a single test value and expires with other objects.

```sh
umask 077
ssh -o StrictHostKeyChecking=yes "$WORKER_SSH" '~/.progwise-prod-tools/upload --synthetic' > "$PRIVATE_DIR/test.sqlite.age"
python3 ops/backup/restore.py "$PRIVATE_DIR/test.sqlite.age" --identity "$IDENTITY" --synthetic
```

5. Run `~/.progwise-prod-tools/daily` on the worker. Check `~/.progwise-prod-tools/last-upload` and confirm the matching object in R2. Run an authorized production restore check below. Use `ops/backup/schedule.sh` on a new worker. It refuses to duplicate a pre-existing backup schedule. For upgrades check the existing job calls the new wrapper once per day. Verify `crontab -l`, `systemctl is-active cron` and the next scheduled upload.

The installer saves the absolute path of age in `~/.progwise-prod-tools/age.path` so cron uses the same executable. Rerun the installer if age moves.

Both local and off-site snapshots expire after seven days to limit retention of personal data. If a mistaken deletion or logical corruption goes unnoticed for a week, every remaining copy may already contain the error.

The snapshot script runs the SQLite online backup API in the healthy application task, checks integrity and retains seven days of local snapshots in `~/.progwise-prod-backups`. Local snapshots are **plaintext**. Limit access and protect storage. The uploader encrypts the exact snapshot with age, uploads the UTC timestamped archive, downloads it for a byte comparison and records the name and ciphertext SHA-256. A successful upload check alone cannot prove the identity still works.

## Alerts

Create `$HOME/.progwise-backup-alerts` on the manager and `$HOME/.progwise-backup-status` on the worker, both with mode 0700 under UID 1000. Seed a verified run before deploying the monitor to avoid an initial overdue alert. Export the [monitor inputs](ACCESS.md) and run `ops/provision.sh monitor` on the manager. Use a new config version when changing watch.py. Inspect both replicas and the persisted timestamp.

The private status service reads run timestamps and outcomes only. The manager polls every minute. A reported failure triggers an email. If no verified upload appears by 04:47 Berlin time, a missed-run alert covers a stalled job, lost worker or inaccessible status endpoint. The monitor records accepted notifications in `sent.json`, suppresses ordinary duplicates and retries Mailjet errors. Provider acceptance does not guarantee delivery. A manager outage, corrupt state or provider outage can silence alerts. Check R2 freshness independently.

- Check cron, `~/.progwise-backup-status`, disk space, the web task and `journalctl -t progwise-prod`. Compare the latest real object with the expected run time. Ignore synthetic objects.
- If the local copy exists but R2 is missing, verify endpoint, time, recipient, credentials and provider availability. If R2 is current but alerts persist, check the monitor network, state directory, time zone and Mailjet logs. Do not delete deduplication state to silence the monitor.
- After repair run the daily wrapper, verify the encrypted upload, then confirm the manager has read the latest timestamp. Rehearse alert logic with `python3 -B ops/monitor/test.py`. For provider validation inside the monitor container use `python -B -c "from watch import send; send('Test','Backup monitor validation',sandbox=True)"`. Sandbox sends no email.

## Verify and restore

Only authorized operators may decrypt production data. Work on a private encrypted filesystem with umask 077, core dumps disabled, sufficient memory and trusted swap settings. Use Python 3.11+ with SQLite deserialization and age. Download the chosen timestamped archive from the authenticated EU bucket. Prefer a known good snapshot before the incident. If available, compare its encrypted digest with the recorded value and obtain the plaintext hash from the corresponding original worker snapshot. The worker is optional for disaster recovery.

```sh
ulimit -c 0
python3 ops/backup/restore.py "$ARCHIVE" --identity "$IDENTITY"
```

Add `--sha256 "$EXPECTED_PLAINTEXT_SHA256"` when available. The tool authenticates the ciphertext, checks SQLite integrity, foreign keys and all expected tables in memory. It adjusts WAL mode only in the verification copy. For a drill stop here. Record the date, archive identifier and result privately. Repeat after key, schema or storage changes and regularly thereafter.

### Replace a lost or corrupted volume

1. Stop releases, isolate traffic and scale the old service to zero if present. Verify there are no active writers or duplicate maintenance jobs. Preserve the old volume and its WAL files for rollback. On a replacement node use a clean volume with the stack's expected name. If the original volume exists on the same host, use a different worker or a reviewed volume override. Never overwrite the original.
2. Run the verifier again with `--output "$PRIVATE_DIR/bookings.sqlite"`. It refuses to overwrite an existing file. Transfer the verified file through an authenticated encrypted channel to a protected directory on the replacement worker. Keep the age identity off the worker.
3. Inspect the recovered state against live Calendar events, pending reservations, buffers, cancellations, reminder queues and already delivered messages. Reconcile changes after the snapshot, including deletions and expired access links. Resolve discrepancies before starting the process. Do not launch an unrestricted copy to inspect it. Maintenance runs immediately.
4. On an empty replacement worker with the approved application image available, import only the reconciled database. This command refuses a nonempty volume. Inspect the volume name and confirm placement before proceeding.

```sh
docker volume create progwise-prod_data
docker run --rm --network none --user 0:0 --entrypoint sh \
  -v progwise-prod_data:/restore \
  --mount "type=bind,src=$PRIVATE_DIR/bookings.sqlite,dst=/source,readonly" \
  "$IMAGE" -ec 'test -z "$(ls -A /restore)" && test -s /source || exit 1
    umask 077
    cp /source /restore/bookings.sqlite
    chown 1000:1000 /restore /restore/bookings.sqlite'
```

5. Follow [Deployment](DEPLOY.md) for a new cluster. For an existing cluster pin the replacement worker, ensure only one replica, then apply the live stack. Verify public routes, calendar availability and controlled booking, move and cancellation. Restore backups and alerts, verify a new archive, then resume releases. If checks fail, isolate the replacement and reconcile any writes before switching back. Dispose of temporary recovery material under the organization's data policy.
