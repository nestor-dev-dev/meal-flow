import { Module } from '@nestjs/common';
import { AlgorithmModule } from '../algorithm/algorithm.module.js';
import { MenusController } from './menus.controller.js';
import { MenusService } from './menus.service.js';

@Module({
  imports: [AlgorithmModule],
  controllers: [MenusController],
  providers: [MenusService],
  exports: [MenusService],
})
export class MenusModule {}