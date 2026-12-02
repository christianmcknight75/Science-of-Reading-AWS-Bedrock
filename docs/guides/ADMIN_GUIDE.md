# Reading Helper — Administrator Guide

This guide covers approving teacher accounts, managing the research library, and keeping the system healthy.
For deployment and infrastructure, see the [Runbook](RUNBOOK.md).

---

## Approving teacher accounts

Accounts are invite-only. Teachers cannot create their own accounts without your approval.

### When a teacher requests access

1. Sign in to Reading Helper.
2. Click your name in the top bar → **Admin**.
3. Under **Pending accounts**, you will see any pending requests.
4. Click **Approve** to give access, or **Deny** to reject.
5. The teacher receives an email with a temporary password and a sign-in link.

### Creating an account directly (without a request)

1. In the Admin panel, click **Accounts** → **New account**.
2. Enter the teacher's name and email address.
3. Click **Create**. A temporary password is generated and shown once.
4. Send the teacher their email address, the site URL, and the temporary password.
   They must change it on first sign-in.

### Deactivating an account

In the Admin panel → **Accounts**, find the teacher and click **Deactivate**.
Deactivated accounts cannot sign in but are not deleted; reactivate at any time.

---

## Approving new research sources

The research library only contains sources that have been licensed for use in this tool.
No source should be added without completing the license checklist.

### License checklist (required for every source)

Before approving a new source, confirm all of these:

- [ ] Copy/store: we can store a copy of this content
- [ ] AI use: the license allows AI-assisted processing
- [ ] Excerpt display: we can show passages to users
- [ ] Attribution: title, authors, year, DOI/ERIC ID, URL recorded
- [ ] License snapshot: a copy of the license terms archived in `docs/license_snapshots/`

**Do not approve sources marked `permission`** until the publisher has explicitly granted permission in writing.

### Reviewing a source

1. Admin panel → **Library** → **Pending sources**.
2. Click the source to see its metadata, license information, and a sample passage.
3. If the checklist is complete, click **Approve**. This marks the source ready for processing.
4. If information is missing, click **Request info** and note what is needed.

### Processing a new source (technical step, with developer support)

After a source is approved in the admin panel, a developer runs:

```bash
# From the repo root; PDF must be saved in data/local/pdfs/
make ingest SRC=src_XXXX
```

This extracts passages, generates embeddings, and adds them to the library.

---

## Library updates

**Export a backup** (before any update or at least weekly):

```bash
make library-export
```

This writes `data/local/library.sql`. Keep this file backed up — the repo is public and cannot contain it.

**Check library health** from the Admin panel → **Library** → **Status**. It shows the number of sources,
passages, and the last update date.

---

## Monitoring

### Daily usage

Admin panel → **Activity** shows:
- Questions asked today and this week
- Model call count vs. the daily cap (2 000 calls/day)
- Polly speech requests vs. the daily cap (2 000 requests/day)
- Average answer latency

### Cost

Check AWS Cost Explorer weekly. Budget alerts fire at \$100, \$250, and \$500/month to
viktoriia.lavrentiv@usm.edu. The expected cost is **~$120/month** at normal usage.

### Errors

Check CloudWatch logs: AWS Console → CloudWatch → Log groups → `/aws/apprunner/sor-api`.
Errors are logged with a request ID; use that to find the full trace.

---

## Handling a complaint

If a teacher reports an incorrect or harmful answer:

1. Ask for the question they asked and the answer they received.
2. Check the query log: Admin panel → **Activity** → search by time.
3. If the answer cited a passage that does not support the claim, file a bug (GitHub issues) and
   note the `passage_id`.
4. If the question was outside scope (student data, teacher evaluation, curriculum endorsement),
   confirm the refusal was correct and explain the scope to the teacher.
5. If the answer appears genuinely wrong, disable the relevant source passage temporarily and
   notify the developer.

---

## Privacy rules (must follow)

- Never enter student names, IDs, or assessment scores into Reading Helper.
- Teacher question logs are stored without personally identifying information (redacted before saving).
- Under the Mississippi Public Records Act, query logs are public records. They are retained for
  [retention period TBD — confirm with MDE legal] and then deleted.
- If a teacher asks for their data to be deleted, deactivate their account and contact the developer
  to delete their query log entries.

---

## Common admin questions

**A teacher says they cannot log in.**
Check whether their account is active (Admin panel → Accounts). If active, ask them to use
"Forgot password" on the sign-in page. If that fails, deactivate and re-create the account.

**A teacher sees an error on every answer.**
Check the API health endpoint (`/health`) and the CloudWatch logs. The most common cause is
the daily model-call cap being hit; it resets at midnight UTC.

**The site is down.**
See the Runbook: [Roll back](RUNBOOK.md#roll-back) and [Read logs](RUNBOOK.md#read-logs).

---

*For deployment, infrastructure changes, or anything requiring AWS access, see the [Runbook](RUNBOOK.md).*
