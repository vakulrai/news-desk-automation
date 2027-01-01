# News Desk Automation

A demo of an automated news desk built with **n8n, Airtable and AI**. It collects stories about cannabis and criminal justice, filters them, and gives an editor a short list to approve each morning.

```mermaid
flowchart LR
  S[RSS feeds and DOJ News API] --> D[Remove duplicates and off-topic stories]
  D --> A[AI: relevant? category, place, summary, priority]
  A --> C{Checks}
  C -->|clear| R[Airtable: Recommended]
  C -->|doubtful| N[Airtable: Needs Review]
  C -->|not relevant| F[Airtable: Filtered Out]
  R --> E[Editor approves] --> P[Creator produces] --> Q[Editor reviews] --> L[Published]
  R --> M[Slack or Discord alert and daily digest]
```

## Why it is built this way

- **Cheap checks come first.** Duplicates and off-topic stories are removed before the AI is called. No story is sent to the AI twice.
- **The AI never publishes.** Every story waits for a person.
- **Accused is not guilty.** If a summary says "convicted" or "pleaded guilty" and the article does not, the story goes to Needs Review.
- **One broken source does not stop the rest.** It is skipped, and the team gets an alert that names it.
- **The team can run it.** News sources are rows in an Airtable table, so adding one needs no code.

## Workflows

| File | What it does |
|---|---|
| `workflows/1-collect-and-triage.json` | Every hour: collect, filter, summarise, save, alert on high priority |
| `workflows/2-daily-digest.json` | Every morning at 8: list of stories waiting for approval |
| `workflows/3-error-alert.json` | Sends an alert if a workflow fails |

## Run the tests

```bash
npm test                       # logic tests, no accounts needed
npm install -g n8n             # needs Node 24
./test/e2e.sh                  # runs the real workflows in n8n against mock services
```

The end-to-end test uses fictional stories and a rule-based stand-in for the AI.

## Set it up for real

1. In Airtable, create an empty base and a personal access token for it with these scopes: `data.records:read`, `data.records:write`, `schema.bases:read`, `schema.bases:write`.
2. Copy `.env.example` to `.env` and fill it in.
3. Create the tables: `npm run setup:airtable`
4. Start n8n: `docker compose up -d`, then open http://localhost:5678
5. Import the workflows: `docker compose exec n8n n8n import:workflow --separate --input=/workflows`
6. Open workflow 1, choose **Run Now**, check the results, then publish all three workflows. Workflow 3 must be published too, or error alerts are not sent.

### Airtable Interfaces (made by hand, about 20 minutes)

Airtable does not offer a way to create these from a script.

- **Editor:** a list of stories where Status is Recommended or Needs Review, with buttons that set Approved or Rejected. A second list for Ready for Review.
- **Creator:** a list where Status is Approved or In Production and Assigned To is the creator, sorted by Priority, with buttons for In Production and Ready for Review.

## Status and limits

- This is a demo. It has been tested with mock services, not yet with live Airtable, AI or news accounts.
- Duplicate detection compares links and headline words. Two outlets with very different headlines can both get through.
- Add only sources whose terms allow automated reading. Prefer RSS feeds and official APIs.
- Settings are read from `.env`. For a client project, move the keys into n8n credentials.

## License

MIT
