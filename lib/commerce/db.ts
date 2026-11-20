import fs from "node:fs";
import os from "node:os";
import path from "node:path";
import { eventBus } from "./events";
import {
  createInitialSeedState,
  DEFAULT_STAFF_ACCOUNTS,
  RESTORED_PUBLISHED_REVIEWS,
  type CommerceDatabaseState,
} from "./seed";
import type { AuditLogEntry, RealtimeEventName, SystemNotification, UserRole } from "./types";
import crypto from "node:crypto";

// Store outside the Next.js project tree by default so Turbopack's file watcher
// never triggers hot-reload loops when transactions commit to disk.
const DATA_DIR =
  process.env.QUAVITE_DATA_DIR ?? path.join(os.tmpdir(), "quavite-enterprise-commerce-db");
const DB_FILE = path.join(DATA_DIR, "commerce-store-prod-v2.json");

interface PendingEvent {
  event: RealtimeEventName;
  data: unknown;
}

class TransactionalCommerceDB {
  private state: CommerceDatabaseState | null = null;
  private historicalReviewsSynced = false;
  private lockPromise: Promise<void> = Promise.resolve();

  private load(): CommerceDatabaseState {
    if (this.state) {
      if (!this.historicalReviewsSynced) {
        this.historicalReviewsSynced = true;
        if (!Array.isArray(this.state.reviews) || this.state.reviews.length === 0) {
          this.state.reviews = RESTORED_PUBLISHED_REVIEWS.map((r) => ({ ...r }));
          this.persist(this.state);
        }
      }
      return this.state;
    }

    try {
      if (fs.existsSync(/*turbopackIgnore: true*/ DB_FILE)) {
        const raw = fs.readFileSync(/*turbopackIgnore: true*/ DB_FILE, "utf8");
        const parsed = JSON.parse(raw) as CommerceDatabaseState;
        if (parsed && Array.isArray(parsed.products) && Array.isArray(parsed.inventoryLevels)) {
          parsed.payments = Array.isArray(parsed.payments) ? parsed.payments : [];
          parsed.webhookEvents = Array.isArray(parsed.webhookEvents) ? parsed.webhookEvents : [];
          parsed.abandonedCarts = Array.isArray(parsed.abandonedCarts) ? parsed.abandonedCarts : [];
          parsed.unsubscribedEmails = Array.isArray(parsed.unsubscribedEmails)
            ? parsed.unsubscribedEmails
            : [];
          parsed.abandonedCartConfig = parsed.abandonedCartConfig ?? {
            inactivityThresholdMinutes: 30,
            firstReminderHours: 1,
            secondReminderHours: 24,
            finalReminderHours: 72,
            maxRetries: 3,
          };
          parsed.wompiRuntimeAuth = parsed.wompiRuntimeAuth ?? {
            livePaymentsExplicitlyAuthorized:
              process.env.WOMPI_LIVE_PAYMENTS_AUTHORIZED === "true",
            authorizedByEmail: null,
            authorizedAt: null,
          };
          parsed.reviews =
            Array.isArray(parsed.reviews) && parsed.reviews.length > 0
              ? parsed.reviews
              : RESTORED_PUBLISHED_REVIEWS.map((r) => ({ ...r }));
          parsed.staffAccounts =
            Array.isArray(parsed.staffAccounts) && parsed.staffAccounts.length > 0
              ? parsed.staffAccounts
              : DEFAULT_STAFF_ACCOUNTS.map((s) => ({ ...s }));
          parsed.codSettings = parsed.codSettings ?? {
            preferredCodCarrier: "COORDINADORA",
            coordinadoraApiConfigured: Boolean(process.env.COORDINADORA_API_KEY?.trim()),
            automatedMessagingConfigured: Boolean(
              process.env.WHATSAPP_CLOUD_API_TOKEN?.trim() || process.env.TWILIO_AUTH_TOKEN?.trim(),
            ),
            requireOrderConfirmationBeforeDispatch: true,
            allowShippingPrepaymentOption: true,
            allowFullCodWithoutAdvance: true,
            defaultRequireShippingAdvanceForCod: false,
            cancellationAndAdvanceRefundPolicy:
              "Si el pedido se cancela antes del despacho físico con guía activa, cualquier anticipo de envío se reembolsa al 100%. Si el paquete es despachado y rechazado injustificadamente en destino, el anticipo cubre el flete de salida según términos informados en el checkout.",
          };

          // Non-destructive migration for two business lines (WATER_FILTERS & ECOLOGICAL_PRODUCTS)
          const seedRef = createInitialSeedState();
          parsed.sequences = { ...seedRef.sequences, ...parsed.sequences };
          for (const p of parsed.products) {
            if (!p.businessLine) {
              p.businessLine = p.reference?.startsWith("ECO")
                ? "ECOLOGICAL_PRODUCTS"
                : "WATER_FILTERS";
            }
            if (!p.cardConfig) {
              p.cardConfig = {
                backgroundColor:
                  p.businessLine === "ECOLOGICAL_PRODUCTS" ? "#ECFDF5" : "#F4F8FB",
                imageScale: 1,
                imagePositionX: 50,
                imagePositionY: 50,
                objectFit: "contain",
              };
            }
          }
          // Add initial ecological products & inventory levels if not present yet
          for (const seedProd of seedRef.products) {
            if (!parsed.products.some((p) => p.id === seedProd.id || p.handle === seedProd.handle)) {
              parsed.products.push(seedProd);
            }
          }
          for (const seedLvl of seedRef.inventoryLevels) {
            if (
              !parsed.inventoryLevels.some(
                (l) => l.variantId === seedLvl.variantId && l.warehouseId === seedLvl.warehouseId,
              )
            ) {
              parsed.inventoryLevels.push(seedLvl);
            }
          }
          // Backfill businessLine on historical movements and order items without altering totals
          for (const mov of parsed.inventoryMovements ?? []) {
            if (!mov.businessLine) {
              const prod = parsed.products.find((p) => p.id === mov.productId);
              mov.businessLine = prod?.businessLine ?? "WATER_FILTERS";
              mov.productTitle = mov.productTitle ?? prod?.title;
            }
          }
          for (const ord of parsed.orders ?? []) {
            for (const item of ord.items ?? []) {
              if (!item.businessLineSnapshot) {
                const prod = parsed.products.find((p) => p.id === item.productId);
                item.businessLineSnapshot = prod?.businessLine ?? "WATER_FILTERS";
                item.categorySnapshot = item.categorySnapshot ?? prod?.category ?? "Sistemas de Grifo";
                item.presentationSnapshot = item.presentationSnapshot ?? item.variantTitle;
              }
            }
          }

          this.historicalReviewsSynced = true;
          this.state = parsed;
          this.persist(parsed);
          return this.state;
        }
      }
    } catch {
      // Fallback to initial seed state if corrupted or unreadable
    }

    const seeded = createInitialSeedState();
    this.state = seeded;
    this.persist(seeded);
    return this.state;
  }

