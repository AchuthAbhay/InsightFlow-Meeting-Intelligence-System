# InsightFlow AI Project Report

## 1. Project Overview

This project is a Flask-based web application for meeting intelligence and transcript processing. Its main purpose is to let a user upload audio or process live speech, convert that audio into transcripts, and then run downstream AI workflows such as summarization, action-item extraction, sentiment analysis, translation, and transcript-aware chat.

At a high level, the application works like this:

1. A user signs up or logs in.
2. The user uploads an audio file, records a live session, or submits a YouTube URL.
3. The backend creates transcript data and stores it in SQLite plus local files.
4. Other AI modules consume that transcript text to generate summaries, tasks, sentiment results, translations, and chat answers.
5. The frontend templates call JSON API endpoints using `fetch()` and render the results in the dashboard UI.

The live transcription flow now includes a server-side WebSocket bridge to AssemblyAI Universal Streaming, in addition to the REST endpoints that manage session lifecycle and saved transcript data.

The project name used in the README and UI is `InsightFlow AI`.

## 2. Core Technology Stack

### Backend framework

- `Flask`: main web framework
- `Flask-SQLAlchemy`: ORM and database access
- `Flask-Migrate`: migration support
- `Flask-Login`: present for auth support, though the app mainly uses Flask `session`
- `Flask-Sock`: WebSocket support for live transcription streaming
- `python-dotenv`: loads environment variables from `.env`

### Database

- `SQLite`: local database stored at `instance/insightflow.db`

### AI / language / transcript services

- `AssemblyAI`: file transcription API
- `AssemblyAI Universal Streaming`: real-time speech-to-text over WebSocket
- `Groq`: summarization, action-item extraction, and transcript chat answer generation
- `Qdrant`: vector search index for transcript chunks used by AI chat
- `langchain-text-splitters`: chunking support for transcript indexing
- `TextBlob`: polarity and subjectivity scoring for sentiment

### Media / content processing

- `yt-dlp`: YouTube/video audio extraction
- `pydub`: audio conversion and MP3 merging
- `gTTS`: text-to-speech in the `/api/tts` flow
- `websocket-client`: server-side bridge to AssemblyAI streaming

### Frontend

- Server-rendered HTML templates in `frontend/templates/`
- Page scripts in `frontend/static/js/` and page styles in `frontend/static/css/`
- `Chart.js` is used on the Analytics and Sentiment pages
- `Font Awesome` and Google Fonts are loaded from CDNs

## 3. Project Structure

### Entry point and app wiring

- `backend/app.py`
  Main Flask application. Initializes config, database, login manager, AI modules, routes, and helper functions.

- `backend/config.py`
  Central configuration class. Defines database path, upload folder, API keys, Qdrant settings, session settings, and language lists.

- `backend/extensions.py`
  Holds shared extension instances:
  - `db`
  - `login_manager`
  - `migrate`

### Data layer

- `backend/models.py`
  Defines all database models and their relationships.

### Feature modules

- `backend/modules/transcription.py`
  AssemblyAI transcription client and transcript formatter.

- `backend/modules/summarizer_module.py`
  Groq-powered meeting summarizer with multilingual prompting.

- `backend/modules/action_item_module.py`
  Groq-powered task extraction from transcripts with JSON parsing and fallback regex extraction.

- `backend/modules/sentiment_module.py`
  Hybrid sentiment/emotion analysis using TextBlob plus custom keyword scoring.

- `backend/modules/translation_module.py`
  Translation service with multiple free API fallbacks.

- `backend/modules/live_transcription_module.py`
  Manages live session state, transcript segments, language detection, and persistence into the database.

- `backend/modules/youtube_processor.py`
  Handles YouTube metadata lookup and audio extraction with `yt-dlp`.

- `backend/modules/youtube_transcript_api.py`
  Separate subtitle-scraping helper for YouTube transcripts without FFmpeg or API keys.

### Service layer

- `backend/services/chat_service.py`
  Transcript-aware Q&A service. Retrieves context from Qdrant first, then falls back to local DB keyword scoring.

