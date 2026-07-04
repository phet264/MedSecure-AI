import { verifyMedicineHandler } from '../controllers/medicineVerificationController.js';

/**
 * Register medicine verification routes on the Fastify instance.
 * @param {import('fastify').FastifyInstance} fastify
 */
export async function registerMedicineVerificationRoutes(fastify) {
  // POST /api/verify-medicine
  fastify.post('/api/verify-medicine', verifyMedicineHandler);
}