  private persist(state: CommerceDatabaseState): void {
    try {
      if (!fs.existsSync(/*turbopackIgnore: true*/ DATA_DIR)) {
        fs.mkdirSync(/*turbopackIgnore: true*/ DATA_DIR, { recursive: true });
      }
      const tmpFile = `${DB_FILE}.tmp.${process.pid}.${Date.now()}`;
      fs.writeFileSync(/*turbopackIgnore: true*/ tmpFile, JSON.stringify(state, null, 2), "utf8");
      fs.renameSync(/*turbopackIgnore: true*/ tmpFile, /*turbopackIgnore: true*/ DB_FILE);
    } catch {
      // In read-only serverless environments, in-memory state remains authoritative for the instance
    }
  }

  /**
   * Read-only snapshot access
   */
  read<T>(reader: (db: CommerceDatabaseState) => T): T {
    const db = this.load();
    return reader(db);
  }

  /**
   * Serialized ACID Transaction with automatic rollback on exception and
   * post-commit Outbox event publication.
   */
  async withTransaction<T>(
    mutator: (
      db: CommerceDatabaseState,
      outbox: {
        emit: (event: RealtimeEventName, data: unknown) => void;
        notify: (input: {
          idempotencyKey: string;
          channel?: "IN_APP" | "EMAIL" | "WHATSAPP" | "SMS";
          recipient: string;
          eventTrigger: RealtimeEventName;
          title: string;
          body: string;
        }) => void;
        audit: (input: {
          actorEmail: string;
          actorRole: UserRole;
          action: string;
          entityType: string;
          entityId: string;
          summary: string;
        }) => void;
      },
    ) => Promise<T> | T,
  ): Promise<T> {
    let releaseLock!: () => void;
    const prevLock = this.lockPromise;
    this.lockPromise = new Promise<void>((resolve) => {
      releaseLock = resolve;
    });

    await prevLock;

    const current = this.load();
    // Deep clone for atomic rollback guarantee
    const workingCopy = JSON.parse(JSON.stringify(current)) as CommerceDatabaseState;
    const pendingEvents: PendingEvent[] = [];

    const outbox = {
      emit: (event: RealtimeEventName, data: unknown) => {
        pendingEvents.push({ event, data });
      },
      notify: (input: {
        idempotencyKey: string;
        channel?: "IN_APP" | "EMAIL" | "WHATSAPP" | "SMS";
        recipient: string;
        eventTrigger: RealtimeEventName;
        title: string;
        body: string;
      }) => {
        if (workingCopy.notifications.some((n) => n.idempotencyKey === input.idempotencyKey)) {
          return;
        }
        const notif: SystemNotification = {
          id: `notif-${crypto.randomUUID().slice(0, 8)}`,
          idempotencyKey: input.idempotencyKey,
          channel: input.channel ?? "IN_APP",
          recipient: input.recipient,
          eventTrigger: input.eventTrigger,
          title: input.title,
          body: input.body,
          read: false,
          createdAt: new Date().toISOString(),
        };
        workingCopy.notifications.unshift(notif);
      },
      audit: (input: {
        actorEmail: string;
        actorRole: UserRole;
        action: string;
        entityType: string;
        entityId: string;
        summary: string;
      }) => {
        const entry: AuditLogEntry = {
          id: `aud-${crypto.randomUUID().slice(0, 8)}`,
          actorEmail: input.actorEmail,
          actorRole: input.actorRole,
          action: input.action,
          entityType: input.entityType,
          entityId: input.entityId,
          summary: input.summary,
          createdAt: new Date().toISOString(),
        };
        workingCopy.auditLogs.unshift(entry);
      },
    };

    try {
      const result = await mutator(workingCopy, outbox);
      // Commit transaction
      this.state = workingCopy;
      this.persist(workingCopy);

      // Publish Outbox events ONLY after successful commit
      for (const evt of pendingEvents) {
        eventBus.publish(evt.event, evt.data);
      }

      return result;
    } finally {
      releaseLock();
    }
  }