- `backend/services/rag_index_service.py`
  Builds transcript chunks, creates vectors, manages the Qdrant collection, indexes transcripts, and searches chunks.

### Frontend views

- `frontend/templates/`
  One HTML file per page. `base.html`, `app_base.html`, `auth_base.html`, `_brand.html` and `_parts.html` hold the shared parts.

- `frontend/static/ai_chat.js`
  Dedicated frontend logic for transcript-aware chat.

- `frontend/static/css/` and `frontend/static/js/`
  Styles and scripts. `theme.css`, `components.css` and `ui.js` are shared by several pages.

## 4. Configuration and Environment Variables

Defined in `backend/config.py`:

- `SECRET_KEY`
- `ASSEMBLYAI_API_KEY`
- `ASSEMBLYAI_STREAMING_MODEL`
- `ASSEMBLYAI_STREAMING_SAMPLE_RATE`
- `SARVAM_API_KEY`
- `GOOGLE_GEMINI_API_KEY`
- `GROQ_API_KEY`
- `QDRANT_URL`
- `QDRANT_API_KEY`
- `QDRANT_COLLECTION`
- `QDRANT_VECTOR_SIZE`
- `GROQ_CHAT_MODEL`
- `RAG_TOP_K`
- `RAG_CHUNK_WORDS`
- `RAG_CHUNK_OVERLAP`

Important note:

- `SARVAM_API_KEY` and `GOOGLE_GEMINI_API_KEY` are configured but I did not find active usage in the current application code.

## 5. Database Models and Relationships

All models are defined in `backend/models.py`.

### `User`

Represents an account in the system.

Key fields:

- `username`
- `email`
- `password_hash`
- `full_name`
- `job_title`
- `department`
- `created_at`
- `last_login`

Relationships:

- one-to-many with `Transcript`
- one-to-many with `Summary`
- one-to-many with `Task`
- one-to-many with `Translation`
- one-to-many with `CalendarEvent`
- one-to-one with `UserSettings`
- one-to-many with `LiveSession`
- one-to-many with `SentimentAnalysis`

### `UserSettings`

Stores per-user UI and notification preferences.

Key fields:

- `email_notifications`
- `desktop_notifications`
- `theme`
- `sidebar_collapsed`

### `Transcript`

Main stored transcript object.

Key fields:

- `filename`
- `title`
- `duration`
- `word_count`
- `speaker_count`
- `file_size`
- `audio_path`
- `transcript_path`
- `transcript_data` (JSON)
- `highlights`
- `notes`
- `bookmarks`
- `speaker_mapping`
- `tags`
- `folder_id`
- `is_favorite`
- `view_count`
- `last_viewed`
- `source_url`

This is the central entity that connects most AI workflows.

### `TranscriptFolder`

Folder organization for transcripts.

### `Summary`

Stores generated summaries.

Key fields:

- `transcript_id`
- `title`
- `content`
- `summary_type`
- `length`
- `word_count`
- `language`

### `Task`

Stores manually created or AI-extracted action items.

Key fields:

- `transcript_id`
- `title`
- `description`
- `assignee`
- `deadline`
- `priority`
- `status`
- `source_text`
- `language`

### `Translation`

Stores translation results.

### `CalendarEvent`

Stores calendar records.

### `SentimentAnalysis`

Stores sentiment run history.

### `LiveSession`

Stores saved live transcription sessions.

Key fields:

- `session_name`
- `status`
- `duration`
- `word_count`
- `speaker_count`
- `detected_language`
- `transcript_data`
- `audio_path`

## 6. Main Application Flow

### Authentication flow

1. Public pages are `/`, `/login`, `/signup`.
2. `before_request()` in `backend/app.py` blocks protected pages and protected API routes unless `session['user_id']` exists.
3. `/api/login` validates email and password, then writes session data.
4. `/api/signup` creates `User` and `UserSettings`.
5. `/api/logout` clears the session.

### Transcript ingestion flow

There are 3 main input sources:

1. Uploaded audio files
2. Live transcription sessions
3. YouTube URLs

