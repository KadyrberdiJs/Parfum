import {
  Body,
  Controller,
  HttpCode,
  Post,
  UseGuards,
  Req,
  Res,
} from '@nestjs/common';
import { AuthService } from './auth.service';
import { LoginDto } from './dto/login.dto';
import { RefreshAuthGuard } from './guards/refresh-auth.guard';
import { LoginThrottleGuard } from './guards/login-throttle.guard';
import { RefreshCookie } from './refresh-cookie';
import type { Request, Response } from 'express';
import { Public } from '../../common/decorators/public.decorator';
import {
  CurrentUser,
  type AuthUser,
} from '../../common/decorators/current-user.decorator';
type RefreshRequest = Request & { user: { id: number; refreshToken: string } };
type Tokens = { accessToken: string; refreshToken: string };
@Controller('auth')
export class AuthController {
  constructor(
    private readonly authService: AuthService,
    private readonly refreshCookie: RefreshCookie,
  ) {}
  // The refresh token goes into the httpOnly cookie; only the access token is returned in the body.
  private issue(response: Response, tokens: Tokens) {
    response.setHeader('Cache-Control', 'no-store');
    this.refreshCookie.save(response, tokens.refreshToken);
    return { accessToken: tokens.accessToken };
  }
  @Post('login')
  @Public()
  @UseGuards(LoginThrottleGuard)
  @HttpCode(200)
  async login(
    @Body() dto: LoginDto,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.issue(response, await this.authService.login(dto));
  }
  @Post('refresh')
  @Public()
  @UseGuards(RefreshAuthGuard)
  @HttpCode(200)
  async refresh(
    @Req() req: RefreshRequest,
    @Res({ passthrough: true }) response: Response,
  ) {
    return this.issue(
      response,
      await this.authService.refresh(req.user.id, req.user.refreshToken),
    );
  }
  // No guard: an expired or unknown cookie must still be cleared. Deleting by the hash of an
  // arbitrary value cannot touch anyone else's session.
  @Post('logout')
  @Public()
  @HttpCode(200)
  async logout(
    @Req() req: Request,
    @Res({ passthrough: true }) response: Response,
  ) {
    const refreshToken = this.refreshCookie.read(req);
    if (refreshToken) await this.authService.logout(refreshToken);
    this.refreshCookie.clear(response);
    return { message: 'Logged out successfully' };
  }
  @Post('logout-all')
  @HttpCode(200)
  async logoutAll(
    @CurrentUser() user: AuthUser,
    @Res({ passthrough: true }) response: Response,
  ) {
    const result = await this.authService.logoutAll(user.id);
    this.refreshCookie.clear(response);
    return result;
  }
}