  /**
   * Reset database to clean seed state (used by automated test suite)
   */
  async resetToSeed(): Promise<void> {
    await this.withTransaction((db) => {
      const fresh = createInitialSeedState();
      Object.assign(db, fresh);
    });
  }
}

const globalForDb = globalThis as unknown as {
  __quaviteCommerceDb?: TransactionalCommerceDB;
};

export const commerceDb =
  globalForDb.__quaviteCommerceDb ??
  (globalForDb.__quaviteCommerceDb = new TransactionalCommerceDB());

/**
 * Generates a unique, consecutive business reference inside a transaction.
 * Never uses MAX(id) + 1.
 */
export function nextSequenceRef(
  db: CommerceDatabaseState,
  prefix: "ORD" | "SHP" | "MOV" | "PO" | "TRF" | "RMA",
  year = 2026,
): string {
  const nextVal = (db.sequences[prefix] ?? 0) + 1;
  db.sequences[prefix] = nextVal;
  return `${prefix}-${year}-${String(nextVal).padStart(6, "0")}`;
}

export function nextCatalogRef(
  db: CommerceDatabaseState,
  prefix: "FIL" | "CAR" | "KIT" | "ECO",
): string {
  const nextVal = (db.sequences[prefix] ?? 0) + 1;
  db.sequences[prefix] = nextVal;
  return `${prefix}-${String(nextVal).padStart(3, "0")}`;
}
