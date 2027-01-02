# Watch a live intrusion attempt

Start Trapman with `npm start` and sign in at [Admin → Notifications](http://localhost:9091/admin#notifications).
The watchdog runs even when the dashboard is closed. Choose **Watch live** to inspect a flagged
session's requests and network map. The dashboard refreshes every two seconds while visible.

## Preview delivery without sending anything

1. Leave other notifiers stopped. In a second terminal, from the same folder, run `npm run notify -- --dry-run`.
2. Enable the desired channels under **Notifications**, review the changes and save. Confirm the
   service shows **Connected** and the channels show **Dry run**. No provider credentials are needed.
3. Use **Agents + bait use** to include scripted visitors. On a local test maze, `npm run sim` can
   trigger a bait alert. For an entirely mocked check, use `npm run test:admin` instead.
4. Turn off any channels you do not want, then stop the preview with Ctrl+C. **The saved switches
   remain enabled when you stop a dry run.** A real notifier will pick up active sessions on launch.

## Connect destinations

Give the following environment variables only to the notifier. Keep them out of the repository,
dashboard, and maze process. On a deployment with outbound traffic blocked, run the notifier
in a separate environment permitted to reach just the configured providers. Share only the
`notifications` subdirectory of the data directory, with read and write access. The default
Docker image contains only the maze and dashboard. Run the notifier from a separate checkout.

| Channel | Notifier environment | Provider setup |
| --- | --- | --- |
| Amazon SES | `SES_FROM`, `SES_TO` (comma-separated), `AWS_REGION` and optionally `AWS_PROFILE` | Install AWS CLI v2, configure credentials with permission to send via [SES v2](https://docs.aws.amazon.com/cli/latest/reference/sesv2/send-email.html), and use a verified sender. In the SES sandbox, verify recipients too. |
| Microsoft Teams | `TEAMS_WEBHOOK_URL` | Create a [Teams Workflows incoming webhook](https://learn.microsoft.com/en-us/microsoftteams/platform/webhooks-and-connectors/how-to/connectors-using) that accepts the signed HTTPS URL without an additional identity token. Route the Adaptive Card to your channel. Keep the URL private. |
| Jira Automation | `JIRA_WEBHOOK_URL` and `JIRA_WEBHOOK_TOKEN` | Create an [incoming webhook trigger](https://support.atlassian.com/cloud-automation/docs/configure-the-incoming-webhook-trigger-in-atlassian-automation) accepting a payload without issue keys. The notifier passes the secret in `X-Automation-Webhook-Token`. Your rule decides whether to create an issue. |

For Jira, use `{{webhookData.title}}` as the summary and `{{webhookData.text}}` as the description.
The payload also provides `reason`, `session`, `count`, `requests`, `depth` and `watch`.

Set `TRAP_DATA_DIR` in the notifier if its data directory differs from `data`. It reads
`$TRAP_DATA_DIR/notifications/alerts.json` and writes a heartbeat to `delivery.json` alongside it.
Set `DASH_PORT` to the local port of the dashboard or SSH tunnel (default 9091). Links point to
`localhost` and still require dashboard sign-in. Keep the dashboard private.

Run **one** `npm run notify` process, then enable only your intended destinations in Admin.
For unattended operation, keep that process running under your service manager. A channel marked
**Ready** has configuration present. **Delivered** means the provider accepted a request.
Check the provider's logs for actual delivery or rule execution. **Failed** means the last attempt failed.
Check the AWS CLI, credentials or webhook configuration, then restart the notifier after changes.

## Volume and privacy

Every four seconds during activity, Trapman updates a bounded local snapshot. The notifier polls
every two seconds and ignores snapshots older than 15 seconds. It sends at most one summary per
minute per channel, with the number of new alerts and a link to the highest priority one.
A continuing session at the same alert level is suppressed for ten minutes. A failed delivery
can retry after a minute while the alert is active. Restarting the notifier clears its cooldowns.
There is no backlog of historical notifications.

Summaries share a short session ID, reason, activity counts, depth and local watch link. IP addresses,
visitor-supplied text, request bodies, credentials and logs stay out of the message.
Treat the session IDs and local snapshot files as private. Switch off external channels to keep
the watchdog local, or choose **Off** to stop tracking alerts.
