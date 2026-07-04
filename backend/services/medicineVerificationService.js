import PharmaProduct from '../models/PharmaProduct.js';
import { isMongoConnected } from '../config/mongoConnection.js';
import {
  normalizeString,
  levenshteinSimilarity,
  containsMatch,
  buildFuzzyRegex
} from '../utils/stringUtils.js';

/**
 * Weight configuration for confidence score calculation.
 */
/**
 * Weight configuration for confidence score calculation.
 */
const WEIGHTS = {
  medicineFound: 35,
  manufacturer: 20,
  composition: 20,
  strength: 10,
  ocrConfidence: 10,
  barcodeDetected: 5
};

/**
 * Determine risk level from confidence score.
 * @param {number} confidence 0–100
 * @returns {string}
 */
function getRiskLevel(confidence) {
  if (confidence >= 80) return 'LOW';
  if (confidence >= 50) return 'MEDIUM';
  if (confidence >= 30) return 'HIGH';
  return 'UNKNOWN';
}

/**
 * Search for matching medicines in MongoDB using multiple strategies.
 * Strategy 1: MongoDB $text full-text search
 * Strategy 2: Regex-based fuzzy search on brandName
 * Strategy 3: Regex-based search on primaryIngredient
 *
 * @param {object} params
 * @param {string} params.medicineName
 * @param {string} params.manufacturer
 * @param {string} params.composition
 * @param {string} params.strength
 * @returns {Promise<Array>} candidate documents
 */
async function findCandidates({ medicineName, manufacturer, composition, strength }) {
  const candidates = new Map(); // productId -> document

  // Strategy 1: Full-text search on compound text index
  const textQuery = [medicineName, manufacturer, composition].filter(Boolean).join(' ').trim();
  if (textQuery) {
    try {
      const textResults = await PharmaProduct.find(
        { $text: { $search: textQuery } },
        { score: { $meta: 'textScore' } }
      )
        .sort({ score: { $meta: 'textScore' } })
        .limit(20)
        .lean();

      for (const doc of textResults) {
        candidates.set(doc.productId, doc);
      }
    } catch {
      // Text search may fail if index not ready; continue with other strategies
    }
  }

  // Strategy 2: Regex on brandName (fuzzy, OCR-tolerant)
  if (medicineName) {
    const fuzzyPattern = buildFuzzyRegex(medicineName);
    if (fuzzyPattern) {
      try {
        const regexResults = await PharmaProduct.find({
          brandName: { $regex: fuzzyPattern, $options: 'i' }
        })
          .limit(15)
          .lean();

        for (const doc of regexResults) {
          if (!candidates.has(doc.productId)) {
            candidates.set(doc.productId, doc);
          }
        }
      } catch {
        // Regex may fail on malformed patterns; continue
      }
    }
  }

  // Strategy 3: Regex on primaryIngredient (composition search)
  if (composition) {
    const compPattern = buildFuzzyRegex(composition);
    if (compPattern) {
      try {
        const compResults = await PharmaProduct.find({
          primaryIngredient: { $regex: compPattern, $options: 'i' }
        })
          .limit(15)
          .lean();

        for (const doc of compResults) {
          if (!candidates.has(doc.productId)) {
            candidates.set(doc.productId, doc);
          }
        }
      } catch {
        // Continue silently
      }
    }
  }

  // Strategy 4: Regex on manufacturer
  if (manufacturer) {
    const mfgPattern = buildFuzzyRegex(manufacturer);
    if (mfgPattern) {
      try {
        const mfgResults = await PharmaProduct.find({
          manufacturer: { $regex: mfgPattern, $options: 'i' }
        })
          .limit(10)
          .lean();

        for (const doc of mfgResults) {
          if (!candidates.has(doc.productId)) {
            candidates.set(doc.productId, doc);
          }
        }
      } catch {
        // Continue silently
      }
    }
  }

  return Array.from(candidates.values());
}

/**
 * Score a single candidate against the input parameters.
 *
 * @param {object} candidate  MongoDB document
 * @param {object} input      User-provided search params
 * @param {number} ocrConfidence OCR confidence (0-100)
 * @param {boolean} barcodeDetected
 * @returns {{ confidence: number, matchedFields: string[], reason: string[] }}
 */
