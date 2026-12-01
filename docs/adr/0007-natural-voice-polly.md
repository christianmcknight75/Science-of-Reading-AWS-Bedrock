# ADR 0007: Natural voice for "Listen to this answer" (Amazon Polly)

Status: accepted (2026-12-01), pending one real Polly call to confirm the Hub's permissions allow it

## Decision
- `POST /api/speech` turns answer text into MP3 with Amazon Polly (region us-east-1). It tries the
  generative engine, then neural. Voices offered to teachers: Ruth, Joanna, Matthew (all three
  have generative and neural versions; checked with `aws polly describe-voices` on 2026-12-01).
- The text becomes SSML: a short pause between sentences, citation markers like [1] removed, and
  the standalone letter groups sh, ch, th, ng read as the sound (IPA phoneme tag). If Polly rejects
  the tags the request is retried with plain sentences.
- Only text the app wrote is sent, and only after the same name check as other free text; text with
  a name is refused (422). Only character counts are logged.
- Audio is cached by hash of the spoken text and voice (`speech_cache`, 30 days). A separate daily
  cap counts characters sent to Polly (`DAILY_SPEECH_CHAR_CAP`, default 100,000; table
  `daily_speech_chars`). Cache hits are free and do not count.
- `LLM_MODE=fake` (practice mode) never calls Polly. The web app then uses the browser's best local
  voice (enhanced or premium first, rate 0.95), as it does whenever Polly is unavailable.

## Why
The browser's default voice is robotic and varies by device. Polly is pay-per-character with nothing
always on, so it fits the cost rules (no new standing resources).

## Consequences
- The App Runner task role needs `polly:SynthesizeSpeech` when this is deployed (not done here).
- Generative Polly is about $30 per million characters; the default cap is about $3 a day at most.
- If the Hub's boundary policy blocks Polly, everything still works with the browser voice.
