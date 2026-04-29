# MarketPulse AI: Competitive Trend Intelligence Engine

Production-ready GenAI backend project for competitor intelligence:
- Scrapes product data from URL (Firecrawl)
- Stores historical snapshots with **Memento Pattern**
- Detects trends and changes over time
- Uses **FAISS** for vector retrieval
- Uses **LLM** for business insights and recommendations
- Uses **SQLite + JSON mirror** for durable historical snapshots
- Exposes clean FastAPI APIs

---

## 1) Folder Structure

```text
GenAI Project/
├── app/
│   ├── api/
│   │   └── routes.py
│   ├── core/
│   │   ├── config.py
│   │   └── logging_config.py
│   ├── domain/
│   │   ├── memento.py
│   │   └── models.py
│   ├── services/
│   │   ├── comparison_service.py
│   │   ├── llm_service.py
│   │   ├── scraper_service.py
│   │   └── vector_service.py
│   ├── storage/
│   │   └── snapshot_store.py
│   └── main.py
├── data/
│   ├── marketpulse.db
│   └── snapshots.json
├── ui/
│   ├── index.html
│   ├── styles.css
│   └── app.js
├── Dockerfile
├── docker-compose.yml
├── .env.example
├── requirements.txt
└── README.md
```

---

## 2) Setup Guide (Fresh Laptop)

