/**
 * String utility functions for fuzzy matching and CSV parsing.
 */

/**
 * Normalize a string for comparison: lowercase, trim, collapse whitespace.
 * @param {string} str
 * @returns {string}
 */
export function normalizeString(str) {
  if (!str || typeof str !== 'string') return '';
  return str.toLowerCase().trim().replace(/\s+/g, ' ');
}

/**
 * Compute Levenshtein distance between two strings.
 * @param {string} a
 * @param {string} b
 * @returns {number}
 */
export function levenshteinDistance(a, b) {
  if (!a || !b) return Math.max((a || '').length, (b || '').length);

  const la = a.length;
  const lb = b.length;

  // Use a single-row DP approach for memory efficiency
  const prev = Array.from({ length: lb + 1 }, (_, i) => i);
  const curr = new Array(lb + 1);

  for (let i = 1; i <= la; i++) {
    curr[0] = i;
    for (let j = 1; j <= lb; j++) {
      const cost = a[i - 1] === b[j - 1] ? 0 : 1;
      curr[j] = Math.min(
        prev[j] + 1,      // deletion
        curr[j - 1] + 1,  // insertion
        prev[j - 1] + cost // substitution
      );
    }
    // Copy curr to prev
    for (let j = 0; j <= lb; j++) {
      prev[j] = curr[j];
    }
  }

  return prev[lb];
}

/**
 * Compute similarity percentage between two strings (0–100).
 * Uses normalized Levenshtein distance.
 * Also tries a compact (space-stripped) comparison to handle cases like
 * "GlaxoSmithKline" vs "Glaxo SmithKline Pharmaceuticals Ltd".
 * @param {string} a
 * @param {string} b
 * @returns {number} 0–100
 */
export function levenshteinSimilarity(a, b) {
  const normA = normalizeString(a);
  const normB = normalizeString(b);

  if (normA === normB) return 100;
  if (!normA || !normB) return 0;

  // Standard comparison
  const maxLen = Math.max(normA.length, normB.length);
  const distance = levenshteinDistance(normA, normB);
  const standardSim = Math.round(((maxLen - distance) / maxLen) * 100);

  // Compact comparison (spaces stripped) — handles "GlaxoSmithKline" vs "Glaxo SmithKline"
  const compactA = normA.replace(/\s+/g, '');
  const compactB = normB.replace(/\s+/g, '');
  const compactMax = Math.max(compactA.length, compactB.length);
  const compactDist = levenshteinDistance(compactA, compactB);
  const compactSim = compactMax > 0 ? Math.round(((compactMax - compactDist) / compactMax) * 100) : 0;

  return Math.max(standardSim, compactSim);
}

/**
 * Check if string `a` contains string `b` (or vice versa), case-insensitive.
 * Also tries with spaces stripped to handle "GlaxoSmithKline" vs "Glaxo SmithKline Pharmaceuticals Ltd".
 * @param {string} a
 * @param {string} b
 * @returns {boolean}
 */
export function containsMatch(a, b) {
  const normA = normalizeString(a);
  const normB = normalizeString(b);
  if (!normA || !normB) return false;

  // Standard containment check
  if (normA.includes(normB) || normB.includes(normA)) return true;

  // Compact containment check (spaces stripped)
  const compactA = normA.replace(/\s+/g, '');
  const compactB = normB.replace(/\s+/g, '');
  return compactA.includes(compactB) || compactB.includes(compactA);
}

/**
 * Parse the Python-dict-like active_ingredients column from the CSV.
 * Input example: "[{'name': 'Amoxycillin', 'strength': '500mg', 'full_description': 'Amoxycillin  (500mg)'}]"
 * @param {string} rawStr
 * @returns {Array<{name: string, strength: string, fullDescription: string}>}
 */
export function parseActiveIngredients(rawStr) {
  if (!rawStr || typeof rawStr !== 'string') return [];

  try {
    // Convert Python-like single quotes to double quotes for JSON parsing
    // Handle the key names: full_description -> fullDescription
    const jsonStr = rawStr
      .replace(/'/g, '"')               // single → double quotes
      .replace(/None/g, 'null')          // Python None → null
      .replace(/True/g, 'true')          // Python True → true
      .replace(/False/g, 'false');       // Python False → false

    const parsed = JSON.parse(jsonStr);

    if (!Array.isArray(parsed)) return [];

    return parsed.map(item => ({
      name: (item.name || '').trim(),
      strength: (item.strength || '').trim(),
      fullDescription: (item.full_description || item.fullDescription || '').trim()
    }));
  } catch {
    // If JSON parsing fails, try a regex-based approach
    const ingredients = [];
    const nameRegex = /"name"\s*:\s*"([^"]*?)"/g;
    const strengthRegex = /"strength"\s*:\s*"([^"]*?)"/g;
    const descRegex = /"full_description"\s*:\s*"([^"]*?)"/g;

    // Use the already-quote-converted string for regex
    const sanitized = rawStr.replace(/'/g, '"');
    const names = [...sanitized.matchAll(nameRegex)].map(m => m[1]);
    const strengths = [...sanitized.matchAll(strengthRegex)].map(m => m[1]);
    const descs = [...sanitized.matchAll(descRegex)].map(m => m[1]);

    for (let i = 0; i < names.length; i++) {
      ingredients.push({
        name: (names[i] || '').trim(),
        strength: (strengths[i] || '').trim(),
        fullDescription: (descs[i] || '').trim()
      });
    }

    return ingredients;
  }
}

/**
 * Build a regex-safe, OCR-tolerant search pattern from a query string.
 * Strips non-alphanumeric chars and builds a flexible pattern.
 * @param {string} query
 * @returns {string} regex pattern string
 */
export function buildFuzzyRegex(query) {
  if (!query || typeof query !== 'string') return '';
  // Keep only alphanumeric and spaces, then escape for regex
  const cleaned = query.replace(/[^a-zA-Z0-9\s]/g, '').trim();
  if (!cleaned) return '';
  // Allow flexible whitespace/character between each word
  const words = cleaned.split(/\s+/).filter(Boolean);
  return words.map(w => w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')).join('.*');
}
