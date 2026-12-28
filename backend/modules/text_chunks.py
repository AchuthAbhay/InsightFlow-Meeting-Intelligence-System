# modules/text_chunks.py
"""Split long transcripts into parts small enough for one AI request."""
import re

# Groq limits tokens per minute, and a single request may not exceed that limit
MAX_CHUNK_TOKENS = 3500


def split_text(text, max_chars):
    """Split at line and sentence ends; joining the parts restores the text"""
    chunks = []
    current = ''
    for sentence in re.findall(r'[^\n.!?।。！？]*(?:[\n.!?।。！？]+\s*|$)', text):
        while len(sentence) > max_chars:
            if current:
                chunks.append(current)
                current = ''
            cut = sentence.rfind(' ', 1, max_chars) + 1 or max_chars
            chunks.append(sentence[:cut])
            sentence = sentence[cut:]
        if len(current) + len(sentence) > max_chars:
            chunks.append(current)
            current = ''
        current += sentence
    if current:
        chunks.append(current)
    return chunks


def split_for_model(text):
    """Split into parts of roughly MAX_CHUNK_TOKENS tokens at most"""
    other_scripts = sum(1 for char in text if ord(char) > 0x24F)
    # About 4 characters per token in English, but only about 2 in Indian scripts
    tokens = (len(text) - other_scripts) / 4 + other_scripts / 2
    chars_per_token = len(text) / tokens if tokens else 4
    parts = split_text(text, int(MAX_CHUNK_TOKENS * chars_per_token))
    return [part for part in parts if part.strip()]
