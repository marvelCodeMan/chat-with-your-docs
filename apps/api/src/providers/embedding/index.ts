export interface EmbeddingProvider {
  readonly dim: number;
  countTokens(text: string): number;
  embedDocuments(texts: string[]): Promise<number[][]>;
  embedQuery(text: string): Promise<number[]>;
}
