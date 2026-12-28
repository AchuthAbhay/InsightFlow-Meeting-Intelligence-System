# groq_options.py
def completion_options(model: str) -> dict:
    """Extra request arguments needed by specific Groq models."""
    # gpt-oss models count reasoning toward max_tokens, so keep it short.
    if model.startswith("openai/gpt-oss"):
        return {"extra_body": {"reasoning_effort": "low"}}
    return {}
