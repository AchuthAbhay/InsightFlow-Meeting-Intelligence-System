# modules/youtube_processor.py

import json
import os
import re
import yt_dlp
import logging
import tempfile
from datetime import datetime

from modules.youtube_transcript_api import YouTubeTranscriptAPI

logger = logging.getLogger(__name__)

class YouTubeProcessor:
    """Process YouTube videos and extract audio for transcription"""
    
    def __init__(self):
        self.temp_dir = tempfile.gettempdir()
        self.transcript_api = YouTubeTranscriptAPI()
        logger.info("YouTubeProcessor initialized")

    LANGUAGE_NAMES = {
        'hi': 'Hindi',
        'mr': 'Marathi',
        'ta': 'Tamil',
        'te': 'Telugu',
        'bn': 'Bengali',
        'gu': 'Gujarati',
        'kn': 'Kannada',
        'ml': 'Malayalam',
        'pa': 'Punjabi',
        'en': 'English',
    }
    
    def extract_audio_from_url(self, url, output_path=None):
        """
        Extract audio from YouTube URL and keep it in a compressed format
        so uploads to the transcription provider stay smaller and faster.
        
        Args:
            url: YouTube URL or any video URL
            output_path: Path to save audio file (optional)
        
        Returns:
            dict: Contains file path, title, duration, etc.
        """
        try:
            # Validate URL
            if not self._is_valid_url(url):
                raise ValueError("Invalid URL")

            video_id = self._extract_video_id(url)

            # Create temp file path
            if not output_path:
                timestamp = datetime.now().strftime('%Y%m%d_%H%M%S')
                output_path = os.path.join(self.temp_dir, f'youtube_audio_{timestamp}.mp3')
            
            base_output_path = os.path.splitext(output_path)[0]

            # Keep a compressed audio format instead of expanding to WAV.
            ydl_opts = {
                'format': 'bestaudio/best',
                'postprocessors': [{
                    'key': 'FFmpegExtractAudio',
                    'preferredcodec': 'mp3',
                    'preferredquality': '128',
                }],
                'outtmpl': base_output_path,
                'quiet': True,
                'no_warnings': True,
                'extract_flat': False,
                'noplaylist': True,
            }
            
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=True)
                title = info.get('title', 'Unknown Title')
                duration = info.get('duration', 0)

                logger.info("Downloading audio from: %s", title)
                
                # Find the downloaded file
                base_path = base_output_path
                actual_path = None
                for ext in ['.mp3', '.m4a', '.webm', '.wav']:
                    test_path = base_path + ext
                    if os.path.exists(test_path):
                        actual_path = test_path
                        break
                
                if not actual_path:
                    raise Exception("Downloaded file not found")
                
                logger.info(f"Audio extracted successfully: {actual_path}")
                
                return {
                    'success': True,
                    'audio_path': actual_path,
                    'title': title,
                    'duration': duration,
                    'url': url,
                    'video_id': video_id or 'external',
                    'uploader': info.get('uploader', 'Unknown'),
                    'thumbnail': info.get('thumbnail', ''),
                }

        except Exception as e:
            logger.error(f"YouTube extraction failed: {str(e)}")
            return {
                'success': False,
                'error': str(e)
            }

    def extract_transcript_from_url(self, url, preferred_lang=None):
        """
        Extract transcript text from YouTube subtitles when available.
        Order: timedtext API -> yt-dlp subtitles -> audio download for AssemblyAI.
        """
        try:
            if not self._is_valid_url(url):
                raise ValueError("Invalid URL")

            video_id = self._extract_video_id(url)

            transcript_result = self.transcript_api.extract_transcript(url, preferred_lang=preferred_lang)
            if transcript_result.get('success'):
                transcript_result.setdefault('method', 'youtube_captions')

            if not transcript_result.get('success'):
                ytdlp_result = self._extract_subtitles_with_ytdlp(url, preferred_lang=preferred_lang)
                if ytdlp_result.get('success'):
                    transcript_result = ytdlp_result

            if transcript_result.get('success'):
                segments = transcript_result.get('segments', [])
                full_text = ' '.join((segment.get('text') or '') for segment in segments)
                text_lang = self.transcript_api.detect_language_from_text(full_text)
                track_lang = transcript_result.get('language', 'en')
                detected_language = text_lang or track_lang
                duration = transcript_result.get('duration', 0) or self._estimate_duration_from_segments(segments)
                total_words = sum(len((segment.get('text') or '').split()) for segment in segments)
                speaker_count = len({segment.get('speaker', 'Speaker A') for segment in segments}) or 1

                transcript = {
                    'segments': segments,
                    'metadata': {
                        'id': video_id or '',
                        'duration': duration,
                        'duration_formatted': self._format_duration(duration),
                        'total_words': total_words,
                        'speaker_count': speaker_count,
                        'language': detected_language,
                        'language_name': self.LANGUAGE_NAMES.get(detected_language, detected_language),
                        'confidence': 0.85 if text_lang else 0.6,
                        'created': datetime.now().isoformat(),
                        'source': 'youtube_captions',
                    }
                }

                info = self.get_video_info(url)
                return {
                    'success': True,
                    'transcript': transcript,
                    'video_id': video_id or 'youtube',
                    'title': transcript_result.get('title') or info.get('title', 'YouTube Video'),
                    'duration': duration,
                    'uploader': info.get('uploader', 'Unknown') if info.get('success') else 'Unknown',
                    'thumbnail': transcript_result.get('thumbnail') or info.get('thumbnail', ''),
                    'method': transcript_result.get('method', 'youtube_captions'),
                }

            audio_result = self.extract_audio_from_url(url)
            if audio_result.get('success'):
                audio_result['method'] = 'assemblyai'
            return audio_result
        except Exception as e:
            logger.error(f"YouTube transcript extraction failed: {str(e)}")
            return {
                'success': False,
                'error': str(e)
            }
    
    def _is_valid_url(self, url):
        """Check if URL is valid"""
        youtube_patterns = [
            r'(youtube\.com\/watch\?v=)',
            r'(youtu\.be\/)',
            r'(youtube\.com\/shorts\/)',
        ]
        
        for pattern in youtube_patterns:
            if re.search(pattern, url):
                return True
        
        # Also accept direct audio/video URLs
        if re.search(r'\.(mp3|wav|m4a|mp4)$', url):
            return True
            
        return False

    def _extract_video_id(self, url):
        patterns = [
            r'(?:youtube\.com\/watch\?v=)([^&]+)',
            r'(?:youtu\.be\/)([^?]+)',
            r'(?:youtube\.com\/shorts\/)([^?]+)',
        ]

        for pattern in patterns:
            match = re.search(pattern, url)
            if match:
                return match.group(1)
        return None

    def _estimate_duration_from_segments(self, segments):
        if not segments:
            return 0
        return int(max((segment.get('end', 0) or 0) for segment in segments) / 1000)

    def _format_duration(self, duration_seconds):
        minutes = int(duration_seconds // 60)
        seconds = int(duration_seconds % 60)
        return f"{minutes}:{seconds:02d}"

    def _subtitle_lang_candidates(self, preferred_lang=None):
        langs = []
        if preferred_lang and preferred_lang != 'auto':
            langs.append(preferred_lang)
        langs.extend(['en', 'hi', 'mr', 'ta', 'te', 'bn', 'gu', 'kn', 'ml', 'pa'])
        seen = set()
        ordered = []
        for code in langs:
            if code and code not in seen:
                seen.add(code)
                ordered.append(code)
        return ordered

    def _extract_subtitles_with_ytdlp(self, url, preferred_lang=None):
        """Download subtitle JSON via yt-dlp without fetching full audio."""
        import glob

        video_id = self._extract_video_id(url)
        if not video_id:
            return {'success': False, 'error': 'Invalid YouTube URL'}

        temp_base = os.path.join(
            self.temp_dir,
            f'youtube_subs_{video_id}_{datetime.now().strftime("%Y%m%d_%H%M%S")}',
        )
        sub_langs = ','.join(self._subtitle_lang_candidates(preferred_lang))

        ydl_opts = {
            'skip_download': True,
            'writesubtitles': True,
            'writeautomaticsub': True,
            'subtitleslangs': sub_langs.split(','),
            'subtitlesformat': 'json3',
            'outtmpl': temp_base,
            'quiet': True,
            'no_warnings': True,
            'noplaylist': True,
        }

        try:
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=False)
                ydl.download([url])

            candidates = glob.glob(temp_base + '*')
            json3_files = [p for p in candidates if p.endswith('.json3') or p.endswith('.json')]
            if not json3_files:
                return {'success': False, 'error': 'yt-dlp found no subtitle files'}

            best_path = json3_files[0]
            if preferred_lang and preferred_lang != 'auto':
                for path in json3_files:
                    if f'.{preferred_lang}.' in path or path.endswith(f'.{preferred_lang}.json3'):
                        best_path = path
                        break

            with open(best_path, 'r', encoding='utf-8') as handle:
                payload = json.load(handle)

            segments = self.transcript_api._parse_captions(payload)
            if not segments:
                return {'success': False, 'error': 'yt-dlp subtitle file was empty'}

            duration_ms = max((s.get('end', 0) or 0) for s in segments)
            basename = os.path.basename(best_path)
            lang_match = re.search(r'\.([a-z]{2}(?:-[A-Za-z]+)?)\.(?:json3|json)$', basename)
            detected = self.transcript_api._normalize_lang(
                lang_match.group(1) if lang_match else (preferred_lang or 'en')
            )

            for path in candidates:
                try:
                    os.remove(path)
                except OSError:
                    pass

            logger.info('YouTube captions loaded via yt-dlp: %s segments', len(segments))
            return {
                'success': True,
                'segments': segments,
                'language': detected,
                'title': info.get('title', 'YouTube Video'),
                'duration': info.get('duration', 0) or int(duration_ms / 1000),
                'thumbnail': info.get('thumbnail', ''),
                'method': 'youtube_captions_ytdlp',
            }
        except Exception as exc:
            logger.warning('yt-dlp subtitle fallback failed: %s', exc)
            return {'success': False, 'error': str(exc)}

    def get_video_info(self, url):
        """Get video information without downloading"""
        try:
            ydl_opts = {
                'quiet': True,
                'no_warnings': True,
                'extract_flat': True,
            }
            
            with yt_dlp.YoutubeDL(ydl_opts) as ydl:
                info = ydl.extract_info(url, download=False)
                return {
                    'success': True,
                    'title': info.get('title', 'Unknown'),
                    'duration': info.get('duration', 0),
                    'uploader': info.get('uploader', 'Unknown'),
                    'views': info.get('view_count', 0),
                    'thumbnail': info.get('thumbnail', '')
                }
        except Exception as e:
            return {'success': False, 'error': str(e)}
