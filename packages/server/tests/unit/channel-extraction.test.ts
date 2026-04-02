/**
 * Unit tests — ChannelExtractor
 *
 * Verifies that extractChannels correctly identifies MyOS Timeline Channel
 * contracts in Blue Document YAML and rejects malformed input.
 */
import { describe, it, expect } from 'vitest';
import { extractChannels } from '../../src/infrastructure/blue/ChannelExtractor.js';

describe('extractChannels', () => {
  it('extracts a single channel', () => {
    const yaml = `
type: MyOS/Document Session Bootstrap
contracts:
  ownerChannel:
    type: MyOS/MyOS Timeline Channel
    timelineId: "11111111-1111-1111-1111-111111111111"
`;
    const channels = extractChannels(yaml);
    expect(channels).toHaveLength(1);
    expect(channels[0]).toEqual({
      channelName: 'ownerChannel',
      timelineId: '11111111-1111-1111-1111-111111111111',
    });
  });

  it('extracts multiple channels from the same document', () => {
    const yaml = `
type: MyOS/Document Session Bootstrap
contracts:
  channelA:
    type: MyOS/MyOS Timeline Channel
    timelineId: "aaaaaaaa-0000-0000-0000-000000000000"
  channelB:
    type: MyOS/MyOS Timeline Channel
    timelineId: "bbbbbbbb-0000-0000-0000-000000000000"
`;
    const channels = extractChannels(yaml);
    expect(channels).toHaveLength(2);

    const names = channels.map((c) => c.channelName);
    expect(names).toContain('channelA');
    expect(names).toContain('channelB');

    const byName = Object.fromEntries(channels.map((c) => [c.channelName, c]));
    expect(byName.channelA.timelineId).toBe('aaaaaaaa-0000-0000-0000-000000000000');
    expect(byName.channelB.timelineId).toBe('bbbbbbbb-0000-0000-0000-000000000000');
  });

  it('returns empty array when document has no contracts', () => {
    const yaml = `type: MyOS/Document Session Bootstrap\n`;
    expect(extractChannels(yaml)).toEqual([]);
  });

  it('ignores contracts that are not MyOS Timeline Channel', () => {
    const yaml = `
type: MyOS/Document Session Bootstrap
contracts:
  ownerChannel:
    type: MyOS/MyOS Timeline Channel
    timelineId: "11111111-1111-1111-1111-111111111111"
  agentChannel:
    type: MyOS/MyOS Agent Channel
    agentId: "some-agent"
`;
    const channels = extractChannels(yaml);
    expect(channels).toHaveLength(1);
    expect(channels[0].channelName).toBe('ownerChannel');
  });

  it('throws when a timeline channel is missing timelineId', () => {
    const yaml = `
type: MyOS/Document Session Bootstrap
contracts:
  ownerChannel:
    type: MyOS/MyOS Timeline Channel
`;
    expect(() => extractChannels(yaml)).toThrow(
      'Channel "ownerChannel" is missing required timelineId',
    );
  });
});
