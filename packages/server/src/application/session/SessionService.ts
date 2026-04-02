import crypto from 'crypto';
import { extractChannels } from '../../infrastructure/blue/ChannelExtractor.js';
import { blue, documentProcessor } from '../../infrastructure/blue/BlueContext.js';
import { serializeNode } from '../../infrastructure/blue/DocumentStateSerializer.js';
import type { SessionRepository } from '../../domain/session/SessionRepository.js';
import type { TimelineRepository } from '../../domain/timeline/TimelineRepository.js';
import type { DocumentSession } from '../../domain/session/DocumentSession.js';
import type { ProcessingLog } from '../../domain/session/ProcessingLog.js';

export interface StartSessionResult {
  documentGroupId: string;
  sessions: DocumentSession[];
}

export class SessionService {
  constructor(
    private sessionRepo: SessionRepository,
    private timelineRepo: TimelineRepository,
  ) {}

  async startSessions(documentYaml: string): Promise<StartSessionResult> {
    // 1. Extract channels from document
    const channels = extractChannels(documentYaml);
    if (channels.length === 0) {
      throw new Error('Document contains no MyOS Timeline Channel definitions');
    }

    // 2. Verify all referenced timelines exist
    const timelineMap = new Map<string, { ownerId: string }>();
    for (const channel of channels) {
      const timeline = await this.timelineRepo.findById(channel.timelineId);
      if (!timeline) {
        throw new Error(
          `Timeline "${channel.timelineId}" referenced in channel "${channel.channelName}" not found`,
        );
      }
      timelineMap.set(channel.timelineId, { ownerId: timeline.ownerId });
    }

    // 3. Initialize the Blue Document — epoch 0
    const documentNode = blue.yamlToNode(documentYaml);
    const { document: initializedDoc, triggeredEvents } =
      await documentProcessor.initializeDocument(documentNode);
    const initialState = serializeNode(initializedDoc);
    const originalState = serializeNode(documentNode);

    // 4. Generate a stable documentGroupId from document content (SHA-256 prefix)
    const documentGroupId = crypto
      .createHash('sha256')
      .update(documentYaml)
      .digest('hex')
      .slice(0, 32);

    // 5. Register all timelines for this document group (idempotent)
    await this.sessionRepo.createDocumentGroupTimelines(
      documentGroupId,
      channels.map((c) => ({ timelineId: c.timelineId, channelName: c.channelName })),
    );

    // 6. Create one session per channel, log epoch 0 for each
    const sessions: DocumentSession[] = [];
    for (const channel of channels) {
      const { ownerId } = timelineMap.get(channel.timelineId)!;

      const session = await this.sessionRepo.create({
        documentGroupId,
        channelName: channel.channelName,
        timelineId: channel.timelineId,
        ownerId,
        sourceDocument: documentYaml,
        currentState: initialState,
        currentEpoch: 0,
        processedEpochs: {},
        lockVersion: 0,
        status: 'initialized',
        errorMessage: null,
      });

      // Epoch 0: initialization log entry (no timeline entry processed)
      await this.sessionRepo.appendProcessingLog({
        sessionId: session.id,
        epoch: 0,
        entryId: null,
        stateBefore: originalState,
        stateAfter: initialState,
        triggeredEvents: triggeredEvents.map((e) => serializeNode(e)),
      });

      sessions.push(session);
    }

    return { documentGroupId, sessions };
  }

  async getSession(id: string): Promise<DocumentSession | null> {
    return this.sessionRepo.findById(id);
  }

  async getSessionsByGroup(documentGroupId: string): Promise<DocumentSession[]> {
    return this.sessionRepo.findByDocumentGroupId(documentGroupId);
  }

  async getSessionsByTimeline(timelineId: string): Promise<DocumentSession[]> {
    return this.sessionRepo.findByTimelineId(timelineId);
  }

  async getSessionWithHistory(
    id: string,
  ): Promise<(DocumentSession & { processingLog: ProcessingLog[] }) | null> {
    const session = await this.sessionRepo.findById(id);
    if (!session) return null;
    const processingLog = await this.sessionRepo.getProcessingLog(id);
    return { ...session, processingLog };
  }
}
