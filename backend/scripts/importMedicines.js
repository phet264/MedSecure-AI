/**
 * CSV Import Script for Indian Pharmaceutical Products
 *
 * Usage:  node scripts/importMedicines.js
 * Or:     npm run import-medicines
 *
 * Reads the CSV file using streams (memory-efficient for 250K+ rows),
 * parses each row, deduplicates by productId, and bulk-upserts into MongoDB.
 */

import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import { createReadStream } from 'fs';
import csv from 'csv-parser';
import mongoose from 'mongoose';
import 'dotenv/config';

import { parseActiveIngredients } from '../utils/stringUtils.js';
import PharmaProduct from '../models/PharmaProduct.js';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const MONGODB_URI = process.env.MONGODB_URI || 'mongodb://localhost:27017/medsecure';
const CSV_PATH = path.join(__dirname, '..', 'data', 'indian_pharmaceutical_products_clean.csv');
const BATCH_SIZE = 1000;

/**
 * Format elapsed time as mm:ss.
 */
function formatTime(ms) {
  const totalSec = Math.floor(ms / 1000);
  const min = Math.floor(totalSec / 60);
  const sec = totalSec % 60;
  return `${String(min).padStart(2, '0')}:${String(sec).padStart(2, '0')}`;
}

/**
 * Parse a single CSV row into a document suitable for MongoDB.
 */
function parseRow(row) {
  return {
    productId: parseInt(row.product_id, 10) || 0,
    brandName: (row.brand_name || '').trim(),
    manufacturer: (row.manufacturer || '').trim(),
    priceInr: parseFloat(row.price_inr) || 0,
    isDiscontinued: (row.is_discontinued || '').toLowerCase() === 'true',
    dosageForm: (row.dosage_form || '').trim().toLowerCase(),
    packSize: parseFloat(row.pack_size) || 0,
    packUnit: (row.pack_unit || '').trim().toLowerCase(),
    numActiveIngredients: parseInt(row.num_active_ingredients, 10) || 0,
    primaryIngredient: (row.primary_ingredient || '').trim(),
    primaryStrength: (row.primary_strength || '').trim(),
    activeIngredients: parseActiveIngredients(row.active_ingredients),
    therapeuticClass: (row.therapeutic_class || '').trim().toLowerCase(),
    packagingRaw: (row.packaging_raw || '').trim(),
    manufacturerRaw: (row.manufacturer_raw || '').trim()
  };
}

async function importMedicines() {
  console.log('╔══════════════════════════════════════════════════════════════╗');
  console.log('║     MedSecure AI — Pharmaceutical Database Import          ║');
  console.log('╚══════════════════════════════════════════════════════════════╝');
  console.log('');

  // 1. Verify CSV exists
  if (!fs.existsSync(CSV_PATH)) {
    console.error(`❌ CSV not found at: ${CSV_PATH}`);
    console.error('   Please ensure the CSV file is in backend/data/');
    process.exit(1);
  }

  const fileSizeMB = (fs.statSync(CSV_PATH).size / (1024 * 1024)).toFixed(1);
  console.log(`📄 CSV: ${CSV_PATH}`);
  console.log(`📏 Size: ${fileSizeMB} MB`);
  console.log('');

  // 2. Connect to MongoDB
  console.log(`🔗 Connecting to MongoDB: ${MONGODB_URI}`);
  try {
    await mongoose.connect(MONGODB_URI);
    console.log('✅ MongoDB connected successfully.');
  } catch (err) {
    console.error('❌ MongoDB connection failed:', err.message);
    process.exit(1);
  }
  console.log('');

  // 3. Stream and import
  const startTime = Date.now();
  let totalRead = 0;
  let totalImported = 0;
  let totalSkipped = 0;
  let totalErrors = 0;
  let batch = [];

  console.log('🚀 Starting import...');
  console.log('─'.repeat(60));

  await new Promise((resolve, reject) => {
    const stream = createReadStream(CSV_PATH)
      .pipe(csv());

    stream.on('data', async (row) => {
      totalRead++;

      try {
        const doc = parseRow(row);
        if (!doc.productId || !doc.brandName) {
          totalSkipped++;
          return;
        }

        batch.push({
          updateOne: {
            filter: { productId: doc.productId },
            update: { $set: doc },
            upsert: true
          }
        });

        // When batch is full, pause stream and flush
        if (batch.length >= BATCH_SIZE) {
          stream.pause();
          const ops = [...batch];
          batch = [];

          try {
            const result = await PharmaProduct.bulkWrite(ops, { ordered: false });
            totalImported += (result.upsertedCount || 0) + (result.modifiedCount || 0);
          } catch (bulkErr) {
            // Some ops may have succeeded even on error
            totalErrors += ops.length;
            console.warn(`⚠️  Bulk write warning at row ${totalRead}: ${bulkErr.message}`);
          }

          // Progress update every batch
          const elapsed = formatTime(Date.now() - startTime);
          const pct = ((totalRead / 253973) * 100).toFixed(1);
          process.stdout.write(
            `\r  ⏳ [${totalRead.toLocaleString().padStart(7)} / ~253,973]  ${pct.padStart(5)}%  |  Elapsed: ${elapsed}  |  Imported: ${totalImported.toLocaleString()}`
          );

          stream.resume();
        }
      } catch (parseErr) {
        totalSkipped++;
      }
    });

    stream.on('end', async () => {
      // Flush remaining batch
      if (batch.length > 0) {
        try {
          const result = await PharmaProduct.bulkWrite(batch, { ordered: false });
          totalImported += (result.upsertedCount || 0) + (result.modifiedCount || 0);
        } catch (bulkErr) {
          totalErrors += batch.length;
          console.warn(`⚠️  Final batch write warning: ${bulkErr.message}`);
        }
      }
      resolve();
    });

    stream.on('error', (err) => {
      reject(err);
    });
  });

  const totalTime = formatTime(Date.now() - startTime);

  console.log('');
  console.log('─'.repeat(60));
  console.log('');
  console.log('✅ Import complete!');
  console.log('');
  console.log('┌──────────────────────────────────────────┐');
  console.log(`│  📊 Total rows read:      ${totalRead.toLocaleString().padStart(10)}   │`);
  console.log(`│  ✅ Imported/Updated:     ${totalImported.toLocaleString().padStart(10)}   │`);
  console.log(`│  ⏭️  Skipped:              ${totalSkipped.toLocaleString().padStart(10)}   │`);
  console.log(`│  ❌ Errors:               ${totalErrors.toLocaleString().padStart(10)}   │`);
  console.log(`│  ⏱️  Total time:           ${totalTime.padStart(10)}   │`);
  console.log('└──────────────────────────────────────────┘');

  // 4. Verify collection count
  const dbCount = await PharmaProduct.countDocuments();
  console.log(`\n📦 Total documents in pharma_products collection: ${dbCount.toLocaleString()}`);

  // 5. Ensure indexes
  console.log('\n🔍 Ensuring indexes...');
  await PharmaProduct.ensureIndexes();
  console.log('✅ Indexes created successfully.');

  // 6. Cleanup
  await mongoose.connection.close();
  console.log('\n🔒 MongoDB connection closed.');
  console.log('\n🎉 Done! You can now use POST /api/verify-medicine to verify medicines.');
}

importMedicines().catch(err => {
  console.error('Import failed:', err);
  process.exit(1);
});
