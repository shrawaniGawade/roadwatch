import { Global, Module } from '@nestjs/common';
import { Database } from './database';
import { AuthService, SessionGuard } from './security';
import { AssetsService } from './assets.service';
import { FindingsService } from './findings.service';
import { MediaService } from './media.service';
import { UsersService } from './users.service';
import { OidcController, OidcService } from './oidc';
import { MqttGatewayService } from './mqtt-gateway';
import {
  AssetsController,
  AuthController,
  FindingsController,
  HealthController,
  MediaController,
  ReportsController,
  UsersController,
} from './controllers';

@Global()
@Module({
  providers: [Database, AuthService, SessionGuard],
  exports: [Database, AuthService, SessionGuard],
})
class CoreModule {}
@Module({
  providers: [AssetsService, MqttGatewayService],
  controllers: [AssetsController],
  exports: [AssetsService, MqttGatewayService],
})
class AssetsModule {}
@Module({
  imports: [AssetsModule],
  providers: [OidcService],
  controllers: [AuthController, HealthController, OidcController],
})
class IdentityModule {}
@Module({
  imports: [AssetsModule],
  providers: [FindingsService],
  controllers: [FindingsController],
})
class MaintenanceModule {}
@Module({ imports: [AssetsModule], providers: [MediaService], controllers: [MediaController] })
class IngestionModule {}
@Module({ imports: [AssetsModule], controllers: [ReportsController] })
class ReportsModule {}
@Module({ providers: [UsersService], controllers: [UsersController] })
class UsersModule {}
@Module({
  imports: [
    CoreModule,
    IdentityModule,
    AssetsModule,
    MaintenanceModule,
    IngestionModule,
    ReportsModule,
    UsersModule,
  ],
})
export class AppModule {}