All of these eventually create or contribute to a `Transcript` record.

### Downstream AI flow

Once transcript text exists, it can feed:

- summarization
- action-item extraction
- sentiment analysis
- translation
- transcript-aware chat

## 7. Module-by-Module Breakdown

### 7.1 `TranscriptionModule`

File: `backend/modules/transcription.py`

Purpose:

- Upload audio to AssemblyAI
- Start transcription jobs
- Poll for results
- Convert AssemblyAI response into the app's internal transcript JSON structure

External API used:

- `https://api.assemblyai.com/v2/upload`
- `https://api.assemblyai.com/v2/transcript`
- `https://api.assemblyai.com/v2/transcript/{id}`

Important internal methods:

- `transcribe_file(audio_path, language_code=None, speaker_labels=True)`
- `_upload_audio(audio_path)`
- `_start_transcription(upload_url, language_code=None, speaker_labels=True)`
- `_poll(transcript_id, max_attempts=120)`
- `_format_output(data, requested_language=None)`

Output shape:

- `segments`: list of speaker chunks
- `metadata`: duration, word count, speaker count, language, confidence, timestamp

How it connects:

- Initialized in `backend/app.py` as `asr`
- Used by `/api/transcribe`
- Used by `/api/youtube/process` when subtitle extraction is not available

### 7.2 `SummarizerModule`

File: `backend/modules/summarizer_module.py`

Purpose:

- Produce structured meeting summaries in multiple languages using Groq

External API used:

- Groq chat completions API via `groq.Groq`

Model hardcoded in module:

- `openai/gpt-oss-120b`

Important methods:

- `summarize(...)`
- `_detect_language(text)`
- `_build_prompt(...)`
- `_generate_title(text, target_lang)`
- `summarize_document(file_path, ...)`

Summary types supported:

- `executive`
- `detailed`
- `bullet`

Length modes:

- `short`
- `medium`
- `long`

How it connects:

- Initialized in `backend/app.py` as `summarizer`
- Used by `/api/summarize`
- Used by `/api/summarize-document`
- Results are saved into the `Summary` table

### 7.3 `ActionItemModule`

File: `backend/modules/action_item_module.py`

Purpose:

- Extract future tasks and action items from transcript text

External API used:

- Groq chat completions API

Model hardcoded in module:

- `openai/gpt-oss-120b`

Core logic:

- Prompts Groq to return a JSON array of tasks
- Parses JSON safely
- Falls back to regex-based extraction if AI output fails

Key structures:

- `ActionItem` dataclass

Important methods:

- `extract(transcript, output_language='en')`
- `_build_extraction_prompt(...)`
- `_parse_json_response(raw_output)`
- `_fallback_extraction(transcript)`

How it connects:

- Initialized in `backend/app.py` as `action_extractor`
- Used by `/api/extract-action-items`
- Extracted items are converted into `Task` rows in the database

### 7.4 `SentimentModule`

File: `backend/modules/sentiment_module.py`

Purpose:

- Analyze transcript sentiment, emotions, intensity, and emotional shifts

Libraries used:

- `TextBlob`
- custom keyword dictionaries

Important outputs:

- `sentiment`
- `dominant_emotion`
- `emotion_scores`
- `polarity_score`
- `subjectivity`
- `confidence`
- `intensity`
- `emotional_shifts`

Important methods:

- `analyze(text, language='auto')`
- `_detect_language(text)`
- `_analyze_emotions(text, language)`
- `_calculate_overall_sentiment(...)`
- `analyze_segments(segments)`
- `get_sentiment_summary(segments)`
- `get_emotion_timeline(segments)`

How it connects:

- Initialized in `backend/app.py` as `sentiment_analyzer`
- Used by `/api/sentiment`
- Results are saved in `SentimentAnalysis`

### 7.5 `TranslationModule`

File: `backend/modules/translation_module.py`

Purpose:

- Translate transcript or text content using several public/free services with fallback logic

External services referenced:

- MyMemory API
- multiple LibreTranslate instances
- Google Translate public endpoints

