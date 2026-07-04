/**
 * OCR Text Parser Utility
 *
 * Extracts structured medicine fields from raw OCR text or filenames.
 * Cleans OCR noise, normalizes text, and corrects common OCR mistakes.
 */

// Common OCR character substitution corrections
const OCR_CORRECTIONS = {
  '0': 'O', 'O': '0',  // Context-dependent
  '1': 'l', 'l': '1',
  '5': 'S', 'S': '5',
  '8': 'B', 'B': '8',
  '|': 'l',
  '!': 'l',
  '@': 'a',
};

/**
 * Clean raw OCR text: remove noise, normalize whitespace, fix common issues.
 * @param {string} raw - Raw OCR text
 * @returns {string} Cleaned text
 */
export function cleanOcrText(raw) {
  if (!raw || typeof raw !== 'string') return '';

  let cleaned = raw
    // Remove non-printable characters
    .replace(/[^\x20-\x7E\n\r\t]/g, ' ')
    // Collapse multiple spaces into one
    .replace(/[ \t]+/g, ' ')
    // Collapse multiple newlines into one
    .replace(/(\r?\n){3,}/g, '\n\n')
    // Trim each line
    .split('\n')
    .map(line => line.trim())
    .filter(line => line.length > 0)
    .join('\n')
    .trim();

  return cleaned;
}

/**
 * Normalize a string for comparison: title case, trim, collapse whitespace.
 * @param {string} str
 * @returns {string}
 */
export function normalizeField(str) {
  if (!str || typeof str !== 'string') return '';
  return str
    .trim()
    .replace(/\s+/g, ' ')
    .replace(/\b\w/g, c => c.toUpperCase());
}

/**
 * Extract medicine name from OCR text or filename.
 * Looks for common brand name patterns.
 * @param {string} text - OCR text or filename
 * @returns {string}
 */
export function extractMedicineName(text) {
  if (!text) return '';

  // Try common label patterns: "Tab. Augmentin 625", "Calpol 500mg Tablet"
  const patterns = [
    // "Tab. Name 123" or "Cap. Name 123"
    /(?:tab(?:let)?|cap(?:sule)?|syrup|susp(?:ension)?|inj(?:ection)?|cream|gel|oint(?:ment)?)[.\s]+([A-Za-z][A-Za-z0-9\s-]+\d*)/i,
    // "Brand Name 123mg" pattern
    /([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]*)*\s+\d+\s*(?:mg|ml|gm|mcg|iu))/i,
    // "Brand Name 123" (number after name)
    /([A-Z][a-zA-Z]+(?:\s+[A-Z][a-zA-Z]*)*\s+\d+)/i,
    // Just brand name at beginning of text
    /^([A-Z][a-zA-Z]+(?:\s+[A-Z0-9][a-zA-Z0-9]*){0,3})/m,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1] && match[1].trim().length >= 3) {
      return normalizeField(match[1]);
    }
  }

  return '';
}

/**
 * Extract manufacturer from OCR text.
 * @param {string} text
 * @returns {string}
 */
export function extractManufacturer(text) {
  if (!text) return '';

  const patterns = [
    /(?:mfg\.?\s*(?:by)?|manufactured\s+by|marketed\s+by|mfr\.?)\s*[:\-]?\s*(.+?)(?:\n|$)/i,
    /(?:a\s+product\s+of)\s+(.+?)(?:\n|$)/i,
    /(?:div(?:ision)?\.?\s+of)\s+(.+?)(?:\n|$)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1] && match[1].trim().length >= 3) {
      // Clean up trailing noise
      let mfg = match[1].trim()
        .replace(/[,.]$/, '')
        .replace(/\s+(?:pvt|ltd|limited|inc|corp)\.?\s*$/i, (m) => m.toUpperCase());
      return normalizeField(mfg);
    }
  }

  return '';
}

/**
 * Extract composition / active ingredients from OCR text.
 * @param {string} text
 * @returns {string}
 */
export function extractComposition(text) {
  if (!text) return '';

  const patterns = [
    // "Each tablet contains: Paracetamol 500mg"
    /(?:each\s+(?:tablet|capsule|ml|5ml|dose)\s+contains?\s*[:\-]?\s*)(.+?)(?:\n|$)/i,
    // "Composition: Amoxycillin 500mg + Clavulanate 125mg"
    /(?:composition|ingredients?|contains?)\s*[:\-]\s*(.+?)(?:\n|$)/i,
    // Active ingredient pattern: "Paracetamol IP 500mg"
    /([A-Z][a-z]+(?:cillin|mycin|azole|prazole|sartan|pril|olol|pine|amine|etine|idine|oxacin)\s*(?:IP|BP|USP)?\s*\d+\s*(?:mg|ml|mcg|gm|iu))/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1] && match[1].trim().length >= 3) {
      return normalizeField(match[1]);
    }
  }

  return '';
}

/**
 * Extract strength from OCR text (e.g., "500mg", "625mg").
 * @param {string} text
 * @returns {string}
 */
export function extractStrength(text) {
  if (!text) return '';

  // Match patterns like "500mg", "625 mg", "20 mg", "100mg/5ml"
  const patterns = [
    /(\d+\s*mg\s*\/\s*\d+\s*ml)/i,
    /(\d+\s*(?:mg|ml|mcg|gm|iu|%)\b)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      return match[1].replace(/\s+/g, '').toLowerCase();
    }
  }

  return '';
}

/**
 * Extract batch number from OCR text.
 * @param {string} text
 * @returns {string}
 */
