import { blue } from './BlueContext.js';

export interface ExtractedChannel {
  channelName: string;
  timelineId: string;
}

export function extractChannels(documentYaml: string): ExtractedChannel[] {
  // eslint-disable-next-line @typescript-eslint/no-explicit-any
  const node: any = blue.yamlToNode(documentYaml);

  const contractsNode = node.properties?.contracts;
  if (!contractsNode?.properties) {
    return [];
  }

  const channels: ExtractedChannel[] = [];

  for (const [name, contractNode] of Object.entries(contractsNode.properties) as [string, any][]) {
    const typeBlueId: string | undefined =
      contractNode.type?.blueId ?? contractNode.properties?.type?.blueId;

    const alias = typeBlueId ? blue.getTypeAliasByBlueId(typeBlueId) : undefined;

    if (alias !== 'MyOS/MyOS Timeline Channel') continue;

    // timelineId is a direct property value on the channel node
    const timelineId: string | undefined = contractNode.properties?.timelineId?.value;

    if (!timelineId) {
      throw new Error(`Channel "${name}" is missing required timelineId`);
    }

    channels.push({ channelName: name, timelineId });
  }

  return channels;
}