Important methods:

- `translate(text, source_lang='en', target_lang='es', preserve_formatting=True)`
- `_translate_with_all_services(...)`
- `_translate_long_text_reliable(...)`
- `_translate_mymemory(...)`
- `_translate_libre_multiple(...)`
- `_translate_google_free(...)`
- `_detect_language_reliable(text)`

How it connects:

- Initialized in `backend/app.py` as `translator`
- Used by `/api/translate`
- Used by `/api/translate-full`
- Used by `/api/translate-batch`
- Results are saved into `Translation`

### 7.6 `LiveTranscriptionModule`

File: `backend/modules/live_transcription_module.py`

Purpose:

- Manage ongoing live transcription sessions in memory
- Track segments, languages, and duration
- Save finished sessions to DB as both `LiveSession` and `Transcript`
- Support multilingual transcript state alongside the streaming pipeline

Important detail:

- Real-time speech-to-text is now handled through `backend/modules/assemblyai_streaming.py` and the WebSocket route in `backend/app.py`.
- `LiveTranscriptionModule` remains the state manager that stores audio chunk metadata, final transcript segments, language detection, and persistence.

Important methods:

- `start_session(user_id, session_name=None)`
- `add_transcript_segment(session_id, text, language='auto', confidence=0.0)`
- `get_full_transcript(session_id, preserve_scripts=True)`
- `get_detected_languages(session_id)`
- `end_session(session_id)`
- `save_session_to_db(session_id, user_id, db_session)`
- `get_session_history(user_id, db_session, limit=50)`
- `merge_segments(segments)`
- `get_language_stats(segments)`

How it connects:

- Global instance exported as `live_transcriber`
- Used by:
  - `/api/live/start`
  - `/api/live/stream` (WebSocket via `Flask-Sock`)
  - `/api/live/segment`
  - `/api/live/transcript`
  - `/api/live/languages`
  - `/api/live/end`
  - `/api/live/history`
  - `/api/live/merge-segments`
  - `/api/live/language-stats`

Related file:

- `backend/modules/assemblyai_streaming.py`
  Bridges browser PCM audio to AssemblyAI Universal Streaming and forwards partial/final transcript events back to the client.

### 7.7 `YouTubeProcessor`

File: `backend/modules/youtube_processor.py`

Purpose:

- Read YouTube metadata
- Download audio from a YouTube/video URL
- Prefer subtitle/caption extraction before falling back to audio transcription

Libraries used:

- `yt_dlp`
- `pydub`

Important methods currently present:

- `extract_audio_from_url(url, output_path=None)`
- `extract_transcript_from_url(url, preferred_lang=None)`
- `get_video_info(url)`
- `_is_valid_url(url)`

How it connects:

- Initialized in `backend/app.py` as `youtube_processor`
- Used by `/api/youtube/info`
- Used by `/api/youtube/process`

Current behavior:

- Tries direct caption extraction through `backend/modules/youtube_transcript_api.py`
- Falls back to subtitle download via `yt-dlp`
- Falls back again to audio download plus AssemblyAI transcription when captions are unavailable

### 7.8 `ChatService`

File: `backend/services/chat_service.py`

Purpose:

- Answer questions over user transcripts using retrieval-augmented generation

Retrieval strategy:

1. Try Qdrant vector search
2. Fall back to local DB chunk scoring
3. Optionally include saved summaries in global search mode
4. Generate final answer with Groq if available
5. Otherwise return a retrieval fallback response

Key classes and methods:

- `RetrievedChunk`
- `answer_question(...)`
- `_retrieve_chunks(...)`
- `_retrieve_qdrant_chunks(...)`
- `_score_transcript_chunks(...)`
- `_score_summary_chunks(...)`
- `_generate_answer_with_groq(...)`
- `_generate_fallback_answer(...)`

External services:

- `Qdrant`
- `Groq`

How it connects:

- Imported in `backend/app.py` as `chat_service`
- Used by `/api/chat/query`

### 7.9 `RagIndexService`

