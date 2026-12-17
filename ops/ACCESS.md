# Access, cost and rotation

Store the actual inventory in an organization-controlled vault such as Bitwarden. Keep a second authorized recovery path independent of the worker. Before handover, have another authorized operator locate each item, confirm access and perform the synthetic restore. A placeholder in these instructions does not establish that the matching vault entry exists.

| System | Required control and private inventory | Cost or operational limit |
| --- | --- | --- |
| Hetzner | Owner and recovery access, manager and worker SSH aliases, verified host fingerprints, private network, firewall, node labels, Swarm recovery material and volume location | Server, bandwidth and disk plan. Local volumes depend on one node. |
| GitHub | Repository, main branch rules, production environment, Actions, GHCR read/write and fallback Pages configuration | Runner minutes, package storage and transfers depend on account plan. |
| Cloudflare | Zone access, rollback records, proxy TLS mode, authenticated origin pulls, Turnstile widget, R2 bucket, location and scoped S3 credentials | Metered R2 Standard storage and operations across the account. Monitor usage and billing. |
| Google Workspace and Cloud | Internal OAuth app, Calendar API, organizer, grant, calendar permissions and recovery access | Workspace subscription, Calendar quotas and Meet availability. No Gmail send permission required. |
| Mailjet | Sender verification, SPF/DKIM records, delivery dashboard and API key pair | Check provider limits. Web budget is 100 messages per day with 20 reserved for follow-ups. Monitoring sends separately against the provider account. |
| OpenAI | Project owner, server key, model permissions, vector store and original approved knowledge files | GPT-5.4 for production conversations and business lookup. Unset advisor model defaults to GPT-4.1 mini. Budget for tokens, web search and vector storage. |
| Luma | Organizer account and registration URLs in the workshop schedule | Check plan and paid-event fees before publishing. |
| Recovery | age identity and recipient fingerprint, protected private inputs, installed versions and dated recovery test record | Loss of the identity makes the corresponding archives unreadable. |

Check provider dashboards for actual rates, quotas, invoices and renewal contacts. Do not copy invoices, account identifiers, staff profiles, keys or original knowledge documents into Git. The [R2 pricing page](https://developers.cloudflare.com/r2/pricing/) describes the shared free allowance and overages.

## Private inputs

Supply these in the relevant operator shell. Use a protected vault or owner-only files outside the checkout. Avoid shell history, debug tracing and secret values on command lines. A new clone needs no populated `deploy/` folder. Docker stack interpolation reads exported variables. Rendered output contains private information.

| Where | Names and purpose |
| --- | --- |
| Web manager | `IMAGE` is the approved GHCR digest reference. `WORKER` is the Docker node hostname. `BOOKING_TEAM`, `CALENDAR_OWNER`, `BUSINESS_DOMAINS`, `OPENAI_VECTOR_STORE_ID`, `MAILJET_FROM`, `TURNSTILE_SITE_KEY` come from [booking setup](../BOOKING.md). |
| Swarm | `SECRET_DIR` is an absolute private directory containing the files below. Export the versioned **names** of the external Swarm secrets as the matching variables. |
| Gateway | `EDGE_NETWORK` is the actual Caddy overlay name. `GATEWAY_CONFIG` is a fresh Docker config name. `ORIGIN_CA_FILE` points to the verified public Origin Pull CA certificate. The [internal TLS setup](DEPLOY.md#internal-gateway-certificates) lists the five versioned Swarm secret references. Record their expiry and renewal owner. Fresh edge bootstrap also needs `CADDY_PROXY_IMAGE` and `MANAGER`. |
| Alerts | `MANAGER` and `WORKER` are node hostnames. `MANAGER_HOME` and `WORKER_HOME` are absolute service-account directories. Set `MAILJET_FROM`, `ALERT_TO`, both Mailjet secret references and a fresh `MONITOR_VERSION`. |
| Worker | EU bucket endpoint, public age recipient and scoped curl credential file as described in [Recovery](RECOVERY.md). |
| GitHub production environment | `DEPLOY_HOST`, `DEPLOY_KEY` and `DEPLOY_KNOWN_HOSTS` as described in [Deployment](DEPLOY.md). |

| Private filename | Variable containing the Swarm secret name |
| --- | --- |
| GOOGLE_CLIENT_ID | SECRET_CLIENT_ID |
| GOOGLE_CLIENT_SECRET | SECRET_CLIENT_SECRET |
| GOOGLE_REFRESH_TOKEN | SECRET_REFRESH_TOKEN |
| MAILJET_API_KEY | SECRET_MAILJET_API_KEY |
| MAILJET_SECRET_KEY | SECRET_MAILJET_SECRET_KEY |
| TURNSTILE_SECRET_KEY | SECRET_TURNSTILE_SECRET_KEY |
| OPENAI_API_KEY | SECRET_OPENAI |

## Rotation

1. Record consumers and a rollback window. Create a replacement at the provider. Use a new Swarm name for each changed value. Existing names are reused unchanged. Run `ops/provision.sh secrets` on the manager, then apply the appropriate stacks. On a live installation use `live`, never `private`.
2. Rotate a Mailjet pair together and update both the web and monitor stacks. Check delivery with a controlled mailbox and validate monitor templates in sandbox mode. Rotate Turnstile site and secret keys together and verify a real request on the exact hostname.
3. For Google, follow [organizer authorization](../BOOKING.md#google-account-setup). Preserve access to calendars containing outstanding appointments. For OpenAI, check both knowledge retrieval and business lookup. Rotate R2 credentials with a synthetic round trip before revoking old access.
4. For age, keep old identities until all archives encrypted to them have expired. Verify the replacement recipient and perform a restore before relying on it. Replace the GitHub SSH key using the restricted deployment procedure. Review Cloudflare CA and Caddy renewal before expiration.
5. Check staging, production, monitoring and rollback dependencies before revoking old provider credentials and retiring unused secrets. Remove temporary plaintext inputs from secure workspaces under the organization's retention policy. Record the date, owner and test result privately.
