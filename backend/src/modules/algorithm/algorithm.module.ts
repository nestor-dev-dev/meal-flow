import { Module } from '@nestjs/common';
import { AlgorithmController } from './algorithm.controller.js';
import { AlgorithmService } from './algorithm.service.js';
import { PoolBuilderService } from './pool-builder.service.js';

@Module({
  controllers: [AlgorithmController],
  providers: [AlgorithmService, PoolBuilderService],
  exports: [AlgorithmService, PoolBuilderService],
})
export class AlgorithmModule {}