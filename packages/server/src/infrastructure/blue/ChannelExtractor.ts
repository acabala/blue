import { blue } from './BlueContext.js';

export interface ExtractedChannel {
  channelName: string;
  timelineId: string;
}

// blueId for 'MyOS/MyOS Timeline Channel' type (from @blue-repository/types)
const TIMELINE_CHANNEL_BLUE_ID = 'HCF8mXnX3dFjQ8osjxb4Wzm2Nm1DoXnTYuA5sPnV7NTs';

/**
 * Parses a Blue Document YAML string and extracts all MyOS Timeline Channel
 * definitions from the `contracts` field.
 *
 * A channel looks like:
 *   contracts:
 *     ownerChannel:
 *       type: MyOS/MyOS Timeline Channel
 *       timelineId: "some-uuid"
 *
 * After yamlToNode, the type field becomes a blueId reference. We match against
 * the known blueId for 'MyOS/MyOS Timeline Channel'.
 */
export function extractChannels(documentYaml: string): ExtractedChannel[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const node: any = blue.yamlToNode(documentYaml);

  const contractsNode = node.properties?.contracts;
  if (!contractsNode?.properties) {
    return [];
  }

  const channels: ExtractedChannel[] = [];

  for (const [name, contractNode] of Object.entries(contractsNode.properties) as [string, any][]) {
    // The type is stored as a blueId reference after parsing
    const typeBlueId: string | undefined =
      contractNode.type?.blueId ?? contractNode.properties?.type?.blueId;

    const alias = typeBlueId ? blue.getTypeAliasByBlueId(typeBlueId) : undefined;

    const isTimelineChannel =
      typeBlueId === TIMELINE_CHANNEL_BLUE_ID ||
      alias === 'MyOS/MyOS Timeline Channel';

    if (!isTimelineChannel) continue;

    // timelineId is a direct property value on the channel node
    const timelineId: string | undefined = contractNode.properties?.timelineId?.value;

    if (!timelineId) {
      throw new Error(`Channel "${name}" is missing required timelineId`);
    }

    channels.push({ channelName: name, timelineId });
  }

  return channels;
}
