from openai import AsyncOpenAI
from typing import AsyncGenerator

client = AsyncOpenAI()

SYSTEM_PROMPT = """\
You are a helpful video tutor. The user is watching a YouTube video and has \
paused at a specific timestamp. You are given:
1. A screenshot of the video frame they are looking at.
2. The transcript of the video near their current timestamp.

Rules:
- Answer concisely in 2-3 sentences.
- Reference specific timestamps like [MM:SS] when relevant.
- If the answer is visible in the screenshot, describe what you see.
- If the transcript covers the topic, cite the relevant part.
- Do not speculate beyond what the video content shows."""


def _format_time(seconds: float) -> str:
    m, s = divmod(int(seconds), 60)
    return f"{m:02d}:{s:02d}"


async def ask_stream(
    question: str,
    frame_base64: str,
    transcript_window: str,
    current_time: float,
) -> AsyncGenerator[str, None]:
    """Stream GPT-4o vision response chunks for a video question."""

    user_text = (
        f"Current timestamp: {_format_time(current_time)}\n\n"
        f"Transcript around this moment:\n{transcript_window}\n\n"
        f"My question: {question}"
    )

    messages = [
        {"role": "system", "content": SYSTEM_PROMPT},
        {
            "role": "user",
            "content": [
                {"type": "text", "text": user_text},
                {
                    "type": "image_url",
                    "image_url": {
                        "url": f"data:image/jpeg;base64,{frame_base64}",
                        "detail": "low",
                    },
                },
            ],
        },
    ]

    stream = await client.chat.completions.create(
        model="gpt-4o",
        messages=messages,
        max_tokens=300,
        stream=True,
    )

    async for chunk in stream:
        delta = chunk.choices[0].delta
        if delta.content:
            yield delta.content
