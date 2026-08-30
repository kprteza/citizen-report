import type { Pool, PoolClient } from "pg";
import type { ContactMessage, ContactMessageRepository } from "../../application/contactMessage.js";

export class PostgresContactMessageRepository implements ContactMessageRepository {
  constructor(private readonly pool: Pool) {}

  async save(message: ContactMessage): Promise<void> {
    await this.pool.query(
      `INSERT INTO contact_messages (id, device_id, name, subject, message, created_at)
       VALUES ($1, $2, $3, $4, $5, $6)`,
      [
        message.id,
        message.deviceId,
        message.name,
        message.subject,
        message.message,
        message.createdAt,
      ],
    );
  }
}

export class InMemoryContactMessageRepository implements ContactMessageRepository {
  readonly messages: ContactMessage[] = [];

  async save(message: ContactMessage): Promise<void> {
    this.messages.push(message);
  }
}

export async function ensureContactSchema(client: Pool | PoolClient): Promise<void> {
  await client.query(`
    CREATE TABLE IF NOT EXISTS contact_messages (
      id          TEXT PRIMARY KEY,
      device_id   TEXT,
      name        TEXT,
      subject     TEXT NOT NULL,
      message     TEXT NOT NULL,
      created_at  TIMESTAMPTZ NOT NULL
    );
    CREATE INDEX IF NOT EXISTS idx_contact_messages_created ON contact_messages (created_at DESC);
  `);
}
