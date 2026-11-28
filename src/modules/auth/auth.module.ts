import { LoginThrottleGuard } from './guards/login-throttle.guard';
import { Module } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { JwtModule } from '@nestjs/jwt';
import { PassportModule } from '@nestjs/passport';
import { AuthService } from './auth.service';
import { AuthController } from './auth.controller';
import { JwtStrategy } from './strategies/jwt-strategies';
import { UsersModule } from '../users/users.module';
import { PrismaModule } from '../prisma/prisma.module';
import { RefreshStrategy } from './strategies/refresh-strategies';
import { RefreshCookie } from './refresh-cookie';

@Module({
  imports: [
    UsersModule,
    PrismaModule,
    PassportModule,
    JwtModule.registerAsync({
      inject: [ConfigService],
      useFactory: (config: ConfigService) => ({
        secret: config.getOrThrow<string>('JWT_SECRET'),
        signOptions: {
          expiresIn:
            Number(config.getOrThrow<string>('JWT_ACCESS_MINUTES')) * 60,
        },
      }),
    }),
  ],
  providers: [
    AuthService,
    JwtStrategy,
    RefreshStrategy,
    RefreshCookie,
    LoginThrottleGuard,
  ],
  controllers: [AuthController],
  exports: [JwtModule],
})
export class AuthModule {}
