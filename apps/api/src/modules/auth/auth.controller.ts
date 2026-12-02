import {
  AuthMeResponse,
  AuthSessionsListResponse,
  AuthStatusResponse,
  AuthTokenResponse,
  ChangePasswordRequestSchema,
  ChangePasswordResponse,
  CreateUserRequestSchema,
  LoginRequestSchema,
  LogoutRequestSchema,
  LogoutResponse,
  RefreshTokenRequestSchema,
  SetupAdminRequestSchema,
  UpdateUserRequestSchema,
  UserProfile,
  UsersListResponse,
} from '@adpilot/shared';
import {
  Body,
  Controller,
  Delete,
  Get,
  HttpCode,
  HttpStatus,
  Param,
  Patch,
  Post,
  Req,
} from '@nestjs/common';
import {
  ApiBearerAuth,
  ApiCreatedResponse,
  ApiOkResponse,
  ApiOperation,
  ApiTags,
} from '@nestjs/swagger';
import { Request } from 'express';
import { z } from 'zod';
import { AuthContext } from '../../common/auth/auth.types';
import { CurrentUser } from '../../common/auth/current-user.decorator';
import { Public } from '../../common/auth/public.decorator';
import { Roles } from '../../common/auth/roles.decorator';
import { ReqContext, RequestContext } from '../../common/request-id/request-context.decorator';
import { AuthService, RequestClientMeta } from './auth.service';

const UuidParamSchema = z.string().uuid();

function extractClientMeta(req: Request): RequestClientMeta {
  const userAgent = req.header('user-agent') ?? null;
  const forwarded = req.header('x-forwarded-for');
  const firstForwarded = forwarded ? forwarded.split(',')[0]?.trim() : undefined;
  const ipAddress = firstForwarded || req.ip || null;
  return { userAgent, ipAddress };
}

@ApiTags('Auth')
@Controller('auth')
export class AuthController {
  constructor(private readonly authService: AuthService) {}

  @Public()
  @Get('status')
  @ApiOperation({ summary: 'Check whether an initial Admin account has been initialized' })
  @ApiOkResponse({ description: 'Auth initialization status and supported roles.' })
  async status(): Promise<AuthStatusResponse> {
    return this.authService.getStatus();
  }

  @Public()
  @Post('setup')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({
    summary:
      'One-time initial Admin bootstrap (requires Authorization: Bearer <API_TOKEN> and 0 existing users)',
  })
  @ApiCreatedResponse({ description: 'Initial Admin created and JWT/refresh tokens issued.' })
  async setup(
    @Body() body: unknown,
    @Req() req: Request,
    @ReqContext() ctx: RequestContext,
  ): Promise<AuthTokenResponse> {
    const parsed = SetupAdminRequestSchema.parse(body);
    return this.authService.setupInitialAdmin(
      parsed,
      req.header('authorization'),
      ctx,
      extractClientMeta(req),
    );
  }

  @Public()
  @Post('login')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Authenticate with email + password and obtain JWT access & refresh tokens' })
  @ApiOkResponse({ description: 'JWT access token, opaque refresh token, and user profile.' })
  async login(
    @Body() body: unknown,
    @Req() req: Request,
    @ReqContext() ctx: RequestContext,
  ): Promise<AuthTokenResponse> {
    const parsed = LoginRequestSchema.parse(body);
    return this.authService.login(parsed, ctx, extractClientMeta(req));
  }

  @Public()
  @Post('refresh')
  @HttpCode(HttpStatus.OK)
  @ApiOperation({ summary: 'Rotate refresh token and obtain a new JWT access & refresh token pair' })
  @ApiOkResponse({ description: 'New access & refresh token pair.' })
  async refresh(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<AuthTokenResponse> {
    const parsed = RefreshTokenRequestSchema.parse(body);
    return this.authService.refresh(parsed, ctx);
  }

  @Post('logout')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke the current session, supplied refresh token, or all user sessions' })
  @ApiOkResponse({ description: 'Revoked session count.' })
  async logout(
    @Body() body: unknown,
    @CurrentUser() auth: AuthContext,
    @ReqContext() ctx: RequestContext,
  ): Promise<LogoutResponse> {
    const parsed = LogoutRequestSchema.parse(body ?? {});
    return this.authService.logout(parsed, auth, ctx);
  }

  @Get('me')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Inspect the currently authenticated identity and role' })
  @ApiOkResponse({ description: 'Authenticated actor profile.' })
  async me(
    @CurrentUser() auth: AuthContext,
    @ReqContext() ctx: RequestContext,
  ): Promise<AuthMeResponse> {
    return this.authService.me(auth, ctx);
  }

  @Get('sessions')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List active and historical sessions for the current user' })
  @ApiOkResponse({ description: 'User sessions list.' })
  async listSessions(@CurrentUser() auth: AuthContext): Promise<AuthSessionsListResponse> {
    return this.authService.listSessions(auth);
  }

  @Delete('sessions/:sessionId')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Revoke a specific session owned by the current user' })
  @ApiOkResponse({ description: 'Session revoked.' })
  async revokeSession(
    @Param('sessionId') sessionId: string,
    @CurrentUser() auth: AuthContext,
    @ReqContext() ctx: RequestContext,
  ): Promise<LogoutResponse> {
    const parsedSessionId = UuidParamSchema.parse(sessionId);
    return this.authService.revokeSession(parsedSessionId, auth, ctx);
  }

  @Post('change-password')
  @HttpCode(HttpStatus.OK)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Verify current password, set a new password, and revoke other sessions' })
  @ApiOkResponse({ description: 'Password updated.' })
  async changePassword(
    @Body() body: unknown,
    @CurrentUser() auth: AuthContext,
    @ReqContext() ctx: RequestContext,
  ): Promise<ChangePasswordResponse> {
    const parsed = ChangePasswordRequestSchema.parse(body);
    return this.authService.changePassword(parsed, auth, ctx);
  }

  @Get('users')
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'List all admin user accounts (ADMIN role required)' })
  @ApiOkResponse({ description: 'Users list (password hashes strictly omitted).' })
  async listUsers(): Promise<UsersListResponse> {
    return this.authService.listUsers();
  }

  @Post('users')
  @Roles('ADMIN')
  @HttpCode(HttpStatus.CREATED)
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Create a new ADMIN user account (ADMIN role required)' })
  @ApiCreatedResponse({ description: 'Admin user created.' })
  async createUser(
    @Body() body: unknown,
    @ReqContext() ctx: RequestContext,
  ): Promise<UserProfile> {
    const parsed = CreateUserRequestSchema.parse(body);
    return this.authService.createUser(parsed, ctx);
  }

  @Patch('users/:id')
  @Roles('ADMIN')
  @ApiBearerAuth()
  @ApiOperation({ summary: 'Update user name, active status, or role (ADMIN role required)' })
  @ApiOkResponse({ description: 'User updated.' })
  async updateUser(
    @Param('id') id: string,
    @Body() body: unknown,
    @CurrentUser() auth: AuthContext,
    @ReqContext() ctx: RequestContext,
  ): Promise<UserProfile> {
    const parsedId = UuidParamSchema.parse(id);
    const parsed = UpdateUserRequestSchema.parse(body);
    return this.authService.updateUser(parsedId, parsed, auth, ctx);
  }
}