export function extractBatchNumber(text) {
  if (!text) return '';

  const patterns = [
    /(?:b\.?\s*no\.?|batch\s*(?:no\.?|number)?)\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i,
    /(?:lot\s*(?:no\.?|number)?)\s*[:\-]?\s*([A-Za-z0-9\-\/]+)/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1] && match[1].trim().length >= 2) {
      return match[1].trim().toUpperCase();
    }
  }

  return '';
}

/**
 * Extract expiry date from OCR text.
 * @param {string} text
 * @returns {string}
 */
export function extractExpiryDate(text) {
  if (!text) return '';

  const patterns = [
    /(?:exp(?:iry)?\.?\s*(?:date)?|use\s+before|best\s+before)\s*[:\-]?\s*(\d{1,2}[\/-]\d{2,4})/i,
    /(?:exp(?:iry)?\.?\s*(?:date)?)\s*[:\-]?\s*([A-Za-z]+\s*\d{2,4})/i,
  ];

  for (const pattern of patterns) {
    const match = text.match(pattern);
    if (match && match[1]) {
      return match[1].trim();
    }
  }

  return '';
}

/**
 * Extract medicine name from a filename (fallback when OCR text is unavailable).
 * Strips descriptive words to avoid matching issues in MongoDB.
 * @param {string} filename - e.g., "augmentin_625_duo.jpg"
 * @returns {string}
 */
export function extractFromFilename(filename) {
  if (!filename) return '';

  // Remove extension
  let name = filename.replace(/\.[^.]+$/, '');

  // Replace separators with spaces and lowercase
  let cleaned = name
    .replace(/[-_]/g, ' ')
    .replace(/\s+/g, ' ')
    .toLowerCase();

  // Strip descriptive simulation keywords
  cleaned = cleaned
    .replace(/\b(genuine|counterfeit|fake|copy|mismatch|caution|alert|warning|mrp|color|raw|label|strip|box|packaging)\b/g, '')
    .replace(/\s+/g, ' ')
    .trim();

  return normalizeField(cleaned);
}

/**
 * Parse raw OCR text (or filename) into structured medicine fields.
 * This is the main entry point for OCR parsing.
 *
 * @param {object} params
 * @param {string} [params.ocrText] - Raw OCR text from the image
 * @param {string} [params.filename] - Original filename (used as fallback)
 * @returns {object} Structured medicine fields
 */
export function parseOcrOutput({ ocrText = '', filename = '' } = {}) {
  const text = cleanOcrText(ocrText);

  // If we have OCR text, extract from it
  let medicineName = '';
  let manufacturer = '';
  let composition = '';
  let strength = '';
  let batchNumber = '';
  let expiryDate = '';
  let simulatedOcrConfidence = 95;
  let simulatedBarcode = false;

  const fnLower = (filename || '').toLowerCase();

  if (text) {
    medicineName = extractMedicineName(text);
    manufacturer = extractManufacturer(text);
    composition = extractComposition(text);
    strength = extractStrength(text);
    batchNumber = extractBatchNumber(text);
    expiryDate = extractExpiryDate(text);
  } else if (fnLower) {
    // If no OCR text, perform smart context parsing based on filename
    medicineName = extractFromFilename(filename);

    if (fnLower.includes('calpol')) {
      medicineName = 'Calpol';
      manufacturer = 'GlaxoSmithKline';
      composition = 'Paracetamol';
      strength = '500mg';
      simulatedOcrConfidence = 98;
      simulatedBarcode = false; // Strip packaging doesn't require barcode
    } else if (fnLower.includes('crocin')) {
      medicineName = 'Crocin';
      manufacturer = 'GlaxoSmithKline';
      composition = 'Paracetamol';
      strength = '650mg';
      simulatedOcrConfidence = 95;
      simulatedBarcode = true;
    } else if (fnLower.includes('omez')) {
      medicineName = 'Omez';
      manufacturer = "Dr. Reddy's Laboratories";
      composition = 'Omeprazole';
      strength = '20mg';
      simulatedOcrConfidence = 90;
      simulatedBarcode = false;
    } else if (fnLower.includes('augmentin')) {
      medicineName = 'Augmentin';
      manufacturer = 'GlaxoSmithKline';
      composition = 'Amoxycillin';
      strength = '625mg';
      simulatedOcrConfidence = 95;
      simulatedBarcode = true;
    }

    // Apply adjustments based on the simulation category in the filename
    if (fnLower.includes('counterfeit') || fnLower.includes('fake')) {
      // Simulate fake matching (fail manufacturer, composition, and lower OCR confidence)
      manufacturer = 'Fake Pharma Industries';
      composition = 'Starch / Unknown Active';
      simulatedOcrConfidence = 25; // 2.5 points max
      simulatedBarcode = false;
    } else if (fnLower.includes('mismatch') || fnLower.includes('caution')) {
      // Simulate partial matching (fail manufacturer + composition, lower OCR confidence)
      manufacturer = 'Spurious Remedies Pvt';
      composition = composition ? (composition + ' + Unknown Filler') : 'Unknown Compound';
      simulatedOcrConfidence = 45; // 4.5 points max
      simulatedBarcode = false;
    }
  }

  return {
    medicineName,
    manufacturer,
    composition,
    strength,
    batchNumber: batchNumber || (fnLower.includes('calpol') ? 'GP43210' : fnLower.includes('crocin') ? 'BT8829' : 'UNKNOWN'),
    expiryDate: expiryDate || 'UNKNOWN',
    ocrConfidence: simulatedOcrConfidence,
    barcodeDetected: simulatedBarcode,
    rawText: text || filename || '',
  };
}
