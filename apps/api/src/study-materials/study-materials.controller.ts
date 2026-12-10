import { Controller, Get, Post, Patch, Delete, Body, Param, Query, UseGuards, Req, HttpException, HttpStatus } from '@nestjs/common';
import * as path from 'path';
import { StudyMaterialService } from './study-materials.service';
import { StorageService } from '../storage/storage.service';
import { CloudflareService } from '../cloudflare/cloudflare.service';
import { JwtAuthGuard } from '../auth/jwt-auth.guard';
import { RolesGuard } from '../common/guards/roles.guard';
import { Roles } from '../common/decorators/roles.decorator';

@Controller('study-materials')
@UseGuards(JwtAuthGuard, RolesGuard)
export class StudyMaterialController {
  constructor(
    private readonly studyMaterialService: StudyMaterialService,
    private readonly storageService: StorageService,
    private readonly cloudflareService: CloudflareService,
  ) {}

  @Get()
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getAll(@Req() req: any) {
    return this.studyMaterialService.getAll(req.user);
  }

  @Get('by-topic/:topicId')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getByTopic(@Param('topicId') topicId: string, @Req() req: any) {
    return this.studyMaterialService.getByTopic(topicId, req.user);
  }

  @Get('unreconciled')
  @Roles('SUPER_ADMIN')
  getUnreconciled(@Req() req: any) {
    return this.studyMaterialService.getUnreconciled(req.user);
  }

  // Pre-signed direct upload URL endpoint MUST be defined BEFORE parameterized route :id
  @Get('upload-url')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  async getUploadUrl(
    @Query('type') type: 'VIDEO' | 'FILE' | 'THUMBNAIL',
    @Query('filename') filename: string,
    @Query('contentType') contentType: string,
    @Req() req: any,
  ) {
    const prefix = type === 'THUMBNAIL' ? 'thumbnails' : 'materials';
    const maxSizeBytes = type === 'VIDEO'
      ? 2 * 1024 * 1024 * 1024 // 2 GB for video uploads
      : (type === 'THUMBNAIL' ? 20 * 1024 * 1024 : 100 * 1024 * 1024); // 100 MB for documents
    return this.storageService.getPresignedUploadUrl(filename, contentType, req.user?.id, { prefix, maxSizeBytes });
  }

  @Get(':id')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  getById(@Param('id') id: string, @Req() req: any) {
    return this.studyMaterialService.getById(id, req.user);
  }

  @Post()
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  create(@Body() data: any, @Req() req: any) {
    return this.studyMaterialService.create({ ...data, uploaderId: req.user.id }, req.user);
  }

  @Patch(':id')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  update(@Param('id') id: string, @Body() data: any, @Req() req: any) {
    return this.studyMaterialService.update(id, data, req.user);
  }

  @Delete(':id')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  async delete(@Param('id') id: string, @Req() req: any) {
    const deleted = await this.studyMaterialService.delete(id, req.user);
    if (deleted) {
      if (deleted.url && !deleted.url.includes('youtube.com')) {
        const stillInUse = await this.studyMaterialService.isStorageUrlInUse(deleted.url, deleted.id);
        if (!stillInUse) {
          try {
            await this.storageService.deleteFile(deleted.url);
          } catch (e: any) {
            console.warn(`[Storage] Failed to delete file object for material ${id}:`, e?.message || e);
          }
        }
      }
      if (deleted.thumbnailUrl) {
        const thumbInUse = await this.studyMaterialService.isStorageUrlInUse(deleted.thumbnailUrl, deleted.id);
        if (!thumbInUse) {
          try {
            await this.storageService.deleteFile(deleted.thumbnailUrl);
          } catch (e: any) {
            console.warn(`[Storage] Failed to delete thumbnail object for material ${id}:`, e?.message || e);
          }
        }
      }
    }
    return deleted;
  }

  @Post(':id/progress')
  @Roles('STUDENT')
  updateProgress(
    @Param('id') id: string,
    @Body() progressData: any,
    @Req() req: any
  ) {
    return this.studyMaterialService.updateProgress(id, req.user.id, progressData, req.user);
  }

  @Get(':id/play-url')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER', 'STUDENT', 'PUBLIC_LEARNER')
  async getPlayUrl(@Param('id') id: string, @Req() req: any) {
    const material = await this.studyMaterialService.getById(id, req.user);
    if (!material) {
      throw new HttpException('Material not found', HttpStatus.NOT_FOUND);
    }
    
    // If it's a YouTube link, just return the url as is
    if (material.url && material.url.includes('youtube.com')) {
      return { playUrl: material.url };
    }
    
    if (!material.url) {
      throw new HttpException('Invalid video URL', HttpStatus.BAD_REQUEST);
    }

    const result = await this.storageService.getPresignedDownloadUrl(material.url, 7200);
    return { playUrl: result.downloadUrl };
  }

  @Get(':id/download-url')
  @Roles('SUPER_ADMIN', 'CENTRE_ADMIN', 'TEACHER')
  async getDownloadUrl(@Param('id') id: string, @Req() req: any) {
    const material = await this.studyMaterialService.getById(id, req.user);
    if (!material) {
      throw new HttpException('Material not found', HttpStatus.NOT_FOUND);
    }

    if (!material.url) {
      throw new HttpException('Invalid video URL', HttpStatus.BAD_REQUEST);
    }

    if (material.url.includes('youtube.com') || material.url.includes('youtu.be')) {
      throw new HttpException('External YouTube links cannot be downloaded directly', HttpStatus.BAD_REQUEST);
    }

    const safeTitle = (material.title || 'study-video')
      .replace(/[^a-zA-Z0-9._-]+/g, '-')
      .replace(/^-|-$/g, '') || 'study-video';
    const ext = path.extname(material.url.split('?')[0]) || '.mp4';
    const fileName = `${safeTitle}${ext}`;

    try {
      const result = await this.storageService.getPresignedDownloadUrl(material.url, 7200, {
        download: true,
        filename: fileName,
      });
      return { downloadUrl: result.downloadUrl, fileName };
    } catch {
      return { downloadUrl: material.url, fileName };
    }
  }
}

