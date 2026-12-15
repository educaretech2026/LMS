import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Req } from '@nestjs/common';
import { LiveClassService } from './live-class.service';
import { GoogleMeetService } from './google-meet.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';
import { Public } from '../common/decorators/public.decorator';
import { Permissions } from '../common/decorators/permissions.decorator';
import { Throttle } from '@nestjs/throttler';
import { StrictThrottlerGuard } from '../common/guards/strict-throttler.guard';

@Controller('live-class')
@UseGuards(JwtAuthGuard, RolesGuard)
@Permissions('LIVE_CLASSES')
export class LiveClassController {
  constructor(
    private readonly liveClassService: LiveClassService,
    private readonly googleMeetService: GoogleMeetService,
  ) {}

  @Get()
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getAll(@Req() req: any): Promise<any> {
    return this.liveClassService.getAll(req.user);
  }

  @Get('stats')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getStats(@Req() req: any) {
    return this.liveClassService.getStats(req.user);
  }

  @Get('staff-meetings')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  getStaffMeetings(@Req() req: any): Promise<any> {
    return this.liveClassService.getStaffMeetings(req.user);
  }

  @Post('staff-meetings')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  createStaffMeeting(@Body() data: any, @Req() req: any): Promise<any> {
    return this.liveClassService.createStaffMeeting(data, req.user);
  }

  @Get('schedules')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  getSchedules(@Req() req: any): Promise<any> {
    return this.liveClassService.getSchedules(req.user);
  }

  @Post('schedules')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  createSchedule(@Body() data: any, @Req() req: any): Promise<any> {
    return this.liveClassService.createSchedule(data, req.user);
  }

  @Delete('schedules/:id')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  deleteSchedule(@Param('id') id: string): Promise<any> {
    return this.liveClassService.deleteSchedule(id);
  }

  @Post('schedules/:id/launch')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  launchSchedule(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.launchSchedule(id, req.user);
  }

  // LiveKit Token Endpoint: generates a signed JWT room token for in-app classroom
  @Get('token')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getToken(
    @Query('classId') classId: string,
    @Query('roomId') roomId: string,
    @Query('identity') identity: string,
    @Query('name') name: string,
    @Query('role') role: string,
    @Req() req: any,
  ) {
    const classIdentifier = classId || roomId;
    return this.liveClassService.generateLiveKitToken(classIdentifier, req.user, role, identity, name);
  }

  // LiveKit Token Endpoint alias supporting /live-class/:id/token
  @Get(':id/token')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getTokenById(
    @Param('id') id: string,
    @Query('identity') identity: string,
    @Query('name') name: string,
    @Query('role') role: string,
    @Req() req: any,
  ) {
    return this.liveClassService.generateLiveKitToken(id, req.user, role, identity, name);
  }

  // Public Endpoint: Retrieve all active and upcoming public webinars
  @Public()
  @Get('public')
  getPublicClasses() {
    return this.liveClassService.getPublicClasses();
  }

  // Public Endpoint: Retrieve public webinar/class info (no auth required)
  @Public()
  @Get('public/:id')
  getPublicClass(@Param('id') id: string) {
    return this.liveClassService.getPublicClass(id);
  }

  // Public Endpoint: Generate LiveKit token for registered attendees of a public webinar
  // Strictly requires registrationToken. Email-only auth is forbidden.
  @Public()
  @UseGuards(StrictThrottlerGuard)
  @Throttle({ default: { limit: 15, ttl: 60000 } })
  @Get('public/:id/token')
  getPublicToken(
    @Param('id') id: string,
    @Query('registrationToken') registrationToken: string,
    @Query('name') name: string,
  ) {
    return this.liveClassService.generatePublicLiveKitToken(id, registrationToken, undefined, name);
  }

  // Public Endpoint: Submit registration form & retrieve session access credential
  @Public()
  @UseGuards(StrictThrottlerGuard)
  @Throttle({ default: { limit: 10, ttl: 60000 } })
  @Post('public/:id/register')
  registerAttendee(
    @Param('id') id: string,
    @Body()
    body: {
      name: string;
      parentName: string;
      email: string;
      phone: string;
      courseOrClass: string;
      organization: string;
      honeypot?: string;
    },
  ) {
    return this.liveClassService.registerAttendee(id, body);
  }

  // Public Endpoint: Raised Hands Sync for Webinars
  @Public()
  @Get('public/:id/raised-hands')
  getPublicRaisedHands(@Param('id') id: string) {
    return this.liveClassService.getRaisedHands(id);
  }

  @Public()
  @Post('public/:id/hand-raise')
  togglePublicHandRaise(
    @Param('id') id: string,
    @Body() body: { identity: string; name: string; raised: boolean },
  ) {
    return this.liveClassService.toggleHandRaise(id, body);
  }

  @Public()
  @Post('public/:id/lower-all-hands')
  lowerAllPublicHands(@Param('id') id: string) {
    return this.liveClassService.lowerAllHands(id);
  }

