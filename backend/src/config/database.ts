import mongoose from 'mongoose';
import { env } from '../config/env.ts';
import { logger } from '../config/logger.ts';
import type { DataRepository } from '../repositories/interfaces.ts';
import { JsonRepository } from '../repositories/jsonRepository.ts';
import { MongoRepository } from '../repositories/mongoRepository.ts';

let activeRepository: DataRepository | null = null;

export async function connectDatabase(): Promise<DataRepository> {
  if (activeRepository) return activeRepository;

  if (env.mongodbUri) {
    await mongoose.connect(env.mongodbUri);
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