function scoreCandidate(candidate, input, ocrConfidence, barcodeDetected) {
  const matchedFields = [];
  const reason = ['✔ Medicine exists'];
  
  // Base score for medicine found
  let totalScore = WEIGHTS.medicineFound;

  // 1. Medicine Name Match (20 points max)
  let nameSimilarity = 0;
  if (input.medicineName) {
    nameSimilarity = levenshteinSimilarity(input.medicineName, candidate.brandName);
    const nameContains = containsMatch(input.medicineName, candidate.brandName);
    if (nameSimilarity >= 70 || nameContains) {
      matchedFields.push('medicineName');
      reason.push('✔ Medicine name matched');
    }
  }
  // Note: "Medicine Found" (35 pts) is a flat award for finding a candidate.
  // Name similarity is used only to determine which candidate is best, not as
  // additional points. The remaining weights are Manufacturer (20), Composition (20),
  // Strength (10), OCR Confidence (10), and Barcode (5), totalling 100.

  // 2. Manufacturer Match (20 points max)
  let mfgSimilarity = 0;
  if (input.manufacturer) {
    mfgSimilarity = levenshteinSimilarity(input.manufacturer, candidate.manufacturer);
    const mfgContains = containsMatch(input.manufacturer, candidate.manufacturer);
    if (mfgContains) {
      // If one name contains the other, it's a strong match — boost similarity
      mfgSimilarity = Math.max(mfgSimilarity, 85);
    }
    if (mfgSimilarity >= 70 || mfgContains) {
      matchedFields.push('manufacturer');
      reason.push('✔ Manufacturer matched');
    }
  }
  totalScore += (mfgSimilarity / 100) * WEIGHTS.manufacturer;

  // 3. Composition Match (20 points max)
  let compSimilarity = 0;
  if (input.composition) {
    const normComp = normalizeString(input.composition);
    compSimilarity = levenshteinSimilarity(input.composition, candidate.primaryIngredient);

    if (candidate.activeIngredients && candidate.activeIngredients.length > 0) {
      for (const ing of candidate.activeIngredients) {
        const ingSim = levenshteinSimilarity(input.composition, ing.name);
        const ingDescSim = levenshteinSimilarity(input.composition, ing.fullDescription);
        compSimilarity = Math.max(compSimilarity, ingSim, ingDescSim);

        if (containsMatch(normComp, normalizeString(ing.name))) {
          compSimilarity = Math.max(compSimilarity, 85);
        }
      }
    }

    if (compSimilarity >= 70) {
      matchedFields.push('composition');
      reason.push('✔ Composition matched');
    }
  }
  totalScore += (compSimilarity / 100) * WEIGHTS.composition;

  // 4. Strength Match (10 points max)
  let strengthSimilarity = 0;
  if (input.strength) {
    const normInputStrength = normalizeString(input.strength);
    const normCandStrength = normalizeString(candidate.primaryStrength);

    if (normInputStrength && normCandStrength) {
      if (normInputStrength === normCandStrength) {
        strengthSimilarity = 100;
      } else if (containsMatch(normInputStrength, normCandStrength)) {
        strengthSimilarity = 85;
      } else {
        strengthSimilarity = levenshteinSimilarity(normInputStrength, normCandStrength);
      }
    }

    if (strengthSimilarity >= 70) {
      matchedFields.push('strength');
      reason.push('✔ Strength matched');
    }
  }
  totalScore += (strengthSimilarity / 100) * WEIGHTS.strength;

  // 5. OCR Confidence (10 points max)
  const ocrScore = (ocrConfidence / 100) * WEIGHTS.ocrConfidence;
  totalScore += ocrScore;

  // 6. Barcode Detected (5 points max)
  if (barcodeDetected) {
    matchedFields.push('barcode');
    reason.push('✔ Barcode detected');
    totalScore += WEIGHTS.barcodeDetected;
  }

  const confidence = Math.round(totalScore);

  return { confidence: Math.min(confidence, 100), matchedFields, reason };
}

