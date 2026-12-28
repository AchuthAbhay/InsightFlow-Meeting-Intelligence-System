import logging
import math
from collections import Counter
from dataclasses import dataclass
from typing import Any, Dict, List, Optional, Set, Tuple

from flask import current_app

from models import Summary, Transcript
from modules.groq_options import completion_options
from modules.search_text import keywords
from services.rag_index_service import rag_index_service

try:
    from groq import Groq
except Exception:  # pragma: no cover - optional at runtime
    Groq = None

logger = logging.getLogger(__name__)

MAX_TRANSCRIPTS_SEARCHED = 200
OVERVIEW_CHUNKS = 6  # passages given to the AI when no word of the question is in the transcript


@dataclass
class RetrievedChunk:
    transcript_id: int
    title: str
    chunk_text: str
    score: float
    speaker: Optional[str] = None
    start_time: Optional[float] = None
    end_time: Optional[float] = None
    source_kind: str = "transcript"

    def to_source(self) -> Dict[str, Any]:
        source = {
            "transcript_id": self.transcript_id,
            "title": self.title,
            "chunk_text": self.chunk_text,
            "score": round(self.score, 4),
            "source_kind": self.source_kind,
        }
        if self.speaker:
            source["speaker"] = self.speaker
        if self.start_time is not None:
            source["start_time"] = self.start_time
        if self.end_time is not None:
            source["end_time"] = self.end_time
        return source


