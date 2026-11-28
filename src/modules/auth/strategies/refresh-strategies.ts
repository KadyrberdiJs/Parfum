import { Injectable, UnauthorizedException } from '@nestjs/common';
import { ConfigService } from '@nestjs/config';
import { PassportStrategy } from '@nestjs/passport';
import { Strategy } from 'passport-jwt';
import type { Request } from 'express';
import { RefreshCookie } from '../refresh-cookie';
@Injectable()
export class RefreshStrategy extends PassportStrategy(Strategy, 'jwt-refresh') {
  constructor(
    config: ConfigService,
    private readonly refreshCookie: RefreshCookie,
  ) {
    super({
      jwtFromRequest: (req: Request) => refreshCookie.read(req) ?? null,
      ignoreExpiration: false,
      secretOrKey: config.getOrThrow<string>('JWT_SECRET'),
      passReqToCallback: true,
    });
  }
  validate(req: Request, payload: { sub?: unknown; type?: unknown }) {
    const refreshToken = this.refreshCookie.read(req);
    if (
      payload.type !== 'refresh' ||
      !refreshToken ||
      typeof payload.sub !== 'number' ||
      !Number.isInteger(payload.sub)
    )
      throw new UnauthorizedException('Invalid token');
    return { id: payload.sub, refreshToken };
  }
}
