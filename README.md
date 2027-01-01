# InsightFlow AI

InsightFlow AI is a Flask-based meeting intelligence platform that turns uploaded audio, live speech, and YouTube content into reusable transcripts, then layers AI workflows on top for summarization, action items, sentiment analysis, translation, and transcript-aware chat.

## Why This Project

Teams often collect recordings and transcripts but struggle to turn them into useful outputs. InsightFlow AI is built to make that workflow practical:

- transcribe meetings and recordings
- capture live speech with real-time streaming
- summarize long conversations into decision-ready notes
- extract action items and track follow-up work
- analyze sentiment and emotional tone
- translate transcript content across multiple languages
- ask questions over saved transcripts with retrieval-augmented AI chat

## Feature Highlights

- `Audio transcription`: upload files and generate structured transcript data
- `Live transcription`: stream browser microphone audio to AssemblyAI through a server-side WebSocket bridge
- `YouTube processing`: use YouTube captions when available, then fall back to audio extraction and transcription
- `AI summarization`: generate executive, detailed, or bullet summaries
- `Action item extraction`: convert discussion into trackable tasks
- `Sentiment analysis`: inspect polarity, tone, and emotional signals
- `Translation`: translate transcript text into supported languages
- `AI chat over transcripts`: search and answer questions using transcript-aware retrieval
- `Dashboard and history`: review transcripts, sessions, summaries, tasks, and analytics in one UI

## UI Preview

The people and meetings in these pictures are sample data.

### Landing page

![The landing page: a sound wave plays while the headline lights up, then the example window and feature boxes appear](docs/images/landing.gif)

### A quick tour of the app

![A tour through the dashboard, transcript, summary, tasks, AI chat, speakers and translation pages](docs/images/app_tour.gif)

### Screenshots

| Dashboard | Transcript |
| --- | --- |
| ![Dashboard with activity, sentiment and open tasks](docs/images/dashboard.jpeg) | ![Transcript with a label for each speaker](docs/images/transcibe.jpeg) |

| Live transcription | Summaries |
| --- | --- |
| ![Live transcription in English and Hindi](docs/images/live_translation.jpeg) | ![Executive summary with decisions and action items](docs/images/summarization.jpeg) |

| AI chat | Tasks |
| --- | --- |
| ![A question answered from the transcripts](docs/images/aichat.jpeg) | ![Task list with people, dates and priorities](docs/images/tasks.jpeg) |

| Speakers | Sentiment |
| --- | --- |
| ![Talk time and timeline for each speaker](docs/images/speakeridentification.jpeg) | ![Overall sentiment and emotions](docs/images/sentiment.jpeg) |

| Translation | Calendar |
| --- | --- |
| ![English text translated into Hindi](docs/images/translation.jpeg) | ![Calendar with meetings and deadlines](docs/images/calendar.jpeg) |

## Core Stack

### Backend

- `Flask`
- `Flask-SQLAlchemy`
- `Flask-Migrate`
- `Flask-Login`
- `Flask-Sock`

### AI and Processing

- `AssemblyAI` for file transcription
- `AssemblyAI Universal Streaming` for live speech transcription
- `Groq` for summarization, task extraction, and chat responses
- `TextBlob` for sentiment scoring
- `Qdrant` for transcript retrieval
- `langchain-text-splitters` for chunking

### Media and Utilities

- `yt-dlp` for YouTube/media extraction
- `pydub` for audio handling
- `gTTS` for text-to-speech
- `websocket-client` for the AssemblyAI streaming bridge

### Frontend

- server-rendered HTML templates
- shared CSS and JavaScript assets
- dashboard-style UI across feature pages

## How It Works

1. A user signs up or logs in.
2. They upload audio, start a live session, or submit a YouTube URL.
3. Transcript data is stored in SQLite and, where relevant, on the local filesystem.
4. Downstream AI modules reuse that transcript for summaries, tasks, sentiment, translation, and chat.
5. Transcript chunks can also be indexed into Qdrant for retrieval-augmented answers.

