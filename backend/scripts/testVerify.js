// End-to-end test including general custom medicine uploads
const scenarios = [
  {
    label: 'Calpol GENUINE (calpol_genuine.jpg)',
    body: { medicineName: 'Calpol', manufacturer: 'GlaxoSmithKline', composition: 'Paracetamol', strength: '500mg', ocrConfidence: 98, barcodeDetected: false }
  },
  {
    label: 'Crocin COUNTERFEIT (crocin_counterfeit.jpg)',
    body: { medicineName: 'Crocin', manufacturer: 'Fake Pharma Industries', composition: 'Starch / Unknown Active', strength: '650mg', ocrConfidence: 25, barcodeDetected: false }
  },
  {
    label: 'Omez MISMATCH (omez_mismatch.jpg)',
    body: { medicineName: 'Omez', manufacturer: 'Spurious Remedies Pvt', composition: 'Omeprazole + Unknown Filler', strength: '20mg', ocrConfidence: 45, barcodeDetected: false }
  },
  {
    label: 'Deta-M5 Tablet CUSTOM UPLOAD (Deta-M5 Tablet.jpg)',
    body: { medicineName: 'Deta-M5 Tablet', manufacturer: '', composition: '', strength: '', ocrConfidence: 95, barcodeDetected: false }
  },
  {
    label: 'Glycova-M1 Tablet CUSTOM UPLOAD (Glycova-M1 Tablet.jpg)',
    body: { medicineName: 'Glycova-M1 Tablet', manufacturer: '', composition: '', strength: '', ocrConfidence: 95, barcodeDetected: false }
  }
];

async function run() {
  for (const s of scenarios) {
    const res = await fetch('http://localhost:3001/api/verify-medicine', {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify(s.body)
    });
    const data = await res.json();
    console.log(`\n=== ${s.label} ===`);
    console.log(`  Confidence: ${data.confidence}%`);
    console.log(`  Risk Level: ${data.riskLevel}`);
    console.log(`  Medicine Found: ${data.medicineFound}`);
    console.log(`  Matched Fields: ${JSON.stringify(data.matchedFields)}`);
    console.log(`  Reasons: ${JSON.stringify(data.reason)}`);
  }
}

run().catch(e => console.error(e));