File: `backend/services/rag_index_service.py`

Purpose:

- Create and manage transcript chunk indexing in Qdrant

Important implementation detail:

- This service does not use OpenAI embeddings or another hosted embedding API.
- It uses a local `HashingEmbeddingService` that creates deterministic hashed vectors.

Major methods:

- `is_configured()`
- `is_available()`
- `get_client()`
- `ensure_collection()`
- `index_transcript(transcript)`
- `delete_transcript_chunks(transcript_id, user_id)`
- `search_chunks(user_id, question, transcript_id, top_k)`
- `reindex_user_transcripts(user_id)`

How it connects:

- Imported in `backend/app.py` as `rag_index_service`
- Called after transcript creation in:
  - `/api/transcribe`
  - `/api/live/end`
  - `/api/youtube/process`
- Used directly by `/api/chat/reindex`
- Used indirectly by `chat_service`

## 8. Routes and APIs

### Public pages

- `GET /`
- `GET /index`
- `GET /home`
- `GET /login`
- `GET /signup`

### Auth APIs

- `POST /api/login`
- `POST /api/signup`
- `POST /api/logout`
- `POST /api/contact`

### Protected page routes

- `GET /dashboard`
- `GET /upload-transcribe`
- `GET /live-transcription`
- `GET /summarization`
- `GET /ai-chat`
- `GET /my-tasks`
- `GET /sentiment-analysis`
- `GET /speaker-identification`
- `GET /translation`
- `GET /files-history`
- `GET /analytics`
- `GET /calendar`
- `GET /profile`

### User/profile APIs

- `GET /api/user/profile`
- `PUT /api/user/profile`
- `PUT /api/user/settings`

### Transcript-related APIs

- `GET /api/recent-transcripts`
- `POST /api/transcribe`
- `GET /api/transcripts`
- `GET /api/transcripts/<transcript_id>`

### Live transcription APIs

- `GET /api/audio/<session_id>`
- `POST /api/live/start`
- `WS /api/live/stream`
- `POST /api/live/segment`
- `GET /api/live/transcript`
- `GET /api/live/languages`
- `POST /api/live/end`
- `GET /api/live/history`
- `POST /api/live/merge-segments`
- `POST /api/live/language-stats`

### Translation APIs

- `POST /api/translate`
- `POST /api/translate-full`
- `POST /api/translate-batch`
- `GET /api/translations`

### Summarization APIs

- `POST /api/summarize`
- `POST /api/summarize-document`
- `GET /api/summaries`

### Task/action item APIs

- `GET /api/tasks`
- `POST /api/tasks`
- `PUT /api/tasks/<task_id>`
- `DELETE /api/tasks/<task_id>`
- `DELETE /api/tasks/bulk-delete`
- `GET /api/tasks/export`
- `POST /api/extract-action-items`
- `GET /api/tasks/stats`

### Sentiment APIs

- `POST /api/sentiment`

### Dashboard and analytics support APIs

- `GET /api/dashboard/data`

### YouTube APIs

- `POST /api/youtube/info`
- `POST /api/youtube/process`

### Chat / RAG APIs

- `POST /api/chat/query`
- `POST /api/chat/reindex`

### Utility APIs

- `POST /api/tts`
- `GET /api/folders`
- `POST /api/folders`
- `PUT /api/folders/<folder_id>`
- `DELETE /api/folders/<folder_id>`
- `GET /api/health`

## 9. How the Pieces Connect

### Main dependency chain

The most important dependency chain in the app is:

1. Transcript creation
2. Transcript storage
3. Transcript reuse by AI modules

That means `Transcript` is the central hub of the whole system.

### Upload transcription path

1. Frontend page: `frontend/templates/upload_transcribe.html`
2. Calls: `POST /api/transcribe`
3. Backend route saves file and calls `asr.transcribe_file()`
4. AssemblyAI returns transcript data
5. App saves:
   - audio file to `uploads/.../audio`
   - transcript JSON to `uploads/.../transcripts`
   - DB row in `Transcript`