## Main Application Areas

- `backend/app.py`: main Flask app, routes, auth/session flow, and API orchestration
- `backend/models.py`: database models for users, transcripts, summaries, tasks, translations, live sessions, and more
- `backend/config.py`: environment-driven runtime configuration
- `backend/modules/`: transcription, live streaming, translation, YouTube, sentiment, summarization, and action-item logic
- `backend/services/`: chat retrieval and Qdrant indexing services
- `frontend/templates/`: one HTML file per page, plus shared layouts (`base.html`, `app_base.html`, `auth_base.html`)
- `frontend/static/`: styles in `css/`, scripts in `js/`, and pictures in `images/`
- `docs/`: project report and UI screenshots

## Key Capabilities by Route

### Pages

- `/dashboard`
- `/upload-transcribe`
- `/live-transcription`
- `/summarization`
- `/ai-chat`
- `/my-tasks`
- `/sentiment-analysis`
- `/translation`
- `/analytics`
- `/calendar`
- `/profile`

### APIs

- `POST /api/transcribe`
- `POST /api/live/start`
- `WS /api/live/stream`
- `POST /api/live/end`
- `POST /api/summarize`
- `POST /api/extract-action-items`
- `POST /api/sentiment`
- `POST /api/translate`
- `POST /api/youtube/process`
- `POST /api/chat/query`
- `POST /api/chat/reindex`

## Project Structure

```text
audiotoaction/
|-- backend/                 Python code
|   |-- app.py               start here: pages and API routes
|   |-- wsgi.py              start file for hosting
|   |-- config.py
|   |-- models.py
|   |-- extensions.py
|   |-- migrate.py           reset or update the database
|   |-- set_password.py      set a new password for a user
|   |-- requirements.txt
|   |-- modules/             transcription, summaries, tasks, translation...
|   `-- services/            AI chat, transcript search, database and recording storage
|-- frontend/                what people see in the browser
|   |-- templates/           HTML, one file per page
|   `-- static/
|       |-- css/             theme.css holds the colours
|       |-- js/
|       `-- images/
|-- docs/
|-- render.yaml              hosting setup for Render
|-- .env                     your keys (not in Git)
|-- instance/                the database (not in Git)
`-- uploads/                 recordings (not in Git)
```

Run every command from the main folder. `.env`, `instance/` and `uploads/` must stay there too, because the database stores where each recording is.

## Local Setup

### 1. Create a virtual environment

```powershell
python -m venv .venv
.venv\Scripts\activate
```

### 2. Install dependencies

```powershell
pip install -r backend/requirements.txt
```

### 3. Create a `.env`

Use a `.env` file in the project root with the variables your deployment needs.

```env
SECRET_KEY=change-this-in-production
ASSEMBLYAI_API_KEY=
ASSEMBLYAI_STREAMING_MODEL=u3-rt-pro
ASSEMBLYAI_STREAMING_SAMPLE_RATE=16000
GROQ_API_KEY=
QDRANT_URL=
QDRANT_API_KEY=
QDRANT_COLLECTION=insightflow_transcripts
QDRANT_VECTOR_SIZE=256
GROQ_MODEL=openai/gpt-oss-120b
GROQ_CHAT_MODEL=openai/gpt-oss-20b
RAG_TOP_K=5
RAG_CHUNK_WORDS=120
RAG_CHUNK_OVERLAP=30
```

### 4. Start the app

```powershell
python backend/app.py
```

The app runs on `http://localhost:5000` by default.

## Free hosting: Render and Supabase

The app runs on Render's free plan. Render erases local files on every restart, so accounts and transcripts go to a Supabase database and recordings to Supabase Storage. On your own computer neither is needed: without `DATABASE_URL` the app uses the local SQLite file.

### 1. Supabase