class ChatService:
    """RAG-oriented chat service with a local retrieval fallback."""

    def answer_question(
        self,
        *,
        user_id: int,
        question: str,
        scope: str = "all",
        transcript_id: Optional[int] = None,
        top_k: Optional[int] = None,
    ) -> Dict[str, Any]:
        question = (question or "").strip()
        if not question:
            return {
                "success": False,
                "error": "Question is required.",
            }

        effective_top_k = top_k or current_app.config.get("RAG_TOP_K", 5)
        
        retrieved, retrieval_mode = self._retrieve_chunks(
            user_id=user_id,
            question=question,
            scope=scope,
            transcript_id=transcript_id,
            top_k=effective_top_k,
        )
        
        if not retrieved:
            return {
                "success": True,
                "answer": "I could not find enough relevant transcript context to answer that yet.",
                "sources": [],
                "retrieval_mode": retrieval_mode,
            }

        answer = self._generate_answer(question=question, chunks=retrieved)
        return {
            "success": True,
            "answer": answer,
            "sources": [chunk.to_source() for chunk in retrieved],
            "retrieval_mode": retrieval_mode,
        }

    def _retrieve_chunks(
        self,
        *,
        user_id: int,
        question: str,
        scope: str,
        transcript_id: Optional[int],
        top_k: int,
    ) -> Tuple[List[RetrievedChunk], str]:
        """Return the best passages and where they came from"""
        query = Transcript.query.filter_by(user_id=user_id)
        if transcript_id:
            query = query.filter_by(id=transcript_id)
        transcripts = query.order_by(Transcript.created_at.desc()).limit(MAX_TRANSCRIPTS_SEARCHED).all()

        chunks = [chunk for transcript in transcripts for chunk in self._transcript_chunks(transcript)]
        # Include saved summaries if searching globally, UNLESS a specific transcript is targeted
        if scope != "current" and not transcript_id:
            chunks.extend(self._summary_chunks(user_id))

        found = self._rank_chunks(question, chunks)[:top_k]
        if found:
            return found, "local"

        if transcript_id:
            # General questions ("what was this about?"), or a question in another language
            return self._overview_chunks(transcripts), "overview"

        # Reaches transcripts that are too old for the search above
        return self._retrieve_qdrant_chunks(
            user_id=user_id,
            question=question,
            transcript_id=transcript_id,
            top_k=top_k,
        ), "qdrant"

    def _retrieve_qdrant_chunks(
        self,
        *,
        user_id: int,
        question: str,
        transcript_id: Optional[int],
        top_k: int,
    ) -> List[RetrievedChunk]:
        if not rag_index_service.is_available():
            return []

        # Force use the transcript_id if provided (Simplified Logic)
        hits = rag_index_service.search_chunks(
            user_id=user_id,
            question=question,
            transcript_id=transcript_id,
            top_k=top_k,
        )
        return [
            RetrievedChunk(
                transcript_id=hit.get("transcript_id") or 0,
                title=hit.get("title") or "Transcript",
                chunk_text=hit.get("chunk_text") or "",
                score=float(hit.get("score") or 0.0),
                speaker=hit.get("speaker"),
                start_time=hit.get("start_time"),
                end_time=hit.get("end_time"),
                source_kind=hit.get("source_kind") or "transcript",
            )
            for hit in hits
            if hit.get("chunk_text")
        ]

    def _transcript_chunks(self, transcript: Transcript) -> List[RetrievedChunk]:
        return [
            RetrievedChunk(
                transcript_id=transcript.id,
                title=transcript.title or transcript.filename,
                chunk_text=chunk["chunk_text"],
                score=0.0,
                speaker=chunk.get("speaker"),
                start_time=chunk.get("start_time"),
                end_time=chunk.get("end_time"),
            )
            for chunk in self._extract_transcript_chunks(transcript)
        ]

    def _summary_chunks(self, user_id: int) -> List[RetrievedChunk]:
        summaries = (
            Summary.query.filter_by(user_id=user_id)
            .order_by(Summary.created_at.desc())
            .limit(20)
            .all()
        )
        return [
            RetrievedChunk(
                transcript_id=summary.transcript_id or 0,
                title=summary.title or "Summary",
                chunk_text=summary.content,
                score=0.0,
                source_kind="summary",
            )
            for summary in summaries
            if summary.content
        ]

    def _overview_chunks(self, transcripts: List[Transcript]) -> List[RetrievedChunk]:
        """Passages spread evenly over the transcript, from start to end"""
        max_length = current_app.config.get("RAG_CHUNK_WORDS", 120) * 6
        chunks: List[RetrievedChunk] = []
        last_speaker = None
        for transcript in transcripts:
            for chunk in self._transcript_chunks(transcript):
                previous = chunks[-1] if chunks else None
                if previous and len(previous.chunk_text) + len(chunk.chunk_text) < max_length:
                    # Short sentences are joined, naming the speaker when it changes
                    if chunk.speaker != last_speaker:
                        previous.chunk_text += f"\n{chunk.speaker or 'Unknown'}:"
                    previous.chunk_text += f" {chunk.chunk_text}"
                    previous.end_time = chunk.end_time
                else:
                    chunks.append(chunk)
                last_speaker = chunk.speaker
        if len(chunks) <= OVERVIEW_CHUNKS:
            return chunks
        last = len(chunks) - 1
        return [chunks[round(i * last / (OVERVIEW_CHUNKS - 1))] for i in range(OVERVIEW_CHUNKS)]

    def _extract_transcript_chunks(self, transcript: Transcript) -> List[Dict[str, Any]]:
        transcript_data = transcript.transcript_data or {}
        segments = transcript_data.get("segments") or transcript_data.get("speaker_segments") or []
        if segments:
            chunks = []
            for segment in segments:
                text = (segment.get("text") or "").strip()
                if not text:
                    continue
                # One person can speak for the whole meeting
                for part in rag_index_service.split_text_chunks(text):
                    chunks.append(
                        {
                            "chunk_text": part["chunk_text"],
                            "speaker": segment.get("speaker"),
                            "start_time": segment.get("start"),
                            "end_time": segment.get("end"),
                        }
                    )
            if chunks:
                return chunks

        full_text = transcript_data.get("text") or self._join_transcript_segments(transcript_data.get("segments") or [])
        return rag_index_service.split_text_chunks(full_text)

    def _join_transcript_segments(self, segments: List[Dict[str, Any]]) -> str:
        return " ".join((segment.get("text") or "").strip() for segment in segments if segment.get("text"))

    def _rank_chunks(self, question: str, chunks: List[RetrievedChunk]) -> List[RetrievedChunk]:
        """The chunks that share words with the question, best first"""
        terms = set(keywords(question))
        if not terms:
            return []

        titles = {title: self._match_terms(terms, keywords(title)) for title in {c.title for c in chunks}}
        matches = []
        for chunk in chunks:
            words = keywords(chunk.chunk_text)
            matches.append((chunk, len(words), self._match_terms(terms, words)))

        # A word found in few passages says more than one found everywhere
        found_in = Counter(term for _, _, matched in matches for term in matched)
        weight = {term: math.log(1 + len(chunks) / (1 + found_in[term])) for term in terms}

        ranked = []
        for chunk, word_count, matched in matches:
            score = sum(weight[term] * min(count, 3) for term, count in matched.items())
            score += sum(weight[term] * 1.5 * min(count, 1) for term, count in titles[chunk.title].items())
            if score > 0:
                chunk.score = score / max(math.log(word_count + 10, 10), 1.0)
                if chunk.source_kind == "summary":
                    chunk.score *= 0.9
                    chunk.chunk_text = chunk.chunk_text[:700]
                ranked.append(chunk)
        return sorted(ranked, key=lambda chunk: chunk.score, reverse=True)

    def _match_terms(self, terms: Set[str], words: List[str]) -> Dict[str, float]:
        """How often each term is in the words; another form of the same word counts for half"""
        matched: Dict[str, float] = {}
        for word, count in Counter(words).items():
            for term in terms:
                if word == term:
                    matched[term] = matched.get(term, 0) + count
                elif min(len(word), len(term)) >= 4 and (word.startswith(term) or term.startswith(word)):
                    matched[term] = matched.get(term, 0) + count / 2
        return matched

    def _generate_answer(self, *, question: str, chunks: List[RetrievedChunk]) -> str:
        groq_answer = self._generate_answer_with_groq(question=question, chunks=chunks)
        if groq_answer:
            return groq_answer
        return self._generate_fallback_answer(question=question, chunks=chunks)

    def _generate_answer_with_groq(self, *, question: str, chunks: List[RetrievedChunk]) -> Optional[str]:
        api_key = current_app.config.get("GROQ_API_KEY")
        if not api_key or Groq is None:
            return None

        try:
            client = Groq(api_key=api_key)
            model = current_app.config["GROQ_CHAT_MODEL"]
            context = "\n\n".join(
                f"Source: {chunk.title}\n"
                f"Speaker: {chunk.speaker or 'Unknown'}\n"
                f"Excerpt: {chunk.chunk_text}"
                for chunk in chunks
            )

            completion = client.chat.completions.create(
                model=model,
                temperature=0.2,
                **completion_options(model),
                messages=[
                    {
                        "role": "system",
                        "content": (
                            "You are an AI analyst for meeting transcripts and related knowledge. "
                            "Answer only from the supplied context. If context is insufficient, say so clearly. "
                            "The context may be in another language than the question; answer in the language of the question. "
                            "Keep answers concise, practical, and business-ready."
                        ),
                    },
                    {
                        "role": "user",
                        "content": f"Question:\n{question}\n\nRetrieved context:\n{context}",
                    },
                ],
            )
            return completion.choices[0].message.content.strip()
        except Exception as error:
            logger.warning("Groq chat generation failed, using fallback answer: %s", error)
            return None

    def _generate_fallback_answer(self, *, question: str, chunks: List[RetrievedChunk]) -> str:
        lines = [
            "Here is the most relevant context I found for your question:",
            "",
        ]

        for index, chunk in enumerate(chunks[:3], start=1):
            source_bits = [chunk.title]
            if chunk.speaker:
                source_bits.append(f"speaker {chunk.speaker}")
            if chunk.start_time is not None:
                source_bits.append(f"{chunk.start_time:.1f}s")

            excerpt = chunk.chunk_text.strip()
            if len(excerpt) > 260:
                excerpt = excerpt[:257] + "..."

            lines.append(f"{index}. {' | '.join(source_bits)}")
            lines.append(excerpt)
            lines.append("")

        lines.append(
            "This is a retrieval fallback response. Once Groq and Qdrant are fully wired, this endpoint can return a more synthesized answer."
        )
        return "\n".join(lines).strip()

chat_service = ChatService()