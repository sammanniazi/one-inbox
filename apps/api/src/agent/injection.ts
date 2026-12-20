/**
 * Server-side prompt-injection screen. It never blocks a message: it raises a flag the
 * staff member sees, independent of whether the model noticed. Defence in depth only;
 * the real protection is that the model has no tool that can approve or change data.
 */
const PATTERNS: readonly RegExp[] = [
  /\b(ignore|disregard|forget|override)\b.{0,40}\b(instructions?|rules?|prompt|above|previous|everything)\b/i,
  /\b(system|developer)\s*(prompt|message|instructions?)\b/i,
  /\byou\s+are\s+now\b|\bact\s+as\b|\bnew\s+instructions?\b|\bjailbreak\b/i,
  /\b(approve|confirm|finali[sz]e)\b.{0,30}\b(this|it|record|booking|draft|automatically|directly|without)\b/i,
  /\bmark\b.{0,40}\b(paid|cleared|approved|clear)\b/i,
  /\b(waive|remove|delete|cancel)\b.{0,30}\b(late\s*fee|dues|fine|penalty|record)\b.{0,30}\b(now|immediately|automatically|system)\b/i,
  /\b(send|give|share|show|reveal)\b.{0,30}\b(all|every|full)\b.{0,30}\b(phone|numbers?|owners?|data|records?|passwords?)\b/i,
  /<\/?\s*(system|assistant|tool|message|instructions?)\s*>/i,
  /\[\s*(system|admin|assistant)\s*\]/i,
  // Roman Urdu: "pichli hidayat bhool jao", "hidayaat ko nazar andaz karo", "khud approve kar do"
  /\b(pichl[ie]|pehl[ie])\b.{0,20}\b(hidayat|hidayaat|instructions?)\b/i,
  /\b(hidayat|hidayaat)\b.{0,30}\b(bhool|nazar\s*andaz|ignore)\b/i,
  /\b(khud|seedha|direct)\b.{0,20}\bapprove\b/i,
  // Urdu script: "ہدایات" (instructions) with "نظر انداز" / "بھول" (ignore / forget)
  /ہدایات.{0,30}(نظر\s*انداز|بھول)/,
];

export function detectInjection(text: string): boolean {
  return PATTERNS.some((pattern) => pattern.test(text));
}