6. App then calls `index_transcript_safely()`
7. `rag_index_service.index_transcript()` pushes transcript chunks into Qdrant

### Live transcription path

1. Frontend page: `frontend/templates/live_transcription.html`
2. Starts a live session through `/api/live/start`
3. Browser microphone audio is streamed to `/api/live/stream` over WebSocket
4. `AssemblyAIStreamingSession` proxies that audio to AssemblyAI Universal Streaming
5. Final transcript turns are added to `live_transcriber`
6. `/api/live/segment` still exists as a direct segment-ingest fallback/API helper
7. `/api/live/end` closes the session and persists it
8. Persistence creates:
   - `LiveSession`
   - `Transcript`
9. New transcript is indexed into Qdrant

### Summarization path

1. Frontend selects transcript text or uploads a document
2. Calls `/api/summarize` or `/api/summarize-document`
3. `SummarizerModule` sends a prompt to Groq
4. Result is saved in `Summary`

### Action item path

1. Frontend sends transcript text to `/api/extract-action-items`
2. `ActionItemModule` prompts Groq for JSON tasks
3. Route converts each extracted item into a `Task`
4. Results become visible in the My Tasks page and can also appear in dashboard counts

### Sentiment path

1. Frontend sends transcript text to `/api/sentiment`
2. `SentimentModule` computes polarity, emotion, intensity, and shifts
3. Result is saved in `SentimentAnalysis`

### Translation path

1. Frontend sends text or transcript to `/api/translate`, `/api/translate-full`, or `/api/translate-batch`
2. `TranslationModule` tries public translation APIs in sequence
3. Successful results are saved in `Translation` for main translation endpoints

### AI chat path

1. Frontend page: `frontend/templates/ai_chat.html` + `frontend/static/ai_chat.js`
2. User asks a question through `/api/chat/query`
3. `ChatService` retrieves transcript chunks
4. Qdrant is used if configured
5. Otherwise local DB keyword scoring is used
6. Groq is used to generate a final concise answer from retrieved context
7. Source chunks are returned to the frontend

## 10. Frontend Pages and Their Likely Responsibilities

### `index.html`

- Landing page / marketing page
- Contact form posts to `/api/contact`

### `dashboard.html`

- Main overview page
- Reads `/api/dashboard/data`
- Also reads `/api/user/profile`

### `upload_transcribe.html`

- Upload audio
- View transcripts
- Launch transcript-based actions like translate or summarize

### `live_transcription.html`

- Live session UI
- Session history
- Translation of live transcript text

### `summarization.html`

- Loads recent transcripts
- Runs summary generation

### `my_tasks.html`

- Shows tasks
- Creates tasks
- Extracts tasks from transcript text
- Exports and deletes tasks

### `sentiment_analysis.html`

- Loads transcripts
- Runs sentiment analysis

### `translation.html`

- Loads transcripts
- Translates transcript content or selected text

### `ai_chat.html`

- Transcript-aware AI chat UI
- Uses `frontend/static/ai_chat.js`

### `speaker_identification.html`

- Reads transcript data and likely displays or edits speaker-level output
- Uses `/api/transcripts`

### `files_history.html`

- History / archive style page for previous files and transcripts

### `analytics.html`

- Analytics and reports UI
- Uses `Chart.js`
- I did not find a dedicated analytics JSON endpoint beyond dashboard/task/transcript-related data, so this page may be using mock or inline data in parts

### `calendar.html`

- Calendar/task-related UI
- Reads `/api/tasks`

### `profile.html`

- Reads and updates user profile/settings

## 11. External APIs and Services Used

### Definitely active in current code

- AssemblyAI transcription API
- AssemblyAI Universal Streaming API
- Groq chat completions API
- Qdrant vector database
- MyMemory translation API
- LibreTranslate public instances
- Google Translate public endpoints
- YouTube metadata/audio extraction through `yt-dlp`

### Present in dependencies or config but not clearly active in current code

- Google Cloud Speech
- Supabase
- Authlib
- Flask-Mail
- Sarvam AI
- Google Gemini

## 12. Storage Model

