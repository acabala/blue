import { Blue } from '@blue-labs/language';
import { DocumentProcessor } from '@blue-labs/document-processor';
import { repository } from '@blue-repository/types';

// Singletons: stateless, safe to share across requests
export const blue = new Blue({
  repositories: [repository],
});

export const documentProcessor = DocumentProcessor.builder()
  .withBlue(blue)
  .registerDefaults()
  .build();
