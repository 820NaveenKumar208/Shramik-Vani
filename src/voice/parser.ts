import type { ParsedCommand, VoiceEntities } from '../data/types';

const NOISE_FALLBACK = 'Awaaz theek nahi aa rahi, zara zor se boliye';

function amountFrom(text: string): number | undefined {
  const patterns = [
    /(?:₹|rs\.?|rupees?|rup(?:aye|ya)?|रुपये|रुपए|रुपया)\s*([0-9][0-9,]*(?:\.[0-9]+)?)/i,
    /([0-9][0-9,]*(?:\.[0-9]+)?)\s*(?:₹|rs\.?|rupees?|rup(?:aye|ya)?|रुपये|रुपए|रुपया)/i,
    /(?:advance|peshgi|पेशगी|एडवांस)[^0-9]{0,16}([0-9][0-9,]*(?:\.[0-9]+)?)/i,
  ];
  const match = patterns.map((pattern) => text.match(pattern)).find(Boolean);
  if (!match) return undefined;
  const value = Number(match[1].replaceAll(',', ''));
  return Number.isFinite(value) ? value : undefined;
}

function hoursFrom(text: string): number | undefined {
  const match = text.match(/([0-9]+(?:\.[0-9]+)?)\s*(?:ghante?|ghanta|ghanton|hours?|hrs?|घंटे|घंटा|घंटों|घंटे का|घंटा काम)/i);
  if (!match) return undefined;
  const value = Number(match[1]);
  return value > 0 && value <= 24 ? value : undefined;
}

function timeFrom(text: string): string | undefined {
  const matches = Array.from(text.matchAll(/(\d{1,2}):(\d{2})|(\d{1,2})\s*(am|pm|baje|बजे)|(?:subah|shaam|dopahar|सुबह|शाम|दोपहर)\s*(\d{1,2})/gi));
  const match = matches.at(-1);
  if (!match) return undefined;
  let hour = Number(match[1] ?? match[3] ?? match[5]);
  const minute = Number(match[2] ?? '0');
  const meridiem = match[4]?.toLowerCase();
  if (hour > 23 || minute > 59) return undefined;
  if (meridiem === 'pm' && hour < 12) hour += 12;
  if (meridiem === 'am' && hour === 12) hour = 0;
  if (!meridiem && /(?:shaam|dopahar|शाम|दोपहर)/i.test(text) && hour < 12) hour += 12;
  return `${String(hour).padStart(2, '0')}:${String(minute).padStart(2, '0')}`;
}

function namedEntity(text: string, patterns: RegExp[]): string | undefined {
  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match?.[1]) return match[1].trim().replace(/[.,!?]+$/, '');
  }
  return undefined;
}

export function parseUtterance(utterance: string): ParsedCommand {
  const text = utterance.trim();
  if (!text || text.length < 2) {
    return { intent: 'unknown', entities: {}, reply: NOISE_FALLBACK, understandable: false };
  }
  const entities: VoiceEntities = {
    hours: hoursFrom(text),
    contractor: namedEntity(text, [/(?:contractor|thekedar|ठेकेदार|boss)\s+(?:ka naam\s+)?([\p{L}][\p{L}'-]*)/iu]),
    site: namedEntity(text, [/(?:site|sait|location|काम की जगह|साइट)\s+(?:par|pe|का naam\s+)?([\p{L}][\p{L}'-]*)/iu]),
    isCorrection: /(?:\b(?:nahi|nahin|no|correction|galat|sahi karo)\b|नहीं|गलत)/i.test(text),
  };

  const isAdvance = /advance|एडवांस|अडवांस|peshgi|पेशगी/i.test(text);
  const isSettle = /settle|hisaab|hisab|bhej|send|whatsapp|payment|सप्ताह|हफ्ते|हिसाब|भेज/i.test(text);
  const isClockOut = /clock\s*out|chhutti|nikla|nikli|ghar gaya|kaam khatam|out|छुट्टी|निकला|काम खत्म/i.test(text);
  const isClockIn = /clock\s*in|site\s*(?:par|pe)\s*(?:aaya|pahuncha)|kaam shuru|start|pahunch|आया|पहुँचा|शुरू/i.test(text);
  const isCorrection = Boolean(entities.isCorrection && entities.hours !== undefined);

  if (isAdvance) {
    entities.amount = amountFrom(text);
    return entities.amount !== undefined
      ? { intent: 'advance', entities, reply: `Theek hai, ₹${entities.amount} advance hisaab se ghata diya.`, understandable: true }
      : { intent: 'unknown', entities, reply: 'Advance kitna liya, rupaye mein batayiye.', understandable: true };
  }
  if (isSettle) {
    return { intent: 'settle', entities, reply: 'Pichhle hafte ka hisaab taiyaar hai. WhatsApp par bhej dein?', understandable: true };
  }
  if (isCorrection) {
    return { intent: 'correction', entities, reply: `Theek hai, ${entities.hours} ghante kar diya.`, understandable: true };
  }
  if (isClockOut) {
    entities.time = timeFrom(text);
    entities.amount = amountFrom(text);
    return { intent: 'clock_out', entities, reply: entities.hours ? `${entities.hours} ghante kaam darj kar diya.` : 'Kaam khatam hone ka samay darj kar diya.', understandable: true };
  }
  if (isClockIn) {
    entities.time = timeFrom(text);
    return { intent: 'clock_in', entities, reply: 'Theek hai, kaam shuru darj kar diya.', understandable: true };
  }
  if (entities.hours !== undefined) {
    entities.amount = amountFrom(text);
    return { intent: 'work', entities, reply: `${entities.hours} ghante aur kaam darj kar diya.`, understandable: true };
  }
  return { intent: 'unknown', entities, reply: NOISE_FALLBACK, understandable: false };
}

export const spokenFallback = NOISE_FALLBACK;
