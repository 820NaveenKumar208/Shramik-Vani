# Shramik-Vani — Implementation Plan

## Product and implementation approach

Build a mobile-first React PWA for an informal daily-wage worker. Keep the primary interaction on one home screen: a large summary for today's hours and money, plus a near full-width push-to-talk control occupying roughly the lower 40% of the viewport. Use accessible browser speech recognition where supported, with a typed fallback only when voice is unavailable. The app parses clock-in/out, hours, advances, corrections, and weekly-settlement requests from Hindi/Hinglish/Bhojpuri-style utterances; replies remain short and conversational in Hinglish. The exact requested system prompt is stored as an explicit agent configuration artifact and accompanies the conversational parser design.

Persist ledger entries locally first in IndexedDB, queueing unsynced mutations for later synchronization. Provide a Supabase-compatible sync adapter and SQL schema with row-level security, but do not claim live cloud sync until deployment-specific Supabase URL/key and user identity are configured. Use browser `localStorage` only for low-risk preferences; ledger data lives in IndexedDB. Use browser-native vibration for PTT press/release and the two-second processing phase where supported, with graceful no-op fallback. Prepare WhatsApp handoff via a prefilled `wa.me` link after showing the weekly summary.

## Required behavior

- Bright outdoor theme using gold/yellow (#FFD700), white surfaces, and thick black text; no dark mode.
- No complex navigation on the home screen; show only today's large work/earnings summary and the large bottom PTT action.
- PTT starts listening on press and stops on release, with haptics at both transitions. On stop, show a two-second processing state with subtle vibration before confirming and reflecting the result.
- Extract and record contractor, site/location, hours, clock-in/out time, and advance amount where available. Corrections immediately replace the relevant value and are confirmed without argument.
- Fallback for unclear/noisy audio: “Awaaz theek nahi aa rahi, zara zor se boliye”.
- Keep records available offline; indicate connection/sync state and queue data when cloud sync is not configured or unavailable.
- Weekly settlement shows a clear summary and WhatsApp handoff for the contractor.

## Architecture and project structure

- `src/App.tsx`: single-screen experience, current day summary, voice states, result and WhatsApp summary view.
- `src/styles.css`: responsive outdoor-mode styling, large readable controls, visible focus/pressed/listening/processing states.
- `src/voice/`: browser speech-recognition adapter, Hinglish intent/entity parser, reply generation, exact system-prompt constant.
- `src/data/`: IndexedDB schema/repository, ledger types, offline queue, Supabase sync adapter.
- `supabase/schema.sql`: PostgreSQL tables and owner-scoped row-level security policies for future configured sync.
- `public/`: app icon, manifest, and service worker for installability and static asset offline caching.

Use Vite + React + TypeScript with dependencies pinned and lifecycle-script policy checked in before installation. Keep browser credentials public-only; never embed Supabase service-role keys. Runtime configuration must allow missing Supabase credentials and leave offline storage fully functional. The implementation uses Web Speech API as the prototype voice interface, not a persistent WebSocket voice connection; the interface is adapter-based so a WebSocket voice provider can be added later without changing ledger/UI contracts.

## Design

Three style candidates (tail-probability presentation options):
- **Worksite signal** — 0.06: bold safety-sign geometry, yellow fields, black ink, plain white paper.
- **Warm rural utility** — 0.04: cream-and-saffron warmth with restrained hand-drawn accents.
- **Transit terminal** — 0.03: crisp black/white information panels with yellow action blocks.

Choose **Worksite signal** to support sunlight legibility and familiar jobsite cues.

- **Design movement:** contemporary industrial wayfinding and safety signage, softened for a reassuring worker tool.
- **Core principles:** glanceable; high-contrast; one primary action; forgiving and reassuring.
- **Color philosophy:** #FFD700 is an unmistakable action signal against white and near-black; reserve yellow for the voice action and key status. Use white reading surfaces and black text; do not use dark mode.
- **Layout paradigm:** single vertical work docket, with summary at top and a bottom-anchored listening control; avoid dashboards, card grids, and nested menus.
- **Signature elements:** a thick black voice-button outline; simple waveform/listening pulse; punched-paper style ledger result strips.
- **Interaction philosophy:** touch-and-speak, release-to-submit, clear confirmation, easy correction, offline by default.
- **Animation:** restrained, short waveform while listening, gentle two-second processing sweep, no decorative motion; honor reduced-motion preference. Trigger supported vibration on press/release and processing.
- **Typography:** system sans-serif stack with a bold condensed-feeling weight for numeric totals; body text at least 18px, action label at least 24px, summary numerals very large. Maintain large targets for gloves and outdoor touch.
- **Brand essence:** “Aaj ka hisaab, awaaz se.” For daily-wage workers who need a dependable ledger without typing. Personality: direct, warm, dependable.
- **Brand voice:** short, simple Hinglish. Examples: “Boliye, aaj ka kaam likh doon.” and “Theek hai, 8 ghante kar diya.”
- **Wordmark & logo:** simple ledger-check glyph paired with “Shramik‑Vani”; keep the mark geometric and legible at app-icon size.
- **Signature brand color:** worksite gold #FFD700.
