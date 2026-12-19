# Pull That Up, Jamie\!

## 🎙️ Project Description

**Pull That Up, Jamie\!** is a web-based search engine dedicated to exploring transcripts from *The Joe Rogan Experience* (JRE) podcast.

The project's goal is to design and implement two distinct Information Retrieval (IR) models—the **Boolean Model** and the **Vectorial Model**—to allow users to find precise, time-stamped passages within the vast collection of Joe Rogan's discussions.

The system uses a client-server architecture:

  * **Backend (Node.js + PostgreSQL/pgvector):** stores the transcript chunks and their embeddings, and runs every search query.
  * **Frontend (React/Vite):** provides the user interface and calls the search API.

> **Data:** the transcripts in `raw_data/*.txt` (about 4 MB) are loaded into Postgres by `npm run ingest` (or automatically on first start). Nothing large is ever sent to the browser, so the app works on any host that can run a container and a Postgres database.

## 🎯 Chosen IR Models and Justification

The search engine implements two distinct models, offering the user a choice between absolute precision and semantic relevance.

| Model | Implementation | Justification and Role |
| :--- | :--- | :--- |
| **1. Boolean Model** | **Strict Inverted Index** (a Postgres GIN full-text index). Search is based on the presence/absence of keywords (uses a simple **OR** logic in the current implementation). | **Precision.** Ideal for searches based on exact terms (e.g., *Elon Musk* or *DMT*). |
| **2. Vectorial Model** | **Dual Implementation (TF-IDF and Cosine Similarity).** | **Semantic Relevance.** Ideal for natural language queries (e.g., *What are the ethical concerns of developing AI?*). |
| **→ TF-IDF (Weighting)** | Term Frequency-Inverse Document Frequency (TF-IDF) weights are computed in SQL from Postgres' full-text index (same formula as before: `tf * ln(N / df)`). | Simple VSM representation, emphasizing the importance of rare terms. |
| **→ Cosine Similarity** | Chunk embeddings from `all-MiniLM-L6-v2` are stored in **pgvector**. The query is embedded with the same model on the server and compared with cosine distance. | Advanced VSM representation, capturing the true **semantic meaning** of the text. |

## 🛠️ Architecture and Technologies

| Component | Technology(s) | Role |
| :--- | :--- | :--- |
| **Database** | PostgreSQL 16 + `pgvector` | One `chunks` table: text, video id, timestamp, a 384-dim embedding, and a generated full-text index. |
| **Ingestion** | Node.js, `@xenova/transformers` (`all-MiniLM-L6-v2`) | `server/ingest.js` splits each transcript into **chunks of 3 lines**, embeds them, and loads them into Postgres. Safe to re-run: episodes already loaded are skipped (`--force` reloads them). |
| **API** | Node.js, Express | `GET /api/search?q=...&mode=boolean\|tfidf\|cosine&limit=50&offset=0` and `GET /api/health`. Also serves the built frontend. |
| **User Interface** | React (Vite) | Display and interaction. |
| **Packaging** | Docker, Docker Compose, Terraform | One image runs the app; Compose runs it locally; Terraform deploys it to Render. |

## ⚙️ Installation Instructions

### Option A - Docker (easiest)

Requires Docker only.

```bash
git clone https://github.com/mohamedkrouf/pull-that-up-jamie.git
cd pull-that-up-jamie
docker compose up --build
```

Open <http://localhost:3000>. On first start the transcripts are loaded into Postgres in the background; check progress with `curl localhost:3000/api/health` (`ingest.running` becomes `false` when it is done, `chunks` is the row count).

Useful commands:

```bash
docker compose run --rm app node server/ingest.js --force   # reload every episode
docker compose down            # stop (data is kept)
docker compose down -v         # stop and delete the database volume
```

### Option B - Local development (hot reload)

Requires Node.js 20.19+ (22 recommended) and Docker (only for the database).

```bash
docker compose up -d db        # Postgres + pgvector on localhost:5432
npm install
npm run ingest                 # first run also downloads the embedding model into .model-cache/
npm run dev:server             # API on http://localhost:3000
npm run dev                    # frontend on http://localhost:5173 (proxies /api to :3000)
```

## 🚀 Deploy to Render with Terraform

Render builds the `Dockerfile` from your GitHub repo and provisions a managed Postgres with pgvector. Cost at the defaults is roughly a **Starter web service plus a Basic-256mb database** (check [render.com/pricing](https://render.com/pricing)).

```bash
export RENDER_API_KEY="rnd_..."        # Render dashboard -> Account Settings -> API Keys
export RENDER_OWNER_ID="usr-..."       # or tea-... for a team workspace

cd terraform
terraform init
terraform apply
```

When the build finishes, `terraform output app_url` prints the address. The first boot loads the transcripts into the database automatically (watch `<app_url>/api/health`).

* **Region:** defaults to `frankfurt`; the web service and database must share a region.
* **Free tier:** the Terraform provider has no free web-service plan. A free Postgres (`-var db_plan=free`) works but is deleted by Render after ~30 days.
* **Run ingestion from your computer instead** (faster, and avoids a 512 MB instance doing the embedding): allow your IP with `-var 'db_allowed_cidrs=["YOUR.IP/32"]'`, then
  `DATABASE_URL="$(terraform output -raw database_external_url)" DATABASE_SSL=true npm run ingest`
* Terraform state contains database credentials. It is git-ignored; do not commit it.

## 🧭 Usage Guide with Examples

The interface allows you to easily switch between the two IR models.

### 1\. Model Selection

Use the dropdown menu at the top of the page to choose your search method.

### 2\. Boolean Model Queries

Select `Boolean`. Search is based on the simple presence of keywords in the document chunks.

| Query Example | Functionality |
| :--- | :--- |
| `dmt machine elves` | Finds all documents containing **DMT OR machine OR elves**. |
| `aliens ufo area 51` | Finds documents discussing any of these terms. |

### 3\. Vectorial Model Queries (Semantic)

Select `Vectorial`. You can then choose between **TF-IDF** (more focused on important keywords) or **Cosine Similarity** (more focused on the deep meaning of the sentence).

| Query Example | Method | Expected Result |
| :--- | :--- | :--- |
| `is it right to use advanced robots in combat` | `Cosine Similarity` | Will find passages about the ethics of war or technology, even if the exact words "robot" or "combat" are not used. |
| `a story about that time when joe got hurt` | `TF-IDF` | Will find documents containing the terms "story," "joe," and "hurt" with high weights. |

### 4\. Viewing Results

Each result card displays:

  * The title of the episode.
  * The exact timestamp (HH:MM:SS) where the quote begins.
  * The relevant segment of text (the chunk).

**Key Feature:** Clicking on the result text or thumbnail will open a new YouTube tab and start playback of the video at the **exact timestamp** (`&t=${startTime}s`).

## 🖼️ Screenshots

![Homepage](homePage.png)

![Search Results](searchResult.png)

---

## 🤝 Contribution

This project is currently for personal learning and demonstration purposes. Feedback and suggestions for improving the logic or design are always welcome!
