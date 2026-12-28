# groq_options.py
# Long transcripts need several requests, which can reach Groq's per-minute
# limit; each retry waits as long as Groq asks.
LONG_TEXT_RETRIES = 8


def completion_options(model: str) -> dict:
    """Extra request arguments needed by specific Groq models."""
    # gpt-oss models count reasoning toward max_tokens, so keep it short.
    if model.startswith("openai/gpt-oss"):
        return {"extra_body": {"reasoning_effort": "low"}}
    return {}
