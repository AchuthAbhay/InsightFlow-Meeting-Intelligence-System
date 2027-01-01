# config.py
import os
from datetime import timedelta
from dotenv import load_dotenv

load_dotenv()

ON_RENDER = bool(os.environ.get('RENDER'))  # Render sets this itself


def database_address(sqlite_path):
    """DATABASE_URL (Supabase) if it is set, otherwise the local SQLite file"""
    url = os.environ.get('DATABASE_URL', '').strip()
    if not url:
        if ON_RENDER:
            raise RuntimeError('Set DATABASE_URL: Render erases the local database on every restart')
        return f'sqlite:///{sqlite_path}'
    for prefix in ('postgres://', 'postgresql://'):
        if url.startswith(prefix):
            return 'postgresql+psycopg2://' + url[len(prefix):]
    return url


def secret_key():
    key = os.environ.get('SECRET_KEY')
    if not key and ON_RENDER:
        raise RuntimeError('Set SECRET_KEY: without it anyone could fake a login')
    return key or 'dev-secret-key-change-in-production'


class Config:
    # Main project folder: holds .env, instance/ and uploads/
    BASE_DIR = os.path.dirname(os.path.dirname(os.path.abspath(__file__)))
    FRONTEND_DIR = os.path.join(BASE_DIR, 'frontend')
    
    # Security
    SECRET_KEY = secret_key()
    SESSION_COOKIE_SECURE = ON_RENDER  # send the login cookie over HTTPS only
    SESSION_COOKIE_SAMESITE = 'Lax'
    
    # Database
    instance_path = os.path.join(BASE_DIR, 'instance')
    os.makedirs(instance_path, exist_ok=True)
    db_path = os.path.join(instance_path, 'insightflow.db')
    SQLALCHEMY_DATABASE_URI = database_address(db_path)
    if SQLALCHEMY_DATABASE_URI.startswith('postgresql'):
        # Few connections, because the free plan shares a small number; check each one before use
        SQLALCHEMY_ENGINE_OPTIONS = {'pool_size': 5, 'max_overflow': 5, 'pool_pre_ping': True, 'pool_recycle': 300}
    SQLALCHEMY_TRACK_MODIFICATIONS = False
    
    # Session
    PERMANENT_SESSION_LIFETIME = timedelta(days=7)
    SESSION_PERMANENT = True
    
    # Upload folder
    UPLOAD_FOLDER = os.path.join(BASE_DIR, 'uploads')
    os.makedirs(UPLOAD_FOLDER, exist_ok=True)
    MAX_CONTENT_LENGTH = int(os.environ.get('MAX_UPLOAD_MB') or 100) * 1024 * 1024
    
    # Recordings are also kept in Supabase Storage when both values are set
    SUPABASE_URL = os.environ.get('SUPABASE_URL', '').strip().rstrip('/')
    SUPABASE_SECRET_KEY = os.environ.get('SUPABASE_SECRET_KEY', '').strip()
    SUPABASE_BUCKET = os.environ.get('SUPABASE_BUCKET') or 'recordings'
    
    # ========== API KEYS ==========
    ASSEMBLYAI_API_KEY = os.environ.get('ASSEMBLYAI_API_KEY', '')
    # Universal Streaming (live transcription) — requires speech_model on every connection
    ASSEMBLYAI_STREAMING_MODEL = os.environ.get('ASSEMBLYAI_STREAMING_MODEL', 'u3-rt-pro')
    ASSEMBLYAI_STREAMING_SAMPLE_RATE = int(os.environ.get('ASSEMBLYAI_STREAMING_SAMPLE_RATE', '16000'))
    SARVAM_API_KEY = os.environ.get('SARVAM_API_KEY', '')
    GOOGLE_GEMINI_API_KEY = os.environ.get('GOOGLE_GEMINI_API_KEY', '')
    GROQ_API_KEY = os.environ.get('GROQ_API_KEY', '')
    QDRANT_URL = os.environ.get('QDRANT_URL', '')
    QDRANT_API_KEY = os.environ.get('QDRANT_API_KEY', '')
    QDRANT_COLLECTION = os.environ.get('QDRANT_COLLECTION')
    QDRANT_VECTOR_SIZE = int(os.environ.get('QDRANT_VECTOR_SIZE', '256'))
    # Summaries, action items and sentiment
    GROQ_MODEL = os.environ.get('GROQ_MODEL') or 'openai/gpt-oss-120b'
    # Transcript chat
    GROQ_CHAT_MODEL = os.environ.get('GROQ_CHAT_MODEL') or 'openai/gpt-oss-20b'
    RAG_TOP_K = int(os.environ.get('RAG_TOP_K', '5'))
    RAG_CHUNK_WORDS = int(os.environ.get('RAG_CHUNK_WORDS', '120'))
    RAG_CHUNK_OVERLAP = int(os.environ.get('RAG_CHUNK_OVERLAP', '30'))
    
    # Language configuration
    SUPPORTED_LANGUAGES = {
        'auto': 'Auto-detect',
        'en': 'English',
        'hi': 'Hindi',
        'mr': 'Marathi',
        'ta': 'Tamil',
        'te': 'Telugu',
        'bn': 'Bengali',
        'gu': 'Gujarati',
        'kn': 'Kannada',
        'ml': 'Malayalam',
        'pa': 'Punjabi',
        'es': 'Spanish',
        'fr': 'French',
        'de': 'German',
        'ja': 'Japanese',
        'zh': 'Chinese'
    }
    
    # Indian languages specifically
    INDIAN_LANGUAGES = {
        'hi': 'Hindi',
        'mr': 'Marathi',
        'ta': 'Tamil',
        'te': 'Telugu',
        'bn': 'Bengali',
        'gu': 'Gujarati',
        'kn': 'Kannada',
        'ml': 'Malayalam',
        'pa': 'Punjabi'
    }