### Step 1: Install Python
- Install Python 3.11+ from [https://www.python.org/downloads/](https://www.python.org/downloads/)
- Verify:
```bash
python --version
```

### Step 2: Create virtual environment
```bash
python -m venv .venv
```

### Step 3: Activate environment
- Windows PowerShell:
```bash
.venv\Scripts\Activate.ps1
```
- macOS/Linux:
```bash
source .venv/bin/activate
```

### Step 4: Install dependencies
```bash
pip install -r requirements.txt
```

### Step 5: Configure environment variables
```bash
copy .env.example .env
```
Then edit `.env`:
- `FIRECRAWL_API_KEY` = your Firecrawl key
- `OPENAI_API_KEY` = your LLM key (optional but recommended)
- `SQLITE_DB_PATH` defaults to `data/marketpulse.db`
- Optional demo mode for viva (simulates price movement each run):
  - `DEMO_PRICE_SIMULATION=true`
  - `DEMO_PRICE_MAX_STEP_PCT=0.08`

### Step 6: Run the backend
```bash
uvicorn app.main:app --reload
```

API docs:
- Swagger: [http://127.0.0.1:8000/docs](http://127.0.0.1:8000/docs)
- Mini UI: [http://127.0.0.1:8000/](http://127.0.0.1:8000/)
- Health: [http://127.0.0.1:8000/health](http://127.0.0.1:8000/health)

### Step 7 (Optional): Run via Docker
```bash
docker compose up --build
```
This is useful for strict reproducibility on a fresh laptop.

---

## 3) Core Architecture (Simple Explanation)

### Clean Architecture Split
- **API layer** (`app/api`) handles HTTP requests
- **Domain layer** (`app/domain`) defines entities and Memento logic
- **Service layer** (`app/services`) contains business logic
- **Storage layer** (`app/storage`) persists snapshots
- **Core layer** (`app/core`) handles config and logging

### Memento Pattern in this project
- `ProductOriginator`: holds current scraped state
- `ProductSnapshotMemento`: immutable saved snapshot (time + data)
- `ProductCaretaker`: manages all past snapshots and history

Why important?
- We keep **all historical states**, not just latest
- Enables trend analysis across many timestamps
- Helps explain system design clearly in viva

---

## 4) API Endpoints

### `POST /analyze`
Runs full pipeline:
1. scrape
2. store snapshot
3. compare with full history
4. FAISS embedding + similarity retrieval
5. LLM insights generation
6. return structured JSON

Request:
```json
{
  "product_url": "https://example.com/product-page"
}
```

Response format:
```json
{
  "product": "Sample Product",
  "price_trend": "Price trend is increasing...",
  "feature_changes": "Added: [...] | Removed: [...]",
  "insights": "AI-generated market summary...",
  "recommendations": "1) ... 2) ... 3) ...",
  "alerts": "Alert: Significant price drop...",
  "timeline_points": 5
}
```

### `GET /history?product_url=<URL>`
Returns all snapshots for that URL.

### `GET /`
Loads a minimal UI for demo (input URL + JSON output).

### `GET /health`
Returns service health status.

---

## 5) cURL / Postman Testing

### Analyze endpoint
```bash
curl -X POST "http://127.0.0.1:8000/analyze" ^
  -H "Content-Type: application/json" ^
  -d "{\"product_url\":\"https://example.com/product-page\"}"
```

### History endpoint
```bash
curl "http://127.0.0.1:8000/history?product_url=https://example.com/product-page"
```

In Postman:
- Method: `POST`
- URL: `http://127.0.0.1:8000/analyze`
- Body: raw JSON

---

## 6) Logging Stages

Project logs every important stage:
- Incoming request
- scraping started/finished
- storing snapshot
- historical comparison
- LLM processing
- pipeline completed
- error stack trace (if failed)

Example flow:
```text
INFO Incoming request: POST /analyze
INFO Pipeline started for https://example.com/...
INFO Scraping started...
INFO Scraping finished...
INFO Storing snapshot...
INFO Comparing historical states...
INFO Generating LLM insights...
INFO Pipeline completed...
```

---

## 7) Error Handling Included

- Invalid URL -> FastAPI validation error (`422`)
- Firecrawl/API failure -> `400` with meaningful message
- Missing history in `/history` -> `404`
- Unexpected server issue -> `500` with safe generic message

---

## 8) Module-by-Module Viva Explanation

- `scraper_service.py`:
  Calls Firecrawl and extracts `product_name`, `price`, `features`.

- `memento.py`:
  Implements Memento pattern to preserve historical snapshots.

- `snapshot_store.py`:
  Primary storage in SQLite (`data/marketpulse.db`) and JSON mirror (`data/snapshots.json`) for easy inspection.

- `comparison_service.py`:
  Computes multi-point price trend, feature additions/removals, and alerts.

- `vector_service.py`:
  Stores snapshot embeddings in FAISS and finds similar past states.

- `llm_service.py`:
  Uses prompt engineering to generate trend insights and recommendations.

- `routes.py`:
  Exposes `/analyze` and `/history`.

---

## 9) Viva Questions and Answers

### Q1: Why Memento pattern used?
**A:** To preserve historical product states without modifying old data. This allows timeline analysis and clean separation of state storage from analysis logic.

### Q2: How is trend analysis done?
**A:** We compare multiple historical snapshots, classify price movement (increasing/decreasing/stable/fluctuating), and detect feature additions/removals.

### Q3: Why FAISS?
**A:** FAISS provides fast vector similarity search over historical product embeddings, useful for retrieving semantically related past market states.

### Q4: What if LLM key is missing?
**A:** System uses fallback rule-based insights, so backend still works end-to-end.

### Q5: How are alerts generated?
**A:** We compute percentage price change from earliest to latest snapshot; if absolute change >= 20%, system raises significant alert.

### Q6: Is this production-ready?
**A:** Yes for academic production prototype: modular architecture, validation, logging, error handling, historical memory, vector retrieval, and AI insight generation.

### Q7: Why SQLite plus JSON mirror?
**A:** SQLite gives robust local durability and query reliability; JSON mirror keeps data beginner-friendly and easy to inspect for viva/demo.

---

## 10) Notes

- For stronger extraction quality, improve parsing rules or use Firecrawl extraction schema mode.
- For enterprise production, migrate SQLite to PostgreSQL and store FAISS metadata mappings in a relational table.

---

## 11) Automated Testing (For Maximum Marks)

### Install test dependencies
Already included in `requirements.txt`:
- `pytest`
- `pytest-asyncio`

### Run all tests
```bash
pytest -q
```

### What is covered
- Trend + alert logic (`tests/test_comparison_service.py`)
- Snapshot persistence (`tests/test_snapshot_store.py`)
- API health + mocked end-to-end analyze pipeline (`tests/test_api.py`)

### Expected result
You should see all tests pass, e.g.
```text
... 3 passed in X.XXs
```
