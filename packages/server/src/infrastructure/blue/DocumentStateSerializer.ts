import { blue } from './BlueContext.js';

// BlueNode is a plain object — use any to avoid version-specific type issues
/* eslint-disable @typescript-eslint/no-explicit-any */

/**
 * Serialize a BlueNode to a plain JSON object for DB storage.
 */
export function serializeNode(node: any): Record<string, unknown> {
  return blue.nodeToJson(node) as Record<string, unknown>;
}

/**
 * Deserialize a plain JSON object from DB back to a BlueNode.
 */
export function deserializeNode(json: Record<string, unknown>): any {
  return blue.jsonValueToNode(json);
}

/**
 * Parse a YAML string to a BlueNode.
 */
export function parseDocumentYaml(yaml: string): any {
  return blue.yamlToNode(yaml);
}
