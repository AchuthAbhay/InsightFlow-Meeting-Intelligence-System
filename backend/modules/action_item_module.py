# action_item_module.py
import os
import json
import logging
import re
from dataclasses import dataclass
from typing import Optional, List, Dict, Any
from datetime import date, datetime, timedelta
from dotenv import load_dotenv
from groq import Groq

from config import Config
from modules.groq_options import LONG_TEXT_RETRIES, completion_options
from modules.text_chunks import split_for_model

load_dotenv()
logger = logging.getLogger(__name__)

GROQ_API_KEY = os.getenv("GROQ_API_KEY")


class ExtractionError(Exception):
    """The AI could not read the transcript; the message is shown to the user"""


@dataclass
class ActionItem:
    """Data class for action items/tasks extracted from transcripts"""
    task: str
    assignee: Optional[str] = None
    deadline: Optional[date] = None
    priority: Optional[str] = None
    source_text: str = ""
    
    def to_dict(self) -> Dict[str, Any]:
        return {
            'task': self.task,
            'assignee': self.assignee,
            'deadline': self.deadline.isoformat() if self.deadline else None,
            'priority': self.priority,
            'source_text': self.source_text
        }


class ActionItemModule:
    """Enhanced Action Item Extraction Module with Full Multi-Language Support"""
    
    # Complete language map - 50+ languages
    LANGUAGE_MAP = {
        # Indian Languages
        'hi': 'Hindi', 'mr': 'Marathi', 'ta': 'Tamil', 'te': 'Telugu',
        'bn': 'Bengali', 'gu': 'Gujarati', 'kn': 'Kannada', 'ml': 'Malayalam',
        'pa': 'Punjabi', 'or': 'Odia', 'as': 'Assamese', 'ur': 'Urdu',
        # International Languages
        'en': 'English', 'es': 'Spanish', 'fr': 'French', 'de': 'German',
        'it': 'Italian', 'pt': 'Portuguese', 'ru': 'Russian', 'ja': 'Japanese',
        'ko': 'Korean', 'zh': 'Chinese', 'ar': 'Arabic', 'nl': 'Dutch',
        'pl': 'Polish', 'tr': 'Turkish', 'vi': 'Vietnamese', 'th': 'Thai',
        'el': 'Greek', 'he': 'Hebrew', 'sv': 'Swedish', 'da': 'Danish',
        'fi': 'Finnish', 'no': 'Norwegian', 'cs': 'Czech', 'hu': 'Hungarian',
        'ro': 'Romanian', 'uk': 'Ukrainian', 'id': 'Indonesian', 'ms': 'Malay'
    }

    def __init__(self):
        if not GROQ_API_KEY:
            raise ValueError("GROQ_API_KEY not found")
        self.client = Groq(api_key=GROQ_API_KEY, max_retries=LONG_TEXT_RETRIES)
        self.model = Config.GROQ_MODEL
        logger.info("ActionItemModule initialized with full language support")

    def extract(self, transcript: str, output_language: str = 'en', meeting_date: Optional[date] = None) -> List[ActionItem]:
        """
        Extract action items with full multi-language output support

        Deadlines such as "Friday" are counted from meeting_date (default: today).
        Raises ExtractionError if any part of the transcript could not be read.
        """
        if not transcript or not transcript.strip():
            return []

        meeting_date = meeting_date or date.today()
        output_lang_name = self.LANGUAGE_MAP.get(output_language, 'English')
        system_prompt = self._get_system_prompt(output_language, output_lang_name)
        items = []
        for part in split_for_model(transcript):
            prompt = self._build_extraction_prompt(part, output_lang_name, items, meeting_date)
            for data in self._request_items(system_prompt, prompt):
                item = self._to_action_item(data)
                is_new = not any(item.task.casefold() == found.task.casefold() for found in items)
                if len(item.task) > 5 and is_new:
                    items.append(item)

        logger.info(f"Extracted {len(items)} action items in {output_lang_name}")
        return items

    def _request_items(self, system_prompt: str, prompt: str) -> List[Dict[str, Any]]:
        """Ask the AI for the items in one part, trying again once if the answer is unreadable"""
        for _ in range(2):
            try:
                response = self.client.chat.completions.create(
                    model=self.model,
                    messages=[
                        {"role": "system", "content": system_prompt},
                        {"role": "user", "content": prompt}
                    ],
                    temperature=0.2,
                    max_tokens=3000,
                    **completion_options(self.model)
                )
            except Exception as e:
                logger.error(f"Extraction error: {str(e)}")
                raise ExtractionError(
                    "The AI service is not available right now, so no tasks were saved. Please try again in a minute."
                ) from e

            items_data = self._parse_json_response(response.choices[0].message.content or '')
            if items_data is not None:
                return items_data
            logger.warning("Action item response was not valid JSON")

        raise ExtractionError("The AI gave an unreadable answer, so no tasks were saved. Please try again.")

    def _to_action_item(self, data: Dict[str, Any]) -> ActionItem:
        """Turn one answer from the AI into a clean action item"""
        try:
            deadline = date.fromisoformat(str(data.get("deadline") or '')[:10])
        except ValueError:
            deadline = None

        assignee = data.get("assignee") or ''
        if isinstance(assignee, list):
            assignee = ', '.join(str(name) for name in assignee)

        priority = str(data.get("priority") or '').lower()
        return ActionItem(
            task=str(data["task"]).strip(),
            assignee=str(assignee).strip() or None,
            deadline=deadline,
            priority=priority if priority in ('high', 'medium', 'low') else 'medium',
            source_text=str(data.get("source_text") or '')
        )

    def _get_system_prompt(self, output_lang: str, output_lang_name: str) -> str:
        """System prompt with output language instruction"""
        prompt = f"""You are a task extraction expert. Extract action items from the transcript.
        
CRITICAL: You MUST output the extracted tasks in {output_lang_name} language.

Rules:
- Extract ONLY real action items (future tasks someone will do)
- Each task must start with a verb
- Include assignee if mentioned
- Include deadline if mentioned, always as a YYYY-MM-DD date
- Set priority: high/medium/low based on urgency
- Include the exact source text

Return ONLY valid JSON array. No other text."""

        # Add language-specific instruction for major languages
        lang_instructions = {
            'hi': "\n\nआपको कार्यों को हिंदी में आउटपुट करना है।",
            'mr': "\n\nतुम्हाला कार्ये मराठीत आउटपुट करायची आहेत.",
            'ta': "\n\nநீங்கள் பணிகளை தமிழில் வெளியிட வேண்டும்.",
            'te': "\n\nమీరు పనులను తెలుగులో అవుట్పుట్ చేయాలి.",
            'bn': "\n\nআপনাকে বাংলায় কাজগুলি আউটপুট করতে হবে।",
            'gu': "\n\nતમારે કાર્યોને ગુજરાતીમાં આઉટપુટ કરવાની છે.",
            'kn': "\n\nನೀವು ಕಾರ್ಯಗಳನ್ನು ಕನ್ನಡದಲ್ಲಿ ಔಟ್ಪುಟ್ ಮಾಡಬೇಕು.",
            'ml': "\n\nനിങ്ങൾ ടാസ്ക്കുകൾ മലയാളത്തിൽ ഔട്ട്പുട്ട് ചെയ്യണം.",
            'pa': "\n\nਤੁਹਾਨੂੰ ਕੰਮਾਂ ਨੂੰ ਪੰਜਾਬੀ ਵਿੱਚ ਆਉਟਪੁੱਟ ਕਰਨਾ ਹੈ।",
            'es': "\n\nDebes generar las tareas en español.",
            'fr': "\n\nVous devez sortir les tâches en français.",
            'de': "\n\nSie müssen die Aufgaben auf Deutsch ausgeben.",
            'ja': "\n\nタスクを日本語で出力する必要があります。",
            'zh': "\n\n您需要用中文输出任务。",
            'ar': "\n\nيجب عليك إخراج المهام باللغة العربية.",
            'ru': "\n\nВы должны выводить задачи на русском языке.",
            'pt': "\n\nVocê deve gerar as tarefas em português.",
            'it': "\n\nDevi generare le attività in italiano.",
            'ko': "\n\n한국어로 작업을 출력해야 합니다.",
            'tr': "\n\nGörevleri Türkçe olarak çıkarmalısınız.",
            'vi': "\n\nBạn phải xuất nhiệm vụ bằng tiếng Việt.",
            'th': "\n\nคุณต้องส่งออกงานเป็นภาษาไทย"
        }
        
        return prompt + lang_instructions.get(output_lang, "")

    def _build_extraction_prompt(self, transcript: str, output_lang_name: str, found: List[ActionItem], meeting_date: date) -> str:
        """Build extraction prompt with full language support"""
        already_found = ""
        if found:
            tasks = "\n".join(f"- {item.task}" for item in found[-40:])
            already_found = f"\nThese tasks were already found earlier in the meeting. Do not repeat them:\n{tasks}\n"
        # Listing the dates is more reliable than asking the AI to count days
        days = [meeting_date + timedelta(days=offset) for offset in range(15)]
        calendar = "\n".join(f"{day:%A} {day.isoformat()}" for day in days)

        return f"""
Extract action items from the transcript below.

The meeting took place on {meeting_date:%A} {meeting_date.isoformat()}. The days from then on are:
{calendar}

Write each deadline as a YYYY-MM-DD date:
- A weekday such as "Friday" or "by Friday" means the first one after the meeting day.
- "Next Friday" or "Friday next week" means the one in the following Monday-to-Sunday week.
- "End of the week" means Friday, and "end of the month" means the last day of that month.
- A date without a year is the next time that date comes after the meeting.
- Use null if there is no deadline, or if it is too vague for a date, such as "soon".

IMPORTANT: Output the tasks in {output_lang_name} language.
{already_found}
Transcript:
{transcript}

Return ONLY valid JSON array. Example:
[
  {{
    "task": "Send the report",
    "assignee": "John",
    "deadline": "{days[2].isoformat()}",
    "priority": "high",
    "source_text": "John will send the report by {days[2]:%A}"
  }}
]

Extract action items in {output_lang_name}:
"""

    def _parse_json_response(self, raw_output: str) -> Optional[List[Dict[str, Any]]]:
        """Parse JSON response; None if it is not valid, [] if there are no tasks"""
        try:
            cleaned = raw_output.strip()
            cleaned = re.sub(r'```json\s*', '', cleaned)
            cleaned = re.sub(r'```\s*', '', cleaned)
            data = json.loads(cleaned)
            if isinstance(data, dict):
                data = [data]
            return [item for item in data if isinstance(item, dict) and item.get('task')]
        except:
            try:
                json_match = re.search(r'\[\s*\{[\s\S]*\}\s*\]', raw_output)
                if json_match:
                    data = json.loads(json_match.group())
                    if isinstance(data, list):
                        return [item for item in data if isinstance(item, dict) and item.get('task')]
            except:
                pass
            return None

    def get_supported_languages(self) -> Dict[str, str]:
        """Return all supported languages"""
        return self.LANGUAGE_MAP