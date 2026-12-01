# Shramik-Vani

AI voice agent

A mobile-first voice-led daily ledger for informal workers. The prototype uses a React PWA, browser-native Hindi speech recognition where supported, IndexedDB for local-first records, and a weekly WhatsApp handoff.

## Run locally

```sh
pnpm install
pnpm dev --host 0.0.0.0 --port 3000
```

Use a current browser with microphone permission over HTTPS (or localhost) for the Web Speech API. Voice recognition availability and Hindi/Bhojpuri transcription quality depend on the device/browser and network; the ledger itself remains stored locally. If speech recognition is unavailable, the screen exposes a simple typed fallback.

## Optional Supabase cloud sync

1. Create a Supabase project and enable Anonymous Sign-Ins under Auth settings for this prototype.
2. Run `supabase/schema.sql` in the Supabase SQL editor.
3. Copy `.env.example` to `.env.local`, then set `VITE_SUPABASE_URL` and `VITE_SUPABASE_ANON_KEY` to the project URL and public anon key.
4. Restart the app. New entries sync automatically while online; queued entries retry when connectivity returns. A failed/unconfigured sync never blocks local reads/writes.

Do not put a Supabase service-role key in the browser. The included RLS policies scope all cloud records to the signed-in anonymous/authenticated user. For a production deployment, add account recovery/identity binding and an explicit data-export/deletion experience.

## Voice agent

The supplied full voice-agent system prompt is saved in `src/voice/systemPrompt.ts`. The prototype adapter uses the browser Web Speech API instead of a remote WebSocket vendor, so it does not require an API key. Utterance parsing is kept in `src/voice/parser.ts` and the source can be replaced with a Vapi/Bland-compatible stream adapter later.