  // Live Class Raised Hands Fallback Sync (Authenticated & Public Fallback)
  @Public()
  @Get(':id/raised-hands')
  getRaisedHands(@Param('id') id: string) {
    return this.liveClassService.getRaisedHands(id);
  }

  @Public()
  @Post(':id/hand-raise')
  toggleHandRaise(
    @Param('id') id: string,
    @Body() body: { identity: string; name: string; raised: boolean },
  ) {
    return this.liveClassService.toggleHandRaise(id, body);
  }

  @Public()
  @Post(':id/lower-all-hands')
  lowerAllHands(@Param('id') id: string) {
    return this.liveClassService.lowerAllHands(id);
  }

  // Admin / Teacher: View all registered attendees for a live class
  @Get(':id/registrations')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  getRegistrations(@Param('id') id: string, @Req() req: any) {
    return this.liveClassService.getRegistrations(id, req.user);
  }

  // Server-Side Moderation: Mute Student, Unmute Student, Mute All, Remove Participant, Allow Mic
  @Post(':id/moderate')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  moderate(
    @Param('id') id: string,
    @Body() body: {
      action: 'MUTE_STUDENT' | 'UNMUTE_STUDENT' | 'MUTE_ALL' | 'REMOVE_PARTICIPANT' | 'ALLOW_MIC';
      targetIdentity?: string;
      trackSid?: string;
      muted?: boolean;
    },
    @Req() req: any,
  ) {
    const action = body.action === 'ALLOW_MIC'
      ? (body.muted === false ? 'UNMUTE_STUDENT' : 'MUTE_STUDENT')
      : body.action;

    return this.liveClassService.moderateParticipant(
      id,
      action as any,
      body.targetIdentity,
      body.trackSid,
      body.muted ?? true,
      req.user,
    );
  }

  // Public Endpoint: Persistent Classroom Chat Sync (Webinars & Public Learners)
  @Public()
  @Get('public/:id/messages')
  getPublicChatMessages(@Param('id') id: string, @Req() req: any) {
    return this.liveClassService.getChatMessages(id, req?.user);
  }

  @Public()
  @Post('public/:id/messages')
  savePublicChatMessage(
    @Param('id') id: string,
    @Body() body: any,
    @Req() req: any,
  ) {
    const content = body?.message || body?.content || (typeof body === 'string' ? body : '');
    return this.liveClassService.saveChatMessage(id, content, req?.user, {
      senderName: body?.senderName || body?.sender,
      senderRole: body?.senderRole || body?.role,
      senderId: body?.senderId,
    });
  }

  // Persistent Classroom Chat (Authenticated & Public Fallback)
  @Public()
  @Get(':id/messages')
  getChatMessages(@Param('id') id: string, @Req() req: any) {
    return this.liveClassService.getChatMessages(id, req?.user);
  }

  @Public()
  @Post(':id/messages')
  saveChatMessage(
    @Param('id') id: string,
    @Body() body: any,
    @Req() req: any,
  ) {
    const content = body?.message || body?.content || (typeof body === 'string' ? body : '');
    return this.liveClassService.saveChatMessage(id, content, req?.user, {
      senderName: body?.senderName || body?.sender,
      senderRole: body?.senderRole || body?.role,
      senderId: body?.senderId,
    });
  }

  // Public Endpoint: Persistent Classroom Files Sync
  @Public()
  @Get('public/:id/files')
  getPublicClassFiles(@Param('id') id: string, @Req() req: any) {
    return this.liveClassService.getClassFiles(id, req?.user);
  }

  // Persistent Classroom Files
  @Public()
  @Get(':id/files')
  getClassFiles(@Param('id') id: string, @Req() req: any) {
    return this.liveClassService.getClassFiles(id, req?.user);
  }

  @Post(':id/files')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  saveClassFile(
    @Param('id') id: string,
    @Body() fileData: { fileName: string; fileUrl: string; fileSize?: number; mimeType?: string },
    @Req() req: any,
  ) {
    return this.liveClassService.saveClassFile(id, fileData, req.user);
  }

  @Post(':id/upload')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  uploadClassFile(
    @Param('id') id: string,
    @Body() fileData: { fileName: string; fileType?: string; fileSize?: number; dataUrl: string },
    @Req() req: any,
  ) {
    return this.liveClassService.uploadClassFile(id, fileData, req.user);
  }

  @Delete(':id/files/:fileId')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  deleteClassFile(
    @Param('id') id: string,
    @Param('fileId') fileId: string,
    @Req() req: any,
  ) {
    return this.liveClassService.deleteClassFile(id, fileId, req.user);
  }

  // Persistent Whiteboard Snapshot
  @Get(':id/whiteboard-snapshot')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getWhiteboardSnapshot(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.getWhiteboardSnapshot(id, req.user);
  }

