export interface ContactMessage {
  id: string;
  deviceId: string | null;
  name: string | null;
  subject: string;
  message: string;
  createdAt: string;
}

export interface ContactMessageRepository {
  save(message: ContactMessage): Promise<void>;
}
