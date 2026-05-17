export const INDEX_QUEUE = Symbol("INDEX_QUEUE");

export interface IndexQueue {
  add(name: "index-document", data: { documentId: string }): Promise<unknown>;
}
