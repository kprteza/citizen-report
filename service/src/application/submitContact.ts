import type { Clock, IdGenerator } from "./ports.js";
import type { ContactMessageRepository } from "./contactMessage.js";

export interface SubmitContactInput {
  deviceId?: string;
  name?: string;
  subject: string;
  message: string;
}

export interface SubmitContactDeps {
  repository: ContactMessageRepository;
  clock: Clock;
  idGenerator: IdGenerator;
}

export class SubmitContactUseCase {
  constructor(private readonly deps: SubmitContactDeps) {}

  async execute(input: SubmitContactInput): Promise<{ id: string }> {
    const subject = input.subject.trim();
    const message = input.message.trim();
    if (!subject || !message) {
      throw new Error("Subject and message are required");
    }
    const id = this.deps.idGenerator.next();
    await this.deps.repository.save({
      id,
      deviceId: input.deviceId?.trim() || null,
      name: input.name?.trim() || null,
      subject,
      message,
      createdAt: this.deps.clock.now().toISOString(),
    });
    return { id };
  }
}