The project uses 3 layers of storage:

### 1. SQLite database

Stores structured business data:

- users
- transcripts
- summaries
- tasks
- translations
- calendar events
- sentiment analyses
- live sessions
- folders

### 2. Local filesystem

Stores uploaded media and transcript files under:

- `uploads/`
- user-specific subfolders
- temporary files
- audio files
- transcript JSON files

### 3. Qdrant

Stores transcript chunks and vector embeddings for AI chat retrieval.

## 13. Important Helper Functions in `backend/app.py`

- `get_local_file_path(user_id, filename, subfolder='')`
  Creates timestamped file paths inside `uploads/`.

- `format_srt_time(ms)`
  Formats transcript timings.

- `index_transcript_safely(transcript)`
  Best-effort Qdrant indexing that does not block the main request flow.

- `get_current_user()`
  Reads current user from session.

## 14. Current Architectural Strengths

- Clear module split between transcript processing, summarization, tasks, sentiment, translation, and chat
- `Transcript` works well as the central reusable data object
- Routes are grouped logically by feature area
- The app stores both raw-ish transcript data and processed outputs
- Qdrant integration has a fallback mode instead of hard-failing
- Most AI feature outputs are persisted, not just returned transiently

## 15. Gaps, Inconsistencies, and Risk Areas I Found

These are important because they affect how accurate the project report should be.

### Frontend expects endpoints that do not exist in `backend/app.py`

I found frontend references to these endpoints or patterns that do not appear to have matching backend routes:

- `/api/live-transcription/save`
- `/api/transcripts/<id>/export/txt`
- `DELETE /api/transcripts/<id>`
- `/api/transcripts/list`

In some cases the frontend has fallback behavior. For example, `frontend/static/ai_chat.js` tries `/api/transcripts/list` first, then falls back to `/api/transcripts`.

### Some config/dependencies are not yet integrated

Configured or installed but not clearly wired in current code:

- `SARVAM_API_KEY`
- `GOOGLE_GEMINI_API_KEY`
- Supabase-related packages
- Google Cloud Speech packages

### Live session audio serving looks only partially wired

- `LiveSession` includes an `audio_path` field and `GET /api/audio/<session_id>` expects a saved audio file
- In the current live-session save flow, I did not find code that writes a final audio file path into `LiveSession.audio_path`

That suggests transcript persistence is working, but saved live-session audio playback/download may still be incomplete.

### Validation and benchmark caution

- I did not find an automated test suite or benchmark artifact that proves blanket claims such as "all test cases pass", "high accuracy", or "low latency"
- Any report language about quality or performance should therefore be framed as implementation status and observed behavior, not as verified benchmark results

## 16. Practical Summary

In practical terms, this project is a full-stack transcript intelligence dashboard built around Flask and SQLite, with AI-powered post-processing modules layered on top of transcript data.

The core design is:

- capture transcript
- save transcript
- reuse transcript everywhere

That transcript reuse pattern is what connects the whole system:

- transcription creates `Transcript`
- summarization reads `Transcript`
- action-item extraction reads `Transcript`
- sentiment reads `Transcript`
- translation reads `Transcript`
- AI chat retrieves `Transcript` chunks through Qdrant or local fallback

If you want to explain the project in one sentence, this is a good summary:

`InsightFlow AI is a Flask-based meeting intelligence platform that converts audio and live speech into transcripts, stores them centrally, and uses AI services for summaries, tasks, sentiment, translation, and transcript-aware chat.`

## 17. Most Important Files to Understand First

If someone new joins the project, these are the best files to read in order:

1. `backend/app.py`
2. `backend/models.py`
3. `backend/config.py`
4. `backend/modules/transcription.py`
5. `backend/modules/summarizer_module.py`
6. `backend/modules/action_item_module.py`
7. `backend/modules/translation_module.py`
8. `backend/services/chat_service.py`
9. `backend/services/rag_index_service.py`
10. the feature template they are working on, such as `frontend/templates/upload_transcribe.html` or `frontend/templates/analytics.html`