1. Create a project at [supabase.com](https://supabase.com/dashboard). Choose the region closest to your Render region (`singapore` in `render.yaml`).
2. Click **Connect**, choose **Session pooler**, and copy the address. This is `DATABASE_URL`. Put your database password in it. If the password has characters such as `@`, `#` or `&`, they must be percent-encoded, so a password with only letters and numbers is easier.
3. Copy the project URL. This is `SUPABASE_URL`.
4. Under **Settings > API Keys**, copy a **secret key** (`sb_secret_...`). This is `SUPABASE_SECRET_KEY`. Never put it in the browser or on GitHub.

The app creates its tables and a private `recordings` bucket when it starts. It also turns on row level security, so the tables can't be read through Supabase's public web API.

### 2. Render

1. Push the code to GitHub.
2. In Render choose **New > Blueprint** and select the repository. Render reads `render.yaml`.
3. Paste the values it asks for, then open the address Render gives you.

### Limits of the free plans

- Render sleeps after 15 minutes without visitors. The next visit takes about a minute, and a recording in progress is cut off if Render restarts.
- Supabase pauses a project after a week without use. Restore it from the Supabase dashboard.
- Supabase stores 500 MB of data and 1 GB of recordings, with at most 50 MB per file.
- Use a separate `QDRANT_COLLECTION` for each database. Sharing one could show a user somebody else's transcripts.

## Environment Variables

| Variable | Purpose |
| --- | --- |
| `SECRET_KEY` | Flask session and app secret |
| `DATABASE_URL` | Supabase (Postgres) address; leave empty to use the local SQLite file |
| `SUPABASE_URL` | Supabase project URL, for storing recordings |
| `SUPABASE_SECRET_KEY` | Supabase secret key, for storing recordings; server only |
| `SUPABASE_BUCKET` | Storage bucket for recordings, default `recordings` |
| `MAX_UPLOAD_MB` | Largest upload in MB, default `100` |
| `ASSEMBLYAI_API_KEY` | Required for file transcription and live streaming |
| `ASSEMBLYAI_STREAMING_MODEL` | AssemblyAI streaming model, default `u3-rt-pro` |
| `ASSEMBLYAI_STREAMING_SAMPLE_RATE` | Browser audio sample rate for live streaming, default `16000` |
| `GROQ_API_KEY` | Required for summarization, action extraction, and chat generation |
| `QDRANT_URL` | Qdrant server URL |
| `QDRANT_API_KEY` | Optional Qdrant API key |
| `QDRANT_COLLECTION` | Transcript chunk collection name |
| `QDRANT_VECTOR_SIZE` | Hash-vector size used for transcript indexing |
| `GROQ_MODEL` | Model used for summaries, action items, and sentiment |
| `GROQ_CHAT_MODEL` | Chat generation model used by transcript Q&A |
| `RAG_TOP_K` | Number of retrieval results used in chat |
| `RAG_CHUNK_WORDS` | Transcript chunk size for indexing |
| `RAG_CHUNK_OVERLAP` | Overlap between transcript chunks |

## Notes for Running Locally

- `SQLite` is created under `instance/insightflow.db`
- `uploads/` is created automatically for saved audio and transcript files
- live transcription requires a valid AssemblyAI key and a streaming-capable plan
- Qdrant-backed retrieval is optional; the chat service can fall back to local database retrieval when Qdrant is not configured
- YouTube processing depends on external media/caption availability
- some `yt-dlp` and `pydub` flows may work best with `ffmpeg` available on your system path

## Current Architecture Notes

- transcript data is the central object reused across the product
- live transcription now includes a real server-side WebSocket bridge at `/api/live/stream`
- YouTube processing prefers captions first, then falls back to audio transcription
- Qdrant indexing uses a local hashing-based embedding approach rather than hosted embeddings
- most feature outputs are persisted in the database instead of being transient only


## Documentation

- project report: [docs/project_report.md](docs/project_report.md)

## License

This project is licensed under the terms of the [LICENSE](LICENSE) file.
