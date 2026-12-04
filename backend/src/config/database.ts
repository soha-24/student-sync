import mongoose from 'mongoose';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import { AttendanceSessionModel } from '../models/mongooseSchemas.ts';
import type { DataRepository } from '../repositories/interfaces.ts';
import { JsonRepository } from '../repositories/jsonRepository.ts';
import { MongoRepository } from '../repositories/mongoRepository.ts';

let activeRepository: DataRepository | null = null;

export async function connectDatabase(): Promise<DataRepository> {
  if (activeRepository) return activeRepository;

  if (env.mongodbUri) {
    try {
      await mongoose.connect(env.mongodbUri);
    } catch (err) {
      const msg = err instanceof Error ? err.message : '';
      if (/bad auth|authentication failed/i.test(msg)) {
        logger.error(
          'MongoDB authentication failed. Verify the Database Access username/password in MONGODB_URI/MONGO_URL, URL-encode special characters in the password, and remove any placeholder brackets or extra quotes.',
        );
      }
      throw err;
    }
    // Replace the old compound sparse index. MongoDB indexes a document in a
    // compound sparse index whenever *any* indexed field exists, so tenantId
    // made missing idempotencyKey values collide as null.
    const idempotencyIndexName = 'tenantId_1_idempotencyKey_1';
    const indexes = await AttendanceSessionModel.collection.indexes().catch((err: unknown) => {
      if ((err as { code?: number }).code === 26) return []; // NamespaceNotFound on a fresh database
      throw err;
    });
    const idempotencyIndex = indexes.find((index) => index.name === idempotencyIndexName);
    const hasCorrectIdempotencyIndex =
      idempotencyIndex?.partialFilterExpression?.idempotencyKey?.$type === 'string';
    if (!hasCorrectIdempotencyIndex) {
      if (idempotencyIndex) await AttendanceSessionModel.collection.dropIndex(idempotencyIndexName);
      await AttendanceSessionModel.collection.createIndex(
        { tenantId: 1, idempotencyKey: 1 },
        {
          name: idempotencyIndexName,
          unique: true,
          partialFilterExpression: { idempotencyKey: { $type: 'string' } },
        },
      );
    }
    const mongoRepo = new MongoRepository();
    await mongoRepo.seedIfEmpty();
    activeRepository = mongoRepo;
    logger.info('Connected to MongoDB via Mongoose ODM');
    return activeRepository;
  }

  const jsonRepo = new JsonRepository();
  activeRepository = jsonRepo;
  logger.info('MONGODB_URI unset; initialized local JSON repository fallback');
  return activeRepository;
}

export function getRepository(): DataRepository {
  if (!activeRepository) {
    activeRepository = new JsonRepository();
  }
  return activeRepository;
}

export function setRepository(repo: DataRepository | null): void {
  activeRepository = repo;
}