  @Post(':id/whiteboard-snapshot')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  saveWhiteboardSnapshot(
    @Param('id') id: string,
    @Body() body: any,
    @Req() req: any,
  ): Promise<any> {
    const snapshot = body?.snapshot !== undefined ? body.snapshot : body;
    return this.liveClassService.saveWhiteboardSnapshot(id, snapshot, req.user);
  }

  // Centralized Recording (Local Browser Fallbacks)
  @Post(':id/recording/start')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  startRecording(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.startRecording(id, req.user);
  }

  @Post(':id/recording/stop')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  stopRecording(
    @Param('id') id: string,
    @Body('recordingUrl') recordingUrl: string,
    @Req() req: any,
  ): Promise<any> {
    return this.liveClassService.stopRecording(id, recordingUrl, req.user);
  }

  @Post(':id/recording/save')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'ADMIN')
  saveRecording(
    @Param('id') id: string,
    @Body() body: { recordingUrl: string; duration?: number; fileSize?: number; isReleased?: boolean; batchIds?: string[] },
    @Req() req: any,
  ): Promise<any> {
    return this.liveClassService.saveRecording(id, body, req.user);
  }

  @Patch(':id/recording/release')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'ADMIN')
  releaseRecording(
    @Param('id') id: string,
    @Body('isReleased') isReleased: boolean,
    @Req() req: any,
  ): Promise<any> {
    return this.liveClassService.releaseRecording(id, isReleased ?? true, req.user);
  }

  // LiveKit Server-Side Egress Recording
  @Post(':id/recording/server/start')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  startServerRecording(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.startServerRecording(id, req.user);
  }

  @Post(':id/recording/server/stop')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  stopServerRecording(
    @Param('id') id: string,
    @Body('egressId') egressId: string,
    @Req() req: any,
  ): Promise<any> {
    return this.liveClassService.stopServerRecording(id, req.user, egressId);
  }

  @Get(':id/recordings')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT')
  getRecordingsForClass(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.getRecordingsForClass(id, req.user);
  }

  // LiveKit Webhook Receiver for Egress & Room Status Events
  @Public()
  @Post('webhook/livekit')
  handleLiveKitWebhook(@Req() req: any): Promise<any> {
    const rawBody = req.rawBody ? req.rawBody.toString('utf8') : JSON.stringify(req.body);
    const authHeader = req.headers['authorization'] || '';
    return this.liveClassService.handleLiveKitWebhook(rawBody, authHeader);
  }

  @Get(':id/recording/download-url')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  getRecordingDownloadUrl(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.getRecordingDownloadUrl(id, req.user);
  }

  @Get(':id/recording')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT')
  getRecording(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.getRecording(id, req.user);
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getById(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.getById(id, req.user);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  async create(@Body() data: any, @Req() req: any): Promise<any> {
    const rawPlatform = (data.platform || data.meetingType || data.deliveryProvider || '').toUpperCase();
    let deliveryProvider: 'LIVEKIT' | 'GOOGLE_MEET' | 'ZOOM' | 'JITSI' = 'LIVEKIT';

    if (rawPlatform === 'GOOGLE_MEET') {
      deliveryProvider = 'GOOGLE_MEET';
      if (!data.zoomLink) {
        try {
          data.zoomLink = await this.googleMeetService.createMeetLink(
            data.title,
            data.subject,
            new Date(data.scheduledAt),
            data.duration || 60
          );
          data.externalMeetingUrl = data.zoomLink;
        } catch (e: any) {
          // If Google Calendar API fails or is unconfigured, fallback cleanly to internal LiveKit room
          const generatedRoomId = `edumeet-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
          data.zoomLink = generatedRoomId;
          deliveryProvider = 'LIVEKIT';
        }
      } else {
        data.externalMeetingUrl = data.zoomLink;
      }
    } else if (rawPlatform === 'ZOOM') {
      deliveryProvider = 'ZOOM';
      data.externalMeetingUrl = data.zoomLink;
    } else if (rawPlatform === 'JITSI') {
      deliveryProvider = 'JITSI';
      data.externalMeetingUrl = data.zoomLink;
    } else {
      // Default to Native LiveKit (Edu-Meet)
      deliveryProvider = 'LIVEKIT';
      if (!data.zoomLink) {
        data.zoomLink = `edumeet-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
      }
    }
    data.deliveryProvider = deliveryProvider;
    return this.liveClassService.create(data, req.user);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  update(
    @Param('id') id: string,
    @Body() data: any,
    @Req() req: any
  ): Promise<any> {
    return this.liveClassService.update(id, data, req.user);
  }

  @Patch(':id/status')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  updateStatus(
    @Param('id') id: string,
    @Body('status') status: 'SCHEDULED' | 'LIVE' | 'ENDED',
    @Req() req: any
  ): Promise<any> {
    return this.liveClassService.updateStatus(id, status, req.user);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN')
  delete(@Param('id') id: string, @Req() req: any): Promise<any> {
    return this.liveClassService.delete(id, req.user);
  }
}