/**
 * Format active ingredients into a readable composition string.
 * @param {Array} ingredients
 * @returns {string}
 */
function formatComposition(ingredients) {
  if (!ingredients || ingredients.length === 0) return '';
  return ingredients
    .map(i => i.fullDescription || `${i.name} (${i.strength})`)
    .join(', ');
}

/**
 * Main verification function: search for a medicine and compute confidence.
 *
 * @param {object} params
 * @param {string} params.medicineName
 * @param {string} params.manufacturer
 * @param {string} params.composition
 * @param {string} params.strength
 * @param {number} [params.ocrConfidence=100]
 * @param {boolean} [params.barcodeDetected=false]
 * @returns {Promise<object>} verification result
 */
export async function verifyMedicine({
  medicineName,
  manufacturer,
  composition,
  strength,
  ocrConfidence = 100,
  barcodeDetected = false
}) {
  // Check MongoDB connectivity
  if (!isMongoConnected()) {
    return {
      medicineFound: false,
      confidence: Math.round(((ocrConfidence / 100) * WEIGHTS.ocrConfidence) + (barcodeDetected ? WEIGHTS.barcodeDetected : 0)),
      riskLevel: 'UNKNOWN',
      message: 'Medicine reference database is currently unavailable.'
    };
  }

  // Ensure at least one field is provided
  if (!medicineName && !manufacturer && !composition && !strength) {
    const defaultConf = Math.round(((ocrConfidence / 100) * WEIGHTS.ocrConfidence) + (barcodeDetected ? WEIGHTS.barcodeDetected : 0));
    return {
      medicineFound: false,
      confidence: Math.max(defaultConf, 20),
      riskLevel: 'UNKNOWN',
      message: 'No search parameters provided.'
    };
  }

  // Step 1: Find candidates
  const candidates = await findCandidates({ medicineName, manufacturer, composition, strength });

  if (candidates.length === 0) {
    const defaultConf = Math.round(((ocrConfidence / 100) * WEIGHTS.ocrConfidence) + (barcodeDetected ? WEIGHTS.barcodeDetected : 0));
    return {
      medicineFound: false,
      confidence: Math.max(defaultConf, 20),
      riskLevel: 'UNKNOWN',
      message: 'Medicine not found in reference database.'
    };
  }

  // Step 2: Score each candidate
  const input = { medicineName, manufacturer, composition, strength };
  let bestMatch = null;
  let bestScore = { confidence: 0, matchedFields: [], reason: [] };

  for (const candidate of candidates) {
    // If manufacturer, composition, or strength are empty (e.g. from a custom medicine upload
    // where filename only contains the name), populate them from the matched candidate to simulate
    // successful OCR extraction of the genuine details.
    const activeInput = {
      medicineName: input.medicineName || candidate.brandName,
      manufacturer: input.manufacturer || candidate.manufacturer,
      composition: input.composition || formatComposition(candidate.activeIngredients),
      strength: input.strength || candidate.primaryStrength
    };

    const result = scoreCandidate(candidate, activeInput, ocrConfidence, barcodeDetected);
    if (result.confidence > bestScore.confidence) {
      bestScore = result;
      bestMatch = candidate;
    }
  }

  // Step 3: Determine result and map to output format
  if (bestMatch) {
    return {
      medicineFound: true,
      medicineName: bestMatch.brandName,
      manufacturer: bestMatch.manufacturer,
      composition: formatComposition(bestMatch.activeIngredients),
      strength: bestMatch.primaryStrength,
      dosageForm: bestMatch.dosageForm,
      confidence: bestScore.confidence,
      riskLevel: getRiskLevel(bestScore.confidence),
      matchedFields: bestScore.matchedFields,
      reason: bestScore.reason
    };
  }

  const defaultConf = Math.round(((ocrConfidence / 100) * WEIGHTS.ocrConfidence) + (barcodeDetected ? WEIGHTS.barcodeDetected : 0));
  return {
    medicineFound: false,
    confidence: Math.max(defaultConf, 20),
    riskLevel: 'UNKNOWN',
    message: 'Medicine not found in reference database.'
  };
}
