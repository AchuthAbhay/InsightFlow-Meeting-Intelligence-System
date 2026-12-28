# modules/youtube_transcript_api.py
import json
import logging
import re
import xml.etree.ElementTree as ET
from typing import Dict, List, Optional, Tuple

import requests

logger = logging.getLogger(__name__)

# Preferred order when listing tracks is unavailable
FALLBACK_LANG_PRIORITY = [
    "en", "en-US", "en-GB", "en-IN",
    "hi", "mr", "ta", "te", "bn", "gu", "kn", "ml", "pa",
]


class YouTubeTranscriptAPI:
    """Fetch YouTube captions via timedtext (fast) with sensible language priority."""

    def __init__(self):
        self.user_agent = (
            "Mozilla/5.0 (Windows NT 10.0; Win64; x64) "
            "AppleWebKit/537.36 (KHTML, like Gecko) Chrome/120.0.0.0 Safari/537.36"
        )
        self.session = requests.Session()
        self.session.headers.update({"User-Agent": self.user_agent, "Accept-Language": "en-US,en;q=0.9"})
        logger.info("YouTubeTranscriptAPI initialized")

    def extract_transcript(self, url: str, preferred_lang: Optional[str] = None) -> Dict:
        try:
            video_id = self._extract_video_id(url)
            if not video_id:
                return {"success": False, "error": "Invalid YouTube URL"}

            video_info = self._get_video_info(video_id)
            track_queue = self._build_track_queue(video_id, preferred_lang)

            for lang_code, use_asr in track_queue:
                payload = self._fetch_timedtext_json3(video_id, lang_code, auto_generated=use_asr)
                if not payload:
                    continue
                segments = self._parse_captions(payload)
                if segments:
                    duration_ms = max((s.get("end", 0) or 0) for s in segments)
                    logger.info(
                        "YouTube captions loaded via timedtext: lang=%s asr=%s segments=%s",
                        lang_code,
                        use_asr,
                        len(segments),
                    )
                    return {
                        "success": True,
                        "segments": segments,
                        "language": self._normalize_lang(lang_code),
                        "title": video_info.get("title", "YouTube Video"),
                        "duration": int(duration_ms / 1000) if duration_ms else video_info.get("duration", 0),
                        "thumbnail": video_info.get("thumbnail", ""),
                        "source": "youtube_captions",
                    }

            return {"success": False, "error": "No subtitles available for this video"}
        except Exception as exc:
            logger.error("YouTube transcript extraction failed: %s", exc)
            return {"success": False, "error": str(exc)}

    def _build_track_queue(self, video_id: str, preferred_lang: Optional[str]) -> List[Tuple[str, bool]]:
        """
        Return list of (lang_code, is_auto_generated) in priority order.
        Manual captions preferred over auto-generated for the same language.
        """
        tracks = self._list_caption_tracks(video_id)
        queue: List[Tuple[str, bool]] = []
        seen = set()

        def add(lang: str, asr: bool) -> None:
            key = (lang, asr)
            if lang and key not in seen:
                seen.add(key)
                queue.append((lang, asr))

        if preferred_lang and preferred_lang != "auto":
            add(preferred_lang, False)
            add(preferred_lang, True)
            # YouTube often uses en for auto even when speech is Indian language
            if preferred_lang != "en":
                add("en", False)
                add("en", True)

        # Manual tracks first, then auto-generated
        for track in tracks:
            if not track.get("auto"):
                add(track["lang"], False)
        for track in tracks:
            if track.get("auto"):
                add(track["lang"], True)

        for lang in FALLBACK_LANG_PRIORITY:
            add(lang, False)
            add(lang, True)

        return queue

    def _list_caption_tracks(self, video_id: str) -> List[Dict]:
        tracks = []
        try:
            url = f"https://www.youtube.com/api/timedtext?type=list&v={video_id}"
            response = self.session.get(url, timeout=12)
            if response.status_code != 200 or not response.text.strip():
                return tracks
            root = ET.fromstring(response.text)
            for track in root.findall("track"):
                lang = track.get("lang_code") or track.get("lang") or ""
                name = (track.get("name") or "").lower()
                kind = (track.get("kind") or "").lower()
                is_auto = kind == "asr" or "auto-generated" in name or "auto generated" in name
                if lang:
                    tracks.append({"lang": lang, "auto": is_auto})
        except ET.ParseError:
            logger.debug("Could not parse timedtext track list for %s", video_id)
        except Exception as exc:
            logger.debug("Track list fetch failed for %s: %s", video_id, exc)
        return tracks

    def _fetch_timedtext_json3(self, video_id: str, lang: str, auto_generated: bool) -> Optional[Dict]:
        params = {"v": video_id, "lang": lang, "fmt": "json3"}
        if auto_generated:
            params["kind"] = "asr"
        try:
            response = self.session.get(
                "https://www.youtube.com/api/timedtext",
                params=params,
                timeout=15,
            )
            if response.status_code != 200 or not response.text.strip():
                return None
            data = response.json()
            if data.get("events"):
                return data
        except json.JSONDecodeError:
            return None
        except Exception as exc:
            logger.debug("timedtext fetch failed %s/%s: %s", lang, auto_generated, exc)
        return None

    def _parse_captions(self, data: Dict) -> List[Dict]:
        segments = []
        events = data.get("events") or []
        for event in events:
            if not event.get("segs"):
                continue
            text = "".join(seg.get("utf8", "") or "" for seg in event["segs"]).strip()
            if not text or text == "\n":
                continue
            start = int(event.get("tStartMs", 0) or 0)
            duration = int(event.get("dDurationMs", 0) or 0)
            end = start + duration if duration else start + 2000
            segments.append({
                "speaker": "Speaker A",
                "text": text,
                "start": start,
                "end": end,
            })
        return segments

    def _normalize_lang(self, lang_code: str) -> str:
        if not lang_code:
            return "en"
        base = lang_code.split("-")[0].lower()
        return base if len(base) == 2 else lang_code.lower()

    def detect_language_from_text(self, text: str) -> str:
        """Infer display language from transcript text (caption track codes are often wrong)."""
        if not text or not text.strip():
            return "en"
        sample = text.strip()[:8000]
        if re.search(r"[\u0900-\u097F]", sample):
            if re.search(r"(?:है|का|में|को|मैं|आप|हम|यह|वह)", sample):
                return "hi"
            if re.search(r"(?:आहे|मी|तुम्ही|आम्ही)", sample):
                return "mr"
        if re.search(r"[\u0980-\u09FF]", sample):
            return "bn"
        if re.search(r"[\u0B80-\u0BFF]", sample):
            return "ta"
        if re.search(r"[\u0C00-\u0C7F]", sample):
            return "te"
        if re.search(r"[\u0A80-\u0AFF]", sample):
            return "gu"
        if re.search(r"[\u0C80-\u0CFF]", sample):
            return "kn"
        if re.search(r"[\u0D00-\u0D7F]", sample):
            return "ml"
        if re.search(r"[\u0A00-\u0A7F]", sample):
            return "pa"
        if re.search(r"[a-zA-Z]{3,}", sample):
            return "en"
        return "en"

    def _extract_video_id(self, url: str) -> Optional[str]:
        patterns = [
            r"(?:youtube\.com\/watch\?v=)([^&]+)",
            r"(?:youtu\.be\/)([^?]+)",
            r"(?:youtube\.com\/shorts\/)([^?]+)",
        ]
        for pattern in patterns:
            match = re.search(pattern, url)
            if match:
                return match.group(1)
        return None

    def _get_video_info(self, video_id: str) -> Dict:
        try:
            oembed_url = (
                f"https://www.youtube.com/oembed?"
                f"url=https://www.youtube.com/watch?v={video_id}&format=json"
            )
            response = self.session.get(oembed_url, timeout=10)
            if response.status_code == 200:
                data = response.json()
                return {
                    "title": data.get("title", "YouTube Video"),
                    "uploader": data.get("author_name", "Unknown"),
                    "thumbnail": f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg",
                    "duration": 0,
                }
        except Exception:
            pass
        return {
            "title": "YouTube Video",
            "uploader": "Unknown",
            "thumbnail": f"https://img.youtube.com/vi/{video_id}/hqdefault.jpg",
            "duration": 0,
        }

    def get_video_info_only(self, url: str) -> Dict:
        video_id = self._extract_video_id(url)
        if not video_id:
            return {"success": False, "error": "Invalid URL"}
        info = self._get_video_info(video_id)
        return {
            "success": True,
            "title": info["title"],
            "uploader": info["uploader"],
            "thumbnail": info["thumbnail"],
        }
