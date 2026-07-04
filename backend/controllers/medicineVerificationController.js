import { verifyMedicine } from '../services/medicineVerificationService.js';

/**
 * POST /api/verify-medicine
 * Verify a medicine against the pharmaceutical reference database.
 */
export async function verifyMedicineHandler(request, reply) {
  try {
    const {
      medicineName,
      manufacturer,
      composition,
      strength,
      ocrConfidence,
      barcodeDetected
    } = request.body || {};

    // Validate: at least one search field must be provided
    if (!medicineName && !manufacturer && !composition && !strength) {
      return reply.status(400).send({
        error: 'At least one of medicineName, manufacturer, composition, or strength must be provided.'
      });
    }

    const result = await verifyMedicine({
      medicineName: medicineName || '',
      manufacturer: manufacturer || '',
      composition: composition || '',
      strength: strength || '',
      ocrConfidence: ocrConfidence !== undefined ? Number(ocrConfidence) : 100,
      barcodeDetected: barcodeDetected || false
    });

    return result;
  } catch (err) {
    console.error('Medicine verification error:', err.message);
    return reply.status(500).send({
      medicineFound: false,
      confidence: 0,
      riskLevel: 'UNKNOWN',
      message: 'Internal server error during medicine verification.'
    });
  }
}
