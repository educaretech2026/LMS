import { Test, TestingModule } from '@nestjs/testing';
import { LiveClassService } from './live-class.service';
import { PrismaService } from '../database/prisma.service';
import { RedisService } from '../redis/redis.service';
import { StorageService } from '../storage/storage.service';
import { BadRequestException, NotFoundException } from '@nestjs/common';

describe('LiveClassService - Persistent Chat & Bi-directional Delivery Sync', () => {
  let service: LiveClassService;
  let prisma: any;
  let mockRedis: any;
  let mockStorage: any;

  const mockLiveClass = {
    id: 'uuid-class-1234',
    title: 'Advanced Mathematics',
    subject: 'Math',
    teacherName: 'Dr. Euler',
    teacherId: 'teacher-1',
    scheduledAt: new Date(Date.now() + 10 * 60 * 1000),
    duration: 60,
    roomId: 'room_slug_math_1234',
    status: 'LIVE',
    isPublic: true,
  };

  beforeEach(async () => {
    prisma = {
      liveClass: {
        findUnique: jest.fn(),
        findFirst: jest.fn(),
        findMany: jest.fn(),
        create: jest.fn(),
        update: jest.fn(),
      },
      liveClassMessage: {
        findMany: jest.fn(),
        create: jest.fn(),
      },
      liveClassFile: {
        findMany: jest.fn(),
        create: jest.fn(),
      },
      studentProfile: {
        findUnique: jest.fn(),
      },
    };

    mockRedis = {
      get: jest.fn(),
      set: jest.fn(),
      del: jest.fn(),
      sadd: jest.fn(),
      srem: jest.fn(),
      smembers: jest.fn().mockResolvedValue([]),
    };

    mockStorage = {
      getPresignedUploadUrl: jest.fn(),
      uploadBuffer: jest.fn(),
    };

    const module: TestingModule = await Test.createTestingModule({
      providers: [
        LiveClassService,
        { provide: PrismaService, useValue: prisma },
        { provide: RedisService, useValue: mockRedis },
        { provide: StorageService, useValue: mockStorage },
      ],
    }).compile();

    service = module.get<LiveClassService>(LiveClassService);
  });

  describe('getChatMessages', () => {
    it('resolves canonical UUID when queried by roomId slug and returns formatted messages', async () => {
      // safeFindUnique queries findFirst when id is a room slug
      prisma.liveClass.findFirst.mockResolvedValue(mockLiveClass);
      prisma.liveClassMessage.findMany.mockResolvedValue([
        {
          id: 'msg-1',
          senderId: 'teacher-1',
          senderName: 'Dr. Euler',
          senderRole: 'TEACHER',
          content: 'Welcome everyone to the class!',
          createdAt: new Date('2026-11-18T10:00:00Z'),
        },
      ]);

      const messages = await service.getChatMessages('room_slug_math_1234');

      expect(prisma.liveClassMessage.findMany).toHaveBeenCalledWith({
        where: { liveClassId: mockLiveClass.id },
        orderBy: { createdAt: 'asc' },
        take: 200,
      });

      expect(messages).toEqual([
        {
          id: 'msg-1',
          senderId: 'teacher-1',
          senderName: 'Dr. Euler',
          senderRole: 'TEACHER',
          message: 'Welcome everyone to the class!',
          createdAt: new Date('2026-11-18T10:00:00Z'),
        },
      ]);
    });

    it('throws NotFoundException if live class does not exist', async () => {
      prisma.liveClass.findFirst.mockResolvedValue(null);
      prisma.liveClass.findUnique.mockResolvedValue(null);

      await expect(service.getChatMessages('non-existent-room')).rejects.toThrow(
        NotFoundException,
      );
    });
  });

  describe('saveChatMessage', () => {
    it('saves chat message using canonical UUID even if roomId slug is passed as classId', async () => {
      prisma.liveClass.findFirst.mockResolvedValue(mockLiveClass);
      prisma.liveClassMessage.create.mockResolvedValue({
        id: 'msg-new-1',
        liveClassId: mockLiveClass.id,
        senderId: 'student-99',
        senderName: 'Alice Smith',
        senderRole: 'STUDENT',
        content: 'I have a question about problem 3.',
        createdAt: new Date(),
      });

      const res = await service.saveChatMessage(
        'room_slug_math_1234',
        'I have a question about problem 3.',
        { id: 'student-99', firstName: 'Alice', lastName: 'Smith', role: 'STUDENT' },
      );

      expect(prisma.liveClassMessage.create).toHaveBeenCalledWith({
        data: {
          liveClassId: mockLiveClass.id,
          senderId: 'student-99',
          senderName: 'Alice Smith',
          senderRole: 'STUDENT',
          content: 'I have a question about problem 3.',
        },
      });

      expect(res.id).toBe('msg-new-1');
      expect(res.senderName).toBe('Alice Smith');
      expect(res.message).toBe('I have a question about problem 3.');
    });

    it('supports public attendee metadata when user object is undefined', async () => {
      prisma.liveClass.findFirst.mockResolvedValue(mockLiveClass);
      prisma.liveClassMessage.create.mockImplementation(({ data }: any) => ({
        id: 'msg-guest-1',
        ...data,
        createdAt: new Date(),
      }));

      const res = await service.saveChatMessage(
        'room_slug_math_1234',
        'Hello from public webinar attendee',
        undefined,
        {
          senderName: 'Guest John',
          senderRole: 'PUBLIC_LEARNER',
          senderId: 'guest_12345',
        },
      );

      expect(prisma.liveClassMessage.create).toHaveBeenCalledWith({
        data: {
          liveClassId: mockLiveClass.id,
          senderId: 'guest_12345',
          senderName: 'Guest John',
          senderRole: 'PUBLIC_LEARNER',
          content: 'Hello from public webinar attendee',
        },
      });

      expect(res.senderName).toBe('Guest John');
      expect(res.senderRole).toBe('PUBLIC_LEARNER');
    });

    it('rejects empty message content with BadRequestException', async () => {
      prisma.liveClass.findFirst.mockResolvedValue(mockLiveClass);

      await expect(
        service.saveChatMessage('room_slug_math_1234', '   ', undefined),
      ).rejects.toThrow(BadRequestException);
    });
  });

  describe('getClassFiles & saveClassFile', () => {
    it('queries files using canonical UUID when room slug is provided', async () => {
      prisma.liveClass.findFirst.mockResolvedValue(mockLiveClass);
      prisma.liveClassFile.findMany.mockResolvedValue([
        {
          id: 'file-1',
          fileName: 'CalculusNotes.pdf',
          fileUrl: 'https://cdn.example.com/notes.pdf',
          fileSize: 1024,
          mimeType: 'application/pdf',
          createdAt: new Date(),
        },
      ]);

      const files = await service.getClassFiles('room_slug_math_1234');

      expect(prisma.liveClassFile.findMany).toHaveBeenCalledWith({
        where: { liveClassId: mockLiveClass.id },
        orderBy: { createdAt: 'desc' },
        take: 100,
      });

      expect(files).toHaveLength(1);
      expect(files[0].name).toBe('CalculusNotes.pdf');
    });

    it('saves files linked to canonical UUID', async () => {
      prisma.liveClass.findFirst.mockResolvedValue(mockLiveClass);
      prisma.liveClassFile.create.mockResolvedValue({
        id: 'file-2',
        liveClassId: mockLiveClass.id,
        fileName: 'Homework1.pdf',
        fileUrl: 'https://cdn.example.com/hw1.pdf',
      });

      await service.saveClassFile(
        'room_slug_math_1234',
        { fileName: 'Homework1.pdf', fileUrl: 'https://cdn.example.com/hw1.pdf' },
        { id: 'teacher-1' },
      );

      expect(prisma.liveClassFile.create).toHaveBeenCalledWith(
        expect.objectContaining({
          data: expect.objectContaining({
            liveClassId: mockLiveClass.id,
            uploaderId: 'teacher-1',
            fileName: 'Homework1.pdf',
          }),
        }),
      );
    });
  });
});
